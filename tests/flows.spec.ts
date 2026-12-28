import { expect, test, type Page } from '@playwright/test';
import { createQuotationScenario } from '../scripts/mock/quotations.mjs';
import { selectCompanyScope } from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const actor = '2fe61841-322a-452b-8663-88c08a69ce61';
const customer = {
  id: '00000010-0000-4000-8000-000000000001',
  code: 'FIX-CUS',
  name: 'Fixture Customer GmbH',
};
const seller = [
  'master-data.partner.read',
  'master-data.article.read',
  'sales.quotation.read',
  'sales.quotation.draft.write',
  'sales.quotation.issue',
  'sales.quotation.record-decision',
  'sales.quotation.convert',
  'sales.order.read',
  'sales.order.draft.create',
  'sales.order.confirm',
  'inventory.reservation.read',
  'inventory.shipment.write',
  'sales.invoice.read',
  'sales.invoice.issue',
];
const visit = (page: Page, target: string) =>
  page.evaluate((path) => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, target);

async function open(page: Page, permissions: string[]) {
  const sales = createQuotationScenario(actor, customer);
  const writes: string[] = [];
  await page.route('**/v1/**', (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.route(
    /\/v1\/(sales\/(quotations|calculations)|manufacturing\/products)/,
    (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET') writes.push(url.pathname);
      const answer = sales(
        request.method(),
        url.pathname,
        url.searchParams,
        request.postData() ? request.postDataJSON() : undefined,
        { customers: [customer.id], partners: [customer] },
      );
      return route.fulfill({ status: answer.status, json: answer.json });
    },
  );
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
  await page.getByLabel('Demo token').fill('synthetic-flow-demo');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await selectCompanyScope(page, tenant, organization);
  return writes;
}

test('A guided flow marks the real fields, pauses and never saves by itself', async ({
  page,
}) => {
  const writes = await open(page, seller);
  await visit(page, '/flows');
  // Only a throwaway demo offers to click through on its own.
  await expect(page.getByRole('button', { name: 'Show me' })).toHaveCount(0);
  await page.getByRole('button', { name: 'I do it myself' }).click();
  const card = page.getByRole('region', { name: 'Who is the quotation for?' });
  await expect(card).toContainText('1 of 8');
  // The marked field stays usable under the guide.
  await page.getByRole('combobox', { name: /customer/i }).fill('Fixture');
  await page.getByRole('option', { name: /Fixture Customer/ }).click();
  await card.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'What do you offer?' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  const resume = page.getByRole('button', { name: /Continue “From quotation/ });
  await expect(resume).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'What do you offer?' }),
  ).toHaveCount(0);
  await resume.click();
  // Without an article there is nothing to save yet.
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Choose something here first.')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Create the quotation' }),
  ).toHaveCount(0);
  // Elsewhere the guide says so and offers only the way back.
  page.once('dialog', (dialog) => dialog.accept());
  await visit(page, '/flows');
  await expect(
    page.getByRole('region', { name: 'This flow is waiting elsewhere' }),
  ).toContainText('It belongs to New quotation');
  await page.getByRole('button', { name: 'Back to the flow' }).click();
  // The form is empty again: the flow is at the first missing choice.
  await expect(card).toContainText('1 of 8');
  expect(writes).toEqual([]);
});

test('A guided flow follows the quotation it created, and no other', async ({
  page,
}) => {
  const writes = await open(page, [...seller, 'manufacturing.plan.read']);
  await visit(page, '/flows');
  await page.getByRole('button', { name: 'I do it myself' }).click();
  await page.getByRole('combobox', { name: /customer/i }).fill('Fixture');
  await page.getByRole('option', { name: /Fixture Customer/ }).click();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await next.click();
  await page
    .getByRole('combobox', { name: 'Article and version' })
    .fill('NM-DRIVE');
  await page.getByRole('option', { name: /NM-DRIVE/ }).click();
  await next.click();
  await expect(
    page.getByRole('region', { name: 'Create the quotation' }),
  ).toContainText('as soon as you have saved');
  await page.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    page.getByRole('region', { name: 'Issue it for the customer' }),
  ).toContainText('4 of 8');
  expect(writes).toHaveLength(1);
  await visit(page, `/sales/quotations/${customer.id}`);
  await expect(
    page.getByRole('region', { name: 'This flow is waiting elsewhere' }),
  ).toBeVisible();
});

test('The way from a calculation to the quotation starts at the calculations', async ({
  page,
}) => {
  await open(page, [
    ...seller,
    'master-data.purchase-price.read',
    'sales.calculation.read',
    'sales.calculation.write',
  ]);
  await visit(page, '/flows');
  await page
    .getByRole('region', { name: 'From calculation to quotation' })
    .getByRole('button', { name: 'I do it myself' })
    .click();
  await expect(page).toHaveURL(/\/sales\/calculations/);
  await expect(
    page.getByRole('region', { name: 'Start a calculation' }),
  ).toContainText('1 of 7');
  await page.locator('[data-step=calculation]').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.locator('[data-step=package]').click();
  // The dialog of a step does not cover what the guide says about it.
  const dialog = page.getByRole('dialog', { name: 'Add package' });
  await expect(dialog).toBeVisible();
  // Nor does using the guide close the dialog and lose what was typed.
  await dialog.getByLabel('Title on the offer').fill('Conveyor');
  const guide = page.locator('section[aria-labelledby=flow-title]');
  await guide.getByRole('button', { name: 'Back' }).click();
  await guide.getByRole('button', { name: 'Next', exact: true }).click();
  await guide.getByText('Pause').click();
  await expect(page.locator('nabs-flow-guide')).toContainText(
    'Continue “From calculation',
  );
  // Closing takes a moment.
  await page.waitForTimeout(500);
  await expect(dialog.getByLabel('Title on the offer')).toHaveValue('Conveyor');
});

