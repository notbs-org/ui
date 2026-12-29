import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { ActionIcon } from './action-icon';
import { RequiredFields } from './required-fields';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  type OnInit,
  output,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ArticlePicture } from './article-picture';
import {
  LucideBoxes,
  LucideShoppingCart,
  LucideStar,
  LucideTag,
  LucideWarehouse,
} from '@lucide/angular';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleKindIcon } from './article-kind';
import { ArticleApi } from './article-api';
import {
  type ArticlePosition,
  type ArticleSort,
  type AssemblyFilter,
  type CatalogFilter,
  type CatalogArticle,
  type PimFilters,
  catalogExport,
  readArticleCatalog,
} from './article-catalog-api';
import {
  type Lifecycle,
  lifecycleLabels,
  lifecycles,
  standardLabels,
} from './article-pim';
import {
  ArticlePimFilters,
  pimFilterForm,
  selectedPimFilters,
} from './article-pim-filters';
import {
  type OrderFigure,
  type Part,
  pooled,
  purchaseOrderRead,
  readOrders,
  readStock,
  type StockFigure,
  stockDirectoryRead,
} from './article-insights-api';
import { BomArticles, bomView, type ArticleRevision } from './bom-articles';
import { bomExplorerAccess } from './bom-explorer-access';
import { ColumnChooser } from './column-chooser';
import { type ActiveFilter, type ListFacet, FilterBar } from './filter-bar';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import type { Message } from './messages';
import { PageSearch } from './page-search';
import { PageStepper, type PageSize } from './page-stepper';
import { Term } from './master-data-glossary';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import {
  RecordList,
  RecordCell,
  RecordHeading,
  type RecordColumn,
} from './record-list';
import { Feedback, ListPanel, StatusLabel } from './ui';
import { type CatalogColumn, articleColumns } from './catalog-columns';
import { CatalogTraits } from './catalog-traits';
import { ArticleCatalogue } from './article-catalogue';
import { TagChips } from './record-tags';
import { BulkTags } from './bulk-tags';
import { TagVocabulary } from './tags-api';
import {
  type ArticleSearchSelection,
  catalogSearchTerm,
} from './workspace-search-state';
import { Values } from './values';

type CatalogResult = Awaited<ReturnType<typeof readArticleCatalog>>;

