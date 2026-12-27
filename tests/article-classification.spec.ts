import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  choosePreference,
  chooseScope,
  expectScope,
  openProductsPage,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';
import { openWorkspaceSearch, searchPage } from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherOrganization = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const otherTenant = '67d93148-98a5-4c6e-98ef-178aab0a6288';
const catalog = '/products/classifications';
const owner = '/v1/classification';
const uuid = (number: number) =>
  `bf8e6e2b-62eb-41b8-8dc6-${String(number).padStart(12, '0')}`;
const screw = uuid(26);
const material = uuid(101);
const mass = uuid(102);
const poles = uuid(103);
const thread = uuid(104);
const finish = uuid(105);
const drive = uuid(106);
const grade = uuid(107);
const galvanized = uuid(108);
const treatments = uuid(109);
const exact = `/classes/${screw}/revisions/2`;
const scope = `tenant=${tenant}&organization=${organization}`;
const localizedBookmark = `${catalog}/${screw}/revisions/2?${scope}`;
const bookmark = `${localizedBookmark}&view=canonical`;
const slot = (attribute_id: string, required: boolean) => ({
  attribute_id,
  required,
});
const screwRevision = {
  name: 'Screw',
  attributes: [slot(material, true), slot(mass, false), slot(thread, true)],
};
const definitions = {
  [material]: {
    name: 'Material',
    constraint: { type: 'enum', allowed_values: ['Stainless steel', 'Brass'] },
  },
  [mass]: { name: 'Nominal mass', constraint: { type: 'decimal', unit: 'KG' } },
  [poles]: { name: 'Pole pairs', constraint: { type: 'integer' } },
  [thread]: { name: 'Thread designation', constraint: { type: 'text' } },
  [finish]: { name: 'Finish', constraint: { type: 'text' } },
  [drive]: { name: 'Drive', constraint: { type: 'text' } },
  [grade]: { name: 'Grade', constraint: { type: 'text' } },
  [galvanized]: { name: 'Galvanized', constraint: { type: 'boolean' } },
  [treatments]: {
    name: 'Surface treatments',
    constraint: {
      type: 'multi_select',
      allowed_ids: ['oiled', 'sanded'],
      max_selections: 2,
    },
  },
};
const combinedRevision = {
  ...screwRevision,
  attributes: [
    ...screwRevision.attributes,
    ...[finish, drive, grade].map((id) => slot(id, false)),
  ],
};

async function openSession(page: Page, allowed = true, articleRead = false) {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: uuid(1000),
        grants: [organization, otherOrganization].map((id) => ({
          tenant_id: tenant,
          organization_id: id,
          permissions:
            allowed || id === otherOrganization
              ? [
                  'master-data.classification.read',
                  ...(articleRead ? ['master-data.article.read'] : []),
                ]
              : [],
        })),
      },
    }),
  );
}

async function connect(page: Page) {
  await page.locator('#credential').fill('synthetic-classification-reader');
  await page.locator('#credential').press('Enter');
  await expectScope(page);
}

function ownerRead(route: Route) {
  const request = route.request();
  expect(request.method()).toBe('GET');
  expect(request.headers()['x-nabs-tenant']).toBe(tenant);
  expect(request.headers()['x-nabs-organization']).toBe(organization);
  const url = new URL(request.url());
  const path = url.pathname.slice(owner.length);
  if (!path.endsWith('/articles'))
    expect(request.headers()['x-nabs-classification-types']).toBe(
      path.startsWith('/attributes') ? 'boolean' : undefined,
    );
  return { path, query: url.searchParams };
}

function openReturnLink(page: Page) {
  return page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
}

function missing(route: Route) {
  return route.fulfill({
    status: 404,
    contentType: 'application/problem+json',
    body: JSON.stringify({
      status: 404,
      detail: 'Classification resource not found',
    }),
  });
}

