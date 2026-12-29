import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openCatalogArticle } from './support/article-navigation';
import { openFixtureWorkspace } from './support/fixture';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const article = {
  id: id(1),
  sku: 'REF-PLATE',
  name: 'Steel plate',
  revision: 1,
};
const plates = { id: id(50), code: 'REF-PLATES', name: 'Reference plates' };
const steel = { id: id(51), code: 'REF-STEEL', name: 'Reference steel' };
const price = (amount: string) => ({
  amount,
  currency: 'EUR',
  per: { value: '1', unit: 'EA' },
});
const bought = (
  n: number,
  date: string,
  amount: string,
  supplier: typeof plates,
  label: string,
) => ({
  issued_at: `${date}T09:00:00Z`,
  purchase_order_id: id(100 + n),
  purchase_order_number: `PO-0000000${n}`,
  supplier,
  unit_price: price(amount),
  article_version: { article_id: article.id, version_id: id(200 + n), label },
});
const first = bought(1, '2026-07-06', '5', plates, 'v1.0');
const second = bought(2, '2026-10-02', '5.25', steel, 'v1.1');
const latest = bought(3, '2026-12-14', '4.4', plates, 'v2.0');
const history = (over: object = {}) => ({
  sku: article.sku,
  period: '6m',
  from: '2026-06-22',
  today: '2026-12-22',
  current: latest,
  trend: {
    level: 'low',
    deviation_percent: '-12',
    low: price('4.4'),
    median: price('5'),
    high: price('5.25'),
  },
  points: [first, second, latest],
  periods: ['3m', '6m', '1y'],
  suppliers: [plates, steel],
  other_currencies: [],
  truncated: false,
  ...over,
});
const pieces = (value: string) => ({ value, unit: 'EA' });
const lastOrder = {
  purchase_order_id: id(103),
  purchase_order_number: 'PO-00000003',
  sales_order_id: null,
  revision: 2,
  state: 'received',
  supplier: plates,
  currency: 'EUR',
  total: { amount: '8.80', currency: 'EUR' },
  expected_date: '2026-12-20',
  due_date: '2026-12-20',
  due_date_source: 'expected',
  overdue: false,
  lines: [
    {
      line_id: id(104),
      sku: article.sku,
      product_revision: null,
      name: article.name,
      quantity: pieces('2'),
      received: pieces('2'),
      unit_price: price('4.4'),
      net: { amount: '8.80', currency: 'EUR' },
      lead_time_days: 5,
    },
  ],
  created_at: '2026-12-14T08:00:00Z',
  issued_at: '2026-12-14T09:00:00Z',
  cancellation: null,
};
const grants = [
  'master-data.article.read',
  'procurement.purchase-order.read',
  'master-data.purchase-price.read',
];

async function openArticle(
  page: Page,
  baseURL: string | undefined,
  answer: (query: URLSearchParams) => object | number,
  permissions = grants,
) {
  const asked: string[] = [];
  await openFixtureWorkspace(page, baseURL, permissions, (route, url) => {
    if (url.pathname === `/v1/articles/${article.id}`)
      return route.fulfill({ json: article });
    if (url.pathname === '/v1/procurement/delivery-times')
      return route.fulfill({
        json: {
          sku: article.sku,
          usual_days: 12,
          shortest_days: 9,
          longest_days: 16,
          deliveries: [],
        },
      });
    if (url.pathname === '/v1/procurement/order-purchase-orders')
      return route.fulfill({
        json: { items: [lastOrder], next_cursor: null },
      });
    if (url.pathname === '/v1/procurement/price-history') {
      asked.push(url.search.slice(1));
      const result = answer(url.searchParams);
      return route.fulfill(
        typeof result === 'number' ? { status: result } : { json: result },
      );
    }
    return route.fulfill({ status: 404 });
  });
  await openCatalogArticle(page, article);
  await expect(page.getByRole('heading', { name: article.name })).toBeVisible();
  return asked;
}

