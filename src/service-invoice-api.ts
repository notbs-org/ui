import { ownerRead, ownerWrite } from './owner-client';
import { documentText } from './document-text-api';
import { isDirectoryId, isLineUnit } from './sales-api';
import {
  decodeInvoice,
  decodePreview,
  invoiceIssueGrants,
  issueTerms,
  money,
  servicePeriod,
  type IssueTerms,
  type ServicePeriod,
} from './sales-invoice-api';
import type {
  QuotationLineInput,
  QuotationOffer,
  QuotationOfferInput,
} from './sales-quotation-api';

// Invoices over services without an order, once or every period (sales-v1
// 4.31.0). Sales makes the order behind each invoice, prices the lines and
// decides which period is due; the browser sends the person's command.
export const recurringInvoicesRoute = '/sales/recurring-invoices';
const recurringPath = `/v1${recurringInvoicesRoute}`;
const directPath = '/v1/sales/invoices';
export const recurringPageSize = 50;

/** Issuing makes, confirms and completes the order behind the invoice. */
const serviceInvoiceGrants = [
  ...invoiceIssueGrants,
  'sales.order.draft.create',
  'sales.order.confirm',
  'sales.order.service-done',
  'master-data.partner.read',
] as const;
export const canBillServices = (permissions: readonly string[]) =>
  serviceInvoiceGrants.every((grant) => permissions.includes(grant));

/** The customer and the services, as a person enters them. */
export type ServiceOffer = QuotationOfferInput;

export const recurringIntervals = ['month', 'quarter', 'year'] as const;
export type RecurringInterval = (typeof recurringIntervals)[number];
export type RecurringState = 'active' | 'due' | 'ended';
export type RecurringTerms = {
  title: string;
  interval: RecurringInterval;
  startsOn: string;
  /** Periods that start later are not billed. */
  endsOn: string | null;
};
type Step = { at: string; by: string; byName: string | null };
export type RecurringInvoice = RecurringTerms & {
  id: string;
  revision: number;
  state: RecurringState;
  customer: { id: string; code: string; name: string };
  pricesIncludeVat: boolean;
  total: string;
  billedPeriods: number;
  /** The last billed day; null before the first invoice. */
  billedUntil: string | null;
  /** Periods that have started and are not billed. */
  duePeriods: number;
  /** Null once it has ended. */
  nextPeriod: ServicePeriod | null;
  lastInvoice: { id: string; number: string } | null;
  /** Null in lists. */
  offer: ServiceOffer | null;
  created: Step;
};
export type RecurringPage = { items: RecurringInvoice[]; next: string | null };

type Headers = Record<string, string>;
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 300;
const date = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const optional = (value: unknown) => (text(value) ? value : undefined);

function decodeLine(value: unknown): QuotationLineInput | null {
  if (!object(value) || !object(value['quantity'])) return null;
  const { value: count, unit } = value['quantity'];
  const price = value['unit_price'];
  const words = documentText(value['text'] ?? undefined);
  if (typeof count !== 'string' || !isLineUnit(unit) || words === 'invalid')
    return null;
  return {
    sku: optional(value['sku']),
    title: optional(value['title']),
    quantity: { value: count, unit },
    ...(object(price) &&
    typeof price['amount'] === 'string' &&
    object(price['per']) &&
    typeof price['per']['value'] === 'string'
      ? {
          unit_price: {
            amount: price['amount'],
            currency: 'EUR' as const,
            per: { value: price['per']['value'], unit },
          },
        }
      : {}),
    discount_percent: optional(value['discount_percent']),
    text: words ?? undefined,
  };
}

function decodeOffer(value: unknown): ServiceOffer | null {
  if (
    !object(value) ||
    !isDirectoryId(value['customer_id']) ||
    !Array.isArray(value['lines'])
  )
    return null;
  const lines = value['lines'].map(decodeLine);
  return lines.every((line) => line !== null)
    ? {
        customer_id: value['customer_id'],
        lines,
        discount_percent: optional(value['discount_percent']),
        customer_reference: optional(value['customer_reference']),
      }
    : null;
}

function decodeRecurring(value: unknown): RecurringInvoice | null {
  if (!object(value)) return null;
  const { customer, state, interval, created } = value;
  const total = money(value['total']);
  const last = value['last_invoice'];
  const offer =
    value['offer'] === undefined ? null : decodeOffer(value['offer']);
  if (
    !isDirectoryId(value['id']) ||
    typeof value['revision'] !== 'number' ||
    (state !== 'active' && state !== 'due' && state !== 'ended') ||
    !text(value['title']) ||
    !object(customer) ||
    !isDirectoryId(customer['id']) ||
    !text(customer['code']) ||
    !text(customer['name']) ||
    !recurringIntervals.includes(interval as RecurringInterval) ||
    !date(value['starts_on']) ||
    typeof value['billed_periods'] !== 'number' ||
    typeof value['due_periods'] !== 'number' ||
    total === null ||
    (value['offer'] !== undefined && !offer) ||
    !object(created) ||
    !text(created['at']) ||
    !text(created['by'])
  )
    return null;
  return {
    id: value['id'].toLowerCase(),
    revision: value['revision'],
    state,
    title: value['title'],
    customer: {
      id: customer['id'].toLowerCase(),
      code: customer['code'],
      name: customer['name'],
    },
    interval: interval as RecurringInterval,
    startsOn: value['starts_on'],
    endsOn: date(value['ends_on']) ? value['ends_on'] : null,
    pricesIncludeVat: value['prices_include_vat'] === true,
    total,
    billedPeriods: value['billed_periods'],
    billedUntil: date(value['billed_until']) ? value['billed_until'] : null,
    duePeriods: value['due_periods'],
    nextPeriod: servicePeriod(value['next_period']),
    lastInvoice:
      object(last) && isDirectoryId(last['id']) && text(last['invoice_number'])
        ? { id: last['id'].toLowerCase(), number: last['invoice_number'] }
        : null,
    offer,
    created: {
      at: created['at'],
      by: created['by'],
      byName: text(created['by_name']) ? created['by_name'] : null,
    },
  };
}

