import { readBoundedJson } from './bounded-json';
import { exact, isDifference, isMeasure, isUnit } from './part-quantity';
import { receiptId } from './purchase-receipt-api';

// Inventory #527/#529/#531.
export const warehouseRoute = '/warehouses';
export const warehousesPath = '/v1/inventory/warehouses';
export const warehouseGrants = {
  layout: 'inventory.warehouse.read',
  edit: 'inventory.warehouse.write',
  stock: 'inventory.warehouse-stock.read',
  journal: 'inventory.warehouse-stock.journal.read',
  place: 'inventory.warehouse-stock.place',
  transfer: 'inventory.warehouse-stock.transfer',
  reverse: 'inventory.warehouse-stock.reverse',
  reserve: 'inventory.warehouse-stock.reserve',
  reservation: 'inventory.warehouse-stock.reservation.read',
  settle: 'inventory.warehouse-stock.settle',
  count: 'inventory.warehouse-stock.count.read',
  directory: 'inventory.warehouse-stock.directory.read',
} as const;
export const warehouseReaders = [
  warehouseGrants.layout,
  warehouseGrants.stock,
  warehouseGrants.journal,
  warehouseGrants.reservation,
  warehouseGrants.count,
];

export const warehouseCode = /^[A-Z0-9][A-Z0-9_-]{0,31}(?![\s\S])/;
export function warehousePrefixParam(params: {
  getAll(key: string): string[];
}) {
  const [prefix, ...duplicates] = params.getAll('prefix');
  if (prefix === undefined) return null;
  return !duplicates.length && warehouseCode.test(prefix) ? prefix : 'invalid';
}
export const warehouseSku = /^[A-Z0-9-]{1,64}(?![\s\S])/;
export const warehouseItemRevision = /^[A-Za-z0-9._-]{1,32}(?![\s\S])/;
export const warehousePieces = /^(?:[1-9][0-9]{0,5}|1000000)(?![\s\S])/;

export interface Location {
  id: string;
  code: string;
  name: string;
  active: boolean;
  parent_id: string | null;
  capacity?: { value: string; unit: string };
}

export interface Warehouse extends Omit<Location, 'parent_id' | 'capacity'> {
  revision: number;
  linked_existing: boolean;
}

export interface Page<T> {
  rows: T[];
  next_after: string | null;
}

export interface Quantities {
  physical: string | null;
  reserved: string | null;
  available: string;
}

export interface StockQuery {
  sku: string;
  revision: string | null;
  location_id: string | null;
}

export interface Stock extends StockQuery {
  /** Of every quantity here. */
  unit: string;
  total: Quantities | null;
  buckets: (Quantities & { location_id: string | null })[];
}

export interface ReserveStock {
  reservation_id: string;
  location_id: string;
  expected_revision: number;
  sku: string;
  revision: string | null;
  quantity: string;
  business_reference: string;
}

export interface SettleStock {
  action: 'release' | 'consume';
  reason: string;
}

export interface StockAllocation {
  reservation_id: string;
  location_id: string;
  sku: string;
  revision: string | null;
  unit: string;
  requested: string;
  allocated: string;
  shortage: string;
  business_reference: string;
  actor: string;
  recorded_at: string;
}

export interface StockSettlement extends SettleStock {
  quantity: string;
  physical_delta: string;
  actor: string;
  recorded_at: string;
}

export interface LocatedReservation {
  allocation: StockAllocation;
  settlement: StockSettlement | null;
}

const movementKinds = [
  'preview-opening',
  'purchase-receipt',
  'production-posting',
  'dispatch-posting',
  'goods-receipt',
  'shipment',
  'assembly',
  'stock-correction',
  'location-placement',
  'location-transfer',
  'location-transfer-receipt',
  'location-transfer-reversal',
] as const;
type MovementKind = (typeof movementKinds)[number];
const referenceIds = [
  'movement_id',
  'receipt_id',
  'plan_id',
  'posting_id',
  'dispatch_id',
  'reverses',
] as const;
const referenceText = ['business_reference', 'reason'] as const;
type Reference = (typeof referenceIds | typeof referenceText)[number];
type Endpoint = { location_id: string | null; warehouse_id?: string } | null;

