import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { test } from '@playwright/test';
import {
  chooseScope,
  expectScope,
  openWorkspaceAccess,
  setWorkspaceLanguage,
  showPageTools,
} from './support/workspace-preferences';
import {
  closeWorkspaceSearch,
  openPageFilters,
  openWorkspaceSearch,
  searchPage,
  workspaceGoal,
  workspaceSearchText,
} from './support/workspace-search';

// The applied role shows as a chip; the filter itself is in the central search.
function roleChip(page: Page, role: string) {
  return page.getByRole('main').getByRole('button', {
    name: new RegExp(
      `^(Remove filter|Filter entfernen): (Role|Rolle): ${role}$`,
    ),
  });
}

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherOrganization = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const foreignOrganization = '67d93148-98a5-4c6e-98ef-178aab0a6288';
const list = /\/v1\/partners\?/;
const searchPath = '/v1/partners:search';
const searchRoute = `**${searchPath}`;

function customer(index: number) {
  const suffix = String(index).padStart(3, '0');
  return {
    id: `bf8e6e2b-62eb-41b8-8dc6-000000000${suffix}`,
    tenant_id: tenant,
    organization_id: organization,
    created_by: 'ba158d83-d69c-4cdd-95e3-0464e5e54684',
    schema_version: 1,
    revision: 1,
    code: `C-${suffix}`,
    name: `Synthetic Customer ${suffix}`,
    roles: ['customer'],
  };
}

const last = customer(26);
const match = {
  id: last.id,
  code: last.code,
  name: last.name,
  roles: last.roles,
};
const ownerDetail = `/v1/partners/${last.id}`;
const scopeQuery = `tenant=${tenant}&organization=${organization}`;
const customerCatalog = `/partners?${scopeQuery}&role=customer`;
const supplierCatalog = `/partners?${scopeQuery}&role=supplier`;
const scopedDetail = `/partners/${last.id}?${scopeQuery}`;
const customerDetail = `${scopedDetail}&role=customer`;
const customerFile = `/partners/${last.id}/file?${scopeQuery}&role=customer`;
// The list opens the file; the master data are its second tab.
const openMasterData = (page: Page, name = 'Master data') =>
  page.getByRole('main').getByRole('link', { name, exact: true }).click();
const address = {
  street: 'Example Road 10',
  postal_code: '10115',
  city: 'Berlin',
  country: 'DE',
};

async function connect(page: Page, permissions = ['master-data.partner.read']) {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [organization, otherOrganization].map((id) => ({
          tenant_id: tenant,
          organization_id: id,
          permissions,
        })),
      },
    }),
  );
  await page.goto('/local-access');
  await page.locator('#credential').fill('synthetic-partner-reader');
  await page.locator('#credential').press('Enter');
  await expectScope(page);
}

test('fixture: register both partner roles on mobile and open the scoped readback', async ({
  page,
}) => {
  const created = { ...last, roles: ['customer', 'supplier'] };
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route(list, (route) =>
    route.fulfill({ json: { items: [], next_after: null } }),
  );
  await page.route('**/v1/partners:register', (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    expect(request.postDataJSON()).toEqual({
      code: created.code,
      name: created.name,
      roles: created.roles,
    });
    return route.fulfill({
      status: 201,
      headers: { Location: ownerDetail },
      json: created,
    });
  });
  await page.route(`**${ownerDetail}`, (route) =>
    route.fulfill({ json: created }),
  );
  await connect(page, [
    'master-data.partner.read',
    'master-data.partner.register',
  ]);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Browse suppliers');
  await goal.press('Enter');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'New partner' }).click();
  await expect(
    main.getByRole('heading', { name: 'New business partner' }),
  ).toBeVisible();
  await main.getByLabel('Name', { exact: true }).fill(created.name);
  const code = main.getByRole('textbox', { name: 'Partner code', exact: true });
  await code.fill(created.code);
  await expect(main.getByRole('checkbox', { name: 'Supplier' })).toBeChecked();
  const customer = main.getByRole('checkbox', { name: 'Customer' });
  await expect(customer).not.toBeChecked();
  await customer.click();
  await expect(customer).toBeChecked();
  await main.getByRole('button', { name: 'Create partner' }).click();
  await expect(page).toHaveURL(`${scopedDetail}&role=supplier`);
  await expect(main.getByRole('heading', { name: created.name })).toBeVisible();
});

