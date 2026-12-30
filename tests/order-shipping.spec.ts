import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Shipping a confirmed Sales order with delivery notes (core#641,
// ui#360). Synthetic data only.
const orderId = '00000000-0000-4000-8000-000000000601';
const lineIds = [
  '00000000-0000-4000-8000-000000000611',
  '00000000-0000-4000-8000-000000000612',
];
const firstShipment = '00000000-0000-4000-8000-000000000621';
const ea = (value: string) => ({ value, unit: 'EA' });
const release = (minor: number, pieces = '1') => ({
  article_version: {
    article_id: '00000000-0000-4000-8000-000000000650',
    version_id: `00000000-0000-4000-8000-00000000066${minor}`,
    label: `v1.${minor}`,
  },
  quantity: ea(pieces),
});
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const salesLine = (id: string, sku: string, name: string, pieces: string) => ({
  id,
  sku,
  product_revision: 'A',
  name,
  quantity: ea(pieces),
  unit_price: { ...eur('100'), per: ea('1') },
  net: eur(`${+pieces * 100}.00`),
});
const shipmentLine = (
  line: string,
  sku: string,
  now: string,
  total: string,
) => ({
  line_id: line,
  sku,
  product_revision: 'A',
  quantity: ea(now),
  shipped_total: ea(total),
});
const partly = {
  status: 'partly_shipped',
  lines: [
    { line_id: lineIds[0], ordered: ea('4'), shipped: ea('1'), open: ea('3') },
    { line_id: lineIds[1], ordered: ea('2'), shipped: ea('0'), open: ea('2') },
  ],
  shipments: [
    {
      shipment_id: firstShipment,
      delivery_note_number: 'DN-00000007',
      shipped_at: '2026-12-14T10:30:00Z',
      lines: [shipmentLine(lineIds[0], 'NM-1000', '1', '1')],
    },
  ],
};
const baseOrder = {
  id: orderId,
  status: 'confirmed',
  revision: 2,
  customer: {
    id: '00000000-0000-4000-8000-000000000631',
    revision: 1,
    name: 'Atlas Handling Technologies GmbH',
    code: 'CUS-ATLAS',
    profile: {},
  },
  currency: 'EUR',
  lines: [
    salesLine(lineIds[0], 'NM-1000', 'Linear module', '4'),
    salesLine(lineIds[1], 'NM-2000', 'Frame kit', '2'),
  ],
  subtotal: eur('600.00'),
  total: eur('600.00'),
};
const inventoryView = (ready: [string, string], shipped: [string, string]) => ({
  sales_order_id: orderId,
  lines: [
    {
      line_id: lineIds[0],
      sku: 'NM-1000',
      product_revision: 'A',
      ordered: ea('4'),
      shipped: ea(shipped[0]),
      ready: ea(ready[0]),
      outstanding: ea(String(4 - +shipped[0] - +ready[0])),
    },
    {
      line_id: lineIds[1],
      sku: 'NM-2000',
      product_revision: 'A',
      ordered: ea('2'),
      shipped: ea(shipped[1]),
      ready: ea(ready[1]),
      outstanding: ea(String(2 - +shipped[1] - +ready[1])),
    },
  ],
  // Inventory records who shipped (core#699).
  shipments: [
    {
      ...partly.shipments[0],
      sales_order_id: orderId,
      shipped_by: '00000000-0000-4000-8000-000000000698',
      shipped_by_name: 'Sam Example',
      lines: [
        { ...shipmentLine(lineIds[0], 'NM-1000', '1', '1'), ordered: ea('4') },
      ],
    },
  ],
});
// The customer keeps the shipped module; the rest is cancelled (core#710).
const reducedOrder = {
  ...baseOrder,
  revision: 3,
  lines: [salesLine(lineIds[0], 'NM-1000', 'Linear module', '1')],
  subtotal: eur('100.00'),
  total: eur('100.00'),
  fulfillment: {
    ...partly,
    status: 'shipped',
    lines: [
      {
        line_id: lineIds[0],
        ordered: ea('1'),
        shipped: ea('1'),
        open: ea('0'),
      },
    ],
  },
  reductions: [
    {
      reason: 'The customer keeps what was delivered.',
      reduced_at: '2026-12-15T09:00:00Z',
      reduced_by: '00000000-0000-4000-8000-000000000699',
      revision: 3,
      lines: [
        { line_id: lineIds[0], from: ea('4'), to: ea('1') },
        {
          line_id: lineIds[1],
          sku: 'NM-2000',
          name: 'Frame kit',
          from: ea('2'),
          to: ea('0'),
        },
      ],
    },
  ],
};
const reader = ['sales.order.read'];
const shipper = [
  'sales.order.read',
  'sales.order.change',
  'sales.order.cancel',
  'inventory.reservation.read',
  'inventory.shipment.write',
];
const detail = `/sales/orders/${orderId}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

async function serve(
  page: Page,
  baseURL: string | undefined,
  grants: string[],
  options: { fulfillment?: unknown; serialNumbered?: boolean } = {},
) {
  const state = {
    fulfillment: options.fulfillment,
    orderReads: 0,
    inventoryReads: 0,
    inventoryAnswers: [] as ((route: Route) => Promise<void>)[],
    ready: ['2', '0'] as [string, string],
    posts: [] as Record<string, unknown>[],
    answers: [] as ((route: Route) => Promise<void>)[],
    notes: [] as ((route: Route) => Promise<void>)[],
    reduced: null as Record<string, unknown> | null,
    remainderPosts: [] as Record<string, unknown>[],
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    grants,
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      if (method === 'GET' && path === '/v1/sales/order-directory') {
        state.orderReads += 1;
        const order =
          state.reduced ??
          (state.fulfillment === undefined
            ? baseOrder
            : { ...baseOrder, fulfillment: state.fulfillment });
        return route.fulfill({
          json: {
            items: [{ order_number: 'SO-00000601', order }],
            next_after: null,
          },
        });
      }
      if (
        method === 'POST' &&
        path === `/v1/sales/orders/${orderId}/remainder-cancellation`
      ) {
        state.remainderPosts.push(route.request().postDataJSON());
        state.reduced = reducedOrder;
        return route.fulfill({ json: reducedOrder });
      }
      const shipments = `/v1/inventory/sales-orders/${orderId}/shipments`;
      if (method === 'GET' && path === shipments) {
        state.inventoryReads += 1;
        const answer = state.inventoryAnswers.shift();
        if (answer) return answer(route);
        const view = inventoryView(state.ready, ['1', '0']);
        if (options.serialNumbered)
          Object.assign(view.lines[0], { serial_numbered: true });
        return route.fulfill({ json: view });
      }
      if (method === 'POST' && path === shipments) {
        state.posts.push(route.request().postDataJSON());
        const answer = state.answers.shift();
        return answer ? answer(route) : route.fulfill({ status: 500 });
      }
      if (
        method === 'GET' &&
        path.startsWith(`/v1/sales/orders/${orderId}/shipments/`) &&
        /\/(delivery-note|label)$/.test(path)
      ) {
        const answer = state.notes.shift();
        return answer ? answer(route) : route.fulfill({ status: 503 });
      }
      return undefined;
    },
  );
  return { state, unexpected };
}

test('fixture: Sales shows shipped and open quantities and opens each delivery note', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, shipper, {
    fulfillment: partly,
  });
  await visit(page, detail);
  const section = page.getByRole('region', { name: /^Delivery/ });
  await expect(section.getByText('Partly delivered')).toBeVisible();
  const table = section.getByRole('table', { name: /Delivery/ });
  await expect(table.getByRole('row', { name: /Linear module/ })).toHaveText(
    /Linear module \(NM-1000 \/ A\)\s*4\s*1\s*3/,
  );
  await expect(section).toContainText('Delivery note DN-00000007');
  // Sales takes no change or cancellation once something shipped.
  await expect(page.getByRole('button', { name: 'Change order' })).toHaveCount(
    0,
  );

  // The delivery note arrives after Sales learned the shipment.
  state.notes.push((route) => route.fulfill({ status: 404 }));
  const open = section.getByRole('button', {
    name: 'Open delivery note DN-00000007',
  });
  await open.click();
  await expect(section).toContainText(
    'Sales has not received this delivery yet.',
  );
  let noteRequests = 0;
  state.notes.push((route) => {
    noteRequests += 1;
    return route.fulfill({
      status: 200,
      contentType: 'application/pdf',
      headers: {
        'Content-Disposition': 'inline; filename="DN-00000007.pdf"',
        'Cache-Control': 'no-store',
      },
      body: '%PDF-1.4\n% synthetic\n',
    });
  });
  const popup = page.waitForEvent('popup');
  await open.click();
  await (await popup).close();
  expect(noteRequests).toBe(1);
  await expect(section).not.toContainText('Sales has not received');

  // The address label of the same parcel; a failure is said, not swallowed.
  const label = section.getByRole('button', { name: 'Label: DN-00000007' });
  state.notes.push((route) => {
    expect(new URL(route.request().url()).pathname).toMatch(/\/label$/);
    return route.fulfill({
      contentType: 'application/pdf',
      body: '%PDF-1.7\n% synthetic\n',
    });
  });
  const parcel = page.waitForEvent('popup');
  await label.click();
  await (await parcel).close();
  await label.click();
  await expect(
    page.getByText('The label could not be loaded. Try again.'),
  ).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('nabs-order-shipping').analyze())
      .violations,
  ).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: released quantities belong to the exact delivery, not the cumulative total or a serial number', async ({
  page,
  baseURL,
}) => {
  const second = {
    shipment_id: '00000000-0000-4000-8000-000000000622',
    delivery_note_number: 'DN-00000008',
    shipped_at: '2026-12-15T10:30:00Z',
    lines: [
      {
        ...shipmentLine(lineIds[0], 'NM-1000', '3', '4'),
        serials: ['M-2', 'M-3', 'M-4'].map((serial_number) => ({
          serial_number,
        })),
      },
    ],
  };
  const { state, unexpected } = await serve(
    page,
    baseURL,
    [...reader, 'inventory.reservation.read'],
    {
      fulfillment: {
        ...partly,
        lines: [
          { ...partly.lines[0], shipped: ea('4'), open: ea('0') },
          partly.lines[1],
        ],
        shipments: [...partly.shipments, second],
      },
    },
  );
  const view = inventoryView(['0', '0'], ['4', '0']);
  const answer =
    (versions: unknown, sku = 'NM-1000') =>
    (route: Route) =>
      route.fulfill({
        json: {
          ...view,
          shipments: [
            ...view.shipments,
            {
              ...second,
              sales_order_id: orderId,
              lines: [{ ...second.lines[0], sku, ordered: ea('4'), versions }],
            },
          ],
        },
      });
  const valid = [release(1, '2'), release(3)];
  state.inventoryAnswers.push(
    answer(valid, 'OTHER'),
    answer([release(1, '3'), release(3)]),
    answer([release(1, '2'), release(1)]),
    answer([
      {
        ...release(1, '3'),
        article_version: { ...release(1).article_version, label: 'v1.01' },
      },
    ]),
    answer(valid),
  );
  await visit(page, detail);
  const shipping = page.locator('nabs-order-shipping');
  await expect(shipping).toContainText('do not match the warehouse records');
  const retry = shipping.getByRole('button', { name: 'Read deliveries again' });
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(shipping).not.toContainText('Versions delivered');
    await retry.click();
    await expect.poll(() => state.inventoryReads).toBe(attempt + 2);
    await expect(shipping).toContainText('could not be loaded');
  }
  await expect(retry).toBeVisible();
  await retry.press('Enter');
  await expect.poll(() => state.inventoryReads).toBe(5);
  const deliveries = shipping.locator('.shipments > li');
  await expect(deliveries.first()).not.toContainText('Versions delivered');
  await expect(deliveries.last()).toContainText(
    'Versions delivered: v1.1 × 2 EA · v1.3 × 1 EA',
  );
  await expect(deliveries.last()).toContainText('S/N: M-2, M-3, M-4');
  await expect(shipping.getByRole('button', { name: 'Deliver…' })).toHaveCount(
    0,
  );
  expect(state.orderReads).toBe(1);
  expect(state.posts).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: denied warehouse history leaves the Sales delivery note readable', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(
    page,
    baseURL,
    [...reader, 'inventory.reservation.read'],
    {
      fulfillment: partly,
    },
  );
  state.inventoryAnswers.push((route) => route.fulfill({ status: 403 }));
  await visit(page, detail);
  const shipping = page.locator('nabs-order-shipping');
  await expect(shipping).toContainText('You may not read delivered versions');
  await expect(
    shipping.getByRole('button', { name: 'Open delivery note DN-00000007' }),
  ).toBeVisible();
  await expect(
    shipping.getByRole('button', { name: 'Read deliveries again' }),
  ).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('fixture: a shipment sends the confirmed quantities, repeats the same command after a lost answer and reads Sales again', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, shipper, {
    fulfillment: {
      status: 'not_shipped',
      lines: partly.lines.map((line) => ({
        ...line,
        shipped: ea('0'),
        open: line.ordered,
      })),
      shipments: [],
    },
  });
  await visit(page, detail);
  const section = page.getByRole('region', { name: /^Delivery/ });
  await expect(section.getByText('Not delivered yet')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Change order' }),
  ).toBeVisible();
  await section.getByRole('button', { name: 'Deliver…' }).click();
  const panel = section.getByRole('group', {
    name: 'Deliver from reserved stock',
  });
  const first = panel.getByLabel('Quantity for Linear module (NM-1000 / A)');
  const second = panel.getByLabel('Quantity for Frame kit (NM-2000 / A)');
  // Prefilled with what Inventory reports as ready; nothing ready is locked.
  await expect(first).toHaveValue('2');
  await expect(second).toHaveValue('0');
  await expect(second).toHaveAttribute('readonly', '');

  await first.fill('3');
  await panel.getByRole('button', { name: /^Deliver now \(\d+ EA\)$/ }).click();
  await expect(panel).toContainText(
    'Linear module (NM-1000 / A): 0 to 2 whole pieces are ready.',
  );
  await expect(first).toBeFocused();
  await first.fill('0');
  await panel.getByRole('button', { name: /^Deliver now/ }).click();
  await expect(panel).toContainText('at least one piece in total');
  expect(state.posts).toEqual([]);

  await first.fill('1');
  state.answers.push((route) => route.abort('connectionreset'));
  await panel.getByRole('button', { name: 'Deliver now (1 EA)' }).click();
  await expect(panel).toContainText('The answer from Inventory was lost.');
  const commandId = state.posts[0]?.['command_id'];
  expect(state.posts[0]).toEqual({
    command_id: commandId,
    lines: [{ line_id: lineIds[0], quantity: ea('1') }],
  });

  const readsBefore = state.orderReads;
  state.answers.push((route) =>
    route.fulfill({
      status: 200,
      json: {
        shipment_id: commandId,
        sales_order_id: orderId,
        delivery_note_number: 'DN-00000008',
        shipped_at: '2026-12-15T09:00:00Z',
        lines: [
          {
            ...shipmentLine(lineIds[0], 'NM-1000', '1', '2'),
            versions: [release(3)],
            ordered: ea('4'),
          },
        ],
      },
    }),
  );
  await panel.getByRole('button', { name: 'Deliver now (1 EA)' }).click();
  await expect(section).toContainText('Delivery note DN-00000008 recorded.');
  await expect(section).toContainText('It shows on the order shortly.');
  await expect(section).toContainText('Versions delivered: v1.3 × 1 EA');
  expect(state.posts[1]).toEqual(state.posts[0]);
  await expect.poll(() => state.orderReads).toBeGreaterThan(readsBefore);
  // Once Sales lists the delivery note, nothing announces it any more.
  state.fulfillment = {
    ...partly,
    shipments: [
      {
        ...partly.shipments[0],
        shipment_id: commandId,
        delivery_note_number: 'DN-00000008',
      },
    ],
  };
  await expect(
    section.getByRole('button', { name: 'Open delivery note DN-00000008' }),
  ).toBeVisible();
  await expect(section).toContainText('Delivery note DN-00000008 recorded.');
  await expect(section).not.toContainText('shortly');
  expect(unexpected).toEqual([]);
});

test('fixture: a refused shipment reads Inventory again and names the reason', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, shipper);
  await visit(page, detail);
  const section = page.getByRole('region', { name: /^Delivery/ });
  await expect(section).toContainText(
    'Nothing has been delivered for this order yet.',
  );
  await section.getByRole('button', { name: 'Deliver…' }).click();
  const panel = section.getByRole('group', {
    name: 'Deliver from reserved stock',
  });
  await expect(
    panel.getByLabel('Quantity for Linear module (NM-1000 / A)'),
  ).toHaveValue('2');
  const reads = state.inventoryReads;
  state.ready = ['1', '0'];
  state.answers.push((route) => route.fulfill({ status: 422 }));
  await panel.getByRole('button', { name: 'Deliver now (2 EA)' }).click();
  await expect(panel).toContainText('Inventory refused these quantities');
  expect(state.inventoryReads).toBe(reads + 1);
  await expect(
    panel.getByLabel('Quantity for Linear module (NM-1000 / A)'),
  ).toHaveValue('1');
  // A new attempt gets a new command ID.
  state.answers.push((route) => route.fulfill({ status: 409 }));
  await panel.getByRole('button', { name: 'Deliver now (1 EA)' }).click();
  await expect(panel).toContainText(
    'Inventory refused: the order is cancelled',
  );
  expect(state.posts[1]?.['command_id']).not.toBe(
    state.posts[0]?.['command_id'],
  );
  expect(unexpected).toEqual([]);
});

test('fixture: a serial-numbered line asks one serial number per unit and shows them on the shipment', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, shipper, {
    serialNumbered: true,
  });
  await visit(page, detail);
  const section = page.getByRole('region', { name: /^Delivery/ });
  await section.getByRole('button', { name: 'Deliver…' }).click();
  const panel = section.getByRole('group', {
    name: 'Deliver from reserved stock',
  });
  const serials = panel.getByRole('group', {
    name: 'Serial numbers for Linear module (NM-1000 / A)',
  });
  await expect(serials.getByRole('textbox')).toHaveCount(2);
  const quantity = panel.getByLabel('Quantity for Linear module (NM-1000 / A)');
  await quantity.fill('1');
  await expect(serials.getByRole('textbox')).toHaveCount(1);
  await quantity.fill('2');
  await serials.getByLabel('Unit 1').fill('M-1');
  await serials.getByLabel('Unit 2').fill(' M-1 ');
  await panel.getByRole('button', { name: 'Deliver now (2 EA)' }).click();
  await expect(panel).toContainText(
    'Each serial number can be entered only once.',
  );
  expect(state.posts).toEqual([]);

  await serials.getByLabel('Unit 2').fill('M-2');
  state.answers.push((route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/problem+json',
      json: {
        status: 409,
        detail: 'Serial number M-1 was already shipped for this article',
      },
    }),
  );
  await panel.getByRole('button', { name: 'Deliver now (2 EA)' }).click();
  await expect(panel).toContainText(
    'Serial number M-1 was already delivered for this article.',
  );
  // What was entered stays for correction.
  await expect(serials.getByLabel('Unit 2')).toHaveValue('M-2');
  expect(state.posts[0]?.['lines']).toEqual([
    { line_id: lineIds[0], quantity: ea('2'), serial_numbers: ['M-1', 'M-2'] },
  ]);

  await serials.getByLabel('Unit 1').fill('M-3');
  const recorded = {
    shipment_id: '00000000-0000-4000-8000-000000000622',
    delivery_note_number: 'DN-00000009',
    shipped_at: '2026-12-16T09:00:00Z',
    lines: [
      {
        ...shipmentLine(lineIds[0], 'NM-1000', '2', '3'),
        serials: [{ serial_number: 'M-3' }, { serial_number: 'M-2' }],
      },
    ],
  };
  state.fulfillment = {
    ...partly,
    lines: [
      { ...partly.lines[0], shipped: ea('3'), open: ea('1') },
      partly.lines[1],
    ],
    shipments: [...partly.shipments, recorded],
  };
  state.answers.push((route) => {
    const sent = route.request().postDataJSON() as { command_id: string };
    return route.fulfill({
      status: 201,
      json: {
        ...recorded,
        shipment_id: sent.command_id,
        sales_order_id: orderId,
        lines: [{ ...recorded.lines[0], ordered: ea('4') }],
      },
    });
  });
  await panel.getByRole('button', { name: 'Deliver now (2 EA)' }).click();
  await expect(section).toContainText('Delivery note DN-00000009 recorded.');
  expect(state.posts[1]?.['lines']).toEqual([
    { line_id: lineIds[0], quantity: ea('2'), serial_numbers: ['M-3', 'M-2'] },
  ]);
  await expect(section).toContainText('S/N: M-3, M-2');
  expect(
    (await new AxeBuilder({ page }).include('nabs-order-shipping').analyze())
      .violations,
  ).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: readers see shipping and delivery notes without the ship command', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, reader, {
    fulfillment: partly,
  });
  await visit(page, detail);
  const section = page.getByRole('region', { name: /^Delivery/ });
  await expect(section).toContainText('Delivery note DN-00000007');
  await expect(
    section.getByRole('button', { name: 'Open delivery note DN-00000007' }),
  ).toBeVisible();
  await expect(section.getByRole('button', { name: 'Deliver…' })).toHaveCount(
    0,
  );
  expect(state.inventoryReads).toBe(0);
  expect(unexpected).toEqual([]);
});

test('fixture: a fulfillment that contradicts its quantities is not shown', async ({
  page,
  baseURL,
}) => {
  // "Shipped" while lines are still open.
  const { unexpected } = await serve(page, baseURL, reader, {
    fulfillment: { ...partly, status: 'shipped' },
  });
  await visit(page, detail);
  const main = page.getByRole('main');
  await expect(main).toContainText('The order could not be loaded');
  await expect(main).not.toContainText('DN-00000007');
  expect(unexpected).toEqual([]);
});

test('fixture: the open rest of a partly shipped order is cancelled with a reason', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await serve(page, baseURL, shipper, {
    fulfillment: partly,
  });
  await visit(page, detail);
  const tasks = page.locator('#sales-order-tasks');
  await expect(tasks.getByRole('link', { name: /Cancel rest/ })).toBeVisible();
  const more = page
    .locator('#sales-order-facts')
    .getByRole('button', { name: 'More actions' });
  await more.click();
  await page.getByRole('button', { name: 'Cancel the rest' }).click();
  const form = page.locator('#sales-order-remainder');
  await expect(form.getByRole('row', { name: /Linear module/ })).toContainText(
    /4\sEA\s*1\sEA\s*3\sEA/,
  );
  // The lines are a table across the form, not a sliver of it.
  await expect(
    form.getByRole('columnheader', { name: 'Ordered' }),
  ).toBeVisible();
  await expect(form.getByLabel('New quantity: Linear module')).toHaveValue('1');
  await form.getByRole('button', { name: 'Cancel the rest' }).click();
  await expect(
    form.getByRole('button', { name: '1 field still missing' }),
  ).toBeVisible();
  await form
    .getByLabel('Reason')
    .fill('The customer keeps what was delivered.');
  await form.getByRole('button', { name: 'Cancel the rest' }).click();
  await expect(page.getByRole('heading', { name: 'Reductions' })).toBeVisible();
  // Every line goes to what shipped: Sales gets no line list.
  expect(state.remainderPosts).toHaveLength(1);
  expect(state.remainderPosts[0]).toMatchObject({
    expected_revision: 2,
    reason: 'The customer keeps what was delivered.',
  });
  expect(state.remainderPosts[0]).not.toHaveProperty('lines');
  await expect(page.locator('#sales-order-facts')).toContainText(
    /Linear module\s*4\sEA → 1\sEA\s*Frame kit \(removed\)\s*2\sEA → 0\sEA/,
  );
  // Shipped now: the step names who shipped, as Inventory recorded it.
  await expect(tasks).toContainText('by Sam Example');
  await expect(page.getByRole('button', { name: 'Deliver…' })).toHaveCount(0);
  // Nothing is open any more: the action goes and the flow reads reduced.
  await more.click();
  await expect(
    page.getByRole('button', { name: 'Edit details' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Cancel the rest' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(
    page
      .getByRole('link', { name: /Order · Reduced/ })
      .or(page.getByText('Reduced', { exact: true }))
      .first(),
  ).toBeVisible();
  const axe = await new AxeBuilder({ page })
    .include('#sales-order-facts')
    .analyze();
  expect(axe.violations).toEqual([]);
  // The single remaining line reads its reservation; nothing else is called.
  expect(
    unexpected.filter(
      (call) => !call.startsWith('GET /v1/inventory/reservations/'),
    ),
  ).toEqual([]);
});

test('fixture: a removed line keeps the name Sales saved with the reduction', async ({
  page,
  baseURL,
}) => {
  const { state } = await serve(page, baseURL, reader);
  state.reduced = reducedOrder;
  await visit(page, detail);
  await expect(page.locator('#sales-order-facts')).toContainText(
    /Frame kit \(removed\)\s*2\sEA → 0\sEA/,
  );
});
