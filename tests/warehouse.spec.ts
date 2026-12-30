import AxeBuilder from '@axe-core/playwright';
import { navigateInApp } from './support/administration';
import { expect, test, type Page } from '@playwright/test';
import {
  chooseScope,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';
import type { ReserveStock } from '../src/warehouse-api';
import { openWorkspaceSearch, searchPage } from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const otherTenant = '2162664d-f630-48cb-845b-30aa730f4b60';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const other = '8af68084-19d6-4e31-8203-f9f4708b9bee';
const actor = 'bd0bf80d-d628-4e16-9e90-d5a7c3a8028f';
const warehouse = '49e7372b-0b8d-4363-b610-99ce38348825';
const location = '49e7372b-0b8d-4363-b610-99ce38348826';
const root = '/v1/inventory/warehouses';
const detail = `${root}/${warehouse}`;
const bookmark = `/warehouses/${warehouse}?tenant=${tenant}&organization=${organization}`;
const row = {
  id: warehouse,
  code: 'A-MAIN',
  name: 'Main store',
  active: true,
  revision: 1,
  linked_existing: true,
};
const reader = [
  'inventory.warehouse.read',
  'inventory.warehouse-stock.read',
  'inventory.warehouse-stock.journal.read',
  'inventory.warehouse-stock.directory.read',
];

async function connect(page: Page, permissions = reader) {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [
          ...[organization, other].map((id) => ({
            tenant_id: tenant,
            organization_id: id,
            permissions,
            tenant_name: 'Synthetic Works',
            organization_name: id === organization ? 'Operations' : 'Other',
          })),
          {
            tenant_id: otherTenant,
            organization_id: other,
            permissions,
            tenant_name: 'Second company',
            organization_name: 'Other',
          },
        ],
      },
    }),
  );
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic-warehouse-reader');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await chooseScope(page, { label: 'Synthetic Works / Operations' });
}

test('fixture: stock versions follow the exact warehouse and revision and retry only their own read', async ({
  page,
}) => {
  const sku = 'PACK-1';
  const quantities = { physical: null, reserved: null, available: '5' };
  const item = {
    warehouse_id: warehouse,
    location_id: null,
    sku,
    revision: 'B',
    unit: 'EA',
  };
  await page.route('**/v1/inventory/stock?*', (route) =>
    route.fulfill({
      json: { rows: [{ ...item, ...quantities }], next_after: null },
    }),
  );
  let stockReads = 0;
  await page.route(`**${detail}/stock?*`, (route) => {
    stockReads++;
    return route.fulfill({
      json: {
        ...item,
        total: quantities,
        buckets: [{ ...quantities, location_id: null }],
      },
    });
  });
  const qty = (value: string) => ({ unit: 'EA', value });
  const layers = [location, actor].map((version_id, index) => ({
    article_version: {
      article_id: organization,
      version_id,
      label: `v1.${index}`,
    },
    in_stock: null,
    available: qty(index ? '3' : '2'),
  }));
  const pool = {
    warehouse_id: warehouse,
    in_stock: null,
    available: qty('5'),
    versions: layers,
  };
  let reads = 0;
  await page.route('**/v1/inventory/article-stock?*', (route) => {
    const request = route.request();
    expect(request.method()).toBe('GET');
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    expect(Object.fromEntries(new URL(request.url()).searchParams)).toEqual({
      sku,
      product_revision: 'B',
    });
    reads++;
    if (reads === 6) return route.fulfill({ status: 403 });
    const current =
      reads === 1
        ? { ...pool, available: qty('6') }
        : reads === 2
          ? { ...pool, versions: [layers[0], layers[0]], available: qty('4') }
          : reads === 3
            ? {
                ...pool,
                versions: [{ ...layers[0], in_stock: qty('2') }, layers[1]],
              }
            : reads === 5
              ? { ...pool, versions: undefined }
              : pool;
    return route.fulfill({
      json: {
        sku,
        product_revision: 'B',
        warehouses: [
          {
            ...pool,
            warehouse_id: other,
            versions: undefined,
            available: qty('100'),
          },
          current,
        ],
      },
    });
  });
  await page.goto(`${bookmark}#warehouse-stock`);
  await connect(page, [
    'inventory.warehouse-stock.read',
    'inventory.warehouse-stock.directory.read',
    'inventory.reservation.read',
  ]);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  const stock = page.getByRole('region', { name: 'Recorded stock' });
  await stock.getByRole('button', { name: 'Show', exact: true }).click();
  const toggle = stock.getByRole('button', {
    name: 'Stock by article version',
    exact: true,
  });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(reads).toBe(0);
  await toggle.press('Enter');
  const retry = stock.getByRole('button', { name: 'Reload stock by version' });
  for (const count of [1, 2, 3]) {
    await expect.poll(() => reads).toBe(count);
    await expect(
      stock.getByText('The stock by version could not be loaded. Try again.'),
    ).toBeVisible();
    await retry.press('Enter');
  }
  const table = stock.getByRole('table', {
    name: /Stock outside bins by version/,
  });
  await expect(
    table.getByRole('row', { name: /v1\.1 Unknown 3/ }),
  ).toBeVisible();
  await expect(
    table.getByRole('row', { name: /v1\.0 Unknown 2/ }),
  ).toBeVisible();
  await expect(table).not.toContainText('100');
  await toggle.click();
  await expect(table).toBeHidden();
  await toggle.click();
  await expect(stock.getByText(/without a version breakdown/)).toBeVisible();
  await toggle.click();
  await toggle.click();
  await expect(stock.getByText(/Ask for access to reservations/)).toBeVisible();
  await expect(table).toBeHidden();
  expect(stockReads).toBe(1);
});