test('fixture: a new customer keeps its address and terms, and Create and next starts over', async ({
  page,
}) => {
  const created = { ...last, roles: ['customer'] };
  const posted: unknown[] = [];
  await page.route(list, (route) =>
    route.fulfill({ json: { items: [], next_after: null } }),
  );
  await page.route(searchRoute, (route) =>
    route.fulfill({ json: { items: [], next_after: null } }),
  );
  await page.route('**/v1/partners:register', (route) => {
    posted.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      headers: { Location: ownerDetail },
      json: created,
    });
  });
  await connect(page, [
    'master-data.partner.read',
    'master-data.partner.register',
  ]);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Browse customers');
  await goal.press('Enter');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'New partner' }).click();
  const name = main.getByLabel('Name', { exact: true });
  await name.fill(created.name);
  const code = main.getByRole('textbox', { name: 'Partner code', exact: true });
  await expect(code).toHaveValue(/^SYNTHETIC/);
  // Each wrong value is named on its own.
  const next = main.getByRole('button', { name: 'Create and next' });
  await code.fill('NM/1');
  await next.click();
  await expect(main).toContainText('may hold only A–Z, digits and hyphens');
  await code.fill(created.code);
  await expect(main.getByRole('checkbox', { name: 'Customer' })).toBeChecked();
  await main.getByLabel('Street and number').fill(address.street);
  await next.click();
  await expect(main).toContainText('Complete the billing address');
  await main.getByLabel('Postal code').fill(address.postal_code);
  await main.getByLabel('City').fill(address.city);
  await main.getByLabel('Country code').fill('de');
  await main.getByLabel('Payment term in days').fill('400');
  await next.click();
  await expect(main).toContainText('whole days from 0 to 365');
  await main.getByLabel('Payment term in days').fill('30');
  await main.getByLabel('Cash discount in %').fill('2.50');
  await main.getByLabel('Discount period in days').fill('31');
  await next.click();
  await expect(main).toContainText('no more than the payment term');
  await main.getByLabel('Discount period in days').fill('10');
  await main.getByLabel('VAT ID').fill('12345');
  await next.click();
  await expect(main).toContainText('A VAT ID starts with two letters');
  await main.getByLabel('VAT ID').fill('ATU 123 456 78');
  await next.click();
  await expect(page.getByText(`${created.code} created.`)).toBeVisible();
  expect(posted).toEqual([
    {
      code: created.code,
      name: created.name,
      roles: ['customer'],
      profile: {
        address,
        delivery_address: address,
        payment_days: 30,
        vat_id: 'ATU12345678',
        cash_discount: { percent: '2.5', days: 10 },
      },
    },
  ]);
  await expect(page).toHaveURL(/\/partners\/new\?/);
  await expect(name).toHaveValue('');
  await expect(name).toBeFocused();
});

