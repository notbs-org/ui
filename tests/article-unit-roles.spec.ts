import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  chooseScope,
  expectScope,
  openWorkspaceAccess,
  openWorkspaceHome,
  setWorkspaceLanguage,
  showPageTools,
} from './support/workspace-preferences';

const tenant_id = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization_id = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const other = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const article_id = '30c9748a-99e0-4b79-a841-72168b19cc1f';
const articlePath = `/v1/articles/${article_id}`;
const rolesPath = `**${articlePath}/unit-roles`;
const packPath = `**${articlePath}/purchase-pack-rule`;
const units = ['EA', 'KG', 'H', 'CASE', 'BAG'].map((code) => ({
  code,
  name: code,
  standard: code !== 'BAG',
}));
const read = 'master-data.article-unit-roles.read';
const permissions = [
  read,
  'master-data.article-unit-roles.write',
  'master-data.unit.read',
  'master-data.article-pack-rule.read',
];
const rule_id = 'fcff343f-6507-48d0-a6c1-f5c90bfe05cc';
const scope = { tenant_id, organization_id };
const packed = {
  ...scope,
  article_id,
  revision: 1,
  stock: { unit: 'EA', increment: '1' },
  purchase: { unit: 'CASE', increment: '1', stock_per_unit: '12' },
  sales: { unit: 'EA', increment: '1', stock_per_unit: '1' },
  purchase_pack_rule: { rule_id, revision: 1 },
};
const packRule = {
  ...scope,
  article_id,
  rule_id,
  revision: 1,
  purchase_unit: 'CASE',
  purchase_scale: 0,
  stock_scale: 0,
  stock_per_purchase: { unit: 'EA', value: '12' },
};

function assertScope(route: Route) {
  const headers = route.request().headers();
  expect(headers['x-nabs-tenant']).toBe(tenant_id);
  expect(headers['x-nabs-organization']).toBe(organization_id);
}

function missing(route: Route, detail: string) {
  return route.fulfill({
    status: 404,
    contentType: 'application/problem+json',
    json: { status: 404, detail },
  });
}

async function setup(
  page: Page,
  grants = permissions,
  optIn = true,
  name = 'Steel bracket',
) {
  const metadata = '**/demo-oidc.json';
  await page.route(metadata, (route) => route.fulfill({ status: 404 }));
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          { ...scope, permissions: ['master-data.article.read', ...grants] },
          {
            tenant_id,
            organization_id: other,
            permissions: ['master-data.article.read'],
          },
        ],
      },
    }),
  );
  await page.route(`**${articlePath}`, (route) => {
    const requestedOrganization = route.request().headers()[
      'x-nabs-organization'
    ];
    expect([organization_id, other]).toContain(requestedOrganization);
    return route.fulfill({
      json: {
        ...scope,
        organization_id: requestedOrganization,
        id: article_id,
        sku: 'NM-BRACKET',
        name,
        revision: 8,
      },
    });
  });
  await page.route('**/v1/units', (route) => {
    assertScope(route);
    return route.fulfill({ json: { units } });
  });
  await page.route(packPath, (route) => {
    assertScope(route);
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: packRule });
  });
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('article-units-browser-fixture');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await expectScope(page);
  if (optIn) {
    await page.unroute(metadata);
    await page.route(metadata, (route) =>
      route.fulfill({
        json: {
          issuer: 'https://127.0.0.1:9443/realms/nabs-preview',
          clientId: 'nabs-workspace',
          articleUnitRoles: true,
        },
      }),
    );
    await openWorkspaceHome(page);
    await openWorkspaceAccess(page);
    await expect(
      page.getByRole('button', { name: 'Sign in with Keycloak' }),
    ).toBeVisible();
  }
  await openWorkspaceHome(page);
  // Products opens an article on its own page.
  await page.evaluate(
    (path) => {
      history.pushState(null, '', path);
      dispatchEvent(new PopStateEvent('popstate'));
    },
    `/products/${article_id}?tenant=${tenant_id}&organization=${organization_id}${optIn ? '#units' : ''}`,
  );
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('the article page makes no unit-role requests without the read grant', async ({
  page,
}) => {
  let reads = 0;
  await page.route(rolesPath, (route) => {
    expect(route.request().method()).toBe('GET');
    reads++;
    return missing(route, 'Article unit roles not found');
  });
  await setup(
    page,
    permissions.filter((grant) => grant !== read),
    false,
  );
  await expect(page.getByRole('region', { name: 'Article units' })).toHaveCount(
    0,
  );
  expect(reads).toBe(0);
});

