import { decodeTags } from './tag-values';
import { actorName } from './actor-name';
import {
  amountIn,
  exact,
  isUnit,
  partQuantity,
  usedQuantity,
} from './part-quantity';
import { priceBreakFrom, type CheaperBreak } from './price-breaks';
import {
  ownerRead,
  ownerWrite,
  type OwnerRead,
  type OwnerWrite,
} from './owner-client';

// Purchasing for a confirmed Sales order (core#660, procurement 1.14.0):
// what is missing, the proposal per preferred supplier, drafts, and the
// order purchase orders with issue and cancellation. Purchase orders for
// stock (core#717/#720/#721) have no Sales order; their text lines name
// no article.
export const orderPurchasingGrants = {
  read: 'procurement.purchase-order.read',
  reservation: 'inventory.reservation.read',
  article: 'master-data.article.read',
  partner: 'master-data.partner.read',
  draft: 'procurement.purchase-order.draft.write',
  issue: 'procurement.purchase-order.issue',
  confirm: 'procurement.purchase-order.confirmation.write',
  receive: 'inventory.purchase-receipt.write',
} as const;

/** Purchasing sub-areas for stock: the reorder proposal and a stated order. */
export const reorderRoute = '/purchasing/reorder';
export const stockOrderRoute = '/purchasing/new-order';

const root = '/v1/procurement';
const idPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isId = (value: unknown): value is string =>
  typeof value === 'string' && idPattern.test(value);
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const isDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const isInstant = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 40 &&
  /^\d{4}-\d{2}-\d{2}T/.test(value) &&
  !Number.isNaN(Date.parse(value));
const currency = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value);

function money(value: unknown, code: string): string | null {
  return object(value) &&
    value['currency'] === code &&
    typeof value['amount'] === 'string' &&
    /^(?:0|[1-9]\d{0,17})(?:\.\d{1,3})?$/.test(value['amount'])
    ? value['amount']
    : null;
}

// The price applies per `per` of the line's unit: 1, or a larger whole basis
// such as 100 EA or 100 M when the supplier quotes it that way.
function unitPrice(
  value: unknown,
  code: string,
  unit: string,
): { amount: string; per: string } | null {
  const per = object(value) ? value['per'] : null;
  return object(value) &&
    value['currency'] === code &&
    typeof value['amount'] === 'string' &&
    /^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/.test(value['amount']) &&
    object(per) &&
    typeof per['value'] === 'string' &&
    /^[1-9]\d{0,17}$/.test(per['value']) &&
    per['unit'] === unit
    ? { amount: value['amount'], per: per['value'] }
    : null;
}

function part(value: Record<string, unknown>) {
  const { sku, product_revision: revision } = value;
  return typeof sku === 'string' &&
    /^[A-Z0-9-]{1,32}$/.test(sku) &&
    (revision === null ||
      (typeof revision === 'string' && /^[A-Za-z0-9._-]{1,32}$/.test(revision)))
    ? { sku, revision: revision as string | null }
    : null;
}

export type AvailabilityPart = NonNullable<ReturnType<typeof decodePart>>;
function decodePart(value: unknown) {
  if (!object(value)) return null;
  const key = part(value);
  const lineIds = value['line_ids'];
  const needed = partQuantity(value['needed']);
  if (!needed) return null;
  const { unit } = needed;
  const count = (key: string) => amountIn(value[key], unit);
  const inStock = value['in_stock'] === null ? null : count('in_stock');
  const available = count('available');
  const reserved = count('reserved');
  // Built by this order's open assembly orders instead of bought (1.25.0).
  const inAssembly =
    value['in_assembly'] === undefined ? '0' : count('in_assembly');
  const drafted = count('drafted');
  const ordered = count('ordered');
  const missing = count('missing');
  if (
    !key ||
    !Array.isArray(lineIds) ||
    !lineIds.length ||
    !lineIds.every(isId) ||
    (value['in_stock'] !== null && inStock === null) ||
    available === null ||
    reserved === null ||
    inAssembly === null ||
    drafted === null ||
    ordered === null ||
    missing === null
  )
    return null;
  return {
    ...key,
    lineIds: lineIds as string[],
    /** Of all figures here. */
    unit,
    needed: needed.value,
    inStock,
    available,
    reserved,
    inAssembly,
    drafted,
    ordered,
    missing,
  };
}

