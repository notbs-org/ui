import { computed, effect, inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map, Subject } from 'rxjs';
import { ArticleApi } from './article-api';
import {
  classificationRoute,
  createClassRoute,
} from './article-classification-api';
import { bomExplorerRoute } from './bom-explorer-api';
import { BrowserIdentity } from './browser-identity';
import { kanbanGrants, kanbanRoute } from './kanban-api';
import { manualDraftRoute, manualDraftWrite } from './manual-purchase-api';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { SHELL_REGISTRATION } from './navigation';
import { partnersRoute } from './partner-api';
import { salesOrdersRoute } from './sales-api';
import { partnerCatalogQuery, recordScopeQuery } from './record-links';
import type { WorkspaceGoal } from './workspace-goal';
import { quotationGrants, salesQuotationsRoute } from './sales-quotation-api';
import { documentGrants, documentsRoute } from './documents-api';
import { warehouseGrants, warehouseRoute } from './warehouse-api';
import {
  bookmarkSearchTerm,
  extendedSearchRoute,
} from './workspace-search-state';

export const articleSearchRoute = '/search';
const destinations = {
  article: { module: 'master-data', route: articleSearchRoute },
  'article-classes': { module: 'master-data', route: classificationRoute },
  'compose-class': { module: 'master-data', route: createClassRoute },
  'classified-articles': { module: 'master-data', route: classificationRoute },
  partners: { module: 'master-data', route: partnersRoute },
  'sales-orders': { module: 'sales', route: salesOrdersRoute },
  'purchase-orders': { module: 'procurement', route: purchaseDirectoryRoute },
  'sales-quotations': { module: 'sales', route: salesQuotationsRoute },
  purchase: { module: 'procurement', route: manualDraftRoute },
  'bom-explorer': { module: 'manufacturing', route: bomExplorerRoute },
  documents: { module: 'documents', route: documentsRoute },
  kanban: { module: 'inventory', route: kanbanRoute },
  warehouses: { module: 'inventory', route: warehouseRoute },
} as const;

class LocalSearch {
  constructor(
    readonly query: string,
    readonly scope: ReturnType<ArticleApi['scopedContext']>,
  ) {}
}

@Injectable({ providedIn: 'root' })
export class WorkspaceGoalNavigation {
  private readonly access = inject(SHELL_REGISTRATION).access;
  private readonly api = inject(ArticleApi);
  private readonly identity = inject(BrowserIdentity);
  private readonly router = inject(Router);
  private readonly articleQueryEdits = new Subject<void>();
  readonly articleQueryEdited = this.articleQueryEdits.asObservable();
  private pending?: {
    marker: symbol;
    goal: WorkspaceGoal;
    scope: ReturnType<ArticleApi['scopedContext']>;
  };

