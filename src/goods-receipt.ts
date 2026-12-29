import { RecordIcon } from './record-icon';
import { ArticleVersionBadge } from './article-version';
import { PurchaseDue } from './purchase-due';
import { BusinessDocuments } from './business-documents';
import { isoDay } from './date-field';
import { documentGrants } from './documents-api';
import { MailNewBlock } from './mail-new-block';
import { forgetClearedSearch, PageSearch } from './page-search';
import { ActionIcon } from './action-icon';
import { RecordLink } from './record-link';
import { WorkspaceRecords } from './workspace-records';
import { bookmarkSearchTerm } from './workspace-search-state';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideCalendarCheck } from '@lucide/angular';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { stepBy } from './actor-name';
import { ArticleApi, salesOrderRead } from './article-api';
import { ArticleBrief } from './article-brief';
import { pooled } from './article-insights-api';
import type { Message } from './messages';
import {
  bringsGoods,
  listOrderPurchaseOrders,
  waitingPurchaseOrders,
  orderPurchasingGrants,
  readOrderPurchaseOrder,
  readReceipts,
  type OrderPurchaseOrder,
  type PurchasingRead,
  type ReceiptStatus,
} from './order-purchasing-api';
import { goodsReceiptGrants, goodsReceiptRoute } from './goods-receipt-route';
import { exact } from './part-quantity';
import { Preferences } from './preferences';
import { purchaseDefinitions, purchaseProcess } from './process-stages';
import { ProcessStrip } from './process-strip';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { RecordLayout } from './record-layout';
import { recordScopeQuery } from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { readSalesOrder, salesOrdersRoute } from './sales-api';
import {
  Feedback,
  ListPanel,
  PageHeading,
  StatusLabel,
  parentCrumbs,
} from './ui';
import { status, statuses, Values } from './values';

export const readFailures = {
  denied: 'goodsReceiptDenied',
  missing: 'goodsReceiptMissing',
  unavailable: 'goodsReceiptUnavailable',
} as const satisfies Record<
  Exclude<PurchasingRead<unknown>['kind'], 'ok'>,
  Message
>;

type Loaded = { order: OrderPurchaseOrder; receipts: ReceiptStatus };

/** What has come in, as Inventory booked it: Purchasing learns the last
 * receipt a moment later and would still show the order as open. */
function received(
  order: OrderPurchaseOrder,
  receipts: ReceiptStatus,
): OrderPurchaseOrder['state'] {
  if (order.state !== 'issued' && order.state !== 'partly_received')
    return order.state;
  if (receipts.state === 'received') return 'received';
  return receipts.receipts.length ? 'partly_received' : order.state;
}

/**
 * A purchase order's goods receipt: what was expected, each receipt as
 * Inventory booked it and by whom, and ordered against received per line.
 * Without an ID, the purchase orders to receive. A permitted person books
 * what arrived on its own page (goods-receipt-new).
 */