export type Availability = NonNullable<ReturnType<typeof decodeAvailability>>;
export function decodeAvailability(value: unknown, orderId: string) {
  if (
    !object(value) ||
    value['sales_order_id'] !== orderId ||
    (value['order_state'] !== 'active' &&
      value['order_state'] !== 'cancelled') ||
    typeof value['blocked'] !== 'boolean' ||
    !Array.isArray(value['parts'])
  )
    return null;
  const parts = value['parts'].map(decodePart);
  if (parts.some((entry) => !entry)) return null;
  return {
    orderState: value['order_state'],
    blocked: value['blocked'],
    /** The order as Inventory knows it; `null` when it cannot say. */
    salesRevision:
      typeof value['sales_revision'] === 'number'
        ? value['sales_revision']
        : null,
    parts: parts as AvailabilityPart[],
  };
}

const unresolvedReasons = [
  'unknown_article',
  'discontinued',
  'assembled',
  'incompatible_version',
  'no_preferred_supplier',
  'supplier_unavailable',
  'no_purchase_price',
  'purchase_price_withheld',
  'price_unit_mismatch',
] as const;
export type UnresolvedReason = (typeof unresolvedReasons)[number];

export type UnresolvedPart = NonNullable<ReturnType<typeof decodeUnresolved>>;
export function decodeUnresolved(value: unknown) {
  if (!object(value)) return null;
  const key = part(value);
  const missing = partQuantity(value['missing']);
  const reason = value['reason'];
  const name = value['name'];
  return key &&
    missing &&
    (name === null || text(name)) &&
    unresolvedReasons.includes(reason as UnresolvedReason)
    ? {
        ...key,
        name: name as string | null,
        missing: missing.value,
        unit: missing.unit,
        reason: reason as UnresolvedReason,
      }
    : null;
}

function decodeSupplier(value: unknown) {
  return object(value) &&
    isId(value['id']) &&
    typeof value['code'] === 'string' &&
    /^[A-Z0-9-]{1,32}$/.test(value['code']) &&
    text(value['name'], 120)
    ? { id: value['id'], code: value['code'], name: value['name'] }
    : null;
}

// Procurement leaves every price out for a reader who may not see purchase
// prices, and the order says so (procurement 2.0); then they are null.
const pricesWithheld = (order: Record<string, unknown>) =>
  order['prices_withheld'] === true;

function decodeLine(
  value: unknown,
  code: string,
  textAllowed = false,
  withheld = false,
) {
  if (!object(value)) return null;
  // A text line (bought, never stocked) names no article.
  const textLine =
    textAllowed &&
    value['sku'] === undefined &&
    value['product_revision'] === undefined;
  const key = textLine ? { sku: null, revision: null } : part(value);
  const quantity = partQuantity(value['quantity']);
  const unit = quantity?.unit ?? 'EA';
  const price = unitPrice(value['unit_price'], code, unit);
  const net = money(value['net'], code);
  const lead = value['lead_time_days'];
  // The supplier's own article number, a snapshot on the line (core#722).
  const supplierNumber = value['supplier_article_number'];
  // The ordered article version (core#753); older lines have none.
  const version = decodeLineVersion(value['article_version']);
  return key &&
    version !== false &&
    (supplierNumber === undefined || text(supplierNumber, 64)) &&
    text(value['name']) &&
    quantity &&
    quantity.value !== '0' &&
    (withheld || (price !== null && net !== null)) &&
    Number.isInteger(lead) &&
    (lead as number) >= 0 &&
    (lead as number) <= 365
    ? {
        ...key,
        name: value['name'] as string,
        quantity: quantity.value,
        unit,
        /** null, like `net`, for someone who may not see purchase prices. */
        unitPrice: price?.amount ?? null,
        pricePer: price?.per ?? '1',
        net,
        leadTimeDays: lead as number,
        supplierArticleNumber: (supplierNumber as string | undefined) ?? null,
        version: version as LineVersion | null,
        // The purchase quantity break that priced the line (core#803).
        priceBreakFrom: priceBreakFrom(value['price_break_from'], unit),
        cheaperBreak: decodeCheaperBreak(value['cheaper_break'], code, unit),
        packed: decodePacked(value['packed'], unit),
      }
    : null;
}

// Procurement's hint that buying a higher break's quantity costs less
// overall. A hint it reports in a shape this Workspace cannot read is left
// out; the line itself stays as priced.
function decodeCheaperBreak(
  value: unknown,
  code: string,
  unit: string,
): CheaperBreak | null {
  if (!object(value)) return null;
  const from = amountIn(value['from'], unit);
  const price = unitPrice(value['unit_price'], code, unit);
  const net = money(value['net'], code);
  return from && from !== '0' && price && net !== null
    ? { from, unitPrice: price.amount, pricePer: price.per, net }
    : null;
}

