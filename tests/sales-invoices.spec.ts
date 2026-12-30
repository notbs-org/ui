import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';
import {
  openWorkspaceSearch,
  searchThisPage,
  workspaceSearchDialog,
} from './support/workspace-search';

// Customer invoices and incoming payments (core#768). Synthetic data only.
const money = (amount: string) => ({ amount, currency: 'EUR' });
const ea = (value: string) => ({ value, unit: 'EA' });
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const customer = {
  id: '00000000-0000-4000-8000-000000000201',
  revision: 1,
  code: 'CUS-ATLAS',
  name: 'Atlas Handling Technologies GmbH',
  profile: { currency: 'EUR', payment_days: 30 },
};
const orderId = '00000000-0000-4000-8000-000000000111';
const lines = [
  ['00000000-0000-4000-8000-000000000311', 'NM-1000', 'Drive module', '2'],
  ['00000000-0000-4000-8000-000000000312', 'NM-2000', 'Sensor kit', '5'],
] as const;
const shipments = [
  ['00000000-0000-4000-8000-000000000411', 'DN-00000041', 0],
  ['00000000-0000-4000-8000-000000000412', 'DN-00000042', 1],
] as const;
const order = {
  id: orderId,
  status: 'confirmed',
  revision: 2,
  customer,
  currency: 'EUR',
  lines: lines.map(([id, sku, name, pieces]) => ({
    id,
    sku,
    product_revision: 'A',
    name,
    quantity: ea(pieces),
    unit_price: { ...money('100.00'), per: ea('1') },
    net: money(`${Number(pieces) * 100}.00`),
  })),
  subtotal: money('700.00'),
  total: money('700.00'),
  fulfillment: {
    status: 'shipped',
    lines: lines.map(([id, , , pieces]) => ({
      line_id: id,
      ordered: ea(pieces),
      shipped: ea(pieces),
      open: ea('0'),
    })),
    shipments: shipments.map(([id, note, index]) => ({
      shipment_id: id,
      delivery_note_number: note,
      shipped_at: `2026-12-1${index}T10:00:00Z`,
      lines: [
        {
          line_id: lines[index][0],
          sku: lines[index][1],
          product_revision: 'A',
          quantity: ea(lines[index][3]),
          shipped_total: ea(lines[index][3]),
        },
      ],
    })),
  },
};
const invoice = (id: string, number: string, line: number, vat: string) => {
  const net = Number(lines[line][3]) * 100;
  const tax = (net * Number(vat)) / 100;
  return {
    id,
    invoice_number: number,
    order_id: orderId,
    order_number: 'SO-00000111',
    issued_at: '2026-11-01T09:00:00Z',
    issued_by: '00000000-0000-4000-8000-000000000901',
    letterhead_revision: 1,
    customer,
    payment_days: 14,
    due_date: '2026-11-15',
    final_invoice: line === 1,
    delivery_notes: [
      {
        shipment_id: shipments[line][0],
        delivery_note_number: shipments[line][1],
        shipped_at: '2026-12-10T10:00:00Z',
      },
    ],
    lines: [
      {
        line_id: lines[line][0],
        sku: lines[line][1],
        name: lines[line][2],
        quantity: ea(lines[line][3]),
        unit_price: { ...money('100.00'), per: ea('1') },
        discount_percent: null,
        order_discount: money('0.00'),
        net: money(`${net}.00`),
        vat_percent: vat,
      },
    ],
    taxes: [
      {
        percent: vat,
        taxable: money(`${net}.00`),
        amount: money(tax.toFixed(2)),
      },
    ],
    net: money(`${net}.00`),
    vat: money(tax.toFixed(2)),
    total: money((net + tax).toFixed(2)),
  };
};
/** Both notes at 19 %, or the chosen one at its chosen rate. */
const preview = (body: Record<string, unknown>) => {
  const rates = body['vat_rates'] as { percent: string }[] | undefined;
  const percent = rates?.[0].percent ?? '19';
  const net = body['shipment_ids'] ? 500 : 700;
  const vat = (net * Number(percent)) / 100;
  return {
    prices_include_vat: false,
    taxes: [
      {
        percent,
        taxable: money(net.toFixed(2)),
        amount: money(vat.toFixed(2)),
      },
    ],
    net: money(net.toFixed(2)),
    vat: money(vat.toFixed(2)),
    total: money((net + vat).toFixed(2)),
  };
};
const overdue = invoice(
  '00000000-0000-4000-8000-000000000501',
  'INV-00000041',
  0,
  '19',
);
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

