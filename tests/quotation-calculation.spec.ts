import { expect, test, type Page } from '@playwright/test';
import { costFromForm, typedEur } from '../src/calculation-form';
import { typedDecimal } from '../src/typed-number';
import {
  createQuotationScenario,
  quotationPermission,
} from '../scripts/mock/quotations.mjs';
import { selectCompanyScope } from './support/workspace-preferences';

// The internal calculation and the versions of a quotation, on the sandbox's
// Sales: the approved example with version 1 issued and version 2 in work.
const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const actor = '2fe61841-322a-452b-8663-88c08a69ce61';
const project = '50000000-0000-4000-8000-000000000007';
const customer = {
  id: '00000010-0000-4000-8000-000000000001',
  code: 'FIX-CUS',
  name: 'Fixture Customer GmbH',
};
const quoter = [
  'sales.quotation.read',
  'sales.quotation.draft.write',
  'sales.quotation.issue',
  'sales.quotation.record-decision',
  'master-data.partner.read',
];
const calculator = [
  ...quoter,
  'sales.calculation.read',
  'sales.calculation.write',
];
const scope = `tenant=${tenant}&organization=${organization}`;
const visit = (page: Page, target: string) =>
  page.evaluate((path) => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, target);

async function open(
  page: Page,
  permissions: string[],
  target: string,
  offer?: object,
) {
  const sales = createQuotationScenario(actor, customer);
  const calls: string[] = [];
  const partners = [customer];
  await page.route(/\/v1\/sales\/(quotations|calculations)/, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    calls.push(`${request.method()} ${url.pathname}`);
    const needed = quotationPermission(request.method(), url.pathname);
    if (!needed?.every((grant) => permissions.includes(grant)))
      return route.fulfill({ status: 403, json: {} });
    const answer = sales(
      request.method(),
      url.pathname,
      url.searchParams,
      request.postData() ? request.postDataJSON() : undefined,
      { customers: partners.map(({ id }) => id), partners },
    );
    const shown = answer.json as { offer?: { matches?: boolean } } | undefined;
    if (offer && shown?.offer?.matches !== undefined)
      Object.assign(shown.offer, offer);
    return answer.pdf
      ? route.fulfill({ contentType: 'application/pdf', body: answer.pdf })
      : route.fulfill({
          status: answer.status,
          contentType: JSON.stringify(answer.json)?.includes('problems/')
            ? 'application/problem+json'
            : 'application/json',
          body: JSON.stringify(answer.json),
        });
  });
  await page.route('**/v1/partners?*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            ...customer,
            roles: ['customer'],
            tenant_id: tenant,
            organization_id: organization,
          },
        ],
        next_after: null,
      },
    }),
  );
  // Master Data creates a partner; creating one twice would show here.
  await page.route('**/v1/partners:register', (route) => {
    const created = {
      ...route.request().postDataJSON(),
      schema_version: 1,
      revision: 1,
      id: `00000010-0000-4000-8000-00000000000${partners.length + 1}`,
      tenant_id: tenant,
      organization_id: organization,
      created_by: actor,
      updated_by: actor,
    };
    calls.push(`POST partner ${created.code}`);
    partners.push(created);
    return route.fulfill({
      status: 201,
      headers: { Location: `/v1/partners/${created.id}` },
      json: created,
    });
  });
  await page.route('**/v1/partners:search', (route) => {
    const { role } = route.request().postDataJSON();
    const matches =
      role === 'customer' ? [{ ...customer, roles: ['customer'] }] : [];
    return route.fulfill({ json: { matches, truncated: false } });
  });
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [
          { tenant_id: tenant, organization_id: organization, permissions },
        ],
      },
    }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('synthetic-quotation-demo');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await selectCompanyScope(page, tenant, organization);
  await visit(page, target);
  return calls;
}

const expectFits = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

