import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { twoLineOrder } from '../scripts/mock/two-line-order.mjs';
import {
  chooseScope,
  closeDrawer,
  openSidebar,
  openWorkspaceAccess,
  setWorkspaceLanguage,
  showPageTools,
} from './support/workspace-preferences';
import { openFixtureWorkspace, scope } from './support/fixture';
import { openWorkspaceSearch } from './support/workspace-search';

const product = {
  sku: 'NM-1000',
  revision: 'A',
  name: 'NovaMotion modular handling system with extended production workspace',
  price_eur: '2490.00',
};
const orders = [
  {
    name: 'Atlas Handling Technologies GmbH',
    status: 'draft',
    total: '2490.00',
  },
  {
    name: 'VectorDrive Components GmbH',
    status: 'confirmed',
    total: '4980.00',
  },
  {
    name: 'Northstar Precision Motion Systems GmbH',
    status: 'draft',
    total: '24900.00',
  },
].map(({ name, status, total }, index) => ({
  id: `00000000-0000-4000-8000-00000000010${index}`,
  customer: {
    id: `00000000-0000-4000-8000-00000000020${index}`,
    name,
    code: `CUS-${index}`,
    profile: { currency: 'EUR' },
  },
  status,
  revision: 1,
  currency: 'EUR',
  total,
  line: {
    id: `00000000-0000-4000-8000-00000000030${index}`,
    sku: product.sku,
    product_revision: product.revision,
    pieces: ['1', '2', '10'][index],
    unit_price: product.price_eur,
    unit: 'EA',
  },
}));

async function openSales(
  page: Page,
  baseURL: string | undefined,
  additionalPermissions: string[] = [],
) {
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read', ...additionalPermissions],
    (route, url) => {
      if (route.request().method() !== 'GET') return undefined;
      switch (url.pathname) {
        case '/v1/sales/order-directory/combined':
          return route.fulfill({
            json: {
              items: orders.map((order) => ({
                kind: 'legacy',
                late: false,
                order_number: null,
                order,
              })),
              next_after: null,
            },
          });
        case '/v1/partners':
          return route.fulfill({
            json: {
              items: orders.map((order) => order.customer),
              next_after: null,
            },
          });
        case '/v1/manufacturing/products':
          return route.fulfill({ json: [product] });
        default:
          return undefined;
      }
    },
  );
  // Phones open the module tree from the Menu drawer.
  const sales = page.getByRole('link', { name: 'Sales', exact: true });
  await openSidebar(page, sales);
  await sales.click();
  await closeDrawer(page);
  return unexpected;
}

for (const scenario of [
  {
    width: 390,
    locale: 'en',
    table: 'Saved orders',
    draftNumber: 'Draft order',
    draft: 'Draft',
    review: 'Review confirmation',
    confirm: 'Confirm order',
    amount: 'EUR 24,900.00',
  },
  {
    width: 1280,
    locale: 'de',
    table: 'Gespeicherte Aufträge',
    draftNumber: 'Auftragsentwurf',
    draft: 'Entwurf',
    review: 'Bestätigung prüfen',
    confirm: 'Auftrag bestätigen',
    amount: 'EUR 24.900,00',
  },
] as const) {
  test(`${scenario.width}px Sales list leads by keyboard to the exact draft review`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: scenario.width, height: 844 });
    const unexpected = await openSales(page, baseURL, [
      'sales.order.confirm',
      'inventory.reservation.read',
      'sales.order.draft.create',
      'master-data.partner.read',
      'manufacturing.plan.read',
    ]);
    await setWorkspaceLanguage(page, scenario.locale);
    const table = page.getByRole('table', { name: scenario.table });
    const draftRow = table.getByRole('row').filter({ hasText: 'Northstar' });
    await expect(draftRow).toContainText(scenario.amount);
    await expect(draftRow).toContainText(scenario.draft);
    await expect(page.locator('html')).toHaveJSProperty(
      'scrollWidth',
      scenario.width,
    );
    await draftRow.getByRole('link', { name: scenario.draftNumber }).focus();
    // The order file lies between the order and its actions.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const reviewAction = draftRow.getByRole('button', {
      name: scenario.review,
    });
    await expect(reviewAction).toBeFocused();
    await page.keyboard.press('Enter');
    const review = page.getByRole('region', { name: scenario.review });
    await expect(review).toContainText(
      `Northstar Precision Motion Systems GmbH · 10 ${scenario.locale === 'de' ? 'Stück' : 'EA'} × NM-1000 · ${scenario.amount}`,
    );
    await expect(
      review.getByRole('button', { name: scenario.confirm }),
    ).toBeEnabled();
    expect(unexpected).toEqual([]);
    const scan = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(scan.violations).toEqual([]);
  });
}