/** A quantity in the article's purchase unit: 1 carton of 100 pieces, for the
 * 40 that were needed (procurement 1.34), or a ring of 100 metres. */
export interface PackedQuantity {
  quantity: string;
  unit: string;
  piecesPerUnit: string;
  /** What the article is counted in. */
  stockUnit: string;
  needed: string;
}
function decodePacked(
  value: unknown,
  stockUnit: string,
): PackedQuantity | null {
  if (!object(value) || !object(value['quantity'])) return null;
  const { value: quantity, unit } = value['quantity'];
  const piecesPerUnit = amountIn(value['pieces_per_unit'], stockUnit);
  const needed = amountIn(value['needed'], stockUnit);
  return typeof quantity === 'string' &&
    /^[1-9]\d{0,9}$/.test(quantity) &&
    isUnit(unit) &&
    piecesPerUnit !== null &&
    needed !== null
    ? { quantity, unit, piecesPerUnit, stockUnit, needed }
    : null;
}

/** The article versions an order's lines order, for the supplier mail. */
export function orderedVersions(lines: { version: LineVersion | null }[]) {
  return lines.flatMap((line) => (line.version ? [line.version] : []));
}

/** The article version a line orders, as Procurement keeps it on the line. */
export interface LineVersion {
  articleId: string;
  versionId: string;
  /** `v1.1`. */
  label: string;
}
function decodeLineVersion(
  value: unknown,
  labelPattern = /^v\d{1,6}\.\d{1,6}$/,
): LineVersion | null | false {
  if (value === undefined || value === null) return null;
  return object(value) &&
    isId(value['article_id']) &&
    isId(value['version_id']) &&
    typeof value['label'] === 'string' &&
    value['label'].length <= 16 &&
    labelPattern.test(value['label'])
    ? {
        articleId: value['article_id'],
        versionId: value['version_id'],
        label: value['label'],
      }
    : false;
}
/** A line of a purchase order; text lines have no SKU. */
export type PurchaseLine = NonNullable<ReturnType<typeof decodeLine>>;
/** A proposed line always names an article. */
export type ProposedLine = PurchaseLine & { sku: string };

function decodeLines(
  value: unknown,
  code: string,
  textAllowed = false,
  withheld = false,
) {
  if (!Array.isArray(value) || !value.length) return null;
  const lines = value.map((line) =>
    decodeLine(line, code, textAllowed, withheld),
  );
  return lines.some((line) => !line) ? null : (lines as PurchaseLine[]);
}

export function decodeProposedOrder(order: unknown) {
  if (!object(order) || !currency(order['currency'])) return null;
  const code = order['currency'];
  const supplier = decodeSupplier(order['supplier']);
  const total = money(order['total'], code);
  const withheld = pricesWithheld(order);
  const lines = decodeLines(order['lines'], code, false, withheld);
  return supplier &&
    (withheld || total !== null) &&
    lines &&
    isDate(order['expected_date'])
    ? {
        supplier,
        currency: code,
        expectedDate: order['expected_date'],
        total,
        lines: lines as ProposedLine[],
      }
    : null;
}
export type ProposedOrder = NonNullable<ReturnType<typeof decodeProposedOrder>>;

export type Proposal = NonNullable<ReturnType<typeof decodeProposal>>;
export function decodeProposal(value: unknown, orderId: string) {
  if (
    !object(value) ||
    value['sales_order_id'] !== orderId ||
    !Array.isArray(value['purchase_orders']) ||
    !Array.isArray(value['unresolved'])
  )
    return null;
  const orders = value['purchase_orders'].map(decodeProposedOrder);
  const unresolved = value['unresolved'].map(decodeUnresolved);
  if (orders.some((order) => !order) || unresolved.some((entry) => !entry))
    return null;
  return {
    purchaseOrders: orders as ProposedOrder[],
    unresolved: unresolved as UnresolvedPart[],
  };
}

const orderStates = [
  'draft',
  'issued',
  'partly_received',
  'received',
  'cancelled',
] as const;
export type OrderPurchaseState = (typeof orderStates)[number];

// Received so far per line (Procurement 1.15, core#664); older owners
// report no line IDs and no received quantities.
function decodeReceivedLines(value: unknown, lines: PurchaseLine[]) {
  if (!Array.isArray(value)) return null;
  const received = value.map((line: unknown, index) => {
    if (!object(line)) return null;
    const id = line['line_id'];
    const total = line['received'];
    if (total === undefined)
      return id === undefined || isId(id)
        ? { lineId: (id as string | undefined) ?? null, received: null }
        : null;
    const amount = amountIn(total, lines[index]?.unit ?? 'EA');
    return isId(id) &&
      amount !== null &&
      +amount <= +(lines[index]?.quantity ?? 0)
      ? { lineId: id, received: amount }
      : null;
  });
  const known = received.filter((line) => line !== null);
  return known.length === lines.length
    ? lines.map((line, index) => ({ ...line, ...known[index] }))
    : null;
}

