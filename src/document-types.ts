import type { Message } from './messages';

// File formats of the Documents contract. `upload: false` marks a format the
// Workspace recognizes in owner responses but does not offer for upload yet.
export interface DocumentFormat {
  readonly mediaType: string;
  readonly label: Message;
  readonly extensions: readonly string[];
  readonly upload: boolean;
  // A stricter owner limit than the general per-file limit, in bytes.
  readonly maxBytes?: number;
}

export const documentFormats: readonly DocumentFormat[] = [
  {
    mediaType: 'application/pdf',
    label: 'documentTypePdf',
    extensions: ['.pdf'],
    upload: true,
  },
  {
    mediaType: 'image/png',
    label: 'documentTypePng',
    extensions: ['.png'],
    upload: true,
  },
  {
    mediaType: 'image/jpeg',
    label: 'documentTypeJpeg',
    extensions: ['.jpg', '.jpeg'],
    upload: true,
  },
  // An SVG is a document, not inert pixels, so it is only downloaded.
  {
    mediaType: 'image/svg+xml',
    label: 'documentTypeSvg',
    extensions: ['.svg'],
    upload: true,
  },
  {
    mediaType: 'text/plain',
    label: 'documentTypeText',
    extensions: ['.txt'],
    upload: true,
  },
  {
    mediaType: 'text/csv',
    label: 'documentTypeCsv',
    extensions: ['.csv'],
    upload: true,
  },
  {
    mediaType: 'application/json',
    label: 'documentTypeJson',
    extensions: ['.json'],
    upload: true,
  },
  // Native mail is stored as evidence (Documents 1.2.0, Backend core#622).
  // A preview shows mail as plain text only: its content is untrusted.
  {
    mediaType: 'message/rfc822',
    label: 'documentTypeEml',
    extensions: ['.eml'],
    upload: true,
  },
  {
    mediaType: 'application/vnd.ms-outlook',
    label: 'documentTypeMsg',
    extensions: ['.msg'],
    upload: true,
    maxBytes: 4 * 1024 * 1024,
  },
];

// Kinds every organization has in Documents 1.7; configured categories add
// to these. Their names are translated here rather than taken from the owner.
export const builtInFileKinds = {
  drawing: 'fileKindDrawing',
  'supplier-quote': 'fileKindSupplierQuote',
  'data-sheet': 'fileKindDataSheet',
} as const satisfies Record<string, Message>;
export const drawingKind = 'drawing';

export function builtInFileKind(code: string | null): Message | null {
  return code && Object.hasOwn(builtInFileKinds, code)
    ? builtInFileKinds[code as keyof typeof builtInFileKinds]
    : null;
}

const unknownFormat: DocumentFormat = {
  mediaType: '',
  label: 'documentTypeOther',
  extensions: [],
  upload: false,
};

export function documentFormat(mediaType: string): DocumentFormat {
  return (
    documentFormats.find((format) => format.mediaType === mediaType) ??
    unknownFormat
  );
}

// The owner verifies the declared type against the bytes; the browser's own
// guess (e.g. CSV as a spreadsheet type on Windows) is not used.
export function formatForFile(name: string): DocumentFormat | null {
  const lower = name.trim().toLowerCase();
  return (
    documentFormats.find((format) =>
      format.extensions.some((extension) => lower.endsWith(extension)),
    ) ?? null
  );
}

export const uploadAccept = documentFormats
  .filter((format) => format.upload)
  .flatMap((format) => [...format.extensions, format.mediaType])
  .join(',');

// Business records that can carry documents. `available` kinds have a
// scoped owner read and attach decision in Documents 1.2.0 (Backend
// core#622); `route` names the Workspace page that reads the same record,
// where one exists. `no-owner` records have no Documents reference kind yet.
export type DocumentSubjectStatus = 'available' | 'no-owner';
export interface DocumentSubjectType {
  readonly area: string;
  readonly label: Message;
  readonly kind: string | null;
  readonly status: DocumentSubjectStatus;
  // Grants that let the owner allow reading and attaching; hints only.
  readonly read: readonly string[];
  readonly attach: readonly string[];
  /** Another way to be allowed to attach. */
  readonly attachOr?: readonly string[];
  readonly route?: (id: string) => readonly string[];
}

