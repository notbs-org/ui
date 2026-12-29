import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  chooseScope,
  openPersonalSettings,
} from './support/workspace-preferences';
import { openWorkspaceSearch, searchPage } from './support/workspace-search';

const classes = '/products/classifications';
const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherOrganization = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const scope = `tenant=${tenant}&organization=${organization}`;
const pole = 'ddb965aa-c865-437d-adf7-9e11916fedde';
const power = 'bee9f529-06f3-4f4b-b8e9-508d01751620';
const poles = {
  name: 'Pole pairs',
  constraint: { type: 'integer', range: { min: 1, max: 12 } },
};
const ratedPower = {
  name: 'Rated power',
  constraint: { type: 'decimal', unit: 'KW', range: { min: '0', max: '7.5' } },
};

async function signIn(page: Page, destination: string, canDefine = true) {
  const read = 'master-data.classification.read';
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: 'bf8e6e2b-62eb-41b8-8dc6-000000000221',
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: canDefine
              ? [read, 'master-data.classification.define']
              : [read],
          },
          {
            tenant_id: tenant,
            organization_id: otherOrganization,
            permissions: [read],
          },
        ],
      },
    }),
  );
  await page.goto(destination);
  await openPersonalSettings(page);
  const access = page.getByRole('menuitem', {
    name: 'Workspace access',
  });
  await expect(access).toHaveAttribute(
    'href',
    `/local-access?returnTo=${encodeURIComponent(destination)}`,
  );
  await access.click();
  await page.getByLabel('Demo token').fill('synthetic-class-composer');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  const returnLink = page.getByRole('link', {
    name: 'Return to the requested view',
  });
  await expect(returnLink).toHaveAttribute('href', destination);
  await returnLink.click();
}

async function definitions(
  page: Page,
  options: { ambiguous?: boolean; poleStatus?: number } = {},
) {
  await page.route('**/v1/classification/attributes/**', async (route) => {
    const url = new URL(route.request().url());
    const headers = route.request().headers();
    expect(headers['x-nabs-tenant']).toBe(tenant);
    expect(headers['x-nabs-organization']).toBe(organization);
    expect(headers['x-nabs-classification-constraints']).toBe('numeric-range');
    if (url.pathname.endsWith('/resolve')) {
      const term = url.searchParams.get('term');
      const isPower = term === 'Rated power';
      const first = {
        id: isPower ? power : pole,
        label: isPower ? 'Rated power' : 'Pole-pair count',
        revision: 1,
      };
      return route.fulfill({
        json:
          options.ambiguous && !isPower
            ? {
                outcome: 'ambiguous',
                matches: [
                  { id: power, label: 'Pole-pair count', revision: 1 },
                  first,
                ],
              }
            : { outcome: 'unique', matches: [first] },
      });
    }
    const isPole = url.pathname.includes(pole);
    if (isPole && options.poleStatus)
      return route.fulfill({
        status: options.poleStatus,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          status: options.poleStatus,
          detail: 'Classification resource not found',
        }),
      });
    const resource = isPole ? poles : ratedPower;
    return route.fulfill({
      json: url.pathname.endsWith('/localized')
        ? {
            locale: url.searchParams.get('locale'),
            label: resource.name,
            synonyms: [],
            resource,
          }
        : resource,
    });
  });
}

// Reusable definitions are found through the central search.
async function find(page: Page, term: string) {
  await searchPage(page, term);
}

async function publish(page: Page) {
  await page.getByLabel('Canonical name').fill('Motor');
  await page.getByRole('button', { name: 'Publish class' }).press('Enter');
}

