import { isArticleId } from './article-api';
import { inventoryRelease } from './article-stock-api';
import { readBoundedJson } from './bounded-json';
import type { Message } from './messages';
import {
  ownerRead,
  ownerRequest,
  ownerWrite,
  type OwnerRead,
  type OwnerWrite,
} from './owner-client';
import {
  amountIn,
  isDifference,
  partQuantity,
  usedQuantity,
} from './part-quantity';

// Inventory stock corrections (core#683): what a count would book, the
// booking guarded by the expected stock, and an article's history.
export const stockCorrectionRoute = '/stock/corrections';
const path = '/v1/inventory/stock-corrections';
export const stockSku = /^[A-Z0-9-]{1,32}$/;
export const stockRevision = /^[A-Za-z0-9._-]{1,32}$/;

/** An order line that gets found pieces or gives reserved pieces back. */
export interface CorrectionLine {
  orderId: string;
  deliveryDate: string | null;
  quantity: string;
  unit: string;
}
export interface CorrectionOutcome {
  sku: string;
  revision: string | null;
  /** The counted article version, such as "v1.2"; null without versions. */
  version: string | null;
  /** Of all figures here; `difference` carries its sign. */
  unit: string;
  expected: string;
  counted: string;
  difference: string;
  available: string;
  allocations: CorrectionLine[];
  withdrawals: CorrectionLine[];
}
export interface StockCorrection extends CorrectionOutcome {
  id: string;
  reason: string;
  recordedAt: string;
  recordedBy: string;
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function lines(value: unknown): CorrectionLine[] | null {
  if (!Array.isArray(value)) return null;
  const decoded = value.map((line) => {
    if (!record(line)) return null;
    const { sales_order_id: order, delivery_date: date } = line;
    const quantity = usedQuantity(line['quantity']);
    return typeof order === 'string' &&
      isArticleId(order) &&
      (date === null ||
        (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date))) &&
      quantity
      ? {
          orderId: order.toLowerCase(),
          deliveryDate: date,
          quantity: quantity.value,
          unit: quantity.unit,
        }
      : null;
  });
  return decoded.every(Boolean) ? (decoded as CorrectionLine[]) : null;
}

function decodeOutcome(value: unknown): CorrectionOutcome | null {
  if (!record(value)) return null;
  const { sku, product_revision: revision } = value;
  const version = inventoryRelease(value['article_version']);
  const expected = partQuantity(value['expected']);
  if (!expected) return null;
  const { unit } = expected;
  const counted = amountIn(value['counted'], unit);
  const available = amountIn(value['available'], unit);
  const change = value['difference'];
  const difference = record(change) ? change['value'] : null;
  const allocations = lines(value['allocations']);
  const withdrawals = lines(value['withdrawals']);
  if (
    typeof sku !== 'string' ||
    !stockSku.test(sku) ||
    (revision !== null &&
      (typeof revision !== 'string' || !stockRevision.test(revision))) ||
    (value['article_version'] !== undefined && !version) ||
    counted === null ||
    available === null ||
    !record(change) ||
    change['unit'] !== unit ||
    !isDifference(difference, unit) ||
    !allocations ||
    !withdrawals
  )
    return null;
  return {
    sku,
    revision: revision as string | null,
    version: version?.label ?? null,
    unit,
    expected: expected.value,
    counted,
    difference,
    available,
    allocations,
    withdrawals,
  };
}

function decodeCorrection(value: unknown): StockCorrection | null {
  const outcome = decodeOutcome(value);
  if (!outcome || !record(value)) return null;
  const { correction_id: id, reason, recorded_at: at, recorded_by: by } = value;
  return typeof id === 'string' &&
    isArticleId(id) &&
    typeof reason === 'string' &&
    reason.length > 0 &&
    typeof at === 'string' &&
    !Number.isNaN(Date.parse(at)) &&
    typeof by === 'string' &&
    isArticleId(by)
    ? {
        ...outcome,
        id: id.toLowerCase(),
        reason,
        recordedAt: at,
        recordedBy: by.toLowerCase(),
      }
    : null;
}

const call = (headers: Record<string, string>, signal: AbortSignal) => ({
  headers,
  signal,
});

/** What counting `counted`, in the article's unit, would book now; nothing is written.
 * `refused` (409): the company has no warehouse, warehouse work holds pieces
 * that would have to be taken back, or the article is in stock in several
 * versions and `version` names none of them. */
export async function previewStockCorrection(
  sku: string,
  revision: string | null,
  version: string | null,
  counted: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<CorrectionOutcome> | { kind: 'refused' | 'unknown' }> {
  const query = new URLSearchParams({ sku, counted });
  if (revision) query.set('product_revision', revision);
  if (version) query.set('version_id', version);
  try {
    const response = await ownerRequest(
      `${path}/preview?${query}`,
      call(headers, signal),
    );
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      if (response.status === 404) return { kind: 'unknown' };
      return response.status === 409
        ? { kind: 'refused' }
        : response.status === 401 || response.status === 403
          ? { kind: 'denied' }
          : { kind: 'unavailable' };
    }
    const value = decodeOutcome(await readBoundedJson(response));
    return value ? { kind: 'ok', value } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** The article's booked corrections, newest first. */
export function readStockCorrections(
  sku: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<StockCorrection[]>> {
  return ownerRead(
    `${path}?${new URLSearchParams({ sku })}`,
    call(headers, signal),
    (value) => {
      if (!record(value) || !Array.isArray(value['items'])) return null;
      const items = value['items'].map(decodeCorrection);
      return items.every(Boolean) ? (items as StockCorrection[]) : null;
    },
  );
}

/** Inventory's own reasons in the reader's language; every other one was
 * typed by a person. */
export const stockReason = (t: (key: Message) => string, reason: string) =>
  reason === 'Opening stock'
    ? t('stockStatusOpening')
    : reason === 'Stock count'
      ? t('stockImportTemplate')
      : reason;

/** Book the count. `conflict` when the stock is no longer `expected` (or no
 * warehouse); `invalid` when the count equals the expected stock. The
 * command ID makes a repeat return the same correction. */
export function bookStockCorrection(
  command: {
    command_id: string;
    sku: string;
    product_revision: string | null;
    version_id: string | null;
    counted: string;
    expected: string;
    unit: string;
    reason: string;
  },
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerWrite<StockCorrection>> {
  const {
    product_revision: revision,
    version_id: version,
    counted,
    expected,
    unit,
    ...rest
  } = command;
  return ownerWrite(
    path,
    {
      ...rest,
      ...(revision ? { product_revision: revision } : {}),
      ...(version ? { version_id: version } : {}),
      counted: { value: counted, unit },
      expected: { value: expected, unit },
    },
    { ...call(headers, signal), timeout: 20000 },
    decodeCorrection,
  );
}
