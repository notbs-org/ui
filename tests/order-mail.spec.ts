import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// A fully shipped single-line order (ui#515): the supply panel names
// what was ordered and what is still needed, the order confirmation and the
// delivery note go to the customer from a dialog, and an order without
// documents shows an empty list. Synthetic data only.
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const orderId = id(5101);
const lineId = id(5102);
const shipmentId = id(5103);
const customerId = id(5104);
const quotationId = id(5109);
const ea = (value: string) => ({ value, unit: 'EA' });
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const shipped = {
  line_id: lineId,
  sku: 'NM-1000',
  product_revision: 'A',
  quantity: ea('2'),
  shipped_total: ea('2'),
};
const order = {
  id: orderId,
  status: 'confirmed',
  revision: 2,
  customer: {
    id: customerId,
    revision: 1,
    name: 'Atlas Handling Technologies GmbH',
    code: 'CUS-ATLAS',
    profile: {},
  },
  currency: 'EUR',
  lines: [
    {
      id: lineId,
      sku: 'NM-1000',
      product_revision: 'A',
      name: 'Linear module',
      quantity: ea('2'),
      unit_price: { ...eur('100'), per: ea('1') },
      net: eur('200.00'),
    },
  ],
  subtotal: eur('200.00'),
  total: eur('200.00'),
  source_quotation: {
    id: quotationId,
    quotation_number: 'SQ-00000004',
    accepted_revision: 3,
  },
  fulfillment: {
    status: 'shipped',
    lines: [
      { line_id: lineId, ordered: ea('2'), shipped: ea('2'), open: ea('0') },
    ],
    shipments: [
      {
        shipment_id: shipmentId,
        delivery_note_number: 'DN-00000002',
        shipped_at: '2026-12-16T13:20:00Z',
        lines: [shipped],
      },
    ],
  },
};
const address = {
  street: 'Werkstraße 12',
  postal_code: '70173',
  city: 'Stuttgart',
  country: 'DE',
};
const grants = [
  'sales.order.read',
  'sales.quotation.read',
  'inventory.reservation.read',
  'master-data.partner.read',
  'documents.document.read',
  'documents.mail.read',
  'documents.mail.send',
];
const detail = `/sales/orders/${orderId}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`;

