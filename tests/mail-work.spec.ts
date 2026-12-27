import { expect, test, type Page, type Route } from '@playwright/test';
import { createMailScenario, mailPermission } from '../scripts/mock/mail.mjs';
import {
  prepareAnswer,
  prepareFromMail,
  prepareQuestion,
} from '../scripts/mock/mail-prepare.mjs';
import {
  createSupplierInvoiceScenario,
  supplierInvoicePermission,
  supplierInvoicePermissions,
} from '../scripts/mock/supplier-invoices.mjs';
import { openFixtureWorkspace, scope } from './support/fixture';

// Mail as work in the process steps (core#820): the "new by mail" block
// of a list, the conversation at a record, Today and the inbox filter.
// Runs on the stock mock scenarios. Synthetic data only.
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

async function openMailWorkspace(page: Page, baseURL: string | undefined) {
  const today = new Date().toISOString().slice(0, 10);
  const mail = createMailScenario(today);
  const invoices = createSupplierInvoiceScenario(
    today,
    { id: id(11), code: 'VECTOR', name: 'VectorDrive Components GmbH' },
    { name: 'End plate', sku: 'NM-ENDPLATE' },
    { actor_id: id(901), display_name: 'Sam Example' },
  );
  const writes: { method: string; path: string; body: unknown }[] = [];
  const respond = (route: Route, url: URL) => {
    const request = route.request();
    const method = request.method();
    const path = url.pathname;
    const body = method === 'GET' ? undefined : request.postDataJSON();
    if (mailPermission(method, path)) {
      if (method !== 'GET') writes.push({ method, path, body });
      const result = mail(method, path, url.searchParams, body);
      if (result.file)
        return route.fulfill({
          contentType: result.file.type,
          body: result.file.body,
        });
      return route.fulfill({ status: result.status, json: result.json });
    }
    // The partner's stored contact is not part of this walkthrough.
    if (method === 'GET' && path.startsWith('/v1/partners/'))
      return route.fulfill({ status: 404 });
    if (method === 'POST' && path === '/v1/partners:search') {
      const { role, query } = body as { role: string; query: string };
      const partners = [
        {
          id: id(11),
          code: 'VECTOR',
          name: 'VectorDrive Components GmbH',
          roles: ['supplier'],
        },
        {
          id: id(10),
          code: 'ATLAS',
          name: 'Atlas Handling Technologies GmbH',
          roles: ['customer'],
        },
      ];
      const matches = partners.filter(
        (partner) =>
          partner.roles.includes(role) &&
          (partner.name.toLowerCase().includes(query.toLowerCase()) ||
            (partner.code === 'VECTOR' &&
              query === 'rechnung@vectordrive.example')),
      );
      // The first name answers late, after the person typed another one.
      return new Promise<void>((resolve) =>
        setTimeout(resolve, query === 'Vector' ? 700 : 0),
      ).then(() => route.fulfill({ json: { truncated: false, matches } }));
    }
    if (path === '/v1/sales/invoices')
      return route.fulfill({ json: { items: [], next_after: null } });
    if (supplierInvoicePermission(method, path)) {
      const result = invoices.handle(method, path, url.searchParams, body);
      return route.fulfill({ status: result.status, json: result.json });
    }
    return undefined;
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'documents.mail.read',
      'documents.mail.process',
      'documents.mail.send',
      'master-data.partner.read',
      ...supplierInvoicePermissions,
      'sales.invoice.read',
    ],
    respond,
  );
  return { unexpected, writes };
}

