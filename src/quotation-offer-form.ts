import { DateField } from './date-field';
import { ActionIcon, type ActionName } from './action-icon';
import { blank, RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmComboboxImports } from '@spartan-ng/helm/combobox';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import type { PartnerReference } from './partner-api';
import { CompanyPrices } from './company-prices';
import { Preferences } from './preferences';
import { lineTotal, Values } from './values';
import { DeliveryAbroadNote } from './delivery-abroad';
import { SalesCustomerSearch } from './sales-customer-search';
import {
  isLineQuantity,
  readPlanningProducts,
  type LineUnit,
} from './sales-api';
import { DocumentTextEditor } from './document-text-editor';
import { canonicalText, textProblem } from './document-text';
import {
  canonicalPercent,
  canonicalUnitPrice,
  findSellableArticle,
  isQuotationRevision,
  isQuotationSku,
  maxQuotationLines,
  type QuotationLine,
  type QuotationLineInput,
  type QuotationOffer,
  type QuotationOfferInput,
  suggestArticles,
  type SellableArticle,
} from './sales-quotation-api';
import { Feedback } from './ui';
import { shownDecimal, typedDecimal } from './typed-number';
import { entryProblem, focusField } from './entry-problem';

interface Product {
  sku: string;
  // Empty for a Master Data article sold without a product revision.
  revision: string;
  name: string;
  price_eur: string | null;
}

type ArticleStatus =
  'busy' | 'quotationArticleDenied' | 'quotationArticleUnavailable';

type Customer = Pick<PartnerReference, 'id' | 'code' | 'name'>;

/** What a customer's mail asks for, filled in for the person to check. */
export type QuotationPrefill = {
  customer: Customer | null;
  lines: { sku: string; pieces: string }[];
};

// Typing pauses this long before the owner is asked.
const searchDelay = 250;

/** The product choice of a free line: a service that is no article. */
const free = '@';

type LineForm = FormGroup<{
  product: FormControl<string>;
  pieces: FormControl<string>;
  price: FormControl<string>;
  discount: FormControl<string>;
  // How a service is sold: by the hour or as a flat rate. Goods: EA.
  unit: FormControl<LineUnit>;
  text: FormControl<string>;
  // What the customer reads: required for a free line, else it replaces the
  // article's name.
  title: FormControl<string>;
}>;

const lineForm = (line?: QuotationLine, german = false): LineForm =>
  new FormGroup({
    product: new FormControl(
      line ? `${line.sku}@${line.product_revision ?? ''}` : '',
      { nonNullable: true, validators: Validators.required },
    ),
    // One piece is the usual start; the person changes it when needed.
    pieces: new FormControl(shownDecimal(line?.pieces ?? '1', german), {
      nonNullable: true,
      validators: Validators.required,
    }),
    // Empty: Sales prices the line from the catalog when it saves. A saved
    // catalog price is shown beside the field, never copied into an override;
    // a price the person entered stays theirs.
    price: new FormControl(
      line?.manual_price ? shownDecimal(line.unit_price, german) : '',
      { nonNullable: true },
    ),
    discount: new FormControl(shownDecimal(line?.discount_percent, german), {
      nonNullable: true,
    }),
    unit: new FormControl<LineUnit>(line?.unit ?? 'EA', { nonNullable: true }),
    text: new FormControl(line?.text ?? '', { nonNullable: true }),
    title: new FormControl(line?.own_title ? line.name : '', {
      nonNullable: true,
    }),
  });

/** A service of an invoice without an order, by the hour until its article
 * says otherwise. */
const serviceLine = () => {
  const line = lineForm();
  line.controls.unit.setValue('H');
  return line;
};

const freeLine = () => {
  const line = lineForm();
  line.patchValue({ product: free, unit: 'LS' });
  return line;
};

