import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { simulateBom } from '../scripts/mock/bom.mjs';
import { openWorkspaceAccess } from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const scope = `tenant=${tenant}&organization=${organization}`;

/** The answer Manufacturing gives without the right to purchase prices. */
const withheld = (json: object) =>
  JSON.parse(
    JSON.stringify({ ...json, costs_withheld: true }, (key, value) =>
      key === 'unit_price' || key === 'cost' ? undefined : value,
    ),
  );

async function openWorkbench(
  page: Page,
  revision: string,
  permissions: string[] = [],
  bodies: unknown[] = [],
  prices = true,
) {
  const writes: string[] = [];
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            tenant_name: 'NovaMotion',
            organization_name: 'Operations',
            permissions: [
              'manufacturing.plan.read',
              'manufacturing.bom-revision.release',
              'master-data.article.read',
              ...permissions,
              ...(prices ? ['master-data.purchase-price.read'] : []),
            ],
          },
        ],
      },
    }),
  );
  await page.route('**/v1/articles**', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/manufacturing/**', (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (request.method() !== 'GET')
      writes.push(`${request.method()} ${pathname}`);
    const json = simulateBom(pathname, searchParams, request.method(), '');
    const body = request.postDataJSON() as unknown;
    if (['PUT', 'PATCH'].includes(request.method())) bodies.push(body);
    const status = typeof json.status === 'number' ? json.status : 200;
    return status === 204
      ? route.fulfill({ status })
      : route.fulfill({ status, json: prices ? json : withheld(json) });
  });
  await page.route('**/v1/workspace/goals', (route) =>
    route.request().method() === 'HEAD'
      ? route.fulfill({
          status: 204,
          headers: { 'X-Nabs-Workspace-Assistant-Contract': 'assistant-v1' },
        })
      : route.fulfill({
          json: {
            kind: 'assistant_answer',
            source: 'model',
            grounding: 'verified',
            answer: 'Start with the missing control cable.',
            sources: [],
            steps: [
              {
                step: 1,
                tool: 'bom_plausibility',
                arguments: { sku: 'NM-PACKER' },
                evidence: '/v1/manufacturing/boms',
                outcome: 'found',
                data: null,
                data_truncated: false,
              },
            ],
          },
        }),
  );
  await page.goto(`/manufacturing/boms/NM-PACKER/${revision}?${scope}`);
  await openWorkspaceAccess(page, { returning: true });
  await page.getByLabel('Demo token').fill('synthetic-bom-workbench');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  return writes;
}

async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).include('main').analyze();
  expect(result.violations).toEqual([]);
}

test('the workbench shows the costed structure, keyboard first, and marks the reference', async ({
  page,
}) => {
  const writes = await openWorkbench(page, 'v1.0');
  const main = page.getByRole('main');
  const tree = main.getByRole('treegrid', { name: 'NM-PACKER v1.0' });
  // Top-level assemblies start open; the rest opens at once.
  await expect(tree.getByRole('row')).toHaveCount(10);
  await main.getByRole('button', { name: 'Expand all' }).click();
  await expect(tree.getByRole('row')).toHaveCount(12);
  // Costs come from the owner, rolled up per assembly and in total.
  await expect(tree.getByRole('row', { name: /NM-DRIVE/ })).toContainText(
    '501.84',
  );
  await expect(tree.locator('tfoot')).toContainText('687.84');
  await expect(
    main.getByText('Reference for Packaging stations'),
  ).toBeVisible();

  // The tree is one tab stop; arrows move and fold.
  const drive = tree.getByRole('row', { name: /NM-DRIVE/ });
  await drive.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(drive).toHaveAttribute('aria-expanded', 'false');
  await expect(tree.getByRole('row')).toHaveCount(6);
  await page.keyboard.press('ArrowDown');
  await expect(tree.getByRole('row', { name: /NM-SENSOR/ })).toBeFocused();

  // Exceptions first: only rows with a problem, and their assemblies.
  await main.getByRole('button', { name: 'Only problems' }).click();
  await expect(tree.getByRole('row', { name: /NM-SENSOR/ })).toHaveCount(0);
  await expect(tree.getByRole('row', { name: /NM-BEARING/ })).toBeVisible();
  await expectAccessible(page);

  const reference = main.getByRole('button', { name: 'No longer a reference' });
  await reference.click();
  await expect(main.getByText('No longer a reference.')).toBeVisible();
  await main.getByRole('button', { name: 'Mark as reference' }).click();
  await expect(main.getByText('Saved as reference.')).toBeVisible();
  expect(writes).toEqual([
    'DELETE /v1/manufacturing/boms/NM-PACKER/v1.0/reference',
    'PUT /v1/manufacturing/boms/NM-PACKER/v1.0/reference',
  ]);
});

