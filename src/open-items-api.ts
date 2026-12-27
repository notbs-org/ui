import { ownerRead, ownerWrite, type OwnerRead } from './owner-client';
import { salesInvoicesRoute } from './sales-invoice-api';
import { isDirectoryId } from './sales-api';
import { supplierInvoicesRoute } from './supplier-invoice-api';

// Open items and the export for the tax advisor (sales-v1 4.15.0,
// procurement-v1 1.23.0, core#805). The system keeps no ledger: Sales answers
// receivables from customer invoices, Procurement payables from supplier
// invoices, both in the same item shape. Each export run is logged by its
// owner; the booking batch and the archive are generated from the run.
export const openItemsRoute = '/finance/open-items';
export const bankStatementRoute = '/finance/bank-statement';
export const taxAdvisorExportRoute = '/finance/tax-advisor-export';

export const directions = ['receivable', 'payable'] as const;
export type Direction = (typeof directions)[number];

export const openItemGrants = {
  receivable: 'sales.invoice.read',
  payable: 'procurement.supplier-invoice.read',
} as const satisfies Record<Direction, string>;
export const exportGrants = {
  receivable: 'sales.invoice.export',
  payable: 'procurement.supplier-invoice.export',
} as const satisfies Record<Direction, string>;
/** Each owner requires its read permission beside the export permission. */
export const canExport = (permissions: readonly string[], side: Direction) =>
  permissions.includes(exportGrants[side]) &&
  permissions.includes(openItemGrants[side]);

const openItemsPath: Record<Direction, string> = {
  receivable: '/v1/sales/invoices/open-items',
  payable: '/v1/procurement/supplier-invoices/open-items',
};
const exportsPath: Record<Direction, string> = {
  receivable: '/v1/sales/invoice-exports',
  payable: '/v1/procurement/supplier-invoice-exports',
};
const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
/** The side whose export an owner path starts, as the assistant names it. */
export const exportStartSide = (path: string) =>
  directions.find((side) => exportsPath[side] === path) ?? null;
/** A run's file, from the owner path the assistant names for it. */
export function exportFileOf(path: string) {
  const match = new RegExp(
    `^(/v1/[a-z/-]+)/(${uuid})/(archive|booking-batch)$`,
  ).exec(path);
  const side = match ? exportStartSide(match[1]) : null;
  return match && side
    ? { side, id: match[2], file: match[3] as ExportFile }
    : null;
}
/** Where an item's invoice opens. */
export const invoiceRoute = (side: Direction, id: string) => [
  side === 'receivable' ? salesInvoicesRoute : supplierInvoicesRoute,
  id,
];

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 300): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const date = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const instant = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 40 &&
  !Number.isNaN(Date.parse(value));
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

export type Amount = { amount: string; currency: string };
/** Signed two-decimal text and an ISO currency; credit notes are negative. */
function amount(value: unknown): Amount | null {
  return object(value) &&
    typeof value['amount'] === 'string' &&
    /^-?(?:0|[1-9]\d{0,17})\.\d{2}$/.test(value['amount']) &&
    typeof value['currency'] === 'string' &&
    /^[A-Z]{3}$/.test(value['currency'])
    ? { amount: value['amount'], currency: value['currency'] }
    : null;
}
const cents = (value: string) => BigInt(value.replace('.', ''));
const decimal = (value: bigint) => {
  const sign = value < 0n ? '-' : '';
  const size = value < 0n ? -value : value;
  return `${sign}${size / 100n}.${String(size % 100n).padStart(2, '0')}`;
};

export type OpenItem = {
  side: Direction;
  invoiceId: string;
  number: string;
  partner: string;
  invoiceDate: string;
  dueDate: string | null;
  /** Payables: paid until this day, the supplier's discount applies. */
  discountUntil: string | null;
  overdueDays: number;
  total: Amount;
  open: Amount;
  status: 'open' | 'partly_paid' | 'overdue';
  creditNote: boolean;
};
export type OpenTotal = {
  currency: string;
  count: number;
  open: string;
  overdueCount: number;
  overdue: string;
};
export type OpenItems = {
  asOf: string;
  items: OpenItem[];
  totals: OpenTotal[];
  truncated: boolean;
};