test('fixture: localized discovery shows exact scoped candidates and reopens their immutable records', async ({
  page,
}) => {
  const reads: string[] = [];
  const attributePath = `/attributes/${thread}/localized`;
  const attributeBookmark = `${catalog}/attributes/${thread}/revisions/1?${scope}`;
  const motor = uuid(28);
  const motorPath = `/classes/${motor}/revisions/3/localized`;
  const motorBookmark = `${catalog}/${motor}/revisions/3?${scope}`;
  await openSession(page);
  await page.route(`**${owner}/**`, async (route) => {
    const { path, query } = ownerRead(route);
    // Without a term the page lists the canonical names.
    if (path === '/classes' || path === '/attributes')
      return route.fulfill({ json: { items: [] } });
    reads.push(`${path}?${query}`);
    const locale = query.get('locale');
    const term = query.get('term');
    if (path === '/classes/resolve') {
      if (locale === 'en' && term === 'Drive motor')
        return route.fulfill({
          json: {
            outcome: 'ambiguous',
            matches: [
              { id: screw, revision: 2, label: 'Drive motor' },
              { id: motor, revision: 3, label: 'Electric motor' },
            ],
          },
        });
      if (locale === 'de' && term === 'Elektromotor')
        return route.fulfill({
          json: {
            outcome: 'unique',
            matches: [{ id: motor, revision: 3, label: 'Elektromotor' }],
          },
        });
      return route.fulfill({ json: { outcome: 'none', matches: [] } });
    }
    if (path === '/attributes/resolve') {
      expect([locale, term]).toEqual(['de', 'Gewinde']);
      return route.fulfill({
        json: {
          outcome: 'unique',
          matches: [{ id: thread, revision: 1, label: 'Gewinde' }],
        },
      });
    }
    if (path === motorPath) {
      expect(locale).toBe('en');
      return route.fulfill({
        json: {
          locale,
          label: 'Electric motor',
          synonyms: ['Drive motor'],
          resource: {
            name: 'Motor',
            attributes: [slot(thread, true), slot(mass, false)],
          },
        },
      });
    }
    if (path === attributePath)
      return route.fulfill({
        json: {
          locale,
          label: locale === 'de' ? 'Gewinde' : 'Thread label',
          synonyms: locale === 'de' ? [] : ['Thread size'],
          resource: definitions[thread],
        },
      });
    expect(path).toBe(`/attributes/${mass}/localized`);
    return route.fulfill({
      json: {
        locale,
        label: 'Nominal mass',
        synonyms: [],
        resource: definitions[mass],
      },
    });
  });
  await page.goto('/local-access');
  await connect(page);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Browse article classes');
  await goal.press('Enter');
  await expect(page).toHaveURL(catalog);
  await searchPage(page, 'Drive motors');
  await expect(
    page.getByText('Nothing has this name or synonym.'),
  ).toBeVisible();
  expect(reads).toEqual(['/classes/resolve?locale=en&term=Drive+motors']);

  await searchPage(page, 'Drive motor');
  await expect(page.getByText(/Several entries have this name/)).toBeVisible();
  await expect(page).toHaveURL(catalog);
  const first = page.getByRole('link', { name: /^Drive motor/ });
  const second = page.getByRole('link', { name: /^Electric motor/ });
  await expect(first).toHaveAttribute('href', localizedBookmark);
  await expect(second).toHaveAttribute('href', motorBookmark);
  expect(reads).toHaveLength(2);
  await second.press('Enter');
  await expect(
    page.getByRole('heading', { name: /Electric motor · Revision 3/ }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Thread label/ })).toContainText(
    'Required',
  );
  await expect(page.getByRole('row', { name: /Nominal mass/ })).toContainText(
    'KG',
  );
  expect(reads.slice(2).sort()).toEqual(
    [
      `${motorPath}?locale=en`,
      `${attributePath}?locale=en`,
      `/attributes/${mass}/localized?locale=en`,
    ].sort(),
  );

  await page
    .getByRole('main')
    .getByRole('link', { name: 'Article classes', exact: true })
    .click();
  await setWorkspaceLanguage(page, 'de');
  await page.setViewportSize({ width: 360, height: 800 });
  await searchPage(page, 'Elektromotor');
  await expect(
    page.getByRole('link', { name: /^Elektromotor/ }),
  ).toHaveAttribute('href', motorBookmark);
  await page.getByRole('link', { name: 'Wiederverwendbare Attribute' }).click();
  await expect(page).toHaveURL(`${catalog}/attributes`);
  await expect(
    page.getByRole('heading', {
      name: 'Wiederverwendbare Attribute',
    }),
  ).toBeVisible();
  await searchPage(page, 'Gewinde');
  const definition = page.getByRole('link', { name: /^Gewinde/ });
  await expect(definition).toHaveAttribute('href', attributeBookmark);
  expect(reads.at(-1)).toBe('/attributes/resolve?locale=de&term=Gewinde');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await definition.press('Enter');
  await expect(
    page.getByRole('heading', { name: /Gewinde · Revision 1/ }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Gewinde/ })).toContainText(
    'Text',
  );
  await page.reload();
  await openWorkspaceAccess(page, { returning: true });
  await connect(page);
  await page.getByRole('link', { name: /angeforderten Ansicht/ }).click();
  await expect(page).toHaveURL(attributeBookmark);
  await expect(
    page.getByRole('heading', { name: /Gewinde · Revision 1/ }),
  ).toBeVisible();
});

test('fixture: a missing localized route never widens the search or automatically reads canonical data', async ({
  page,
}) => {
  let resolution = 'old';
  const paths: string[] = [];
  await openSession(page);
  await page.route(`**${owner}/**`, (route) => {
    const { path } = ownerRead(route);
    paths.push(path);
    if (path === '/classes/resolve') {
      if (resolution === 'denied') return route.fulfill({ status: 403 });
      if (resolution === 'invalid')
        return route.fulfill({ json: { outcome: 'ambiguous', matches: [] } });
      return route.fulfill({ status: 404, body: '' });
    }
    if (path === '/classes')
      return route.fulfill({
        json: {
          items: [
            { id: screw, revision: 2, articles: 3, class: screwRevision },
          ],
        },
      });
    if (path.endsWith('/localized'))
      return route.fulfill({ status: 404, body: '' });
    if (path === exact) return route.fulfill({ json: screwRevision });
    return route.fulfill({
      json: definitions[path.slice('/attributes/'.length)],
    });
  });
  await page.goto(catalog);
  await openWorkspaceAccess(page);
  await connect(page);
  await openReturnLink(page);
  // Without a term the page lists the canonical names.
  await expect(page.getByRole('link', { name: /^Screw/ })).toHaveAttribute(
    'href',
    bookmark,
  );
  expect(paths).toEqual(['/classes']);
  await searchPage(page, 'Drive motor');
  const unavailable = page.getByText(/The search did not work/);
  await expect(unavailable).toBeVisible();
  expect(paths).toEqual(['/classes', '/classes/resolve']);
  await expect(page.getByText(/Nothing has this name/)).toHaveCount(0);
  resolution = 'denied';
  await searchPage(page, 'Drive motor');
  await expect(
    page.getByText('You do not have access to article classes.'),
  ).toBeVisible();
  resolution = 'invalid';
  await searchPage(page, 'Drive motor');
  await expect(unavailable).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(paths.slice(1)).toEqual(Array<string>(3).fill('/classes/resolve'));

  await page.goto(localizedBookmark);
  await openWorkspaceAccess(page);
  await connect(page);
  await openReturnLink(page);
  await expect(
    page.getByText('The translated names could not be loaded.'),
  ).toBeVisible();
  expect(paths.slice(4)).toEqual([`${exact}/localized`]);
  await page
    .getByRole('link', { name: 'Show the names as recorded' })
    .press('Enter');
  await expect(page).toHaveURL(bookmark);
  await expect(
    page.getByRole('heading', { name: /Screw · Revision 2/ }),
  ).toBeVisible();
  await page.route(`**${owner}${exact}/localized?*`, missing);
  await page
    .getByRole('link', { name: 'Show translated names' })
    .press('Enter');
  await expect(page).toHaveURL(localizedBookmark);
  await expect(
    page.getByText('This class was not found in this company.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Show the names as recorded' }),
  ).toHaveCount(0);
});

