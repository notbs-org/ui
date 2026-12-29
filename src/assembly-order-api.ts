import { isArticleId } from './article-api';
import { readBoundedJson } from './bounded-json';
import { exact, partFigure, type PartFigure } from './part-quantity';
import {
  ownerRead,
  ownerRequest,
  ownerWrite,
  reasonOf,
  writeOutcome,
  type OwnerRead,
  type OwnerWrite,
} from './owner-client';

// Assembly to order (manufacturing-v1 1.21.0, inventory-v1 1.35.0, core#854):
// Manufacturing builds pieces of a Sales order line from the released BOM of
// its article; Inventory reserves the components and books a completion.
// The browser shows both and sends only the person's confirmed command.
export const assemblyOrdersRoute = '/manufacturing/assembly-orders';
const ordersPath = '/v1/manufacturing/assembly-orders';
export const assemblyGrants = {
  read: 'manufacturing.assembly-order.read',
  create: 'manufacturing.assembly-order.create',
  complete: 'manufacturing.assembly-order.complete',
  // Inventory checks this again for creating and completing.
  stock: 'inventory.reservation.read',
  // Switches own assembly on and off for the company (manufacturing 1.9).
  settings: 'manufacturing.settings.write',
} as const;

// An assembly order is cancelled with its Sales order (manufacturing 1.9), or
// by people before its first finished piece (1.20).
export type AssemblyState = 'open' | 'completed' | 'cancelled';
export const assemblyStates: readonly AssemblyState[] = [
  'open',
  'completed',
  'cancelled',
];
const numberPattern = /^AO-[0-9]{8,}$/;
export const isAssemblyNumber = (value: string) => numberPattern.test(value);
const skuPattern = /^[A-Z0-9-]{1,32}$/;
const revisionPattern = /^[A-Za-z0-9._-]{1,32}$/;
/** "AO-00000007", "7" or "#7", as Manufacturing finds an order by number. */
export const assemblyNumberQuery = /^(?:AO-|#)?[0-9]{1,18}$/i;

export type AssemblyComponent = {
  sku: string;
  revision: string | null;
  name: string;
  /** Of perUnit and quantity. */
  unit: string;
  perUnit: number;
  quantity: number;
};
export type AssemblyCompletion = {
  commandId: string;
  quantity: number;
  serialNumbers: string[];
  completedAt: string;
};
/** Pieces of a completion that were reported by mistake (1.21). */
export type AssemblyTakeBack = {
  commandId: string;
  completionId: string;
  quantity: number;
  serialNumbers: string[];
  reason: string;
  takenBackBy: string | null;
  takenBackAt: string;
};
export type AssemblyOrder = {
  id: string;
  number: string;
  state: AssemblyState;
  salesOrderId: string;
  /** The Sales order's number as Manufacturing keeps it (1.9); null for
   * older orders. */
  salesOrderNumber: string | null;
  lineId: string;
  sku: string;
  /** The finished article's name from the pinned BOM (manufacturing 1.8). */
  articleName: string | null;
  bomRevision: string;
  bomVersion: number;
  quantity: number;
  completed: number;
  open: number;
  components: AssemblyComponent[];
  completions: AssemblyCompletion[];
  takeBacks: AssemblyTakeBack[];
  createdAt: string;
  /** In the list, of an open order: the pieces the reserved parts allow. */
  buildable: number | null;
  /** In the list by delivery date: the date of the Sales order. */
  deliveryDate: string | null;
};

/** What a person sees of an open order: whether somebody can start. */
export function assemblyStanding(
  { state, open, completed }: AssemblyOrder,
  buildable: number | null,
) {
  return state !== 'open'
    ? state
    : buildable !== null && open > 0 && !buildable
      ? 'waiting'
      : completed
        ? 'started'
        : buildable
          ? 'ready'
          : 'open';
}
export type AssemblyStockComponent = {
  /** The part's own line in the order, which an assembly order can build. */
  lineId: string;
  sku: string;
  revision: string | null;
  /** Of all figures here. */
  unit: string;
  perUnit: number;
  needed: number;
  reserved: number;
  outstanding: number;
  consumed: number;
  /** Of needed: for pieces finished without the part. */
  late: number;
};
export type AssemblyStock = {
  id: string;
  open: number;
  components: AssemblyStockComponent[];
  /** The products whose file was started, the oldest first. */
  units: AssemblyUnit[];
  /** Each piece has a serial number, so its file can be started. */
  serialNumbered: boolean;
};
export type AssemblyUnit = { id: string; serial: string; finished: boolean };

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const id = (value: unknown): value is string =>
  typeof value === 'string' && isArticleId(value);
const instant = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 40 &&
  !Number.isNaN(Date.parse(value));
const revision = (value: unknown): value is string | null =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && revisionPattern.test(value));