function decodeConfirmation(value: unknown, lineIds: (string | null)[]) {
  if (value === undefined || value === null) return null;
  if (
    !object(value) ||
    !isDate(value['delivery_date']) ||
    !isInstant(value['confirmed_at']) ||
    (value['supplier_reference'] !== null &&
      !text(value['supplier_reference'], 64)) ||
    !Array.isArray(value['lines']) ||
    value['lines'].length > 50
  )
    return undefined;
  const lines = value['lines'].map((line: unknown) =>
    object(line) &&
    isId(line['line_id']) &&
    lineIds.includes(line['line_id']) &&
    isDate(line['delivery_date'])
      ? { lineId: line['line_id'], deliveryDate: line['delivery_date'] }
      : null,
  );
  if (lines.some((line) => !line)) return undefined;
  const mail = value['mail_id'];
  if (mail !== undefined && mail !== null && !text(mail, 64)) return undefined;
  return {
    deliveryDate: value['delivery_date'],
    supplierReference: value['supplier_reference'] as string | null,
    /** The mail the confirmation came with, when it came by mail. */
    mailId: (mail as string | undefined) ?? null,
    lines: lines as { lineId: string; deliveryDate: string }[],
    confirmedAt: value['confirmed_at'],
    ...stepActor(value, 'confirmed_by'),
  };
}

const dueSources = ['confirmed', 'expected'] as const;
type DueSource = (typeof dueSources)[number];

export type OrderPurchaseOrder = NonNullable<
  ReturnType<typeof decodeOrderPurchaseOrder>
>;
export function decodeOrderPurchaseOrder(value: unknown) {
  if (!object(value) || !currency(value['currency'])) return null;
  const code = value['currency'];
  const state = value['state'];
  const number = value['purchase_order_number'];
  const revision = value['revision'];
  const supplier = decodeSupplier(value['supplier']);
  const total = money(value['total'], code);
  const purchaseLines = decodeLines(
    value['lines'],
    code,
    true,
    pricesWithheld(value),
  );
  const lines = purchaseLines
    ? decodeReceivedLines(value['lines'], purchaseLines)
    : null;
  const confirmation = lines
    ? decodeConfirmation(
        value['confirmation'],
        lines.map((line) => line.lineId),
      )
    : undefined;
  const cancellation = value['cancellation'];
  const issuedAt = value['issued_at'];
  if (
    !isId(value['purchase_order_id']) ||
    (value['sales_order_id'] !== null && !isId(value['sales_order_id'])) ||
    !orderStates.includes(state as OrderPurchaseState) ||
    confirmation === undefined ||
    (number !== null &&
      !(typeof number === 'string' && /^PO-\d{8,19}$/.test(number))) ||
    !Number.isSafeInteger(revision) ||
    (revision as number) < 1 ||
    !supplier ||
    (total === null && !pricesWithheld(value)) ||
    !lines ||
    !isDate(value['expected_date']) ||
    !isDate(value['due_date']) ||
    !dueSources.includes(value['due_date_source'] as DueSource) ||
    typeof value['overdue'] !== 'boolean' ||
    !isInstant(value['created_at']) ||
    (issuedAt !== null && !isInstant(issuedAt)) ||
    (cancellation !== null &&
      !(
        object(cancellation) &&
        text(cancellation['reason'], 500) &&
        isInstant(cancellation['cancelled_at'])
      )) ||
    (state === 'cancelled') !== (cancellation !== null) ||
    // Numbered on issue: a draft has none, a cancelled draft never got one.
    (state !== 'cancelled' && (state === 'draft') !== (number === null))
  )
    return null;
  return {
    id: value['purchase_order_id'],
    tags: decodeTags(value['tags']),
    number: number as string | null,
    /** null: a purchase order for stock. */
    salesOrderId: value['sales_order_id'] as string | null,
    /** The Sales order a purchase order for stock counts towards. */
    forSalesOrderId: isId(value['for_sales_order_id'])
      ? value['for_sales_order_id']
      : null,
    revision: revision as number,
    state: state as OrderPurchaseState,
    supplier,
    currency: code,
    /** null for someone who may not see purchase prices. */
    total,
    expectedDate: value['expected_date'],
    /** The one date every reader shows: the supplier's confirmed date when
     * there is one, else the expected date (core#663). */
    dueDate: value['due_date'] as string,
    dueSource: value['due_date_source'] as DueSource,
    overdue: value['overdue'],
    lines: lines.map((line, index) => {
      const due = (value['lines'] as Record<string, unknown>[])[index]?.[
        'due_date'
      ];
      return {
        ...line,
        dueDate: isDate(due) ? due : (value['due_date'] as string),
      };
    }),
    confirmation,
    issuedAt: issuedAt as string | null,
    ...stepActor(value, 'issued_by'),
    cancellation: object(cancellation)
      ? {
          reason: cancellation['reason'] as string,
          cancelledAt: cancellation['cancelled_at'] as string,
          ...stepActor(cancellation, 'cancelled_by'),
        }
      : null,
  };
}

