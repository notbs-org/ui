import { partQuantity, type PartQuantity } from './part-quantity';
import { ownerRead, ownerRequest, type OwnerRead } from './owner-client';
import { readBoundedJson } from './bounded-json';
import { orderPurchasingGrants } from './order-purchasing-api';

// When goods can be delivered (core#714): from reservations, free stock,
// open purchase orders, own assemblies and supplier lead times. A read; nothing is reserved
// or ordered. A line without a date says why and is never guessed.
export const deliveryDateGrants = [
  orderPurchasingGrants.read,
  orderPurchasingGrants.reservation,
  orderPurchasingGrants.article,
  orderPurchasingGrants.partner,
] as const;

export type DeliveryUnknown =
  | 'unknown_article'
  | 'no_lead_time'
  | 'supplier_unavailable'
  | 'component_undated'
  | 'parts_undated';

/** Where the last part comes from when it is on no purchase order. */
export type PartSupply = 'own_build' | 'to_order' | 'stock';
const partSupply = (part: Record<string, unknown>) =>
  (['own_build', 'to_order', 'stock'] as const).find(
    (known) => known === part['supply'],
  ) ?? null;

// `wasDue` is the day the goods of a purchase order were due, once it has
// passed: they are late, and the date counts them as if they came today.
export type DeliverySource =
  | { source: 'reserved' | 'stock'; quantity: PartQuantity; date: string }
  | {
      source: 'purchase_order';
      quantity: PartQuantity;
      date: string;
      basis: 'confirmed' | 'expected';
      number: string | null;
      wasDue: string | null;
    }
  | {
      source: 'new_purchase';
      quantity: PartQuantity;
      date: string;
      supplier: string;
      leadTimeDays: number;
    }
  // Built on an open assembly order: its lead time after the last component,
  // which may come on a purchase order (core: late supplier part).
  | {
      source: 'assembly';
      quantity: PartQuantity;
      date: string;
      leadTimeDays: number;
      partsDate: string;
      part: string;
      basis: 'confirmed' | 'expected' | null;
      number: string | null;
      supply: PartSupply | null;
      wasDue: string | null;
    }
  // Not built yet: from its own bill of materials after the last part.
  | {
      source: 'build';
      quantity: PartQuantity;
      date: string;
      leadTimeDays: number;
      partsDate: string;
      part: string;
      supply: PartSupply | null;
      wasDue: string | null;
    };

/** A part an own assembly waits for; `unknown` says why it has no date. */
export interface DeliveryMissingPart {
  sku: string;
  revision: string | null;
  name: string | null;
  missing: PartQuantity;
  unknown: DeliveryUnknown | null;
}

export interface DeliveryLine {
  lineId: string | null;
  sku: string;
  revision: string | null;
  name: string | null;
  quantity: PartQuantity;
  date: string | null;
  unknown: DeliveryUnknown | null;
  sources: DeliverySource[];
  missingParts: DeliveryMissingPart[];
  /** A component line of an assembly order. */
  component: boolean;
}

