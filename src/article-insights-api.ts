import { ownerRead, type OwnerRead } from './owner-client';
import { purchaseOrderRead } from './article-api';
import { exact, isMeasure, isUnit } from './part-quantity';
import { readBoundedJson } from './bounded-json';
import {
  listOrderPurchaseOrders,
  type OrderPurchaseOrder,
} from './order-purchasing-api';

// Per-article business context for the catalog: stock from Inventory and
// issued purchase orders from Procurement. Each part is read only with its
// own grant; unknown stays unknown, a confirmed zero shows as zero.

export const stockDirectoryRead = 'inventory.warehouse-stock.directory.read';
export { purchaseOrderRead };

export type Part<T> =
  | { state: 'loading' | 'denied' | 'unavailable' | 'restricted' }
  | { state: 'known'; value: T };

export interface StockFigure {
  available: number;
  physical: number | null;
  /** What the article is counted in. */
  unit: string;
  warehouses: number;
}

export interface OrderFigure {
  /** Still on its way in `unit`, and the open purchase orders it is on. */
  pieces: number;
  unit: string;
  orders: number;
  more: boolean;
  /** Whether it was ever ordered: then its purchase orders can be opened. */
  ordered: boolean;
  lastPrice: {
    amount: string;
    per: string;
    unit: string;
    currency: string;
    number: string | null;
  } | null;
}

const PAGE = 50;
const MAX_STOCK_PAGES = 4;

function commonPrefix(values: readonly string[]) {
  if (!values.length) return '';
  let prefix = values[0];
  for (const value of values)
    while (!value.startsWith(prefix)) prefix = prefix.slice(0, -1);
  return prefix;
}

const count = (value: unknown, unit: string): number | null =>
  isMeasure(value, unit) ? Number(value) : null;

async function stockPage(
  query: URLSearchParams,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const response = await fetch(`/v1/inventory/stock?${query}`, {
    headers,
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    cache: 'no-store',
    redirect: 'error',
  });
  if (response.status === 401 || response.status === 403) return 'denied';
  if (response.status !== 200) {
    await response.body?.cancel();
    return 'unavailable';
  }
  const body = (await readBoundedJson(response)) as {
    rows?: unknown;
    next_after?: unknown;
  } | null;
  if (!body || !Array.isArray(body.rows)) return 'unavailable';
  return {
    rows: body.rows as Record<string, unknown>[],
    next: typeof body.next_after === 'string' ? body.next_after : null,
  };
}