test('typed numbers become the exact text Sales expects', () => {
  expect(typedDecimal('34.050', true, 6)).toBe('34050');
  expect(typedDecimal('34.050', false, 6)).toBe('34.05');
  expect(typedDecimal('1.055,50', true, 6)).toBe('1055.5');
  expect(typedDecimal('1,055.50', false, 6)).toBe('1055.5');
  expect(typedDecimal('87,255', true, 2)).toBeNull();
  expect(typedDecimal('-3', true, 2)).toBeNull();
  expect(typedEur('0', true)).toEqual({ amount: '0.00', currency: 'EUR' });
  const typed = {
    kind: 'labour',
    sku: '',
    bom: '',
    title: 'Montage',
    quantity: '1,5',
    unit: 'H',
    costRate: '75',
    chargeRate: '110',
    amount: '',
    note: '',
  } as const;
  expect(costFromForm('x', typed, true)).toMatchObject({
    quantity: { value: '1.5', unit: 'H' },
    charge_rate: { amount: '110', per: { value: '1', unit: 'H' } },
  });
  // Hours nobody knows yet stay open; a zero is a mistake.
  const open = { ...typed, quantity: '', costRate: '', chargeRate: '' };
  expect(costFromForm('x', open, true)).toEqual({
    id: 'x',
    kind: 'labour',
    title: 'Montage',
  });
  expect(costFromForm('x', { ...typed, quantity: '0' }, true)).toEqual({
    problem: 'quantity',
  });
  expect(costFromForm('x', { ...typed, title: ' ' }, true)).toEqual({
    problem: 'title',
  });
  expect(costFromForm('x', { ...typed, unit: 'LS' }, true)).toEqual({
    problem: 'whole',
  });
  expect(costFromForm('x', { ...typed, chargeRate: 'x' }, true)).toEqual({
    problem: 'chargeRate',
  });
});

test('A calculation changes, takes a suggestion, and writes version 2', async ({
  page,
}) => {
  await open(page, calculator, `/sales/quotations/${project}?${scope}`);
  await page.getByRole('tab', { name: 'Calculation' }).click();
  const main = page.getByRole('main');
  await expect(main.locator('[data-price]')).toHaveText('EUR 139,500.00');
  await expect(main.locator('[data-margin]')).toContainText('Margin');
  // The work steps stay with the calculation: one line above the work.
  const steps = main.locator('[aria-controls="calculation-tasks-list"]');
  await steps.click();
  await main.getByRole('link', { name: 'Price and margin' }).click();
  await expect(main.locator('#calculation-bridge')).toBeFocused();
  await steps.click();

  await main.getByRole('button', { name: 'Show the costs of Greifer' }).click();
  await main
    .getByRole('button', { name: 'Add material, labour or costs to Greifer' })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toContainText('Enter a name or choose an article.');
  await expect(dialog.getByLabel('Name', { exact: true })).toBeFocused();
  await dialog.getByLabel('Name', { exact: true }).fill('Fingers');
  await dialog.getByLabel('Quantity', { exact: true }).fill('10');
  await dialog.getByLabel('Cost rate in EUR').fill('70');
  await dialog.getByLabel('Charge rate in EUR').fill('about 100');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toContainText('Enter an amount in EUR');
  await expect(dialog.getByLabel('Charge rate in EUR')).toBeFocused();
  await dialog.getByLabel('Charge rate in EUR').fill('100');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main.getByText('10 h · EUR 100.00 / h')).toBeVisible();

  // Only a click takes the suggestion over.
  await expect(main.getByText(/Transport is missing here/)).toBeVisible();
  await main.getByRole('button', { name: 'Add line' }).click();
  await expect(
    main.getByRole('button', { name: 'Edit Transport' }),
  ).toBeVisible();

  await main.getByLabel('Reserve', { exact: true }).fill('250');
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(main).toContainText(
    'Enter a percentage from 0 to 100 with at most two decimals.',
  );
  await expect(main.getByLabel('Reserve', { exact: true })).toBeFocused();
  await main.getByLabel('Reserve', { exact: true }).fill('6');
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(main.getByText('Reserve 6%')).toBeVisible();

  await main.getByRole('button', { name: 'Write the offer' }).click();
  await expect(
    main.getByText('The offer shows these packages and prices.'),
  ).toBeVisible();
  // A changed text alone keeps packages and prices, and is said all the same.
  await main.getByRole('button', { name: 'Edit package' }).first().click();
  await dialog.getByLabel('Text for the customer').fill('Synthetic scope');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(main.getByText(/The texts in the offer differ/)).toBeVisible();
  const price = await main.locator('[data-price]').innerText();
  await page.getByRole('tab', { name: 'Offer for the customer' }).click();
  await expect(main).toContainText(price);
  await expect(main).not.toContainText('Transport');

  await page.getByRole('tab', { name: 'Versions' }).click();
  await expect(
    main.getByRole('heading', { name: 'Changed since version 1' }),
  ).toBeVisible();
  await expect(
    main.getByRole('heading', { name: 'Internal reasons' }),
  ).toBeVisible();
  await expect(main.getByText('Fingers')).toBeVisible();
});