/** Who did a step (`<key>` and `<key>_name`), as Procurement recorded it
 * (core#699); both absent on older steps. */
function stepActor(value: Record<string, unknown>, key: string) {
  const id = value[key];
  return {
    by: isId(id) ? id : null,
    byName: actorName(value[`${key}_name`]),
  };
}

export type PurchasingRead<T> = OwnerRead<T>;
export type PurchasingWrite<T> = OwnerWrite<T>;

const salesOrderPath = (id: string) =>
  `${root}/sales-orders/${encodeURIComponent(id)}`;

export function readAvailability(
  orderId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${salesOrderPath(orderId)}/availability`,
    { headers, signal },
    (body) => decodeAvailability(body, orderId),
  );
}

export function readProposal(
  orderId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${salesOrderPath(orderId)}/purchase-proposal`,
    { headers, signal },
    (body) => decodeProposal(body, orderId),
  );
}

export function createDrafts(
  orderId: string,
  commandId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `${salesOrderPath(orderId)}/purchase-orders`,
    { command_id: commandId },
    { headers, signal },
    (body) => {
      if (
        !object(body) ||
        body['sales_order_id'] !== orderId ||
        body['command_id'] !== commandId ||
        !Array.isArray(body['purchase_orders'])
      )
        return null;
      const orders = body['purchase_orders'].map(decodeOrderPurchaseOrder);
      return orders.every(
        (order) => order?.salesOrderId === orderId && order.state === 'draft',
      )
        ? (orders as OrderPurchaseOrder[])
        : null;
    },
  );
}

export function listOrderPurchaseOrders(
  filter: {
    salesOrderId?: string;
    supplierId?: string;
    /** Only the issued order with this number. */
    number?: string;
    /** Only orders with a line of this article. */
    sku?: string;
    state?: OrderPurchaseState;
    overdue?: boolean;
    unconfirmed?: boolean;
    tag?: string;
    after?: string;
    limit?: number;
  },
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const limit = filter.limit ?? 50;
  const query = new URLSearchParams({ limit: String(limit) });
  if (filter.salesOrderId) query.set('sales_order_id', filter.salesOrderId);
  if (filter.supplierId) query.set('supplier_id', filter.supplierId);
  if (filter.number) query.set('purchase_order_number', filter.number);
  if (filter.sku) query.set('sku', filter.sku);
  if (filter.state) query.set('state', filter.state);
  if (filter.overdue) query.set('overdue', 'true');
  if (filter.unconfirmed) query.set('unconfirmed', 'true');
  if (filter.tag) query.set('tag', filter.tag);
  if (filter.after) query.set('after', filter.after);
  return ownerRead(
    `${root}/order-purchase-orders?${query}`,
    { headers, signal },
    (body) => {
      if (
        !object(body) ||
        !Array.isArray(body['items']) ||
        body['items'].length > limit
      )
        return null;
      const items = body['items'].map(decodeOrderPurchaseOrder);
      const next = body['next_cursor'];
      if (
        items.some(
          (item) =>
            !item ||
            (filter.salesOrderId &&
              item.salesOrderId !== filter.salesOrderId &&
              item.forSalesOrderId !== filter.salesOrderId) ||
            (filter.supplierId && item.supplier.id !== filter.supplierId) ||
            (filter.number && item.number !== filter.number) ||
            (filter.sku &&
              !item.lines.some((line) => line.sku === filter.sku)) ||
            (filter.state && item.state !== filter.state) ||
            (filter.overdue && !item.overdue) ||
            (filter.unconfirmed &&
              (item.confirmation !== null ||
                (item.state !== 'issued' && item.state !== 'partly_received'))),
        ) ||
        (next !== null && !isId(next))
      )
        return null;
      return {
        items: items as OrderPurchaseOrder[],
        next: next as string | null,
      };
    },
  );
}

