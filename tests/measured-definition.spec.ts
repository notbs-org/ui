import { expect, test, type Page, type Route } from '@playwright/test';
import { navigateInApp } from './support/administration';
import { openFixtureWorkspace, scope } from './support/fixture';
import { searchPage } from './support/workspace-search';

const actor = '00000000-0000-4000-8000-000000000501';
const pin = (
  sku: string,
  revision: string | null,
  role: string,
  article: number,
  increment: string,
) => ({
  item: { sku, revision },
  role,
  article_id: `00000000-0000-4000-8000-00000000060${article}`,
  unit_roles_revision: 1,
  stock_increment: { value: increment, unit: 'KG' },
});
const definition = {
  sku: 'NM-GRANULATE',
  revision: 'R1',
  released_by: actor,
  materials: [
    pin('NM-PELLETS', null, 'input', 1, '0.125'),
    pin('NM-GRANULATE', 'R1', 'good_output', 2, '1'),
    pin('NM-FINES', null, 'stockable_residue', 3, '0.5'),
  ],
};
const path = '/v1/manufacturing/measured-definitions/NM-GRANULATE/R1';

async function open(
  page: Page,
  baseURL: string | undefined,
  permissions: string[],
  respond: (route: Route, url: URL) => Promise<void> | undefined,
  other?: (route: Route, url: URL) => Promise<void> | undefined,
) {
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['manufacturing.plan.read', ...permissions],
    (route, url) => {
      if (url.pathname.startsWith('/v1/manufacturing/measured-'))
        return respond(route, url);
      const handled = other?.(route, url);
      if (handled) return handled;
      // The module opens on the BOM explorer.
      if (url.pathname === '/v1/manufacturing/boms')
        return route.fulfill({ json: { items: [], next_after: null } });
      return undefined;
    },
  );
  const modules = page.getByRole('navigation', { name: 'Modules' });
  await modules
    .getByRole('link', { name: 'Manufacturing', exact: true })
    .click();
  await expect(page).toHaveURL(/\/manufacturing\/boms(?:\?|$)/);
  // The page is reached by its address: too rare for a place in the menu.
  await expect(
    modules.getByRole('link', { name: 'Material needs by weight' }),
  ).toHaveCount(0);
  if (permissions.includes('manufacturing.measured-run.read')) {
    await navigateInApp(page, '/manufacturing/measured');
    await expect(
      page.getByRole('heading', { name: 'Material needs by weight' }).first(),
    ).toBeVisible();
  }
  return {
    panel: page.getByRole('region', { name: 'Material needs by weight' }),
    unexpected,
  };
}

test('fixture: a measured definition is read and previews its gross input without writing', async ({
  page,
  baseURL,
}) => {
  const bodies: unknown[] = [];
  const { panel, unexpected } = await open(
    page,
    baseURL,
    ['manufacturing.measured-run.read'],
    (route, url) => {
      const method = route.request().method();
      if (method === 'GET' && url.pathname === path)
        return route.fulfill({ json: definition });
      if (
        method === 'POST' &&
        url.pathname === `${path}/requirements:preview`
      ) {
        const body = route.request().postDataJSON();
        bodies.push(body);
        if (body.target_output.value === '70.5')
          return route.fulfill({ status: 422 });
        return route.fulfill({
          json: {
            definition_sku: 'NM-GRANULATE',
            definition_revision: 'R1',
            planned_yield: '0.7',
            target_output: body.target_output,
            input: definition.materials[0],
            gross_input: { value: '101.5', unit: 'KG' },
            rounded_up: true,
          },
        });
      }
      return route.fulfill({ status: 404 });
    },
  );
  await searchPage(page, 'NM-GRANULATE R1');
  const table = panel.getByRole('table', {
    name: 'Materials',
  });
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(table.getByRole('row', { name: /NM-PELLETS/ })).toContainText(
    'Input',
  );
  await expect(table.getByRole('row', { name: /NM-PELLETS/ })).toContainText(
    'no revision',
  );
  await expect(table.getByRole('row', { name: /NM-FINES/ })).toContainText(
    '0.5 kg',
  );

  const target = panel.getByLabel('Good quantity wanted (kg)');
  await target.fill('0');
  await panel.getByRole('button', { name: 'Calculate input' }).click();
  await expect(panel).toContainText('Enter a quantity in kg above 0');
  expect(bodies).toEqual([]);

  await target.fill('70.5');
  await panel.getByRole('button', { name: 'Calculate input' }).click();
  await expect(panel).toContainText('This quantity is not possible');

  await target.fill('71');
  await panel.getByRole('button', { name: 'Calculate input' }).click();
  await expect(panel).toContainText('101.5 kg');
  await expect(panel).toContainText('Rounded up to the next possible step');
  await expect(panel).toContainText('70%');
  expect(bodies.at(-1)).toEqual({ target_output: { value: '71', unit: 'KG' } });
  expect(unexpected).toEqual([]);
});

