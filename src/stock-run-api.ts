import { bomItems, integer, type BomDetailRecord } from './bom-explorer-api';
import { validRevision } from './bom-pin';
import { readBoundedJson } from './bounded-json';
import { ownerRead, ownerRequest } from './owner-client';
import { isMeasure, isUnit } from './part-quantity';
import { receiptId } from './purchase-receipt-api';
import {
  matches,
  object,
  recordedTime,
  warehousePieces,
  warehouseRequest,
} from './warehouse-api';

export const stockRunsRoute = '/manufacturing/stock-runs';
export const stockRunGrants = {
  read: 'manufacturing.stock-run.read',
  complete: 'manufacturing.stock-run.complete',
  unitRoles: 'master-data.article-unit-roles.read',
  posting: 'inventory.stock-run.read',
  post: 'inventory.stock-run.post',
} as const;

export function eligibleStockRunBom(bom: BomDetailRecord) {
  return (
    bom.status === 'released' &&
    bom.source === 'authored' &&
    bom.version >= 1 &&
    bom.lines.length >= 1 &&
    bom.lines.length <= 32
  );
}

const skuPattern = /^[A-Z0-9-]{1,32}(?![\s\S])/;
export const shortfallPattern = /^(?:0|[1-9][0-9]{0,5})(?![\s\S])/;

export interface StockRunPosition {
  warehouse_id: string;
  location_id: string;
}

interface StockRunItem {
  sku: string;
  revision: string | null;
  /** In the unit the part is counted in. */
  quantity: string;
  unit: string;
}

export interface StockRunActuals extends StockRunPosition {
  sku: string;
  revision: string;
  bom_version: number;
  unit: 'EA';
  planned_output: string;
  good_output: string;
  unexplained_shortfall: string;
  inputs: StockRunItem[];
  /** Named once the article has more than one released version. */
  article_version_id?: string;
}

interface UnitRolePin {
  sku: string;
  article_id: string;
  unit_roles_revision: number;
}

export interface StockRunCompletion extends StockRunActuals {
  run_id: string;
  /** Null for runs of older releases. */
  recorded_at: string | null;
  recorded_by: string;
  unit_role_pins: UnitRolePin[];
  /** The article version that was built, e.g. `v2.0`; null when unknown. */
  version: string | null;
}

export interface StockRunMovement extends StockRunItem {
  movement_id: string;
}

export interface StockRunPosting extends StockRunPosition {
  posting_id: string;
  posted_by: string;
  posted_at: string;
  movements: StockRunMovement[];
}

export function sameStockRunActuals(
  left: StockRunActuals,
  right: StockRunActuals,
) {
  return (
    left.sku === right.sku &&
    left.revision === right.revision &&
    left.bom_version === right.bom_version &&
    left.warehouse_id === right.warehouse_id &&
    left.location_id === right.location_id &&
    left.planned_output === right.planned_output &&
    left.good_output === right.good_output &&
    left.unexplained_shortfall === right.unexplained_shortfall &&
    left.inputs.length === right.inputs.length &&
    left.inputs.every((item) =>
      right.inputs.some(
        (candidate) =>
          item.sku === candidate.sku &&
          item.revision === candidate.revision &&
          item.quantity === candidate.quantity &&
          item.unit === candidate.unit,
      ),
    )
  );
}

function decodeItem(value: unknown, signed = false): StockRunItem | null {
  if (!object(value)) return null;
  // Runs recorded before parts had units of their own name none.
  const { sku, revision, quantity, unit = 'EA' } = value;
  const size =
    signed && typeof quantity === 'string'
      ? quantity.replace(/^-/, '')
      : quantity;
  return matches(sku, skuPattern) &&
    (revision === null || validRevision(revision)) &&
    typeof quantity === 'string' &&
    isUnit(unit) &&
    isMeasure(size, unit) &&
    size !== '0'
    ? { sku, revision, quantity, unit }
    : null;
}

function decodeUnitPin(value: unknown): UnitRolePin | null {
  if (!object(value)) return null;
  const { sku, article_id, unit_roles_revision } = value;
  return matches(sku, skuPattern) &&
    receiptId(article_id) &&
    integer(unit_roles_revision, 0)
    ? { sku, article_id, unit_roles_revision }
    : null;
}

type Headers = Record<string, string>;