test('fixture: the key figures show whether the purchase price is good', async ({
  page,
  baseURL,
}) => {
  const asked = await openArticle(page, baseURL, (query) =>
    query.get('supplier_id') === steel.id
      ? history({
          current: second,
          trend: null,
          points: [second],
          periods: [],
        })
      : history({ period: query.get('period') }),
  );
  // Nothing is read before someone asks for the figures.
  const open = page.getByRole('button', { name: 'Key figures' });
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  expect(asked).toEqual([]);
  await open.click();
  const panel = page.getByRole('dialog', { name: 'Key figures' });
  await expect(panel.getByTestId('current-price')).toHaveText('EUR 4.40');
  await expect(panel).toContainText('Last bought from Reference plates');
  await expect(panel).toContainText('12% below the usual price of EUR 5.00');
  expect(asked).toEqual([`sku=${article.sku}&period=6m`]);

  // A new main version is marked, a small change is not.
  await expect(panel.locator('.version')).toHaveText(['v2.0']);

  // The chart tells about the purchase next to the pointer.
  const point = panel.getByTestId('price-point');
  await expect(point.getByRole('link')).toHaveText('PO-00000003');
  const plot = panel.getByRole('img', { name: /^Unit price from/ });
  await plot.click({ position: { x: 5, y: 40 } });
  await expect(point).toContainText('EUR 5.00');
  await expect(point.getByRole('link')).toHaveAttribute(
    'href',
    new RegExp(`/purchase-orders/${id(101)}\\?`),
  );
  await panel.getByRole('button', { name: /^All purchases/ }).click();
  await expect(panel.getByRole('row')).toHaveCount(4);
  const results = await new AxeBuilder({ page })
    .include('#context-panel')
    .analyze();
  expect(results.violations).toEqual([]);

  // Only periods with a trend are offered.
  const periods = panel.getByRole('group', { name: 'Period' });
  await expect(periods.getByRole('button')).toHaveText(['3M', '6M', '1Y']);
  await periods.getByRole('button', { name: '3 months' }).click();
  await expect.poll(() => asked.at(-1)).toContain('period=3m');

  await panel.getByLabel('Supplier').selectOption(steel.id);
  await expect(panel).toContainText(
    'Not enough purchases yet for a price trend.',
  );
  await expect(panel.getByTestId('current-price')).toHaveText('EUR 5.25');
  expect(asked.at(-1)).toContain(`supplier_id=${steel.id}`);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // The last price on the page opens the same figures.
  await page.getByRole('button', { name: 'EUR 4.40' }).click();
  await expect(panel.getByTestId('current-price')).toBeVisible();
});

test('fixture: a rarely bought article opens with the period that has a trend', async ({
  page,
  baseURL,
}) => {
  const periods = ['1y'];
  const asked = await openArticle(page, baseURL, (query) =>
    query.get('period') === '1y'
      ? history({ period: '1y', from: '2025-12-22', periods })
      : history({ trend: null, points: [], periods }),
  );
  await page.getByRole('button', { name: 'Key figures' }).click();
  await expect(page.getByText('12% below the usual price')).toBeVisible();
  expect(asked.at(-1)).toContain('period=1y');
});

test('fixture: a failed read can be repeated', async ({ page, baseURL }) => {
  let fails = true;
  await openArticle(page, baseURL, () => (fails ? 503 : history()));
  await page.getByRole('button', { name: 'Key figures' }).click();
  const panel = page.getByRole('dialog', { name: 'Key figures' });
  await expect(panel.getByRole('alert')).toBeVisible();
  fails = false;
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(panel.getByTestId('current-price')).toBeVisible();
});

test('fixture: whoever may not see purchase prices gets no key figures', async ({
  page,
  baseURL,
}) => {
  const asked = await openArticle(
    page,
    baseURL,
    () => history(),
    grants.slice(0, 2),
  );
  await expect(page.getByRole('main')).toContainText('Still to come');
  await expect(page.getByRole('button', { name: 'Key figures' })).toHaveCount(
    0,
  );
  expect(asked).toEqual([]);
});

test('the article says how long its deliveries really take', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, () => history());
  const facts = page.getByRole('list', { name: 'Key facts' });
  await expect(
    facts.getByRole('listitem').filter({ hasText: 'Delivery takes' }),
  ).toHaveText(/12 days\s*9 to 16 days/);
});