test('A net calculation is not written into an offer whose prices include VAT', async ({
  page,
}) => {
  await open(page, calculator, `/sales/quotations/${project}?${scope}`, {
    prices_include_vat: true,
    matches: false,
  });
  await page.getByRole('tab', { name: 'Calculation' }).click();
  const main = page.getByRole('main');
  await expect(
    main.getByText(/the prices of this quotation include VAT/),
  ).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Internal PDF' }),
  ).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Write the offer' }),
  ).toHaveCount(0);
});

test('Version 2 is issued under the same number and version 1 stays readable', async ({
  page,
}) => {
  const calls = await open(
    page,
    calculator,
    `/sales/quotations/${project}?${scope}`,
  );
  const main = page.getByRole('main');
  await expect(main.getByText(/You are writing version 2/)).toBeVisible();
  const answer = main.getByRole('button', {
    name: 'Customer’s answer to version 1',
  });
  await answer.click();
  await expect(main.locator('#quotation-answer')).toContainText(/V1 · EUR/);
  await main.getByRole('button', { name: 'Record acceptance' }).click();
  await expect(
    main.getByRole('button', {
      name: 'Accept version 1 – draft 2 is dropped',
    }),
  ).toBeVisible();
  await main.getByRole('button', { name: 'Cancel' }).click();
  // The customer could still take version 1.
  await expect(
    main.getByRole('button', { name: 'Record acceptance' }),
  ).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Open PDF of the issued version 1' }),
  ).toBeVisible();
  // The command says which version it issues.
  await main.getByRole('button', { name: 'Issue version 2' }).click();
  await expect(main).toContainText('Version 2 replaces version 1');
  await main.locator('#quotation-valid-through').fill('2099-01-31');
  await main.getByRole('button', { name: 'Issue version 2' }).click();
  await expect(main.getByText(/You are writing version 2/)).toHaveCount(0);
  await page.getByRole('tab', { name: 'Versions' }).click();
  await expect(main.getByText('Replaced')).toBeVisible();
  await main.getByRole('button', { name: 'PDF of version 1' }).click();
  await expect
    .poll(() => calls)
    .toContain(`GET /v1/sales/quotations/${project}/versions/1/pdf`);
  await page.getByRole('tab', { name: 'Calculation' }).click();
  await expect(main.getByText(/Version 2 is issued/)).toBeVisible();
  await expect(main.getByRole('button', { name: 'Add package' })).toHaveCount(
    0,
  );

  await page.getByRole('tab', { name: 'Versions' }).click();
  await main.getByRole('button', { name: 'Start new version' }).click();
  await expect(main.getByText('Version 3', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Discard draft' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Discard draft' })
    .click();
  await expect(main.getByText('Version 3', { exact: true })).toHaveCount(0);
});

test('Without the calculation grant nothing internal is shown or asked for', async ({
  page,
}) => {
  const calls = await open(
    page,
    quoter,
    `/sales/quotations/${project}?${scope}`,
  );
  const main = page.getByRole('main');
  await expect(main.getByText('Maschinenbeladung').first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Calculation' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Versions' }).click();
  await expect(
    main.getByRole('heading', { name: 'Changed since version 1' }),
  ).toBeVisible();
  for (const word of ['Internal reasons', 'Margin', 'Projektleitung'])
    await expect(main).not.toContainText(word);
  expect(calls.filter((path) => path.includes('calculation'))).toEqual([]);
  // A declined quotation goes on with its next version.
  await visit(
    page,
    `/sales/quotations/50000000-0000-4000-8000-000000000005?${scope}`,
  );
  await main.getByRole('button', { name: 'Start new version' }).click();
  await expect(main.getByText(/You are writing version 2/)).toBeVisible();
  // A quotation with one version is only the offer, without tabs.
  await visit(
    page,
    `/sales/quotations/50000000-0000-4000-8000-000000000001?${scope}`,
  );
  await expect(main.getByRole('heading', { name: /Lines/ })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
});