export interface Movement {
  kind: MovementKind;
  recorded_at: string;
  actor: string;
  item: Pick<StockQuery, 'sku' | 'revision'> | { article_id: string };
  unit: string;
  quantity: string;
  warehouse_delta: string;
  source: Endpoint;
  destination: Endpoint;
  references: Partial<Record<Reference, string>>;
}

export type WarehouseResult<T> =
  | { kind: 'ok'; value: T; status: number }
  | { kind: 'missing'; status: 404 | 405 | 501 }
  | {
      kind:
        'denied' | 'conflict' | 'invalid' | 'unavailable' | 'failed' | 'stale';
    };

type Decoder<T> = (raw: unknown) => T | null;

export function warehouseText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    !/^\p{White_Space}|\p{White_Space}$/u.test(value) &&
    !/[\u0000-\u001f\u007f-\u009f]/u.test(value) &&
    [...value].length > 0 &&
    [...value].length <= 120
  );
}

export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nullableId(value: unknown): value is string | null {
  return value === null || receiptId(value);
}

export function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value);
}

export function layoutRevision(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 2_147_483_647
  );
}

export function recordedTime(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

/** What one booking may move: above 0 and at most 1,000,000. */
export const movedAmount = (value: unknown, unit: string): value is string =>
  isMeasure(value, unit) && value !== '0' && Number(value) <= 1_000_000;

export function decodeAllocation(raw: unknown): StockAllocation | null {
  if (!object(raw)) return null;
  const {
    reservation_id,
    location_id,
    sku,
    revision,
    unit,
    requested,
    allocated,
    shortage,
    business_reference,
    actor,
    recorded_at,
  } = raw;
  return receiptId(reservation_id) &&
    receiptId(location_id) &&
    matches(sku, warehouseSku) &&
    (revision === null || matches(revision, warehouseItemRevision)) &&
    isUnit(unit) &&
    movedAmount(requested, unit) &&
    isMeasure(allocated, unit) &&
    isMeasure(shortage, unit) &&
    Number(requested) === exact(Number(allocated) + Number(shortage)) &&
    warehouseText(business_reference) &&
    receiptId(actor) &&
    recordedTime(recorded_at)
    ? {
        reservation_id,
        location_id,
        sku,
        revision,
        unit,
        requested,
        allocated,
        shortage,
        business_reference,
        actor,
        recorded_at,
      }
    : null;
}

export function decodeSettlement(
  raw: unknown,
  quantity: string,
): StockSettlement | null {
  if (!object(raw)) return null;
  const { action, reason, physical_delta, actor, recorded_at } = raw;
  return (action === 'release' || (action === 'consume' && quantity !== '0')) &&
    raw['quantity'] === quantity &&
    physical_delta === (action === 'release' ? '0' : `-${quantity}`) &&
    warehouseText(reason) &&
    receiptId(actor) &&
    recordedTime(recorded_at)
    ? { action, reason, quantity, physical_delta, actor, recorded_at }
    : null;
}

export function decodeLocatedReservation(
  raw: unknown,
  id: string,
): LocatedReservation | null {
  if (!object(raw)) return null;
  const allocation = decodeAllocation(raw['allocation']);
  if (!allocation || allocation.reservation_id !== id) return null;
  if (raw['settlement'] === null) return { allocation, settlement: null };
  const settlement = decodeSettlement(raw['settlement'], allocation.allocated);
  return settlement && { allocation, settlement };
}

function layoutRow(raw: unknown) {
  if (!object(raw)) return null;
  const { id, code, name, active } = raw;
  return receiptId(id) &&
    matches(code, warehouseCode) &&
    warehouseText(name) &&
    typeof active === 'boolean'
    ? { id, code, name, active }
    : null;
}

export function decodeWarehouse(raw: unknown): Warehouse | null {
  const row = layoutRow(raw);
  if (!row || !object(raw)) return null;
  const { revision, linked_existing } = raw;
  return layoutRevision(revision) && typeof linked_existing === 'boolean'
    ? { ...row, revision, linked_existing }
    : null;
}

export function validCapacity(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[1-9]\d{0,9}$/.test(value) &&
    Number(value) <= 2147483647
  );
}