async function serve(
  page: Page,
  baseURL: string | undefined,
  grants: string[],
  sellerMissing: string[] = [],
  eInvoiceMissing: string[] = [],
) {
  const reversed: object[] = [];
  const refusals: number[] = [];
  const invoices = [structuredClone(overdue)];
  const payments = new Map<string, object[]>([[overdue.id, []]]);
  const posted: { path: string; body: Record<string, unknown> }[] = [];
  const cancellations = new Map<string, object>();
  const item = (saved: typeof overdue) => {
    const cancellation = cancellations.get(saved.id);
    if (cancellation)
      return {
        invoice_id: saved.id,
        invoice_number: saved.invoice_number,
        customer: customer.name,
        due_date: saved.due_date,
        total: saved.total,
        remaining: money('0.00'),
        status: 'cancelled',
        cancellation,
      };
    const list = payments.get(saved.id) as { remaining: { amount: string } }[];
    const remaining = list.at(-1)?.remaining ?? saved.total;
    return {
      invoice_id: saved.id,
      invoice_number: saved.invoice_number,
      customer: customer.name,
      due_date: saved.due_date,
      total: saved.total,
      remaining,
      status:
        remaining.amount === '0.00'
          ? 'paid'
          : saved.due_date < '2026-12-18'
            ? 'overdue'
            : 'open',
    };
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    grants,
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      if (method === 'POST') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        if (path === `/v1/sales/orders/${orderId}/invoices:preview`)
          return route.fulfill({
            json: {
              ...preview(body),
              seller_missing: sellerMissing,
              e_invoice_missing: eInvoiceMissing,
            },
          });
        posted.push({ path, body });
        if (path === `/v1/sales/orders/${orderId}/invoices`) {
          const issued = invoice(
            body['command_id'] as string,
            'INV-00000042',
            1,
            '7',
          );
          invoices.push(issued);
          payments.set(issued.id, []);
          return route.fulfill({ status: 201, json: issued });
        }
        const cancelling =
          /^\/v1\/sales\/invoices\/([^/]+)\/cancellation$/.exec(path);
        if (cancelling) {
          const cancellation = {
            id: body['command_id'],
            cancellation_number: 'CAN-00000001',
            reason: body['reason'],
            cancelled_at: '2026-12-18T09:30:00Z',
            cancelled_by: '00000000-0000-4000-8000-000000000901',
            cancelled_by_name: 'Synthetic Clerk',
            letterhead_revision: 1,
          };
          cancellations.set(cancelling[1], cancellation);
          return route.fulfill({ status: 201, json: cancellation });
        }
        const reversing =
          /^\/v1\/sales\/invoices\/[^/]+\/payments\/([^/]+)\/reversal$/.exec(
            path,
          );
        if (reversing) {
          const status = refusals.shift();
          if (status)
            return route.fulfill({
              status,
              contentType: 'application/problem+json',
              json: { code: 'sales-payment-changed' },
            });
          const list = payments.get(overdue.id) ?? [];
          const [entry] = list.splice(0, 1);
          reversed.push({
            id: body['command_id'],
            entry,
            reason: body['reason'],
            reversed_at: '2026-12-18T10:00:00Z',
            reversed_by: '00000000-0000-4000-8000-000000000901',
            reversed_by_name: 'Synthetic Clerk',
          });
          return route.fulfill({
            json: { item: item(overdue), payments: list, reversed },
          });
        }
        const paying = /^\/v1\/sales\/invoices\/([^/]+)\/payments$/.exec(path);
        const saved = invoices.find(({ id }) => id === paying?.[1]);
        if (!saved) return route.fulfill({ status: 404, json: {} });
        const twin = payments.get(saved.id)?.some((entry) => {
          const { payment } = entry as { payment: Record<string, unknown> };
          return (
            payment['reference'] === body['reference'] &&
            JSON.stringify(payment['amount']) === JSON.stringify(body['amount'])
          );
        });
        if (twin && !body['second_payment'])
          return route.fulfill({ status: 409, json: {} });
        const before = item(saved).remaining.amount;
        const amount = (body['amount'] as { amount: string }).amount;
        const receipt = {
          payment: body,
          recorded_by: '00000000-0000-4000-8000-000000000901',
          recorded_at: '2026-12-18T09:30:00Z',
          remaining: money((Number(before) - Number(amount)).toFixed(2)),
        };
        payments.get(saved.id)?.push(receipt);
        return route.fulfill({ json: receipt });
      }
      if (method !== 'GET') return undefined;
      if (path === '/v1/sales/order-directory')
        return route.fulfill({
          json: {
            items: [{ order_number: 'SO-00000111', order }],
            next_after: null,
          },
        });
      if (path === '/v1/sales/invoices') {
        const rows = invoices
          .map(item)
          .filter(
            (row) =>
              (url.searchParams.get('overdue') !== 'true' ||
                row.status === 'overdue') &&
              (url.searchParams.get('paid') !== 'true' ||
                row.status === 'paid'),
          );
        return route.fulfill({
          json:
            url.searchParams.get('count_only') === 'true'
              ? { items: [], next_after: null, count: rows.length }
              : { items: rows, next_after: null },
        });
      }
      const named = invoices.find(
        ({ invoice_number: number }) =>
          path === `/v1/sales/invoices/by-number/${number}`,
      );
      if (named) return route.fulfill({ json: named });
      const read = /^\/v1\/sales\/invoices\/([^/]+)(\/payments)?$/.exec(path);
      const saved = invoices.find(({ id }) => id === read?.[1]);
      if (saved)
        return route.fulfill({
          json: read?.[2]
            ? { item: item(saved), payments: payments.get(saved.id), reversed }
            : saved,
        });
      return undefined;
    },
  );
  return { posted, payments, refusals, unexpected };
}