test('fixture: page the warehouse catalog and read a scoped journal and unknown stock on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  let stockReadCount = 0;
  const journalAfter: (string | null)[] = [];
  const cursor = 'abcdef012345';
  let answerSlow = () => {};
  const slow = new Promise<void>((done) => (answerSlow = done));
  await page.route('**/v1/inventory/stock?*', async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('warehouse_id')).toBe(warehouse);
    const prefix = url.searchParams.get('sku_prefix') ?? '';
    if (prefix === 'SLOW') await slow;
    return route.fulfill({
      json: {
        rows: 'BOOK-1'.startsWith(prefix)
          ? [
              {
                warehouse_id: warehouse,
                location_id: null,
                sku: 'BOOK-1',
                revision: null,
                unit: 'EA',
                physical: null,
                reserved: null,
                available: '5',
              },
            ]
          : [],
        next_after: null,
      },
    });
  });
  await page.route(`**${root}**`, (route) => {
    const request = route.request();
    expect(request.method()).toBe('GET');
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    const url = new URL(request.url());
    switch (url.pathname) {
      case root:
        return route.fulfill({
          json: url.searchParams.has('prefix')
            ? {
                rows: row.code.startsWith(url.searchParams.get('prefix') ?? '')
                  ? [row]
                  : [],
                next_after: null,
              }
            : url.searchParams.has('after')
              ? {
                  rows: [{ ...row, code: 'Z-DEPOT', name: 'Depot' }],
                  next_after: null,
                }
              : { rows: [row], next_after: row.code },
        });
      case detail:
        return route.fulfill({ json: row });
      case `${detail}/bin-usage`:
        return route.fulfill({
          json: {
            warehouse_revision: 1,
            rows: [
              {
                warehouse: row.code,
                location_id: location,
                code: 'GENERAL',
                capacity: { value: '40', unit: 'EA' },
                used: '12',
              },
            ],
          },
        });
      case `${detail}/locations`:
        return route.fulfill({
          json: {
            warehouse_revision: 1,
            next_after: null,
            rows: [
              {
                id: location,
                code: 'GENERAL',
                name: 'General',
                capacity: { value: '40', unit: 'EA' },
                active: true,
                parent_id: null,
              },
            ],
          },
        });
      case `${detail}/stock`: {
        stockReadCount++;
        const sku = url.searchParams.get('sku');
        const reported =
          sku === 'BOOK-1'
            ? { physical: null, reserved: null, available: '5' }
            : null;
        return route.fulfill({
          json: {
            sku,
            warehouse_id: warehouse,
            revision: null,
            location_id: null,
            unit: 'EA',
            total: reported,
            buckets: reported ? [{ ...reported, location_id: null }] : [],
          },
        });
      }
      case `${detail}/stock-movements`:
        journalAfter.push(url.searchParams.get('after'));
        return route.fulfill({
          json: url.searchParams.has('after')
            ? { rows: [], next_after: null }
            : {
                rows: [
                  {
                    kind: 'goods-receipt',
                    item: { sku: 'BOOK-1', revision: null },
                    unit: 'EA',
                    quantity: '5',
                    warehouse_delta: '5',
                    actor: 'synthetic-receiver',
                    recorded_at: '2026-01-02T10:00:00Z',
                    source: null,
                    destination: { location_id: null },
                    references: {
                      receipt_id: location,
                      business_reference: 'PO-00000001',
                      reason: 'Opening stock',
                    },
                  },
                ],
                next_after: cursor,
              },
        });
      default:
        return route.fulfill({ status: 404 });
    }
  });
  await page.route('**/v1/registry/people', (route) =>
    route.fulfill({
      json: { people: [{ id: 'synthetic-receiver', name: 'Rita Receiver' }] },
    }),
  );
  await page.goto('/warehouses');
  await connect(page);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  const main = page.getByRole('main');
  const catalog = main.getByRole('region', { name: 'Warehouse catalog' });
  const prompt = await openWorkspaceSearch(page);
  await prompt.fill('Find warehouses A-MA');
  const filtered = page.waitForRequest(
    (request) =>
      new URL(request.url()).searchParams.get('prefix') === 'A-MA' &&
      new URL(request.url()).pathname === root,
  );
  await prompt.press('Enter');
  await filtered;
  await expect(
    catalog.getByRole('link', { name: 'Main store · A-MAIN' }),
  ).toBeVisible();
  await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === root && !url.searchParams.has('prefix');
    }),
    catalog.getByRole('link', { name: 'Clear filters' }).click(),
  ]);
  await expect(page).not.toHaveURL(/[?&]prefix=/);
  await expect(
    catalog.getByRole('link', { name: 'Main store · A-MAIN' }),
  ).toBeVisible();
  // Plain words in the central search filter the loaded catalog page.
  const pageFilter = await openWorkspaceSearch(page);
  await pageFilter.fill('absent');
  await pageFilter.press('Enter');
  await expect(
    catalog.getByText('No matching warehouse on this page.'),
  ).toBeVisible();
  await main.getByRole('button', { name: 'Remove filter: “absent”' }).click();
  await catalog.getByRole('button', { name: 'Next page' }).click();
  await expect(
    catalog.getByRole('link', { name: 'Depot · Z-DEPOT' }),
  ).toBeVisible();
  await catalog.getByRole('button', { name: 'Previous page' }).click();
  await catalog
    .getByRole('link', { name: 'Main store · A-MAIN' })
    .press('Enter');
  await expect(page).toHaveURL(bookmark);

  const tabs = main.getByRole('navigation', { name: 'Warehouses' });
  const layoutTab = tabs.getByRole('link', { name: 'Layout and locations' });
  const stockTab = tabs.getByRole('link', { name: 'Recorded stock' });
  await expect(layoutTab).toHaveAttribute(
    'href',
    `${bookmark}#warehouse-layout`,
  );
  await layoutTab.press('Enter');
  await expect(page).toHaveURL(`${bookmark}#warehouse-layout`);
  await expect(main.getByText('Used: 12 / 40 EA')).toBeVisible();
  await expect(layoutTab).toHaveAttribute('aria-current', 'location');
  await stockTab.click();
  await expect(page).toHaveURL(`${bookmark}#warehouse-stock`);
  await page.goBack();
  await expect(layoutTab).toHaveAttribute('aria-current', 'location');
  await page.goForward();
  await expect(stockTab).toHaveAttribute('aria-current', 'location');
  await page.reload();
  await expect(
    main.getByRole('link', { name: 'Workspace access' }),
  ).toHaveAttribute('href', /returnTo=.*%23warehouse-stock$/);
  await connect(page);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  await expect(page).toHaveURL(`${bookmark}#warehouse-stock`);
  await expect(stockTab).toHaveAttribute('aria-current', 'location');

  const stock = main.getByRole('region', { name: 'Recorded stock' });
  const journal = main.getByRole('region', { name: 'Movement journal' });
  // The warehouse lists its stock; a row opens its balances.
  await stock.getByRole('button', { name: 'Show' }).click();
  await expect(
    stock.getByRole('row', {
      name: 'Not on a location Physical Unknown Held Unknown Free 5',
      exact: true,
    }),
  ).toBeVisible();
  // One view at a time; the journal is the next tab.
  await expect(journal).toBeHidden();
  await tabs.getByRole('link', { name: 'Movement journal' }).click();
  await expect(stock).toBeHidden();
  await expect(journal.getByText('PO-00000001')).toBeVisible();
  await expect(journal.getByText('Rita Receiver')).toBeVisible();
  await expect(
    stock.getByRole('button', { name: 'Stock by article version' }),
  ).toHaveCount(0);
  await expect(journal.getByText('Not on a location')).toBeVisible();
  await expect(journal.getByText(/^Jan 2, 2026/)).toBeVisible();
  await journal.getByRole('button', { name: 'Next page' }).click();
  await expect(journal.getByText('No movements on this page.')).toBeVisible();
  expect(journalAfter).toEqual([null, null, cursor]);
  // The central search narrows the stock list; the page has no own search.
  await searchPage(page, 'absent');
  await expect(stockTab).toHaveAttribute('aria-current', 'location');
  await expect(
    stock.getByText('No stock in this warehouse matches the search.'),
  ).toBeVisible();
  // A second search counts although the first is not answered yet.
  await searchPage(page, 'slow');
  await searchPage(page, 'book');
  await expect(stock.getByRole('button', { name: 'Show' })).toBeVisible();
  const late = page.waitForResponse(/sku_prefix=SLOW/);
  answerSlow();
  await late;
  await expect(stock.getByRole('button', { name: 'Show' })).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Edit warehouse' }),
  ).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'Move stock' })).toHaveCount(0);

  await setWorkspaceLanguage(page, 'de');
  await main.getByRole('link', { name: 'Bewegungsjournal' }).click();
  await expect(
    main.getByRole('heading', { name: 'Bewegungsjournal' }),
  ).toBeVisible();
  await main.getByRole('button', { name: 'Vorherige Seite' }).last().click();
  await expect(
    main.getByText('PO-00000001 · Anfangsbestand', { exact: true }),
  ).toBeVisible();
  await expect(
    page.evaluate(() => document.documentElement.scrollWidth),
  ).resolves.toBeLessThanOrEqual(360);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await chooseScope(page, { label: 'Synthetic Works / Other' });
  await expect(
    main.getByText('Synthetic Works / Operations', { exact: true }),
  ).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Main store' })).toHaveCount(
    0,
  );
  expect(stockReadCount).toBe(1);
});