// The actor chooses the customer and the lines: released product revisions,
// quantities and optional prices and discounts. Sales resolves the customer
// profile and catalog prices and computes every amount itself.
@Component({
  selector: 'nabs-quotation-offer-form',
  imports: [
    DeliveryAbroadNote,
    DateField,
    RequiredFields,
    ActionIcon,
    DocumentTextEditor,
    Feedback,
    HlmButtonImports,
    HlmComboboxImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    ReactiveFormsModule,
    HlmCardImports,
    NgTemplateOutlet,
    SalesCustomerSearch,
  ],
  template: `
    <form
      [class]="
        page()
          ? 'new-record'
          : 'grid min-w-0 gap-4 rounded-lg border bg-card p-4 text-card-foreground'
      "
      [formGroup]="form"
      (ngSubmit)="submit()"
    >
      <ng-template #customerPart>
        @if (
          api.freshCredential() && api.canReadPartners() && !keepCustomer()
        ) {
          <nabs-sales-customer-search
            [attr.data-chosen]="customer()?.id"
            [fieldId]="headingId() + '-customer'"
            [label]="t()('salesCustomerDiscovery')"
            [initial]="customer()"
            [creatable]="true"
            [disabled]="busy()"
            [required]="customerNeeded()"
            (selected)="customer.set($event)"
            (cleared)="customer.set(null)"
          />
        } @else {
          <p class="m-0">
            <strong>{{ t()('customer') }}:</strong>&ngsp;
            @if (customer(); as chosen) {
              <bdi>{{ chosen.code }}</bdi> · <bdi>{{ chosen.name }}</bdi>
            } @else {
              {{ t()('quotationCustomerOpen') }}
            }
          </p>
        }
        <nabs-delivery-abroad [customerId]="customer()?.id" />
      </ng-template>
      <ng-template #linesPart>
        <div formArrayName="lines" class="grid gap-3 @2xl:gap-0">
          <!-- On wide forms the lines read as a document table. -->
          <div
            aria-hidden="true"
            class="hidden gap-x-3 border-b pb-1 text-xs font-medium text-muted-foreground @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_7.75rem_9rem_5.5rem_var(--action-height)]"
          >
            <span>{{ t()('quotationLineProduct') }}</span>
            <span>{{
              t()(anyService() ? 'salesQuantity' : 'planningPieces')
            }}</span>
            <span>{{ format().priceLabel('salesUnitPrice', gross()) }}</span>
            <span>{{ t()('quotationLineDiscount') }}</span>
          </div>
          @for (line of lines.controls; track line; let i = $index) {
            @let id = headingId() + '-line-' + i;
            <fieldset
              class="m-0 grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 rounded-md border border-border p-3 @md:grid-cols-3 @2xl:rounded-none @2xl:border-0 @2xl:border-b @2xl:px-0 @2xl:py-2 @2xl:grid-cols-[minmax(0,1fr)_7.75rem_9rem_5.5rem_var(--action-height)]"
              [formGroupName]="i"
            >
              <legend class="px-1 text-sm font-semibold @2xl:sr-only">
                {{ t()('quotationLine') }} {{ i + 1 }}
              </legend>
              <div
                class="mb-2 grid min-w-0 gap-2 @md:col-span-3 @2xl:col-span-1 @2xl:mb-0"
              >
                @if (freeAt(i) || line.controls.title.value) {
                  <label hlmLabel class="@2xl:sr-only" [for]="id + '-title'">{{
                    t()('quotationLineTitle')
                  }}</label>
                  <input
                    hlmInput
                    [id]="id + '-title'"
                    formControlName="title"
                    maxlength="120"
                    autocomplete="off"
                    [placeholder]="t()('quotationLineTitle')"
                    [required]="freeAt(i)"
                  />
                }
                @if (!freeAt(i)) {
                  <label
                    hlmLabel
                    class="@2xl:sr-only"
                    [for]="id + '-product'"
                    >{{ t()('planningProduct') }}</label
                  >
                  <hlm-combobox
                    [attr.data-chosen]="line.controls.product.value || null"
                    formControlName="product"
                    [itemToString]="productLabel"
                    [filter]="serverFiltered"
                    (searchChange)="findArticle(line, $event)"
                    (keydown.escape)="keepArticle(line)"
                  >
                    <hlm-combobox-input
                      class="min-h-(--control) max-[761px]:min-h-[44px]"
                      [inputId]="id + '-product'"
                      [placeholder]="t()('quotationFindArticle')"
                      [required]="true"
                      [triggerAriaLabel]="t()('quotationChooseProduct')"
                    />
                    <hlm-combobox-content
                      *hlmComboboxPortal
                      class="min-w-[min(28rem,90vw)]"
                    >
                      @if (articleStatus(); as status) {
                        <hlm-combobox-status>{{
                          t()(status)
                        }}</hlm-combobox-status>
                      } @else {
                        <hlm-combobox-empty>{{
                          t()(
                            searched(line)
                              ? 'quotationNoProductMatch'
                              : 'lookupType'
                          )
                        }}</hlm-combobox-empty>
                      }
                      <div hlmComboboxList>
                        @for (item of matches(line); track item.key) {
                          <hlm-combobox-item [value]="item.key">{{
                            item.label
                          }}</hlm-combobox-item>
                        }
                      </div>
                    </hlm-combobox-content>
                  </hlm-combobox>
                }
              </div>
              <div
                class="grid gap-2 @md:row-span-3 @md:grid-rows-subgrid @2xl:row-span-1 @2xl:grid-rows-none @2xl:content-start"
              >
                <label hlmLabel class="@2xl:sr-only" [for]="id + '-pieces'">{{
                  t()(quantityLabels[unitOf(i)])
                }}</label>
                <input
                  hlmInput
                  [id]="id + '-pieces'"
                  formControlName="pieces"
                  required
                  [attr.inputmode]="unitOf(i) === 'H' ? 'decimal' : 'numeric'"
                  autocomplete="off"
                  [aria-describedby]="headingId() + '-pieces-help'"
                />
                @if (serviceAt(i)) {
                  <hlm-native-select
                    formControlName="unit"
                    [selectId]="id + '-unit'"
                    [aria-label]="t()('quotationSellAs')"
                  >
                    <option hlmNativeSelectOption value="H">
                      {{ t()('quotationSellHours') }}
                    </option>
                    <option hlmNativeSelectOption value="LS">
                      {{ t()('quotationSellFlat') }}
                    </option>
                  </hlm-native-select>
                }
              </div>
              <div
                class="grid gap-2 @md:row-span-3 @md:grid-rows-subgrid @2xl:row-span-1 @2xl:grid-rows-none @2xl:content-start"
              >
                <label hlmLabel class="@2xl:sr-only" [for]="id + '-price'">{{
                  t()(
                    priceNeeded(i)
                      ? 'quotationUnitPriceRequired'
                      : gross()
                        ? 'quotationUnitPriceInputGross'
                        : 'quotationUnitPriceInput'
                  )
                }}</label>
                <input
                  hlmInput
                  [id]="id + '-price'"
                  formControlName="price"
                  [required]="priceNeeded(i)"
                  inputmode="decimal"
                  autocomplete="off"
                  [aria-describedby]="
                    headingId() +
                    '-price-help' +
                    (priceNote(i) ? ' ' + id + '-price-note' : '')
                  "
                />
                @if (priceNote(i); as note) {
                  <small
                    class="text-sm text-muted-foreground @2xl:text-xs"
                    [id]="id + '-price-note'"
                    >{{ note }}</small
                  >
                }
              </div>
              <div
                class="grid gap-2 @md:row-span-3 @md:grid-rows-subgrid @2xl:row-span-1 @2xl:grid-rows-none @2xl:content-start"
              >
                <label hlmLabel class="@2xl:sr-only" [for]="id + '-discount'">{{
                  t()('quotationLineDiscountInput')
                }}</label>
                <input
                  hlmInput
                  [id]="id + '-discount'"
                  formControlName="discount"
                  inputmode="decimal"
                  autocomplete="off"
                  [aria-describedby]="headingId() + '-discount-help'"
                />
              </div>
              @if (lines.length > 1) {
                @let remove = t()('quotationRemoveLine') + ' ' + (i + 1);
                <button
                  hlmBtn
                  size="sm"
                  class="col-span-full justify-self-end self-start @2xl:col-span-1 @2xl:w-(--action-height) @2xl:px-0"
                  variant="ghost"
                  type="button"
                  (click)="removeLine(i)"
                  [disabled]="busy()"
                  [attr.aria-label]="remove"
                  [title]="remove"
                >
                  <nabs-action-icon action="remove" />
                  <span class="@2xl:sr-only">{{
                    t()('quotationRemoveLine')
                  }}</span>
                </button>
              }
              @if (goodsAt(i)) {
                <p
                  class="col-span-full m-0 text-sm text-destructive"
                  role="alert"
                  [id]="id + '-goods'"
                >
                  {{ t()('invoiceDirectGoods') }}
                </p>
              }
              @if (total(i); as amount) {
                <p
                  class="col-span-full m-0 text-end text-sm tabular-nums"
                  [id]="id + '-total'"
                >
                  {{
                    t()(gross() ? 'quotationLineGross' : 'quotationLineNet')
                  }}:
                  <strong>{{ format().money(amount, 'EUR') }}</strong>
                </p>
              }
              <nabs-document-text-editor
                class="@md:col-span-full"
                [control]="line.controls.text"
                [inputId]="id + '-text'"
                [sku]="skuOf(i)"
                [suffix]="': ' + t()('quotationLine') + ' ' + (i + 1)"
              />
            </fieldset>
          }
        </div>
        <div class="grid gap-1 text-sm text-muted-foreground">
          <!-- The limits show with the entry they refuse. -->
          <small class="sr-only" [id]="headingId() + '-pieces-help'">
            @if (anyPieces()) {
              {{ t()('quotationPiecesHelp') }}
            }
            @if (anyService()) {
              {{ t()('quotationHoursHelp') }}
            }
          </small>
          <small [id]="headingId() + '-price-help'">{{
            t()('quotationUnitPriceHelp')
          }}</small>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            hlmBtn
            variant="outline"
            type="button"
            (click)="addLine()"
            [disabled]="busy() || lines.length >= maxLines"
            [attr.aria-describedby]="
              lines.length >= maxLines ? headingId() + '-line-limit' : null
            "
          >
            <nabs-action-icon action="create" />
            {{ t()('quotationAddLine') }}
          </button>
          <button
            hlmBtn
            variant="ghost"
            type="button"
            (click)="addFreeLine()"
            [disabled]="busy() || lines.length >= maxLines"
          >
            <nabs-action-icon action="create" />
            {{ t()('quotationAddFreeLine') }}
          </button>
          @if (lines.length >= maxLines) {
            <small
              class="text-sm text-muted-foreground"
              [id]="headingId() + '-line-limit'"
              >{{
                t()(order() ? 'orderLineLimit' : 'quotationLineLimit')
              }}</small
            >
          }
        </div>
      </ng-template>
      <ng-template #termsPart>
        <ng-content select="[offerTerms]" />
        @if (services()) {
          <div class="grid max-w-md gap-2">
            <label hlmLabel [for]="headingId() + '-reference'">{{
              t()('customerReference')
            }}</label>
            <input
              hlmInput
              [id]="headingId() + '-reference'"
              formControlName="reference"
              maxlength="60"
              autocomplete="off"
              [aria-describedby]="headingId() + '-reference-help'"
            />
            <small
              class="text-sm text-muted-foreground"
              [id]="headingId() + '-reference-help'"
              >{{ t()('invoiceReferenceHelp') }}</small
            >
          </div>
        } @else {
          <div class="grid max-w-md gap-2">
            <label hlmLabel [for]="headingId() + '-subject'">{{
              t()('quotationSubject')
            }}</label>
            <input
              hlmInput
              [id]="headingId() + '-subject'"
              formControlName="subject"
              maxlength="80"
              autocomplete="off"
              [placeholder]="unnamed() ? defaultSubject() : ''"
              [aria-describedby]="headingId() + '-subject-help'"
            />
            <small
              class="text-sm text-muted-foreground"
              [id]="headingId() + '-subject-help'"
              >{{
                unnamed()
                  ? t()('quotationSubjectOpen').replace(
                      '{subject}',
                      defaultSubject()
                    )
                  : t()(order() ? 'orderSubjectHelp' : 'quotationSubjectHelp')
              }}</small
            >
          </div>
          <div class="grid max-w-xs gap-2">
            <label hlmLabel [for]="headingId() + '-delivery-date'">{{
              t()('quotationConvertDeliveryDate')
            }}</label>
            <nabs-date-field
              [inputId]="headingId() + '-delivery-date'"
              formControlName="deliveryDate"
              [min]="today"
            />
          </div>
        }
        <div class="grid max-w-xs gap-2">
          <label hlmLabel [for]="headingId() + '-document-discount'">{{
            t()('quotationDocumentDiscountInput')
          }}</label>
          <input
            hlmInput
            [id]="headingId() + '-document-discount'"
            formControlName="discount"
            inputmode="decimal"
            autocomplete="off"
            [aria-describedby]="headingId() + '-discount-help'"
          />
          <small class="sr-only" [id]="headingId() + '-discount-help'">{{
            t()('quotationDiscountHelp')
          }}</small>
        </div>
      </ng-template>
      <ng-template #feedbackPart>
        <nabs-feedback
          [tone]="message() === 'busy' ? 'neutral' : 'error'"
          [message]="notice()"
        />
      </ng-template>
      @if (page()) {
        <div class="main-column">
          <section
            hlmCard
            [attr.aria-labelledby]="headingId() + '-customer-title'"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle [id]="headingId() + '-customer-title'">
                {{ t()('customer') }}
              </h2>
            </div>
            <div hlmCardContent class="stack">
              <ng-container [ngTemplateOutlet]="customerPart" />
            </div>
          </section>
          <section
            hlmCard
            [attr.aria-labelledby]="headingId() + '-lines-title'"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle [id]="headingId() + '-lines-title'">
                {{ t()('quotationLines') }}
              </h2>
            </div>
            <div hlmCardContent class="stack">
              <ng-container [ngTemplateOutlet]="linesPart" />
            </div>
          </section>
        </div>
        <aside class="side-column">
          <section
            hlmCard
            [attr.aria-labelledby]="headingId() + '-terms-title'"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle [id]="headingId() + '-terms-title'">
                {{ t()('quotationNewTerms') }}
              </h2>
            </div>
            <div hlmCardContent class="stack">
              <ng-container [ngTemplateOutlet]="termsPart" />
            </div>
          </section>
          <ng-content select="[offerPreview]" />
        </aside>
        <div class="action-bar">
          <button
            hlmBtn
            type="submit"
            [disabled]="busy() || blocked()"
            (click)="submitNext(false)"
          >
            <nabs-action-icon [action]="submitAction()" />
            {{ submitLabel() }}
          </button>
          @if (!services()) {
            <button
              hlmBtn
              variant="outline"
              type="submit"
              [disabled]="busy()"
              (click)="submitNext(true)"
            >
              <nabs-action-icon action="create" />
              {{ t()('quotationSaveNext') }}
            </button>
          }
          @if (calculable()) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="busy()"
              [title]="t()('quotationStartCalculationHelp')"
              (click)="startCalculation()"
            >
              <nabs-action-icon action="calculate" />
              {{ t()('quotationStartCalculation') }}
            </button>
          }
          <ng-container [ngTemplateOutlet]="feedbackPart" />
          <button
            hlmBtn
            variant="outline"
            class="cancel"
            type="button"
            (click)="cancelled.emit()"
            [disabled]="busy()"
          >
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
        </div>
      } @else {
        <h2
          #heading
          class="m-0 text-base font-semibold"
          [id]="headingId()"
          tabindex="-1"
        >
          {{ title() }}
        </h2>
        <ng-container [ngTemplateOutlet]="customerPart" />
        <ng-container [ngTemplateOutlet]="linesPart" />
        <ng-container [ngTemplateOutlet]="termsPart" />
        <div class="flex flex-wrap gap-2">
          <button hlmBtn type="submit" [disabled]="busy()">
            <nabs-action-icon action="save" />
            {{ submitLabel() }}
          </button>
          <button
            hlmBtn
            variant="outline"
            type="button"
            (click)="cancelled.emit()"
            [disabled]="busy()"
          >
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
        </div>
        <ng-container [ngTemplateOutlet]="feedbackPart" />
      }
    </form>
  `,
  styleUrl: './record-new.css',
  host: { class: '@container block' },
})
export class QuotationOfferForm {
  readonly headingId = input.required<string>();
  readonly title = input.required<string>();
  readonly submitLabel = input.required<string>();
  /** The offer becomes an order: its hints speak of the order. */
  readonly order = input(false);
  /** An invoice without an order: it bills services only, and its page adds
   * its own `terms` and `preview`. */
  readonly services = input(false);
  /** Only a quotation may name its customer later. */
  protected readonly customerNeeded = computed(
    () => this.order() || this.services(),
  );
  readonly submitAction = input<ActionName>('create');
  /** The page knows that it would be refused. */
  readonly blocked = input(false);
  readonly initial = input<QuotationOffer | null>(null);
  readonly prefill = input<QuotationPrefill | null>(null);
  readonly busy = input(false);
  readonly status = input<Message | null>(null);
  /** Why Sales refused the offer, in words naming the record; replaces status. */
  readonly detail = input<string | null>(null);
  readonly submitted = output<QuotationOfferInput>();
  /** The next version of an issued quotation keeps its customer. */
  readonly keepCustomer = input(false);
  /** Offers to start from a calculation: nothing has to be entered first. */
  readonly calculable = input(false);
  readonly calculate = output<QuotationOfferInput>();
  readonly cancelled = output<void>();
  /** Laid out as the new quotation page: cards and a sticky action bar. */
  readonly page = input(false);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  /** Whether the person asked to start the next quotation after saving. */
  readonly next = signal(false);