test('A quotation starts from a calculation, and a free line needs a price', async ({
  page,
}) => {
  await open(page, calculator, `/sales/quotations/new?${scope}`);
  const main = page.getByRole('main');
  const choose = async () => {
    await main.getByRole('combobox').first().fill('Fixture');
    await page.getByRole('option', { name: /Fixture Customer/ }).click();
  };
  await choose();
  await main.getByRole('button', { name: 'Add free line' }).click();
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(main).toContainText('Enter a name for the free line.');
  await main.getByLabel('Name', { exact: true }).fill('Training');
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(main).toContainText('Enter a price for the free line.');
  await main.getByLabel('Unit price in EUR').first().fill('450');
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(main.getByText('Training')).toBeVisible();

  await visit(page, `/sales/quotations/new?${scope}`);
  await choose();
  await main.getByLabel('Subject (optional)').fill('Loading cell');
  await main.getByRole('button', { name: 'Start with a calculation' }).click();
  await expect(
    main.getByRole('heading', { name: 'From cost to price' }),
  ).toBeVisible();
});

/** Fills one package with a cost, so that there is an offer to write. */
async function addPackage(page: Page) {
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  await main.getByRole('button', { name: 'Add package' }).click();
  await dialog.getByLabel('Title on the offer').fill('Gripper');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await main
    .getByRole('button', { name: 'Add material, labour or costs to Gripper' })
    .click();
  await dialog.getByLabel('Name', { exact: true }).fill('Fingers');
  await dialog.getByLabel('Quantity', { exact: true }).fill('10');
  await dialog.getByLabel('Cost rate in EUR').fill('70');
  await dialog.getByLabel('Charge rate in EUR').fill('100');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
}

test('A project is calculated before its customer is known', async ({
  page,
}) => {
  await open(page, calculator, `/sales/quotations/new?${scope}`);
  const main = page.getByRole('main');
  // Nothing has to be entered: the draft gets a name to find it by.
  await expect(main).toContainText('it is called “Project of');
  await main.getByRole('button', { name: 'Start with a calculation' }).click();
  await expect(
    main.getByRole('combobox', { name: 'Customer still open' }),
  ).toBeVisible();
  const subject = main.getByLabel('Subject', { exact: true });
  await expect(subject).toHaveValue(/^Project of /);
  await subject.fill('First estimate');
  await subject.press('Enter');
  await addPackage(page);

  // It is a calculation only, until an offer is written.
  await visit(page, `/sales/quotations?${scope}`);
  await expect(main.getByText('SQ-00000001')).toBeVisible();
  await expect(main.getByText('First estimate')).toHaveCount(0);
  await visit(page, `/sales/calculations?${scope}`);
  await main.getByRole('link', { name: 'First estimate' }).click();
  await main.getByRole('button', { name: 'Write the offer' }).click();
  await expect(
    main.getByText('The offer shows these packages and prices.'),
  ).toBeVisible();
  const price = await main.locator('[data-price]').innerText();
  await visit(page, `/sales/quotations?${scope}`);
  await expect(
    main.getByText('First estimate · Customer still open'),
  ).toBeVisible();
  await main
    .getByRole('row', { name: /First estimate/ })
    .getByRole('link')
    .first()
    .click();

  // Issuing leads to the missing customer, and only that changes.
  await main.getByRole('button', { name: 'Issue quotation' }).click();
  await expect(main).toContainText('The quotation has no customer yet.');
  await main.getByRole('button', { name: 'Choose customer' }).click();
  await expect(
    main.getByRole('combobox', { name: 'Customer still open' }),
  ).toBeFocused();
  await page.keyboard.type('Fixture');
  await page.getByRole('option', { name: /Fixture Customer/ }).click();
  await expect(main.getByRole('link', { name: customer.name })).toBeVisible();
  await expect(main).toContainText(price);
  await main.locator('#quotation-valid-through').fill('2099-01-31');
  await main.getByRole('button', { name: 'Issue with this validity' }).click();
  await expect(main.getByText('Issued', { exact: true })).toBeVisible();
  // Its next version keeps the customer.
  await main.getByRole('button', { name: 'Start new version' }).click();
  await expect(main.getByText(/You are writing version 2/)).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Change customer' }),
  ).toHaveCount(0);
});