test('fixture: stale, uncertain and unsupported bin reservations keep distinct recovery paths', async ({
  page,
}) => {
  const reservationPath = `${detail}/stock-reservations`;
  const posts: ReserveStock[] = [];
  let revision = 1;
  let recorded = false;
  let readCount = 0;
  let abortCommitmentRead = false;
  let revealCommitment = false;
  const article = {
    id: '955c6eed-539b-421a-a6d3-50d408b25703',
    name: 'Aluminium profile',
    sku: 'NM-PROFILE',
    revision: 8,
  };
  await page.route('**/v1/inventory/stock?*', (route) =>
    route.fulfill({
      json: {
        rows: [
          {
            warehouse_id: warehouse,
            location_id: location,
            sku: article.sku,
            revision: null,
            unit: 'EA',
            physical: '0',
            reserved: '0',
            available: '0',
          },
        ],
        next_after: null,
      },
    }),
  );
  await page.route(`**${detail}**`, (route) => {
    const request = route.request();
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    const url = new URL(request.url());
    switch (url.pathname) {
      case detail:
        return route.fulfill({ json: { ...row, revision } });
      case `${detail}/locations`:
        return route.fulfill({
          json: {
            warehouse_revision: revision,
            next_after: null,
            rows: [
              {
                id: location,
                code: 'GENERAL',
                name: 'General',
                active: true,
                parent_id: null,
              },
            ],
          },
        });
      case `${detail}/stock`:
        expect(url.searchParams.get('sku')).toBe(article.sku);
        expect(url.searchParams.has('revision')).toBe(false);
        return route.fulfill({
          json: {
            sku: article.sku,
            warehouse_id: warehouse,
            revision: null,
            location_id: location,
            unit: 'EA',
            total: null,
            buckets: [],
          },
        });
      case `${detail}/stock-movements`:
        return route.fulfill({ json: { rows: [], next_after: null } });
      case reservationPath: {
        expect(request.method()).toBe('POST');
        const command = request.postDataJSON() as ReserveStock;
        posts.push(command);
        expect(command.revision).toBeNull();
        if (posts.length === 1) {
          expect(command.expected_revision).toBe(1);
          revision++;
          return route.fulfill({ status: 409 });
        }
        if (posts.length === 2) {
          expect(command.expected_revision).toBe(2);
          expect(command.reservation_id).not.toBe(posts[0].reservation_id);
          return route.fulfill({ status: 503 });
        }
        if (posts.length === 3) {
          expect(command).toEqual(posts[1]);
          recorded = true;
          return route.fulfill({ status: 200, json: allocation(command) });
        }
        return route.fulfill({ status: 405 });
      }
      default:
        if (url.pathname === `${reservationPath}/${posts[1]?.reservation_id}`) {
          expect(request.method()).toBe('GET');
          readCount++;
          if (abortCommitmentRead) return route.abort('failed');
          if (recorded && revealCommitment)
            return route.fulfill({
              json: { allocation: allocation(posts[1]), settlement: null },
            });
        }
        return route.fulfill({ status: 404 });
    }
  });
  function allocation(command: ReserveStock) {
    return {
      reservation_id: command.reservation_id,
      location_id: location,
      sku: article.sku,
      revision: null,
      unit: 'EA',
      requested: command.quantity,
      allocated: '0',
      shortage: command.quantity,
      business_reference: command.business_reference,
      actor,
      recorded_at: '2026-01-02T10:00:00Z',
    };
  }
  await page.goto(bookmark);
  const permissions = [
    ...reader,
    'inventory.warehouse-stock.reserve',
    'inventory.warehouse-stock.reservation.read',
    'inventory.warehouse-stock.settle',
  ];
  await connect(page, permissions);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  const located = page.getByRole('region', { name: 'Reserve stock in a bin' });
  const button = (name: string) =>
    located.getByRole('button', { name, exact: true });
  // The article comes from the warehouse stock list, not a page search.
  const reserve = page
    .getByRole('region', { name: 'Recorded stock' })
    .getByRole('button', { name: 'Reserve', exact: true });
  await reserve.click();
  await expect(
    located.getByText(/No stock of this article is recorded/),
  ).toBeVisible();
  await located.getByLabel('Requested quantity (whole EA)').fill('7');
  await located.getByLabel('Reference').fill('SYNTHETIC-ORDER');
  await button('Review reservation').click();
  await expect(
    located.getByRole('heading', { name: 'Review reservation' }),
  ).toBeFocused();
  // Each fact once: what is reserved where, how much and for what.
  const review = located.getByRole('region', { name: 'Review reservation' });
  await expect(review.getByText('SYNTHETIC-ORDER')).toContainText('7 EA');
  await expect(review.getByText(/revision|Reservation number/)).toHaveCount(0);
  expect(posts).toHaveLength(0);
  await button('Reserve now').click();
  await expect(
    located.getByText(/Someone changed this warehouse in the meantime/),
  ).toBeVisible();
  await expect(button('Review reservation')).toHaveCount(0);
  const recordDetails = page.getByText('Warehouse record details', {
    exact: true,
  });
  await recordDetails.click();
  await expect(
    recordDetails.locator('..').getByText('2', { exact: true }),
  ).toBeVisible();
  await recordDetails.click();
  await reserve.click();
  await button('Review reservation').click();
  await button('Reserve now').click();
  await expect(
    located.getByText(
      'Inventory could not verify a fresh, consistent snapshot. Check again later.',
    ),
  ).toBeVisible();
  await button('Check reservation').click();
  await expect(
    located.getByText(/does not know this reservation/),
  ).toBeVisible();
  await expect(located.getByText(/nothing is booked twice/)).toBeVisible();
  const unknownHold = located.getByText(/is still reserved is not known/);
  const expectUnverifiedHold = async () => {
    await expect(unknownHold).toBeVisible();
    await expect(button('Review release')).toHaveCount(0);
    await expect(button('Review consumption')).toHaveCount(0);
  };
  await expectUnverifiedHold();
  await expect(button('Send again')).toBeEnabled();
  abortCommitmentRead = true;
  await button('Check reservation').click();
  await expect(located.getByText(/could not be read right now/)).toBeVisible();
  await expectUnverifiedHold();
  await expect(button('Send again')).toBeEnabled();
  expect(posts).toHaveLength(2);
  expect(readCount).toBe(2);
  abortCommitmentRead = false;
  await button('Send again').press('Enter');
  const savedAllocation = located.getByRole('region', {
    name: 'Saved reservation',
  });
  await expect(
    located.getByText(/does not know this reservation/),
  ).toBeVisible();
  expect(posts).toHaveLength(3);
  expect(readCount).toBe(3);
  await expect(savedAllocation.getByText('SYNTHETIC-ORDER')).toBeVisible();
  await expect(
    savedAllocation.getByText('0 EA', { exact: true }),
  ).toBeVisible();
  await expectUnverifiedHold();
  revealCommitment = true;
  await button('Check reservation').click();
  await expect(located.getByText('Still reserved: 0 EA')).toBeVisible();
  await expect(unknownHold).toHaveCount(0);
  await expect(button('Review release')).toBeVisible();
  await expect(button('Review consumption')).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect(
    (
      await new AxeBuilder({ page })
        .include('#located-stock-heading, nabs-warehouse-reservation')
        .analyze()
    ).violations,
  ).toEqual([]);

  const link = located.getByRole('link', { name: 'Open reservation' });
  const href = await link.getAttribute('href');
  await link.click();
  const commitment = page.getByRole('region', {
    name: 'Reservation',
    exact: true,
  });
  await expect(commitment.getByText('SYNTHETIC-ORDER')).toBeVisible();
  const readsBeforeSwitch = readCount;
  await chooseScope(page, { label: 'Second company / Other' });
  await expect(commitment).toHaveCount(0);
  expect(readCount).toBe(readsBeforeSwitch);
  await chooseScope(page, { label: 'Synthetic Works / Operations' });
  await expect(commitment.getByText('SYNTHETIC-ORDER')).toBeVisible();
  await page.reload();
  await connect(page, permissions);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(href);
  await expect(commitment.getByText('SYNTHETIC-ORDER')).toBeVisible();

  await page.getByRole('link', { name: 'Back to warehouse' }).click();
  await reserve.click();
  await located.getByLabel('Requested quantity (whole EA)').fill('1');
  await located.getByLabel('Reference').fill('OTHER-ORDER');
  await button('Review reservation').click();
  await button('Reserve now').click();
  await expect(
    located.getByText(/does not know this reservation/),
  ).toBeVisible();
  await expect(
    located.getByRole('link', { name: 'Recorded stock' }),
  ).toHaveAttribute('href', `${bookmark}#warehouse-stock`);
});

