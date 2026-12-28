import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { blank, RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ArticleApi, type Article } from './article-api';
import {
  articleKindLabels,
  articleCommercialWrite,
  articleKinds,
  eurPerEach,
  customsPatterns,
  vatLabels,
  vatPercents,
  type VatPercent,
  isEurPerEach,
  isSupplierArticleNumber,
  maxPriceBreaks,
  readArticleCommercial,
  setArticleCommercial,
  type ArticleCommercial,
  type ArticleKind,
  type CommercialInput,
  type CommercialPrice,
  type CommercialRead,
  type PriceBreak,
} from './article-commercial-api';
import type { Message } from './messages';
import {
  partnersRoute,
  readPartner,
  type PartnerReference,
} from './partner-api';
import { CompanyPrices } from './company-prices';
import { Preferences } from './preferences';
import { RecordList, type RecordColumn } from './record-list';
import { SalesCustomerSearch } from './sales-customer-search';
import { Feedback, Section } from './ui';
import { Values } from './values';
import { shownDecimal, typedDecimal } from './typed-number';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { quantityInput, typedQuantity } from './part-quantity';
import { readStockUnit } from './stock-unit';
import { UnitPipe } from './unit-pipe';
import { unitName } from './values';

type Supplier = Pick<PartnerReference, 'id' | 'code' | 'name'>;
type PriceField = 'salesPrice' | 'purchasePrice';
/** One row of a price-by-quantity table; the single price is "from 1". */
type BreakRow = { from: string; unit: string; price: CommercialPrice };
const breakRow = () =>
  new FormGroup({
    from: new FormControl('', { nonNullable: true }),
    price: new FormControl('', { nonNullable: true }),
  });