test('Without the rights for every step a flow is not offered', async ({
  page,
}) => {
  await open(
    page,
    seller.filter((grant) => grant !== 'sales.invoice.issue'),
  );
  await visit(page, '/flows');
  await expect(page.getByText(/no guided flow/)).toBeVisible();
});

test('A new company sees what to set up until it is hidden', async ({
  page,
}) => {
  await open(page, [
    ...seller,
    'master-data.company-profile.read',
    'master-data.company-profile.write',
    'inventory.warehouse.read',
    'inventory.warehouse.write',
  ]);
  await page.route('**/v1/sales/quotations?*', (route) =>
    route.fulfill({ json: { items: [], next_after: null } }),
  );
  await page.route('**/v1/inventory/warehouses?*', (route) =>
    route.fulfill({ json: { rows: [], next_after: null } }),
  );
  await visit(page, '/flows');
  await visit(page, '/');
  const setup = page.getByRole('region', { name: 'Set up your company' });
  await expect(setup).toContainText('0 of 3 done');
  await expect(
    setup.getByRole('link', { name: 'Open · Company details and logo' }),
  ).toHaveAttribute('href', '/administration/company');
  await setup.getByRole('button', { name: 'Hide' }).click();
  await expect(setup).toHaveCount(0);
  await visit(page, '/flows');
  await visit(page, '/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(setup).toHaveCount(0);
  // Its page in Administration still shows it, also what cannot be checked.
  await page.route('**/v1/inventory/warehouses?*', (route) =>
    route.fulfill({ status: 503 }),
  );
  // A letterhead without a tax number or VAT ID is done, and says what it is still good for.
  await page.route('**/v1/company-profile', (route) =>
    route.fulfill({
      json: {
        id: actor,
        revision: 1,
        legal_name: 'Synthetic Drives',
        address: {
          street: 'Example Road 1',
          postal_code: '12345',
          city: 'Example City',
          country: 'DE',
        },
        contact_lines: [],
        bank: { bank_name: 'Synthetic Bank', iban: 'DE89370400440532013000' },
        accent_color: '#1f6f6b',
        logo: null,
        updated_at: '2026-12-14T09:30:00Z',
        updated_by: actor,
      },
    }),
  );
  await visit(page, '/administration/setup');
  await expect(setup).toContainText('Could not be checked just now.');
  await expect(setup).toContainText('1 of 3 done');
  await expect(setup).toContainText('Your tax number or VAT ID is missing');
  await expect(setup.getByRole('button', { name: 'Hide' })).toHaveCount(0);
});

test('A new company goes straight to a new quotation and may work alone', async ({
  page,
}) => {
  await open(page, [
    ...seller,
    'master-data.company-profile.read',
    'master-data.company-profile.write',
    'registry.users.manage',
    'registry.functions.manage',
    'sales.calculation.read',
    'sales.calculation.write',
  ]);
  let functions = {
    revision: 0,
    working_time: true,
    bank_statement: false,
    works_alone: false,
    warehouse: true,
  };
  await page.route('**/v1/registry/functions', (route) => {
    if (route.request().method() === 'PUT') {
      const { expected_revision, ...change } = route.request().postDataJSON();
      functions = { ...change, revision: expected_revision + 1 };
    }
    return route.fulfill({ json: functions });
  });
  await page.route('**/v1/sales/quotations?*', (route) =>
    route.fulfill({ json: { items: [], next_after: null } }),
  );
  await page.route('**/v1/admin/users', (route) =>
    route.fulfill({
      json: {
        users: [
          {
            id: actor,
            username: 'sam',
            first_name: 'Sam',
            last_name: 'Example',
            email: 'sam@example.test',
            enabled: true,
            roles: [],
            last_sign_in: null,
            invited_until: null,
          },
        ],
        takes_effect_within_seconds: 60,
      },
    }),
  );
  await visit(page, '/administration/setup');
  const setup = page.getByRole('region', { name: 'Set up your company' });
  const quotation = setup.getByRole('link', {
    name: /Write the first quotation$/,
  });
  await expect(quotation).toHaveAttribute('href', '/sales/quotations/new');
  await expect(setup).toContainText('0 of 3 done');
  await setup.getByRole('button', { name: 'I work alone' }).click();
  await expect(setup).toContainText('1 of 3 done');
  await expect(setup.getByRole('button', { name: 'I work alone' })).toHaveCount(
    0,
  );
  // Kept for the company, and nothing else was switched.
  expect(functions).toEqual({
    revision: 1,
    working_time: true,
    bank_statement: false,
    workload: false,
    works_alone: true,
    warehouse: true,
  });
  // Taken back when somebody joins after all.
  await expect(setup).toContainText('You work alone.');
  await setup.getByRole('button', { name: 'Undo' }).click();
  await expect(setup).toContainText('0 of 3 done');
  expect(functions.works_alone).toBe(false);
  await quotation.click();
  await expect(
    page.getByRole('heading', { name: 'New quotation', level: 1 }),
  ).toBeVisible();
  // The calculation is still one click away.
  await expect(
    page.getByRole('button', { name: /calculation/i }),
  ).toBeVisible();
});