export interface DeliveryProposal {
  today: string;
  date: string | null;
  // Only for an order: the Sales revision Inventory saw, and whether a later
  // order change is still waiting there.
  revision: number | null;
  blocked: boolean;
  lines: DeliveryLine[];
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const wasDue = (value: Record<string, unknown>): string | null =>
  isDate(value['was_due']) ? value['was_due'] : null;
const unknowns: readonly DeliveryUnknown[] = [
  'unknown_article',
  'no_lead_time',
  'supplier_unavailable',
  'component_undated',
  'parts_undated',
];

function decodeSource(value: unknown): DeliverySource | null {
  if (!object(value)) return null;
  const quantity = partQuantity(value['quantity']);
  const date = value['date'];
  if (!quantity || !isDate(date)) return null;
  switch (value['source']) {
    case 'reserved':
    case 'stock':
      return { source: value['source'], quantity, date };
    case 'purchase_order': {
      const basis = value['date_basis'];
      const number = value['purchase_order_number'];
      return basis === 'confirmed' || basis === 'expected'
        ? {
            source: 'purchase_order',
            quantity,
            date,
            basis,
            number: typeof number === 'string' ? number : null,
            wasDue: wasDue(value),
          }
        : null;
    }
    case 'new_purchase': {
      const supplier = value['supplier'];
      const days = value['lead_time_days'];
      return object(supplier) &&
        typeof supplier['name'] === 'string' &&
        Number.isInteger(days) &&
        (days as number) >= 0
        ? {
            source: 'new_purchase',
            quantity,
            date,
            supplier: supplier['name'],
            leadTimeDays: days as number,
          }
        : null;
    }
    case 'assembly': {
      const days = value['lead_time_days'];
      const parts = value['parts_date'];
      const part = value['latest_part'];
      if (
        !Number.isInteger(days) ||
        (days as number) < 0 ||
        !isDate(parts) ||
        !object(part) ||
        typeof part['sku'] !== 'string'
      )
        return null;
      const basis = part['date_basis'];
      const number = part['purchase_order_number'];
      return {
        source: 'assembly',
        quantity,
        date,
        leadTimeDays: days as number,
        partsDate: parts,
        part: part['sku'],
        basis: basis === 'confirmed' || basis === 'expected' ? basis : null,
        number: typeof number === 'string' ? number : null,
        supply: partSupply(part),
        wasDue: wasDue(part),
      };
    }
    case 'build': {
      const days = value['lead_time_days'];
      const parts = value['parts_date'];
      const part = value['latest_part'];
      return Number.isInteger(days) &&
        (days as number) >= 0 &&
        isDate(parts) &&
        object(part) &&
        typeof part['sku'] === 'string'
        ? {
            source: 'build',
            quantity,
            date,
            leadTimeDays: days as number,
            partsDate: parts,
            part: part['sku'],
            supply: partSupply(part),
            wasDue: wasDue(part),
          }
        : null;
    }
    default:
      return null;
  }
}

function decodeMissingPart(value: unknown): DeliveryMissingPart | null {
  if (!object(value)) return null;
  const { sku, product_revision: revision, name, unknown } = value;
  const missing = partQuantity(value['missing']);
  return typeof sku === 'string' &&
    missing &&
    (unknown === null || unknowns.includes(unknown as DeliveryUnknown))
    ? {
        sku,
        revision: typeof revision === 'string' ? revision : null,
        name: typeof name === 'string' ? name : null,
        missing,
        unknown: unknown as DeliveryUnknown | null,
      }
    : null;
}

function decodeLine(value: unknown): DeliveryLine | null {
  if (!object(value) || typeof value['sku'] !== 'string') return null;
  const quantity = partQuantity(value['quantity']);
  const date = value['delivery_date'];
  const unknown = value['unknown'];
  const sources = Array.isArray(value['sources'])
    ? value['sources'].map(decodeSource)
    : null;
  const missing = Array.isArray(value['missing_parts'])
    ? value['missing_parts'].map(decodeMissingPart)
    : [];
  // A date and a reason for not knowing it exclude each other.
  if (
    missing.some((part) => !part) ||
    !quantity ||
    !sources ||
    sources.some((source) => !source) ||
    (date === null
      ? !unknowns.includes(unknown as DeliveryUnknown)
      : !isDate(date) || unknown !== null)
  )
    return null;
  const revision = value['product_revision'];
  const name = value['name'];
  const lineId = value['line_id'];
  return {
    lineId: typeof lineId === 'string' ? lineId : null,
    component: typeof value['assembly_order_id'] === 'string',
    sku: value['sku'],
    revision: typeof revision === 'string' ? revision : null,
    name: typeof name === 'string' ? name : null,
    quantity,
    date: date as string | null,
    unknown: date === null ? (unknown as DeliveryUnknown) : null,
    sources: sources as DeliverySource[],
    missingParts: missing as DeliveryMissingPart[],
  };
}

export function decodeDeliveryProposal(
  value: unknown,
  orderId?: string,
): DeliveryProposal | null {
  if (!object(value) || !isDate(value['today'])) return null;
  const date = value['delivery_date'];
  const lines = Array.isArray(value['lines'])
    ? value['lines'].map(decodeLine)
    : null;
  if (
    !lines ||
    lines.some((line) => !line) ||
    (date !== null && !isDate(date)) ||
    // Unknown stays unknown: no order date while a line has none.
    (date !== null && lines.some((line) => line?.date === null))
  )
    return null;
  if (orderId !== undefined && value['sales_order_id'] !== orderId) return null;
  const revision = value['sales_revision'];
  return {
    today: value['today'],
    date: date as string | null,
    revision:
      typeof revision === 'number' && Number.isSafeInteger(revision)
        ? revision
        : null,
    blocked: value['blocked'] === true,
    lines: lines as DeliveryLine[],
  };
}

export function readOrderDeliveryDate(
  orderId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<DeliveryProposal>> {
  return ownerRead(
    `/v1/procurement/sales-orders/${encodeURIComponent(orderId)}/delivery-date-proposal`,
    { headers, signal },
    (body) => decodeDeliveryProposal(body, orderId),
  );
}

/** The same question for lines that are not ordered yet, e.g. a quotation's
 * goods lines. A read despite POST. */
export async function proposeDeliveryDate(
  lines: { sku: string; revision: string | null; quantity: string }[],
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<DeliveryProposal>> {
  try {
    const response = await ownerRequest(
      '/v1/procurement/delivery-date-proposal',
      { headers, signal },
      {
        lines: lines.map((line) => ({
          sku: line.sku,
          ...(line.revision ? { product_revision: line.revision } : {}),
          quantity: { value: line.quantity, unit: 'EA' },
        })),
      },
    );
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      return {
        kind:
          response.status === 401 || response.status === 403
            ? 'denied'
            : 'unavailable',
      };
    }
    const value = decodeDeliveryProposal(await readBoundedJson(response));
    return value ? { kind: 'ok', value } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
