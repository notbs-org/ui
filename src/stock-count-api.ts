import { readBoundedJson } from './bounded-json';
import { exact, isDifference, isMeasure, isUnit } from './part-quantity';
import { receiptId } from './purchase-receipt-api';
import {
  decodeStock,
  layoutRevision,
  matches,
  object,
  recordedTime,
  warehouseItemRevision,
  warehouseRequest,
  warehousesPath,
  warehouseSku,
  warehouseText,
  type Stock,
  type StockQuery,
  type WarehouseResult,
} from './warehouse-api';

// Inventory physical stock counts (core#574).
export const stockCountGrants = {
  read: 'inventory.warehouse-stock.count.read',
  record: 'inventory.warehouse-stock.count.record',
  reconcile: 'inventory.warehouse-stock.count.reconcile',
} as const;

const most = 2_147_483_647;

/** A count from 0 on: whole pieces, else at most three decimals. */
export const isCountQuantity = (
  value: unknown,
  unit: string,
): value is string => isMeasure(value, unit) && Number(value) <= most;

const isCountVariance = (value: unknown, unit: string): value is string =>
  isDifference(value, unit) && Math.abs(Number(value)) <= most;

export interface CountSnapshot {
  warehouse_revision: number;
  stock_revision: number;
}

export type CountStatus = 'matched' | 'discrepancy' | 'reconciled';

export interface StockCount {
  count_id: string;
  warehouse_id: string;
  location_id: string;
  sku: string;
  revision: string | null;
  unit: string;
  snapshot: CountSnapshot;
  expected_physical: string;
  expected_reserved: string;
  observed_physical: string;
  variance: string;
  reason: string;
  actor: string;
  recorded_at: string;
  status: CountStatus;
  movement_id: string | null;
}

export interface CountQuantities {
  physical: string;
  reserved: string;
  available: string;
}

export interface CountAdjustment {
  movement_id: string;
  count_id: string;
  location_id: string;
  sku: string;
  revision: string | null;
  warehouse_delta: string;
  reason: string;
  recorded_at: string;
  before: CountQuantities;
  after: CountQuantities;
}

export interface RecordCount {
  count_id: string;
  location_id: string;
  sku: string;
  revision: string | null;
  unit: string;
  snapshot: CountSnapshot;
  observed_physical: string;
  reason: string;
}

/** Stock at one bin together with the snapshot a count must be taken against. */
export interface CountBasis {
  stock: Stock;
  snapshot: CountSnapshot | null;
}

export type CountConflict =
  | 'stale_snapshot'
  | 'reservation_conflict'
  | 'replay_conflict'
  | 'inactive_position'
  | 'no_discrepancy';

const conflicts: readonly CountConflict[] = [
  'stale_snapshot',
  'reservation_conflict',
  'replay_conflict',
  'inactive_position',
  'no_discrepancy',
];

export type CountWrite<T> =
  | { kind: 'ok'; value: T; created: boolean }
  | { kind: 'conflict'; code: CountConflict | null }
  | { kind: 'denied' | 'invalid' | 'missing' | 'unavailable' | 'failed' };

function decodeSnapshot(raw: unknown): CountSnapshot | null {
  if (!object(raw)) return null;
  const { warehouse_revision, stock_revision } = raw;
  return layoutRevision(warehouse_revision) &&
    typeof stock_revision === 'number' &&
    Number.isInteger(stock_revision) &&
    stock_revision >= 0 &&
    stock_revision <= 2_147_483_647
    ? { warehouse_revision, stock_revision }
    : null;
}

function itemRevision(value: unknown): value is string | null {
  return value === null || matches(value, warehouseItemRevision);
}

