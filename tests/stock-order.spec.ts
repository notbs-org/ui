import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// A purchase order for stock on its own page (core#721). Synthetic data only.
const supplier = {
  id: '00000000-0000-4000-8000-000000000721',
  code: 'SUP-DRIVES',
  name: 'Synthetic Drive Works',
  roles: ['supplier'],
};
const orderId = '00000000-0000-4000-8000-000000000722';
const ea = (value: string) => ({ value, unit: 'EA' });
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const salesOrderId = '00000000-0000-4000-8000-000000000731';
const salesOrder = {
  kind: 'legacy',
  late: false,
  order_number: 'SO-00000007',
  order: {
    id: salesOrderId,
    status: 'confirmed',
    revision: 2,
    customer: {
      id: '00000000-0000-4000-8000-000000000732',
      code: 'CUS-ATLAS',
      name: 'Atlas Handling Technologies GmbH',
    },
    currency: 'EUR',
    total: { amount: '100.00', currency: 'EUR' },
    lines: [
      {
        id: '00000000-0000-4000-8000-000000000733',
        name: 'Conveyor project',
        quantity: { value: '1', unit: 'LS' },
        unit_price: {
          amount: '100',
          currency: 'EUR',
          per: { value: '1', unit: 'LS' },
        },
        net: { amount: '100.00', currency: 'EUR' },
      },
    ],
  },
};
const draft = {
  purchase_order_id: orderId,
  purchase_order_number: null,
  sales_order_id: null,
  revision: 1,
  state: 'draft',
  supplier: { id: supplier.id, code: supplier.code, name: supplier.name },
  currency: 'EUR',
  total: eur('50.00'),
  expected_date: '2027-01-15',
  due_date: '2027-01-15',
  due_date_source: 'expected',
  overdue: false,
  lines: [
    {
      line_id: '00000000-0000-4000-8000-000000000723',
      name: 'Freight',
      quantity: ea('1'),
      unit_price: { ...eur('50'), per: ea('1') },
      net: eur('50.00'),
      lead_time_days: 0,
    },
  ],
  created_at: '2026-12-18T07:00:00Z',
  issued_at: null,
  confirmation: null,
  cancellation: null,
};

test('fixture: a purchase order for stock is drafted with an article and a text line', async ({
  page,
  baseURL,
}) => {
  const posts: Record<string, unknown>[] = [];
  let refuse = true;
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'procurement.purchase-order.read',
      'procurement.purchase-order.draft.write',
      'master-data.article.read',
      'master-data.partner.read',
      'sales.order.read',
    ],
    (route, url) => {
      const method = route.request().method();
      const orders = '/v1/procurement/order-purchase-orders';
      if (method === 'POST' && url.pathname === orders) {
        posts.push(route.request().postDataJSON() as Record<string, unknown>);
        if (refuse) {
          refuse = false;
          return route.fulfill({ status: 503 });
        }
        return route.fulfill({ status: 201, json: draft });
      }
      if (url.pathname === '/v1/articles:catalog')
        return route.fulfill({
          json: { items: [], next_after: null, truncated: false },
        });
      if (method !== 'GET') return undefined;
      if (url.pathname.startsWith('/v1/sales/order-directory'))
        return route.fulfill({
          json: { items: [salesOrder], next_after: null },
        });
      if (url.pathname === '/v1/partners')
        return route.fulfill({
          json: { items: [{ ...supplier, ...scope }], next_after: null },
        });
      if (url.pathname === `${orders}/${orderId}`)
        return route.fulfill({ json: draft });
      return undefined;
    },
  );
  await page
    .getByRole('link', { name: 'Purchase orders', exact: true })
    .first()
    .click();
  await page
    .getByRole('main')
    .getByRole('link', { name: 'New purchase order', exact: true })
    .click();
  const main = page.getByRole('main');
  const create = main.getByRole('button', { name: 'Create draft' });
  // The search fields for supplier and article count as well.
  await main.getByRole('button', { name: '3 fields still missing' }).click();
  await expect(
    main.getByRole('combobox', { name: 'Supplier name or code' }),
  ).toBeFocused();
  await create.click();
  await expect(main).toContainText('Choose a supplier and enter each line');
  expect(posts).toEqual([]);

  const chooseSupplier = async () => {
    await main
      .getByRole('combobox', { name: 'Supplier name or code' })
      .fill('Drive');
    await page.getByRole('option', { name: /SUP-DRIVES/ }).click();
  };
  await chooseSupplier();
  const first = main.getByRole('group', { name: 'Line 1' });
  // A typed article number counts without choosing a match.
  await first.getByRole('combobox', { name: 'Article no.' }).fill('sensor-50');
  await first.getByLabel('Quantity').fill('5');
  await expect(
    first.getByRole('combobox', { name: 'Article no.' }),
  ).toHaveValue('sensor-50');
  await main.getByRole('button', { name: 'Add line' }).click();
  const second = main.getByRole('group', { name: 'Line 2' });
  await second.getByLabel('Line kind').selectOption('text');
  await second.getByLabel('Description').fill('Freight');
  await second.getByLabel('Quantity').fill('1');
  await second.getByLabel('Unit price').fill('50,00');

  // The purchase can count towards the costs of an order.
  await main.getByRole('combobox', { name: 'For order' }).fill('7');
  await page.getByRole('option', { name: /SO-00000007/ }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  await create.click();
  await expect(create).toBeEnabled();
  await main.getByRole('button', { name: 'Create and next' }).click();
  await expect(
    main.getByRole('region', { name: 'Purchase orders for stock' }),
  ).toContainText('Synthetic Drive Works');
  // The lost answer is repeated with the same command.
  expect(posts[1]).toEqual(posts[0]);
  expect(posts[0]).toEqual({
    command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    supplier_id: supplier.id,
    for_sales_order_id: salesOrderId,
    lines: [
      { sku: 'SENSOR-50', quantity: ea('5') },
      {
        text: 'Freight',
        quantity: ea('1'),
        unit_price: { ...eur('50'), per: ea('1') },
      },
    ],
  });
  await expect(main.getByRole('group', { name: /^Line/ })).toHaveCount(1);

  await chooseSupplier();
  await first.getByLabel('Line kind').selectOption('text');
  await first.getByLabel('Description').fill('Freight');
  await first.getByLabel('Quantity').fill('1');
  await first.getByLabel('Unit price').fill('50');
  await create.click();
  // The draft opens, ready to be checked and issued.
  await expect(page).toHaveURL(new RegExp(orderId));
  expect(posts).toHaveLength(3);
});