test('fixture: page by role and open the scoped profile by keyboard', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route(list, (route) => {
    const request = route.request();
    expect(request.method()).toBe('GET');
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    const { searchParams } = new URL(request.url());
    expect(
      [...searchParams.keys()].every((key) =>
        ['limit', 'role', 'after', 'sort', 'after_name'].includes(key),
      ),
    ).toBe(true);
    expect(searchParams.get('limit')).toBe('25');
    const role = searchParams.get('role');
    const after = searchParams.get('after');
    requests.push(`${role}:${after}`);
    if (role === 'supplier')
      return route.fulfill({ json: { items: [], next_after: null } });
    return route.fulfill({
      json: after
        ? { items: [last], next_after: null }
        : {
            items: Array.from({ length: 25 }, (_, index) =>
              customer(index + 1),
            ),
            next_after: customer(25).code,
          },
    });
  });
  await page.route(`**${ownerDetail}`, (route) => {
    expect(route.request().method()).toBe('GET');
    expect(route.request().headers()['x-nabs-organization']).toBe(organization);
    return route.fulfill({
      json: {
        ...last,
        profile: {
          contact: 'Example Contact',
          address,
          delivery_address: { ...address, street: 'Delivery Road 20' },
          currency: 'EUR',
          language: 'de',
          payment_days: 0,
        },
      },
    });
  });
  const modelRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/v1/workspace/goals')
      modelRequests.push(request.method());
  });
  await connect(page);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Browse customers');
  await goal.press('Enter');
  await expect(page).toHaveURL(customerCatalog);
  await expect(roleChip(page, 'Customer')).toBeVisible();
  await expect(page.getByRole('link', { name: 'C-001' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'C-026' })).toHaveCount(0);
  expect(requests).toEqual(['customer:null']);
  const next = page.getByRole('button', { name: 'Next page' });
  await next.press('Enter');
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  const link = page.getByRole('link', { name: 'C-026' });
  await expect(link).toHaveAttribute('href', customerFile);
  await page.getByRole('button', { name: 'Previous page' }).press('Enter');
  await expect(page.getByRole('link', { name: 'C-001' })).toBeVisible();
  await next.press('Enter');
  await link.press('Enter');
  await expect(page).toHaveURL(customerFile);
  await openMasterData(page);
  await expect(page).toHaveURL(customerDetail);
  await expect(page.getByRole('heading', { name: last.name })).toBeVisible();
  const main = page.getByRole('main');
  const addresses = main.locator('#partner-addresses address');
  await expect(addresses.first()).toHaveText(
    /Example Road 10\s*10115 Berlin\s*Germany/,
  );
  await expect(addresses.nth(1)).toHaveText(
    /Delivery Road 20\s*10115 Berlin\s*Germany/,
  );
  const terms = main.locator('#partner-terms dd');
  await expect(terms.nth(3)).toHaveText('German');
  await expect(terms.nth(4)).toHaveText('0 days');
  // Explanations live in the help panel, not between the record facts.
  await expect(main.getByText('The payment period recorded')).toHaveCount(0);
  const help = page.getByRole('button', { name: 'View help' });
  await help.press('Enter');
  const guide = page.getByRole('dialog', {
    name: 'Business partner guide',
  });
  await expect(
    guide.getByRole('heading', { name: 'Business partner guide' }),
  ).toBeFocused();
  await expect(guide).toContainText('A partner can have both roles.');
  await expect(guide).toContainText(
    'same company, organization and role filter',
  );
  await expect(guide).toContainText('a 30-day payment period');
  await expect(guide).not.toContainText('Revision');
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  expect(requests).toEqual([
    'customer:null',
    'customer:C-025',
    'customer:null',
    'customer:C-025',
  ]);
  const heading = page.getByRole('heading', { name: last.name });
  const first = page.getByRole('link', { name: 'C-001' });
  await page.goBack();
  await expect(page).toHaveURL(customerFile);
  await page.goBack();
  await expect(page).toHaveURL(customerCatalog);
  await expect(first).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(customerFile);
  await page.goForward();
  await expect(page).toHaveURL(customerDetail);
  await expect(heading).toBeVisible();
  await page.reload();
  await expect(heading).toHaveCount(0);
  await openWorkspaceAccess(page);
  await page.locator('#credential').fill('synthetic-partner-reader');
  await page.locator('#credential').press('Enter');
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  await expect(page).toHaveURL(customerDetail);
  await expect(heading).toBeVisible();
  const catalogCrumb = page
    .getByRole('navigation', { name: 'Breadcrumbs' })
    .getByRole('link', { name: 'Business partners' });
  await expect(catalogCrumb).toHaveAttribute('href', customerCatalog);
  await catalogCrumb.press('Enter');
  await expect(first).toBeVisible();
  // The role filter lives in the central search's page filters.
  await (
    await openPageFilters(page)
  )
    .getByLabel('Role', { exact: true })
    .selectOption('supplier');
  await expect(page).toHaveURL(supplierCatalog);
  await closeWorkspaceSearch(page);
  await expect(page.getByText('No partners match this filter.')).toBeVisible();
  await page.goBack();
  await expect(roleChip(page, 'Customer')).toBeVisible();
  await expect(first).toBeVisible();
  await page.goForward();
  await expect(roleChip(page, 'Supplier')).toBeVisible();
  await expect(page.getByText('No partners match this filter.')).toBeVisible();
  expect(requests.slice(-3)).toEqual([
    'supplier:null',
    'customer:null',
    'supplier:null',
  ]);
  expect(modelRequests).toEqual([]);
});

