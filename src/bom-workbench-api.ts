import { isUnit } from './part-quantity';
import {
  money,
  unitPrice,
  type GrossNode,
  type GrossQuantity,
  type Money,
  type UnitPrice,
} from './bom-analysis-api';
import {
  bomDetailPath,
  bomItems,
  bomReference,
  bomRequest,
  bomSummary,
  object,
  type BomOwner,
  type BomReference,
} from './bom-explorer-api';
import type { RevisionPin } from './bom-pin';

// The workbench reads Manufacturing's plausibility check and reference
// marks; costs and roll-ups come from the explosion. Nothing is computed
// here but the side-by-side join of two owner results.

export type Severity = 'error' | 'warning' | 'info';
export const findingCodes = [
  'missing_part',
  'quantity_deviation',
  'replaced_part',
  'extra_part',
  'cost_deviation',
  'no_price',
  'no_supplier',
  'no_reference',
] as const;
export type FindingCode = (typeof findingCodes)[number];

export interface Finding {
  severity: Severity;
  code: FindingCode;
  sku?: string;
  name?: string;
  suggestion: string;
  evidence: {
    quantity?: string;
    unit?: string;
    referenceQuantity?: string;
    referenceUnit?: string;
    unitPrice?: UnitPrice;
    referenceUnitPrice?: UnitPrice;
    cost?: Money;
    referenceCost?: Money;
    percent?: string;
    replaces?: { sku: string; name: string };
  };
}

export interface Plausibility {
  subject: BomReference;
  family?: string;
  reference?: BomReference;
  references: string[];
  cost?: Money;
  referenceCost?: Money;
  findings: Finding[];
}

const text = (value: unknown, max = 500): value is string =>
  typeof value === 'string' && value.length <= max;
const optional = <T>(value: unknown, decode: (raw: unknown) => T | null) =>
  value === undefined ? undefined : decode(value);

function finding(value: unknown): Finding | null {
  const row = object(value);
  const evidence = object(row?.['evidence']);
  if (!row || !evidence) return null;
  const { severity, code, sku, name, suggestion } = row;
  const quantity = evidence['quantity'];
  const referenceQuantity = evidence['reference_quantity'];
  const unit = evidence['unit'];
  const referenceUnit = evidence['reference_unit'];
  const percent = evidence['percent'];
  const replaces = optional(evidence['replaces'], (raw) => {
    const part = object(raw);
    return part && text(part['sku'], 64) && text(part['name'])
      ? { sku: part['sku'], name: part['name'] }
      : null;
  });
  const prices = [
    optional(evidence['unit_price'], unitPrice),
    optional(evidence['reference_unit_price'], unitPrice),
  ];
  const costs = [
    optional(evidence['cost'], money),
    optional(evidence['reference_cost'], money),
  ];
  if (
    (severity !== 'error' && severity !== 'warning' && severity !== 'info') ||
    !findingCodes.includes(code as FindingCode) ||
    (sku !== undefined && !text(sku, 64)) ||
    (name !== undefined && !text(name)) ||
    !text(suggestion, 1000) ||
    (quantity !== undefined && !text(quantity, 40)) ||
    (referenceQuantity !== undefined && !text(referenceQuantity, 40)) ||
    (unit !== undefined && !isUnit(unit)) ||
    (referenceUnit !== undefined && !isUnit(referenceUnit)) ||
    (percent !== undefined &&
      !(text(percent, 12) && /^[+-]?\d+$/.test(percent))) ||
    replaces === null ||
    prices.includes(null) ||
    costs.includes(null)
  )
    return null;
  return {
    severity,
    code: code as FindingCode,
    sku,
    name,
    suggestion,
    evidence: {
      quantity,
      unit,
      referenceQuantity,
      referenceUnit,
      unitPrice: prices[0] ?? undefined,
      referenceUnitPrice: prices[1] ?? undefined,
      cost: costs[0] ?? undefined,
      referenceCost: costs[1] ?? undefined,
      percent,
      replaces,
    },
  };
}

