import type { Route } from '@playwright/test';

const id = (last: number) =>
  `00000000-0000-4000-8000-${String(last).padStart(12, '0')}`;

export const receiptPermissions = [
  'procurement.purchase-order.read',
  'inventory.reservation.read',
  'inventory.purchase-receipt.write',
  'inventory.warehouse.read',
  'inventory.warehouse-stock.read',
];

/** One issued purchase order of two pieces per line, or of what `each` says,
 * and its receipts. */
export function purchaseReceipts(
  count: number,
  number = 'PO-00000033',
  lotTracked: number[] = [],
  each = { value: '2', unit: 'EA' },
) {
  const orderId = id(9000);
  const received = new Map<string, number>();
  const receipts: object[] = [];
  const posts: {
    command_id: string;
    lines: { line_id: string; quantity: { value: string }; lot?: string }[];
  }[] = [];
  const lines = Array.from({ length: count }, (_, index) => ({
    line_id: id(9100 + index),
    sku: `WP-K-${String(index + 1).padStart(3, '0')}`,
    product_revision: null,
  }));
  const ea = (value: string) => ({ value, unit: each.unit });
  const ordered = Number(each.value);
  const open = (line: string) =>
    Math.round((ordered - (received.get(line) ?? 0)) * 1000) / 1000;
  const done = () => lines.every((line) => !open(line.line_id));
  const order = () => ({
    purchase_order_id: orderId,
    purchase_order_number: number,
    sales_order_id: null,
    revision: 2,
    state: done() ? 'received' : receipts.length ? 'partly_received' : 'issued',
    supplier: { id: id(9001), code: 'L-20018', name: 'Example Supplier GmbH' },
    issued_by: id(9002),
    currency: 'EUR',
    total: { amount: `${count * ordered * 1.5}.00`, currency: 'EUR' },
    expected_date: '2027-01-06',
    due_date: '2027-01-06',
    due_date_source: 'expected',
    overdue: false,
    lines: lines.map((line, index) => ({
      ...line,
      name: `Insert ${index + 1}`,
      supplier_article_number: `SUP-${700 + index}`,
      quantity: each,
      unit_price: { amount: '1.5', currency: 'EUR', per: ea('1') },
      net: { amount: `${ordered * 1.5}.00`, currency: 'EUR' },
      lead_time_days: 2,
    })),
    created_at: '2026-12-18T07:00:00Z',
    issued_at: '2026-12-18T08:00:00Z',
    confirmation: null,
    cancellation: null,
  });
  const orders = '/v1/procurement/order-purchase-orders';
  const path = `/v1/inventory/purchase-orders/${orderId}/receipts`;
  const respond = (route: Route, url: URL) => {
    const method = route.request().method();
    if (method === 'GET' && url.pathname === orders) {
      const saved = order();
      return route.fulfill({
        json: {
          items: url.searchParams.get('state') === saved.state ? [saved] : [],
          next_cursor: null,
        },
      });
    }
    if (method === 'GET' && url.pathname === `${orders}/by-number/${number}`)
      return route.fulfill({ json: order() });
    if (method === 'GET' && url.pathname === path)
      return route.fulfill({
        json: {
          purchase_order_id: orderId,
          purchase_order_number: number,
          state: done() ? 'received' : 'open',
          expected_date: '2027-01-06',
          lines: lines.map((line, index) => ({
            ...line,
            ...(lotTracked.includes(index) ? { lot_tracked: true } : {}),
            ordered: each,
            received: ea(String(received.get(line.line_id) ?? 0)),
            open: ea(String(open(line.line_id))),
          })),
          receipts,
        },
      });
    if (method === 'POST' && url.pathname === path) {
      const body = route.request().postDataJSON() as (typeof posts)[number];
      posts.push(body);
      const receipt = {
        receipt_id: body.command_id,
        purchase_order_id: orderId,
        purchase_order_number: number,
        recorded_at: '2026-12-19T09:00:00Z',
        lines: body.lines.map(({ line_id, quantity }) => {
          const total = (received.get(line_id) ?? 0) + Number(quantity.value);
          received.set(line_id, total);
          return {
            ...lines.find((line) => line.line_id === line_id),
            quantity,
            received_total: ea(String(total)),
            ordered: each,
          };
        }),
        allocations: [],
      };
      receipts.push(receipt);
      return route.fulfill({ status: 201, json: receipt });
    }
    if (method === 'GET') return route.fulfill({ status: 404, json: {} });
    return undefined;
  };
  return { posts, respond };
}
