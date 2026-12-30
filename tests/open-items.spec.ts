import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Open items and the export for the tax advisor (core#805). Synthetic
// data only; Sales and Procurement report every figure, nothing is booked.
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const receivable = (
  n: number,
  number: string,
  partner: string,
  due: string,
  days: number,
  open: string,
) => ({
  invoice_id: uuid(n),
  direction: 'receivable',
  document_number: number,
  partner_name: partner,
  invoice_date: '2026-10-01',
  due_date: due,
  overdue_days: days,
  total: eur(open),
  open_amount: eur(open),
  status: days ? 'overdue' : 'open',
  order_id: uuid(n + 100),
  order_number: `SO-${String(n).padStart(8, '0')}`,
});
const receivables = {
  as_of: '2026-12-18',
  items: [
    receivable(
      1,
      'INV-00000011',
      'Beta Werkzeugbau GmbH',
      '2026-10-10',
      69,
      '300.00',
    ),
    receivable(
      2,
      'INV-00000012',
      'Alpha Antriebe GmbH',
      '2026-11-08',
      40,
      '900.00',
    ),
    receivable(
      3,
      'INV-00000013',
      'Alpha Antriebe GmbH',
      '2026-12-18',
      0,
      '450.50',
    ),
  ],
  totals: [
    {
      currency: 'EUR',
      count: 3,
      open: eur('1650.50'),
      overdue_count: 2,
      overdue: eur('1200.00'),
    },
  ],
  truncated: false,
};
const payables = {
  as_of: '2026-12-18',
  items: [
    {
      invoice_id: uuid(21),
      direction: 'payable',
      document_number: 'LF-2026-77',
      partner_name: 'Gamma Zulieferer GmbH',
      invoice_date: '2026-12-01',
      due_date: null,
      overdue_days: 0,
      total: eur('-50.00'),
      open_amount: eur('-50.00'),
      status: 'open',
      credit_note: true,
    },
    {
      invoice_id: uuid(22),
      direction: 'payable',
      document_number: 'LF-2026-81',
      partner_name: 'Gamma Zulieferer GmbH',
      invoice_date: '2026-12-08',
      due_date: '2027-01-07',
      overdue_days: 0,
      total: eur('100.00'),
      open_amount: eur('100.00'),
      status: 'open',
      credit_note: false,
      cash_discount_until: '2026-12-22',
    },
    {
      invoice_id: uuid(23),
      direction: 'payable',
      document_number: 'LF-2026-80',
      partner_name: 'Gamma Zulieferer GmbH',
      invoice_date: '2026-12-08',
      due_date: '2027-01-07',
      overdue_days: 0,
      total: eur('100.00'),
      open_amount: eur('100.00'),
      status: 'open',
      credit_note: false,
      cash_discount_until: '2026-12-15',
    },
  ],
  totals: [
    {
      currency: 'EUR',
      count: 3,
      open: eur('150.00'),
      overdue_count: 0,
      overdue: eur('0.00'),
    },
  ],
  truncated: false,
};
const run = (
  id: string,
  from: string,
  to: string,
  created: string,
  count: number,
  extra = {},
) => ({
  id,
  from,
  to,
  created_at: created,
  created_by: uuid(901),
  created_by_name: 'Jonas Weber',
  settings: { advisor_number: '1234567', client_number: '10001' },
  earlier_exports: [],
  documents: [],
  invoice_count: count,
  ...extra,
});
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

async function serve(
  page: Page,
  baseURL: string | undefined,
  grants: string[],
) {
  const sales = [
    run(uuid(31), '2026-11-01', '2026-11-30', '2026-12-03T09:40:00Z', 4),
  ];
  const procurement = [
    run(uuid(32), '2026-10-01', '2026-10-31', '2026-11-04T08:00:00Z', 2, {
      undecided: 1,
      not_in_eur: [],
    }),
  ];
  const posted: { path: string; body: Record<string, unknown> }[] = [];
  const downloads: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    grants,
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      if (method === 'GET' && path === '/v1/sales/invoices/open-items')
        return route.fulfill({ json: receivables });
      if (
        method === 'GET' &&
        path === '/v1/procurement/supplier-invoices/open-items'
      )
        return route.fulfill({ json: payables });
      if (method === 'GET' && path.endsWith('-exports/preview'))
        return route.fulfill({
          json: path.startsWith('/v1/sales')
            ? {
                document_count: 5,
                account_cases: [
                  { key: '19', document_numbers: ['INV-1', 'INV-2'] },
                  {
                    key: 'export',
                    document_numbers: ['INV-3', 'INV-4', 'INV-5', 'INV-6'],
                  },
                  { key: 'discount_19', document_numbers: ['INV-1'] },
                  {
                    key: 'progress_reverse_charge',
                    document_numbers: ['INV-6'],
                  },
                ],
              }
            : { document_count: 0, account_cases: [] },
        });
      if (method === 'GET' && path === '/v1/sales/invoice-exports')
        return route.fulfill({ json: { items: sales } });
      if (
        method === 'GET' &&
        path === '/v1/procurement/supplier-invoice-exports'
      )
        return route.fulfill({ json: { items: procurement } });
      if (method === 'GET' && /\/(archive|booking-batch)$/.test(path)) {
        downloads.push(path);
        const zip = path.endsWith('archive');
        return route.fulfill({
          contentType: zip ? 'application/zip' : 'text/csv',
          headers: {
            'Content-Disposition': `attachment; filename="export.${zip ? 'zip' : 'csv'}"`,
          },
          body: zip ? 'PK\u0005\u0006' : '"EXTF";700\r\n',
        });
      }
      if (method === 'POST' && path === '/v1/sales/invoice-exports') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        posted.push({ path, body });
        if (!body['overlap'])
          return route.fulfill({
            status: 409,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 409, detail: 'exported before' }),
          });
        const created = run(
          body['command_id'] as string,
          body['from'] as string,
          body['to'] as string,
          '2026-12-18T10:00:00Z',
          5,
          { overlap: body['overlap'], settings: body['settings'] },
        );
        sales.unshift(created);
        return route.fulfill({ status: 201, json: created });
      }
      return undefined;
    },
  );
  return { posted, downloads, unexpected };
}

