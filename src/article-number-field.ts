import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { FormControl } from '@angular/forms';
import { ArticleApi } from './article-api';
import { Lookup, type LookupHit, type LookupSearch } from './lookup';
import { Preferences } from './preferences';
import { suggestArticles } from './sales-quotation-api';

/** An article number in a form: nobody has to know it, part of the number or
 * the name is enough. A number typed in full counts without a choice. */
@Component({
  selector: 'nabs-article-number-field',
  imports: [Lookup],
  // The text itself is the number until a hit is chosen, and stays readable.
  host: {
    '(input)': 'typed($event)',
    '(focusout)': 'chosen.set(control().value)',
  },
  template: `
    <nabs-lookup
      [inputId]="inputId()"
      [mono]="true"
      [required]="true"
      [disabled]="disabled()"
      [placeholder]="t()('bomFindArticleName')"
      [search]="suggest"
      [empty]="t()('articleSearchEmpty')"
      [value]="shown()"
      (valueChange)="choose($event)"
    />
  `,
})
export class ArticleNumberField implements OnInit {
  readonly inputId = input.required<string>();
  readonly control = input.required<FormControl<string>>();
  readonly disabled = input(false);
  protected readonly t = inject(Preferences).t;
  private readonly api = inject(ArticleApi);
  private readonly destroyed = inject(DestroyRef);
  private typing = false;
  protected readonly chosen = signal('');
  protected readonly shown = computed<LookupHit<string> | null>(() => {
    const sku = this.chosen();
    return sku ? { key: sku, label: sku, value: sku } : null;
  });

  ngOnInit() {
    const control = this.control();
    this.chosen.set(control.value);
    control.valueChanges
      .pipe(takeUntilDestroyed(this.destroyed))
      .subscribe((value) => this.chosen.set(this.typing ? '' : value));
  }

  protected readonly suggest: LookupSearch<string> = async (text, signal) => {
    const found = await suggestArticles(
      text,
      this.api.requestHeaders(),
      signal,
    );
    if (found.kind !== 'found')
      return {
        note: this.t()(found.kind === 'denied' ? 'bomDenied' : 'unavailable'),
      };
    return found.articles.map(({ sku, name }) => ({
      key: sku,
      label: sku,
      detail: name,
      value: sku,
    }));
  };

  protected typed({ target }: Event) {
    if (!(target instanceof HTMLInputElement)) return;
    this.typing = true;
    this.control().setValue(target.value.trim().toUpperCase());
    this.typing = false;
  }

  protected choose(hit: LookupHit<string> | null) {
    if (hit) this.control().setValue(hit.value);
  }
}