function orderCommand(
  order: OrderPurchaseOrder,
  segment: 'issue' | 'cancellation' | 'supplier-confirmation',
  body: Record<string, unknown>,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `${root}/order-purchase-orders/${encodeURIComponent(order.id)}/${segment}`,
    { ...body, expected_revision: order.revision },
    { headers, signal },
    (value) => {
      const saved = decodeOrderPurchaseOrder(value);
      return saved?.id === order.id && saved.revision === order.revision + 1
        ? saved
        : null;
    },
  );
}

/** Every issued order that still waits for goods, the earliest due first. */
export async function waitingPurchaseOrders(
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<PurchasingRead<OrderPurchaseOrder[]>> {
  const orders: OrderPurchaseOrder[] = [];
  for (const state of ['issued', 'partly_received'] as const) {
    let after: string | undefined;
    do {
      const page = await listOrderPurchaseOrders(
        { state, after },
        headers,
        signal,
      );
      if (page.kind !== 'ok') return page;
      orders.push(...page.value.items);
      after = page.value.next ?? undefined;
    } while (after);
  }
  orders.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return { kind: 'ok', value: orders };
}

/** Text lines, such as a repair, never come into the warehouse. */
export const bringsGoods = (order: OrderPurchaseOrder) =>
  order.lines.some((line) => line.sku !== null);

/** The printed order (A4 PDF) of an issued or cancelled purchase order. */
export const orderPurchasePdfPath = (order: OrderPurchaseOrder) =>
  `${root}/order-purchase-orders/${encodeURIComponent(order.id)}/pdf`;

export function issueOrderPurchaseOrder(
  order: OrderPurchaseOrder,
  commandId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return orderCommand(
    order,
    'issue',
    { command_id: commandId },
    headers,
    signal,
  );
}

export function cancelOrderPurchaseOrder(
  order: OrderPurchaseOrder,
  commandId: string,
  reason: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return orderCommand(
    order,
    'cancellation',
    { command_id: commandId, reason },
    headers,
    signal,
  );
}

/** Record the supplier's order confirmation of an issued or partly received
 * order; the delivery date applies to every line. */
export function confirmOrderPurchaseOrder(
  order: OrderPurchaseOrder,
  commandId: string,
  confirmation: { deliveryDate: string; supplierReference: string | null },
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return orderCommand(
    order,
    'supplier-confirmation',
    {
      command_id: commandId,
      delivery_date: confirmation.deliveryDate,
      ...(confirmation.supplierReference
        ? { supplier_reference: confirmation.supplierReference }
        : {}),
    },
    headers,
    signal,
  );
}

// Goods receipt in Inventory for an issued order purchase order (core#664).
const receiptLine = (value: unknown) => {
  if (!object(value) || !isId(value['line_id'])) return null;
  const key = part(value);
  return key ? { lineId: value['line_id'], ...key } : null;
};

// Inventory carries the ordered version on expected and booked goods only.
function receiptArticle(value: Record<string, unknown>) {
  const line = receiptLine(value);
  const version = decodeLineVersion(
    value['article_version'],
    /^v[1-9]\d*\.(0|[1-9]\d*)$/,
  );
  return line && version !== false ? { ...line, version } : null;
}

export type ReceiptLine = NonNullable<
  ReturnType<typeof decodeReceiptStatusLine>
>;
function decodeReceiptStatusLine(value: unknown) {
  if (!object(value)) return null;
  const line = receiptArticle(value);
  if (!line) return null;
  const ordered = partQuantity(value['ordered']);
  if (!ordered) return null;
  const { unit } = ordered;
  const received = amountIn(value['received'], unit);
  const open = amountIn(value['open'], unit);
  return received !== null &&
    open !== null &&
    exact(+received + +open) === +ordered.value
    ? {
        ...line,
        unit,
        ordered: ordered.value,
        received,
        open,
        lotTracked: value['lot_tracked'] === true,
      }
    : null;
}

function decodeAllocation(value: unknown) {
  const line = receiptLine(value);
  if (!line || !object(value) || !isId(value['sales_order_id'])) return null;
  const quantity = usedQuantity(value['quantity']);
  const date = value['delivery_date'];
  return quantity && (date === null || isDate(date))
    ? {
        ...line,
        salesOrderId: value['sales_order_id'],
        quantity: quantity.value,
        unit: quantity.unit,
        deliveryDate: date as string | null,
      }
    : null;
}

export type PurchaseReceipt = NonNullable<ReturnType<typeof decodeReceipt>>;
function decodeReceipt(value: unknown, purchaseOrderId: string) {
  if (
    !object(value) ||
    !isId(value['receipt_id']) ||
    value['purchase_order_id'] !== purchaseOrderId ||
    !isInstant(value['recorded_at']) ||
    !Array.isArray(value['lines']) ||
    !value['lines'].length ||
    // A line split over shelves counts once per shelf.
    value['lines'].length > 100 ||
    !Array.isArray(value['allocations'])
  )
    return null;
  const lines = value['lines'].map((line: unknown) => {
    if (!object(line)) return null;
    const key = receiptArticle(line);
    if (!key) return null;
    const quantity = partQuantity(line['quantity']);
    if (!quantity) return null;
    const { unit } = quantity;
    const total = amountIn(line['received_total'], unit);
    const ordered = amountIn(line['ordered'], unit);
    return total !== null && ordered !== null
      ? {
          ...key,
          quantity: quantity.value,
          unit,
          receivedTotal: total,
          ordered,
          lot: typeof line['lot'] === 'string' ? line['lot'] : null,
        }
      : null;
  });
  const allocations = value['allocations'].map(decodeAllocation);
  if (lines.some((line) => !line) || allocations.some((entry) => !entry))
    return null;
  return {
    id: value['receipt_id'],
    recordedAt: value['recorded_at'],
    // Who booked it (core#748); absent on older receipts.
    ...stepActor(value, 'recorded_by'),
    lines: lines as NonNullable<(typeof lines)[number]>[],
    allocations: allocations as NonNullable<(typeof allocations)[number]>[],
  };
}

export type ReceiptStatus = NonNullable<ReturnType<typeof decodeReceiptStatus>>;
function decodeReceiptStatus(value: unknown, purchaseOrderId: string) {
  if (
    !object(value) ||
    value['purchase_order_id'] !== purchaseOrderId ||
    !['open', 'received', 'cancelled'].includes(value['state'] as string) ||
    !Array.isArray(value['lines']) ||
    value['lines'].length > 50 ||
    !Array.isArray(value['receipts']) ||
    value['receipts'].length > 100
  )
    return null;
  const lines = value['lines'].map(decodeReceiptStatusLine);
  const receipts = value['receipts'].map((receipt: unknown) =>
    decodeReceipt(receipt, purchaseOrderId),
  );
  if (lines.some((line) => !line) || receipts.some((receipt) => !receipt))
    return null;
  const number = value['purchase_order_number'];
  const expected = value['expected_date'];
  return {
    state: value['state'] as 'open' | 'received' | 'cancelled',
    number: typeof number === 'string' ? number : null,
    expectedDate: isDate(expected) ? expected : null,
    lines: lines as ReceiptLine[],
    receipts: receipts as PurchaseReceipt[],
  };
}

const receiptsPath = (purchaseOrderId: string) =>
  `/v1/inventory/purchase-orders/${encodeURIComponent(purchaseOrderId)}/receipts`;

export function readReceipts(
  purchaseOrderId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(receiptsPath(purchaseOrderId), { headers, signal }, (body) =>
    decodeReceiptStatus(body, purchaseOrderId),
  );
}

/** One purchase order raised for a Sales order or for stock, by its ID or,
 * since core#855, by its PO number. */
export function readOrderPurchaseOrder(
  reference: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const byNumber = /^PO-\d{8,19}$/.test(reference);
  return ownerRead(
    `${root}/order-purchase-orders/${byNumber ? 'by-number/' : ''}${encodeURIComponent(reference)}`,
    { headers, signal },
    (body) => {
      const order = decodeOrderPurchaseOrder(body);
      return (byNumber ? order?.number : order?.id) === reference
        ? order
        : null;
    },
  );
}

/** Book received goods; the command ID is the receipt ID, so a repeated
 * command after an unknown answer returns the recorded receipt. */
export function receiveGoods(
  purchaseOrderId: string,
  commandId: string,
  lines: {
    lineId: string;
    quantity: string;
    unit: string;
    shelf?: string | null;
    lot?: string | null;
  }[],
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    receiptsPath(purchaseOrderId),
    {
      command_id: commandId,
      lines: lines.map((line) => ({
        line_id: line.lineId,
        quantity: { value: line.quantity, unit: line.unit },
        // The shelf the goods go onto (core#860); none leaves them unshelved.
        ...(line.shelf ? { location_id: line.shelf } : {}),
        ...(line.lot ? { lot: line.lot } : {}),
      })),
    },
    { headers, signal },
    (body) => {
      const receipt = decodeReceipt(body, purchaseOrderId);
      return receipt?.id === commandId ? receipt : null;
    },
  );
}

