import { isDirectoryId } from './sales-api';
import { readOwnerPdf } from './owner-pdf';
import { ownerRead, ownerWrite, type OwnerCall } from './owner-client';
import {
  changeKinds,
  decodeQuotation,
  type ChangeKind,
  type Quotation,
} from './sales-quotation-api';

// The internal calculation of a quotation. Sales computes every figure; the
// browser shows them and sends the lines a person wrote. It needs grants of
// its own and is read only from its own paths.
export const calculationGrants = {
  read: 'sales.calculation.read',
  write: 'sales.calculation.write',
} as const;

export type CostKind = 'material' | 'labour' | 'other';
export type Allocation = 'hours' | 'value';
export type Eur = { amount: string; currency: 'EUR' };
export type Quantity = { value: string; unit: string };
export type Rate = Eur & { per: Quantity };

export interface CalculationSettings {
  material_markup_percent: string;
  reserve_percent: string;
  rounding_step: Eur;
  allocation: Allocation;
}

/** A cost line as a person writes it. */
export interface CostInput {
  id: string;
  kind: CostKind;
  title?: string;
  sku?: string;
  bom_revision?: string;
  quantity?: Quantity;
  cost_rate?: Rate;
  charge_rate?: Rate;
  amount?: Eur;
  note?: string;
}

export interface PackageInput {
  id: string;
  title: string;
  text?: string;
  sku?: string;
  pieces?: number;
  costs: CostInput[];
}

export interface CalculationInput {
  settings: CalculationSettings;
  packages: PackageInput[];
  shared: CostInput[];
}

export interface CostSource {
  costRate: Rate | null;
  chargeRate: Rate | null;
  draft: boolean;
  withoutSupplier: number;
  withoutPrice: number;
  takenAt: string;
}

/** A cost line with what it comes to; null where a price is not known. */
export interface Cost {
  input: CostInput;
  name: string;
  source: CostSource | null;
  cost: string | null;
  value: string | null;
}

export interface Figures {
  material: string;
  markup: string;
  hours: string;
  labour: string;
  other: string;
  shared: string;
  subtotal: string;
  reserve: string;
  beforeRounding: string;
  price: string;
  cost: string | null;
  margin: string | null;
  marginPercent: string | null;
}

export interface CalculationPackage {
  id: string;
  title: string;
  text: string | null;
  sku: string | null;
  /** How many of the article; costs and price are those of all of them. */
  pieces: number;
  costs: Cost[];
  figures: Figures;
}

/** What a line lacks: a cost hides the margin, the others hold the offer back. */
export type Gap = 'cost' | 'price' | 'quantity';
const gapKinds: readonly unknown[] = ['cost', 'price', 'quantity'];

export interface Calculation {
  quotationId: string;
  version: number;
  revision: number;
  updatedAt: string;
  frozen: boolean;
  /** New calculations start from it; no offer is written from it. */
  template: boolean;
  /** The offer of the same version, and whether it says the same. A net
   * calculation cannot be written into an offer whose prices include VAT. */
  offer: {
    total: string;
    pricesIncludeVat: boolean;
    matches: boolean;
  } | null;
  settings: CalculationSettings;
  packages: CalculationPackage[];
  shared: Cost[];
  figures: Figures;
  allocatedBy: Allocation | 'equal';
  gaps: { costId: string; name: string; missing: Gap }[];
}

interface CostSide {
  quantity: Quantity | null;
  cost: string | null;
  value: string | null;
}

export interface CalculationChanges {
  since: number | null;
  costs: {
    id: string;
    package: string | null;
    name: string;
    kind: ChangeKind;
    before: CostSide | null;
    after: CostSide | null;
  }[];
  settings: { before: CalculationSettings; after: CalculationSettings } | null;
  before: Figures;
  after: Figures;
}

/** A line of an earlier calculation this one might need too. */
export interface CalculationSuggestion {
  kind: 'missing' | 'hours';
  costId: string | null;
  packageId: string | null;
  costKind: CostKind;
  name: string;
  sku: string | null;
  quantity: Quantity | null;
  costRate: Rate | null;
  chargeRate: Rate | null;
  amount: Eur | null;
  quotationId: string;
  number: string | null;
  /** The customer, else the subject of a quotation without one. */
  party: string;
  package: string | null;
}

