import { navigateInApp } from './support/administration';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createKanbanScenario, kanbanPoint } from '../scripts/mock/kanban.mjs';
import { kanbanActions, reviewKanbanSetup } from './support/kanban';
import {
  chooseScope,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';
import {
  applyPageFilters,
  openPageFilters,
  openWorkspaceSearch,
  searchPage,
} from './support/workspace-search';

const inventory = '/v1/inventory';
const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const sibling = '8af68084-19d6-4e31-8203-f9f4708b9bee';
const actor = 'bd0bf80d-d628-4e16-9e90-d5a7c3a8028f';
const query = `tenant=${tenant}&organization=${organization}`;
const pointLink = `/warehouses/kanban/points/${kanbanPoint}?${query}`;

async function open(page: Page, reader = false) {
  const simulator = createKanbanScenario(actor);
  const writes: { method: string; path: string; body: unknown }[] = [];
  let loseSignal = false;
  let denyExactRequest = false;
  let rejectFulfillment = false;
  let denyRequests = false;
  let paused = false;
  let versionless = false;
  const reads = [
    'inventory.kanban.read',
    'inventory.warehouse.read',
    'inventory.warehouse-stock.read',
    'inventory.warehouse-stock.journal.read',
  ];
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [organization, sibling].map((id) => ({
          tenant_id: tenant,
          organization_id: id,
          tenant_name: 'NovaMotion',
          organization_name: id === organization ? 'Operations' : 'Service',
          permissions:
            !reader && id === organization
              ? [
                  ...reads,
                  'inventory.kanban.setup',
                  'inventory.kanban.signal',
                  'inventory.kanban.fulfill',
                ]
              : reads,
        })),
      },
    }),
  );
  await page.route(`**${inventory}/**`, async (route) => {
    const request = route.request();
    const method = request.method();
    const { pathname: path, searchParams } = new URL(request.url());
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    if (request.headers()['x-nabs-organization'] !== organization)
      return route.fulfill({ status: 403 });
    // The version comes from what is in stock, the person types none.
    if (path === `${inventory}/article-stock/revisions`)
      return route.fulfill({
        json: {
          revisions: versionless
            ? []
            : [
                {
                  product_revision: 'A',
                  warehouses: [{ in_stock: { value: '4000', unit: 'EA' } }],
                },
              ],
        },
      });
    const body =
      method === 'GET' ? undefined : (request.postDataJSON() as unknown);
    if (body) writes.push({ method, path, body });
    if (
      path === `${inventory}/kanban/requests` &&
      method === 'GET' &&
      denyRequests
    )
      return route.fulfill({ status: 403 });
    if (
      path.startsWith(`${inventory}/kanban/requests/`) &&
      method === 'GET' &&
      denyExactRequest
    )
      return route.fulfill({ status: 403 });
    if (path.endsWith('/fulfillment') && rejectFulfillment) {
      rejectFulfillment = false;
      return route.fulfill({ status: 409 });
    }
    const result = simulator(method, path, searchParams, body);
    if (paused && method === 'GET' && path.endsWith('/kanban/requests')) {
      const { rows, next_after } = (await result.json) as {
        rows: object[];
        next_after: null;
      };
      return route.fulfill({
        json: {
          rows: rows.map((row) => ({ ...row, point_active: false })),
          next_after,
        },
      });
    }
    if (loseSignal && method === 'POST' && path.endsWith('/requests')) {
      loseSignal = false;
      return route.abort();
    }
    await route.fulfill(result);
  });
  await page.goto('/');
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic-kanban-fixture');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await chooseScope(page, { label: 'NovaMotion / Operations' });
  return {
    writes,
    dropSignalReply: () => {
      loseSignal = true;
    },
    denyExactRead: (denied: boolean) => {
      denyExactRequest = denied;
    },
    staleNextRefill: () => {
      rejectFulfillment = true;
    },
    pausePoint: (value: boolean) => {
      paused = value;
    },
    stockWithoutVersion: () => {
      versionless = true;
    },
    denyRequestList: () => {
      denyRequests = true;
    },
  };
}