@Component({
  imports: [
    ArticleBrief,
    RecordIcon,
    ArticleVersionBadge,
    BusinessDocuments,
    RecordLink,
    MailNewBlock,
    ActionIcon,
    PurchaseDue,
    Feedback,
    HlmButtonImports,
    ListPanel,
    PageHeading,
    ProcessStrip,
    RecordCell,
    RecordLayout,
    RecordList,
    RouterLink,
    StatusLabel,
    HlmProgressImports,
  ],
  host: { class: 'grid min-w-0 gap-(--section-gap)' },
  template: `
    <nabs-page-heading
      [title]="title()"
      [description]="orderId() ? undefined : t()('goodsReceiptsIntro')"
      [crumbs]="crumbs()"
    />
    @if (orderId()) {
      <nabs-process-strip
        [label]="t()('purchaseFlow')"
        [parent]="salesParent()"
        [stages]="stages()"
        current="receipt"
      />
    }
    @if (message(); as notice) {
      @if (notice === 'busy') {
        <nabs-feedback [message]="t()('busy')" />
      } @else {
        <nabs-feedback tone="error" [message]="t()(notice)" />
        @if (notice === 'goodsReceiptUnavailable') {
          <button
            hlmBtn
            variant="outline"
            type="button"
            class="justify-self-start"
            (click)="retry()"
          >
            <nabs-action-icon action="retry" />
            {{ t()('goodsReceiptRetry') }}
          </button>
        }
      }
    }
    @if (loaded(); as saved) {
      @let order = saved.order;
      @let status = saved.receipts;
      <nabs-record-layout>
        <section
          id="goods-receipt-facts"
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="goods-receipt-status"
        >
          <h2
            class="mt-0 mb-3 flex items-center gap-2 text-base font-semibold"
            id="goods-receipt-status"
          >
            {{ t()('salesOrderStatus') }}:
            <nabs-status-label
              [tone]="purchaseStatus[order.state].tone"
              [icon]="purchaseStatus[order.state].icon"
              >{{ t()(purchaseStatus[order.state].label) }}</nabs-status-label
            >
            @if (order.overdue) {
              <nabs-status-label tone="error">{{
                t()('orderPurchasingOverdue')
              }}</nabs-status-label>
            }
          </h2>
          @if (order.state === 'cancelled') {
            <p>{{ t()('goodsReceiptCancelled') }}</p>
          }
          @if (progress(); as state) {
            <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div class="grid min-w-0 flex-1 basis-60 gap-2">
                <p
                  class="m-0 text-xl font-semibold text-foreground tabular-nums"
                >
                  {{ state.text }}
                </p>
                <hlm-progress
                  class="h-2 max-w-md"
                  [value]="state.percent"
                  [attr.aria-label]="state.text"
                  ><hlm-progress-indicator
                /></hlm-progress>
              </div>
              @if (canBook()) {
                <a
                  hlmBtn
                  data-step="receive"
                  [routerLink]="[route, order.number ?? order.id, 'new']"
                  [queryParams]="scopeQuery()"
                  ><nabs-action-icon action="receive" />{{
                    t()('goodsReceiptBook')
                  }}</a
                >
              }
            </div>
          }
          <dl
            class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
          >
            <dt>{{ t()('goodsReceiptOrder') }}</dt>
            <dd>
              @if (orderLink(); as link) {
                <a [routerLink]="link.route" [queryParams]="link.queryParams"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="purchase-order"
                  /><bdi>{{ order.number }}</bdi></a
                >
              } @else {
                <bdi>{{ order.number }}</bdi>
              }
              @if (order.issuedAt; as at) {
                <span class="text-sm text-muted-foreground">
                  · {{ format().instant(at) }}
                  @if (by(order); as actor) {
                    · {{ actor }}
                  }
                </span>
              }
            </dd>
            <dt>{{ t()('goodsReceiptSupplier') }}</dt>
            <dd>
              <nabs-record-link kind="partner" [ref]="order.supplier.id"
                ><bdi>{{ order.supplier.name }}</bdi></nabs-record-link
              >
              ·
              <bdi class="font-mono text-muted-foreground">{{
                order.supplier.code
              }}</bdi>
            </dd>
            <!-- What we ordered for, and the one due date with its origin:
                 the supplier's confirmation counts once there is one. -->
            <dt>{{ t()('goodsReceiptOrderedFor') }}</dt>
            <dd>
              {{ format().date(order.expectedDate) }}
            </dd>
            <dt>{{ t()('goodsReceiptExpected') }}</dt>
            <dd>
              <nabs-purchase-due
                [order]="order"
                [class.font-semibold]="order.dueSource === 'confirmed'"
              />
            </dd>
            <dt>{{ t()('goodsReceiptForSalesOrder') }}</dt>
            <dd>
              @if (salesParent(); as link) {
                <a [routerLink]="link.route" [queryParams]="link.queryParams">{{
                  salesOrderName(order.salesOrderId)
                }}</a>
              } @else if (order.salesOrderId) {
                {{ t()('salesOrderDetail') }}
              } @else {
                {{ t()('goodsReceiptForStock') }}
              }
            </dd>
          </dl>
        </section>

        <section
          id="goods-receipt-lines"
          nabsListPanel
          headingId="goods-receipt-lines-heading"
          [title]="t()('goodsReceiptLines')"
        >
          <nabs-record-list
            listId="goods-receipt.lines"
            [caption]="t()('goodsReceiptLines')"
            [hideCaption]="true"
            [rows]="lines()"
            key="lineId"
          >
            <ng-template
              [nabsCellOf]="lines()"
              [sortValue]="(line) => line.name"
              nabsCell="goodsReceiptArticle"
              [label]="t()('goodsReceiptArticle')"
              let-line
            >
              <bdi class="block font-medium">{{ line.name }}</bdi>
              <span class="block font-mono text-xs text-muted-foreground"
                ><nabs-record-link kind="article" [ref]="line.sku"
                  ><bdi>{{ line.sku }}</bdi></nabs-record-link
                >
                <nabs-article-version
                  [label]="line.version?.label ?? line.revision"
                />
              </span>
            </ng-template>
            <ng-template
              [nabsCellOf]="lines()"
              [sortValue]="(line) => +line.ordered"
              nabsCell="goodsReceiptOrdered"
              [label]="t()('goodsReceiptOrdered')"
              let-line
              numeric
            >
              {{ format().quantity(line.ordered, line.unit) }}
            </ng-template>
            @if (selected()) {
              <ng-template
                [nabsCellOf]="lines()"
                [sortValue]="(line) => +line.now"
                nabsCell="goodsReceiptThisReceipt"
                [label]="t()('goodsReceiptThisReceipt')"
                let-line
                numeric
              >
                <strong>
                  {{ format().quantity(line.now, line.unit) }}
                </strong>
              </ng-template>
            }
            <ng-template
              [nabsCellOf]="lines()"
              [sortValue]="(line) => +line.received"
              nabsCell="goodsReceiptReceived"
              [label]="t()('goodsReceiptReceived')"
              let-line
              numeric
            >
              {{ format().quantity(line.received, line.unit) }}
            </ng-template>
            <ng-template
              [nabsCellOf]="lines()"
              [sortValue]="(line) => +line.open"
              nabsCell="goodsReceiptOpen"
              [label]="t()('goodsReceiptOpen')"
              let-line
              numeric
            >
              {{ format().quantity(line.open, line.unit) }}
            </ng-template>
          </nabs-record-list>
        </section>

        <section
          id="goods-receipt-bookings"
          nabsListPanel
          headingId="goods-receipt-bookings-heading"
          [title]="t()('goodsReceiptBookings')"
        >
          @if (!status.receipts.length) {
            <p class="m-0 text-muted-foreground">
              {{ t()('goodsReceiptNoBookings') }}
            </p>
          }
          <ol class="m-0 grid list-none gap-2 p-0">
            @for (receipt of status.receipts; track receipt.id) {
              <li
                [id]="'goods-receipt-' + receipt.id"
                class="rounded-md border p-3"
                [class.border-primary]="selected()?.id === receipt.id"
              >
                <p class="m-0 font-medium">
                  {{
                    t()('goodsReceiptBookedAt').replace(
                      '{date}',
                      format().instant(receipt.recordedAt)
                    )
                  }}
                  @if (by(receipt); as actor) {
                    · {{ actor }}
                  }
                </p>
                <ul class="m-0 mt-1 ps-4">
                  @for (line of receipt.lines; track $index) {
                    <li>
                      {{ format().of(line.quantity, line.unit) }}
                      <bdi>{{ names().get(line.lineId) ?? line.sku }}</bdi>
                      <bdi
                        class="block font-mono text-xs text-muted-foreground [overflow-wrap:anywhere] sm:ms-1 sm:inline"
                      >
                        <nabs-record-link kind="article" [ref]="line.sku">{{
                          line.sku
                        }}</nabs-record-link>
                        <nabs-article-version [label]="line.version?.label" />
                        @if (line.lot) {
                          · {{ t()('unitLotText').replace('{lot}', line.lot) }}
                        }
                      </bdi>
                    </li>
                  }
                </ul>
                @if (receipt.allocations.length) {
                  <p class="m-0 mt-2">{{ t()('orderPurchasingServed') }}</p>
                  <ul class="m-0 mt-1 ps-4">
                    @for (served of receipt.allocations; track $index) {
                      <li>
                        <nabs-record-link
                          kind="sales-order"
                          [ref]="served.salesOrderId"
                          >{{
                            salesOrderName(served.salesOrderId)
                          }}</nabs-record-link
                        >
                        ·
                        <nabs-record-link kind="article" [ref]="served.sku">{{
                          served.sku
                        }}</nabs-record-link>:
                        {{ format().quantity(served.quantity, served.unit) }}
                        @if (served.deliveryDate) {
                          · {{ t()('orderPurchasingDeliveryDate') }}
                          {{ format().date(served.deliveryDate) }}
                        }
                      </li>
                    }
                  </ul>
                }
                @if (selected()?.id !== receipt.id) {
                  <a
                    hlmBtn
                    variant="ghost"
                    size="sm"
                    class="-ms-2 mt-1"
                    [routerLink]="[route, order.id, receipt.id]"
                    [queryParams]="scopeQuery()"
                    ><nabs-action-icon action="open" />{{
                      t()('goodsReceiptOpenBooking')
                    }}</a
                  >
                }
              </li>
            }
          </ol>
        </section>
        @if (canReadDocuments()) {
          <nabs-business-documents
            kind="order-purchase-order"
            [entityId]="order.id"
            [scope]="documentScope()"
          />
        }
      </nabs-record-layout>
    }
    @if (!orderId() && !message()) {
      <nabs-mail-new class="mb-(--section-gap) block" step="goods-receipts" />
      <section
        nabsListPanel
        headingId="goods-receipt-list"
        [title]="t()('goodsReceiptsExpectedAndReceived')"
      >
        <nabs-record-list
          listId="goods-receipt"
          [caption]="t()('goodsReceipts')"
          [hideCaption]="true"
          [columns]="columns()"
          [rows]="found()"
          [key]="orderKey"
          [emptyText]="
            t()(query() ? 'goodsReceiptsNotFound' : 'goodsReceiptsEmpty')
          "
        >
          <ng-template [nabsCellOf]="found()" nabsCell="supplier" let-order>
            {{ order.supplier.name }}
            <!-- Alike parts of several orders are told apart by what they are. -->
            @for (line of hits(order); track line.lineId) {
              <nabs-article-brief
                class="mt-2"
                [sku]="line.sku ?? ''"
                [name]="line.name"
                [full]="true"
              />
            }
          </ng-template>
          <ng-template [nabsCellOf]="found()" nabsCell="state" let-order>
            @let state = stateOf(order.state);
            <nabs-status-label [tone]="state.tone" [icon]="state.icon">{{
              t()(state.label)
            }}</nabs-status-label>
            @if (order.overdue) {
              <nabs-status-label tone="error">{{
                t()('orderPurchasingOverdue')
              }}</nabs-status-label>
            } @else if (order.dueDate === today && order.state !== 'received') {
              <nabs-status-label tone="warning">{{
                t()('goodsReceiptToday')
              }}</nabs-status-label>
            }
          </ng-template>
        </nabs-record-list>
      </section>
    }
  `,
})
export class GoodsReceipt {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly purchaseStatus = statuses.purchaseOrder;
  protected readonly stateOf = (state: string) =>
    status('purchaseOrder', state);
  protected readonly route = goodsReceiptRoute;
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, {
    requireSync: true,
  });
  protected readonly orderId = computed(() => this.params().get('id'));
  private readonly receiptId = computed(() => this.params().get('receipt'));
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly canBook = computed(
    () =>
      (this.api.grant()?.permissions.includes(orderPurchasingGrants.receive) ??
        false) &&
      !!this.loaded()?.receipts.lines.some((line) => line.open !== '0'),
  );
  private readonly attempt = signal(0);
  protected readonly documentScope = computed(() => this.api.grant());
  protected readonly canReadDocuments = computed(
    () => this.api.grant()?.permissions.includes(documentGrants.read) ?? false,
  );
  protected readonly loaded = signal<Loaded | null>(null);
  protected readonly list = signal<OrderPurchaseOrder[] | null>(null);
  protected readonly today = isoDay(new Date());
  protected readonly query = signal('');
  /** The delivery at the door: by supplier, article, order number or the
   * supplier's confirmation number. */
  protected readonly found = computed(() => {
    const text = this.query().toLowerCase();
    return (
      this.list()?.filter((order) =>
        [
          order.number,
          order.supplier.name,
          order.confirmation?.supplierReference,
          ...order.lines.flatMap((line) => [
            line.name,
            line.sku,
            line.supplierArticleNumber,
          ]),
        ].some((value) => value?.toLowerCase().includes(text)),
      ) ?? null
    );
  });
  /** The searched articles of one order, once few orders are left. */
  protected hits(order: OrderPurchaseOrder) {
    const text = this.query().toLowerCase();
    if (!text || (this.found()?.length ?? 0) > 5) return [];
    return order.lines
      .filter(
        (line) =>
          line.sku &&
          [line.name, line.sku, line.supplierArticleNumber].some((value) =>
            value?.toLowerCase().includes(text),
          ),
      )
      .slice(0, 3);
  }
  protected readonly message = signal<Message | null>(null);
  protected readonly orderKey = (order: OrderPurchaseOrder) => order.id;

  protected readonly title = computed(() => {
    const t = this.t();
    if (!this.orderId()) return t('goodsReceipts');
    const number = this.loaded()?.order.number;
    return number
      ? t('goodsReceiptTitle').replace('{number}', number)
      : t('goodsReceiptUnnumbered');
  });
  protected readonly crumbs = computed(() =>
    this.orderId()
      ? parentCrumbs({
          label: this.t()('goodsReceipts'),
          route: [goodsReceiptRoute],
          queryParams: this.scopeQuery(),
        })
      : [],
  );
  protected readonly selected = computed(() => {
    const id = this.receiptId();
    return id
      ? (this.loaded()?.receipts.receipts.find((entry) => entry.id === id) ??
          null)
      : null;
  });
  // Article names come from the purchase order; Inventory knows the SKU.
  protected readonly names = computed(
    () =>
      new Map(
        (this.loaded()?.order.lines ?? []).flatMap((line) =>
          line.lineId ? [[line.lineId, line.name] as const] : [],
        ),
      ),
  );
  /** The numbers of the customer orders this delivery is for. */
  private readonly salesNumbers = signal<ReadonlyMap<string, string>>(
    new Map(),
  );
  protected readonly salesOrderName = (id: string | null) =>
    this.salesNumbers().get(id ?? '') ?? this.t()('salesOrderDetail');
  protected readonly lines = computed(() => {
    const saved = this.loaded();
    if (!saved) return [];
    const receipt = this.selected();
    const names = this.names();
    // Inventory keeps a separate version snapshot on each expected and booked line.
    return saved.receipts.lines.map((line) => ({
      ...line,
      name: names.get(line.lineId) ?? line.sku,
      // A line split over shelves has a part for each.
      now: String(
        (receipt?.lines ?? [])
          .filter((entry) => entry.lineId === line.lineId)
          .reduce((sum, { quantity }) => exact(sum + Number(quantity)), 0),
      ),
    }));
  });
  protected readonly orderLink = computed(() => {
    const order = this.loaded()?.order;
    const scope = this.scopeQuery();
    return order?.number && scope && this.api.canReadPurchaseOrders()
      ? { route: [purchaseDirectoryRoute, order.number], queryParams: scope }
      : null;
  });
  protected readonly salesParent = computed(() => {
    const id = this.loaded()?.order.salesOrderId;
    const scope = this.scopeQuery();
    return id && scope && this.api.grant()?.permissions.includes(salesOrderRead)
      ? {
          label: this.t()('processBackToOrder'),
          route: [salesOrdersRoute, id],
          queryParams: scope,
        }
      : undefined;
  });
  protected readonly stages = computed(() => {
    const order = this.loaded()?.order;
    const link = this.orderLink();
    return purchaseProcess(this.t(), {
      need: { state: order?.salesOrderId ? 'done' : undefined },
      'purchase-order': { link, state: order ? 'done' : undefined },
      confirmation: { state: order?.confirmation ? 'done' : undefined },
      receipt: {
        state:
          order?.state === 'received'
            ? 'done'
            : order && order.state !== 'cancelled'
              ? 'current'
              : undefined,
      },
    });
  });
  protected by(step: { by: string | null; byName: string | null }) {
    return stepBy(this.t(), this.api.actorId(), step.by, step.byName);
  }
  /** What has come in, in the articles' unit or, where they differ, in lines. */
  protected readonly progress = computed(() => {
    const saved = this.loaded();
    const lines = this.lines();
    if (
      !saved ||
      !lines.length ||
      !['issued', 'partly_received', 'received'].includes(saved.order.state)
    )
      return null;
    const { quantity } = this.format();
    const [{ unit }] = lines;
    const alike = lines.every((line) => line.unit === unit);
    const sum = (key: 'ordered' | 'received' | 'open') =>
      lines.reduce((total, line) => exact(total + Number(line[key])), 0);
    const [total, done, open] = alike
      ? [sum('ordered'), sum('received'), sum('open')]
      : [
          lines.length,
          lines.filter((line) => line.open === '0').length,
          lines.filter((line) => line.open !== '0').length,
        ];
    const shown = (value: number) =>
      alike ? quantity(String(value)) : String(value);
    return {
      percent: total ? Math.min(100, Math.round((done / total) * 100)) : 0,
      text: this.t()(
        alike ? 'goodsReceiptProgress' : 'goodsReceiptProgressLines',
      )
        .replace('{done}', shown(done))
        .replace(
          '{total}',
          alike ? quantity(String(total), unit) : String(total),
        )
        .replace('{open}', shown(open)),
    };
  });
  protected readonly columns = computed(
    (): RecordColumn<OrderPurchaseOrder>[] => {
      const t = this.t();
      const { date } = this.format();
      const scope = this.scopeQuery();
      return [
        {
          key: 'number',
          summary: 'reference',
          label: t('goodsReceiptOrder'),
          header: true,
          value: (order) => order.number ?? '',
          sort: (order) => order.number ?? '',
          link: (order) => ({
            route: [goodsReceiptRoute, order.number ?? order.id],
            queryParams: scope ?? undefined,
          }),
        },
        {
          key: 'supplier',
          summary: 'title',
          label: t('goodsReceiptSupplier'),
          value: (order) => order.supplier.name,
          sort: (order) => order.supplier.name,
        },
        {
          key: 'state',
          summary: 'status',
          label: t('salesOrderStatus'),
          sort: (row) => t(this.stateOf(row.state).label),
        },
        {
          key: 'expected',
          summary: 'figure',
          label: t('goodsReceiptExpected'),
          value: (order) => date(order.dueDate),
          sort: (order) => order.dueDate,
        },
      ];
    },
  );

  constructor() {
    inject(PageSearch).register({
      label: 'goodsReceipts',
      placeholder: 'goodsReceiptsSearch',
      url: 'shared',
      available: computed(() => !this.orderId()),
      query: this.query.asReadonly(),
      search: (text) => this.query.set(text.trim()),
      clear: () => this.query.set(''),
    });
    forgetClearedSearch(this.query);
    const link = toSignal(inject(ActivatedRoute).queryParamMap, {
      requireSync: true,
    });
    effect(() => {
      const q = link().get('q');
      if (q && bookmarkSearchTerm(q)) this.query.set(q);
    });
    inject(WorkspaceRecords).watch(() => {
      const saved = this.loaded()?.order;
      return saved?.number
        ? {
            area: 'goodsReceipts',
            route: [goodsReceiptRoute, saved.number],
            label: saved.number,
          }
        : null;
    });
    effect((onCleanup) => {
      const id = this.orderId();
      this.attempt();
      this.api.scopedContext();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.loaded.set(null);
      this.list.set(null);
      const held = this.api.grant()?.permissions ?? [];
      if (!goodsReceiptGrants.every((grant) => held.includes(grant))) {
        this.message.set('goodsReceiptDenied');
        return;
      }
      this.message.set(id ? 'busy' : null);
      void (id
        ? this.read(id, controller.signal)
        : this.readList(controller.signal));
    });
  }

  protected retry() {
    this.attempt.update((attempt) => attempt + 1);
  }

  private async read(id: string, signal: AbortSignal) {
    const headers = this.api.requestHeaders();
    // A link may name the PO number (core#855); receipts need the ID.
    const order = await readOrderPurchaseOrder(id, headers, signal);
    if (signal.aborted) return;
    if (order.kind !== 'ok') {
      this.message.set(readFailures[order.kind]);
      return;
    }
    const receipts = await readReceipts(order.value.id, headers, signal);
    if (signal.aborted) return;
    if (receipts.kind !== 'ok') {
      this.message.set(
        receipts.kind === 'missing'
          ? 'goodsReceiptNotInInventory'
          : readFailures[receipts.kind],
      );
      return;
    }
    this.message.set(null);
    this.loaded.set({
      order: { ...order.value, state: received(order.value, receipts.value) },
      receipts: receipts.value,
    });
    if (!this.api.grant()?.permissions.includes(salesOrderRead)) return;
    const orders = [
      order.value.salesOrderId,
      ...receipts.value.receipts.flatMap((receipt) =>
        receipt.allocations.map((entry) => entry.salesOrderId),
      ),
    ].filter((entry) => entry !== null);
    await pooled(
      [...new Set(orders)],
      4,
      (entry) => readSalesOrder(entry, headers, signal),
      (entry, read) => {
        const number = read.kind === 'found' ? read.order.orderNumber : null;
        if (number && !signal.aborted)
          this.salesNumbers.update((known) =>
            new Map(known).set(entry, number),
          );
      },
    );
  }

  private async readList(signal: AbortSignal) {
    const headers = this.api.requestHeaders();
    const [waiting, received] = await Promise.all([
      waitingPurchaseOrders(headers, signal),
      listOrderPurchaseOrders({ state: 'received' }, headers, signal),
    ]);
    if (signal.aborted) return;
    if (waiting.kind !== 'ok') this.message.set(readFailures[waiting.kind]);
    else if (received.kind !== 'ok')
      this.message.set(readFailures[received.kind]);
    else
      this.list.set(
        [...waiting.value, ...received.value.items].filter(bringsGoods),
      );
  }
}
