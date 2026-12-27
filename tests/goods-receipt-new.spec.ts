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

test('A partial delivery of a long order books only what was counted', async ({
  page,
  baseURL,
}) => {
  const { posts, respond } = purchaseReceipts(12);
  await openFixtureWorkspace(page, baseURL, receiptPermissions, respond);
  await visit(page, `/goods-receipts/PO-00000033/new?${query}`);
  const main = page.getByRole('main');
  // Nothing counts as arrived before someone says so; one click takes it all.
  await expect(main.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await main.getByRole('button', { name: 'Everything arrived' }).click();
  await expect(
    main.getByRole('button', { name: 'Book 24 EA from 12 of 12 lines' }),
  ).toBeVisible();
  await main.getByRole('button', { name: 'Partial delivery' }).click();
  const tick = main.getByRole('checkbox', { name: 'Arrived: Insert 7' });
  await tick.click();
  await expect(main.getByLabel('Received now of Insert 7')).toHaveValue('2');
  await expect(
    main.getByRole('button', { name: 'Book 2 EA from 1 of 12 lines' }),
  ).toBeVisible();
  await tick.click();
  await expect(main.getByLabel('Received now of Insert 7')).toHaveValue('');
  // A wrong count names its line, also when the search hides it.
  await main.getByLabel('Received now of Insert 7').fill('two');
  await searchThisPage(page, 'SUP-702');
  await expect(main.getByLabel(/^Received now of/)).toHaveCount(1);
  await main.getByLabel('Received now of Insert 3').fill('1');
  await main.getByRole('button', { name: 'Book 2 of 12 lines' }).click();
  await expect(main).toContainText(
    'Line 7 · Insert 7 (WP-K-007): 1 to 2 whole pieces. Entered: two.',
  );
  await expect(main.getByLabel('Received now of Insert 7')).toBeFocused();
  await expect(main.getByLabel('Received now of Insert 7')).toBeInViewport();
  await main.getByLabel('Received now of Insert 7').fill('');
  await main
    .getByRole('button', { name: 'Book 1 EA from 1 of 12 lines' })
    .click();
  await expect(main).toContainText('Receipts');
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].lines).toMatchObject([
    { line_id: expect.stringMatching(/9102$/), quantity: { value: '1' } },
  ]);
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
    .getByRole('button', { name: 'Book 6 EA from 3 of 3 lines' })
    .click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].lines.map((line) => line.lot)).toEqual([
    'L-2026-117',
    undefined,
    undefined,
  ]);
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
  await expect(guide).toContainText('“Book 2 EA”');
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
