import { expect, test, type Page, type Route } from '@playwright/test';
import { openWorkspaceAccess } from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const actor = 'bd0bf80d-d628-4e16-9e90-d5a7c3a8028f';
const warehouse = '49e7372b-0b8d-4363-b610-99ce38348825';
const bin = '49e7372b-0b8d-4363-b610-99ce38348826';
const earlier = '49e7372b-0b8d-4363-b610-99ce38348830';
const detail = `/v1/inventory/warehouses/${warehouse}`;
const bookmark = `/warehouses/${warehouse}?tenant=${tenant}&organization=${organization}`;
const counter = [
  'inventory.warehouse.read',
  'inventory.warehouse-stock.read',
  'inventory.warehouse-stock.count.read',
  'inventory.warehouse-stock.count.record',
  'inventory.warehouse-stock.count.reconcile',
];
const snapshot = { warehouse_revision: 3, stock_revision: 4 };
const recorded = {
  count_id: earlier,
  warehouse_id: warehouse,
  location_id: bin,
  sku: 'NM-FERRULE',
  revision: null,
  unit: 'EA',
  snapshot: { warehouse_revision: 3, stock_revision: 2 },
  expected_physical: '40',
  expected_reserved: '0',
  observed_physical: '40',
  variance: '0',
  reason: 'Cycle count',
  actor,
  recorded_at: '2026-12-01T08:00:00Z',
  status: 'matched',
  movement_id: null,
};

interface Fixture {
  counts: Record<string, unknown>[];
  posts: Record<string, unknown>[];
  puts: Record<string, unknown>[];
  /** Replies to the next count POSTs in order, then the default 201. */
  countReplies: { status: number; json?: object }[];
  deny?: boolean;
}

async function serve(page: Page, fixture: Fixture) {
  await page.route('**/v1/inventory/warehouses/**', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    switch (url.pathname) {
      case detail:
        return route.fulfill({
          json: {
            id: warehouse,
            code: 'CENTRAL',
            name: 'Central stores',
            active: true,
            revision: 3,
            linked_existing: false,
          },
        });
      case `${detail}/locations`:
        return route.fulfill({
          json: {
            warehouse_revision: 3,
            next_after: null,
            rows: [
              {
                id: bin,
                code: 'RACK-01',
                name: 'Ferrule rack',
                active: true,
                parent_id: null,
              },
            ],
          },
        });
      case `${detail}/stock`:
        return route.fulfill({
          json: {
            warehouse_id: warehouse,
            location_id: url.searchParams.get('location_id'),
            sku: url.searchParams.get('sku'),
            revision: url.searchParams.get('revision'),
            unit: 'EA',
            count_snapshot: snapshot,
            total: { physical: '12', reserved: '2', available: '10' },
            buckets: [
              {
                location_id: url.searchParams.get('location_id'),
                physical: '12',
                reserved: '2',
                available: '10',
              },
            ],
          },
        });
      case `${detail}/stock-movements`:
        return route.fulfill({ json: { rows: [], next_after: null } });
      case `${detail}/stock-counts`: {
        if (request.method() === 'GET')
          return route.fulfill(
            fixture.deny
              ? { status: 403 }
              : {
                  json: { rows: fixture.counts, next_after: null },
                },
          );
        const body = request.postDataJSON() as Record<string, unknown>;
        fixture.posts.push(body);
        const reply = fixture.countReplies.shift();
        if (reply) return route.fulfill(reply);
        const { count_id, location_id, sku, observed_physical, reason } = body;
        const count = {
          count_id,
          warehouse_id: warehouse,
          location_id,
          sku,
          revision: null,
          unit: 'EA',
          snapshot,
          expected_physical: '12',
          expected_reserved: '2',
          observed_physical,
          variance: String(Number(observed_physical) - 12),
          reason,
          actor,
          recorded_at: '2026-12-15T09:00:00Z',
          status: observed_physical === '12' ? 'matched' : 'discrepancy',
          movement_id: null,
        };
        fixture.counts.push(count);
        return route.fulfill({ status: 201, json: count });
      }
      default: {
        const reconcile = new RegExp(
          `^${detail}/stock-counts/([0-9a-f-]{36})/reconciliation$`,
        ).exec(url.pathname);
        if (reconcile && request.method() === 'PUT') {
          const body = request.postDataJSON() as {
            movement_id: string;
            reason: string;
          };
          fixture.puts.push(body);
          const count = fixture.counts.find(
            (row) => row['count_id'] === reconcile[1],
          );
          if (!count) return route.fulfill({ status: 404 });
          count['status'] = 'reconciled';
          count['movement_id'] = body.movement_id;
          return route.fulfill({
            status: 201,
            json: {
              kind: 'stock-count-adjustment',
              movement_id: body.movement_id,
              count_id: reconcile[1],
              warehouse_id: warehouse,
              location_id: bin,
              sku: count['sku'],
              revision: null,
              unit: 'EA',
              snapshot,
              recorded_at: '2026-12-15T09:05:00Z',
              actor,
              reason: body.reason,
              warehouse_delta: count['variance'],
              before: { physical: '12', reserved: '2', available: '10' },
              after: { physical: '10', reserved: '2', available: '8' },
            },
          });
        }
        return route.fulfill({ status: 404 });
      }
    }
  });
}