test('fixture: missing, mismatched and yield-less measured definitions stay distinct', async ({
  page,
  baseURL,
}) => {
  const replies: Parameters<Route['fulfill']>[0][] = [
    { status: 404 },
    // Another revision is not the requested definition.
    { json: { ...definition, revision: 'R2' } },
    { json: definition },
  ];
  const { panel } = await open(
    page,
    baseURL,
    ['manufacturing.measured-run.read'],
    (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 409 })
        : route.fulfill(replies.shift() ?? { status: 503 }),
  );
  // Each read is a new search; the same text twice is one search.
  const texts = ['nm-granulate r1', 'NM-GRANULATE R1', 'nm-granulate R1'];
  const read = () => searchPage(page, texts.shift() ?? 'NM-granulate r1');
  await searchPage(page, 'NM-GRANULATE');
  await expect(panel).toContainText('Search for the article no.');
  await read();
  await expect(panel).toContainText('Nothing is released');
  await read();
  await expect(panel).toContainText('does not match the search');
  await expect(panel.getByRole('table')).toHaveCount(0);
  await read();
  await expect(panel.getByRole('table')).toBeVisible();
  await panel.getByLabel('Good quantity wanted (kg)').fill('70');
  await panel.getByRole('button', { name: 'Calculate input' }).click();
  await expect(panel).toContainText('No yield has been entered');
});

test('fixture: without the measured read grant the panel is absent', async ({
  page,
  baseURL,
}) => {
  const { panel } = await open(page, baseURL, [], (route) =>
    route.fulfill({ json: definition }),
  );
  await expect(panel).toHaveCount(0);
});

test('fixture: a missing planned yield is set explicitly once and then used by the preview', async ({
  page,
  baseURL,
}) => {
  const writes: unknown[] = [];
  let stored: string | null = null;
  const { panel } = await open(
    page,
    baseURL,
    ['manufacturing.measured-run.read', 'manufacturing.measured-run.release'],
    (route, url) => {
      const method = route.request().method();
      if (method === 'GET') return route.fulfill({ json: definition });
      if (method === 'PUT' && url.pathname === `${path}/planned-yield`) {
        const body = route.request().postDataJSON();
        writes.push(body);
        if (writes.length === 1) return route.fulfill({ status: 503 });
        stored = body.planned_yield;
        return route.fulfill({ status: 201, json: body });
      }
      if (!stored) return route.fulfill({ status: 409 });
      return route.fulfill({
        json: {
          definition_sku: 'NM-GRANULATE',
          definition_revision: 'R1',
          planned_yield: stored,
          target_output: { value: '70', unit: 'KG' },
          input: definition.materials[0],
          gross_input: { value: '100', unit: 'KG' },
          rounded_up: false,
        },
      });
    },
  );
  await searchPage(page, 'NM-GRANULATE R1');
  await panel.getByLabel('Good quantity wanted (kg)').fill('70');
  const preview = panel.getByRole('button', { name: 'Calculate input' });
  await preview.click();
  await expect(panel).toContainText('No yield has been entered');

  const yieldInput = panel.getByLabel(/^Planned yield/);
  await expect(yieldInput).toHaveAccessibleDescription(
    /cannot be changed afterwards/,
  );
  await yieldInput.fill('70%');
  const save = panel.getByRole('button', { name: 'Save planned yield' });
  await save.click();
  await expect(panel).toContainText('Enter a number above 0');
  expect(writes).toEqual([]);

  await yieldInput.fill('0.7');
  await save.click();
  await expect(panel).toContainText('Manufacturing could not be reached');
  await save.click();
  await expect(panel).toContainText('Planned yield saved.');
  expect(writes).toEqual([{ planned_yield: '0.7' }, { planned_yield: '0.7' }]);
  await expect(save).toHaveCount(0);

  await preview.click();
  await expect(panel).toContainText('100 kg');
  await expect(panel).toContainText('No rounding was needed.');
});