test('without the right to purchase prices the tree shows no price and no cost', async ({
  page,
}) => {
  await openWorkbench(page, 'v1.0', [], [], false);
  const main = page.getByRole('main');
  const tree = main.getByRole('treegrid', { name: 'NM-PACKER v1.0' });
  await expect(tree.getByRole('row', { name: /NM-DRIVE/ })).toBeVisible();
  await expect(main).not.toContainText('EUR');
  await expect(main).not.toContainText('Material cost');
  await expect(tree.getByRole('columnheader')).toHaveCount(7);
  await expect(tree.getByRole('columnheader', { name: 'Cost' })).toHaveCount(0);
  await expectAccessible(page);
});

test('a draft is checked against its reference, compared and explained', async ({
  page,
}) => {
  const writes = await openWorkbench(page, 'draft');
  const main = page.getByRole('main');
  await expect(main.getByRole('tab', { name: /Analysis/ })).toContainText('6');
  expect(writes).toEqual([
    'POST /v1/manufacturing/boms/NM-PACKER/draft/plausibility',
  ]);

  await main.getByRole('tab', { name: /Analysis/ }).click();
  const findings = main.getByRole('list').filter({ hasText: 'Part missing' });
  await expect(findings.getByRole('listitem').first()).toContainText(
    'NM-CABLE',
  );
  await expect(findings).toContainText('+61 %');
  await main
    .getByRole('button', { name: 'Explain with the assistant' })
    .click();
  await expect(main.getByRole('note')).toContainText(
    'Suggestion from the assistant',
  );
  await expect(main.getByRole('note')).toContainText(
    'Start with the missing control cable.',
  );
  await expectAccessible(page);

  await main.getByRole('tab', { name: 'Compare' }).click();
  const removed = main.getByRole('row', { name: /NM-CABLE/ });
  await expect(removed).toHaveAttribute('data-change', 'removed');
  await expect(removed).toContainText('-EUR 29.60');
  await expect(main.getByText('+EUR 68.80')).toBeVisible();
  await expectAccessible(page);
});

test('an imported draft shows where it came from and what the import did', async ({
  page,
}) => {
  await openWorkbench(page, 'draft');
  const origin = page.getByRole('region', {
    name: 'Imported from another system',
  });
  await expect(origin).toContainText('CAD-Import');
  await expect(origin).toContainText('B.2');
  await expect(origin).toContainText('ZN-4711');
  await expect(origin).toContainText(
    '1 article created, 0 completed, 2 differences',
  );
  await expect(origin).toContainText(/Check at import: \d+ errors?/);
  // The report stays closed until someone opens it; the stored name stays.
  const differences = origin.getByRole('table', {
    name: 'Differences kept as stored',
  });
  await expect(differences).toBeHidden();
  await origin.getByText('Import report').click();
  await expect(differences).toContainText('Wire end ferrule 1.5 mm²');
  await expect(differences).toContainText('The article has no kind yet.');
  await expect(differences).toContainText('1.2 kg');
  await expect(
    origin
      .getByRole('table', { name: 'Bills of materials' })
      .getByRole('row', { name: /NM-PACKER Draft/ }),
  ).toContainText('new draft');
  await expectAccessible(page);
});

