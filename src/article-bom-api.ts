import { pooled } from './article-insights-api';
import { readBomArticle } from './bom-authoring-api';
import { readWhereUsed, type GrossNode } from './bom-analysis-api';
import type { BomOwner, BomReference } from './bom-explorer-api';
import type { PartQuantity } from './part-quantity';
import { drawingKind } from './document-types';
import { documentGrants, listDocuments } from './documents-api';
import {
  netStatus,
  type MaterialNeeds,
  type NetStatus,
} from './material-needs-api';

// Per-position facts for the BOM tree on the article page, each from its own
// owner and only with its own grant. A fact that cannot be read stays absent:
// the tree never shows a guessed status.

export interface PositionFacts {
  articleId?: string;
  drawing?: boolean;
  status?: NetStatus;
}

export function uniqueSkus(nodes: readonly GrossNode[]): string[] {
  const skus = new Set<string>();
  const walk = (list: readonly GrossNode[]) => {
    for (const node of list) {
      skus.add(node.sku);
      walk(node.children);
    }
  };
  walk(nodes);
  return [...skus];
}

/** The facts with the net status of each article: what this build still
 * needs, not what its parts would need if nothing were built yet. */
export function withNetStatus(
  facts: ReadonlyMap<string, PositionFacts>,
  tree: readonly GrossNode[],
  needs: MaterialNeeds | null,
): ReadonlyMap<string, PositionFacts> {
  if (!needs) return facts;
  return new Map(
    uniqueSkus(tree).map((sku) => [
      sku,
      { ...facts.get(sku), status: netStatus(needs, sku) },
    ]),
  );
}

export interface FactsAccess {
  owner: BomOwner;
  permissions: readonly string[];
}

export async function readPositionFacts(
  access: FactsAccess,
  tree: readonly GrossNode[],
  update: (sku: string, facts: PositionFacts) => void,
) {
  const { owner, permissions } = access;
  const has = (grant: string) => permissions.includes(grant);
  const skus = uniqueSkus(tree);
  const ids = new Map<string, string>();
  const tasks: Promise<unknown>[] = [];

  // Article IDs link each position to its article and its drawing.
  const articles = has('master-data.article.read')
    ? pooled(
        skus,
        4,
        (sku) => readBomArticle(owner, sku),
        (sku, result) => {
          if (!owner.current() || !('value' in result)) return;
          ids.set(sku, result.value.id.toLowerCase());
          update(sku, { articleId: result.value.id });
        },
      )
    : Promise.resolve();
  tasks.push(articles);

  if (has(documentGrants.read) && has(documentGrants.directory))
    tasks.push(
      (async () => {
        const drawn = new Set<string>();
        let cursor: string | undefined;
        for (let page = 0; page < 4; page++) {
          const result = await listDocuments(
            { category: drawingKind },
            owner.headers,
            owner.signal,
            cursor,
          );
          if (!result.ok) return;
          for (const document of result.value.items)
            for (const reference of document.references)
              if (reference.kind === 'article') drawn.add(reference.id);
          if (!result.value.nextCursor) break;
          cursor = result.value.nextCursor;
        }
        await articles;
        if (!owner.current()) return;
        for (const [sku, id] of ids)
          if (drawn.has(id)) update(sku, { drawing: true });
      })(),
    );

  await Promise.allSettled(tasks);
}

export interface UsedIn {
  parents: BomReference[];
  /** How much each parent takes. */
  used: Map<string, PartQuantity>;
  complete: boolean;
}

// The assemblies that use this article directly, up to a few pages.
export async function readUsedIn(
  owner: BomOwner,
  sku: string,
): Promise<UsedIn | null> {
  const parents = new Map<string, BomReference>();
  const used = new Map<string, PartQuantity>();
  let after: string | null = null;
  for (let page = 0; page < 5; page++) {
    const result = await readWhereUsed(owner, { sku }, 'direct', '', after);
    if (!('value' in result)) return null;
    for (const row of result.value.items)
      if (row.kind === 'direct' && !parents.has(row.parent.sku)) {
        parents.set(row.parent.sku, row.parent);
        used.set(row.parent.sku, row.used);
      }
    if (!result.value.next)
      return { parents: [...parents.values()], used, complete: true };
    after = result.value.next;
  }
  return { parents: [...parents.values()], used, complete: false };
}