test('fixture: without the release grant no planned yield is offered', async ({
  page,
  baseURL,
}) => {
  const { panel } = await open(
    page,
    baseURL,
    ['manufacturing.measured-run.read'],
    (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: definition })
        : route.fulfill({ status: 409 }),
  );
  await searchPage(page, 'NM-GRANULATE R1');
  await panel.getByLabel('Good quantity wanted (kg)').fill('70');
  await panel.getByRole('button', { name: 'Calculate input' }).click();
  await expect(panel).toContainText('No yield has been entered');
  await expect(
    panel.getByRole('button', { name: 'Save planned yield' }),
  ).toHaveCount(0);
});

const warehouse = {
  id: '00000000-0000-4000-8000-000000000701',
  code: 'MILL',
  name: 'Mill warehouse',
  active: true,
  revision: 1,
  linked_existing: false,
};

test('fixture: a measured run records exact actuals once and reads back by run ID', async ({
  page,
  baseURL,
}) => {
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  let saved: Record<string, unknown> | null = null;
  const { panel } = await openWithWarehouses(
    page,
    baseURL,
    ['manufacturing.measured-run.read', 'manufacturing.measured-run.complete'],
    (route, url) => {
      const method = route.request().method();
      if (method === 'GET' && url.pathname === path)
        return route.fulfill({ json: definition });
      const runPath =
        /^\/v1\/manufacturing\/measured-runs\/([^/]+)\/completion$/.exec(
          url.pathname,
        );
      if (runPath && method === 'POST') {
        const body = route.request().postDataJSON();
        posts.push({ path: url.pathname, body });
        if (posts.length === 1) return route.fulfill({ status: 503 });
        saved = completion(runPath[1] ?? '', body);
        return route.fulfill({ status: 201, json: saved });
      }
      if (runPath && method === 'GET')
        return saved && url.pathname === posts.at(-1)?.path
          ? route.fulfill({ json: saved })
          : route.fulfill({ status: 404 });
      return route.fulfill({ status: 409 });
    },
  );
  await searchPage(page, 'NM-GRANULATE R1');
  const run = panel.getByRole('form', { name: 'Record a finished run' });
  // The only warehouse is taken without asking.
  await expect(run.getByLabel('Warehouse for the run')).toHaveCount(0);
  await run.getByLabel(/NM-PELLETS/).fill('100.1');
  await run.getByLabel(/NM-GRANULATE/).fill('70');
  await run.getByLabel(/NM-FINES/).fill('25.5');
  // 100.1 is not a multiple of the 0.125 kg pellet increment.
  await expect(run).toContainText('Does not fit these steps');
  await run.getByLabel(/NM-PELLETS/).fill('100.125');
  await expect(run).not.toContainText('Does not fit these steps');
  await expect(run).toContainText('Unexplained difference: 4.625 kg');

  const record = run.getByRole('button', { name: 'Save quantities' });
  await record.click();
  await expect(run).toContainText('It is not certain whether');
  await record.click();
  await expect(
    panel.getByRole('status').filter({ hasText: 'Saved as run' }),
  ).toBeVisible();
  expect(posts).toHaveLength(2);
  expect(posts[0]?.path).toBe(posts[1]?.path);
  expect(posts[1]?.body).toEqual({
    definition_sku: 'NM-GRANULATE',
    definition_revision: 'R1',
    warehouse_id: warehouse.id,
    inputs: [
      {
        item: { sku: 'NM-PELLETS', revision: null },
        quantity: { value: '100.125', unit: 'KG' },
      },
    ],
    good_output: { value: '70', unit: 'KG' },
    stockable_residues: [
      {
        item: { sku: 'NM-FINES', revision: null },
        quantity: { value: '25.5', unit: 'KG' },
      },
    ],
    unexplained_variance: { value: '4.625', unit: 'KG' },
  });
  const actuals = panel.getByRole('table', { name: /Weighed quantities/ });
  await expect(actuals).toContainText('100.125');
  await expect(actuals).toContainText('4.625');

  // The recorded run reads back by its ID.
  await panel.getByRole('button', { name: 'Record another run' }).click();
  await expect(actuals).toHaveCount(0);
  const runId = posts[1]?.path.split('/')[4] ?? '';
  await panel.getByLabel('Run ID').fill(runId);
  await panel.getByRole('button', { name: 'Open saved run' }).click();
  await expect(actuals).toContainText('25.5');
  await panel.getByLabel('Run ID').fill('not-a-run');
  await panel.getByRole('button', { name: 'Open saved run' }).click();
  await expect(panel).toContainText(
    'Enter the whole run ID, as shown after saving.',
  );
});