test('fixture: page through published classes and open an exact revision from Products by keyboard', async ({
  page,
}) => {
  const reads: string[] = [];
  await openSession(page);
  await page.route(`**${owner}/**`, async (route) => {
    const { path, query } = ownerRead(route);
    reads.push(`${path}?${query}`);
    if (path === exact) return route.fulfill({ json: screwRevision });
    if (path.startsWith('/attributes/'))
      return route.fulfill({
        json: definitions[path.slice('/attributes/'.length)],
      });
    // No localized name matches; the canonical name does.
    if (path === '/classes/resolve')
      return route.fulfill({ json: { outcome: 'none', matches: [] } });
    expect(path).toBe('/classes');
    expect(query.get('limit')).toBe('25');
    const current = {
      id: screw,
      revision: 2,
      articles: 3,
      class: screwRevision,
    };
    if (query.has('name'))
      return route.fulfill({
        json: { items: query.get('name') === 'Screw' ? [current] : [] },
      });
    if (query.has('after')) {
      expect(query.get('after')).toBe(uuid(25));
      return route.fulfill({ json: { items: [current] } });
    }
    return route.fulfill({
      json: {
        items: Array.from({ length: 25 }, (_, index) => ({
          id: uuid(index + 1),
          revision: 1,
          articles: 0,
          class: {
            name: `Motor ${index + 1}`,
            attributes: [slot(poles, true)],
          },
        })),
        next_after: uuid(25),
      },
    });
  });
  await page.goto('/local-access');
  await connect(page);
  const main = page.getByRole('main');
  await openProductsPage(page);
  // Workflow links live on the start page of the central search; Backspace
  // in the empty field leaves the Products page scope.
  const goal = await openWorkspaceSearch(page);
  await goal.press('Backspace');
  await page
    .getByRole('navigation', { name: 'Workspace workflows' })
    .getByRole('link', { name: 'Browse article classes' })
    .press('Enter');
  // The page lists the canonical names without a search.
  await expect(page.getByRole('link', { name: /Motor 25/ })).toBeVisible();
  expect(reads).toEqual(['/classes?limit=25']);

  const next = page.getByRole('button', { name: 'Next page' });
  await next.press('Enter');
  await expect(page.getByRole('link', { name: /Screw/ })).toBeVisible();
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Previous page' }).press('Enter');
  await expect(page.getByRole('link', { name: /Motor 25/ })).toBeVisible();

  await searchPage(page, 'screw');
  await expect(
    page.getByText('Nothing has this name or synonym.'),
  ).toBeVisible();
  expect(reads.slice(-2)).toEqual([
    '/classes/resolve?locale=en&term=screw',
    '/classes?limit=25&name=screw',
  ]);
  await expect(page).toHaveURL(catalog);
  await searchPage(page, 'Screw');
  const selection = page.getByRole('link', { name: /Screw/ });
  await expect(selection).toHaveAttribute('href', bookmark);
  await selection.press('Enter');
  await expect(page).toHaveURL(bookmark);
  await expect(
    page.getByRole('heading', { name: /Screw · Revision 2/ }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Material/ })).toContainText(
    /Required.*Choice.*Stainless steel/,
  );
  await expect(page.getByRole('row', { name: /Nominal mass/ })).toContainText(
    /Optional.*Decimal number.*KG/,
  );
  await expect(
    page.getByRole('row', { name: /Thread designation/ }),
  ).toContainText('Text');
  expect(reads.slice(-4).sort()).toEqual(
    [
      `${exact}?`,
      ...[material, mass, thread].map((id) => `/attributes/${id}?`),
    ].sort(),
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('fixture: Workspace link and goal converge; the German definition catalog fits a narrow dark view', async ({
  page,
}) => {
  await openSession(page);
  const gateway: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/v1/workspace/goals')
      gateway.push(request.method());
  });
  await page.route(`**${owner}/**`, (route) => {
    const { path, query } = ownerRead(route);
    if (path.endsWith('/resolve'))
      return route.fulfill({ json: { outcome: 'none', matches: [] } });
    expect(query.get('limit')).toBe('25');
    if (path === '/classes') return route.fulfill({ json: { items: [] } });
    expect(path).toBe('/attributes');
    const items = Object.entries(definitions)
      .filter(
        ([, definition]) =>
          !query.has('name') || query.get('name') === definition.name,
      )
      .map(([id, definition]) => ({ id, definition }));
    return route.fulfill({ json: { items } });
  });
  await page.goto('/local-access');
  await connect(page);
  await openWorkspaceSearch(page);
  await page
    .getByRole('navigation', { name: 'Workspace workflows' })
    .getByRole('link', { name: 'Browse article classes' })
    .press('Enter');
  await expect(page).toHaveURL(catalog);
  await searchPage(page, 'Screw');
  await expect(page.getByText('Searched for:')).toBeVisible();
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Browse article classes');
  await goal.press('Enter');
  await expect(page.getByText('Searched for:')).toHaveCount(0);
  await expect(page).toHaveURL(catalog);
  expect(gateway).toEqual([]);
  await page.getByRole('link', { name: 'Reusable attributes' }).click();
  await expect(page.getByRole('row', { name: /Pole pairs/ })).toContainText(
    'Integer',
  );
  await expect(page.getByRole('row', { name: /Galvanized/ })).toContainText(
    'Yes or no',
  );
  await setWorkspaceLanguage(page, 'de');
  await choosePreference(page, /^Farbschema/, 'Dunkles Design');
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(
    page.getByRole('heading', {
      name: 'Wiederverwendbare Attribute',
    }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Galvanized/ })).toContainText(
    'Ja oder nein',
  );
  await searchPage(page, 'Nominal mass');
  await expect(page.getByRole('row', { name: /Nominal mass/ })).toContainText(
    /Dezimalzahl.*Einheit: kg/,
  );
  await expect(page.getByRole('row', { name: /Pole pairs/ })).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('fixture: a bookmark waits for the linked scope and cancels pending definitions on a scope change', async ({
  page,
}) => {
  await openSession(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const reads: string[] = [];
  const localizedClass = `${exact}/localized`;
  const localizedSlot = `/attributes/${mass}/localized`;
  const slotPath = `${owner}${localizedSlot}`;
  await page.route(`**${owner}/**`, async (route) => {
    const { path } = ownerRead(route);
    reads.push(path);
    if (path === localizedClass)
      return route.fulfill({
        json: {
          locale: 'en',
          label: 'Screw',
          synonyms: [],
          resource: { ...screwRevision, attributes: [slot(mass, false)] },
        },
      });
    expect(path).toBe(localizedSlot);
    await held;
    await route
      .fulfill({
        json: {
          locale: 'en',
          label: 'Nominal mass',
          synonyms: [],
          resource: definitions[mass],
        },
      })
      .catch(() => {});
  });
  await page.goto(localizedBookmark);
  await expect(page.getByText(/Sign in to see article classes/)).toBeVisible();
  await openWorkspaceAccess(page);
  await connect(page);
  await chooseScope(page, '1');
  await openReturnLink(page);
  await expect(
    page.getByText(/This link belongs to another company/),
  ).toBeVisible();
  expect(reads).toEqual([]);
  const requested = page.waitForRequest(
    (request) => new URL(request.url()).pathname === slotPath,
  );
  const aborted = page.waitForEvent(
    'requestfailed',
    (request) => new URL(request.url()).pathname === slotPath,
  );
  try {
    await chooseScope(page, '0');
    await requested;
    await chooseScope(page, '1');
    await aborted;
    await expect(
      page.getByText(/This link belongs to another company/),
    ).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole('main').getByText('Nominal mass')).toHaveCount(0);
  expect(reads).toEqual([localizedClass, localizedSlot]);

  await page.goto(localizedBookmark.replace(tenant, otherTenant));
  await openWorkspaceAccess(page);
  await connect(page);
  await openReturnLink(page);
  await expect(
    page.getByText(/belongs to a company where you may not open this/),
  ).toBeVisible();
  expect(reads).toEqual([localizedClass, localizedSlot]);
});

test('fixture: unverified permission, old routes, owner denial and missing definitions are distinct', async ({
  page,
}) => {
  await openSession(page, false);
  const requests: string[] = [];
  let state: 'old' | 'denied' | 'unknown' | 'partial' = 'old';
  await page.route(`**${owner}/**`, (route) => {
    const { path } = ownerRead(route);
    requests.push(path);
    if (state === 'old') return route.fulfill({ status: 404, body: '' });
    if (state === 'denied') return route.fulfill({ status: 403 });
    if (path === '/classes') return route.fulfill({ json: { items: [] } });
    if (state === 'unknown' || path.endsWith(material)) return missing(route);
    if (path === exact) return route.fulfill({ json: screwRevision });
    if (path.endsWith(mass))
      return route.fulfill({
        json: { ...definitions[mass], organization_id: otherOrganization },
      });
    return route.fulfill({ json: definitions[thread] });
  });
  await page.goto(catalog);
  await openWorkspaceAccess(page);
  await connect(page);
  await openReturnLink(page);
  await expect(
    page.getByText(
      'You do not have access to article classes in this company.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Browse article classes' }),
  ).toHaveCount(0);
  expect(requests).toEqual([]);

  await openSession(page);
  await page.goto(bookmark);
  await openWorkspaceAccess(page);
  await connect(page);
  await openReturnLink(page);
  const unavailable = page.getByText('The class data could not be loaded.');
  await expect(unavailable).toBeVisible();
  state = 'denied';
  await page.getByRole('button', { name: 'Load again' }).press('Enter');
  await expect(
    page.getByText('You do not have access to article classes.'),
  ).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);

  state = 'old';
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Article classes', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Article classes' }),
  ).toBeVisible();
  await expect(unavailable).toBeVisible();
  state = 'unknown';
  await page.goBack();
  await expect(
    page.getByText('This class was not found in this company.'),
  ).toBeVisible();

  state = 'partial';
  await page.goForward();
  await page.goBack();
  await expect(page.getByText('This attribute was not found.')).toBeVisible();
  await expect(
    page.getByText('This attribute could not be loaded.'),
  ).toBeVisible();
  await expect(page.getByText('Thread designation')).toBeVisible();
  await expect(page.getByRole('main').getByText('Nominal mass')).toHaveCount(0);
});

