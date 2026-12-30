import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmComboboxImports } from '@spartan-ng/helm/combobox';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { SearchCenter } from './search-center';
import {
  changeTags,
  maxTags,
  normalizeTag,
  sameTag,
  TagVocabulary,
  type TagColor,
  type TagKind,
} from './tags-api';

const tones: Record<TagColor, string> = {
  gray: 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100',
  red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  orange:
    'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  green: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200',
  teal: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  violet:
    'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
  pink: 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200',
};

/** The record's tags as chips; a click searches everything with that tag. */
@Component({
  selector: 'nabs-tag-chips',
  imports: [HlmBadge, HlmButton],
  template: `
    @for (tag of tags(); track tag) {
      <!-- On a phone the button is larger than the chip it holds. -->
      <button
        type="button"
        hlmBtn
        variant="ghost"
        size="xs"
        data-slot="badge-action"
        class="h-auto rounded-full p-0"
        [title]="t()('tagSearch')"
        (click)="$event.stopPropagation(); search.open('#' + tag)"
      >
        <span hlmBadge variant="secondary" [class]="tone(tag)">{{ tag }}</span>
      </button>
    }
  `,
  host: { class: 'inline-flex flex-wrap gap-1 align-middle' },
})
export class TagChips {
  readonly tags = input<readonly string[]>([]);
  protected readonly t = inject(Preferences).t;
  protected readonly search = inject(SearchCenter);
  private readonly vocabulary = inject(TagVocabulary);
  protected tone(tag: string) {
    const color = this.vocabulary.color(tag);
    return color ? tones[color] : '';
  }
}

/** Shows and changes a record's tags; the owning service keeps them. */
@Component({
  selector: 'nabs-record-tags',
  imports: [HlmTooltip, HlmBadge, HlmButton, HlmComboboxImports, ActionIcon],
  template: `
    <div class="flex flex-wrap items-center gap-1" data-testid="record-tags">
      @for (tag of current(); track tag) {
        <span hlmBadge variant="secondary" [class]="tone(tag)">
          <button
            type="button"
            hlmBtn
            variant="ghost"
            size="xs"
            data-slot="badge-action"
            class="h-auto p-0"
            [title]="t()('tagSearch')"
            (click)="search.open('#' + tag)"
          >
            {{ tag }}
          </button>
          @if (canAssign()) {
            <button
              type="button"
              hlmBtn
              variant="ghost"
              size="xs"
              data-slot="badge-action"
              class="-my-1 -me-2 size-6 rounded-full p-0 opacity-60 hover:opacity-100"
              [attr.aria-label]="t()('tagRemove') + ' ' + tag"
              [title]="t()('tagRemove')"
              [disabled]="busy()"
              (click)="remove(tag)"
            >
              <nabs-action-icon
                action="cancel"
                style="--action-icon-size: 0.75rem"
              />
            </button>
          }
        </span>
      } @empty {
        @if (!canAssign()) {
          <span class="text-muted-foreground">{{ t()('tagNone') }}</span>
        }
      }
      @if (canAssign() && current().length < maxTags) {
        @if (adding()) {
          <hlm-combobox
            class="w-56"
            [value]="null"
            (valueChange)="add($event)"
            (searchChange)="typed.set($event)"
            [filter]="ownFilter"
            autoHighlight
            [disabled]="busy()"
          >
            <hlm-combobox-input
              [inputId]="inputId()"
              [placeholder]="t()('tagPlaceholder')"
              [triggerAriaLabel]="t()('tagAdd')"
            />
            <hlm-combobox-content *hlmComboboxPortal>
              <hlm-combobox-empty>{{ t()('tagNoMatch') }}</hlm-combobox-empty>
              <div hlmComboboxList>
                @for (item of options(); track $index) {
                  <hlm-combobox-item [value]="item.name">
                    @if (item.fresh) {
                      {{ t()('tagCreate') }} „{{ item.name }}“
                    } @else {
                      {{ item.name }}
                    }
                  </hlm-combobox-item>
                }
              </div>
            </hlm-combobox-content>
          </hlm-combobox>
          <button
            hlmBtn
            variant="ghost"
            size="icon-sm"
            type="button"
            [attr.aria-label]="t()('cancel')"
            [hlmTooltip]="t()('cancel')"
            (click)="adding.set(false)"
          >
            <nabs-action-icon action="cancel" />
          </button>
        } @else {
          <button
            hlmBtn
            variant="outline"
            size="icon-sm"
            type="button"
            [attr.aria-label]="t()('tagAdd')"
            [hlmTooltip]="t()('tagAdd')"
            (click)="open()"
          >
            <nabs-action-icon action="tag" />
          </button>
        }
      }
    </div>
    @if (problem(); as message) {
      <p class="m-0 mt-1 text-sm text-destructive" role="alert">
        {{ t()(message) }}
      </p>
    }
  `,
})
export class RecordTags {
  readonly kind = input.required<TagKind>();
  readonly id = input.required<string>();
  readonly tags = input<readonly string[]>([]);
  readonly tagsChange = output<string[]>();
  /** Only collect the tags, e.g. for a record that is not saved yet; the
   * page saves them with the record. */
  readonly local = input(false);

