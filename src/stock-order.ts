import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { Router } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ArticleApi, validSku } from './article-api';
import { typedQuantity } from './part-quantity';
import { readStockUnit, readStockUnitBySku } from './stock-unit';
import { UnitPipe } from './unit-pipe';
import { readArticleCatalog } from './article-catalog-api';
import { Lookup, type LookupHit, type LookupSearch } from './lookup';
import { findSalesOrders } from './sales-order-lookup';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { recordScopeQuery } from './record-links';
import { NewRecordActions } from './record-new-actions';
import type { Message } from './messages';
import { refusalText, type Refusal } from './refusal';
import {
  createStockPurchaseOrder,
  orderPurchasingGrants as grants,
  type OrderPurchaseOrder,
  type StockOrderLine,
} from './order-purchasing-api';
import type { PartnerReference } from './partner-api';
import { Preferences } from './preferences';
import { SalesCustomerSearch } from './sales-customer-search';
import { StockPurchaseOrders } from './stock-purchase-orders';
import { Feedback, ListPanel, PageHeading } from './ui';
import { typedDecimal } from './typed-number';

interface ArticleHit {
  sku: string;
  /** Known when the catalog found it. */
  id?: string;
}
type Supplier = Pick<PartnerReference, 'id' | 'code' | 'name'>;
const newLine = () =>
  new FormGroup({
    kind: new FormControl<'article' | 'text'>('article', { nonNullable: true }),
    item: new FormControl('', { nonNullable: true }),
    quantity: new FormControl('', { nonNullable: true }),
    /** What the chosen article is counted in. */
    unit: new FormControl('EA', { nonNullable: true }),
    price: new FormControl('', { nonNullable: true }),
  });
const textPattern = /^\S(?:[^\x00-\x1f\x7f]*\S)?$/;

