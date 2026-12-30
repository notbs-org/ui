import { expect, test } from '@playwright/test';
import { openFixtureWorkspace } from './support/fixture';

const pieces = (value: string) => ({ value, unit: 'EA' });
// Bookings that began a month ago cover no whole year of use.
const recorded = new Date(Date.now() - 30 * 86_400_000)
  .toISOString()
  .slice(0, 10);

test('fixture: slow movers come first, say how long the stock lasts and open the article', async ({
  page,
  baseURL,
}) => {
  const asked: string[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'master-data.article.read',
      'inventory.warehouse-stock.directory.read',
      'inventory.warehouse-stock.journal.read',
    ],
    (route, url) => {
      if (url.pathname !== '/v1/inventory/stock/ages')
        return route.fulfill({ status: 404 });
      asked.push(url.search);
      return route.fulfill({
        json: {
          total: 2,
          rows: [
            {
              sku: 'NM-FERRULE',
              on_hand: pieces('40'),
              in_stock_since: '2026-01-05',
              days_in_stock: 352,
              last_issue: null,
              days_without_issue: 352,
              issued_last_year: pieces('0'),
              recorded_since: null,
              at_least: false,
            },
            {
              sku: 'NM-SHAFT',
              on_hand: pieces('6'),
              in_stock_since: '2026-02-01',
              days_in_stock: 325,
              last_issue: '2026-09-01',
              days_without_issue: 113,
              issued_last_year: pieces('12'),
              recorded_since: recorded,
              at_least: true,
            },
          ],
        },
      });
    },
  );
  await page.evaluate(() => {
    history.pushState(null, '', '/stock-ages');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  const main = page.getByRole('main');
  const ferrule = main.getByRole('row').filter({ hasText: 'NM-FERRULE' });
  await expect(ferrule).toContainText('352 days');
  await expect(ferrule).toContainText('no issue recorded');
  const shaft = main.getByRole('row').filter({ hasText: 'NM-SHAFT' });
  await expect(shaft).toContainText('about 6 months');
  await expect(shaft).toContainText('recorded since');
  await expect(ferrule).not.toContainText('recorded since');
  await expect(shaft.getByRole('link', { name: 'NM-SHAFT' })).toHaveAttribute(
    'href',
    /^\/products\/sku\/NM-SHAFT\?/,
  );
  await main.getByRole('button', { name: 'from 365 days' }).click();
  await main.getByRole('button', { name: 'Longest in stock' }).click();
  await expect
    .poll(() => asked.at(-1))
    .toBe('?limit=100&sort=oldest&min_days=365');
  expect(asked[0]).toBe('?limit=100&sort=slowest&min_days=90');
});