function decodeItem(value: unknown, side: Direction): OpenItem | null {
  if (!object(value)) return null;
  const total = amount(value['total']);
  const open = amount(value['open_amount']);
  const status = value['status'];
  const due = value['due_date'];
  const discount = value['cash_discount_until'];
  return value['direction'] === side &&
    isDirectoryId(value['invoice_id']) &&
    text(value['document_number'], 80) &&
    text(value['partner_name']) &&
    date(value['invoice_date']) &&
    (date(due) ||
      (side === 'payable' && (due === null || due === undefined))) &&
    count(value['overdue_days']) &&
    total !== null &&
    open !== null &&
    (status === 'open' || status === 'partly_paid' || status === 'overdue')
    ? {
        side,
        invoiceId: value['invoice_id'].toLowerCase(),
        number: value['document_number'],
        partner: value['partner_name'],
        invoiceDate: value['invoice_date'],
        dueDate: date(due) ? due : null,
        discountUntil: date(discount) ? discount : null,
        overdueDays: value['overdue_days'],
        total,
        open,
        status,
        creditNote: value['credit_note'] === true,
      }
    : null;
}

function decodeTotal(value: unknown): OpenTotal | null {
  if (!object(value)) return null;
  const open = amount(value['open']);
  const overdue = amount(value['overdue']);
  return typeof value['currency'] === 'string' &&
    /^[A-Z]{3}$/.test(value['currency']) &&
    count(value['count']) &&
    count(value['overdue_count']) &&
    open !== null &&
    overdue !== null
    ? {
        currency: value['currency'],
        count: value['count'],
        open: open.amount,
        overdueCount: value['overdue_count'],
        overdue: overdue.amount,
      }
    : null;
}

export function decodeOpenItems(
  value: unknown,
  side: Direction,
): OpenItems | null {
  if (
    !object(value) ||
    !date(value['as_of']) ||
    !Array.isArray(value['items']) ||
    value['items'].length > 500 ||
    !Array.isArray(value['totals']) ||
    typeof value['truncated'] !== 'boolean'
  )
    return null;
  const items = value['items'].map((entry) => decodeItem(entry, side));
  const totals = value['totals'].map(decodeTotal);
  if (items.includes(null) || totals.includes(null)) return null;
  return {
    asOf: value['as_of'],
    items: items as OpenItem[],
    totals: totals as OpenTotal[],
    truncated: value['truncated'],
  };
}

