import type { ExportSource } from './table-export';
import { validRevision, validSku } from './bom-pin';
import {
  isMeasure,
  isUnit,
  usedQuantity,
  type PartQuantity,
} from './part-quantity';
import {
  bomItems,
  bomReference,
  bomRequest,
  integer,
  object,
  type BomOwner,
  type BomReference,
} from './bom-explorer-api';

export interface BomSubject {
  sku: string;
  revision?: string;
}

export interface Money {
  amount: string;
  currency: string;
}

export interface UnitPrice extends Money {
  per: { value: string; unit: string };
}

// With costs: the owner's purchase price, the cost of the quantity (for an
// assembly the sum of its priced parts) and whether a preferred supplier is set.
export interface Costing {
  unitPrice?: UnitPrice;
  cost?: Money;
  supplier?: 'preferred' | 'missing';
}

export interface GrossQuantity extends Costing {
  sku: string;
  name: string;
  revision?: string;
  quantity: string;
  unit: string;
}

export interface CostSummary {
  total?: Money;
  priced: number;
  unpriced: number;
  withoutSupplier: number;
}

const decimalText = /^-?\d{1,18}(?:\.\d{1,6})?$/;

export function money(value: unknown): Money | null {
  const row = object(value);
  const amount = row?.['amount'];
  const currency = row?.['currency'];
  return typeof amount === 'string' &&
    decimalText.test(amount) &&
    typeof currency === 'string' &&
    /^[A-Z]{3}$/.test(currency)
    ? { amount, currency }
    : null;
}

export function unitPrice(value: unknown): UnitPrice | null {
  const price = money(value);
  const per = object(object(value)?.['per']);
  const basis = per?.['value'];
  const unit = per?.['unit'];
  return price &&
    typeof basis === 'string' &&
    decimalText.test(basis) &&
    typeof unit === 'string' &&
    /^[A-Z][A-Z0-9_-]{0,15}$/.test(unit)
    ? { ...price, per: { value: basis, unit } }
    : null;
}

function costing(row: Record<string, unknown>): Costing | null {
  const { unit_price, cost, supplier } = row;
  const price = unit_price === undefined ? undefined : unitPrice(unit_price);
  const amount = cost === undefined ? undefined : money(cost);
  if (
    price === null ||
    amount === null ||
    (supplier !== undefined &&
      supplier !== 'preferred' &&
      supplier !== 'missing')
  )
    return null;
  return {
    ...(price ? { unitPrice: price } : {}),
    ...(amount ? { cost: amount } : {}),
    ...(supplier ? { supplier } : {}),
  };
}

function costSummary(value: unknown): CostSummary | null {
  const row = object(value);
  if (!row) return null;
  const { total, priced, unpriced, without_supplier } = row;
  const sum = total === undefined ? undefined : money(total);
  return sum !== null &&
    integer(priced) &&
    integer(unpriced) &&
    integer(without_supplier)
    ? {
        ...(sum ? { total: sum } : {}),
        priced,
        unpriced,
        withoutSupplier: without_supplier,
      }
    : null;
}

export interface GrossNode extends GrossQuantity {
  kind: 'assembly' | 'component';
  path: string;
  /** In the unit of the part, as `quantity` is. */
  per_parent: string;
  effective?: boolean;
  children: GrossNode[];
}

export interface GrossStructure {
  root: BomReference;
  quantity: string;
  tree: GrossNode[];
  materials: GrossQuantity[];
  assemblies: GrossQuantity[];
  cost?: CostSummary;
}

const exactQuantity = (value: unknown, unit: unknown): value is string =>
  isMeasure(value, unit) && value !== '0';

export function validBomPieces(value: string) {
  return /^(?:[1-9]\d{0,5}|1000000)$/.test(value);
}

function grossQuantity(value: unknown): GrossQuantity | null {
  const row = object(value);
  if (!row) return null;
  const { sku, name, revision, quantity, unit } = row;
  const costs = costing(row);
  return validSku(sku) &&
    typeof name === 'string' &&
    (revision === undefined || validRevision(revision)) &&
    isUnit(unit) &&
    exactQuantity(quantity, unit) &&
    costs
    ? { sku, name, revision, quantity, unit, ...costs }
    : null;
}

function grossNode(
  value: unknown,
  level: number,
  rootPath: string,
): GrossNode | null {
  const row = object(value);
  const gross = grossQuantity(value);
  if (!row || !gross || level > 16 || row['level'] !== level) return null;
  const { kind, path, effective } = row;
  const perParent = usedQuantity(row['quantity_per_parent']);
  const identifier = gross.revision
    ? `${gross.sku}/${gross.revision}`
    : gross.sku;
  if (
    (kind !== 'assembly' && kind !== 'component') ||
    (kind === 'assembly') !== Boolean(gross.revision) ||
    path !== `${rootPath}>${identifier}` ||
    perParent?.unit !== gross.unit ||
    (effective !== undefined && typeof effective !== 'boolean')
  )
    return null;
  const children = bomItems(row['children'], 1024, (child) =>
    grossNode(child, level + 1, path),
  );
  if (!children || (kind === 'component' && children.length)) return null;
  return {
    ...gross,
    kind,
    path,
    per_parent: perParent.value,
    effective,
    children,
  };
}

