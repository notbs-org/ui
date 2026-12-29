import { expect, test, type Page } from '@playwright/test';
import {
  automationScope,
  openFixtureWorkspace,
  scope,
} from './support/fixture';
import {
  purchaseReceipts,
  receiptPermissions,
} from './support/purchase-receipts';
import { selectCompanyScope } from './support/workspace-preferences';
import { searchThisPage } from './support/workspace-search';

const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

test('A partial delivery of a long order books only what was put away', async ({
  page,
  baseURL,
}) => {
  const { posts, respond } = purchaseReceipts(12);
  await openFixtureWorkspace(page, baseURL, receiptPermissions, respond);
  await visit(page, `/goods-receipts/PO-00000033/new?${query}`);
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  // One click would take it all.
  await expect(
    main.getByRole('button', { name: 'Everything arrived: book 24 EA' }),
  ).toBeVisible();
  await searchThisPage(page, 'SUP-702');
  await expect(main.getByRole('button', { name: /^Put away/ })).toHaveCount(1);
  await main.getByRole('button', { name: 'Put away Insert 3' }).click();
  // More than ordered cannot be put away.
  await dialog.getByLabel('Other quantity').fill('3');
  await dialog.getByRole('button', { name: 'Put away', exact: true }).click();
  await expect(dialog).toContainText('1 to 2 whole pieces. Entered: 3.');
  await dialog.getByLabel('Other quantity').fill('1');
  await dialog.getByRole('button', { name: 'Put away', exact: true }).click();
  await main
    .getByRole('button', { name: 'Book 1 EA from 1 of 12 lines' })
    .click();
  await expect(main).toContainText('Receipts');
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].lines).toMatchObject([
    { line_id: expect.stringMatching(/9102$/), quantity: { value: '1' } },
  ]);
});

test('Dragged onto two shelves, one line is booked in two parts', async ({
  page,
  baseURL,
}) => {
  const { posts, respond } = purchaseReceipts(2);
  const id = (last: number) =>
    `00000000-0000-4000-8000-${String(last).padStart(12, '0')}`;
  const shelf = (last: number, code: string, sku?: string) => ({
    location_id: id(last),
    code,
    name: `Shelf ${code}`,
    articles: sku
      ? [{ sku, product_revision: null, quantity: { value: '3', unit: 'EA' } }]
      : [],
  });
  await openFixtureWorkspace(
    page,
    baseURL,
    receiptPermissions,
    (route, url) => {
      if (url.pathname === '/v1/inventory/warehouses')
        return route.fulfill({
          json: {
            rows: [{ id: id(1), code: 'MAIN', name: 'Main', primary: true }],
            next: null,
          },
        });
      if (url.pathname.endsWith('/shelves'))
        return route.fulfill({
          json: {
            warehouse_id: id(1),
            shelves: [shelf(11, 'A-01', 'WP-K-001'), shelf(12, 'B-01')],
          },
        });
      return respond(route, url);
    },
  );
  await visit(page, `/goods-receipts/PO-00000033/new?${query}`);
  const main = page.getByRole('main');
  const card = main.getByRole('listitem').filter({ hasText: 'Insert 1' });
  const drag = async (code: string) => {
    const from = await card.boundingBox();
    const to = await main
      .getByRole('group', { name: `${code} Shelf ${code}` })
      .boundingBox();
    if (!from || !to) throw new Error('Nothing to drag');
    await page.mouse.move(from.x + from.width / 2, from.y + 12);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 20, from.y + 30, {
      steps: 4,
    });
    await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 10 });
    await page.mouse.up();
  };
  await expect(card).toContainText('already lies in A-01');
  await drag('B-01');
  await page.getByLabel('Other quantity').fill('1');
  await page.getByRole('button', { name: 'Put away', exact: true }).click();
  await expect(card).toContainText('1 EA');
  // A wrong move is taken back.
  await main.getByRole('button', { name: 'Take back Insert 1' }).click();
  await expect(card).toContainText('2 EA');
  await drag('B-01');
  await page.getByLabel('Other quantity').fill('1');
  await page.getByRole('button', { name: 'Put away', exact: true }).click();
  await main
    .getByRole('button', { name: 'Put away the rest as proposed' })
    .click();
  await expect(main).toContainText('Everything has a place and can be booked.');
  await main.getByRole('button', { name: 'Book 4 EA' }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].lines).toEqual([
    {
      line_id: id(9100),
      quantity: { value: '1', unit: 'EA' },
      location_id: id(12),
    },
    {
      line_id: id(9100),
      quantity: { value: '1', unit: 'EA' },
      location_id: id(11),
    },
    { line_id: id(9101), quantity: { value: '2', unit: 'EA' } },
  ]);
});