test('the draft editor saves the note', async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  const writes = await openWorkbench(
    page,
    'draft',
    ['manufacturing.bom-revision.draft'],
    bodies,
  );
  const main = page.getByRole('main');
  await main.getByLabel('What changed?').fill('Synthetic change');
  await main.getByRole('button', { name: 'Save dates and note' }).click();
  await expect
    .poll(() => writes)
    .toContain('PATCH /v1/manufacturing/boms/NM-PACKER/draft');
  expect(bodies.at(-1)).toMatchObject({ note: 'Synthetic change' });
});

test('the draft editor shows the edited article, finds one by name and never checks unsaved input', async ({
  page,
}) => {
  const writes = await openWorkbench(page, 'draft', [
    'manufacturing.bom-revision.draft',
  ]);
  const cable = {
    schema_version: 1,
    id: '0b0c6a52-7d8e-4f1a-9b2c-3d4e5f60718a',
    tenant_id: tenant,
    organization_id: organization,
    sku: 'NM-CABLE',
    name: 'Control cable 5 m',
    revision: 1,
  };
  await page.route('**/v1/articles:search', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ query: 'cable' });
    return route.fulfill({
      json: { matches: [{ sku: cable.sku, name: cable.name }] },
    });
  });
  await page.route(/\/v1\/articles[^?]*\?sku=NM-CABLE$/, (route) =>
    route.fulfill({ json: cable }),
  );
  await page.route(`**/v1/articles/${cable.id}/versions`, (route) =>
    route.fulfill({
      json: {
        article_id: cable.id,
        current_version_id: null,
        stock: { unit: 'M', increment: '0.001' },
        items: [],
      },
    }),
  );
  let added: unknown;
  await page.route('**/draft/lines/NM-CABLE', (route) => {
    added = route.request().postDataJSON();
    return route.fulfill({
      status: 422,
      contentType: 'application/problem+json',
      json: { status: 422, code: 'invalid_line', detail: 'Synthetic' },
    });
  });
  await page.route(
    '**/v1/manufacturing/boms/NM-PACKER/draft/validate',
    (route) =>
      route.fulfill({
        json: {
          valid: false,
          version: 1,
          issues: [
            {
              severity: 'error',
              code: 'missing_assembly',
              sku: 'NM-DRIVE',
              detail:
                'Subassembly NM-DRIVE/draft is still a draft; release it first',
            },
          ],
        },
      }),
  );
  const main = page.getByRole('main');
  const field = main.getByRole('combobox', { name: 'Choose article' });
  await field.fill('cable');
  await page.getByRole('option', { name: /NM-CABLE/ }).click();
  await expect(field).toHaveValue('NM-CABLE');
  await expect(
    main.getByRole('button', { name: 'Add part · NM-CABLE' }),
  ).toBeEnabled();
  // The cable is counted in metres: decimals fit, a rounded piece is not asked.
  const amount = main.getByLabel('Quantity per assembly');
  await expect(main.getByText('M', { exact: true })).toBeVisible();
  await amount.fill('2.3555');
  await main.getByRole('button', { name: 'Add part · NM-CABLE' }).click();
  await expect(main.getByText(/at most three decimals/)).toBeVisible();
  await amount.fill('2.35');
  await main.getByRole('button', { name: 'Add part · NM-CABLE' }).click();
  await expect
    .poll(() => added)
    .toMatchObject({ quantity: { value: '2.35', unit: 'M' } });

  // The field follows the line being edited.
  await main.getByRole('button', { name: 'Edit part · NM-FERRULE' }).click();
  await expect(field).toHaveValue('NM-FERRULE');
  const check = main.getByRole('button', { name: 'Check draft' });
  await expect(check).toBeEnabled();
  const pieces = main.getByLabel('Quantity per assembly');
  await pieces.fill('99');
  await expect(main.getByText('Not saved yet: part NM-FERRULE')).toBeVisible();
  await expect(check).toBeDisabled();
  await main.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(field).toHaveValue('');
  await check.click();
  await expect(
    main.getByRole('link', { name: 'Open BOM NM-DRIVE Draft' }),
  ).toHaveAttribute('href', `/manufacturing/boms/NM-DRIVE/draft?${scope}`);

  await main.getByRole('button', { name: 'Edit part · NM-FERRULE' }).click();
  await pieces.fill('98');
  await main.getByRole('button', { name: 'Save part · NM-FERRULE' }).click();
  await expect
    .poll(() => writes)
    .toContain('PUT /v1/manufacturing/boms/NM-PACKER/draft/lines/NM-FERRULE');
});