async function connect(page: Page, permissions: string[]) {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions,
            tenant_name: 'Synthetic Works',
            organization_name: 'Operations',
          },
        ],
      },
    }),
  );
  await page.goto(bookmark);
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic-stock-counter');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  await expect(page).toHaveURL(bookmark);
  await page.getByRole('link', { name: 'Stock counts', exact: true }).click();
  return page.getByRole('region', { name: 'Stock counts' });
}

function fixture(): Fixture {
  return {
    counts: [{ ...recorded }],
    posts: [],
    puts: [],
    countReplies: [],
  };
}

async function countBin(section: ReturnType<Page['getByRole']>) {
  await section.getByText('Count a location').click();
  await section
    .getByLabel('Location to count')
    .selectOption({ label: 'RACK-01 · Ferrule rack' });
  await section.getByLabel('Article number').fill('NM-FERRULE');
  await section.getByRole('button', { name: 'Enter count' }).click();
  await section.getByLabel('Counted quantity (whole pieces)').fill('10');
  // Whoever counts does not see what should lie there.
  await expect(section.getByText(/\b12\b/)).toHaveCount(0);
  await section.getByLabel('Reason').fill('Cycle count');
  await section.getByRole('button', { name: 'Record count' }).dblclick();
}

test('fixture: count a bin, record it against the snapshot and post the reviewed adjustment', async ({
  page,
}) => {
  const state = fixture();
  await serve(page, state);
  const section = await connect(page, counter);
  await expect(
    section.getByRole('table', { name: 'Recorded counts, newest first' }),
  ).toContainText('Matches');

  await countBin(section);
  await expect(section.getByText('The count is recorded.')).toBeVisible();
  expect(state.posts).toHaveLength(1);
  expect(state.posts[0]).toEqual({
    count_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    location_id: bin,
    sku: 'NM-FERRULE',
    revision: null,
    unit: 'EA',
    snapshot,
    observed_physical: '10',
    reason: 'Cycle count',
  });
  const result = section.locator('dl').first();
  await expect(result).toContainText('-2 EA');
  await expect(result).toContainText('Discrepancy');

  // Recording changes no stock; adjusting is a second step.
  expect(state.puts).toHaveLength(0);
  await section.getByRole('button', { name: 'Adjust stock' }).first().click();
  await expect(
    section.getByRole('heading', { name: 'Adjust stock for this count' }),
  ).toBeFocused();
  await expect(
    section.getByText('The stock on this location changes by -2 pieces'),
  ).toBeVisible();
  await section
    .locator('#stock-count-adjust-reason')
    .fill('Cycle count difference');
  await section.getByRole('button', { name: 'Post adjustment' }).click();
  await expect(section.getByText('The stock is adjusted.')).toBeVisible();
  expect(state.puts).toEqual([
    {
      movement_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      reason: 'Cycle count difference',
    },
  ]);
  await expect(section.getByText('Stock after')).toBeVisible();
  await expect(
    section.getByRole('table', { name: 'Recorded counts, newest first' }),
  ).toContainText('Adjusted');
});

test('fixture: a correction hands its article and place over to the count', async ({
  page,
}) => {
  await serve(page, fixture());
  const section = await connect(page, counter);
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `${bookmark}&count=NM-FERRULE&place=${bin}#warehouse-counts`);
  await expect(section.getByLabel('Article number')).toHaveValue('NM-FERRULE');
  await expect(section.getByLabel('Location to count')).toHaveValue(bin);
});

test('fixture: an uncertain count retries identically and a stale snapshot asks for a recount', async ({
  page,
}) => {
  const state = fixture();
  state.countReplies.push(
    { status: 503 },
    { status: 409, json: { code: 'stale_snapshot' } },
  );
  await serve(page, state);
  const section = await connect(page, counter);
  await countBin(section);
  await expect(
    section.getByText('It is not confirmed whether this was saved.'),
  ).toBeVisible();
  await section.getByRole('button', { name: 'Try again' }).click();
  await expect(
    section.getByText(
      'The stock on this location has changed in the meantime.',
    ),
  ).toBeVisible();
  expect(state.posts).toHaveLength(2);
  expect(state.posts[1]).toEqual(state.posts[0]);
  // The stale read is gone; a new count starts from a fresh stock read.
  await expect(
    section.getByLabel('Counted quantity (whole pieces)'),
  ).toHaveCount(0);
  await expect(
    section.getByRole('button', { name: 'Enter count' }),
  ).toBeVisible();
});

test('fixture: reading counts alone offers no count and no adjustment', async ({
  page,
}) => {
  const state = fixture();
  state.counts.push({
    ...recorded,
    count_id: '49e7372b-0b8d-4363-b610-99ce38348831',
    observed_physical: '38',
    variance: '-2',
    status: 'discrepancy',
  });
  await serve(page, state);
  const section = await connect(page, [
    'inventory.warehouse.read',
    'inventory.warehouse-stock.count.read',
  ]);
  await expect(section.getByRole('table')).toContainText('Discrepancy');
  await expect(section.getByText('Count a location')).toHaveCount(0);
  await expect(
    section.getByRole('button', { name: 'Adjust stock' }),
  ).toHaveCount(0);
});

test('fixture: Inventory denying count reads is shown as denied, not as no counts', async ({
  page,
}) => {
  const state = fixture();
  state.deny = true;
  await serve(page, state);
  const section = await connect(page, counter);
  await expect(
    section.getByText('Your role cannot see the stock counts.'),
  ).toBeVisible();
  await expect(
    section.getByText('No counts are recorded for this warehouse yet.'),
  ).toHaveCount(0);
});
