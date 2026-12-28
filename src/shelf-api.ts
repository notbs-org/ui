import {
  ownerRead,
  ownerWrite,
  type OwnerCall,
  type OwnerRead,
} from './owner-client';
import { exact, partFigure, type PartQuantity } from './part-quantity';
import { receiptId } from './purchase-receipt-api';
import { warehouseGrants, warehousesPath } from './warehouse-api';

// Shelves (Inventory 1.26, core#860): the locations of a warehouse layout
// that hold no other location. They break down the physical stock of an
// article; the warehouse total stays Inventory's single figure.

export const shelfGrants = {
  /** The article's stock in its warehouses, with pieces per shelf. */
  articleStock: 'inventory.reservation.read',
  shelves: warehouseGrants.stock,
  move: warehouseGrants.place,
} as const;

export interface Shelf {
  id: string;
  code: string;
  name: string;
  /** The code of its warehouse, where the company has more than one. */
  warehouse?: string;
}
/** `A-01`, or `MAIN · A-01`: two warehouses may use the same shelf codes. */
export const shelfCode = ({ warehouse, code }: Shelf) =>
  warehouse ? `${warehouse} · ${code}` : code;
export interface ShelfPieces extends Shelf {
  /** In the unit the article is counted in. */
  pieces: number;
}
export interface WarehouseShelves {
  warehouseId: string;
  name: string;
  /** Orders are received onto and delivered from these shelves. */
  primary: boolean;
  shelves: (Shelf & {
    articles: {
      sku: string;
      revision: string | null;
      pieces: number;
      unit: string;
    }[];
  })[];
}
export interface ArticleShelves {
  warehouseId: string;
  /** Of all figures here. */
  unit: string;
  physical: number;
  reserved: number;
  available: number;
  shelves: ShelfPieces[];
  unshelved: number;
}

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const sku = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z0-9-]{1,64}$/.test(value);
const revision = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && value.length <= 32);

function shelf(value: unknown): Shelf | null {
  if (!object(value)) return null;
  const { location_id: id, code, name } = value;
  return receiptId(id) && text(code, 32) && text(name, 120)
    ? { id, code, name }
    : null;
}

function decodeShelves(
  raw: unknown,
  warehouse: Omit<WarehouseShelves, 'shelves'>,
) {
  if (
    !object(raw) ||
    raw['warehouse_id'] !== warehouse.warehouseId ||
    !Array.isArray(raw['shelves']) ||
    raw['shelves'].length > 500
  )
    return null;
  const shelves: WarehouseShelves['shelves'] = [];
  for (const row of raw['shelves']) {
    const found = shelf(row);
    if (!found || !object(row) || !Array.isArray(row['articles'])) return null;
    const articles = [];
    for (const article of row['articles']) {
      if (!object(article)) return null;
      const count = partFigure(article['quantity']);
      if (
        !sku(article['sku']) ||
        !revision(article['product_revision']) ||
        !count
      )
        return null;
      articles.push({
        sku: article['sku'],
        revision: article['product_revision'],
        pieces: count.value,
        unit: count.unit,
      });
    }
    shelves.push({ ...found, articles });
  }
  return { ...warehouse, shelves };
}

/** Every shelf of the company's warehouses (at most ten), with what lies on
 * each. */
export async function readAllShelves(
  call: OwnerCall,
): Promise<OwnerRead<WarehouseShelves[]>> {
  const list = await ownerRead(`${warehousesPath}?limit=10`, call, (raw) =>
    object(raw) && Array.isArray(raw['rows'])
      ? raw['rows'].flatMap((row) =>
          object(row) &&
          receiptId(row['id']) &&
          text(row['name'], 240) &&
          row['active'] !== false
            ? [
                {
                  warehouseId: row['id'],
                  code: text(row['code'], 32) ? row['code'] : row['name'],
                  name: row['name'],
                  primary: row['primary'] === true,
                },
              ]
            : [],
        )
      : null,
  );
  if (list.kind !== 'ok') return list;
  const all: WarehouseShelves[] = [];
  for (const { code, ...warehouse } of list.value) {
    const read = await ownerRead(
      `${warehousesPath}/${encodeURIComponent(warehouse.warehouseId)}/shelves`,
      call,
      (raw) => decodeShelves(raw, warehouse),
    );
    if (read.kind !== 'ok') return read;
    all.push(
      list.value.length > 1
        ? {
            ...read.value,
            shelves: read.value.shelves.map((row) => ({
              ...row,
              warehouse: code,
            })),
          }
        : read.value,
    );
  }
  return { kind: 'ok', value: all };
}