// Reorder to the minimum stock (core#717/#720): the articles below their
// minimum and the proposed purchase orders for stock per preferred supplier.
function decodeReorderArticle(value: unknown) {
  if (!object(value)) return null;
  const key = part(value);
  const reorder = partQuantity(value['reorder']);
  if (!reorder) return null;
  const { unit } = reorder;
  const count = (field: string) => amountIn(value[field], unit);
  const figures = {
    minimum: count('minimum_stock'),
    available: count('available'),
    onOrder: count('on_order'),
    drafted: count('drafted'),
    waiting: count('waiting'),
    reorder: reorder.value,
  };
  return key &&
    text(value['name']) &&
    Object.values(figures).every((figure) => figure !== null)
    ? {
        ...key,
        name: value['name'] as string,
        unit,
        ...(figures as Record<keyof typeof figures, string>),
      }
    : null;
}
export type ReorderArticle = NonNullable<
  ReturnType<typeof decodeReorderArticle>
>;

export type ReorderProposal = NonNullable<
  ReturnType<typeof decodeReorderProposal>
>;
export function decodeReorderProposal(value: unknown) {
  if (
    !object(value) ||
    typeof value['complete'] !== 'boolean' ||
    !Array.isArray(value['articles']) ||
    value['articles'].length > 200 ||
    !Array.isArray(value['purchase_orders']) ||
    !Array.isArray(value['unresolved'])
  )
    return null;
  const articles = value['articles'].map(decodeReorderArticle);
  const orders = value['purchase_orders'].map(decodeProposedOrder);
  const unresolved = value['unresolved'].map(decodeUnresolved);
  if (
    articles.some((entry) => !entry) ||
    orders.some((entry) => !entry) ||
    unresolved.some((entry) => !entry)
  )
    return null;
  return {
    complete: value['complete'],
    articles: articles as ReorderArticle[],
    purchaseOrders: orders as ProposedOrder[],
    unresolved: unresolved as UnresolvedPart[],
  };
}

