import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmButton } from '@spartan-ng/helm/button';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import {
  decodeBinStock,
  decodeExactRequest,
  decodePoint,
  decodePoints,
  decodeRequests,
  kanbanGrants,
  kanbanPageSize,
  kanbanPointPageSize,
  kanbanPoints,
  kanbanRequests,
  kanbanRoute,
  readKanbanPosting,
  sameSnapshot,
  sameTerms,
  type CountSnapshot,
  type KanbanBin,
  type KanbanFulfill,
  type KanbanPoint,
  type KanbanListed,
  type KanbanRequest,
  type KanbanSignal,
  type KanbanStatus,
  type KanbanTerms,
} from './kanban-api';
import { Values } from './values';
import type { WarehouseBinChoice } from './warehouse-bin-picker';
import { kanbanReadNotice } from './kanban-messages';
import { KanbanPointEditor, type PointReview } from './kanban-point-editor';
import { FilterBar } from './filter-bar';
import type { Message } from './messages';
import { PageSearch } from './page-search';
import { Preferences } from './preferences';
import { receiptId } from './purchase-receipt-api';
import { recordScopeQuery } from './record-links';
import { RecordList, RecordCell } from './record-list';
import { PageStepper, type PageSize } from './page-stepper';
import { Feedback, ListPanel, StatusLabel } from './ui';
import {
  decodeLocationDetails,
  decodeWarehouse,
  readWarehouseLayout,
  warehouseGrants,
  warehouseRequest,
  warehouseRoute,
  warehousesPath,
  type Page,
  type WarehouseResult,
} from './warehouse-api';

export type KanbanView =
  { kind: 'list' | 'create' } | { kind: 'point' | 'request'; id: string };

type Review =
  | ({ kind: 'setup'; id: string } & PointReview)
  | { kind: 'signal'; body: KanbanSignal; terms: KanbanTerms }
  | { kind: 'fulfill'; request: KanbanRequest; body: KanbanFulfill };
type Side = 'source' | 'destination';
type BinStock = NonNullable<ReturnType<typeof decodeBinStock>>;
type BinLayout = WarehouseBinChoice & { active: boolean; revision: number };

const field = () => new FormControl('', { nonNullable: true });

@Component({
  selector: 'nabs-kanban-board',
  imports: [
    ArticleVersionBadge,
    HlmLabel,
    HlmButton,
    LucideChevronRight,
    HlmCollapsibleImports,
    HlmNativeSelectImports,
    ActionIcon,
    Feedback,
    FilterBar,
    KanbanPointEditor,
    ListPanel,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    StatusLabel,
    RecordList,
    RecordCell,
    PageStepper,
  ],
  templateUrl: './kanban-board.html',
  styleUrl: './kanban-board.css',
})
export class KanbanBoard implements OnInit {
  readonly view = input.required<KanbanView>();
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly prefs = inject(Preferences);
  private readonly injector = inject(Injector);
  private readonly reviewHeading =
    viewChild<ElementRef<HTMLHeadingElement>>('reviewHeading');
  private readonly signalTrigger =
    viewChild<ElementRef<HTMLButtonElement>>('signalTrigger');
  private readonly refillTrigger =
    viewChild<ElementRef<HTMLButtonElement>>('refillTrigger');
  private readonly pointEditor = viewChild(KanbanPointEditor);
  private readonly lifetime = new AbortController();
  private readonly scope = this.api.scopedContext();
  private readonly actor = this.api.actorId();
  private readonly grant = this.api.grant();
  private readonly permissions = this.grant?.permissions ?? [];
  protected readonly headers = this.api.requestHeaders();
  protected readonly scopeQuery = recordScopeQuery(this.grant);
  protected readonly scopeLabel = this.grant
    ? this.api.scopeLabel(this.grant)
    : '';
  protected readonly t = this.prefs.t;
  protected readonly format = inject(Values).format;
  protected readonly route = kanbanRoute;
  protected readonly warehouseRoute = warehouseRoute;
  protected readonly notices = kanbanReadNotice;
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly canLayout = this.permissions.includes(
    warehouseGrants.layout,
  );
  protected readonly canStock = this.permissions.includes(
    warehouseGrants.stock,
  );
  protected readonly canJournal = this.permissions.includes(
    warehouseGrants.journal,
  );
  protected readonly canSetup =
    this.canLayout && this.permissions.includes(kanbanGrants.setup);
  protected readonly canSignal = this.permissions.includes(kanbanGrants.signal);
  protected readonly canFulfill =
    this.canLayout &&
    this.canStock &&
    this.permissions.includes(kanbanGrants.fulfill);
  protected readonly point = signal<KanbanPoint | null>(null);
  protected readonly request = signal<KanbanRequest | null>(null);
  protected readonly editing = signal(false);
  protected readonly review = signal<Review | null>(null);
  protected readonly uncertain = signal(false);
  protected readonly filter = new FormGroup({
    status: new FormControl<KanbanStatus | ''>('', { nonNullable: true }),
    point: field(),
  });
  protected readonly applied = signal<{
    status: KanbanStatus | '';
    point: string;
  }>({ status: '', point: '' });
  protected readonly page = signal<WarehouseResult<Page<KanbanListed>> | null>(
    null,
  );
  protected readonly cursors = signal(['']);
  protected readonly points = signal<WarehouseResult<Page<KanbanPoint>> | null>(
    null,
  );
  protected readonly pointCursors = signal(['']);
  protected readonly binNames = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly pointPageSize = kanbanPointPageSize;
  protected readonly pageSize = signal<PageSize>(kanbanPageSize);
  protected readonly facets = computed(() => [
    {
      key: 'status',
      label: this.t()('kanbanStatus'),
      options: (['outstanding', 'completed'] as const).map((value) => ({
        value,
        label: this.t()(this.statusLabel(value)),
      })),
    },
  ]);