function plausibility(value: unknown, pin: RevisionPin): Plausibility | null {
  const row = object(value);
  const subject = bomReference(row?.['subject']);
  if (
    !row ||
    row['basis'] !== 'deterministic' ||
    !subject ||
    subject.sku !== pin.sku ||
    subject.revision !== pin.revision
  )
    return null;
  const reference = optional(row['reference'], bomReference);
  const references = bomItems(row['references'], 20, (item) =>
    text(item, 100) ? item : null,
  );
  const findings = bomItems(row['findings'], 1000, finding);
  const cost = optional(row['cost'], money);
  const referenceCost = optional(row['reference_cost'], money);
  const family = row['family'];
  if (
    reference === null ||
    !references ||
    !findings ||
    cost === null ||
    referenceCost === null ||
    (family !== undefined && !text(family, 64))
  )
    return null;
  return {
    subject,
    family,
    reference,
    references,
    cost,
    referenceCost,
    findings,
  };
}

export function checkPlausibility(owner: BomOwner, pin: RevisionPin) {
  return bomRequest(
    owner,
    `${bomDetailPath(pin)}/plausibility`,
    (value) => plausibility(value, pin),
    { method: 'POST', body: {} },
    'bomMissingRevision',
  );
}

export function markReference(owner: BomOwner, pin: RevisionPin) {
  return bomRequest(owner, `${bomDetailPath(pin)}/reference`, bomSummary, {
    method: 'PUT',
    body: {},
  });
}

export function unmarkReference(owner: BomOwner, pin: RevisionPin) {
  return bomRequest(
    owner,
    `${bomDetailPath(pin)}/reference`,
    (value) => (value === undefined ? true : null),
    { method: 'DELETE' },
  );
}

// -- comparing two revisions -------------------------------------------------

export type Change = 'added' | 'removed' | 'changed' | 'same';

export interface Difference {
  sku: string;
  name: string;
  change: Change;
  before?: GrossQuantity;
  after?: GrossQuantity;
}

/** Bought parts per piece of two revisions side by side, changes first. */
export function compareParts(
  before: readonly GrossQuantity[],
  after: readonly GrossQuantity[],
): Difference[] {
  const merge = (list: readonly GrossQuantity[]) => {
    const parts = new Map<string, GrossQuantity>();
    for (const part of list) {
      const known = parts.get(part.sku);
      parts.set(
        part.sku,
        known
          ? {
              ...known,
              quantity: String(BigInt(known.quantity) + BigInt(part.quantity)),
              cost: undefined,
            }
          : part,
      );
    }
    return parts;
  };
  const old = merge(before);
  const now = merge(after);
  const rows: Difference[] = [];
  for (const sku of new Set([...old.keys(), ...now.keys()])) {
    const a = old.get(sku);
    const b = now.get(sku);
    const change: Change = !a
      ? 'added'
      : !b
        ? 'removed'
        : a.quantity === b.quantity
          ? 'same'
          : 'changed';
    rows.push({
      sku,
      name: b?.name ?? a?.name ?? sku,
      change,
      before: a,
      after: b,
    });
  }
  const order: Record<Change, number> = {
    removed: 0,
    added: 1,
    changed: 2,
    same: 3,
  };
  return rows.sort(
    (x, y) => order[x.change] - order[y.change] || x.sku.localeCompare(y.sku),
  );
}

/** `after - before` of two owner amounts in one currency, exactly. */
export function moneyDelta(
  before: Money | undefined,
  after: Money | undefined,
): Money | undefined {
  if (!before && !after) return undefined;
  const zero = { amount: '0', currency: (after ?? before)?.currency ?? 'EUR' };
  const a = before ?? zero;
  const b = after ?? zero;
  if (a.currency !== b.currency) return undefined;
  const scale = (value: string) => {
    const [whole, fraction = ''] = value.replace('-', '').split('.');
    const units = BigInt(whole + fraction.padEnd(6, '0'));
    return value.startsWith('-') ? -units : units;
  };
  const delta = scale(b.amount) - scale(a.amount);
  const negative = delta < 0n;
  const digits = (negative ? -delta : delta).toString().padStart(7, '0');
  const fraction = digits.slice(-6).replace(/0+$/, '').padEnd(2, '0');
  return {
    amount: `${negative ? '-' : ''}${digits.slice(0, -6)}.${fraction}`,
    currency: b.currency,
  };
}

/** Every node in tree order with its depth, for filtering and lookups. */
export function flatten(nodes: readonly GrossNode[]): GrossNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}
