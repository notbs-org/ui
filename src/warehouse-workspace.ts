import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmLabel } from '@spartan-ng/helm/label';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { ActionIcon } from './action-icon';
import { blank, RequiredFields } from './required-fields';
import { StockCountPanel } from './stock-count';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { stockCorrectionGrants } from './master-data-import-api';
import {
  stockCorrectionRoute,
  stockReason,
  stockSku,
} from './stock-correction-api';
import { ArticleApi } from './article-api';
import { kanbanGrants } from './kanban-api';
import type { Message } from './messages';
import { ownerRead } from './owner-client';
import { PageTabs } from './page-tabs';
import { FilterBar } from './filter-bar';
import { PageSearch, type PageSearchContext } from './page-search';
import { Preferences } from './preferences';
import { receiptId } from './purchase-receipt-api';
import { articleLink } from './record-link';
import {
  recordLinkScope,
  recordReturnTarget,
  recordScopeQuery,
} from './record-links';
import { PageStepper, type PageSize } from './page-stepper';
import { type Crumb, Feedback, ListPanel, PageHeading } from './ui';
import {
  decodeJournal,
  decodePeople,
  decodeBinUsage,
  decodeLocationDetails,
  decodeMovementAck,
  object,
  decodeStock,
  decodeWarehouse,
  decodeWarehousePage,
  listWarehouseStock,
  readWarehouseLayout,
  validCapacity,
  warehouseCode,
  warehouseGrants,
  warehouseItemRevision,
  warehousePrefixParam,
  warehouseReaders,
  warehouseRequest,
  warehouseRoute,
  warehouseSku,
  warehousesPath,
  warehouseText,
  type Location,
  type Movement,
  type Page,
  type Stock,
  type StockQuery,
  type Warehouse,
  type WarehouseResult,
  type WarehouseStockRow,
} from './warehouse-api';
import { movementLabel } from './warehouse-messages';
import { formatInstant, Values } from './values';
import { WarehouseReservation } from './warehouse-reservation';
import { WarehouseVersions } from './warehouse-versions';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { DocumentTitle } from './document-title';
import { typedQuantity } from './part-quantity';
import { UnitPipe } from './unit-pipe';

type Permission = keyof typeof warehouseGrants;
const warehouseSections = [
  { permission: 'stock', fragment: 'warehouse-stock', label: 'warehouseStock' },
  {
    permission: 'journal',
    fragment: 'warehouse-journal',
    label: 'warehouseJournal',
  },
  { permission: 'count', fragment: 'warehouse-counts', label: 'stockCounts' },
  {
    permission: 'layout',
    fragment: 'warehouse-layout',
    label: 'warehouseLayout',
  },
] as const satisfies readonly {
  permission: Permission;
  fragment: string;
  label: Message;
}[];
type Read<T> = WarehouseResult<T> | { kind: 'loading' };
const notices = {
  loading: 'stockLoading',
  denied: 'stockDenied',
  failed: 'warehouseReadFailed',
  conflict: 'warehouseConflict',
  missing: 'warehouseMissing',
  unavailable: 'stockOwnerUnavailable',
  invalid: 'warehouseInvalid',
  stale: 'warehouseStale',
} as const satisfies Record<Exclude<Read<unknown>['kind'], 'ok'>, Message>;

const field = () => new FormControl('', { nonNullable: true });

interface Layout {
  warehouse: Warehouse;
  locations: Location[];
}
type Editor =
  | { kind: 'create' }
  | { kind: 'warehouse'; row: Warehouse }
  | { kind: 'location'; row?: Location; revision: number };
type MoveChoice = 'put_away' | 'return_to_pool' | 'transfer';
type MoveMode = MoveChoice | 'reverse';
const moveActions = {
  put_away: {
    permission: 'place',
    label: 'warehousePutAway',
  },
  return_to_pool: {
    permission: 'place',
    label: 'warehouseReturn',
  },
  transfer: {
    permission: 'transfer',
    label: 'warehouseTransfer',
  },
  reverse: {
    permission: 'reverse',
    label: 'warehouseReverse',
  },
} as const;

interface MoveCommand {
  mode: MoveMode;
  route: string;
  query: StockQuery;
  from: string | null;
  to: string | null;
  quantity: string;
  unit: string;
  id: string;
  body: object;
}