const articleCatalogPath = `${exact}/articles`;
const matchingArticle = {
  id: uuid(226),
  sku: 'NM-SCREW',
  name: 'Stainless screw',
  revision: 1,
  assignment_revision: 3,
};

async function catalogFixture(
  page: Page,
  read: (route: Route, query: URLSearchParams) => Promise<void>,
  revision = screwRevision,
  facets?: (route: Route, query: URLSearchParams) => Promise<void>,
) {
  await page.route(`**${owner}/**`, (route) => {
    const url = new URL(route.request().url());
    // Owners before core#550 have no facet route.
    if (url.pathname === `${owner}${exact}/facets`)
      return facets
        ? facets(route, url.searchParams)
        : route.fulfill({ status: 404 });
    const { path, query } = ownerRead(route);
    if (path === exact) return route.fulfill({ json: revision });
    if (path.startsWith('/attributes/'))
      return route.fulfill({
        json: definitions[path.slice('/attributes/'.length)],
      });
    if (path === '/classes')
      return route.fulfill({
        json: {
          items: [{ id: screw, revision: 2, articles: 3, class: revision }],
        },
      });
    expect(path).toBe(articleCatalogPath);
    return read(route, query);
  });
}

async function connectToBookmark(page: Page) {
  await page.goto(bookmark);
  await openWorkspaceAccess(page);
  await connect(page);
  await openReturnLink(page);
  await expect(page).toHaveURL(bookmark);
}

