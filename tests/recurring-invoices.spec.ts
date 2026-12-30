import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Invoices for services without an order, once and every period. Synthetic
// data only.
type Json = Record<string, unknown>;
const money = (amount: string) => ({ amount, currency: 'EUR' });
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const actor = uuid(901);
const recurringId = uuid(701);
const list = '/v1/sales/recurring-invoices';
const own = `${list}/${recurringId}`;
const customer = {
  id: uuid(201),
  code: 'CUS-ATLAS',
  name: 'Atlas Handling Technologies GmbH',
};
const grants = [
  'sales.order.read',
  'sales.order.draft.create',
  'sales.order.confirm',
  'sales.order.service-done',
  'sales.invoice.read',
  'sales.invoice.issue',
  'master-data.partner.read',
  'master-data.article.read',
  'master-data.company-profile.read',
];
const articles = [
  {
    id: uuid(301),
    sku: 'NM-SERVICE',
    name: 'Maintenance on site',
    revision: 1,
    commercial: {
      kind: 'service',
      sales_price: { ...money('95'), per: { value: '1', unit: 'H' } },
    },
  },
  { id: uuid(302), sku: 'NM-MOTOR', name: 'Drive motor', revision: 1 },
];
const offer = {
  customer_id: customer.id,
  lines: [
    {
      title: 'Yearly maintenance',
      quantity: { value: '1', unit: 'LS' },
      unit_price: { ...money('200'), per: { value: '1', unit: 'LS' } },
    },
  ],
};
const recurring = {
  id: recurringId,
  revision: 3,
  state: 'due',
  title: 'Maintenance line 2',
  customer,
  interval: 'month',
  starts_on: '2026-11-01',
  prices_include_vat: false,
  total: money('200.00'),
  billed_periods: 0,
  due_periods: 2,
  next_period: { from: '2026-11-01', to: '2026-11-30' },
  offer,
  created: { at: '2026-11-01T08:00:00Z', by: actor, by_name: 'Sam Clerk' },
};
const bill = (body: Json, preview: boolean) => ({
  lines: [
    {
      line_id: uuid(311),
      name: 'Yearly maintenance',
      quantity: { value: '1', unit: 'LS' },
      unit_price: { ...money('200.00'), per: { value: '1', unit: 'LS' } },
      discount_percent: null,
      order_discount: money('0.00'),
      net: money('200.00'),
      vat_percent: '19',
      performed_at: '2026-12-14T09:00:00Z',
    },
  ],
  taxes: [{ percent: '19', taxable: money('200.00'), amount: money('38.00') }],
  net: money('200.00'),
  vat: money('38.00'),
  total: money('238.00'),
  payment_days: 14,
  due_date: '2026-12-28',
  final_invoice: true,
  direct: true,
  prices_include_vat: false,
  ...(body['service_period'] ? { service_period: body['service_period'] } : {}),
  ...(preview
    ? { hints: [], seller_missing: [], e_invoice_missing: [] }
    : {
        id: body['command_id'],
        invoice_number: 'INV-00000051',
        order_id: uuid(111),
        order_number: 'SO-00000111',
        issued_at: '2026-12-14T09:00:00Z',
        issued_by: actor,
        letterhead_revision: 1,
        customer: {
          ...customer,
          revision: 1,
          profile: { currency: 'EUR', payment_days: 14 },
        },
        delivery_notes: [],
      }),
});
const problem = (status: number, code: string) => ({
  status,
  contentType: 'application/problem+json',
  json: { type: `https://notbs.org/problems/${code}`, title: code, status },
});

/** Master Data and the issued invoices; `answer` is Sales in a test. */
async function serve(
  page: Page,
  baseURL: string | undefined,
  start: string,
  answer: (
    path: string,
    body: Json | null,
    url: URL,
  ) => { status?: number; json: unknown } | undefined,
  permissions = grants,
) {
  const sent: { path: string; body: Json }[] = [];
  const invoices = new Map<string, Json>();
  await openFixtureWorkspace(page, baseURL, permissions, (route, url) => {
    const path = url.pathname;
    const body =
      route.request().method() === 'GET'
        ? null
        : (route.request().postDataJSON() as Json);
    if (path === '/v1/partners:search')
      return route.fulfill({
        json: {
          matches: [{ ...customer, roles: ['customer'] }],
          truncated: false,
        },
      });
    if (path === '/v1/partners')
      return route.fulfill({
        json: {
          items: [{ ...customer, roles: ['customer'], ...scope }],
          next_after: null,
        },
      });
    if (path === '/v1/articles:search')
      return route.fulfill({
        json: {
          matches: articles.map(({ id, sku, name, revision }) => ({
            id,
            sku,
            name,
            revision,
          })),
          truncated: false,
        },
      });
    if (path === '/v1/articles:find-by-sku')
      return route.fulfill({
        json: articles.find(({ sku }) => sku === url.searchParams.get('sku')),
      });
    const saved = invoices.get(path);
    if (saved) return route.fulfill({ json: saved });
    if (body) sent.push({ path, body });
    const result = answer(path, body, url);
    const issued = result?.json as Json | undefined;
    if (body && issued?.['invoice_number'])
      invoices.set(`/v1/sales/invoices/${String(issued['id'])}`, issued);
    return result && route.fulfill(result);
  });
  await visit(page, start);
  return sent;
}

