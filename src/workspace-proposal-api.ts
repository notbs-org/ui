import { isMeasure, isUnit } from './part-quantity';
import { bomExplorerRoute } from './bom-explorer-api';
import { refusalOf, type Refusal } from './refusal';
import { decodeInvitation, type Invitation } from './access-api';
import { classificationRoute } from './article-classification-api';
import { deliveredUnitsRoute } from './delivered-unit-api';
import { usersManageGrant } from './access-api';
import { isArticleId } from './article-api';
import { readBoundedJson } from './bounded-json';
import { normalizeTag } from './tag-values';
import {
  attributeChangeText,
  decodeAttributeChanges,
  importRoute,
  stockImportRoute,
} from './master-data-import-api';
import { isPurchaseOrderNumber } from './purchase-directory-api';
import { assemblyOrdersRoute } from './assembly-order-api';
import { stockCorrectionRoute, stockSku } from './stock-correction-api';
import { calendarDate } from './calendar-date';
import type { Message } from './messages';
import { workingTimeRoute } from './working-time-api';

const supplierConfirmationWrite =
  'procurement.purchase-order.confirmation.write';

// Commands the assistant prepared for confirmation (core#643,
// contracts/openapi/registry-workspace-proposals-v1.yaml). Nothing is written
// before the person confirms; the owner checks its own permission then.
export type ProposalCommand =
  | 'supplier_confirmation'
  | 'add_user'
  | 'set_user_roles'
  | 'sales_quotation'
  | 'sales_order_from_quotation'
  | 'purchase_order_drafts'
  | 'goods_receipt'
  | 'shipment'
  | 'master_data_import'
  | 'stock_correction'
  | 'stock_import'
  | 'order_remainder_cancellation'
  | 'order_delivery_date'
  | 'reorder_purchase_orders'
  | 'stock_purchase_order'
  | 'quotation_mail'
  | 'invoice_mail'
  | 'purchase_order_mail'
  | 'assembly_order'
  | 'assembly_completion'
  | 'service_case'
  | 'working_time'
  | 'partner_note'
  | 'article_registration'
  | 'partner_registration'
  | 'record_tagging'
  | 'article_classes'
  | 'company_profile'
  | 'quotation_issue'
  | 'quotation_decision'
  | 'purchase_order_issue'
  | 'bill_of_materials';
export type ProposalStatus =
  'pending' | 'expired' | 'confirming' | 'confirmed' | 'rejected' | 'cancelled';
export type ProposalFact =
  | 'sku'
  | 'name'
  | 'quantity'
  | 'keeps'
  | 'shipped'
  | 'deliveryDate'
  | 'ready'
  | 'open'
  | 'ordered'
  | 'received'
  | 'booking'
  | 'unitPrice'
  | 'salesPrice'
  | 'purchasePrice'
  | 'supplier'
  | 'leadTime'
  | 'supplierNumber'
  | 'class'
  | 'attributes'
  | 'tags'
  | 'net'
  | 'number';
// What a new article or partner takes over from its source (core#881), and
// the tag a tagging proposal adds.
export type ProposalDetail =
  | 'unit'
  | 'problem'
  | 'assignee'
  | 'dueOn'
  | 'lastWork'
  | 'supplierNumber'
  | 'price'
  | 'manufacturer'
  | 'leadTime'
  | 'supplier'
  | 'attributes'
  | 'code'
  | 'address'
  | 'contact'
  | 'tags'
  | 'tag'
  | 'newTag'
  | 'to'
  | 'subject'
  | 'files'
  | 'message';
export type ProposalSource = {
  kind: 'document' | 'sales-quotation' | 'assistant-request';
  id: string;
  label: string;
};
/** How a proposal ended; none of these can be applied again. */
export type ProposalDecision =
  | { kind: 'confirmed'; replayed: boolean; outcome: ProposalOutcome }
  | { kind: 'cancelled' }
  | {
      kind: 'refused';
      title: string | null;
      detail: string | null;
      refusal: Refusal | null;
    }
  | { kind: 'closed'; notice: Message };