test('fixture: Workspace finds M8 with an exact predicate, pages by article ID, and opens the scoped article by keyboard', async ({
  page,
}) => {
  await openSession(page, true, true);
  const queries: string[] = [];
  const firstPage = Array.from({ length: 25 }, (_, index) => ({
    ...matchingArticle,
    id: uuid(201 + index),
    sku: `M8-SCREW-${index + 1}`,
  }));
  await catalogFixture(page, (route, query) => {
    queries.push(query.toString());
    const [criterion] = JSON.parse(query.get('criteria') ?? '[]') as {
      value?: string;
    }[];
    if (!criterion)
      return route.fulfill({ json: { items: [matchingArticle] } });
    if (criterion.value !== 'M8') return route.fulfill({ json: { items: [] } });
    if (query.has('after'))
      return route.fulfill({ json: { items: [matchingArticle] } });
    return route.fulfill({
      json: { items: firstPage, next_after: uuid(225) },
    });
  });
  await page.route(`**/v1/articles/${matchingArticle.id}`, (route) => {
    expect(route.request().method()).toBe('GET');
    expect(route.request().headers()['x-nabs-tenant']).toBe(tenant);
    expect(route.request().headers()['x-nabs-organization']).toBe(organization);
    const { id, sku, name, revision } = matchingArticle;
    return route.fulfill({ json: { id, sku, name, revision } });
  });
  await page.goto('/local-access');
  await connect(page);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Find articles by classification');
  await goal.press('Enter');
  await page.getByRole('link', { name: /^Screw/ }).press('Enter');
  await expect(page).toHaveURL(bookmark);
  const results = page.getByRole('region', {
    name: 'Find articles by classification',
  });
  // The class opens with all its articles.
  await expect(results.getByRole('link', { name: /NM-SCREW/ })).toBeVisible();
  await results
    .getByLabel('Attribute filter')
    .selectOption({ label: 'Thread designation' });
  const value = results.getByLabel('Exact value');
  await value.fill(' m8 ');
  await value.press('Enter');
  await expect(
    results.getByText('No articles match these filters.'),
  ).toBeVisible();
  await value.fill('M8');
  await value.press('Enter');
  const first = results.getByRole('link', { name: /M8-SCREW-25/ });
  await expect(first).toBeVisible();
  const next = results.getByRole('button', { name: 'Next page' });
  await next.press('Enter');
  const article = results.getByRole('link', { name: /NM-SCREW/ });
  const target = `/products/${matchingArticle.id}?tenant=${tenant}&organization=${organization}`;
  await expect(article).toHaveAttribute('href', target);
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await results.getByRole('button', { name: 'Previous page' }).press('Enter');
  await expect(first).toBeVisible();
  await next.press('Enter');
  await article.press('Enter');
  await expect(page).toHaveURL(target);
  await expect(
    page.getByRole('heading', { name: 'Stainless screw', exact: true }),
  ).toBeVisible();
  const filter = (value: string) =>
    new URLSearchParams({
      limit: '25',
      criteria: JSON.stringify([{ attribute_id: thread, type: 'text', value }]),
    }).toString();
  expect(queries).toEqual([
    'limit=25',
    filter(' m8 '),
    filter('M8'),
    `${filter('M8')}&after=${uuid(225)}`,
    filter('M8'),
    `${filter('M8')}&after=${uuid(225)}`,
  ]);
});

test('fixture: attribute counts follow the applied filters, not paging, and malformed counts stay unavailable', async ({
  page,
}) => {
  await openSession(page, true, true);
  const facetQueries: (string | null)[] = [];
  let malformed = false;
  await catalogFixture(
    page,
    (route) => route.fulfill({ json: { items: [matchingArticle] } }),
    screwRevision,
    (route, query) => {
      const headers = route.request().headers();
      expect(headers['x-nabs-tenant']).toBe(tenant);
      expect(headers['x-nabs-classification-types']).toBe('boolean');
      expect(headers['x-nabs-classification-constraints']).toBe(
        'numeric-range',
      );
      expect(headers['x-nabs-classification-multi-select']).toBe('true');
      facetQueries.push(query.get('criteria'));
      return route.fulfill({
        json: {
          class_id: screw,
          class_revision: 2,
          articles: 3,
          ordered_by_hand: false,
          attributes: [
            {
              attribute_id: material,
              name: 'Material',
              type: 'enum',
              required: true,
              recorded: 3,
              unknown: 0,
              relevance: 50,
              values: [
                { value: 'Stainless steel', count: 3 },
                { value: 'Brass', count: 0 },
              ],
            },
            {
              attribute_id: mass,
              name: 'Nominal mass',
              type: 'decimal',
              required: false,
              recorded: 2,
              unknown: malformed ? 0 : 1,
              relevance: 50,
              unit: 'KG',
              min: '0.004',
              max: '0.012',
            },
            {
              attribute_id: thread,
              name: 'Thread designation',
              type: 'text',
              required: true,
              recorded: 3,
              unknown: 0,
              relevance: 50,
            },
          ],
        },
      });
    },
  );
  await connectToBookmark(page);
  const results = page.getByRole('region', {
    name: 'Find articles by classification',
  });
  await results
    .getByLabel('Attribute filter')
    .selectOption({ label: 'Thread designation' });
  await results.getByLabel('Exact value').fill('M8');
  await results.getByLabel('Exact value').press('Enter');
  const counts = results.getByRole('region', { name: 'Attribute counts' });
  await expect(
    counts.getByText(
      '3 Articles of this class revision match the attribute filters.',
    ),
  ).toBeVisible();
  await expect(counts.getByText('Stainless steel: 3')).toBeVisible();
  await expect(counts.getByText('Brass: 0')).toBeVisible();
  await expect(counts.getByText('0.004 KG – 0.012 KG')).toBeVisible();
  await expect(
    counts.getByText('With a value: 2 · Without a value: 1'),
  ).toBeVisible();
  expect(facetQueries).toEqual([
    null,
    JSON.stringify([{ attribute_id: thread, type: 'text', value: 'M8' }]),
  ]);

  malformed = true;
  await results.getByLabel('Exact value').fill('M10');
  await results.getByLabel('Exact value').press('Enter');
  await expect(
    counts.getByText('The counts could not be loaded.'),
  ).toBeVisible();
  await expect(counts.getByText('Stainless steel: 3')).toHaveCount(0);
  expect(facetQueries).toHaveLength(3);
});