function decodeLocation(raw: unknown): Location | null {
  const row = layoutRow(raw);
  if (!row || !object(raw) || !nullableId(raw['parent_id'])) return null;
  const location = { ...row, parent_id: raw['parent_id'] };
  const capacity = raw['capacity'];
  if (capacity === undefined || capacity === null) return location;
  if (!object(capacity)) return null;
  const { value, unit } = capacity;
  return validCapacity(value) &&
    typeof unit === 'string' &&
    /^[A-Z][A-Z0-9]{0,15}$/.test(unit)
    ? { ...location, capacity: { value, unit } }
    : null;
}

export function decodeBinUsage(
  raw: unknown,
  warehouse: Warehouse,
  locations: Location[],
) {
  if (
    !object(raw) ||
    !layoutRevision(raw['warehouse_revision']) ||
    !Array.isArray(raw['rows'])
  )
    return null;
  const bins = new Map(
    locations.filter((bin) => bin.active).map((bin) => [bin.id, bin]),
  );
  const used = new Map<string, string>();
  if (raw['warehouse_revision'] !== warehouse.revision)
    return { stale: true, used };
  if (raw['rows'].length !== bins.size) return null;
  for (const row of raw['rows']) {
    if (!object(row) || !receiptId(row['location_id'])) return null;
    const bin = bins.get(row['location_id']);
    if (!bin || row['code'] !== bin.code || row['warehouse'] !== warehouse.code)
      return null;
    bins.delete(bin.id);
    const capacity = row['capacity'];
    const count = row['used'];
    if (!bin.capacity) {
      if (capacity !== null || count !== null) return null;
      continue;
    }
    if (
      !object(capacity) ||
      capacity['unit'] !== bin.capacity.unit ||
      capacity['value'] !== bin.capacity.value ||
      typeof count !== 'string' ||
      !/^(?:0|[1-9]\d{0,18})$/.test(count)
    )
      return null;
    used.set(bin.id, count);
  }
  return { stale: false, used };
}

export function decodeLocationDetails(raw: unknown) {
  if (!object(raw) || !layoutRevision(raw['warehouse_revision'])) return null;
  const location = decodeLocation(raw);
  return (
    location && { location, warehouse_revision: raw['warehouse_revision'] }
  );
}

function decodePage<T>(
  raw: unknown,
  row: Decoder<T>,
  cursor: RegExp,
): Page<T> | null {
  if (!object(raw)) return null;
  const { rows, next_after } = raw;
  if (
    !Array.isArray(rows) ||
    rows.length > 50 ||
    (next_after !== null && (!rows.length || !matches(next_after, cursor)))
  )
    return null;
  const decoded = rows.map(row);
  const valid = decoded.filter((value): value is T => value !== null);
  return valid.length === rows.length ? { rows: valid, next_after } : null;
}

export function decodeWarehousePage(raw: unknown) {
  return decodePage(raw, decodeWarehouse, warehouseCode);
}

export function decodeLocationPage(raw: unknown) {
  if (!object(raw) || !layoutRevision(raw['warehouse_revision'])) return null;
  const page = decodePage(raw, decodeLocation, warehouseCode);
  return page && { ...page, warehouse_revision: raw['warehouse_revision'] };
}

function decodeQuantities(raw: unknown, unit: string): Quantities | null {
  if (!object(raw)) return null;
  const { physical, reserved, available } = raw;
  return isMeasure(available, unit) &&
    ((physical === null && reserved === null) ||
      (isMeasure(physical, unit) &&
        isMeasure(reserved, unit) &&
        Number(physical) === exact(Number(reserved) + Number(available))))
    ? { physical, reserved, available }
    : null;
}

export function decodeStock(
  raw: unknown,
  warehouse: string,
  query: StockQuery,
): Stock | null {
  if (
    !object(raw) ||
    !isUnit(raw['unit']) ||
    raw['warehouse_id'] !== warehouse ||
    raw['sku'] !== query.sku ||
    raw['revision'] !== query.revision ||
    raw['location_id'] !== query.location_id
  )
    return null;
  const { total, buckets, unit } = raw;
  if (!Array.isArray(buckets) || buckets.length > 257) return null;
  const quantities = decodeQuantities(total, unit);
  if (buckets.length ? !quantities : total !== null) return null;
  const decoded: Stock['buckets'] = [];
  const identities = new Set<string | null>();
  for (const rawBucket of buckets) {
    const bucket = decodeQuantities(rawBucket, unit);
    if (!bucket || !object(rawBucket) || !nullableId(rawBucket['location_id']))
      return null;
    const location_id = rawBucket['location_id'];
    if (
      identities.has(location_id) ||
      (query.location_id && query.location_id !== location_id)
    )
      return null;
    identities.add(location_id);
    decoded.push({ ...bucket, location_id });
  }
  return { ...query, unit, total: quantities, buckets: decoded };
}