/** `before` is what an existing record says until the person confirms. */
export type ProposalLine = {
  fact: ProposalFact;
  value: string;
  before?: string;
}[];
type SupplierTerms = {
  date: string;
  quantity: string;
  unit: string;
  price: string;
  currency: string;
  per: string;
};
export type SupplierComparison = {
  item: string;
  ordered: SupplierTerms;
  confirmed: SupplierTerms;
};
export type ProposalParty = { role: 'customer' | 'supplier'; text: string };
export type ProposalGroup = {
  party: ProposalParty | null;
  lines: ProposalLine[];
  total: string | null;
  expected: string | null;
};
export type Proposal = {
  id: string;
  command: ProposalCommand;
  status: ProposalStatus;
  summary: string;
  permission: string;
  expiresAt: number;
  reference: string | null;
  party: ProposalParty | null;
  groups: ProposalGroup[];
  comparisons: SupplierComparison[];
  total: string | null;
  /** The total and the prices of the lines include VAT. */
  pricesIncludeVat: boolean;
  /** A list of articles that all exist already: only what changes on them. */
  changesOnly: boolean;
  details: { fact: ProposalDetail; value: string }[];
  // Existing records that look alike: the person checks them first.
  similar: string[];
  source: ProposalSource | null;
  /** The person's own AI program that prepared it over MCP. */
  program: string | null;
  // What "Edit" puts into the create page, for a new article or partner.
  draft: ProposalDraft | null;
  /** Kept with the conversation once the person has decided. */
  decision?: ProposalDecision;
};
export type ProposalDraft =
  | {
      kind: 'article';
      sku: string;
      name: string;
      // EUR per piece as the owner reports it, e.g. `1234.50`.
      purchasePrice: string | null;
      supplierNumber: string | null;
      leadTime: string | null;
      supplier: { id: string; code: string; name: string } | null;
      tags: string[];
    }
  | {
      kind: 'partner';
      code: string;
      name: string;
      roles: ('customer' | 'supplier')[];
    };
export type ProposalCandidate = {
  resource: 'partner' | 'article';
  id: string;
  label: string;
  name: string;
};
// What a confirmation created, with a Workspace page where one exists.
export type ProposalOutcome = {
  invitation?: Invitation;
  email?: string;
  // What a registration could not take over after the record was created.
  incomplete?: ('commercial' | 'tags' | 'document')[];
  text: string | null;
  link: readonly [string, ...string[]] | null;
  // Why a confirmed mail was not sent; empty when the owner names no reason.
  mailError?: string;
};
export type ConfirmResult =
  | {
      kind: 'confirmed';
      proposal: Proposal;
      replayed: boolean;
      outcome: ProposalOutcome;
    }
  | {
      kind: 'problem';
      status: number;
      title: string | null;
      detail: string | null;
      refusal: Refusal | null;
    }
  | { kind: 'failed'; status: number };

const commands: readonly ProposalCommand[] = [
  'supplier_confirmation',
  'add_user',
  'set_user_roles',
  'sales_quotation',
  'sales_order_from_quotation',
  'purchase_order_drafts',
  'goods_receipt',
  'shipment',
  'master_data_import',
  'stock_correction',
  'stock_import',
  'order_remainder_cancellation',
  'order_delivery_date',
  'reorder_purchase_orders',
  'stock_purchase_order',
  'quotation_mail',
  'invoice_mail',
  'purchase_order_mail',
  'assembly_order',
  'assembly_completion',
  'service_case',
  'working_time',
  'partner_note',
  'article_registration',
  'partner_registration',
  'record_tagging',
  'article_classes',
  'company_profile',
  'quotation_issue',
  'quotation_decision',
  'purchase_order_issue',
  'bill_of_materials',
];
const statuses: readonly ProposalStatus[] = [
  'pending',
  'expired',
  'confirming',
  'confirmed',
  'rejected',
  'cancelled',
];

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, limit = 200): string | null {
  return typeof value === 'string' &&
    value.trim() &&
    Array.from(value).length <= limit &&
    !/[\u0000-\u001f\u007f]/.test(value)
    ? value
    : null;
}

// Owner values stay exactly as reported: strings are shown verbatim.
function amount(value: unknown): string | null {
  if (typeof value === 'string') return text(value, 64);
  if (!record(value)) return null;
  const figure = text(value['amount'], 32);
  const currency = text(value['currency'], 8);
  if (!figure || !currency) return null;
  const per = record(value['per']) ? quantity(value['per']) : null;
  return per && per !== '1 EA'
    ? `${currency} ${figure} / ${per}`
    : `${currency} ${figure}`;
}

function quantity(value: unknown): string | null {
  if (typeof value === 'string') return text(value, 32);
  if (!record(value)) return null;
  const figure = text(value['value'], 32);
  const unit = text(value['unit'], 16);
  return figure && unit ? `${figure} ${unit}` : null;
}