function decodeCompletion(
  value: unknown,
  id: string | null,
  headers: Headers,
): StockRunCompletion | null {
  if (!object(value)) return null;
  const {
    run_id,
    tenant_id,
    organization_id,
    recorded_by,
    recorded_at,
    sku,
    revision,
    bom_version,
    warehouse_id,
    location_id,
    unit,
    planned_output,
    good_output,
    unexplained_shortfall,
  } = value;
  const inputs = bomItems(value['inputs'], 32, (item) => decodeItem(item));
  const built = value['article_version'];
  const version =
    object(built) && typeof built['label'] === 'string' ? built['label'] : null;
  const unit_role_pins = bomItems(value['unit_role_pins'], 33, decodeUnitPin);
  if (
    !receiptId(run_id) ||
    (id !== null && run_id !== id) ||
    tenant_id !== headers['X-Nabs-Tenant'] ||
    organization_id !== headers['X-Nabs-Organization'] ||
    !receiptId(recorded_by) ||
    !(recorded_at === null || recordedTime(recorded_at)) ||
    !matches(sku, skuPattern) ||
    !validRevision(revision) ||
    !integer(bom_version, 1) ||
    !receiptId(warehouse_id) ||
    !receiptId(location_id) ||
    unit !== 'EA' ||
    !matches(planned_output, warehousePieces) ||
    !matches(good_output, warehousePieces) ||
    !matches(unexplained_shortfall, shortfallPattern) ||
    Number(planned_output) - Number(good_output) !==
      Number(unexplained_shortfall) ||
    !inputs?.length ||
    new Set([sku, ...inputs.map((input) => input.sku)]).size !==
      inputs.length + 1 ||
    unit_role_pins?.length !== inputs.length + 1 ||
    ![sku, ...inputs.map((input) => input.sku)].every((item) =>
      unit_role_pins.some((pin) => pin.sku === item),
    )
  )
    return null;
  return {
    run_id,
    recorded_by,
    recorded_at,
    sku,
    revision,
    bom_version,
    warehouse_id,
    location_id,
    unit,
    planned_output,
    good_output,
    unexplained_shortfall,
    inputs,
    unit_role_pins,
    version,
  };
}

function decodeMovement(value: unknown): StockRunMovement | null {
  const item = decodeItem(value, true);
  return item && object(value) && receiptId(value['movement_id'])
    ? { ...item, movement_id: value['movement_id'] }
    : null;
}

function decodePosting(value: unknown, id: string): StockRunPosting | null {
  if (!object(value)) return null;
  const {
    run_id,
    posting_id,
    warehouse_id,
    location_id,
    posted_at,
    posted_by,
    unit,
  } = value;
  const movements = bomItems(value['movements'], 33, decodeMovement);
  return run_id === id &&
    unit === 'EA' &&
    receiptId(posting_id) &&
    receiptId(warehouse_id) &&
    receiptId(location_id) &&
    receiptId(posted_by) &&
    recordedTime(posted_at) &&
    movements &&
    movements.length >= 2 &&
    new Set(movements.map((item) => item.movement_id)).size ===
      movements.length &&
    new Set(movements.map((item) => item.sku)).size === movements.length &&
    movements.filter((item) => !item.quantity.startsWith('-')).length === 1
    ? { posting_id, warehouse_id, location_id, posted_at, posted_by, movements }
    : null;
}

export function stockRunCompletion(
  id: string,
  headers: Headers,
  signal: AbortSignal,
  actuals?: StockRunActuals,
) {
  return warehouseRequest(
    `/v1/manufacturing/stock-runs/${id}/completion`,
    headers,
    signal,
    (value) => decodeCompletion(value, id, headers),
    actuals && { method: 'POST', body: actuals },
  );
}

/** The latest runs, newest first; of one article with `sku`. */
export function recentStockRuns(
  headers: Headers,
  signal: AbortSignal,
  sku?: string,
) {
  const query = new URLSearchParams({ limit: '20', ...(sku ? { sku } : {}) });
  return ownerRead(
    `/v1/manufacturing/stock-runs?${query}`,
    { headers, signal },
    (value) =>
      object(value)
        ? bomItems(value['items'], 50, (item) =>
            decodeCompletion(item, null, headers),
          )
        : null,
  );
}

export function stockRunPosting(
  id: string,
  headers: Headers,
  signal: AbortSignal,
) {
  return warehouseRequest(
    `/v1/inventory/stock-runs/${id}/posting`,
    headers,
    signal,
    (value) => decodePosting(value, id),
  );
}

/** A part the booking needs that is not free in stock. */
export interface MissingInput {
  sku: string;
  revision: string | null;
  needed: string;
  free: string;
  unit: string;
}

function decodeMissing(value: unknown): MissingInput | null {
  if (!object(value)) return null;
  const { sku, revision, needed, free, unit = 'EA' } = value;
  return matches(sku, skuPattern) &&
    (revision === null || validRevision(revision)) &&
    isUnit(unit) &&
    isMeasure(needed, unit) &&
    isMeasure(free, unit)
    ? { sku, revision, needed, free, unit }
    : null;
}

/** Books the consumption and the good pieces of a recorded run. The run is
 * booked once however often this is repeated. */
export async function bookStockRun(
  id: string,
  headers: Headers,
  signal: AbortSignal,
): Promise<
  | { kind: 'ok'; value: StockRunPosting }
  | { kind: 'short'; missing: MissingInput[] }
  | { kind: 'denied' | 'refused' | 'unknown' }
> {
  try {
    const response = await ownerRequest(
      `/v1/inventory/stock-runs/${id}/posting`,
      { headers, signal, method: 'POST' },
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status >= 500) return { kind: 'unknown' };
    const body = await readBoundedJson(response).catch(() => null);
    if (response.ok) {
      const value = decodePosting(body, id);
      return value ? { kind: 'ok', value } : { kind: 'unknown' };
    }
    const missing = object(body)
      ? bomItems(body['missing'], 33, decodeMissing)
      : null;
    return missing?.length ? { kind: 'short', missing } : { kind: 'refused' };
  } catch {
    return { kind: 'unknown' };
  }
}