function endpoint(raw: unknown): Endpoint | undefined {
  if (raw === null) return null;
  if (!object(raw) || !nullableId(raw['location_id'])) return undefined;
  const { location_id, warehouse_id } = raw;
  if (warehouse_id === undefined) return { location_id };
  return receiptId(warehouse_id) ? { location_id, warehouse_id } : undefined;
}

/** The company's people by ID, from Registry. */
export function decodePeople(raw: unknown): ReadonlyMap<string, string> | null {
  const people = object(raw) ? raw['people'] : null;
  if (!Array.isArray(people)) return null;
  return new Map(
    people.flatMap((person) =>
      object(person) &&
      typeof person['id'] === 'string' &&
      typeof person['name'] === 'string'
        ? [[person['id'], person['name']] as const]
        : [],
    ),
  );
}

function decodeMovement(raw: unknown): Movement | null {
  if (!object(raw)) return null;
  const {
    kind,
    recorded_at,
    actor,
    item,
    unit,
    quantity,
    warehouse_delta,
    references,
  } = raw;
  const movementKind = movementKinds.find((candidate) => candidate === kind);
  const source = endpoint(raw['source']);
  const destination = endpoint(raw['destination']);
  if (
    !movementKind ||
    typeof recorded_at !== 'string' ||
    !Number.isFinite(Date.parse(recorded_at)) ||
    typeof actor !== 'string' ||
    !object(item) ||
    !object(references) ||
    !isUnit(unit) ||
    !isDifference(quantity, unit) ||
    !isDifference(warehouse_delta, unit) ||
    source === undefined ||
    destination === undefined
  )
    return null;
  const { sku, revision, article_id } = item;
  const identity =
    matches(sku, warehouseSku) &&
    (revision === null || matches(revision, warehouseItemRevision))
      ? { sku, revision }
      : receiptId(article_id)
        ? { article_id }
        : null;
  if (!identity) return null;
  const decoded: Movement['references'] = {};
  for (const key of referenceIds) {
    if (!(key in references)) continue;
    if (!receiptId(references[key])) return null;
    decoded[key] = references[key];
  }
  for (const key of referenceText) {
    if (!(key in references)) continue;
    if (!warehouseText(references[key])) return null;
    decoded[key] = references[key];
  }
  const cross =
    !!source?.warehouse_id &&
    !!destination?.warehouse_id &&
    source.warehouse_id !== destination.warehouse_id;
  const transferDelta =
    movementKind === 'location-transfer-receipt'
      ? cross
        ? quantity
        : null
      : movementKind === 'location-transfer' && cross
        ? `-${quantity}`
        : '0';
  if (
    movementKind.startsWith('location-') &&
    (!source ||
      !destination ||
      !decoded.movement_id ||
      !movedAmount(quantity, unit) ||
      warehouse_delta !== transferDelta)
  )
    return null;
  if (
    (movementKind === 'location-transfer' ||
      movementKind === 'location-transfer-receipt' ||
      movementKind === 'location-transfer-reversal') &&
    (!source?.location_id ||
      !destination?.location_id ||
      !decoded.business_reference ||
      !('sku' in identity))
  )
    return null;
  if (
    movementKind === 'location-transfer-reversal' &&
    (!decoded.reverses || !decoded.reason)
  )
    return null;
  return {
    kind: movementKind,
    recorded_at,
    actor,
    item: identity,
    unit,
    quantity,
    warehouse_delta,
    source,
    destination,
    references: decoded,
  };
}

export function decodeJournal(raw: unknown) {
  return decodePage(raw, decodeMovement, /^(?:[0-9a-f]{2}){5,512}(?![\s\S])/);
}

export function decodeMovementAck(raw: unknown) {
  return object(raw) && receiptId(raw['movement_id'])
    ? raw['movement_id']
    : null;
}