function party(
  value: unknown,
  role: ProposalParty['role'],
): ProposalParty | null {
  if (!record(value)) return null;
  const name = text(value['name']);
  const code = text(value['code'], 64);
  if (!name && !code) return null;
  return {
    role,
    text: name && code ? `${name} (${code})` : (name ?? code ?? ''),
  };
}

function terms(value: unknown): SupplierTerms | null {
  if (!record(value)) return null;
  const { delivery_date: date, quantity, unit_price: price } = value;
  if (
    !calendarDate(date) ||
    !record(quantity) ||
    !record(price) ||
    !record(price['per'])
  )
    return null;
  const { value: count, unit } = quantity;
  const { amount, currency, per } = price;
  const basis = per['value'];
  return isUnit(unit) &&
    isMeasure(count, unit) &&
    count !== '0' &&
    typeof amount === 'string' &&
    /^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/.test(amount) &&
    typeof currency === 'string' &&
    /^[A-Z]{3}$/.test(currency) &&
    per['unit'] === unit &&
    isMeasure(basis, unit) &&
    basis !== '0'
    ? { date, quantity: count, unit, price: amount, currency, per: basis }
    : null;
}

// Only compare complete lines on the same basis as the purchase order.
function comparisons(lines: unknown): SupplierComparison[] | null {
  if (!Array.isArray(lines) || !lines.length || lines.length > 50) return null;
  const rows: SupplierComparison[] = [];
  for (const line of lines) {
    if (!record(line)) return null;
    // The article's own number, or a text line's name, where the supplier has none.
    const item =
      text(line['supplier_article_number']) ??
      text(line['sku'], 64) ??
      text(line['name']);
    const ordered = terms(line['ordered']);
    const confirmed = terms(line['confirmed']);
    if (
      !item ||
      !ordered ||
      !confirmed ||
      ordered.unit !== confirmed.unit ||
      ordered.currency !== confirmed.currency ||
      ordered.per !== confirmed.per
    )
      return null;
    rows.push({ item, ordered, confirmed });
  }
  return rows;
}

// How an existing article is bought, before and after, beside its sales price
// where that changes. What goes away is "–".
export function purchase(value: unknown, salesPrice?: unknown): ProposalLine {
  const bought = record(value) ? value : {};
  const supplier = (value: unknown) => party(value, 'supplier')?.text ?? null;
  const days = (value: unknown) =>
    typeof value === 'number' && Number.isInteger(value) ? `${value}` : null;
  const shown: ProposalLine = [];
  for (const [fact, change, read] of [
    ['salesPrice', salesPrice, amount],
    ['purchasePrice', bought['price'], amount],
    ['supplier', bought['supplier'], supplier],
    ['leadTime', bought['lead_time_days'], days],
    ['supplierNumber', bought['supplier_article_number'], text],
  ] as const) {
    if (!record(change)) continue;
    const before = read(change['before']);
    const after = read(change['after']);
    if (before || after)
      shown.push({ fact, value: after ?? '–', ...(before ? { before } : {}) });
  }
  return shown;
}

function line(value: unknown): ProposalLine | null {
  if (!record(value)) return null;
  // A goods receipt: what comes in now, beside what was ordered and is here.
  const receipt = 'received' in value && 'open' in value;
  const facts: ProposalLine = [];
  const add = (fact: ProposalFact, shown: string | null) => {
    if (shown) facts.push({ fact, value: shown });
  };
  add('sku', text(value['sku'], 64) ?? text(value['article'], 100));
  add('name', text(value['name']));
  if (receipt) {
    add('ordered', quantity(value['ordered']));
    add('received', quantity(value['received']));
    // What arrived now; without a count everything still open.
    add('booking', quantity(value['quantity'] ?? value['open']));
    return facts;
  }
  add('quantity', quantity(value['quantity'] ?? value['ordered']));
  // A cancelled rest: each line keeps what shipped (core#710). Only a
  // shipment's lines say what is ready.
  add('ready' in value ? 'shipped' : 'keeps', quantity(value['shipped']));
  // A proposed delivery date per line (core#715).
  if ('delivery_date' in value)
    add(
      'deliveryDate',
      value['delivery_date'] === null ? '—' : text(value['delivery_date'], 32),
    );
  add('ready', quantity(value['ready']));
  add('open', quantity(value['open'] ?? value['outstanding']));
  add('unitPrice', amount(value['unit_price']));
  add('salesPrice', amount(value['sales_price']));
  add('purchasePrice', amount(value['purchase_price']));
  add('supplier', text(value['supplier']));
  facts.push(...purchase(value['purchase']));
  add('class', text(value['class']));
  add(
    'attributes',
    (decodeAttributeChanges(value['attributes']) ?? [])
      .map(attributeChangeText)
      .join(', '),
  );
  add(
    'tags',
    Array.isArray(value['tags'])
      ? value['tags'].map((tag) => `#${String(tag)}`).join(', ')
      : null,
  );
  add('net', amount(value['net']));
  return facts.length ? facts : null;
}