test('fixture: Sales directory keeps exact filters across pages and separates denied and empty', async ({
  page,
  baseURL,
}) => {
  const row = { kind: 'legacy', late: false };
  const first = { ...row, order_number: null, order: orders[0] };
  const second = { ...row, order_number: 'SO-00000001', order: orders[1] };
  let failure: number | undefined;
  const queries: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read', 'master-data.partner.read'],
    (route, url) => {
      if (
        url.pathname === '/v1/partners' &&
        url.searchParams.get('query') === 'Vector'
      ) {
        expect(url.searchParams.get('role')).toBe('customer');
        return route.fulfill({
          json: {
            items: [{ ...orders[1].customer, ...scope, roles: ['customer'] }],
            next_after: null,
          },
        });
      }
      if (url.pathname !== '/v1/sales/order-directory/combined')
        return undefined;
      queries.push(url.search);
      if (failure) return route.fulfill({ status: failure });
      if (url.searchParams.get('order_number') === second.order_number)
        return route.fulfill({ json: { items: [second], next_after: null } });
      if (url.searchParams.has('order_number'))
        return route.fulfill({ json: { items: [], next_after: null } });
      if (url.searchParams.has('customer_id')) {
        expect(url.searchParams.get('customer_id')).toBe(orders[1].customer.id);
        return route.fulfill({ json: { items: [second], next_after: null } });
      }
      if (url.searchParams.has('after'))
        return route.fulfill({ json: { items: [second], next_after: null } });
      return route.fulfill({
        json: { items: [first], next_after: orders[0].id },
      });
    },
  );
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Find sales orders SO-00000001');
  await goal.press('Enter');
  await expect(
    page.getByRole('link', { name: second.order_number }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: `Remove filter: Order number: ${second.order_number}`,
    }),
  ).toBeVisible();

  await searchOrdersBy(page, 'sku', 'NM-1000');
  await expect(page.getByText('Draft order')).toBeVisible();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(
    page.getByRole('link', { name: second.order_number }),
  ).toBeVisible();
  expect(queries.slice(-2)).toEqual([
    '?limit=25&sku=NM-1000',
    `?limit=25&sku=NM-1000&after=${orders[0].id}`,
  ]);
  // A single customer match is applied directly as the filter.
  await searchOrdersBy(page, 'customer', 'Vector');
  await expect(
    page.getByRole('button', {
      name: 'Remove filter: Customer: VectorDrive Components GmbH',
    }),
  ).toBeVisible();
  await expect
    .poll(() => queries.at(-1))
    .toBe(`?limit=25&customer_id=${orders[1].customer.id}`);
  await expect(
    page.getByRole('link', { name: second.order_number }),
  ).toBeVisible();

  const search = () => searchOrdersBy(page, 'order_number', 'SO-99999999');
  await search();
  await expect(
    page.getByText('No orders match this reference', { exact: false }),
  ).toBeVisible();
  failure = 403;
  await search();
  await expect(
    page.getByText('You may not see sales orders', { exact: false }),
  ).toBeVisible();
  expect(unexpected).toEqual([]);
});

// Sales list filters live in the central search: choose the field, then
// search the open page with the typed text.
async function searchOrdersBy(
  page: Page,
  field: 'order_number' | 'customer_code' | 'sku' | 'customer',
  text: string,
) {
  const goal = await openWorkspaceSearch(page);
  await page.locator('#sales-search-field').selectOption(field);
  await goal.fill(text);
  await goal.press('Enter');
}

const ordersPath = '/sales/orders';
const salesApiPath = `/v1${ordersPath}`;
const bookmark = (id: string) =>
  `${ordersPath}/${id}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`;