test('fixture: older Inventory catalog is explicitly unavailable', async ({
  page,
}) => {
  await page.route(`**${root}?**`, (route) => route.fulfill({ status: 404 }));
  await page.goto('/warehouses');
  await connect(page, [...reader, 'inventory.warehouse.write']);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  const main = page.getByRole('main');
  await expect(main.getByText('No warehouses to show.')).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Create warehouse' }),
  ).toHaveCount(0);
  await expect(
    main.getByText('No warehouse layouts in this selection.'),
  ).toHaveCount(0);
});

test('fixture: the warehouse form saves a new name at the read revision', async ({
  page,
}) => {
  let current = { ...row };
  const commands: unknown[] = [];
  await page.route(`**${detail}`, (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      commands.push(body);
      current = { ...current, name: body.name, revision: 2 };
    }
    return route.fulfill({ json: current });
  });
  await page.route(`**${detail}/locations?*`, (route) =>
    route.fulfill({
      json: {
        warehouse_revision: current.revision,
        rows: [],
        next_after: null,
      },
    }),
  );
  await page.goto(bookmark);
  await connect(page, [
    'inventory.warehouse.read',
    'inventory.warehouse.write',
  ]);
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, bookmark);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Edit warehouse' }).click();
  await main.getByLabel('Name', { exact: true }).fill(' Synthetic store ');
  await main.getByRole('button', { name: 'Save' }).click();
  await expect(
    main.getByRole('heading', { name: 'Synthetic store' }),
  ).toBeVisible();
  expect(commands).toEqual([
    { expected_revision: 1, name: 'Synthetic store', active: true },
  ]);
});