test('fixture: German mobile catalog and detail support keyboard and axe', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.route(list, (route) =>
    route.fulfill({
      json: { items: [{ ...last, roles: ['supplier'] }], next_after: null },
    }),
  );
  await page.route(`**${ownerDetail}`, (route) =>
    route.fulfill({
      json: {
        ...last,
        roles: ['supplier'],
        addresses: { billing: address, delivery: address },
      },
    }),
  );
  await connect(page);
  await setWorkspaceLanguage(page, 'de');
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Lieferanten durchsuchen');
  await goal.press('Enter');
  const role = roleChip(page, 'Lieferant');
  await expect(role).toBeVisible();
  const help = page.getByRole('button', { name: 'Hilfe zum Bereich' });
  await showPageTools(page);
  await help.press('Enter');
  const guide = page.getByRole('dialog', {
    name: 'Geschäftspartnerhilfe',
  });
  await expect(
    guide.getByRole('heading', { name: 'Geschäftspartnerhilfe' }),
  ).toBeFocused();
  await expect(guide).toContainText(
    'Ältere Dienste bieten möglicherweise nur eine begrenzte Suche',
  );
  await expect(guide).toContainText('Zahlungsfrist von 30 Tagen');
  expect(
    (await new AxeBuilder({ page }).include('#context-panel').analyze())
      .violations,
  ).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await expect(role).toBeVisible();
  const link = page.getByRole('link', { name: last.code });
  await expect(link).toHaveAttribute(
    'href',
    `/partners/${last.id}/file?${scopeQuery}&role=supplier`,
  );
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  // One result has nothing to sort: the link follows the filters.
  await page
    .getByRole('main')
    .getByRole('button', { name: /^(Filter löschen|Alle Filter löschen)$/ })
    .focus();
  await page.keyboard.press('Tab');
  const scrollport = page.locator('nabs-table-scroll').getByRole('region');
  if (await scrollport.count()) {
    await expect(scrollport).toBeFocused();
    await page.keyboard.press('Tab');
  }
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await openMasterData(page, 'Stammdaten');
  await expect(page.getByRole('heading', { name: last.name })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Rechnungsanschrift' }),
  ).toBeVisible();
  await expect(
    page.getByText('An die Rechnungsanschrift liefern'),
  ).toBeVisible();
  await expect(
    page.getByText('Es sind kein Kontakt und keine Zahlungsbedingungen'),
  ).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('fixture: record addresses and add a missing role at the reviewed revision', async ({
  page,
}) => {
  let record: Record<string, unknown> = {
    ...last,
    roles: ['supplier'],
  };
  const commands: unknown[] = [];
  let staleRole = true;
  await page.route(`**${ownerDetail}`, (route) =>
    route.fulfill({ json: record }),
  );
  await page.route(`**${ownerDetail}/set-addresses`, (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    const body = request.postDataJSON();
    commands.push(body);
    record = {
      ...record,
      revision: (record['revision'] as number) + 1,
      addresses: body.addresses,
    };
    return route.fulfill({ status: 204 });
  });
  await page.route(`**${ownerDetail}/assign-role`, (route) => {
    const body = route.request().postDataJSON();
    commands.push(body);
    // Another user changed the partner first; the readback shows their revision.
    if (staleRole) {
      staleRole = false;
      record = { ...record, revision: (record['revision'] as number) + 1 };
      return route.fulfill({
        status: 409,
        json: { error: 'stale_partner_revision' },
      });
    }
    record = {
      ...record,
      revision: (record['revision'] as number) + 1,
      roles: ['customer', 'supplier'],
    };
    return route.fulfill({ status: 204 });
  });
  await connect(page, [
    'master-data.partner.read',
    'master-data.partner.addresses.write',
    'master-data.partner.roles.assign',
  ]);
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, scopedDetail);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: last.name })).toBeVisible();
  const tasks = main.getByRole('navigation', { name: 'Tasks' });
  await expect(tasks.getByRole('listitem')).toHaveText([
    /Partner.*Done/,
    /Terms.*Optional/,
    /Addresses.*Open/,
    /Orders.*Optional/,
  ]);
  await expect(
    main.getByText('No order list is available for this partner'),
  ).toBeVisible();

  await main.getByRole('button', { name: 'Record addresses' }).click();
  await expect(main.getByLabel('Street and number')).toBeFocused();
  await main.getByLabel('Street and number').fill(' Harbor Street 3 ');
  await main.getByLabel('Postal code').fill('28195');
  await main.getByLabel('City').fill('Bremen');
  await main.getByLabel('Country code').fill('d');
  await main.getByRole('button', { name: 'Save addresses' }).click();
  await expect(
    main.getByText('Enter the country as a two-letter code', { exact: false }),
  ).toBeVisible();
  expect(commands).toEqual([]);
  await main.getByLabel('Country code').fill('de');
  await main.getByRole('button', { name: 'Save addresses' }).click();
  await expect(main.getByText('Addresses saved and read back.')).toBeVisible();
  const billing = {
    street: 'Harbor Street 3',
    postal_code: '28195',
    city: 'Bremen',
    country: 'DE',
  };
  expect(commands).toEqual([
    { expected_revision: 1, addresses: { billing, delivery: billing } },
  ]);
  await expect(main.locator('#partner-addresses address')).toHaveText(
    /Harbor Street 3\s*28195 Bremen\s*Germany/,
  );
  await expect(main.getByText('Deliver to the billing address')).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Edit addresses' }),
  ).toBeFocused();

  // The three-dot menu opens in an overlay outside main.
  const assign = page.getByRole('button', {
    name: 'Also sell to this partner',
  });
  const more = main.getByRole('button', { name: 'More actions' });
  await more.press('Enter');
  await expect(assign).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await more.click();
  await assign.click();
  await expect(main.getByText('Add the customer role?')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Add role' })).toBeFocused();
  await main.getByRole('button', { name: 'Cancel' }).click();
  expect(commands).toHaveLength(1);
  await more.click();
  await assign.click();
  await main.getByRole('button', { name: 'Add role' }).click();
  await expect(
    main.getByText('Someone else changed this partner.'),
  ).toBeVisible();
  // The readback's revision is used for the retry below, not shown.
  await more.click();
  await assign.click();
  await main.getByRole('button', { name: 'Add role' }).click();
  await expect(main.getByText('Role added and read back.')).toBeVisible();
  expect(commands.slice(1)).toEqual([
    { expected_revision: 2, role: 'customer' },
    { expected_revision: 3, role: 'customer' },
  ]);
  await expect(main.locator('.roles')).toHaveText(/Customer\s*Supplier/);
  await expect(more).toHaveCount(0);
  await expect(assign).toHaveCount(0);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
});