test('Cable is received in metres, onto two shelves and in parts', async ({
  page,
  baseURL,
}) => {
  const metres = (value: string) => ({ value, unit: 'M' });
  const { posts, respond } = purchaseReceipts(
    1,
    undefined,
    undefined,
    metres('100'),
  );
  const id = (last: number) => `00000000-0000-4000-8000-0000000000${last}`;
  const shelf = (last: number, code: string, value?: string) => ({
    location_id: id(last),
    code,
    name: `Shelf ${code}`,
    articles: value
      ? [{ sku: 'WP-K-001', product_revision: null, quantity: metres(value) }]
      : [],
  });
  await openFixtureWorkspace(
    page,
    baseURL,
    receiptPermissions,
    (route, url) => {
      if (url.pathname === '/v1/inventory/warehouses')
        return route.fulfill({
          json: {
            rows: [{ id: id(10), code: 'MAIN', name: 'Main', primary: true }],
            next: null,
          },
        });
      if (url.pathname.endsWith('/shelves'))
        return route.fulfill({
          json: {
            warehouse_id: id(10),
            shelves: [shelf(11, 'A-01', '7.65'), shelf(12, 'B-01')],
          },
        });
      return respond(route, url);
    },
  );
  await visit(page, `/goods-receipts/PO-00000033/new?${query}`);
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  await expect(
    main.getByRole('button', { name: 'Everything arrived: book 100 M' }),
  ).toBeVisible();
  const putAway = async (metresTyped: string, to: string) => {
    await main.getByRole('button', { name: 'Put away Insert 1' }).click();
    await dialog.getByLabel('Other quantity').fill(metresTyped);
    await dialog.getByRole('button', { name: `Shelf ${to}` }).click();
    await dialog.getByRole('button', { name: 'Put away', exact: true }).click();
  };
  await putAway('2.3456', 'A-01');
  await expect(dialog).toContainText('at most three decimals');
  await page.keyboard.press('Escape');
  await putAway('60', 'A-01');
  await putAway('2.35', 'B-01');
  await main.getByRole('button', { name: /^Book 62\.35 M/ }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].lines).toEqual([
    {
      line_id: '00000000-0000-4000-8000-000000009100',
      quantity: metres('60'),
      location_id: id(11),
    },
    {
      line_id: '00000000-0000-4000-8000-000000009100',
      quantity: metres('2.35'),
      location_id: id(12),
    },
  ]);
  await expect(main).toContainText('37.65 M');
});

test('Only an article with lots asks for the lot, and it may stay empty', async ({
  page,
  baseURL,
}) => {
  const { posts, respond } = purchaseReceipts(3, undefined, [0, 1]);
  await openFixtureWorkspace(page, baseURL, receiptPermissions, respond);
  await visit(page, `/goods-receipts/PO-00000033/new?${query}`);
  const main = page.getByRole('main');
  await expect(main.getByLabel(/^Lot \(optional\):/)).toHaveCount(2);
  await main
    .getByLabel('Lot (optional): Insert 1', { exact: true })
    .fill(' L-2026-117 ');
  await main
    .getByRole('button', { name: 'Everything arrived: book 6 EA' })
    .click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].lines.map((line) => line.lot)).toEqual([
    'L-2026-117',
    undefined,
    undefined,
  ]);
});