function lines(value: unknown): ProposalLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 100)
    .map(line)
    .filter((entry): entry is ProposalLine => entry !== null);
}

function reference(details: Record<string, unknown>): string | null {
  for (const [key, field] of [
    ['quotation', 'quotation_number'],
    ['sales_order', 'order_number'],
    ['purchase_order', 'purchase_order_number'],
    ['invoice', 'invoice_number'],
    ['assembly_order', 'assembly_order_number'],
  ] as const) {
    const holder = details[key];
    if (record(holder)) {
      const number = text(holder[field], 64);
      if (number) return number;
    }
  }
  return null;
}

// The partner a registration creates, shown by name and role.
function newPartner(value: unknown): ProposalParty | null {
  if (!record(value) || !Array.isArray(value['roles'])) return null;
  const name = text(value['name']);
  const role = value['roles'].includes('supplier') ? 'supplier' : 'customer';
  return name ? { role, text: name } : null;
}

function source(value: unknown): ProposalSource | null {
  if (!record(value)) return null;
  const { kind, id } = value;
  const label = text(value['label']);
  return (kind === 'document' ||
    kind === 'sales-quotation' ||
    kind === 'assistant-request') &&
    typeof id === 'string' &&
    isArticleId(id) &&
    label
    ? { kind, id, label }
    : null;
}

const detailKeys: Readonly<Record<string, ProposalDetail>> = {
  supplier_article_number: 'supplierNumber',
  price: 'price',
  manufacturer: 'manufacturer',
  lead_time_days: 'leadTime',
  supplier: 'supplier',
};

const validTag = (tag: unknown): tag is string =>
  typeof tag === 'string' && normalizeTag(tag) === tag;

function tags(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const shown = value
    .slice(0, 8)
    .filter(validTag)
    .map((tag) => tag);
  return shown.length ? shown.join(', ') : null;
}

// The tag and the records a tagging proposal changes (registry-v1 record_tagging).
function tagging(details: Record<string, unknown>) {
  const tag = validTag(details['tag']) ? details['tag'] : null;
  const resource = details['resource'];
  if (!tag || (resource !== 'article' && resource !== 'partner')) return null;
  const records = Array.isArray(details['records'])
    ? details['records'].slice(0, 20).flatMap((entry): ProposalLine[] => {
        if (!record(entry)) return [];
        const code = text(entry['code'], 64);
        const name = text(entry['name']);
        if (!code) return [];
        const line: ProposalLine = [
          { fact: resource === 'article' ? 'sku' : 'number', value: code },
        ];
        if (name) line.push({ fact: 'name', value: name });
        return [line];
      })
    : [];
  if (!records.length) return null;
  return {
    detail: {
      fact:
        details['new_tag'] === true ? ('newTag' as const) : ('tag' as const),
      value: tag,
    },
    records,
  };
}

/** One line per new class: its attributes with what their values look like. */
function classLines(value: unknown): ProposalLine[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 8) return null;
  const shown: ProposalLine[] = [];
  for (const entry of value) {
    if (!record(entry) || !Array.isArray(entry['attributes'])) return null;
    const name = text(entry['name'], 120);
    const names = entry['attributes'].map((attribute) =>
      record(attribute) ? text(attribute['name'], 120) : null,
    );
    if (!name || !names.length || names.includes(null)) return null;
    shown.push([
      { fact: 'class', value: name },
      { fact: 'attributes', value: names.join(', ') },
    ]);
  }
  return shown;
}

// The records a prepared mail is about, by their Workspace page.
const mailRoutes: Partial<Record<ProposalCommand, string>> = {
  quotation_mail: '/sales/quotations',
  invoice_mail: '/sales/invoices',
  purchase_order_mail: '/purchase-orders',
};