const partnerType = {
  kind: 'partner',
  status: 'available',
  read: ['master-data.partner.read'],
  attach: ['master-data.partner.read', 'master-data.partner.details.write'],
  route: (id: string) => ['/partners', id],
} as const;
const supplierQuoteType = {
  status: 'available',
  read: ['procurement.supplier-quote-draft.read'],
  attach: [
    'procurement.supplier-quote-draft.read',
    'procurement.supplier-quote-draft.write',
  ],
} as const;

export const documentSubjectTypes: readonly DocumentSubjectType[] = [
  {
    area: 'article',
    label: 'documentSubjectArticle',
    kind: 'article',
    status: 'available',
    read: ['master-data.article.read'],
    attach: ['master-data.article.read', 'master-data.article.rename'],
    route: (id) => ['/products', id],
  },
  // Customers and suppliers are both partners in Master Data.
  { area: 'customer', label: 'documentSubjectCustomer', ...partnerType },
  { area: 'supplier', label: 'documentSubjectSupplier', ...partnerType },
  {
    area: 'sales-quotation',
    label: 'documentSubjectSalesQuotation',
    kind: 'sales-quotation',
    status: 'available',
    read: ['sales.quotation.read'],
    attach: ['sales.quotation.read', 'sales.quotation.draft.write'],
    route: (id) => ['/sales/quotations', id],
  },
  {
    // Single-line orders only; partial orders have no Documents mapping.
    area: 'sales-order',
    label: 'documentSubjectSalesOrder',
    kind: 'sales-order',
    status: 'available',
    read: ['sales.order.read'],
    attach: ['sales.order.read', 'sales.order.draft.create'],
    route: (id) => ['/sales/orders', id],
  },
  {
    area: 'supplier-quotation',
    label: 'documentSubjectSupplierQuotation',
    kind: 'supplier-quotation',
    ...supplierQuoteType,
  },
  {
    // A separate owner namespace, even for the same draft UUID.
    area: 'configured-supplier-quotation',
    label: 'documentSubjectSupplierQuotation',
    kind: 'configured-supplier-quotation',
    ...supplierQuoteType,
  },
  {
    area: 'purchase-order',
    label: 'documentSubjectPurchaseOrder',
    kind: 'order-purchase-order',
    status: 'available',
    read: ['procurement.purchase-order.read'],
    attach: [
      'procurement.purchase-order.read',
      'procurement.purchase-order.issue',
    ],
    // Who receives the goods files the delivery note.
    attachOr: [
      'procurement.purchase-order.read',
      'inventory.purchase-receipt.write',
    ],
    route: (id) => ['/purchase-orders', id],
  },
  {
    // Completed standalone whole-EA runs; measured runs have no mapping.
    area: 'stock-run',
    label: 'documentSubjectStockRun',
    kind: 'stock-run-completion',
    status: 'available',
    read: ['manufacturing.stock-run.read'],
    attach: [
      'manufacturing.stock-run.read',
      'manufacturing.stock-run.complete',
    ],
    route: (id) => ['/manufacturing/stock-runs', id],
  },
  {
    area: 'manufacturing-order',
    label: 'documentSubjectManufacturingOrder',
    kind: null,
    status: 'no-owner',
    read: [],
    attach: [],
  },
  {
    area: 'delivery-note',
    label: 'documentSubjectDeliveryNote',
    kind: null,
    status: 'no-owner',
    read: [],
    attach: [],
  },
  {
    area: 'invoice',
    label: 'documentSubjectInvoice',
    kind: null,
    status: 'no-owner',
    read: [],
    attach: [],
  },
  {
    area: 'delivered-unit',
    label: 'documentSubjectDeliveredUnit',
    kind: 'delivered-unit',
    status: 'available',
    read: ['inventory.instance.read'],
    attach: ['inventory.instance.read', 'inventory.instance.change'],
    route: (id) => ['/delivered-units', id],
  },
];

// A partner reference does not say whether it is a customer or a supplier.
const otherKinds: Record<string, Message> = {
  partner: 'documentSubjectPartner',
};

export function subjectType(kind: string): DocumentSubjectType | undefined {
  return documentSubjectTypes.find(
    (type) => type.kind === kind && type.status === 'available',
  );
}

export function subjectLabel(kind: string): Message {
  return (
    (Object.hasOwn(otherKinds, kind) ? otherKinds[kind] : undefined) ??
    documentSubjectTypes.find((type) => type.kind === kind)?.label ??
    'documentSubjectOther'
  );
}