test('mobile keyboard composition publishes once in one step and opens the published revision', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await definitions(page, { ambiguous: true });
  let written = '';
  let puts = 0;
  const resource = {
    name: 'Motor',
    attributes: [
      { attribute_id: pole, required: true },
      { attribute_id: power, required: false },
    ],
  };
  await page.route('**/v1/classification/classes/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    if (request.method() === 'PUT') {
      puts++;
      written = url.pathname;
      expect(written).toMatch(/\/classes\/[a-f0-9-]{36}\/revisions\/1$/);
      expect(request.postDataJSON()).toEqual({
        ...resource,
        localizations: {
          en: { label: 'Drive motor', synonyms: ['Electric motor'] },
        },
      });
      return route.fulfill({ status: 201, json: resource });
    }
    expect(url.pathname).toBe(`${written}/localized`);
    const locale = url.searchParams.get('locale');
    return route.fulfill({
      json: {
        locale,
        resource,
        label: locale === 'en' ? 'Drive motor' : 'Motor',
        synonyms: locale === 'en' ? ['Electric motor'] : [],
      },
    });
  });
  await signIn(page, '/products');
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Compose an article class');
  await goal.press('Enter');
  await expect(page).toHaveURL(`${classes}/new?${scope}`);
  await find(page, 'Pole-pair count');
  await expect(
    page.getByRole('button', { name: /Add: Pole-pair count/ }),
  ).toHaveCount(2);
  await page
    .getByRole('button', { name: new RegExp(`Add:.*${pole}`) })
    .press('Enter');
  await expect(page.getByText('Attribute added as optional.')).toBeVisible();
  await page
    .getByRole('checkbox', { name: 'Required: Pole-pair count' })
    .press('Space');
  await page
    .getByRole('button', { name: new RegExp(`Add:.*${pole}`) })
    .press('Enter');
  await expect(
    page.getByText('This attribute is already in the class.'),
  ).toBeVisible();
  await find(page, 'Rated power');
  await page.getByRole('button', { name: /Add: Rated power/ }).press('Enter');
  await expect(
    page.getByText(/KW.*Lower bound: 0.*Upper bound: 7.5/),
  ).toBeVisible();
  const english = page.getByRole('group', { name: 'English (EN)' });
  await english.getByLabel('Label (optional)').fill('Drive motor');
  await english.getByLabel('Synonyms').fill('Electric motor');
  expect(puts).toBe(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await publish(page);
  await expect(page.getByText('The class is published.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Motor' })).toBeFocused();
  const exact = page.getByRole('link', { name: 'Open class' });
  await expect(exact).toBeVisible();
  const bookmark = `${classes}/${written.split('/').slice(-3).join('/')}?${scope}`;
  await expect(exact).toHaveAttribute('href', bookmark);
  await exact.press('Enter');
  await expect(
    page.getByRole('heading', { name: /Drive motor · Revision 1/ }),
  ).toBeVisible();
  await signIn(page, bookmark, false);
  await expect(
    page.getByRole('heading', { name: /Drive motor · Revision 1/ }),
  ).toBeVisible();
  expect(puts).toBe(1);
});

for (const status of [404, 406]) {
  test(`definition selection fails closed on ${status}`, async ({ page }) => {
    await definitions(page, { poleStatus: status });
    await signIn(page, `${classes}/new`);
    await find(page, 'Pole-pair count');
    await page.getByRole('button', { name: /Add: Pole-pair count/ }).click();
    await expect(
      page.getByText(
        status === 404
          ? /This attribute was not found/
          : /attributes that cannot be shown here/,
      ),
    ).toBeVisible();
    await publish(page);
    await expect(page.getByText('Add at least one attribute.')).toHaveCount(2);
  });
}

test('uncertain writes stay read-only and a later read can resolve a conflicting exact revision', async ({
  page,
}) => {
  await definitions(page);
  let writes = 0;
  let readable = false;
  await page.route('**/v1/classification/classes/**', (route) => {
    if (route.request().method() === 'PUT') {
      writes++;
      return route.abort();
    }
    if (!readable) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: {
        locale: new URL(route.request().url()).searchParams.get('locale'),
        label: 'Other motor',
        synonyms: [],
        resource: {
          name: 'Other motor',
          attributes: [{ attribute_id: pole, required: true }],
        },
      },
    });
  });
  await signIn(page, `${classes}/new`);
  await find(page, 'Pole-pair count');
  await page.getByRole('button', { name: /Add: Pole-pair count/ }).click();
  await expect(page.getByText('Attribute added as optional.')).toBeVisible();
  await publish(page);
  await expect(
    page.getByText(/not certain that the class was published/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish class' })).toHaveCount(
    0,
  );
  readable = true;
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText(/differs from what you entered/)).toBeVisible();
  expect(writes).toBe(1);
});

test('a refused class keeps the input and a scope change clears it', async ({
  page,
}) => {
  await definitions(page);
  const methods: string[] = [];
  await page.route('**/v1/classification/classes/**', (route) => {
    methods.push(route.request().method());
    return route.fulfill({ status: 422 });
  });
  await signIn(page, `${classes}/new`);
  await find(page, 'Pole-pair count');
  await page.getByRole('button', { name: /Add: Pole-pair count/ }).click();
  await expect(page.getByText('Attribute added as optional.')).toBeVisible();
  await publish(page);
  await expect(page.getByText(/The class was refused/)).toBeVisible();
  await expect(page.getByLabel('Canonical name')).toHaveValue('Motor');
  await chooseScope(page, { index: 1 });
  await expect(
    page.getByText(/not allowed to create classes and attributes/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish class' })).toHaveCount(
    0,
  );
  await chooseScope(page, { index: 0 });
  await expect(page.getByLabel('Canonical name')).toHaveValue('');
  await expect(page.getByRole('checkbox', { name: /Required:/ })).toHaveCount(
    0,
  );
  expect(methods).toEqual(['PUT']);
});

test('a reader cannot compose through a direct URL or an exact successor in another scope', async ({
  page,
}) => {
  const ownerRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/v1/classification/'))
      ownerRequests.push(request.method());
  });
  await signIn(page, `${classes}/new`, false);
  await expect(
    page.getByText(/not allowed to create classes and attributes/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish class' })).toHaveCount(
    0,
  );
  await signIn(
    page,
    `${classes}/${pole}/revisions/1/new?tenant=${tenant}&organization=${otherOrganization}`,
    false,
  );
  await expect(page.getByText(/where you may not open this/)).toBeVisible();
  expect(ownerRequests).toEqual([]);
});