test('a new draft is created for the article found by name', async ({
  page,
}) => {
  const writes: unknown[] = [];
  await openWorkbench(page, 'draft', ['manufacturing.bom-revision.draft']);
  await page.route('**/v1/articles:search', (route) =>
    route.fulfill({
      json: { matches: [{ sku: 'NM-FRAME', name: 'Welded frame' }] },
    }),
  );
  await page.route(/\/v1\/articles[^?]*\?sku=NM-FRAME$/, (route) =>
    route.fulfill({
      json: {
        schema_version: 1,
        id: '0b0c6a52-7d8e-4f1a-9b2c-3d4e5f60718b',
        tenant_id: tenant,
        organization_id: organization,
        sku: 'NM-FRAME',
        name: 'Welded frame',
        revision: 1,
      },
    }),
  );
  await page.route('**/v1/manufacturing/boms', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    writes.push(route.request().postDataJSON());
    return route.fulfill({
      status: 409,
      json: { status: 409, code: 'draft_exists', detail: 'Synthetic conflict' },
    });
  });
  const main = page.getByRole('main');
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/manufacturing/boms?${scope}`);
  await main.getByRole('button', { name: 'Create draft' }).click();
  await main.getByRole('combobox', { name: 'Choose article' }).fill('frame');
  await page.getByRole('option', { name: /NM-FRAME/ }).click();
  await main
    .locator('form')
    .getByRole('button', { name: 'Create draft' })
    .click();
  await expect.poll(() => writes).toEqual([{ sku: 'NM-FRAME' }]);
  await expect(
    main.getByRole('link', { name: 'Open the draft of NM-FRAME' }),
  ).toHaveAttribute('href', /NM-FRAME\/draft/);
});

test('releasing asks one question and opens the new version', async ({
  page,
}) => {
  await openWorkbench(page, 'draft', ['manufacturing.bom-revision.draft']);
  const base = '**/v1/manufacturing/boms/NM-PACKER';
  await page.route(`${base}/draft/validate`, (route) =>
    route.fulfill({ json: { valid: true, version: 1, issues: [] } }),
  );
  let released: Record<string, unknown> | undefined;
  const detail = (revision: string) =>
    simulateBom(
      `/v1/manufacturing/boms/NM-PACKER/${revision}`,
      new URLSearchParams(),
      'GET',
      '',
    );
  const next = {
    revision: 'v1.1',
    identifier: 'NM-PACKER/v1.1',
    status: 'released',
    version: 2,
  };
  await page.route(`${base}/draft/release`, (route) => {
    released = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({ json: { ...detail('draft'), ...next } });
  });
  await page.route(`${base}/v1.1`, (route) =>
    route.fulfill({ json: { ...detail('draft'), ...next } }),
  );
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Check draft' }).click();
  await main.getByRole('button', { name: 'Release…' }).click();
  const confirm = main.getByRole('button', { name: 'Release', exact: true });
  await expect(confirm).toBeDisabled();
  await main.getByText('Yes, it fits wherever').click();
  await confirm.click();
  await expect(page).toHaveURL(/\/NM-PACKER\/v1\.1\?/);
  expect(released).toEqual({ expected_version: 1, replaces_previous: true });
});

test('a link to the findings opens the analysis at once', async ({ page }) => {
  await openWorkbench(page, 'v1.0');
  const analysis = page
    .getByRole('main')
    .getByRole('tab', { name: /^Analysis/ });
  await expect(analysis).toHaveAttribute('aria-selected', 'false');
  // The assistant stands beside the page, so the link may lead to the same one.
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/manufacturing/boms/NM-PACKER/v1.0?${scope}&view=analysis`);
  await expect(analysis).toHaveAttribute('aria-selected', 'true');
});