async function serve(
  page: Page,
  baseURL: string | undefined,
  // inventory-v1 1.21 reports what was ordered and shipped; Sales' own
  // figures are the fallback for an older Inventory.
  options: { order: object; counted: boolean },
) {
  const sent: Record<string, unknown>[] = [];
  const conversation: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    grants,
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      if (method === 'GET' && path === '/v1/sales/order-directory')
        return route.fulfill({
          json: {
            items: [{ order_number: 'SO-00000002', order: options.order }],
            next_after: null,
          },
        });
      if (method === 'GET' && path === '/v1/sales/quotations')
        return route.fulfill({ json: { items: [], next_after: null } });
      if (
        method === 'GET' &&
        path === `/v1/inventory/reservations/${orderId}/${lineId}`
      )
        // Inventory lowers `requested` with each shipment.
        return route.fulfill({
          json: {
            order_id: orderId,
            line_id: lineId,
            warehouse_id: id(5105),
            sku: 'NM-1000',
            product_revision: 'A',
            unit: 'EA',
            requested: '0',
            reserved: '0',
            outstanding: '0',
            ...(options.counted ? { ordered: '2', shipped: '2' } : {}),
            source_event_id: id(5106),
          },
        });
      if (method === 'GET' && path === `/v1/partners/${customerId}`)
        return route.fulfill({
          json: {
            ...order.customer,
            ...scope,
            schema_version: 1,
            roles: ['customer'],
            contacts: [
              { name: 'Mara Lind', email: 'mara.lind@atlas.example' },
              {
                name: 'Jo Sample',
                role: 'Goods receipt',
                email: 'receipt@atlas.example',
              },
              { name: 'Kim Sample', phone: '+49 711 000000' },
            ],
            profile: {
              contact: 'Mara Lind <mara.lind@atlas.example>',
              currency: 'EUR',
              language: 'de',
              payment_days: 30,
              address,
              delivery_address: address,
            },
          },
        });
      if (method === 'GET' && path === '/v1/documents/mailbox')
        return route.fulfill({
          json: {
            configured: true,
            mailboxes: ['purchasing', 'sales'].map((purpose) => ({
              id: purpose,
              purposes: [purpose],
              enabled: true,
              smtp: { from: `${purpose}@novamotion.example` },
            })),
            fallback_purposes: [],
          },
        });
      if (method === 'GET' && path === '/v1/documents/mail') {
        conversation.push(url.search);
        return route.fulfill({ json: { items: [] } });
      }
      if (method === 'POST' && path === '/v1/documents/mail/outbound') {
        const body = route.request().postDataJSON();
        sent.push(body);
        return route.fulfill({
          status: 201,
          json: {
            id: id(5107),
            direction: 'outbound',
            state: 'sent',
            message_id: '<synthetic@example>',
            from: 'sales@example.com',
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
      }
      if (method === 'GET' && path === '/v1/documents/categories')
        return route.fulfill({ json: [] });
      if (
        method === 'GET' &&
        path === `/v1/inventory/sales-orders/${orderId}/shipments`
      )
        return route.fulfill({
          json: {
            sales_order_id: orderId,
            lines: [
              {
                line_id: lineId,
                sku: 'NM-1000',
                product_revision: 'A',
                ordered: ea('2'),
                shipped: ea('2'),
                ready: ea('0'),
                outstanding: ea('0'),
              },
            ],
            shipments: [
              {
                ...order.fulfillment.shipments[0],
                sales_order_id: orderId,
                shipped_by: id(5108),
                lines: [{ ...shipped, ordered: ea('2') }],
              },
            ],
          },
        });
      // No documents at this order: Documents names the record as missing.
      if (method === 'GET' && path === '/v1/documents')
        return route.fulfill({
          status: 404,
          contentType: 'application/problem+json',
          json: {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            detail: 'Resource not found',
          },
        });
      return undefined;
    },
  );
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, detail);
  return { sent, conversation, unexpected, main: page.getByRole('main') };
}

