import {
  calculationPath,
  emptyCalculation,
  type Calculation,
} from './calculation-api';
import {
  ownerRead,
  ownerRequest,
  ownerWrite,
  writeOutcome,
  type OwnerWrite,
} from './owner-client';
import { isDirectoryId } from './sales-api';
import { decodeQuotation, isQuotationNumber } from './sales-quotation-api';

// The list of internal calculations (sales-v1.yaml, core#900). Sales sorts,
// filters and pages; only who may read calculations gets an answer.
export const calculationsRoute = '/sales/calculations';
const listPath = `/v1${calculationsRoute}`;

export const calculationStatuses = [
  'in_work',
  'offered',
  'issued',
  'accepted',
  'declined',
  'expired',
] as const;
export type CalculationStatus = (typeof calculationStatuses)[number];

export const calculationSorts = [
  'updated',
  'subject',
  'customer',
  'price',
  'margin',
  'status',
] as const;
export type CalculationSort = (typeof calculationSorts)[number];

/** A calculation in the list: what names it, what it comes to, where it is. */
export interface ListedCalculation {
  quotationId: string;
  quotationRevision: number;
  version: number;
  revision: number;
  status: CalculationStatus;
  subject: string | null;
  customer: { code: string; name: string } | null;
  number: string | null;
  price: string;
  margin: string | null;
  marginPercent: string | null;
  /** Never issued: it can be deleted. */
  discardable: boolean;
  updatedAt: string;
  updatedByName: string | null;
}

export interface CalculationQuery {
  offset: number;
  limit: number;
  text?: string;
  status?: CalculationStatus | '';
  withoutCustomer?: boolean;
  /** The templates instead of the calculations. */
  templates?: boolean;
  sort?: CalculationSort;
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;
const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null;
const eur = (value: unknown) =>
  object(value) &&
  value['currency'] === 'EUR' &&
  typeof value['amount'] === 'string' &&
  /^-?\d+\.\d{2}$/.test(value['amount'])
    ? value['amount']
    : null;

function listed(row: unknown): ListedCalculation | null {
  if (!object(row) || !isDirectoryId(row['quotation_id'])) return null;
  const customer = row['customer'];
  const number = row['quotation_number'];
  const price = eur(row['price']);
  if (
    !count(row['quotation_revision']) ||
    !count(row['version']) ||
    !count(row['revision']) ||
    !calculationStatuses.includes(row['status'] as CalculationStatus) ||
    price === null ||
    typeof row['updated_at'] !== 'string' ||
    (number !== undefined && !isQuotationNumber(number)) ||
    (customer !== undefined &&
      !(object(customer) && text(customer['code']) && text(customer['name'])))
  )
    return null;
  return {
    quotationId: row['quotation_id'].toLowerCase(),
    quotationRevision: row['quotation_revision'],
    version: row['version'],
    revision: row['revision'],
    status: row['status'] as CalculationStatus,
    subject: text(row['subject']),
    customer: object(customer)
      ? { code: String(customer['code']), name: String(customer['name']) }
      : null,
    number: text(number),
    price,
    margin: eur(row['margin']),
    marginPercent: text(row['margin_percent']),
    discardable: row['discardable'] === true,
    updatedAt: row['updated_at'],
    updatedByName: text(row['updated_by_name']),
  };
}

type Headers = Record<string, string>;

export function listCalculations(
  query: CalculationQuery,
  headers: Headers,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({
    offset: String(query.offset),
    limit: String(query.limit),
  });
  if (query.text) params.set('text', query.text);
  if (query.status) params.set('status', query.status);
  if (query.withoutCustomer) params.set('without_customer', 'true');
  if (query.templates) params.set('templates', 'true');
  if (query.sort) params.set('sort', query.sort);
  return ownerRead(`${listPath}?${params}`, { headers, signal }, (body) => {
    if (!object(body) || !Array.isArray(body['items']) || !count(body['total']))
      return null;
    const items = body['items'].map(listed);
    return items.every((item) => item !== null)
      ? { items: items as ListedCalculation[], total: body['total'] }
      : null;
  });
}

/** Starts a calculation with its quotation, also before the customer is
 * known; a repeated ID returns the same one. */
export const startCalculation = (
  start: {
    quotation_id: string;
    customer_id?: string;
    subject?: string;
    delivery_date?: string;
    template?: boolean;
  },
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    listPath,
    { ...start, calculation: emptyCalculation() },
    { headers, signal },
    decodeQuotation,
  );

/** Starts a quotation with a copy of a calculation; its customer may still
 * be open. */
export const copyCalculation = (
  saved: Pick<Calculation, 'quotationId' | 'version'>,
  target: {
    quotation: string;
    customer?: string;
    subject?: string;
    template?: boolean;
  },
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    calculationPath(saved.quotationId, '/copy'),
    {
      quotation_id: target.quotation,
      ...(target.customer ? { customer_id: target.customer } : {}),
      ...(target.subject ? { subject: target.subject } : {}),
      version: saved.version,
      ...(target.template ? { template: true } : {}),
    },
    { headers, signal, timeout: 20000 },
    decodeQuotation,
  );

/** Deletes a calculation whose quotation was never issued, with both. */
export async function discardCalculation(
  saved: ListedCalculation,
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<true>> {
  try {
    const response = await ownerRequest(
      `${listPath}/${saved.quotationId}/discard`,
      { headers, signal },
      {
        expected_revision: saved.revision,
        expected_quotation_revision: saved.quotationRevision,
      },
    );
    return response.status === 204
      ? { kind: 'ok', value: true }
      : await writeOutcome<true>(response, () => null);
  } catch {
    return { kind: 'unknown' };
  }
}
