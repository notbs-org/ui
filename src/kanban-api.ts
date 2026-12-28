import { isUnit } from './part-quantity';
import { receiptId } from './purchase-receipt-api';
import {
  decodeJournal,
  decodeStock,
  layoutRevision,
  matches,
  movedAmount,
  object,
  recordedTime,
  warehouseItemRevision,
  warehouseRequest,
  warehousesPath,
  warehouseSku,
  type Page,
  type WarehouseResult,
} from './warehouse-api';

// Inventory #582, 944cc33be3d5e45296bea782d0167e95354b8818.
export const kanbanRoute = '/warehouses/kanban';
export const kanbanPoints = '/v1/inventory/kanban/replenishment-points';
export const kanbanRequests = '/v1/inventory/kanban/requests';
export const kanbanGrants = {
  read: 'inventory.kanban.read',
  setup: 'inventory.kanban.setup',
  signal: 'inventory.kanban.signal',
  fulfill: 'inventory.kanban.fulfill',
} as const;

export interface KanbanBin {
  warehouse_id: string;
  location_id: string;
}

export interface KanbanTerms {
  source: KanbanBin;
  destination: KanbanBin;
  sku: string;
  /** Null is stock without a version, as goods usually are. */
  revision: string | null;
  /** The article's; what a container holds is in it. */
  unit: string;
  container_quantity: string;
}

export interface KanbanSetup {
  expected_revision: number;
  active: boolean;
  terms: KanbanTerms;
}

export interface KanbanPoint {
  point_id: string;
  revision: number;
  active: boolean;
  configured_by: string;
  terms: KanbanTerms;
}

export interface KanbanSignal {
  request_id: string;
  point_id: string;
  expected_point_revision: number;
}

export interface CountSnapshot {
  warehouse_revision: number;
  stock_revision: number;
}

export interface KanbanFulfill {
  source_snapshot: CountSnapshot;
  destination_snapshot: CountSnapshot;
}

interface Completion extends KanbanFulfill {
  movement_id: string;
  fulfilled_by: string;
  fulfilled_at: string;
}

export type KanbanRequest = {
  request_id: string;
  point_id: string;
  point_revision: number;
  terms: KanbanTerms;
  signaled_by: string;
  signaled_at: string;
} & (
  | { status: 'outstanding'; completion: null }
  | { status: 'completed'; completion: Completion }
);

/** A request in the list; `paused` while its point refuses refills. */
export type KanbanListed = KanbanRequest & { paused: boolean };

export type KanbanStatus = KanbanRequest['status'];
export const kanbanPageSize = 25;
export const kanbanPointPageSize = 50;

export function sameBin(left: KanbanBin, right: KanbanBin): boolean {
  return (
    left.warehouse_id === right.warehouse_id &&
    left.location_id === right.location_id
  );
}

export function sameTerms(left: KanbanTerms, right: KanbanTerms): boolean {
  return (
    sameBin(left.source, right.source) &&
    sameBin(left.destination, right.destination) &&
    left.sku === right.sku &&
    left.revision === right.revision &&
    left.unit === right.unit &&
    left.container_quantity === right.container_quantity
  );
}

export function sameSnapshot(
  left: CountSnapshot,
  right: CountSnapshot,
): boolean {
  return (
    left.warehouse_revision === right.warehouse_revision &&
    left.stock_revision === right.stock_revision
  );
}

function decodeBin(raw: unknown): KanbanBin | null {
  if (!object(raw)) return null;
  const { warehouse_id, location_id } = raw;
  return receiptId(warehouse_id) && receiptId(location_id)
    ? { warehouse_id, location_id }
    : null;
}

export function decodeTerms(raw: unknown): KanbanTerms | null {
  if (!object(raw)) return null;
  const { sku, revision, unit, container_quantity } = raw;
  const source = decodeBin(raw['source']);
  const destination = decodeBin(raw['destination']);
  return source &&
    destination &&
    !sameBin(source, destination) &&
    matches(sku, warehouseSku) &&
    (revision === null || matches(revision, warehouseItemRevision)) &&
    isUnit(unit) &&
    movedAmount(container_quantity, unit)
    ? { source, destination, sku, revision, unit, container_quantity }
    : null;
}

