import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Credit notes, cash discount and progress invoices. Synthetic data only.
const money = (amount: string) => ({ amount, currency: 'EUR' });
const ea = (value: string) => ({ value, unit: 'EA' });
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const actor = '00000000-0000-4000-8000-000000000901';
const lineId = '00000000-0000-4000-8000-000000000311';
const invoiceId = '00000000-0000-4000-8000-000000000501';
const creditId = '00000000-0000-4000-8000-000000000601';
const invoicePath = `/v1/sales/invoices/${invoiceId}`;
const line = {
  line_id: lineId,
  sku: 'NM-1000',
  name: 'Drive module',
  quantity: ea('2'),
  unit_price: { ...money('100.00'), per: ea('1') },
  discount_percent: null,
  order_discount: money('0.00'),
  net: money('200.00'),
  vat_percent: '19',
};
const amounts = (net: string, vat: string, total: string) => ({
  taxes: [{ percent: '19', taxable: money(net), amount: money(vat) }],
  net: money(net),
  vat: money(vat),
  total: money(total),
});
const invoice = {
  id: invoiceId,
  invoice_number: 'INV-00000041',
  order_id: '00000000-0000-4000-8000-000000000111',
  order_number: 'SO-00000111',
  issued_at: '2026-12-01T09:00:00Z',
  issued_by: actor,
  letterhead_revision: 1,
  customer: {
    id: '00000000-0000-4000-8000-000000000201',
    revision: 1,
    code: 'CUS-ATLAS',
    name: 'Atlas Handling Technologies GmbH',
    profile: { currency: 'EUR', payment_days: 30 },
  },
  payment_days: 30,
  due_date: '2026-12-31',
  final_invoice: true,
  delivery_notes: [
    {
      shipment_id: '00000000-0000-4000-8000-000000000411',
      delivery_note_number: 'DN-00000041',
      shipped_at: '2026-12-01T08:00:00Z',
    },
  ],
  lines: [line],
  ...amounts('200.00', '38.00', '238.00'),
};
const item = {
  invoice_id: invoiceId,
  invoice_number: 'INV-00000041',
  customer: invoice.customer.name,
  due_date: invoice.due_date,
  total: money('238.00'),
  remaining: money('238.00'),
  status: 'open',
};
const problem = (status: number, code: string) => ({
  status,
  contentType: 'application/problem+json',
  json: { type: `https://notbs.org/problems/${code}`, title: code, status },
});
type Json = Record<string, unknown>;

/** One invoice; `answer` takes what a test does with it. */
async function serve(
  page: Page,
  baseURL: string | undefined,
  state: { item: Json; payments?: Json[]; invoice?: Json },
  answer: (path: string, body: Json | null) => object | undefined,
  start = `/sales/invoices/${invoiceId}`,
) {
  const posted: { path: string; body: Json }[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'sales.order.read',
      'sales.invoice.read',
      'sales.invoice.issue',
      'sales.payment.record',
      'master-data.company-profile.read',
    ],
    (route, url) => {
      const path = url.pathname;
      const post = route.request().method() === 'POST';
      const body = post ? (route.request().postDataJSON() as Json) : null;
      const own = answer(path, body);
      if (body && !path.endsWith(':preview')) posted.push({ path, body });
      if (own) return route.fulfill('json' in own ? own : { json: own });
      if (post) return undefined;
      if (path === '/v1/sales/invoices')
        return route.fulfill({
          json: { items: [state.item], next_after: null, count: 1 },
        });
      if (path === invoicePath)
        return route.fulfill({ json: state.invoice ?? invoice });
      if (path === `${invoicePath}/payments`)
        return route.fulfill({
          json: { item: state.item, payments: state.payments ?? [] },
        });
      return undefined;
    },
  );
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `${start}?${query}`);
  return posted;
}