test('fixture: search beyond the browsed page, keep ranked results, and distinguish incomplete, empty and denied reads', async ({
  page,
}) => {
  const cursors: (string | null)[] = [];
  await page.route(list, (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('role')).toBe('customer');
    if (query.has('query')) return route.fulfill({ status: 400 });
    cursors.push(query.get('after'));
    return route.fulfill({
      json: {
        items: Array.from({ length: 25 }, (_, index) => customer(index + 1)),
        next_after: customer(25).code,
      },
    });
  });
  await page.route(`**${ownerDetail}`, (route) => {
    expect(route.request().method()).toBe('GET');
    expect(route.request().headers()['x-nabs-tenant']).toBe(tenant);
    expect(route.request().headers()['x-nabs-organization']).toBe(organization);
    return route.fulfill({ json: last });
  });
  const queries: string[] = [];
  await page.route(searchRoute, (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    const { query } = request.postDataJSON();
    expect(request.postDataJSON()).toEqual({
      query,
      role: 'customer',
      limit: 10,
    });
    queries.push(query);
    switch (query) {
      case 'c-026':
        return route.fulfill({ json: { matches: [match], truncated: false } });
      case 'Synthetic':
        return route.fulfill({
          json: {
            matches: [match, { ...match, id: customer(1).id, code: 'C-001' }],
            truncated: true,
          },
        });
      case 'denied':
        return route.fulfill({ status: 403 });
      case 'wrong role':
        return route.fulfill({
          json: {
            matches: [{ ...match, roles: ['supplier'] }],
            truncated: false,
          },
        });
      default:
        return route.fulfill({ json: { matches: [], truncated: false } });
    }
  });
  await connect(page);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Browse customers');
  await goal.press('Enter');
  await expect(page.getByRole('link', { name: 'C-025' })).toBeVisible();
  await expect(page.getByRole('link', { name: last.code })).toHaveCount(0);

  // The catalog searches through the central search; compact terms stay in the link.
  const status = page.getByRole('main').getByRole('status');
  await searchPage(page, ' c-026 ');
  await expect(status).toHaveText('Matching partners are shown below.');
  await expect(page.getByRole('link', { name: last.code })).toHaveAttribute(
    'href',
    customerFile,
  );
  await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0);
  await expect(page).toHaveURL(`${customerCatalog}&q=c-026`);

  await openWorkspaceSearch(page);

  await goal.fill('Find customer');
  await goal.press('Enter');
  await expect(
    page.getByText('Enter a partner code or name (1–120 characters).'),
  ).toBeVisible();
  expect(queries).toEqual(['c-026']);
  await openWorkspaceSearch(page);
  await goal.fill('Find customer c-026');
  // The previous search can still show the same success message.
  const resubmitted = page.waitForResponse(searchRoute);
  await goal.press('Enter');
  await resubmitted;
  // The header then shows the page's own search text.
  await expect(workspaceSearchText(page)).toHaveText('c-026');
  await expect(status).toHaveText('Matching partners are shown below.');
  expect(queries).toEqual(['c-026', 'c-026']);

  await searchPage(page, 'Synthetic');
  await expect(status).toHaveText(/Results are incomplete/);
  await expect(page.getByRole('table').getByRole('link')).toHaveText([
    'C-026',
    'C-001',
  ]);
  await searchPage(page, 'missing');
  await expect(status).toHaveText(
    'No matching partners for this filter in the selected organization.',
  );
  await expect(page.getByRole('table')).toHaveCount(0);
  await searchPage(page, 'denied');
  await expect(status).toHaveText(
    'You may not see business partners in this company.',
  );
  await searchPage(page, 'wrong role');
  await expect(status).toHaveText(
    /Master Data could not provide business partners/,
  );
  await expect(page.getByRole('link', { name: last.code })).toHaveCount(0);
  expect(cursors).toEqual([null]);
  expect(queries).toEqual([
    'c-026',
    'c-026',
    'Synthetic',
    'missing',
    'denied',
    'wrong role',
  ]);
  // Removing the search chip returns to browsing the role.
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Remove filter: “wrong role”' })
    .click();
  await expect(page.getByRole('link', { name: 'C-025' })).toBeVisible();
  await searchPage(page, 'c-026');
  await page.getByRole('link', { name: last.code }).press('Enter');
  await expect(page).toHaveURL(customerFile);
  await page.goBack();
  // Back restores the search kept in the link.
  await expect(page).toHaveURL(`${customerCatalog}&q=c-026`);
  await expect(page.getByRole('link', { name: last.code })).toBeVisible();
  await expect.poll(() => queries.length).toBe(8);
});