test('a service-only article stays unconfigured until a steward explicitly saves', async ({
  page,
}) => {
  await page.route(rolesPath, (route) => {
    expect(route.request().method()).toBe('GET');
    return missing(route, 'Article unit roles not found');
  });
  const packRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/purchase-pack-rule'))
      packRequests.push(request.url());
  });
  await setup(page, permissions, true, 'Field service');
  await expect(
    page.getByText('No units are set for this article.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Field service' }),
  ).toBeVisible();
  expect(packRequests).toEqual([]);
});

test('keyboard steward saves EA increment and pins the owner CASE rule; mobile German help is usable', async ({
  page,
}) => {
  let writes = 0;
  await page.route(rolesPath, (route) => {
    assertScope(route);
    if (route.request().method() === 'GET')
      return missing(route, 'Article unit roles not found');
    writes++;
    expect(route.request().postDataJSON()).toEqual({
      expected_revision: 0,
      stock: { unit: 'EA', increment: '1' },
      purchase: { pack_rule_revision: 1, increment: '1' },
    });
    return route.fulfill({ status: 201, json: packed });
  });
  await setup(page);
  const articleUnits = page.getByRole('region', { name: 'Article units' });
  await page.getByRole('button', { name: 'Edit article units' }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Edit article units' }),
  ).toBeFocused();
  await expect(page.getByLabel('Stock unit', { exact: true })).toHaveValue('');
  await page.getByLabel('Stock unit', { exact: true }).selectOption('EA');
  await page.getByLabel('Smallest step').fill('1');
  await page.getByLabel('Buy in another unit').press('Space');
  // Without the permission to change it, the recorded packaging is taken.
  const unit = page.getByLabel('Purchasing unit', { exact: true });
  await expect(unit).toHaveValue('CASE');
  await expect(unit).toBeDisabled();
  await expect(page.getByLabel('Conversion')).toHaveValue('12');
  await page.getByLabel('Smallest quantity').fill('1');
  expect(writes).toBe(0);
  await page.getByRole('button', { name: 'Save units' }).press('Enter');
  await expect(page.getByText('The units are saved.')).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /1 CASE = 12 EA/ }),
  ).toBeVisible();
  expect(writes).toBe(1);

  await page.setViewportSize({ width: 360, height: 800 });
  await setWorkspaceLanguage(page, 'de');
  await page.route(packPath, (route) =>
    route.fulfill({
      json: {
        ...packRule,
        revision: 2,
        stock_per_purchase: { unit: 'EA', value: '10' },
      },
    }),
  );
  await page
    .getByRole('button', { name: 'Artikeleinheiten bearbeiten' })
    .press('Enter');
  await expect(page.getByLabel('Umrechnung')).toHaveValue('12');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  const violations = await new AxeBuilder({ page })
    .include('nabs-article-unit-roles')
    .analyze();
  expect(violations.violations).toEqual([]);
  await showPageTools(page);
  await page.getByRole('button', { name: 'Hilfe zum Bereich' }).press('Enter');
  await expect(
    page
      .getByRole('dialog', { name: 'Artikelhilfe' })
      .getByText(/2 CASE genau 24 EA/),
  ).toBeVisible();
});

