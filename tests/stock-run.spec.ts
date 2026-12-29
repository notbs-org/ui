import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { simulateBom } from '../scripts/mock/bom.mjs';
import {
  materialNeeds,
  materialNeedsPath,
  materialNeedsPermissions,
} from '../scripts/mock/material-needs.mjs';
import {
  createStockRunScenario,
  stockRunPermission,
  stockRunArticles,
  stockRunPermissions,
  stockRunVersions,
} from '../scripts/mock/stock-runs.mjs';
import {
  chooseScope,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const sibling = '8af68084-19d6-4e31-8203-f9f4708b9bee';
const actor = '77ced91e-b988-4121-a4ed-f77055df87f5';

async function openFixture(page: Page) {
  const simulator = createStockRunScenario(actor);
  const faults = {
    dropCompletion: false,
    needsDown: false,
    postingDown: false,
  };
  // Parts on a purchase order nobody has sent yet.
  const drafted: Record<string, number> = {};
  const draft = {
    purchase_order_id: '00000000-0000-4000-8000-000000041901',
    supplier: {
      id: '00000000-0000-4000-8000-000000041902',
      code: 'SUP-STEEL',
      name: 'Synthetic Steel',
    },
  };
  const writes: { path: string; body: unknown }[] = [];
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
          permissions: [
            ...materialNeedsPermissions,
            'master-data.article.read',
            'manufacturing.measured-run.read',
            'inventory.warehouse.read',
            'inventory.warehouse-stock.read',
            'inventory.warehouse-stock.journal.read',
            ...(id === organization
              ? stockRunPermissions
              : [stockRunPermissions[0]]),
          ],
        })),
      },
    }),
  );
  await page.route(`**${materialNeedsPath}?*`, async (route) => {
    if (faults.needsDown) return route.fulfill({ status: 503 });
    const query = new URL(route.request().url()).searchParams;
    const sku = query.get('sku') ?? '';
    const revision = query.get('product_revision') ?? '';
    const { root, tree } = simulateBom(
      '/v1/manufacturing/explosions',
      new URLSearchParams({ sku, revision }),
      'GET',
      'stock-runs',
    ) as {
      root: { sku: string; revision: string; name: string };
      tree: object[];
    };
    return route.fulfill({
      json: materialNeeds(
        root,
        tree,
        Number(query.get('quantity')),
        simulator.available,
        (part: string) => drafted[part] ?? 0,
        Object.keys(drafted).length ? [draft] : [],
      ),
    });
  });
  await page.route(/\/v1\/(?:manufacturing|inventory)\//, async (route) => {
    const request = route.request();
    const method = request.method();
    const { pathname: path, searchParams } = new URL(request.url());
    if (/\/v1\/manufacturing\/(?:boms|explosions|where-used)/.test(path)) {
      const json = simulateBom(path, searchParams, method, 'stock-runs');
      return route.fulfill({
        status: typeof json.status === 'number' ? json.status : 200,
        json,
      });
    }
    if (!stockRunPermission(method, path))
      return route.fulfill({ status: 404 });
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    if (request.headers()['x-nabs-organization'] !== organization)
      return route.fulfill({ status: 404 });
    const body = request.postData()
      ? (request.postDataJSON() as unknown)
      : undefined;
    if (method === 'POST') writes.push({ path, body });
    if (method === 'POST' && path.endsWith('/posting') && faults.postingDown)
      return route.fulfill({ status: 503 });
    const reply = simulator(method, path, searchParams, body);
    if (
      method === 'POST' &&
      path.endsWith('/completion') &&
      faults.dropCompletion
    )
      return route.abort();
    return route.fulfill(reply);
  });
  await page.goto(
    `/manufacturing/stock-runs?tenant=${tenant}&organization=${organization}`,
  );
  await openWorkspaceAccess(page, { returning: true });
  await page.getByLabel('Demo token').fill('synthetic-stock-run-fixture');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await chooseScope(page, { label: 'NovaMotion / Operations' });
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  return { writes, faults, drafted, draft };
}

const build = async (page: Page, text: string, name: string, pieces = '1') => {
  const main = page.getByRole('main');
  await main.getByLabel('Article').fill(text);
  await page.getByRole('option', { name }).click();
  await main.getByLabel('Quantity').fill(pieces);
  // Typed right after the choice: the address of the choice does not win.
  await expect(page).toHaveURL(new RegExp(`quantity=${pieces}$`));
  await expect(main.getByLabel('Quantity')).toHaveValue(pieces);
};
const builds = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'To build' });

