import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  closeWorkspaceSearch,
  openWorkspaceSearch,
  workspaceSearchDialog,
} from './support/workspace-search';
import { connectStockReader } from './support/stock-threshold-signin';
import {
  choosePreference,
  selectCompanyScope,
  setWorkspaceLanguage,
} from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherOrganization = '8af68084-19d6-4e31-8203-f9f4708b9bee';
const orderId = '00000002-0000-4000-8000-000000000001';
const supplierId = '00000004-0000-4000-8000-000000000001';
const number = 'PO-00000001';
const salesOrder = '00000006-0000-4000-8000-000000000001';
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const ea = (value: string) => ({ value, unit: 'EA' });
const order = {
  purchase_order_id: orderId,
  purchase_order_number: number,
  sales_order_id: salesOrder,
  revision: 2,
  state: 'partly_received',
  supplier: { id: supplierId, code: 'FIX-SUP', name: 'Historic Supplier' },
  currency: 'EUR',
  total: eur('12.00'),
  expected_date: '2026-03-28',
  due_date: '2026-03-28',
  due_date_source: 'expected',
  overdue: false,
  lines: [
    {
      line_id: '00000003-0000-4000-8000-000000000001',
      sku: 'FIX-A',
      product_revision: 'A',
      name: 'Fixture plate',
      quantity: ea('4'),
      unit_price: { ...eur('2.00'), per: ea('1') },
      net: eur('8.00'),
      lead_time_days: 7,
      received: ea('1'),
    },
    {
      line_id: '00000003-0000-4000-8000-000000000002',
      sku: 'FIX-B',
      product_revision: null,
      name: 'Fixture bolt',
      quantity: ea('2'),
      unit_price: { ...eur('2.00'), per: ea('1') },
      net: eur('4.00'),
      lead_time_days: 7,
      received: ea('0'),
    },
  ],
  created_at: '2026-03-20T09:00:00Z',
  issued_at: '2026-03-20T09:46:40Z',
  issued_by: '2fe61841-322a-452b-8663-88c08a69ce61',
  issued_by_name: 'Alex Meyer',
  cancellation: null,
};

const draft = {
  ...order,
  purchase_order_id: '00000002-0000-4000-8000-000000000002',
  purchase_order_number: null,
  state: 'draft',
  lines: order.lines.map((line) => ({ ...line, received: ea('0') })),
  issued_at: null,
  issued_by: null,
  issued_by_name: null,
};

async function signIn(page: Page, grants: string[]) {
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: '2fe61841-322a-452b-8663-88c08a69ce61',
        grants: [organization, otherOrganization].map((organization_id) => ({
          tenant_id: tenant,
          organization_id,
          permissions: grants,
        })),
      },
    }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('synthetic-directory-demo');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await selectCompanyScope(page, tenant, organization);
}

