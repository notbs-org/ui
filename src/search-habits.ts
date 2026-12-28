import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import type { ModuleManifest } from './navigation';
import { bookmarkSearchTerm } from './workspace-search-state';

// Keep a rolling window so an old habit can drop out. Only fixed workspace
// entry IDs survive sign-out; never store a URL, query, record or label.
const windowSize = 24;
const areas = new Set([
  'products',
  'article-classifications',
  'partners',
  'sales-orders',
  'sales-quotations',
  'material-needs',
  'bom-explorer',
  'stock-runs',
  'purchase-orders',
  'warehouse',
  'goods-receipts',
  'kanban',
  'documents',
]);

export function searchDestinations(modules: readonly ModuleManifest[]) {
  return modules.flatMap((module) => {
    const entries = module.groups.flatMap((group) => group.entries);
    return (module.id === 'documents' ? [module] : entries)
      .filter((entry) => areas.has(entry.id))
      .map(({ id, route, label }) => ({
        id,
        route,
        label,
        area: module.label,
      }));
  });
}

/** Other words people type for a page. */
const pageWords: Readonly<Record<string, Message>> = {
  'company-setup': 'setupWords',
  'master-data-import': 'importWords',
  'stock-correction': 'stockCorrectionWords',
  'working-time': 'workingTimeWords',
  workload: 'workloadWords',
};

/** Every page of the menu the person may open, with the words that find it. */
export function menuPages(modules: readonly ModuleManifest[]) {
  return modules.flatMap((module) =>
    (module.groups.length
      ? module.groups.flatMap((group) => group.entries)
      : [module]
    ).map(({ id, route, label }) => ({
      route,
      label,
      area: module.label,
      words: pageWords[id],
    })),
  );
}

function readAreas(key: string | null): string[] {
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > 1024) return [];
    const ids: unknown = JSON.parse(raw);
    if (Array.isArray(ids) && ids.length <= windowSize)
      return ids.filter(
        (id): id is string => typeof id === 'string' && areas.has(id),
      );
  } catch {
    // The in-memory window still works with blocked browser storage.
  }
  return [];
}

function counts(keys: string[]) {
  const result = new Map<string, number>();
  for (const key of keys) result.set(key, (result.get(key) ?? 0) + 1);
  return result;
}

@Injectable({ providedIn: 'root' })
export class SearchHabits {
  private readonly api = inject(ArticleApi);
  private readonly key = computed(() => {
    const grant = this.api.grant();
    const actor = this.api.actorId();
    return grant && actor
      ? `nabs.search.areas.${grant.tenant_id}.${grant.organization_id}.${actor}`
      : null;
  });
  private readonly visits = linkedSignal({
    source: this.api.scopedContext,
    computation: () => readAreas(this.key()),
  });
  private readonly records = linkedSignal({
    source: this.api.scopedContext,
    computation: (): string[] => [],
  });
  private readonly searches = linkedSignal({
    source: this.api.scopedContext,
    computation: (): { term: string; page: Message | null }[] => [],
  });
  readonly recordCounts = computed(() => counts(this.records()));
  readonly areaCounts = computed(() => counts(this.visits()));

  visit(id: string) {
    if (areas.has(id) && this.api.credentialStillCurrent())
      this.save([id, ...this.visits()].slice(0, windowSize));
  }

  opened(key: string) {
    this.records.update((items) => [key, ...items].slice(0, windowSize));
  }

  searched(text: string, page: Message | null = null) {
    const term = bookmarkSearchTerm(text.trim());
    if (!term || term.length < 3 || !this.api.credentialStillCurrent()) return;
    this.searches.update((items) =>
      [{ term, page }, ...items].slice(0, windowSize),
    );
  }

  terms(page: Message | null) {
    const items = this.searches().filter((item) => item.page === page);
    const uses = counts(items.map(({ term }) => term.toLowerCase()));
    return items.flatMap(({ term }) => {
      const key = term.toLowerCase();
      const count = uses.get(key) ?? 0;
      uses.delete(key);
      return count >= 2 ? [{ term, count }] : [];
    });
  }

  reset() {
    this.records.set([]);
    this.searches.set([]);
    this.save([]);
  }

  private save(ids: string[]) {
    this.visits.set(ids);
    const key = this.key();
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(ids));
    } catch {
      // Storage is optional.
    }
  }
}
