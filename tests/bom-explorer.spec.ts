import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { connectBomPlanner } from './support/bom-planner';
import {
  applyPageFilters,
  enterWorkspaceGoal,
  openPageFilters,
  openWorkspaceSearch,
  searchPage,
} from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';

test('shared BOM filters preserve the global search and reset owner pagination', async ({
  page,
}) => {
  const reads: Record<string, string>[] = [];
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: [
              'manufacturing.plan.read',
              'manufacturing.bom-revision.draft',
            ],
          },
        ],
      },
    }),
  );
  await page.route('**/v1/manufacturing/boms?*', (route) => {
    const query = new URL(route.request().url()).searchParams;
    reads.push(Object.fromEntries(query));
    const revision = query.has('after_revision') ? 'B' : 'A';
    const drafts = query.get('status') === 'draft';
    return route.fulfill({
      json: {
        items: [
          {
            sku: 'FRAME',
            revision,
            identifier: `FRAME/${revision}`,
            name: 'Frame',
            status: drafts ? 'draft' : 'released',
            source: 'authored',
            version: 1,
            line_count: 1,
            usage: 'top_level',
          },
          // A second article: the search shows the list, not one hit.
          ...(drafts
            ? []
            : [
                {
                  sku: 'SUBFRAME',
                  revision: 'A',
                  identifier: 'SUBFRAME/A',
                  name: 'Subframe',
                  status: 'released',
                  source: 'authored',
                  version: 1,
                  line_count: 1,
                  usage: 'top_level',
                },
              ]),
        ],
        next_after:
          drafts && revision === 'A'
            ? { key: 'frame', sku: 'FRAME', revision: 'A' }
            : null,
      },
    });
  });

  await connectBomPlanner(page, 'synthetic-bom-fixture');
  await enterWorkspaceGoal(page, 'Find BOMs frame');
  const directory = page.getByRole('region', { name: 'BOM directory' });
  await expect(
    directory.getByRole('link', { name: 'FRAME A', exact: true }),
  ).toBeVisible();
  // The directory lends its filters to the central search.
  const filters = await openPageFilters(page);
  await filters.getByLabel('Status').selectOption('draft');
  await filters.getByLabel('Valid on').fill('2030-01-02');
  await filters.getByLabel('Sort by').selectOption('name');
  await applyPageFilters(page);

  const defaults = { q: 'frame', limit: '10', status: 'all', sort: 'sku' };
  const filtered = {
    ...defaults,
    status: 'draft',
    sort: 'name',
    as_of: '2030-01-02',
  };
  await expect.poll(() => reads.at(-1)).toEqual(filtered);
  // The status is part of the address, for a reload and the way back.
  await expect(page).toHaveURL(/[?&]status=draft(?:&|$)/);
  await directory.getByRole('button', { name: 'Next page' }).click();
  await expect(directory.getByRole('link', { name: 'FRAME B' })).toBeVisible();
  expect(reads.at(-1)).toEqual({
    ...filtered,
    after_key: 'frame',
    after_sku: 'FRAME',
    after_revision: 'A',
  });

  await directory
    .getByRole('button', { name: /Remove filter: Status/ })
    .press('Enter');
  await expect(
    directory.getByRole('link', { name: 'FRAME A', exact: true }),
  ).toBeVisible();
  expect(reads.at(-1)).toEqual({ ...filtered, status: 'all' });
  const clear = directory.getByRole('button', { name: 'Clear filters' });
  await expect(clear).toBeFocused();
  // The search text is a chip too, so clearing starts the directory afresh.
  await clear.press('Enter');
  const { q: _cleared, ...unfiltered } = defaults;
  await expect.poll(() => reads.at(-1)).toEqual(unfiltered);
  // Cleared means cleared: no filter stays behind.
  await expect(
    directory.getByRole('list', { name: 'Active filters' }),
  ).toHaveCount(0);

  await expect(await openWorkspaceSearch(page)).toHaveValue('');
  await searchPage(page, 'gear');
  await expect(page).toHaveURL(/[?&]q=gear(?:&|$)/);
  await expect.poll(() => reads.at(-1)).toEqual({ ...defaults, q: 'gear' });
  await expect(await openWorkspaceSearch(page)).toHaveValue('gear');
});

test('the list names each article once, and Enter opens the only one found', async ({
  page,
}) => {
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: ['manufacturing.plan.read'],
          },
        ],
      },
    }),
  );
  const row = (sku: string, revision: string, status = 'released') => ({
    sku,
    revision,
    identifier: `${sku}/${revision}`,
    name: sku.toLowerCase(),
    status,
    source: 'authored',
    version: 1,
    line_count: 1,
    usage: 'top_level',
  });
  await page.route('**/v1/manufacturing/boms?*', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    return route.fulfill({
      json: {
        items: [
          row('FRAME', 'draft', 'draft'),
          row('FRAME', 'v2.0'),
          row('FRAME', 'v1.0'),
          ...(q === 'frame' ? [] : [row('MOTOR', 'v1.0')]),
        ],
        next_after: null,
      },
    });
  });
  await connectBomPlanner(page, 'synthetic-bom-fixture');
  await enterWorkspaceGoal(page, 'Find BOMs o');
  const directory = page.getByRole('region', { name: 'BOM directory' });
  const frame = directory.getByRole('row', { name: /FRAME/ });
  await expect(frame).toHaveCount(1);
  await expect(frame.getByRole('link', { name: 'FRAME v2.0' })).toBeVisible();
  await expect(frame).toContainText(/More versions:\s*v1\.0\s*Draft/);
  await searchPage(page, 'frame');
  await expect(page).toHaveURL(/\/manufacturing\/boms\/FRAME\/v2\.0/);
});