export function decodePoint(raw: unknown, id: string): KanbanPoint | null {
  if (!object(raw)) return null;
  const { point_id, revision, active, configured_by, configured_at } = raw;
  const terms = decodeTerms(raw['terms']);
  return point_id === id &&
    layoutRevision(revision) &&
    typeof active === 'boolean' &&
    receiptId(configured_by) &&
    recordedTime(configured_at) &&
    terms
    ? { point_id, revision, active, configured_by, terms }
    : null;
}

/** One page of points, by article number. */
export function decodePoints(
  raw: unknown,
  after: string,
  limit: number,
): Page<KanbanPoint> | null {
  if (!object(raw)) return null;
  const { rows, next_after } = raw;
  if (!Array.isArray(rows) || rows.length > limit) return null;
  const decoded: KanbanPoint[] = [];
  let previous = after;
  for (const row of rows) {
    const point =
      object(row) && receiptId(row['point_id'])
        ? decodePoint(row, row['point_id'])
        : null;
    if (!point || point.point_id <= previous) return null;
    decoded.push(point);
    previous = point.point_id;
  }
  return next_after === null ||
    (receiptId(next_after) &&
      decoded.length === limit &&
      next_after === previous)
    ? {
        rows: decoded.sort((left, right) =>
          left.terms.sku.localeCompare(right.terms.sku),
        ),
        next_after,
      }
    : null;
}

function decodeSnapshot(raw: unknown): CountSnapshot | null {
  if (!object(raw)) return null;
  const { warehouse_revision, stock_revision } = raw;
  return layoutRevision(warehouse_revision) &&
    (stock_revision === 0 || layoutRevision(stock_revision))
    ? { warehouse_revision, stock_revision }
    : null;
}

function decodeRequest(raw: unknown): KanbanRequest | null {
  if (!object(raw)) return null;
  const {
    request_id,
    point_id,
    point_revision,
    signaled_by,
    signaled_at,
    status,
    completion,
  } = raw;
  const terms = decodeTerms(raw['terms']);
  if (
    !receiptId(request_id) ||
    !receiptId(point_id) ||
    !layoutRevision(point_revision) ||
    !receiptId(signaled_by) ||
    !recordedTime(signaled_at) ||
    !terms
  )
    return null;
  const request = {
    request_id,
    point_id,
    point_revision,
    signaled_by,
    signaled_at,
    terms,
  };
  if (status === 'outstanding' && completion === null)
    return { ...request, status, completion };
  if (status !== 'completed' || !object(completion)) return null;
  const { movement_id, fulfilled_by, fulfilled_at } = completion;
  const source_snapshot = decodeSnapshot(completion['source_snapshot']);
  const destination_snapshot = decodeSnapshot(
    completion['destination_snapshot'],
  );
  return receiptId(movement_id) &&
    receiptId(fulfilled_by) &&
    recordedTime(fulfilled_at) &&
    source_snapshot &&
    destination_snapshot
    ? {
        ...request,
        status,
        completion: {
          movement_id,
          fulfilled_by,
          fulfilled_at,
          source_snapshot,
          destination_snapshot,
        },
      }
    : null;
}

export function decodeExactRequest(
  raw: unknown,
  id: string,
): KanbanRequest | null {
  const request = decodeRequest(raw);
  return request?.request_id === id ? request : null;
}