  protected chooseStatus(status: string) {
    if (status !== 'outstanding' && status !== 'completed') return;
    this.filter.controls.status.setValue(status);
    this.applyFilters();
  }

  protected resize(size: PageSize) {
    this.pageSize.set(size);
    void this.run(() => this.readPage(['']));
  }
  protected readonly binLayouts = signal<Record<
    Side,
    WarehouseResult<BinLayout>
  > | null>(null);
  protected readonly positions = signal<Record<
    Side,
    WarehouseResult<BinStock>
  > | null>(null);
  protected readonly snapshots = signal<KanbanFulfill | null>(null);
  protected readonly posting = signal<Awaited<
    ReturnType<typeof readKanbanPosting>
  > | null>(null);
  protected readonly sides = ['source', 'destination'] as const;
  protected readonly chips = computed(() => {
    const { status, point } = this.applied();
    return [
      ...(status
        ? [{ key: 'status', label: this.t()(this.statusLabel(status)) }]
        : []),
      ...(point && this.view().kind === 'list'
        ? [{ key: 'point', label: this.t()('kanbanPoint') }]
        : []),
    ];
  });

  private readonly searchFilters =
    viewChild<TemplateRef<unknown>>('searchFilters');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    inject(PageSearch).register({
      label: 'kanbanRequests',
      placeholder: 'searchPlaceholderKanban',
      url: 'memory',
      available: computed(
        () =>
          this.api.grant()?.permissions.includes('inventory.kanban.read') ??
          false,
      ),
      query: computed(() => this.applied().point),
      filters: this.searchFilters,
      search: (text) => {
        if (!text) this.applyFilters();
        else if (receiptId(text)) this.open('points', text);
        else this.notice.set('kanbanSearchInvalid');
      },
      clear: () => this.clearFilters(),
    });
  }

  ngOnInit() {
    this.refresh();
  }

  private current(): boolean {
    return (
      !this.lifetime.signal.aborted &&
      this.api.scopedContext() === this.scope &&
      this.api.actorId() === this.actor &&
      this.api.credentialStillCurrent()
    );
  }

  private async run(task: () => Promise<void>) {
    if (this.busy() || !this.current()) return;
    this.busy.set(true);
    try {
      await task();
    } finally {
      if (this.current()) this.busy.set(false);
    }
  }

  private read<T>(path: string, decode: (raw: unknown) => T | null) {
    return warehouseRequest(path, this.headers, this.lifetime.signal, decode);
  }

  protected statusLabel(status: KanbanStatus): Message {
    return status === 'completed' ? 'kanbanCompleted' : 'kanbanOutstanding';
  }

  protected date(value: string) {
    return new Intl.DateTimeFormat(this.prefs.locale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  private open(kind: 'points' | 'requests', id: string) {
    if (this.current())
      void this.router.navigate([kanbanRoute, kind, id], {
        queryParams: this.scopeQuery,
      });
  }

  protected leave() {
    void this.router.navigate([kanbanRoute], {
      queryParams: this.scopeQuery,
    });
  }

  protected refresh() {
    void this.run(async () => {
      this.notice.set(null);
      this.snapshots.set(null);
      const view = this.view();
      if (view.kind === 'list')
        await Promise.all([
          this.readPage(this.cursors()),
          this.readPoints(this.pointCursors()),
        ]);
      if (view.kind === 'point') await this.loadPoint(view.id);
      if (view.kind === 'request') await this.loadRequest(view.id);
    });
  }

  protected applyFilters(remove?: string) {
    if (remove === 'status' || remove === 'point')
      this.filter.controls[remove].reset();
    const { status, point } = this.filter.getRawValue();
    const id = this.point()?.point_id ?? point.trim();
    if (id && !receiptId(id)) {
      this.notice.set('warehouseInvalid');
      return;
    }
    void this.run(async () => {
      this.notice.set(null);
      this.applied.set({ status, point: id });
      await this.readPage(['']);
    });
  }

  protected clearFilters() {
    this.filter.reset();
    this.applyFilters();
  }

  protected changePage(next?: string) {
    const cursors = next
      ? [...this.cursors(), next]
      : this.cursors().slice(0, -1);
    if (cursors.length) void this.run(() => this.readPage(cursors));
  }

  private async readPage(cursors: string[]) {
    const { status, point } = this.applied();
    const after = cursors.at(-1) ?? '';
    const limit = this.pageSize();
    const query = new URLSearchParams({ limit: String(limit) });
    if (status) query.set('status', status);
    if (point) query.set('point_id', point);
    if (after) query.set('after', after);
    this.page.set(null);
    const result = await this.read(`${kanbanRequests}?${query}`, (raw) =>
      decodeRequests(raw, point, status, after, limit),
    );
    if (!this.current()) return;
    this.cursors.set(cursors);
    this.page.set(result);
  }

  protected changePointPage(next?: string) {
    const cursors = next
      ? [...this.pointCursors(), next]
      : this.pointCursors().slice(0, -1);
    if (cursors.length) void this.run(() => this.readPoints(cursors));
  }

  private async readPoints(cursors: string[]) {
    const after = cursors.at(-1) ?? '';
    const query = new URLSearchParams({ limit: String(kanbanPointPageSize) });
    if (after) query.set('after', after);
    this.points.set(null);
    const result = await this.read(`${kanbanPoints}?${query}`, (raw) =>
      decodePoints(raw, after, kanbanPointPageSize),
    );
    if (!this.current()) return;
    if (result.kind === 'ok') await this.nameBins(result.value.rows);
    if (!this.current()) return;
    this.pointCursors.set(cursors);
    this.points.set(result);
  }

  private async nameBins(points: KanbanPoint[]) {
    if (!this.canLayout) return;
    const warehouses = new Set(
      points.map((point) => point.terms.destination.warehouse_id),
    );
    const layouts = await Promise.all(
      [...warehouses].map((id) =>
        readWarehouseLayout(id, this.headers, this.lifetime.signal),
      ),
    );
    this.binNames.set(
      new Map(
        layouts
          .flatMap((layout) =>
            layout.kind === 'ok' ? layout.value.locations : [],
          )
          .map((bin) => [bin.id, `${bin.name} · ${bin.code}`]),
      ),
    );
  }

  private getPoint(id: string) {
    return this.read(`${kanbanPoints}/${id}`, (raw) => decodePoint(raw, id));
  }

  private getRequest(id: string) {
    return this.read(`${kanbanRequests}/${id}`, (raw) =>
      decodeExactRequest(raw, id),
    );
  }

  private async loadPoint(id: string) {
    this.editing.set(false);
    this.point.set(null);
    this.binLayouts.set(null);
    const result = await this.getPoint(id);
    if (!this.current()) return;
    if (result.kind !== 'ok') {
      this.notice.set(this.notices[result.kind]);
      return;
    }
    const point = result.value;
    this.point.set(point);
    this.applied.update((filters) => ({ ...filters, point: id }));
    await Promise.all([this.loadNames(point.terms), this.readPage([''])]);
  }

  private async loadRequest(id: string) {
    this.request.set(null);
    this.binLayouts.set(null);
    this.positions.set(null);
    this.posting.set(null);
    const result = await this.getRequest(id);
    if (!this.current()) return;
    if (result.kind === 'ok') await this.showRequest(result.value);
    else this.notice.set(this.notices[result.kind]);
  }

  private async readBinLayout(
    bin: KanbanBin,
  ): Promise<WarehouseResult<BinLayout>> {
    const path = `${warehousesPath}/${bin.warehouse_id}`;
    const [warehouse, binResult] = await Promise.all([
      this.read(path, decodeWarehouse),
      this.read(`${path}/locations/${bin.location_id}`, decodeLocationDetails),
    ]);
    if (warehouse.kind !== 'ok') return warehouse;
    if (binResult.kind !== 'ok') return binResult;
    const { location, warehouse_revision } = binResult.value;
    if (
      warehouse.value.id !== bin.warehouse_id ||
      location.id !== bin.location_id
    )
      return { kind: 'failed' };
    if (warehouse.value.revision !== warehouse_revision)
      return { kind: 'stale' };
    return {
      ...binResult,
      value: {
        bin,
        label: `${warehouse.value.name} · ${warehouse.value.code} / ${location.name} · ${location.code}`,
        active: warehouse.value.active && location.active,
        revision: warehouse_revision,
      },
    };
  }

  private async loadNames(terms: KanbanTerms) {
    if (!this.canLayout) return null;
    const [source, destination] = await Promise.all([
      this.readBinLayout(terms.source),
      this.readBinLayout(terms.destination),
    ]);
    if (!this.current()) return null;
    const layouts = { source, destination };
    this.binLayouts.set(layouts);
    return layouts;
  }

  protected binChoice(side: Side, terms: KanbanTerms): WarehouseBinChoice {
    const result = this.binLayouts()?.[side];
    return result?.kind === 'ok'
      ? result.value
      : { bin: terms[side], label: this.t()('kanbanUnnamedBin') };
  }

  private async readPositions(terms: KanbanTerms) {
    if (!this.canStock) return null;
    const readBin = (bin: KanbanBin) => {
      const query = new URLSearchParams({
        sku: terms.sku,
        revision: terms.revision,
        location_id: bin.location_id,
      });
      return this.read(
        `${warehousesPath}/${bin.warehouse_id}/stock?${query}`,
        (raw) => decodeBinStock(raw, bin, terms),
      );
    };
    const [source, destination] = await Promise.all([
      readBin(terms.source),
      readBin(terms.destination),
    ]);
    if (!this.current()) return null;
    const positions = { source, destination };
    this.positions.set(positions);
    return positions;
  }

  private async showRequest(request: KanbanRequest) {
    this.request.set(request);
    const names = this.loadNames(request.terms);
    if (request.status === 'outstanding') {
      await names;
      return;
    }
    const posting = this.canJournal
      ? readKanbanPosting(request, this.headers, this.lifetime.signal)
      : Promise.resolve({ kind: 'denied' } as const);
    await Promise.all([
      names,
      this.readPositions(request.terms),
      posting.then((result) => {
        if (this.current()) this.posting.set(result);
      }),
    ]);
  }

  protected prepareSetup(review: PointReview) {
    if (this.busy() || !this.canSetup || !this.current()) return;
    this.showReview({
      kind: 'setup',
      id: this.point()?.point_id ?? crypto.randomUUID(),
      ...review,
    });
  }

  protected prepareSignal(point: KanbanPoint) {
    if (this.busy() || !this.canSignal || !point.active || !this.current())
      return;
    this.showReview({
      kind: 'signal',
      terms: point.terms,
      body: {
        request_id: crypto.randomUUID(),
        point_id: point.point_id,
        expected_point_revision: point.revision,
      },
    });
  }

  protected reviewBins(request: KanbanRequest) {
    if (!this.canFulfill) return;
    void this.run(async () => {
      this.notice.set(null);
      this.positions.set(null);
      this.snapshots.set(null);
      const exact = await this.getRequest(request.request_id);
      if (!this.current()) return;
      if (exact.kind !== 'ok') {
        this.request.set(null);
        this.notice.set(this.notices[exact.kind]);
        return;
      }
      if (exact.value.status === 'completed') {
        await this.showRequest(exact.value);
        return;
      }
      this.request.set(exact.value);
      const { terms } = exact.value;
      const [point, layouts, positions] = await Promise.all([
        this.getPoint(exact.value.point_id),
        this.loadNames(terms),
        this.readPositions(terms),
      ]);
      if (!this.current()) return;
      if (point.kind !== 'ok' || !point.value.active) {
        this.notice.set(
          point.kind === 'ok' ? 'kanbanPointPaused' : this.notices[point.kind],
        );
        return;
      }
      if (!positions || !layouts) return;
      const source = this.snapshotFor(
        'source',
        layouts.source,
        positions.source,
      );
      if (!source) return;
      const destination = this.snapshotFor(
        'destination',
        layouts.destination,
        positions.destination,
      );
      if (!destination) return;
      if (
        terms.source.warehouse_id === terms.destination.warehouse_id &&
        source.warehouse_revision !== destination.warehouse_revision
      ) {
        this.notice.set('warehouseStale');
        return;
      }
      const balance =
        positions.source.kind === 'ok' ? positions.source.value.balance : null;
      if (
        !balance ||
        balance.physical === null ||
        Number(balance.available) < Number(terms.container_quantity)
      ) {
        this.notice.set('kanbanNotEnough');
        return;
      }
      this.snapshots.set({
        source_snapshot: source,
        destination_snapshot: destination,
      });
    });
  }

  private snapshotFor(
    side: Side,
    layout: WarehouseResult<BinLayout>,
    stock: WarehouseResult<BinStock>,
  ): CountSnapshot | null {
    if (layout.kind !== 'ok') {
      this.notice.set(this.notices[layout.kind]);
      return null;
    }
    if (stock.kind !== 'ok') {
      this.notice.set(this.notices[stock.kind]);
      return null;
    }
    if (!layout.value.active) {
      this.notice.set('kanbanInactiveBin');
      return null;
    }
    const { snapshot, balance } = stock.value;
    if (snapshot && snapshot.warehouse_revision !== layout.value.revision) {
      this.notice.set('warehouseStale');
      return null;
    }
    if (snapshot && balance && balance.physical !== null) return snapshot;
    if (!balance && side === 'destination' && !snapshot)
      return { warehouse_revision: layout.value.revision, stock_revision: 0 };
    this.notice.set(
      !balance && side === 'source'
        ? 'kanbanNotEnough'
        : 'kanbanIncompleteEvidence',
    );
    return null;
  }

  protected prepareFulfillment(request: KanbanRequest) {
    const body = this.snapshots();
    if (
      !body ||
      request.status !== 'outstanding' ||
      !this.canFulfill ||
      this.busy() ||
      !this.current()
    )
      return;
    this.showReview({ kind: 'fulfill', request, body });
  }

  private showReview(review: Review) {
    this.notice.set(null);
    this.review.set(review);
    afterNextRender(() => this.reviewHeading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected cancelReview() {
    if (this.busy() || this.uncertain()) return;
    const command = this.review();
    this.review.set(null);
    afterNextRender(
      () => {
        if (command?.kind === 'setup') this.pointEditor()?.focusReview();
        if (command?.kind === 'signal')
          this.signalTrigger()?.nativeElement.focus();
        if (command?.kind === 'fulfill')
          this.refillTrigger()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected submit() {
    const review = this.review();
    if (!review) return;
    void this.run(async () => {
      this.notice.set(null);
      const result = await this.send(review);
      if (!this.current()) return;
      if (result.kind === 'ok') {
        await this.confirmed(review);
      } else if (
        result.kind === 'unavailable' ||
        result.kind === 'failed' ||
        this.uncertain()
      ) {
        this.uncertain.set(true);
        this.notice.set(
          result.kind === 'denied' ? 'kanbanDenied' : 'kanbanUncertain',
        );
      } else {
        this.review.set(null);
        this.snapshots.set(null);
        this.positions.set(null);
        const view = this.view();
        if (view.kind === 'point') await this.loadPoint(view.id);
        if (view.kind === 'request') await this.loadRequest(view.id);
        if (this.current() && !this.notice())
          this.notice.set(this.notices[result.kind]);
      }
    });
  }

  private async send(review: Review): Promise<WarehouseResult<unknown>> {
    const signal = this.lifetime.signal;
    if (review.kind === 'setup' && this.canSetup) {
      const result = await warehouseRequest(
        `${kanbanPoints}/${review.id}`,
        this.headers,
        signal,
        (raw) => {
          const point = decodePoint(raw, review.id);
          return point && this.matchesSetup(review, point) ? point : null;
        },
        { method: 'PUT', body: review.body },
      );
      return result.kind === 'ok' &&
        result.status !== (review.body.expected_revision === 0 ? 201 : 200)
        ? { kind: 'failed' }
        : result;
    }
    if (review.kind === 'signal' && this.canSignal)
      return warehouseRequest(
        kanbanRequests,
        this.headers,
        signal,
        (raw) => {
          const request = decodeExactRequest(raw, review.body.request_id);
          return request && this.matchesSignal(review, request)
            ? request
            : null;
        },
        { method: 'POST', body: review.body },
      );
    if (review.kind === 'fulfill' && this.canFulfill)
      return warehouseRequest(
        `${kanbanRequests}/${review.request.request_id}/fulfillment`,
        this.headers,
        signal,
        (raw) => {
          const request = decodeExactRequest(raw, review.request.request_id);
          return request && this.matchesFulfillment(review, request)
            ? request
            : null;
        },
        { method: 'PUT', body: review.body },
      );
    return { kind: 'denied' };
  }

  private matchesSetup(
    review: Extract<Review, { kind: 'setup' }>,
    point: KanbanPoint,
  ) {
    return (
      point.revision === review.body.expected_revision + 1 &&
      point.configured_by === this.actor &&
      point.active === review.body.active &&
      sameTerms(point.terms, review.body.terms)
    );
  }

  private matchesSignal(
    review: Extract<Review, { kind: 'signal' }>,
    request: KanbanRequest,
  ) {
    return (
      request.point_id === review.body.point_id &&
      request.point_revision === review.body.expected_point_revision &&
      request.signaled_by === this.actor &&
      sameTerms(request.terms, review.terms)
    );
  }

  private matchesFulfillment(
    review: Extract<Review, { kind: 'fulfill' }>,
    request: KanbanRequest,
  ) {
    const completion = request.completion;
    return (
      completion &&
      completion.fulfilled_by === this.actor &&
      request.point_id === review.request.point_id &&
      request.point_revision === review.request.point_revision &&
      sameTerms(request.terms, review.request.terms) &&
      sameSnapshot(completion.source_snapshot, review.body.source_snapshot) &&
      sameSnapshot(
        completion.destination_snapshot,
        review.body.destination_snapshot,
      )
    );
  }

  protected checkOutcome() {
    const review = this.review();
    if (!review || !this.uncertain()) return;
    void this.run(async () => {
      if (review.kind === 'setup') {
        const result = await this.getPoint(review.id);
        if (!this.current()) return;
        if (
          result.kind === 'ok' &&
          result.value.revision > review.body.expected_revision
        ) {
          await this.confirmed(review, this.matchesSetup(review, result.value));
        } else this.reportUnconfirmedRead(result);
        return;
      }
      const id =
        review.kind === 'signal'
          ? review.body.request_id
          : review.request.request_id;
      const result = await this.getRequest(id);
      if (!this.current()) return;
      if (
        result.kind === 'ok' &&
        (review.kind === 'signal' || result.value.status === 'completed')
      ) {
        if (
          review.kind === 'signal' &&
          !this.matchesSignal(review, result.value)
        ) {
          this.notice.set('kanbanAnotherPosting');
        } else {
          await this.confirmed(
            review,
            review.kind === 'signal' ||
              Boolean(this.matchesFulfillment(review, result.value)),
          );
        }
      } else this.reportUnconfirmedRead(result);
    });
  }

  private reportUnconfirmedRead(result: WarehouseResult<unknown>) {
    this.notice.set(
      result.kind === 'ok' ? 'kanbanUncertain' : this.notices[result.kind],
    );
  }

  private async confirmed(review: Review, matches = true) {
    this.review.set(null);
    this.uncertain.set(false);
    this.snapshots.set(null);
    if (review.kind === 'setup') {
      if (this.view().kind === 'create') {
        this.open('points', review.id);
        return;
      }
      await this.loadPoint(review.id);
    } else if (review.kind === 'signal') {
      this.open('requests', review.body.request_id);
      return;
    } else {
      await this.loadRequest(review.request.request_id);
    }
    if (this.current() && (this.point() || this.request()))
      this.notice.set(matches ? 'kanbanRecorded' : 'kanbanAnotherPosting');
  }
}