export function readReorderProposal(
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${root}/reorder-proposal`,
    { headers, signal },
    decodeReorderProposal,
  );
}

/** The drafts for stock a command created, and what it could not buy. */
export function createStockDrafts(
  path: string,
  command: { command_id: string },
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(path, command, { headers, signal }, (body) => {
    if (
      !object(body) ||
      body['command_id'] !== command.command_id ||
      !Array.isArray(body['purchase_orders']) ||
      !Array.isArray(body['unresolved'])
    )
      return null;
    const orders = body['purchase_orders'].map(decodeOrderPurchaseOrder);
    const unresolved = body['unresolved'].map(decodeUnresolved);
    return orders.every(
      (order) => order?.salesOrderId === null && order.state === 'draft',
    ) && unresolved.every(Boolean)
      ? {
          purchaseOrders: orders as OrderPurchaseOrder[],
          unresolved: unresolved as UnresolvedPart[],
        }
      : null;
  });
}

/** Saves the current reorder proposal as drafts for stock; nothing is sent
 * to a supplier. */
export const createReorderDrafts = (
  commandId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) =>
  createStockDrafts(
    `${root}/reorder-purchase-orders`,
    { command_id: commandId },
    headers,
    signal,
  );

/** A line of a purchase order for stock: an article by SKU, or a text line
 * that is bought but never stocked. Prices are EUR per piece, or per one of
 * the line's unit. */
export type StockOrderLine =
  | { sku: string; quantity: string; unit: string; unitPrice?: string }
  | { text: string; quantity: string; unit: 'EA'; unitPrice: string };

/** Drafts one purchase order for stock with exactly the stated lines. */
export function createStockPurchaseOrder(
  commandId: string,
  supplierId: string,
  lines: StockOrderLine[],
  /** The Sales order whose costs it counts towards, if any. */
  forSalesOrder: string | null,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `${root}/order-purchase-orders`,
    {
      command_id: commandId,
      supplier_id: supplierId,
      ...(forSalesOrder ? { for_sales_order_id: forSalesOrder } : {}),
      lines: lines.map((line) => ({
        ...('sku' in line ? { sku: line.sku } : { text: line.text }),
        quantity: { value: line.quantity, unit: line.unit },
        ...(line.unitPrice
          ? {
              unit_price: {
                amount: line.unitPrice,
                currency: 'EUR',
                per: { value: '1', unit: line.unit },
              },
            }
          : {}),
      })),
    },
    { headers, signal },
    (body) => {
      const order = decodeOrderPurchaseOrder(body);
      return order?.salesOrderId === null &&
        order.state === 'draft' &&
        order.supplier.id === supplierId
        ? order
        : null;
    },
  );
}