for (const [code, increment, sales] of [
  ['KG', '0.001', { unit: 'BAG', increment: '1', stock_per_unit: '0.125' }],
  ['H', '0.01', null],
] as const) {
  test(`submits exact ${code} increment ${increment} with ${sales ? 'a sales override' : 'inherited trade roles'}`, async ({
    page,
  }) => {
    await page.route(rolesPath, (route) => {
      if (route.request().method() === 'GET')
        return missing(route, 'Article unit roles not found');
      const stock = { unit: code, increment };
      expect(route.request().postDataJSON()).toEqual({
        expected_revision: 0,
        stock,
        ...(sales ? { sales } : {}),
      });
      const inherited = { ...stock, stock_per_unit: '1' };
      return route.fulfill({
        status: 201,
        json: {
          ...scope,
          article_id,
          revision: 1,
          stock,
          purchase: inherited,
          sales: sales ?? inherited,
        },
      });
    });
    await setup(page);
    await page.route(packPath, (route) =>
      missing(route, 'Article pack rule not found'),
    );
    await page.getByRole('button', { name: 'Edit article units' }).click();
    await expect(page.getByLabel('Sell in another unit')).toBeVisible();
    await expect(page.getByLabel('Buy in another unit')).toHaveCount(0);
    await page.getByLabel('Stock unit', { exact: true }).selectOption(code);
    await page.getByLabel('Smallest step').fill(increment);
    if (sales) {
      await page.getByLabel('Sell in another unit').click();
      await page
        .getByLabel('Sales unit', { exact: true })
        .selectOption(sales.unit);
      await page
        .getByLabel('Smallest quantity', { exact: true })
        .fill(sales.increment);
      await page.getByLabel('Conversion').fill(sales.stock_per_unit);
    }
    await page.getByRole('button', { name: 'Save units' }).click();
    await expect(
      page.getByRole('definition').filter({ hasText: `${increment} ${code}` }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Article units' })
        .getByRole('definition')
        .filter({ hasText: 'Same as the stock unit' }),
    ).toHaveCount(sales ? 1 : 2);
  });
}

test('a new packaging is recorded first, then the units use it', async ({
  page,
}) => {
  const writes: unknown[] = [];
  await page.route(rolesPath, (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: packed });
    writes.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      json: {
        ...packed,
        revision: 2,
        purchase: { ...packed.purchase, stock_per_unit: '10' },
        purchase_pack_rule: { rule_id, revision: 2 },
      },
    });
  });
  await setup(page, [...permissions, 'master-data.article-pack-rule.write']);
  await page.route(packPath, (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: packRule });
    const { expected_revision, ...rule } = route.request().postDataJSON();
    writes.push({ expected_revision, ...rule });
    return route.fulfill({
      status: 201,
      json: { ...packRule, ...rule, revision: 2 },
    });
  });
  await page.getByRole('button', { name: 'Edit article units' }).click();
  await expect(page.getByLabel('Conversion')).toHaveValue('12');
  await page.getByLabel('Conversion').fill('10');
  await page.getByRole('button', { name: 'Save units' }).click();
  await expect(page.getByText('The units are saved.')).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /1 CASE = 10 EA/ }),
  ).toBeVisible();
  expect(writes).toEqual([
    {
      expected_revision: 1,
      purchase_unit: 'CASE',
      purchase_scale: 0,
      stock_per_purchase: { unit: 'EA', value: '10' },
      stock_scale: 0,
    },
    {
      expected_revision: 1,
      stock: packed.stock,
      purchase: { pack_rule_revision: 2, increment: '1' },
    },
  ]);
});