/** The saved offer as the line editor starts with it. A line without a price
 * of its own takes the catalog price of the day. */
export function editableOffer(saved: RecurringInvoice): QuotationOffer | null {
  return (
    saved.offer && {
      customer: saved.customer,
      lines: saved.offer.lines.map((line) => ({
        id: null,
        sku: line.sku ?? '',
        product_revision: null,
        offeredVersion: null,
        name: line.title ?? line.sku ?? '',
        unit: line.quantity.unit,
        pieces: line.quantity.value,
        unit_price: line.unit_price?.amount ?? '',
        price_per: line.unit_price?.per.value ?? '1',
        discount_percent: line.discount_percent ?? null,
        net: '',
        price_break_from: null,
        manual_price: !!line.unit_price,
        text: line.text ?? null,
        own_title: !!line.title,
      })),
      currency: 'EUR',
      subtotal: saved.total,
      discount: saved.offer.discount_percent
        ? { percent: saved.offer.discount_percent, amount: '' }
        : null,
      total: saved.total,
      pricesIncludeVat: saved.pricesIncludeVat,
      deliveryDate: null,
      subject: null,
      customerReference: saved.offer.customer_reference ?? null,
    }
  );
}

export type DirectInvoice = IssueTerms & {
  offer: ServiceOffer;
  period: ServicePeriod | null;
};
const directBody = (commandId: string, input: DirectInvoice) => ({
  command_id: commandId,
  offer: input.offer,
  ...(input.period ? { service_period: input.period } : {}),
  ...issueTerms(input),
});

/** What issuing the same invoice now would charge; the same command ID gives
 * its lines the IDs they have when it is issued. */
export const previewDirectInvoice = (
  commandId: string,
  input: DirectInvoice,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    `${directPath}:preview`,
    directBody(commandId, input),
    { headers, signal },
    decodePreview,
  );

/** Issues it; the same command returns the same invoice. */
export const issueDirectInvoice = (
  commandId: string,
  input: DirectInvoice,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    directPath,
    directBody(commandId, input),
    { headers, signal, timeout: 20000 },
    decodeInvoice,
  );

export function listRecurringInvoices(
  due: boolean,
  headers: Headers,
  signal: AbortSignal,
  after?: string,
) {
  const query = new URLSearchParams({ limit: String(recurringPageSize) });
  if (due) query.set('due', 'true');
  if (after) query.set('after', after);
  return ownerRead(
    `${recurringPath}?${query}`,
    { headers, signal },
    (body): RecurringPage | null => {
      if (!object(body) || !Array.isArray(body['items'])) return null;
      const items = body['items'].map(decodeRecurring);
      const next = body['next_after'];
      return items.every((item) => item !== null) &&
        (next === null || isDirectoryId(next))
        ? { items, next }
        : null;
    },
  );
}

export const readRecurringInvoice = (
  id: string,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerRead(
    `${recurringPath}/${encodeURIComponent(id)}`,
    { headers, signal },
    decodeRecurring,
  );

const termsBody = (terms: RecurringTerms, offer: ServiceOffer) => ({
  title: terms.title,
  offer,
  interval: terms.interval,
  starts_on: terms.startsOn,
  ends_on: terms.endsOn,
});

/** Saves what is billed every period; no invoice is issued. */
export const createRecurringInvoice = (
  id: string,
  terms: RecurringTerms,
  offer: ServiceOffer,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    recurringPath,
    { id, ...termsBody(terms, offer) },
    { headers, signal },
    decodeRecurring,
  );

export const changeRecurringInvoice = (
  { id, revision }: RecurringInvoice,
  terms: RecurringTerms,
  offer: ServiceOffer,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    `${recurringPath}/${encodeURIComponent(id)}`,
    { expected_revision: revision, ...termsBody(terms, offer) },
    { headers, signal, method: 'PUT' },
    decodeRecurring,
  );

const periodBody = (
  commandId: string,
  periodFrom: string,
  terms: IssueTerms,
) => ({
  command_id: commandId,
  period_from: periodFrom,
  ...issueTerms(terms),
});

export const previewRecurringInvoice = (
  id: string,
  commandId: string,
  periodFrom: string,
  terms: IssueTerms,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    `${recurringPath}/${encodeURIComponent(id)}/invoices:preview`,
    periodBody(commandId, periodFrom, terms),
    { headers, signal },
    decodePreview,
  );

/** Issues the invoice of the period that starts on this day. */
export const issueRecurringInvoice = (
  id: string,
  commandId: string,
  periodFrom: string,
  /** The recurring invoice as the person saw it. */
  revision: number,
  terms: IssueTerms,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    `${recurringPath}/${encodeURIComponent(id)}/invoices`,
    {
      ...periodBody(commandId, periodFrom, terms),
      expected_revision: revision,
    },
    { headers, signal, timeout: 20000 },
    decodeInvoice,
  );
