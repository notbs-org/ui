import { expect, test, type Route } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';
import { searchPage } from './support/workspace-search';

// Shelves (Inventory 1.26, core#860) with synthetic records: a small shop's
// warehouse whose layout locations are its shelves. Inventory owns every
// figure; the page shows them and sends explicit commands.
const warehouseId = '00000000-0000-4000-8000-000000000861';
const shelf = (id: string, code: string, name: string) => ({
  location_id: `00000000-0000-4000-8000-0000000008${id}`,
  code,
  name,
});
const novels = shelf('71', 'VR-ROMANE', 'Verkaufsraum · Romane');
const till = shelf('72', 'VR-KASSE', 'Verkaufsraum · Kasse');
const back = shelf('73', 'LAGER', 'Lager hinten');
const ea = (value: string) => ({ value, unit: 'EA' });
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const visit = (page: import('@playwright/test').Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

// A second warehouse, whose shelf has a name of the first one: orders are not
// booked there.
const otherWarehouse = '00000000-0000-4000-8000-000000000869';
const outside = shelf('74', 'LAGER', 'Lager hinten');

function shelves(route: Route, path: string, contents: Record<string, number>) {
  if (path === '/v1/inventory/warehouses')
    return route.fulfill({
      json: {
        rows: [
          {
            id: otherWarehouse,
            code: 'HALLE',
            name: 'Halle',
            active: true,
            revision: 1,
            linked_existing: false,
            primary: false,
          },
          {
            id: warehouseId,
            code: 'LADEN',
            name: 'Laden',
            active: true,
            revision: 6,
            linked_existing: false,
            primary: true,
          },
        ],
        next_after: null,
      },
    });
  if (path === `/v1/inventory/warehouses/${otherWarehouse}/shelves`)
    return route.fulfill({
      json: {
        warehouse_id: otherWarehouse,
        shelves: [{ ...outside, articles: [] }],
      },
    });
  if (path === `/v1/inventory/warehouses/${warehouseId}/shelves`)
    return route.fulfill({
      json: {
        warehouse_id: warehouseId,
        shelves: [back, till, novels].map((row) => ({
          ...row,
          articles: contents[row.code]
            ? [
                {
                  sku: 'BUCH-1001',
                  product_revision: null,
                  quantity: ea(String(contents[row.code])),
                },
              ]
            : [],
        })),
      },
    });
  return undefined;
}

test('An article shows its stock shelf by shelf and moves pieces between shelves', async ({
  page,
  baseURL,
}) => {
  const articleId = '00000000-0000-4000-8000-000000000862';
  let placed: Record<string, number> = { LAGER: 2, 'VR-ROMANE': 3 };
  const moves: Record<string, unknown>[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'master-data.article.read',
      'inventory.reservation.read',
      'inventory.warehouse.read',
      'inventory.warehouse-stock.read',
      'inventory.warehouse-stock.place',
    ],
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      if (method === 'GET' && path === `/v1/articles/${articleId}`)
        return route.fulfill({
          json: {
            ...scope,
            id: articleId,
            sku: 'BUCH-1001',
            name: 'Der stille Hafen',
            revision: 3,
          },
        });
      if (method === 'GET' && path === '/v1/inventory/article-stock')
        return route.fulfill({
          json: {
            sku: 'BUCH-1001',
            product_revision: null,
            warehouses: [
              {
                warehouse_id: warehouseId,
                in_stock: ea('6'),
                available: ea('4'),
                reserved: ea('2'),
                outstanding: ea('0'),
                on_order: ea('0'),
                orders: [],
                shelves: [back, novels]
                  .filter((row) => placed[row.code])
                  .map((row) => ({
                    ...row,
                    quantity: ea(String(placed[row.code])),
                  })),
                unshelved: ea('1'),
              },
            ],
          },
        });
      if (method === 'POST' && path === '/v1/inventory/shelf-moves') {
        const body = route.request().postDataJSON();
        moves.push(body);
        placed = { 'VR-ROMANE': 5 };
        return route.fulfill({
          status: 201,
          json: { sku: 'BUCH-1001', product_revision: null },
        });
      }
      if (method === 'GET') return shelves(route, path, placed);
      return undefined;
    },
  );
  await visit(page, `/products/${articleId}?${query}`);
  const section = page.locator('#article-shelves');
  await expect(section).toContainText(
    '6 EA in stock · 2 reserved · 4 available',
  );
  await expect(section.getByRole('row', { name: /LAGER/ })).toContainText('2');
  await expect(section.getByRole('row', { name: /On no shelf/ })).toContainText(
    '1',
  );
  await section.getByRole('button', { name: 'Move 2 EA from LAGER' }).click();
  const to = section.getByLabel('To shelf');
  await expect(to.getByRole('option')).toHaveCount(2);
  // Both warehouses have a shelf LAGER: the warehouse says which one it is.
  await expect(section.getByRole('row', { name: /LAGER/ })).toContainText(
    'LADEN · LAGER',
  );
  await to.selectOption(novels.location_id);
  // An empty quantity is marked and counted, not answered with an error.
  const quantity = section.getByLabel('Quantity (EA)');
  await quantity.fill('');
  await section.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(quantity).toHaveClass(/required-missing/);
  await expect(section.getByText('1 field still missing')).toBeVisible();
  await expect(section).not.toContainText('Enter whole pieces');
  await quantity.fill('2');
  await section.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(section).toContainText('Moved 2 EA to VR-ROMANE.');
  await expect(section.getByRole('row', { name: /VR-ROMANE/ })).toContainText(
    '5',
  );
  expect(moves).toHaveLength(1);
  expect(moves[0]).toMatchObject({
    sku: 'BUCH-1001',
    product_revision: null,
    warehouse_id: warehouseId,
    from_location_id: back.location_id,
    to_location_id: novels.location_id,
    quantity: ea('2'),
  });
});