  focusHeading() {
    this.heading()?.nativeElement.focus();
  }

  protected submitNext(next: boolean) {
    this.next.set(next);
  }

  /** Starts over with an empty quotation. */
  clear() {
    this.customer.set(null);
    this.lines.clear();
    this.lines.push(this.emptyLine());
    this.saved.set([]);
    this.form.reset();
    this.local.set(null);
    this.problem.set(null);
  }

  dirty() {
    return (
      this.form.dirty || this.customer()?.id !== this.initial()?.customer?.id
    );
  }

  protected readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly german = inject(Preferences).german;
  protected readonly format = inject(Values).format;
  private readonly prices = inject(CompanyPrices);
  /** A saved offer keeps what applied when it was created. */
  protected readonly gross = computed(
    () => this.initial()?.pricesIncludeVat ?? this.prices.includeVat(),
  );
  protected readonly maxLines = maxQuotationLines;
  readonly customer = signal<Customer | null>(null);
  /** A quotation can be saved before its customer is known; an order not. */
  protected readonly unnamed = computed(
    () => !this.order() && !this.customer(),
  );
  protected readonly defaultSubject = computed(() =>
    this.t()('quotationDefaultSubject').replace(
      '{date}',
      this.format().date(this.today),
    ),
  );
  // Master Data filters; the combobox shows what it returned.
  protected readonly serverFiltered = () => true;
  protected readonly products = signal<Product[]>([]);
  // Master Data articles found by number or name in this form.
  private readonly articles = signal<{ sku: string; name: string }[]>([]);
  // The chosen ones with their sales price, by SKU.
  private readonly known = signal<ReadonlyMap<string, SellableArticle>>(
    new Map(),
  );
  // What each line's list shows: the typed text and what Master Data found.
  private readonly searches = signal<
    ReadonlyMap<LineForm, { text: string; found: string[] }>
  >(new Map());
  protected readonly articleStatus = signal<ArticleStatus | null>(null);
  // One per line: closing the list of one line must not end another's search.
  private readonly articleSearches = new Map<
    LineForm,
    { timer?: number; request?: AbortController }
  >();
  /** What stands in a line's article field without a chosen hit. */
  private readonly typed = new Map<LineForm, { text: string; left: boolean }>();
  // Saved lines stay selectable even when the catalog no longer lists them.
  private readonly catalogue = computed(() => {
    const catalog = new Map<string, Product>();
    const add = (item: Product) => {
      const key = `${item.sku}@${item.revision}`;
      if (!catalog.has(key)) catalog.set(key, item);
    };
    this.products().forEach(add);
    // An article without a product revision is priced by Master Data.
    for (const { sku, name } of this.articles())
      add({ sku, name, revision: '', price_eur: null });
    for (const line of this.initial()?.lines ?? [])
      if (line.sku)
        add({
          sku: line.sku,
          name: line.name,
          revision: line.product_revision ?? '',
          price_eur: null,
        });
    return catalog;
  });
  protected readonly options = computed(() =>
    [...this.catalogue()].map(([key, item]) => ({
      key,
      label:
        `${item.sku} · ${item.name}` +
        (item.revision ? ` (${item.revision})` : '') +
        (item.price_eur
          ? ` · ${this.format().unitPrice(item.price_eur, '1', 'EA', 'EUR')}`
          : ''),
    })),
  );
  /** The choices for the typed text: own matches first, then the articles
   * Master Data found by number or name. */
  protected matches(line: LineForm) {
    const search = this.searches().get(line);
    const text = search?.text.toLowerCase() ?? '';
    const options = this.options();
    if (!text) return options;
    const own = options.filter(({ label }) =>
      label.toLowerCase().includes(text),
    );
    const found = new Set(search?.found);
    return [
      ...own,
      ...options.filter(
        (option) => found.has(option.key) && !own.includes(option),
      ),
    ];
  }
  private readonly labels = computed(
    () => new Map(this.options().map(({ key, label }) => [key, label])),
  );
  protected readonly quantityLabels = {
    EA: 'planningPieces',
    H: 'serviceHours',
    LS: 'quotationSellFlat',
  } as const satisfies Record<LineUnit, Message>;
  /** The article of a line without a product revision. */
  protected skuOf(index: number) {
    const [sku = ''] = (
      this.lines.at(index)?.controls.product.value ?? ''
    ).split('@');
    return isQuotationSku(sku) ? sku : null;
  }
  protected goodsAt(index: number) {
    return this.services() && !!this.skuOf(index) && !this.serviceAt(index);
  }
  private articleAt(index: number) {
    const key = this.lines.at(index)?.controls.product.value ?? '';
    return key.endsWith('@') ? this.known().get(key.slice(0, -1)) : undefined;
  }
  protected unitOf(index: number): LineUnit {
    return this.lines.at(index)?.controls.unit.value ?? 'EA';
  }
  protected serviceAt(index: number) {
    return this.unitOf(index) !== 'EA';
  }
  protected freeAt(index: number) {
    return this.lines.at(index)?.controls.product.value === free;
  }
  protected anyService() {
    return this.lines.controls.some((_, index) => this.serviceAt(index));
  }
  protected anyPieces() {
    return this.lines.controls.some((_, index) => !this.serviceAt(index));
  }
  /** What the line costs as entered; null while something is open or wrong.
   * Sales computes it again when it saves. */
  protected total(index: number) {
    const german = this.german();
    const { product, pieces, price, discount, unit } =
      this.lines.at(index).controls;
    const quantity = typedDecimal(
      pieces.value,
      german,
      unit.value === 'H' ? 2 : 0,
    );
    const percent = blank(discount.value)
      ? '0'
      : canonicalPercent(discount.value, german);
    if (
      quantity === null ||
      !isLineQuantity(quantity, unit.value) ||
      percent === null ||
      !product.value
    )
      return null;
    if (!blank(price.value)) {
      const amount = canonicalUnitPrice(price.value, german);
      return amount === null
        ? null
        : lineTotal(quantity, { amount, per: '1' }, percent);
    }
    if (this.priceNeeded(index)) return null;
    // A planned product's price is net.
    const planned =
      !this.gross() && this.catalogue().get(product.value)?.price_eur;
    const catalog =
      this.articleAt(index)?.price ??
      (planned ? { amount: planned, per: '1' } : null);
    return catalog && lineTotal(quantity, catalog, percent);
  }
  /** Sales has no price for the article in this unit. */
  protected priceNeeded(index: number) {
    if (this.freeAt(index)) return true;
    // Goods are not billed here at any price.
    if (this.goodsAt(index)) return false;
    const article = this.articleAt(index);
    return (
      !!article &&
      (article.price?.unit !== this.unitOf(index) || this.otherBasis(index))
    );
  }
  /** The company switched between net and incl. VAT since this offer. */
  private otherBasis(index: number) {
    const price = this.articleAt(index)?.price;
    return !!price && !!this.initial() && price.includesVat !== this.gross();
  }
  /** Ten times the catalog price or a tenth of it is worth a second look;
   * nothing at all, for example for a replacement, gets its own words. */
  private unusual(
    index: number,
    catalog: { amount: string; per: string },
  ): Message | null {
    const entered = canonicalUnitPrice(
      this.lines.at(index).controls.price.value.trim(),
      this.german(),
    );
    const usual = Number(catalog.amount) / Number(catalog.per);
    const times = Number(entered) / usual;
    if (!(usual > 0) || entered === null) return null;
    if (times === 0) return 'quotationPriceFree';
    return times >= 10 || times <= 0.1 ? 'quotationPriceUnusual' : null;
  }
  protected priceNote(index: number) {
    // Nobody else has a price for a free line.
    if (this.freeAt(index) || this.goodsAt(index)) return null;
    if (this.priceNeeded(index))
      return blank(this.lines.at(index).controls.price.value)
        ? this.t()(
            !this.otherBasis(index)
              ? 'quotationNoCatalogPrice'
              : this.gross()
                ? 'quotationPriceNowNet'
                : 'quotationPriceNowGross',
          )
        : null;
    const price = this.articleAt(index)?.price;
    if (price) {
      const unusual = this.unusual(index, price);
      const shown = this.format().unitPrice(
        price.amount,
        price.per,
        price.unit,
        'EUR',
      );
      if (unusual === 'quotationPriceFree')
        return this.t()(unusual).replace('{price}', shown);
      return [
        ...(unusual ? [this.t()(unusual)] : []),
        `${this.t()('quotationCatalogPrice')}: ${shown}`,
      ].join(' · ');
    }
    const saved = this.savedPrice(index);
    return saved ? `${this.t()('quotationSavedPrice')}: ${saved}` : null;
  }
  protected readonly productLabel = (key: string) =>
    this.labels().get(key) ?? key.replace(/@$/, '');
  private readonly local = signal<Message | null>(null);
  /** Which entry is wrong and what it may be; before anything is sent. */
  private readonly problem = signal<string | null>(null);
  protected readonly message = computed(() => this.local() ?? this.status());
  protected readonly notice = computed(() => {
    const problem = this.problem();
    if (problem) return problem;
    const message = this.message();
    if (!message) return '';
    return (
      (!this.local() && message !== 'busy' && this.detail()) ||
      this.t()(message)
    );
  });
  protected readonly today = new Date().toLocaleDateString('sv');
  // Saved prices per line position, for reference while editing.
  private readonly saved = signal<
    { amount: string; per: string; unit: LineUnit }[]
  >([]);
  private readonly destroyed = inject(DestroyRef);
  private readonly lifetime = new AbortController();
  protected readonly lines = new FormArray<LineForm>([
    this.watched(lineForm()),
  ]);
  protected readonly form = new FormGroup({
    lines: this.lines,
    discount: new FormControl('', { nonNullable: true }),
    // The delivery date the customer asked for; Sales prints it.
    deliveryDate: new FormControl('', { nonNullable: true }),
    subject: new FormControl('', { nonNullable: true }),
    reference: new FormControl('', { nonNullable: true }),
  });
  private readonly changes = toSignal(this.form.valueChanges);
  /** The offer as entered, or null while something is open or wrong. */
  readonly draft = computed(
    (): QuotationOfferInput | null => {
      this.changes();
      return !this.customer() ||
        this.lines.controls.some((_, index) => this.problemAt(index))
        ? null
        : this.offer();
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  /** Names each line as long as it is there, wherever it moves to. */
  readonly lineKeys = computed((): readonly unknown[] => {
    this.changes();
    return [...this.lines.controls];
  });

  constructor() {
    effect(() => {
      const offer = this.initial();
      untracked(() => {
        this.customer.set(offer?.customer ?? null);
        this.lines.clear();
        // An empty offer still starts with a line to fill in.
        for (const line of offer?.lines.length ? offer.lines : [undefined]) {
          const form = line
            ? this.watched(lineForm(line, this.german()))
            : this.emptyLine();
          this.lines.push(form);
          if (line) void this.learn(form, true);
        }
        this.saved.set(
          offer?.lines.map((line) => ({
            amount: line.unit_price,
            per: line.price_per,
            unit: line.unit,
          })) ?? [],
        );
        this.form.controls.discount.reset(
          shownDecimal(offer?.discount?.percent, this.german()),
        );
        this.form.controls.deliveryDate.reset(offer?.deliveryDate ?? '');
        this.form.controls.subject.reset(offer?.subject ?? '');
        this.form.controls.reference.reset(offer?.customerReference ?? '');
      });
    });
    effect(() => {
      const prefill = this.prefill();
      if (!prefill) return;
      untracked(() => {
        if (prefill.customer) this.customer.set(prefill.customer);
        if (!prefill.lines.length) return;
        this.lines.clear();
        for (const { sku, pieces } of prefill.lines) {
          const form = this.watched(lineForm());
          form.controls.pieces.setValue(pieces);
          this.lines.push(form);
          form.controls.product.setValue(`${sku}@`);
        }
      });
    });
    // A prefilled article that is a Manufacturing product takes its revision.
    effect(() => {
      const products = this.products();
      untracked(() => {
        for (const line of this.lines.controls) {
          const value = line.controls.product.value;
          if (!value.endsWith('@')) continue;
          const product = products.find(
            (item) => `${item.sku}@` === value && item.revision,
          );
          if (product)
            line.controls.product.setValue(
              `${product.sku}@${product.revision}`,
            );
        }
      });
    });
    effect(() => {
      if (this.busy()) this.form.disable({ emitEvent: false });
      else this.form.enable({ emitEvent: false });
    });
    effect((onCleanup) => {
      this.api.scopedContext();
      // Manufacturing products need planning read. Without it the actor
      // offers catalog articles, found by their article no. in Master Data.
      // They are goods, so an invoice for services needs none of them.
      if (this.services() || !this.api.canPlan()) {
        this.products.set([]);
        return;
      }
      if (!this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const headers = this.api.requestHeaders();
      readPlanningProducts<Product>(headers, controller.signal).then(
        (products) => {
          if (!controller.signal.aborted)
            this.products.set(products.slice(0, 500));
        },
        () => {
          if (!controller.signal.aborted) this.local.set('unavailable');
        },
      );
    });
    this.form.valueChanges.subscribe(() => {
      this.local.set(null);
      this.problem.set(null);
    });
    this.destroyed.onDestroy(() => {
      this.lifetime.abort();
      this.articleSearches.forEach(stop);
    });
  }

  /** Finds articles by number or name in Master Data while typing. */
  /** Whether anything was typed that no article matches. */
  protected searched(line: LineForm) {
    return !!this.searches().get(line)?.text;
  }

  protected findArticle(line: LineForm, search: string) {
    const text = search.trim();
    // Closing the list empties the search: the typed text decides then.
    if (!text && this.typed.has(line)) {
      this.leave(line);
      return;
    }
    if (text) this.typed.set(line, { text, left: false });
    stop(this.articleSearches.get(line) ?? {});
    this.articleSearches.delete(line);
    this.articleStatus.set(null);
    const show = (found: string[]) =>
      this.searches.update((map) => new Map(map).set(line, { text, found }));
    show([]);
    if (
      !/[\p{L}\p{N}]/u.test(text) ||
      text.length > 120 ||
      this.options().some(({ label }) => label === text) ||
      !this.api.credentialStillCurrent()
    )
      return;
    const answered = () => {
      this.articleSearches.delete(line);
      if (this.typed.get(line)?.left) this.settle(line);
    };
    const request = new AbortController();
    if (!this.matches(line).length) this.articleStatus.set('busy');
    this.articleSearches.set(line, {
      request,
      timer: window.setTimeout(async () => {
        const found = await suggestArticles(
          text,
          this.api.requestHeaders(),
          request.signal,
        );
        if (request.signal.aborted) return;
        if (found.kind !== 'found') {
          this.articleStatus.set(
            found.kind === 'denied'
              ? 'quotationArticleDenied'
              : 'quotationArticleUnavailable',
          );
          answered();
          return;
        }
        this.articleStatus.set(null);
        // A Manufacturing product is offered with its revision instead.
        const products = new Set(this.products().map((item) => item.sku));
        const articles = found.articles.filter(({ sku }) => !products.has(sku));
        this.list(articles);
        show(articles.map(({ sku }) => `${sku}@`));
        answered();
      }, searchDelay),
    });
  }

  /** The person left the field without choosing a hit. */
  private leave(line: LineForm) {
    const typed = this.typed.get(line);
    if (!typed) return;
    // The search still runs: its answer decides.
    if (this.articleSearches.has(line)) typed.left = true;
    else this.settle(line);
  }

  /** A number or name typed in full is chosen. Anything else leaves the field
   * open: the earlier article must not come back unnoticed. */
  private settle(line: LineForm) {
    const text = this.typed.get(line)?.text.toLowerCase();
    this.typed.delete(line);
    this.searches.update((map) => {
      const next = new Map(map);
      next.delete(line);
      return next;
    });
    const same = this.options().filter(
      ({ key, label }) =>
        label.toLowerCase() === text ||
        key.split('@')[0]?.toLowerCase() === text,
    );
    line.controls.product.setValue((same.length === 1 && same[0]?.key) || '');
  }

  /** Escape gives the typed text up: the chosen article stays. */
  protected keepArticle(line: LineForm) {
    this.typed.delete(line);
  }

  private list(articles: { sku: string; name: string }[]) {
    this.articles.update((items) => [
      ...items.filter((item) => articles.every(({ sku }) => sku !== item.sku)),
      ...articles,
    ]);
  }

  /** A line's article was chosen: read how it is sold and at what price. */
  private async learn(line: LineForm, keepUnit = false) {
    const key = line.controls.product.value;
    const sku = key.split('@')[0] ?? '';
    // Manufacturing products are sold in pieces.
    if (!key.endsWith('@')) {
      line.controls.unit.setValue('EA');
      return;
    }
    let article = this.known().get(sku);
    if (!article) {
      if (!isQuotationSku(sku) || !this.api.credentialStillCurrent()) return;
      const found = await findSellableArticle(
        sku,
        this.api.requestHeaders(),
        this.lifetime.signal,
      );
      // Sales checks the article again; without its facts the person decides.
      if (this.lifetime.signal.aborted || found.kind !== 'found') return;
      article = found.article;
      const { name } = article;
      this.known.update((map) => new Map(map).set(sku, found.article));
      this.list([{ sku, name }]);
    }
    if (line.controls.product.value !== key || keepUnit) return;
    line.controls.unit.setValue(
      article.price?.unit ?? (article.service ? 'H' : 'EA'),
    );
  }

  /** A new line that reads its article once one is chosen. */
  private watched(line: LineForm) {
    const { product } = line.controls;
    let last = product.value;
    product.valueChanges
      .pipe(takeUntilDestroyed(this.destroyed))
      .subscribe((value) => {
        this.typed.delete(line);
        if (value === last) return;
        last = value;
        void this.learn(line);
      });
    return line;
  }

  protected savedPrice(index: number) {
    const price = this.saved()[index];
    return price?.amount
      ? this.format().unitPrice(price.amount, price.per, price.unit, 'EUR')
      : null;
  }

  private emptyLine() {
    return this.watched(this.services() ? serviceLine() : lineForm());
  }

  protected addLine() {
    if (this.lines.length >= maxQuotationLines) return;
    this.lines.push(this.emptyLine());
  }

  protected addFreeLine() {
    if (this.lines.length >= maxQuotationLines) return;
    // The empty first line gives way to it.
    const first = this.lines.at(0);
    if (this.lines.length === 1 && !first.controls.product.value)
      this.lines.clear();
    this.lines.push(this.watched(freeLine()));
  }

  protected removeLine(index: number) {
    if (this.lines.length <= 1) return;
    this.lines.removeAt(index);
    this.saved.update((prices) => prices.filter((_, at) => at !== index));
  }

  /** The customer, date and subject. Without a customer the subject names
   * the quotation, so an empty one gets a name of its own. */
  private head() {
    const customer = this.customer();
    if (this.services()) {
      const reference = this.form.controls.reference.value.trim();
      return {
        ...(customer ? { customer_id: customer.id } : {}),
        ...(reference ? { customer_reference: reference } : {}),
      };
    }
    const date = this.form.controls.deliveryDate.value;
    const subject =
      this.form.controls.subject.value.trim() ||
      (this.unnamed() ? this.defaultSubject() : '');
    return {
      ...(customer ? { customer_id: customer.id } : {}),
      ...(date ? { delivery_date: date } : {}),
      ...(subject ? { subject } : {}),
    };
  }

  protected startCalculation() {
    this.next.set(false);
    this.calculate.emit({ ...this.head(), lines: [] });
  }

  /** Says what is wrong with one line and puts the cursor there. */
  private fail(index: number, field: string, message: Message | null) {
    this.local.set(message);
    focusField(`${this.headingId()}-line-${index}-${field}`);
  }

  /** The first entry of a line that Sales would not take, by its field. */
  private wrongEntry(
    index: number,
  ): readonly [field: string, allowed: string, typed: string] {
    const t = this.t();
    const german = this.german();
    const { product, pieces, price, discount, unit } = this.lines
      .at(index)
      .getRawValue();
    const [sku = '', revision = ''] = product.split('@');
    if (
      product !== free &&
      (!isQuotationSku(sku) || (revision && !isQuotationRevision(revision)))
    )
      return ['product', t('entryArticle'), ''];
    if (
      !isLineQuantity(
        typedDecimal(pieces, german, unit === 'H' ? 2 : 0) ?? '',
        unit,
      )
    )
      return [
        'pieces',
        unit === 'H'
          ? t('entryHours')
          : unit === 'LS'
            ? t('entryFlat')
            : t('entryPieces').replace(
                '{max}',
                this.format().quantity('1000000'),
              ),
        pieces,
      ];
    if (!blank(price) && canonicalUnitPrice(price, german) === null)
      return ['price', t('entryPrice'), price];
    return ['discount', t('entryDiscount'), discount];
  }

  protected submit() {
    this.problem.set(null);
    if (this.customerNeeded() && !this.customer()) {
      this.local.set('quotationChooseCustomer');
      focusField(`${this.headingId()}-customer`);
      return;
    }
    // The field says itself what it cannot read.
    if (this.form.controls.deliveryDate.invalid) {
      this.local.set(null);
      focusField(`${this.headingId()}-delivery-date`);
      return;
    }
    for (const [index, value] of this.lines.getRawValue().entries()) {
      const wrong = this.problemAt(index);
      if (!wrong) continue;
      if (wrong !== 'entry') {
        this.fail(index, ...wrong);
        return;
      }
      const [field, allowed, typed] = this.wrongEntry(index);
      this.fail(index, field, null);
      // An empty required field is marked and counted by the form.
      if (field !== 'pieces' || !blank(value.pieces)) {
        const sku = this.skuOf(index);
        this.problem.set(
          entryProblem(
            this.t(),
            this.german(),
            this.format(),
            this.t()('entryLine').replace('{line}', String(index + 1)) +
              (sku ? ` · ${sku}` : ''),
            allowed,
            typed,
          ),
        );
      }
      return;
    }
    const offer = this.offer();
    this.local.set(null);
    if (!offer) {
      this.problem.set(
        entryProblem(
          this.t(),
          this.german(),
          this.format(),
          this.t()('quotationDocumentDiscount'),
          this.t()('entryDiscount'),
          this.form.controls.discount.value.trim(),
        ),
      );
      focusField(`${this.headingId()}-document-discount`);
      return;
    }
    this.submitted.emit(offer);
  }

  /** What keeps a line from being sent: its field and why, or an `entry` that
   * cannot be read. */
  private problemAt(
    index: number,
  ): readonly [field: string, message: Message] | 'entry' | null {
    const value = this.lines.at(index).getRawValue();
    if (value.product === free && blank(value.title))
      return ['title', 'quotationTitleMissing'];
    if (value.product === free && blank(value.price))
      return ['price', 'quotationFreePriceMissing'];
    if (this.goodsAt(index)) return ['product', 'invoiceDirectGoods'];
    if (blank(value.price) && this.priceNeeded(index))
      return ['price', 'quotationPriceMissing'];
    if (textProblem(value.text)) return ['text', 'quotationTextInvalid'];
    return this.line(value, value.unit) ? null : 'entry';
  }

  /** The offer with readable lines; null when the discount is not. */
  private offer(): QuotationOfferInput | null {
    const lines = this.lines
      .getRawValue()
      .map((value) => this.line(value, value.unit))
      .filter((line) => line !== null);
    const discount = this.form.controls.discount.value.trim();
    const percent = discount ? canonicalPercent(discount, this.german()) : null;
    if (discount && percent === null) return null;
    return {
      ...this.head(),
      lines,
      ...(percent !== null ? { discount_percent: percent } : {}),
    };
  }

  private line(
    value: {
      product: string;
      pieces: string;
      price: string;
      discount: string;
      text: string;
      title: string;
    },
    unit: LineUnit,
  ): QuotationLineInput | null {
    const [sku = '', revision = ''] = value.product.split('@');
    // "2,50" hours is Sales' "2.5"; pieces and flat rates are whole.
    const pieces =
      typedDecimal(value.pieces, this.german(), unit === 'H' ? 2 : 0) ?? '';
    const text = canonicalText(value.text);
    const title = value.title.trim();
    const priceText = value.price.trim();
    const discountText = value.discount.trim();
    const price = priceText
      ? canonicalUnitPrice(priceText, this.german())
      : null;
    const discount = discountText
      ? canonicalPercent(discountText, this.german())
      : null;
    if (
      (value.product !== free && !isQuotationSku(sku)) ||
      (revision !== '' && !isQuotationRevision(revision)) ||
      !isLineQuantity(pieces, unit) ||
      (priceText && price === null) ||
      (discountText && discount === null)
    )
      return null;
    return {
      ...(sku ? { sku } : {}),
      ...(title ? { title } : {}),
      // A saved line without a product revision keeps naming the article.
      ...(revision ? { product_revision: revision } : {}),
      quantity: { value: pieces, unit },
      ...(price !== null
        ? {
            unit_price: {
              amount: price,
              currency: 'EUR' as const,
              per: { value: '1' as const, unit },
            },
          }
        : {}),
      ...(discount !== null ? { discount_percent: discount } : {}),
      ...(text ? { text } : {}),
    };
  }
}

function stop(search: { timer?: number; request?: AbortController }) {
  window.clearTimeout(search.timer);
  search.request?.abort();
}
