import { ownerRead, type OwnerCall } from './owner-client';
import { exact, partFigure } from './part-quantity';
import { receiptId } from './purchase-receipt-api';

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function inventoryRelease(raw: unknown) {
  if (!object(raw)) return null;
  const { article_id, version_id, label } = raw;
  return receiptId(article_id) &&
    receiptId(version_id) &&
    typeof label === 'string' &&
    label.length <= 16 &&
    /^v[1-9]\d*\.(?:0|[1-9]\d*)$/.test(label)
    ? { articleId: article_id, id: version_id, label }
    : null;
}

function balance(raw: Record<string, unknown>) {
  const available = partFigure(raw['available']);
  if (!available) return null;
  const { value, unit } = available;
  if (raw['in_stock'] === null)
    return { physical: null, available: value, unit };
  const physical = partFigure(raw['in_stock']);
  return physical?.unit === unit && physical.value >= value
    ? { physical: physical.value, available: value, unit }
    : null;
}

export interface StockRelease {
  id: string;
  label: string;
  articleId: string;
  physical: number | null;
  available: number;
  /** Of both figures. */
  unit: string;
}

// Inventory's version layers belong to the warehouse pool. A bin, a different
// revision or an order's compatible quantity cannot supply this breakdown.
function releases(pool: Record<string, unknown>) {
  const total = balance(pool);
  if (!total) return null;
  const rows: StockRelease[] = [];
  const versions = pool['versions'];
  if (versions === undefined) return { total, rows };
  if (!Array.isArray(versions) || !versions.length) return null;
  const ids = new Set<string>();
  const labels = new Set<string>();
  let physical: number | null = 0;
  let available = 0;
  for (const layer of versions) {
    if (!object(layer)) return null;
    const release = inventoryRelease(layer['article_version']);
    const quantities = balance(layer);
    if (
      !release ||
      !quantities ||
      quantities.unit !== total.unit ||
      (quantities.physical === null) !== (total.physical === null) ||
      ids.has(release.id) ||
      labels.has(release.label) ||
      (rows.length && release.articleId !== rows[0].articleId)
    )
      return null;
    ids.add(release.id);
    labels.add(release.label);
    available = exact(available + quantities.available);
    physical =
      physical === null || quantities.physical === null
        ? null
        : exact(physical + quantities.physical);
    rows.push({ ...release, ...quantities });
  }
  return available === total.available && physical === total.physical
    ? { total, rows }
    : null;
}

/** The material revisions Inventory has stock of; null stands for none. */
export function readStockedRevisions(sku: string, call: OwnerCall) {
  return ownerRead(
    `/v1/inventory/article-stock/revisions?${new URLSearchParams({ sku })}`,
    call,
    (raw) => {
      if (!object(raw) || !Array.isArray(raw['revisions'])) return null;
      const stocked: (string | null)[] = [];
      for (const stock of raw['revisions']) {
        if (!object(stock) || !Array.isArray(stock['warehouses'])) return null;
        const revision = stock['product_revision'];
        if (revision !== null && typeof revision !== 'string') return null;
        if (
          stock['warehouses'].some(
            (row) => object(row) && partFigure(row['in_stock'])?.value,
          )
        )
          stocked.push(revision);
      }
      return stocked;
    },
  );
}

export function readArticleStock(
  sku: string,
  revision: string | null,
  call: OwnerCall,
) {
  const query = new URLSearchParams({ sku });
  if (revision) query.set('product_revision', revision);
  return ownerRead(`/v1/inventory/article-stock?${query}`, call, (raw) => {
    if (
      !object(raw) ||
      raw['sku'] !== sku ||
      raw['product_revision'] !== revision ||
      !Array.isArray(raw['warehouses']) ||
      !raw['warehouses'].length ||
      raw['warehouses'].length > 10
    )
      return null;
    const result = new Map<string, NonNullable<ReturnType<typeof releases>>>();
    for (const warehouse of raw['warehouses']) {
      if (!object(warehouse)) return null;
      const id = warehouse['warehouse_id'];
      const pool = releases(warehouse);
      if (!receiptId(id) || result.has(id) || !pool) return null;
      result.set(id, pool);
    }
    return result;
  });
}