test('fixture: stock moves in one step, and a lost answer is sent again unchanged', async ({
  page,
}) => {
  const shelf = '49e7372b-0b8d-4363-b610-99ce38348827';
  const bucket = {
    location_id: location,
    physical: '5',
    reserved: '0',
    available: '5',
  };
  const moves: Record<string, unknown>[] = [];
  await page.route('**/v1/inventory/stock?*', (route) =>
    route.fulfill({
      json: {
        rows: [
          {
            ...bucket,
            warehouse_id: warehouse,
            sku: 'BOOK-1',
            revision: null,
            unit: 'EA',
          },
        ],
        next_after: null,
      },
    }),
  );
  await page.route(`**${detail}**`, (route) => {
    const request = route.request();
    switch (new URL(request.url()).pathname) {
      case detail:
        return route.fulfill({ json: row });
      case `${detail}/locations`:
        return route.fulfill({
          json: {
            warehouse_revision: 1,
            next_after: null,
            rows: [
              { id: location, code: 'GENERAL', name: 'General' },
              { id: shelf, code: 'SHELF', name: 'Shelf' },
            ].map((bin) => ({ ...bin, active: true, parent_id: null })),
          },
        });
      case `${detail}/stock`:
        return route.fulfill({
          json: {
            sku: 'BOOK-1',
            warehouse_id: warehouse,
            revision: null,
            location_id: null,
            unit: 'EA',
            total: { physical: '5', reserved: '0', available: '5' },
            buckets: [bucket],
          },
        });
      case `${detail}/stock-movements`:
        return route.fulfill({ json: { rows: [], next_after: null } });
      case `${detail}/stock-transfers`: {
        const command = request.postDataJSON();
        moves.push(command);
        return moves.length === 1
          ? route.abort('failed')
          : route.fulfill({ json: { movement_id: command.movement_id } });
      }
      default:
        return route.fulfill({ status: 404 });
    }
  });
  await page.goto(bookmark);
  await connect(page, [...reader, 'inventory.warehouse-stock.transfer']);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  const stock = page.getByRole('region', { name: 'Recorded stock' });
  await stock.getByRole('button', { name: 'Show' }).click();
  await stock.getByRole('button', { name: 'Move stock' }).click();
  // The row's location is where the stock comes from.
  await expect(stock.getByLabel('Movement type')).toHaveValue('transfer');
  await expect(stock.getByRole('combobox', { name: /^From/ })).toHaveValue(
    location,
  );
  await stock.getByRole('combobox', { name: /^To/ }).selectOption(shelf);
  await stock.getByLabel('Quantity (whole pieces)').fill('6');
  await stock.getByLabel('Reference').fill('SYNTHETIC');
  await stock.getByRole('button', { name: 'Post movement' }).click();
  await expect(stock.getByText(/that are free at the source/)).toBeVisible();
  expect(moves).toEqual([]);

  await stock.getByLabel('Quantity (whole pieces)').fill('2');
  await stock.getByRole('button', { name: 'Post movement' }).click();
  await expect(stock.getByText(/not confirmed/)).toBeVisible();
  await stock.getByRole('button', { name: 'Try again' }).click();
  await expect(stock.getByText(/The movement had already been/)).toBeVisible();
  expect(moves).toHaveLength(2);
  expect(moves[1]).toEqual(moves[0]);
  expect(moves[0]).toMatchObject({
    source_location_id: location,
    destination_location_id: shelf,
    quantity: '2',
    business_reference: 'SYNTHETIC',
  });
});