// A purchase order for stock without a Sales order (core#721): exactly
// the stated lines, drafted on an explicit command and issued separately.
@Component({
  imports: [
    HlmNativeSelectImports,
    RequiredFields,
    ActionIcon,
    HlmButtonImports,
    HlmCardImports,
    HlmInputImports,
    HlmInputGroupImports,
    UnitPipe,
    HlmLabel,
    Feedback,
    ListPanel,
    Lookup,
    NewRecordActions,
    PageHeading,
    ReactiveFormsModule,
    SalesCustomerSearch,
    StockPurchaseOrders,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('stockOrderNew')"
      [description]="t()('stockOrderNewIntro')"
    />
    @if (!canDraft()) {
      <nabs-feedback tone="error" [message]="t()('stockOrderDenied')" />
    } @else {
      @for (round of [round()]; track round) {
        <form
          class="new-record"
          [formGroup]="form"
          novalidate
          [attr.aria-busy]="busy()"
          (ngSubmit)="create()"
        >
          <div class="main-column">
            <section hlmCard aria-labelledby="stock-order-supplier-title">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="stock-order-supplier-title">
                  {{ t()('stockOrderSupplier') }}
                </h2>
              </div>
              <div hlmCardContent>
                <nabs-sales-customer-search
                  fieldId="stock-order-supplier"
                  [role]="'supplier'"
                  [label]="t()('supplierDiscovery')"
                  [creatable]="true"
                  [disabled]="busy()"
                  [required]="true"
                  (selected)="supplier.set($event)"
                  (cleared)="supplier.set(null)"
                />
                @if (canReadOrders()) {
                  <div class="mt-4 grid gap-1.5">
                    <label hlmLabel for="stock-order-for">{{
                      t()('stockOrderFor')
                    }}</label>
                    <nabs-lookup
                      inputId="stock-order-for"
                      [placeholder]="t()('stockOrderForHint')"
                      [search]="findOrder"
                      [minimum]="1"
                      [empty]="t()('stockOrderForNone')"
                      [disabled]="busy()"
                      [(value)]="forOrder"
                    />
                    <small class="text-muted-foreground">{{
                      t()('stockOrderForHelp')
                    }}</small>
                  </div>
                }
              </div>
            </section>
            <section hlmCard aria-labelledby="stock-order-lines-title">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="stock-order-lines-title">
                  {{ t()('stockOrderLines') }}
                </h2>
              </div>
              <div hlmCardContent class="stack">
                <div
                  class="lines"
                  [class.measured]="measured()"
                  formArrayName="lines"
                >
                  <div class="line-head" aria-hidden="true">
                    <span>{{ t()('stockOrderLineKind') }}</span>
                    <span>{{ t()('purchaseNewItem') }}</span>
                    <span>{{ t()(labels().quantity) }}</span>
                    <span>{{ t()(labels().price) }}</span>
                  </div>
                  @for (line of lines.controls; track line; let i = $index) {
                    @let id = 'stock-order-line-' + i;
                    @let isText = line.controls.kind.value === 'text';
                    @let unit = line.controls.unit.value;
                    <fieldset class="line" [formGroupName]="i">
                      <legend class="sr-only">
                        {{ t()('orderPosition') }} {{ i + 1 }}
                      </legend>
                      <div class="field">
                        <label hlmLabel [for]="id + '-kind'">{{
                          t()('stockOrderLineKind')
                        }}</label>
                        <hlm-native-select
                          class="block w-full"
                          [selectId]="id + '-kind'"
                          formControlName="kind"
                          (valueChange)="
                            line.controls.item.reset();
                            line.controls.unit.reset()
                          "
                        >
                          <option hlmNativeSelectOption value="article">
                            {{ t()('stockOrderLineArticle') }}
                          </option>
                          <option hlmNativeSelectOption value="text">
                            {{ t()('stockOrderLineText') }}
                          </option>
                        </hlm-native-select>
                      </div>
                      <div class="field">
                        <label hlmLabel [for]="id + '-item'">{{
                          t()(isText ? 'stockOrderText' : 'stockOrderSku')
                        }}</label>
                        @if (isText) {
                          <input
                            hlmInput
                            [id]="id + '-item'"
                            formControlName="item"
                            autocomplete="off"
                            maxlength="200"
                            required
                          />
                        } @else {
                          <nabs-lookup
                            [inputId]="id + '-item'"
                            [placeholder]="t()('purchaseNewItemHint')"
                            [search]="findArticle"
                            [empty]="t()('purchaseNewNoArticle')"
                            [disabled]="busy()"
                            [required]="true"
                            (valueChange)="chosen(line, $event)"
                            (change)="readUnit(line)"
                            (edited)="
                              line.controls.item.setValue($event);
                              line.controls.unit.reset()
                            "
                          />
                        }
                      </div>
                      <div class="field">
                        <label hlmLabel [for]="id + '-quantity'">{{
                          t()(labels().quantity)
                        }}</label>
                        <hlm-input-group>
                          <input
                            hlmInputGroupInput
                            [id]="id + '-quantity'"
                            formControlName="quantity"
                            [attr.inputmode]="
                              unit === 'EA' ? 'numeric' : 'decimal'
                            "
                            autocomplete="off"
                            required
                          />
                          @if (measured()) {
                            <hlm-input-group-addon align="inline-end">
                              <span hlmInputGroupText>{{
                                unit | nabsUnit
                              }}</span>
                            </hlm-input-group-addon>
                          }
                        </hlm-input-group>
                      </div>
                      <div class="field">
                        <label hlmLabel [for]="id + '-price'">{{
                          t()(labels().price)
                        }}</label>
                        <hlm-input-group>
                          <input
                            hlmInputGroupInput
                            [id]="id + '-price'"
                            formControlName="price"
                            inputmode="decimal"
                            autocomplete="off"
                            [required]="isText"
                            aria-describedby="stock-order-price-help"
                          />
                          @if (measured()) {
                            <hlm-input-group-addon align="inline-end">
                              <span hlmInputGroupText
                                >/ {{ unit | nabsUnit }}</span
                              >
                            </hlm-input-group-addon>
                          }
                        </hlm-input-group>
                      </div>
                      @if (lines.length > 1) {
                        @let remove =
                          t()('stockOrderRemoveLine') + ' ' + (i + 1);
                        <button
                          hlmBtn
                          variant="ghost"
                          class="remove"
                          type="button"
                          [disabled]="busy()"
                          [attr.aria-label]="remove"
                          [title]="remove"
                          (click)="lines.removeAt(i)"
                        >
                          <nabs-action-icon action="remove" />
                          <span>{{ t()('stockOrderRemoveLine') }}</span>
                        </button>
                      }
                    </fieldset>
                  }
                </div>
                <small id="stock-order-price-help">{{
                  t()('stockOrderPriceHelp')
                }}</small>
                @if (lines.length < 50) {
                  <button
                    hlmBtn
                    variant="outline"
                    class="justify-self-start"
                    type="button"
                    [disabled]="busy()"
                    (click)="lines.push(newLine())"
                  >
                    <nabs-action-icon action="create" />
                    {{ t()('stockOrderAddLine') }}
                  </button>
                }
              </div>
            </section>
          </div>
          <div class="side-column">
            <section hlmCard aria-labelledby="stock-order-next-title">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="stock-order-next-title">
                  {{ t()('purchaseNewNext') }}
                </h2>
              </div>
              <div hlmCardContent class="stack text-sm">
                <p class="m-0">{{ t()('purchaseNewNextText') }}</p>
                <p class="m-0 text-muted-foreground">
                  {{ t()('purchaseNewKinds') }}
                </p>
              </div>
            </section>
          </div>
          <nabs-new-actions
            class="action-bar"
            [label]="t()('stockOrderCreate')"
            [busy]="busy()"
            [message]="notice()"
            [withNext]="true"
            [(andNext)]="andNext"
            [cancelRoute]="directoryRoute"
            [cancelQuery]="scopeQuery()"
          />
        </form>
      }
    }
    @if (created().length) {
      <section
        nabsListPanel
        class="mt-4 block"
        headingId="stock-order-created"
        aria-labelledby="stock-order-created"
        [title]="t()('stockOrders')"
      >
        <nabs-stock-purchase-orders [(orders)]="created" />
      </section>
    }
  `,
  styleUrl: './record-new.css',
  styles: `
    :host {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .lines {
      --line-columns: 8.75rem minmax(0, 1fr) 6rem 7rem var(--action-height);
    }
    .lines.measured {
      --line-columns: 8.75rem minmax(0, 1fr) 8rem 9rem var(--action-height);
    }
  `,
})
export class StockOrder {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  readonly t = inject(Preferences).t;
  private readonly german = inject(Preferences).german;
  private readonly locale = inject(Preferences).locale;
  protected readonly newLine = newLine;
  protected readonly form = new FormGroup({
    lines: new FormArray([newLine()]),
  });
  protected readonly lines = this.form.controls.lines;
  private readonly values = toSignal(this.form.valueChanges);
  /** Metres or kilograms on a line: then every line names its unit. */
  protected readonly measured = computed(
    () => this.values()?.lines?.some(({ unit }) => unit !== 'EA') ?? false,
  );
  protected readonly labels = computed(() =>
    this.measured()
      ? ({
          quantity: 'purchaseOrderQuantity',
          price: 'stockOrderPriceUnit',
        } as const)
      : ({ quantity: 'stockOrderQuantity', price: 'stockOrderPrice' } as const),
  );
  protected readonly supplier = signal<Supplier | null>(null);
  protected readonly forOrder = signal<LookupHit<string> | null>(null);
  protected readonly canReadOrders = this.api.canReadSales;
  protected readonly directoryRoute = purchaseDirectoryRoute;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly round = signal(0);
  protected readonly andNext = signal(false);
  readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  // Why the owner refused the last command; a new message clears it.
  private readonly refusal = linkedSignal<Message | null, Refusal | null>({
    source: this.message,
    computation: () => null,
  });
  protected readonly notice = computed(() => {
    const message = this.message();
    return message
      ? (refusalText(this.t(), this.refusal()) ?? this.t()(message))
      : '';
  });
  protected readonly created = signal<OrderPurchaseOrder[]>([]);
  protected readonly canDraft = computed(() => {
    const held = this.api.grant()?.permissions ?? [];
    return [grants.draft, grants.article, grants.partner].every((name) =>
      held.includes(name),
    );
  });
  private readonly lifetime = new AbortController();
  // Reused only to repeat the same command after an unconfirmed answer.
  private retry: { key: string; id: string } | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  dirty() {
    return this.form.dirty || !!this.supplier() || !!this.forOrder();
  }

  /** Articles by number or part of the name; a complete number the search
   * does not know stays selectable, and Procurement checks it. */
  protected readonly findArticle: LookupSearch<ArticleHit> = async (
    text,
    signal,
  ) => {
    const result = await readArticleCatalog(
      { query: text },
      null,
      'relevance',
      this.api.requestHeaders(),
      signal,
      8,
    );
    const hits = ('page' in result ? result.page.items : []).map((article) => ({
      key: article.sku,
      label: article.sku,
      detail: article.name,
      value: { sku: article.sku, id: article.id },
    }));
    const sku = text.toUpperCase();
    return validSku(sku) &&
      /\d/.test(sku) &&
      !hits.some((hit) => hit.key === sku)
      ? [...hits, { key: sku, label: sku, value: { sku } }]
      : hits;
  };

  protected chosen(
    line: ReturnType<typeof newLine>,
    hit: LookupHit<ArticleHit> | null,
  ) {
    const { item, unit } = line.controls;
    item.setValue(hit?.value.sku ?? '');
    item.markAsDirty();
    unit.reset();
    void this.readUnit(line, hit?.value.id);
  }

  /** What the article is counted in, also of a number typed in full. */
  protected async readUnit(line: ReturnType<typeof newLine>, id?: string) {
    const { item, unit } = line.controls;
    const typed = item.value;
    const call = [this.api.requestHeaders(), this.lifetime.signal] as const;
    const counted = id
      ? await readStockUnit(id, ...call)
      : await readStockUnitBySku(typed.trim().toUpperCase(), ...call);
    if (item.value === typed) unit.setValue(counted);
  }

  /** Orders by number, or by the customer's name or code. */
  protected readonly findOrder: LookupSearch<string> = (text, signal) =>
    findSalesOrders(text, this.api.requestHeaders(), signal);

  private clear() {
    this.supplier.set(null);
    this.forOrder.set(null);
    this.lines.clear();
    this.lines.push(newLine());
    this.form.reset();
    this.message.set(null);
    this.round.update((round) => round + 1);
  }

  private stated(): StockOrderLine[] | null {
    const lines = this.lines.getRawValue().map((line) => {
      const item = line.item.trim();
      const quantity = typedQuantity(line.quantity, line.unit, this.locale());
      const typedPrice = line.price.trim();
      const price = typedPrice
        ? typedDecimal(typedPrice, this.german(), 3)
        : '';
      if (!quantity || price === null) return null;
      if (line.kind === 'text')
        return item.length <= 200 && textPattern.test(item) && price
          ? { text: item, quantity, unit: 'EA' as const, unitPrice: price }
          : null;
      const sku = item.toUpperCase();
      return /^[A-Z0-9-]{1,32}$/.test(sku)
        ? {
            sku,
            quantity,
            unit: line.unit,
            ...(price ? { unitPrice: price } : {}),
          }
        : null;
    });
    return lines.every((line) => line !== null) ? lines : null;
  }

  protected async create() {
    if (this.busy()) return;
    const supplier = this.supplier();
    const lines = this.stated();
    if (!supplier || !lines) {
      this.message.set('stockOrderInvalid');
      return;
    }
    const supplierId = supplier.id.toLowerCase();
    const forOrder = this.forOrder()?.value ?? null;
    const key = JSON.stringify([supplierId, lines, forOrder]);
    if (this.retry?.key !== key) this.retry = { key, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.message.set('busy');
    const result = await createStockPurchaseOrder(
      this.retry.id,
      supplierId,
      lines,
      forOrder,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.message.set('orderPurchasingUnknown');
      return;
    }
    this.retry = null;
    if (result.kind === 'ok') {
      const draft = result.value;
      this.clear();
      const open = () =>
        void this.router.navigate(
          [purchaseDirectoryRoute, draft.number ?? draft.id],
          { queryParams: this.scopeQuery(), replaceUrl: !this.andNext() },
        );
      const canOpen = this.api.canReadPurchaseOrders();
      if (canOpen && !this.andNext()) {
        open();
        return;
      }
      // Several drafts in a row stay listed here, ready to be issued.
      this.created.update((list) => [
        draft,
        ...list.filter((entry) => entry.id !== draft.id),
      ]);
      toast.success(
        this.t()('purchaseNewCreated').replace(
          '{supplier}',
          draft.supplier.name,
        ),
        canOpen
          ? { action: { label: this.t()('articleNewOpen'), onClick: open } }
          : {},
      );
      document.getElementById('stock-order-supplier')?.focus();
      return;
    }
    this.message.set(
      result.kind === 'denied'
        ? 'stockOrderDenied'
        : result.kind === 'missing'
          ? 'orderPurchasingInvalid'
          : 'stockOrderRefused',
    );
    this.refusal.set(result.refusal ?? null);
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.busy()) event.preventDefault();
  }
}