test('a sales unit that does not come out as whole stock steps is refused, and the input stays', async ({
  page,
}) => {
  await page.route(rolesPath, (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: packed });
    expect(route.request().postDataJSON()).toEqual({
      expected_revision: 1,
      stock: packed.stock,
      purchase: { pack_rule_revision: 1, increment: '1' },
      sales: { unit: 'BAG', increment: '1', stock_per_unit: '0.5' },
    });
    return route.fulfill({ status: 422 });
  });
  await setup(page);
  await page.getByRole('button', { name: 'Edit article units' }).click();
  await page.getByLabel('Sell in another unit').click();
  await page.getByLabel('Sales unit', { exact: true }).selectOption('BAG');
  await page.getByLabel('Smallest quantity', { exact: true }).last().fill('1');
  await page.getByLabel('Conversion').last().fill('0.5');
  await page.getByRole('button', { name: 'Save units' }).click();
  await expect(page.getByText(/These units do not fit together/)).toBeVisible();
  await expect(page.getByLabel('Conversion').last()).toHaveValue('0.5');
});

test('a reader can see the recorded packaging without editor or ancillary reads', async ({
  page,
}) => {
  await page.route(rolesPath, (route) => {
    assertScope(route);
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: packed });
  });
  const extraRequests: string[] = [];
  page.on('request', (request) => {
    if (/\/purchase-pack-rule/.test(request.url()))
      extraRequests.push(request.url());
  });
  await setup(page, [read]);
  await expect(
    page.getByRole('definition').filter({ hasText: /1 CASE = 12 EA/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Edit article units' }),
  ).toHaveCount(0);
  expect(extraRequests).toEqual([]);
});

test('unverified endpoint absence and denial have distinct non-editable states', async ({
  page,
}) => {
  let reads = 0;
  await page.route(rolesPath, (route) =>
    route.fulfill({ status: ++reads === 1 ? 404 : 403 }),
  );
  await setup(page);
  await expect(page.getByText('The units could not be loaded.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Edit article units' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Load again' }).click();
  await expect(
    page.getByText('You do not have access to the units of this article.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Edit article units' }),
  ).toHaveCount(0);
});

for (const { response, matches } of [
  { response: 409, matches: false },
  { response: 503, matches: true },
  { response: 503, matches: false },
]) {
  test(`write ${response} with ${matches ? 'matching' : 'different'} readback requires a fresh read and never repeats a write`, async ({
    page,
  }) => {
    let writes = 0;
    await page.route(rolesPath, (route) => {
      if (route.request().method() === 'GET') {
        return route.fulfill({
          json: { ...packed, revision: !writes ? 1 : matches ? 2 : 3 },
        });
      }
      writes++;
      expect(route.request().postDataJSON()).toMatchObject({
        expected_revision: 1,
      });
      return route.fulfill({ status: response });
    });
    await setup(page);
    await page.getByRole('button', { name: 'Edit article units' }).click();
    await page.getByRole('button', { name: 'Save units' }).click();
    await expect(
      page.getByRole('button', { name: 'Edit article units' }),
    ).toHaveCount(0);
    await expect(
      page.getByText(
        response === 409
          ? /Someone else changed the units/
          : /not certain that the units were saved/,
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Load again' }).click();
    if (response === 503)
      await expect(
        page.getByText(
          matches ? 'Your change was saved.' : /differ from your change/,
        ),
      ).toBeVisible();
    expect(writes).toBe(1);
  });
}

test('a scope change discards an open editor and its late pack response', async ({
  page,
}) => {
  let release = () => {};
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(rolesPath, (route) => {
    assertScope(route);
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: packed });
  });
  await setup(page);
  await page.route(packPath, async (route) => {
    await delayed;
    await route.fulfill({ json: packRule }).catch(() => undefined);
  });
  await page.getByRole('button', { name: 'Edit article units' }).click();
  await chooseScope(page, { index: 1 });
  await expect(page.getByRole('region', { name: 'Article units' })).toHaveCount(
    0,
  );
  release();
  await expect(page.getByRole('status')).toContainText(
    'This link belongs to another company',
  );
  // The same Article in the newly selected organization.
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/products/${article_id}?tenant=${tenant_id}&organization=${other}#units`);
  // Without the read grant there, the article page shows no unit section.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Article units' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Save units' })).toHaveCount(0);
});