test('fixture: a scoped German supplier goal cancels its pending search on company change', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === searchPath || path === '/v1/workspace/goals')
      requests.push(path);
  });
  const browseScopes: (string | undefined)[] = [];
  await page.route(list, (route) => {
    browseScopes.push(route.request().headers()['x-nabs-organization']);
    if (new URL(route.request().url()).searchParams.has('query'))
      return route.fulfill({ status: 400 });
    return route.fulfill({ json: { items: [], next_after: null } });
  });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(searchRoute, async (route) => {
    expect(route.request().headers()['x-nabs-organization']).toBe(organization);
    expect(route.request().postDataJSON()).toEqual({
      query: 'NM-SUP',
      role: 'supplier',
      limit: 10,
    });
    await held;
    await route
      .fulfill({
        json: {
          matches: [{ ...match, roles: ['customer', 'supplier'] }],
          truncated: false,
        },
      })
      .catch(() => {});
  });
  await connect(page);
  await setWorkspaceLanguage(page, 'de');
  const goal = workspaceGoal(page);
  const started = page.waitForRequest(searchRoute);
  const aborted = page.waitForEvent(
    'requestfailed',
    (request) => new URL(request.url()).pathname === searchPath,
  );
  try {
    await openWorkspaceSearch(page);
    await goal.fill('Finde Lieferant NM-SUP');
    await goal.press('Enter');
    await started;
    await expect(page).toHaveURL(supplierCatalog);
    await expect(roleChip(page, 'Lieferant')).toBeVisible();
    // The header shows the page's search text while the dialog is closed.
    const field = workspaceSearchText(page);
    await expect(field).toHaveText('NM-SUP');
    await chooseScope(page, { index: 1 });
    await aborted;
    await expect(field).toHaveCount(0);
    await expect(page.getByRole('link', { name: last.code })).toHaveCount(0);
    expect(requests).toEqual([searchPath]);
    await chooseScope(page, { index: 0 });
    await expect(field).toHaveCount(0);
    await expect(roleChip(page, 'Lieferant')).toBeVisible();
    await expect.poll(() => browseScopes.length).toBeGreaterThan(0);
    expect(new Set(browseScopes)).toEqual(new Set([organization]));
  } finally {
    release();
  }
});