test('Cable lies on its shelves in metres and moves in metres', async ({
  page,
  baseURL,
}) => {
  const articleId = '00000000-0000-4000-8000-000000000863';
  const m = (value: string) => ({ value, unit: 'M' });
  const moves: Record<string, unknown>[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'master-data.article.read',
      'inventory.reservation.read',
      'inventory.warehouse.read',
      'inventory.warehouse-stock.read',
      'inventory.warehouse-stock.place',
    ],
    (route, url) => {
      const path = url.pathname;
      if (path === `/v1/articles/${articleId}`)
        return route.fulfill({
          json: {
            ...scope,
            id: articleId,
            sku: 'CABLE',
            name: 'Cable',
            revision: 1,
          },
        });
      if (path === '/v1/inventory/article-stock')
        return route.fulfill({
          json: {
            sku: 'CABLE',
            product_revision: null,
            warehouses: [
              {
                warehouse_id: warehouseId,
                in_stock: m('92.95'),
                available: m('80.6'),
                reserved: m('12.35'),
                outstanding: m('0'),
                on_order: m('0'),
                orders: [],
                shelves: [
                  { ...back, quantity: m('87.6') },
                  { ...novels, quantity: m('5.25') },
                ],
                unshelved: m('0.1'),
              },
            ],
          },
        });
      if (path === '/v1/inventory/shelf-moves') {
        moves.push(route.request().postDataJSON());
        return route.fulfill({
          status: 201,
          json: { sku: 'CABLE', product_revision: null },
        });
      }
      return shelves(route, path, {});
    },
  );
  await visit(page, `/products/${articleId}?${query}`);
  const section = page.locator('#article-shelves');
  await expect(section).toContainText(
    '92.95 M in stock · 12.35 reserved · 80.6 available',
  );
  await expect(section.getByRole('row', { name: /LAGER/ })).toContainText(
    '87.6',
  );
  await section.getByRole('button', { name: 'Move 87.6 M from LAGER' }).click();
  await section.getByLabel('To shelf').selectOption(novels.location_id);
  await section.getByLabel('Quantity (M)').fill('2.5');
  await section.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(section).toContainText('Moved 2.5 M to VR-ROMANE.');
  expect(moves).toMatchObject([{ sku: 'CABLE', quantity: m('2.5') }]);
});