/** Whole pieces in EA. */
function pieces(value: unknown): number | null {
  return object(value) &&
    value['unit'] === 'EA' &&
    typeof value['value'] === 'string' &&
    /^(?:0|[1-9][0-9]{0,6})$/.test(value['value'])
    ? Number(value['value'])
    : null;
}
/** Figures of one part, all in the same unit; null when they are not. */
function figures<K extends string>(
  row: Record<string, unknown>,
  names: Record<K, string>,
): (Record<K, number> & { unit: string }) | null {
  const read = Object.entries<string>(names).map(
    ([key, name]) => [key, partFigure(row[name])] as const,
  );
  const unit = read[0]?.[1]?.unit;
  return unit && read.every(([, figure]) => figure?.unit === unit)
    ? ({
        ...Object.fromEntries(
          read.map(([key, figure]) => [key, figure?.value]),
        ),
        unit,
      } as Record<K, number> & { unit: string })
    : null;
}
const ea = (count: number) => ({ value: String(count), unit: 'EA' });

function decodeComponent(value: unknown): AssemblyComponent | null {
  if (!object(value)) return null;
  const read = figures(value, { perUnit: 'per_unit', quantity: 'quantity' });
  const { sku, name } = value;
  return typeof sku === 'string' &&
    skuPattern.test(sku) &&
    revision(value['revision']) &&
    typeof name === 'string' &&
    name.length <= 300 &&
    read
    ? {
        sku,
        revision: (value['revision'] as string | null | undefined) ?? null,
        name,
        ...read,
      }
    : null;
}

function decodeSerials(value: unknown): string[] | null {
  const serials = value ?? [];
  return Array.isArray(serials) &&
    serials.every((serial) => typeof serial === 'string' && serial.length <= 64)
    ? serials
    : null;
}

function decodeCompletion(value: unknown): AssemblyCompletion | null {
  if (!object(value)) return null;
  const quantity = pieces(value['quantity']);
  const serialNumbers = decodeSerials(value['serial_numbers']);
  return id(value['command_id']) &&
    quantity !== null &&
    instant(value['completed_at']) &&
    serialNumbers
    ? {
        commandId: value['command_id'],
        quantity,
        serialNumbers,
        completedAt: value['completed_at'],
      }
    : null;
}

function decodeTakeBack(value: unknown): AssemblyTakeBack | null {
  if (!object(value)) return null;
  const quantity = pieces(value['quantity']);
  const serialNumbers = decodeSerials(value['serial_numbers']);
  const { reason, taken_back_by_name: name } = value;
  return id(value['command_id']) &&
    id(value['completion_id']) &&
    quantity !== null &&
    serialNumbers &&
    typeof reason === 'string' &&
    reason.length <= 200 &&
    instant(value['taken_back_at'])
    ? {
        commandId: value['command_id'],
        completionId: value['completion_id'],
        quantity,
        serialNumbers,
        reason,
        takenBackBy: typeof name === 'string' ? name.slice(0, 200) : null,
        takenBackAt: value['taken_back_at'],
      }
    : null;
}