test('fixture: without the completion grant no measured run is recorded', async ({
  page,
  baseURL,
}) => {
  const { panel } = await openWithWarehouses(
    page,
    baseURL,
    ['manufacturing.measured-run.read'],
    (route) => route.fulfill({ json: definition }),
  );
  await searchPage(page, 'NM-GRANULATE R1');
  await expect(panel.getByRole('table').first()).toBeVisible();
  await expect(
    panel.getByRole('form', { name: 'Record a finished run' }),
  ).toHaveCount(0);
  await expect(
    panel.getByRole('button', { name: 'Open saved run' }),
  ).toBeVisible();
});

function completion(runId: string, body: Record<string, unknown>) {
  const quantity = (sku: string) => {
    if (sku === 'NM-GRANULATE') return body['good_output'];
    const entries = [
      ...(body['inputs'] as { item: { sku: string }; quantity: unknown }[]),
      ...(body['stockable_residues'] as {
        item: { sku: string };
        quantity: unknown;
      }[]),
    ];
    return entries.find((entry) => entry.item.sku === sku)?.quantity;
  };
  return {
    run_id: runId,
    tenant_id: scope.tenant_id,
    organization_id: scope.organization_id,
    warehouse_id: body['warehouse_id'],
    recorded_by: actor,
    definition_sku: 'NM-GRANULATE',
    definition_revision: 'R1',
    materials: definition.materials.map((pin) => ({
      pin,
      quantity: quantity(pin.item.sku),
    })),
    unexplained_variance: body['unexplained_variance'],
  };
}

async function openWithWarehouses(
  page: Page,
  baseURL: string | undefined,
  permissions: string[],
  respond: (route: Route, url: URL) => Promise<void> | undefined,
) {
  return open(
    page,
    baseURL,
    ['inventory.warehouse.read', ...permissions],
    respond,
    (route, url) =>
      url.pathname === '/v1/inventory/warehouses'
        ? route.fulfill({ json: { rows: [warehouse], next_after: null } })
        : undefined,
  );
}

test('fixture: a recorded run is posted to stock only on request and shows exact balances', async ({
  page,
  baseURL,
}) => {
  const runId = '00000000-0000-4000-8000-000000000801';
  const recorded = completion(runId, {
    warehouse_id: warehouse.id,
    inputs: [
      { item: { sku: 'NM-PELLETS' }, quantity: { value: '100', unit: 'KG' } },
    ],
    good_output: { value: '70', unit: 'KG' },
    stockable_residues: [
      { item: { sku: 'NM-FINES' }, quantity: { value: '25.5', unit: 'KG' } },
    ],
    unexplained_variance: { value: '4.5', unit: 'KG' },
  });
  const postingPath = `/v1/inventory/measured-runs/${runId}/posting`;
  const posts: string[] = [];
  let posted = false;
  const { panel } = await openWithWarehouses(
    page,
    baseURL,
    [
      'manufacturing.measured-run.read',
      'inventory.measured-run.read',
      'inventory.measured-run.post',
    ],
    (route, url) =>
      url.pathname === path
        ? route.fulfill({ json: definition })
        : route.fulfill({ json: recorded }),
  );
  await page.route(`**${postingPath}`, (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      posts.push(route.request().postData() ?? '');
      if (posts.length === 1) return route.fulfill({ status: 409 });
      posted = true;
    }
    return posted
      ? route.fulfill({
          status: method === 'POST' ? 201 : 200,
          json: {
            run_id: runId,
            posting_id: '00000000-0000-4000-8000-000000000802',
            warehouse_id: warehouse.id,
            posted_at: '2026-12-15T10:00:00Z',
            posted_by: actor,
            definition_sku: 'NM-GRANULATE',
            definition_revision: 'R1',
            movements: recorded.materials.map((material, index) => ({
              movement_id: `00000000-0000-4000-8000-00000000090${index}`,
              material,
            })),
            unexplained_variance: recorded.unexplained_variance,
          },
        })
      : route.fulfill({ status: 404 });
  });
  await page.route('**/v1/inventory/warehouses/*/exact-stock?*', (route) => {
    const sku = new URL(route.request().url()).searchParams.get('sku');
    if (sku === 'NM-FINES' && !posted) return route.fulfill({ status: 404 });
    const increment = definition.materials.find(
      (pin) => pin.item.sku === sku,
    )?.stock_increment;
    return route.fulfill({
      json: {
        on_hand: { value: posted ? '150' : '250', unit: 'KG' },
        available: { value: posted ? '140' : '240', unit: 'KG' },
        increment,
      },
    });
  });
  await searchPage(page, 'NM-GRANULATE R1');
  await panel.getByLabel('Run ID').fill(runId);
  await panel.getByRole('button', { name: 'Open saved run' }).click();

  const posting = panel.getByRole('region', { name: 'Stock booking' });
  await expect(posting).toContainText('not booked into stock yet');
  const balances = posting.getByRole('table', {
    name: 'Stock in the warehouse of the run',
  });
  await expect(balances.getByRole('row', { name: /NM-FINES/ })).toContainText(
    'No stock',
  );
  await expect(balances.getByRole('row', { name: /NM-PELLETS/ })).toContainText(
    '240 kg',
  );
  const post = posting.getByRole('button', { name: 'Book stock' });
  await expect(post).toHaveAccessibleDescription(/nothing is booked/);
  await post.click();
  await expect(posting).toContainText('not enough free stock');
  expect(posts).toEqual(['']);

  await page.getByRole('button', { name: 'Open saved run' }).click();
  await expect(posting).toContainText('not booked into stock yet');
  await posting.getByRole('button', { name: 'Book stock' }).click();
  await expect(posting).toContainText('Booked into stock on');
  const movements = posting.getByRole('table', { name: 'Booked movements' });
  await expect(
    movements.getByRole('row', { name: /NM-PELLETS/ }),
  ).toContainText('Out');
  await expect(movements.getByRole('row', { name: /NM-FINES/ })).toContainText(
    'In',
  );
  await expect(balances.getByRole('row', { name: /NM-PELLETS/ })).toContainText(
    '140 kg',
  );
  await expect(posting.getByRole('button', { name: 'Book stock' })).toHaveCount(
    0,
  );
});