export function listOpenItems(
  side: Direction,
  filter: { overdue?: boolean },
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<OpenItems>> {
  const query = filter.overdue ? '?overdue=true' : '';
  return ownerRead(
    `${openItemsPath[side]}${query}`,
    { headers, signal, timeout: 15000 },
    (body) => decodeOpenItems(body, side),
  );
}

// Aging by days past the due date. Items without a due date are not due.
export const agingBuckets = [
  'current',
  'today',
  'days30',
  'days60',
  'older',
] as const;
export type AgingBucket = (typeof agingBuckets)[number];
export const agingBucket = (
  { overdueDays: days, dueDate }: Pick<OpenItem, 'overdueDays' | 'dueDate'>,
  asOf: string,
): AgingBucket =>
  days <= 0
    ? dueDate === asOf
      ? 'today'
      : 'current'
    : days <= 30
      ? 'days30'
      : days <= 60
        ? 'days60'
        : 'older';

export type BucketSum = {
  bucket: AgingBucket;
  count: number;
  /** Open amount per currency, in the order first seen. */
  sums: Amount[];
};
/** Count and open amount of the listed items per aging bucket. */
export function aging(items: readonly OpenItem[], asOf: string): BucketSum[] {
  return agingBuckets.map((bucket) => {
    const inBucket = items.filter((item) => agingBucket(item, asOf) === bucket);
    const sums = new Map<string, bigint>();
    for (const item of inBucket)
      sums.set(
        item.open.currency,
        (sums.get(item.open.currency) ?? 0n) + cents(item.open.amount),
      );
    return {
      bucket,
      count: inBucket.length,
      sums: [...sums].map(([currency, sum]) => ({
        amount: decimal(sum),
        currency,
      })),
    };
  });
}

export type ExportSettings = {
  advisor_number?: string;
  client_number?: string;
  account_length?: number;
  partner_account?: string;
  accounts?: Record<string, string>;
  tax_keys?: Record<string, string>;
};
export type ExportRun = {
  side: Direction;
  id: string;
  from: string;
  to: string;
  createdAt: string;
  createdBy: string | null;
  settings: ExportSettings;
  overlap: 'skip_exported' | 'repeat' | null;
  invoiceCount: number;
  /** Procurement: invoices of the period still waiting for a decision. */
  undecided: number;
  /** Procurement: invoices left out because they are not in EUR. */
  notInEur: string[];
};

const digits = (value: unknown, pattern: RegExp) =>
  value === undefined || (typeof value === 'string' && pattern.test(value));
const accountMap = (value: unknown, pattern: RegExp) =>
  value === undefined ||
  (object(value) &&
    Object.keys(value).length <= 30 &&
    Object.values(value).every(
      (entry) => typeof entry === 'string' && pattern.test(entry),
    ));

function decodeSettings(value: unknown): ExportSettings | null {
  if (!object(value)) return null;
  const length = value['account_length'];
  return digits(value['advisor_number'], /^[0-9]{4,7}$/) &&
    digits(value['client_number'], /^[0-9]{1,5}$/) &&
    digits(value['partner_account'], /^[0-9]{1,9}$/) &&
    (length === undefined ||
      (typeof length === 'number' &&
        Number.isInteger(length) &&
        length >= 4 &&
        length <= 8)) &&
    accountMap(value['accounts'], /^[0-9]{1,9}$/) &&
    accountMap(value['tax_keys'], /^[0-9]{1,4}$/)
    ? (value as ExportSettings)
    : null;
}

export function decodeExportRun(
  value: unknown,
  side: Direction,
): ExportRun | null {
  if (!object(value)) return null;
  const settings = decodeSettings(value['settings']);
  const overlap = value['overlap'];
  const notInEur = value['not_in_eur'];
  const undecided = value['undecided'];
  const name = value['created_by_name'];
  if (
    !isDirectoryId(value['id']) ||
    !date(value['from']) ||
    !date(value['to']) ||
    !instant(value['created_at']) ||
    !count(value['invoice_count']) ||
    settings === null ||
    (overlap !== undefined &&
      overlap !== null &&
      overlap !== 'skip_exported' &&
      overlap !== 'repeat') ||
    (name !== undefined && name !== null && !text(name, 200)) ||
    (undecided !== undefined && !count(undecided)) ||
    (notInEur !== undefined &&
      (!Array.isArray(notInEur) ||
        notInEur.some(
          (entry) => !object(entry) || !text(entry['document_number'], 80),
        )))
  )
    return null;
  return {
    side,
    id: value['id'].toLowerCase(),
    from: value['from'],
    to: value['to'],
    createdAt: value['created_at'],
    createdBy: typeof name === 'string' ? name : null,
    settings,
    overlap:
      overlap === 'skip_exported' || overlap === 'repeat' ? overlap : null,
    invoiceCount: value['invoice_count'],
    undecided: typeof undecided === 'number' ? undecided : 0,
    notInEur: Array.isArray(notInEur)
      ? notInEur.map(
          (entry: Record<string, unknown>) =>
            entry['document_number'] as string,
        )
      : [],
  };
}

/** The owner's export log, newest first. */
export function listExportRuns(
  side: Direction,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<ExportRun[]>> {
  return ownerRead(
    `${exportsPath[side]}?limit=50`,
    { headers, signal, timeout: 15000 },
    (body) => {
      if (!object(body) || !Array.isArray(body['items'])) return null;
      const runs = body['items'].map((entry) => decodeExportRun(entry, side));
      return runs.includes(null) ? null : (runs as ExportRun[]);
    },
  );
}

/** The invoices of a period that need one account, by its key in `accounts`. */
export type AccountCase = { key: string; numbers: string[] };

/** Which accounts an export of the period asks for; nothing is stored. */
export function previewExport(
  side: Direction,
  { from, to }: { from: string; to: string },
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<AccountCase[]>> {
  return ownerRead(
    `${exportsPath[side]}/preview?${new URLSearchParams({ from, to })}`,
    { headers, signal, timeout: 15000 },
    (body) => {
      if (!object(body) || !Array.isArray(body['account_cases'])) return null;
      const cases = body['account_cases'].map((entry: unknown) =>
        object(entry) &&
        text(entry['key'], 40) &&
        Array.isArray(entry['document_numbers'])
          ? {
              key: entry['key'],
              numbers: entry['document_numbers'].filter((number: unknown) =>
                text(number, 80),
              ),
            }
          : null,
      );
      return cases.includes(null) ? null : (cases as AccountCase[]);
    },
  );
}

export type ExportInput = {
  commandId: string;
  from: string;
  to: string;
  settings?: ExportSettings;
  overlap?: 'skip_exported' | 'repeat';
};

/** Logs one export run; an identical retry returns the same run. */
export function startExport(
  side: Direction,
  input: ExportInput,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerWrite(
    exportsPath[side],
    {
      command_id: input.commandId,
      from: input.from,
      to: input.to,
      ...(input.settings && Object.keys(input.settings).length
        ? { settings: input.settings }
        : {}),
      ...(input.overlap ? { overlap: input.overlap } : {}),
    },
    // The run lists every exported invoice: up to 1000 in Sales.
    { headers, signal, timeout: 60000 },
    (body) => decodeExportRun(body, side),
  );
}

/** Two dates overlap when neither ends before the other starts. */
export const overlaps = (
  run: { from: string; to: string },
  from: string,
  to: string,
) => run.from <= to && from <= run.to;

export const exportFiles = ['archive', 'booking-batch'] as const;
export type ExportFile = (typeof exportFiles)[number];
/** What a download needs of a run. */
export type ExportFileRun = Pick<ExportRun, 'side' | 'id' | 'from' | 'to'>;
export type ExportDownload =
  | { kind: 'ready'; file: Blob; name: string }
  | { kind: 'denied' | 'missing' | 'unavailable' };

const fileLabel: Record<Direction, string> = {
  receivable: 'Ausgangsrechnungen',
  payable: 'Eingangsrechnungen',
};

/** The ZIP (booking batch and documents) or the CSV of a run, in memory. */
export async function downloadExport(
  run: ExportFileRun,
  file: ExportFile,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ExportDownload> {
  const zip = file === 'archive';
  try {
    const response = await fetch(
      `${exportsPath[run.side]}/${encodeURIComponent(run.id)}/${file}`,
      {
        headers: {
          ...headers,
          Accept: zip ? 'application/zip' : 'text/csv',
        },
        signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
        cache: 'no-store',
        redirect: 'error',
      },
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 404) return { kind: 'missing' };
    const type = response.headers.get('Content-Type') ?? '';
    if (
      !response.ok ||
      !(zip ? /^application\/zip(?:;|$)/i : /^text\/csv(?:;|$)/i).test(type)
    )
      return { kind: 'unavailable' };
    const blob = await response.blob();
    if (!blob.size || blob.size > 200 * 1024 * 1024)
      return { kind: 'unavailable' };
    const named = /filename="([\w.-]{1,120})"/.exec(
      response.headers.get('Content-Disposition') ?? '',
    )?.[1];
    return {
      kind: 'ready',
      file: new Blob([blob], { type: zip ? 'application/zip' : 'text/csv' }),
      name:
        named ??
        `${fileLabel[run.side]}_${run.from}_${run.to}.${zip ? 'zip' : 'csv'}`,
    };
  } catch {
    return { kind: 'unavailable' };
  }
}