test('fixture: invoice mail is worked on in its step and answered in the thread', async ({
  page,
  baseURL,
}) => {
  const { unexpected, writes } = await openMailWorkspace(page, baseURL);
  const main = page.getByRole('main');

  // Today names the new mail per role, the high priority one highlighted.
  await expect(main).toContainText(/New mails? for purchasing/);
  await expect(main).toContainText('1 high priority');

  await visit(page, `/purchasing/supplier-invoices?${query}`);
  const block = main.getByRole('region', { name: /New by mail/ }).first();
  const reminder = block.getByRole('row', {
    name: /Zahlungserinnerung Rechnung KI-2026-0417/,
  });
  await expect(reminder).toContainText('High');
  await expect(reminder).toContainText('not assigned');
  await reminder.getByRole('button', { name: /^Done/ }).click();
  await expect(block).toContainText('Marked as done.');
  await expect(reminder).toHaveCount(0);

  // The conversation at the supplier invoice: delete is refused because a
  // record was created from this mail; it can only be marked done.
  await visit(page, `/purchasing/supplier-invoices/${id(9102)}?${query}`);
  const section = main.getByRole('region', { name: 'Mail' });
  await expect(section).toContainText('from its e-invoice');
  await expect(section).toContainText('please find attached our invoice');
  await section.getByRole('button', { name: /more/i }).first().click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const removal = page.getByRole('dialog', { name: 'Delete mail?' });
  await expect(removal).toContainText('moved to the trash folder');
  await expect(removal).toContainText('can only be marked as done');
  await removal.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(section).toContainText('Marked as done.');

  // A reply goes out in the thread, from the mailbox it came in on.
  await section.getByRole('button', { name: 'Reply' }).first().click();
  const reply = page.getByRole('dialog', { name: /Reply to/ });
  await expect(reply.getByLabel('Recipient')).toHaveValue(
    'rechnung@vectordrive.example',
  );
  await expect(reply.getByLabel('Subject')).toHaveValue(
    'Re: Invoice VD-RE-24877',
  );
  const sendReply = reply.getByRole('button', { name: 'Send reply' });
  await sendReply.click();
  await expect(reply).toContainText('1 field still missing');
  await reply.getByLabel('Text').fill('Thank you, the invoice is in review.');
  await reply.getByLabel('Recipient').fill('rechnung');
  await sendReply.click();
  await expect(reply).toContainText('Enter the recipient as an email address');
  await reply.getByLabel('Recipient').fill('rechnung@vectordrive.example');
  await sendReply.click();
  await expect(section).toContainText(
    'Reply sent to rechnung@vectordrive.example.',
  );
  await expect(section).toContainText('Thank you, the invoice is in review.');
  const sent = writes.find((entry) => entry.path.endsWith('/mail/outbound'));
  expect(sent?.body).toMatchObject({
    reply_to: id(7002),
    to: ['rechnung@vectordrive.example'],
  });
  expect(unexpected).toEqual([]);
});

test('fixture: a question about our invoice shows at the customer invoices', async ({
  page,
  baseURL,
}) => {
  const { unexpected } = await openMailWorkspace(page, baseURL);
  const main = page.getByRole('main');
  await visit(page, `/sales/invoices?${query}`);
  const block = main.getByRole('region', {
    name: /New by mail · Questions about invoices/,
  });
  await expect(
    block.getByRole('row', { name: /Rückfrage zu Ihrer Rechnung/ }),
  ).toBeVisible();
  await expect(block.getByRole('row')).toHaveCount(2);
  await visit(page, `/purchasing/supplier-invoices?${query}`);
  await expect(
    main.getByRole('row', { name: /Zahlungserinnerung/ }),
  ).toBeVisible();
  await expect(main).not.toContainText('Rückfrage zu Ihrer Rechnung');
  expect(unexpected).toEqual([]);
});

test('fixture: unassigned mail is filtered in the inbox and assigned from the list', async ({
  page,
  baseURL,
}) => {
  const { unexpected, writes } = await openMailWorkspace(page, baseURL);
  const main = page.getByRole('main');
  await visit(page, `/documents/mail?${query}&view=unassigned`);
  await expect(main).toContainText('Preisanfrage Verpackungsmaschine');
  await expect(main).not.toContainText('Invoice VD-RE-24877');
  await visit(page, `/documents/mail?${query}`);
  await expect(main).toContainText('Invoice VD-RE-24877');
  await expect(main).toContainText('Supplier invoice VD-RE-24877');
  await expect(main).toContainText('in the mailbox trash');

  await visit(page, `/purchasing/supplier-invoices?${query}`);
  const block = main.getByRole('region', { name: /New by mail/ }).first();
  await block
    .getByRole('row', { name: /Invoice VD-RE-24903/ })
    .getByRole('button', { name: 'Assign' })
    .click();
  const assign = page.getByRole('dialog', { name: 'Assign mail' });
  // The text with its signature is readable in the dialog.
  await expect(assign.getByRole('region', { name: 'Message' })).toBeVisible();
  // No mail of this address was assigned yet, but the partner's contact has it.
  await expect(assign).toContainText('contact has the sender’s address');
  const partner = assign.getByRole('combobox', { name: 'Partner' });
  await partner.fill('Vector');
  // Each hit names the sender addresses tied to the partner before.
  const vector = page.getByRole('option', { name: /VectorDrive/ });
  await expect(vector).toContainText('buchhaltung@vectordrive.example');
  await vector.click();
  await assign.getByRole('button', { name: 'Link only this mail' }).click();
  await expect(block).toContainText('Assigned to');
  expect(writes.at(-1)).toMatchObject({
    path: `/v1/documents/mail/${id(7003)}/assign`,
    body: { partner: id(11), remember_sender: false },
  });
  // Once assigned, the list names the partner instead of "not assigned".
  await visit(page, `/documents/mail?${query}`);
  const tied = main.getByRole('row', { name: /Invoice VD-RE-24903/ });
  await expect(tied).toContainText(/Assigned\s*Partner/);
  await expect(tied).not.toContainText('not assigned');
  expect(unexpected).toEqual([]);
});

