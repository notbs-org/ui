import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Incoming payments of a bank statement. Synthetic data only; Sales reads the
// file and names the invoices, a person confirms each payment.
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const invoice = (n: number, remaining: string, status = 'open') => ({
  invoice_id: uuid(n),
  invoice_number: `INV-${String(n).padStart(8, '0')}`,
  order_id: uuid(n + 100),
  order_number: `SO-${String(n).padStart(8, '0')}`,
  issued_at: '2026-12-01T09:00:00Z',
  customer: 'Example Machines GmbH',
  due_date: '2026-12-31',
  total: eur('500.00'),
  remaining: eur(remaining),
  status,
});
const entry = (n: number, amount: string, state: string, more = {}) => ({
  payment: {
    command_id: uuid(n + 500),
    amount: eur(amount),
    payment_date: '2026-12-14',
    reference: `Synthetic text ${n}`,
  },
  payer: `Example Payer ${n}`,
  state,
  invoices: [] as unknown[],
  ...more,
});
const recorded = (own: ReturnType<typeof entry>, on: unknown) => ({
  payment: own.payment,
  payer: own.payer,
  state: 'recorded',
  invoices: [on],
});
const grants = ['sales.invoice.read', 'sales.payment.record'];
const file = {
  name: 'statement.xml',
  mimeType: 'text/xml',
  buffer: Buffer.from('<Document/>'),
};
const functions = { revision: 1, working_time: false, bank_statement: true };
const problem = (code: string) => ({
  status: 409,
  contentType: 'application/problem+json',
  body: JSON.stringify({ type: `https://notbs.org/problems/${code}` }),
});

type Sent = {
  path: string;
  body: { command_id: string; second_payment?: true };
};