test('fixture: a payment someone else recorded is shown before a second one is', async ({
  page,
  baseURL,
}) => {
  const { posted, payments } = await serve(page, baseURL, [
    'sales.invoice.read',
    'sales.payment.record',
  ]);
  await visit(page, `/sales/invoices/${overdue.id}?${query}`);
  const main = page.getByRole('main');
  const fill = async () => {
    await main.getByRole('button', { name: 'Record payment' }).click();
    await main.getByLabel('Amount (EUR)').fill('15');
    await main.getByLabel('Reference').fill('WP-Bank 2412-ABC');
  };
  await fill();
  // Meanwhile a colleague records the same transfer.
  const today = new Date().toISOString().slice(0, 10);
  payments.get(overdue.id)?.push({
    payment: {
      command_id: '00000000-0000-4000-8000-000000000777',
      amount: money('15.00'),
      payment_date: today,
      reference: 'WP-Bank 2412-ABC',
    },
    recorded_by: '00000000-0000-4000-8000-000000000902',
    recorded_by_name: 'Synthetic Colleague',
    recorded_at: '2026-12-18T09:48:00Z',
    remaining: money('223.00'),
  });
  await main.getByRole('button', { name: 'Record this payment' }).click();
  const question = main.getByRole('group', { name: /second transfer/ });
  await expect(question).toContainText(
    /EUR\s15\.00 with this reference was recorded on .* at .* by Synthetic Colleague\. Has a second transfer arrived\?/,
  );
  await question
    .getByRole('button', { name: 'Show the recorded payment' })
    .click();
  await expect(question).toHaveCount(0);
  await expect(main.getByRole('table', { name: 'Payments' })).toContainText(
    'WP-Bank 2412-ABC',
  );
  expect(payments.get(overdue.id)).toHaveLength(1);

  await fill();
  await main.getByRole('button', { name: 'Record this payment' }).click();
  await question.getByRole('button', { name: 'Record second payment' }).click();
  await expect(main).toContainText('EUR 208.00 is still open.');
  const [, refused, second] = posted.map(({ body }) => body);
  expect(refused['second_payment']).toBeUndefined();
  expect(second).toEqual({
    ...refused,
    command_id: second['command_id'],
    second_payment: true,
  });
  expect(second['command_id']).not.toBe(refused['command_id']);
});