export async function warehouseRequest<T>(
  path: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  decode: Decoder<T>,
  write?: { method: 'PUT' | 'POST'; body?: object },
): Promise<WarehouseResult<T>> {
  try {
    const response = await fetch(path, {
      headers: write?.body
        ? { ...headers, 'Content-Type': 'application/json' }
        : headers,
      method: write?.method ?? 'GET',
      body: write?.body ? JSON.stringify(write.body) : undefined,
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
          : { kind: 'ok', value, status: response.status };
      }
      case 401:
      case 403:
        return { kind: 'denied' };
      case 404:
      case 405:
      case 501:
        return { kind: 'missing', status: response.status };
      case 409:
        return { kind: 'conflict' };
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

export async function readWarehouseLayout(
  id: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<WarehouseResult<{ warehouse: Warehouse; locations: Location[] }>> {
  const path = `${warehousesPath}/${id}`;
  const warehouse = await warehouseRequest(
    path,
    headers,
    signal,
    decodeWarehouse,
  );
  if (warehouse.kind !== 'ok') return warehouse;
  if (warehouse.value.id !== id) return { kind: 'failed' };

  const locations: Location[] = [];
  let after: string | null = null;
  // At most 256 locations. Do not mix layout revisions across pages.
  for (let count = 0; count < 6; count++) {
    const query = new URLSearchParams({ limit: '50' });
    if (after) query.set('after', after);
    const page = await warehouseRequest(
      `${path}/locations?${query}`,
      headers,
      signal,
      decodeLocationPage,
    );
    if (page.kind !== 'ok') return page;
    if (page.value.warehouse_revision !== warehouse.value.revision)
      return { kind: 'stale' };
    locations.push(...page.value.rows);
    after = page.value.next_after;
    if (after === null) {
      const ids = new Set(locations.map((location) => location.id));
      if (
        locations.length > 256 ||
        ids.size !== locations.length ||
        locations.some(
          ({ parent_id }) => parent_id !== null && !ids.has(parent_id),
        )
      )
        return { kind: 'failed' };
      return { ...warehouse, value: { warehouse: warehouse.value, locations } };
    }
  }
  return { kind: 'failed' };
}

/** One article at one bin (or the unlocated pool) of a warehouse. */
export interface WarehouseStockRow {
  sku: string;
  revision: string | null;
  locationId: string | null;
  unit: string;
  physical: string | null;
  reserved: string | null;
  available: string;
}

function decodeStockRows(
  raw: unknown,
  warehouseId: string,
): { rows: WarehouseStockRow[]; next: string | null } | null {
  if (raw === null || typeof raw !== 'object') return null;
  const { rows, next_after: next } = raw as Record<string, unknown>;
  if (!Array.isArray(rows) || (next !== null && typeof next !== 'string'))
    return null;
  const decoded = rows.map((value: unknown): WarehouseStockRow | null => {
    if (value === null || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const { sku, revision, location_id: location, unit } = row;
    return row['warehouse_id'] === warehouseId &&
      typeof sku === 'string' &&
      (revision === null || typeof revision === 'string') &&
      (location === null || typeof location === 'string') &&
      isUnit(unit) &&
      isMeasure(row['available'], unit) &&
      (row['physical'] === null || isMeasure(row['physical'], unit)) &&
      (row['reserved'] === null || isMeasure(row['reserved'], unit))
      ? {
          sku,
          revision,
          locationId: location,
          unit,
          physical: row['physical'] as string | null,
          reserved: row['reserved'] as string | null,
          available: row['available'] as string,
        }
      : null;
  });
  return decoded.every(Boolean)
    ? { rows: decoded as WarehouseStockRow[], next: next as string | null }
    : null;
}

/** The stock of one warehouse, one row per article and bin, by article. The
 * central search narrows it by SKU prefix. */
export function listWarehouseStock(
  warehouseId: string,
  filter: { skuPrefix: string | null; after: string | null },
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ warehouse_id: warehouseId, limit: '50' });
  if (filter.skuPrefix) query.set('sku_prefix', filter.skuPrefix);
  if (filter.after) query.set('after', filter.after);
  return warehouseRequest(
    `/v1/inventory/stock?${query}`,
    headers,
    signal,
    (raw) => decodeStockRows(raw, warehouseId),
  );
}
