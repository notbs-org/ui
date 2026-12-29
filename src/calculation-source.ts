import type { ArticleApi } from './article-api';
import type { CostInput } from './calculation-api';
import { bomReadGrant, readBomDirectory } from './bom-explorer-api';
import { findSellableArticle } from './sales-quotation-api';
import { newestVersionFirst } from './version-order';

/** The bills of materials an article could be costed from, the newest
 * released one first and a draft last; null when that could not be read. */
export async function costVersions(
  api: ArticleApi,
  sku: string,
  signal: AbortSignal,
) {
  if (!api.grant()?.permissions.includes(bomReadGrant)) return [];
  const found = await readBomDirectory(
    {
      headers: api.requestHeaders(),
      signal,
      current: () => !signal.aborted,
    },
    { sku, status: 'all', asOf: '', sort: 'sku' },
    null,
    50,
  );
  if (signal.aborted || !('value' in found)) return null;
  return found.value.items
    .filter((item) => item.sku === sku)
    .map(({ revision, status }) => ({ revision, draft: status === 'draft' }))
    .sort(
      (a, b) =>
        Number(a.draft) - Number(b.draft) ||
        newestVersionFirst(a.revision, b.revision),
    );
}

/** The first cost line of a package sold as an article: what it costs by its
 * bill of materials or purchase price, or the hours of a service. */
export async function firstCost(
  api: ArticleApi,
  sku: string,
  pieces: number,
  signal: AbortSignal,
): Promise<CostInput> {
  const [article, versions] = await Promise.all([
    findSellableArticle(sku, api.requestHeaders(), signal),
    costVersions(api, sku, signal),
  ]);
  const line = { id: crypto.randomUUID(), sku };
  // Nobody knows the hours yet: the line stays as a reminder.
  if (article.kind === 'found' && article.article.service)
    return { ...line, kind: 'labour' };
  const revision = versions?.[0]?.revision;
  return {
    ...line,
    kind: 'material',
    quantity: { value: String(pieces), unit: 'EA' },
    ...(revision ? { bom_revision: revision } : {}),
  };
}