test('Calculations are listed, filtered, copied and deleted', async ({
  page,
}) => {
  await open(page, calculator, `/sales/calculations?${scope}`);
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  const nav = page.getByRole('navigation').first();
  await expect(nav.getByRole('link', { name: 'Calculations' })).toBeVisible();
  const project = main.getByRole('row', { name: /Maschinenbeladung/ });
  await expect(project).toContainText('SQ-00000006 · Version 2');
  await expect(project).toContainText('In work');
  await expect(project.getByRole('button', { name: /^Delete/ })).toHaveCount(0);

  await project.getByRole('button', { name: /^Copy/ }).click();
  await dialog.getByLabel('Subject (optional)').fill('Second cell');
  await dialog.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    main.getByRole('combobox', { name: 'Customer still open' }),
  ).toBeVisible();
  // The list and the offer are one click away.
  await expect(
    page.getByRole('tab', { name: 'Offer for the customer' }),
  ).toBeVisible();
  await visit(page, `/sales/calculations?${scope}`);
  await main.getByRole('combobox', { name: 'Customer' }).selectOption('open');
  await expect(main.getByText('Maschinenbeladung')).toHaveCount(0);
  const copy = main.getByRole('row', { name: /Second cell/ });
  await expect(copy).toContainText('No customer yet');
  await copy.getByRole('button', { name: /^Delete/ }).click();
  await expect(dialog).toContainText('“Second cell” and its quotation draft');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(main.getByText('No calculation matches')).toBeVisible();

  await main.getByRole('button', { name: 'New calculation' }).click();
  await expect(
    main.getByRole('combobox', { name: 'Customer still open' }),
  ).toBeVisible();
  await expect(main.getByRole('button', { name: 'Add package' })).toBeVisible();
});

test('Without the grant there is no list and no way to a calculation', async ({
  page,
}) => {
  const calls = await open(page, quoter, `/sales/calculations?${scope}`);
  const main = page.getByRole('main');
  const denied = main.getByText('requires a permission of its own');
  await expect(denied).toBeVisible();
  await expect(page.getByRole('link', { name: 'Calculations' })).toHaveCount(0);
  await visit(page, `/sales/calculations/${project}?${scope}`);
  await expect(denied).toBeVisible();
  expect(calls.filter((path) => path.includes('calculation'))).toEqual([]);
});

test('A new customer is created from the field, and nothing typed is lost', async ({
  page,
}) => {
  const calls = await open(
    page,
    [...calculator, 'master-data.partner.register'],
    `/sales/quotations/new?${scope}`,
  );
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  const field = main.getByRole('combobox', { name: 'Customer name or code' });
  await main.getByRole('button', { name: 'Add free line' }).click();
  await main.getByLabel('Name', { exact: true }).fill('Training');
  await main.getByLabel('Unit price in EUR').first().fill('450');
  await main.getByLabel('Subject (optional)').fill('Loading cell');

  // By keyboard: the last entry of the list takes the typed name over.
  await field.fill('Fixture Works');
  const entry = page.getByRole('option', { name: 'Create “Fixture Works”' });
  await expect(entry).toBeVisible();
  await field.press('ArrowUp');
  await field.press('Enter');
  await expect(dialog.getByLabel('Name', { exact: true })).toBeFocused();
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue(
    'Fixture Works',
  );
  await expect(dialog.getByLabel('Partner code')).toHaveValue('FIXTURE-WORKS');
  await expect(
    dialog.getByRole('button', { name: /FIX-CUS · Fixture Customer/ }),
  ).toBeVisible();
  // Cancel leaves the page as it was.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Fixture Works');
  await expect(main.getByLabel('Name', { exact: true })).toHaveValue(
    'Training',
  );

  await field.fill('New Works');
  await page.getByRole('option', { name: 'Create “New Works”' }).click();
  await dialog.getByRole('button', { name: 'Create new customer' }).dblclick();
  await expect(dialog).toHaveCount(0);
  await expect(field).toHaveValue('New Works');
  await expect(field).toBeFocused();
  expect(calls.filter((call) => call.startsWith('POST partner'))).toEqual([
    'POST partner NEW-WORKS',
  ]);
  await expect(main.getByLabel('Subject (optional)')).toHaveValue(
    'Loading cell',
  );
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(main.getByText('Training')).toBeVisible();
  await expect(main.getByRole('link', { name: 'New Works' })).toBeVisible();

  // The address is asked for when the quotation is issued.
  await page.route('**/v1/sales/quotations/*/issue', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/problem+json',
      body: JSON.stringify({
        type: 'https://notbs.org/problems/sales-customer-address-missing',
        title: 'Customer without an address',
        status: 422,
        detail: 'NEW-WORKS has no address yet.',
        customer: 'NEW-WORKS',
      }),
    }),
  );
  await main.getByRole('button', { name: 'Issue quotation' }).click();
  await main.locator('#quotation-valid-through').fill('2099-01-31');
  await main.getByRole('button', { name: 'Issue with this validity' }).click();
  await expect(
    main.getByText('NEW-WORKS has no address and terms yet.'),
  ).toBeVisible();
  await expect(
    main.getByRole('link', { name: 'Enter address and terms' }),
  ).toHaveAttribute('href', /^\/partners\//);
});