test('BOM navigation respects scope and shows incomplete usage separately from an empty result', async ({
  page,
}) => {
  let whereReads = 0;
  const methods: string[] = [];
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: ['manufacturing.plan.read'],
          },
        ],
      },
    }),
  );
  await page.route('**/v1/manufacturing/**', (route) => {
    methods.push(route.request().method());
    const url = new URL(route.request().url());
    if (url.pathname === '/v1/manufacturing/boms') {
      expect(url.searchParams.get('q')).toBe('frame');
      return route.fulfill({
        json: {
          items: [
            {
              sku: 'FRAME',
              revision: 'A',
              identifier: 'FRAME/A',
              name: 'Frame',
              status: 'released',
              source: 'seeded',
              version: 0,
              line_count: 1,
              usage: 'top_level',
            },
          ],
          next_after: null,
        },
      });
    }
    if (url.pathname === '/v1/manufacturing/boms/FRAME/A') {
      return route.fulfill({
        json: {
          sku: 'FRAME',
          revision: 'A',
          identifier: 'FRAME/A',
          name: 'Frame',
          status: 'released',
          source: 'seeded',
          version: 0,
          line_count: 1,
          lines: [
            {
              position: 1,
              sku: 'SCREW',
              name: 'Screw',
              kind: 'component',
              pieces: 2,
              quantity: { value: '2', unit: 'EA' },
              unit: 'EA',
            },
          ],
        },
      });
    }
    if (url.pathname === '/v1/manufacturing/explosions') {
      // Without article access the workbench reads no costs.
      expect(url.searchParams.get('include')).toBeNull();
      const screw = {
        sku: 'SCREW',
        name: 'Screw',
        quantity: '2',
        unit: 'EA',
      };
      return route.fulfill({
        json: {
          root: {
            sku: 'FRAME',
            revision: 'A',
            identifier: 'FRAME/A',
            name: 'Frame',
          },
          basis: 'gross',
          tree: [
            {
              ...screw,
              kind: 'component',
              path: 'FRAME/A>SCREW',
              level: 1,
              pieces_per_parent: 2,
              quantity_per_parent: { value: '2', unit: 'EA' },
              children: [],
            },
          ],
          materials: [screw],
          assemblies: [],
          unit: 'EA',
          quantity: '1',
          as_of: url.searchParams.get('as_of'),
          depth: 1,
          edges: 1,
        },
      });
    }
    expect(url.pathname).toBe('/v1/manufacturing/where-used/SCREW');
    whereReads++;
    expect(url.searchParams.get('limit')).toBe('25');
    const incomplete = url.searchParams.get('mode') === 'paths';
    return route.fulfill({
      json: {
        mode: url.searchParams.get('mode'),
        component: 'SCREW',
        complete: !incomplete,
        incomplete_reason: incomplete ? 'depth_limit' : undefined,
        items: [],
        next_after: null,
      },
    });
  });

  await connectBomPlanner(page, 'synthetic-bom-fixture');
  await enterWorkspaceGoal(page, 'Find BOMs frame');
  await page.getByRole('link', { name: 'FRAME A', exact: true }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Frame', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create draft' })).toHaveCount(
    0,
  );
  await page
    .getByRole('link', { name: 'Where used', exact: true })
    .last()
    .press('Enter');
  await expect(
    page.getByText(
      'There are more results than can be shown. This list is incomplete.',
    ),
  ).toBeVisible();
  await expect(
    page.getByText('Not used anywhere in this selection.'),
  ).toHaveCount(0);
  await expect(page.getByText('depth_limit')).toHaveCount(0);
  await page.getByLabel('Show', { exact: true }).selectOption('direct');
  await page
    .getByRole('button', { name: 'Search', exact: true })
    .press('Enter');
  await expect(
    page.getByText('Not used anywhere in this selection.'),
  ).toBeVisible();
  await expect(page.getByText('depth_limit')).toHaveCount(0);
  // One page needs no buttons for others.
  await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0);
  const accessibility = await new AxeBuilder({ page })
    .include('main')
    .analyze();
  expect(accessibility.violations).toEqual([]);

  const selection = new URLSearchParams({
    tenant,
    organization: 'd4cda379-d0c5-457d-aa95-d16c3066ac99',
  });
  await page.evaluate((target) => {
    window.history.pushState(null, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, `/manufacturing/boms/where-used/SCREW?${selection}`);
  await expect(
    page.getByText(
      /This link belongs to a company where you may not open this/,
    ),
  ).toBeVisible();
  expect(whereReads).toBe(2);
  expect(methods.every((method) => method === 'GET')).toBe(true);
});
