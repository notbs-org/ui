import { computed, inject, Injectable } from '@angular/core';
import { ArticleApi } from './article-api';
import { AssemblySetting } from './assembly-setting';
import {
  bomItems,
  bomRequest,
  object,
  type BomOwner,
} from './bom-explorer-api';
import { validRevision, validSku } from './bom-pin';

/** One BOM revision of an article; drafts only for people who may read them. */
export interface ArticleRevision {
  revision: string;
  status: 'released' | 'draft';
  effective: boolean;
}

/** The view of an article that shows its bill of materials, and the fragment
 * that names one revision there. */
export const bomView = 'bom';
export const bomFragment = (revision?: string) =>
  revision ? `${bomView}/${revision}` : bomView;
export const fragmentRevision = (fragment: string | null) => {
  const revision = fragment?.startsWith(`${bomView}/`)
    ? fragment.slice(bomView.length + 1)
    : null;
  return validRevision(revision) ? revision : null;
};

function articleRevision(value: unknown): ArticleRevision | null {
  const row = object(value);
  if (!row) return null;
  const { revision, status, effective } = row;
  return validRevision(revision) &&
    (status === 'released' || status === 'draft') &&
    typeof effective === 'boolean'
    ? { revision, status, effective }
    : null;
}

/** Which articles have a bill of materials: one read per page of a list
 * (manufacturing 1.16). A trading company never asks. */
@Injectable({ providedIn: 'root' })
export class BomArticles {
  private readonly api = inject(ArticleApi);
  private readonly assembly = inject(AssemblySetting);
  readonly shown = computed(
    () => this.api.canPlan() && !this.assembly.tradesOnly(),
  );

  /** Every assembly there is; null when they cannot all be read. */
  async all(owner: BomOwner): Promise<readonly string[] | null> {
    const result = await bomRequest(
      owner,
      '/v1/manufacturing/assembly-skus',
      (value) => {
        const row = object(value);
        return row?.['truncated'] === false
          ? bomItems(row['skus'], 5000, (sku) => (validSku(sku) ? sku : null))
          : null;
      },
    );
    return 'value' in result ? result.value : null;
  }

  /** The revisions per SKU, the one to show first; null when unreadable. */
  async read(
    owner: BomOwner,
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, ArticleRevision[]> | null> {
    const wanted = skus.filter(validSku);
    if (!wanted.length) return new Map();
    const query = new URLSearchParams({ skus: wanted.join(',') });
    const result = await bomRequest(
      owner,
      `/v1/manufacturing/bom-articles?${query}`,
      (value) =>
        bomItems(object(value)?.['items'], 100, (item) => {
          const row = object(item);
          const revisions = bomItems(row?.['revisions'], 1000, articleRevision);
          return row && validSku(row['sku']) && revisions?.length
            ? ([row['sku'], revisions] as const)
            : null;
        }),
    );
    return 'value' in result ? new Map(result.value) : null;
  }
}
