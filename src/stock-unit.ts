import { signal } from '@angular/core';
import { readVersions } from './article-versions-api';
import { findArticleBySku } from './supplier-catalog-api';

/** What an article is counted in: EA for pieces, else M, KG and the like.
 * Unreadable counts as pieces: the owner refuses another unit and names the
 * right one. */
export async function readStockUnit(
  articleId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<string> {
  const read = await readVersions(articleId, headers, signal);
  return read.kind === 'ok' ? read.value.unit : 'EA';
}

/** The unit behind an article number that is being typed, read once each. */
export class TypedStockUnit {
  readonly unit = signal('EA');
  private last: { sku: string; unit: Promise<string> } | null = null;

  async read(
    sku: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<string> {
    if (this.last?.sku !== sku)
      this.last = { sku, unit: readStockUnitBySku(sku, headers, signal) };
    const { last } = this;
    const unit = await last.unit;
    if (this.last === last) this.unit.set(unit);
    return unit;
  }
}

export async function readStockUnitBySku(
  sku: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<string> {
  const found = await findArticleBySku(sku, headers, signal);
  return found.kind === 'found'
    ? readStockUnit(found.article.id, headers, signal)
    : 'EA';
}