test('fixture: a shipped order reads as fulfilled and sends its confirmation and delivery note to the customer', async ({
  page,
  baseURL,
}) => {
  const { sent, conversation, unexpected, main } = await serve(page, baseURL, {
    order,
    counted: false,
  });

  const supply = main.getByRole('region', { name: 'Supply' });
  await expect(supply.getByText('Fulfilled')).toBeVisible();
  await expect(supply).toContainText('Ordered by the customer2 EA');
  await expect(supply).toContainText(/Delivered\s*2 EA/);
  await expect(supply).toContainText('Still needed0 EA');
  await expect(supply).not.toContainText('Fully reserved');

  // The process bar knows what the page knows, and leads to the quotation.
  const bar = main.getByRole('navigation', { name: 'Sales order navigation' });
  await expect(
    bar.getByRole('link', { name: 'Quotation · recorded as done' }),
  ).toHaveAttribute('href', new RegExp(`/sales/quotations/${quotationId}`));
  await expect(bar).toContainText(/Reservation\s*· recorded as done/);

  // The conversation at the order includes the mail of its quotation: the
  // customer's order mail answers the quotation.
  await expect
    .poll(() => conversation)
    .toContain(
      `?limit=50&reference=sales-order%3A${orderId}%2Csales-quotation%3A${quotationId}`,
    );
  await main.getByRole('button', { name: 'Send to customer' }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Send order confirmation SO-00000002',
  });
  await expect(dialog).toContainText('mara.lind@atlas.example');
  await expect(dialog).toContainText('Fromsales@novamotion.example');
  await expect(dialog.getByLabel('Subject')).toHaveValue(
    'Auftragsbestätigung SO-00000002',
  );
  await dialog.getByLabel('Subject').fill('');
  await dialog.getByRole('button', { name: 'Send mail' }).click();
  await expect(dialog).toContainText('1 field still missing');
  await dialog.getByLabel('Subject').fill('Auftragsbestätigung SO-00000002');
  await dialog.getByRole('button', { name: 'Send mail' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main).toContainText('Sent to mara.lind@atlas.example.');
  const record = { kind: 'sales-order', id: orderId };
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    to: ['mara.lind@atlas.example'],
    attachments: [record],
    about: record,
    purpose: 'sales',
    references: [
      { ...record, number: 'SO-00000002' },
      { kind: 'partner', id: customerId },
    ],
  });

  // Documents prints the delivery note from Sales: nothing is stored first.
  await main
    .getByRole('button', { name: 'Send delivery note DN-00000002' })
    .click();
  const note = page.getByRole('dialog', {
    name: 'Send delivery note DN-00000002',
  });
  await expect(note).toContainText('DN-00000002.pdf');
  // Another contact than the main one gets this mail.
  await expect(note.getByLabel('To').getByRole('option')).toHaveText([
    'Mara Lind · mara.lind@atlas.example',
    'Jo Sample, Goods receipt · receipt@atlas.example',
  ]);
  await note.getByLabel('To').selectOption('receipt@atlas.example');
  await note.getByRole('button', { name: 'Send mail' }).click();
  await expect(note).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toMatchObject({
    to: ['receipt@atlas.example'],
    attachments: [
      { ...record, print: 'delivery-note', shipment_id: shipmentId },
    ],
    about: record,
  });

  await expect(
    main.getByText('No documents for this record yet.'),
  ).toBeVisible();
  await expect(main).not.toContainText(
    'This document or the record it belongs to was not found',
  );
  expect(unexpected).toEqual([]);
});

test('fixture: the supply panel reads ordered and shipped from Inventory', async ({
  page,
  baseURL,
}) => {
  // Without Sales' fulfillment the panel still knows the line is done.
  const { fulfillment: _, ...unshipped } = order;
  const { unexpected, main } = await serve(page, baseURL, {
    order: unshipped,
    counted: true,
  });
  const supply = main.getByRole('region', { name: 'Supply' });
  await expect(supply.getByText('Fulfilled')).toBeVisible();
  await expect(supply).toContainText('Ordered by the customer2 EA');
  await expect(supply).toContainText(/Delivered\s*2 EA/);
  await expect(supply).toContainText('Still needed0 EA');
  // The line status says the same.
  await supply.getByRole('link', { name: /Open line status/ }).click();
  await expect(main.getByText('Fulfilled')).toBeVisible();
  await expect(main).not.toContainText('Fully reserved');
  await expect(main).toContainText('Ordered by the customer2 EA');
  expect(unexpected).toEqual([]);
});

test('fixture: a mail that is still being sent keeps its command, and a missing mailbox is named', async ({
  page,
  baseURL,
}) => {
  const { main } = await serve(page, baseURL, { order, counted: false });
  const commands: string[] = [];
  const answers = [409, 503, 409, 503];
  await page.route('**/v1/documents/mail/outbound', (route) => {
    commands.push(route.request().postDataJSON().command_id);
    return route.fulfill({ status: answers[commands.length - 1], json: {} });
  });
  await main.getByRole('button', { name: 'Send to customer' }).click();
  const dialog = page.getByRole('dialog', { name: /Send order confirmation/ });
  const send = dialog.getByRole('button', { name: 'Send mail' });
  // Only a repeated command can still be under way.
  await send.click();
  await expect(dialog).toContainText('No mailbox can send this mail.');
  await send.click();
  await expect(dialog).toContainText('It is not known whether');
  await send.click();
  await expect(dialog).toContainText('This mail is being sent right now.');
  await send.click();
  await expect(dialog).toContainText('It is not known whether');
  expect(commands[1]).not.toBe(commands[0]);
  expect(commands.slice(2)).toEqual([commands[1], commands[1]]);
});