test('fixture: a subassembly is reported with one deviation, then the final assembly can start', async ({
  page,
}) => {
  const { writes } = await openFixture(page);
  const main = page.getByRole('main');
  await build(page, 'finished', 'FINISHED-SHAFT/B Finished shaft', '7');
  await expect(main.getByText('Not ready yet')).toBeVisible();
  await expect(
    main.getByText('0 of 7 assemblies ready.', { exact: false }),
  ).toBeVisible();
  // The parts of the subassembly come first, then the final assembly.
  await expect(builds(page).getByRole('row')).toHaveCount(3);
  await expect(builds(page).getByRole('row').nth(1)).toContainText('Cut blank');
  await expect(builds(page).getByRole('row').nth(1)).toContainText('Can start');
  await expect(builds(page).getByRole('row').nth(2)).toContainText(
    '7 × Cut blank',
  );
  await builds(page)
    .getByRole('link', { name: 'Report as finished: Cut blank' })
    .click();

  // Everything is proposed: quantity, consumption and the only location.
  await expect(main.getByLabel('Started (pieces)')).toHaveValue('7');
  await expect(main.getByLabel('Good (pieces)')).toHaveValue('7');
  await expect(main.getByLabel('Used: Steel bar')).toHaveValue('7');
  await expect(main.getByText('Shaft cell')).toBeVisible();
  // Only the line that was different is typed, and it says so.
  await main.getByLabel('Used: Steel bar').fill('8');
  await expect(main.getByText('1 more than planned')).toBeVisible();
  await main.getByRole('button', { name: 'Report and book' }).click();
  await expect(main.getByText('Stock booked').first()).toBeVisible();
  await expect(main.getByRole('row', { name: /Steel bar/ })).toContainText(
    '1 more than planned',
  );
  expect(writes.map(({ path }) => path.split('/').at(-1))).toEqual([
    'completion',
    'posting',
  ]);

  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Build for stock' })
    .click();
  // The run is found by article and date; opening it books nothing again.
  await main
    .getByRole('region', { name: 'Built lately' })
    .getByRole('link', { name: /CUT-BLANK/ })
    .click();
  await expect(main.getByText('Stock booked').first()).toBeVisible();
  expect(writes).toHaveLength(2);
  await main.getByRole('link', { name: 'Build again' }).click();
  await build(page, 'finished', 'FINISHED-SHAFT/B Finished shaft', '7');
  await expect(main.getByText('Final assembly can start')).toBeVisible();
  await expect(
    main.getByText('7 of 7 assemblies ready.', { exact: false }),
  ).toBeVisible();
  await expect(builds(page).getByRole('row')).toHaveCount(2);

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect
      .poll(async () =>
        (
          await new AxeBuilder({ page })
            .include('main')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
            .analyze()
        ).violations.map(({ id }) => id),
      )
      .toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
  await setWorkspaceLanguage(page, 'de');
  await expect(main.getByText('Endmontage möglich')).toBeVisible();
  await expect(
    main.getByText('7 von 7 Baugruppen bereit.', { exact: false }),
  ).toBeVisible();
});

test('fixture: parts on a draft are not called ordered, and the draft stays one click away', async ({
  page,
}) => {
  const { drafted, draft } = await openFixture(page);
  drafted['RAW-BAR'] = 5;
  const main = page.getByRole('main');
  // The answer of the address, as after a reload: nothing was drafted here.
  await build(page, 'cut', 'CUT-BLANK/A Cut blank', '11');
  await expect(
    main.getByText('only on a purchase order draft, not ordered yet.'),
  ).toBeVisible();
  await expect(main.getByText('are on order.')).toHaveCount(0);
  const parts = main.getByRole('region', { name: 'Bought parts not in stock' });
  const row = parts.getByRole('row', { name: /RAW-BAR/ });
  await expect(row.getByRole('link', { name: /RAW-BAR/ })).toHaveAttribute(
    'href',
    /^\/products\/sku\/RAW-BAR\?/,
  );
  await expect(row.getByRole('cell')).toContainText([
    '11 EA',
    '10 EA',
    '0 EA',
    '1 EA',
    '0 EA',
  ]);
  await expect(
    main.getByRole('link', { name: 'Open the draft for Synthetic Steel' }),
  ).toHaveAttribute(
    'href',
    new RegExp(`/purchase-orders/${draft.purchase_order_id}`),
  );
});

