import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { RouterLink } from '@angular/router';
import { ArticleApi, salesOrderRead } from './article-api';
import type { Message } from './messages';
import {
  listOrderPurchaseOrders,
  orderPurchasingGrants,
  type OrderPurchaseOrder,
} from './order-purchasing-api';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { Preferences } from './preferences';
import { PageStepper, type PageSize } from './page-stepper';
import { status, Values } from './values';
import { recordScopeQuery } from './record-links';
import { salesOrdersRoute } from './sales-api';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { Feedback, StatusLabel } from './ui';
import { TagChips } from './record-tags';

// Purchase orders raised for Sales orders (core#660) and for stock
// (core#720), optionally only those requiring attention.
@Component({
  selector: 'nabs-order-purchase-list',
  imports: [
    RecordIcon,
    ActionIcon,
    HlmButtonImports,
    Feedback,
    RecordCell,
    RecordList,
    PageStepper,
    RouterLink,
    StatusLabel,
    TagChips,
  ],
  template: `
    @if (message() === 'busy') {
      <nabs-record-list
        [caption]="caption()"
        [hideCaption]="true"
        [columns]="columns()"
        [rows]="null"
        [key]="orderKey"
      />
    } @else if (rows(); as list) {
      @if (!list.length) {
        <p>
          {{
            t()(
              view() === 'overdue'
                ? 'orderPurchaseListNoOverdue'
                : view() === 'unconfirmed'
                  ? 'purchaseNoUnconfirmed'
                  : 'orderPurchaseListEmpty'
            )
          }}
        </p>
      } @else {
        <nabs-record-list
          listId="purchase-orders.sales-stock"
          [exportFrom]="exportFrom()"
          [pageOnly]="!!next() || cursors().length > 0"
          [caption]="caption()"
          [hideCaption]="true"
          [columns]="columns()"
          [rows]="list"
          [key]="orderKey"
        >
          <ng-template [nabsCellOf]="list" nabsCell="state" let-order>
            @let state = purchaseStatus(order.state);
            <nabs-status-label [tone]="state.tone" [icon]="state.icon">{{
              t()(state.label)
            }}</nabs-status-label>
            @if (order.overdue) {
              <nabs-status-label tone="error">{{
                t()('orderPurchasingOverdue')
              }}</nabs-status-label>
            } @else if (unconfirmed(order)) {
              <nabs-status-label tone="warning">{{
                t()('purchaseUnconfirmed')
              }}</nabs-status-label>
            }
          </ng-template>
          <ng-template [nabsCellOf]="list" nabsCell="tags" let-order>
            <nabs-tag-chips [tags]="order.tags" />
          </ng-template>
          <ng-template [nabsCellOf]="list" nabsCell="sales" let-order>
            @let salesOrder = order.salesOrderId ?? order.forSalesOrderId;
            @if (!salesOrder) {
              {{ t()('orderPurchaseListForStock') }}
            } @else if (salesScope(); as scope) {
              <a
                [routerLink]="[salesOrdersRoute, salesOrder]"
                [queryParams]="scope"
                ><nabs-record-icon
                  class="me-1.5 align-[-0.15em]"
                  kind="sales-order"
                />{{ t()('orderPurchaseListOpenSalesOrder') }}</a
              >
            } @else {
              {{ t()('orderPurchaseListForSalesOrder') }}
            }
          </ng-template>
        </nabs-record-list>
      }
    } @else if (message(); as notice) {
      <nabs-feedback tone="error" [message]="t()(notice)" />
      @if (notice === 'unavailable') {
        <button hlmBtn variant="outline" type="button" (click)="reload()">
          <nabs-action-icon action="retry" />
          {{ t()('orderPurchaseListRetry') }}
        </button>
      }
    }
    @if (items() || message() === 'busy') {
      <nabs-page-stepper
        [page]="cursors().length + 1"
        [pageSize]="pageSize()"
        (pageSizeChange)="pageSize.set($event)"
        [complete]="!!items()"
        [busy]="message() === 'busy'"
        [hasNext]="!!next()"
        (previous)="previous()"
        (next)="forward()"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      overflow-wrap: anywhere;
    }
    /* On a phone the list panel lays out filters and sort in one row. */
    @container list-toolbar (width > 0) {
      :host {
        display: contents;
      }
    }
  `,
})
export class OrderPurchaseList {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly salesOrdersRoute = salesOrdersRoute;
  readonly view = input.required<'sales' | 'overdue' | 'unconfirmed'>();
  /** Only the orders with this tag. */
  readonly tag = input<string | null>(null);
  /** Only the orders for this article. */
  readonly sku = input<string | null>(null);
  /** Only the orders to this supplier. */
  readonly supplierId = input<string | null>(null);
  /** The list's name, the heading it is shown under. */
  readonly caption = input.required<string>();
  // Cursors of the pages before the current one; the owner's cursor ahead.
  protected readonly cursors = signal<(string | undefined)[]>([]);
  protected readonly pageSize = signal<PageSize>(50);
  private readonly after = signal<string | undefined>(undefined);
  protected readonly next = signal<string | null>(null);
  protected readonly items = signal<OrderPurchaseOrder[] | null>(null);
  /** Exceptions first: overdue, then still unconfirmed by the supplier;
   * within each group the list keeps its order. */
  protected readonly rows = computed(() => {
    const list = this.items();
    if (!list) return null;
    const rank = (order: OrderPurchaseOrder) =>
      order.overdue ? 0 : this.unconfirmed(order) ? 1 : 2;
    return [0, 1, 2].flatMap((group) =>
      list.filter((order) => rank(order) === group),
    );
  });
  protected unconfirmed(order: OrderPurchaseOrder) {
    return (
      (order.state === 'issued' || order.state === 'partly_received') &&
      !order.confirmation
    );
  }
  protected readonly message = signal<Message | null>(null);
  private readonly attempt = signal(0);
  protected readonly salesScope = computed(() => {
    const grant = this.api.grant();
    return grant?.permissions.includes(salesOrderRead)
      ? recordScopeQuery(grant)
      : null;
  });
  private lifetime = new AbortController();