test('fixture: set up and edit a point, signal once, review both bins and read back completed stock', async ({
  page,
}) => {
  const fixture = await open(page);
  const { main, action } = kanbanActions(page);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Open Kanban replenishment');
  await goal.press('Enter');
  await expect(page).toHaveURL(`/warehouses/kanban?${query}`);
  await expect(
    main.getByText('No requests match these filters.'),
  ).toBeVisible();
  const points = main.getByRole('region', { name: 'Replenishment points' });
  await expect(
    points.getByRole('link', { name: 'NM-FERRULE' }),
  ).toHaveAttribute('href', pointLink);
  await reviewKanbanSetup(
    page,
    'NM-FERRULE',
    {
      warehouse: 'CENTRAL · Central stores',
      bin: 'Ferrule rack · RACK-01',
    },
    {
      warehouse: 'LINE · Assembly warehouse',
      bin: 'Assembly refill bin · LINE-02',
    },
  );
  expect(fixture.writes).toHaveLength(0);
  await action('Save point').press('Enter');
  await expect(
    main.getByRole('heading', { name: 'Replenishment point · NM-FERRULE' }),
  ).toBeVisible();

  await action('Review empty-container signal').press('Enter');
  await expect(
    main.getByRole('heading', { name: 'Review empty-container signal' }),
  ).toBeFocused();
  await action('Cancel').press('Enter');
  await expect(action('Review empty-container signal')).toBeFocused();
  await action('Review empty-container signal').press('Enter');
  expect(fixture.writes).toHaveLength(1);
  fixture.dropSignalReply();
  await action('Signal empty container').press('Enter');
  await expect(action('Check whether it was saved')).toBeVisible();
  expect(fixture.writes).toHaveLength(2);
  fixture.denyExactRead(true);
  await action('Check whether it was saved').press('Enter');
  await expect(
    main.getByText('You do not have the permission for this', { exact: false }),
  ).toBeVisible();
  expect(fixture.writes).toHaveLength(2);
  fixture.denyExactRead(false);
  await action('Send again').click();
  await expect(
    main.getByRole('heading', { name: 'Replenishment request · NM-FERRULE' }),
  ).toBeVisible();
  expect(fixture.writes[2]).toEqual(fixture.writes[1]);
  const requestUrl = page.url();

  // A paused point refuses the refill: its open request says so.
  fixture.pausePoint(true);
  await main.getByRole('link', { name: 'Open replenishment point' }).click();
  await expect(
    main.getByRole('row', { name: /NM-FERRULE.*Paused/ }),
  ).toBeVisible();
  fixture.pausePoint(false);
  await action('Edit replenishment point').click();
  // Lower case is fine; a wrong entry is named.
  await main.getByLabel('Article number').fill('nm-ferrule');
  await main.getByLabel('Article number').press('Tab');
  await expect(main.getByLabel('Article number')).toHaveValue('NM-FERRULE');
  await main.getByLabel('Container size').fill('1,5');
  await action('Review point settings').click();
  await expect(
    main.getByText('Enter the container size as whole pieces from 1'),
  ).toBeVisible();
  await main.getByLabel('Container size').fill('1200');
  await action('Review point settings').click();
  await action('Save point').click();
  await expect(main.getByText('Saved.')).toBeVisible();
  await expect(main.getByText('1,200 EA', { exact: true })).toBeVisible();
  await main
    .getByRole('table')
    .getByRole('link', { name: /^NM-FERRULE/ })
    .click();
  await expect(page).toHaveURL(requestUrl);
  await expect(main.getByText('1,000 EA', { exact: true })).toBeVisible();

  await action('Check the stock in both bins').click();
  await expect(
    main.getByText('None of this article is in the bin yet.', {
      exact: false,
    }),
  ).toBeVisible();
  await action('Review refill').press('Enter');
  fixture.staleNextRefill();
  await action('Post refill').click();
  await expect(
    main.getByText('This was refused.', { exact: false }),
  ).toBeVisible();
  await expect(action('Post refill')).toHaveCount(0);
  expect(fixture.writes).toHaveLength(5);
  await action('Check the stock in both bins').click();
  await action('Review refill').press('Enter');
  await action('Post refill').click();
  await expect(
    main
      .getByRole('region', { name: 'Recorded movement' })
      .getByText('1,000 EA'),
  ).toBeVisible();
  expect(fixture.writes).toHaveLength(6);
  expect(fixture.writes[5].body).toEqual({
    source_snapshot: { warehouse_revision: 1, stock_revision: 3 },
    destination_snapshot: { warehouse_revision: 1, stock_revision: 0 },
  });
  const balances = main.getByRole('region', { name: 'Current bin stock' });
  await expect(balances.getByText('600 EA', { exact: true })).toBeVisible();
  await expect(balances.getByText('200 EA', { exact: true })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Breadcrumbs' })
    .getByRole('link', { name: 'Kanban replenishment' })
    .click();
  // The point set up above is found again without its request.
  await expect(
    points.getByRole('row', {
      name: /NM-FERRULE.*Assembly refill bin · LINE-02.*1,200 EA/,
    }),
  ).toHaveCount(1);
  await expect(points.getByRole('row', { name: /NM-FERRULE/ })).toHaveCount(2);
  await (
    await openPageFilters(page)
  )
    .getByRole('combobox', { name: 'Status', exact: true })
    .selectOption('outstanding');
  await applyPageFilters(page);
  await expect(
    main.getByText('No requests match these filters.'),
  ).toBeVisible();
  await (
    await openPageFilters(page)
  )
    .getByRole('combobox', { name: 'Status', exact: true })
    .selectOption('completed');
  await applyPageFilters(page);
  await expect(
    main.getByRole('row', { name: /NM-FERRULE.*Completed/ }),
  ).toBeVisible();
  // One search only: the header trigger of the central search.
  await expect(page.locator('nabs-workspace-goal .search-trigger')).toHaveCount(
    1,
  );
  expect(fixture.writes).toHaveLength(6);
});

test('fixture: scoped bookmarks, denied reads and a keyboard-readable mobile list', async ({
  page,
}) => {
  const fixture = await open(page, true);
  const { main, action } = kanbanActions(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Open Kanban replenishment');
  await goal.press('Enter');
  await expect(
    main.getByText('No requests match these filters.'),
  ).toBeVisible();
  fixture.denyRequestList();
  await action('Reload view').click();
  await expect(main.getByText('No requests match these filters.')).toHaveCount(
    0,
  );
  await expect(main.getByText(/permission|access/i)).toBeVisible();
  // A point ID entered in the central search opens that point.
  await searchPage(page, kanbanPoint);
  await expect(page).toHaveURL(pointLink);
  await expect(
    main.getByRole('heading', { name: 'Replenishment point · NM-FERRULE' }),
  ).toBeVisible();
  await expect(action('Edit replenishment point')).toHaveCount(0);
  await expect(action('Review empty-container signal')).toHaveCount(0);
  await chooseScope(page, { label: 'NovaMotion / Service' });
  await expect(
    main.getByRole('heading', { name: 'Replenishment point · NM-FERRULE' }),
  ).toHaveCount(0);
  await expect(main.getByText('belongs to another company')).toBeVisible();
  await chooseScope(page, { label: 'NovaMotion / Operations' });
  await setWorkspaceLanguage(page, 'de');
  await expect(
    main.getByRole('heading', { name: 'Nachschubpunkt · NM-FERRULE' }),
  ).toBeVisible();
  expect(
    await main.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  const { violations } = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
  expect(fixture.writes).toHaveLength(0);
});

test('fixture: ordinary goods without a version get a replenishment point', async ({
  page,
}) => {
  const fixture = await open(page);
  fixture.stockWithoutVersion();
  const { main, action } = kanbanActions(page);
  await navigateInApp(page, `/warehouses/kanban?${query}`);
  await reviewKanbanSetup(
    page,
    'NM-FERRULE',
    {
      warehouse: 'CENTRAL · Central stores',
      bin: 'Ferrule rack · RACK-01',
    },
    {
      warehouse: 'LINE · Assembly warehouse',
      bin: 'Assembly refill bin · LINE-02',
    },
  );
  await action('Save point').click();
  await expect(main.getByLabel('Version', { exact: true })).toHaveCount(0);
  expect(fixture.writes).toMatchObject([
    { body: { terms: { sku: 'NM-FERRULE', revision: null } } },
  ]);
});