test('fixture: combined Sales rows keep their filter and owner page through Back', async ({
  page,
  baseURL,
}) => {
  const endpoint = '/v1/sales/order-directory/combined';
  const legacy = {
    kind: 'legacy',
    late: false,
    order_number: 'SO-00000001',
    order: orders[1],
  };
  const second = {
    kind: 'legacy',
    late: false,
    order_number: twoLineOrder.order_number,
    order: twoLineOrder,
  };
  const cursor = `${legacy.order.id}:legacy`;
  const respondWith = (
    route: Route,
    items: unknown[],
    next_after: string | null = null,
  ) => route.fulfill({ json: { items, next_after } });
  let exactFailure: 'ambiguous' | 'unavailable' | undefined;
  const reads: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read'],
    (route, url) => {
      if (url.pathname === `${salesApiPath}/by-number/${second.order_number}`)
        return route.fulfill({ json: second.order });
      if (url.pathname !== endpoint) return;
      reads.push(url.search);
      if (url.searchParams.has('order_number')) {
        expect(url.searchParams.has('after')).toBe(false);
        if (exactFailure === 'ambiguous')
          return route.fulfill({
            status: 409,
            json: { code: 'ambiguous_order_number' },
          });
        if (exactFailure === 'unavailable')
          return route.fulfill({ status: 503 });
        expect(url.searchParams.get('order_number')).toBe(second.order_number);
        return respondWith(route, [second]);
      }
      if (url.searchParams.has('after')) {
        expect(url.searchParams.get('after')).toBe(cursor);
        expect(url.searchParams.get('sku')).toBe('NM-1000');
        return respondWith(route, [second]);
      }
      return respondWith(route, [legacy], cursor);
    },
  );
  await page.getByRole('link', { name: 'Sales', exact: true }).click();
  const legacyLink = page.getByRole('link', {
    name: legacy.order_number,
    exact: true,
  });
  await expect(legacyLink).toHaveAttribute(
    'href',
    `${bookmark(legacy.order_number)}&kind=legacy`,
  );
  await searchOrdersBy(page, 'sku', 'NM-1000');
  await expect(legacyLink).toBeVisible();
  await page.getByRole('button', { name: 'Next page' }).click();
  const secondLink = page.getByRole('link', {
    name: second.order_number,
    exact: true,
  });
  await expect(secondLink).toHaveAttribute(
    'href',
    `${bookmark(second.order_number)}&kind=legacy`,
  );
  const results = page.getByRole('table', { name: 'Saved orders' });
  await expect(results).toContainText('NM-1000 A · 10 EA + NM-2000 A · 3 EA');
  await secondLink.press('Enter');
  await expect(
    page.getByRole('heading', { name: second.order_number }),
  ).toBeVisible();
  await page.goBack();
  await expect(secondLink).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Remove filter: Article no.: NM-1000' }),
  ).toBeVisible();
  const pageQuery = new URLSearchParams({
    limit: '25',
    sku: 'NM-1000',
    after: cursor,
  });
  expect(reads.slice(-2)).toEqual([`?${pageQuery}`, `?${pageQuery}`]);

  const findSecond = () =>
    searchOrdersBy(page, 'order_number', second.order_number);
  await findSecond();
  await expect(
    page.getByRole('button', {
      name: `Remove filter: Order number: ${second.order_number}`,
    }),
  ).toBeVisible();
  await expect(secondLink).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  exactFailure = 'ambiguous';
  await findSecond();
  await expect(
    page.getByText('More than one order has this number', { exact: false }),
  ).toBeVisible();
  await expect(secondLink).toHaveCount(0);
  exactFailure = 'unavailable';
  await findSecond();
  const retry = page.getByRole('button', { name: 'Retry order list' });
  await expect(retry).toBeVisible();
  exactFailure = undefined;
  await retry.click();
  await expect(secondLink).toBeVisible();
  expect(unexpected).toEqual([]);
});

