import { partQuantity, type PartQuantity } from './part-quantity';
import { readBoundedJson } from './bounded-json';
import { ownerRead, ownerRequest, type OwnerRead } from './owner-client';
import { isDirectoryId } from './sales-api';

// Supplier invoice verification in Procurement (procurement-v1.yaml 1.22.0,
// core#813): received e-invoices checked against the purchase order and
// the received quantities, then approved, disputed or marked paid. There is
// no ledger: nothing is posted. Procurement owns the check, the deviations,
// the status and the overdue flag; the browser shows them and sends only the
// person's confirmed decision.
export const supplierInvoicesRoute = '/purchasing/supplier-invoices';
const root = '/v1/procurement/supplier-invoices';
export const supplierInvoicePageSize = 50;

export const supplierInvoiceGrants = {
  read: 'procurement.supplier-invoice.read',
  receive: 'procurement.supplier-invoice.receive',
  approve: 'procurement.supplier-invoice.approve',
} as const;

export const supplierInvoiceStatuses = [
  'matched',
  'exception',
  'approved',
  'disputed',
  'paid',
] as const;
export type SupplierInvoiceStatus = (typeof supplierInvoiceStatuses)[number];

// List views: one status, the two waiting for a decision, or approved
// invoices past their due date.
export const supplierInvoiceViews = [
  'to-check',
  ...supplierInvoiceStatuses,
  'overdue',
] as const;
export type SupplierInvoiceView = (typeof supplierInvoiceViews)[number];
export function supplierInvoiceViewParam(params: {
  getAll(name: string): string[];
}) {
  const [view, ...duplicates] = params.getAll('view');
  return !duplicates.length &&
    supplierInvoiceViews.includes(view as SupplierInvoiceView)
    ? (view as SupplierInvoiceView)
    : null;
}
/** The owner's status filter for a view; the rest is narrowed here. */
export function viewStatus(view: SupplierInvoiceView | null) {
  if (view === 'overdue') return 'approved';
  return view && view !== 'to-check' ? view : null;
}
export function inView(
  invoice: { status: SupplierInvoiceStatus; overdue: boolean },
  view: SupplierInvoiceView | null,
) {
  if (!view) return true;
  if (view === 'to-check')
    return invoice.status === 'matched' || invoice.status === 'exception';
  if (view === 'overdue') return invoice.overdue;
  return invoice.status === view;
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;
const optionalText = (value: unknown) =>
  value === undefined || value === null || text(value);
const date = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const optionalDate = (value: unknown) =>
  value === undefined || value === null || date(value);
const instant = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 40 &&
  !Number.isNaN(Date.parse(value));
/** Decimal text as the invoice states it; never parsed into a float. */
const decimal = (value: unknown): value is string =>
  typeof value === 'string' && /^-?\d{1,18}(?:\.\d{1,10})?$/.test(value);
const optionalDecimal = (value: unknown) =>
  value === undefined || value === null || decimal(value);
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const maybe = <T>(value: unknown, check: (v: unknown) => v is T) =>
  check(value) ? value : undefined;

export type Step = { at: string; actorName: string | null };
function decodeStep(value: unknown): Step | null {
  return object(value) &&
    instant(value['at']) &&
    isDirectoryId(value['actor_id']) &&
    optionalText(value['actor_name'])
    ? {
        at: value['at'],
        actorName: (value['actor_name'] as string | undefined) ?? null,
      }
    : null;
}

export type InvoiceLine = {
  id: string;
  name: string;
  sellerItemId?: string;
  buyerItemId?: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  priceBasis: string;
  /** Charges of the line, or its discounts as a negative amount. */
  adjustment: string | undefined;
  net: string;
  vatPercent?: string;
};
export type CheckLine = {
  line: string;
  sku?: string;
  quantity: string;
  ordered?: PartQuantity;
  received?: PartQuantity;
  invoicedBefore?: string;
  orderedPrice?: string;
};
export type Deviation = { code: string; message: string; line?: string };
export type SupplierInvoice = {
  id: string;
  revision: number;
  status: SupplierInvoiceStatus;
  overdue: boolean;
  source: { kind: 'mail' | 'upload'; mailId?: string };
  file: { name: string; mediaType: string; size: number };
  invoice: {
    kind: 'invoice' | 'credit_note';
    number: string;
    issueDate: string;
    dueDate?: string;
    deliveryDate?: string;
    currency: string;
    orderReference?: string;
    seller: { name: string; vatId?: string };
    /** Whom the invoice is made out to. */
    buyer?: string;
    paymentTerms?: string;
    /** Skonto: less to pay until this day. */
    cashDiscount?: { percent: string; until: string };
    lines: InvoiceLine[];
    vat: {
      category: string;
      percent?: string;
      basis: string;
      amount: string;
    }[];
    totals: {
      lines: string;
      allowances?: string;
      charges?: string;
      net: string;
      vat: string;
      gross: string;
      prepaid?: string;
      due: string;
    };
  };
  check: {
    state: 'matched' | 'exception';
    purchaseOrder?: {
      id: string;
      number: string;
      supplier: { id: string; code: string; name: string };
    };
    lines: CheckLine[];
    deviations: Deviation[];
  };
  received: Step;
  decision:
    | (Step & {
        status: 'approved' | 'disputed';
        reason?: string;
        acceptedDeviations: string[];
      })
    | null;
  payment: (Step & { paidOn: string }) | null;
};

function decodeLine(value: unknown): InvoiceLine | null {
  if (
    !object(value) ||
    !text(value['id']) ||
    !text(value['name']) ||
    !optionalText(value['seller_item_id']) ||
    !optionalText(value['buyer_item_id']) ||
    !decimal(value['quantity']) ||
    !text(value['unit']) ||
    !decimal(value['unit_price']) ||
    !decimal(value['price_basis']) ||
    !optionalDecimal(value['adjustment']) ||
    !decimal(value['net']) ||
    !optionalDecimal(value['vat_percent'])
  )
    return null;
  return {
    id: value['id'],
    name: value['name'],
    sellerItemId: maybe(value['seller_item_id'], text),
    buyerItemId: maybe(value['buyer_item_id'], text),
    quantity: value['quantity'],
    unit: value['unit'],
    unitPrice: value['unit_price'],
    priceBasis: value['price_basis'],
    adjustment: maybe(value['adjustment'], decimal),
    net: value['net'],
    vatPercent: maybe(value['vat_percent'], decimal),
  };
}

/** Pieces come as a plain number, anything else with its unit. */
const matched = (value: unknown): PartQuantity | null =>
  count(value) ? { value: `${value}`, unit: 'EA' } : partQuantity(value);

function decodeCheckLine(value: unknown): CheckLine | null {
  if (
    !object(value) ||
    !text(value['line']) ||
    !optionalText(value['sku']) ||
    !decimal(value['quantity']) ||
    (value['ordered'] !== undefined && !matched(value['ordered'])) ||
    (value['received'] !== undefined && !matched(value['received'])) ||
    !optionalDecimal(value['invoiced_before']) ||
    !optionalDecimal(value['ordered_price'])
  )
    return null;
  return {
    line: value['line'],
    sku: maybe(value['sku'], text),
    quantity: value['quantity'],
    ordered: matched(value['ordered']) ?? undefined,
    received: matched(value['received']) ?? undefined,
    invoicedBefore: maybe(value['invoiced_before'], decimal),
    orderedPrice: maybe(value['ordered_price'], decimal),
  };
}

const each = <T>(value: unknown, decode: (v: unknown) => T | null) => {
  if (!Array.isArray(value)) return null;
  const items = value.map(decode);
  return items.every((item) => item !== null) ? (items as T[]) : null;
};

export function decodeSupplierInvoice(value: unknown): SupplierInvoice | null {
  if (!object(value)) return null;
  const { source, file, invoice, check } = value;
  if (
    !isDirectoryId(value['id']) ||
    !count(value['revision']) ||
    !supplierInvoiceStatuses.includes(
      value['status'] as SupplierInvoiceStatus,
    ) ||
    typeof value['overdue'] !== 'boolean' ||
    !object(source) ||
    !['mail', 'upload'].includes(source['kind'] as string) ||
    !object(file) ||
    !text(file['file_name']) ||
    !text(file['media_type']) ||
    !count(file['size_bytes']) ||
    !object(invoice) ||
    !object(check)
  )
    return null;
  const seller = invoice['seller'];
  const totals = invoice['totals'];
  const purchaseOrder = check['purchase_order'];
  const supplier = object(purchaseOrder) ? purchaseOrder['supplier'] : null;
  const lines = each(invoice['lines'], decodeLine);
  const vat = each(invoice['vat'], (entry) =>
    object(entry) &&
    text(entry['category']) &&
    optionalDecimal(entry['percent']) &&
    decimal(entry['basis']) &&
    decimal(entry['amount'])
      ? {
          category: entry['category'],
          percent: maybe(entry['percent'], decimal),
          basis: entry['basis'],
          amount: entry['amount'],
        }
      : null,
  );
  const checkLines = each(check['lines'], decodeCheckLine);
  const deviations = each(check['deviations'], (entry) =>
    object(entry) &&
    text(entry['code']) &&
    text(entry['message']) &&
    optionalText(entry['line'])
      ? {
          code: entry['code'],
          message: entry['message'],
          line: maybe(entry['line'], text),
        }
      : null,
  );
  const discount = invoice['cash_discount'];
  const received = decodeStep(value['received']);
  const rawDecision = value['decision'];
  const decisionStep = rawDecision === null ? null : decodeStep(rawDecision);
  const rawPayment = value['payment'];
  const paymentStep = rawPayment === null ? null : decodeStep(rawPayment);
  if (
    !['invoice', 'credit_note'].includes(invoice['kind'] as string) ||
    !text(invoice['number']) ||
    !date(invoice['issue_date']) ||
    !optionalDate(invoice['due_date']) ||
    !optionalDate(invoice['delivery_date']) ||
    !text(invoice['currency']) ||
    !optionalText(invoice['order_reference']) ||
    !optionalText(invoice['payment_terms']) ||
    !object(seller) ||
    !text(seller['name']) ||
    !optionalText(seller['vat_id']) ||
    !object(totals) ||
    !(['lines', 'net', 'vat', 'gross', 'due'] as const).every((key) =>
      decimal(totals[key]),
    ) ||
    !(['allowances', 'charges', 'prepaid'] as const).every((key) =>
      optionalDecimal(totals[key]),
    ) ||
    !lines ||
    !vat ||
    !checkLines ||
    !deviations ||
    !['matched', 'exception'].includes(check['state'] as string) ||
    (purchaseOrder !== undefined &&
      purchaseOrder !== null &&
      (!object(purchaseOrder) ||
        !isDirectoryId(purchaseOrder['purchase_order_id']) ||
        !text(purchaseOrder['purchase_order_number']) ||
        !object(supplier) ||
        !isDirectoryId(supplier['id']) ||
        !text(supplier['code']) ||
        !text(supplier['name']))) ||
    !received ||
    (rawDecision !== null &&
      (!decisionStep ||
        !object(rawDecision) ||
        !['approved', 'disputed'].includes(rawDecision['status'] as string) ||
        !optionalText(rawDecision['reason']) ||
        !Array.isArray(rawDecision['accepted_deviations']) ||
        !rawDecision['accepted_deviations'].every((entry) => text(entry)))) ||
    (rawPayment !== null &&
      (!paymentStep || !object(rawPayment) || !date(rawPayment['paid_on'])))
  )
    return null;
  const order =
    object(purchaseOrder) && object(supplier) ? purchaseOrder : null;
  return {
    id: value['id'].toLowerCase(),
    revision: value['revision'],
    status: value['status'] as SupplierInvoiceStatus,
    overdue: value['overdue'],
    source: {
      kind: source['kind'] as 'mail' | 'upload',
      mailId: isDirectoryId(source['mail_id'])
        ? source['mail_id'].toLowerCase()
        : undefined,
    },
    file: {
      name: file['file_name'],
      mediaType: file['media_type'],
      size: file['size_bytes'],
    },
    invoice: {
      kind: invoice['kind'] as 'invoice' | 'credit_note',
      number: invoice['number'],
      issueDate: invoice['issue_date'],
      dueDate: maybe(invoice['due_date'], date),
      deliveryDate: maybe(invoice['delivery_date'], date),
      currency: invoice['currency'],
      orderReference: maybe(invoice['order_reference'], text),
      seller: { name: seller['name'], vatId: maybe(seller['vat_id'], text) },
      buyer:
        maybe(invoice['buyer_name'], text) ??
        maybe(invoice['buyer_vat_id'], text),
      paymentTerms: maybe(invoice['payment_terms'], text),
      cashDiscount:
        object(discount) &&
        decimal(discount['percent']) &&
        date(discount['until'])
          ? { percent: discount['percent'], until: discount['until'] }
          : undefined,
      lines,
      vat,
      totals: {
        lines: totals['lines'] as string,
        allowances: maybe(totals['allowances'], decimal),
        charges: maybe(totals['charges'], decimal),
        net: totals['net'] as string,
        vat: totals['vat'] as string,
        gross: totals['gross'] as string,
        prepaid: maybe(totals['prepaid'], decimal),
        due: totals['due'] as string,
      },
    },
    check: {
      state: check['state'] as 'matched' | 'exception',
      purchaseOrder:
        order && object(supplier)
          ? {
              id: (order['purchase_order_id'] as string).toLowerCase(),
              number: order['purchase_order_number'] as string,
              supplier: {
                id: (supplier['id'] as string).toLowerCase(),
                code: supplier['code'] as string,
                name: supplier['name'] as string,
              },
            }
          : undefined,
      lines: checkLines,
      deviations,
    },
    received,
    decision:
      rawDecision === null || !decisionStep || !object(rawDecision)
        ? null
        : {
            ...decisionStep,
            status: rawDecision['status'] as 'approved' | 'disputed',
            reason: maybe(rawDecision['reason'], text),
            acceptedDeviations: rawDecision['accepted_deviations'] as string[],
          },
    payment:
      rawPayment === null || !paymentStep || !object(rawPayment)
        ? null
        : { ...paymentStep, paidOn: rawPayment['paid_on'] as string },
  };
}

const call = (headers: Record<string, string>, signal: AbortSignal) => ({
  headers,
  signal,
  timeout: 15000,
});

export type SupplierInvoicePage = {
  items: SupplierInvoice[];
  next: string | null;
};

// A credit note states what it gives back as a positive amount; in the list it
// is negative, as in the open items.
export const owed = ({ invoice }: SupplierInvoice) =>
  invoice.kind === 'credit_note'
    ? `-${invoice.totals.gross.replace('-', '')}`
    : invoice.totals.gross;

/** One page of received supplier invoices, newest first. */
export function listSupplierInvoices(
  headers: Record<string, string>,
  signal: AbortSignal,
  status: SupplierInvoiceStatus | null,
  after?: string,
  purchaseOrderId?: string,
): Promise<OwnerRead<SupplierInvoicePage>> {
  const query = new URLSearchParams({
    limit: String(supplierInvoicePageSize),
  });
  if (status) query.set('status', status);
  if (after) query.set('after', after);
  if (purchaseOrderId) query.set('purchase_order_id', purchaseOrderId);
  return ownerRead(`${root}?${query}`, call(headers, signal), (body) => {
    if (!object(body)) return null;
    const items = each(body['items'], decodeSupplierInvoice);
    const next = body['next_cursor'];
    if (
      !items ||
      new Set(items.map(({ id }) => id)).size !== items.length ||
      (next !== null && (!text(next) || next === after || !items.length))
    )
      return null;
    return { items, next: next as string | null };
  });
}

// A supplier's invoice number that can stand in a link (core#858): plain
// characters, never mistaken for an ID.
const linkNumber = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}(?![\s\S])/;
export const supplierInvoiceNumberLink = (number: string) =>
  linkNumber.test(number) && !isDirectoryId(number);