// The mail exactly as it will be sent; a mail that cannot be shown is not
// offered for confirmation.
function mail(details: Record<string, unknown>): Proposal['details'] | null {
  const to = text(details['to'], 320);
  const subject = text(details['subject'], 1000);
  const message = details['text'];
  const files = Array.isArray(details['files'])
    ? details['files'].slice(0, 10).filter((file) => text(file, 200))
    : [];
  return to &&
    subject &&
    typeof message === 'string' &&
    message.trim() &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(message)
    ? [
        { fact: 'to', value: to },
        { fact: 'subject', value: subject },
        { fact: 'message', value: message },
        ...(files.length
          ? [{ fact: 'files' as const, value: files.join(', ') }]
          : []),
      ]
    : null;
}

// The service case as Inventory will open it, and what was done last.
function serviceCase(details: Record<string, unknown>): Proposal['details'] {
  const unit = record(details['unit']) ? details['unit'] : {};
  const last = record(details['last_work']) ? details['last_work'] : {};
  const facts: [ProposalDetail, string | null][] = [
    [
      'unit',
      [text(unit['name']), text(unit['serial_number'], 64)]
        .filter(Boolean)
        .join(' · ') || null,
    ],
    ['problem', text(details['problem'], 500)],
    ['contact', text(details['contact'])],
    ['assignee', text(details['assignee'])],
    ['dueOn', text(details['due_on'], 32)],
    [
      'lastWork',
      [text(last['performed_on'], 32), text(last['reason'], 500)]
        .filter(Boolean)
        .join(' · ') || null,
    ],
  ];
  return facts.flatMap(([fact, value]) => (value ? [{ fact, value }] : []));
}

// The facts a new article or partner takes over, as the owner will store them.
function registration(
  command: string,
  details: Record<string, unknown>,
): Proposal['details'] {
  const shown: Proposal['details'] = [];
  if (command === 'article_registration') {
    if (Array.isArray(details['facts']))
      for (const fact of details['facts'].slice(0, 8)) {
        if (!record(fact) || typeof fact['key'] !== 'string') continue;
        const key = detailKeys[fact['key']];
        const value = amount(fact['value']);
        if (key && value) shown.push({ fact: key, value });
      }
    if (Array.isArray(details['attributes'])) {
      const attributes = details['attributes']
        .slice(0, 8)
        .filter(record)
        .map((entry) => {
          const name = text(entry['name'], 100);
          const value = text(entry['value'], 100);
          return name && value ? `${name}: ${value}` : null;
        })
        .filter((entry): entry is string => entry !== null);
      if (attributes.length)
        shown.push({ fact: 'attributes', value: attributes.join('; ') });
    }
    const suggested = tags(details['tags']);
    if (suggested) shown.push({ fact: 'tags', value: suggested });
    return shown;
  }
  const partner = record(details['partner']) ? details['partner'] : {};
  const code = text(partner['code'], 64);
  if (code) shown.push({ fact: 'code', value: code });
  const profile = record(partner['profile']) ? partner['profile'] : {};
  const address = record(profile['address']) ? profile['address'] : null;
  if (address) {
    const place = [
      text(address['street']),
      [text(address['postal_code'], 16), text(address['city'])]
        .filter(Boolean)
        .join(' '),
      text(address['country'], 2),
    ].filter(Boolean);
    if (place.length) shown.push({ fact: 'address', value: place.join(', ') });
  }
  const contact = text(profile['contact']);
  if (contact) shown.push({ fact: 'contact', value: contact });
  const suggested = tags(details['tags']);
  if (suggested) shown.push({ fact: 'tags', value: suggested });
  return shown;
}