test('Today opens the matching owner filter, keeps favorites in scope and distinguishes missing evidence from zero', async ({
  page,
}) => {
  const permission = 'procurement.purchase-order.read';
  const restricted = '717b620a-dd7a-4a05-aa8d-22d4cfda59f4';
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: '2fe61841-322a-452b-8663-88c08a69ce61',
        display_name: 'Alex Meyer',
        grants: [organization, otherOrganization, restricted].map(
          (organization_id) => ({
            tenant_id: tenant,
            organization_id,
            permissions:
              organization_id === restricted
                ? ['master-data.article.read']
                : [permission],
          }),
        ),
      },
    }),
  );
  const attention = (overdue: number, unconfirmed: number) => ({
    items: [
      {
        key: 'overdue_purchase_orders',
        count: overdue,
        filter: { overdue: true },
      },
      {
        key: 'unconfirmed_purchase_orders',
        count: unconfirmed,
        filter: { unconfirmed: true },
      },
    ],
  });
  const scopes: string[] = [];
  let response = 200;
  await page.route('**/v1/workspace/attention-today', (route) => {
    const request = route.request();
    expect(request.method()).toBe('GET');
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    const scope = request.headers()['x-nabs-organization'];
    scopes.push(scope);
    return route.fulfill({
      status: response,
      json: scope === organization ? attention(0, 2) : attention(0, 0),
    });
  });
  const requests: URLSearchParams[] = [];
  await page.route('**/v1/procurement/order-purchase-orders?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(params);
    return route.fulfill({
      json: {
        items: params.has('unconfirmed') ? [] : [order],
        next_cursor: null,
      },
    });
  });
  await page.route(
    `**/v1/procurement/order-purchase-orders/by-number/${number}`,
    (route) => route.fulfill({ json: order }),
  );
  await connectStockReader(page, 'synthetic-today', {
    workspaceAttention: true,
  });
  await selectCompanyScope(page, tenant, organization);
  const home = page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Workspace', exact: true });
  await home.click();
  const main = page.getByRole('main');
  const today = main.getByRole('region', { name: 'At a glance' });
  await expect(
    main.getByRole('heading', {
      name: /^Good (morning|afternoon|evening), Alex$/,
    }),
  ).toBeVisible();
  await expect(today.getByRole('link')).toHaveCount(1);
  const link = today.getByRole('link', {
    name: /2 Purchase orders awaiting supplier confirmation/,
  });
  await expect(link).toHaveAttribute(
    'href',
    `/purchase-orders?tenant=${tenant}&organization=${organization}&view=unconfirmed`,
  );
  const readsOnHome = scopes.length;
  const search = await openWorkspaceSearch(page);
  const dialog = workspaceSearchDialog(page);
  const options = dialog.getByRole('listbox').getByRole('option');
  await expect(options).toHaveCount(1);
  await expect(options).toHaveAccessibleName(
    '2 Purchase orders awaiting supplier confirmation',
  );
  await search.press('ArrowDown');
  await expect(options).toHaveAttribute('aria-selected', 'true');
  expect(scopes).toHaveLength(readsOnHome);
  await search.press('Enter');
  await expect(page).toHaveURL(
    `/purchase-orders?tenant=${tenant}&organization=${organization}&view=unconfirmed`,
  );
  await expect(
    main.getByText('No open purchase orders are awaiting confirmation.'),
  ).toBeVisible();
  expect(requests.map((params) => Object.fromEntries(params))).toEqual([
    { limit: '50', unconfirmed: 'true' },
  ]);
  await main
    .getByRole('button', {
      name: /Remove filter: Awaiting supplier confirmation/,
    })
    .click();
  await expect(page).not.toHaveURL(/view=/);
  await main.getByRole('link', { name: number }).click();
  await expect(main.getByRole('heading', { name: number })).toBeVisible();
  await home.click();
  const recent = main.getByRole('region', { name: 'Recently opened' });
  await expect(recent).toBeVisible();
  await openWorkspaceSearch(page);
  await expect(
    dialog.getByRole('group', { name: 'Recently opened' }),
  ).toContainText(number);
  await closeWorkspaceSearch(page);
  await recent.getByRole('button', { name: /Add to favorites/ }).press('Enter');
  const favorites = main.getByRole('region', { name: 'Favorites' });
  await expect(favorites.getByRole('link')).toHaveAttribute(
    'href',
    `/purchase-orders/${number}?tenant=${tenant}&organization=${organization}`,
  );
  await expect(recent).toHaveCount(0);
  await openWorkspaceSearch(page);
  await expect(dialog.getByRole('group', { name: 'Favorites' })).toContainText(
    number,
  );
  await expect(options.filter({ hasText: number })).toHaveCount(1);
  await options.filter({ hasText: number }).click();
  await expect(main.getByRole('heading', { name: number })).toBeVisible();
  await openWorkspaceSearch(page);
  await expect(options.filter({ hasText: number })).toHaveCount(0);
  await closeWorkspaceSearch(page);
  await home.click();
  await expect(favorites).toBeVisible();
  await link.press('Enter');
  await expect(
    main.getByText('No open purchase orders are awaiting confirmation.'),
  ).toBeVisible();
  const readsOnList = scopes.length;
  await openWorkspaceSearch(page);
  await expect(options).toHaveCount(1);
  await expect(options).toContainText(number);
  expect(scopes).toHaveLength(readsOnList);
  await closeWorkspaceSearch(page);
  await home.click();
  await expect(favorites).toBeVisible();
  await selectCompanyScope(page, tenant, otherOrganization);
  await expect.poll(() => scopes.at(-1)).toBe(otherOrganization);
  await expect(today).toContainText('Nothing needs your attention right now.');
  await expect(today.getByRole('link')).toHaveCount(0);
  await expect(main).not.toContainText(number);
  await openWorkspaceSearch(page);
  await expect(options).toHaveCount(0);
  await closeWorkspaceSearch(page);
  response = 503;
  await selectCompanyScope(page, tenant, organization);
  await expect(today).toContainText('Some counts could not be loaded.');
  await expect(main).not.toContainText(number);
  response = 403;
  await today.getByRole('button', { name: 'Try again' }).click();
  // A denied count is not zero: Today says nothing rather than "nothing".
  await expect(today).toHaveCount(0);
  await openWorkspaceSearch(page);
  await expect(options).toHaveCount(0);
  await closeWorkspaceSearch(page);
  await selectCompanyScope(page, tenant, restricted);
  await expect(today).toHaveCount(0);
  expect(scopes).not.toContain(restricted);
});

