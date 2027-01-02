import {
  ownerRead,
  ownerWrite,
  writeOutcome,
  type OwnerRead,
  type OwnerWrite,
} from './owner-client';
import { decodeCashDiscount, type CashDiscount } from './cash-discount';
import { documentText } from './document-text-api';
import {
  isDirectoryId,
  isLineQuantity,
  isLineUnit,
  type LineUnit,
} from './sales-api';
import { actorName } from './actor-name';
import { typedDecimal } from './typed-number';
import { isTaxFree, taxCase, type TaxCase } from './tax-case';

// Customer invoices and incoming payments (sales-v1.yaml, core#768). Sales
// owns numbering, terms, VAT, totals, balances and the overdue status; the
// browser shows them and sends only the actor's confirmed command.
export const salesInvoicesRoute = '/sales/invoices';
const invoicesPath = `/v1${salesInvoicesRoute}`;
export const invoicePageSize = 50;

export const invoiceGrants = {
  read: 'sales.invoice.read',
  issue: 'sales.invoice.issue',
  payment: 'sales.payment.record',
} as const;
// Issuing also reads the order and the company letterhead.
export const invoiceIssueGrants = [
  invoiceGrants.issue,
  'sales.order.read',
  'master-data.company-profile.read',
] as const;

export const invoiceStatuses = [
  'open',
  'partly_paid',
  'overdue',
  'paid',
  'cancelled',
] as const;
export type InvoiceStatus = (typeof invoiceStatuses)[number];