export function decodeStockCount(
  raw: unknown,
  warehouse: string,
): StockCount | null {
  if (!object(raw) || !isUnit(raw['unit'])) return null;
  const { unit } = raw;
  const snapshot = decodeSnapshot(raw['snapshot']);
  const {
    count_id,
    warehouse_id,
    location_id,
    sku,
    revision,
    expected_physical,
    expected_reserved,
    observed_physical,
    variance,
    reason,
    actor,
    recorded_at,
    status,
    movement_id,
  } = raw;
  if (
    !snapshot ||
    !receiptId(count_id) ||
    warehouse_id !== warehouse ||
    !receiptId(location_id) ||
    !matches(sku, warehouseSku) ||
    !itemRevision(revision) ||
    !isCountQuantity(expected_physical, unit) ||
    !isCountQuantity(expected_reserved, unit) ||
    !isCountQuantity(observed_physical, unit) ||
    !isCountVariance(variance, unit) ||
    Number(variance) !==
      exact(Number(observed_physical) - Number(expected_physical)) ||
    !warehouseText(reason) ||
    !receiptId(actor) ||
    !recordedTime(recorded_at) ||
    !(
      (status === 'reconciled' && receiptId(movement_id)) ||
      ((status === 'matched' || status === 'discrepancy') &&
        movement_id === null)
    ) ||
    (status === 'matched') !== (variance === '0')
  )
    return null;
  return {
    count_id,
    warehouse_id,
    location_id,
    sku,
    revision,
    unit,
    snapshot,
    expected_physical,
    expected_reserved,
    observed_physical,
    variance,
    reason,
    actor,
    recorded_at,
    status,
    movement_id,
  };
}

function decodeCountQuantities(
  raw: unknown,
  unit: string,
): CountQuantities | null {
  if (!object(raw)) return null;
  const { physical, reserved, available } = raw;
  return isCountQuantity(physical, unit) &&
    isCountQuantity(reserved, unit) &&
    isCountQuantity(available, unit) &&
    Number(physical) === exact(Number(reserved) + Number(available))
    ? { physical, reserved, available }
    : null;
}

export function decodeCountAdjustment(
  raw: unknown,
  count: StockCount,
): CountAdjustment | null {
  if (
    !object(raw) ||
    raw['kind'] !== 'stock-count-adjustment' ||
    raw['unit'] !== count.unit
  )
    return null;
  const before = decodeCountQuantities(raw['before'], count.unit);
  const after = decodeCountQuantities(raw['after'], count.unit);
  const {
    movement_id,
    count_id,
    warehouse_id,
    location_id,
    sku,
    revision,
    warehouse_delta,
    reason,
    recorded_at,
  } = raw;
  if (
    !before ||
    !after ||
    !receiptId(movement_id) ||
    count_id !== count.count_id ||
    warehouse_id !== count.warehouse_id ||
    location_id !== count.location_id ||
    sku !== count.sku ||
    revision !== count.revision ||
    !isCountVariance(warehouse_delta, count.unit) ||
    warehouse_delta === '0' ||
    exact(Number(after.physical) - Number(before.physical)) !==
      Number(warehouse_delta) ||
    !warehouseText(reason) ||
    !recordedTime(recorded_at)
  )
    return null;
  return {
    movement_id,
    count_id: count.count_id,
    location_id: count.location_id,
    sku: count.sku,
    revision: count.revision,
    warehouse_delta,
    reason,
    recorded_at,
    before,
    after,
  };
}

export interface CountPage {
  rows: StockCount[];
  next_after: string | null;
}

function decodeCountPage(raw: unknown, warehouse: string): CountPage | null {
  if (!object(raw)) return null;
  const { rows, next_after } = raw;
  if (
    !Array.isArray(rows) ||
    rows.length > 50 ||
    !(next_after === null || receiptId(next_after))
  )
    return null;
  const decoded: StockCount[] = [];
  for (const row of rows) {
    const count = decodeStockCount(row, warehouse);
    if (!count) return null;
    decoded.push(count);
  }
  return { rows: decoded, next_after };
}

const countsPath = (warehouse: string) =>
  `${warehousesPath}/${warehouse}/stock-counts`;