export function decodeRequests(
  raw: unknown,
  point: string,
  status: string,
  after: string,
  limit = kanbanPageSize,
): Page<KanbanListed> | null {
  if (!object(raw)) return null;
  const { rows, next_after } = raw;
  if (!Array.isArray(rows) || rows.length > limit) return null;
  const decoded: KanbanListed[] = [];
  let previous = after;
  for (const rawRow of rows) {
    const row = decodeRequest(rawRow);
    if (
      !row ||
      row.request_id <= previous ||
      (point && row.point_id !== point) ||
      (status && row.status !== status)
    )
      return null;
    decoded.push({ ...row, paused: rawRow.point_active === false });
    previous = row.request_id;
  }
  return next_after === null ||
    (receiptId(next_after) &&
      decoded.length === limit &&
      next_after === previous)
    ? { rows: decoded, next_after }
    : null;
}

export function decodeBinStock(
  raw: unknown,
  bin: KanbanBin,
  terms: KanbanTerms,
) {
  const stock = decodeStock(raw, bin.warehouse_id, {
    sku: terms.sku,
    revision: terms.revision,
    location_id: bin.location_id,
  });
  if (!stock || !object(raw)) return null;
  const snapshot = decodeSnapshot(raw['count_snapshot']);
  if (raw['count_snapshot'] !== undefined && !snapshot) return null;
  const bucket = stock.buckets[0];
  if (
    stock.total &&
    (!bucket ||
      stock.total.physical !== bucket.physical ||
      stock.total.reserved !== bucket.reserved ||
      stock.total.available !== bucket.available)
  )
    return null;
  if (!stock.total && snapshot) return null;
  return { balance: stock.total, snapshot };
}

export interface KanbanPosting {
  recorded_at: string;
  quantity: string;
}

export async function readKanbanPosting(
  request: KanbanRequest & { status: 'completed' },
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<WarehouseResult<KanbanPosting> | { kind: 'incomplete' }> {
  const { completion, terms } = request;
  const base = `${warehousesPath}/${terms.source.warehouse_id}`;
  const reference = `kanban:${request.request_id}`;
  if (terms.source.warehouse_id !== terms.destination.warehouse_id) {
    return warehouseRequest(
      `${base}/stock-transfers/${completion.movement_id}`,
      headers,
      signal,
      (raw) => {
        if (!object(raw)) return null;
        const source = decodeBin(raw['source']);
        const destination = decodeBin(raw['destination']);
        const { recorded_at, quantity } = raw;
        return source &&
          sameBin(source, terms.source) &&
          destination &&
          sameBin(destination, terms.destination) &&
          raw['movement_id'] === completion.movement_id &&
          raw['business_reference'] === reference &&
          raw['actor'] === completion.fulfilled_by &&
          raw['sku'] === terms.sku &&
          raw['revision'] === terms.revision &&
          raw['unit'] === terms.unit &&
          quantity === terms.container_quantity &&
          recordedTime(recorded_at)
          ? { recorded_at, quantity }
          : null;
      },
    );
  }
  // The owner has no exact journal endpoint for transfers inside one warehouse.
  let after: string | null = null;
  for (let page = 0; page < 5; page++) {
    const query = new URLSearchParams({ limit: '50' });
    if (after) query.set('after', after);
    const result = await warehouseRequest(
      `${base}/stock-movements?${query}`,
      headers,
      signal,
      decodeJournal,
    );
    if (result.kind !== 'ok') return result;
    const row = result.value.rows.find(
      (entry) =>
        entry.kind === 'location-transfer' &&
        entry.warehouse_delta === '0' &&
        entry.references.movement_id === completion.movement_id &&
        entry.references.business_reference === reference &&
        entry.actor === completion.fulfilled_by &&
        'sku' in entry.item &&
        entry.item.sku === terms.sku &&
        entry.item.revision === terms.revision &&
        entry.source?.location_id === terms.source.location_id &&
        entry.destination?.location_id === terms.destination.location_id &&
        entry.unit === terms.unit &&
        entry.quantity === terms.container_quantity,
    );
    if (row) return { ...result, value: row };
    after = result.value.next_after;
    if (!after) return { kind: 'missing', status: 404 };
  }
  return { kind: 'incomplete' };
}