  readonly onArticleNameSearch = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(
        () =>
          this.router.routerState.snapshot.root.firstChild?.firstChild?.data[
            'exactName'
          ] === true,
      ),
    ),
    { initialValue: false },
  );

  readonly canOpenSearch = computed(
    () => this.hasDestination('article') || this.hasDestination('partners'),
  );

  searchParams(query: string) {
    const bookmark = bookmarkSearchTerm(query);
    return {
      ...recordScopeQuery(this.api.grant()),
      ...(bookmark ? { q: bookmark } : {}),
    };
  }

  searchInfo(query: string) {
    return bookmarkSearchTerm(query)
      ? undefined
      : new LocalSearch(query, this.api.scopedContext());
  }

  localSearch() {
    const info = this.router.currentNavigation()?.extras.info;
    return info instanceof LocalSearch &&
      info.scope === this.api.scopedContext()
      ? info
      : null;
  }

  openSearch(query: string) {
    return this.router.navigate([extendedSearchRoute], {
      queryParams: this.searchParams(query),
      info: this.searchInfo(query),
      onSameUrlNavigation: 'reload',
    });
  }

  readonly incoming = this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map(() => {
      const pending = this.pending;
      if (
        !pending ||
        pending.marker !== this.router.currentNavigation()?.extras.info
      )
        return;
      this.pending = undefined;
      if (
        pending.scope === this.api.scopedContext() &&
        this.allowsGoal(pending.goal.kind)
      )
        return pending.goal;
      return;
    }),
  );

  constructor() {
    effect(() => {
      const scope = this.api.scopedContext();
      const fresh = this.api.freshCredential();
      if (!fresh || (this.pending && this.pending.scope !== scope))
        this.pending = undefined;
    });
  }

  hasDestination(kind: WorkspaceGoal['kind']): boolean {
    const { module } = destinations[kind];
    if (
      !this.access.installed.has(module) ||
      !this.access.enabled.has(module) ||
      !this.api.freshCredential() ||
      !this.api.credentialStillCurrent()
    )
      return false;
    if (kind === 'partners') return this.api.canReadPartners();
    if (kind === 'sales-orders') return this.api.canReadSales();
    if (kind === 'purchase-orders') return this.api.canReadPurchaseOrders();
    if (kind === 'sales-quotations')
      return (
        this.api.grant()?.permissions.includes(quotationGrants.read) ?? false
      );
    if (kind === 'kanban')
      return this.api.grant()?.permissions.includes(kanbanGrants.read) ?? false;
    if (kind === 'article-classes') return this.api.canReadClassification();
    if (kind === 'compose-class') return this.api.canDefineClassification();
    if (kind === 'classified-articles')
      return this.api.canReadClassification() && this.api.canSearchArticles();
    if (kind === 'bom-explorer') return this.api.canPlan();
    if (kind === 'documents') {
      const permissions = this.api.grant()?.permissions ?? [];
      return (
        permissions.includes(documentGrants.read) &&
        permissions.includes(documentGrants.directory)
      );
    }
    if (kind === 'warehouses')
      return (
        this.api.grant()?.permissions.includes(warehouseGrants.layout) ?? false
      );
    const permission =
      kind === 'article' ? 'master-data.article.read' : manualDraftWrite;
    return this.api.grant()?.permissions.includes(permission) ?? false;
  }

  allowsGoal(kind: WorkspaceGoal['kind']): boolean {
    return (
      this.hasDestination(kind) &&
      (kind !== 'purchase' || this.hasDestination('article'))
    );
  }

  editArticleQuery() {
    this.articleQueryEdits.next();
  }

  async open(goal: WorkspaceGoal): Promise<boolean> {
    if (!this.allowsGoal(goal.kind)) return false;
    if (goal.kind === 'bom-explorer')
      return this.router.navigate([bomExplorerRoute], {
        queryParams: { ...recordScopeQuery(this.api.grant()), q: goal.query },
      });
    if (goal.kind === 'documents')
      return this.router.navigate([documentsRoute], {
        queryParams: { ...recordScopeQuery(this.api.grant()), q: goal.query },
      });
    // The directory opens an exact number directly; its links carry only scope.
    if (goal.kind === 'purchase-orders')
      return this.router.navigate(
        goal.number
          ? [purchaseDirectoryRoute, goal.number]
          : [purchaseDirectoryRoute],
        { queryParams: recordScopeQuery(this.api.grant()) },
      );
    // Sales lists quotations by ID only: the page filters what it loaded.
    if (goal.kind === 'sales-quotations')
      return this.router.navigate([salesQuotationsRoute], {
        queryParams: { ...recordScopeQuery(this.api.grant()), q: goal.number },
      });
    if (goal.kind === 'compose-class')
      return this.router.navigate([createClassRoute], {
        queryParams: recordScopeQuery(this.api.grant()),
      });
    if (goal.kind === 'kanban')
      return this.router.navigate([kanbanRoute], {
        queryParams: recordScopeQuery(this.api.grant()),
      });
    if (goal.kind === 'warehouses')
      return this.router.navigate([warehouseRoute], {
        queryParams: {
          ...recordScopeQuery(this.api.grant()),
          prefix: goal.prefix,
        },
      });
    // History and route URLs receive no payload. Only this navigation can
    // consume the in-memory handoff; classic links and reloads have no marker.
    const marker = Symbol();
    this.pending = { marker, goal, scope: this.api.scopedContext() };
    try {
      if (goal.kind === 'partners')
        return await this.router.navigate([partnersRoute], {
          queryParams: partnerCatalogQuery(this.api.grant(), goal.role || null),
          info: marker,
          onSameUrlNavigation: 'reload',
        });
      const route =
        goal.kind === 'article' &&
        goal.filter.kind === 'name' &&
        this.onArticleNameSearch()
          ? this.router.url
          : destinations[goal.kind].route;
      return await this.router.navigateByUrl(route, {
        info: marker,
        onSameUrlNavigation: 'reload',
      });
    } finally {
      if (this.pending?.marker === marker) this.pending = undefined;
    }
  }
}