// The values a new record takes from the proposal, for the create page.
function draft(
  command: unknown,
  details: Record<string, unknown>,
): ProposalDraft | null {
  if (command === 'partner_registration') {
    const partner = record(details['partner']) ? details['partner'] : {};
    const code = text(partner['code'], 32);
    const name = text(partner['name']);
    const roles = Array.isArray(partner['roles'])
      ? (['customer', 'supplier'] as const).filter((role) =>
          (partner['roles'] as unknown[]).includes(role),
        )
      : [];
    return code && name ? { kind: 'partner', code, name, roles } : null;
  }
  if (command !== 'article_registration') return null;
  const article = record(details['article']) ? details['article'] : {};
  const sku = text(article['sku'], 32);
  const name = text(article['name'], 120);
  if (!sku || !name) return null;
  const facts = new Map<string, unknown>();
  if (Array.isArray(details['facts']))
    for (const fact of details['facts'].slice(0, 16))
      if (record(fact) && typeof fact['key'] === 'string')
        facts.set(fact['key'], fact['value']);
  const price = facts.get('price');
  const purchasePrice =
    record(price) &&
    price['currency'] === 'EUR' &&
    typeof price['amount'] === 'string' &&
    /^\d{1,18}(?:\.\d{1,6})?$/.test(price['amount']) &&
    (!record(price['per']) ||
      (price['per']['value'] === '1' && price['per']['unit'] === 'EA'))
      ? price['amount']
      : null;
  const days = text(facts.get('lead_time_days'), 4);
  const commercial = record(details['commercial']) ? details['commercial'] : {};
  const preferred = record(commercial['preferred_supplier'])
    ? commercial['preferred_supplier']
    : {};
  const named = /^([A-Z0-9-]{1,32}) \((.+)\)$/u.exec(
    text(facts.get('supplier')) ?? '',
  );
  const supplierId = preferred['partner_id'];
  return {
    kind: 'article',
    sku,
    name,
    purchasePrice,
    supplierNumber: text(facts.get('supplier_article_number'), 64),
    leadTime: days && /^\d+$/.test(days) ? days : null,
    supplier:
      named && typeof supplierId === 'string' && isArticleId(supplierId)
        ? { id: supplierId, code: named[1], name: named[2] }
        : null,
    tags: Array.isArray(details['tags'])
      ? details['tags'].slice(0, 8).filter(validTag)
      : [],
  };
}

export function decodeProposal(value: unknown): Proposal | null {
  if (!record(value)) return null;
  const { id, command, status, summary, details, permission, confirm } = value;
  const expires =
    typeof value['expires_at'] === 'string'
      ? Date.parse(value['expires_at'])
      : NaN;
  if (
    typeof id !== 'string' ||
    !isArticleId(id) ||
    !commands.includes(command as ProposalCommand) ||
    !statuses.includes(status as ProposalStatus) ||
    !text(summary, 20_000) ||
    !record(details) ||
    typeof permission !== 'string' ||
    !/^[a-z][a-z-]*(\.[a-z-]+){1,3}$/.test(permission) ||
    !Number.isFinite(expires) ||
    confirm !== `/v1/workspace/proposals/${id}/confirmation`
  )
    return null;
  const comparison =
    command === 'supplier_confirmation' ? comparisons(details['lines']) : [];
  const tagged = command === 'record_tagging' ? tagging(details) : null;
  if (command === 'record_tagging' && !tagged) return null;
  const defined =
    command === 'article_classes' ? classLines(details['classes']) : [];
  if (!defined) return null;
  const mailed = mailRoutes[command as ProposalCommand] ? mail(details) : [];
  if (!mailed) return null;
  const number = reference(details);
  if (
    (command === 'add_user' || command === 'set_user_roles') &&
    permission !== usersManageGrant
  )
    return null;
  if (
    command === 'supplier_confirmation' &&
    (permission !== supplierConfirmationWrite ||
      !comparison ||
      !number ||
      !isPurchaseOrderNumber(number) ||
      !record(details['purchase_order']) ||
      details['purchase_order']['purchase_order_number'] !== number ||
      'customer' in details ||
      !party(details['supplier'], 'supplier') ||
      'purchase_orders' in details)
  )
    return null;
  const groups: ProposalGroup[] = Array.isArray(details['purchase_orders'])
    ? details['purchase_orders']
        .slice(0, 16)
        .filter(record)
        .map((order) => ({
          party: party(order['supplier'], 'supplier'),
          lines: lines(order['lines']),
          total: amount(order['total']),
          expected: text(order['expected_date'], 32),
        }))
    : [
        {
          party: null,
          lines:
            command === 'supplier_confirmation'
              ? []
              : command === 'assembly_order'
                ? lines([details['line']])
                : command === 'assembly_completion'
                  ? lines([
                      {
                        article: details['article'],
                        quantity: details['quantity'],
                      },
                    ])
                  : command === 'article_registration'
                    ? lines([details['article']])
                    : defined.length
                      ? defined
                      : tagged
                        ? tagged.records
                        : lines(details['articles'] ?? details['lines']),
          total: null,
          // The order date a delivery date proposal sets.
          expected:
            command === 'order_delivery_date'
              ? text(details['delivery_date'], 32)
              : null,
        },
      ];
  return {
    id,
    command: command as ProposalCommand,
    status: status as ProposalStatus,
    summary: summary as string,
    permission,
    expiresAt: expires,
    reference: number,
    comparisons: comparison ?? [],
    party:
      party(details['customer'], 'customer') ??
      party(details['supplier'], 'supplier') ??
      newPartner(details['partner']),
    groups: groups.filter((group) => group.lines.length || group.party),
    total: amount(details['total']),
    pricesIncludeVat: details['prices_include_vat'] === true,
    changesOnly:
      Array.isArray(details['articles']) &&
      details['articles'].length > 0 &&
      details['articles'].every(
        (article) => record(article) && article['existing'] === true,
      ),
    details:
      command === 'article_registration' || command === 'partner_registration'
        ? registration(command, details)
        : command === 'service_case'
          ? serviceCase(details)
          : tagged
            ? [tagged.detail]
            : mailed,
    similar: Array.isArray(details['similar'])
      ? details['similar']
          .slice(0, 5)
          .map((entry) => text(entry))
          .filter((entry): entry is string => entry !== null)
      : [],
    source: source(details['source']),
    program: text(details['program']),
    draft: draft(command, details),
  };
}