test('fixture: cable is ordered in metres at a price per metre', async ({
  page,
  baseURL,
}) => {
  const cable = '00000000-0000-4000-8000-000000000724';
  const metres = (value: string) => ({ value, unit: 'M' });
  const saved = {
    ...draft,
    total: eur('3.00'),
    lines: [
      {
        line_id: draft.lines[0]!.line_id,
        sku: 'CABLE',
        product_revision: null,
        name: 'Cable',
        quantity: metres('2.5'),
        unit_price: { ...eur('1.2'), per: metres('1') },
        net: eur('3.00'),
        lead_time_days: 2,
      },
    ],
  };
  const posts: Record<string, unknown>[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'procurement.purchase-order.read',
      'procurement.purchase-order.draft.write',
      'master-data.article.read',
      'master-data.partner.read',
    ],
    (route, url) => {
      const orders = '/v1/procurement/order-purchase-orders';
      if (route.request().method() === 'POST' && url.pathname === orders) {
        posts.push(route.request().postDataJSON() as Record<string, unknown>);
        return route.fulfill({ status: 201, json: saved });
      }
      const answers: Record<string, unknown> = {
        '/v1/articles:catalog': {
          items: [],
          next_after: null,
          truncated: false,
        },
        '/v1/partners': {
          items: [{ ...supplier, ...scope }],
          next_after: null,
        },
        '/v1/articles:find-by-sku': { id: cable, sku: 'CABLE', name: 'Cable' },
        [`/v1/articles/${cable}/versions`]: {
          article_id: cable,
          current_version_id: null,
          stock: { unit: 'M', increment: '0.001' },
          items: [],
        },
        [`${orders}/${orderId}`]: saved,
      };
      const json = answers[url.pathname];
      return json ? route.fulfill({ json }) : undefined;
    },
  );
  await page
    .getByRole('link', { name: 'Purchase orders', exact: true })
    .first()
    .click();
  const main = page.getByRole('main');
  await main
    .getByRole('link', { name: 'New purchase order', exact: true })
    .click();
  await main
    .getByRole('combobox', { name: 'Supplier name or code' })
    .fill('Drive');
  await page.getByRole('option', { name: /SUP-DRIVES/ }).click();
  const line = main.getByRole('group', { name: 'Line 1' });
  await line.getByRole('combobox', { name: 'Article no.' }).fill('cable');
  await line.getByLabel('Unit price').fill('1.20');
  await expect(line).toContainText('/ M');
  await line.getByLabel('Quantity').fill('2.5');
  await main.getByRole('button', { name: 'Create draft' }).click();
  await expect(page).toHaveURL(new RegExp(orderId));
  expect(posts).toMatchObject([
    {
      lines: [
        {
          sku: 'CABLE',
          quantity: metres('2.5'),
          unit_price: { ...eur('1.2'), per: metres('1') },
        },
      ],
    },
  ]);
  await expect(main).toContainText('2.5 M');
  await expect(main).toContainText('EUR 1.20 / M');
});