test('an attribute found by part of its name joins the class and is published', async ({
  page,
}) => {
  await definitions(page);
  // Only a complete label or synonym resolves; the list matches parts.
  await page.route('**/attributes/resolve?*', (route) =>
    route.fulfill({ json: { outcome: 'none', matches: [] } }),
  );
  await page.route(/\/v1\/classification\/attributes\?/, (route) =>
    route.fulfill({
      json: {
        items: [
          { id: power, definition: ratedPower },
          { id: pole, definition: poles },
        ],
      },
    }),
  );
  const bodies: unknown[] = [];
  await page.route('**/v1/classification/classes/**', (route) => {
    if (route.request().method() !== 'PUT')
      return route.fulfill({ status: 503 });
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 422 });
  });
  await signIn(page, `${classes}/new`);
  const lookup = page.getByRole('combobox', { name: 'Add an attribute' });
  await lookup.fill('pole');
  await page.getByRole('option', { name: 'Pole pairs' }).click();
  await expect(page.getByText('Attribute added as optional.')).toBeVisible();
  await page.getByLabel('Canonical name').fill('Motor');
  await page.getByRole('button', { name: 'Publish class' }).click();
  await expect(page.getByText(/The class was refused/)).toBeVisible();
  expect(bodies).toEqual([
    { name: 'Motor', attributes: [{ attribute_id: pole, required: false }] },
  ]);
});

test('a missing attribute is created over the unfinished class and joins it', async ({
  page,
}) => {
  let created = '';
  const hourly = { name: 'Place of work', constraint: { type: 'boolean' } };
  await page.route(/\/v1\/classification\/attributes/, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/resolve'))
      return route.fulfill({ json: { outcome: 'none', matches: [] } });
    if (pathname.endsWith('/attributes'))
      return route.fulfill({ json: { items: [] } });
    if (route.request().method() === 'PUT') {
      created = pathname.match(/[a-f0-9-]{36}/)?.[0] ?? '';
      expect(route.request().postDataJSON()).toEqual(hourly);
      return route.fulfill({ status: 201, json: hourly });
    }
    return route.fulfill({
      json: pathname.endsWith('/localized')
        ? {
            locale: new URL(route.request().url()).searchParams.get('locale'),
            label: hourly.name,
            synonyms: [],
            resource: hourly,
          }
        : hourly,
    });
  });
  const bodies: unknown[] = [];
  await page.route('**/v1/classification/classes/**', (route) => {
    if (route.request().method() === 'PUT')
      bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 422 });
  });
  await signIn(page, `${classes}/new`);
  await page.getByLabel('Canonical name').fill('Commissioning');
  const lookup = page.getByRole('combobox', { name: 'Add an attribute' });
  await lookup.fill('Place of work');
  await page.getByRole('option', { name: 'Create “Place of work”' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Canonical name')).toHaveValue(
    'Place of work',
  );
  await dialog.getByLabel('Value type').selectOption('boolean');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  if (process.env['SHOT'])
    await page.screenshot({ path: `${process.env['SHOT']}-dialog.png` });

  // Changing one's mind keeps the class as it was.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel('Canonical name')).toHaveValue('Commissioning');
  await page
    .getByRole('button', { name: 'Create a reusable attribute' })
    .click();
  await dialog.getByLabel('Canonical name').fill('Place of work');
  await dialog.getByLabel('Value type').selectOption('boolean');
  await dialog.getByRole('button', { name: 'Create attribute' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Attribute added as optional.')).toBeVisible();
  await expect(lookup).toBeFocused();
  if (process.env['SHOT'])
    await page.screenshot({ path: `${process.env['SHOT']}-class.png` });
  await expect(page.getByLabel('Canonical name')).toHaveValue('Commissioning');
  await page.getByRole('button', { name: 'Publish class' }).click();
  await expect(page.getByText(/The class was refused/)).toBeVisible();
  expect(bodies).toEqual([
    {
      name: 'Commissioning',
      attributes: [{ attribute_id: created, required: false }],
    },
  ]);
});