/** What still stands of a completion: its pieces, without those taken back. */
export function standing(
  { takeBacks }: AssemblyOrder,
  done: AssemblyCompletion,
): AssemblyCompletion {
  const back = takeBacks.filter((item) => item.completionId === done.commandId);
  const gone = new Set(back.flatMap((item) => item.serialNumbers));
  return {
    ...done,
    quantity: back.reduce((left, item) => left - item.quantity, done.quantity),
    serialNumbers: done.serialNumbers.filter((serial) => !gone.has(serial)),
  };
}

export function decodeAssemblyOrder(value: unknown): AssemblyOrder | null {
  if (!object(value)) return null;
  const quantity = pieces(value['quantity']);
  const completed = pieces(value['completed']);
  const open = pieces(value['open']);
  const components = Array.isArray(value['components'])
    ? value['components'].slice(0, 200).map(decodeComponent)
    : null;
  const completions = Array.isArray(value['completions'])
    ? value['completions'].slice(0, 1000).map(decodeCompletion)
    : null;
  const takeBacks = Array.isArray(value['take_backs'] ?? [])
    ? ((value['take_backs'] ?? []) as unknown[])
        .slice(0, 1000)
        .map(decodeTakeBack)
    : null;
  const {
    assembly_order_number: number,
    state,
    sku,
    bom_revision: bomRevision,
    bom_version: bomVersion,
  } = value;
  if (
    !id(value['id']) ||
    typeof number !== 'string' ||
    !numberPattern.test(number) ||
    (state !== 'open' && state !== 'completed' && state !== 'cancelled') ||
    !id(value['sales_order_id']) ||
    !id(value['line_id']) ||
    typeof sku !== 'string' ||
    !skuPattern.test(sku) ||
    typeof bomRevision !== 'string' ||
    !revisionPattern.test(bomRevision) ||
    typeof bomVersion !== 'number' ||
    !Number.isInteger(bomVersion) ||
    bomVersion < 1 ||
    quantity === null ||
    completed === null ||
    open === null ||
    (state === 'cancelled'
      ? open !== 0 || completed > quantity
      : completed + open !== quantity) ||
    !components?.length ||
    components.some((item) => !item) ||
    !completions ||
    completions.some((item) => !item) ||
    !takeBacks ||
    takeBacks.some((item) => !item) ||
    !instant(value['created_at'])
  )
    return null;
  return {
    id: value['id'].toLowerCase(),
    number,
    state,
    salesOrderId: value['sales_order_id'].toLowerCase(),
    salesOrderNumber:
      typeof value['sales_order_number'] === 'string' &&
      /^[A-Z]{2,4}-[0-9]{1,18}$/.test(value['sales_order_number'])
        ? value['sales_order_number']
        : null,
    lineId: value['line_id'].toLowerCase(),
    sku,
    articleName:
      typeof value['article_name'] === 'string' &&
      value['article_name'].trim() &&
      value['article_name'].length <= 300
        ? value['article_name']
        : null,
    bomRevision,
    bomVersion,
    quantity,
    completed,
    open,
    components: components as AssemblyComponent[],
    completions: completions as AssemblyCompletion[],
    takeBacks: takeBacks as AssemblyTakeBack[],
    createdAt: value['created_at'],
    buildable: Number.isSafeInteger(value['buildable'])
      ? (value['buildable'] as number)
      : null,
    deliveryDate:
      typeof value['delivery_date'] === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(value['delivery_date'])
        ? value['delivery_date']
        : null,
  };
}

function decodePage(value: unknown) {
  if (!object(value) || !Array.isArray(value['items'])) return null;
  const items = value['items'].slice(0, 500).map(decodeAssemblyOrder);
  const next = value['next_after'];
  if (
    items.some((item) => !item) ||
    (next !== null && (typeof next !== 'number' || !Number.isInteger(next)))
  )
    return null;
  return {
    items: items as AssemblyOrder[],
    next: next as number | null,
    truncated: value['truncated'] === true,
  };
}
export type AssemblyPage = NonNullable<ReturnType<typeof decodePage>>;