test('fixture: a saved result opens the exact live status through history and sign-in return', async ({
  page,
  baseURL,
}) => {
  let saved: Record<string, unknown> | undefined;
  const writes: string[] = [];
  const bodies: unknown[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'sales.order.read',
      'sales.order.draft.create',
      'master-data.partner.read',
      'master-data.article.read',
      'manufacturing.plan.read',
    ],
    (route, url) => {
      if (
        url.pathname === salesApiPath &&
        route.request().method() === 'POST'
      ) {
        const body = route.request().postDataJSON();
        writes.push(body.id);
        bodies.push(body);
        // Sales since core#648 answers with exact values on the line.
        const { line, total, ...rest } = orders[0];
        saved = {
          ...rest,
          id: body.id,
          line: {
            id: line.id,
            sku: line.sku,
            product_revision: line.product_revision,
            quantity: { value: line.pieces, unit: 'EA' },
            unit_price: {
              amount: '2490',
              currency: 'EUR',
              per: { value: '1', unit: 'EA' },
            },
            net: { amount: total, currency: 'EUR' },
          },
          total: { amount: total, currency: 'EUR' },
        };
        return route.fulfill({ status: 201, json: saved });
      }
      if (url.pathname === '/v1/articles:catalog')
        return route.fulfill({
          json: { items: [], next_after: null, truncated: false },
        });
      if (route.request().method() !== 'GET') return undefined;
      if (url.pathname === salesApiPath)
        return route.fulfill({
          json: { items: saved ? [saved] : [], next_after: null },
        });
      if (url.pathname === '/v1/partners')
        return route.fulfill({
          json: {
            items: [{ ...orders[0].customer, ...scope, roles: ['customer'] }],
            next_after: null,
          },
        });
      if (url.pathname === '/v1/manufacturing/products')
        return route.fulfill({ json: [product] });
      if (saved && url.pathname === `${salesApiPath}/${saved.id}`)
        return route.fulfill({ json: saved });
      return undefined;
    },
  );
  await page.getByRole('link', { name: 'Sales', exact: true }).click();
  await page.getByRole('link', { name: 'New order' }).click();
  await page
    .getByRole('combobox', { name: 'Customer name or code' })
    .fill('CUS-0');
  await page.getByRole('option', { name: /CUS-0/ }).click();
  await page.getByRole('combobox', { name: /Article/ }).fill(product.sku);
  await page.getByRole('option', { name: product.sku }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  const link = page.getByRole('link', { name: 'Open saved order' });
  await expect(link).toBeVisible();
  expect(bodies).toEqual([
    {
      id: writes[0],
      offer: {
        customer_id: orders[0].customer.id,
        lines: [
          {
            sku: product.sku,
            product_revision: product.revision,
            quantity: { value: '1', unit: 'EA' },
          },
        ],
      },
    },
  ]);
  const target = bookmark(writes[0]);
  await expect(link).toHaveAttribute('href', target);
  await link.press('Enter');
  const main = page.getByRole('main');
  await expect(page).toHaveURL(target);
  const navigator = main.getByRole('navigation', {
    name: 'Sales order navigation',
  });
  await expect(
    page
      .getByRole('navigation', { name: 'Breadcrumbs' })
      .getByRole('link', { name: 'Orders', exact: true }),
  ).toHaveAttribute('href', ordersPath);
  await expect(navigator.locator('[aria-current="step"]')).toHaveText(
    /Order\s*·\s*in progress/,
  );
  // Sales reports no quotation, reservation or shipment for this draft;
  // its parent list is linked from the breadcrumb bar.
  await expect(navigator.getByRole('link')).toHaveCount(0);
  await expect(
    main.getByRole('heading', { name: 'Status: Draft' }),
  ).toBeVisible();
  // The order is named by its number; the technical ID stays in the link.
  await expect(main).not.toContainText('Technical order ID');
  await expect(main).not.toContainText(writes[0]);
  await expect(main).toContainText('EUR 2,490.00');
  await expect(
    main.getByRole('button', { name: /Confirm order|Save draft/ }),
  ).toHaveCount(0);

  await page.setViewportSize({ width: 320, height: 900 });
  await setWorkspaceLanguage(page, 'de');
  await expect(
    main.getByRole('heading', { name: 'Status: Entwurf' }),
  ).toBeVisible();
  await expect(main).toContainText('EUR 2.490,00');
  const help = page.getByRole('button', { name: 'Hilfe zum Bereich' });
  await showPageTools(page);
  await help.press('Enter');
  await expect(
    page.getByRole('heading', {
      name: 'Hilfe zu gespeicherten Kundenaufträgen',
    }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320);
  expect(
    (await new AxeBuilder({ page }).exclude('.cdk-overlay-container').analyze())
      .violations,
  ).toEqual([]);
  await setWorkspaceLanguage(page, 'en');

  await page.goBack();
  await expect(page).toHaveURL(ordersPath);
  // Only the owner response changes; the same bookmark now reads confirmed.
  saved = { ...orders[0], id: writes[0], status: 'confirmed', revision: 2 };
  await page.goForward();
  await expect(page).toHaveURL(target);
  await expect(
    main.getByRole('heading', { name: 'Status: Confirmed' }),
  ).toBeVisible();
  await page.reload();
  await expect(main).toContainText('Sign in through Workspace access');
  await expect(main).not.toContainText(writes[0]);
  await openWorkspaceAccess(page, { keyboard: true, returning: true });
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe(target);
  await page.getByLabel('Demo token').fill('synthetic-walkthrough');
  await page
    .getByRole('button', { name: 'Use for this session' })
    .press('Enter');
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .press('Enter');
  await expect(page).toHaveURL(target);
  await expect(
    main.getByRole('heading', { name: 'Status: Confirmed' }),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(unexpected).toEqual([]);
});

test('fixture: scoped order reads reject invalid identity, distinguish failures and cancel obsolete work', async ({
  page,
  baseURL,
}) => {
  const id = orders[0].id;
  const target = bookmark(id);
  const endpoint = '/v1/sales/order-directory';
  const detailQuery = `?limit=25&order_id=${id}`;
  const pageFor = (order: unknown) => ({
    items: [{ order_number: null, order }],
    next_after: null,
  });
  const otherOrg = orders[1].id;
  const withoutRead = orders[2].id;
  const reads: string[] = [];
  let respond = (route: Route) => route.fulfill({ json: pageFor(orders[0]) });
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read'],
    (route, url) => {
      if (url.pathname !== endpoint || route.request().method() !== 'GET')
        return undefined;
      reads.push(url.search);
      expect(url.search).toBe(detailQuery);
      return respond(route);
    },
    [
      {
        ...scope,
        organization_id: otherOrg,
        permissions: ['sales.order.read'],
      },
      { ...scope, organization_id: withoutRead, permissions: [] },
    ],
  );
  const main = page.getByRole('main');
  async function navigate(path: string) {
    await page.evaluate((target) => {
      history.pushState(null, '', target);
      dispatchEvent(new PopStateEvent('popstate'));
    }, path);
    await expect(
      main.getByRole('heading', { name: 'Saved customer order' }),
    ).toBeVisible();
  }
  for (const invalid of [
    target.replace(scope.tenant_id, otherOrg),
    target.replace(scope.organization_id, withoutRead),
    target.replace(id, 'not-an-order'),
    `${target}&tenant=${scope.tenant_id}`,
    `${target}&extra=1`,
    `${ordersPath}/${id}`,
  ]) {
    await navigate(invalid);
    await expect(main).toContainText(
      'where you have permission to open this record',
    );
  }
  expect(reads).toEqual([]);

  await chooseScope(page, '1');
  await navigate(target);
  await expect(main).toContainText(
    'Select the company and organization from the link',
  );
  expect(reads).toEqual([]);
  for (const [status, message] of [
    [403, 'You may not see sales orders in this company.'],
    [200, 'No matching order was found'],
    [503, 'The order could not be loaded'],
  ] as const) {
    respond = (route) =>
      status === 200
        ? route.fulfill({ json: { items: [], next_after: null } })
        : route.fulfill({ status });
    await chooseScope(page, '0');
    await expect(main).toContainText(message);
    await expect(main).not.toContainText(orders[0].customer.name);
    if (status !== 503) await chooseScope(page, '1');
  }
  const retry = main.getByRole('button', { name: 'Read order again' });
  const detailUrl = `**${endpoint}${detailQuery}`;
  for (const order of [orders[1], { ...orders[0], status: 'unknown' }]) {
    respond = (route) => route.fulfill({ json: pageFor(order) });
    const response = page.waitForResponse(detailUrl);
    await retry.press('Enter');
    expect((await response).status()).toBe(200);
    await expect(retry).toBeVisible();
    await expect(main.getByRole('heading', { name: /Status:/ })).toHaveCount(0);
  }
  respond = (route) =>
    route.fulfill({
      json: pageFor({ ...orders[0], status: 'confirmed', revision: 2 }),
    });
  await retry.press('Enter');
  await expect(main).toContainText(orders[0].customer.name);
  await expect(
    main.getByRole('heading', { name: 'Legacy order · no order number' }),
  ).toBeVisible();
  await chooseScope(page, '1');
  await expect(main).not.toContainText(orders[0].customer.name);

  let release = () => {};
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  respond = async (route) => {
    await delayed;
    await route.fulfill({ json: pageFor(orders[0]) });
  };
  const requested = page.waitForRequest(detailUrl);
  const aborted = page.waitForEvent('requestfailed', {
    predicate: (request) => new URL(request.url()).pathname === endpoint,
  });
  try {
    await chooseScope(page, '0');
    await requested;
    await chooseScope(page, '1');
    await aborted;
    await expect(main).toContainText(
      'Select the company and organization from the link',
    );
    await expect(main).not.toContainText(orders[0].customer.name);
  } finally {
    release();
  }
  expect(reads).toHaveLength(7);
  expect(unexpected).toEqual([]);
});