// The list views: everything, a balance remains, past due, or settled.
export const invoiceViews = ['open', 'overdue', 'paid'] as const;
export type InvoiceView = (typeof invoiceViews)[number];
export function invoiceViewParam(params: { getAll(name: string): string[] }) {
  const [view, ...duplicates] = params.getAll('view');
  return !duplicates.length && invoiceViews.includes(view as InvoiceView)
    ? (view as InvoiceView)
    : null;
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const date = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const instant = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 40 &&
  !Number.isNaN(Date.parse(value));
const percent = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^(?:100|[1-9]?[0-9](?:\.[0-9]?[1-9])?)$/.test(value);
const invoiceNumber = /^INV-[0-9]{8,19}$/;
const cancellationNumber = /^CAN-[0-9]{8,19}$/;

/** The first and last day on which services are rendered. */
export type ServicePeriod = { from: string; to: string };
export function servicePeriod(value: unknown): ServicePeriod | null {
  if (!object(value)) return null;
  const { from, to } = value;
  return date(from) && date(to) && from <= to ? { from, to } : null;
}

/** EUR amount with exactly two decimals, as Sales reports it. */
export function money(value: unknown): string | null {
  return object(value) &&
    value['currency'] === 'EUR' &&
    typeof value['amount'] === 'string' &&
    /^(?:0|[1-9]\d{0,17})\.\d{2}$/.test(value['amount'])
    ? value['amount']
    : null;
}
const cents = (amount: string) => BigInt(amount.replace('.', ''));
/** The sum of two-decimal amounts, each added or, with `-`, taken off. */
export function sumOf(...amounts: readonly string[]): string {
  const sum = amounts.reduce((total, amount) => total + cents(amount), 0n);
  const size = sum < 0n ? -sum : sum;
  return `${sum < 0n ? '-' : ''}${size / 100n}.${String(size % 100n).padStart(2, '0')}`;
}

/** A typed amount as Sales' two-decimal text; null if not a positive amount
 * of at most two decimals. */
export function paymentAmount(value: string, german: boolean): string | null {
  const typed = typedDecimal(value, german, 2);
  if (!typed) return null;
  const [whole, fraction = ''] = typed.split('.');
  const amount = `${whole}.${fraction.padEnd(2, '0')}`;
  return cents(amount) > 0n ? amount : null;
}
export const exceeds = (amount: string, balance: string) =>
  cents(amount) > cents(balance);

/** The document that cancels a whole invoice. */
export type InvoiceCancellation = {
  id: string;
  number: string;
  reason: string;
  cancelledAt: string;
  cancelledBy: string | null;
};

function decodeCancellation(value: unknown): InvoiceCancellation | null {
  return object(value) &&
    isDirectoryId(value['id']) &&
    typeof value['cancellation_number'] === 'string' &&
    cancellationNumber.test(value['cancellation_number']) &&
    text(value['reason'], 300) &&
    instant(value['cancelled_at'])
    ? {
        id: value['id'].toLowerCase(),
        number: value['cancellation_number'],
        reason: value['reason'],
        cancelledAt: value['cancelled_at'],
        cancelledBy: text(value['cancelled_by_name'])
          ? value['cancelled_by_name']
          : null,
      }
    : null;
}

/** A credit note over a part of the invoice. */
export type CreditSummary = {
  id: string;
  number: string;
  issuedAt: string;
  reason: string;
  total: string;
};

function decodeCreditSummary(value: unknown): CreditSummary | null {
  if (!object(value)) return null;
  const total = money(value['total']);
  return isDirectoryId(value['id']) &&
    typeof value['credit_number'] === 'string' &&
    cancellationNumber.test(value['credit_number']) &&
    instant(value['issued_at']) &&
    text(value['reason'], 300) &&
    total !== null
    ? {
        id: value['id'].toLowerCase(),
        number: value['credit_number'],
        issuedAt: value['issued_at'],
        reason: value['reason'],
        total,
      }
    : null;
}

/** What an invoice grants for paying until a day. */
export type InvoiceDiscount = CashDiscount & { until: string; amount: string };

function decodeDiscount(value: unknown): InvoiceDiscount | null {
  const terms = decodeCashDiscount(value);
  if (!terms || !object(value)) return null;
  const amount = money(value['amount']);
  const until = value['until'];
  return amount !== null && date(until) ? { ...terms, until, amount } : null;
}

export type InvoiceItem = {
  id: string;
  number: string;
  customer: string;
  dueDate: string;
  total: string;
  remaining: string;
  status: InvoiceStatus;
  cancellation: InvoiceCancellation | null;
  /** Oldest first; empty when nothing is credited. */
  credits: CreditSummary[];
  /** What the customer gets back after a credit note. */
  toRefund: string | null;
  /** Still settles the invoice, after the last day only when granted. */
  cashDiscount: InvoiceDiscount | null;
  /** Bills a part of the order before the delivery. */
  progress: boolean;
};

function decodeItem(value: unknown): InvoiceItem | null {
  if (!object(value)) return null;
  const total = money(value['total']);
  const remaining = money(value['remaining']);
  const status = value['status'] as InvoiceStatus;
  const cancellation = decodeCancellation(value['cancellation']);
  const credits = (Array.isArray(value['credits']) ? value['credits'] : []).map(
    decodeCreditSummary,
  );
  return isDirectoryId(value['invoice_id']) &&
    typeof value['invoice_number'] === 'string' &&
    invoiceNumber.test(value['invoice_number']) &&
    text(value['customer'], 300) &&
    date(value['due_date']) &&
    total !== null &&
    remaining !== null &&
    !exceeds(remaining, total) &&
    invoiceStatuses.includes(status) &&
    (status === 'cancelled') === (cancellation !== null) &&
    credits.every((credit) => credit !== null)
    ? {
        id: value['invoice_id'].toLowerCase(),
        number: value['invoice_number'],
        customer: value['customer'],
        dueDate: value['due_date'],
        total,
        remaining,
        status,
        cancellation,
        credits,
        toRefund: money(value['to_refund']),
        cashDiscount: decodeDiscount(value['cash_discount']),
        progress: value['progress'] === true,
      }
    : null;
}

export type InvoiceLine = {
  lineId: string;
  sku: string;
  name: string;
  quantity: string;
  unit: LineUnit;
  unitPrice: string;
  per: string;
  discountPercent: string | null;
  orderDiscount: string;
  net: string;
  /** The amount incl. VAT, on an invoice whose prices include it. */
  gross: string | null;
  vatPercent: string;
  taxCase: TaxCase;
  /** When a service was done; goods name their delivery notes. */
  performedAt: string | null;
  text: string | null;
};
export type Invoice = {
  id: string;
  number: string;
  orderId: string;
  orderNumber: string;
  issuedAt: string;
  issuedBy: string;
  customer: { id: string; code: string; name: string };
  paymentDays: number;
  dueDate: string;
  finalInvoice: boolean;
  /** The customer's own number for the order. */
  customerReference: string | null;
  deliveryNotes: { shipmentId: string; number: string; shippedAt: string }[];
  lines: InvoiceLine[];
  /** Unit prices, discounts and line amounts include VAT. */
  pricesIncludeVat: boolean;
  /** Bills a part of the order before the delivery. */
  progress: boolean;
  /** Issued without an order of the customer; its order was made for it. */
  direct: boolean;
  servicePeriod: ServicePeriod | null;
  /** Earlier progress invoices; the totals are what is left after them. */
  deductions: Deduction[];
} & InvoiceTotals;
/** A progress invoice, as far as a later invoice takes it off. */
export type Deduction = {
  invoiceId: string;
  number: string;
  issuedAt: string;
  net: string;
  total: string;
};
/** `net`, `vat` and the taxes are true amounts whatever the prices include. */
export type InvoiceTotals = {
  taxes: {
    percent: string;
    taxCase: TaxCase;
    taxable: string;
    amount: string;
  }[];
  net: string;
  vat: string;
  total: string;
};

/** What the e-invoice needs and the company profile or the customer lacks. */
const eInvoiceEntries = [
  'company_vat_id',
  'company_address',
  'customer_address',
  'customer_vat_id',
] as const;
export type EInvoiceEntry = (typeof eInvoiceEntries)[number];
/** What an invoice needs about the company; Sales issues none without it. */
const sellerEntries = [
  'company_profile',
  'company_tax_id',
  'company_vat_id',
] as const;
export type SellerEntry = (typeof sellerEntries)[number];
/** A line with an unusual VAT, for a person to look at. */
export type VatHint = {
  lineId: string;
  /** The article's rate, where the line has another one. */
  usualPercent: string | null;
  /** What fits the customer, where the line has another case. */
  suggested: TaxCase | null;
};
export type InvoicePreview = InvoiceTotals & {
  lines: Pick<InvoiceLine, 'lineId' | 'sku' | 'name'>[];
  sellerMissing: SellerEntry[];
  missing: EInvoiceEntry[];
  hints: VatHint[];
  cashDiscount: InvoiceDiscount | null;
  deductions: Deduction[];
  /** Billed in advance, net, and nothing here to take it off: refused. */
  progressLeft: string | null;
  /** The order already has this final invoice; this one bills what came
   * after it. */
  earlierFinal: { id: string; number: string; issuedAt: string } | null;
};

function decodeHint(value: unknown): VatHint[] {
  if (!object(value) || !isDirectoryId(value['line_id'])) return [];
  const usual = value['usual_vat_percent'];
  const suggested = value['suggested_tax_case'];
  return [
    {
      lineId: value['line_id'].toLowerCase(),
      usualPercent: percent(usual) ? usual : null,
      suggested: suggested === undefined ? null : taxCase(suggested),
    },
  ];
}

/** Null when one cannot be read: the invoice would then not add up. */
function decodeDeductions(value: unknown): Deduction[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const deductions = value.map((own: unknown): Deduction | null => {
    if (!object(own)) return null;
    const net = money(own['net']);
    const total = money(own['total']);
    return isDirectoryId(own['invoice_id']) &&
      text(own['invoice_number'], 40) &&
      instant(own['issued_at']) &&
      net !== null &&
      total !== null
      ? {
          invoiceId: own['invoice_id'].toLowerCase(),
          number: own['invoice_number'],
          issuedAt: own['issued_at'],
          net,
          total,
        }
      : null;
  });
  return deductions.every((own) => own !== null) ? deductions : null;
}

export function decodePreview(value: unknown): InvoicePreview | null {
  const totals = object(value) ? decodeTotals(value) : null;
  if (!totals || !object(value)) return null;
  const deductions = decodeDeductions(value['deductions']);
  if (!deductions) return null;
  const earlier = value['earlier_final'];
  const missing = value['e_invoice_missing'];
  const seller = value['seller_missing'];
  const hints = value['hints'];
  const lines = value['lines'];
  return {
    ...totals,
    lines: (Array.isArray(lines) ? lines.map(decodeLine) : []).filter(
      (line) => line !== null,
    ),
    sellerMissing: Array.isArray(seller)
      ? sellerEntries.filter((entry) => seller.includes(entry))
      : [],
    missing: Array.isArray(missing)
      ? eInvoiceEntries.filter((entry) => missing.includes(entry))
      : [],
    hints: Array.isArray(hints) ? hints.flatMap(decodeHint) : [],
    cashDiscount: decodeDiscount(value['cash_discount']),
    deductions,
    progressLeft: money(value['progress_left']),
    earlierFinal:
      object(earlier) &&
      isDirectoryId(earlier['invoice_id']) &&
      text(earlier['invoice_number'], 40) &&
      instant(earlier['issued_at'])
        ? {
            id: earlier['invoice_id'].toLowerCase(),
            number: earlier['invoice_number'],
            issuedAt: earlier['issued_at'],
          }
        : null,
  };
}

function decodeLine(value: unknown): InvoiceLine | null {
  if (!object(value)) return null;
  const quantity = value['quantity'];
  const price = value['unit_price'];
  const per = object(price) ? price['per'] : null;
  const unitPrice =
    object(price) &&
    price['currency'] === 'EUR' &&
    typeof price['amount'] === 'string' &&
    /^\d{1,12}(?:\.\d{1,6})?$/.test(price['amount'])
      ? price['amount']
      : null;
  const orderDiscount = money(value['order_discount']);
  const net = money(value['net']);
  const gross = value['gross'] === undefined ? null : money(value['gross']);
  const discount = value['discount_percent'];
  const unit = object(quantity) ? quantity['unit'] : null;
  const performedAt = value['performed_at'];
  const lineText = documentText(value['text']);
  const lineCase = taxCase(value['tax_case']);
  if (
    !isDirectoryId(value['line_id']) ||
    // Absent for a free line of the order.
    (value['sku'] !== undefined && !text(value['sku'], 64)) ||
    !text(value['name'], 300) ||
    !object(quantity) ||
    !isLineUnit(unit) ||
    typeof quantity['value'] !== 'string' ||
    !isLineQuantity(quantity['value'], unit) ||
    unitPrice === null ||
    !object(per) ||
    per['unit'] !== unit ||
    (performedAt !== undefined && !instant(performedAt)) ||
    lineText === 'invalid' ||
    typeof per['value'] !== 'string' ||
    !/^[1-9]\d{0,5}$/.test(per['value']) ||
    (discount !== null && discount !== undefined && !percent(discount)) ||
    orderDiscount === null ||
    net === null ||
    (value['gross'] !== undefined && gross === null) ||
    !percent(value['vat_percent']) ||
    !lineCase
  )
    return null;
  return {
    lineId: value['line_id'].toLowerCase(),
    sku: value['sku'] ?? '',
    name: value['name'],
    quantity: quantity['value'],
    unit,
    unitPrice,
    per: per['value'],
    discountPercent: typeof discount === 'string' ? discount : null,
    orderDiscount,
    net,
    gross,
    vatPercent: value['vat_percent'],
    taxCase: lineCase,
    performedAt: performedAt ?? null,
    text: lineText,
  };
}

function decodeTotals(value: Record<string, unknown>): InvoiceTotals | null {
  const { taxes } = value;
  const net = money(value['net']);
  const vat = money(value['vat']);
  const total = money(value['total']);
  if (
    !Array.isArray(taxes) ||
    !taxes.length ||
    taxes.length > 50 ||
    net === null ||
    vat === null ||
    total === null
  )
    return null;
  const decoded = taxes.map((tax: unknown) => {
    if (!object(tax) || !percent(tax['percent'])) return null;
    const taxable = money(tax['taxable']);
    const amount = money(tax['amount']);
    const why = taxCase(tax['tax_case']);
    return taxable !== null && amount !== null && why
      ? { percent: tax['percent'], taxCase: why, taxable, amount }
      : null;
  });
  return decoded.every((tax) => tax !== null)
    ? { taxes: decoded, net, vat, total }
    : null;
}

export function decodeInvoice(value: unknown): Invoice | null {
  if (!object(value)) return null;
  const totals = decodeTotals(value);
  const customer = value['customer'];
  const notes = value['delivery_notes'];
  const lines = value['lines'];
  const days = value['payment_days'];
  const deductions = decodeDeductions(value['deductions']);
  if (
    !deductions ||
    !isDirectoryId(value['id']) ||
    typeof value['invoice_number'] !== 'string' ||
    !invoiceNumber.test(value['invoice_number']) ||
    !isDirectoryId(value['order_id']) ||
    !text(value['order_number'], 40) ||
    !instant(value['issued_at']) ||
    !isDirectoryId(value['issued_by']) ||
    !object(customer) ||
    !isDirectoryId(customer['id']) ||
    !text(customer['code'], 64) ||
    !text(customer['name'], 300) ||
    typeof days !== 'number' ||
    !Number.isInteger(days) ||
    days < 0 ||
    days > 365 ||
    !date(value['due_date']) ||
    typeof value['final_invoice'] !== 'boolean' ||
    // None on an invoice for services only.
    !Array.isArray(notes) ||
    notes.length > 50 ||
    !Array.isArray(lines) ||
    !lines.length ||
    lines.length > 50 ||
    totals === null
  )
    return null;
  const deliveryNotes = notes.map((note: unknown) =>
    object(note) &&
    isDirectoryId(note['shipment_id']) &&
    text(note['delivery_note_number'], 40) &&
    instant(note['shipped_at'])
      ? {
          shipmentId: note['shipment_id'].toLowerCase(),
          number: note['delivery_note_number'],
          shippedAt: note['shipped_at'],
        }
      : null,
  );
  const decodedLines = lines.map(decodeLine);
  if (deliveryNotes.some((note) => !note) || decodedLines.some((line) => !line))
    return null;
  return {
    id: value['id'].toLowerCase(),
    number: value['invoice_number'],
    orderId: value['order_id'].toLowerCase(),
    orderNumber: value['order_number'],
    issuedAt: value['issued_at'],
    issuedBy: value['issued_by'],
    customer: {
      id: customer['id'].toLowerCase(),
      code: customer['code'],
      name: customer['name'],
    },
    paymentDays: days,
    dueDate: value['due_date'],
    finalInvoice: value['final_invoice'],
    customerReference: text(value['customer_reference'], 60)
      ? value['customer_reference']
      : null,
    deliveryNotes: deliveryNotes as Invoice['deliveryNotes'],
    lines: decodedLines as InvoiceLine[],
    pricesIncludeVat: value['prices_include_vat'] === true,
    progress: object(value['progress']),
    direct: value['direct'] === true,
    servicePeriod: servicePeriod(value['service_period']),
    deductions,
    ...totals,
  };
}

export type Payment = {
  commandId: string;
  amount: string;
  paymentDate: string;
  reference: string;
  recordedBy: string;
  recordedByName: string | null;
  recordedAt: string;
  remaining: string;
  /** The money went back to the customer. */
  refund: boolean;
  /** Granted with this payment. */
  cashDiscount: string | null;
};
/** A payment taken back: it counts nowhere and stays visible. */
export type ReversedPayment = Payment & {
  reversal: { reason: string; at: string; by: string; byName: string | null };
};

function decodePayment(value: unknown): Payment | null {
  if (!object(value) || !object(value['payment'])) return null;
  const payment = value['payment'];
  const amount = money(payment['amount']);
  const remaining = money(value['remaining']);
  const discount = value['cash_discount'];
  return isDirectoryId(payment['command_id']) &&
    amount !== null &&
    date(payment['payment_date']) &&
    text(payment['reference'], 140) &&
    isDirectoryId(value['recorded_by']) &&
    instant(value['recorded_at']) &&
    remaining !== null
    ? {
        commandId: payment['command_id'].toLowerCase(),
        amount,
        paymentDate: payment['payment_date'],
        reference: payment['reference'],
        recordedBy: value['recorded_by'],
        recordedByName: actorName(value['recorded_by_name']),
        recordedAt: value['recorded_at'],
        remaining,
        refund: payment['refund'] === true,
        cashDiscount: object(discount) ? money(discount['amount']) : null,
      }
    : null;
}

function decodeReversed(value: unknown): ReversedPayment | null {
  if (!object(value)) return null;
  const payment = decodePayment(value['entry']);
  return payment &&
    text(value['reason'], 300) &&
    instant(value['reversed_at']) &&
    isDirectoryId(value['reversed_by'])
    ? {
        ...payment,
        reversal: {
          reason: value['reason'],
          at: value['reversed_at'],
          by: value['reversed_by'],
          byName: actorName(value['reversed_by_name']),
        },
      }
    : null;
}

const call = (headers: Record<string, string>, signal: AbortSignal) => ({
  headers,
  signal,
  timeout: 10000,
});

export type InvoicePage = { items: InvoiceItem[]; next: string | null };

/** One page of invoice balances, sorted by invoice ID. */
export function listInvoices(
  headers: Record<string, string>,
  signal: AbortSignal,
  filter: { unpaid?: boolean; overdue?: boolean; paid?: boolean } = {},
  after?: string,
): Promise<OwnerRead<InvoicePage>> {
  const query = new URLSearchParams({ limit: String(invoicePageSize) });
  if (after) query.set('after', after);
  if (filter.unpaid) query.set('unpaid', 'true');
  if (filter.overdue) query.set('overdue', 'true');
  if (filter.paid) query.set('paid', 'true');
  return ownerRead(
    `${invoicesPath}?${query}`,
    { ...call(headers, signal) },
    (body) => {
      if (
        !object(body) ||
        !Array.isArray(body['items']) ||
        body['items'].length > invoicePageSize
      )
        return null;
      const items = body['items'].map(decodeItem);
      const ids = new Set(items.map((item) => item?.id));
      const next = body['next_after'];
      if (
        items.some((item) => !item) ||
        ids.size !== items.length ||
        (next !== null &&
          (!isDirectoryId(next) || next === after || !items.length))
      )
        return null;
      return {
        items: items as InvoiceItem[],
        next: next === null ? null : next.toLowerCase(),
      };
    },
  );
}

/** How many invoices are overdue. */
export function countOverdueInvoices(
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<number>> {
  return ownerRead(
    `${invoicesPath}?overdue=true&count_only=true`,
    call(headers, signal),
    (body) => {
      const count = object(body) ? body['count'] : null;
      return typeof count === 'number' &&
        Number.isSafeInteger(count) &&
        count >= 0
        ? count
        : null;
    },
  );
}

export function readInvoice(
  id: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${invoicesPath}/${encodeURIComponent(id)}`,
    { ...call(headers, signal) },
    decodeInvoice,
  );
}

export function findInvoice(
  number: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${invoicesPath}/by-number/${encodeURIComponent(number)}`,
    { ...call(headers, signal) },
    decodeInvoice,
  );
}
export const isInvoiceNumber = (value: string) => invoiceNumber.test(value);

export type InvoiceBalance = {
  item: InvoiceItem;
  payments: Payment[];
  reversed: ReversedPayment[];
};

function decodeBalance(body: unknown): InvoiceBalance | null {
  if (!object(body) || !Array.isArray(body['payments'])) return null;
  const wire = body['reversed'] ?? [];
  if (!Array.isArray(wire)) return null;
  const item = decodeItem(body['item']);
  const payments = body['payments'].slice(0, 1000).map(decodePayment);
  const reversed = wire.slice(0, 1000).map(decodeReversed);
  return item && payments.every(Boolean) && reversed.every(Boolean)
    ? {
        item,
        payments: payments as Payment[],
        reversed: reversed as ReversedPayment[],
      }
    : null;
}

export function readInvoicePayments(
  id: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${invoicesPath}/${encodeURIComponent(id)}/payments`,
    { ...call(headers, signal) },
    decodeBalance,
  );
}

/** Takes back a payment recorded wrongly; the same command replays. */
export function reversePayment(
  invoiceId: string,
  paymentId: string,
  commandId: string,
  reason: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `${invoicesPath}/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}/reversal`,
    { command_id: commandId, reason },
    call(headers, signal),
    decodeBalance,
  );
}

/** Either some of a line's quantity or an amount on it. */
export type CreditLineInput = { lineId: string } & (
  { quantity: string; unit: LineUnit } | { amount: string }
);
export type CreditInput = { reason: string; lines: CreditLineInput[] };
/** What is left to credit of a line; the amount as the invoice prices it. */
export type CreditableLine = {
  lineId: string;
  name: string;
  quantity: { value: string; unit: LineUnit } | null;
  amount: string;
};
export type InvoiceCredit = CreditSummary & {
  issuedBy: string;
  issuedByName: string | null;
  lines: InvoiceLine[];
};
export type InvoiceCredits = {
  items: InvoiceCredit[];
  creditable: CreditableLine[];
};

function decodeCredit(value: unknown): InvoiceCredit | null {
  const summary = decodeCreditSummary(value);
  if (!summary || !object(value) || !Array.isArray(value['lines'])) return null;
  const lines = value['lines'].map(decodeLine);
  return isDirectoryId(value['issued_by']) &&
    lines.every((line) => line !== null)
    ? {
        ...summary,
        issuedBy: value['issued_by'],
        issuedByName: actorName(value['issued_by_name']),
        lines,
      }
    : null;
}

function decodeCreditable(value: unknown): CreditableLine | null {
  if (!object(value)) return null;
  const amount = money(value['amount']);
  const quantity = value['quantity'];
  const unit = object(quantity) ? quantity['unit'] : null;
  return isDirectoryId(value['line_id']) &&
    text(value['name'], 300) &&
    amount !== null
    ? {
        lineId: value['line_id'].toLowerCase(),
        name: value['name'],
        quantity:
          object(quantity) &&
          isLineUnit(unit) &&
          typeof quantity['value'] === 'string'
            ? { value: quantity['value'], unit }
            : null,
        amount,
      }
    : null;
}

const creditsPath = (invoiceId: string) =>
  `${invoicesPath}/${encodeURIComponent(invoiceId)}/credits`;

/** The credit notes of an invoice and what can still be credited. */
export function readInvoiceCredits(
  invoiceId: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<InvoiceCredits>> {
  return ownerRead(creditsPath(invoiceId), call(headers, signal), (body) => {
    if (
      !object(body) ||
      !Array.isArray(body['items']) ||
      !Array.isArray(body['creditable'])
    )
      return null;
    const items = body['items'].map(decodeCredit);
    const creditable = body['creditable'].map(decodeCreditable);
    return items.every((item) => item !== null) &&
      creditable.every((line) => line !== null)
      ? { items, creditable }
      : null;
  });
}

const creditBody = (commandId: string, input: CreditInput) => ({
  command_id: commandId,
  reason: input.reason,
  lines: input.lines.map((line) => ({
    line_id: line.lineId,
    ...('quantity' in line
      ? { quantity: { value: line.quantity, unit: line.unit } }
      : { amount: { amount: line.amount, currency: 'EUR' } }),
  })),
});

/** What the same credit note would come to; Sales writes nothing. */
export function previewCredit(
  invoiceId: string,
  input: CreditInput,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `${creditsPath(invoiceId)}:preview`,
    creditBody(crypto.randomUUID(), input),
    call(headers, signal),
    (body) => (object(body) ? decodeTotals(body) : null),
  );
}

/** Credits a part of an invoice with a document of its own; the same command
 * replays. */
export function creditInvoice(
  invoiceId: string,
  commandId: string,
  input: CreditInput,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    creditsPath(invoiceId),
    creditBody(commandId, input),
    call(headers, signal),
    decodeCredit,
  );
}

export type InvoiceNumbers = { next: number; changeable: boolean };
const numbersPath = '/v1/sales/invoice-numbers';

function decodeNumbers(body: unknown): InvoiceNumbers | null {
  return object(body) &&
    typeof body['next'] === 'number' &&
    Number.isSafeInteger(body['next']) &&
    body['next'] > 0 &&
    typeof body['changeable'] === 'boolean'
    ? { next: body['next'], changeable: body['changeable'] }
    : null;
}

export function readInvoiceNumbers(
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(numbersPath, call(headers, signal), decodeNumbers);
}

/** Continues the numbers of an earlier system, before the first invoice. */
export function startInvoiceNumbers(
  next: number,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    numbersPath,
    { next },
    { ...call(headers, signal), method: 'PUT' },
    decodeNumbers,
  );
}

export type PaymentInput = {
  amount: string;
  paymentDate: string;
  reference: string;
  /** The money went back to the customer. */
  refund?: boolean;
  /** What the payment is short of the balance is cash discount. */
  cashDiscount?: boolean;
  /** Confirmed: granted although the payment came after the last day. */
  lateCashDiscount?: boolean;
  /** Confirmed: a payment just like this one is recorded already. */
  second?: boolean;
};

/** Records a confirmed incoming payment or refund; the same command replays. */
export function recordPayment(
  invoiceId: string,
  commandId: string,
  input: PaymentInput,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `${invoicesPath}/${encodeURIComponent(invoiceId)}/payments`,
    {
      command_id: commandId,
      amount: { amount: input.amount, currency: 'EUR' },
      payment_date: input.paymentDate,
      reference: input.reference,
      ...(input.refund ? { refund: true } : {}),
      ...(input.cashDiscount ? { cash_discount: true } : {}),
      ...(input.cashDiscount && input.lateCashDiscount
        ? { late_cash_discount: true }
        : {}),
      ...(input.second ? { second_payment: true } : {}),
    },
    call(headers, signal),
    decodePayment,
  );
}

export const bankEntryStates = [
  'recorded',
  'probably_recorded',
  'clear',
  'check',
  'exceeds',
  'several',
  'unnamed',
] as const;
export type BankEntryState = (typeof bankEntryStates)[number];
/** Why a person looks at an entry before it is recorded. */
export const bankDoubts = [
  'repeated',
  'total',
  'reversal',
  'date',
  'payer',
  'number',
  'together',
  'cash_discount_late',
] as const;

/** Money that came in according to the bank, ready to be recorded. */
export type BankEntry = PaymentInput & {
  commandId: string;
  payer: string | null;
  state: BankEntryState;
  doubt: (typeof bankDoubts)[number] | null;
  /** The invoices the state is about: recorded on, else named by the text. */
  invoices: InvoiceItem[];
  /** What each of several invoices gets when the payment settles them all. */
  parts: {
    invoiceId: string;
    commandId: string;
    amount: string;
    /** The part is what is open on its invoice less the cash discount. */
    cashDiscount: boolean;
  }[];
  /** The sales orders the text names when it names no invoice. */
  orders: { id: string; number: string; customer: string }[];
  /** Order numbers the text names that no sales order has. */
  unknownOrders: string[];
  /** The one open invoice that fits best when the text names none. */
  proposal: {
    invoice: InvoiceItem;
    /** The text names the order this invoice bills. */
    orderMatches: boolean;
    amountMatches: boolean;
    customerMatches: boolean;
    /** The amount is what is open less the cash discount, and in time. */
    cashDiscount: boolean;
  } | null;
};

function decodeProposal(value: unknown): BankEntry['proposal'] {
  if (!object(value)) return null;
  const invoice = decodeItem(value['invoice']);
  return (
    invoice && {
      invoice,
      orderMatches: value['order_matches'] === true,
      amountMatches: value['amount_matches'] === true,
      customerMatches: value['customer_matches'] === true,
      cashDiscount: value['cash_discount'] === true,
    }
  );
}

function decodeParts(value: unknown): BankEntry['parts'] {
  const parts = (Array.isArray(value) ? value : []).map((part: unknown) => {
    if (!object(part) || !object(part['payment'])) return null;
    const amount = money(part['payment']['amount']);
    const commandId = part['payment']['command_id'];
    return isDirectoryId(part['invoice_id']) &&
      isDirectoryId(commandId) &&
      amount !== null
      ? {
          invoiceId: part['invoice_id'],
          commandId,
          amount,
          cashDiscount: part['payment']['cash_discount'] === true,
        }
      : null;
  });
  // All of them together are the payment.
  return parts.every((part) => part !== null) ? parts : [];
}

function decodeBankEntry(value: unknown): BankEntry | null {
  if (
    !object(value) ||
    !object(value['payment']) ||
    !Array.isArray(value['invoices'])
  )
    return null;
  const payment = value['payment'];
  const amount = money(payment['amount']);
  const state = bankEntryStates.find((known) => known === value['state']);
  const invoices = value['invoices'].map(decodeItem);
  const complete = invoices.filter((invoice) => invoice !== null);
  return isDirectoryId(payment['command_id']) &&
    amount !== null &&
    date(payment['payment_date']) &&
    text(payment['reference'], 140) &&
    state !== undefined &&
    complete.length === invoices.length &&
    complete.length > 0 === (state !== 'unnamed')
    ? {
        commandId: payment['command_id'],
        amount,
        paymentDate: payment['payment_date'],
        reference: payment['reference'],
        ...(payment['second_payment'] === true ? { second: true } : {}),
        ...(payment['cash_discount'] === true ? { cashDiscount: true } : {}),
        payer: typeof value['payer'] === 'string' ? value['payer'] : null,
        state,
        doubt: bankDoubts.find((known) => known === value['doubt']) ?? null,
        invoices: complete,
        parts: decodeParts(value['parts']),
        orders: (Array.isArray(value['orders']) ? value['orders'] : []).flatMap(
          (order: unknown) =>
            object(order) &&
            isDirectoryId(order['order_id']) &&
            text(order['order_number'], 40) &&
            typeof order['customer'] === 'string'
              ? [
                  {
                    id: order['order_id'],
                    number: order['order_number'],
                    customer: order['customer'],
                  },
                ]
              : [],
        ),
        unknownOrders: (Array.isArray(value['unknown_orders'])
          ? value['unknown_orders']
          : []
        ).filter((number: unknown) => text(number, 40)),
        proposal: decodeProposal(value['proposal']),
      }
    : null;
}

/** Reads the incoming payments of a CAMT.053 file; Sales keeps nothing. */
export async function readBankStatement(
  file: Blob,
  headers: Record<string, string>,
): Promise<OwnerWrite<BankEntry[]>> {
  try {
    const response = await fetch('/v1/sales/bank-statements:read', {
      method: 'POST',
      headers: {
        ...headers,
        Accept: 'application/json',
        'Content-Type': 'application/xml',
      },
      body: file,
      signal: AbortSignal.timeout(60000),
      cache: 'no-store',
      redirect: 'error',
    });
    return await writeOutcome(response, (body) => {
      if (!object(body) || !Array.isArray(body['items'])) return null;
      const entries = body['items'].map(decodeBankEntry);
      return entries.every((entry) => entry !== null) ? entries : null;
    });
  } catch {
    return { kind: 'unknown' };
  }
}

/** Cancels a whole invoice with a document of its own; the same command
 * replays. */
export function cancelInvoice(
  invoiceId: string,
  commandId: string,
  reason: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `${invoicesPath}/${encodeURIComponent(invoiceId)}/cancellation`,
    { command_id: commandId, reason },
    call(headers, signal),
    decodeCancellation,
  );
}

/** What a person may choose on every invoice. */
export type IssueTerms = {
  /** Only lines whose VAT differs from their article's. */
  vatRates: { lineId: string; percent: string; taxCase: TaxCase }[];
  paymentDays?: number;
  /** Left out it is the customer's; null grants none. */
  cashDiscount?: CashDiscount | null;
  /** What the preview said the customer pays; Sales issues no other total. */
  expectedTotal?: string;
};
export type IssueInput = IssueTerms & {
  revision: number;
  shipmentIds: string[];
  /** Services done, by their order line. */
  serviceLineIds: string[];
  /** A part of the order before the delivery instead of what is delivered;
   * the amount as the order prices it. */
  progress?: { percent: string } | { amount: string };
};

export const issueTerms = (input: IssueTerms) => ({
  ...(input.vatRates.length
    ? {
        vat_rates: input.vatRates.map(({ lineId, percent, taxCase }) => ({
          line_id: lineId,
          percent,
          ...(isTaxFree(taxCase) ? { tax_case: taxCase } : {}),
        })),
      }
    : {}),
  ...(input.paymentDays === undefined
    ? {}
    : { payment_days: input.paymentDays }),
  ...(input.cashDiscount === undefined
    ? {}
    : { cash_discount: input.cashDiscount }),
  ...(input.expectedTotal === undefined
    ? {}
    : { expected_total: { amount: input.expectedTotal, currency: 'EUR' } }),
});

const issueBody = (commandId: string, input: IssueInput) => ({
  command_id: commandId,
  expected_revision: input.revision,
  // Without a choice Sales bills everything delivered or done that is
  // not billed yet (core#855).
  ...(input.shipmentIds.length || input.serviceLineIds.length
    ? {
        ...(input.shipmentIds.length
          ? { shipment_ids: input.shipmentIds }
          : {}),
        ...(input.serviceLineIds.length
          ? { service_line_ids: input.serviceLineIds }
          : {}),
      }
    : {}),
  ...issueTerms(input),
  ...(input.progress === undefined
    ? {}
    : {
        progress:
          'percent' in input.progress
            ? input.progress
            : { amount: { amount: input.progress.amount, currency: 'EUR' } },
      }),
});

/** What issuing the same choice now would charge; Sales writes nothing. */
export function previewInvoice(
  orderId: string,
  input: IssueInput,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `/v1/sales/orders/${encodeURIComponent(orderId)}/invoices:preview`,
    issueBody(crypto.randomUUID(), input),
    { ...call(headers, signal) },
    decodePreview,
  );
}

/** Issues one invoice for whole delivery notes of an order. A new invoice
 * takes its ID from the command; an identical retry returns it. */
export function issueInvoice(
  orderId: string,
  commandId: string,
  input: IssueInput,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    `/v1/sales/orders/${encodeURIComponent(orderId)}/invoices`,
    issueBody(commandId, input),
    { ...call(headers, signal) },
    decodeInvoice,
  );
}

export const invoicePdfPath = (id: string) =>
  `${invoicesPath}/${encodeURIComponent(id)}/pdf`;
export const cancellationPdfPath = (id: string) =>
  `${invoicesPath}/${encodeURIComponent(id)}/cancellation/pdf`;

export const creditPdfPath = (invoiceId: string, creditId: string) =>
  `${creditsPath(invoiceId)}/${encodeURIComponent(creditId)}/pdf`;

export type InvoiceXml =
  | { kind: 'ready'; xml: Blob; name: string }
  | { kind: 'denied' | 'missing' | 'incomplete' | 'unavailable' };

/** The EN 16931 XML Sales renders beside the PDF, kept in memory: of the
 * invoice, or of a document that cancels it or credits a part. */
export async function readInvoiceXml(
  id: string,
  number: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  document: 'cancellation' | `credits/${string}` | null = null,
): Promise<InvoiceXml> {
  try {
    const response = await fetch(
      `${invoicesPath}/${encodeURIComponent(id)}${document ? `/${document}` : ''}/xml`,
      {
        headers: { ...headers, Accept: 'application/xml' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        cache: 'no-store',
        redirect: 'error',
      },
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 404) return { kind: 'missing' };
    // The issued snapshot lacks a required detail, e.g. the seller VAT ID.
    if (response.status === 422) return { kind: 'incomplete' };
    const type = response.headers.get('Content-Type') ?? '';
    if (!response.ok || !/^(?:application|text)\/xml(?:;|$)/i.test(type))
      return { kind: 'unavailable' };
    const xml = await response.blob();
    if (!xml.size || xml.size > 2 * 1024 * 1024) return { kind: 'unavailable' };
    return {
      kind: 'ready',
      xml: new Blob([xml], { type: 'application/xml' }),
      name: `${number}.xml`,
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** Saves a file read into memory under the given name. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