test('fixture: open items show totals and aging, filter by bucket and partner, and open the invoice', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, [
    'sales.invoice.read',
    'procurement.supplier-invoice.read',
  ]);
  await visit(page, `/finance/open-items?${query}`);
  const main = page.getByRole('main');
  const sides = main.getByRole('group', { name: 'Receivables or payables' });
  await expect(
    sides.getByRole('button', { name: 'Receivables' }),
  ).toHaveAttribute('aria-pressed', 'true');
  const summary = main.getByRole('group', { name: 'Summary' });
  const open = summary.getByRole('button', { name: /^Open/ });
  await expect(open).toContainText('EUR 1,650.50');
  await expect(open).toContainText('3 invoices');
  await expect(summary.getByRole('button', { name: /^Overdue/ })).toContainText(
    'EUR 1,200.00',
  );
  // Due today is its own figure, neither overdue nor due later.
  await expect(
    summary.getByRole('button', { name: /^Due today/ }),
  ).toContainText('1 invoice');
  // No export permission: no way to the export.
  await expect(
    main.getByRole('link', { name: 'Export for the tax advisor' }),
  ).toHaveCount(0);

  const table = main.getByRole('table', { name: 'Receivables' });
  await expect(table.getByRole('row')).toHaveCount(4);
  await summary.getByRole('button', { name: /^31–60 days/ }).click();
  await expect(page).toHaveURL(/due=days60/);
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('row', { name: /INV-00000012/ })).toContainText(
    '40 days',
  );
  await main
    .getByRole('button', { name: 'Remove filter: Due: 31–60 days' })
    .click();
  await main
    .getByRole('combobox', { name: 'Customer' })
    .selectOption('Alpha Antriebe GmbH');
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByRole('row', { name: /INV-00000013/ })).toContainText(
    'Due today',
  );
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  await table.getByRole('link', { name: 'INV-00000012' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/sales/invoices/${uuid(2)}\\?${query}$`),
  );

  await visit(page, `/finance/open-items?${query}&side=payable`);
  const payable = main.getByRole('table', { name: 'Payables' });
  await expect(payable.getByRole('row', { name: /LF-2026-77/ })).toContainText(
    'Credit note',
  );
  await expect(payable.getByRole('row', { name: /LF-2026-77/ })).toContainText(
    'No due date',
  );
  await expect(payable.getByRole('row', { name: /LF-2026-77/ })).toContainText(
    'EUR -50.00',
  );
  // A discount shows while it can still be taken.
  await expect(payable.getByRole('row', { name: /LF-2026-81/ })).toContainText(
    'Cash discount until Dec 22, 2026',
  );
  await expect(
    payable.getByRole('row', { name: /LF-2026-80/ }),
  ).not.toContainText('Cash discount');
});

test('fixture: only the readable side shows, and the export needs its permission', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, ['procurement.supplier-invoice.read']);
  await visit(page, `/finance/open-items?${query}`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Payables' })).toBeVisible();
  await expect(
    main.getByRole('group', { name: 'Receivables or payables' }),
  ).toHaveCount(0);
  await visit(page, `/finance/tax-advisor-export?${query}`);
  await expect(main).toContainText(
    'Your role does not include the export for the tax advisor in this organization.',
  );
  await expect(
    main.getByRole('button', { name: 'Create new export' }),
  ).toHaveCount(0);
});

test('fixture: the export lists past runs, asks about an exported period and offers the files', async ({
  page,
  baseURL,
}) => {
  const { posted, downloads } = await serve(page, baseURL, [
    'sales.invoice.read',
    'sales.invoice.export',
    'procurement.supplier-invoice.read',
    'procurement.supplier-invoice.export',
  ]);
  await visit(page, `/finance/open-items?${query}`);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Export for the tax advisor' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/finance/tax-advisor-export\\?${query}$`),
  );
  const runs = main.getByRole('table', { name: 'Past exports' });
  await expect(runs.getByRole('row')).toHaveCount(3);
  await expect(
    runs.getByRole('row', { name: /Supplier invoices/ }),
  ).toContainText('1 not approved yet, not included');
  await runs
    .getByRole('button', {
      name: 'Download booking batch as CSV: Customer invoices, Nov 1, 2026 – Nov 30, 2026',
    })
    .click();
  await expect
    .poll(() => downloads)
    .toEqual([`/v1/sales/invoice-exports/${uuid(31)}/booking-batch`]);

  await main.getByRole('button', { name: 'Create new export' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create new export' });
  await dialog.getByRole('checkbox', { name: /Supplier invoices/ }).click();
  await dialog.getByLabel('From', { exact: true }).fill('2026-11-01');
  await dialog.getByLabel('To', { exact: true }).fill('2026-11-30');
  await expect(dialog.getByRole('combobox', { name: 'Period' })).toHaveValue(
    'custom',
  );
  const next = dialog.getByRole('button', { name: 'Next' });
  await dialog.getByLabel('From', { exact: true }).fill('2026-12-01');
  await next.click();
  await expect(dialog).toContainText('start before it ends');
  await expect(dialog.getByLabel('From', { exact: true })).toBeFocused();
  await dialog.getByLabel('From', { exact: true }).fill('2026-11-01');
  await next.click();
  const advisor = dialog.getByLabel('Advisor number');
  await expect(advisor).toHaveValue('1234567');
  await advisor.fill('12');
  await next.click();
  await expect(dialog).toContainText('The advisor number has 4 to 7 digits.');
  await expect(advisor).toBeFocused();
  await advisor.fill('1234567');
  // The period says which invoices still lack an account; none is proposed.
  const gap = dialog.getByTestId('tax-export-gap');
  await expect(gap).toHaveText(
    'Without an account: INV-1, INV-2, INV-3 and 3 more',
  );
  await dialog.getByRole('button', { name: 'Accounts (optional)' }).click();
  await expect(dialog.getByLabel('Revenue 19% VAT')).toHaveValue('');
  await expect(dialog.getByLabel('Cash discount 19% VAT')).toBeVisible();
  await expect(
    dialog.getByLabel('Progress invoices Customer owes the VAT'),
  ).toBeVisible();
  await dialog.getByLabel('Cash discount 19% VAT').fill('87360');
  await dialog.getByLabel('Revenue 19% VAT').fill('84000');
  await expect(gap).toHaveText(
    'Without an account: INV-3, INV-4, INV-5 and 1 more',
  );
  await dialog.getByLabel('Customer account').fill('100000');
  await expect(dialog).toContainText(
    'Customer invoices: exported before (Nov 1, 2026 – Nov 30, 2026 on Dec 3, 2026 by Jonas Weber).',
  );
  const again = dialog.getByRole('radio', {
    name: 'Export all invoices of the period again',
  });
  await again.press('Space');
  await expect(again).toBeChecked();
  expect(
    (await new AxeBuilder({ page }).include('[role="dialog"]').analyze())
      .violations,
  ).toEqual([]);
  // A second Enter reads the check, it does not create the export.
  await next.press('Enter');
  await expect(dialog.getByRole('tabpanel')).toBeFocused();
  await page.keyboard.press('Enter');
  expect(posted).toEqual([]);
  await expect(dialog).toContainText('Nov 1, 2026 – Nov 30, 2026');
  await expect(dialog).toContainText('Export all invoices of the period again');
  await dialog.getByRole('button', { name: 'Create export' }).click();
  await expect(dialog).toContainText(
    'Customer invoices: export created with 5 invoices.',
  );
  expect(posted).toEqual([
    {
      path: '/v1/sales/invoice-exports',
      body: {
        command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        from: '2026-11-01',
        to: '2026-11-30',
        settings: {
          advisor_number: '1234567',
          client_number: '10001',
          account_length: 5,
          accounts: { '19': '84000', discount_19: '87360' },
          partner_account: '100000',
        },
        overlap: 'repeat',
      },
    },
  ]);
  await dialog
    .getByRole('button', { name: /^Download package with booking batch/ })
    .click();
  await expect.poll(() => downloads.length).toBe(2);
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(runs.getByRole('row')).toHaveCount(4);
  await expect(runs.getByRole('row').nth(1)).toContainText('Exported again');
});
