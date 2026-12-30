import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Purchasing for a confirmed Sales order (core#660). Synthetic data only.
const orderId = '00000000-0000-4000-8000-000000000501';
const lineIds = [
  '00000000-0000-4000-8000-000000000511',
  '00000000-0000-4000-8000-000000000512',
];
const supplier = {
  id: '00000000-0000-4000-8000-000000000521',
  code: 'SUP-DRIVES',
  name: 'Synthetic Drive Works',
};
const ea = (value: string) => ({ value, unit: 'EA' });
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const salesLine = (id: string, sku: string, pieces: string) => ({
  id,
  sku,
  product_revision: 'A',
  name: sku === 'NM-1000' ? 'Linear module' : 'Frame kit',
  quantity: ea(pieces),
  unit_price: { ...eur('100'), per: ea('1') },
  net: eur(`${+pieces * 100}.00`),
});
const order = {
  id: orderId,
  status: 'confirmed',
  revision: 2,
  customer: {
    id: '00000000-0000-4000-8000-000000000531',
    revision: 1,
    name: 'Atlas Handling Technologies GmbH',
    code: 'CUS-ATLAS',
    profile: {},
  },
  currency: 'EUR',
  lines: [
    salesLine(lineIds[0], 'NM-1000', '2'),
    salesLine(lineIds[1], 'NM-2000', '3'),
  ],
  subtotal: eur('500.00'),
  total: eur('500.00'),
};
const part = (
  sku: string,
  line: string,
  counts: Record<string, string | null>,
) => ({
  sku,
  product_revision: 'A',
  line_ids: [line],
  needed: ea(counts.needed!),
  in_stock: counts.in_stock === null ? null : ea(counts.in_stock!),
  available: ea(counts.available!),
  reserved: ea(counts.reserved!),
  drafted: ea(counts.drafted!),
  ordered: ea(counts.ordered!),
  missing: ea(counts.missing!),
});
const articleVersion = {
  article_id: 'bc8d3c28-4953-410f-af87-d06e3cdab042',
  version_id: 'da79df37-5119-4bf8-a911-bbb2626170e0',
  label: 'v1.2',
};
const purchaseLine = {
  sku: 'NM-1000',
  product_revision: 'A',
  name: 'Linear module',
  quantity: ea('2'),
  // Priced per 100 EA; Procurement computes the net.
  unit_price: { ...eur('240000'), per: ea('100') },
  net: eur('4800.00'),
  lead_time_days: 21,
  supplier_article_number: 'SDW-LM/1000',
};
const m = (value: string) => ({ value, unit: 'M' });
const cableLine = {
  sku: 'CABLE',
  product_revision: null,
  name: 'Cable',
  quantity: m('12.5'),
  unit_price: { ...eur('1.2'), per: m('1') },
  net: eur('15.00'),
  lead_time_days: 21,
};
const draft = {
  purchase_order_id: '00000000-0000-4000-8000-000000000541',
  purchase_order_number: null,
  sales_order_id: orderId,
  revision: 1,
  state: 'draft',
  supplier,
  currency: 'EUR',
  total: eur('4800.00'),
  expected_date: '2027-01-05',
  due_date: '2027-01-05',
  due_date_source: 'expected',
  overdue: false,
  lines: [{ ...purchaseLine, line_id: '00000000-0000-4000-8000-000000000542' }],
  created_at: '2026-12-15T09:30:00Z',
  issued_at: null,
  cancellation: null,
};
const issued = {
  ...draft,
  purchase_order_number: 'PO-00000042',
  revision: 2,
  state: 'issued',
  expected_date: '2027-01-06',
  due_date: '2027-01-06',
  overdue: true,
  issued_at: '2026-12-16T08:00:00Z',
  issued_by: '00000000-0000-4000-8000-000000000541',
  issued_by_name: 'Alex Example',
};
const all = [
  'sales.order.read',
  'procurement.purchase-order.read',
  'inventory.reservation.read',
  'master-data.article.read',
  'master-data.partner.read',
  'procurement.purchase-order.draft.write',
  'procurement.purchase-order.issue',
];
// When the order can be delivered (core#714): stock for one line, a
// confirmed purchase order and a new purchase for the other.
const deliveryProposal = {
  sales_order_id: orderId,
  sales_revision: 2,
  blocked: false,
  today: '2026-12-15',
  delivery_date: '2027-01-12',
  lines: [
    {
      line_id: lineIds[0],
      sku: 'NM-1000',
      product_revision: 'A',
      name: 'Linear module',
      quantity: ea('2'),
      delivery_date: '2026-12-15',
      unknown: null,
      sources: [{ source: 'stock', quantity: ea('2'), date: '2026-12-15' }],
    },
    {
      line_id: lineIds[1],
      sku: 'NM-2000',
      product_revision: 'A',
      name: 'Frame kit',
      quantity: ea('3'),
      delivery_date: '2027-01-12',
      unknown: null,
      sources: [
        {
          source: 'purchase_order',
          quantity: ea('1'),
          date: '2027-01-08',
          date_basis: 'confirmed',
          purchase_order_id: '00000000-0000-4000-8000-000000000591',
          purchase_order_number: 'PO-00000042',
        },
        {
          source: 'new_purchase',
          quantity: ea('2'),
          date: '2027-01-12',
          supplier,
          lead_time_days: 28,
        },
      ],
    },
  ],
};
const detail = `/sales/orders/${orderId}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
// With these grants the start page's Today asks Procurement for articles
// to reorder before the test opens the order; nothing is due here.
const nothingToReorder = (route: Route, method: string, path: string) =>
  method === 'GET' && path === '/v1/procurement/reorder-proposal'
    ? route.fulfill({
        json: {
          complete: true,
          articles: [],
          purchase_orders: [],
          unresolved: [],
        },
      })
    : undefined;
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

async function serve(page: Page, baseURL: string | undefined, grants = all) {
  const state = {
    drafted: false,
    orders: [] as unknown[],
    posts: [] as { path: string; body: Record<string, unknown> }[],
    answers: [] as ((route: Route) => Promise<void>)[],
    proposalReads: 0,
    saved: null as Record<string, unknown> | null,
    changes: [] as Record<string, unknown>[],
    packed: false,
    metres: false,
    moreParts: 0,
    inStock: false,
    stage: null as Record<string, unknown> | null,
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    grants,
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      const reorder = nothingToReorder(route, method, path);
      if (reorder) return reorder;
      if (method === 'GET' && path === '/v1/articles:find-by-sku')
        return route.fulfill({
          json: {
            id: '018f2b4c-9a10-7000-8000-000000002000',
            sku: url.searchParams.get('sku'),
            name: 'Frame kit',
          },
        });
      if (method === 'GET' && path === '/v1/sales/order-directory')
        return route.fulfill({
          json: {
            items: [
              { order_number: 'SO-00000501', order: state.saved ?? order },
            ],
            next_after: null,
          },
        });
      if (state.stage && path === `/v1/sales/stage/sales-order/${orderId}`)
        return route.fulfill({ json: state.stage });
      if (
        method === 'GET' &&
        path ===
          `/v1/procurement/sales-orders/${orderId}/delivery-date-proposal`
      )
        return route.fulfill({ json: deliveryProposal });
      if (method === 'POST' && path === `/v1/sales/orders/${orderId}/change`) {
        const body = route.request().postDataJSON();
        state.changes.push(body);
        state.saved = {
          ...order,
          revision: 3,
          delivery_date: body.delivery_date,
        };
        return route.fulfill({ json: state.saved });
      }
      if (
        state.saved?.['status'] === 'cancelled' &&
        path === `/v1/procurement/sales-orders/${orderId}/availability`
      )
        return route.fulfill({
          json: {
            sales_order_id: orderId,
            order_state: 'cancelled',
            sales_revision: 3,
            blocked: false,
            parts: [],
          },
        });
      if (
        method === 'GET' &&
        path === `/v1/procurement/sales-orders/${orderId}/availability`
      )
        return route.fulfill({
          json: {
            sales_order_id: orderId,
            order_state: 'active',
            sales_revision: 2,
            blocked: false,
            parts: [
              part('NM-1000', lineIds[0], {
                needed: '2',
                in_stock: null,
                available: '0',
                reserved: '0',
                drafted: state.drafted ? '2' : '0',
                ordered: '0',
                missing: state.drafted || state.inStock ? '0' : '2',
              }),
              part('NM-2000', lineIds[1], {
                needed: '3',
                in_stock: '4',
                available: '0',
                reserved: '1',
                drafted: '0',
                ordered: '0',
                missing: state.inStock ? '0' : '2',
              }),
              ...Array.from({ length: state.moreParts }, (_, index) =>
                part(`NM-${3000 + index}`, lineIds[1], {
                  needed: '1',
                  in_stock: '0',
                  available: '0',
                  reserved: '0',
                  drafted: '0',
                  ordered: '0',
                  missing: '1',
                }),
              ),
            ],
          },
        });
      if (
        method === 'GET' &&
        path === `/v1/procurement/sales-orders/${orderId}/purchase-proposal`
      ) {
        state.proposalReads += 1;
        return route.fulfill({
          json: {
            sales_order_id: orderId,
            sales_revision: 2,
            purchase_orders: [
              {
                supplier,
                currency: 'EUR',
                expected_date: '2027-01-05',
                total: eur('4800.00'),
                lines: [
                  state.metres
                    ? cableLine
                    : state.packed
                      ? {
                          ...purchaseLine,
                          quantity: ea('100'),
                          packed: {
                            quantity: { value: '1', unit: 'CASE' },
                            pieces_per_unit: ea('100'),
                            needed: ea('2'),
                          },
                        }
                      : purchaseLine,
                ],
              },
            ],
            unresolved: [
              {
                sku: 'NM-2000',
                product_revision: 'A',
                name: 'Frame kit',
                missing: ea('2'),
                reason: 'no_preferred_supplier',
              },
            ],
          },
        });
      }
      if (
        method === 'GET' &&
        path === '/v1/procurement/order-purchase-orders'
      ) {
        expect(url.searchParams.get('sales_order_id')).toBe(orderId);
        return route.fulfill({
          json: { items: state.orders, next_cursor: null },
        });
      }
      if (method === 'POST' && path.startsWith('/v1/procurement/')) {
        state.posts.push({ path, body: route.request().postDataJSON() });
        const answer = state.answers.shift();
        return answer ? answer(route) : route.fulfill({ status: 500 });
      }
      return undefined;
    },
  );
  return { state, unexpected };
}

test('fixture: a purchase order later than the customer date is no all-clear', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL);
  const late = { ...issued, due_date: '2027-01-12', overdue: false };
  state.inStock = true;
  state.saved = { ...order, delivery_date: '2027-01-06' };
  state.orders = [late];
  state.stage = {
    stages: [
      {
        id: 'procurement',
        key: 'sales-order.stage.procurement',
        text: 'Procurement',
      },
    ],
    incomplete: [],
    item: {
      record: { kind: 'sales-order', id: orderId, number: 'SO-00000501' },
      title: order.customer.name,
      stage: 'procurement',
      severity: 'at_risk',
      reasons: [
        {
          severity: 'at_risk',
          key: 'sales-order.reason.supply-after-due',
          params: {
            purchase_order: 'PO-00000042',
            supply_date: '2027-01-12',
            due_date: '2027-01-06',
          },
          text: 'Purchase order PO-00000042 arrives late',
          record: {
            kind: 'order-purchase-order',
            id: late.purchase_order_id,
            number: 'PO-00000042',
          },
        },
        {
          severity: 'at_risk',
          key: 'sales-order.reason.late',
          params: { due_date: '2027-01-06' },
          text: 'Delivery date 2027-01-06 has passed',
        },
      ],
      due: '2027-01-06',
      file: `/v1/sales/orders/${orderId}/file`,
    },
  };
  await visit(page, detail);
  const main = page.getByRole('main');
  await expect(main.locator('#sales-order-late')).toHaveText(
    'NM-1000 comes 6 days too late (Jan 12, 2027)',
  );
  await expect(main.locator('#sales-order-status')).toHaveText(
    'Status: Confirmed Late',
  );
  await expect(main).toContainText(
    'Everything is ordered or in stock, but NM-1000 comes 6 days too late (Jan 12, 2027).',
  );
  await expect(main).not.toContainText(
    'Nothing has to be ordered for this order.',
  );
  await expect(main).not.toContainText('Not ordered yet');
  await expect(
    main
      .getByRole('table', { name: 'What is missing' })
      .getByRole('row', { name: /NM-2000/ }),
  ).toContainText('4 reserved, 1 of them for this order');
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: what is missing, proposal, drafts with retry, issue and a stale cancellation', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL);
  await visit(page, detail);
  const main = page.getByRole('main');
  const missing = main.getByRole('table', { name: 'What is missing' });
  await expect(missing.getByRole('row')).toHaveCount(3);
  const first = missing.getByRole('row', { name: /NM-1000/ });
  await expect(main).toContainText('Missing parts: 2');
  // Parts are what the order waits for: they stand above the delivery.
  await expect(
    main
      .locator('nabs-order-purchasing, nabs-order-shipping')
      .first()
      .getByRole('table', { name: 'What is missing' }),
  ).toBeVisible();
  await expect(first).toContainText('not tracked');
  await expect(first.getByRole('cell').nth(1)).toHaveText('2');
  await expect(main).toContainText(
    'No purchase orders were raised for this order.',
  );

  await main.getByRole('button', { name: 'Order the missing parts' }).click();
  const proposal = main.getByRole('article', { name: 'Synthetic Drive Works' });
  await expect(proposal).toContainText('Expected: Jan 5, 2027');
  await expect(proposal).toContainText('Total: EUR 4,800.00');
  await expect(proposal).toContainText(
    '2 EA × NM-1000 · Linear module (supplier no. SDW-LM/1000) · Unit price EUR 240,000.00 / 100 EA ·',
  );
  await expect(proposal).toContainText('Lead time 21 days');
  await expect(main).toContainText(
    'NM-2000 · Frame kit · 2 EA: No preferred supplier on the article',
  );
  await expect(
    main.getByRole('link', { name: 'Set supplier' }),
  ).toHaveAttribute('href', /\/products\/sku\/NM-2000\?/);
  expect(state.posts).toHaveLength(0);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  const create = main.getByRole('button', {
    name: 'Create draft purchase orders',
  });
  state.answers.push((route) => route.fulfill({ status: 503 }));
  await create.click();
  await expect(main).toContainText(
    'The answer was lost. Create the drafts again',
  );
  state.answers.push((route) => {
    state.drafted = true;
    state.orders = [draft];
    return route.fulfill({
      status: 201,
      json: {
        sales_order_id: orderId,
        command_id: state.posts[1].body['command_id'],
        purchase_orders: [draft],
        unresolved: [],
      },
    });
  });
  await create.click();
  await expect(create).toHaveCount(0);
  await expect(first.getByRole('cell').nth(1)).toHaveText('0');
  expect(state.posts.map(({ path }) => path)).toEqual([
    `/v1/procurement/sales-orders/${orderId}/purchase-orders`,
    `/v1/procurement/sales-orders/${orderId}/purchase-orders`,
  ]);
  expect(state.posts[1].body).toEqual(state.posts[0].body);
  expect(state.posts[0].body).toEqual({
    command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });

  const list = main.getByRole('list', {
    name: 'Purchase orders for this order',
  });
  await expect(list).toContainText('Synthetic Drive Works · Draft');
  // NM-2000 has no supplier yet, so part of the need stays open.
  await expect(main).toContainText('Missing parts: 1');
  await expect(main).toContainText('Draft orders: 1');
  await list.getByRole('button', { name: 'Issue' }).click();
  state.answers.push((route) => {
    state.orders = [issued];
    return route.fulfill({ json: issued });
  });
  await list.getByRole('button', { name: 'Issue this purchase order' }).click();
  await expect(list).toContainText('PO-00000042');
  await expect(list).toContainText('Issued by Alex Example');
  await expect(list).toContainText('Overdue');
  expect(state.posts[2]).toEqual({
    path: `/v1/procurement/order-purchase-orders/${draft.purchase_order_id}/issue`,
    body: {
      command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      expected_revision: 1,
    },
  });

  await list.getByRole('button', { name: 'Cancel', exact: true }).click();
  const cancel = list.getByRole('button', {
    name: 'Cancel this purchase order',
  });
  await cancel.click();
  await expect(main).toContainText('Enter a reason of at most 500 characters');
  await list.getByLabel('Reason').fill('Supplier cannot deliver');
  state.answers.push((route) => route.fulfill({ status: 409 }));
  await cancel.click();
  await expect(main).toContainText(
    'The purchase order changed in the meantime.',
  );
  expect(state.posts[3].body).toEqual({
    command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    expected_revision: 2,
    reason: 'Supplier cannot deliver',
  });
  expect(unexpected).toEqual([]);
});

test('fixture: an order that misses more than 200 parts shows them all', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL);
  state.moreParts = 250;
  await visit(page, detail);
  await expect(
    page
      .getByRole('main')
      .getByRole('table', { name: 'What is missing' })
      .getByRole('row'),
  ).toHaveCount(253);
  expect(unexpected).toEqual([]);
});

test('fixture: a supplier confirmation and a partial goods receipt serve the waiting order', async ({
  page,
  baseURL,
}) => {
  const lineId = '00000000-0000-4000-8000-000000000542';
  const receiptLines = (received: string) => [
    {
      line_id: lineId,
      sku: 'NM-1000',
      product_revision: 'A',
      article_version: articleVersion,
      ordered: ea('2'),
      received: ea(received),
      open: ea(`${2 - +received}`),
    },
  ];
  const open = {
    ...issued,
    overdue: false,
    lines: [{ ...purchaseLine, line_id: lineId, received: ea('0') }],
    confirmation: null,
  };
  const confirmed = {
    ...open,
    revision: 3,
    due_date: '2027-01-12',
    due_date_source: 'confirmed',
    confirmation: {
      delivery_date: '2027-01-12',
      supplier_reference: 'AB-7781',
      lines: [],
      confirmed_at: '2026-12-17T09:00:00Z',
    },
  };
  const partly = {
    ...confirmed,
    revision: 4,
    state: 'partly_received',
    lines: [{ ...purchaseLine, line_id: lineId, received: ea('1') }],
  };
  const receiptsPath = `/v1/inventory/purchase-orders/${open.purchase_order_id}/receipts`;
  const receipts: unknown[] = [];
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  const answers: ((route: Route) => Promise<void>)[] = [];
  let orders: unknown[] = [open];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      ...all,
      'procurement.purchase-order.confirmation.write',
      'inventory.purchase-receipt.write',
    ],
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      const reorder = nothingToReorder(route, method, path);
      if (reorder) return reorder;
      if (method === 'GET' && path === '/v1/sales/order-directory')
        return route.fulfill({
          json: {
            items: [{ order_number: 'SO-00000501', order }],
            next_after: null,
          },
        });
      if (
        method === 'GET' &&
        path === `/v1/procurement/sales-orders/${orderId}/availability`
      )
        return route.fulfill({
          json: {
            sales_order_id: orderId,
            order_state: 'active',
            sales_revision: 2,
            blocked: false,
            parts: [],
          },
        });
      if (method === 'GET' && path === '/v1/procurement/order-purchase-orders')
        return route.fulfill({ json: { items: orders, next_cursor: null } });
      if (method === 'GET' && path === `/v1/sales/orders/${orderId}`)
        return route.fulfill({
          json: { ...order, order_number: 'SO-00000501' },
        });
      if (
        method === 'GET' &&
        path === '/v1/procurement/order-purchase-orders/by-number/PO-00000042'
      )
        return route.fulfill({ json: orders[0] });
      if (method === 'GET' && path === receiptsPath)
        return route.fulfill({
          json: {
            purchase_order_id: open.purchase_order_id,
            purchase_order_number: 'PO-00000042',
            sales_order_id: orderId,
            state: 'open',
            expected_date: '2027-01-06',
            lines: receiptLines(`${receipts.length}`),
            receipts,
          },
        });
      if (method === 'POST' && path !== '/v1/articles:catalog') {
        posts.push({ path, body: route.request().postDataJSON() });
        const answer = answers.shift();
        return answer ? answer(route) : route.fulfill({ status: 500 });
      }
      return undefined;
    },
  );
  await visit(page, detail);
  const main = page.getByRole('main');
  const list = main.getByRole('list', {
    name: 'Purchase orders for this order',
  });
  await expect(list).toContainText('NM-1000: received 0 of 2 EA');
  await expect(main).toContainText('Orders on their way: 1');

  await list.getByRole('button', { name: 'Supplier confirmation' }).click();
  await list.getByLabel('Confirmed delivery date').fill('2027-01-12');
  await list.getByLabel('Supplier reference').fill('AB-7781');
  answers.push((route) => {
    orders = [confirmed];
    return route.fulfill({ json: confirmed });
  });
  await list
    .getByRole('button', { name: 'Save supplier confirmation' })
    .click();
  await expect(list).toContainText(
    'Expected Jan 12, 2027 (confirmed by the supplier)',
  );
  await expect(list).toContainText('Supplier reference: AB-7781');
  expect(posts[0]).toEqual({
    path: `/v1/procurement/order-purchase-orders/${open.purchase_order_id}/supplier-confirmation`,
    body: {
      command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      expected_revision: 2,
      delivery_date: '2027-01-12',
      supplier_reference: 'AB-7781',
    },
  });

  // There is one form for a goods receipt; the order leads to it.
  await list.getByRole('link', { name: 'Record receipt' }).click();
  await main.getByRole('button', { name: 'Put away Linear module' }).click();
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Other quantity').fill('1');
  await dialog.getByRole('button', { name: 'Put away', exact: true }).click();
  const book = main.getByRole('button', { name: 'Book 1 EA' });
  answers.push((route) => route.fulfill({ status: 503 }));
  await book.click();
  await expect(main).toContainText('Inventory did not confirm the receipt.');
  answers.push((route) => {
    orders = [partly];
    receipts.push({
      receipt_id: posts[2].body['command_id'],
      purchase_order_id: open.purchase_order_id,
      purchase_order_number: 'PO-00000042',
      recorded_at: '2026-12-18T07:30:00Z',
      lines: [
        {
          line_id: lineId,
          sku: 'NM-1000',
          product_revision: 'A',
          article_version: articleVersion,
          quantity: ea('1'),
          received_total: ea('1'),
          ordered: ea('2'),
        },
      ],
      allocations: [
        {
          sales_order_id: orderId,
          line_id: lineIds[0],
          sku: 'NM-1000',
          product_revision: 'A',
          quantity: ea('1'),
          delivery_date: '2027-01-20',
        },
      ],
    });
    return route.fulfill({ status: 201, json: receipts[0] });
  });
  await book.click();
  const booked = main.locator('#goods-receipt-bookings');
  await expect(booked).toContainText('1 EA × Linear module');
  await expect(booked).toContainText(
    'NM-1000: 1 EA · delivery date Jan 20, 2027',
  );
  await expect(
    booked.getByRole('link', { name: 'SO-00000501' }),
  ).toHaveAttribute('href', new RegExp(`/sales/orders/${orderId}/`));
  await expect(main.locator('#goods-receipt-status')).toContainText(
    'Partly received',
  );
  expect(posts.slice(1).map(({ path }) => path)).toEqual([
    receiptsPath,
    receiptsPath,
  ]);
  expect(posts[2].body).toEqual(posts[1].body);
  expect(posts[1].body).toEqual({
    command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    lines: [{ line_id: lineId, quantity: ea('1') }],
  });
  expect(unexpected).toEqual([]);
});

test('fixture: a received purchase order no longer waits for a confirmation', async ({
  page,
  baseURL,
}) => {
  const received = {
    ...issued,
    overdue: false,
    state: 'received',
    lines: issued.lines.map((line) => ({ ...line, received: line.quantity })),
    confirmation: null,
  };
  await openFixtureWorkspace(page, baseURL, all, (route, url) => {
    if (url.pathname === '/v1/sales/order-directory')
      return route.fulfill({
        json: {
          items: [{ order_number: 'SO-00000501', order }],
          next_after: null,
        },
      });
    if (url.pathname === `/v1/procurement/sales-orders/${orderId}/availability`)
      return route.fulfill({
        json: {
          sales_order_id: orderId,
          order_state: 'active',
          sales_revision: 2,
          blocked: false,
          parts: [],
        },
      });
    if (url.pathname === '/v1/procurement/order-purchase-orders')
      return route.fulfill({ json: { items: [received], next_cursor: null } });
    return undefined;
  });
  await visit(page, detail);
  const list = page.getByRole('list', {
    name: 'Purchase orders for this order',
  });
  await expect(list).toContainText('Received');
  await expect(list).toContainText('Expected');
  // Alex Example issued the order; who received it is not known here.
  await expect(list).not.toContainText('Alex Example');
  await expect(list).not.toContainText('not confirmed yet');
  await expect(page.getByRole('main')).toContainText('Received: 1');
});

test('fixture: a proposal in whole purchase units shows both quantities and what is needed', async ({
  page,
  baseURL,
}) => {
  const { state } = await serve(page, baseURL);
  state.packed = true;
  state.saved = { ...order, delivery_date: '2027-01-12' };
  await visit(page, detail);
  const main = page.getByRole('main');
  // With a date to deliver on, the missing parts are the order's next step.
  const facts = main.getByRole('region', { name: /^Status/ });
  await facts.getByRole('button', { name: 'Order the missing parts' }).click();
  await expect(
    facts.getByRole('button', { name: 'Check reservation' }),
  ).toHaveCount(0);
  const proposal = main.getByRole('article', { name: 'Synthetic Drive Works' });
  await expect(proposal).toContainText('1 CASE (100 EA) × NM-1000');
  await expect(proposal).toContainText('2 EA needed');
});

test('fixture: a part in metres is proposed, drafted and priced in metres', async ({
  page,
  baseURL,
}) => {
  const { state } = await serve(page, baseURL);
  state.metres = true;
  await visit(page, detail);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Order the missing parts' }).click();
  await expect(
    main.getByRole('article', { name: 'Synthetic Drive Works' }),
  ).toContainText('12.5 M CABLE · Cable · Unit price EUR 1.20 / M');
  const cable = {
    ...draft,
    total: eur('15.00'),
    lines: [{ ...cableLine, line_id: draft.lines[0]!.line_id }],
  };
  state.answers.push((route) => {
    state.orders = [cable];
    return route.fulfill({
      status: 201,
      json: {
        sales_order_id: orderId,
        command_id: state.posts[0]!.body['command_id'],
        purchase_orders: [cable],
        unresolved: [],
      },
    });
  });
  await main
    .getByRole('button', { name: 'Create draft purchase orders' })
    .click();
  await expect(
    main.getByRole('list', { name: 'Purchase orders for this order' }),
  ).toContainText('Synthetic Drive Works · Draft');
});

test('fixture: drafted parts are not ordered yet', async ({
  page,
  baseURL,
}) => {
  const { state } = await serve(page, baseURL);
  state.inStock = true;
  state.drafted = true;
  await visit(page, detail);
  const main = page.getByRole('main');
  await expect(main).toContainText('Not ordered yet, only drafted: 2');
  await expect(main).not.toContainText('Everything is ordered or in stock');
  await expect(main).not.toContainText(
    'Nothing has to be ordered for this order.',
  );
});

test('fixture: an order that lies in stock shows no purchase steps', async ({
  page,
  baseURL,
}) => {
  const { state } = await serve(page, baseURL);
  state.inStock = true;
  await visit(page, detail);
  const main = page.getByRole('main');
  await expect(main).toContainText('Nothing has to be ordered for this order.');
  await expect(main).toContainText('No purchase orders were raised');
  await expect(
    main.getByRole('navigation', { name: 'Purchase order steps' }),
  ).toHaveCount(0);
});

test('fixture: without draft, issue and lookup grants the section stays read-only', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, [
    'sales.order.read',
    'procurement.purchase-order.read',
    'inventory.reservation.read',
  ]);
  await visit(page, detail);
  const main = page.getByRole('main');
  await expect(
    main.getByRole('table', { name: 'What is missing' }).getByRole('row'),
  ).toHaveCount(3);
  await expect(
    main.getByRole('button', { name: 'Order the missing parts' }),
  ).toHaveCount(0);
  await expect(main).toContainText(
    'Someone in purchasing can order the missing parts.',
  );
  expect(state.proposalReads).toBe(0);
  expect(unexpected).toEqual([]);
});

test('fixture: a cancelled order still shows the purchase orders to stop', async ({
  page,
  baseURL,
}) => {
  const { state } = await serve(page, baseURL);
  state.saved = {
    ...order,
    status: 'cancelled',
    cancellation: {
      reason: 'Customer withdrew.',
      cancelled_at: '2026-12-17T09:30:00Z',
      cancelled_by: '00000000-0000-4000-8000-000000000541',
    },
  };
  state.orders = [issued, draft];
  await visit(page, detail);
  const main = page.getByRole('main');
  const purchasing = main.getByRole('region', { name: 'What is missing' });
  await expect(purchasing).toContainText('This order was cancelled.');
  await expect(purchasing.getByText('PO-00000042')).toBeVisible();
  await expect(purchasing).not.toContainText('Nothing is missing');
  await expect(
    purchasing.getByRole('button', { name: 'Cancel', exact: true }),
  ).toHaveCount(2);
  // Nothing ever leaves the warehouse for it.
  await expect(main).not.toContainText('Not delivered yet');

  state.orders = [];
  await visit(page, detail.replace(orderId, ''));
  await expect(purchasing).toHaveCount(0);
  await visit(page, detail);
  await expect(main).toContainText('Customer withdrew.');
  await expect(purchasing).toBeHidden();
});

test('fixture: purchase orders for Sales orders page by cursor and filter overdue ones', async ({
  page,
  baseURL,
}) => {
  const reads: string[] = [];
  const second = {
    ...issued,
    purchase_order_id: '00000000-0000-4000-8000-000000000543',
    purchase_order_number: 'PO-00000043',
    overdue: false,
  };
  // A purchase order for stock: no Sales order, one text line.
  const forStock = {
    ...second,
    purchase_order_id: '00000000-0000-4000-8000-000000000544',
    purchase_order_number: 'PO-00000044',
    sales_order_id: null,
    lines: [
      ...second.lines,
      {
        name: 'Calibration service',
        quantity: ea('1'),
        unit_price: { ...eur('80'), per: ea('1') },
        net: eur('80.00'),
        lead_time_days: 0,
        line_id: '00000000-0000-4000-8000-000000000545',
        received: ea('0'),
      },
    ],
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['procurement.purchase-order.read', 'sales.order.read'],
    (route, url) => {
      if (route.request().method() !== 'GET') return undefined;
      if (url.pathname !== '/v1/procurement/order-purchase-orders')
        return undefined;
      reads.push(url.search);
      const overdue = url.searchParams.get('overdue') === 'true';
      if (overdue)
        return route.fulfill({ json: { items: [issued], next_cursor: null } });
      return url.searchParams.has('after')
        ? route.fulfill({
            json: { items: [second, forStock], next_cursor: null },
          })
        : route.fulfill({
            json: { items: [draft], next_cursor: draft.purchase_order_id },
          });
    },
  );
  await visit(page, '/purchase-orders');
  const main = page.getByRole('main');
  // One list of purchase orders; Sales order purchases are one of its views.
  const show = main.getByRole('combobox', { name: 'Show' });
  const table = main.getByRole('table', {
    name: 'Purchase orders for Sales orders and stock',
  });
  await expect(table.getByRole('row', { name: /Draft/ })).toContainText(
    'Synthetic Drive Works',
  );
  await expect(
    table.getByRole('link', { name: 'Open Sales order' }),
  ).toHaveAttribute('href', new RegExp(`/sales/orders/${orderId}\\?`));
  await main.getByRole('button', { name: 'Next page' }).last().click();
  await expect(table).toContainText('PO-00000043');
  await expect(table.getByRole('row', { name: /PO-00000044/ })).toContainText(
    'For stock',
  );
  await main.getByRole('button', { name: 'Previous page' }).last().click();
  await expect(table.getByRole('row', { name: /Draft/ })).toBeVisible();

  await show.selectOption({ label: 'Overdue' });
  await expect(
    main.getByRole('button', { name: 'Remove filter: Overdue' }),
  ).toBeVisible();
  const late = main.getByRole('table', { name: 'Overdue purchase orders' });
  await expect(late).toContainText('PO-00000042');
  await expect(late).toContainText('Overdue');
  expect(reads).toEqual([
    '?limit=50',
    `?limit=50&after=${draft.purchase_order_id}`,
    '?limit=50',
    '?limit=50&overdue=true',
  ]);
  expect(unexpected).toEqual([]);
});

test('fixture: a purchase order list that failed says so and is read again', async ({
  page,
  baseURL,
}) => {
  let failing = true;
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['procurement.purchase-order.read'],
    (route, url) =>
      url.pathname === '/v1/procurement/order-purchase-orders'
        ? route.fulfill(
            failing
              ? { status: 503 }
              : { json: { items: [], next_cursor: null } },
          )
        : undefined,
  );
  await visit(page, '/purchase-orders');
  const main = page.getByRole('main');
  await expect(main).toContainText('Request failed. Try again.');
  failing = false;
  await main
    .getByRole('button', { name: 'Read these purchase orders again' })
    .click();
  await expect(main).not.toContainText('Request failed');
  expect(unexpected).toEqual([]);
});

test('fixture: a purchase order whose prices are withheld lists without a total', async ({
  page,
  baseURL,
}) => {
  const { total: _total, ...order } = issued;
  const { unit_price: _price, net: _net, ...line } = purchaseLine;
  void [_total, _price, _net];
  const unpriced = {
    ...order,
    prices_withheld: true,
    lines: [{ ...line, line_id: issued.lines[0].line_id, received: ea('0') }],
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['procurement.purchase-order.read', 'sales.order.read'],
    (route, url) =>
      url.pathname === '/v1/procurement/order-purchase-orders'
        ? route.fulfill({ json: { items: [unpriced], next_cursor: null } })
        : undefined,
  );
  await visit(page, '/purchase-orders');
  const table = page.getByRole('main').getByRole('table', {
    name: 'Purchase orders for Sales orders and stock',
  });
  await expect(table).toContainText('PO-00000042');
  await expect(table).toContainText('Synthetic Drive Works');
  await expect(table.getByRole('columnheader', { name: 'Total' })).toHaveCount(
    0,
  );
  await expect(table).not.toContainText('EUR');
  expect(unexpected).toEqual([]);
});

test('fixture: a cancelled draft without a number keeps the list and its page readable', async ({
  page,
  baseURL,
}) => {
  const cancelled = {
    ...draft,
    revision: 2,
    state: 'cancelled',
    lines: draft.lines.map((line) => ({ ...line, received: ea('0') })),
    cancellation: {
      reason: 'Not needed',
      cancelled_by: '2fe61841-322a-452b-8663-88c08a69ce61',
      cancelled_at: '2026-12-16T09:30:00Z',
    },
  };
  const path = '/v1/procurement/order-purchase-orders';
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['procurement.purchase-order.read'],
    (route, url) =>
      url.pathname === path
        ? route.fulfill({
            json: { items: [issued, cancelled], next_cursor: null },
          })
        : url.pathname === `${path}/${draft.purchase_order_id}`
          ? route.fulfill({ json: cancelled })
          : undefined,
  );
  await visit(page, '/purchase-orders');
  const table = page.getByRole('main').getByRole('table', {
    name: 'Purchase orders for Sales orders and stock',
  });
  await expect(table).toContainText('PO-00000042');
  const row = table.getByRole('row').filter({ hasText: 'Cancelled' });
  await row.getByRole('link', { name: 'Draft' }).click();
  await expect(page.getByRole('main')).toContainText('Cancelled');
  expect(unexpected).toEqual([]);
});

test('fixture: a proposed delivery date with its reasons is set only by Use this date', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, [
    ...all,
    'sales.order.change',
  ]);
  await visit(page, detail);
  const tasks = page.locator('#sales-order-tasks');
  // The step leads to the one command in the order. Neither navigation
  // nor asking for the proposal changes the saved date.
  const propose = page.getByRole('button', { name: 'Propose delivery date' });
  await expect(propose).toHaveCount(1);
  await tasks.getByRole('link', { name: 'Delivery date' }).press('Enter');
  await expect(propose).toBeFocused();
  await expect(propose).toHaveJSProperty('tabIndex', 0);
  await expect(page.locator('#sales-order-delivery-date')).toHaveCount(0);
  await propose.press('Enter');
  const panel = page.locator('#sales-order-delivery-date');
  await expect(panel).toContainText(
    'Estimated delivery date if you order today: Jan 12, 2027',
  );
  await expect(panel).toContainText(/2\sEA from stock/);
  await expect(panel).toContainText(
    /1\sEA on PO-00000042, confirmed for Jan 8, 2027/,
  );
  await expect(panel).toContainText(
    /2\sEA to buy from Synthetic Drive Works, not ordered yet: there on .* \(28 days lead time\)/,
  );
  expect(state.changes).toEqual([]);
  expect(
    (await new AxeBuilder({ page }).include('#sales-order-facts').analyze())
      .violations,
  ).toEqual([]);
  await panel.getByRole('button', { name: 'Use this date' }).click();
  await expect(page.getByText('The delivery date was set.')).toBeVisible();
  expect(state.changes).toHaveLength(1);
  expect(state.changes[0]).toMatchObject({
    expected_revision: 2,
    delivery_date: '2027-01-12',
  });
  await expect(page.locator('#sales-order-facts')).toContainText(
    'Jan 12, 2027',
  );
  expect(unexpected).toEqual([]);
});

test('fixture: a date that counts on overdue goods says when they were due', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, [...all, 'sales.order.change']);
  const late = {
    purchase_order_id: '00000000-0000-4000-8000-000000000541',
    purchase_order_number: 'PO-00000007',
    date_basis: 'confirmed',
    was_due: '2026-12-01',
  };
  await page.route('**/delivery-date-proposal', (route) =>
    route.fulfill({
      json: {
        ...deliveryProposal,
        lines: [
          {
            ...deliveryProposal.lines[0],
            sources: [
              {
                source: 'purchase_order',
                quantity: ea('2'),
                date: deliveryProposal.today,
                ...late,
              },
              {
                source: 'assembly',
                quantity: ea('1'),
                date: '2027-01-12',
                assembly_order_id: '00000000-0000-4000-8000-000000000543',
                lead_time_days: 2,
                parts_date: deliveryProposal.today,
                latest_part: {
                  sku: 'SPR-2005',
                  product_revision: null,
                  ...late,
                },
              },
            ],
          },
        ],
      },
    }),
  );
  await visit(page, detail);
  await page
    .locator('#sales-order-facts')
    .getByRole('button', { name: 'Propose delivery date' })
    .click();
  const panel = page.locator('#sales-order-delivery-date');
  await expect(panel).toContainText(
    'Overdue goods are counted as if they came today.',
  );
  await expect(panel).toContainText(
    /2\sEA on PO-00000007, was due Dec 1, 2026, not here yet/,
  );
  await expect(panel).toContainText(
    'SPR-2005 on PO-00000007 was due Dec 1, 2026, not here yet, plus 2 days',
  );
  await expect(panel).not.toContainText('confirmed for');
});

test('fixture: a line without a lead time leaves the order date unknown', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, [...all, 'sales.order.change']);
  await page.route('**/delivery-date-proposal', (route) =>
    route.fulfill({
      json: {
        ...deliveryProposal,
        delivery_date: null,
        lines: [
          deliveryProposal.lines[0],
          {
            ...deliveryProposal.lines[1],
            delivery_date: null,
            unknown: 'no_lead_time',
            sources: [],
          },
        ],
      },
    }),
  );
  await visit(page, detail);
  await page
    .locator('#sales-order-facts')
    .getByRole('button', { name: 'Propose delivery date' })
    .click();
  const panel = page.locator('#sales-order-delivery-date');
  await expect(panel).toContainText('Earliest delivery date: Unknown');
  await expect(panel).toContainText('No lead time from a preferred supplier');
  await expect(
    panel.getByRole('button', { name: 'Use this date' }),
  ).toHaveCount(0);
});

const reorderProposal = {
  complete: false,
  articles: [
    {
      sku: 'NM-1000',
      product_revision: 'A',
      name: 'Linear module',
      minimum_stock: ea('5'),
      available: ea('1'),
      on_order: ea('0'),
      drafted: ea('0'),
      waiting: ea('0'),
      reorder: ea('4'),
    },
  ],
  purchase_orders: [
    {
      supplier,
      currency: 'EUR',
      expected_date: '2027-01-05',
      total: eur('4800.00'),
      lines: [
        {
          ...purchaseLine,
          // A quantity break priced the line; a higher one costs
          // less overall (core#803).
          price_break_from: ea('2'),
          cheaper_break: {
            from: ea('3'),
            unit_price: { ...eur('150000'), per: ea('100') },
            net: eur('4500.00'),
          },
        },
      ],
    },
  ],
  unresolved: [],
};
const articleId = '00000000-0000-4000-8000-000000000511';
// The reorder proposal names articles by SKU; the page looks up their IDs.
const articleBySku = (route: Route, url: URL) =>
  route.request().method() === 'GET' &&
  url.pathname === '/v1/articles:find-by-sku' &&
  url.searchParams.get('sku') === 'NM-1000'
    ? route.fulfill({
        json: { id: articleId, sku: 'NM-1000', name: 'Linear module' },
      })
    : undefined;

test('fixture: reorder to the minimum stock drafts, issues and mails a purchase order for stock', async ({
  page,
  baseURL,
}) => {
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  const supplierAddress = {
    street: 'Example Road 1',
    postal_code: '10115',
    city: 'Berlin',
    country: 'DE',
  };
  const stockDraft = {
    ...draft,
    sales_order_id: null,
    lines: [
      {
        ...purchaseLine,
        line_id: '00000000-0000-4000-8000-000000000542',
        received: ea('0'),
      },
    ],
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [...all, 'documents.mail.send'],
    (route, url) => {
      const method = route.request().method();
      const article = articleBySku(route, url);
      if (article) return article;
      if (method === 'GET' && url.pathname === `/v1/partners/${supplier.id}`)
        return route.fulfill({
          json: {
            ...supplier,
            ...scope,
            schema_version: 1,
            revision: 1,
            roles: ['supplier'],
            profile: {
              contact: 'Purchasing desk <orders@drive-works.example>',
              currency: 'EUR',
              language: 'en',
              payment_days: 30,
              address: supplierAddress,
              delivery_address: supplierAddress,
            },
          },
        });
      if (
        method === 'GET' &&
        url.pathname === '/v1/procurement/reorder-proposal'
      )
        return route.fulfill({
          json: reorderProposal,
        });
      if (method !== 'POST') return undefined;
      const body = route.request().postDataJSON();
      posts.push({ path: url.pathname, body });
      if (url.pathname === '/v1/documents/mail/outbound')
        return route.fulfill({
          status: 201,
          json: {
            id: '00000000-0000-4000-8000-000000000561',
            direction: 'outbound',
            state: 'sent',
            message_id: '<synthetic@example>',
            from: 'purchasing@example.com',
            to: body.to,
            subject: body.subject,
            attachments: [],
            about: body.about,
            command_id: body.command_id,
            size_bytes: 2048,
            attempts: 1,
            error: null,
            created_at: '2026-12-16T09:00:00Z',
            sent_at: '2026-12-16T09:00:01Z',
          },
        });
      if (url.pathname === '/v1/procurement/reorder-purchase-orders')
        return route.fulfill({
          status: 201,
          json: {
            command_id: body.command_id,
            purchase_orders: [stockDraft],
            unresolved: [],
          },
        });
      return route.fulfill({
        json: { ...stockDraft, ...issued, sales_order_id: null },
      });
    },
  );
  await visit(page, '/purchasing/reorder');
  const main = page.getByRole('main');
  const below = main.getByRole('table', { name: 'Below minimum stock' });
  await expect(
    below
      .getByRole('row', { name: /NM-1000/ })
      .getByRole('cell')
      .last(),
  ).toHaveText('4');
  const scopeQuery = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
  await expect(
    below.getByRole('link', { name: /NM-1000 · Linear module/ }),
  ).toHaveAttribute('href', `/products/sku/NM-1000?${scopeQuery}`);
  await expect(main).toContainText(
    'There are more articles with a minimum stock that were not checked yet.',
  );
  await expect(
    main.getByRole('article', { name: 'Synthetic Drive Works' }),
  ).toContainText('NM-1000 · Linear module (supplier no. SDW-LM/1000)');
  const proposed = main.getByRole('article', { name: 'Synthetic Drive Works' });
  await expect(
    proposed.getByRole('link', { name: 'Synthetic Drive Works SUP-DRIVES' }),
  ).toHaveAttribute('href', `/partners/${supplier.id}/file?${scopeQuery}`);
  await expect(
    proposed.getByRole('link', { name: 'NM-1000 · Linear module' }),
  ).toHaveAttribute('href', `/products/sku/NM-1000?${scopeQuery}`);
  await expect(proposed).toContainText(/Price from 2\sEA/);
  await expect(proposed).toContainText(
    /Buying 3\sEA instead of 2\sEA costs EUR\s4,500\.00 instead of EUR\s4,800\.00\./,
  );
  await main
    .getByRole('button', { name: 'Create purchase order drafts' })
    .click();
  const created = main.getByRole('region', { name: 'Drafts created' });
  await expect(
    created.getByRole('link', {
      name: 'Show all purchase orders for Sales orders and stock',
    }),
  ).toHaveAttribute('href', `/purchase-orders?${scopeQuery}`);
  await created.getByRole('button', { name: 'Issue' }).click();
  await expect(
    created.getByRole('link', { name: 'PO-00000042' }),
  ).toHaveAttribute('href', `/purchase-orders/PO-00000042?${scopeQuery}`);
  await created.getByRole('button', { name: 'Send to supplier' }).click();
  const mail = page.getByRole('dialog', {
    name: 'Send purchase order PO-00000042',
  });
  await expect(mail).toContainText('orders@drive-works.example');
  await expect(mail.getByLabel('Subject')).toHaveValue(
    'Purchase order PO-00000042',
  );
  await mail.getByRole('button', { name: 'Send mail' }).click();
  await expect(mail).toHaveCount(0);
  await expect(created).toContainText('Sent to orders@drive-works.example.');
  expect(posts.map((post) => post.path)).toEqual([
    '/v1/procurement/reorder-purchase-orders',
    `/v1/procurement/order-purchase-orders/${draft.purchase_order_id}/issue`,
    '/v1/documents/mail/outbound',
  ]);
  const record = { kind: 'order-purchase-order', id: draft.purchase_order_id };
  expect(posts[2].body).toMatchObject({
    to: ['orders@drive-works.example'],
    attachments: [record],
    about: record,
  });
  expect(posts[1].body.expected_revision).toBe(1);
  expect(unexpected).toEqual([]);
});

test('fixture: an order of text lines only is received once issued', async ({
  page,
  baseURL,
}) => {
  // Nothing of it comes into the warehouse, so Procurement skips "issued".
  const line = {
    line_id: '00000000-0000-4000-8000-000000000542',
    name: 'Repair of the lifting table',
    quantity: ea('1'),
    unit_price: { ...eur('250'), per: ea('1') },
    net: eur('250.00'),
    lead_time_days: 0,
    received: ea('0'),
  };
  const repair = {
    ...draft,
    sales_order_id: null,
    total: eur('250.00'),
    lines: [line],
  };
  const path = `/v1/procurement/order-purchase-orders/${draft.purchase_order_id}`;
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'procurement.purchase-order.read',
      'procurement.purchase-order.issue',
      'inventory.reservation.read',
    ],
    (route, url) =>
      url.pathname === path
        ? route.fulfill({ json: repair })
        : url.pathname === `${path}/issue`
          ? route.fulfill({
              json: {
                ...repair,
                purchase_order_number: 'PO-00000042',
                revision: 2,
                state: 'received',
                issued_at: '2026-12-15T10:00:00Z',
              },
            })
          : undefined,
  );
  await visit(
    page,
    `/purchase-orders/${draft.purchase_order_id}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`,
  );
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Issue' }).click();
  await expect(main).toContainText('PO-00000042');
  await expect(main).toContainText('Received');
  await expect(main).not.toContainText('The answer was lost.');
  await expect(main.getByRole('link', { name: 'View receipts' })).toHaveCount(
    0,
  );
  expect(unexpected).toEqual([]);
});

test('fixture: a purchase order for stock is confirmed and cancelled on its page', async ({
  page,
  baseURL,
}) => {
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  let saved: Record<string, unknown> = {
    ...issued,
    sales_order_id: null,
    lines: issued.lines.map((line) => ({ ...line, received: ea('0') })),
    confirmation: null,
  };
  const path = `/v1/procurement/order-purchase-orders/${draft.purchase_order_id}`;
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'procurement.purchase-order.read',
      'procurement.purchase-order.issue',
      'procurement.purchase-order.confirmation.write',
    ],
    (route, url) => {
      if (!url.pathname.startsWith(path)) return undefined;
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON();
        posts.push({ path: url.pathname.slice(path.length), body });
        const next = { ...saved, revision: Number(saved['revision']) + 1 };
        saved = url.pathname.endsWith('/cancellation')
          ? {
              ...next,
              state: 'cancelled',
              overdue: false,
              cancellation: {
                reason: body.reason,
                cancelled_by: issued.issued_by,
                cancelled_by_name: 'Alex Example',
                cancelled_at: '2026-12-17T10:00:00Z',
              },
            }
          : {
              ...next,
              overdue: false,
              due_date: body.delivery_date,
              due_date_source: 'confirmed',
              confirmation: {
                delivery_date: body.delivery_date,
                supplier_reference: body.supplier_reference,
                lines: [],
                confirmed_at: '2026-12-17T09:00:00Z',
              },
            };
      }
      return route.fulfill({ json: saved });
    },
  );
  await visit(
    page,
    `/purchase-orders/${draft.purchase_order_id}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`,
  );
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Settle the date' }).click();
  await main.getByLabel('Supplier reference').fill('AB-7781');
  await main
    .getByRole('button', { name: 'Save supplier confirmation' })
    .click();
  await expect(main).toContainText('Jan 6, 2027 (confirmed by the supplier)');
  await expect(main).toContainText('AB-7781');

  await main.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  const submit = main.getByRole('button', {
    name: 'Cancel this purchase order',
  });
  await submit.click();
  await expect(main).toContainText('Enter a reason');
  await main.getByLabel('Reason').fill('Ordered twice');
  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);
  await submit.click();
  await expect(main).toContainText('Ordered twice');
  await expect(main).toContainText('by Alex Example');
  await expect(submit).toHaveCount(0);
  await expect(
    main.getByRole('button', { name: 'Supplier confirmation' }),
  ).toHaveCount(0);
  expect(posts.map(({ path, body }) => [path, body.expected_revision])).toEqual(
    [
      ['/supplier-confirmation', 2],
      ['/cancellation', 3],
    ],
  );
  expect(unexpected).toEqual([]);
});

test('fixture: without the Purchasing role the reorder proposal explains who creates drafts', async ({
  page,
  baseURL,
}) => {
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    all.filter((name) => name !== 'procurement.purchase-order.draft.write'),
    (route, url) =>
      articleBySku(route, url) ??
      (url.pathname === '/v1/procurement/reorder-proposal'
        ? route.fulfill({ json: reorderProposal })
        : undefined),
  );
  await visit(page, '/purchasing/reorder');
  const main = page.getByRole('main');
  await expect(
    main.getByRole('button', { name: 'Create purchase order drafts' }),
  ).toHaveCount(0);
  await expect(main).toContainText(
    'Purchase order drafts are created by the Purchasing role.',
  );
  expect(unexpected).toEqual([]);
});

test('fixture: the goods receipt shows expected, each booking by name and ordered against received', async ({
  page,
  baseURL,
}) => {
  const lineId = '00000000-0000-4000-8000-000000000542';
  const purchase = {
    ...issued,
    state: 'partly_received',
    lines: [{ ...purchaseLine, line_id: lineId, received: ea('1') }],
    confirmation: null,
  };
  // Fifty newer orders fill the first page; the overdue one comes after them.
  const newer = Array.from({ length: 50 }, (_, index) => ({
    ...purchase,
    purchase_order_id: `00000000-0000-4000-8000-0000000010${String(index).padStart(2, '0')}`,
    purchase_order_number: `PO-000001${String(index).padStart(2, '0')}`,
    due_date: '2027-03-01',
    overdue: false,
  }));
  let failing = true;
  const receiptId = '00000000-0000-4000-8000-000000000561';
  let version: typeof articleVersion | undefined;
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['procurement.purchase-order.read', 'inventory.reservation.read'],
    (route, url) => {
      const path = url.pathname;
      if (path === '/v1/procurement/order-purchase-orders') {
        if (failing) return route.fulfill({ status: 503 });
        if (url.searchParams.get('state') !== 'partly_received')
          return route.fulfill({ json: { items: [], next_cursor: null } });
        const last = newer[49].purchase_order_id;
        return route.fulfill({
          json:
            url.searchParams.get('after') === last
              ? { items: [purchase], next_cursor: null }
              : { items: newer, next_cursor: last },
        });
      }
      if (
        path ===
          `/v1/procurement/order-purchase-orders/${purchase.purchase_order_id}` ||
        path ===
          `/v1/procurement/order-purchase-orders/by-number/${purchase.purchase_order_number}`
      )
        return route.fulfill({ json: purchase });
      if (
        path ===
        `/v1/inventory/purchase-orders/${purchase.purchase_order_id}/receipts`
      )
        return route.fulfill({
          json: {
            purchase_order_id: purchase.purchase_order_id,
            purchase_order_number: 'PO-00000042',
            sales_order_id: orderId,
            state: 'open',
            expected_date: '2027-01-06',
            lines: [
              {
                line_id: lineId,
                sku: 'NM-1000',
                product_revision: 'A',
                article_version: version,
                ordered: ea('2'),
                received: ea('1'),
                open: ea('1'),
              },
            ],
            receipts: [
              {
                receipt_id: receiptId,
                purchase_order_id: purchase.purchase_order_id,
                purchase_order_number: 'PO-00000042',
                recorded_at: '2026-12-18T07:45:00Z',
                recorded_by: '00000000-0000-4000-8000-000000000571',
                recorded_by_name: 'Sam Receiver',
                lines: [
                  {
                    line_id: lineId,
                    sku: 'NM-1000',
                    product_revision: 'A',
                    article_version: version,
                    quantity: ea('1'),
                    received_total: ea('1'),
                    ordered: ea('2'),
                  },
                ],
                allocations: [],
              },
            ],
          },
        });
      return undefined;
    },
  );
  await visit(
    page,
    `/goods-receipts?tenant=${scope.tenant_id}&organization=${scope.organization_id}`,
  );
  const main = page.getByRole('main');
  const retry = main.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await expect(main.getByText('Request in progress')).toHaveCount(0);
  failing = false;
  await retry.click();
  await expect(main.getByRole('row').nth(1)).toContainText('PO-00000042');
  await expect(main.getByRole('row')).toHaveCount(52);
  await expect(main.getByRole('row', { name: /PO-00000042/ })).toContainText(
    'Overdue',
  );
  await main.getByRole('link', { name: 'PO-00000042' }).click();
  await expect(
    main.getByRole('heading', { name: 'Goods receipt PO-00000042' }),
  ).toBeVisible();
  await expect(main.locator('#goods-receipt-status')).toContainText('Overdue');
  await expect(main).toContainText('1 of 2 EA received · 1 open');
  await expect(main).toContainText('Alex Example');
  await expect(main).toContainText('Sam Receiver');
  const row = main.getByRole('row', { name: /Linear module/ });
  const bookings = main.locator('#goods-receipt-bookings');
  await expect(row).toContainText('NM-1000 A');
  await expect(bookings).toContainText('NM-1000');
  await expect(bookings).not.toContainText('v1.2');
  await expect(row.getByRole('cell')).toHaveText(['2 EA', '1 EA', '1 EA']);
  version = { ...articleVersion, label: 'v1.02' };
  await bookings.getByRole('link', { name: 'Show this receipt' }).click();
  await expect(main).toContainText('Purchasing or Inventory is unavailable');
  await expect(bookings).toHaveCount(0);
  // The new Inventory response carries the version even without a PO label.
  version = articleVersion;
  await main.getByRole('button', { name: 'Try again' }).click();
  await expect(row).toContainText('NM-1000 v1.2');
  await expect(bookings).toContainText('NM-1000 v1.2');
  await expect(row.getByRole('cell')).toHaveText([
    '2 EA',
    '1 EA',
    '1 EA',
    '1 EA',
  ]);
  expect(unexpected).toEqual([]);
});