async function visit(page: Page, target: string) {
  await page.evaluate(
    (path) => {
      history.pushState(null, '', path);
      dispatchEvent(new PopStateEvent('popstate'));
    },
    `${target}${target.includes('?') ? '&' : '?'}${query}`,
  );
}

async function chooseCustomer(page: Page) {
  await page
    .getByRole('main')
    .getByRole('combobox', { name: 'Customer name or code' })
    .fill('Atlas');
  await page.getByRole('option', { name: /Atlas/ }).click();
}

async function chooseArticle(page: Page, form: string, name: RegExp) {
  await page.locator(`#${form}-line-0-product`).fill('NM-');
  await page.getByRole('option', { name }).click();
}

const accessible = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

test('fixture: an invoice without an order bills a service and refuses goods', async ({
  page,
  baseURL,
}) => {
  let lost = true;
  const sent = await serve(page, baseURL, '/sales/invoices', (path, body) => {
    if (path === '/v1/sales/invoices' && !body)
      return { json: { items: [], next_after: null } };
    if (path === '/v1/sales/invoices:preview' && body)
      return { json: bill(body, true) };
    if (path !== '/v1/sales/invoices' || !body) return undefined;
    if (lost) {
      lost = false;
      return { status: 503, json: {} };
    }
    return { status: 201, json: bill(body, false) };
  });
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'New invoice' }).click();
  const issue = main.getByRole('button', { name: 'Issue invoice' });
  await issue.click();
  await expect(main).toContainText('Find and choose a customer first.');
  await chooseCustomer(page);
  await chooseArticle(page, 'invoice-new', /NM-MOTOR/);
  await expect(main).toContainText('Goods are billed from their order');
  await issue.click();
  expect(sent).toEqual([]);

  await chooseArticle(page, 'invoice-new', /NM-SERVICE/);
  await expect(main).not.toContainText('Goods are billed from their order:');
  await main.locator('#invoice-new-line-0-pieces').fill('2.5');
  const total = main.getByRole('region', { name: 'Total' });
  await expect(total).toContainText(/The customer pays, incl\. VAT\s*EUR\s238/);
  await main.getByLabel('Services from').fill('2026-12-01');
  await issue.click();
  await expect(main).toContainText('Enter both days of the service period');
  await expect(main.getByLabel('Services to')).toBeFocused();
  await main.getByLabel('Services to').fill('2026-12-12');
  await main.getByLabel('Customer’s order number').fill('PO-7');
  await main.getByLabel('Payment terms in days').fill('14');
  await expect(total).toContainText(/EUR\s238/);
  await accessible(page);
  await issue.click();
  await expect(main).toContainText('Sales did not confirm the result');
  await issue.click();

  await expect(page).toHaveURL(/\/sales\/invoices\/[0-9a-f-]{36}\?/);
  const facts = main.locator('#sales-invoice-facts');
  await expect(facts).toContainText(
    /Service period\s*Dec 1, 2026 to Dec 12, 2026/,
  );
  await expect(facts).not.toContainText('Final invoice');
  const issued = sent.filter(({ path }) => path === '/v1/sales/invoices');
  expect(issued).toHaveLength(2);
  expect(issued[0]).toEqual(issued[1]);
  expect(issued[0].body).toEqual({
    command_id: expect.any(String),
    offer: {
      customer_id: customer.id,
      customer_reference: 'PO-7',
      lines: [{ sku: 'NM-SERVICE', quantity: { value: '2.5', unit: 'H' } }],
    },
    service_period: { from: '2026-12-01', to: '2026-12-12' },
    payment_days: 14,
    expected_total: { amount: expect.any(String), currency: 'EUR' },
  });
  // The preview asked for the very same invoice.
  expect(
    sent.filter(({ path }) => path.endsWith(':preview')).at(-1)?.body,
  ).toEqual({ ...issued[0].body, expected_total: undefined });
});