/** `read` is what Sales answers next; `pay` may refuse a payment. */
async function serve(
  page: Page,
  baseURL: string | undefined,
  sales: {
    read: { status?: number; contentType?: string; json: unknown };
    pay?: (sent: Sent) => ReturnType<typeof problem> | undefined;
  },
  { permissions = grants, on = functions as object | null } = {},
) {
  const payments: Sent[] = [];
  await openFixtureWorkspace(page, baseURL, permissions, (route, url) => {
    if (url.pathname === '/v1/registry/functions')
      return route.fulfill(on ? { json: on } : { status: 404 });
    if (url.pathname === '/v1/sales/invoices/open-items')
      return route.fulfill({
        json: {
          as_of: '2026-12-15',
          items: [
            [20, 'Beispiel Bau GmbH', '119.00'],
            [21, 'Example Trading GmbH', '80.00'],
          ].map(([n, customer, open]) => ({
            invoice_id: uuid(Number(n)),
            direction: 'receivable',
            document_number: `INV-000000${n}`,
            partner_name: customer,
            invoice_date: '2026-12-01',
            due_date: '2026-12-31',
            overdue_days: 0,
            total: eur('500.00'),
            open_amount: eur(String(open)),
            status: 'open',
            order_id: uuid(99),
            order_number: 'SO-00000099',
          })),
          totals: [],
          truncated: false,
        },
      });
    if (route.request().method() !== 'POST') return undefined;
    if (url.pathname === '/v1/sales/bank-statements:read') {
      expect(route.request().headers()['content-type']).toBe('application/xml');
      expect(route.request().postData()).toBe('<Document/>');
      return route.fulfill(sales.read);
    }
    if (/\/v1\/sales\/invoices\/[^/]+\/payments$/.test(url.pathname)) {
      const sent = {
        path: url.pathname,
        body: route.request().postDataJSON() as Sent['body'],
      };
      payments.push(sent);
      const refused = sales.pay?.(sent);
      if (refused) return route.fulfill(refused);
      return route.fulfill({
        json: {
          payment: sent.body,
          recorded_by: uuid(901),
          recorded_at: '2026-12-15T09:00:00Z',
          remaining: eur('200.00'),
        },
      });
    }
    return undefined;
  });
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/finance/bank-statement?${query}`);
  const main = page.getByRole('main');
  const table = (name: string) => main.getByRole('table', { name });
  const row = (n: number) =>
    main.getByRole('row', { name: new RegExp(`Example Payer ${n}\\b`) });
  const pick = (n: number, label = /^Record/) =>
    row(n).getByRole('checkbox', { name: label });
  /** On to the last step and record what is chosen. */
  const book = async () => {
    await main.getByRole('button', { name: /^Next with/ }).click();
    await main.getByRole('button', { name: /^Record \d+ payment/ }).click();
  };
  return { payments, main, table, row, pick, book };
}

test('fixture: all payments that name their invoice are recorded with one click', async ({
  page,
  baseURL,
}) => {
  const first = entry(1, '300.00', 'clear', {
    invoices: [invoice(7, '500.00')],
  });
  const second = entry(2, '250.00', 'clear', {
    invoices: [invoice(7, '500.00')],
  });
  const third = entry(3, '40.00', 'clear', { invoices: [invoice(9, '40.00')] });
  const others = [
    entry(4, '80.00', 'recorded', { invoices: [invoice(8, '0.00', 'paid')] }),
    entry(5, '90.00', 'several', {
      invoices: [invoice(10, '50.00'), invoice(11, '40.00')],
    }),
    entry(6, '600.00', 'exceeds', { invoices: [invoice(12, '500.00')] }),
    entry(7, '12.00', 'unnamed'),
  ];
  const sales: Parameters<typeof serve>[2] = {
    read: { json: { items: [first, second, third, ...others] } },
    pay: ({ body }) => {
      if (body.command_id !== second.payment.command_id) return undefined;
      sales.read = {
        json: {
          items: [
            recorded(first, invoice(7, '200.00', 'partly_paid')),
            { ...second, state: 'exceeds', invoices: [invoice(7, '200.00')] },
            recorded(third, invoice(9, '0.00', 'paid')),
            ...others,
          ],
        },
      };
      return problem('sales-payment-exceeds-balance');
    },
  };
  const { payments, main, table, row, pick, book } = await serve(
    page,
    baseURL,
    sales,
  );
  await expect(main).toContainText('the file is not kept');
  await main.locator('input[type=file]').setInputFiles(file);
  await expect(table('Please check').getByRole('row')).toHaveCount(4);
  await expect(table('Clear matches').getByRole('row')).toHaveCount(4);
  await expect(row(1)).toContainText('EUR 500.00 open');
  await expect(row(4)).toContainText('Recorded');
  await expect(row(5)).toContainText('Several invoices');
  await expect(row(5)).toContainText('record on each one its part');
  await expect(row(5).getByRole('link')).toHaveCount(2);
  await expect(row(6)).toContainText('More than is open');
  await expect(row(6)).toContainText('ask the customer about the rest');
  await expect(row(7)).toContainText('No invoice named');
  for (const n of [4, 5, 6])
    await expect(row(n).getByRole('checkbox')).toHaveCount(0);
  await expect(pick(7)).toBeDisabled();
  for (const n of [1, 2, 3]) await expect(pick(n)).toBeChecked();
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  await expect(
    main.getByRole('button', { name: /^Next with 3 payments/ }),
  ).toContainText('EUR 590.00');
  await book();
  await expect(main).toContainText('2 of 3 payments recorded.');
  expect(payments).toEqual([
    { path: `/v1/sales/invoices/${uuid(7)}/payments`, body: first.payment },
    { path: `/v1/sales/invoices/${uuid(7)}/payments`, body: second.payment },
    { path: `/v1/sales/invoices/${uuid(9)}/payments`, body: third.payment },
  ]);
  await expect(row(1)).toContainText('Recorded');
  await expect(row(2)).toContainText('The payment is more than the open');
  await expect(row(3)).toContainText('Recorded');
  // What was refused waits for another decision with the others.
  await main.getByRole('button', { name: 'Back to the open ones (4)' }).click();
  await expect(table('Please check').getByRole('row')).toHaveCount(5);
  await expect(
    main.getByRole('button', { name: /^Next with 0 payments/ }),
  ).toBeDisabled();
});

test('fixture: a payment without a number shows a proposal, and another invoice can be chosen', async ({
  page,
  baseURL,
}) => {
  const proposed = entry(1, '119.00', 'unnamed', {
    proposal: {
      invoice: invoice(20, '119.00'),
      amount_matches: true,
      customer_matches: false,
    },
  });
  const bare = entry(2, '80.00', 'unnamed');
  const sales: Parameters<typeof serve>[2] = {
    read: { json: { items: [proposed, bare] } },
    pay: ({ body }) =>
      body.second_payment ? undefined : problem('sales-payment-repeated'),
  };
  const { payments, main, row, pick, book } = await serve(page, baseURL, sales);
  await main.locator('input[type=file]').setInputFiles(file);
  await expect(row(1)).toContainText('Amount matches');
  await expect(row(1)).toContainText('Only a proposal');
  await expect(row(1).getByRole('combobox')).toHaveValue('INV-00000020');
  // A proposal is never chosen by itself.
  await expect(pick(1)).not.toBeChecked();
  await expect(pick(2)).toBeDisabled();
  await row(2).getByRole('combobox').fill('trading 80');
  await page.getByRole('option', { name: /INV-00000021/ }).click();
  await expect(row(2)).toContainText('Example Trading GmbH · EUR 80.00 open');
  await expect(pick(2)).toBeChecked();
  await book();
  await expect(row(2)).toContainText('is already on the invoice');
  await main.getByRole('button', { name: /^Back to the open ones/ }).click();
  await expect(pick(2)).not.toBeChecked();
  sales.read = {
    json: {
      items: [proposed, recorded(bare, invoice(21, '0.00', 'paid'))],
    },
  };
  await pick(2, /^Record anyway/).click();
  await book();
  await expect(row(2)).toContainText('Recorded');
  await expect(row(2).getByRole('link')).toHaveText('INV-00000021');
  await expect(page.getByText('Payment recorded.')).toBeVisible();
  const path = `/v1/sales/invoices/${uuid(21)}/payments`;
  expect(payments).toEqual([
    { path, body: bare.payment },
    { path, body: { ...bare.payment, second_payment: true } },
  ]);
});

test('fixture: a payment that names an order leads to that order', async ({
  page,
  baseURL,
}) => {
  const orders = [
    {
      order_id: uuid(130),
      order_number: 'SO-00000030',
      customer: 'Example Mill GmbH',
    },
  ];
  const sales: Parameters<typeof serve>[2] = {
    read: {
      json: {
        items: [
          entry(1, '100.00', 'unnamed', { orders }),
          entry(2, '100.00', 'unnamed', {
            orders,
            proposal: {
              invoice: invoice(30, '300.00'),
              order_matches: true,
              amount_matches: false,
              customer_matches: false,
            },
            unknown_orders: ['SO-00995555'],
          }),
        ],
      },
    },
  };
  const { main, row } = await serve(page, baseURL, sales);
  await main.locator('input[type=file]').setInputFiles(file);
  await expect(row(1)).toContainText('Order named');
  await expect(row(1)).toContainText('Example Mill GmbH');
  await expect(row(1)).toContainText('no open invoice for this order yet');
  await expect(row(1).getByRole('link')).toHaveAttribute(
    'href',
    new RegExp(`/sales/orders/${uuid(130)}`),
  );
  await expect(row(1).getByRole('combobox')).toHaveValue('');
  // Somebody else paid: the person decides whether the money belongs there.
  await expect(row(2)).toContainText('Other payer');
  await expect(row(2)).toContainText('There is no order SO-00995555.');
  await expect(
    row(2).getByRole('link', { name: 'INV-00000030' }),
  ).toBeVisible();
  await expect(row(2).getByRole('combobox')).toHaveValue('');
});

test('fixture: a payment for several invoices is recorded on each of them in one step', async ({
  page,
  baseURL,
}) => {
  const open = [invoice(10, '50.00'), invoice(11, '40.00')];
  const both = entry(1, '90.00', 'several', { invoices: open });
  const part = (n: number, amount: string, discount = {}) => ({
    invoice_id: uuid(n),
    payment: {
      ...both.payment,
      command_id: uuid(n + 700),
      amount: eur(amount),
      ...discount,
    },
  });
  let parts = [part(10, '50.00'), part(11, '40.00')];
  const sales: Parameters<typeof serve>[2] = {
    read: { json: { items: [{ ...both, parts }] } },
    pay: () => {
      const invoices = [10, 11].map((n) => invoice(n, '0.00', 'paid'));
      sales.read = {
        json: { items: [{ ...both, state: 'recorded', invoices }] },
      };
      return undefined;
    },
  };
  const { payments, main, row, pick, book } = await serve(page, baseURL, sales);
  await main.locator('input[type=file]').setInputFiles(file);
  await expect(row(1)).toContainText('exactly what is open on these invoices');
  // It is offered, but a person chooses it.
  await expect(pick(1)).not.toBeChecked();
  await pick(1).click();
  await book();
  await expect(row(1)).toContainText('Recorded');
  await expect(row(1).getByRole('link')).toHaveCount(2);
  const sent = () =>
    parts.map(({ invoice_id, payment }) => ({
      path: `/v1/sales/invoices/${invoice_id}/payments`,
      body: payment,
    }));
  expect(payments).toEqual(sent());
  // Paid early: the discount belongs to the invoice that has one.
  payments.length = 0;
  parts = [part(10, '49.00', { cash_discount: true }), part(11, '40.00')];
  const less = { ...both, parts };
  less.payment = { ...both.payment, amount: eur('89.00') };
  sales.read = { json: { items: [less] } };
  await main.locator('input[type=file]').setInputFiles(file);
  await expect(row(1)).toContainText(
    'on these invoices less the cash discount',
  );
  await pick(1).click();
  await book();
  await expect(row(1)).toContainText('Recorded');
  expect(payments).toEqual(sent());
});

test('fixture: a payment typed in by hand before is not recorded with the clear ones', async ({
  page,
  baseURL,
}) => {
  const typed = entry(1, '300.00', 'probably_recorded', {
    invoices: [invoice(7, '200.00', 'partly_paid')],
  });
  const { payments, main, row, pick, book } = await serve(page, baseURL, {
    read: {
      json: {
        items: [
          typed,
          entry(2, '80.00', 'probably_recorded', {
            invoices: [invoice(8, '0.00', 'paid')],
          }),
        ],
      },
    },
  });
  await main.locator('input[type=file]').setInputFiles(file);
  await expect(row(1)).toContainText('Probably recorded');
  await expect(pick(1, /^Record anyway/)).not.toBeChecked();
  // Nothing is open on the paid one: a second payment needs another invoice.
  await expect(pick(2, /^Record anyway/)).toBeDisabled();
  await expect(row(2).getByRole('combobox')).toBeVisible();
  await pick(1, /^Record anyway/).click();
  await book();
  await expect.poll(() => payments.length).toBe(1);
  expect(payments[0].body).toEqual({ ...typed.payment, second_payment: true });
});

test('fixture: a file that is no bank statement says which file is needed', async ({
  page,
  baseURL,
}) => {
  const { main } = await serve(page, baseURL, {
    read: {
      status: 422,
      contentType: 'application/problem+json',
      json: {
        type: 'https://notbs.org/problems/sales-bank-statement-unreadable',
        detail: 'The file is not a CAMT.053 bank statement.',
      },
    },
  });
  await main.locator('input[type=file]').setInputFiles(file);
  await expect(main).toContainText(
    'in the format CAMT.053 (XML), for an account in EUR',
  );
});

test('fixture: reading a bank statement needs the permission to record payments', async ({
  page,
  baseURL,
}) => {
  const { main } = await serve(
    page,
    baseURL,
    { read: { json: { items: [] } } },
    { permissions: ['sales.invoice.read'] },
  );
  await expect(main).toContainText(
    'Your role does not include recording incoming payments',
  );
  await expect(
    page.getByRole('button', { name: 'Open bank statement' }),
  ).toHaveCount(0);
});

for (const [name, on, shown] of [
  ['switched on', functions, true],
  ['switched off', { ...functions, bank_statement: false }, false],
  ['without an answer', null, false],
] as const)
  test(`fixture: the bank statement is in the menu only when switched on: ${name}`, async ({
    page,
    baseURL,
  }) => {
    const { main } = await serve(
      page,
      baseURL,
      { read: { json: { items: [] } } },
      { on },
    );
    await expect(
      main.getByRole('button', { name: 'Open bank statement' }),
    ).toHaveCount(shown ? 1 : 0);
    if (!shown)
      await expect(main).toContainText('switched off for this company');
    await expect(page.getByRole('link', { name: 'Open items' })).toBeVisible();
    await expect(
      page
        .getByRole('navigation')
        .getByRole('link', { name: 'Bank statement', exact: true }),
    ).toHaveCount(shown ? 1 : 0);
  });

test('fixture: a doubtful payment says why and waits for a person', async ({
  page,
  baseURL,
}) => {
  const doubt = (n: number, amount: string, why: string) =>
    entry(n, amount, 'check', { doubt: why, invoices: [invoice(7, '500.00')] });
  const sales = {
    read: {
      json: {
        items: [
          entry(1, '15.00', 'clear', { invoices: [invoice(7, '500.00')] }),
          doubt(2, '15.00', 'repeated'),
          doubt(3, '80.00', 'payer'),
          doubt(4, '20.00', 'date'),
          { ...entry(5, '25.00', 'unnamed'), doubt: 'total' },
        ],
      },
    },
  };
  const { payments, main, row, pick, book } = await serve(page, baseURL, sales);
  await main.locator('input[type=file]').setInputFiles(file);
  // Only what is clear is chosen from the start.
  await expect(
    main.getByRole('button', { name: 'Next with 1 payment' }),
  ).toContainText('EUR 15.00');
  await expect(row(2)).toContainText('in the statement twice');
  await expect(pick(2, /^Record anyway/)).toBeEnabled();
  await expect(pick(4)).toHaveCount(0);
  await expect(row(5)).toContainText('do not add up');
  // Somebody else paid: the person chooses the invoice.
  await expect(row(3)).toContainText('Somebody other than the customer');
  await expect(row(3).getByRole('combobox')).toHaveValue('');
  await expect(pick(3)).toBeDisabled();
  await row(3).getByRole('combobox').fill('trading 80');
  await page.getByRole('option', { name: /INV-00000021/ }).click();
  await expect(pick(3)).toBeChecked();
  await pick(1).click();
  await book();
  await expect.poll(() => payments.length).toBe(1);
  expect(payments[0].path).toContain(uuid(21));
});

test('fixture: cash discount in time is recorded as such, a late one only when granted', async ({
  page,
  baseURL,
}) => {
  const discounted = {
    ...invoice(7, '500.00'),
    cash_discount: {
      percent: '2',
      days: 10,
      until: '2026-12-14',
      amount: eur('10.00'),
    },
  };
  const early = entry(1, '490.00', 'clear', { invoices: [discounted] });
  Object.assign(early.payment, { cash_discount: true });
  const late = entry(2, '490.00', 'check', {
    doubt: 'cash_discount_late',
    invoices: [{ ...discounted, ...invoice(8, '500.00') }],
  });
  const guess = entry(3, '490.00', 'unnamed', {
    proposal: {
      invoice: { ...discounted, ...invoice(9, '500.00') },
      order_matches: false,
      amount_matches: true,
      customer_matches: true,
      cash_discount: true,
    },
  });
  const { payments, row, pick, book } = await serve(page, baseURL, {
    read: { json: { items: [early, late, guess] } },
  });
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(row(1)).toContainText('Paid with cash discount');
  await expect(row(2)).toContainText('payment came after its last day');
  await expect(row(3)).toContainText('What is missing is the cash discount');
  // Either the discount is granted or the payment leaves a rest open.
  await pick(2).click();
  await pick(2, /^Grant discount/).click();
  await expect(pick(2)).not.toBeChecked();
  await pick(3).click();
  await book();
  await expect.poll(() => payments.length).toBe(3);
  expect(payments.map(({ body }) => body)).toEqual([
    early.payment,
    { ...late.payment, cash_discount: true, late_cash_discount: true },
    { ...guess.payment, cash_discount: true },
  ]);
});
