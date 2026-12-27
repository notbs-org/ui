import { LineArticles } from './line-articles';
import { RecordIcon } from './record-icon';
import { InternalOrderNew } from './internal-order-new';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { tagQuery } from './tag-values';
import { MailNewBlock } from './mail-new-block';
import { ActionIcon, RowAction } from './action-icon';
import { salesOrderFileSegment } from './sales-order-flow';
import {
  Component,
  computed,
  effect,
  inject,
  Injectable,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import { FilterBar } from './filter-bar';
import type { Message } from './messages';
import type { PartnerReference } from './partner-api';
import { PageSearch, type PageSearchContext } from './page-search';
import { Preferences } from './preferences';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { TagChips } from './record-tags';
import { status, Values } from './values';
import {
  confirmSalesOrder,
  salesArticle,
  salesFilters,
  SalesHttpError,
  salesOrdersRoute,
  validSalesFilter,
  type SalesFilter,
  type SalesOrder as Order,
} from './sales-api';
import { SalesCustomerSearch } from './sales-customer-search';
import {
  readSalesDirectory,
  salesDirectoryPath,
  type SalesDirectoryPage,
  type SalesDirectoryRow,
} from './sales-directory-api';
import { recordScopeQuery } from './record-links';
import { WorkspaceGoalNavigation } from './workspace-goal-navigation';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { PageStepper, type PageSize } from './page-stepper';

// Browser Back rereads the same page. Keep criteria and owner cursors in memory,
// tied to the verified session and the history entry that opened the order.
@Injectable({ providedIn: 'root' })
class SalesDirectoryHistory {
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly api = inject(ArticleApi);
  private entry?: {
    key: string;
    scope: ReturnType<ArticleApi['scopedContext']>;
    filter: SalesFilter | null;
    customer: string | null;
    cursors: readonly string[];
    size: PageSize;
  };

  constructor() {
    effect(() => {
      if (this.entry?.scope !== this.api.scopedContext())
        this.entry = undefined;
    });
  }

  remember(
    filter: SalesFilter | null,
    customer: string | null,
    cursors: readonly string[],
    size: PageSize,
  ) {
    const key = crypto.randomUUID();
    this.entry = {
      key,
      scope: this.api.scopedContext(),
      filter,
      customer,
      cursors,
      size,
    };
    const state = this.location.getState();
    this.location.replaceState(this.router.url, '', {
      ...(state && typeof state === 'object' ? state : {}),
      salesDirectory: key,
    });
  }

  restore() {
    const navigation = this.router.currentNavigation();
    const entry = this.entry;
    return navigation?.trigger === 'popstate' &&
      entry?.key === navigation.extras.state?.['salesDirectory'] &&
      entry?.scope === this.api.scopedContext()
      ? entry
      : undefined;
  }
}

@Component({
  imports: [
    LineArticles,
    RecordIcon,
    HlmLabel,
    HlmNativeSelectImports,
    TagChips,
    MailNewBlock,
    ActionIcon,
    RowAction,
    HlmButtonImports,
    ReactiveFormsModule,
    RouterLink,
    Feedback,
    FilterBar,
    InternalOrderNew,
    ListPanel,
    PageHeading,
    PageStepper,
    StatusLabel,
    SalesCustomerSearch,
    RecordCell,
    RecordList,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('salesOrderList')"
      [description]="t()('salesIntro')"
    >
      @if (canReadOrders() && api.canCreateSalesDraft()) {
        <a
          hlmBtn
          [routerLink]="[salesOrdersRoute, 'new']"
          [queryParams]="orderScope()"
        >
          <nabs-action-icon action="create" />
          {{ t()('orderNew') }}
        </a>
        @if (api.canConfirmSales()) {
          <nabs-internal-order-new />
        }
      }
    </nabs-page-heading>
    @if (!canReadOrders()) {
      <nabs-feedback
        [message]="
          t()(api.freshCredential() ? 'salesReadRequired' : 'salesListSignIn')
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else {
      <nabs-mail-new class="mb-(--section-gap) block" step="sales-orders" />
      <section
        nabsListPanel
        headingId="sales-saved-orders"
        [showTitle]="false"
        [title]="t()('salesSavedOrders')"
      >
        <ng-template #searchFilters>
          <div>
            <label
              hlmLabel
              class="mt-3 mb-1 first:mt-0"
              for="sales-search-field"
              >{{ t()('salesSearchField') }}</label
            >
            <hlm-native-select
              selectId="sales-search-field"
              [formControl]="searchBy"
            >
              @for (field of searchFields; track field) {
                <option hlmNativeSelectOption [value]="field">
                  {{
                    t()(
                      field === 'customer'
                        ? 'salesCustomerDiscovery'
                        : filterLabels[field]
                    )
                  }}
                </option>
              }
            </hlm-native-select>
          </div>
        </ng-template>
        <nabs-filter-bar
          [chipsOnly]="true"
          clearLabel="salesBrowseOrders"
          [facets]="facets()"
          [active]="activeFilters()"
          [disabled]="confirmationPending()"
          (chosen)="show($event.value)"
          (cleared)="browseOrders()"
          (removed)="browseOrders()"
        />
        <nabs-sales-customer-search
          #customerSearch
          class="contents"
          fieldId="sales-directory-customer-query"
          [external]="true"
          [disabled]="confirmationPending()"
          (selected)="findCustomerOrders($event)"
        />
        @let message = listMessage();
        @let retryable = message === 'unavailable';
        <div class="contents">
          @if (message !== 'busy') {
            <nabs-feedback
              [tone]="retryable ? 'error' : 'neutral'"
              [message]="message ? t()(message) : ''"
            />
          }
          @if (retryable) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="retryOrders()"
              [disabled]="confirmationPending()"
            >
              <nabs-action-icon action="retry" />
              {{ t()('salesRetryList') }}
            </button>
          }
        </div>
        @if (message === 'busy' || orders().items.length) {
          <nabs-record-list
            listId="sales-orders"
            [pageOnly]="!!orders().next || cursors().length > 0"
            [caption]="t()('salesSavedOrders')"
            [hideCaption]="true"
            [columns]="columns()"
            [exportFrom]="exportFrom()"
            [rows]="message === 'busy' ? null : orders().items"
            [key]="rowKey"
          >
            <ng-template
              [nabsCellOf]="message === 'busy' ? null : orders().items"
              nabsCell="order"
              let-row
            >
              @let order = row.order;
              @let scope = directoryOrderScope(row);
              @if (scope) {
                <a
                  [routerLink]="[
                    salesOrdersRoute,
                    order.orderNumber ?? order.id,
                  ]"
                  [queryParams]="scope"
                  (click)="rememberDirectory()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="sales-order"
                  />{{ orderReference(order) }}</a
                >
                <a
                  class="ms-1"
                  nabsRowAction="open"
                  [label]="t()('salesOrderFileOpen')"
                  [routerLink]="[salesOrdersRoute, order.id, fileSegment]"
                  [queryParams]="scope"
                  (click)="rememberDirectory()"
                ></a>
              } @else {
                {{ orderReference(order) }}
              }
              @if (order.tags?.length) {
                <nabs-tag-chips class="mt-1 flex!" [tags]="order.tags" />
              }
            </ng-template>
            <ng-template
              [nabsCellOf]="message === 'busy' ? null : orders().items"
              nabsCell="product"
              let-row
            >
              <nabs-line-articles [lines]="row.order.lines" />
            </ng-template>
            <ng-template
              [nabsCellOf]="message === 'busy' ? null : orders().items"
              nabsCell="status"
              let-row
            >
              @let state = salesStatus('salesOrder', row.order.status);
              <nabs-status-label [tone]="state.tone" [icon]="state.icon">{{
                t()(state.label)
              }}</nabs-status-label>
              @if (delivery(row); as delivered) {
                @let shipping = salesStatus('shipping', delivered);
                <nabs-status-label
                  [tone]="shipping.tone"
                  [icon]="shipping.icon"
                  >{{ t()(shipping.label) }}</nabs-status-label
                >
              }
              @if (row.late) {
                <nabs-status-label tone="error">{{
                  t()('salesOrderLate')
                }}</nabs-status-label>
              }
            </ng-template>
            <ng-template
              [nabsCellOf]="message === 'busy' ? null : orders().items"
              nabsCell="actions"
              let-row
            >
              @if (row.kind === 'legacy') {
                @let order = row.order;
                @if (order.status === 'draft' && api.canConfirmSales()) {
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    #reviewButton
                    (focus)="revealReviewStatus(reviewButton)"
                    (click)="review(order)"
                    [disabled]="confirmationPending()"
                  >
                    <nabs-action-icon action="review" />
                    {{ t()('salesReviewConfirmation') }}
                  </button>
                }
                @if (
                  order.status === 'confirmed' &&
                  order.line &&
                  api.canReadReservation()
                ) {
                  <a
                    class="max-[640px]:hidden!"
                    nabsRowAction="reservation"
                    [label]="t()('reservationLink')"
                    [routerLink]="[
                      salesOrdersRoute,
                      order.id,
                      'reservations',
                      order.line.id,
                    ]"
                    [queryParams]="orderScope()"
                  ></a>
                }
              }
            </ng-template>
          </nabs-record-list>
        }
        @if (loaded() || message === 'busy') {
          <nabs-page-stepper
            [page]="cursors().length + 1"
            [pageSize]="size()"
            [busy]="confirmationPending() || message === 'busy'"
            [complete]="loaded()"
            [hasNext]="!!orders().next"
            (next)="forward()"
            (previous)="backward()"
            (pageSizeChange)="size.set($event); moreOrders()"
          />
        }
      </section>
      @if (api.canConfirmSales() && reviewOrder(); as order) {
        <section
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere] max-w-2xl"
          aria-labelledby="sales-confirm-heading"
        >
          <h2
            class="mt-0 mb-3 text-base font-semibold"
            id="sales-confirm-heading"
          >
            {{ t()('salesReviewConfirmation') }}
          </h2>
          @if (order.line; as line) {
            <p>
              {{ order.customer.name }} ·
              {{ format().quantity(line.pieces, line.unit) }} ×
              {{ salesArticle(line, 'review') }} ·
              {{ format().money(order.total, order.currency) }}
              @if (order.pricesIncludeVat) {
                {{ t()('inclVat') }}
              }
            </p>
            <p>
              @if (line.name; as name) {
                {{ name }} ·
              }
              {{
                format().priceLabel('salesUnitPrice', order.pricesIncludeVat)
              }}:
              {{
                format().unitPrice(
                  line.unit_price,
                  line.price_per,
                  'EA',
                  order.currency
                )
              }}
            </p>
          } @else {
            <p>
              {{ order.customer.name }} ·
              {{ format().money(order.total, order.currency) }}
              @if (order.pricesIncludeVat) {
                {{ t()('inclVat') }}
              }
            </p>
            <ul>
              @for (line of order.lines; track line.id) {
                <li>
                  {{ format().quantity(line.pieces, line.unit) }} ×
                  {{ salesArticle(line, 'review') }}
                  @if (line.name; as name) {
                    · {{ name }}
                  }
                  ·
                  {{
                    format().priceLabel(
                      'salesUnitPrice',
                      order.pricesIncludeVat
                    )
                  }}:
                  {{
                    format().unitPrice(
                      line.unit_price,
                      line.price_per,
                      'EA',
                      order.currency
                    )
                  }}
                  @if (line.discount_percent; as discount) {
                    · {{ t()('quotationLineDiscount') }}
                    {{ format().percent(discount) }}
                  }
                </li>
              }
            </ul>
          }
          <p>{{ t()('salesConfirmationHelp') }}</p>
          <nabs-feedback
            [message]="confirmationMessage() ? t()(confirmationMessage()!) : ''"
          />
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <button
              hlmBtn
              type="button"
              (click)="confirm()"
              [disabled]="confirmationPending()"
            >
              <nabs-action-icon action="confirm" />
              {{ t()('salesConfirm') }}
            </button>
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="cancelReview()"
              [disabled]="confirmationPending()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('salesCancelReview') }}
            </button>
          </div>
        </section>
      }
      @if (confirmedOrder(); as order) {
        <nabs-feedback
          [message]="
            orderReference(order) + ' — ' + t()('salesConfirmationSaved')
          "
        />
        @if (orderScope(); as scope) {
          <a
            [routerLink]="[salesOrdersRoute, order.orderNumber ?? order.id]"
            [queryParams]="scope"
            >{{ t()('salesOpenConfirmedOrder') }}</a
          >
        }
      }
    }
  `,
})
export class SalesOrders {
  protected readonly salesArticle = salesArticle;
  readonly api = inject(ArticleApi);
  protected readonly canReadOrders = computed(
    () => this.api.freshCredential() && this.api.canReadSales(),
  );
  protected readonly salesOrdersRoute = salesOrdersRoute;
  protected readonly fileSegment = salesOrderFileSegment;
  protected readonly salesStatus = status;
  protected readonly orderScope = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly goals = inject(WorkspaceGoalNavigation);
  private readonly history = inject(SalesDirectoryHistory);
  private readonly preferences = inject(Preferences);
  readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly rowKey = (row: SalesDirectoryRow) =>
    `${row.kind}:${row.order.id}`;
  protected readonly columns = computed(
    (): RecordColumn<SalesDirectoryRow>[] => {
      const t = this.t();
      const format = this.format();
      // A mixed list says it on the row.
      const { items } = this.orders();
      const gross =
        !!items.length && items.every(({ order }) => order.pricesIncludeVat);
      return [
        {
          key: 'order',
          label: t('salesOrderNumber'),
          header: true,
          summary: 'reference',
          sort: (row) => this.orderReference(row.order),
        },
        {
          key: 'customer',
          summary: 'title',
          label: t('customer'),
          value: ({ order }) =>
            order.internal
              ? `${t('orderInternal')} · ${order.lines[0]?.name ?? ''}`
              : `${order.customer.code} · ${order.customer.name}`,
        },
        {
          key: 'product',
          label: t('planningProduct'),
          value: ({ order: { lines } }) => {
            const [first] = lines;
            if (!first) return '–';
            // Two lines name both articles; more are counted.
            const more =
              lines.length === 2
                ? ` + ${salesArticle(lines[1], 'directory')} · ${format.quantity(lines[1].pieces, lines[1].unit)}`
                : lines.length > 2
                  ? ` + ${lines.length - 1} ${t('quotationMoreLines')}`
                  : '';
            return `${salesArticle(first, 'directory')} · ${format.quantity(first.pieces, first.unit)}${more}`;
          },
        },
        {
          key: 'total',
          summary: 'figure',
          label: format.priceLabel('salesOrderTotal', gross),
          sort: (row) => Number(row.order.total),
          numeric: true,
          value: ({ order }) =>
            format.money(order.total, order.currency) +
            (order.pricesIncludeVat && !gross ? ` ${t('inclVat')}` : ''),
        },
        {
          key: 'status',
          label: t('salesOrderStatus'),
          summary: 'status',
          sort: (row) =>
            t(this.salesStatus('salesOrder', row.order.status).label),
        },
        ...(this.showActions()
          ? [{ key: 'actions', label: t('salesActions'), hiddenLabel: true }]
          : []),
      ];
    },
  );
  readonly orders = signal<SalesDirectoryPage>({ items: [], next: null });
  protected readonly exportFrom = computed(() => {
    const filter = this.appliedFilter();
    return this.loaded()
      ? {
          path: salesDirectoryPath,
          query: filter ? { [filter.field]: filter.value } : {},
        }
      : null;
  });
  /** How far a confirmed order is delivered, shown next to "Confirmed". */
  protected delivery(row: SalesDirectoryRow) {
    return row.kind === 'legacy' && row.order.status === 'confirmed'
      ? (row.order.fulfillment?.status ?? null)
      : null;
  }

  protected readonly filterLabels = salesFilters;
  // Technical IDs stay reachable through links and direct routes, not the business picker.
  protected readonly searchFields = [
    'customer',
    'order_number',
    'customer_code',
    'sku',
  ] as const;
  protected readonly searchBy = new FormControl<
    (typeof this.searchFields)[number]
  >('customer', { nonNullable: true });
  private readonly customerSearch =
    viewChild<SalesCustomerSearch>('customerSearch');
  private readonly searchFilters =
    viewChild<TemplateRef<unknown>>('searchFilters');
  private readonly pageSearchContext: PageSearchContext = {
    label: 'salesOrders',
    placeholder: 'searchPlaceholderOrders',
    url: 'shared',
    available: this.api.canReadSales,
    query: computed(() => {
      const filter = this.appliedFilter();
      if (this.appliedCustomer() || !filter || filter.field === 'to_bill')
        return '';
      return filter.field === 'tag' ? `#${filter.value}` : filter.value;
    }),
    filters: this.searchFilters,
    search: (text) => this.searchFromWorkspace(text),
    clear: () => this.browseOrders(),
  };

  private searchFromWorkspace(text: string) {
    if (!text) {
      this.browseOrders();
      return;
    }
    const tag = tagQuery(text);
    if (tag) {
      this.filterField.setValue('tag');
      this.filterValue.setValue(tag);
      this.searchOrders();
      return;
    }
    const field = this.searchBy.value;
    if (field === 'customer') {
      void this.customerSearch()?.find(text);
      return;
    }
    this.filterField.setValue(field);
    this.filterValue.setValue(text);
    this.searchOrders();
  }
  protected readonly filterField = new FormControl<SalesFilter['field']>(
    'order_number',
    { nonNullable: true },
  );
  protected readonly filterValue = new FormControl('', { nonNullable: true });
  protected readonly appliedFilter = signal<SalesFilter | null>(null);
  protected readonly appliedCustomer = signal<string | null>(null);
  protected readonly activeFilters = computed(() => {
    const filter = this.appliedFilter();
    if (!filter) return [];
    const customer = this.appliedCustomer();
    return [
      {
        key: filter.field,
        label: customer
          ? `${this.t()('customer')}: ${customer}`
          : filter.field === 'to_bill'
            ? this.t()('salesToBill')
            : `${this.t()(salesFilters[filter.field])}: ${filter.value}`,
      },
    ];
  });
  protected readonly facets = computed(() => [
    {
      key: 'view',
      label: this.t()('salesShow'),
      options: [
        { value: 'all', label: this.t()('salesShowAll') },
        { value: 'to_bill', label: this.t()('salesToBill') },
      ],
    },
  ]);
  protected show(view: string) {
    if (view !== 'to_bill') {
      this.browseOrders();
      return;
    }
    this.filterField.setValue('to_bill');
    this.filterValue.setValue('true');
    this.searchOrders();
  }
  protected readonly loaded = signal(false);
  readonly listMessage = signal<Message | null>(null);
  readonly reviewOrder = signal<Order | null>(null);
  readonly confirmationPending = signal(false);
  readonly confirmationMessage = signal<Message | null>(null);
  protected readonly confirmedOrder = signal<Order | null>(null);
  // The actions column only appears when a listed order offers one.
  readonly showActions = computed(() =>
    this.orders().items.some(
      ({ kind, order }) =>
        kind === 'legacy' &&
        ((order.status === 'draft' && this.api.canConfirmSales()) ||
          (order.status === 'confirmed' &&
            !!order.line &&
            this.api.canReadReservation())),
    ),
  );
  private access?: {
    headers: Record<string, string>;
    signal: AbortSignal;
    scope: ReturnType<ArticleApi['scopedContext']>;
  };
  private orderLoad?: AbortController;
  private confirmationId?: string;
  protected readonly cursors = signal<readonly string[]>([]);
  protected readonly size = signal<PageSize>(25);

  constructor() {
    inject(PageSearch).register(this.pageSearchContext);
    let restored = this.history.restore();
    let pendingGoal:
      | { scope: ReturnType<ArticleApi['scopedContext']>; number?: string }
      | undefined;
    this.goals.incoming.pipe(takeUntilDestroyed()).subscribe((goal) => {
      if (goal?.kind !== 'sales-orders') return;
      if (!this.currentAccess()) {
        pendingGoal = { scope: this.api.scopedContext(), number: goal.number };
      } else {
        this.openGoal(goal.number);
      }
    });
    effect((onCleanup) => {
      const canRead = this.canReadOrders();
      const headers = this.api.requestHeaders();
      const scope = this.api.scopedContext();
      this.access = undefined;
      this.orders.set({ items: [], next: null });
      this.cancelReview();
      this.confirmationPending.set(false);
      this.confirmedOrder.set(null);
      this.appliedFilter.set(null);
      this.appliedCustomer.set(null);
      this.filterField.reset();
      this.filterValue.reset();
      this.loaded.set(false);
      this.cursors.set([]);
      if (!canRead) return;
      const active = new AbortController();
      this.access = { headers, signal: active.signal, scope };
      onCleanup(() => active.abort());
      untracked(() => {
        if (pendingGoal?.scope === scope) this.openGoal(pendingGoal.number);
        else if (restored?.scope === scope) {
          const { filter, customer, cursors, size } = restored;
          this.size.set(size);
          if (filter) {
            this.filterField.setValue(filter.field);
            this.filterValue.setValue(filter.value);
          }
          this.appliedFilter.set(filter);
          this.appliedCustomer.set(customer);
          void this.moreOrders(cursors);
        } else void this.moreOrders();
        restored = undefined;
        pendingGoal = undefined;
      });
    });
  }

  private openGoal(number?: string) {
    if (number) {
      this.filterField.setValue('order_number');
      this.filterValue.setValue(number);
      this.searchOrders();
    } else {
      this.browseOrders();
    }
  }

  private currentAccess() {
    const access = this.access;
    return access?.scope === this.api.scopedContext() &&
      !access.signal.aborted &&
      this.canReadOrders() &&
      this.api.credentialStillCurrent()
      ? access
      : undefined;
  }

  protected directoryOrderScope(row: SalesDirectoryRow) {
    const scope = this.orderScope();
    return scope && { ...scope, kind: row.kind };
  }

  protected rememberDirectory() {
    if (this.currentAccess())
      this.history.remember(
        this.appliedFilter(),
        this.appliedCustomer(),
        this.cursors(),
        this.size(),
      );
  }

  protected orderReference(order: {
    status: string;
    orderNumber?: string | null;
  }) {
    if (order.status === 'draft') return this.t()('salesUnnumberedDraft');
    return (
      order.orderNumber ??
      this.t()(
        order.orderNumber === null
          ? 'salesUnnumberedLegacy'
          : 'salesNumberUnavailable',
      )
    );
  }

  protected searchOrders() {
    if (this.confirmationPending()) return;
    const field = this.filterField.value;
    const text = this.filterValue.value;
    const value =
      field === 'customer_id' || field === 'order_id'
        ? text.toLowerCase()
        : text;
    const filter = { field, value };
    if (!validSalesFilter(filter)) {
      this.orderLoad?.abort();
      this.cancelReview();
      this.orders.set({ items: [], next: null });
      this.appliedFilter.set(null);
      this.appliedCustomer.set(null);
      this.loaded.set(false);
      this.listMessage.set('salesInvalidSearch');
      return;
    }
    this.appliedFilter.set(filter);
    this.appliedCustomer.set(null);
    void this.moreOrders();
  }

  protected browseOrders() {
    if (this.confirmationPending()) return;
    this.filterField.reset();
    this.filterValue.reset();
    this.appliedFilter.set(null);
    this.appliedCustomer.set(null);
    void this.moreOrders();
  }

  protected findCustomerOrders(customer: PartnerReference) {
    if (this.confirmationPending() || !this.currentAccess()) return;
    this.filterField.setValue('customer_id');
    this.filterValue.setValue(customer.id);
    this.searchOrders();
    this.appliedCustomer.set(customer.name);
  }

  protected retryOrders() {
    void this.moreOrders(this.cursors());
  }

  protected forward() {
    const next = this.orders().next;
    if (next) void this.moreOrders([...this.cursors(), next]);
  }
  protected backward() {
    void this.moreOrders(this.cursors().slice(0, -1));
  }

  async moreOrders(cursors: readonly string[] = []) {
    const access = this.currentAccess();
    if (!access) return;
    this.orderLoad?.abort();
    this.orderLoad = new AbortController();
    const signal = AbortSignal.any([access.signal, this.orderLoad.signal]);
    const filter = this.appliedFilter();
    this.cursors.set(cursors);
    this.cancelReview();
    this.orders.set({ items: [], next: null });
    this.loaded.set(false);
    this.listMessage.set('busy');
    const result = await readSalesDirectory(
      access.headers,
      signal,
      filter,
      cursors.at(-1),
      this.size(),
    );
    if (signal.aborted || this.currentAccess() !== access) return;
    if (result.kind !== 'ready') {
      const messages = {
        denied: 'salesReadRequired',
        unavailable: 'unavailable',
        ambiguous: 'salesAmbiguousNumber',
      } as const;
      this.listMessage.set(messages[result.kind]);
      return;
    }
    const { page } = result;
    this.loaded.set(true);
    this.orders.set(page);
    this.listMessage.set(
      page.items.length
        ? null
        : filter?.field === 'to_bill'
          ? 'salesNothingToBill'
          : filter
            ? 'salesNoMatches'
            : 'salesNoOrders',
    );
  }

  private isDenied(error: unknown) {
    return (
      error instanceof SalesHttpError &&
      (error.status === 401 || error.status === 403)
    );
  }

  protected revealReviewStatus(button: HTMLButtonElement) {
    // Reveal the rendered status first. TableScroll then reveals the focused
    // button, which takes precedence if the viewport cannot fit both.
    if (button.matches(':focus-visible'))
      button
        .closest('tr')
        ?.querySelector('nabs-status-label')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  review(order: Order) {
    if (
      this.confirmationPending() ||
      !this.currentAccess() ||
      order.status !== 'draft' ||
      !this.api.canConfirmSales()
    )
      return;
    if (this.reviewOrder()?.id !== order.id)
      this.confirmationId = crypto.randomUUID();
    this.confirmedOrder.set(null);
    this.confirmationMessage.set(null);
    this.reviewOrder.set(order);
  }

  cancelReview() {
    this.confirmationId = undefined;
    this.reviewOrder.set(null);
    this.confirmationMessage.set(null);
  }

  async confirm() {
    const order = this.reviewOrder();
    const command_id = this.confirmationId;
    const access = this.currentAccess();
    if (
      !order ||
      !command_id ||
      !access ||
      this.confirmationPending() ||
      !this.api.canConfirmSales()
    )
      return;
    this.confirmationPending.set(true);
    this.confirmationMessage.set('busy');
    try {
      const confirmed = await confirmSalesOrder(
        access.headers,
        access.signal,
        order,
        command_id,
      );
      if (this.currentAccess() === access) {
        // Cancel an older page request so it cannot overwrite the updated row.
        this.orderLoad?.abort();
        this.orders.update((page) => ({
          ...page,
          items: page.items.map((item) =>
            item.kind === 'legacy' && item.order.id === confirmed.id
              ? { ...item, order: confirmed }
              : item,
          ),
        }));
        this.listMessage.set(null);
        this.cancelReview();
        this.confirmedOrder.set(confirmed);
      }
    } catch (error) {
      if (!access.signal.aborted) {
        this.confirmationMessage.set(
          error instanceof SalesHttpError && error.status === 409
            ? 'salesConfirmationStale'
            : this.isDenied(error)
              ? 'salesWriteDenied'
              : 'unavailable',
        );
      }
    } finally {
      if (!access.signal.aborted) this.confirmationPending.set(false);
    }
  }
}