test('fixture: German Workspace combines exact decimal, integer, boolean and text on mobile', async ({
  page,
}) => {
  await openSession(page, true, true);
  const queries: string[] = [];
  await catalogFixture(
    page,
    (route, query) => {
      queries.push(query.toString());
      expect(route.request().headers()['x-nabs-classification-types']).toBe(
        queries.length === 3 ? 'boolean' : undefined,
      );
      return route.fulfill({
        json: {
          items: query.has('criteria')
            ? [matchingArticle]
            : [
                {
                  ...matchingArticle,
                  sku: 'THREAD-UNCONFIRMED',
                  name: 'Unconfirmed thread',
                },
              ],
        },
      });
    },
    {
      ...screwRevision,
      attributes: [
        ...screwRevision.attributes,
        slot(poles, false),
        slot(galvanized, false),
      ],
    },
  );
  await page.goto('/local-access');
  await connect(page);
  await setWorkspaceLanguage(page, 'de');
  await page.setViewportSize({ width: 360, height: 800 });
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Artikel nach Klassifikation finden');
  await goal.press('Enter');
  await page.getByRole('link', { name: /^Screw/ }).press('Enter');
  const catalogRegion = page.getByRole('region', {
    name: 'Artikel nach Klasse finden',
  });
  const attribute = catalogRegion.getByLabel('Attributfilter');
  const find = catalogRegion.getByRole('button', { name: 'Filter anwenden' });
  await expect(
    catalogRegion.getByRole('link', { name: /THREAD-UNCONFIRMED/ }),
  ).toBeVisible();
  await expect(
    catalogRegion.getByText(/Artikel ohne Wert für ein Attribut fehlen dann/),
  ).toBeVisible();
  await attribute.selectOption({ label: 'Nominal mass' });
  const value = catalogRegion.getByLabel('Exakter Wert');
  await expect(value).toHaveAccessibleDescription(/Dezimalzahl \(kg\)/);
  await value.fill('1e3');
  await find.press('Enter');
  await expect(value).toBeFocused();
  await expect(value).toHaveAttribute('aria-invalid', 'true');
  await value.fill('9007199254740993,000001');
  await find.press('Enter');
  await expect(
    catalogRegion.getByRole('link', { name: /NM-SCREW/ }),
  ).toBeVisible();
  const add = catalogRegion.getByRole('button', { name: 'Filter hinzufügen' });
  const row = (index: number) =>
    catalogRegion.getByRole('group', { name: `Filter ${index}` });
  await add.press('Enter');
  const second = row(2).getByLabel('Attributfilter');
  await expect(second).toBeFocused();
  await expect(
    second.getByRole('option', { name: 'Nominal mass' }),
  ).toBeDisabled();
  await second.selectOption(poles);
  await row(2).getByLabel('Exakter Wert').fill('0');
  await add.press('Enter');
  await row(3).getByLabel('Attributfilter').selectOption(galvanized);
  const boolean = row(3).getByLabel('Exakter Wert');
  await find.press('Enter');
  await expect(boolean).toBeFocused();
  await boolean.selectOption({ label: 'Nein' });
  await add.press('Enter');
  await expect(add).toBeDisabled();
  await row(4).getByLabel('Attributfilter').selectOption(thread);
  const exactThread = row(4).getByLabel('Exakter Wert');
  await exactThread.fill(' M8 ');
  await exactThread.press('Enter');
  await expect(
    catalogRegion.getByRole('link', { name: /NM-SCREW/ }),
  ).toBeVisible();
  await expect(
    catalogRegion.getByText('9007199254740993,000001 kg', { exact: true }),
  ).toBeVisible();
  await expect(
    catalogRegion.locator('bdi').filter({ hasText: /^Nein$/ }),
  ).toBeVisible();
  const decimal = {
    attribute_id: mass,
    type: 'decimal',
    value: '9007199254740993.000001',
    unit: 'KG',
  };
  expect(queries).toEqual([
    'limit=25',
    new URLSearchParams({
      limit: '25',
      criteria: JSON.stringify([decimal]),
    }).toString(),
    new URLSearchParams({
      limit: '25',
      criteria: JSON.stringify([
        decimal,
        { attribute_id: poles, type: 'integer', value: 0 },
        { attribute_id: galvanized, type: 'boolean', value: false },
        { attribute_id: thread, type: 'text', value: ' M8 ' },
      ]),
    }).toString(),
  ]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('fixture: exact conjunctions keep their cursor, reject incomplete and duplicate filters, and clear stale pages on edit or reset', async ({
  page,
}) => {
  await openSession(page, true, true);
  const queries: URLSearchParams[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const continuation = { ...matchingArticle, sku: 'NM-NEXT', id: uuid(227) };
  await catalogFixture(
    page,
    async (route, query) => {
      queries.push(query);
      if (query.has('after')) {
        await held;
        return route
          .fulfill({ json: { items: [continuation] } })
          .catch(() => {});
      }
      if (!query.has('criteria')) return route.fulfill({ json: { items: [] } });
      return route.fulfill({
        json: {
          items: Array.from({ length: 25 }, (_, index) => ({
            ...matchingArticle,
            id: uuid(202 + index),
            sku: index === 24 ? matchingArticle.sku : `FIXTURE-${index}`,
          })),
          next_after: matchingArticle.id,
        },
      });
    },
    combinedRevision,
  );
  await connectToBookmark(page);
  const results = page.getByRole('region', {
    name: 'Find articles by classification',
  });
  const row = (index: number) =>
    results.getByRole('group', { name: `Filter ${index}` });
  const attribute = (index: number) =>
    row(index).getByLabel('Attribute filter');
  const value = (index: number) => row(index).getByLabel('Exact value');
  const add = results.getByRole('button', { name: 'Add filter' });
  const find = results.getByRole('button', {
    name: 'Apply filters',
    exact: true,
  });

  await attribute(1).selectOption(thread);
  await value(1).fill('M8 & +');
  await add.press('Enter');
  await expect(attribute(2)).toBeFocused();
  await find.press('Enter');
  await expect(attribute(2)).toBeFocused();
  await expect(attribute(2)).toHaveAttribute('aria-invalid', 'true');
  await expect(
    attribute(2).getByRole('option', { name: 'Thread designation' }),
  ).toBeDisabled();
  // Exercise the guard separately from the native disabled option.
  await attribute(2).evaluate((element, id) => {
    if (!(element instanceof HTMLSelectElement))
      throw new Error('Expected select');
    element.value = id;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, thread);
  await find.press('Enter');
  await expect(
    results.getByText('Choose a different attribute for each filter.'),
  ).toBeVisible();
  await attribute(2).selectOption(material);
  await row(2)
    .getByRole('combobox', { name: 'Exact value', exact: true })
    .selectOption('Stainless steel');
  await add.press('Enter');
  await attribute(3).selectOption(finish);
  await value(3).fill('   ');
  await find.press('Enter');
  await expect(value(3)).toBeFocused();
  await expect(value(3)).toHaveAttribute('aria-invalid', 'true');
  expect(queries).toHaveLength(1);
  await value(3).fill('  Matte  ');
  await find.press('Enter');
  await expect(results.getByRole('link', { name: /NM-SCREW/ })).toBeVisible();
  expect(JSON.parse(queries[1].get('criteria') ?? '')).toEqual([
    { attribute_id: thread, type: 'text', value: 'M8 & +' },
    { attribute_id: material, type: 'enum', value: 'Stainless steel' },
    { attribute_id: finish, type: 'text', value: '  Matte  ' },
  ]);
  await add.press('Enter');
  await attribute(4).selectOption(drive);
  await value(4).fill('TX');
  await expect(add).toBeDisabled();
  await find.press('Enter');
  const article = results.getByRole('link', { name: /NM-SCREW/ });
  await expect(article).toHaveAttribute(
    'href',
    `/products/${matchingArticle.id}?tenant=${tenant}&organization=${organization}`,
  );
  const four = JSON.stringify([
    { attribute_id: thread, type: 'text', value: 'M8 & +' },
    { attribute_id: material, type: 'enum', value: 'Stainless steel' },
    { attribute_id: finish, type: 'text', value: '  Matte  ' },
    { attribute_id: drive, type: 'text', value: 'TX' },
  ]);
  expect([...queries[2]]).toEqual([
    ['limit', '25'],
    ['criteria', four],
  ]);
  const endpoint = (url: string) => new URL(url).searchParams.has('after');
  const aborted = page.waitForEvent('requestfailed', (request) =>
    endpoint(request.url()),
  );
  try {
    await results.getByRole('button', { name: 'Next page' }).press('Enter');
    await expect.poll(() => queries.length).toBe(4);
    expect([...queries[3]]).toEqual([
      ['limit', '25'],
      ['criteria', four],
      ['after', matchingArticle.id],
    ]);
    await value(4).fill(' tx ');
    await aborted;
    await expect(results.getByRole('link', { name: /NM-NEXT/ })).toHaveCount(0);
  } finally {
    release();
  }
  await row(2).getByRole('button', { name: 'Remove filter 2' }).press('Enter');
  await expect(attribute(2)).toBeFocused();
  await expect(value(2)).toHaveValue('  Matte  ');
  await find.press('Enter');
  await expect(article).toBeVisible();
  expect([...queries[4]]).toEqual([
    ['limit', '25'],
    [
      'criteria',
      JSON.stringify([
        { attribute_id: thread, type: 'text', value: 'M8 & +' },
        { attribute_id: finish, type: 'text', value: '  Matte  ' },
        { attribute_id: drive, type: 'text', value: ' tx ' },
      ]),
    ],
  ]);
  await results.getByRole('button', { name: 'Reset filters' }).press('Enter');
  await expect(attribute(1)).toBeFocused();
  await expect(attribute(1)).toHaveValue('');
  await expect(article).toHaveCount(0);
  await expect(
    results.getByText('No articles match these filters.'),
  ).toBeVisible();
  expect(queries[5].toString()).toBe('limit=25');
});

test('fixture: catalog bookmark requires both grants and cancels an in-flight conjunction on scope change', async ({
  page,
}) => {
  await openSession(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  await catalogFixture(page, async (route, query) => {
    if (!query.has('criteria')) return route.fulfill({ json: { items: [] } });
    calls++;
    await held;
    await route.fulfill({ json: { items: [matchingArticle] } }).catch(() => {});
  });
  await connectToBookmark(page);
  await expect(
    page.getByText(/do not have access to the articles of this class/),
  ).toBeVisible();
  expect(calls).toBe(0);

  await openSession(page, true, true);
  await connectToBookmark(page);
  const endpoint = (url: string) =>
    new URL(url).pathname === `${owner}${articleCatalogPath}` &&
    new URL(url).searchParams.has('criteria');
  const requested = page.waitForRequest((request) => endpoint(request.url()));
  const aborted = page.waitForEvent('requestfailed', (request) =>
    endpoint(request.url()),
  );
  try {
    const first = page.getByRole('group', { name: 'Filter 1' });
    await first.getByLabel('Attribute filter').selectOption(thread);
    await first.getByLabel('Exact value').fill('M8');
    await page.getByRole('button', { name: 'Add filter' }).press('Enter');
    const second = page.getByRole('group', { name: 'Filter 2' });
    await second.getByLabel('Attribute filter').selectOption(material);
    await second.getByLabel('Exact value').selectOption('Stainless steel');
    await page
      .getByRole('button', { name: 'Apply filters', exact: true })
      .press('Enter');
    await requested;
    await chooseScope(page, '1');
    await aborted;
    await expect(
      page.getByText(/This link belongs to another company/),
    ).toBeVisible();
    await chooseScope(page, '0');
    const catalog = page.getByRole('region', {
      name: 'Find articles by classification',
    });
    await expect(catalog.getByLabel('Attribute filter')).toHaveValue('');
    await expect(page.getByRole('link', { name: /NM-SCREW/ })).toHaveCount(0);
    expect(calls).toBe(1);
  } finally {
    release();
  }
});

test('fixture: exact membership is a single scoped filter, distinguishes denial and cancels on scope change', async ({
  page,
}) => {
  await openSession(page, true, true);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  await catalogFixture(
    page,
    async (route, query) => {
      if (!query.has('criteria')) return route.fulfill({ json: { items: [] } });
      expect([...query]).toEqual([
        ['limit', '25'],
        [
          'criteria',
          JSON.stringify([
            { attribute_id: treatments, type: 'multi_select', value: 'oiled' },
          ]),
        ],
      ]);
      expect(
        route.request().headers()['x-nabs-classification-multi-select'],
      ).toBe('true');
      expect(
        route.request().headers()['x-nabs-classification-types'],
      ).toBeUndefined();
      calls++;
      if (calls === 2) return route.fulfill({ status: 403 });
      if (calls === 3) await held;
      await route
        .fulfill({ json: { items: [matchingArticle] } })
        .catch(() => {});
    },
    {
      ...screwRevision,
      attributes: [...screwRevision.attributes, slot(treatments, false)],
    },
  );

  await connectToBookmark(page);
  const catalog = page.getByRole('region', {
    name: 'Find articles by classification',
  });
  const firstFilter = catalog.getByRole('group', { name: 'Filter 1' });
  const secondFilter = catalog.getByRole('group', { name: 'Filter 2' });
  const attribute = firstFilter.getByLabel('Attribute filter');
  const add = catalog.getByRole('button', { name: 'Add filter' });
  const find = catalog.getByRole('button', {
    name: 'Apply filters',
    exact: true,
  });
  const result = catalog.getByRole('link', { name: /NM-SCREW/ });
  await add.press('Enter');
  await expect(secondFilter.getByLabel('Attribute filter')).toBeFocused();
  await expect(
    firstFilter.getByRole('option', { name: 'Surface treatments' }),
  ).toBeDisabled();
  await secondFilter
    .getByRole('button', { name: 'Remove filter 2' })
    .press('Enter');
  await expect(secondFilter).toHaveCount(0);
  await expect(attribute).toBeFocused();
  await attribute.selectOption(treatments);
  await expect(add).toBeDisabled();
  await catalog.getByLabel('Exact choice ID').selectOption('oiled');
  await find.press('Enter');
  await expect(
    catalog.getByText('Surface treatments contains oiled'),
  ).toBeVisible();
  await expect(result).toBeVisible();
  await find.press('Enter');
  await expect(
    catalog.getByText('You do not have access to these articles.'),
  ).toBeVisible();
  await expect(result).toHaveCount(0);

  const endpoint = (url: string) =>
    new URL(url).pathname === `${owner}${articleCatalogPath}`;
  const requested = page.waitForRequest((request) => endpoint(request.url()));
  const aborted = page.waitForEvent('requestfailed', (request) =>
    endpoint(request.url()),
  );
  try {
    await find.press('Enter');
    await requested;
    await chooseScope(page, '1');
    await aborted;
    await expect(
      page.getByText(/This link belongs to another company/),
    ).toBeVisible();
    await chooseScope(page, '0');
    await expect(attribute).toHaveValue('');
    await expect(result).toHaveCount(0);
    expect(calls).toBe(3);
  } finally {
    release();
  }
});

test('fixture: catalog separates unavailable, denied, missing, incompatible and malformed owner evidence', async ({
  page,
}) => {
  await openSession(page, true, true);
  let state:
    | 'old'
    | 'denied'
    | 'missing'
    | 'incompatible'
    | 'unsupported'
    | 'malformed' = 'old';
  await catalogFixture(page, (route) => {
    switch (state) {
      case 'old':
        return route.fulfill({ status: 404, body: '' });
      case 'unsupported':
        return route.fulfill({ status: 406 });
      case 'denied':
        return route.fulfill({ status: 403 });
      case 'missing':
        return missing(route);
      case 'incompatible':
        return route.fulfill({ status: 422 });
      case 'malformed':
        return route.fulfill({
          json: { items: [matchingArticle], next_after: matchingArticle.id },
        });
    }
  });
  await connectToBookmark(page);
  const find = page.getByRole('button', { name: 'Apply filters', exact: true });
  const unavailable = page.getByText('The articles could not be loaded.');
  await find.press('Enter');
  await expect(unavailable).toBeVisible();
  state = 'denied';
  await page.getByRole('button', { name: 'Load again' }).press('Enter');
  await expect(
    page.getByText('You do not have access to these articles.'),
  ).toBeVisible();
  state = 'missing';
  await find.press('Enter');
  await expect(
    page.getByText('This class was not found in this company.'),
  ).toBeVisible();
  state = 'incompatible';
  await page.getByLabel('Attribute filter').selectOption({ label: 'Material' });
  await page.getByLabel('Exact value').selectOption('Stainless steel');
  await find.press('Enter');
  await expect(
    page.getByText(/This filter does not fit this class/),
  ).toBeVisible();
  state = 'malformed';
  await find.press('Enter');
  await expect(unavailable).toBeVisible();
  state = 'unsupported';
  await find.press('Enter');
  const unsupported = page.getByText(
    'These filters do not work here. Choose others.',
  );
  await expect(unsupported).toBeVisible();
});