test('Purchase directory filters by article and supplier, opens an order by number and keeps narrow layouts usable', async ({
  page,
}) => {
  const reads: Record<string, string>[] = [];
  await page.route('**/v1/procurement/order-purchase-orders?*', (route) => {
    expect(route.request().method()).toBe('GET');
    expect(route.request().headers()['x-nabs-organization']).toBe(organization);
    const query = Object.fromEntries(
      new URL(route.request().url()).searchParams,
    );
    reads.push(query);
    const match = !query['sku'] || query['sku'] === 'FIX-A';
    return route.fulfill({
      json: { items: match ? [order, draft] : [], next_cursor: null },
    });
  });
  await page.route(
    `**/v1/procurement/order-purchase-orders/by-number/${number}`,
    (route) => route.fulfill({ json: order }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, [
    'procurement.purchase-order.read',
    'master-data.partner.read',
    'sales.order.read',
  ]);
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Purchase orders' })
    .press('Enter');
  await expect(page.getByRole('link', { name: number })).toBeVisible();
  // A draft has no number yet and opens by its ID.
  await expect(
    page.getByRole('link', { name: 'Draft', exact: true }),
  ).toHaveAttribute(
    'href',
    `/purchase-orders/${draft.purchase_order_id}?tenant=${tenant}&organization=${organization}`,
  );
  // An article number filters the list; the search stays out of the link.
  const goal = await openWorkspaceSearch(page);
  await goal.fill('fix-b');
  await goal.press('Enter');
  await expect.poll(() => reads.at(-1)).toEqual({ limit: '50', sku: 'FIX-B' });
  await expect(page.getByRole('link', { name: number })).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]q=/);
  await page
    .getByRole('list', { name: 'Active filters' })
    .getByRole('button', { name: 'Remove filter: FIX-B' })
    .click();
  await expect(page.getByRole('link', { name: number })).toBeVisible();
  // A supplier chosen by name lists the orders to it, until the chip is removed.
  await page.route('**/v1/partners?**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('role')).toBe('supplier');
    return route.fulfill({
      json: {
        items: [
          {
            id: supplierId,
            code: 'FIX-SUP',
            name: 'Historic Supplier',
            roles: ['supplier'],
            tenant_id: tenant,
            organization_id: organization,
          },
        ],
        next_after: null,
      },
    });
  });
  const supplierField = page.getByRole('combobox', { name: 'Supplier' });
  await supplierField.fill('Histo');
  await page.getByRole('option', { name: /Historic Supplier/ }).click();
  await expect
    .poll(() => reads.at(-1))
    .toEqual({ limit: '50', supplier_id: supplierId });
  await expect(supplierField).toHaveCount(0);
  await page
    .getByRole('list', { name: 'Active filters' })
    .getByRole('button', {
      name: 'Remove filter: Historic Supplier · FIX-SUP',
    })
    .click();
  await expect.poll(() => reads.at(-1)).toEqual({ limit: '50' });
  await expect(supplierField).toHaveValue('');
  await expect(page.getByRole('link', { name: number })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('link', { name: number }).press('Enter');
  await expect(page.getByRole('heading', { name: number })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Historic Supplier');
  await expect(
    page.getByRole('link', { name: 'Open Sales order' }).first(),
  ).toHaveAttribute(
    'href',
    `/sales/orders/${salesOrder}?tenant=${tenant}&organization=${organization}`,
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await setWorkspaceLanguage(page, 'de');
  await choosePreference(page, /^Farbschema/, 'Dunkles Design');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('Purchase directory distinguishes missing, denied, unavailable and stale context', async ({
  page,
}) => {
  let response = 503;
  const scopes: string[] = [];
  await page.route(
    '**/v1/procurement/order-purchase-orders/by-number/*',
    (route) => {
      const scope = route.request().headers()['x-nabs-organization'];
      scopes.push(scope);
      return response === 200 &&
        scope === organization &&
        route.request().url().endsWith(`/${number}`)
        ? route.fulfill({ json: order })
        : route.fulfill({ status: response === 200 ? 404 : response });
    },
  );
  await signIn(page, ['procurement.purchase-order.read']);
  const open = async (reference: string) => {
    const goal = await openWorkspaceSearch(page);
    await goal.fill(reference);
    await goal.press('Enter');
    await expect(page).toHaveURL(
      `/purchase-orders/${reference}?tenant=${tenant}&organization=${organization}`,
    );
  };
  await open(number);
  await expect(
    page.getByText('The purchase order directory is unavailable.'),
  ).toBeVisible();
  response = 200;
  await page.getByRole('button', { name: 'Retry purchase order read' }).click();
  await expect(page.getByRole('heading', { name: number })).toBeVisible();
  await expect(page.getByText('Historic Supplier').first()).toBeVisible();
  await selectCompanyScope(page, tenant, otherOrganization);
  await expect(page.getByText('Historic Supplier')).toHaveCount(0);
  await expect(
    page.getByText('belongs to another company').first(),
  ).toBeVisible();
  await selectCompanyScope(page, tenant, organization);
  await open('PO-00000009');
  await expect(
    page.getByText(
      'No issued purchase order with this number was found in this company.',
    ),
  ).toBeVisible();
  response = 403;
  await open(number);
  await expect(
    page.getByText('Purchase order access was denied or your session expired.'),
  ).toBeVisible();
  expect(scopes).not.toContain(otherOrganization);
});