test('fixture: a recurring invoice is created and changed', async ({
  page,
  baseURL,
}) => {
  let saved: Json | null = null;
  const sent = await serve(
    page,
    baseURL,
    '/sales/recurring-invoices',
    (path, body) => {
      if (path === list && !body)
        return { json: { items: [], next_after: null, total: 0 } };
      if (path === list && body) {
        saved = {
          ...recurring,
          ...body,
          ends_on: undefined,
          state: 'active',
          revision: 1,
        };
        return { status: 201, json: saved };
      }
      if (saved && path === `${list}/${String(saved['id'])}`) {
        if (body) saved = { ...saved, title: body['title'], revision: 2 };
        return { json: saved };
      }
      return undefined;
    },
  );
  const main = page.getByRole('main');
  await expect(main).toContainText('No recurring invoices yet');
  await main.getByRole('link', { name: 'New recurring invoice' }).click();
  await chooseCustomer(page);
  await main.getByRole('button', { name: 'Add free line' }).click();
  await main.locator('#recurring-line-0-title').fill('Licence, 5 seats');
  await main.locator('#recurring-line-0-price').fill('245');
  await main.getByLabel('Title', { exact: true }).fill('Licence');
  await main.getByLabel('Interval').selectOption('quarter');
  await main.getByLabel('Start', { exact: true }).fill('2027-01-01');
  await accessible(page);
  await main.getByRole('button', { name: 'Create recurring invoice' }).click();
  await expect(main).toContainText(
    'The next invoice can be issued from Nov 1, 2026',
  );
  expect(sent[0].body).toEqual({
    id: expect.any(String),
    title: 'Licence',
    interval: 'quarter',
    starts_on: '2027-01-01',
    ends_on: null,
    offer: {
      customer_id: customer.id,
      lines: [
        {
          title: 'Licence, 5 seats',
          quantity: { value: '1', unit: 'LS' },
          unit_price: { ...money('245'), per: { value: '1', unit: 'LS' } },
        },
      ],
    },
  });

  await main.getByRole('link', { name: 'Change' }).click();
  await expect(main.locator('#recurring-line-0-price')).toHaveValue('245');
  await main.getByLabel('Title', { exact: true }).fill('Licence 2027');
  await main.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('“Licence 2027” saved.')).toBeVisible();
  expect(sent[1].body).toEqual({
    ...sent[0].body,
    id: undefined,
    title: 'Licence 2027',
    expected_revision: 1,
  });
});