@Component({
  imports: [
    HlmCardImports,
    HlmLabel,
    HlmInputGroupImports,
    UnitPipe,
    LucideChevronRight,
    HlmCollapsibleImports,
    HlmNativeSelectImports,
    HlmCheckbox,
    RequiredFields,
    ActionIcon,
    FilterBar,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    Feedback,
    ListPanel,
    PageHeading,
    PageTabs,
    PageStepper,
    WarehouseReservation,
    WarehouseVersions,
    RecordList,
    RecordCell,
    HlmButton,
    HlmInput,
    StockCountPanel,
  ],
  templateUrl: './warehouse-workspace.html',
  styleUrl: './warehouse-workspace.css',
})
export class WarehouseWorkspace {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly search = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  /** `?count=` names the article a stock correction hands over. */
  protected readonly toCount = computed(
    () => {
      const link = this.search();
      const sku = link.get('count') ?? '';
      return stockSku.test(sku)
        ? {
            sku,
            revision: link.get('revision') ?? '',
            bin: link.get('place') ?? '',
          }
        : null;
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  protected readonly section = toSignal(this.route.fragment, {
    requireSync: true,
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private lifetime = new AbortController();
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly locale = this.preferences.locale;
  protected readonly format = inject(Values).format;
  protected readonly warehouseRoute = warehouseRoute;
  protected readonly stockCorrectionRoute = stockCorrectionRoute;
  protected readonly canCorrect = computed(
    () =>
      this.scope()?.permissions.includes(stockCorrectionGrants.read) ?? false,
  );
  protected readonly warehouseId = computed(() => this.params().get('id'));
  protected readonly reservationId = computed(() =>
    this.params().get('reservation'),
  );
  protected readonly scope = this.api.grant;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.scope()),
  );
  protected readonly sectionLinks = computed(() =>
    warehouseSections
      .filter(({ permission }) => this.can(permission))
      .map(({ fragment, label }) => ({ fragment, label: this.t()(label) })),
  );
  /** The one view shown: the linked one, else the stock. */
  protected readonly view = computed(() => {
    const links = this.sectionLinks();
    return (
      links.find(({ fragment }) => fragment === this.section()) ?? links.at(0)
    )?.fragment;
  });
  protected readonly sectionDenied = computed(() =>
    warehouseSections.some(
      ({ fragment, permission }) =>
        fragment === this.section() && !this.can(permission),
    ),
  );
  protected readonly signInQuery = computed(() => ({
    returnTo: recordReturnTarget(this.router.url) ?? undefined,
  }));
  private readonly linkScope = computed(() => recordLinkScope(this.search()));
  protected readonly catalogPrefix = computed(() =>
    warehousePrefixParam(this.search()),
  );
  protected readonly linkedScopeLabel = computed(() => {
    const scope = this.linkScope();
    return scope && scope !== 'invalid' ? this.api.scopeLabel(scope) : '';
  });
  protected readonly scopeLabel = computed(() => {
    const scope = this.scope();
    return scope ? this.api.scopeLabel(scope) : '';
  });
  protected readonly access = computed<Message | null>(() => {
    const linked = this.linkScope();
    const id = this.warehouseId();
    const reservation = this.reservationId();
    const prefix = this.catalogPrefix();
    const readers = reservation
      ? [warehouseGrants.reservation]
      : id
        ? warehouseReaders
        : [...warehouseReaders, kanbanGrants.read];
    if (
      (id !== null && !receiptId(id)) ||
      (reservation !== null && (!receiptId(reservation) || !linked)) ||
      linked === 'invalid' ||
      prefix === 'invalid' ||
      (prefix !== null && (id !== null || !linked)) ||
      this.search().keys.some(
        (key) =>
          !['tenant', 'organization', 'prefix'].includes(key) &&
          !(id && ['count', 'revision', 'place'].includes(key)),
      )
    )
      return 'recordScopeDenied';
    const scope = this.scope();
    if (!scope) return 'warehouseSignIn';
    if (
      linked &&
      (scope.tenant_id !== linked.tenant_id ||
        scope.organization_id !== linked.organization_id)
    ) {
      return this.api
        .grants()
        .some(
          (grant) =>
            grant.tenant_id === linked.tenant_id &&
            grant.organization_id === linked.organization_id &&
            readers.some((permission) =>
              grant.permissions.includes(permission),
            ),
        )
        ? 'recordScopeSelect'
        : 'recordScopeDenied';
    }
    return (prefix ? [warehouseGrants.layout] : readers).some((permission) =>
      scope.permissions.includes(permission),
    )
      ? null
      : 'stockDenied';
  });
  private readonly context = computed(() => ({
    session: this.api.scopedContext(),
    scope: this.scope(),
    access: this.access(),
    id: this.warehouseId(),
    reservation: this.reservationId(),
    query: this.search(),
  }));
  private currentContext?: ReturnType<typeof this.context>;

  protected readonly catalog = signal<Read<Page<Warehouse>> | null>(null);
  protected readonly layout = signal<Read<Layout> | null>(null);
  protected readonly binUsage = signal<Read<Map<string, string>> | null>(null);
  protected readonly stock = signal<Read<Stock> | null>(null);
  protected readonly stockUnit = computed(() => {
    const result = this.stock();
    return result?.kind === 'ok' ? result.value.unit : 'EA';
  });
  protected readonly balances = computed(() => {
    const result = this.stock();
    if (result?.kind !== 'ok') return [];
    const { total, buckets, location_id } = result.value;
    return [
      ...(total && !location_id
        ? [{ ...total, name: this.t()('warehouseTotal') }]
        : []),
      ...buckets.map((row) => ({
        ...row,
        name: this.locationName(row.location_id),
      })),
    ];
  });
  protected readonly journal = signal<Read<Page<Movement>> | null>(null);
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly moveNotice = signal<Message | null>(null);
  protected readonly warehouse = computed(() => {
    const layout = this.layout();
    return layout?.kind === 'ok' ? layout.value.warehouse : null;
  });
  protected readonly locations = computed(() => {
    const layout = this.layout();
    return layout?.kind === 'ok' ? layout.value.locations : [];
  });
  protected readonly activeLocations = computed(() =>
    this.locations().filter((location) => location.active),
  );
  private readonly locationsById = computed(
    () => new Map(this.locations().map((location) => [location.id, location])),
  );
  protected readonly name = field();
  private readonly nameFilter = toSignal(this.name.valueChanges, {
    initialValue: '',
  });
  private readonly recentWarehouse = signal<Warehouse | undefined>(undefined);
  protected readonly savedWarehouseLink = computed(() => {
    const saved = this.recentWarehouse();
    const catalog = this.catalog();
    return saved &&
      !(
        catalog?.kind === 'ok' &&
        catalog.value.rows.some((row) => row.id === saved.id)
      )
      ? saved
      : undefined;
  });
  protected readonly catalogStarts = signal<(string | null)[]>([]);
  protected readonly catalogSize = signal<PageSize>(25);
  private catalogAfter: string | null = null;
  private readonly people = signal<ReadonlyMap<string, string> | null>(null);
  protected readonly journalStarts = signal<(string | null)[]>([]);
  private journalAfter: string | null = null;
  protected readonly warehouseColumns = computed<RecordColumn<Warehouse>[]>(
    () => {
      const t = this.t();
      return [
        {
          key: 'name',
          label: t('warehouseName'),
          header: true,
          summary: 'reference',
          value: (row) =>
            row.code === row.name ? row.name : `${row.name} · ${row.code}`,
          link: (row) => ({
            route: [this.warehouseRoute, row.id],
            queryParams: this.scopeQuery(),
          }),
        },
        {
          key: 'status',
          label: t('warehouseStatus'),
          summary: 'status',
          value: (row) =>
            t(row.active ? 'warehouseActive' : 'warehouseInactive'),
        },
      ];
    },
  );
  protected readonly rows = computed(() => {
    const result = this.catalog();
    const name = this.nameFilter().trim().toLocaleLowerCase();
    return result?.kind === 'ok'
      ? result.value.rows.filter(
          (row) =>
            row.name.toLocaleLowerCase().includes(name) ||
            row.code.toLowerCase().includes(name),
        )
      : [];
  });

  protected readonly editor = signal<Editor | null>(null);
  protected readonly layoutForm = new FormGroup({
    capacity: field(),
    code: field(),
    name: field(),
    parent: field(),
    active: new FormControl(true, { nonNullable: true }),
  });
  protected readonly stockForm = new FormGroup({
    sku: field(),
    revision: field(),
  });
  private stockQuery: StockQuery | null = null;
  // The warehouse's stock, one row per article and bin; the central search
  // narrows it by SKU.
  protected readonly stockRows = signal<Read<{
    rows: WarehouseStockRow[];
    next: string | null;
  }> | null>(null);
  protected readonly stockPrefix = signal('');
  private readonly reservation = viewChild(WarehouseReservation);
  protected readonly stockKey = (row: WarehouseStockRow) =>
    `${row.sku}|${row.revision ?? ''}|${row.locationId ?? ''}`;
  protected readonly exportFrom = computed(() => ({
    path: '/v1/inventory/stock',
    query: { warehouse_id: this.warehouseId(), sku_prefix: this.stockPrefix() },
  }));
  protected readonly stockColumns = computed<RecordColumn<WarehouseStockRow>[]>(
    () => {
      const t = this.t();
      // In a column of pieces only another unit is named.
      const amount = (value: string, unit: string) =>
        unit === 'EA' ? value : this.format().quantity(value, unit);
      return [
        {
          key: 'sku',
          label: t('warehouseStockArticle'),
          header: true,
          // Stock rows carry no article version; the version split is
          // shown on the opened row.
          value: (row) => row.sku,
          sort: (row) => row.sku,
          link: (row) => articleLink(this.api.grant(), row.sku),
        },
        {
          key: 'location',
          label: t('warehouseLocation'),
          value: (row) => this.locationName(row.locationId),
          sort: (row) => this.locationName(row.locationId),
        },
        {
          key: 'physical',
          label: t('stockPhysical'),
          numeric: true,
          value: (row) =>
            row.physical === null
              ? t('stockNotEvidenced')
              : amount(row.physical, row.unit),
          sort: (row) => (row.physical == null ? null : Number(row.physical)),
        },
        {
          key: 'reserved',
          label: t('stockHeld'),
          numeric: true,
          value: (row) =>
            row.reserved === null
              ? t('stockNotEvidenced')
              : amount(row.reserved, row.unit),
          sort: (row) => (row.reserved == null ? null : Number(row.reserved)),
        },
        {
          key: 'available',
          label: t('warehouseFree'),
          numeric: true,
          value: (row) => amount(row.available, row.unit),
          sort: (row) => Number(row.available),
        },
        {
          key: 'actions',
          label: t('warehouseStockActions'),
          hiddenLabel: true,
        },
      ];
    },
  );
  protected readonly journalColumns = computed<RecordColumn<Movement>[]>(() => {
    const t = this.t();
    // The movement itself says that goods came in or went out.
    const place = (end: Movement['source']) =>
      !end
        ? '–'
        : end.warehouse_id && end.warehouse_id !== this.warehouseId()
          ? t('warehouseOther')
          : this.locationName(end.location_id);
    return [
      {
        key: 'recorded',
        label: t('warehouseRecordedAt'),
        sort: (row) => row.recorded_at,
      },
      {
        key: 'kind',
        label: t('warehouseMovement'),
        value: (row) => t(movementLabel[row.kind]),
      },
      {
        key: 'article',
        label: t('warehouseStockArticle'),
        header: true,
        value: (row) =>
          'sku' in row.item ? row.item.sku : row.item.article_id,
        link: (row) =>
          'sku' in row.item
            ? articleLink(this.api.grant(), row.item.sku)
            : null,
      },
      {
        key: 'quantity',
        label: t('warehouseMoved'),
        numeric: true,
        value: (row) => this.format().quantity(row.quantity, row.unit),
        sort: (row) => Number(row.quantity),
      },
      {
        key: 'source',
        label: t('warehouseSource'),
        value: (row) => place(row.source),
      },
      {
        key: 'destination',
        label: t('warehouseDestination'),
        value: (row) => place(row.destination),
      },
      {
        key: 'reference',
        label: t('warehouseReference'),
        value: (row) =>
          [
            // A refill names its signal by a technical number.
            row.references.business_reference?.replace(/^kanban:.*/, 'Kanban'),
            row.references.reason && stockReason(t, row.references.reason),
          ]
            .filter(Boolean)
            .join(' · '),
      },
      {
        key: 'person',
        label: t('warehousePerson'),
        value: (row) => this.person(row.actor),
      },
      {
        key: 'actions',
        label: t('warehouseStockActions'),
        hiddenLabel: true,
      },
    ];
  });
  protected readonly moveForm = new FormGroup({
    mode: new FormControl<MoveChoice>('put_away', { nonNullable: true }),
    source: field(),
    destination: field(),
    quantity: field(),
    reference: field(),
  });
  protected readonly moveMode = toSignal(
    this.moveForm.controls.mode.valueChanges,
    { initialValue: 'put_away' },
  );
  protected readonly reversal = signal<Movement | null>(null);
  protected readonly movementFormOpen = signal(false);
  protected readonly command = signal<MoveCommand | null>(null);
  protected readonly uncertain = signal(false);
  protected readonly choices: MoveChoice[] = [
    'put_away',
    'return_to_pool',
    'transfer',
  ];
  protected readonly moveActions = moveActions;
  protected readonly notices = notices;
  private readonly layoutStart =
    viewChild<ElementRef<HTMLElement>>('layoutStart');
  private readonly unconfirmed =
    viewChild<ElementRef<HTMLElement>>('unconfirmed');
  private readonly reversalStart =
    viewChild<ElementRef<HTMLElement>>('reversalStart');
  private readonly stockHeading =
    viewChild<ElementRef<HTMLElement>>('stockHeading');
  protected readonly canPrepare = computed(
    () =>
      this.warehouse()?.active &&
      this.can('stock') &&
      (this.can('place') || this.can('transfer')) &&
      this.stock()?.kind === 'ok',
  );

  protected readonly crumbs = computed<Crumb[]>(() =>
    this.warehouseId()
      ? [
          {
            label: 'warehouseWorkspace',
            route: warehouseRoute,
            queryParams: this.scopeQuery(),
            fragment: 'all',
          },
        ]
      : [],
  );
  private readonly pageSearchContext: PageSearchContext = {
    label: 'warehouseCatalog',
    placeholder: 'searchPlaceholderWarehouses',
    // Warehouse links accept only scope and `prefix`.
    url: 'memory',
    available: computed(
      () =>
        this.api.grant()?.permissions.includes('inventory.warehouse.read') ??
        false,
    ),
    query: computed(() => this.nameFilter() ?? ''),
    search: (text) => this.name.setValue(text.slice(0, 120)),
    clear: () => this.name.reset(),
  };
  private readonly stockSearchContext: PageSearchContext = {
    label: 'warehouseStock',
    placeholder: 'searchPlaceholderStock',
    url: 'memory',
    available: computed(() => this.can('directory')),
    query: this.stockPrefix.asReadonly(),
    search: (text) => this.filterStock(text),
    clear: () => this.filterStock(''),
  };

  constructor() {
    inject(DocumentTitle).record(() => this.warehouse()?.code);
    const pageSearch = inject(PageSearch);
    effect(() => {
      pageSearch.claim(
        this.warehouseId() ? this.stockSearchContext : this.pageSearchContext,
      );
    });
    inject(DestroyRef).onDestroy(() => {
      pageSearch.release(this.pageSearchContext);
      pageSearch.release(this.stockSearchContext);
    });
    afterRenderEffect(() => {
      const fragment = this.section();
      if (this.access() || !this.warehouseId() || this.reservationId()) return;
      if (!warehouseSections.some((section) => section.fragment === fragment))
        return;
      const section = this.host.nativeElement.querySelector<HTMLElement>(
        `#${fragment}`,
      );
      section?.focus({ preventScroll: true });
    });
    effect(() => {
      const context = this.context();
      untracked(() => this.enter(context));
    });
    effect(() => this.layoutStart()?.nativeElement.focus());
    effect(() => this.unconfirmed()?.nativeElement.focus());
    effect(() => this.reversalStart()?.nativeElement.focus());
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected can(permission: Permission) {
    return (
      this.scope()?.permissions.includes(warehouseGrants[permission]) ?? false
    );
  }

  protected readonly showLocatedStock = computed(
    () => this.can('layout') && this.can('stock'),
  );

  protected locationName(id: string | null) {
    if (!id) return this.t()('warehousePool');
    const row = this.locationsById().get(id);
    return row ? `${row.code} · ${row.name}` : id;
  }

  protected locationPath(row: Location) {
    const ancestors = [row.code];
    let parent = row.parent_id;
    while (parent && ancestors.length <= this.locations().length) {
      const location = this.locationsById().get(parent);
      if (!location) break;
      ancestors.unshift(location.code);
      parent = location.parent_id;
    }
    return ancestors.join(' / ');
  }

  private enter(context: ReturnType<typeof this.context>) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.currentContext = context;
    this.catalog.set(null);
    this.layout.set(null);
    this.binUsage.set(null);
    this.stock.set(null);
    this.journal.set(null);
    this.notice.set(null);
    this.moveNotice.set(null);
    this.busy.set(false);
    this.editor.set(null);
    this.command.set(null);
    this.uncertain.set(false);
    this.reversal.set(null);
    this.movementFormOpen.set(false);
    this.name.reset();
    this.recentWarehouse.set(undefined);
    this.catalogStarts.set([]);
    this.journalStarts.set([]);
    this.catalogAfter = null;
    this.journalAfter = null;
    this.stockForm.reset();
    this.stockQuery = null;
    this.stockRows.set(null);
    this.stockPrefix.set('');
    this.moveForm.reset({
      mode: this.can('place') ? 'put_away' : 'transfer',
    });
    if (!context.access) void this.refresh();
  }

  private valid(signal: AbortSignal) {
    return (
      !signal.aborted &&
      this.currentContext === this.context() &&
      !this.access() &&
      this.api.credentialStillCurrent()
    );
  }

  private async run(task: (scope: AbortSignal) => Promise<void>) {
    const signal = this.lifetime.signal;
    if (this.busy() || !this.valid(signal)) return;
    this.busy.set(true);
    try {
      await task(signal);
    } finally {
      if (this.valid(signal)) this.busy.set(false);
    }
  }

  private read<T>(
    path: string,
    signal: AbortSignal,
    decode: (raw: unknown) => T | null,
  ) {
    return warehouseRequest(path, this.api.requestHeaders(), signal, decode);
  }

  private get path() {
    return `${warehousesPath}/${this.warehouseId()}`;
  }

  protected async refresh() {
    await this.run(async (signal) => {
      this.editor.set(null);
      this.reversal.set(null);
      if (!this.uncertain()) this.command.set(null);
      if (this.reservationId()) {
        await this.loadLayout(signal);
      } else if (this.warehouseId()) {
        await Promise.all([
          this.loadLayout(signal),
          this.loadStock(signal, this.stockQuery),
          this.loadStockRows(signal, null),
          this.firstJournal(signal),
        ]);
      } else if (this.can('layout')) {
        this.catalogStarts.set([]);
        if (await this.loadCatalog(signal, null)) await this.openOnly();
      }
    });
  }

  /** With one warehouse there is nothing to choose; the breadcrumb still
   * leads to the list, where another one is created. */
  private async openOnly() {
    const catalog = this.catalog();
    if (catalog?.kind !== 'ok' || this.catalogPrefix() || this.section())
      return;
    const [only, ...others] = catalog.value.rows;
    if (!only || others.length || catalog.value.next_after) return;
    await this.router.navigate([warehouseRoute, only.id], {
      queryParams: this.scopeQuery(),
      replaceUrl: true,
    });
  }

  protected async catalogPage(next: boolean) {
    const current = this.catalog();
    if (current?.kind !== 'ok') return;
    await this.run(async (signal) => {
      const starts = this.catalogStarts();
      const after = next ? current.value.next_after : (starts.at(-1) ?? null);
      if (next && !after) return;
      const previous = this.catalogAfter;
      if (await this.loadCatalog(signal, after)) {
        this.catalogStarts.set(
          next ? [...starts, previous] : starts.slice(0, -1),
        );
      }
    });
  }

  protected resizeCatalog(size: PageSize) {
    void this.run(async (signal) => {
      this.catalogSize.set(size);
      this.catalogStarts.set([]);
      await this.loadCatalog(signal, null);
    });
  }

  private async loadCatalog(signal: AbortSignal, after: string | null) {
    const params = new URLSearchParams({ limit: String(this.catalogSize()) });
    const prefix = this.catalogPrefix();
    if (prefix) params.set('prefix', prefix);
    if (after) params.set('after', after);
    this.catalog.set({ kind: 'loading' });
    const result = await this.read(
      `${warehousesPath}?${params}`,
      signal,
      decodeWarehousePage,
    );
    if (!this.valid(signal)) return false;
    this.catalog.set(result);
    if (result.kind !== 'ok') return false;
    this.catalogAfter = after;
    return true;
  }

  private async loadLayout(signal: AbortSignal) {
    const id = this.warehouseId();
    if (!id || !this.can('layout')) return;
    this.layout.set({ kind: 'loading' });
    this.binUsage.set(null);
    const result = await readWarehouseLayout(
      id,
      this.api.requestHeaders(),
      signal,
    );
    if (!this.valid(signal)) return;
    this.layout.set(result);
    if (result.kind !== 'ok' || !this.can('directory') || this.reservationId())
      return;
    const { warehouse, locations } = result.value;
    if (!locations.some((bin) => bin.active && bin.capacity)) return;
    this.binUsage.set({ kind: 'loading' });
    const usage = await this.read(`${this.path}/bin-usage`, signal, (raw) =>
      decodeBinUsage(raw, warehouse, locations),
    );
    if (this.valid(signal))
      this.binUsage.set(
        usage.kind !== 'ok'
          ? usage
          : usage.value.stale
            ? { kind: 'stale' }
            : { ...usage, value: usage.value.used },
      );
  }

  protected async readStock() {
    if (this.command() || this.busy()) return;
    const { sku, revision } = this.stockForm.getRawValue();
    if (
      !warehouseSku.test(sku) ||
      // Owners accept at most 32 SKU characters (core#645).
      sku.length > 32 ||
      (revision && !warehouseItemRevision.test(revision))
    ) {
      this.moveNotice.set('warehouseInvalid');
      return;
    }
    await this.run(async (signal) => {
      this.moveNotice.set(null);
      this.reversal.set(null);
      await this.loadStock(signal, {
        sku,
        revision: revision || null,
        location_id: null,
      });
    });
  }

  /** Show one stock row's balances, the start for moving it. */
  protected openStockRow(row: WarehouseStockRow) {
    if (this.busy() || this.command() || this.editor()) return;
    this.stockForm.reset({
      sku: row.sku,
      revision: row.revision ?? '',
    });
    const onLocation = this.can('transfer') ? 'transfer' : 'return_to_pool';
    this.moveForm.reset({
      mode: row.locationId ? onLocation : 'put_away',
      source: row.locationId ?? '',
    });
    this.stockHeading()?.nativeElement.focus();
    void this.readStock();
  }

  protected reserveStockRow(row: WarehouseStockRow) {
    if (!row.locationId || this.busy() || this.command() || this.editor())
      return;
    void this.reservation()?.reserveFrom({
      ...row,
      locationId: row.locationId,
    });
  }

  private filterStock(text: string) {
    // The search narrows the stock, so its result has to be in view.
    if (text && this.view() !== 'warehouse-stock') void this.showStock();
    const prefix = text.trim().toUpperCase().slice(0, 32);
    if (prefix === this.stockPrefix()) return;
    this.stockPrefix.set(prefix);
    // Not dropped while the page is busy: the last search counts.
    void this.loadStockRows(this.lifetime.signal, null);
  }

  protected async moreStockRows() {
    const current = this.stockRows();
    if (current?.kind !== 'ok' || !current.value.next) return;
    const after = current.value.next;
    await this.run((signal) => this.loadStockRows(signal, after));
  }

  private async loadStockRows(signal: AbortSignal, after: string | null) {
    const id = this.warehouseId();
    if (!id || !this.can('directory')) return;
    const prefix = this.stockPrefix();
    const earlier = this.stockRows();
    if (!after) this.stockRows.set({ kind: 'loading' });
    const result = await listWarehouseStock(
      id,
      { skuPrefix: prefix || null, after },
      this.api.requestHeaders(),
      signal,
    );
    if (!this.valid(signal) || prefix !== this.stockPrefix()) return;
    this.stockRows.set(
      after && earlier?.kind === 'ok' && result.kind === 'ok'
        ? {
            ...result,
            value: {
              rows: [...earlier.value.rows, ...result.value.rows],
              next: result.value.next,
            },
          }
        : result,
    );
  }

  protected async refreshRecordedStock() {
    await this.run(async (signal) => {
      await Promise.all([
        this.loadLayout(signal),
        this.loadStock(signal, this.stockQuery),
        this.loadStockRows(signal, null),
      ]);
    });
  }

  protected async refreshLayout() {
    await this.run((signal) => this.loadLayout(signal));
  }

  private async loadStock(signal: AbortSignal, query: StockQuery | null) {
    const id = this.warehouseId();
    if (!id || !query || !this.can('stock')) return;
    this.stockQuery = query;
    this.stock.set({ kind: 'loading' });
    const params = new URLSearchParams({ sku: query.sku });
    if (query.revision) params.set('revision', query.revision);
    if (query.location_id) params.set('location_id', query.location_id);
    const result = await this.read(
      `${this.path}/stock?${params}`,
      signal,
      (raw) => decodeStock(raw, id, query),
    );
    if (this.valid(signal)) this.stock.set(result);
  }

  private firstJournal(signal: AbortSignal) {
    this.journalStarts.set([]);
    if (this.can('journal')) void this.loadPeople(signal);
    return this.loadJournal(signal, null);
  }

  private async loadJournal(signal: AbortSignal, after: string | null) {
    if (!this.can('journal')) return false;
    const query = new URLSearchParams({ limit: '25' });
    if (after) query.set('after', after);
    this.journal.set({ kind: 'loading' });
    const result = await this.read(
      `${this.path}/stock-movements?${query}`,
      signal,
      decodeJournal,
    );
    if (!this.valid(signal)) return false;
    this.journal.set(result);
    if (result.kind !== 'ok') return false;
    this.journalAfter = after;
    return true;
  }

  /** A deleted account leaves its bookings, but no name. */
  private person(id: string) {
    const people = this.people();
    return people ? (people.get(id) ?? this.t()('warehousePersonGone')) : '–';
  }

  /** Who booked; the journal itself keeps only the person's ID. */
  private async loadPeople(signal: AbortSignal) {
    const read = await ownerRead(
      '/v1/registry/people',
      { headers: this.api.requestHeaders(), signal },
      decodePeople,
    );
    if (this.valid(signal) && read.kind === 'ok') this.people.set(read.value);
  }

  protected async journalPage(next: boolean) {
    const current = this.journal();
    if (current?.kind !== 'ok') return;
    await this.run(async (signal) => {
      const starts = this.journalStarts();
      const after = next ? current.value.next_after : (starts.at(-1) ?? null);
      if (next && !after) return;
      const previous = this.journalAfter;
      if (await this.loadJournal(signal, after))
        this.journalStarts.set(
          next ? [...starts, previous] : starts.slice(0, -1),
        );
    });
  }

  protected openEditor(
    target: 'create' | 'warehouse' | 'location',
    location?: Location,
  ) {
    const warehouse = this.warehouse();
    if (
      this.busy() ||
      this.command() ||
      !this.can('edit') ||
      !this.can('layout')
    )
      return;
    if (target === 'create') this.editor.set({ kind: 'create' });
    else if (!warehouse) return;
    else if (target === 'warehouse')
      this.editor.set({ kind: 'warehouse', row: warehouse });
    else
      this.editor.set({
        kind: 'location',
        row: location,
        revision: warehouse.revision,
      });
    const row = target === 'warehouse' ? warehouse : location;
    this.notice.set(null);
    this.layoutForm.reset({
      capacity: location?.capacity?.value ?? '',
      code: row?.code ?? '',
      name: row?.name ?? '',
      parent: location?.parent_id ?? '',
      active: row?.active ?? true,
    });
  }

  protected async saveLayout() {
    const edit = this.editor();
    if (!edit || !this.can('edit') || !this.can('layout')) return;
    const input = this.layoutForm.getRawValue();
    input.name = input.name.trim();
    const existing = edit.kind === 'create' ? undefined : edit.row?.code;
    const code = existing ?? input.code.trim().toUpperCase();
    // Empty required fields are marked and counted by the form.
    if (blank(code) || blank(input.name)) {
      this.notice.set(null);
      return;
    }
    const wrong = !warehouseCode.test(code)
      ? 'warehouseCodeInvalid'
      : input.capacity && !validCapacity(input.capacity)
        ? 'warehouseCapacityInvalid'
        : !warehouseText(input.name) ||
            (input.parent && !this.locationsById().has(input.parent))
          ? 'warehouseInvalid'
          : edit.kind === 'location' &&
              !existing &&
              this.locations().some((location) => location.code === code)
            ? 'warehouseCodeUsed'
            : null;
    if (wrong) {
      this.notice.set(wrong);
      return;
    }
    await this.run(async (signal) => {
      this.notice.set(null);
      if (edit.kind !== 'create') this.editor.set(null);
      if (edit.kind === 'location') {
        await this.saveLocation(signal, edit, { ...input, code });
      } else {
        await this.saveWarehouse(signal, edit, { ...input, code });
      }
    });
  }

  private async saveWarehouse(
    signal: AbortSignal,
    edit: Extract<Editor, { kind: 'warehouse' | 'create' }>,
    input: { code: string; name: string; active: boolean },
  ) {
    const creating = edit.kind === 'create';
    const body = creating
      ? {
          code: input.code,
          name: input.name,
          adopt_warehouse_id: null,
        }
      : {
          expected_revision: edit.row.revision,
          name: input.name,
          active: input.active,
        };
    const result = await warehouseRequest(
      creating ? warehousesPath : this.path,
      this.api.requestHeaders(),
      signal,
      decodeWarehouse,
      { method: creating ? 'POST' : 'PUT', body },
    );
    if (!this.valid(signal)) return;
    // The entries stay, only the code has to change.
    if (creating && result.kind === 'conflict') {
      this.notice.set('warehouseCodeUsed');
      return;
    }
    this.editor.set(null);
    if (!creating) {
      await this.loadLayout(signal);
      if (!this.valid(signal)) return;
      const row = this.warehouse();
      this.finishLayout(
        result,
        row?.id === edit.row.id &&
          row.name === input.name &&
          row.active === input.active &&
          row.revision === edit.row.revision + 1 &&
          result.kind === 'ok' &&
          result.status === 200 &&
          result.value.id === row.id &&
          result.value.revision === row.revision,
      );
      return;
    }
    // Without an acknowledged UUID, look up the exact immutable code; there is no layout replay key.
    const headersPath = `${warehousesPath}?${new URLSearchParams({ prefix: input.code, limit: '1' })}`;
    const found = await this.read(headersPath, signal, decodeWarehousePage);
    if (!this.valid(signal)) return;
    const row =
      found.kind === 'ok'
        ? found.value.rows.find((entry) => entry.code === input.code)
        : undefined;
    this.name.reset();
    this.catalogStarts.set([]);
    await this.loadCatalog(signal, null);
    if (!this.valid(signal)) return;
    const confirmed =
      row &&
      result.kind === 'ok' &&
      result.status === 201 &&
      row.id === result.value.id &&
      row.revision === 1 &&
      row.name === input.name &&
      row.active;
    this.recentWarehouse.set(confirmed ? row : undefined);
    this.finishLayout(result, !!confirmed);
  }

  private async saveLocation(
    signal: AbortSignal,
    edit: Extract<Editor, { kind: 'location' }>,
    input: {
      code: string;
      name: string;
      parent: string;
      active: boolean;
      capacity: string;
    },
  ) {
    const unit =
      edit.row?.capacity?.unit ??
      this.locations().find((bin) => bin.capacity)?.capacity?.unit ??
      'EA';
    const base = {
      expected_revision: edit.revision,
      name: input.name,
      parent_id: input.parent || null,
      capacity: input.capacity
        ? { value: input.capacity, unit }
        : edit.row?.capacity
          ? null
          : undefined,
    };
    const existing = edit.row;
    const path = `${this.path}/locations${existing ? `/${existing.id}` : ''}`;
    const result = await warehouseRequest(
      path,
      this.api.requestHeaders(),
      signal,
      decodeLocationDetails,
      {
        method: existing ? 'PUT' : 'POST',
        body: existing
          ? { ...base, active: input.active }
          : { ...base, code: input.code },
      },
    );
    if (!this.valid(signal)) return;
    await this.loadLayout(signal);
    if (!this.valid(signal)) return;
    const row = this.locations().find(
      (location) => location.code === input.code,
    );
    this.finishLayout(
      result,
      !!row &&
        result.kind === 'ok' &&
        result.status === (existing ? 200 : 201) &&
        row.id === result.value.location.id &&
        (!existing || row.id === existing.id) &&
        row.name === input.name &&
        row.parent_id === base.parent_id &&
        row.capacity?.value === base.capacity?.value &&
        row.capacity?.unit === base.capacity?.unit &&
        row.active === (existing ? input.active : true) &&
        this.warehouse()?.revision === edit.revision + 1 &&
        result.value.warehouse_revision === edit.revision + 1,
    );
  }

  private finishLayout(result: WarehouseResult<unknown>, verified: boolean) {
    if (
      !verified &&
      (result.kind === 'ok' ||
        result.kind === 'failed' ||
        result.kind === 'unavailable')
    ) {
      this.notice.set('warehouseLayoutUnconfirmed');
      return;
    }
    this.notice.set(
      verified
        ? 'warehouseSaved'
        : result.kind === 'ok'
          ? null
          : notices[result.kind],
    );
  }

  protected reversible(row: Movement) {
    return (
      row.kind === 'location-transfer' &&
      row.warehouse_delta === '0' &&
      !!row.references.movement_id &&
      !!this.warehouse()?.active &&
      this.can('reverse') &&
      this.can('stock')
    );
  }

  protected instant(value: string) {
    return formatInstant(this.locale(), value);
  }

  private showStock() {
    return this.router.navigate([], {
      fragment: 'warehouse-stock',
      queryParamsHandling: 'preserve',
    });
  }

  protected async startReversal(row: Movement) {
    if (
      this.command() ||
      this.editor() ||
      !this.reversible(row) ||
      !('sku' in row.item)
    )
      return;
    const query: StockQuery = {
      sku: row.item.sku,
      revision: row.item.revision,
      location_id: null,
    };
    // The form is part of the stock view.
    await this.showStock();
    await this.run(async (signal) => {
      this.moveNotice.set(null);
      this.reversal.set(row);
      this.moveForm.controls.reference.reset();
      this.stockForm.setValue({
        sku: query.sku,
        revision: query.revision ?? '',
      });
      await this.loadStock(signal, query);
    });
  }

  protected async move() {
    const warehouse = this.warehouse();
    const stock = this.stock();
    if (
      !warehouse?.active ||
      stock?.kind !== 'ok' ||
      this.editor() ||
      this.command() ||
      this.busy()
    )
      return;
    const { mode, source, destination, quantity, reference } =
      this.moveForm.getRawValue();
    const reverse = this.reversal();
    const action = reverse ? 'reverse' : mode;
    if (!this.can(moveActions[action].permission)) return;
    const from = reverse
      ? (reverse.destination?.location_id ?? null)
      : mode === 'put_away'
        ? null
        : source;
    const to = reverse
      ? (reverse.source?.location_id ?? null)
      : mode === 'return_to_pool'
        ? null
        : destination;
    const { unit } = stock.value;
    const typed = reverse?.quantity ?? quantity;
    const amount =
      reverse?.quantity ?? typedQuantity(quantity, unit, this.locale());
    // Empty required fields are marked and counted by the form.
    if (
      blank(typed) ||
      ((reverse || mode === 'transfer') && blank(reference)) ||
      (!reverse && mode !== 'put_away' && blank(source)) ||
      (!reverse && mode !== 'return_to_pool' && blank(destination))
    ) {
      this.moveNotice.set(null);
      return;
    }
    const reverses = reverse?.references.movement_id;
    const transfer = action === 'transfer' || action === 'reverse';
    const evidence = stock.value.buckets.find(
      (bucket) => bucket.location_id === from,
    );
    if (
      stock.value.location_id !== null ||
      !evidence ||
      evidence.physical === null ||
      amount === null ||
      Number(evidence.available) < Number(amount) ||
      from === to ||
      (from !== null && !this.locationsById().get(from)?.active) ||
      (to !== null && !this.locationsById().get(to)?.active) ||
      (transfer && (!warehouseText(reference) || !from || !to)) ||
      (reverse &&
        (!reverses ||
          !('sku' in reverse.item) ||
          reverse.item.sku !== stock.value.sku ||
          reverse.item.revision !== stock.value.revision))
    ) {
      this.moveNotice.set(
        unit === 'EA' ? 'warehouseMoveEvidence' : 'warehouseMoveMeasure',
      );
      return;
    }
    const query = {
      sku: stock.value.sku,
      revision: stock.value.revision,
      location_id: null,
    };
    const posting = {
      movement_id: crypto.randomUUID(),
      expected_revision: warehouse.revision,
    };
    const item = {
      ...posting,
      sku: query.sku,
      revision: query.revision,
      quantity: amount,
      ...(unit === 'EA' ? {} : { unit }),
    };
    const route = transfer
      ? `${this.path}/stock-transfers${reverses ? `/${reverses}/reversals` : ''}`
      : '/v1/inventory/shelf-moves';
    const body = reverse
      ? { ...posting, reason: reference }
      : transfer
        ? {
            ...item,
            source_location_id: from,
            destination_location_id: to,
            business_reference: reference,
          }
        : {
            command_id: posting.movement_id,
            warehouse_id: warehouse.id,
            sku: query.sku,
            product_revision: query.revision,
            ...(from ? { from_location_id: from } : {}),
            ...(to ? { to_location_id: to } : {}),
            quantity: { value: amount, unit },
          };
    this.moveNotice.set(null);
    this.command.set({
      mode: action,
      route,
      query,
      from,
      to,
      quantity: amount,
      unit,
      id: posting.movement_id,
      body,
    });
    await this.applyMove();
  }

  protected async applyMove() {
    const command = this.command();
    if (!command || !this.can(moveActions[command.mode].permission)) return;
    await this.run(async (signal) => {
      this.moveNotice.set(null);
      const result = await warehouseRequest(
        command.route,
        this.api.requestHeaders(),
        signal,
        // A move onto or off a location answers with the article's locations.
        command.route.endsWith('/shelf-moves')
          ? (raw) =>
              object(raw) && raw['sku'] === command.query.sku
                ? command.id
                : null
          : decodeMovementAck,
        { method: 'POST', body: command.body },
      );
      if (!this.valid(signal)) return;
      if (
        result.kind === 'failed' ||
        result.kind === 'unavailable' ||
        (result.kind === 'ok' && result.value !== command.id) ||
        (this.uncertain() && result.kind === 'denied')
      ) {
        this.uncertain.set(true);
        this.moveNotice.set('warehouseMoveUncertain');
        return;
      }
      this.uncertain.set(false);
      this.command.set(null);
      this.reversal.set(null);
      this.moveForm.controls.quantity.reset();
      this.moveForm.controls.reference.reset();
      if (result.kind === 'ok') {
        this.moveNotice.set(
          result.status === 200 ? 'warehouseReplayed' : 'warehousePosted',
        );
      } else {
        this.moveNotice.set(notices[result.kind]);
      }
      await Promise.all([
        this.loadLayout(signal),
        this.loadStock(signal, command.query),
        this.loadStockRows(signal, null),
        this.firstJournal(signal),
      ]);
    });
  }

  protected cancel() {
    if (this.busy() || this.uncertain()) return;
    this.editor.set(null);
    this.command.set(null);
    this.reversal.set(null);
    this.notice.set(null);
    this.moveNotice.set(null);
  }
}