@Component({
  selector: 'nabs-article-catalog',
  imports: [
    ArticleKindIcon,
    ArticleCatalogue,
    HlmTooltip,
    HlmButtonImports,
    HlmCheckbox,
    LucideBoxes,
    RequiredFields,
    ActionIcon,
    Term,
    StatusLabel,
    Feedback,
    FilterBar,
    HlmLabel,
    HlmNativeSelectImports,
    NgTemplateOutlet,
    ArticlePimFilters,
    ListPanel,
    ColumnChooser,
    LucideShoppingCart,
    LucideStar,
    LucideTag,
    LucideWarehouse,
    PageStepper,
    RouterLink,
    RecordList,
    RecordCell,
    RecordHeading,
    TagChips,
    BulkTags,
    ArticlePicture,
  ],
  templateUrl: './article-catalog.html',
  styles: `
    .named {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
    }
    .fact,
    .reference {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
    }
    .fact svg,
    .reference svg {
      inline-size: 1rem;
      block-size: 1rem;
      color: var(--accent);
    }
    /* A long heading breaks before the table outgrows a small laptop. */
    .fact .caption {
      white-space: normal;
      hyphens: manual;
    }
    @container (max-width: 52rem) {
      .fact .caption {
        position: absolute;
        clip-path: inset(50%);
        inline-size: 1px;
        block-size: 1px;
        overflow: hidden;
      }
    }
  `,
})
export class ArticleCatalog implements OnInit {
  readonly columnSettings = viewChild<TemplateRef<unknown>>('columnSettings');
  readonly search = input<ArticleSearchSelection>();
  private readonly pageSearch = inject(PageSearch);
  private readonly destroyRef = inject(DestroyRef);
  private readonly searchFilters =
    viewChild<TemplateRef<unknown>>('searchFilters');
  readonly selectionChanged = output<ArticleSearchSelection>();
  private readonly api = inject(ArticleApi);
  private readonly prefs = inject(Preferences);
  protected readonly t = this.prefs.t;
  protected lifecycleLabel(value: Lifecycle) {
    return this.t()(lifecycleLabels[value]);
  }
  protected readonly canRead = this.api.canSearchArticles;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  protected readonly scopeLabel = computed(() => {
    const grant = this.api.grant();
    return grant ? this.api.scopeLabel(grant) : '';
  });
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  /** The catalogue starts with the classes alone. */
  protected readonly browsing = computed(
    () => this.catalogue() && !this.traits.category() && !this.query(),
  );
  /** The address names class and characteristics, for the way back and for links. */
  private keepTraits() {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        class: this.traits.category()?.id ?? null,
        traits: this.traits.link(),
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  protected readonly form = pimFilterForm();
  private readonly request = signal<{
    context: ReturnType<ArticleApi['scopedContext']>;
    filter: CatalogFilter;
    sort: ArticleSort;
    limit: PageSize;
    cursors: readonly (ArticlePosition | null)[];
  } | null>(null);
  private readonly response = signal<{
    request: NonNullable<ReturnType<ArticleCatalog['request']>>;
    result: CatalogResult;
  } | null>(null);
  protected readonly applied = computed(
    () => this.request()?.filter ?? { query: '' },
  );
  protected readonly query = computed(() => {
    return this.applied().query;
  });
  protected readonly activeFilters = computed(() => {
    const filter = this.applied();
    const active: ActiveFilter[] = [...this.traits.active()];
    if (filter.query && !this.search())
      active.push({ key: 'query', label: `“${filter.query}”` });
    const t = this.t();
    const { lifecycle, preferred, assemblies } = filter;
    if (assemblies)
      active.push({
        key: 'assembly',
        label: t(assemblies.only ? 'catalogAssemblies' : 'catalogParts'),
      });
    if (lifecycle)
      active.push({
        key: 'lifecycle',
        label: `${t('pimLifecycle')}: ${t(lifecycleLabels[lifecycle])}`,
      });
    if (preferred !== undefined)
      active.push({
        key: 'preferred',
        label: `${t('pimPreferred')}: ${t(preferred ? 'pimPreferredYes' : 'pimPreferredNo')}`,
      });
    return active;
  });
  protected readonly sort = computed(() => this.request()?.sort ?? 'sku');
  protected readonly pageSize = signal<PageSize>(50);
  private readonly offset = linkedSignal({
    source: this.request,
    computation: () => 0,
  });
  protected readonly pageNumber = computed(
    () => (this.request()?.cursors.length ?? 1) + this.offset(),
  );
  protected readonly status = computed<Message | null>(() => {
    if (!this.api.freshCredential()) return 'catalogSignIn';
    if (!this.api.canSearchArticles()) return 'catalogDenied';
    const result = this.currentResult();
    if (!result) return 'busy';
    if ('error' in result) {
      if (result.error === 'denied') return 'catalogDenied';
      if (result.error === 'invalid') return 'catalogInvalid';
      return 'catalogUnavailable';
    }
    if (result.page.truncated) return 'catalogTruncated';
    if (!result.page.items.length)
      return this.pageNumber() === 1 ? 'catalogEmpty' : 'catalogPageEmpty';
    return null;
  });
  protected readonly loadFailed = computed(
    () => this.status() === 'catalogUnavailable',
  );
  private readonly currentResult = computed(() => {
    const response = this.response();
    return this.api.canSearchArticles() &&
      response?.request === this.request() &&
      response?.request.context === this.api.scopedContext()
      ? response.result
      : null;
  });
  private readonly loadedPage = computed(() => {
    const result = this.currentResult();
    return result && 'page' in result ? result.page : null;
  });
  // A complete first response can be divided without another read. Never
  // walk the remaining cursors to count results.
  protected readonly totalPages = computed(() => {
    const data = this.loadedPage();
    return data?.items.length &&
      !data.next &&
      !data.truncated &&
      this.request()?.cursors.length === 1
      ? Math.ceil(data.items.length / this.pageSize())
      : null;
  });
  // Small pictures only when the page has any, so text lists stay compact.
  protected readonly pictures = computed(
    () => !!this.page()?.items.some(({ picture }) => picture),
  );
  protected readonly page = computed(() => {
    const data = this.loadedPage();
    if (!data || !this.totalPages()) return data;
    const start = this.offset() * this.pageSize();
    return { ...data, items: data.items.slice(start, start + this.pageSize()) };
  });
  protected readonly purchaseRoute = purchaseDirectoryRoute;
  protected readonly columns = articleColumns();
  protected readonly traits = new CatalogTraits(
    computed(() => !this.search()),
    this.page,
    computed(() => this.params().get('class')),
    computed(() => this.params().get('traits')),
  );
  /** Click through classes and characteristics above the list. */
  readonly catalogue = computed(
    () => !this.search() && this.params().get('view') === 'catalogue',
  );
  protected readonly rowKey = (row: CatalogArticle) => row.id;
  // Rows picked for one tag at once (the same tag API as a single article).
  private readonly vocabulary = inject(TagVocabulary);
  protected readonly canTag = computed(() =>
    this.vocabulary.canAssign('article'),
  );
  protected readonly picked = signal<readonly string[]>([]);
  protected pick(id: string, on: boolean) {
    this.picked.update((ids) => {
      const rest = ids.filter((known) => known !== id);
      return on ? [...rest, id] : rest;
    });
  }
  protected tagged() {
    this.picked.set([]);
    this.retry();
  }
  private readonly baseColumns = computed(() => {
    const choices: { id: CatalogColumn; label: Message }[] = [
      { id: 'status', label: 'catalogStatus' },
    ];
    if (this.showStock())
      choices.push({ id: 'stock', label: 'insightAvailable' });
    if (this.showOrders())
      choices.push(
        { id: 'ordered', label: 'insightOrdered' },
        ...(this.api.canSeePurchasePrices()
          ? [{ id: 'price', label: 'insightLastPrice' } as const]
          : []),
      );
    choices.push(
      { id: 'standard', label: 'pimStandardKind' },
      { id: 'images', label: 'catalogImages' },
      { id: 'tags', label: 'tags' },
    );
    return choices;
  });
  protected readonly columnChoices = computed(() => [
    ...this.baseColumns().map(({ id, label }) => ({
      id,
      label: this.t()(label),
    })),
    ...this.traits.attributes().map((attribute) => ({
      id: attribute.attributeId,
      label: attribute.name,
    })),
  ]);
  protected readonly visibleColumns = computed(() => [
    ...this.columns.visible(),
    ...this.traits.columns.visible(),
  ]);
  protected toggleColumn({ id, visible }: { id: string; visible: boolean }) {
    const base = this.baseColumns().find((column) => column.id === id);
    if (base) this.columns.toggle(base.id, visible);
    else this.traits.columns.toggle(id, visible);
  }
  protected readonly tableColumns = computed(() => {
    const t = this.t();
    const columns: RecordColumn<CatalogArticle>[] = [
      ...(this.canTag()
        ? [
            {
              key: 'pick',
              label: t('bulkTagPick'),
              hiddenLabel: true,
              summary: 'select' as const,
            },
          ]
        : []),
      {
        key: 'sku',
        label: t('sku'),
        header: true,
        summary: 'reference',
        sort: (row) => row.sku,
      },
      {
        key: 'name',
        label: t('name'),
        value: (row) => row.name,
        summary: 'title',
      },
    ];
    // What tells the articles of a category apart stands next to the name.
    for (const attribute of this.traits.suggested()) {
      columns.push({
        key: attribute.attributeId,
        label: attribute.name,
        numeric: attribute.type === 'decimal' || attribute.type === 'integer',
        sort: (row) => this.traits.sortValue(row.id, attribute.attributeId),
        value: (row) => this.traits.value(row.id, attribute.attributeId),
      });
    }
    for (const { id, label } of this.baseColumns()) {
      if (!this.columns.visible().includes(id)) continue;
      columns.push({
        key: id,
        label: t(label),
        numeric: ['stock', 'ordered', 'price', 'images'].includes(id),
        sort: (row) => {
          if (id === 'status')
            return row.management
              ? this.lifecycleLabel(row.management.lifecycle)
              : null;
          if (id === 'images') return row.management?.images;
          if (id === 'tags') return row.tags?.join(' ') ?? null;
          if (id === 'standard')
            return row.management?.standardKind
              ? t(standardLabels[row.management.standardKind])
              : null;
          if (id === 'stock') {
            const part = this.stock().get(row.sku);
            return part?.state === 'known' ? part.value.available : null;
          }
          const part = this.orders().get(row.sku);
          if (part?.state !== 'known') return null;
          if (id === 'ordered') return part.value.pieces;
          const price = part.value.lastPrice;
          return price ? Number(price.amount) : null;
        },
        value: (row) => {
          if (id === 'standard' && row.management?.standardKind)
            return t(standardLabels[row.management.standardKind]);
          if (id === 'images' && row.management?.images !== undefined)
            return this.count(row.management.images);
          if (id === 'tags') return (row.tags ?? []).join(', ');
          return t('svcUnknown');
        },
        summary:
          id === 'status' ? 'status' : id === 'stock' ? 'figure' : undefined,
      });
    }
    return columns;
  });
  protected readonly facets = computed<ListFacet[]>(() => {
    const t = this.t();
    const filter = this.applied();
    const facets = this.traits.facets(
      !filter.query &&
        !filter.lifecycle &&
        filter.preferred === undefined &&
        !filter.assemblies,
    );
    // A cursor page is not a distribution of the whole result.
    const page = this.loadedPage();
    const complete =
      page && this.totalPages() && page.items.every((item) => item.management)
        ? page.items
        : null;
    const counts = (
      matches: (row: CatalogArticle) => boolean,
      applied: boolean,
    ) => (complete && !applied ? complete.filter(matches).length : undefined);
    if (this.bomArticles.shown())
      facets.push({
        key: 'assembly',
        label: t('catalogAssemblyFilter'),
        options: [
          { value: 'true', label: t('catalogAssemblies') },
          { value: 'false', label: t('catalogParts') },
        ],
      });
    facets.push(
      {
        key: 'lifecycle',
        label: t('catalogStatus'),
        options: lifecycles
          .map((value) => ({
            value,
            label: t(lifecycleLabels[value]),
            count: counts(
              (row) => row.management?.lifecycle === value,
              !!filter.lifecycle,
            ),
          }))
          .filter((item) => item.count !== 0),
      },
      {
        key: 'preferred',
        label: t('pimPreferred'),
        options: [true, false]
          .map((value) => ({
            value: String(value),
            label: t(value ? 'classificationTrue' : 'classificationFalse'),
            count: counts(
              (row) => row.management?.preferred === value,
              filter.preferred !== undefined,
            ),
          }))
          .filter((item) => item.count !== 0),
      },
    );
    return facets.filter((facet) => facet.range || facet.options.length);
  });
  protected lifecycleTone(lifecycle: Lifecycle) {
    return lifecycle === 'active'
      ? ('success' as const)
      : lifecycle === 'blocked' || lifecycle === 'obsolete'
        ? ('error' as const)
        : lifecycle === 'phase_out'
          ? ('warning' as const)
          : ('neutral' as const);
  }
  protected readonly showStock = computed(
    () => this.api.grant()?.permissions.includes(stockDirectoryRead) ?? false,
  );
  protected readonly showOrders = computed(
    () => this.api.grant()?.permissions.includes(purchaseOrderRead) ?? false,
  );
  protected readonly format = inject(Values).format;
  protected readonly stock = signal<ReadonlyMap<string, Part<StockFigure>>>(
    new Map(),
  );
  protected readonly orders = signal<ReadonlyMap<string, Part<OrderFigure>>>(
    new Map(),
  );
  protected readonly bomView = bomView;
  private readonly bomArticles = inject(BomArticles);
  private readonly bomAccess = bomExplorerAccess(signal(null));
  private readonly assemblies = signal<
    ReadonlyMap<string, readonly ArticleRevision[]>
  >(new Map());
  /** What the mark of an assembly says; null for any other article. */
  protected assembly(sku: string): Message | null {
    const revisions = this.assemblies().get(sku);
    if (!revisions?.length) return null;
    return revisions.some(({ status }) => status === 'released')
      ? 'articleBomOpen'
      : 'articleBomOpenDraft';
  }
  protected readonly exportFrom = computed(() => {
    const request = this.request();
    return request
      ? catalogExport(
          request.filter,
          request.sort,
          this.traits.classification(),
        )
      : null;
  });
  /** Kept while the search is changed, until the company is another one. */
  private readonly assembliesOnly = linkedSignal<
    unknown,
    AssemblyFilter | null
  >({
    source: () => this.api.scopedContext(),
    computation: () => null,
  });
  protected readonly assembliesUnread = signal(false);
  private readonly closed = new AbortController();
  constructor() {
    this.destroyRef.onDestroy(() => this.closed.abort());
    effect(() => {
      const context = this.api.scopedContext();
      const allowed = this.api.canSearchArticles();
      const search = this.search();
      this.syncForm(search?.filters);
      this.response.set(null);
      this.request.set(
        allowed
          ? {
              context,
              filter: {
                query: search?.query ?? '',
                ...search?.filters,
                assemblies: untracked(this.assembliesOnly) ?? undefined,
              },
              sort: search?.sort ?? 'sku',
              limit: untracked(this.pageSize),
              cursors: [null],
            }
          : null,
      );
    });
    effect((onCleanup) => {
      const request = this.request();
      if (
        !request ||
        !this.api.canSearchArticles() ||
        request.context !== this.api.scopedContext()
      )
        return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const cursor = request.cursors.at(-1) ?? null;
      void readArticleCatalog(
        request.filter,
        cursor,
        request.sort,
        this.api.requestHeaders(),
        controller.signal,
        request.limit,
        this.traits.classification(),
      ).then((result) => {
        if (
          !controller.signal.aborted &&
          this.request() === request &&
          this.api.scopedContext() === request.context &&
          this.api.canSearchArticles() &&
          this.api.credentialStillCurrent()
        )
          this.response.set({ request, result });
      });
    });
    // Which rows are assemblies: one read for the page.
    effect((onCleanup) => {
      const skus = this.page()?.items.map((article) => article.sku) ?? [];
      this.assemblies.set(new Map());
      if (!skus.length || !this.bomArticles.shown()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const owner = untracked(() => this.bomAccess.owner(controller.signal));
      void this.bomArticles.read(owner, skus).then((found) => {
        if (found && owner.current()) this.assemblies.set(found);
      });
    });
    effect((onCleanup) => {
      const skus = this.page()?.items.map((article) => article.sku) ?? [];
      const stockAllowed = this.showStock();
      const ordersAllowed = this.showOrders();
      this.stock.set(new Map());
      this.orders.set(new Map());
      if (!skus.length || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const headers = this.api.requestHeaders();
      const context = this.api.scopedContext();
      const current = () =>
        !controller.signal.aborted &&
        context === this.api.scopedContext() &&
        this.api.credentialStillCurrent();
      if (stockAllowed) {
        this.stock.set(new Map(skus.map((sku) => [sku, { state: 'loading' }])));
        void readStock(skus, headers, controller.signal).then((result) => {
          if (current()) this.stock.set(result);
        });
      }
      if (ordersAllowed) {
        this.orders.set(
          new Map(skus.map((sku) => [sku, { state: 'loading' }])),
        );
        void pooled(
          skus,
          4,
          (sku) =>
            readOrders(sku, headers, controller.signal).catch(
              () => ({ state: 'unavailable' }) as const,
            ),
          (sku, value) => {
            if (current())
              this.orders.update((map) => new Map(map).set(sku, value));
          },
        );
      }
    });
  }

  ngOnInit() {
    if (this.search()) return;
    this.pageSearch.register(
      {
        label: 'products',
        placeholder: 'searchPlaceholderArticles',
        url: 'shared',
        available: this.api.canSearchArticles,
        query: this.query,
        filters: this.searchFilters,
        search: (text) =>
          this.applyFilters(
            selectedPimFilters(this.form) ?? {},
            catalogSearchTerm(text) ?? '',
          ),
        clear: () => this.clear(),
      },
      this.destroyRef,
    );
  }

  protected apply() {
    this.applyFilters(selectedPimFilters(this.form) ?? {});
  }

  protected count(value: number) {
    return new Intl.NumberFormat(this.prefs.locale()).format(value);
  }

  protected clear() {
    if (this.traits.category()) {
      this.traits.remove('category');
      this.keepTraits();
    }
    this.applyFilters({}, '', null);
  }

  protected range({
    key,
    min,
    max,
  }: {
    key: string;
    min: string;
    max: string;
  }) {
    if (!this.traits.range(key, min, max)) return;
    this.keepTraits();
    const current = this.applied();
    this.applyFilters(current);
  }
  protected choose({ key, value }: { key: string; value: string }) {
    const current = this.applied();
    if (key === 'assembly') {
      void this.chooseAssemblies(value === 'true');
      return;
    }
    const filters: PimFilters = { ...current };
    if (key === 'lifecycle')
      filters.lifecycle = lifecycles.find((item) => item === value);
    else if (key === 'preferred') filters.preferred = value === 'true';
    else if (!this.traits.choose(key, value)) return;
    else this.keepTraits();
    this.applyFilters(filters);
  }

  /** Manufacturing knows the assemblies, Master Data the rest. */
  private async chooseAssemblies(only: boolean) {
    const context = this.api.scopedContext();
    const owner = this.bomAccess.owner(this.closed.signal);
    const skus = await this.bomArticles.all(owner);
    if (!owner.current() || context !== this.api.scopedContext()) return;
    this.assembliesUnread.set(!skus);
    if (skus) this.applyFilters(this.applied(), undefined, { only, skus });
  }

  protected remove(key: string) {
    const filter = this.applied();
    if (key === 'assembly') {
      this.applyFilters(filter, undefined, null);
      return;
    }
    if (key === 'query') {
      this.applyFilters(filter, '');
      return;
    }
    const filters: PimFilters = { ...filter };
    if (key === 'lifecycle' || key === 'preferred') delete filters[key];
    else {
      this.traits.remove(key);
      this.keepTraits();
    }
    this.applyFilters(filters);
  }

  protected retry() {
    const request = this.request();
    if (request?.context === this.api.scopedContext())
      this.request.set({ ...request });
  }

  protected resize(size: PageSize) {
    const request = this.request();
    if (!request || request.context !== this.api.scopedContext()) return;
    this.pageSize.set(size);
    this.offset.set(0);
    if (!this.totalPages())
      this.request.set({ ...request, limit: size, cursors: [null] });
  }

  protected paginate(direction: 'next' | 'previous') {
    const request = this.request();
    if (!request || request.context !== this.api.scopedContext()) return;
    const pages = this.totalPages();
    if (pages) {
      this.offset.update((index) =>
        Math.min(
          pages - 1,
          Math.max(0, index + (direction === 'next' ? 1 : -1)),
        ),
      );
      return;
    }
    const next = this.page()?.next;
    const cursors =
      direction === 'next'
        ? next && [...request.cursors, next]
        : request.cursors.length > 1 && request.cursors.slice(0, -1);
    if (cursors) this.request.set({ ...request, cursors });
  }

  protected changeSort(value: string | null | undefined) {
    const request = this.request();
    if (!request) return;
    if (
      value !== 'sku' &&
      value !== 'name' &&
      !(value === 'relevance' && this.query())
    )
      return;
    const search = this.search();
    if (search) this.selectionChanged.emit({ ...search, sort: value });
    else
      this.request.set({
        ...request,
        sort: value,
        limit: this.pageSize(),
        cursors: [null],
      });
  }

  private syncForm(filters: PimFilters = {}) {
    const { lifecycle, preferred } = filters;
    this.form.reset({
      lifecycle: lifecycle ?? '',
      preferred: preferred === undefined ? '' : preferred ? 'yes' : 'no',
    });
  }

  private applyFilters(
    { lifecycle, preferred }: PimFilters,
    query = this.query(),
    assemblies: AssemblyFilter | null = this.assembliesOnly(),
  ) {
    const filters = { lifecycle, preferred };
    const current = this.request();
    if (
      !current ||
      current.context !== this.api.scopedContext() ||
      !this.api.credentialStillCurrent()
    )
      return;
    this.syncForm(filters);
    this.assembliesOnly.set(assemblies);
    const search = this.search();
    if (search) this.selectionChanged.emit({ ...search, filters });
    else
      this.request.set({
        ...current,
        limit: this.pageSize(),
        filter: { query, ...filters, assemblies: assemblies ?? undefined },
        cursors: [null],
      });
  }
}