type BreakRowForm = ReturnType<typeof breakRow>;
// Master Data's plain reasons for refused breaks (core#803), translated.
const breakDetails: Record<string, Message> = {
  'Price breaks need a price from the first unit': 'articleBreaksNeedPrice',
  'At most 10 price breaks per price': 'articleBreaksMax',
  'A price break uses the currency and unit of its price':
    'articleBreaksSameUnit',
  'Price breaks start above one unit and ascend': 'articleBreaksAscend',
};
// Shows the Article's commercial facts as Master Data reports them and lets
// an actor with the commercial write grant replace them at the reviewed
// revision. Nothing is derived: prices and supplier come from the owner.
@Component({
  selector: 'nabs-article-commercial',
  imports: [
    RecordIcon,
    HlmCollapsibleImports,
    LucideChevronRight,
    UnitPipe,
    HlmCheckbox,
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmInputImports,
    HlmInputGroupImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmTableImports,
    ReactiveFormsModule,
    RecordList,
    RouterLink,
    SalesCustomerSearch,
    Section,
  ],
  template: `
    <nabs-section id="article-commercial" [title]="t()('articleCommercial')">
      <p>
        {{
          t()(
            api.canSeePurchasePrices()
              ? 'articleCommercialIntro'
              : 'articleCommercialIntroSales'
          )
        }}
      </p>
      @switch (state()) {
        @case ('loading') {
          <nabs-feedback tone="neutral" [message]="t()('busy')" />
        }
        @case ('unavailable') {
          <nabs-feedback [message]="t()('articleCommercialUnavailable')" />
        }
        @case ('invalid') {
          <nabs-feedback [message]="t()('articleCommercialUnreadable')" />
        }
        @case ('none') {
          <p>{{ t()('articleCommercialNone') }}</p>
        }
      }
      @if (!editing()) {
        @if (facts(); as known) {
          <dl class="entity-details">
            <dt>{{ t()('articleKind') }}</dt>
            <dd>{{ t()(kindLabels[known.kind]) }}</dd>
            <dt>
              {{
                format().priceLabel(
                  'articleSalesPrice',
                  known.salesPriceIncludesVat
                )
              }}
            </dt>
            <dd>{{ price(known.salesPrice) }}</dd>
            @if (api.canSeePurchasePrices()) {
              <dt>{{ t()('articlePurchasePrice') }}</dt>
              <dd>{{ price(known.purchasePrice) }}</dd>
            }
            <dt>{{ t()('articlePreferredSupplier') }}</dt>
            <dd>
              @if (known.preferredSupplier; as preferred) {
                @if (supplier(); as named) {
                  <a
                    [routerLink]="[partnersRoute, named.id]"
                    [queryParams]="scopeQuery()"
                    ><nabs-record-icon
                      class="me-1.5 align-[-0.15em]"
                      kind="partner"
                    /><bdi>{{ named.code }}</bdi> ·
                    <bdi>{{ named.name }}</bdi></a
                  >
                } @else {
                  {{ t()('articleSupplierRecorded') }}
                }
              } @else {
                {{ t()('articleCommercialNotSet') }}
              }
            </dd>
            @if (known.preferredSupplier; as preferred) {
              <dt>{{ t()('articleLeadTime') }}</dt>
              <dd>
                {{ count(preferred.leadTimeDays) }}
                {{ t()('articleLeadTimeDays') }}
              </dd>
              <dt>{{ t()('articleSupplierArticleNumber') }}</dt>
              <dd>
                @if (preferred.supplierArticleNumber; as number) {
                  <bdi>{{ number }}</bdi>
                } @else {
                  {{ t()('articleCommercialNotSet') }}
                }
              </dd>
            }
            <dt>{{ t()('articleVat') }}</dt>
            <dd>{{ t()(vatLabels[known.vatPercent]) }}</dd>
            @if (known.kind !== 'service') {
              <dt>{{ t()('articleMinimumStock') }}</dt>
              <dd>
                @if (known.minimumStock; as minimum) {
                  {{ count(+minimum.value) }} {{ minimum.unit | nabsUnit }}
                } @else {
                  {{ t()('articleCommercialNotSet') }}
                }
              </dd>
            }
            @if (known.kind !== 'service') {
              <dt>{{ t()('articleSerialNumbered') }}</dt>
              <dd>
                {{
                  t()(
                    known.serialNumbered
                      ? 'articleSerialNumberedYes'
                      : 'articleSerialNumberedNo'
                  )
                }}
              </dd>
            }
            @if (known.lotTracked) {
              <dt>{{ t()('articleLotTracked') }}</dt>
              <dd>{{ t()('articleLotTrackedYes') }}</dd>
            }
            <!-- Only what is set: most articles never leave the country. -->
            @if (known.tariffNumber; as number) {
              <dt>{{ t()('articleTariffNumber') }}</dt>
              <dd class="tabular-nums">{{ number }}</dd>
            }
            @if (known.originCountry; as origin) {
              <dt>{{ t()('articleOrigin') }}</dt>
              <dd>{{ origin }}</dd>
            }
            @if (known.netWeightKg; as weight) {
              <dt>{{ t()('articleNetWeightShort') }}</dt>
              <dd>{{ weightText(weight) }}</dd>
            }
            @if (known.updatedAt; as at) {
              <dt>{{ t()('articleCommercialChanged') }}</dt>
              <dd>
                <time [attr.datetime]="at">{{ date(at) }}</time>
              </dd>
            }
          </dl>
          @if (breakLists().length) {
            <div class="price-breaks">
              @for (list of breakLists(); track list.key) {
                <div class="min-w-0">
                  <h3
                    [id]="'article-breaks-' + list.key"
                    class="mt-4 mb-2 text-sm font-semibold"
                  >
                    {{ list.title }}
                  </h3>
                  <nabs-record-list
                    [caption]="list.title"
                    [hideCaption]="true"
                    [phoneSort]="false"
                    [columns]="breakColumns()"
                    [rows]="list.rows"
                    key="from"
                  />
                </div>
              }
            </div>
          }
        }
      }
      @if (editing()) {
        <form
          class="form-width mt-4 grid gap-4"
          [formGroup]="form"
          (ngSubmit)="save()"
        >
          @if (api.canRenameArticles()) {
            <div class="field">
              <label hlmLabel for="article-commercial-name">{{
                t()('name')
              }}</label>
              <input
                hlmInput
                id="article-commercial-name"
                formControlName="name"
                autocomplete="off"
                required
              />
            </div>
          }
          @if (canPrice()) {
            <div class="field">
              <label hlmLabel for="article-commercial-kind">{{
                t()('articleKind')
              }}</label>
              <hlm-native-select
                selectId="article-commercial-kind"
                class="min-w-0 max-w-full"
                formControlName="kind"
              >
                @for (kind of kinds; track kind) {
                  <option hlmNativeSelectOption [value]="kind">
                    {{ t()(kindLabels[kind]) }}
                  </option>
                }
              </hlm-native-select>
            </div>
            @if (service()) {
              <div class="field">
                <label hlmLabel for="article-commercial-unit">{{
                  t()('quotationSellAs')
                }}</label>
                <hlm-native-select
                  selectId="article-commercial-unit"
                  class="min-w-0 max-w-full"
                  formControlName="serviceUnit"
                >
                  <option hlmNativeSelectOption value="H">
                    {{ t()('quotationSellHours') }}
                  </option>
                  <option hlmNativeSelectOption value="LS">
                    {{ t()('quotationSellFlat') }}
                  </option>
                </hlm-native-select>
              </div>
            }
            @for (field of priceFields(); track field.control) {
              <div class="field">
                <label hlmLabel [for]="'article-commercial-' + field.control"
                  >{{ t()(field.label) }}
                  @if (service()) {
                    ({{ t()(flat() ? 'articleFlatRate' : 'articlePerHour') }})
                  } @else if (priceUnits()[field.control] !== 'EA') {
                    ({{ t()('articlePricePer') }}
                    {{ priceUnits()[field.control] | nabsUnit }})
                  }
                </label>
                @if (kept()[field.control]; as saved) {
                  <p class="m-0" [id]="'article-commercial-' + field.control">
                    {{ price(saved) }} · {{ t()('articlePriceKept') }}
                  </p>
                } @else {
                  <input
                    hlmInput
                    [id]="'article-commercial-' + field.control"
                    [formControlName]="field.control"
                    inputmode="decimal"
                    autocomplete="off"
                    aria-describedby="article-commercial-price-help"
                  />
                  @let rows = breaks[field.control].controls;
                  <div
                    class="break-editor"
                    role="group"
                    [attr.aria-labelledby]="
                      'article-commercial-' + field.control + '-breaks'
                    "
                  >
                    <span
                      class="text-sm font-medium"
                      [id]="'article-commercial-' + field.control + '-breaks'"
                      >{{ t()(field.breaks) }}</span
                    >
                    @if (rows.length) {
                      <table hlmTable class="w-auto">
                        <thead hlmTHead>
                          <tr hlmTr>
                            <th hlmTh scope="col" class="whitespace-normal">
                              {{ t()('articleBreakFromInput') }}
                              ({{
                                service()
                                  ? flat()
                                    ? t()('articleFlatRate')
                                    : 'h'
                                  : priceUnits()[field.control] === 'EA'
                                    ? 'EA'
                                    : (priceUnits()[field.control] | nabsUnit)
                              }})
                            </th>
                            <th hlmTh scope="col" class="whitespace-normal">
                              {{
                                t()(
                                  service() && !flat()
                                    ? 'articleBreakPriceHour'
                                    : 'articleBreakPriceInput'
                                )
                              }}
                            </th>
                            <th hlmTh scope="col" class="whitespace-normal">
                              <span class="sr-only">{{
                                t()('articleBreakActions')
                              }}</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody hlmTBody>
                          <tr hlmTr>
                            <td hlmTd>1</td>
                            <td hlmTd class="text-muted-foreground">
                              {{ t()('articleBreakSinglePrice') }}
                            </td>
                            <td hlmTd></td>
                          </tr>
                          @for (row of rows; track row; let i = $index) {
                            <tr hlmTr>
                              <td hlmTd>
                                <input
                                  hlmInput
                                  class="w-24"
                                  [formControl]="row.controls.from"
                                  inputmode="numeric"
                                  autocomplete="off"
                                  [attr.aria-label]="
                                    t()('articleBreakFromInput') +
                                    ', ' +
                                    t()('articleBreakRow') +
                                    ' ' +
                                    (i + 2)
                                  "
                                />
                              </td>
                              <td hlmTd>
                                <input
                                  hlmInput
                                  class="w-28"
                                  [formControl]="row.controls.price"
                                  inputmode="decimal"
                                  autocomplete="off"
                                  [attr.aria-label]="
                                    t()('articleBreakUnitPrice') +
                                    ', ' +
                                    t()('articleBreakRow') +
                                    ' ' +
                                    (i + 2)
                                  "
                                />
                              </td>
                              <td hlmTd>
                                <button
                                  hlmBtn
                                  variant="ghost"
                                  size="sm"
                                  type="button"
                                  [attr.aria-label]="
                                    t()('articleBreakRemoveRow') + ' ' + (i + 2)
                                  "
                                  [disabled]="busy()"
                                  (click)="removeBreak(field.control, i)"
                                >
                                  <nabs-action-icon action="delete" />
                                  <span class="max-sm:sr-only">{{
                                    t()('articleBreakRemove')
                                  }}</span>
                                </button>
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    }
                    <div>
                      <button
                        hlmBtn
                        variant="outline"
                        size="sm"
                        type="button"
                        [disabled]="busy() || rows.length >= maxBreaks"
                        (click)="addBreak(field.control)"
                      >
                        <nabs-action-icon action="create" />
                        {{ t()('articleBreakAdd') }}
                      </button>
                    </div>
                  </div>
                }
              </div>
            }
            <small
              id="article-commercial-price-help"
              class="-mt-2 text-muted-foreground"
              >{{ t()('articlePriceHelp') }}
              {{ t()('articleBreakHelp') }}</small
            >
            <!-- A service is never bought from a supplier. -->
            <div class="field" [hidden]="service()">
              <nabs-sales-customer-search
                fieldId="article-commercial-supplier"
                [role]="'supplier'"
                [label]="t()('articlePreferredSupplier')"
                [disabled]="busy()"
                (selected)="chooseSupplier($event)"
              />
              @if (chosen(); as picked) {
                <p class="m-0 text-sm">
                  <bdi>{{ picked.code }}</bdi> · <bdi>{{ picked.name }}</bdi>
                </p>
              } @else if (keepRecorded()) {
                <p class="m-0 text-sm">{{ t()('articleSupplierRecorded') }}</p>
              }
              @if (chosen() || keepRecorded()) {
                <div>
                  <button
                    hlmBtn
                    variant="ghost"
                    size="sm"
                    type="button"
                    (click)="removeSupplier()"
                  >
                    <nabs-action-icon action="remove" />
                    {{ t()('articleSupplierRemove') }}
                  </button>
                </div>
                <label hlmLabel for="article-commercial-lead-time">{{
                  t()('articleLeadTimeInput')
                }}</label>
                <input
                  hlmInput
                  id="article-commercial-lead-time"
                  formControlName="leadTime"
                  inputmode="numeric"
                  autocomplete="off"
                  aria-describedby="article-commercial-lead-help"
                />
                <small
                  id="article-commercial-lead-help"
                  class="text-muted-foreground"
                  >{{ t()('articleLeadTimeHelp') }}</small
                >
                <label hlmLabel for="article-commercial-supplier-number">{{
                  t()('articleSupplierArticleNumberInput')
                }}</label>
                <input
                  hlmInput
                  id="article-commercial-supplier-number"
                  formControlName="supplierNumber"
                  maxlength="64"
                  autocomplete="off"
                  aria-describedby="article-commercial-supplier-number-help"
                />
                <small
                  id="article-commercial-supplier-number-help"
                  class="text-muted-foreground"
                  >{{ t()('articleSupplierArticleNumberHelp') }}</small
                >
              }
            </div>
            <div class="field">
              <label hlmLabel for="article-commercial-vat">{{
                t()('articleVat')
              }}</label>
              <hlm-native-select
                selectId="article-commercial-vat"
                formControlName="vatPercent"
              >
                @for (rate of vatPercents; track rate) {
                  <option hlmNativeSelectOption [value]="rate">
                    {{ t()(vatLabels[rate]) }}
                  </option>
                }
              </hlm-native-select>
            </div>
            @if (!service()) {
              <div class="field">
                <label hlmLabel for="article-commercial-minimum">{{
                  t()(
                    stockUnit() === 'EA'
                      ? 'articleMinimumStockInput'
                      : 'articleMinimumMeasureInput'
                  )
                }}</label>
                <hlm-input-group>
                  <input
                    hlmInputGroupInput
                    id="article-commercial-minimum"
                    formControlName="minimumStock"
                    [attr.inputmode]="
                      stockUnit() === 'EA' ? 'numeric' : 'decimal'
                    "
                    autocomplete="off"
                    aria-describedby="article-commercial-minimum-help"
                  />
                  @if (stockUnit() !== 'EA') {
                    <hlm-input-group-addon align="inline-end">
                      <span hlmInputGroupText>{{
                        stockUnit() | nabsUnit
                      }}</span>
                    </hlm-input-group-addon>
                  }
                </hlm-input-group>
                <small
                  id="article-commercial-minimum-help"
                  class="text-muted-foreground"
                  >{{ t()('articleMinimumStockHelp') }}</small
                >
              </div>
              <div class="field">
                <label
                  hlmLabel
                  class="check leading-normal"
                  for="article-commercial-serial"
                >
                  <hlm-checkbox
                    inputId="article-commercial-serial"
                    formControlName="serialNumbered"
                    aria-describedby="article-commercial-serial-help"
                  />
                  {{ t()('articleSerialNumbered') }}
                </label>
                <small
                  id="article-commercial-serial-help"
                  class="text-muted-foreground"
                  >{{ t()('articleSerialNumberedHelp') }}</small
                >
              </div>
              <div class="field">
                <label
                  hlmLabel
                  class="check leading-normal"
                  for="article-commercial-lot"
                >
                  <hlm-checkbox
                    inputId="article-commercial-lot"
                    formControlName="lotTracked"
                    aria-describedby="article-commercial-lot-help"
                  />
                  {{ t()('articleLotTracked') }}
                </label>
                <small
                  id="article-commercial-lot-help"
                  class="text-muted-foreground"
                  >{{ t()('articleLotTrackedHelp') }}</small
                >
              </div>
            }
            @if (!service()) {
              <div hlmCollapsible class="grid gap-2">
                <button
                  hlmCollapsibleTrigger
                  type="button"
                  class="fold-trigger w-fit cursor-pointer"
                >
                  <svg lucideChevronRight aria-hidden="true"></svg>
                  {{ t()('articleCustoms') }}
                </button>
                <hlm-collapsible-content>
                  <div class="mt-2 grid gap-3 sm:grid-cols-3">
                    <div class="field">
                      <label hlmLabel for="article-commercial-tariff">{{
                        t()('articleTariffNumber')
                      }}</label>
                      <input
                        hlmInput
                        id="article-commercial-tariff"
                        formControlName="tariffNumber"
                        inputmode="numeric"
                        maxlength="14"
                        autocomplete="off"
                        aria-describedby="article-commercial-tariff-help"
                      />
                      <small
                        id="article-commercial-tariff-help"
                        class="text-muted-foreground"
                        >{{ t()('articleTariffNumberHelp') }}</small
                      >
                    </div>
                    <div class="field">
                      <label hlmLabel for="article-commercial-origin">{{
                        t()('articleOrigin')
                      }}</label>
                      <input
                        hlmInput
                        id="article-commercial-origin"
                        formControlName="originCountry"
                        maxlength="2"
                        autocomplete="off"
                        aria-describedby="article-commercial-origin-help"
                      />
                      <small
                        id="article-commercial-origin-help"
                        class="text-muted-foreground"
                        >{{ t()('articleOriginHelp') }}</small
                      >
                    </div>
                    <div class="field">
                      <label hlmLabel for="article-commercial-weight">{{
                        t()('articleNetWeight')
                      }}</label>
                      <input
                        hlmInput
                        id="article-commercial-weight"
                        formControlName="netWeight"
                        inputmode="decimal"
                        autocomplete="off"
                      />
                    </div>
                  </div>
                </hlm-collapsible-content>
              </div>
            }
          }
          <div class="flex flex-wrap gap-2">
            @if (outdated()) {
              <button hlmBtn type="button" (click)="reloadArticle.emit()">
                <nabs-action-icon action="retry" />
                {{ t()('retryArticle') }}
              </button>
            } @else {
              <button hlmBtn type="submit" [disabled]="busy()">
                <nabs-action-icon action="save" />
                {{ t()('articleCommercialSave') }}
              </button>
            }
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="cancel()"
              [disabled]="busy()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
          </div>
        </form>
      }
      <nabs-feedback
        [tone]="
          message() === 'busy' || message() === 'articleCommercialSaved'
            ? 'neutral'
            : 'error'
        "
        [message]="feedback()"
      />
    </nabs-section>
  `,
  styles: `
    .field {
      display: grid;
      gap: var(--space-2);
      grid-template-columns: minmax(0, 1fr);
    }
    .field small {
      margin: 0;
    }
    .check {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      font-weight: 500;
      margin: 0;
    }
    .check input {
      inline-size: 1.1rem;
      block-size: 1.1rem;
      min-height: 0;
      margin: 0;
      padding: 0;
      flex: none;
    }
    fieldset {
      margin: 0;
    }
    .break-editor {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
      padding-inline-start: var(--space-3);
      border-inline-start: var(--border-width) solid var(--edge);
    }
    /* Wide enough for RecordList's table layout; a phone shows cards. */
    .price-breaks {
      display: grid;
      max-inline-size: 36rem;
    }
  `,
})
export class ArticleCommercialFacts {
  readonly article = input.required<Article>();
  /** The Article after a save, with the revision Master Data assigned. */
  readonly refreshedArticle = output<Article>();
  /** Someone else changed the Article: it has to be read again. */
  readonly reloadArticle = output<void>();
  /** The kind of article once read, so the page can leave out what does not apply. */
  readonly kind = output<ArticleKind | null>();
  /** The sales price as shown, for the key figures of the article. */
  readonly priced = output<string | null>();
  protected readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly kinds = articleKinds;
  protected readonly kindLabels = articleKindLabels;
  protected readonly partnersRoute = partnersRoute;
  protected readonly format = inject(Values).format;
  private readonly prices = inject(CompanyPrices);
  protected readonly maxBreaks = maxPriceBreaks;
  // Who may not see purchase prices does not send one: Master Data keeps it.
  protected readonly priceFields = computed(() =>
    (
      [
        {
          control: 'salesPrice',
          label: this.prices.includeVat()
            ? 'articleSalesPriceInputGross'
            : 'articleSalesPriceInput',
          breaks: 'articleSalesBreaks',
        },
        {
          control: 'purchasePrice',
          label: 'articlePurchasePriceInput',
          breaks: 'articlePurchaseBreaks',
        },
      ] as const
    ).filter(
      (field) =>
        field.control === 'salesPrice' || this.api.canSeePurchasePrices(),
    ),
  );
  // Quantity breaks being edited, one list per price.
  protected readonly breaks: Record<PriceField, FormArray<BreakRowForm>> = {
    salesPrice: new FormArray<BreakRowForm>([]),
    purchasePrice: new FormArray<BreakRowForm>([]),
  };
  private readonly read = signal<CommercialRead | 'loading' | 'unavailable'>(
    'loading',
  );
  protected readonly facts = computed(() => {
    const read = this.read();
    return typeof read === 'object' ? read : null;
  });
  protected readonly state = computed(() => {
    const read = this.read();
    return read === null ? 'none' : typeof read === 'object' ? 'ready' : read;
  });
  protected readonly supplier = signal<Supplier | null>(null);
  readonly editing = signal(false);
  protected readonly outdated = signal(false);
  /** The Article after its new name was saved, until the rest is saved too. */
  private readonly renamed = signal<Article | null>(null);
  /** What the price fields said when editing began. */
  private untouched = '';
  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  // Master Data's reason for a refusal it did not explain in known terms.
  private readonly detail = signal<string | null>(null);
  protected readonly feedback = computed(() => {
    const message = this.message();
    if (!message) return '';
    const detail = this.detail();
    return detail
      ? `${this.t()(message)} ${this.t()('articleCommercialReason')}: ${detail}`
      : this.t()(message);
  });
  /** The saved prices by quantity, only for a price that has breaks. */
  protected readonly breakLists = computed(() => {
    const facts = this.facts();
    if (!facts) return [];
    const lists = [
      {
        key: 'sales',
        title: this.format().priceLabel(
          'articleSalesBreaksTitle',
          facts.salesPriceIncludesVat,
        ),
        price: facts.salesPrice,
        breaks: facts.salesPriceBreaks,
      },
      {
        key: 'purchase',
        title: this.t()('articlePurchaseBreaksTitle'),
        price: facts.purchasePrice,
        breaks: facts.purchasePriceBreaks,
      },
    ];
    return lists
      .filter((list) => list.breaks.length)
      .map((list) => ({
        key: list.key,
        title: list.title,
        rows: [
          ...(list.price
            ? [{ from: '1', unit: list.price.per.unit, price: list.price }]
            : []),
          ...list.breaks.map((step): BreakRow => ({
            from: step.from.value,
            unit: step.from.unit,
            price: step.price,
          })),
        ],
      }));
  });
  protected readonly breakColumns = computed((): RecordColumn<BreakRow>[] => {
    const t = this.t();
    const format = this.format();
    return [
      {
        key: 'from',
        label: t('articleBreakFrom'),
        header: true,
        value: (row) => format.quantity(row.from, row.unit),
      },
      {
        key: 'price',
        label: t('articleBreakUnitPrice'),
        numeric: true,
        value: (row) =>
          format.unitPrice(
            row.price.amount,
            row.price.per.value,
            row.price.per.unit,
            row.price.currency,
          ),
      },
    ];
  });
  protected readonly chosen = signal<Supplier | null>(null);
  // The recorded supplier stays unless the actor removes or replaces it.
  protected readonly vatPercents = vatPercents;
  protected readonly vatLabels = vatLabels;
  protected readonly keepRecorded = signal(false);
  /** What the article is counted in; its prices are for one of it. */
  protected readonly stockUnit = signal('EA');
  /** A saved price keeps its unit, a new one is per stock unit. */
  protected readonly priceUnits = computed(() => {
    const facts = this.facts();
    const unit = (price: CommercialPrice | null | undefined) =>
      price && isEurPerEach(price) ? 'EA' : this.stockUnit();
    return {
      salesPrice: unit(facts?.salesPrice),
      purchasePrice: unit(facts?.purchasePrice),
    };
  });
  // Prices outside EUR per 1 of that unit cannot be edited here and are sent
  // unchanged.
  protected readonly kept = signal<{
    salesPrice: CommercialPrice | null;
    purchasePrice: CommercialPrice | null;
  }>({ salesPrice: null, purchasePrice: null });
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    kind: new FormControl<ArticleKind>('goods', { nonNullable: true }),
    // A service is sold by the hour or as a flat rate.
    serviceUnit: new FormControl<'H' | 'LS'>('H', { nonNullable: true }),
    salesPrice: new FormControl('', { nonNullable: true }),
    purchasePrice: new FormControl('', { nonNullable: true }),
    leadTime: new FormControl('', { nonNullable: true }),
    supplierNumber: new FormControl('', { nonNullable: true }),
    vatPercent: new FormControl<VatPercent>('19', { nonNullable: true }),
    minimumStock: new FormControl('', { nonNullable: true }),
    serialNumbered: new FormControl(false, { nonNullable: true }),
    lotTracked: new FormControl(false, { nonNullable: true }),
    tariffNumber: new FormControl('', { nonNullable: true }),
    originCountry: new FormControl('', { nonNullable: true }),
    netWeight: new FormControl('', { nonNullable: true }),
  });
  // Services are priced per hour and have no preferred supplier.
  protected readonly service = toSignal(
    this.form.controls.kind.valueChanges.pipe(
      map((kind) => kind === 'service'),
    ),
    { initialValue: false },
  );
  protected readonly flat = toSignal(
    this.form.controls.serviceUnit.valueChanges.pipe(
      map((unit) => unit === 'LS'),
    ),
    { initialValue: false },
  );
  protected readonly canWrite = computed(
    () =>
      this.api.freshCredential() &&
      (this.api.grant()?.permissions.includes(articleCommercialWrite) ?? false),
  );
  /** Prices that could not be read cannot be replaced either. */
  protected readonly canPrice = computed(
    () =>
      this.canWrite() && (this.state() === 'ready' || this.state() === 'none'),
  );
  readonly canEdit = computed(
    () =>
      this.state() !== 'loading' &&
      (this.api.canRenameArticles() || this.canPrice()),
  );
  protected readonly scopeQuery = computed(() => {
    const grant = this.api.grant();
    return grant
      ? { tenant: grant.tenant_id, organization: grant.organization_id }
      : {};
  });
  private controller?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
    effect(() => {
      const facts = this.facts();
      if (this.state() === 'loading') return;
      this.kind.emit(facts?.kind ?? null);
      this.priced.emit(
        facts?.salesPrice
          ? this.price(facts.salesPrice) +
              (facts.salesPriceIncludesVat ? ` ${this.t()('inclVat')}` : '')
          : null,
      );
    });
    effect(() => {
      const { id, revision } = this.article();
      this.api.scopedContext();
      untracked(() => void this.load(id, revision));
    });
    const clear = () => {
      if (this.busy()) return;
      this.message.set(null);
      this.detail.set(null);
    };
    this.form.valueChanges.subscribe(clear);
    for (const rows of Object.values(this.breaks))
      rows.valueChanges.subscribe(clear);
  }

  private async load(id: string, revision: number) {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.busy.set(false);
    this.close();
    this.supplier.set(null);
    this.read.set('loading');
    const headers = this.api.requestHeaders();
    const [result, unit] = await Promise.all([
      readArticleCommercial(id, headers, controller.signal),
      // Only who sets prices needs to know what they are for.
      this.canWrite() ? readStockUnit(id, headers, controller.signal) : 'EA',
    ]);
    if (controller.signal.aborted) return;
    // Work is not stocked; made goods, it is counted in pieces.
    this.stockUnit.set(['H', 'LS'].includes(unit) ? 'EA' : unit);
    // A read of another revision is not this Article's reviewed state.
    if (result.kind !== 'ready' || result.article.revision !== revision) {
      this.read.set('unavailable');
      return;
    }
    this.show(result.commercial, controller);
  }

  private show(commercial: CommercialRead, controller: AbortController) {
    this.read.set(commercial);
    const preferred =
      typeof commercial === 'object' ? commercial?.preferredSupplier : null;
    if (!preferred || !this.api.canReadPartners()) return;
    void readPartner(
      this.api.requestHeaders(),
      controller.signal,
      preferred.partnerId,
    ).then((result) => {
      if (!controller.signal.aborted && result.kind === 'ready')
        this.supplier.set(result.partner);
    });
  }

  protected price(value: CommercialPrice | null) {
    if (!value) return this.t()('articleCommercialNotSet');
    const amount = new Intl.NumberFormat(this.preferences.locale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(Number(value.amount));
    if (value.per.unit === 'H' && value.per.value === '1')
      return `${value.currency} ${amount} ${this.t()('articlePerHour')}`;
    if (value.per.unit === 'LS' && value.per.value === '1')
      return `${value.currency} ${amount} ${this.t()('articleFlatRate')}`;
    const { value: per, unit } = value.per;
    const basis = unitName(this.preferences.locale(), unit);
    return `${value.currency} ${amount} ${this.t()('articlePricePer')} ${per === '1' ? basis : `${per} ${basis}`}`;
  }

  protected count(value: number) {
    return new Intl.NumberFormat(this.preferences.locale()).format(value);
  }

  protected date(value: string) {
    return new Intl.DateTimeFormat(this.preferences.locale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  /** One form for the name, the prices and the supplier. */
  edit() {
    if (!this.canEdit() || this.editing()) return;
    this.startEdit();
    this.untouched = JSON.stringify(this.input(this.facts()));
    requestAnimationFrame(() =>
      document
        .getElementById(
          this.api.canRenameArticles()
            ? 'article-commercial-name'
            : 'article-commercial-kind',
        )
        ?.focus(),
    );
  }

  private close() {
    this.editing.set(false);
    this.outdated.set(false);
    this.renamed.set(null);
  }

  private startEdit() {
    const facts = this.facts();
    const flat = [facts?.salesPrice, facts?.purchasePrice].some(
      (price) => price?.per.unit === 'LS',
    );
    const serviceUnit = flat ? 'LS' : 'H';
    const own = (field: PriceField) => {
      const price = facts?.[field];
      const unit =
        facts?.kind === 'service' ? serviceUnit : this.priceUnits()[field];
      return price && isEurPerEach(price, unit) ? price : null;
    };
    const editable = (field: PriceField) => {
      const price = own(field);
      return price ? shownDecimal(price.amount, this.preferences.german()) : '';
    };
    const foreign = (field: PriceField) =>
      own(field) ? null : (facts?.[field] ?? null);
    this.kept.set({
      salesPrice: foreign('salesPrice'),
      purchasePrice: foreign('purchasePrice'),
    });
    this.form.reset({
      name: this.article().name,
      kind: facts?.kind ?? 'goods',
      serviceUnit,
      salesPrice: editable('salesPrice'),
      purchasePrice: editable('purchasePrice'),
      leadTime:
        facts?.preferredSupplier != null
          ? String(facts.preferredSupplier.leadTimeDays)
          : '',
      supplierNumber: facts?.preferredSupplier?.supplierArticleNumber ?? '',
      vatPercent: facts?.vatPercent ?? '19',
      minimumStock: quantityInput(
        facts?.minimumStock?.value ?? '',
        this.preferences.locale(),
      ),
      serialNumbered: facts?.serialNumbered ?? false,
      lotTracked: facts?.lotTracked ?? false,
      tariffNumber: facts?.tariffNumber ?? '',
      originCountry: facts?.originCountry ?? '',
      netWeight: facts?.netWeightKg
        ? shownDecimal(facts.netWeightKg, this.preferences.german())
        : '',
    });
    const fill = (field: PriceField, steps: PriceBreak[] | undefined) => {
      const rows = this.breaks[field];
      rows.clear({ emitEvent: false });
      // Breaks of a kept price stay as saved and are not edited here.
      if (this.kept()[field]) return;
      for (const step of steps ?? []) {
        const row = breakRow();
        row.setValue({
          from: quantityInput(step.from.value, this.preferences.locale()),
          price: shownDecimal(step.price.amount, this.preferences.german()),
        });
        rows.push(row, { emitEvent: false });
      }
    };
    fill('salesPrice', facts?.salesPriceBreaks);
    fill('purchasePrice', facts?.purchasePriceBreaks);
    this.chosen.set(facts?.preferredSupplier ? this.supplier() : null);
    this.keepRecorded.set(!!facts?.preferredSupplier && !this.supplier());
    this.message.set(null);
    this.editing.set(true);
  }

  protected cancel() {
    const renamed = this.renamed();
    this.close();
    this.message.set(null);
    this.detail.set(null);
    if (renamed) this.refreshedArticle.emit(renamed);
  }

  protected addBreak(field: PriceField) {
    const rows = this.breaks[field];
    if (rows.length < maxPriceBreaks) rows.push(breakRow());
  }

  protected removeBreak(field: PriceField, index: number) {
    this.breaks[field].removeAt(index);
  }

  protected chooseSupplier(partner: PartnerReference) {
    // Another supplier has its own article number.
    if (partner.id.toLowerCase() !== this.chosen()?.id.toLowerCase())
      this.form.controls.supplierNumber.reset('');
    this.chosen.set(partner);
    this.keepRecorded.set(false);
  }

  protected removeSupplier() {
    this.chosen.set(null);
    this.keepRecorded.set(false);
    this.form.controls.leadTime.reset('');
    this.form.controls.supplierNumber.reset('');
  }

  // The breaks to send for a price: omitted (kept) when nothing was or is
  // set, else the complete ascending list, or why the rows cannot be sent.
  private steps(
    field: PriceField,
    price: CommercialPrice | null,
    stored: PriceBreak[],
  ): PriceBreak[] | undefined | Message {
    if (this.kept()[field]) return undefined;
    const rows = this.breaks[field]
      .getRawValue()
      .map((row) => ({ from: row.from.trim(), price: row.price.trim() }))
      .filter((row) => row.from || row.price);
    if (!rows.length) return stored.length ? [] : undefined;
    if (!price) return 'articleBreaksNeedPrice';
    if (rows.length > maxPriceBreaks) return 'articleBreaksMax';
    const { unit } = price.per;
    let previous = 1;
    const steps: PriceBreak[] = [];
    for (const row of rows) {
      const from = /^[1-9]\d{0,8}$/.test(row.from)
        ? row.from
        : unit === this.stockUnit() && !this.service()
          ? typedQuantity(row.from, unit, this.preferences.locale())
          : null;
      if (!from) return 'articleBreakFromInvalid';
      if (Number(from) <= previous) return 'articleBreaksAscend';
      const stepPrice = eurPerEach(row.price, this.preferences.german(), unit);
      if (!stepPrice) return 'articleBreakPriceInvalid';
      previous = Number(from);
      steps.push({ from: { value: from, unit }, price: stepPrice });
    }
    return steps;
  }

  private input(facts: ArticleCommercial | null): CommercialInput | Message {
    const value = this.form.getRawValue();
    const priced = (
      control: 'salesPrice' | 'purchasePrice',
    ): CommercialPrice | null | 'invalid' => {
      const saved = this.kept()[control];
      if (saved) return saved;
      const text = value[control].trim();
      return text
        ? (eurPerEach(
            text,
            this.preferences.german(),
            value.kind === 'service'
              ? value.serviceUnit
              : this.priceUnits()[control],
          ) ?? 'invalid')
        : null;
    };
    const sales = priced('salesPrice');
    const purchase = priced('purchasePrice');
    if (sales === 'invalid' || purchase === 'invalid')
      return 'articleCommercialInvalid';
    const salesSteps = this.steps(
      'salesPrice',
      sales,
      facts?.salesPriceBreaks ?? [],
    );
    if (typeof salesSteps === 'string') return salesSteps;
    const purchaseSteps = this.steps(
      'purchasePrice',
      purchase,
      facts?.purchasePriceBreaks ?? [],
    );
    if (typeof purchaseSteps === 'string') return purchaseSteps;
    const partnerId =
      this.chosen()?.id.toLowerCase() ??
      (this.keepRecorded() ? facts?.preferredSupplier?.partnerId : undefined);
    let supplier: CommercialInput['preferred_supplier'];
    if (partnerId && value.kind !== 'service') {
      const days = value.leadTime.trim();
      if (!/^(?:\d|[1-9]\d|[12]\d\d|3[0-5]\d|36[0-5])$/.test(days))
        return 'articleCommercialInvalid';
      const number = value.supplierNumber.trim();
      if (number && !isSupplierArticleNumber(number))
        return 'articleCommercialInvalid';
      supplier = {
        partner_id: partnerId,
        lead_time_days: Number(days),
        ...(number ? { supplier_article_number: number } : {}),
      };
    }
    // Empty clears the minimum; a service is never stocked.
    const typed = value.kind === 'service' ? '' : value.minimumStock.trim();
    const unit = this.stockUnit();
    const minimum = /^(?:0|[1-9]\d{0,8})$/.test(typed)
      ? typed
      : typedQuantity(typed, unit, this.preferences.locale());
    if (typed && !minimum) return 'articleCommercialInvalid';
    const customs = this.customs(facts);
    if (typeof customs === 'string') return customs;
    return {
      kind: value.kind,
      vat_percent: value.vatPercent,
      minimum_stock: minimum ? { value: minimum, unit } : null,
      // A service never ships, so it has no serial numbers.
      serial_numbered: value.kind !== 'service' && value.serialNumbered,
      lot_tracked: value.kind !== 'service' && value.lotTracked,
      ...(sales ? { sales_price: sales } : {}),
      ...(purchase ? { purchase_price: purchase } : {}),
      ...(salesSteps ? { sales_price_breaks: salesSteps } : {}),
      ...(purchaseSteps ? { purchase_price_breaks: purchaseSteps } : {}),
      ...(supplier ? { preferred_supplier: supplier } : {}),
      ...customs,
    };
  }

  /** The customs details that changed; a service never crosses a border. */
  private customs(
    facts: ArticleCommercial | null,
  ):
    | Pick<
        CommercialInput,
        'tariff_number' | 'origin_country' | 'net_weight_kg'
      >
    | Message {
    const value = this.form.getRawValue();
    const typed = (text: string) =>
      value.kind === 'service' ? null : text.trim() || null;
    const tariff = typed(value.tariffNumber)?.replace(/[\s.]/g, '') || null;
    const origin = typed(value.originCountry)?.toUpperCase() ?? null;
    const typedWeight = typed(value.netWeight);
    const weight =
      typedWeight && typedDecimal(typedWeight, this.preferences.german(), 3);
    if (
      (tariff && !customsPatterns.tariffNumber.test(tariff)) ||
      (origin && !customsPatterns.originCountry.test(origin)) ||
      (typedWeight && !(weight && customsPatterns.netWeightKg.test(weight)))
    )
      return 'articleCustomsInvalid';
    return {
      ...(tariff === (facts?.tariffNumber ?? null)
        ? {}
        : { tariff_number: tariff }),
      ...(origin === (facts?.originCountry ?? null)
        ? {}
        : { origin_country: origin }),
      ...(weight === (facts?.netWeightKg ?? null)
        ? {}
        : { net_weight_kg: weight }),
    };
  }

  protected weightText(weight: string) {
    return `${shownDecimal(weight, this.preferences.german())}\u00a0kg`;
  }

  protected async save() {
    if (this.busy() || this.outdated() || !this.api.credentialStillCurrent())
      return;
    const before = this.renamed() ?? this.article();
    const name = this.api.canRenameArticles()
      ? this.form.controls.name.value.trim()
      : before.name;
    this.detail.set(null);
    // The empty name is marked and counted by the form.
    if (blank(name)) return;
    if (Array.from(name).length > 120 || /\p{Cc}/u.test(name)) {
      this.message.set('articleRenameInvalid');
      return;
    }
    const input = this.canPrice() ? this.input(this.facts()) : null;
    if (typeof input === 'string') {
      this.message.set(input);
      return;
    }
    const priced =
      !!input &&
      (JSON.stringify(input) !== this.untouched ||
        (!this.facts() && name === this.article().name));
    const controller = this.controller;
    if (!controller) return;
    this.busy.set(true);
    this.message.set('busy');
    const article =
      name === before.name ? before : await this.rename(before, name);
    if (controller.signal.aborted) return;
    if (!article) {
      this.busy.set(false);
      return;
    }
    if (!priced) {
      this.saved(article);
      return;
    }
    const result = await setArticleCommercial(
      article,
      input,
      this.api.requestHeaders(),
      controller.signal,
    );
    if (controller.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'saved') {
      this.show(result.commercial, controller);
      this.saved(result.article);
      return;
    }
    if (result.kind === 'invalid') {
      // A known reason reads in the actor's language; another is shown as
      // Master Data gave it.
      const known = result.detail ? breakDetails[result.detail] : undefined;
      this.message.set(known ?? 'articleCommercialInvalid');
      this.detail.set(known ? null : result.detail);
      return;
    }
    this.message.set(
      result.kind === 'conflict'
        ? 'articleCommercialConflict'
        : result.kind === 'denied'
          ? 'articleCommercialDenied'
          : result.kind === 'missing'
            ? 'missing'
            : 'unavailable',
    );
    this.outdated.set(result.kind === 'conflict');
  }

  private saved(article: Article) {
    this.busy.set(false);
    this.close();
    this.message.set('articleCommercialSaved');
    // The parent shows the new revision; it re-reads nothing else.
    if (article !== this.article()) this.refreshedArticle.emit(article);
  }

  /** The Article under its new name as Master Data returns it, or null with
   * the reason shown. A lost answer counts only once it is read back. */
  private async rename(article: Article, name: string) {
    const context = this.api.scopedContext();
    const current = () => context === this.api.scopedContext();
    const saved = await this.api.rename(article, name);
    if (!current()) return null;
    if ('error' in saved && saved.error !== 'unavailable') {
      this.message.set(saved.error);
      this.outdated.set(saved.error !== 'invalid');
      return null;
    }
    const readback = await this.api.get(article.id);
    if (!current()) return null;
    if (
      'article' in readback &&
      readback.article.sku === article.sku &&
      readback.article.revision === article.revision + 1 &&
      readback.article.name === name
    ) {
      this.renamed.set(readback.article);
      return readback.article;
    }
    this.message.set('articleRenameUnverified');
    this.outdated.set(true);
    return null;
  }
}
