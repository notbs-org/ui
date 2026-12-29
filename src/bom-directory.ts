import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmButton } from '@spartan-ng/helm/button';
import { DateField } from './date-field';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { bomExplorerAccess } from './bom-explorer-access';
import { BomDraftCreate } from './bom-draft-create';
import {
  bomExplorerRoute,
  readBomDirectory,
  type BomCursor,
  type BomFilters,
  type BomPage,
  type BomResult,
} from './bom-explorer-api';
import { pinName, validSku } from './bom-pin';
import { FilterBar, type ActiveFilter } from './filter-bar';
import { PageSearch } from './page-search';
import { Term } from './master-data-glossary';
import { Preferences } from './preferences';
import { recordLinkScope } from './record-links';
import {
  RecordList,
  RecordCell,
  RecordHeading,
  type RecordColumn,
} from './record-list';
import { PageStepper, type PageSize } from './page-stepper';
import { TagChips } from './record-tags';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { Values } from './values';
import { newestFirst } from './version-order';

const statuses = ['released', 'draft', 'all'] as const;

@Component({
  imports: [
    HlmLabel,
    HlmButton,
    DateField,
    LucideChevronRight,
    HlmCollapsibleImports,
    HlmNativeSelectImports,
    ActionIcon,
    Term,
    BomDraftCreate,
    Feedback,
    FilterBar,
    ListPanel,
    PageHeading,
    StatusLabel,
    RecordList,
    RecordCell,
    RecordHeading,
    TagChips,
    PageStepper,
    RouterLink,
    ReactiveFormsModule,
  ],
  templateUrl: './bom-directory.html',
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    :host > [data-slot='collapsible'] {
      margin-block-end: var(--section-gap);
    }
  `,
})
export class BomDirectory {
  protected readonly format = inject(Values).format;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  protected readonly base = bomExplorerRoute;
  protected readonly pageSize = signal<PageSize>(10);
  protected readonly rowKey = (row: BomPage['items'][number]) => row.identifier;
  protected readonly columns = computed(
    (): RecordColumn<BomPage['items'][number]>[] => {
      const t = this.t();
      return [
        {
          key: 'revision',
          label: t('bomRevision'),
          header: true,
          summary: 'reference',
          value: (row) => row.sku,
          version: (row) => row.revision,
          sort: (row) => pinName(t, row),
          link: (row) => ({
            route: [this.base, row.sku, row.revision],
            queryParams: this.access.scopeQuery(),
          }),
        },
        {
          key: 'name',
          label: t('name'),
          summary: 'title',
          value: (row) => row.name,
        },
        {
          key: 'status',
          label: t('bomStatusFilter'),
          summary: 'status',
          sort: (row) => row.status,
        },
        {
          key: 'usage',
          label: t('bomUsage'),
          value: (row) =>
            t(row.usage === 'top_level' ? 'bomTopLevel' : 'bomSubassembly'),
        },
        {
          key: 'effectivity',
          label: t('bomEffectiveOn'),
          sort: (row) => row.valid_from,
        },
        {
          key: 'tags',
          label: t('tags'),
          sort: (row) => row.tags?.join(' '),
        },
      ];
    },
  );
  protected readonly facets = computed(() => {
    const t = this.t();
    return [
      ...(this.access.canDraft()
        ? [
            {
              key: 'status',
              label: t('bomStatusFilter'),
              options: [
                { value: 'released', label: t('bomReleasedStatus') },
                { value: 'draft', label: t('bomDraftStatus') },
                { value: 'all', label: t('bomAllStatuses') },
              ],
            },
          ]
        : []),
      {
        key: 'sort',
        label: t('bomOrderBy'),
        options: [
          { value: 'sku', label: t('sku') },
          { value: 'name', label: t('name') },
        ],
      },
    ];
  });
  protected choose({ key, value }: { key: string; value: string }) {
    if (
      key === 'status' &&
      this.access.canDraft() &&
      (value === 'draft' || value === 'all' || value === 'released')
    ) {
      this.status.setValue(value);
      this.apply();
    } else if (key === 'sort' && (value === 'sku' || value === 'name')) {
      this.sort.setValue(value);
      this.criteria.update((current) => ({ ...current, sort: value }));
    }
  }
  private readonly params = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly scope = computed(() => {
    const params = this.params();
    const scope = recordLinkScope(params);
    const q = params.getAll('q');
    const sku = params.getAll('sku');
    const status = params.getAll('status');
    return params.keys.some(
      (key) => !['tenant', 'organization', 'q', 'sku', 'status'].includes(key),
    ) ||
      q.length + sku.length > 1 ||
      (q.length > 0 && !/^[^\p{Cc}]{1,64}$/u.test(q[0])) ||
      (sku.length > 0 && !validSku(sku[0])) ||
      status.length > 1 ||
      (status.length > 0 && !statuses.some((value) => value === status[0]))
      ? 'invalid'
      : scope;
  });
  protected readonly access = bomExplorerAccess(this.scope);
  protected readonly exactSku = computed(() => this.params().get('sku'));
  protected readonly query = new FormControl('', { nonNullable: true });
  private readonly searchFilters =
    viewChild<TemplateRef<unknown>>('searchFilters');
  // The status is part of the address: a reload, a bookmark and the way back
  // from a BOM show the same list. Without it every revision shows.
  protected readonly status = new FormControl<BomFilters['status']>('all', {
    nonNullable: true,
  });
  private readonly linkedStatus = computed(
    () =>
      statuses.find((value) => value === this.params().get('status')) ?? 'all',
  );
  protected readonly sort = new FormControl<BomFilters['sort']>('sku', {
    nonNullable: true,
  });
  protected readonly asOf = new FormControl('', { nonNullable: true });
  private readonly criteria = linkedSignal({
    source: () => ({ context: this.access.context(), params: this.params() }),
    computation: ({ params }): BomFilters => ({
      status: untracked(() =>
        this.access.canDraft() ? this.linkedStatus() : 'released',
      ),
      sort: untracked(() => this.sort.value),
      asOf: untracked(() => this.asOf.value),
      q: params.get('q') ?? undefined,
      sku: params.get('sku') ?? undefined,
    }),
  });
  protected readonly activeFilters = computed(() => {
    const { status, asOf, q, sort } = this.criteria();
    const t = this.t();
    const filters: ActiveFilter[] = [];
    if (q) filters.push({ key: 'q', label: `“${q}”` });
    if (sort === 'name')
      filters.push({ key: 'sort', label: `${t('bomOrderBy')}: ${t('name')}` });
    if (this.access.canDraft() && status !== 'all')
      filters.push({
        key: 'status',
        label: `${t('bomStatusFilter')}: ${t(status === 'draft' ? 'bomDraftStatus' : 'bomReleasedStatus')}`,
      });
    if (asOf)
      filters.push({ key: 'asOf', label: `${t('bomEffectiveOn')}: ${asOf}` });
    return filters;
  });
  protected readonly cursors = linkedSignal({
    source: () => [this.criteria(), this.pageSize()],
    computation: (): (BomCursor | null)[] => [null],
  });
  protected readonly result = signal<BomResult<BomPage> | null>(null);
  protected readonly page = computed(() => {
    const result = this.result();
    return result && 'value' in result
      ? { ...result.value, items: newestFirst(result.value.items) }
      : null;
  });
  /** One row per article: its newest released version, else its draft. All
   * versions show once one article is chosen. */
  protected readonly rows = computed(() => {
    const items = this.page()?.items;
    if (!items || this.exactSku()) return items ?? null;
    return items.filter(
      (row) =>
        row ===
        (items.find((o) => o.sku === row.sku && o.status === 'released') ??
          items.find((o) => o.sku === row.sku)),
    );
  });
  protected others(row: BomPage['items'][number]) {
    return this.exactSku()
      ? []
      : (this.page()?.items ?? []).filter(
          (item) => item.sku === row.sku && item !== row,
        );
  }
  /** A newer released version of the article is listed above it. */
  protected older({ sku, revision, status }: BomPage['items'][number]) {
    const newest = this.page()?.items.find(
      (row) => row.sku === sku && row.status === 'released',
    );
    return status === 'released' && newest?.revision !== revision;
  }
  protected readonly notice = computed(() => {
    const error = this.access.error();
    if (error) return error;
    const result = this.result();
    if (!result) return 'busy';
    return 'message' in result
      ? result.message
      : result.value.items.length
        ? null
        : 'bomNoRevisions';
  });
  private readonly refresh = signal(0);
  /** A typed search with one article as its answer opens that article. */
  private opensHit = false;

  constructor() {
    effect(() => {
      this.access.context();
      untracked(() => {
        this.sort.reset();
        this.asOf.reset();
      });
    });
    effect(() => {
      const q = this.params().get('q') ?? '';
      const status = this.linkedStatus();
      untracked(() => {
        this.query.reset(q);
        this.status.reset(status);
      });
    });
    inject(PageSearch).register({
      label: 'bomExplorer',
      placeholder: 'searchPlaceholderBoms',
      url: 'page',
      available: computed(() => !!this.access.context()),
      query: computed(() => this.criteria().q ?? ''),
      filters: this.searchFilters,
      search: (text) => {
        this.query.setValue(text.slice(0, 64));
        this.opensHit = !!text;
        this.apply();
      },
      clear: () => this.clearFilters(),
    });
    effect((onCleanup) => {
      const filters = this.criteria();
      const cursor = this.cursors().at(-1) ?? null;
      this.refresh();
      this.result.set(null);
      if (!this.access.context()) return;
      const active = new AbortController();
      onCleanup(() => active.abort());
      const owner = this.access.owner(active.signal);
      if (!owner.current()) return;
      void readBomDirectory(owner, filters, cursor, this.pageSize()).then(
        (result) => {
          if (!owner.current()) return;
          this.result.set(result);
          const rows = this.opensHit ? this.rows() : null;
          this.opensHit = false;
          if (rows?.length === 1 && filters.q && !this.page()?.next_after)
            void this.router.navigate(
              [this.base, rows[0].sku, rows[0].revision],
              { queryParams: this.access.scopeQuery() },
            );
        },
      );
    });
  }

  protected apply() {
    const term = this.query.value.trim();
    this.criteria.update((value) => ({
      ...value,
      sort: this.sort.value,
      asOf: this.asOf.value,
    }));
    const status = this.status.value;
    // The keyword and status stay in the link so the result can be bookmarked
    // and reopened.
    const searched = term !== (this.params().get('q') ?? '');
    if (searched || status !== this.linkedStatus())
      void this.router.navigate([this.base], {
        queryParams: {
          ...this.access.scopeQuery(),
          q: term || undefined,
          status: status === 'all' ? undefined : status,
        },
        replaceUrl: !searched,
      });
  }

  protected clearFilters() {
    this.query.reset();
    this.status.reset('all');
    this.sort.reset();
    this.asOf.reset();
    this.apply();
  }

  protected removeFilter(key: string) {
    if (key === 'q') {
      this.query.reset();
      this.apply();
    } else if (key === 'sort') {
      this.choose({ key, value: 'sku' });
    } else if (key === 'status') {
      this.choose({ key, value: 'all' });
    } else if (key === 'asOf') {
      this.asOf.reset();
      this.criteria.update((value) => ({ ...value, asOf: this.asOf.value }));
    }
  }

  protected move(cursor: BomCursor | null) {
    this.cursors.update((pages) =>
      cursor ? [...pages, cursor] : pages.slice(0, -1),
    );
  }

  protected retry() {
    this.refresh.update((count) => count + 1);
  }
}