export function readStockCounts(
  warehouse: string,
  after: string | null,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<WarehouseResult<CountPage>> {
  const query = new URLSearchParams({ limit: '50' });
  if (after) query.set('after', after);
  return warehouseRequest(
    `${countsPath(warehouse)}?${query}`,
    headers,
    signal,
    (raw) => decodeCountPage(raw, warehouse),
  );
}

/** Reads one bin's stock and the count snapshot Inventory returns with it. */
export function readCountBasis(
  warehouse: string,
  query: StockQuery & { location_id: string },
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<WarehouseResult<CountBasis>> {
  const params = new URLSearchParams({
    sku: query.sku,
    location_id: query.location_id,
  });
  if (query.revision) params.set('revision', query.revision);
  return warehouseRequest(
    `${warehousesPath}/${warehouse}/stock?${params}`,
    headers,
    signal,
    (raw) => {
      const stock = decodeStock(raw, warehouse, query);
      if (!stock || !object(raw)) return null;
      if (!('count_snapshot' in raw) || raw['count_snapshot'] === undefined)
        return { stock, snapshot: null };
      const snapshot = decodeSnapshot(raw['count_snapshot']);
      return snapshot ? { stock, snapshot } : null;
    },
  );
}

async function countWrite<T>(
  path: string,
  method: 'POST' | 'PUT',
  body: object,
  headers: Record<string, string>,
  signal: AbortSignal,
  decode: (raw: unknown) => T | null,
): Promise<CountWrite<T>> {
  try {
    const response = await fetch(path, {
      method,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      cache: 'no-store',
      redirect: 'error',
    });
    switch (response.status) {
      case 200:
      case 201: {
        const value = decode(await readBoundedJson(response));
        return value === null
          ? { kind: 'failed' }
          : { kind: 'ok', value, created: response.status === 201 };
      }
      case 409: {
        const raw: unknown = await readBoundedJson(response, 4096).catch(
          () => null,
        );
        const code = object(raw) ? raw['code'] : null;
        return {
          kind: 'conflict',
          code: conflicts.find((known) => known === code) ?? null,
        };
      }
      case 401:
      case 403:
        return { kind: 'denied' };
      case 404:
        return { kind: 'missing' };
      case 400:
      case 413:
      case 415:
      case 422:
        return { kind: 'invalid' };
      case 503:
        return { kind: 'unavailable' };
      default:
        return { kind: 'failed' };
    }
  } catch {
    return { kind: 'failed' };
  }
}

function sameRecord(count: StockCount, body: RecordCount) {
  return (
    count.count_id === body.count_id &&
    count.location_id === body.location_id &&
    count.sku === body.sku &&
    count.revision === body.revision &&
    count.unit === body.unit &&
    count.observed_physical === body.observed_physical &&
    count.reason === body.reason &&
    count.snapshot.warehouse_revision === body.snapshot.warehouse_revision &&
    count.snapshot.stock_revision === body.snapshot.stock_revision
  );
}

/** Records a count. Retry an uncertain outcome with the identical body. */
export function recordStockCount(
  warehouse: string,
  body: RecordCount,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<CountWrite<StockCount>> {
  return countWrite(
    countsPath(warehouse),
    'POST',
    body,
    headers,
    signal,
    (raw) => {
      const count = decodeStockCount(raw, warehouse);
      return count && sameRecord(count, body) ? count : null;
    },
  );
}

/** Posts the count adjustment. Retry with the identical movement and reason. */
export function reconcileStockCount(
  count: StockCount,
  body: { movement_id: string; reason: string },
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<CountWrite<CountAdjustment>> {
  return countWrite(
    `${countsPath(count.warehouse_id)}/${count.count_id}/reconciliation`,
    'PUT',
    body,
    headers,
    signal,
    (raw) => {
      const adjustment = decodeCountAdjustment(raw, count);
      return adjustment &&
        adjustment.movement_id === body.movement_id &&
        adjustment.reason === body.reason
        ? adjustment
        : null;
    },
  );
}