function decodeStockComponent(value: unknown): AssemblyStockComponent | null {
  if (!object(value)) return null;
  const { sku } = value;
  const read = figures(value, {
    perUnit: 'per_unit',
    needed: 'needed',
    reserved: 'reserved',
    outstanding: 'outstanding',
    consumed: 'consumed',
    late: 'late',
  });
  return id(value['line_id']) &&
    typeof sku === 'string' &&
    skuPattern.test(sku) &&
    revision(value['product_revision']) &&
    read
    ? {
        lineId: value['line_id'].toLowerCase(),
        sku,
        revision:
          (value['product_revision'] as string | null | undefined) ?? null,
        ...read,
      }
    : null;
}

function decodeAssemblyUnit(value: unknown): AssemblyUnit | null {
  if (!object(value)) return null;
  const { instance_id, serial_number, finished } = value;
  return id(instance_id) &&
    typeof serial_number === 'string' &&
    typeof finished === 'boolean'
    ? { id: instance_id.toLowerCase(), serial: serial_number, finished }
    : null;
}

function decodeStock(value: unknown, orderId: string): AssemblyStock | null {
  if (
    !object(value) ||
    typeof value['assembly_order_id'] !== 'string' ||
    value['assembly_order_id'].toLowerCase() !== orderId ||
    !Array.isArray(value['components']) ||
    !Array.isArray(value['units'])
  )
    return null;
  const units = value['units'].slice(0, 200).map(decodeAssemblyUnit);
  const open = pieces(value['open']);
  const components = value['components']
    .slice(0, 200)
    .map(decodeStockComponent);
  return open !== null &&
    !components.some((item) => !item) &&
    units.every((unit) => unit !== null)
    ? {
        id: orderId,
        open,
        components: components as AssemblyStockComponent[],
        units,
        serialNumbered: value['serial_numbered'] === true,
      }
    : null;
}

type Headers = Record<string, string>;

export interface AssemblyFilter {
  salesOrderId?: string;
  number?: string;
  state?: AssemblyState;
  /** Part of the article's name or number, or of the Sales order's number. */
  text?: string;
  /** All open orders at once, what is due first comes first. */
  byDate?: boolean;
}

export function listAssemblyOrders(
  headers: Headers,
  signal: AbortSignal,
  filter: AssemblyFilter = {},
  after?: number,
): Promise<OwnerRead<AssemblyPage>> {
  const query = new URLSearchParams();
  if (filter.salesOrderId) query.set('sales_order_id', filter.salesOrderId);
  if (filter.number) query.set('number', filter.number);
  if (filter.state) query.set('state', filter.state);
  if (filter.text) query.set('q', filter.text);
  if (filter.byDate) query.set('sort', 'delivery_date');
  if (after !== undefined) query.set('after', String(after));
  const suffix = query.size ? `?${query}` : '';
  return ownerRead(`${ordersPath}${suffix}`, { headers, signal }, decodePage);
}