export function decodeCandidates(value: unknown): ProposalCandidate[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32) return null;
  const candidates: ProposalCandidate[] = [];
  for (const entry of value) {
    if (!record(entry)) return null;
    const { resource, id } = entry;
    const label = text(entry['label'], 64);
    const name = text(entry['name']);
    if (
      (resource !== 'partner' && resource !== 'article') ||
      typeof id !== 'string' ||
      !isArticleId(id) ||
      !label ||
      !name
    )
      return null;
    if (!candidates.some((known) => known.id === id))
      candidates.push({ resource, id, label, name });
  }
  return candidates;
}

// The owner's answer names the record it created or changed; Sales
// quotations and orders have Workspace pages.
function page(route: string, id: unknown): readonly [string, string] | null {
  return typeof id === 'string' && isArticleId(id) ? [route, id] : null;
}

function outcome(command: ProposalCommand, body: unknown): ProposalOutcome {
  const value = record(body) ? body : {};
  switch (command) {
    case 'sales_quotation':
    case 'quotation_issue':
    case 'quotation_decision':
      return {
        text: text(value['quotation_number'], 64),
        link: page('/sales/quotations', value['id']),
      };
    case 'sales_order_from_quotation':
      return {
        text: text(value['order_number'], 64),
        link: page('/sales/orders', value['id']),
      };
    case 'order_remainder_cancellation':
    case 'order_delivery_date':
      return { text: null, link: page('/sales/orders', value['id']) };
    case 'stock_purchase_order':
    case 'purchase_order_issue':
      return {
        text: text(value['purchase_order_number'], 64),
        link: page('/purchase-orders', value['purchase_order_id']),
      };
    case 'quotation_mail':
    case 'invoice_mail':
    case 'purchase_order_mail': {
      const about = record(value['about']) ? value['about'] : {};
      const route = mailRoutes[command];
      return {
        text: null,
        link: route ? page(route, about['id']) : null,
        // The owner keeps a mail its server refused, with the reason.
        ...(value['state'] === 'failed'
          ? { mailError: text(value['error'], 1000) ?? '' }
          : {}),
      };
    }
    case 'purchase_order_drafts':
    case 'shipment':
      return {
        text: text(value['delivery_note_number'], 64),
        link: page('/sales/orders', value['sales_order_id']),
      };
    case 'master_data_import':
      return { text: null, link: page(importRoute, value['id']) };
    case 'assembly_order':
    case 'assembly_completion':
      return {
        text: text(value['assembly_order_number'], 64),
        link: page(assemblyOrdersRoute, value['id']),
      };
    case 'working_time':
      return { text: null, link: [workingTimeRoute] };
    case 'bill_of_materials': {
      const sku = text(value['sku'], 32);
      return {
        text: sku,
        link: sku ? [bomExplorerRoute, sku, 'draft'] : null,
      };
    }
    case 'service_case':
      return {
        text: text(value['number'], 64),
        link: page(deliveredUnitsRoute, value['instance_id']),
      };
    case 'stock_import':
      return { text: null, link: page(stockImportRoute, value['id']) };
    case 'article_registration':
      return {
        text: text(value['sku'], 64),
        link: page('/products', value['id']),
      };
    case 'partner_registration':
      return {
        text: text(value['code'], 64),
        link: page('/partners', value['id']),
      };
    case 'stock_correction': {
      // Corrections are listed per article.
      const sku = value['sku'];
      return {
        text: null,
        link:
          typeof sku === 'string' && stockSku.test(sku)
            ? [stockCorrectionRoute, sku]
            : null,
      };
    }
    case 'article_classes': {
      const names = Array.isArray(value['classes'])
        ? value['classes'].flatMap((entry) =>
            record(entry) ? (text(entry['name'], 120) ?? []) : [],
          )
        : [];
      return {
        text: names.length ? names.join(', ') : null,
        link: [classificationRoute],
      };
    }
    default:
      return { text: null, link: null };
  }
}