test('Who may not create partners is not offered it', async ({ page }) => {
  await open(page, calculator, `/sales/quotations/new?${scope}`);
  const field = page
    .getByRole('main')
    .getByRole('combobox', { name: 'Customer name or code' });
  await field.fill('Fixture');
  await expect(page.getByRole('option')).toHaveCount(1);
});

test('The calculation fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(
    page,
    calculator,
    `/sales/quotations/${project}?${scope}#calculation`,
  );
  await expect(page.locator('[data-price]')).toBeVisible();
  await expectFits(page);
  await page.getByRole('tab', { name: 'Versions' }).click();
  await expect(
    page.getByRole('heading', { name: 'Changed since version 1' }),
  ).toBeVisible();
  await expectFits(page);
});

test('A calculation created late does not leave the next page', async ({
  page,
}) => {
  await open(page, calculator, `/sales/calculations?${scope}`);
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  let answered = false;
  await page.route('**/v1/sales/calculations', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await held;
    await route.fallback();
    answered = true;
  });
  const asked = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      request.url().endsWith('/v1/sales/calculations'),
  );
  await page.getByRole('button', { name: 'New calculation' }).click();
  await asked;
  await visit(page, `/sales/quotations?${scope}`);
  await expect(page.getByRole('heading', { name: 'Quotations' })).toBeVisible();
  answer();
  await expect.poll(() => answered).toBe(true);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(`/sales/quotations?${scope}`);
});

test('A template starts a calculation that sells pieces of an article', async ({
  page,
}) => {
  await open(page, calculator, `/sales/calculations/${project}?${scope}`);
  const cell = { sku: 'MCH-1001', name: 'Welding cell' };
  await page.route('**/v1/articles:search', (route) =>
    route.fulfill({
      json: {
        matches: [{ ...cell, id: '00000020-0000-4000-8000-000000000001' }],
        truncated: false,
      },
    }),
  );
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  await main.getByRole('button', { name: 'Save as template' }).click();
  await dialog.getByLabel('Name of the template').fill('Special machine');
  await dialog.getByRole('button', { name: 'Save as template' }).click();

  // The template can be changed, but only a calculation becomes an offer.
  await expect(main).toContainText('This is a template.');
  await expect(
    main.getByRole('button', { name: 'Write the offer' }),
  ).toHaveCount(0);
  await expect(main.getByText('Offer for the customer')).toHaveCount(0);
  await expect(
    page.getByRole('navigation', { name: 'Quotation steps' }),
  ).toHaveCount(0);

  await visit(page, `/sales/calculations?${scope}`);
  await expect(main.getByText('Maschinenbeladung')).toBeVisible();
  await expect(main.getByText('Special machine')).toHaveCount(0);
  await main.getByRole('button', { name: 'Templates' }).click();
  await expect(main.getByText('Maschinenbeladung')).toHaveCount(0);
  if (process.env['SHOT'])
    await page.screenshot({ path: process.env['SHOT'] + '-templates.png' });
  await main
    .getByRole('button', { name: 'Start calculation from “Special machine”' })
    .click();
  await dialog.getByLabel('Subject (optional)').fill('Cell for Fixture');
  await dialog.getByRole('button', { name: 'Start calculation' }).click();
  await expect(main.getByLabel('Subject', { exact: true })).toHaveValue(
    'Cell for Fixture',
  );

  // The article names the line and brings its material.
  await main.getByRole('button', { name: 'Add package' }).click();
  await dialog.getByRole('combobox', { name: 'Article' }).fill('MCH');
  await page.getByRole('option', { name: /MCH-1001/ }).click();
  await expect(dialog.getByLabel('Title on the offer')).toHaveValue(cell.name);
  await dialog.getByLabel('Pieces').fill('3');
  if (process.env['SHOT'])
    await page.screenshot({ path: process.env['SHOT'] + '-package.png' });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  const row = main.getByRole('row').filter({ hasText: /3 ×\s+Welding cell/ });
  await expect(row).toContainText('each');
  await expect(row).toContainText(cell.sku);
  await expect(main.getByRole('list', { name: cell.name })).toContainText('3');
  if (process.env['SHOT']) {
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env['SHOT'] + '-page.png' });
  }
});
