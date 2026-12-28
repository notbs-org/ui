import { bomItems, bomReadGrant, object } from './bom-explorer-api';
import { validRevision, validSku } from './bom-pin';
import {
  createStockDrafts,
  decodeProposedOrder,
  decodeUnresolved,
  orderPurchasingGrants,
} from './order-purchasing-api';
import { ownerRead, type OwnerCall } from './owner-client';
import { partFigure } from './part-quantity';

// What building an own assembly still needs, net (core#905): finished
// subassemblies cover their share, free parts, open purchase orders and drafts
// are deducted. A draft is planned, not ordered. Procurement answers with
// everything or with an error, never with a part of it.
export const materialNeedsGrants = [
  orderPurchasingGrants.read,
  orderPurchasingGrants.reservation,
  orderPurchasingGrants.article,
  orderPurchasingGrants.partner,
  bomReadGrant,
] as const;

export interface BuildQuestion {
  sku: string;
  revision: string;
  quantity: string;
}

export interface MaterialNeed {
  sku: string;
  revision: string | null;
  name: string;
  built: boolean;
  /** Of all figures here. */
  unit: string;
  needed: number;
  inStock: number;
  onOrder: number;
  /** On draft purchase orders: nobody has ordered them yet. */
  drafted: number;
  missing: number;
}

export interface Build {
  sku: string;
  revision: string;
  name: string;
  quantity: number;
  ready: boolean;
  parts: MaterialNeed[];
}

export type MaterialNeeds = NonNullable<ReturnType<typeof decodeNeeds>>;

function pieces(value: unknown): number | null {
  const quantity = object(value);
  return quantity?.['unit'] === 'EA' &&
    typeof quantity['value'] === 'string' &&
    /^(?:0|[1-9]\d{0,14})$/.test(quantity['value'])
    ? Number(quantity['value'])
    : null;
}

function decodeNeed(value: unknown): MaterialNeed | null {
  const row = object(value);
  if (!row) return null;
  const { sku, product_revision: revision, name, built } = row;
  const [needed, inStock, onOrder, drafted, missing] = [
    row['needed'],
    row['in_stock'],
    row['on_order'],
    row['drafted'],
    row['missing'],
  ].map(partFigure);
  return validSku(sku) &&
    (revision === null || validRevision(revision)) &&
    typeof name === 'string' &&
    typeof built === 'boolean' &&
    needed &&
    inStock &&
    onOrder &&
    drafted &&
    missing &&
    [inStock, onOrder, drafted, missing].every(
      ({ unit }) => unit === needed.unit,
    )
    ? {
        sku,
        revision,
        name,
        built,
        unit: needed.unit,
        needed: needed.value,
        inStock: inStock.value,
        onOrder: onOrder.value,
        drafted: drafted.value,
        missing: missing.value,
      }
    : null;
}

function decodeBuild(value: unknown): Build | null {
  const row = object(value);
  if (!row) return null;
  const { sku, product_revision: revision, name, ready } = row;
  const quantity = pieces(row['quantity']);
  const parts = bomItems(row['parts'], 1000, decodeNeed);
  return validSku(sku) &&
    validRevision(revision) &&
    typeof name === 'string' &&
    typeof ready === 'boolean' &&
    quantity &&
    parts?.length
    ? { sku, revision, name, ready, quantity, parts }
    : null;
}

/** A purchase order not sent yet, to open it. */
export interface OpenDraft {
  id: string;
  supplier: string;
}

function decodeDraft(value: unknown): OpenDraft | null {
  const row = object(value);
  const id = row?.['purchase_order_id'];
  const supplier = object(row?.['supplier'])?.['name'];
  return typeof id === 'string' && typeof supplier === 'string'
    ? { id, supplier }
    : null;
}

function decodeNeeds(value: unknown, question: BuildQuestion) {
  const body = object(value);
  if (
    body?.['sku'] !== question.sku ||
    body['product_revision'] !== question.revision ||
    pieces(body['quantity']) !== Number(question.quantity)
  )
    return null;
  const inStock = pieces(body['in_stock']);
  const builds = bomItems(body['builds'], 1000, decodeBuild);
  const purchases = bomItems(body['purchases'], 5000, decodeNeed);
  const purchaseOrders = bomItems(
    body['purchase_orders'],
    1000,
    decodeProposedOrder,
  );
  const unresolved = bomItems(body['unresolved'], 5000, decodeUnresolved);
  const drafts = bomItems(body['drafts'], 1000, decodeDraft);
  return inStock !== null &&
    builds?.length &&
    purchases &&
    purchaseOrders &&
    unresolved &&
    drafts
    ? { inStock, builds, purchases, purchaseOrders, unresolved, drafts }
    : null;
}

const path = '/v1/procurement/material-needs';

export function readMaterialNeeds(question: BuildQuestion, call: OwnerCall) {
  const query = new URLSearchParams({
    sku: question.sku,
    product_revision: question.revision,
    quantity: question.quantity,
  });
  return ownerRead(`${path}?${query}`, { ...call, timeout: 20000 }, (body) =>
    decodeNeeds(body, question),
  );
}

/** Drafts the purchase orders for what is missing; no supplier is
 * contacted. */
export const createNeededDrafts = (
  commandId: string,
  question: BuildQuestion,
  headers: Record<string, string>,
  signal: AbortSignal,
) => {
  const command = {
    command_id: commandId,
    sku: question.sku,
    product_revision: question.revision,
    quantity: { value: question.quantity, unit: 'EA' },
  };
  return createStockDrafts(`${path}/purchase-orders`, command, headers, signal);
};

/** How the need of one article is covered. `covered`: only finished
 * subassemblies in stock need it, so nothing of it is needed now. */
export type NetStatus =
  'inStock' | 'onOrder' | 'drafted' | 'short' | 'build' | 'covered';

/** The status of an article of the structure in the answer. */
export function netStatus(needs: MaterialNeeds, sku: string): NetStatus {
  const rows = [
    ...needs.builds.flatMap((build) => build.parts.filter((p) => p.built)),
    ...needs.purchases,
  ].filter((row) => row.sku === sku);
  if (!rows.length) return 'covered';
  if (rows.some((row) => row.missing > 0))
    return rows[0].built ? 'build' : 'short';
  if (rows.some((row) => row.drafted > 0)) return 'drafted';
  return rows.some((row) => row.onOrder > 0) ? 'onOrder' : 'inStock';
}