test('fixture: empty, unavailable and denied list states; scope change cancels a held detail read', async ({
  page,
}) => {
  let listStatus = 503;
  let listReads = 0;
  await page.route(list, (route) => {
    listReads++;
    return route.fulfill({
      status: listStatus,
      json: { items: [], next_after: null },
    });
  });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let detailReads = 0;
  await page.route(`**${ownerDetail}`, async (route) => {
    ++detailReads;
    await held;
    await route.fulfill({ json: last }).catch(() => {});
  });
  await connect(page);
  await page.getByRole('link', { name: 'Master data', exact: true }).click();
  await page
    .getByRole('link', { name: 'Business partners', exact: true })
    .click();
  const status = page.getByRole('main').getByRole('status');
  await expect(status).toHaveText(
    'Master Data could not provide business partners. Try again later.',
  );
  listStatus = 200;
  await page.getByRole('button', { name: 'Retry partner list' }).click();
  await expect(status).toHaveText('No partners match this filter.');
  listStatus = 403;
  await (
    await openPageFilters(page)
  )
    .getByLabel('Role', { exact: true })
    .selectOption('supplier');
  await closeWorkspaceSearch(page);
  await expect(status).toHaveText(
    'You may not see business partners in this company.',
  );
  const read = page.waitForRequest(`**${ownerDetail}`);
  const aborted = page.waitForEvent(
    'requestfailed',
    (request) => new URL(request.url()).pathname === ownerDetail,
  );
  try {
    await page.getByRole('main').evaluate((_main, target) => {
      // Same-document routing through a normal click is exercised above; this
      // fixture starts the direct route without replacing the verified session.
      history.pushState({}, '', target);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, scopedDetail);
    await read;
    await chooseScope(page, { index: 1 });
    await expect(status).toHaveText(/This link belongs to another company/);
    await aborted;
    await expect(page.getByRole('heading', { name: last.name })).toHaveCount(0);
    expect(detailReads).toBe(1);
    await page.getByRole('main').evaluate(
      (_main, target) => {
        history.pushState({}, '', target);
        window.dispatchEvent(new PopStateEvent('popstate'));
      },
      scopedDetail.replace(organization, foreignOrganization),
    );
    await expect(status).toHaveText(
      /belongs to a company where you may not open this/,
    );
    expect(detailReads).toBe(1);
    for (const target of [
      customerCatalog.replace(organization, foreignOrganization),
      customerCatalog.replace(tenant, foreignOrganization),
      `${customerCatalog}&organization=${organization}`,
    ]) {
      await page.getByRole('main').evaluate((_main, url) => {
        history.pushState({}, '', url);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, target);
      await expect(
        page.getByRole('heading', { name: 'Business partners', exact: true }),
      ).toBeVisible();
      await expect(status).toHaveText(
        /belongs to a company where you may not open this/,
      );
      expect(listReads).toBe(3);
    }
  } finally {
    release();
  }
});

test('fixture: name and terms of a partner are saved with the reviewed revision', async ({
  page,
}) => {
  let record: Record<string, unknown> = {
    ...last,
    profile: {
      address,
      delivery_address: address,
      contact: 'Synthetic buyer',
      payment_days: 30,
      currency: 'EUR',
      language: 'de',
      vat_id: 'ATU12345678',
      cash_discount: { percent: '2', days: 10 },
    },
  };
  const commands: unknown[] = [];
  await page.route(`**${ownerDetail}`, (route) =>
    route.fulfill({ json: record }),
  );
  await page.route(`**${ownerDetail}/update-details`, (route) => {
    const body = route.request().postDataJSON();
    commands.push(body);
    record = { ...record, name: body.name, revision: 2 };
    return route.fulfill({ status: 204 });
  });
  await connect(page, [
    'master-data.partner.read',
    'master-data.partner.details.write',
  ]);
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, scopedDetail);
  const main = page.getByRole('main');
  await expect(main).toContainText('2% when paid within 10 days');
  await main.getByRole('button', { name: 'Edit partner' }).click();
  await main.getByLabel('Name', { exact: true }).fill('Synthetic Works');
  await main.getByLabel('Payment').fill('14');
  await main.getByLabel('Cash discount in %').fill('');
  await main.getByLabel('Discount period in days').fill('');
  await main.getByLabel('VAT ID').fill('');
  await main.getByRole('button', { name: 'Save partner' }).click();
  await expect.poll(() => commands).toHaveLength(1);
  expect(commands[0]).toMatchObject({
    expected_revision: 1,
    name: 'Synthetic Works',
    profile_details: { payment_days: 14, vat_id: null, cash_discount: null },
  });
});

test('fixture: a partner with only an address gets its contact and terms later', async ({
  page,
}) => {
  let record: Record<string, unknown> = {
    ...last,
    addresses: { billing: address, delivery: address },
  };
  const commands: Record<string, unknown>[] = [];
  await page.route(`**${ownerDetail}`, (route) =>
    route.fulfill({ json: record }),
  );
  await page.route(`**${ownerDetail}/update-details`, (route) => {
    const body = route.request().postDataJSON();
    commands.push(body);
    record = {
      ...record,
      name: body.name,
      revision: body.expected_revision + 1,
      ...(body.profile_details
        ? {
            profile: {
              address,
              delivery_address: address,
              payment_days: 30,
              currency: 'EUR',
              language: 'de',
              ...body.profile_details,
            },
          }
        : {}),
    };
    return route.fulfill({ status: 204 });
  });
  await connect(page, [
    'master-data.partner.read',
    'master-data.partner.details.write',
  ]);
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, scopedDetail);
  const main = page.getByRole('main');
  const terms = main.getByRole('region', { name: 'Commercial terms' });
  await expect(terms).toContainText('No contact or payment terms');
  // A new name alone gives the partner no terms.
  await main.getByRole('button', { name: 'Edit partner' }).click();
  await main.getByLabel('Name', { exact: true }).fill('Synthetic Works');
  await main.getByRole('button', { name: 'Save partner' }).click();
  await expect(main.getByText('Partner saved')).toBeVisible();
  expect(commands).toEqual([{ expected_revision: 1, name: 'Synthetic Works' }]);
  await main.getByRole('button', { name: 'Edit partner' }).click();
  await main
    .getByLabel('Contact', { exact: true })
    .fill('Synthetic buyer <buyer@example.com>');
  await main.getByRole('button', { name: 'Save partner' }).click();
  // The empty terms got the company default.
  await expect(main.getByText('Partner saved')).toBeVisible();
  expect(commands[1]).toEqual({
    expected_revision: 2,
    name: 'Synthetic Works',
    profile_details: { contact: 'Synthetic buyer <buyer@example.com>' },
  });
  await expect(terms).toContainText('30 days');
});