test('A goods receipt is booked with the open quantity onto the shelf where the article lies', async ({
  page,
  baseURL,
}) => {
  const orderId = '00000000-0000-4000-8000-000000000863';
  const lineId = '00000000-0000-4000-8000-000000000864';
  const receiptId = '00000000-0000-4000-8000-000000000865';
  const posts: Record<string, unknown>[] = [];
  let received = false;
  const line = {
    line_id: lineId,
    sku: 'BUCH-1001',
    product_revision: null,
  };
  const order = () => ({
    purchase_order_id: orderId,
    purchase_order_number: 'PO-00000086',
    sales_order_id: null,
    revision: 2,
    state: received ? 'received' : 'issued',
    supplier: {
      id: '00000000-0000-4000-8000-000000000866',
      code: 'L-20001',
      name: 'Buchgroßhandel Musterlieferant GmbH',
    },
    issued_by: '00000000-0000-4000-8000-000000000867',
    currency: 'EUR',
    total: { amount: '39.60', currency: 'EUR' },
    expected_date: '2027-01-06',
    due_date: '2027-01-06',
    due_date_source: 'expected',
    overdue: false,
    lines: [
      {
        ...line,
        name: 'Der stille Hafen',
        quantity: ea('3'),
        unit_price: { amount: '13.2', currency: 'EUR', per: ea('1') },
        net: { amount: '39.60', currency: 'EUR' },
        lead_time_days: 2,
      },
    ],
    created_at: '2026-12-18T07:00:00Z',
    issued_at: '2026-12-18T08:00:00Z',
    confirmation: null,
    cancellation: null,
  });
  const receipt = {
    receipt_id: receiptId,
    purchase_order_id: orderId,
    purchase_order_number: 'PO-00000086',
    recorded_at: '2026-12-19T09:00:00Z',
    lines: [
      { ...line, quantity: ea('3'), received_total: ea('3'), ordered: ea('3') },
    ],
    allocations: [],
  };
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'procurement.purchase-order.read',
      'inventory.reservation.read',
      'inventory.purchase-receipt.write',
      'inventory.warehouse.read',
      'inventory.warehouse-stock.read',
    ],
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      if (
        method === 'GET' &&
        path === '/v1/procurement/order-purchase-orders/by-number/PO-00000086'
      )
        return route.fulfill({ json: order() });
      const receipts = `/v1/inventory/purchase-orders/${orderId}/receipts`;
      if (method === 'GET' && path === receipts)
        return route.fulfill({
          json: {
            purchase_order_id: orderId,
            purchase_order_number: 'PO-00000086',
            state: received ? 'received' : 'open',
            expected_date: '2027-01-06',
            lines: [
              {
                ...line,
                ordered: ea('3'),
                received: ea(received ? '3' : '0'),
                open: ea(received ? '0' : '3'),
              },
            ],
            receipts: received ? [receipt] : [],
          },
        });
      if (method === 'POST' && path === receipts) {
        posts.push(route.request().postDataJSON());
        received = true;
        return route.fulfill({
          status: 201,
          json: {
            ...receipt,
            receipt_id: (posts[0] as { command_id: string }).command_id,
          },
        });
      }
      if (method === 'GET') return shelves(route, path, { 'VR-ROMANE': 1 });
      return undefined;
    },
  );
  await visit(page, `/goods-receipts/PO-00000086?${query}`);
  const main = page.getByRole('main');
  // The date we ordered for keeps its origin.
  await expect(main).toContainText('Ordered for');
  await main.getByRole('link', { name: 'Book goods receipt' }).click();
  await expect(main).toContainText('already lies in LADEN · VR-ROMANE');
  const shelve = main.getByRole('button', {
    name: 'Put away Der stille Hafen',
  });
  await shelve.click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog
      .getByRole('group', { name: 'Where does it go?' })
      .getByRole('button'),
  ).toHaveCount(4);
  await expect(
    dialog.getByRole('button', { name: 'LADEN · LAGER Lager hinten' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'No shelf' }).click();
  await dialog.getByRole('button', { name: 'All: 3 EA' }).click();
  await expect(main).toContainText('Everything has a place and can be booked.');
  // Cancel discards what was put away: reopening shows the proposal again.
  page.once('dialog', (asked) => void asked.accept());
  await main.getByRole('link', { name: 'Cancel' }).click();
  await main.getByRole('link', { name: 'Book goods receipt' }).click();
  await main
    .getByRole('button', { name: 'Everything arrived: book 3 EA' })
    .click();
  await expect(main.getByText('Nothing received yet.')).toHaveCount(0);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    lines: [
      {
        line_id: lineId,
        quantity: ea('3'),
        location_id: novels.location_id,
      },
    ],
  });
});

test('The shelf overview lists every shelf with what lies on it', async ({
  page,
  baseURL,
}) => {
  await openFixtureWorkspace(
    page,
    baseURL,
    ['inventory.warehouse.read', 'inventory.warehouse-stock.read'],
    (route, url) =>
      route.request().method() === 'GET'
        ? shelves(route, url.pathname, { 'VR-ROMANE': 4, LAGER: 12 })
        : undefined,
  );
  await visit(page, `/shelves?${query}`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText([
    'Halle',
    'Laden',
  ]);
  const novelsRow = main.getByRole('row', { name: /VR-ROMANE/ });
  await expect(novelsRow).toContainText('BUCH-1001');
  await expect(novelsRow).toContainText('4 EA');
  await expect(main.getByRole('row', { name: /VR-KASSE/ })).toContainText(
    'Empty',
  );
  // The central search finds a shelf by its code and by what lies on it.
  await searchPage(page, 'vr-kasse');
  await expect(main.getByRole('row')).toHaveCount(2);
  await searchPage(page, 'BUCH-1001');
  await expect(main.getByRole('row')).toHaveCount(3);
  await searchPage(page, 'B-99');
  await expect(
    main.getByText('No shelf or article on a shelf matches.'),
  ).toBeVisible();
  // Cleared, the search is gone from the link too.
  await expect(page).toHaveURL(/[?&]q=B-99/);
  await main.getByRole('button', { name: 'Clear filters' }).click();
  await expect(main.getByRole('row', { name: /VR-KASSE/ })).toBeVisible();
  await expect(page).not.toHaveURL(/[?&]q=/);
});