test('fixture: Today opens overdue invoices and a partial payment keeps the rest open', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(page, baseURL, [
    'sales.invoice.read',
    'sales.payment.record',
  ]);
  const main = page.getByRole('main');
  const today = main.getByRole('region', { name: 'At a glance' });
  await today.getByRole('link', { name: /1\s*Overdue invoices/ }).click();
  await expect(page).toHaveURL(
    new RegExp(`/sales/invoices\\?${query}&view=overdue$`),
  );
  await expect(
    main.getByRole('button', { name: 'Remove filter: Show: Overdue' }),
  ).toBeVisible();
  const table = main.getByRole('table', { name: 'Invoices' });
  await expect(table.getByRole('row', { name: /INV-00000041/ })).toContainText(
    'Overdue',
  );
  await table.getByRole('link', { name: 'INV-00000041' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/sales/invoices/${overdue.id}\\?${query}$`),
  );
  await expect(main).toContainText(
    /Open balance\s*EUR\s238\.00\s*Overdue since Nov 15, 2026/,
  );
  await expect(
    main.getByRole('navigation', { name: 'Sales order navigation' }),
  ).toContainText('Invoice');

  await main.getByRole('button', { name: 'Record payment' }).click();
  await expect(main.getByLabel('Amount (EUR)')).toHaveValue('238.00');
  await main.getByLabel('Amount (EUR)').fill('238,01');
  await main.getByRole('button', { name: 'Record this payment' }).click();
  await expect(main).toContainText('Enter an amount above 0');
  // Corrected: the hint is gone, and the next one names what is still missing.
  await main.getByLabel('Amount (EUR)').fill('100,5');
  await expect(main).not.toContainText('Enter an amount above 0');
  await main.getByRole('button', { name: 'Record this payment' }).click();
  await expect(
    main.getByRole('button', { name: '1 field still missing' }),
  ).toBeVisible();
  expect(posted).toHaveLength(0);
  await main.getByLabel('Reference', { exact: true }).fill('Transfer 0001');
  await main.getByRole('button', { name: 'Record this payment' }).click();
  await expect(main).toContainText(
    'Payment recorded. EUR 137.50 is still open.',
  );
  expect(posted).toEqual([
    {
      path: `/v1/sales/invoices/${overdue.id}/payments`,
      body: {
        command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        amount: money('100.50'),
        payment_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        reference: 'Transfer 0001',
      },
    },
  ]);
  // Sales answers which invoices are paid; this one still has a rest.
  await visit(page, `/sales/invoices?${query}&view=paid`);
  await expect(main).toContainText('No loaded invoice matches');
  await visit(page, `/sales/invoices/${overdue.id}?${query}`);
  const paid = main.getByRole('table', { name: 'Payments' });
  await expect(paid.getByRole('row', { name: /Transfer 0001/ })).toContainText(
    'EUR 137.50',
  );
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
});

test('fixture: a wrong invoice is cancelled with a reason and can be billed again', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'sales.payment.record',
  ]);
  const main = page.getByRole('main');
  await visit(page, `/sales/invoices/${overdue.id}?${query}`);
  await main.getByRole('button', { name: 'Record payment' }).click();
  await main.getByLabel('Amount (EUR)').fill('0');
  await main.getByRole('button', { name: 'Record this payment' }).click();
  await expect(main).toContainText('Enter an amount above 0');
  await main.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Cancel invoice' }).click();
  // What was wrong with the payment is no matter of the cancellation.
  await expect(main).not.toContainText('Enter an amount above 0');
  await expect(
    main.getByRole('button', { name: 'Keep invoice' }),
  ).toBeVisible();
  await main.getByRole('button', { name: 'Cancel this invoice' }).click();
  await expect(
    main.getByRole('button', { name: '1 field still missing' }),
  ).toBeVisible();
  expect(posted).toHaveLength(0);
  await main.getByLabel('Reason', { exact: true }).fill('Wrong price');
  await main.getByRole('button', { name: 'Cancel this invoice' }).click();
  const own = main.getByRole('region', {
    name: 'Invoice cancellation CAN-00000001',
  });
  await expect(own).toContainText('Wrong price');
  await expect(own).toContainText('EUR 238.00');
  await expect(
    own.getByRole('link', { name: 'Go to the sales order' }),
  ).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Record payment' }),
  ).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'More actions' })).toHaveCount(
    0,
  );
  expect(posted).toEqual([
    {
      path: `/v1/sales/invoices/${overdue.id}/cancellation`,
      body: {
        command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        reason: 'Wrong price',
      },
    },
  ]);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
});

test('fixture: a payment on the wrong invoice is taken back with a reason and stays visible', async ({
  page,
  baseURL,
}) => {
  const { posted, payments, refusals } = await serve(page, baseURL, [
    'sales.invoice.read',
    'sales.payment.record',
  ]);
  const paymentId = '00000000-0000-4000-8000-000000000778';
  payments.get(overdue.id)?.push({
    payment: {
      command_id: paymentId,
      amount: money('38.00'),
      payment_date: '2026-12-17',
      reference: 'Transfer 0002',
    },
    recorded_by: '00000000-0000-4000-8000-000000000901',
    recorded_at: '2026-12-18T09:30:00Z',
    remaining: money('200.00'),
  });
  await visit(page, `/sales/invoices/${overdue.id}?${query}`);
  const main = page.getByRole('main');
  const row = main
    .getByRole('table', { name: 'Payments' })
    .getByRole('row', { name: /Transfer 0002/ });
  await row.getByRole('button', { name: 'Take back' }).click();
  const form = main.getByRole('form', { name: 'Take back payment' });
  await expect(form).toContainText('EUR 38.00 from Dec 17, 2026');
  const confirm = form.getByRole('button', { name: 'Take back this payment' });
  await confirm.click();
  await expect(
    form.getByRole('button', { name: '1 field still missing' }),
  ).toBeVisible();
  await form.getByLabel('Reason').fill('Wrong invoice');
  // Straight after recording Sales may still be busy with the payment.
  refusals.push(409);
  await confirm.click();
  await expect(main).toContainText('One moment, then try again.');
  await confirm.click();
  await expect(row).toContainText(
    /Taken back on .* by Synthetic Clerk: Wrong invoice/,
  );
  await expect(row.locator('s')).toHaveText(['Transfer 0002', /38\.00/]);
  await expect(row.getByRole('button', { name: 'Take back' })).toHaveCount(0);
  await expect(main).toContainText(/Open balance\s*EUR\s238\.00/);
  const [first, second] = posted;
  expect(first).toEqual({
    path: `/v1/sales/invoices/${overdue.id}/payments/${paymentId}/reversal`,
    body: {
      command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      reason: 'Wrong invoice',
    },
  });
  expect(second).toEqual(first);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
});

test('fixture: no invoice is issued while the company data for it is missing', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(
    page,
    baseURL,
    [
      'sales.order.read',
      'sales.invoice.read',
      'sales.invoice.issue',
      'master-data.company-profile.read',
    ],
    ['company_tax_id'],
  );
  await visit(page, `/sales/orders/${orderId}?${query}`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  const form = main.locator('#order-invoicing-form');
  await expect(form).toContainText('your tax number or VAT ID');
  await expect(form).toContainText('An administrator has to add this');
  await expect(
    form.getByRole('button', { name: 'Issue invoice' }),
  ).toBeDisabled();
  expect(posted).toEqual([]);
});

test('fixture: an invoice without VAT waits for the VAT ID of the customer', async ({
  page,
  baseURL,
}) => {
  await serve(
    page,
    baseURL,
    [
      'sales.order.read',
      'sales.invoice.read',
      'sales.invoice.issue',
      'master-data.company-profile.read',
      'master-data.partner.read',
    ],
    [],
    ['customer_vat_id'],
  );
  await visit(page, `/sales/orders/${orderId}?${query}`);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  const form = main.locator('#order-invoicing-form');
  await expect(form.getByText('the VAT ID of the customer')).toHaveCount(1);
  await expect(form).toContainText('or charge VAT');
  await expect(form).not.toContainText('An administrator has to add this');
  await expect(form.getByRole('link', { name: 'Open customer' })).toBeVisible();
  await expect(
    form.getByRole('button', { name: 'Issue invoice' }),
  ).toBeDisabled();
});

test('fixture: a shipped order issues an invoice for a chosen delivery note', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'master-data.company-profile.read',
  ]);
  const main = page.getByRole('main');
  await visit(page, `/sales/orders/${orderId}?${query}`);
  await expect(
    main.getByRole('navigation', { name: 'Sales order navigation' }),
  ).toContainText('Invoice');
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  const form = main.locator('#order-invoicing-form');
  // The prices are net; the person still sees what the customer pays.
  const total = form.locator('#order-invoicing-total');
  await expect(total).toContainText(
    /The customer pays, incl\. VAT\s*EUR\s833\.00/,
  );
  // Without a choice Sales bills every note not billed yet; a partial
  // invoice chooses its notes.
  await form.getByRole('button', { name: 'Bill only some of them' }).click();
  await form.getByRole('checkbox', { name: /DN-00000042/ }).click();
  await expect(total).toContainText(/EUR\s595\.00/);
  await form.getByRole('button', { name: 'Change VAT' }).click();
  await form.getByLabel(/Sensor kit/).selectOption('7');
  await expect(total).toContainText(/EUR\s535\.00/);
  const days = form.getByLabel('Payment terms in days');
  await days.fill('400');
  await expect(total).toBeEmpty();
  await expect(days).toHaveAccessibleDescription(
    'Enter payment terms from 0 to 365 days.',
  );
  await form.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(days).toBeFocused();
  await days.fill('');
  await expect(total).toContainText(/EUR\s535\.00/);
  await form.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page).toHaveURL(/\/sales\/invoices\/[0-9a-f-]{36}\?/);
  await expect(main).toContainText('Final invoice');
  await expect(main).toContainText('VAT 7% on EUR 500.00');
  expect(posted).toEqual([
    {
      path: `/v1/sales/orders/${orderId}/invoices`,
      body: {
        command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        expected_revision: 2,
        expected_total: { amount: '535.00', currency: 'EUR' },
        shipment_ids: [shipments[1][0]],
        vat_rates: [{ line_id: lines[1][0], percent: '7' }],
      },
    },
  ]);
});

test('fixture: a delivered order asks for its invoice, not for a delivery date', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'master-data.company-profile.read',
    'procurement.purchase-order.read',
    'inventory.reservation.read',
    'master-data.article.read',
    'master-data.partner.read',
  ]);
  await visit(page, `/sales/orders/${orderId}?${query}`);
  const tasks = page.getByRole('navigation', { name: 'Tasks' });
  await expect(tasks.locator('[aria-current="step"]')).toContainText('Invoice');
  await expect(tasks).not.toContainText('Delivery date');
});

test('fixture: a service done is invoiced without a delivery note', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'master-data.company-profile.read',
  ]);
  const [service, open] = ['313', '314'].map(
    (id) => `00000000-0000-4000-8000-000000000${id}`,
  );
  const flat = { value: '1', unit: 'LS' };
  const serviceLine = {
    sku: 'SRV-1',
    name: 'Commissioning',
    quantity: flat,
    unit_price: { ...money('450.00'), per: flat },
    net: money('450.00'),
    text: 'With **training**',
  };
  await page.route('**/v1/sales/order-directory**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            order_number: 'SO-00000111',
            order: {
              ...order,
              lines: [service, open].map((id) => ({ ...serviceLine, id })),
              fulfillment: {
                status: 'not_shipped',
                lines: [],
                shipments: [],
                services: [
                  {
                    line_id: service,
                    ordered: flat,
                    status: 'done',
                    done_at: '2026-12-18T08:00:00Z',
                    done_by: customer.id,
                  },
                  { line_id: open, ordered: flat, status: 'open' },
                ],
              },
            },
          },
        ],
        next_after: null,
      },
    }),
  );
  const issued = {
    ...invoice(customer.id, 'INV-00000043', 0, '19'),
    delivery_notes: [],
    lines: [
      {
        ...serviceLine,
        line_id: service,
        discount_percent: null,
        order_discount: money('0.00'),
        vat_percent: '19',
        performed_at: '2026-12-18T08:00:00Z',
      },
    ],
  };
  await page.route(`**/v1/sales/orders/${orderId}/invoices`, (route) => {
    posted.push({
      path: new URL(route.request().url()).pathname,
      body: route.request().postDataJSON(),
    });
    return route.fulfill({
      status: 201,
      json: { ...issued, id: posted[0].body['command_id'] },
    });
  });
  await page.route('**/v1/sales/invoices/*', (route) =>
    route.fulfill({ json: { ...issued, id: posted[0]?.body['command_id'] } }),
  );
  const main = page.getByRole('main');
  await visit(page, `/sales/orders/${orderId}?${query}`);
  await expect(
    main
      .getByRole('navigation', { name: 'Tasks' })
      .getByRole('link', { name: 'Invoice' }),
  ).toBeVisible();
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  await main.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page).toHaveURL(/\/sales\/invoices\/[0-9a-f-]{36}\?/);
  expect(posted).toEqual([
    {
      path: `/v1/sales/orders/${orderId}/invoices`,
      body: {
        command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        expected_revision: 2,
        expected_total: { amount: '833.00', currency: 'EUR' },
      },
    },
  ]);
  const row = main.getByRole('row', { name: /Commissioning/ });
  await expect(row).toContainText('done on Dec 18, 2026');
  await expect(row).toContainText('With training');
  await expect(row).toContainText(/1\sflat rate/);
  await expect(main).not.toContainText('Delivery notes');
});

test('fixture: the invoice step is done once nothing is left to deliver', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'master-data.company-profile.read',
  ]);
  let status = 'partly_shipped';
  await page.route('**/v1/sales/order-directory**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            order_number: 'SO-00000111',
            order: {
              ...order,
              billed_shipment_ids: shipments.map(([id]) => id),
              fulfillment: { ...order.fulfillment, status },
            },
          },
        ],
        next_after: null,
      },
    }),
  );
  const main = page.getByRole('main');
  const step = main
    .getByRole('navigation', { name: 'Sales order navigation' })
    .getByRole('listitem')
    .filter({ hasText: 'Invoice' });
  await visit(page, `/sales/orders/${orderId}?${query}`);
  await expect(main.getByText('Partly delivered')).toBeVisible();
  await expect(step).toHaveText('Invoice');
  status = 'shipped';
  await visit(page, `/sales/invoices?${query}`);
  await expect(step).toHaveCount(0);
  await visit(page, `/sales/orders/${orderId}?${query}`);
  await expect(step).toContainText('recorded as done');
});

test('fixture: an invoice bills every unbilled delivery note without a choice', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'master-data.company-profile.read',
  ]);
  const main = page.getByRole('main');
  await visit(page, `/sales/orders/${orderId}?${query}`);
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  const form = main.locator('#order-invoicing-form');
  await expect(form.getByRole('checkbox')).toHaveCount(0);
  await expect(
    form.getByRole('textbox', { name: 'Payment terms in days' }),
  ).toHaveAccessibleDescription(/30 days/);
  await form.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page).toHaveURL(/\/sales\/invoices\/[0-9a-f-]{36}\?/);
  expect(posted).toEqual([
    {
      path: `/v1/sales/orders/${orderId}/invoices`,
      body: {
        command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        expected_revision: 2,
        expected_total: { amount: '833.00', currency: 'EUR' },
      },
    },
  ]);
});

test('fixture: the invoice mail carries the e-invoice XML unless it is switched off', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(page, baseURL, [
    'sales.invoice.read',
    'master-data.partner.read',
    'documents.mail.read',
    'documents.mail.send',
  ]);
  // Documents prints the PDF and the XML from Sales (documents-v1 1.10).
  const address = {
    street: 'Werkstraße 12',
    postal_code: '70173',
    city: 'Stuttgart',
    country: 'DE',
  };
  await page.route(`**/v1/partners/${customer.id}`, (route) =>
    route.fulfill({
      json: {
        ...customer,
        ...scope,
        schema_version: 1,
        roles: ['customer'],
        profile: {
          contact: 'Mara Lind <mara.lind@atlas.example>',
          currency: 'EUR',
          language: 'de',
          payment_days: 14,
          address,
          delivery_address: address,
        },
      },
    }),
  );
  const creditId = '00000000-0000-4000-8000-000000000607';
  await page.route(`**/v1/sales/invoices/${overdue.id}/payments`, (route) =>
    route.fulfill({
      json: {
        item: {
          invoice_id: overdue.id,
          invoice_number: overdue.invoice_number,
          customer: customer.name,
          due_date: overdue.due_date,
          total: overdue.total,
          remaining: overdue.total,
          status: 'overdue',
          credits: [
            {
              id: creditId,
              credit_number: 'CAN-00000007',
              issued_at: '2026-12-10T09:00:00Z',
              reason: 'One module damaged',
              total: { amount: '1.00', currency: 'EUR' },
            },
          ],
        },
        payments: [],
      },
    }),
  );
  const xmlFiles = `**/v1/sales/invoices/${overdue.id}/{xml,credits/${creditId}/xml}`;
  await page.route(xmlFiles, (route) =>
    route.fulfill({
      contentType: 'application/xml',
      body: '<?xml version="1.0"?><rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"/>',
    }),
  );
  await page.route('**/v1/documents/mail?*', (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.route('**/v1/documents/mail/outbound', (route) => {
    const body = route.request().postDataJSON();
    posted.push({ path: '/v1/documents/mail/outbound', body });
    return route.fulfill({
      status: 201,
      json: {
        id: '00000000-0000-4000-8000-000000000701',
        direction: 'outbound',
        state: 'sent',
        message_id: '<synthetic@example>',
        from: 'invoices@example.com',
        to: body.to,
        subject: body.subject,
        attachments: [],
        about: body.about,
        command_id: body.command_id,
        size_bytes: 2048,
        attempts: 1,
        error: null,
        created_at: '2026-12-18T09:00:00Z',
        sent_at: '2026-12-18T09:00:00Z',
      },
    });
  });
  const main = page.getByRole('main');
  await visit(page, `/sales/invoices/${overdue.id}?${query}`);
  const record = { kind: 'sales-invoice', id: overdue.id };
  const dialog = page.getByRole('dialog', {
    name: 'Send invoice INV-00000041',
  });
  const xml = dialog.getByRole('checkbox', {
    name: 'Attach the e-invoice (XML)',
  });

  const send = main.getByRole('button', { name: 'Send to customer' }).first();
  await send.click();
  await expect(xml).toBeChecked();
  await expect(dialog).toContainText('INV-00000041.xml');
  await dialog.getByRole('button', { name: 'Send mail' }).click();
  await expect(dialog).toHaveCount(0);

  await send.click();
  await xml.click();
  await expect(xml).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Send mail' }).click();
  await expect(dialog).toHaveCount(0);

  // A credit note over a part goes out the same way.
  const credits = main.getByRole('region', { name: 'Credit notes' });
  await credits.getByRole('button', { name: 'Send to customer' }).click();
  const corrected = page.getByRole('dialog', {
    name: 'Send credit note CAN-00000007',
  });
  await expect(corrected).toContainText('CAN-00000007.xml');
  await expect(corrected.getByLabel('Subject')).toHaveValue(
    'Rechnungskorrektur CAN-00000007',
  );
  await corrected.getByRole('button', { name: 'Send mail' }).click();
  await expect(corrected).toHaveCount(0);

  const mails = posted.filter(
    ({ path }) => path === '/v1/documents/mail/outbound',
  );
  const credit = { ...record, credit_id: creditId };
  expect(mails.map(({ body }) => body['attachments'])).toEqual([
    [record, { ...record, print: 'xml' }],
    [record],
    [
      { ...credit, print: 'credit' },
      { ...credit, print: 'credit-xml' },
    ],
  ]);
});

test('fixture: the export icon saves what the list shows, or says why not', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, ['sales.invoice.read']);
  const asked: URL[] = [];
  await page.route('**/v1/sales/invoices/export?*', (route) => {
    asked.push(new URL(route.request().url()));
    return asked.length === 1
      ? route.fulfill({
          contentType: 'text/csv',
          headers: {
            'Content-Disposition':
              'attachment; filename="Invoices-2026-12-22.csv"',
            'Nabs-Rows': '1200',
          },
          body: 'x',
        })
      : route.fulfill({
          status: 422,
          contentType: 'application/problem+json',
          json: {
            type: 'urn:nabs:problem:export-too-large',
            title: 'Too many rows',
            status: 422,
          },
        });
  });
  await visit(page, `/sales/invoices?${query}&view=overdue`);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'INV-00000041' })).toBeVisible();
  const icon = page.getByRole('button', { name: 'Export', exact: true });
  await icon.click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'CSV' }).click();
  expect((await download).suggestedFilename()).toBe('Invoices-2026-12-22.csv');
  await expect(page.getByText('Exported 1,200 rows.')).toBeVisible();
  expect(Object.fromEntries(asked[0].searchParams)).toMatchObject({
    overdue: 'true',
    format: 'csv',
    language: 'en',
    columns: expect.stringContaining('number,'),
  });
  await icon.click();
  await page.getByRole('menuitem', { name: 'Excel (XLSX)' }).click();
  await expect(
    page.getByText('An export holds at most 10,000 rows.'),
  ).toBeVisible();
  // A page without a table has nothing to export.
  await visit(page, `/sales/invoices/${overdue.id}?${query}`);
  await expect(main).toContainText('INV-00000041');
  await expect(icon).toHaveCount(0);
});

test('fixture: prices incl. VAT show on the order, before issuing and on the invoice', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'master-data.company-profile.read',
  ]);
  const [line] = order.lines;
  const book = {
    sku: 'BOOK-1',
    name: 'Synthetic novel',
    quantity: ea('1'),
    unit_price: { ...money('14.9'), per: ea('1') },
  };
  const totals = {
    prices_include_vat: true,
    taxes: [{ percent: '7', taxable: money('13.93'), amount: money('0.97') }],
    net: money('13.93'),
    vat: money('0.97'),
    total: money('14.90'),
  };
  const [shipment] = order.fulfillment.shipments;
  await page.route('**/v1/sales/order-directory**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            order_number: 'SO-00000111',
            order: {
              ...order,
              prices_include_vat: true,
              lines: [
                { ...book, id: line.id, net: money('14.90'), vat_percent: '7' },
              ],
              subtotal: money('14.90'),
              total: money('14.90'),
              net_total: money('13.93'),
              fulfillment: {
                status: 'shipped',
                lines: [
                  {
                    line_id: line.id,
                    ordered: ea('1'),
                    shipped: ea('1'),
                    open: ea('0'),
                  },
                ],
                shipments: [
                  {
                    ...shipment,
                    lines: [
                      {
                        line_id: line.id,
                        sku: book.sku,
                        product_revision: 'A',
                        quantity: ea('1'),
                        shipped_total: ea('1'),
                      },
                    ],
                  },
                ],
              },
            },
          },
        ],
        next_after: null,
      },
    }),
  );
  let refused = true;
  let incomplete: string[] = [];
  await page.route(`**/v1/sales/orders/${orderId}/invoices:preview`, (route) =>
    refused
      ? route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          json: {
            type: 'https://notbs.org/problems/sales-invoice-not-issuable',
            title: 'Invoice not issuable',
            status: 409,
          },
        })
      : route.fulfill({
          json: { ...totals, e_invoice_missing: incomplete },
        }),
  );
  await page.route('**/v1/sales/invoices/*', (route) =>
    route.fulfill({
      json: {
        ...overdue,
        ...totals,
        lines: [
          {
            ...book,
            line_id: line.id,
            unit_price: { ...money('15.90'), per: ea('1') },
            discount_percent: null,
            order_discount: money('1.00'),
            net: money('13.93'),
            gross: money('14.90'),
            vat_percent: '7',
          },
        ],
      },
    }),
  );
  const main = page.getByRole('main');
  await visit(page, `/sales/orders/${orderId}?${query}`);
  await expect(main).toContainText(/Price per unit incl\. VAT\s*EUR\s14\.90/);
  await expect(main).toContainText(/Order total incl\. VAT\s*EUR\s14\.90/);
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  const total = main.locator('#order-invoicing-total');
  await expect(total).toContainText('The order is not confirmed');
  refused = false;
  await main.getByLabel('Payment terms in days').fill('14');
  await expect(total).toHaveText(
    /^\s*The customer pays, incl\. VAT\s*EUR\s14\.90\s*Included VAT 7% on net EUR\s13\.93\s*EUR\s0\.97\s*$/,
  );

  // Named while it can still be completed, not after the invoice is final.
  incomplete = ['company_vat_id'];
  await main.getByLabel('Payment terms in days').fill('10');
  await expect(total).toContainText('your VAT ID');

  await visit(page, `/sales/invoices/${overdue.id}?${query}`);
  const row = main.getByRole('row', { name: /Synthetic novel/ });
  // The line amount is what is left after the order discount.
  await expect(row).toContainText(
    /EUR\s15\.90.*7%.*EUR\s14\.90\s*Order discount deducted\s*EUR\s1\.00/,
  );
  await expect(
    main.getByRole('columnheader', { name: 'Amount incl. VAT' }),
  ).toBeVisible();
  await expect(main).toContainText(
    /Total incl\. VAT\s*EUR\s14\.90\s*Included VAT 7% on net EUR\s13\.93\s*EUR\s0\.97\s*Net amount\s*EUR\s13\.93/,
  );
});

test('fixture: an invoice number opens the invoice from the search', async ({
  page,
  baseURL,
}) => {
  const { unexpected } = await serve(page, baseURL, ['sales.invoice.read']);
  await (await openWorkspaceSearch(page)).fill('inv-41');
  const hit = workspaceSearchDialog(page)
    .getByRole('group', { name: 'Invoices' })
    .getByRole('option');
  await expect(hit).toContainText('INV-00000041');
  await expect(hit).toContainText(customer.name);
  await hit.click();
  await expect(page).toHaveURL(new RegExp(`/sales/invoices/${overdue.id}`));
  await expect(
    page.getByRole('heading', { name: /INV-00000041/ }),
  ).toBeVisible();
  expect(unexpected).toEqual([]);
});

test('fixture: an invoice number answered late does not leave the next page', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, ['sales.invoice.read']);
  await visit(page, `/sales/invoices?${query}`);
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  let answered = false;
  await page.route('**/v1/sales/invoices/by-number/*', async (route) => {
    await held;
    await route.fallback();
    answered = true;
  });
  const asked = page.waitForRequest('**/v1/sales/invoices/by-number/*');
  await searchThisPage(page, 'INV-00000041');
  await asked;
  await visit(page, `/?${query}`);
  await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
  answer();
  await expect.poll(() => answered).toBe(true);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(`/?${query}`);
});