/** Every assembly order of one Sales order, a few pages at most. */
export async function orderAssemblies(
  salesOrderId: string,
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerRead<AssemblyOrder[]>> {
  const items: AssemblyOrder[] = [];
  let after: number | undefined;
  for (let page = 0; page < 4; page += 1) {
    const read = await listAssemblyOrders(
      headers,
      signal,
      { salesOrderId },
      after,
    );
    if (read.kind !== 'ok') return read;
    items.push(...read.value.items);
    if (read.value.next === null) break;
    after = read.value.next;
  }
  return { kind: 'ok', value: items };
}

export function readAssemblyOrder(
  orderId: string,
  headers: Headers,
  signal: AbortSignal,
) {
  return ownerRead(`${ordersPath}/${orderId}`, { headers, signal }, (value) => {
    const order = decodeAssemblyOrder(value);
    return order?.id === orderId ? order : null;
  });
}

export function readAssemblyStock(
  orderId: string,
  headers: Headers,
  signal: AbortSignal,
) {
  return ownerRead(
    `/v1/inventory/assembly-orders/${orderId}`,
    { headers, signal },
    (value) => decodeStock(value, orderId),
  );
}

/** The parts of pieces finished without them are fitted now. */
export function fitLateParts(
  orderId: string,
  headers: Headers,
  signal: AbortSignal,
) {
  return ownerWrite(
    `/v1/inventory/assembly-orders/${orderId}/late-parts`,
    undefined,
    { headers, signal, method: 'POST' },
    (value) => decodeStock(value, orderId),
  );
}

/** Starts the file of one product while it is being built. */
export function startAssemblyUnit(
  orderId: string,
  command: { unitId: string; serial?: string },
  headers: Headers,
  signal: AbortSignal,
) {
  return ownerWrite(
    `/v1/inventory/assembly-orders/${orderId}/units`,
    {
      instance_id: command.unitId,
      ...(command.serial ? { serial_number: command.serial } : {}),
    },
    { headers, signal },
    (value) => decodeStock(value, orderId),
  );
}

export function createAssemblyOrder(
  command: {
    id: string;
    salesOrderId: string;
    lineId: string;
    quantity: number;
  },
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<AssemblyOrder>> {
  return ownerWrite(
    ordersPath,
    {
      id: command.id,
      sales_order_id: command.salesOrderId,
      line_id: command.lineId,
      quantity: ea(command.quantity),
    },
    { headers, signal },
    decodeAssemblyOrder,
  );
}

/** Fewer pieces in all: the parts of the others are free again. None at all
 * cancels an order without a finished piece (manufacturing 1.20). */
export function lowerAssemblyOrder(
  orderId: string,
  quantity: number,
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<AssemblyOrder>> {
  return ownerWrite(
    `${ordersPath}/${orderId}/quantity`,
    { quantity: ea(quantity) },
    { headers, signal, method: 'PUT' },
    decodeAssemblyOrder,
  );
}

/** Takes pieces of one completion back that were reported by mistake; their
 * parts are reserved for this order again (manufacturing 1.21). */
export function takeBackCompletion(
  orderId: string,
  command: {
    commandId: string;
    completionId: string;
    quantity: number;
    serialNumbers: readonly string[];
    reason: string;
  },
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<AssemblyOrder>> {
  return ownerWrite(
    `${ordersPath}/${orderId}/take-backs`,
    {
      command_id: command.commandId,
      completion_id: command.completionId,
      quantity: ea(command.quantity),
      ...(command.serialNumbers.length
        ? { serial_numbers: command.serialNumbers }
        : {}),
      reason: command.reason,
    },
    { headers, signal },
    decodeAssemblyOrder,
  );
}

/** A refused completion with Inventory's facts (manufacturing 1.8): the
 * components still to reserve, or the pieces left to complete. */
export type AssemblyCompletionResult =
  | OwnerWrite<AssemblyOrder>
  | {
      kind: 'conflict';
      problem?: string;
      reason?: string;
      missing: ({ sku: string } & PartFigure)[];
      piecesLeft: number | null;
    };

export async function completeAssemblyOrder(
  orderId: string,
  command: {
    commandId: string;
    quantity: number;
    serialNumbers?: string[];
    /** Finish although components are missing; they are fitted later. */
    partsLater?: boolean;
  },
  headers: Headers,
  signal: AbortSignal,
): Promise<AssemblyCompletionResult> {
  const path = `${ordersPath}/${orderId}/completions`;
  const body = {
    command_id: command.commandId,
    quantity: ea(command.quantity),
    ...(command.serialNumbers?.length
      ? { serial_numbers: command.serialNumbers }
      : {}),
    ...(command.partsLater ? { parts_later: true } : {}),
  };
  try {
    const response = await ownerRequest(path, { headers, signal }, body);
    if (response.status === 409) {
      const problem = await readBoundedJson(response).catch(() => null);
      const facts = object(problem) ? problem : {};
      const missing = Array.isArray(facts['missing'])
        ? facts['missing'].slice(0, 100).flatMap((item: unknown) => {
            const short = object(item) ? partFigure(item['quantity']) : null;
            return object(item) &&
              typeof item['sku'] === 'string' &&
              skuPattern.test(item['sku']) &&
              short?.value
              ? [{ sku: item['sku'], ...short }]
              : [];
          })
        : [];
      const reason = reasonOf(facts);
      return {
        kind: 'conflict',
        ...(reason ? { reason } : {}),
        ...(typeof facts['code'] === 'string'
          ? { problem: facts['code'] }
          : {}),
        missing,
        piecesLeft: pieces(facts['pieces_left']),
      };
    }
    return await writeOutcome(response, (value) => {
      const order = decodeAssemblyOrder(value);
      return order?.id === orderId ? order : null;
    });
  } catch {
    return { kind: 'unknown' };
  }
}

/** Which of up to 50 SKUs have a released BOM, so their lines are
 * assembled, not bought, with the released versions effective today,
 * newest first (manufacturing 1.11). Needs only the assembly read. */
export function assemblableArticles(
  skus: readonly string[],
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerRead<ReadonlyMap<string, readonly string[]>>> {
  const asked = [...new Set(skus)].slice(0, 50);
  const query = new URLSearchParams({ skus: asked.join(',') });
  return ownerRead(
    `/v1/manufacturing/assemblable-articles?${query}`,
    { headers, signal },
    (value) => {
      if (!object(value) || !Array.isArray(value['items'])) return null;
      const items = value['items'].filter(object);
      if (
        items.length !== value['items'].length ||
        items.some(
          (item) =>
            typeof item['sku'] !== 'string' ||
            !asked.includes(item['sku']) ||
            typeof item['assemblable'] !== 'boolean' ||
            !Array.isArray(item['revisions']) ||
            item['revisions'].some(
              (revision) =>
                typeof revision !== 'string' || !revisionPattern.test(revision),
            ),
        )
      )
        return null;
      return new Map(
        items.flatMap((item) =>
          item['assemblable']
            ? [[item['sku'] as string, item['revisions'] as string[]] as const]
            : [],
        ),
      );
    },
  );
}

/** Whole pieces the reserved components allow, at most what is open. */
export function buildable(stock: AssemblyStock, open: number): number {
  return stock.components.reduce(
    (most, component) =>
      component.perUnit > 0
        ? Math.min(
            most,
            Math.floor(exact(component.reserved / component.perUnit)),
          )
        : most,
    open,
  );
}

/** Whether the company assembles to order, and whether any BOM is released
 * (manufacturing 1.9). Assembly shows only when both are true. */
export type AssemblySettings = {
  revision: number;
  assembly: boolean;
  releasedBoms: boolean;
};
const settingsPath = '/v1/manufacturing/settings';

function decodeSettings(value: unknown): AssemblySettings | null {
  return object(value) &&
    typeof value['revision'] === 'number' &&
    Number.isInteger(value['revision']) &&
    value['revision'] >= 0 &&
    typeof value['assembly'] === 'boolean' &&
    typeof value['released_boms'] === 'boolean'
    ? {
        revision: value['revision'],
        assembly: value['assembly'],
        releasedBoms: value['released_boms'],
      }
    : null;
}

export function readAssemblySettings(
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerRead<AssemblySettings>> {
  return ownerRead(settingsPath, { headers, signal }, decodeSettings);
}

export function writeAssemblySettings(
  command: { expectedRevision: number; assembly: boolean },
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<AssemblySettings>> {
  return ownerWrite(
    settingsPath,
    { expected_revision: command.expectedRevision, assembly: command.assembly },
    { headers, signal, method: 'PUT' },
    decodeSettings,
  );
}