export const supplierInvoiceAmbiguous =
  'procurement-supplier-invoice-number-ambiguous';

/** Reads one invoice by its ID or by the supplier's invoice number. */
export function readSupplierInvoice(
  reference: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const byNumber = !isDirectoryId(reference);
  return ownerRead(
    `${root}/${byNumber ? 'by-number/' : ''}${encodeURIComponent(reference)}`,
    call(headers, signal),
    (body) => {
      const invoice = decodeSupplierInvoice(body);
      return !byNumber || invoice?.invoice.number === reference
        ? invoice
        : null;
    },
  );
}

export type SupplierInvoiceAttention = {
  toCheck: number;
  exceptions: number;
  overdue: number;
};
export function readSupplierInvoiceAttention(
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${root}/attention-today`,
    { headers, signal },
    (body): SupplierInvoiceAttention | null =>
      object(body) &&
      count(body['to_check']) &&
      count(body['exceptions']) &&
      count(body['overdue'])
        ? {
            toCheck: body['to_check'],
            exceptions: body['exceptions'],
            overdue: body['overdue'],
          }
        : null,
  );
}

/** A write's outcome with Procurement's plain-words problem detail. */
export type SupplierInvoiceWrite =
  | { kind: 'ok'; value: SupplierInvoice }
  | {
      kind:
        | 'denied'
        | 'missing'
        | 'conflict'
        | 'invalid'
        | 'tooLarge'
        | 'unsupported'
        | 'unknown';
      detail: string | null;
    };

async function write(
  send: () => Promise<Response>,
): Promise<SupplierInvoiceWrite> {
  try {
    const response = await send();
    if (!response.ok) {
      const kind =
        response.status === 401 || response.status === 403
          ? 'denied'
          : response.status === 404
            ? 'missing'
            : response.status === 409
              ? 'conflict'
              : response.status === 400 || response.status === 422
                ? 'invalid'
                : response.status === 413
                  ? 'tooLarge'
                  : response.status === 415
                    ? 'unsupported'
                    : 'unknown';
      const type = response.headers.get('Content-Type')?.split(';')[0]?.trim();
      const body =
        type === 'application/problem+json' || type === 'application/json'
          ? await readBoundedJson(response).catch(() => null)
          : (void response.body?.cancel().catch(() => undefined), null);
      const detail =
        object(body) && text(body['detail']) ? body['detail'] : null;
      return { kind, detail };
    }
    const value = decodeSupplierInvoice(await readBoundedJson(response));
    return value ? { kind: 'ok', value } : { kind: 'unknown', detail: null };
  } catch {
    return { kind: 'unknown', detail: null };
  }
}

function decide(
  id: string,
  action: 'approval' | 'dispute' | 'payment',
  body: Record<string, unknown>,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const path = `${root}/${encodeURIComponent(id)}/${action}`;
  return write(() =>
    ownerRequest(path, { headers, signal, timeout: 20000 }, body),
  );
}

/** Approves for payment. With deviations, the person must accept them. */
export function approveSupplierInvoice(
  invoice: { id: string; revision: number },
  accept: { reason: string } | null,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return decide(
    invoice.id,
    'approval',
    {
      expected_revision: invoice.revision,
      ...(accept
        ? { accept_deviations: true, reason: accept.reason }
        : { accept_deviations: false }),
    },
    headers,
    signal,
  );
}

export function disputeSupplierInvoice(
  invoice: { id: string; revision: number },
  reason: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return decide(
    invoice.id,
    'dispute',
    { expected_revision: invoice.revision, reason },
    headers,
    signal,
  );
}

/** A status only: no posting and no bank matching. */
export function markSupplierInvoicePaid(
  invoice: { id: string; revision: number },
  paidOn: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return decide(
    invoice.id,
    'payment',
    { expected_revision: invoice.revision, paid_on: paidOn },
    headers,
    signal,
  );
}

/** The deviations a refused approval lists; null for another conflict. */
export function deviationsOf(detail: string | null): string[] | null {
  const marker = 'accept them:';
  const at = detail?.indexOf(marker) ?? -1;
  if (!detail || at < 0 || !/deviation/i.test(detail.slice(0, at))) return null;
  return detail
    .slice(at + marker.length)
    .split('; ')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** The earlier invoice a duplicate names, by its ID. */
export function duplicateOf(detail: string | null): string | null {
  const match =
    /supplier invoice ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(
      detail ?? '',
    );
  return match ? match[1].toLowerCase() : null;
}

/** The media type an upload is sent as, from the chosen file. */
export function uploadType(
  file: File,
): 'application/pdf' | 'application/xml' | null {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name))
    return 'application/pdf';
  if (
    file.type === 'application/xml' ||
    file.type === 'text/xml' ||
    /\.xml$/i.test(file.name)
  )
    return 'application/xml';
  return null;
}

/** Sends the chosen file unchanged; Procurement reads and checks it. */
export function uploadSupplierInvoice(
  file: Blob,
  name: string,
  type: 'application/pdf' | 'application/xml',
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ file_name: name.slice(0, 200) });
  const path = `${root}?${query}`;
  return write(() =>
    fetch(path, {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json', 'Content-Type': type },
      body: file,
      signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
      cache: 'no-store',
      redirect: 'error',
    }),
  );
}

/** Receives an accepted e-invoice attachment of a received mail. */
export function receiveFromMail(
  mailId: string,
  attachmentIndex: number,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const path = `${root}/from-mail`;
  return write(() =>
    ownerRequest(
      path,
      { headers, signal, timeout: 60000 },
      { mail_id: mailId, attachment_index: attachmentIndex },
    ),
  );
}

export type FileRead =
  | { kind: 'ready'; file: Blob }
  | { kind: 'denied' | 'missing' | 'unavailable' };

/** Reads a stored file with the bearer token into memory, for a download;
 * it is never shown in the page. */
export async function readFile(
  path: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  max = 25 * 1024 * 1024,
): Promise<FileRead> {
  try {
    const response = await fetch(path, {
      headers: { ...headers, Accept: '*/*' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
      cache: 'no-store',
      redirect: 'error',
    });
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 404) return { kind: 'missing' };
    if (!response.ok) return { kind: 'unavailable' };
    const file = await response.blob();
    if (!file.size || file.size > max) return { kind: 'unavailable' };
    // Saved as a plain download, whatever the server called it.
    return {
      kind: 'ready',
      file: new Blob([file], { type: 'application/octet-stream' }),
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

export const supplierInvoiceOriginalPath = (id: string) =>
  `${root}/${encodeURIComponent(id)}/original`;