// Reads the stock directory by the shared SKU prefix of the visible rows.
export async function readStock(
  skus: readonly string[],
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<Map<string, Part<StockFigure>>> {
  const result = new Map<string, Part<StockFigure>>();
  const wanted = new Set(skus);
  const totals = new Map<string, StockFigure & { ids: Set<string> }>();
  const prefix = commonPrefix([...wanted]);
  const fail = (state: 'denied' | 'unavailable') => {
    for (const sku of wanted) result.set(sku, { state });
    return result;
  };
  let after: string | null = null;
  let last = '';
  let complete = false;
  try {
    for (let page = 0; page < MAX_STOCK_PAGES; page++) {
      const query = new URLSearchParams({ limit: String(PAGE) });
      if (prefix) query.set('sku_prefix', prefix);
      if (after) query.set('after', after);
      const read = await stockPage(query, headers, signal);
      if (read === 'denied' || read === 'unavailable') return fail(read);
      for (const row of read.rows) {
        const sku = typeof row['sku'] === 'string' ? row['sku'] : '';
        last = sku;
        if (!wanted.has(sku)) continue;
        const unit = row['unit'];
        if (!isUnit(unit)) return fail('unavailable');
        const available = count(row['available'], unit);
        if (available === null) return fail('unavailable');
        const physical = count(row['physical'], unit);
        const entry = totals.get(sku) ?? {
          available: 0,
          physical: 0,
          unit,
          warehouses: 0,
          ids: new Set<string>(),
        };
        entry.available = exact(entry.available + available);
        entry.physical =
          entry.physical === null || physical === null
            ? null
            : exact(entry.physical + physical);
        entry.ids.add(String(row['warehouse_id']));
        entry.warehouses = entry.ids.size;
        totals.set(sku, entry);
      }
      after = read.next;
      if (!after) {
        complete = true;
        break;
      }
    }
  } catch {
    return fail('unavailable');
  }
  // Rows come in SKU order; anything after the last row read is not covered.
  for (const sku of wanted) {
    const entry = totals.get(sku);
    if (!complete && sku >= last) result.set(sku, { state: 'unavailable' });
    else
      result.set(sku, {
        state: 'known',
        value: entry
          ? {
              available: entry.available,
              physical: entry.physical,
              unit: entry.unit,
              warehouses: entry.warehouses,
            }
          : { available: 0, physical: 0, unit: 'EA', warehouses: 0 },
      });
  }
  return result;
}

/** How much of `sku` an order still brings: nothing on a cancelled or fully
 * received one, else what has not arrived yet. */
export function stillToCome(order: OrderPurchaseOrder, sku: string) {
  if (order.state !== 'issued' && order.state !== 'partly_received') return 0;
  return order.lines
    .filter((line) => line.sku === sku)
    .reduce(
      (sum, line) =>
        exact(
          sum + Math.max(0, Number(line.quantity) - Number(line.received ?? 0)),
        ),
      0,
    );
}

/** How long the article really took to arrive, in days. */
export interface DeliveryTimes {
  usual: number;
  shortest: number;
  longest: number;
}

export function readDeliveryTimes(
  sku: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<DeliveryTimes | 'none'>> {
  return ownerRead(
    `/v1/procurement/delivery-times?${new URLSearchParams({ sku })}`,
    { headers, signal },
    (value) => {
      const times = value as Record<string, unknown> | null;
      const [usual, shortest, longest] = [
        times?.['usual_days'],
        times?.['shortest_days'],
        times?.['longest_days'],
      ];
      if (usual === null) return 'none';
      return typeof usual === 'number' &&
        typeof shortest === 'number' &&
        typeof longest === 'number'
        ? { usual, shortest, longest }
        : null;
    },
  );
}

export async function readOrders(
  sku: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<Part<OrderFigure>> {
  const list = (state?: 'issued' | 'partly_received') =>
    listOrderPurchaseOrders(
      { sku, limit: state ? 50 : 25, state },
      headers,
      signal,
    );
  const latest = await list();
  if (latest.kind === 'denied') return { state: 'denied' };
  if (latest.kind !== 'ok') return { state: 'unavailable' };
  let { items, next } = latest.value;
  if (next !== null) {
    // An open order can be older than the latest page: read the open ones.
    const open = await Promise.all([list('issued'), list('partly_received')]);
    items = [];
    next = null;
    for (const read of open) {
      if (read.kind !== 'ok') return { state: 'unavailable' };
      items.push(...read.value.items);
      next ??= read.value.next;
    }
  }
  const open = items.filter((order) => stillToCome(order, sku) > 0);
  const issued = latest.value.items.filter((order) => order.issuedAt);
  let lastPrice: OrderFigure['lastPrice'] = null;
  let last = '';
  for (const order of issued)
    for (const line of order.lines)
      if (
        line.sku === sku &&
        line.unitPrice !== null &&
        order.issuedAt &&
        order.issuedAt > last
      ) {
        last = order.issuedAt;
        lastPrice = {
          amount: line.unitPrice,
          per: line.pricePer,
          unit: line.unit,
          currency: order.currency,
          number: order.number,
        };
      }
  return {
    state: 'known',
    value: {
      pieces: open.reduce(
        (sum, order) => exact(sum + stillToCome(order, sku)),
        0,
      ),
      unit:
        items.flatMap(({ lines }) => lines).find((line) => line.sku === sku)
          ?.unit ?? 'EA',
      orders: open.length,
      more: next !== null,
      ordered: issued.length > 0,
      lastPrice,
    },
  };
}

// Runs tasks with a small concurrency so a catalog page stays light.
export async function pooled<T>(
  items: readonly string[],
  limit: number,
  task: (item: string) => Promise<T>,
  done: (item: string, value: T) => void,
) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift())
        done(item, await task(item));
    }),
  );
}
