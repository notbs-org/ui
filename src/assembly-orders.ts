import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi, salesOrderRead } from './article-api';
import {
  assemblyGrants,
  assemblyNumberQuery,
  assemblyOrdersRoute,
  assemblyStanding,
  listAssemblyOrders,
  type AssemblyFilter,
  type AssemblyOrder,
  type AssemblyPage,
} from './assembly-order-api';
import { FilterBar, type ActiveFilter } from './filter-bar';
import type { Message } from './messages';
import type { OwnerRead } from './owner-client';
import { PageSearch, type PageSearchContext } from './page-search';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { readSalesOrderDetail, salesOrdersRoute } from './sales-api';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { status, Values } from './values';

type Loaded = OwnerRead<AssemblyPage> | { kind: 'loading' };
/** Open orders are what there is to do; the others are looked up. */
const views = ['open', 'completed', 'cancelled', 'all'] as const;
type View = (typeof views)[number];
const viewLabels = {
  open: 'assemblyStateOpen',
  completed: 'assemblyStateCompleted',
  cancelled: 'assemblyStateCancelled',
  all: 'assemblyViewAll',
} as const satisfies Record<View, Message>;

// Assembly orders under Manufacturing (core#854): the open ones by delivery
// date, with what can be built now. A number in the central search opens the
// order; other words are searched for by Manufacturing.
@Component({
  imports: [
    ActionIcon,
    Feedback,
    FilterBar,
    HlmButtonImports,
    ListPanel,
    PageHeading,
    RecordCell,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading [title]="t()('assemblyOrders')" />
    @if (!canRead()) {
      <nabs-feedback
        [message]="
          t()(api.freshCredential() ? 'assemblyReadDenied' : 'assemblySignIn')
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else {
      <section
        nabsListPanel
        headingId="assembly-order-results"
        [showTitle]="false"
        [title]="t()('assemblyOrders')"
      >
        <nabs-filter-bar
          [chipsOnly]="true"
          [facets]="facets()"
          [active]="activeFilters()"
          (chosen)="show($event.value)"
          (cleared)="clear()"
          (removed)="remove($event)"
        />
        @switch (loaded().kind) {
          @case ('loading') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('denied') {
            <nabs-feedback tone="error" [message]="t()('assemblyReadDenied')" />
          }
          @case ('ok') {}
          @default {
            <nabs-feedback
              tone="error"
              [message]="t()('assemblyUnavailable')"
            />
            <button hlmBtn variant="outline" type="button" (click)="reload()">
              <nabs-action-icon action="retry" />
              {{ t()('assemblyRetry') }}
            </button>
          }
        }
        @if (rows(); as items) {
          @if (items.length) {
            <nabs-record-list
              listId="manufacturing.assembly-orders"
              [caption]="t()('assemblyOrders')"
              [hideCaption]="true"
              [columns]="columns()"
              [rows]="items"
              [key]="key"
            >
              <ng-template [nabsCellOf]="items" nabsCell="state" let-item>
                @let standing = stateOf(item);
                <nabs-status-label
                  [tone]="standing.tone"
                  [icon]="standing.icon"
                  >{{ t()(standing.label) }}</nabs-status-label
                >
              </ng-template>
            </nabs-record-list>
          } @else {
            <nabs-feedback
              [message]="
                t()(
                  query()
                    ? 'assemblyNoMatches'
                    : state() === 'open'
                      ? 'assemblyNoneOpen'
                      : state() === 'all'
                        ? 'assemblyEmpty'
                        : 'assemblyNoMatches'
                )
              "
            />
          }
          @if (truncated()) {
            <nabs-feedback [message]="t()('assemblyTruncated')" />
          }
          @if (next() !== null) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="loadingMore()"
              (click)="more()"
            >
              <nabs-action-icon action="expand" />
              {{ t()('assemblyLoadMore') }}
            </button>
          }
        }
      </section>
    }
  `,
})
export class AssemblyOrders {
  protected readonly stateOf = (item: AssemblyOrder) =>
    status('assembly', assemblyStanding(item, item.buildable));
  protected readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  protected readonly canRead = computed(
    () =>
      this.api.freshCredential() &&
      (this.api.grant()?.permissions.includes(assemblyGrants.read) ?? false),
  );
  private readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly link = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  // `state=completed|cancelled|all`; absent lists the open orders.
  protected readonly state = computed(
    (): View =>
      views.find((view) => view === this.link().get('state')) ?? 'open',
  );
  protected readonly query = signal('');
  private readonly reloads = signal(0);
  protected readonly loaded = signal<Loaded>({ kind: 'loading' });
  protected readonly loadingMore = signal(false);
  // Business numbers of the Sales orders on the page.
  private readonly orderNumbers = signal(new Map<string, string>());
  protected readonly next = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' ? loaded.value.next : null;
  });
  protected readonly truncated = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' && loaded.value.truncated;
  });
  protected readonly rows = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' ? loaded.value.items : null;
  });
  private readonly filter = computed((): AssemblyFilter => {
    const state = this.state();
    return {
      ...(state === 'all' ? {} : { state }),
      ...(state === 'open' ? { byDate: true } : {}),
      ...(this.query() ? { text: this.query() } : {}),
    };
  });
  protected readonly key = (item: AssemblyOrder) => item.id;
  protected readonly facets = computed(() => [
    {
      key: 'state',
      label: this.t()('assemblyShow'),
      options: views.map((value) => ({
        value,
        label: this.t()(viewLabels[value]),
      })),
    },
  ]);
  protected readonly activeFilters = computed<ActiveFilter[]>(() => {
    const state = this.state();
    return [
      ...(state !== 'open'
        ? [
            {
              key: 'state',
              label: `${this.t()('assemblyShow')}: ${this.t()(viewLabels[state])}`,
            },
          ]
        : []),
      ...(this.query() ? [{ key: 'search', label: `“${this.query()}”` }] : []),
    ];
  });
  protected readonly columns = computed((): RecordColumn<AssemblyOrder>[] => {
    const t = this.t();
    const scope = this.scopeQuery();
    const numbers = this.orderNumbers();
    return [
      {
        key: 'number',
        summary: 'reference',
        label: t('assemblyOrder'),
        header: true,
        value: (item) => item.number,
        sort: (item) => item.number,
        link: (item) => ({
          route: [assemblyOrdersRoute, item.id],
          queryParams: scope,
        }),
      },
      {
        key: 'article',
        summary: 'title',
        label: t('assemblyArticle'),
        value: (item) =>
          item.articleName ? `${item.articleName} (${item.sku})` : item.sku,
        sort: (item) => item.articleName ?? item.sku,
      },
      {
        key: 'order',
        label: t('assemblySalesOrder'),
        value: (item) => numbers.get(item.salesOrderId) ?? '',
        sort: (item) => numbers.get(item.salesOrderId) ?? '',
        link: (item) =>
          numbers.has(item.salesOrderId)
            ? {
                route: [salesOrdersRoute, numbers.get(item.salesOrderId) ?? ''],
                queryParams: scope,
              }
            : null,
      },
      ...(this.state() === 'open'
        ? [
            {
              key: 'due',
              label: t('workloadDue'),
              value: ({ deliveryDate }: AssemblyOrder) =>
                deliveryDate ? this.format().date(deliveryDate) : '–',
              sort: ({ deliveryDate }: AssemblyOrder) => deliveryDate,
            },
            {
              key: 'buildable',
              label: t('assemblyBuildable'),
              numeric: true,
              value: ({ buildable, open }: AssemblyOrder) =>
                buildable === null
                  ? '–'
                  : t('assemblyBuildableOf')
                      .replace('{count}', String(buildable))
                      .replace('{open}', String(open)),
              sort: ({ buildable }: AssemblyOrder) => buildable,
            },
          ]
        : []),
      {
        key: 'progress',
        summary: 'figure',
        label: t('assemblyDone'),
        numeric: true,
        value: (item) =>
          t('assemblyProgress')
            .replace('{done}', String(item.completed))
            .replace('{total}', String(item.quantity)),
        sort: (item) => item.completed / item.quantity,
      },
      {
        key: 'state',
        summary: 'status',
        label: t('assemblyState'),
        sort: (item) => t(this.stateOf(item).label),
      },
    ];
  });
  private readonly pageSearchContext: PageSearchContext = {
    label: 'assemblyOrders',
    placeholder: 'searchPlaceholderAssembly',
    url: 'memory',
    available: this.canRead,
    query: this.query.asReadonly(),
    search: (text) => void this.search(text),
    clear: () => this.clear(),
  };
  private controller?: AbortController;
  // A newer search or leaving the page ends the one before.
  private lookup = new AbortController();

  constructor() {
    inject(PageSearch).register(this.pageSearchContext);
    inject(DestroyRef).onDestroy(() => this.lookup.abort());
    effect((onCleanup) => {
      this.api.scopedContext();
      this.reloads();
      const filter = this.filter();
      if (!this.canRead() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      this.controller = controller;
      onCleanup(() => controller.abort());
      this.loadingMore.set(false);
      this.loaded.set({ kind: 'loading' });
      void listAssemblyOrders(
        this.api.requestHeaders(),
        controller.signal,
        filter,
      ).then((page) => {
        if (controller.signal.aborted) return;
        this.loaded.set(page);
        if (page.kind === 'ok') void this.name(page.value.items, controller);
      });
    });
  }

  // Sales names each order by its number; read once per order.
  private async name(items: AssemblyOrder[], controller: AbortController) {
    // Manufacturing names the order (1.9); only older ones are read.
    const named = items.filter((item) => item.salesOrderNumber);
    if (named.length)
      this.orderNumbers.update((known) => {
        const next = new Map(known);
        for (const item of named)
          next.set(item.salesOrderId, item.salesOrderNumber as string);
        return next;
      });
    if (
      !this.api.grant()?.permissions.includes(salesOrderRead) ||
      controller.signal.aborted
    )
      return;
    const ids = [...new Set(items.map((item) => item.salesOrderId))]
      .filter((id) => !this.orderNumbers().has(id))
      .slice(0, 25);
    for (const id of ids) {
      const read = await readSalesOrderDetail(
        id,
        this.api.requestHeaders(),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (read.kind === 'found' && read.order.orderNumber) {
        const number = read.order.orderNumber;
        this.orderNumbers.update((known) => new Map(known).set(id, number));
      }
    }
  }

  protected reload() {
    this.reloads.update((value) => value + 1);
  }

  protected async more() {
    const loaded = this.loaded();
    const controller = this.controller;
    if (loaded.kind !== 'ok' || loaded.value.next === null || !controller)
      return;
    this.loadingMore.set(true);
    const page = await listAssemblyOrders(
      this.api.requestHeaders(),
      controller.signal,
      this.filter(),
      loaded.value.next,
    );
    if (controller.signal.aborted) return;
    this.loadingMore.set(false);
    if (page.kind !== 'ok') return this.loaded.set(page);
    this.loaded.set({
      kind: 'ok',
      value: {
        ...page.value,
        items: [...loaded.value.items, ...page.value.items],
      },
    });
    void this.name(page.value.items, controller);
  }

  private async search(text: string) {
    const term = text.trim().slice(0, 100);
    this.lookup.abort();
    this.lookup = new AbortController();
    const { signal } = this.lookup;
    // A number opens the assembly order; Manufacturing finds it.
    if (assemblyNumberQuery.test(term)) {
      const found = await listAssemblyOrders(
        this.api.requestHeaders(),
        signal,
        { number: term.toUpperCase() },
      );
      if (signal.aborted) return;
      const [order] = found.kind === 'ok' ? found.value.items : [];
      if (order) {
        this.query.set('');
        void this.router.navigate([assemblyOrdersRoute, order.id], {
          queryParams: this.scopeQuery(),
        });
        return;
      }
    }
    this.query.set(term);
  }

  protected show(value: string) {
    void this.router.navigate([], {
      queryParams: { state: value === 'open' ? null : value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected remove(key: string) {
    if (key === 'state') this.show('open');
    if (key === 'search') this.query.set('');
  }

  protected clear() {
    this.query.set('');
    this.show('open');
  }
}