test('fixture: a mail is assigned to a customer invoice by its number', async ({
  page,
  baseURL,
}) => {
  const { unexpected, writes } = await openMailWorkspace(page, baseURL);
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const ea = (value: string) => ({ value, unit: 'EA' });
  await page.route('**/v1/sales/invoices/by-number/INV-00000041', (route) =>
    route.fulfill({
      json: {
        id: id(501),
        invoice_number: 'INV-00000041',
        order_id: id(111),
        order_number: 'SO-00000111',
        issued_at: '2026-11-01T09:00:00Z',
        issued_by: id(901),
        letterhead_revision: 1,
        customer: { id: id(10), code: 'ATLAS', name: 'Atlas Handling' },
        payment_days: 14,
        due_date: '2026-11-15',
        final_invoice: true,
        delivery_notes: [],
        lines: [
          {
            line_id: id(311),
            sku: 'NM-1000',
            name: 'Drive module',
            quantity: ea('1'),
            unit_price: { ...eur('100.00'), per: ea('1') },
            discount_percent: null,
            order_discount: eur('0.00'),
            net: eur('100.00'),
            vat_percent: '19',
          },
        ],
        taxes: [
          { percent: '19', taxable: eur('100.00'), amount: eur('19.00') },
        ],
        net: eur('100.00'),
        vat: eur('19.00'),
        total: eur('119.00'),
      },
    }),
  );
  await visit(page, `/purchasing/supplier-invoices?${query}`);
  const block = page.getByRole('region', { name: /New by mail/ }).first();
  await block
    .getByRole('row', { name: /Invoice VD-RE-24903/ })
    .getByRole('button', { name: 'Assign' })
    .click();
  const assign = page.getByRole('dialog', { name: 'Assign mail' });
  await assign.getByRole('combobox', { name: 'Record number' }).fill('inv-41');
  await page.getByRole('option', { name: /Invoice INV-00000041/ }).click();
  await assign.getByRole('button', { name: 'Link only this mail' }).click();
  await expect(block).toContainText('Assigned to');
  expect(writes.at(-1)).toMatchObject({
    path: `/v1/documents/mail/${id(7003)}/assign`,
    body: {
      references: [
        { kind: 'sales-invoice', id: id(501), number: 'INV-00000041' },
      ],
    },
  });
  expect(unexpected).toEqual([]);
});

test('fixture: a changed partner text drops the earlier hit, also when it answers late', async ({
  page,
  baseURL,
}) => {
  const { unexpected, writes } = await openMailWorkspace(page, baseURL);
  const main = page.getByRole('main');
  await visit(page, `/purchasing/supplier-invoices?${query}`);
  const block = main.getByRole('region', { name: /New by mail/ }).first();
  await block
    .getByRole('row', { name: /Invoice VD-RE-24903/ })
    .getByRole('button', { name: 'Assign' })
    .click();
  const assign = page.getByRole('dialog', { name: 'Assign mail' });
  const partner = assign.getByRole('combobox', { name: 'Partner' });
  // Two names typed quickly: the first search is still on its way.
  await partner.fill('Vector');
  await page.waitForTimeout(400);
  await partner.fill('Atlas');
  const atlas = page.getByRole('option', { name: /Atlas Handling/ });
  await expect(atlas).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole('option', { name: /VectorDrive/ })).toHaveCount(
    0,
  );
  await expect(
    assign.getByRole('button', { name: 'Link only this mail' }),
  ).toHaveCount(0);
  await atlas.click();
  // The mail is from VectorDrive: a valid hit is not yet the right one.
  await expect(assign.getByRole('note')).toContainText('Neither the sender');
  await assign
    .getByRole('button', {
      name: 'Tie the sender to Atlas Handling Technologies GmbH anyway',
    })
    .click();
  await expect(block).toContainText('Assigned to');
  expect(writes.at(-1)).toMatchObject({
    body: { partner: id(10), remember_sender: true },
  });
  expect(unexpected).toEqual([]);
});