test('fixture: a warehouse code may be typed in lower case, and a used one keeps the entries', async ({
  page,
}) => {
  const commands: Record<string, unknown>[] = [];
  await page.route(`**${root}**`, (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({
        json: {
          rows: [row, { ...row, id: location, code: 'B-SIDE' }],
          next_after: null,
        },
      });
    const command = route.request().postDataJSON();
    commands.push(command);
    return commands.length === 1
      ? route.fulfill({ status: 409 })
      : route.fulfill({
          status: 201,
          json: { ...row, id: location, ...command, linked_existing: false },
        });
  });
  await page.goto('/warehouses');
  await connect(page, [
    'inventory.warehouse.read',
    'inventory.warehouse.write',
  ]);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Create warehouse' }).click();
  await main.getByLabel('Code').fill('north 1');
  await main.getByLabel('Name', { exact: true }).fill('North');
  const save = main.getByRole('button', { name: 'Save' });
  await save.click();
  await expect(main.getByText(/Use only letters, digits/)).toBeVisible();
  await main.getByLabel('Code').fill('a-main');
  await save.click();
  await expect(main.getByText(/This code is already used/)).toBeVisible();
  await expect(main.getByLabel('Name', { exact: true })).toHaveValue('North');
  await main.getByLabel('Code').fill('north ');
  await save.click();
  await expect(save).toHaveCount(0);
  expect(commands.map((command) => command['code'])).toEqual([
    'A-MAIN',
    'NORTH',
  ]);
});

test('fixture: the only warehouse opens at once, the breadcrumb leads to the overview', async ({
  page,
}) => {
  await page.route(`**${root}**`, (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).pathname === root
          ? { rows: [row], next_after: null }
          : row,
    }),
  );
  await page.goto('/warehouses');
  await connect(page, [
    'inventory.warehouse.read',
    'inventory.warehouse.write',
  ]);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/warehouses/${warehouse}`));
  await navigateInApp(page, '/warehouses#all');
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Create warehouse' }),
  ).toBeVisible();
});