test('A delivery note goes to the purchase order and holds nothing up', async ({
  page,
  baseURL,
}) => {
  const { posts, respond } = purchaseReceipts(1);
  const declared: object[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      ...receiptPermissions,
      'documents.document.read',
      'documents.upload',
      'documents.link.write',
    ],
    (route, url) => {
      if (
        route.request().method() === 'POST' &&
        url.pathname === '/v1/documents/uploads'
      ) {
        declared.push(route.request().postDataJSON() as object);
        return route.fulfill({ status: 403, json: {} });
      }
      return respond(route, url);
    },
  );
  await visit(page, `/goods-receipts/PO-00000033/new?${query}`);
  const main = page.getByRole('main');
  await main.locator('#receipt-note').setInputFiles({
    name: 'note.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 synthetic'),
  });
  // Chosen, not filed: it can still be taken away.
  await expect(main).toContainText('note.pdf is filed at the purchase order');
  expect(declared).toEqual([]);
  await main
    .getByRole('button', { name: 'Everything arrived: book 2 EA' })
    .click();
  await expect.poll(() => posts.length).toBe(1);
  await expect.poll(() => declared.length).toBe(1);
  expect(declared[0]).toMatchObject({
    file_name: 'note.pdf',
    document: {
      title: 'Delivery note for PO-00000033',
      references: [
        {
          kind: 'order-purchase-order',
          id: expect.stringMatching(/9000$/),
        },
      ],
    },
  });
  await expect(page.getByText('note.pdf was not filed')).toBeVisible();
});

test('The delivery at the door is found by supplier or article', async ({
  page,
  baseURL,
}) => {
  const { respond } = purchaseReceipts(2);
  await openFixtureWorkspace(page, baseURL, receiptPermissions, respond);
  await visit(page, `/goods-receipts?${query}`);
  const main = page.getByRole('main');
  await expect(main).toContainText('PO-00000033');
  await searchThisPage(page, 'nobody');
  await expect(main).toContainText('No delivery fits this search.');
  await searchThisPage(page, 'SUP-701');
  await expect(main).toContainText('PO-00000033');
  // The hit names the article found, to tell alike orders apart.
  await expect(main.locator('nabs-article-brief').first()).toBeVisible();
  // Coming back from the delivery keeps the search.
  await main.getByRole('link', { name: 'PO-00000033' }).click();
  await expect(
    main.getByRole('heading', { name: 'Goods receipt PO-00000033' }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/q=SUP-701/);
  await expect(main.locator('nabs-article-brief').first()).toBeVisible();
});

test('A guided receipt stays with its company and order and says what it books', async ({
  page,
  baseURL,
}) => {
  const { posts, respond } = purchaseReceipts(1);
  await openFixtureWorkspace(
    page,
    baseURL,
    receiptPermissions,
    respond,
    [{ ...automationScope, permissions: receiptPermissions }],
    { settings: { workspaceDemo: true } },
  );
  await visit(page, '/flows');
  await page.getByRole('button', { name: 'Show me' }).click();
  const guide = page.locator('nabs-flow-guide');
  const act = guide.getByRole('button', { name: 'Do it' });
  await expect(guide).toContainText('What is expected?');
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(guide).toContainText('“Everything arrived: book 2 EA”');
  await expect(act).toBeEnabled();

  // Another company, then another order: only the way back.
  await selectCompanyScope(
    page,
    automationScope.tenant_id,
    automationScope.organization_id,
  );
  await expect(guide).toContainText(/belongs to .*PO-00000033/);
  await expect(act).toHaveCount(0);
  await guide.getByRole('button', { name: 'Back to the flow' }).click();
  await expect(act).toBeEnabled();
  await visit(page, `/goods-receipts/PO-00000034?${query}`);
  await expect(guide).toContainText(/belongs to .*PO-00000033/);
  await expect(act).toHaveCount(0);
  await page.reload();
  await guide.getByRole('button', { name: /^Continue/ }).click();
  await expect(act).toHaveCount(0);
  await guide.getByRole('button', { name: 'Back to the flow' }).click();
  expect(posts).toEqual([]);

  await act.click();
  await expect(guide).toContainText('Done: the goods are in stock');
  expect(posts).toHaveLength(1);
  await guide.getByRole('button', { name: 'Finish' }).click();
  // Nothing is open any more: the flow says so instead of starting.
  await visit(page, '/flows');
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByRole('main')).toContainText(
    'There is no open purchase order',
  );
  await expect(guide).not.toContainText('of 3');
});
