import { Component, inject, output, signal, viewChild } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { PackageInput } from './calculation-api';
import { DocumentTextEditor } from './document-text-editor';
import { canonicalText, textProblem } from './document-text';
import { Lookup, type LookupHit, type LookupSearch } from './lookup';
import { Preferences } from './preferences';
import { suggestArticles } from './sales-quotation-api';
import { typedDecimal } from './typed-number';
import { Feedback } from './ui';

/** What the customer reads of a package: its title, its text and, when it is
 * sold as one, its article and how many. */
export type PackageFacts = Pick<
  PackageInput,
  'id' | 'title' | 'text' | 'sku' | 'pieces'
>;
type Found = { sku: string; name?: string };

@Component({
  selector: 'nabs-calculation-package-dialog',
  imports: [
    ActionIcon,
    DocumentTextEditor,
    Feedback,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    Lookup,
    ReactiveFormsModule,
  ],
  template: `
    <hlm-dialog #dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>
            {{ t()(known() ? 'calcEditPackage' : 'calcAddPackage') }}
          </h2>
          <p hlmDialogDescription>{{ t()('calcPackageHelp') }}</p>
        </hlm-dialog-header>
        <form
          id="calculation-package"
          class="grid gap-4"
          (submit)="$event.preventDefault(); submit()"
        >
          <div class="flex flex-wrap items-start gap-3">
            <div class="grid min-w-56 flex-1 gap-1.5">
              <label hlmLabel for="calculation-package-article">{{
                t()('calcPackageArticle')
              }}</label>
              <nabs-lookup
                inputId="calculation-package-article"
                [placeholder]="t()('calcArticleSearch')"
                [search]="articles"
                [empty]="t()('calcArticleNone')"
                [value]="article()"
                (valueChange)="pick($event)"
              />
            </div>
            @if (article()) {
              <div class="grid w-24 gap-1.5">
                <label hlmLabel for="calculation-package-pieces">{{
                  t()('calcPackagePieces')
                }}</label>
                <input
                  hlmInput
                  id="calculation-package-pieces"
                  inputmode="numeric"
                  autocomplete="off"
                  [formControl]="pieces"
                />
              </div>
            }
            <small class="w-full text-muted-foreground">{{
              t()('calcPackageArticleHelp')
            }}</small>
          </div>
          <div class="grid gap-1.5">
            <label hlmLabel for="calculation-package-title">{{
              t()('calcPackageTitle')
            }}</label>
            <input
              hlmInput
              id="calculation-package-title"
              maxlength="120"
              autocomplete="off"
              [formControl]="title"
            />
          </div>
          <nabs-document-text-editor
            [control]="text"
            inputId="calculation-package-text"
            label="calcPackageText"
            [removable]="false"
            [sku]="article()?.key ?? null"
          />
          <nabs-feedback
            [tone]="notice() ? 'error' : 'neutral'"
            [message]="notice() ?? (busy() ? t()('calcSaving') : '')"
          />
        </form>
        <hlm-dialog-footer>
          @if (known()) {
            <button
              hlmBtn
              type="button"
              variant="ghost"
              class="sm:me-auto"
              [disabled]="busy()"
              (click)="removed.emit(id)"
            >
              <nabs-action-icon action="delete" />
              {{ t()('calcRemove') }}
            </button>
          }
          <button
            hlmBtn
            type="button"
            variant="outline"
            [disabled]="busy()"
            (click)="ctx.close()"
          >
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
          <button
            hlmBtn
            type="submit"
            form="calculation-package"
            [disabled]="busy()"
          >
            <nabs-action-icon action="save" />
            {{ t()('calcSave') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class CalculationPackageDialog {
  readonly saved = output<PackageFacts>();
  readonly removed = output<string>();

  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly german = () => this.preferences.german();
  private readonly dialog = viewChild<HlmDialog>('dialog');
  protected readonly title = new FormControl('', { nonNullable: true });
  protected readonly text = new FormControl('', { nonNullable: true });
  protected readonly pieces = new FormControl('1', { nonNullable: true });
  protected readonly article = signal<LookupHit<Found> | null>(null);
  protected readonly known = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected id = '';

  open(facts: PackageFacts | null) {
    this.id = facts?.id ?? crypto.randomUUID();
    this.known.set(!!facts);
    this.title.reset(facts?.title ?? '');
    this.text.reset(facts?.text ?? '');
    this.pieces.reset(String(facts?.pieces ?? 1));
    const sku = facts?.sku;
    this.article.set(sku ? { key: sku, label: sku, value: { sku } } : null);
    this.state(false);
    this.dialog()?.open();
  }

  state(busy: boolean, notice: string | null = null) {
    this.busy.set(busy);
    this.notice.set(notice);
  }

  close() {
    this.busy.set(false);
    this.dialog()?.close();
  }

  protected readonly articles: LookupSearch<Found> = async (text, signal) => {
    const found = await suggestArticles(
      text,
      this.api.requestHeaders(),
      signal,
    );
    if (found.kind !== 'found')
      return {
        note: this.t()(
          found.kind === 'denied'
            ? 'quotationArticleDenied'
            : 'quotationArticleUnavailable',
        ),
      };
    return found.articles.map(({ sku, name }) => ({
      key: sku,
      label: sku,
      detail: name,
      value: { sku, name },
    }));
  };

  /** The article names the line, unless somebody already wrote a title. */
  protected pick(hit: LookupHit<Found> | null) {
    const before = this.article()?.value.name;
    const title = this.title.value.trim();
    this.article.set(hit);
    if (!title || title === before)
      this.title.setValue(hit?.value.name?.slice(0, 120) ?? '');
  }

  protected submit() {
    if (this.busy()) return;
    const title = this.title.value.trim();
    if (!title) {
      this.notice.set(this.t()('calcTitleMissing'));
      return;
    }
    if (textProblem(this.text.value)) {
      this.notice.set(this.t()('quotationTextInvalid'));
      return;
    }
    const text = canonicalText(this.text.value);
    const sku = this.article()?.key;
    const pieces = sku
      ? typedDecimal(this.pieces.value, this.german(), 0)
      : '1';
    if (!pieces || Number(pieces) < 1 || Number(pieces) > 10_000) {
      this.notice.set(this.t()('calcPackagePiecesInvalid'));
      return;
    }
    this.saved.emit({
      id: this.id,
      title,
      ...(text ? { text } : {}),
      ...(sku ? { sku } : {}),
      ...(Number(pieces) > 1 ? { pieces: Number(pieces) } : {}),
    });
  }
}
