import { expect, test } from '@playwright/test';
import { openCatalogArticle } from './support/article-navigation';
import { openFixtureWorkspace } from './support/fixture';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const article = {
  id: id(1),
  sku: 'REF-PC',
  name: 'Industrial PC',
  revision: 1,
};
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const ea = (value: string) => ({ value, unit: 'EA' });
const purchase = (n: number, state: string, pieces: string, came: string) => ({
  purchase_order_id: id(100 + n),
  purchase_order_number: `PO-0000000${n}`,
  sales_order_id: null,
  revision: 2,
  state,
  supplier: { id: id(50), code: 'REF-SUP', name: 'Reference supplier' },
  currency: 'EUR',
  total: eur('100.00'),
  expected_date: '2026-12-01',
  due_date: '2026-12-01',
  due_date_source: 'expected',
  overdue: false,
  lines: [
    {
      line_id: id(200 + n),
      sku: article.sku,
      product_revision: null,
      name: article.name,
      quantity: ea(pieces),
      unit_price: { ...eur('100.00'), per: ea('1') },
      net: eur('100.00'),
      lead_time_days: 7,
      received: ea(came),
    },
  ],
  created_at: '2026-11-20T09:00:00Z',
  issued_at: '2026-11-20T09:46:40Z',
  issued_by: id(77),
  issued_by_name: 'Alex Meyer',
  cancellation:
    state === 'cancelled'
      ? {
          reason: 'Wrong article',
          cancelled_by: id(77),
          cancelled_by_name: 'Alex Meyer',
          cancelled_at: '2026-11-21T09:00:00Z',
        }
      : null,
});

test('fixture: the article says what is still to come, not what was once ordered', async ({
  page,
  baseURL,
}) => {
  // One order was cancelled, one has fully arrived: nothing is on its way.
  const orders = [
    purchase(1, 'cancelled', '1', '0'),
    purchase(4, 'received', '1', '1'),
  ];
  const asked: string[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    ['master-data.article.read', 'procurement.purchase-order.read'],
    async (route, url) => {
      if (url.pathname === `/v1/articles/${article.id}`)
        return route.fulfill({ json: article });
      if (url.pathname === '/v1/procurement/order-purchase-orders') {
        asked.push(url.searchParams.get('sku') ?? '');
        return route.fulfill({ json: { items: orders, next_cursor: null } });
      }
      return route.fulfill({ status: 404 });
    },
  );
  await openCatalogArticle(page, article);
  const fact = page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ hasText: 'Still to come' });
  await expect(fact.getByRole('link')).toHaveText(/^\s*0 EA\s*$/);

  // A partly received order counts with what has not arrived.
  orders.push(purchase(7, 'partly_received', '5', '2'));
  await page
    .getByRole('navigation', { name: 'Breadcrumbs' })
    .getByRole('link', { name: 'Master data', exact: true })
    .click();
  await page.getByRole('link', { name: article.sku, exact: true }).click();
  await expect(fact.getByRole('link')).toHaveText(
    /3 EA\s+· 1\s+open purchase order/,
  );

  // The link leads to the purchase orders of this article only.
  await fact.getByRole('link').click();
  await expect(page).toHaveURL(/\/purchase-orders\?.*sku=REF-PC/);
  await expect(page.getByRole('link', { name: 'PO-00000007' })).toBeVisible();
  expect(asked.every((sku) => sku === article.sku)).toBe(true);
  await page
    .getByRole('button', { name: 'Remove filter: REF-PC' })
    .press('Enter');
  await expect.poll(() => asked.at(-1)).toBe('');
  await expect(page).not.toHaveURL(/sku=/);
});
