import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import { HlmComboboxImports } from '@spartan-ng/helm/combobox';
import { ActionIcon } from './action-icon';
import { Preferences } from './preferences';

/** One hit of a lookup: what it is, and a detail to tell it from others. */
export interface LookupHit<T = unknown> {
  readonly key: string;
  readonly label: string;
  readonly detail?: string;
  readonly value: T;
}

/** The owner's answer: hits, or why there are none. */
export type LookupAnswer<T> =
  | { readonly hits: readonly LookupHit<T>[]; readonly note?: string }
  | { readonly hits?: undefined; readonly note: string };

export type LookupSearch<T> = (
  text: string,
  signal: AbortSignal,
) => Promise<LookupAnswer<T> | readonly LookupHit<T>[]>;

/** Typing starts a search after this pause; only the latest answer counts. */
export const lookupDelay = 250;
export const lookupMinimum = 2;

// The one way to choose a record by typing (partner, article, number,
// location, user): hits come while typing from two characters on, after a
// short pause; only the latest answer counts and a changed text drops the
// earlier hits and the choice. Arrow keys, Enter and Escape work as in any
// combobox; each hit shows a detail to compare. A name or number typed in
// full counts as chosen when the person leaves the field. Free-entry fields
// stay plain inputs.
@Component({
  selector: 'nabs-lookup',
  imports: [ActionIcon, HlmComboboxImports],
  host: { '[class.font-mono]': 'mono()' },
  template: `
    <hlm-combobox
      [value]="shown()"
      (valueChange)="choose($event)"
      (searchChange)="type($event)"
      [filter]="everyHit"
      [itemToString]="label"
      [isItemEqualToValue]="same"
      [disabled]="disabled()"
    >
      <hlm-combobox-input
        [inputId]="inputId()"
        [placeholder]="placeholder()"
        [required]="required()"
        [triggerAriaLabel]="t()('lookupShowHits')"
      />
      <hlm-combobox-content *hlmComboboxPortal class="min-w-[min(28rem,90vw)]">
        @if (status() || prompt(); as text) {
          <hlm-combobox-status>{{ text }}</hlm-combobox-status>
        }
        <div hlmComboboxList>
          @for (hit of hits(); track hit.key) {
            <hlm-combobox-item [value]="hit"
              ><span class="grid min-w-0"
                ><bdi>{{ hit.label }}</bdi>
                @if (hit.detail) {
                  <bdi class="text-xs text-muted-foreground">{{
                    hit.detail
                  }}</bdi>
                }
              </span></hlm-combobox-item
            >
          }
          @if (create(); as entry) {
            <hlm-combobox-item [value]="entry" class="border-t">
              <nabs-action-icon action="create" />
              {{ entry.detail }}
            </hlm-combobox-item>
          }
        </div>
      </hlm-combobox-content>
    </hlm-combobox>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
  `,
})
export class Lookup<T = unknown> {
  protected readonly t = inject(Preferences).t;
  readonly inputId = input.required<string>();
  readonly placeholder = input('');
  readonly disabled = input(false);
  readonly mono = input(false);
  /** Marked and counted by the form while the field is empty. */
  readonly required = input(false);
  readonly search = input.required<LookupSearch<T>>();
  /** From how many characters on the search starts. */
  readonly minimum = input(lookupMinimum);
  /** Shown when the owner found nothing; `{text}` is the typed text. */
  readonly empty = input('');
  /** Offers to create what is missing as the last entry: the words without a
   * typed text and with it (`{text}`). */
  readonly creates = input<{ empty: string; typed: string } | null>(null);
  /** The person wants to create it; the typed text stays in the field. */
  readonly creating = output<string>();
  readonly value = model<LookupHit<T> | null>(null);
  /** New text typed: a choice made elsewhere from older text is stale too. */
  readonly edited = output<string>();
  protected readonly hits = signal<readonly LookupHit<T>[]>([]);
  protected readonly searching = signal(false);
  private readonly typed = signal('');
  private readonly note = signal<string | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** The person left the field before the search answered. */
  private left = false;
  private timer?: number;
  private request?: AbortController;
  /** What the field shows: the choice, or the text something is created from. */
  protected readonly shown = linkedSignal(() => this.value());
  /** Once the search has answered, so nobody creates what is still searched. */
  protected readonly create = computed<LookupHit<T> | null>(() => {
    const words = this.creates();
    if (!words || this.searching()) return null;
    // A new entry each time, so that it can be chosen again after a cancel.
    this.shown();
    const text = this.typed().trim();
    return {
      key: '',
      label: text,
      detail: text ? words.typed.replace('{text}', text) : words.empty,
      value: null as T,
    };
  });
  protected readonly everyHit = () => true;
  protected readonly label = (hit: LookupHit<T>) => hit.label;
  protected readonly same = (
    item: LookupHit<T> | null | undefined,
    value: LookupHit<T> | null | undefined,
  ) => !!item && item.key === value?.key;
  protected readonly status = computed(() => {
    const text = this.typed().trim();
    if (text.length < this.minimum()) return null;
    if (this.searching() || this.hits().length) return null;
    return this.note() ?? (this.empty() || null)?.replace('{text}', text);
  });

  /** Nothing is missing yet while nothing was asked. */
  protected readonly prompt = computed(() =>
    this.typed().trim().length < this.minimum() &&
    !this.hits().length &&
    !this.create()
      ? this.t()('lookupType')
      : null,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private stop() {
    window.clearTimeout(this.timer);
    this.request?.abort();
  }

  protected choose(hit: LookupHit<T> | null | undefined) {
    if (hit && hit === this.create()) {
      this.shown.set(hit);
      this.creating.emit(hit.label);
      return;
    }
    this.value.set(hit ?? null);
  }

  /** A changed text drops the earlier hits and the choice made from them. */
  protected type(text: string) {
    if (this.shown()?.label === text) return;
    // Leaving the field empties the search while the text still stands in it.
    this.left =
      !text &&
      !this.shown() &&
      !!this.host.nativeElement.querySelector('input')?.value;
    if (this.left && this.searching()) return;
    if (this.left) this.chooseTyped();
    // Choosing a hit empties the search; the choice stays until new text.
    if (this.value() && text) this.value.set(null);
    if (text) this.edited.emit(text);
    this.stop();
    this.typed.set(text);
    this.hits.set([]);
    this.note.set(null);
    // "Nothing found" only once the search has answered, not while it waits.
    this.searching.set(text.trim().length >= this.minimum());
    if (!this.searching()) return;
    const request = new AbortController();
    this.request = request;
    this.timer = window.setTimeout(async () => {
      const answer = await this.search()(text.trim(), request.signal).catch(
        () => ({ note: this.t()('unavailable') }),
      );
      if (request.signal.aborted) return;
      this.searching.set(false);
      const { hits, note } = Array.isArray(answer)
        ? { hits: answer as readonly LookupHit<T>[], note: undefined }
        : (answer as LookupAnswer<T>);
      this.hits.set(hits ?? []);
      this.note.set(note ?? null);
      if (!this.left) return;
      this.chooseTyped();
      this.typed.set('');
      this.hits.set([]);
    }, lookupDelay);
  }

  private chooseTyped() {
    const text = this.typed().trim().toLowerCase();
    const same = this.hits().filter((hit) => hit.label.toLowerCase() === text);
    if (same.length === 1) this.value.set(same[0]);
  }
}