  constructor() {
    // A new filter starts again at the first page.
    effect(() => {
      this.view();
      this.tag();
      this.sku();
      this.supplierId();
      this.pageSize();
      this.api.scopedContext();
      untracked(() => {
        this.cursors.set([]);
        this.after.set(undefined);
      });
    });
    effect(() => {
      const view = this.view();
      const after = this.after();
      this.attempt();
      this.api.scopedContext();
      const allowed =
        this.api.grant()?.permissions.includes(orderPurchasingGrants.read) ??
        false;
      const limit = this.pageSize();
      const filter = {
        tag: this.tag(),
        sku: this.sku(),
        supplierId: this.supplierId(),
      };
      untracked(() => void this.load(allowed, view, after, limit, filter));
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  private async load(
    allowed: boolean,
    view: 'sales' | 'overdue' | 'unconfirmed',
    after: string | undefined,
    limit: PageSize,
    filter: {
      tag: string | null;
      sku: string | null;
      supplierId: string | null;
    },
  ) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    const signal = this.lifetime.signal;
    this.items.set(null);
    this.next.set(null);
    if (!allowed) {
      this.message.set('denied');
      return;
    }
    this.message.set('busy');
    const result = await listOrderPurchaseOrders(
      {
        overdue: view === 'overdue',
        unconfirmed: view === 'unconfirmed',
        tag: filter.tag ?? undefined,
        sku: filter.sku ?? undefined,
        supplierId: filter.supplierId ?? undefined,
        after,
        limit,
      },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    if (result.kind === 'ok') {
      this.items.set(result.value.items);
      this.next.set(result.value.next);
      this.message.set(null);
    } else
      this.message.set(result.kind === 'denied' ? 'denied' : 'unavailable');
  }

  protected forward() {
    const next = this.next();
    if (!next) return;
    this.cursors.update((list) => [...list, this.after()]);
    this.after.set(next);
  }

  protected previous() {
    const list = this.cursors();
    if (!list.length) return;
    this.cursors.set(list.slice(0, -1));
    this.after.set(list.at(-1));
  }

  protected reload() {
    this.attempt.update((value) => value + 1);
  }

  protected readonly purchaseStatus = (state: string) =>
    status('purchaseOrder', state);
  protected readonly orderKey = (order: OrderPurchaseOrder) => order.id;
  private readonly format = inject(Values).format;
  protected readonly exportFrom = computed(() => {
    const view = this.view();
    return {
      path: '/v1/procurement/order-purchase-orders',
      query: {
        overdue: view === 'overdue' ? 'true' : null,
        unconfirmed: view === 'unconfirmed' ? 'true' : null,
        tag: this.tag(),
        sku: this.sku(),
        supplier_id: this.supplierId(),
      },
    };
  });
  protected readonly columns = computed(
    (): RecordColumn<OrderPurchaseOrder>[] => {
      const t = this.t();
      const format = this.format();
      const scope = recordScopeQuery(this.api.grant());
      return [
        {
          key: 'number',
          summary: 'reference',
          label: t('orderPurchaseListOrder'),
          header: true,
          value: (order) => order.number ?? t('orderPurchasingDraft'),
          link: (order) => ({
            route: [purchaseDirectoryRoute, order.number ?? order.id],
            queryParams: scope ?? undefined,
          }),
        },
        {
          key: 'supplier',
          summary: 'title',
          label: t('orderPurchaseListSupplier'),
          value: (order) => `${order.supplier.name} · ${order.supplier.code}`,
        },
        {
          key: 'expected',
          sort: (order) => order.dueDate,
          label: t('orderPurchasingExpected'),
          value: (order) => format.date(order.dueDate),
        },
        // Left out for someone who may not see purchase prices.
        ...(this.items()?.some((order) => order.total !== null)
          ? [
              {
                key: 'total',
                sort: (order: OrderPurchaseOrder) => Number(order.total),
                summary: 'figure' as const,
                label: t('orderPurchasingTotal'),
                numeric: true,
                value: (order: OrderPurchaseOrder) =>
                  order.total === null
                    ? ''
                    : format.money(order.total, order.currency),
              },
            ]
          : []),
        {
          key: 'state',
          label: t('salesOrderStatus'),
          summary: 'status',
          sort: (order) => t(this.purchaseStatus(order.state).label),
        },
        {
          key: 'sales',
          label: t('orderPurchaseListSalesOrder'),
          sort: (order) => order.salesOrderId ?? order.forSalesOrderId,
        },
        {
          key: 'tags',
          label: t('tags'),
          sort: (order) => order.tags.join(' '),
        },
      ];
    },
  );
}
