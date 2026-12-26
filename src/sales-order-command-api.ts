import { readBoundedJson } from './bounded-json';
import {
  decodeSalesOrder,
  decodeSalesRow,
  requestSales,
  type LineUnit,
  type SalesOrder,
} from './sales-api';
import type { QuotationLineInput } from './sales-quotation-api';
import { readRefusal, type Refusal } from './refusal';

export const salesOrderChangeGrant = 'sales.order.change';
export const salesOrderCancelGrant = 'sales.order.cancel';

// A kept line by ID with its new quantity, or a new line priced like a
// quotation line (catalog price unless overridden).
export type OrderLineChange =
  { id: string; pieces: string; unit?: LineUnit } | QuotationLineInput;
export type OrderChange = {
  deliveryDate?: string;
  // The complete line set to keep; lines left out are removed by Sales.
  lines?: OrderLineChange[];
};

/** Only what is corrected; an empty customer reference removes it. */
export type OrderAmendment = {
  customer_reference?: string;
  delivery_address?: {
    name?: string;
    street: string;
    postal_code: string;
    city: string;
    country: string;
  };
  /** The hours to bill of a service sold by the hour that is not done yet. */
  hours?: { id: string; quantity: { value: string; unit: 'H' } }[];
  // Without a discount the line has none.
  prices?: {
    id: string;
    unit_price: {
      amount: string;
      currency: 'EUR';
      per: { value: string; unit: LineUnit };
    };
    discount_percent?: string;
  }[];
};

export type OrderCommandResult =
  | { kind: 'saved'; revision: number }
  | {
      kind:
        'denied' | 'missing' | 'stale' | 'refused' | 'invalid' | 'unavailable';
      /** Why Sales refused, when it says so (core#855). */
      refusal?: Refusal | null;
    };

/** Change or cancel a draft or confirmed Sales order (core#657). The
 * caller keeps the command ID for the same reviewed revision and body, so a
 * retry after a lost response returns the saved result instead of a second
 * command. The answer only counts when it is the same order one revision on. */
async function sendOrderCommand(
  id: string,
  segment: 'change' | 'details' | 'cancellation' | 'remainder-cancellation',
  body: Record<string, unknown> & { expected_revision: number },
  expectedStatus: (status: string) => boolean,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OrderCommandResult> {
  try {
    const response = await requestSales(
      `/v1/sales/orders/${encodeURIComponent(id)}/${segment}`,
      headers,
      signal,
      body,
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 404) return { kind: 'missing' };
    if (response.status === 409)
      return { kind: 'stale', refusal: await readRefusal(response) };
    if (response.status === 422)
      return { kind: 'refused', refusal: await readRefusal(response) };
    if (response.status === 400 || response.status === 413)
      return { kind: 'invalid' };
    if (!response.ok) return { kind: 'unavailable' };
    const order = decodeSalesOrder(await readBoundedJson(response));
    return order?.id === id &&
      order.revision === body.expected_revision + 1 &&
      expectedStatus(order.status)
      ? { kind: 'saved', revision: order.revision }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export function changeSalesOrder(
  order: { id: string; revision: number; status: string },
  commandId: string,
  change: OrderChange,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return sendOrderCommand(
    order.id,
    'change',
    {
      command_id: commandId,
      expected_revision: order.revision,
      ...(change.deliveryDate ? { delivery_date: change.deliveryDate } : {}),
      ...(change.lines
        ? {
            lines: change.lines.map((line) =>
              'id' in line
                ? {
                    id: line.id,
                    quantity: { value: line.pieces, unit: line.unit ?? 'EA' },
                  }
                : line,
            ),
          }
        : {}),
    },
    (status) => status === order.status,
    headers,
    signal,
  );
}

/** Correct what a draft or confirmed order says, also after shipping. */
export function amendSalesOrder(
  order: { id: string; revision: number; status: string },
  commandId: string,
  amendment: OrderAmendment,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return sendOrderCommand(
    order.id,
    'details',
    {
      command_id: commandId,
      expected_revision: order.revision,
      ...amendment,
    },
    (status) => status === order.status,
    headers,
    signal,
  );
}

export function cancelSalesOrder(
  order: { id: string; revision: number },
  commandId: string,
  reason: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return sendOrderCommand(
    order.id,
    'cancellation',
    {
      command_id: commandId,
      expected_revision: order.revision,
      reason,
    },
    (status) => status === 'cancelled',
    headers,
    signal,
  );
}

/** Cancel the open rest of a partly shipped order (core#710). Without
 * `lines` every line shrinks to what was delivered; otherwise only the named
 * lines shrink to their new quantity. The order stays confirmed. */
export function cancelOrderRemainder(
  order: { id: string; revision: number },
  commandId: string,
  reason: string,
  lines: { id: string; quantity: string; unit: LineUnit }[] | null,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return sendOrderCommand(
    order.id,
    'remainder-cancellation',
    {
      command_id: commandId,
      expected_revision: order.revision,
      reason,
      ...(lines
        ? {
            lines: lines.map((line) => ({
              id: line.id,
              quantity: { value: line.quantity, unit: line.unit },
            })),
          }
        : {}),
    },
    (status) => status === 'confirmed',
    headers,
    signal,
  );
}

export const serviceDoneGrant = 'sales.order.service-done';
export type ServiceDoneResult =
  | { kind: 'saved'; order: SalesOrder }
  | { kind: 'denied' | 'missing' | 'refused' | 'unavailable' };

/** Mark a service line of a confirmed order done (core#684). No body and
 * no revision: marking a done line again returns the order as it is. */
export async function markServiceDone(
  orderId: string,
  lineId: string,
  orderNumber: string | null | undefined,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ServiceDoneResult> {
  try {
    const response = await fetch(
      `/v1/sales/orders/${encodeURIComponent(orderId)}/service-lines/${encodeURIComponent(lineId)}/done`,
      {
        method: 'POST',
        headers: { ...headers, Accept: 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        cache: 'no-store',
        redirect: 'error',
      },
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 404) return { kind: 'missing' };
    if (response.status === 422) return { kind: 'refused' };
    if (!response.ok) return { kind: 'unavailable' };
    const order = decodeSalesRow(await readBoundedJson(response), orderNumber);
    return order?.id === orderId
      ? { kind: 'saved', order }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