type Raw = Record<string, unknown>;
const object = (value: unknown): value is Raw =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const word = (value: unknown, max = 300): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const count = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1;
const cents = /^-?\d{1,15}\.\d{2}$/;
const decimal = /^-?\d{1,18}(?:\.\d{1,6})?$/;
const kinds: readonly unknown[] = ['material', 'labour', 'other'];

/** Thrown inside a decoder; the read then counts as unavailable. */
class Undecodable extends Error {}

function amount(value: unknown): string {
  if (
    object(value) &&
    value['currency'] === 'EUR' &&
    typeof value['amount'] === 'string' &&
    cents.test(value['amount'])
  )
    return value['amount'];
  throw new Undecodable();
}
const optional = <T>(value: unknown, read: (value: unknown) => T): T | null =>
  value === undefined ? null : read(value);
function text(value: unknown): string {
  if (word(value, 2000)) return value;
  throw new Undecodable();
}
function number(value: unknown): string {
  if (typeof value === 'string' && decimal.test(value)) return value;
  throw new Undecodable();
}
function quantity(value: unknown): Quantity {
  if (!object(value) || !word(value['unit'], 32)) throw new Undecodable();
  return { value: number(value['value']), unit: value['unit'] };
}
function rate(value: unknown): Rate {
  if (!object(value) || value['currency'] !== 'EUR') throw new Undecodable();
  return {
    amount: number(value['amount']),
    currency: 'EUR',
    per: quantity(value['per']),
  };
}
function list<T>(value: unknown, read: (value: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Undecodable();
  return value.map(read);
}
function id(value: unknown): string {
  if (isDirectoryId(value)) return value.toLowerCase();
  throw new Undecodable();
}

function settings(value: unknown): CalculationSettings {
  if (!object(value)) throw new Undecodable();
  return {
    material_markup_percent: number(value['material_markup_percent']),
    reserve_percent: number(value['reserve_percent']),
    rounding_step: { amount: amount(value['rounding_step']), currency: 'EUR' },
    allocation: value['allocation'] === 'value' ? 'value' : 'hours',
  };
}

function figures(value: unknown): Figures {
  if (!object(value)) throw new Undecodable();
  return {
    material: amount(value['material']),
    markup: amount(value['markup']),
    hours: number(value['hours']),
    labour: amount(value['labour']),
    other: amount(value['other']),
    shared: amount(value['shared']),
    subtotal: amount(value['subtotal']),
    reserve: amount(value['reserve']),
    beforeRounding: amount(value['before_rounding']),
    price: amount(value['price']),
    cost: optional(value['cost'], amount),
    margin: optional(value['margin'], amount),
    marginPercent: optional(value['margin_percent'], number),
  };
}

function kind(value: unknown): CostKind {
  if (kinds.includes(value)) return value as CostKind;
  throw new Undecodable();
}

function source(value: unknown): CostSource {
  if (!object(value) || !word(value['taken_at'], 40)) throw new Undecodable();
  return {
    costRate: optional(value['cost_rate'], rate),
    chargeRate: optional(value['charge_rate'], rate),
    draft: value['draft'] === true,
    withoutSupplier: count(value['without_supplier'])
      ? value['without_supplier']
      : 0,
    withoutPrice: count(value['without_price']) ? value['without_price'] : 0,
    takenAt: value['taken_at'],
  };
}

function cost(value: unknown): Cost {
  if (!object(value)) throw new Undecodable();
  const own: CostInput = { id: id(value['id']), kind: kind(value['kind']) };
  const set = <K extends keyof CostInput>(
    key: K,
    read: (value: unknown) => CostInput[K],
  ) => {
    if (value[key] !== undefined) own[key] = read(value[key]);
  };
  set('title', text);
  set('sku', text);
  set('bom_revision', text);
  set('quantity', quantity);
  set('cost_rate', rate);
  set('charge_rate', rate);
  set('amount', (sum) => ({ amount: amount(sum), currency: 'EUR' }));
  set('note', text);
  return {
    input: own,
    name: text(value['name']),
    source: optional(value['source'], source),
    cost: optional(value['cost'], amount),
    value: optional(value['value'], amount),
  };
}

const decoded =
  <T>(read: (value: Raw) => T) =>
  (value: unknown): T | null => {
    try {
      return object(value) ? read(value) : null;
    } catch (error) {
      if (error instanceof Undecodable) return null;
      throw error;
    }
  };

export const decodeCalculation = decoded((value): Calculation => {
  const { version, revision, offer, updated_at, allocated_by } = value;
  if (!count(version) || !count(revision) || !word(updated_at, 40))
    throw new Undecodable();
  return {
    quotationId: id(value['quotation_id']),
    version,
    revision,
    updatedAt: updated_at,
    frozen: value['frozen_at'] !== undefined,
    template: value['template'] === true,
    offer: object(offer)
      ? {
          total: amount(offer['total']),
          pricesIncludeVat: offer['prices_include_vat'] === true,
          matches: offer['matches'] === true,
        }
      : null,
    settings: settings(value['settings']),
    packages: list(value['packages'], (row): CalculationPackage => {
      if (!object(row)) throw new Undecodable();
      return {
        id: id(row['id']),
        title: text(row['title']),
        text: optional(row['text'], text),
        sku: optional(row['sku'], text),
        pieces: count(row['pieces']) ? row['pieces'] : 1,
        costs: list(row['costs'], cost),
        figures: figures(row['figures']),
      };
    }),
    shared: list(value['shared'], cost),
    figures: figures(value['figures']),
    allocatedBy:
      allocated_by === 'value' || allocated_by === 'equal'
        ? allocated_by
        : 'hours',
    gaps: list(value['gaps'] ?? [], (gap) => {
      if (!object(gap)) throw new Undecodable();
      return {
        costId: id(gap['cost_id']),
        name: text(gap['name']),
        missing: gapKinds.includes(gap['missing'])
          ? (gap['missing'] as Gap)
          : 'price',
      };
    }),
  };
});

function side(value: unknown): CostSide {
  if (!object(value)) throw new Undecodable();
  return {
    quantity: optional(value['quantity'], quantity),
    cost: optional(value['cost'], amount),
    value: optional(value['value'], amount),
  };
}

const decodeChanges = decoded((value): CalculationChanges => ({
  since: count(value['since_version']) ? value['since_version'] : null,
  costs: list(value['costs'], (row) => {
    if (!object(row) || !changeKinds.includes(row['kind']))
      throw new Undecodable();
    return {
      id: id(row['cost_id']),
      package: optional(row['package'], text),
      name: text(row['name']),
      kind: row['kind'] as ChangeKind,
      before: optional(row['before'], side),
      after: optional(row['after'], side),
    };
  }),
  settings: optional(value['settings'], (row) => {
    if (!object(row)) throw new Undecodable();
    return { before: settings(row['before']), after: settings(row['after']) };
  }),
  before: figures(value['before']),
  after: figures(value['after']),
}));

const party = (row: Raw) =>
  optional(row['customer'], text) ?? optional(row['subject'], text) ?? '';

const decodeSuggestions = decoded((value): CalculationSuggestion[] =>
  list(value['items'], (row) => {
    if (!object(row)) throw new Undecodable();
    return {
      kind: row['kind'] === 'hours' ? 'hours' : 'missing',
      costId: optional(row['cost_id'], id),
      packageId: optional(row['package_id'], id),
      costKind: kind(row['cost_kind']),
      name: text(row['name']),
      sku: optional(row['sku'], text),
      quantity: optional(row['quantity'], quantity),
      costRate: optional(row['cost_rate'], rate),
      chargeRate: optional(row['charge_rate'], rate),
      amount: optional(row['amount'], (sum) => ({
        amount: amount(sum),
        currency: 'EUR' as const,
      })),
      quotationId: id(row['quotation_id']),
      number: optional(row['quotation_number'], text),
      party: party(row),
      package: optional(row['package'], text),
    };
  }),
);

/** What a person wrote, from what Sales calculated, to change and send back. */
export function calculationInput(saved: Calculation): CalculationInput {
  return {
    settings: saved.settings,
    packages: saved.packages.map(({ id, title, text, sku, pieces, costs }) => ({
      id,
      title,
      ...(text ? { text } : {}),
      ...(sku ? { sku } : {}),
      ...(sku && pieces > 1 ? { pieces } : {}),
      costs: costs.map((line) => line.input),
    })),
    shared: saved.shared.map((line) => line.input),
  };
}

export const emptyCalculation = (): CalculationInput => ({
  settings: {
    material_markup_percent: '15',
    reserve_percent: '5',
    rounding_step: { amount: '100.00', currency: 'EUR' },
    allocation: 'hours',
  },
  packages: [],
  shared: [],
});

type Headers = Record<string, string>;
export const calculationPath = (quotation: string, rest = '') =>
  `/v1/sales/quotations/${encodeURIComponent(quotation)}/calculation${rest}`;
const call = (headers: Headers, signal: AbortSignal): OwnerCall => ({
  headers,
  signal,
  // Bills of materials are exploded and priced on the way.
  timeout: 20000,
});

export const readCalculation = (
  quotation: string,
  headers: Headers,
  signal: AbortSignal,
  version?: number,
) =>
  ownerRead(
    calculationPath(quotation, version ? `?version=${version}` : ''),
    call(headers, signal),
    decodeCalculation,
  );

export const saveCalculation = (
  quotation: string,
  revision: number,
  calculation: CalculationInput,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    calculationPath(quotation),
    { expected_revision: revision, calculation },
    { ...call(headers, signal), method: 'PUT' },
    decodeCalculation,
  );

export const recalculate = (
  saved: Calculation,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    calculationPath(saved.quotationId, '/recalculate'),
    { expected_revision: saved.revision },
    call(headers, signal),
    decodeCalculation,
  );

/** What today's purchase prices would change. */
export const readPriceChanges = (
  quotation: string,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerRead(
    calculationPath(quotation, '/price-changes'),
    call(headers, signal),
    decodeChanges,
  );

/** Why a version costs something else than the one before. */
export const readCalculationChanges = (
  quotation: string,
  version: number,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerRead(
    calculationPath(quotation, `/changes?version=${version}`),
    call(headers, signal),
    decodeChanges,
  );

export const readSuggestions = (
  quotation: string,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerRead(
    calculationPath(quotation, '/suggestions'),
    call(headers, signal),
    decodeSuggestions,
  );

/** Writes packages, texts and prices into the draft of the quotation. */
export const writeOffer = (
  saved: Calculation,
  quotation: Quotation,
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    calculationPath(saved.quotationId, '/offer'),
    {
      expected_revision: saved.revision,
      expected_quotation_revision: quotation.revision,
    },
    call(headers, signal),
    decodeQuotation,
  );

export const readCalculationPdf = (
  saved: Calculation,
  language: 'de' | 'en',
  headers: Headers,
  signal: AbortSignal,
) =>
  readOwnerPdf(
    calculationPath(
      saved.quotationId,
      `/pdf?version=${saved.version}&language=${language}`,
    ),
    headers,
    signal,
  );

/** A suggested cost line; the hours or the amount are those of the source. */
export interface SuggestedCost {
  kind: CostKind;
  title: string;
  sku: string | null;
  quantity: Quantity | null;
  amount: Eur | null;
  source: { number: string | null; party: string; item: string } | null;
}

export interface AssistantSuggestion {
  /** Why the assistant had no answer, for example `model_disabled`. */
  reason: string | null;
  subject: string | null;
  packages: { title: string; text: string | null; costs: SuggestedCost[] }[];
  shared: SuggestedCost[];
  texts: { packageId: string; text: string }[];
}

function suggestedCost(value: unknown): SuggestedCost {
  if (!object(value)) throw new Undecodable();
  return {
    kind: kind(value['kind']),
    title: text(value['title']),
    sku: optional(value['sku'], text),
    quantity: optional(value['quantity'], quantity),
    amount: optional(value['amount'], (sum) => ({
      amount: amount(sum),
      currency: 'EUR' as const,
    })),
    source: optional(value['source'], (from) => {
      if (!object(from)) throw new Undecodable();
      return {
        number: optional(from['quotation_number'], text),
        party: party(from),
        item: text(from['item']),
      };
    }),
  };
}

const decodeAssistant = decoded((value): AssistantSuggestion => ({
  reason: optional(value['reason'], text),
  subject: optional(value['subject'], text),
  packages: list(value['packages'] ?? [], (row) => {
    if (!object(row)) throw new Undecodable();
    return {
      title: text(row['title']),
      text: optional(row['text'], text),
      costs: list(row['costs'], suggestedCost),
    };
  }),
  shared: list(value['shared'] ?? [], suggestedCost),
  texts: list(value['texts'] ?? [], (row) => {
    if (!object(row)) throw new Undecodable();
    return { packageId: id(row['package_id']), text: text(row['text']) };
  }),
}));

/** Asks the assistant for packages from a request, or for customer texts. */
export const askAssistant = (
  ask:
    | { task: 'packages'; text?: string; document_id?: string }
    | { task: 'texts'; quotation_id: string },
  headers: Headers,
  signal: AbortSignal,
) =>
  ownerWrite(
    '/v1/workspace/calculation-suggestions',
    ask,
    { ...call(headers, signal), timeout: 90000 },
    decodeAssistant,
  );