test('fixture: with a second released version the report says which one was built', async ({
  page,
}) => {
  const { writes } = await openFixture(page);
  const article = stockRunArticles[2];
  await page.route('**/v1/articles:find-by-sku?*', (route) =>
    route.fulfill({ json: article }),
  );
  await page.route(`**/v1/articles/${article.id}/versions`, (route) =>
    route.fulfill({ json: stockRunVersions(article.id) }),
  );
  const main = page.getByRole('main');
  await build(page, 'cut', 'CUT-BLANK/A Cut blank', '2');
  await builds(page).getByRole('link', { name: 'Report as finished' }).click();
  // The current version is proposed.
  const version = main.getByLabel('Article version');
  await expect(version.locator('option:checked')).toHaveText('v2.0');
  await version.selectOption('v1.0');
  await expect(main.getByText('Shaft cell')).toBeVisible();
  await main.getByRole('button', { name: 'Report and book' }).click();
  await expect(main.getByText('Stock booked').first()).toBeVisible();
  expect(writes[0].body).toMatchObject({
    article_version_id: stockRunVersions(article.id).items[1].id,
  });
  await expect(main.getByText('v1.0', { exact: true })).toBeVisible();
});

test('fixture: a lost answer repeats the same report, and a failed booking only books again', async ({
  page,
}) => {
  const { writes, faults } = await openFixture(page);
  const main = page.getByRole('main');
  await build(page, 'cut', 'CUT-BLANK/A Cut blank', '11');
  await expect(main.getByText('2 bought parts are missing.')).toBeVisible();
  await builds(page).getByRole('link', { name: 'Report as finished' }).click();
  await expect(main.getByText('Shaft cell')).toBeVisible();
  faults.dropCompletion = true;
  await main.getByRole('button', { name: 'Report and book' }).click();
  await expect(main.getByText('The answer was lost.')).toBeVisible();
  await expect(main.getByLabel('Good (pieces)')).toBeDisabled();
  faults.dropCompletion = false;
  faults.postingDown = true;
  await main.getByRole('button', { name: 'Try again' }).click();
  await expect(main.getByText('Stock not booked yet').first()).toBeVisible();
  await expect(
    main.getByText('The answer was lost. Try again; the run is booked only'),
  ).toBeVisible();
  const reports = writes.filter(({ path }) => path.endsWith('/completion'));
  expect(reports).toHaveLength(2);
  expect(reports[1]).toEqual(reports[0]);

  // Booking again names what is missing; the report is not sent again.
  faults.postingDown = false;
  await main.getByRole('button', { name: 'Try booking again' }).click();
  await expect(main.getByText('Parts are missing from free')).toBeVisible();
  await expect(
    main.getByRole('listitem').filter({ hasText: 'RAW-BAR' }),
  ).toContainText('11 EA needed, 10 EA free');
  expect(
    writes.filter(({ path }) => path.endsWith('/completion')),
  ).toHaveLength(2);
});

test('fixture: unknown stock is said, and a wrong quantity leaves no old figures', async ({
  page,
}) => {
  const { faults } = await openFixture(page);
  const main = page.getByRole('main');
  faults.needsDown = true;
  await build(page, 'cut', 'CUT-BLANK/A Cut blank');
  await expect(main.getByText('Stock unknown')).toBeVisible();
  await expect(builds(page)).toHaveCount(0);
  faults.needsDown = false;
  await main.getByRole('button', { name: 'Check again' }).click();
  await expect(main.getByText('Can be built')).toBeVisible();
  await expect(builds(page).getByRole('row')).toHaveCount(2);
  await main.getByLabel('Quantity').fill('0');
  await expect(
    main.getByText('Enter a whole number from 1 to 1,000,000.'),
  ).toBeVisible();
  await expect(main.getByText('Can be built')).toHaveCount(0);
  await expect(builds(page)).toHaveCount(0);
  await main.getByLabel('Quantity').fill('2');
  await expect(builds(page).getByRole('row').nth(1)).toContainText('2 EA');
  // The question is part of the address.
  await expect(page).toHaveURL(/sku=CUT-BLANK&revision=A&quantity=2/);
  await expect(main.getByLabel('Quantity')).toBeFocused();
  await expect(main.getByText('Can be built')).toBeVisible();
});

test('fixture: the needs by weight are one step away from what we build', async ({
  page,
}) => {
  await openFixture(page);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Material needs by weight' }).click();
  await expect(page).toHaveURL(/\/manufacturing\/measured/);
  await expect(
    main.getByRole('heading', { name: 'Material needs by weight' }).first(),
  ).toBeVisible();
});