/** The shelves of the warehouse the company's orders are booked in. An older
 * Inventory does not name it: then the shelves of all. */
export async function readOrderShelves(
  call: OwnerCall,
): Promise<OwnerRead<WarehouseShelves[]>> {
  const read = await readAllShelves(call);
  if (read.kind !== 'ok') return read;
  const own = read.value.filter((warehouse) => warehouse.primary);
  return own.length ? { kind: 'ok', value: own } : read;
}

/** The shelf holding the most of an article, to propose it. */
export function fullestShelf(
  warehouses: WarehouseShelves[],
  article: string,
  articleRevision: string | null,
): string | null {
  let best: { id: string; pieces: number } | null = null;
  for (const warehouse of warehouses)
    for (const row of warehouse.shelves)
      for (const item of row.articles)
        if (
          item.sku === article &&
          item.revision === articleRevision &&
          item.pieces > (best?.pieces ?? 0)
        )
          best = { id: row.id, pieces: item.pieces };
  return best?.id ?? null;
}

/** The pieces of an article on each shelf, for a choice of where they come
 * from. */
export function shelvesHolding(
  warehouses: WarehouseShelves[],
  article: string,
  articleRevision: string | null,
): ShelfPieces[] {
  return warehouses.flatMap((warehouse) =>
    warehouse.shelves.flatMap((row) => {
      const item = row.articles.find(
        (entry) => entry.sku === article && entry.revision === articleRevision,
      );
      return item ? [{ ...row, pieces: item.pieces }] : [];
    }),
  );
}

function articleWarehouse(raw: unknown): ArticleShelves | null {
  if (!object(raw) || !receiptId(raw['warehouse_id'])) return null;
  const stock = partFigure(raw['in_stock']);
  if (!stock) return null;
  const { value: physical, unit } = stock;
  const pieces = (value: unknown) => {
    const figure = partFigure(value);
    return figure?.unit === unit ? figure.value : null;
  };
  const available = pieces(raw['available']);
  const reserved = pieces(raw['reserved']);
  const unshelved = pieces(raw['unshelved']);
  if (
    available === null ||
    reserved === null ||
    unshelved === null ||
    !Array.isArray(raw['shelves'])
  )
    return null;
  const shelves: ShelfPieces[] = [];
  for (const row of raw['shelves']) {
    const found = shelf(row);
    const count = object(row) ? pieces(row['quantity']) : null;
    if (!found || count === null) return null;
    shelves.push({ ...found, pieces: count });
  }
  // The shelves and "no shelf" add up to the physical stock.
  const total = shelves.reduce((sum, row) => sum + row.pieces, unshelved);
  return exact(total) === physical
    ? {
        warehouseId: raw['warehouse_id'],
        unit,
        physical,
        reserved,
        available,
        shelves,
        unshelved,
      }
    : null;
}

/** The article's stock per warehouse with its pieces per shelf. An article
 * never received has no stock (`missing`). */
export function readArticleShelves(
  article: string,
  articleRevision: string | null,
  call: OwnerCall,
) {
  const query = new URLSearchParams({ sku: article });
  if (articleRevision) query.set('product_revision', articleRevision);
  return ownerRead(`/v1/inventory/article-stock?${query}`, call, (raw) => {
    if (
      !object(raw) ||
      raw['sku'] !== article ||
      raw['product_revision'] !== articleRevision ||
      !Array.isArray(raw['warehouses']) ||
      raw['warehouses'].length > 10
    )
      return null;
    const rows = raw['warehouses'].map(articleWarehouse);
    return rows.every((row) => row !== null)
      ? (rows as ArticleShelves[])
      : null;
  });
}

export interface ShelfMove {
  sku: string;
  revision: string | null;
  warehouseId: string;
  /** null: what lies on no shelf yet. */
  from: string | null;
  to: string;
  quantity: PartQuantity;
}

/** Move pieces between shelves. The command ID makes a repeat after a lost
 * answer return the recorded move. */
export function moveOnShelves(
  commandId: string,
  move: ShelfMove,
  call: OwnerCall,
) {
  return ownerWrite(
    '/v1/inventory/shelf-moves',
    {
      command_id: commandId,
      sku: move.sku,
      product_revision: move.revision,
      warehouse_id: move.warehouseId,
      ...(move.from ? { from_location_id: move.from } : {}),
      to_location_id: move.to,
      quantity: move.quantity,
    },
    call,
    // The answer is the article's shelves after the move; the page reads
    // the stock again for the figures.
    (raw) => (object(raw) && raw['sku'] === move.sku ? true : null),
  );
}