const credit = {
  id: creditId,
  credit_number: 'CAN-00000007',
  issued_at: '2026-12-10T09:00:00Z',
  reason: 'One module damaged',
  ...amounts('100.00', '19.00', '119.00'),
};

test('fixture: a part of a paid invoice is credited and the money paid back', async ({
  page,
  baseURL,
}) => {
  const paid = {
    payment: {
      command_id: '00000000-0000-4000-8000-000000000777',
      amount: money('238.00'),
      payment_date: '2026-12-05',
      reference: 'Transfer 1',
    },
    recorded_by: actor,
    recorded_at: '2026-12-05T09:00:00Z',
    remaining: money('0.00'),
  };
  const state: { item: Json; payments: Json[] } = {
    item: { ...item, status: 'paid', remaining: money('0.00') },
    payments: [paid],
  };
  let refusals = 1;
  const posted = await serve(page, baseURL, state, (path, body) => {
    if (path === `${invoicePath}/credits:preview`)
      return amounts('100.00', '19.00', '119.00');
    if (path === `${invoicePath}/credits`) {
      const full = {
        ...credit,
        lines: [{ ...line, quantity: ea('1'), net: money('100.00') }],
        issued_by: actor,
        issued_by_name: 'Synthetic Clerk',
        letterhead_revision: 1,
        remaining: money('0.00'),
      };
      if (!body)
        return {
          items: state.item['credits'] ? [full] : [],
          creditable: [
            {
              line_id: lineId,
              name: 'Drive module',
              quantity: ea('2'),
              amount: money('200.00'),
            },
          ],
        };
      if (refusals-- > 0) return problem(422, 'sales-invoice-credit-invalid');
      state.item = {
        ...state.item,
        credits: [
          {
            id: creditId,
            credit_number: credit.credit_number,
            issued_at: credit.issued_at,
            reason: credit.reason,
            total: credit.total,
          },
        ],
        credited: credit.total,
        to_refund: money('119.00'),
      };
      return { status: 201, json: full };
    }
    if (path === `${invoicePath}/payments` && body) {
      const back = {
        payment: body,
        recorded_by: actor,
        recorded_at: '2026-12-11T09:00:00Z',
        remaining: money('0.00'),
      };
      state.payments = [paid, back];
      state.item = { ...state.item, to_refund: undefined };
      return back;
    }
    return undefined;
  });
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'More actions' }).first().click();
  await page.getByRole('button', { name: 'Credit a part' }).click();
  const dialog = page.getByRole('dialog', { name: 'Credit a part' });
  await dialog.getByLabel('Quantity').fill('3');
  await expect(dialog).toContainText(/more than 0 and at most 2\s/);
  await dialog.getByLabel('Quantity').fill('1');
  await expect(dialog.getByLabel('Amount net (EUR)')).toBeDisabled();
  await expect(dialog).toContainText(/You credit, incl\. VAT\s*EUR\s119\.00/);
  expect(
    (await new AxeBuilder({ page }).include('hlm-dialog-content').analyze())
      .violations,
  ).toEqual([]);
  await dialog.getByLabel('Reason').fill('One module damaged');
  const issue = dialog.getByRole('button', { name: 'Issue credit note' });
  await issue.click();
  await expect(dialog).toContainText('more than is left to credit');
  await issue.click();
  await expect(dialog).toHaveCount(0);

  const credits = main.getByRole('region', { name: 'Credit notes' });
  await expect(credits).toContainText('CAN-00000007');
  await expect(credits).toContainText(/Drive module · 1\sEA · EUR\s100\.00/);
  await expect(credits).toContainText('cannot be cancelled any more');
  await main.getByRole('button', { name: 'More actions' }).first().click();
  await expect(
    page.getByRole('button', { name: 'Cancel invoice' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');

  await main.getByRole('button', { name: 'Record money paid back' }).click();
  await expect(main.getByLabel('Amount (EUR)')).toHaveValue('119.00');
  await main.getByLabel('Reference').fill('Refund 1');
  await main.getByRole('button', { name: 'Record this amount' }).click();
  await expect(main).toContainText('The customer has everything back.');
  await expect(main.getByRole('table', { name: 'Payments' })).toContainText(
    /Refund 1\s*Money paid back/,
  );
  expect(posted.map(({ body }) => ({ ...body, command_id: '' }))).toEqual([
    ...Array.from({ length: 2 }, () => ({
      command_id: '',
      reason: 'One module damaged',
      lines: [{ line_id: lineId, quantity: ea('1') }],
    })),
    {
      command_id: '',
      amount: money('119.00'),
      payment_date: expect.any(String),
      reference: 'Refund 1',
      refund: true,
    },
  ]);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
});

const discount = {
  percent: '2',
  days: 10,
  until: '2026-12-11',
  amount: money('4.76'),
};

test('fixture: the rest of a late payment is cash discount only once confirmed', async ({
  page,
  baseURL,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-14T10:00:00Z'));
  const state: { item: Json; payments: Json[] } = {
    item: { ...item, cash_discount: discount },
    payments: [],
  };
  const posted = await serve(page, baseURL, state, (path, body) => {
    if (path !== `${invoicePath}/payments` || !body) return undefined;
    if (!body['late_cash_discount'])
      return problem(409, 'sales-cash-discount-late');
    const saved = {
      payment: body,
      recorded_by: actor,
      recorded_at: '2026-12-14T10:00:00Z',
      remaining: money('0.00'),
      cash_discount: {
        amount: money('4.76'),
        taxes: [
          { percent: '19', taxable: money('4.00'), amount: money('0.76') },
        ],
      },
    };
    state.payments = [saved];
    state.item = { ...item, status: 'paid', remaining: money('0.00') };
    return saved;
  });
  const main = page.getByRole('main');
  await expect(main).toContainText(
    /2% cash discount until Dec 11, 2026: EUR\s4\.76 \(period over\)/,
  );
  await main.getByRole('button', { name: 'Record payment' }).click();
  const rest = main.getByRole('checkbox', { name: /is cash discount/ });
  await expect(rest).toHaveCount(0);
  await main.getByLabel('Amount (EUR)').fill('200');
  await expect(rest).toHaveCount(0);
  await main.getByLabel('Amount (EUR)').fill('233.24');
  await main.getByLabel('Reference').fill('Transfer 7');
  await expect(rest).not.toBeChecked();
  await rest.click();
  await main.getByRole('button', { name: 'Record this payment' }).click();
  const question = main.getByRole('group', { name: /discount period ended/ });
  await expect(question).toContainText(
    /ended on Dec 11, 2026, but the payment is dated Dec 14, 2026.*EUR\s4\.76/,
  );
  await expect(question).toBeFocused();
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await question.getByRole('button', { name: 'Grant it anyway' }).click();
  await expect(main).toContainText('The invoice is paid');
  await expect(main.getByRole('table', { name: 'Payments' })).toContainText(
    /Cash discount\s+EUR\s4\.76/,
  );
  const [asked, granted] = posted.map(({ body }) => body);
  expect(asked).toMatchObject({
    amount: money('233.24'),
    cash_discount: true,
  });
  expect(asked['late_cash_discount']).toBeUndefined();
  expect(granted).toEqual({
    ...asked,
    command_id: granted['command_id'],
    late_cash_discount: true,
  });
});

const order = {
  id: invoice.order_id,
  status: 'confirmed',
  revision: 2,
  customer: {
    ...invoice.customer,
    profile: {
      ...invoice.customer.profile,
      cash_discount: { percent: '2', days: 10 },
    },
  },
  currency: 'EUR',
  lines: [
    {
      id: lineId,
      sku: 'NM-1000',
      product_revision: 'A',
      name: 'Drive module',
      quantity: ea('2'),
      unit_price: { ...money('100.00'), per: ea('1') },
      net: money('200.00'),
    },
  ],
  subtotal: money('200.00'),
  total: money('200.00'),
  fulfillment: {
    status: 'not_shipped',
    lines: [
      { line_id: lineId, ordered: ea('2'), shipped: ea('0'), open: ea('2') },
    ],
    shipments: [],
  },
};
const previewed = {
  prices_include_vat: false,
  payment_days: 30,
  due_date: '2026-12-31',
  final_invoice: false,
  lines: [line],
  seller_missing: [],
  e_invoice_missing: [],
  hints: [],
};
const orderPath = `/v1/sales/orders/${order.id}`;
const directory = (saved: object) => ({
  items: [{ order_number: 'SO-00000111', order: saved }],
  next_after: null,
});

test('fixture: a part of an order is billed before the delivery', async ({
  page,
  baseURL,
}) => {
  const previews: Json[] = [];
  const posted = await serve(
    page,
    baseURL,
    {
      item: { ...item, progress: true, ...amounts('60.00', '11.40', '71.40') },
      invoice: {
        ...invoice,
        ...amounts('60.00', '11.40', '71.40'),
        final_invoice: false,
        delivery_notes: [],
        progress: { percent: '30' },
      },
    },
    (path, body) => {
      if (path === '/v1/sales/order-directory') return directory(order);
      if (path === `${orderPath}/invoices:preview` && body) {
        previews.push(body);
        const { percent } = body['progress'] as { percent: string };
        return percent === '90'
          ? problem(422, 'sales-invoice-invalid')
          : { ...previewed, ...amounts('60.00', '11.40', '71.40') };
      }
      return path === `${orderPath}/invoices`
        ? {
            status: 201,
            json: {
              ...invoice,
              ...amounts('60.00', '11.40', '71.40'),
              final_invoice: false,
              delivery_notes: [],
              progress: { percent: '30' },
            },
          }
        : undefined;
    },
    `/sales/orders/${order.id}`,
  );
  const main = page.getByRole('main');
  const start = page.getByRole('button', { name: 'Bill in advance' });
  await expect(main).toContainText('Drive module');
  if (!(await start.count()))
    await main.getByRole('button', { name: 'More actions' }).first().click();
  await start.click();
  const form = main.getByRole('region', { name: 'Progress invoice' });
  const issue = form.getByRole('button', { name: 'Issue invoice' });
  await issue.click();
  await expect(form).toContainText('Enter a percentage up to 100');
  await expect(form.locator('#order-invoicing-percent')).toBeFocused();
  await form.getByLabel('% of the order').fill('90');
  await expect(form.getByLabel('or amount net (EUR)')).toBeDisabled();
  await expect(form).toContainText('more than the order still has to bill');
  await form.getByLabel('% of the order').fill('30');
  // The rate is right, only the period is longer than the payment term.
  await form.getByLabel('Cash discount in %').fill('2');
  await form.getByLabel('Discount period in days').fill('366');
  await issue.click();
  await expect(form.getByLabel('Discount period in days')).toBeFocused();
  const hint = form
    .locator('nabs-feedback')
    .filter({ hasText: 'no more than the payment term' });
  await expect(hint).toBeVisible();
  await form.getByLabel('Cash discount in %').fill('');
  await form.getByLabel('Discount period in days').fill('');
  await expect(hint).toHaveCount(0);
  await expect(form).toContainText(
    /The customer pays, incl\. VAT\s*EUR\s71\.40/,
  );
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await issue.click();
  await expect(page).toHaveURL(new RegExp(`/sales/invoices/${invoiceId}`));
  await expect(main).toContainText('Progress invoice');
  expect(posted).toEqual([
    {
      path: `${orderPath}/invoices`,
      body: {
        command_id: expect.any(String),
        expected_revision: 2,
        expected_total: { amount: '71.40', currency: 'EUR' },
        cash_discount: null,
        progress: { percent: '30' },
      },
    },
  ]);
  expect(previews.at(-1)).toMatchObject({ progress: { percent: '30' } });
});

const deduction = {
  invoice_id: '00000000-0000-4000-8000-000000000502',
  invoice_number: 'INV-00000040',
  issued_at: '2026-11-20T09:00:00Z',
  ...amounts('60.00', '11.40', '71.40'),
};

test('fixture: the final invoice takes off what was billed in advance, or says what to do', async ({
  page,
  baseURL,
}) => {
  const delivered = {
    ...order,
    fulfillment: {
      status: 'shipped',
      lines: [
        { line_id: lineId, ordered: ea('2'), shipped: ea('2'), open: ea('0') },
      ],
      shipments: [
        {
          ...invoice.delivery_notes[0],
          lines: [
            {
              line_id: lineId,
              sku: 'NM-1000',
              product_revision: 'A',
              quantity: ea('2'),
              shipped_total: ea('2'),
            },
          ],
        },
      ],
    },
  };
  const final = {
    ...amounts('140.00', '26.60', '166.60'),
    deductions: [deduction],
  };
  let left = true;
  await serve(
    page,
    baseURL,
    { item: { ...item, ...final }, invoice: { ...invoice, ...final } },
    (path) => {
      if (path === '/v1/sales/order-directory') return directory(delivered);
      if (path === `${orderPath}/invoices:preview`)
        return {
          ...previewed,
          ...final,
          final_invoice: true,
          ...(left
            ? { progress_left: money('10.00') }
            : {
                earlier_final: {
                  invoice_id: invoiceId,
                  invoice_number: 'INV-00000041',
                  issued_at: '2026-12-01T09:00:00Z',
                },
              }),
        };
      return path === `${orderPath}/invoices`
        ? { status: 201, json: { ...invoice, ...final } }
        : undefined;
    },
    `/sales/orders/${order.id}`,
  );
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  const form = main.getByRole('region', { name: 'Invoice', exact: true });
  await expect(form).toContainText(
    /EUR\s10\.00 net is left over\. Open the progress invoice, credit this amount/,
  );
  const issue = form.getByRole('button', { name: 'Issue invoice' });
  await expect(issue).toBeDisabled();
  left = false;
  await form.getByLabel('Payment terms in days').fill('20');
  await expect(form).toContainText(
    /less progress invoice INV-00000040 of Nov 20, 2026\s*− EUR\s71\.40/,
  );
  await expect(form).toContainText(
    'This order already has the final invoice INV-00000041',
  );
  await issue.click();
  const lines = main.getByRole('region', { name: 'Invoice lines' });
  await expect(lines).toContainText(
    /Goods and services net\s*EUR\s200\.00\s*less progress invoice INV-00000040 of Nov 20, 2026\s*− EUR\s60\.00\s*Net amount\s*EUR\s140\.00/,
  );
  await expect(
    lines.getByRole('link', { name: /INV-00000040/ }),
  ).toHaveAttribute('href', new RegExp(deduction.invoice_id));
});

test('fixture: a progress invoice that a later one takes off says why it stays', async ({
  page,
  baseURL,
}) => {
  await serve(
    page,
    baseURL,
    {
      item: { ...item, progress: true },
      invoice: {
        ...invoice,
        final_invoice: false,
        delivery_notes: [],
        progress: { percent: '30' },
      },
    },
    (path) =>
      path === `${invoicePath}/cancellation`
        ? problem(409, 'sales-invoice-deducted')
        : undefined,
  );
  const main = page.getByRole('main');
  await expect(main).toContainText('Progress invoice');
  await main.getByRole('button', { name: 'More actions' }).first().click();
  await page.getByRole('button', { name: 'Cancel invoice' }).click();
  await expect(main).toContainText('Cancels the whole progress invoice');
  await main.getByLabel('Reason').fill('Order changed');
  await main.getByRole('button', { name: 'Cancel this invoice' }).click();
  await expect(main).toContainText('Cancel the later invoice first');
});