/** The tree of one revision as a file, priced where the page shows prices. */
export const bomExport = (
  { sku, revision }: BomSubject,
  quantity: string,
  asOf = '',
  costs = false,
  missing: ExportSource | null = null,
): ExportSource => ({
  path: '/v1/manufacturing/explosions',
  query: {
    sku,
    revision,
    quantity,
    view: 'full',
    as_of: asOf,
    include: costs ? 'costs' : null,
  },
  name: missing ? 'exportBom' : undefined,
  more: missing ?? undefined,
});

export function readExplosion(
  owner: BomOwner,
  subject: BomSubject,
  quantity: string,
  asOf: string,
  costs = false,
) {
  const query = new URLSearchParams({
    sku: subject.sku,
    quantity,
    view: 'full',
  });
  if (subject.revision) query.set('revision', subject.revision);
  if (asOf) query.set('as_of', asOf);
  if (costs) query.set('include', 'costs');
  return bomRequest<GrossStructure>(
    owner,
    `/v1/manufacturing/explosions?${query}`,
    (value) => {
      const row = object(value);
      const root = bomReference(row?.['root']);
      if (
        !row ||
        !root ||
        root.sku !== subject.sku ||
        (subject.revision && root.revision !== subject.revision) ||
        row['basis'] !== 'gross' ||
        row['unit'] !== 'EA' ||
        row['quantity'] !== quantity ||
        row['as_of'] !== (asOf || undefined) ||
        !integer(row['edges'], 0, 1024) ||
        !integer(row['depth'], 0, 16)
      )
        return null;
      const tree = bomItems(row['tree'], 1024, (node) =>
        grossNode(node, 1, root.identifier),
      );
      const materials = bomItems(row['materials'], 1024, grossQuantity);
      const assemblies = bomItems(row['assemblies'], 1024, grossQuantity);
      const cost =
        row['cost'] === undefined ? undefined : costSummary(row['cost']);
      return tree && materials && assemblies && cost !== null
        ? {
            root,
            quantity,
            tree,
            materials,
            assemblies,
            ...(cost ? { cost } : {}),
          }
        : null;
    },
    undefined,
    'bomMissingRevision',
  );
}

export type UsageMode = 'paths' | 'direct' | 'top-level';
interface UsageStep extends BomReference {
  used: PartQuantity;
  /** Not released yet; only when drafts were asked for. */
  draft: boolean;
}

type UsageRow = {
  cursor: string;
  /** The use goes through a revision that is not released. */
  draft: boolean;
} & (
  | { kind: 'direct'; parent: BomReference; used: PartQuantity }
  | {
      kind: 'paths';
      top: BomReference;
      steps: UsageStep[];
      relation: 'direct' | 'indirect';
      used: PartQuantity;
    }
  | { kind: 'top-level'; top: BomReference; count: number; used: PartQuantity }
);

function usageStep(value: unknown): UsageStep | null {
  const ref = bomReference(value);
  const used = usedQuantity(object(value)?.['quantity']);
  return ref && used
    ? { ...ref, used, draft: object(value)?.['draft'] === true }
    : null;
}

function usageRow(value: unknown, mode: UsageMode): UsageRow | null {
  const row = object(value);
  if (!row || typeof row['cursor'] !== 'string' || !row['cursor']) return null;
  const draft = [row['parent'], row['top_level'], row['steps']]
    .flat()
    .some((step) => object(step)?.['draft'] === true);
  const {
    cursor,
    relation,
    unit,
    quantity_per_top_level_piece: quantity,
    path_count: count,
  } = row;
  if (mode === 'direct') {
    const parent = bomReference(row['parent']);
    const used = usedQuantity(row['quantity']);
    return parent && relation === 'direct' && used
      ? { kind: mode, cursor, draft, parent, used }
      : null;
  }
  const top = bomReference(row['top_level']);
  if (!top || !isUnit(unit) || !exactQuantity(quantity, unit)) return null;
  const used = { value: quantity, unit };
  if (mode === 'top-level')
    return integer(count, 1)
      ? { kind: mode, cursor, draft, top, count, used }
      : null;
  const steps = bomItems(row['steps'], 16, usageStep);
  return steps?.[0]?.identifier === top.identifier &&
    (relation === 'direct' || relation === 'indirect')
    ? { kind: mode, cursor, draft, top, steps, relation, used }
    : null;
}

export interface UsagePage {
  items: UsageRow[];
  next: string | null;
  complete: boolean;
  reason?: string;
}

export function readWhereUsed(
  owner: BomOwner,
  subject: BomSubject,
  mode: UsageMode,
  asOf: string,
  after: string | null,
  drafts = false,
  limit = 25,
) {
  const query = new URLSearchParams({ mode, limit: String(limit) });
  // Assemblies that are still drafts, for people who may read them.
  if (drafts) query.set('include', 'drafts');
  if (subject.revision) query.set('revision', subject.revision);
  if (asOf) query.set('as_of', asOf);
  if (after) query.set('after', after);
  return bomRequest<UsagePage>(
    owner,
    `/v1/manufacturing/where-used/${encodeURIComponent(subject.sku)}?${query}`,
    (value) => {
      const row = object(value);
      if (
        !row ||
        row['component'] !== subject.sku ||
        row['mode'] !== mode ||
        row['as_of'] !== (asOf || undefined)
      )
        return null;
      const { next_after: next, complete, incomplete_reason: reason } = row;
      const items = bomItems(row['items'], limit, (item) =>
        usageRow(item, mode),
      );
      return items &&
        (next === null || (typeof next === 'string' && next !== after)) &&
        typeof complete === 'boolean' &&
        (reason === undefined || typeof reason === 'string')
        ? { items, next, complete, reason }
        : null;
    },
  );
}
