import {
  Component,
  computed,
  DestroyRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { costVersions } from './calculation-source';
import type { Cost, CostInput, CostKind } from './calculation-api';
import { costFromForm, type TypedCost } from './calculation-form';
import { Lookup, type LookupHit, type LookupSearch } from './lookup';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { findSellableArticle, suggestArticles } from './sales-quotation-api';
import { Feedback } from './ui';
import { unitName } from './values';
import { shownDecimal } from './typed-number';

interface Found {
  sku: string;
  name: string;
}

const units = ['EA', 'KG', 'M', 'M2', 'L', 'H', 'LS'];
const goodsUnits = units.slice(0, 5);
const problems = {
  title: 'calcTitleMissing',
  quantity: 'calcQuantityInvalid',
  rate: 'calcRateInvalid',
} as const satisfies Record<string, Message>;

/** One cost line of a calculation: material, labour or anything else. */
@Component({
  selector: 'nabs-calculation-cost-dialog',
  imports: [
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputGroupImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmToggleGroupImports,
    Lookup,
    ReactiveFormsModule,
  ],
  template: `
    <hlm-dialog #dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>
            {{ t()(known() ? 'calcEditCost' : 'calcAddCost') }}
          </h2>
          <p hlmDialogDescription>{{ where() }}</p>
        </hlm-dialog-header>
        <form
          id="calculation-cost"
          class="grid gap-4"
          [formGroup]="form"
          (ngSubmit)="submit()"
        >
          <div
            hlmToggleGroup
            type="single"
            variant="outline"
            role="group"
            [attr.aria-label]="t()('calcKind')"
            [nullable]="false"
            [value]="kind()"
            (valueChange)="choose($any($event))"
          >
            @for (option of kinds; track option.id) {
              <button
                hlmToggleGroupItem
                type="button"
                class="min-h-(--control) px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                [value]="option.id"
              >
                {{ t()(option.label) }}
              </button>
            }
          </div>
          @if (kind() !== 'other') {
            <div class="grid gap-1.5">
              <label hlmLabel for="calculation-cost-article">{{
                t()(kind() === 'labour' ? 'calcService' : 'calcArticle')
              }}</label>
              <nabs-lookup
                inputId="calculation-cost-article"
                [placeholder]="t()('calcArticleSearch')"
                [search]="articles"
                [empty]="t()('calcArticleNone')"
                [value]="article()"
                (valueChange)="pick($event)"
              />
            </div>
          }
          @if (kind() === 'material' && boms().length) {
            <div class="grid gap-1.5">
              <label hlmLabel for="calculation-cost-bom">{{
                t()('calcCostFrom')
              }}</label>
              <hlm-native-select
                selectId="calculation-cost-bom"
                formControlName="bom"
              >
                <option hlmNativeSelectOption value="">
                  {{ t()('calcFromArticle') }}
                </option>
                @for (bom of boms(); track bom.revision) {
                  <option hlmNativeSelectOption [value]="bom.revision">
                    {{
                      t()(
                        bom.draft ? 'calcFromBomDraft' : 'calcFromBom'
                      ).replace('{revision}', bom.revision)
                    }}
                  </option>
                }
              </hlm-native-select>
            </div>
          }
          <div class="grid gap-1.5">
            <label hlmLabel for="calculation-cost-title">{{
              t()(article() ? 'calcTitleReplaces' : 'calcTitle')
            }}</label>
            <input
              hlmInput
              id="calculation-cost-title"
              formControlName="title"
              maxlength="120"
              autocomplete="off"
            />
          </div>
          @if (kind() === 'other') {
            <div class="grid gap-1.5 sm:max-w-56">
              <label hlmLabel for="calculation-cost-amount">{{
                t()('calcAmountEur')
              }}</label>
              <div hlmInputGroup>
                <input
                  hlmInputGroupInput
                  id="calculation-cost-amount"
                  formControlName="amount"
                  inputmode="decimal"
                  autocomplete="off"
                />
                <div hlmInputGroupAddon align="inline-end">EUR</div>
              </div>
              <small class="text-muted-foreground">{{
                t()('calcQuantityOpen')
              }}</small>
            </div>
          } @else {
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="grid gap-1.5">
                <label hlmLabel for="calculation-cost-quantity">{{
                  t()('calcQuantity')
                }}</label>
                <input
                  hlmInput
                  id="calculation-cost-quantity"
                  formControlName="quantity"
                  inputmode="decimal"
                  autocomplete="off"
                  aria-describedby="calculation-cost-quantity-help"
                />
                <small
                  id="calculation-cost-quantity-help"
                  class="text-muted-foreground"
                  >{{ t()('calcQuantityOpen') }}</small
                >
              </div>
              <div class="grid content-start gap-1.5">
                <label hlmLabel for="calculation-cost-unit">{{
                  t()('calcUnit')
                }}</label>
                <hlm-native-select
                  selectId="calculation-cost-unit"
                  formControlName="unit"
                >
                  @for (unit of unitChoices(); track unit) {
                    <option hlmNativeSelectOption [value]="unit">
                      {{ unitLabel(unit) }}
                    </option>
                  }
                </hlm-native-select>
              </div>
              <div class="grid content-start gap-1.5">
                <label hlmLabel for="calculation-cost-rate">{{
                  t()(
                    kind() === 'labour' ? 'calcCostRate' : 'calcPurchasePrice'
                  )
                }}</label>
                <input
                  hlmInput
                  id="calculation-cost-rate"
                  formControlName="costRate"
                  inputmode="decimal"
                  autocomplete="off"
                />
                @if (article()) {
                  <small class="text-muted-foreground">{{
                    t()('calcRateFromArticle')
                  }}</small>
                }
              </div>
              @if (kind() === 'labour') {
                <div class="grid content-start gap-1.5">
                  <label hlmLabel for="calculation-charge-rate">{{
                    t()('calcChargeRate')
                  }}</label>
                  <input
                    hlmInput
                    id="calculation-charge-rate"
                    formControlName="chargeRate"
                    inputmode="decimal"
                    autocomplete="off"
                  />
                  @if (article()) {
                    <small class="text-muted-foreground">{{
                      t()('calcRateFromArticle')
                    }}</small>
                  }
                </div>
              }
            </div>
          }
          <div class="grid gap-1.5">
            <label hlmLabel for="calculation-cost-note">{{
              t()('calcNote')
            }}</label>
            <input
              hlmInput
              id="calculation-cost-note"
              formControlName="note"
              maxlength="200"
              autocomplete="off"
            />
          </div>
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
            form="calculation-cost"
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
export class CalculationCostDialog {
  /** The line as the person wrote it; the page saves and closes. */
  readonly saved = output<CostInput>();
  readonly removed = output<string>();

  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly german = computed(() =>
    this.preferences.locale().startsWith('de'),
  );
  private readonly dialog = viewChild<HlmDialog>('dialog');
  protected readonly kinds = [
    { id: 'material', label: 'calcMaterial' },
    { id: 'labour', label: 'calcLabour' },
    { id: 'other', label: 'calcOther' },
  ] as const satisfies readonly { id: CostKind; label: Message }[];
  protected readonly form = new FormGroup({
    bom: new FormControl('', { nonNullable: true }),
    title: new FormControl('', { nonNullable: true }),
    quantity: new FormControl('', { nonNullable: true }),
    unit: new FormControl('EA', { nonNullable: true }),
    costRate: new FormControl('', { nonNullable: true }),
    chargeRate: new FormControl('', { nonNullable: true }),
    amount: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
  });
  protected readonly kind = signal<CostKind>('material');
  protected readonly known = signal(false);
  protected readonly where = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly article = signal<LookupHit<Found> | null>(null);
  protected readonly boms = signal<{ revision: string; draft: boolean }[]>([]);
  protected id = '';
  private readonly unit = toSignal(this.form.controls.unit.valueChanges, {
    initialValue: 'EA',
  });
  protected readonly unitChoices = computed(() => {
    const choices = this.kind() === 'labour' ? ['H', 'LS'] : goodsUnits;
    const unit = this.unit();
    return choices.includes(unit) || units.includes(unit)
      ? choices
      : [...choices, unit];
  });
  private readonly lifetime = new AbortController();
  private request?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.lifetime.abort();
      this.request?.abort();
    });
    this.form.valueChanges.subscribe(() => this.notice.set(null));
  }

  /** Opens with a saved line, or for a new one. */
  open(where: string, line: Cost | null, start?: Partial<CostInput>) {
    const german = this.german();
    const input = line?.input;
    this.id = input?.id ?? start?.id ?? crypto.randomUUID();
    this.known.set(!!input);
    this.where.set(where);
    this.busy.set(false);
    this.boms.set([]);
    const kind = input?.kind ?? start?.kind ?? 'labour';
    this.kind.set(kind);
    this.form.reset({
      bom: input?.bom_revision ?? '',
      title: input?.title ?? start?.title ?? '',
      quantity: shownDecimal(input?.quantity?.value, german),
      unit: input?.quantity?.unit ?? (kind === 'labour' ? 'H' : 'EA'),
      costRate: shownDecimal(input?.cost_rate?.amount, german),
      chargeRate: shownDecimal(input?.charge_rate?.amount, german),
      amount: shownDecimal(input?.amount?.amount, german),
      note: input?.note ?? '',
    });
    this.notice.set(null);
    const sku = input?.sku;
    this.article.set(
      sku
        ? {
            key: sku,
            label: sku,
            detail: line?.name,
            value: { sku, name: line?.name ?? sku },
          }
        : null,
    );
    if (sku && kind === 'material') void this.readBoms(sku);
    this.dialog()?.open();
  }

  /** The page is saving, or says why it could not. */
  state(busy: boolean, notice: string | null = null) {
    this.busy.set(busy);
    this.notice.set(notice);
  }

  close() {
    this.busy.set(false);
    this.dialog()?.close();
  }

  protected unitLabel(unit: string) {
    if (unit === 'H') return this.t()('calcUnitHours');
    if (unit === 'LS') return this.t()('calcUnitFlat');
    return unitName(this.preferences.locale(), unit);
  }

  protected choose(kind: CostKind | null) {
    if (!kind || kind === this.kind()) return;
    this.kind.set(kind);
    this.pick(null);
    this.form.controls.unit.setValue(kind === 'labour' ? 'H' : 'EA');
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
    return found.articles.map((article) => ({
      key: article.sku,
      label: article.sku,
      detail: article.name,
      value: article,
    }));
  };

  protected pick(hit: LookupHit<Found> | null) {
    this.article.set(hit);
    this.boms.set([]);
    this.form.controls.bom.setValue('');
    if (!hit) return;
    const { sku } = hit.value;
    if (this.kind() === 'material') void this.readBoms(sku, true);
    else void this.readUnit(sku);
  }

  /** The bills of materials the article could be costed from. */
  private async readBoms(sku: string, choose = false) {
    this.request?.abort();
    const request = (this.request = new AbortController());
    const boms = await costVersions(this.api, sku, request.signal);
    if (!boms || request.signal.aborted) return;
    this.boms.set(boms);
    // An assembled article is rarely bought: its bill of materials is what
    // it costs. The person can still take the purchase price.
    if (choose && boms.length)
      this.form.controls.bom.setValue(boms[0].revision);
  }

  private async readUnit(sku: string) {
    const found = await findSellableArticle(
      sku,
      this.api.requestHeaders(),
      this.lifetime.signal,
    );
    if (found.kind !== 'found' || this.article()?.key !== sku) return;
    const unit = found.article.price?.unit;
    if (unit === 'H' || unit === 'LS') this.form.controls.unit.setValue(unit);
  }

  protected submit() {
    if (this.busy()) return;
    const typed: TypedCost = {
      ...this.form.getRawValue(),
      kind: this.kind(),
      sku: this.article()?.value.sku ?? '',
    };
    const line = costFromForm(this.id, typed, this.german());
    if ('problem' in line) {
      this.notice.set(this.t()(problems[line.problem]));
      return;
    }
    this.saved.emit(line);
  }
}