test('fixture: an absent definition is released explicitly with named materials', async ({
  page,
  baseURL,
}) => {
  const puts: unknown[] = [];
  let released = false;
  const { panel } = await open(
    page,
    baseURL,
    ['manufacturing.measured-run.read', 'manufacturing.measured-run.release'],
    (route, url) => {
      const method = route.request().method();
      if (url.pathname !== path) return route.fulfill({ status: 404 });
      if (method === 'PUT') {
        puts.push(route.request().postDataJSON());
        if (puts.length === 1) return route.fulfill({ status: 422 });
        released = true;
        return route.fulfill({ status: 201, json: definition });
      }
      return released
        ? route.fulfill({ json: definition })
        : route.fulfill({ status: 404 });
    },
  );
  await searchPage(page, 'NM-GRANULATE R1');
  await expect(panel).toContainText('Nothing is released');
  const form = panel.getByRole('form', { name: /Release this revision/ });
  await form.getByLabel('Input article no. 1').fill('NM-GRANULATE');
  const submit = form.getByRole('button', { name: 'Release revision' });
  await expect(submit).toHaveAccessibleDescription(/cannot be changed/);
  await submit.click();
  await expect(form).toContainText('each article no. only once');
  expect(puts).toEqual([]);

  await form.getByLabel('Input article no. 1').fill('NM-PELLETS');
  await form.getByLabel(/Residues kept in stock/).fill('NM-FINES');
  await submit.click();
  await expect(form).toContainText('This was refused');
  await submit.click();
  const table = panel.getByRole('table', {
    name: 'Materials',
  });
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(form).toHaveCount(0);
  expect(puts).toEqual([
    {
      inputs: [{ sku: 'NM-PELLETS', revision: null }],
      stockable_residues: ['NM-FINES'],
    },
    {
      inputs: [{ sku: 'NM-PELLETS', revision: null }],
      stockable_residues: ['NM-FINES'],
    },
  ]);
});

test('fixture: without the release grant an absent definition offers no release', async ({
  page,
  baseURL,
}) => {
  const { panel } = await open(
    page,
    baseURL,
    ['manufacturing.measured-run.read'],
    (route) => route.fulfill({ status: 404 }),
  );
  await searchPage(page, 'NM-GRANULATE R1');
  await expect(panel).toContainText('Nothing is released');
  await expect(
    panel.getByRole('form', { name: /Release this revision/ }),
  ).toHaveCount(0);
});