test('fixture: a customer request is prepared by the assistant from the new-mail list', async ({
  page,
  baseURL,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const mail = createMailScenario(today);
  const asked: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'documents.mail.read',
      'documents.mail.process',
      'sales.quotation.read',
      'sales.quotation.draft.write',
    ],
    (route, url) => {
      const request = route.request();
      const method = request.method();
      const path = url.pathname;
      const body = method === 'GET' ? undefined : request.postDataJSON();
      if (mailPermission(method, path)) {
        const result = mail(method, path, url.searchParams, body);
        return route.fulfill({ status: result.status, json: result.json });
      }
      if (method === 'GET' && path === '/v1/sales/quotations')
        return route.fulfill({ json: { items: [], next_after: null } });
      if (method === 'POST' && path === '/v1/workspace/goals') {
        const text = (body as { text: string }).text;
        asked.push(text);
        const question = prepareQuestion(text);
        const read = question
          ? mail('GET', `/v1/documents/mail/${question.id}`, url.searchParams)
          : null;
        const prepared = prepareFromMail(read?.json, false);
        return route.fulfill({
          json: prepareAnswer(prepared, () => true).body,
        });
      }
      return undefined;
    },
    [],
    { settings: { workspaceAssistant: true } },
  );
  // The ingress marks the assistant route; the question itself is owned.
  await page.route('**/v1/workspace/goals', (route) =>
    route.request().method() === 'HEAD'
      ? route.fulfill({
          status: 204,
          headers: { 'X-Nabs-Workspace-Assistant-Contract': 'assistant-v1' },
        })
      : route.fallback(),
  );
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${query}`);
  const block = main.getByRole('region', { name: /New by mail/ }).first();
  const request = block.getByRole('row', { name: /Antriebsmotoren/ });
  await expect(request).toContainText('Atlas bittet um ein Angebot');
  await request
    .getByRole('button', { name: /^Prepare: Anfrage: 20 Antriebsmotoren/ })
    .click();

  // The assistant opens with the quotation draft to confirm.
  const proposal = page.getByRole('dialog');
  await expect(proposal).toContainText(
    'Create a draft quotation for Atlas Handling Technologies GmbH (ATLAS) from the mail: 20 EA NM-MOTOR-48',
  );
  await expect(
    proposal.getByRole('button', { name: /Apply/ }).first(),
  ).toBeVisible();
  // The conversation shows the mail's subject; the owner gets its id.
  await expect(proposal).toContainText(
    'Prepare: Anfrage: 20 Antriebsmotoren NM-MOTOR-48',
  );
  await expect(proposal).not.toContainText(id(7203));
  await expect(proposal).toContainText('Total: EUR 5,380.00');
  expect(asked).toEqual([`prepare mail ${id(7203)}`]);
  expect(unexpected).toEqual([]);
});

test('fixture: a customer request opens a quotation with its customer, articles and quantities', async ({
  page,
  baseURL,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const mail = createMailScenario(today);
  const writes: { path: string; body: unknown }[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'documents.mail.read',
      'documents.mail.process',
      'sales.quotation.read',
      'sales.quotation.draft.write',
      'master-data.partner.read',
      'master-data.article.read',
    ],
    (route, url) => {
      const request = route.request();
      const method = request.method();
      const path = url.pathname;
      const body = method === 'GET' ? undefined : request.postDataJSON();
      if (mailPermission(method, path)) {
        if (method !== 'GET') writes.push({ path, body });
        const result = mail(method, path, url.searchParams, body);
        return route.fulfill({ status: result.status, json: result.json });
      }
      if (method === 'GET' && path === '/v1/sales/quotations')
        return route.fulfill({ json: { items: [], next_after: null } });
      if (method === 'GET' && path === `/v1/partners/${id(10)}`)
        return route.fulfill({
          json: {
            id: id(10),
            code: 'ATLAS',
            name: 'Atlas Handling Technologies GmbH',
            roles: ['customer'],
            tenant_id: scope.tenant_id,
            organization_id: scope.organization_id,
            schema_version: 1,
            revision: 1,
          },
        });
      if (method === 'GET' && path === '/v1/articles:find-by-sku')
        return route.fulfill({
          json: {
            id: id(48),
            sku: url.searchParams.get('sku'),
            name: 'Drive motor 48 V',
            revision: 1,
            commercial: {
              kind: 'bought_in_part',
              sales_price: {
                amount: '269',
                currency: 'EUR',
                per: { value: '1', unit: 'EA' },
              },
            },
          },
        });
      return undefined;
    },
  );
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${query}`);
  const block = main.getByRole('region', { name: /New by mail/ }).first();
  await block
    .getByRole('row', { name: /Antriebsmotoren/ })
    .getByRole('link', { name: 'Create quotation' })
    .click();
  await expect(page).toHaveURL(new RegExp(`mail=${id(7203)}`));
  await expect(main).toContainText('Anfrage: 20 Antriebsmotoren NM-MOTOR-48');
  // Customer, article and the requested 20 pieces are filled in to check.
  await expect(main.getByRole('combobox', { name: /Customer/ })).toHaveValue(
    'Atlas Handling Technologies GmbH',
  );
  await expect(main.getByRole('textbox', { name: 'Pieces' })).toHaveValue('20');
  await expect(
    main.getByRole('combobox', { name: 'Article and version' }),
  ).toHaveValue(/^NM-MOTOR-48 · Drive motor 48 V/);
  // Nothing is saved until the person checks and saves it.
  expect(writes).toEqual([]);
  expect(unexpected).toEqual([]);
});