function request(
  method: 'GET' | 'POST' | 'DELETE',
  headers: Record<string, string>,
  signal: AbortSignal,
): RequestInit {
  return {
    method,
    headers,
    cache: 'no-store',
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  };
}

function isJson(response: Response, type: string): boolean {
  return response.headers.get('Content-Type')?.split(';')[0]?.trim() === type;
}

export async function confirmProposal(
  proposal: Proposal,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ConfirmResult> {
  let response: Response;
  try {
    response = await fetch(
      `/v1/workspace/proposals/${proposal.id}/confirmation`,
      request('POST', headers, signal),
    );
  } catch {
    return { kind: 'failed', status: 0 };
  }
  try {
    if (response.status === 200 || response.status === 201) {
      const value = await readBoundedJson(response);
      if (!record(value) || !record(value['result']))
        return { kind: 'failed', status: 0 };
      const confirmed = decodeProposal(value['proposal']);
      if (
        !confirmed ||
        confirmed.id !== proposal.id ||
        confirmed.command !== proposal.command ||
        confirmed.status !== 'confirmed' ||
        typeof value['replayed'] !== 'boolean' ||
        (confirmed.command === 'supplier_confirmation' &&
          (confirmed.reference !== proposal.reference ||
            value['result']['service'] !== 'procurement' ||
            value['result']['status'] !== 200)) ||
        ((confirmed.command === 'add_user' ||
          confirmed.command === 'set_user_roles') &&
          (value['result']['service'] !== 'registry' ||
            value['result']['status'] !==
              (confirmed.command === 'add_user' ? 201 : 200)))
      )
        return { kind: 'failed', status: 0 };
      const body = value['result']['body'];
      const result = outcome(confirmed.command, body);
      const incomplete = value['result']['incomplete'];
      if (Array.isArray(incomplete)) {
        const missing = (['commercial', 'tags', 'document'] as const).filter(
          (part) => incomplete.includes(part),
        );
        if (missing.length) result.incomplete = missing;
      }
      if (
        confirmed.command === 'add_user' &&
        value['replayed'] === false &&
        record(body)
      ) {
        const invitation = decodeInvitation(body);
        if (invitation) result.invitation = invitation;
        const person = body['user'];
        if (record(person) && typeof person['email'] === 'string')
          result.email = person['email'];
      }
      return {
        kind: 'confirmed',
        proposal: confirmed,
        replayed: value['replayed'] === true,
        outcome: result,
      };
    }
    if (isJson(response, 'application/problem+json')) {
      const problem = await readBoundedJson(response);
      return {
        kind: 'problem',
        status: response.status,
        title: record(problem) ? text(problem['title']) : null,
        detail: record(problem) ? text(problem['detail'], 1000) : null,
        refusal:
          (record(problem)
            ? refusalOf(text(problem['type']) ?? undefined, null, problem)
            : null) ??
          (response.status === 403
            ? { code: 'forbidden', detail: null }
            : null),
      };
    }
    void response.body?.cancel().catch(() => undefined);
    return { kind: 'failed', status: response.status };
  } catch {
    return { kind: 'failed', status: 0 };
  }
}

/** One of the person's proposals, as the Registry keeps it. */
export async function readProposal(
  id: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<Proposal | 'gone' | 'failed'> {
  if (!isArticleId(id)) return 'gone';
  try {
    const response = await fetch(
      `/v1/workspace/proposals/${id}`,
      request('GET', headers, signal),
    );
    if (response.status === 404) return 'gone';
    if (!response.ok || !isJson(response, 'application/json')) return 'failed';
    const proposal = decodeProposal(await response.json());
    return proposal && proposal.id === id ? proposal : 'failed';
  } catch {
    return 'failed';
  }
}

export async function cancelProposal(
  proposal: Proposal,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<number> {
  try {
    const response = await fetch(
      `/v1/workspace/proposals/${proposal.id}`,
      request('DELETE', headers, signal),
    );
    void response.body?.cancel().catch(() => undefined);
    return response.status;
  } catch {
    return 0;
  }
}
