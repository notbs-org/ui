import { AssistantPanel } from './assistant-panel';
import { tagQuery } from './tag-values';
import { validSku } from './bom-pin';
import { MailNewBlock } from './mail-new-block';
import { ActionIcon } from './action-icon';
import { PurchaseOrderInvoices } from './purchase-order-invoices';
import { supplierInvoiceGrants } from './supplier-invoice-api';
import { PurchaseOrderChanges } from './purchase-order-changes';
import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { BrowserIdentity } from './browser-identity';
import { ArticleApi, purchaseOrderRead } from './article-api';
import type { Message } from './messages';
import { FilterBar } from './filter-bar';
import { PageSearch, type PageSearchContext } from './page-search';
import { Preferences } from './preferences';
import {
  isPurchaseOrderNumber,
  purchaseDirectoryRoute,
  purchaseOrderReference,
} from './purchase-directory-api';
import {
  purchaseViewParam,
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { Feedback, ListPanel, PageHeading, type Crumb } from './ui';
import { OrderPurchaseList } from './order-purchase-list';
import { RecordTags } from './record-tags';
import {
  bringsGoods,
  orderPurchasingGrants,
  readOrderPurchaseOrder,
  stockOrderRoute,
  type OrderPurchaseOrder,
} from './order-purchasing-api';
import { StockPurchaseOrders } from './stock-purchase-orders';
import { BusinessDocuments } from './business-documents';
import { documentReadGrant } from './documents-api';
import { goodsReceiptGrants, goodsReceiptRoute } from './goods-receipt-route';
import { salesOrdersRoute } from './sales-api';
import { RouterLink } from '@angular/router';
import { DocumentTitle } from './document-title';
import { WorkspaceRecords } from './workspace-records';
import { SalesCustomerSearch } from './sales-customer-search';
import type { PartnerReference } from './partner-api';

// All purchase orders (for Sales orders and stock), or the overdue or unconfirmed ones.
type PurchaseListMode = 'sales' | 'overdue' | 'unconfirmed';

@Component({
  imports: [
    MailNewBlock,
    ActionIcon,
    HlmButtonImports,
    OrderPurchaseList,
    RecordTags,
    Feedback,
    FilterBar,
    ListPanel,
    PageHeading,
    StockPurchaseOrders,
    BusinessDocuments,
    PurchaseOrderInvoices,
    RouterLink,
    SalesCustomerSearch,
  ],
  templateUrl: './purchase-directory.html',
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class PurchaseDirectory {
  private readonly api = inject(ArticleApi);
  // Documents check the owner read again; the grant only hides the section.
  protected readonly documentScope = computed(() => this.api.grant());
  protected readonly canReadDocuments = computed(
    () => this.api.grant()?.permissions.includes(documentReadGrant) ?? false,
  );
  protected readonly canReadInvoices = computed(
    () =>
      this.api.grant()?.permissions.includes(supplierInvoiceGrants.read) ??
      false,
  );
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly identity = inject(BrowserIdentity);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly directoryRoute = purchaseDirectoryRoute;
  protected readonly newOrderRoute = stockOrderRoute;
  protected readonly canDraft = computed(() =>
    (['draft', 'article', 'partner'] as const).every((name) =>
      this.api.grant()?.permissions.includes(orderPurchasingGrants[name]),
    ),
  );
  private readonly path = toSignal(this.route.url, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  protected readonly reference = computed(() => this.path()[1]?.path);
  protected readonly mode = computed<PurchaseListMode>(() => {
    const view = purchaseViewParam(this.query());
    return view === 'overdue' || view === 'unconfirmed' ? view : 'sales';
  });
  /** The article a link names, such as "Still to come" on its page. */
  private readonly linkedSku = computed(() => this.query().get('sku'));
  private readonly scope = computed(() => {
    const query = this.query();
    if (!this.reference() && !query.keys.length) return null;
    const view = !this.reference() && purchaseViewParam(query);
    const sku = this.linkedSku();
    if (
      query.keys.length !== 2 + (view ? 1 : 0) + (sku === null ? 0 : 1) ||
      (sku !== null && (this.reference() || !validSku(sku))) ||
      (view === 'unconfirmed' && !this.identity.available()?.workspaceAttention)
    )
      return 'invalid';
    return recordLinkScope(query) ?? 'invalid';
  });
  protected readonly scopeLabel = computed(() => {
    const scope = this.scope();
    return scope && scope !== 'invalid' ? this.api.scopeLabel(scope) : null;
  });
  private readonly access = computed(() => {
    const reference = this.reference();
    const scope = this.scope();
    const selector = reference ? purchaseOrderReference(reference) : null;
    if (
      scope === 'invalid' ||
      (reference && (!selector || !scope)) ||
      this.path().some((segment) => Object.keys(segment.parameters).length)
    )
      return { error: 'recordScopeDenied' } as const;
    if (!this.api.freshCredential())
      return { error: 'purchaseDirectorySignIn' } as const;
    const grant = this.api.grant();
    const error = recordScopeStatus(
      scope,
      grant,
      this.api.grants(),
      purchaseOrderRead,
    );
    if (error) return { error };
    if (!grant || !this.api.canReadPurchaseOrders())
      return { error: 'purchaseDenied' } as const;
    return { selector, grant, context: this.api.scopedContext() };
  });
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.access().grant),
  );
  protected readonly crumbs = computed<readonly Crumb[]>(() => {
    const scope = this.scope();
    return this.reference()
      ? [
          {
            label: 'purchaseDirectory',
            route: purchaseDirectoryRoute,
            queryParams: recordScopeQuery(
              scope && scope !== 'invalid' ? scope : undefined,
            ),
          },
        ]
      : [];
  });

  /** "#tag" lists the purchase orders with it. */
  protected readonly tag = signal<string | null>(null);
  /** An article number lists the purchase orders that order it. */
  protected readonly sku = linkedSignal(() => this.linkedSku());
  /** A chosen supplier lists the purchase orders to it. */
  protected readonly supplier = signal<PartnerReference | null>(null);
  protected readonly activeFilters = computed(() => {
    const mode = this.mode();
    const sku = [this.sku()].filter((value) => value !== null);
    return [
      ...(mode !== this.modes()[0]
        ? [{ key: 'mode', label: this.t()(this.modeLabels[mode]) }]
        : []),
      ...(this.tag() ? [{ key: 'tag', label: '#' + this.tag() }] : []),
      ...sku.map((label) => ({ key: 'sku', label })),
      ...[this.supplier()]
        .filter((partner) => partner !== null)
        .map((partner) => ({
          key: 'supplier',
          label: `${partner.name} · ${partner.code}`,
        })),
    ];
  });
  private readonly pageSearchContext: PageSearchContext = {
    label: 'purchaseDirectory',
    placeholder: 'searchPlaceholderPurchaseOrders',
    // Keep search text out of scoped directory links.
    url: 'memory',
    available: computed(() => !this.reference() && !!this.access().grant),
    query: computed(() => {
      const tag = this.tag();
      return tag ? '#' + tag : (this.sku() ?? '');
    }),
    search: (text) => this.searchOrders(text),
    clear: () => this.clear(),
  };
  /** A purchase order number opens that order; "#tag" and an article
   * number filter the list. */
  private searchOrders(text: string) {
    const tag = tagQuery(text);
    this.tag.set(tag);
    this.sku.set(null);
    if (tag) return;
    const value = text.trim().toUpperCase();
    if (isPurchaseOrderNumber(value))
      void this.router.navigate([purchaseDirectoryRoute, value], {
        queryParams: this.scopeQuery(),
      });
    else if (validSku(value)) this.sku.set(value);
  }
  protected readonly allowed = computed(() => !!this.access().grant);
  protected readonly modes = computed<PurchaseListMode[]>(() => [
    'sales',
    'overdue',
    ...(this.identity.available()?.workspaceAttention
      ? ['unconfirmed' as const]
      : []),
  ]);
  protected readonly modeLabels = {
    sales: 'purchaseDirectoryForSales',
    overdue: 'orderPurchasingOverdue',
    unconfirmed: 'purchaseUnconfirmed',
  } as const satisfies Record<PurchaseListMode, Message>;
  protected readonly facets = computed(() =>
    this.modes().length < 2
      ? []
      : [
          {
            key: 'mode',
            label: this.t()('purchaseDirectoryShow'),
            options: this.modes().map((value) => ({
              value,
              label: this.t()(this.modeLabels[value]),
            })),
          },
        ],
  );
  protected changeMode(value: string) {
    const mode = this.modes().find((item) => item === value);
    if (!mode || mode === this.mode()) return;
    void this.show(mode);
  }
  private show(mode: PurchaseListMode, sku = this.linkedSku()) {
    return this.router.navigate([purchaseDirectoryRoute], {
      queryParams: {
        ...this.scopeQuery(),
        view: mode === 'sales' ? null : mode,
        sku,
      },
      replaceUrl: true,
    });
  }
  protected readonly listTitles = {
    sales: 'orderPurchaseList',
    overdue: 'purchaseDirectoryOverdueTitle',
    unconfirmed: 'purchaseUnconfirmed',
  } as const satisfies Record<PurchaseListMode, Message>;
  private readonly reload = signal(0);
  private readonly changes = inject(PurchaseOrderChanges);
  private readonly request = computed(() => ({
    access: this.access(),
    revision: this.reload(),
    purchaseRevision: this.changes.revision(),
  }));
  /** The purchase order the reference names, once read. */
  protected readonly raised = linkedSignal<
    ReturnType<PurchaseDirectory['request']>,
    OrderPurchaseOrder[] | null
  >({ source: this.request, computation: () => null });
  private readonly failure = linkedSignal<
    ReturnType<PurchaseDirectory['request']>,
    Message | null
  >({ source: this.request, computation: () => null });
  protected readonly raisedLinks = computed(() => {
    const order = this.raised()?.[0];
    const held = this.api.grant()?.permissions ?? [];
    const scope = this.scopeQuery();
    if (!order || !scope) return null;
    return {
      sales:
        (order.salesOrderId ?? order.forSalesOrderId)
          ? {
              route: [
                salesOrdersRoute,
                order.salesOrderId ?? order.forSalesOrderId,
              ],
              queryParams: scope,
            }
          : null,
      receipt:
        order.number &&
        order.state !== 'draft' &&
        order.state !== 'cancelled' &&
        // Before the first receipt the order itself offers to book it.
        (order.state !== 'issued' ||
          !held.includes(orderPurchasingGrants.receive)) &&
        bringsGoods(order) &&
        goodsReceiptGrants.every((grant) => held.includes(grant))
          ? { route: [goodsReceiptRoute, order.number], queryParams: scope }
          : null,
    };
  });
  protected readonly message = computed<Message | null>(() => {
    const failure = this.access().error;
    if (failure) return failure;
    if (!this.reference() || this.raised()) return null;
    return this.failure() ?? 'busy';
  });

  constructor() {
    inject(WorkspaceRecords).watch(() => {
      const raised = this.raised()?.[0];
      return raised?.number
        ? {
            area: 'purchaseDirectory',
            route: [purchaseDirectoryRoute, raised.number],
            label: `${raised.number} · ${raised.supplier.name}`,
          }
        : null;
    });
    inject(AssistantPanel).about(() => {
      const number = this.raised()?.[0]?.number;
      return number ? { kind: 'purchase-order', code: number } : null;
    });
    inject(DocumentTitle).record(() => {
      const raised = this.raised()?.[0];
      return raised
        ? (raised.number ?? this.t()('orderPurchasingDraft'))
        : undefined;
    });
    inject(PageSearch).register(this.pageSearchContext);
    effect((onCleanup) => {
      const request = this.request();
      const { access } = request;
      if (!access.selector || !access.grant) return;
      if (!this.api.credentialStillCurrent()) return;
      if (!access.grant.permissions.includes(orderPurchasingGrants.read)) {
        this.failure.set('purchaseDenied');
        return;
      }
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readOrderPurchaseOrder(
        access.selector,
        this.api.requestHeaders(),
        controller.signal,
      ).then((read) => {
        if (
          controller.signal.aborted ||
          this.request() !== request ||
          !this.api.credentialStillCurrent()
        )
          return;
        if (read.kind === 'ok') this.raised.set([read.value]);
        else
          this.failure.set(
            read.kind === 'missing'
              ? 'purchaseDirectoryMissing'
              : read.kind === 'denied'
                ? 'purchaseDenied'
                : 'purchaseDirectoryUnavailable',
          );
      });
    });
  }

  protected remove(key: string) {
    if (key === 'tag') this.tag.set(null);
    else if (key === 'sku') {
      this.sku.set(null);
      if (this.linkedSku()) void this.show(this.mode(), null);
    } else if (key === 'supplier') this.supplier.set(null);
    else void this.show('sales');
  }

  protected clear() {
    this.tag.set(null);
    this.sku.set(null);
    this.supplier.set(null);
    if (this.mode() !== 'sales' || this.linkedSku())
      void this.show('sales', null);
  }

  protected retry() {
    this.reload.update((attempt) => attempt + 1);
  }
}