  protected readonly t = inject(Preferences).t;
  protected readonly search = inject(SearchCenter);
  private readonly api = inject(ArticleApi);
  private readonly injector = inject(Injector);
  private readonly vocabulary = inject(TagVocabulary);
  protected readonly maxTags = maxTags;
  protected readonly current = linkedSignal(() => [...this.tags()]);
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly typed = signal('');
  protected readonly problem = signal<Message | null>(null);
  protected readonly canAssign = computed(() =>
    this.vocabulary.canAssign(this.kind()),
  );
  // The field's id; a record that is not saved yet has none.
  protected readonly inputId = computed(
    () => 'tag-input-' + (this.id() || 'new'),
  );
  protected readonly ownFilter = () => true;
  protected readonly options = computed(() => {
    const text = this.typed().trim().replace(/^#/, '').toLowerCase();
    const known = this.vocabulary
      .items()
      .filter(
        (item) =>
          !this.current().some((tag) => sameTag(tag, item.name)) &&
          item.name.toLowerCase().includes(text),
      )
      .slice(0, 12)
      .map((item) => ({ name: item.name, fresh: false }));
    const fresh = normalizeTag(this.typed());
    if (
      fresh &&
      !this.vocabulary.items().some((item) => sameTag(item.name, fresh)) &&
      !this.current().some((tag) => sameTag(tag, fresh))
    )
      known.push({ name: fresh, fresh: true });
    return known;
  });

  protected tone(tag: string) {
    const color = this.vocabulary.color(tag);
    return color ? tones[color] : '';
  }

  protected async add(value: string | null | undefined) {
    const tag = value && normalizeTag(value);
    if (!tag) return;
    const fresh = !this.vocabulary
      .items()
      .some((item) => sameTag(item.name, tag));
    if (await this.apply({ add: [tag] })) {
      this.adding.set(false);
      this.typed.set('');
      // New tags join the company's suggestions where the person may add them.
      if (fresh && !this.local() && this.vocabulary.canDefine())
        await this.vocabulary.define(tag);
    }
  }

  /** Opens the field ready to type. */
  protected open() {
    this.adding.set(true);
    afterNextRender(() => document.getElementById(this.inputId())?.focus(), {
      injector: this.injector,
    });
  }

  protected remove(tag: string) {
    void this.apply({ remove: [tag] });
  }

  private async apply(change: { add?: string[]; remove?: string[] }) {
    if (this.local()) {
      const tags = [
        ...this.current().filter(
          (tag) => !change.remove?.some((gone) => sameTag(gone, tag)),
        ),
        ...(change.add ?? []).filter(
          (tag) => !this.current().some((known) => sameTag(known, tag)),
        ),
      ];
      this.current.set(tags);
      this.tagsChange.emit(tags);
      return true;
    }
    this.busy.set(true);
    this.problem.set(null);
    const result = await changeTags(
      this.api.requestHeaders(),
      this.kind(),
      [this.id()],
      change,
    );
    this.busy.set(false);
    if (result.kind !== 'changed') {
      this.problem.set(
        result.kind === 'denied'
          ? 'tagDenied'
          : result.kind === 'invalid'
            ? 'tagInvalid'
            : 'tagFailed',
      );
      return false;
    }
    const tags =
      result.tags.get(this.id()) ?? [...result.tags.values()][0] ?? [];
    this.current.set(tags);
    this.tagsChange.emit(tags);
    return true;
  }
}