test('fixture: due periods are billed one after the other', async ({
  page,
  baseURL,
}) => {
  let state: Json = recurring;
  const billed: Json[] = [];
  const next = () => {
    state = {
      ...recurring,
      revision: Number(state['revision']) + 1,
      billed_periods: Number(state['billed_periods']) + 1,
      last_invoice: { id: uuid(502), invoice_number: 'INV-00000051' },
      next_period: { from: '2026-12-01', to: '2026-12-31' },
    };
  };
  let faster = true;
  const sent = await serve(
    page,
    baseURL,
    '/sales/recurring-invoices?due=true',
    (path, body, url) => {
      if (path === list) {
        const row = { ...state };
        delete row['offer'];
        const items = url.searchParams.get('due') === 'true' ? [row] : [];
        return { json: { items, next_after: null, total: items.length } };
      }
      if (path === own) return { json: state };
      if (!body) return undefined;
      const invoice = { ...body, service_period: state['next_period'] };
      if (path === `${own}/invoices:preview`)
        return { json: bill(invoice, true) };
      if (path !== `${own}/invoices`) return undefined;
      billed.push(body);
      if (billed.length === 2 && faster) {
        faster = false;
        return problem(409, 'sales-recurring-invoice-period-billed');
      }
      // Repriced since the preview.
      if (billed.length === 3)
        return problem(409, 'sales-invoice-total-changed');
      next();
      return { status: 201, json: bill(invoice, false) };
    },
  );
  const main = page.getByRole('main');
  const table = main.getByRole('table', { name: 'Recurring invoices' });
  await expect(table).toContainText(/Nov 1, 2026 to Nov 30, 2026/);
  await expect(table).toContainText('2 periods due');
  await accessible(page);
  await table.getByRole('link', { name: 'Maintenance line 2' }).click();
  await expect(main).toContainText('Invoice for Nov 1, 2026 to Nov 30, 2026');
  await expect(main).toContainText(
    /The customer pays, incl\. VAT\s*EUR\s238\.00/,
  );
  await main.getByRole('button', { name: 'Change VAT' }).click();
  await main
    .getByRole('combobox', { name: /Yearly maintenance/ })
    .selectOption('7');
  await accessible(page);
  const issue = main.getByRole('button', { name: 'Issue invoice' });
  await issue.click();
  await expect(main.locator('#sales-invoice-facts')).toContainText(
    'Nov 1, 2026 to Nov 30, 2026',
  );
  expect(billed[0]).toEqual({
    command_id: expect.any(String),
    period_from: '2026-11-01',
    expected_total: { amount: expect.any(String), currency: 'EUR' },
    expected_revision: recurring['revision'],
    vat_rates: [{ line_id: uuid(311), percent: '7' }],
  });
  const asked = sent.filter(({ path }) => path.endsWith(':preview'));
  const {
    expected_total: seen,
    expected_revision: revision,
    ...same
  } = billed[0];
  expect([seen, revision]).toEqual([
    expect.objectContaining({ currency: 'EUR' }),
    recurring['revision'],
  ]);
  expect(asked.at(-1)?.body).toEqual(same);

  await visit(page, `/sales/recurring-invoices/${recurringId}`);
  await expect(main).toContainText('Invoice for Dec 1, 2026 to Dec 31, 2026');
  await expect(main.getByRole('link', { name: 'INV-00000051' })).toBeVisible();
  await issue.click();
  await expect(main).toContainText('This period was already billed.');
  const before = sent.filter(({ path }) => path.endsWith(':preview')).length;
  await issue.click();
  await expect(main).toContainText('The total changed in the meantime');
  await expect
    .poll(() => sent.filter(({ path }) => path.endsWith(':preview')).length)
    .toBe(before + 1);
  await issue.click();
  await expect(page).toHaveURL(/\/sales\/invoices\//);
  expect(billed.map((body) => body['period_from'])).toEqual([
    '2026-11-01',
    '2026-12-01',
    '2026-12-01',
    '2026-12-01',
  ]);
  expect(billed[1]['command_id']).not.toBe(billed[0]['command_id']);
});

test('fixture: a recurring invoice ends, also on a phone', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let state: Json = {
    ...recurring,
    state: 'active',
    billed_periods: 2,
    billed_until: '2026-12-31',
    due_periods: 0,
  };
  const sent = await serve(
    page,
    baseURL,
    `/sales/recurring-invoices/${recurringId}`,
    (path, body) => {
      if (path !== own) return undefined;
      if (body)
        state = {
          ...state,
          state: 'ended',
          ends_on: body['ends_on'],
          next_period: undefined,
        };
      return { json: state };
    },
  );
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'End', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'End recurring invoice' });
  expect(
    (await new AxeBuilder({ page }).include('hlm-dialog-content').analyze())
      .violations,
  ).toEqual([]);
  await expect(dialog).toContainText(
    'So far, everything up to and including Dec 31, 2026 is billed.',
  );
  await dialog.getByLabel('Last day').fill('2026-12-31');
  await dialog.getByRole('button', { name: 'End', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main).toContainText('It has ended. No more invoices follow.');
  await expect(
    main.getByRole('button', { name: 'End', exact: true }),
  ).toHaveCount(0);
  expect(sent.map(({ body }) => body)).toEqual([
    {
      expected_revision: 3,
      title: recurring.title,
      interval: 'month',
      starts_on: '2026-11-01',
      ends_on: '2026-12-31',
      offer,
    },
  ]);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
});

test('fixture: who only reads invoices sees no way to issue one', async ({
  page,
  baseURL,
}) => {
  await serve(
    page,
    baseURL,
    `/sales/recurring-invoices/${recurringId}`,
    (path) =>
      path === own
        ? { json: recurring }
        : path === '/v1/sales/invoices'
          ? { json: { items: [], next_after: null } }
          : undefined,
    ['sales.invoice.read'],
  );
  const main = page.getByRole('main');
  await expect(main).toContainText('Maintenance line 2');
  for (const name of ['End', 'Issue invoice'])
    await expect(main.getByRole('button', { name })).toHaveCount(0);
  await expect(main.getByRole('link', { name: 'Change' })).toHaveCount(0);
  await visit(page, '/sales/invoices');
  await expect(main).toContainText('No invoices yet');
  await expect(main.getByRole('link', { name: 'New invoice' })).toHaveCount(0);
});
