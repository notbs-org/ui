import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  assemblyOrderId,
  assemblyPermissions,
  createAssemblyScenario,
} from '../scripts/mock/assembly.mjs';
import { openFixtureWorkspace, scope } from './support/fixture';
import {
  openWorkspaceSearch,
  searchThisPage,
  workspaceSearchDialog,
} from './support/workspace-search';

// Own assembly to order (core#854): an order line with a released BOM gets
// an assembly order, its pieces are reported finished and ship with the
// serial numbers assembly gave them. Synthetic data only.
const actor = 'b068aac8-d2e9-4eba-bd35-d0fbadc70d34';
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const orderPage = `/sales/orders/${assemblyOrderId}?${query}`;
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

async function serve(
  page: Page,
  baseURL: string | undefined,
  { assembly = true, more = [] as string[] } = {},
) {
  const scenario = createAssemblyScenario(actor, 'Sam Example', {
    assembly,
  });
  const writes: string[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'sales.order.read',
      'procurement.purchase-order.read',
      ...assemblyPermissions,
      ...more,
    ],
    (route, url) => {
      const request = route.request();
      const method = request.method();
      if (
        url.pathname === '/v1/registry/functions' &&
        more.includes('manufacturing.workload.read')
      )
        return route.fulfill({ json: { revision: 1, workload: true } });
      if (
        method === 'GET' &&
        [
          '/v1/sales/order-directory',
          '/v1/sales/order-directory/combined',
        ].includes(url.pathname)
      ) {
        const wanted = url.searchParams.get('order_id');
        const items =
          !wanted || wanted === assemblyOrderId
            ? [
                url.pathname.endsWith('combined')
                  ? { kind: 'legacy', ...scenario.entry }
                  : scenario.entry,
              ]
            : [];
        return route.fulfill({ json: { items, next_after: null } });
      }
      const body = request.postData() ? request.postDataJSON() : undefined;
      const result = scenario.handle(
        method,
        url.pathname,
        url.searchParams,
        body,
      );
      if (!result) return route.fulfill({ status: 404 });
      if (method === 'POST' || method === 'PUT') writes.push(url.pathname);
      return route.fulfill({
        status: result.status,
        contentType: result.problem
          ? 'application/problem+json'
          : 'application/json',
        body: JSON.stringify(result.json),
      });
    },
  );
  return { scenario, writes };
}

async function createAssembly(page: Page) {
  await visit(page, orderPage);
  const section = page.getByRole('region', { name: 'Assembly' });
  await expect(section).toContainText('2 to assemble');
  // One click on the order's primary action, then confirm.
  await page
    .getByRole('region', { name: /^Status/ })
    .getByRole('button', { name: 'Create assembly' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Pieces to assemble')).toHaveValue('2');
  await dialog.getByRole('button', { name: 'Create assembly' }).click();
  await expect(section).toContainText('Assembly order AO-00000001 created.');
  await expect(
    section.getByRole('link', { name: 'AO-00000001' }),
  ).toBeVisible();
  await expect(section).toContainText('0 of 2 finished');
}

async function reportFinished(page: Page, pieces?: string) {
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Report finished' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Serial numbers')).toHaveValue('automatic');
  if (pieces) await dialog.getByLabel('Finished pieces').fill(pieces);
  await dialog.getByRole('button', { name: 'Report finished' }).click();
  return dialog;
}

test('fixture: create the assembly from the order line in one click and a confirmation', async ({
  page,
  baseURL,
}) => {
  const { writes } = await serve(page, baseURL);
  await createAssembly(page);
  expect(writes).toEqual(['/v1/manufacturing/assembly-orders']);
  // The order line and the work steps show the assembly.
  await expect(
    page.getByRole('navigation', { name: 'Sales order navigation' }),
  ).toContainText('Assembly');
  await expect(page.getByRole('main')).toContainText(
    /AO-00000001\s*0 of 2 finished/,
  );
  expect(
    (await new AxeBuilder({ page }).include('nabs-order-assembly').analyze())
      .violations,
  ).toEqual([]);
});

for (const built of [false, true])
  test(`fixture: when parts are missing, the card ${built ? 'builds' : 'orders'} them as its next step says`, async ({
    page,
    baseURL,
  }) => {
    await serve(page, baseURL, {
      more: [
        'inventory.reservation.read',
        'master-data.article.read',
        'master-data.partner.read',
        'procurement.purchase-order.draft.write',
      ],
    });
    await page.route('**/v1/sales/stage/sales-order/*', (route) =>
      route.fulfill({
        json: {
          stages: [],
          item: {
            record: {
              kind: 'sales-order',
              id: assemblyOrderId,
              number: 'SO-00000012',
            },
            title: 'Synthetic Customer',
            stage: 'procurement',
            severity: 'blocked',
            reasons: [
              {
                severity: 'blocked',
                key: 'sales-order.reason.parts-missing',
                params: { missing_parts: '1' },
                text: '1 article is neither in stock nor ordered',
              },
            ],
            next_step: {
              key: 'sales-order.next.order-part',
              params: { sku: 'SPR-2005', missing: '1', more_parts: '0' },
              text: 'Order 1 x SPR-2005',
            },
            file: `/v1/sales/orders/${assemblyOrderId}/file`,
          },
        },
      }),
    );
    // A missing assembly the company builds itself is never bought.
    if (built)
      await page.route(
        '**/v1/manufacturing/assemblable-articles?*',
        (route) => {
          const skus = new URL(route.request().url()).searchParams.get('skus');
          return route.fulfill({
            json: {
              items: (skus ?? '').split(',').map((sku) => ({
                sku,
                assemblable: true,
                revisions: ['A'],
              })),
            },
          });
        },
      );
    await createAssembly(page);
    const risk = page.locator('nabs-order-risk');
    await expect(risk).toContainText('Next step: Order 1 × SPR-2005');
    if (built) {
      await risk.getByRole('button', { name: 'Build the assemblies' }).click();
      const part = page.getByRole('listitem').filter({ hasText: 'SPR-2005' });
      await expect(part.first()).toContainText('You build it yourself');
      await expect(
        part
          .first()
          .getByRole('link', { name: 'Build for stock', exact: true }),
      ).toHaveAttribute('href', /sku=SPR-2005&revision=A&quantity=1/);
      await expect(
        page.getByRole('button', { name: 'Order the missing parts' }),
      ).toHaveCount(0);
      return;
    }
    await risk.getByRole('button', { name: 'Order the missing parts' }).click();
    await expect(page.locator('#order-purchasing-proposal')).toBeInViewport();
  });

test('fixture: the delivery date of an own build leads to its assembly, never to buying it', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, {
    more: ['master-data.article.read', 'master-data.partner.read'],
  });
  const pieces = { value: '2', unit: 'EA' };
  await page.route('**/delivery-date-proposal', (route) => {
    const line = {
      line_id: '00000000-0000-4000-8000-000000028501',
      sku: 'NM-FILLER',
      product_revision: 'A',
      name: 'Filling machine FM-200',
      quantity: pieces,
      delivery_date: '2027-01-12',
      unknown: null,
      sources: [
        {
          source: 'build',
          quantity: pieces,
          date: '2027-01-12',
          product_revision: 'A',
          lead_time_days: 2,
          parts_date: '2027-01-10',
          latest_part: { sku: 'NM-SPRING' },
        },
      ],
    };
    return route.fulfill({
      json: {
        sales_order_id: assemblyOrderId,
        sales_revision: 2,
        blocked: false,
        today: '2026-12-22',
        delivery_date: '2027-01-12',
        lines: [line],
      },
    });
  });
  await visit(page, `${orderPage}#sales-order-delivery-date`);
  const panel = page.locator('#sales-order-delivery-date');
  await expect(panel).toContainText('The assembly still has to be planned');
  await expect(panel).not.toContainText('to buy from');
  await panel.getByRole('button', { name: 'Create assembly' }).click();
  await expect(
    page.getByRole('dialog').getByLabel('Pieces to assemble'),
  ).toHaveValue('2');
});

test('fixture: a partial completion names the missing part, then reports what the components allow', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL);
  await createAssembly(page);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { name: 'AO-00000001', level: 1 }),
  ).toBeVisible();
  const components = main.getByRole('table', { name: 'Components' });
  await expect(components.getByRole('row', { name: /SPR-2005/ })).toContainText(
    /2\s*4\s*3\s*1\s*0/,
  );
  await expect(main).toContainText('Not in stock yet: 1 × SPR-2005.');
  // One piece can be built already, so building is the current step.
  await expect(main.locator('[aria-current="step"]').last()).toHaveText(
    'Build and report',
  );
  await expect(
    main.getByRole('listitem').filter({ hasText: 'Parts missing · 1 of 2' }),
  ).toContainText('Needs a look');
  await expect(
    main.getByRole('link', { name: 'What is missing' }),
  ).toHaveAttribute(
    'href',
    `/sales/orders/${assemblyOrderId}?${query}#order-purchasing`,
  );

  await main.getByRole('button', { name: 'Report finished' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Finished pieces')).toHaveValue('1');
  await expect(dialog).toContainText('The reserved components allow 1 of 2.');
  await dialog.getByLabel('Finished pieces').fill('2');
  await dialog.getByRole('button', { name: 'Report finished' }).click();
  await expect(dialog).toContainText('Missing: 1 × SPR-2005.');
  await dialog.getByLabel('Finished pieces').fill('1');
  await dialog.getByRole('button', { name: 'Report finished' }).click();
  await expect(dialog).toBeHidden();
  await expect(main).toContainText('Reported finished: 1 EA.');
  await expect(main).toContainText('1 of 2 finished');
  await expect(main).toContainText('NM-FILLER-000001');
});

test('fixture: a machine is finished without its last part, which is fitted later', async ({
  page,
  baseURL,
}) => {
  const { scenario } = await serve(page, baseURL);
  await createAssembly(page);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Report finished' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Finished pieces').fill('2');
  await dialog.getByRole('button', { name: 'Report finished' }).click();
  await expect(dialog).toContainText('Missing: 1 × SPR-2005.');
  await dialog.getByRole('button', { name: 'Finish anyway' }).click();
  await expect(dialog).toBeHidden();
  await expect(main).toContainText('2 of 2 finished');
  await expect(main).toContainText('To be fitted later: 1 × SPR-2005.');
  await expect(main).toContainText('Parts to follow');
  await expect(main.getByRole('link', { name: 'Deliver…' })).toBeVisible();
  const fit = main.getByRole('button', { name: 'Parts fitted' });
  await expect(fit).toHaveCount(0);

  scenario.receive('SPR-2005', 1);
  await visit(page, orderPage);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  await fit.click();
  await expect(main).toContainText('Fitted and booked out.');
  await expect(main).not.toContainText('To be fitted later');
  await expect(fit).toHaveCount(0);
});

test('fixture: a product file starts while the machine is built and gets finished with it', async ({
  page,
  baseURL,
}) => {
  const { writes } = await serve(page, baseURL, {
    more: ['inventory.instance.read', 'inventory.instance.change'],
  });
  await createAssembly(page);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Start product file' }).click();
  await expect(page).toHaveURL(/\/delivered-units\/NM-FILLER-000001/);
  expect(writes.at(-1)).toMatch(/\/assembly-orders\/[^/]+\/units$/);

  await page.goBack();
  const files = main.getByRole('region', { name: 'Product files' });
  await expect(
    files.getByRole('link', { name: /NM-FILLER-000001/ }),
  ).toBeVisible();
  await reportFinished(page);
  await expect(main).toContainText('1 of 2 finished');
  await expect(
    files.getByRole('link', { name: /NM-FILLER-000001/ }),
  ).toHaveCount(1);
});

test('fixture: once the spring arrives the rest is reported finished', async ({
  page,
  baseURL,
}) => {
  const { scenario } = await serve(page, baseURL);
  await createAssembly(page);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  const main = page.getByRole('main');
  await (await reportFinished(page)).waitFor({ state: 'hidden' });
  await expect(main).toContainText('1 of 2 finished');
  // Goods receipt of the spring; open the assembly order again.
  scenario.receive('SPR-2005', 1);
  await visit(page, orderPage);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  await expect(main).toContainText('1 of 2 finished');
  await expect(main).not.toContainText('Not in stock yet');
  await reportFinished(page);
  await expect(main).toContainText('2 of 2 finished');
  await expect(main).toContainText(
    'Everything is finished; what the order needs is reserved for it and ready to ship.',
  );
  await expect(
    main.getByRole('button', { name: 'Report finished' }),
  ).toHaveCount(0);
  await expect(main.getByRole('link', { name: 'Deliver…' })).toHaveAttribute(
    'href',
    `/sales/orders/${assemblyOrderId}?${query}#sales-order-shipping`,
  );
});

test('fixture: the shipment proposes the serial numbers of the assembled machines', async ({
  page,
  baseURL,
}) => {
  const { scenario } = await serve(page, baseURL, {
    more: ['manufacturing.plan.read'],
  });
  const main = page.getByRole('main');
  await createAssembly(page);
  scenario.receive('SPR-2005', 1);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  await reportFinished(page, '2');
  await expect(main).toContainText('2 of 2 finished');

  await visit(page, orderPage);
  const section = page.getByRole('region', { name: /^Delivery/ });
  await section.getByRole('button', { name: 'Deliver…' }).click();
  const serials = section.getByRole('group', {
    name: /^Serial numbers for Filling machine FM-200/,
  });
  await expect(serials.getByLabel('Unit 1')).toHaveValue('NM-FILLER-000001');
  await expect(serials.getByLabel('Unit 2')).toHaveValue('NM-FILLER-000002');
  await section.getByRole('button', { name: 'Deliver now (2 EA)' }).click();
  await expect(section).toContainText('DN-00000041');

  // Nothing waits for the delivery any more.
  await visit(page, orderPage);
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  await expect(main).toContainText('2 of 2 finished');
  await expect(
    main
      .getByRole('navigation', { name: 'Sales order navigation' })
      .getByRole('listitem')
      .filter({ hasText: 'Delivery' }),
  ).toContainText('recorded as done');
  await expect(main).not.toContainText('ready to ship');
  await expect(
    main.getByRole('link', { name: 'v1.0', exact: true }),
  ).toHaveAttribute('href', /^\/manufacturing\/boms\/.+\/v1\.0\?/);
});

test('fixture: an order of trading goods shows nothing of assembly', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, { assembly: false });
  await visit(page, orderPage);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toContainText('SO-');
  // Quotation → Order → Reservation → Delivery → Invoice, no Assembly stage.
  const stages = page.getByRole('navigation', {
    name: 'Sales order navigation',
  });
  await expect(stages).toContainText('Delivery');
  await expect(stages).not.toContainText('Assembly');
  await expect(main.getByRole('region', { name: 'Assembly' })).toHaveCount(0);
  await expect(
    main.getByRole('button', { name: 'Create assembly' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Assembly orders', exact: true }),
  ).toHaveCount(0);
});

test('fixture: Administration → Companies switches own assembly on with one click', async ({
  page,
  baseURL,
}) => {
  const { writes } = await serve(page, baseURL, {
    assembly: false,
    more: ['manufacturing.plan.read'],
  });
  const sidebar = page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Assembly orders', exact: true });
  await visit(page, `/manufacturing/assembly-orders?${query}`);
  await expect(
    page.getByRole('navigation', { name: 'Modules' }).getByRole('link', {
      name: 'BOM Explorer',
    }),
  ).toBeVisible();
  await expect(sidebar).toHaveCount(0);
  // The company's settings: reached from the sidebar without a directory grant.
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Administration', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Companies', exact: true })
    .click();
  await expect(page).toHaveURL(/\/administration\/companies/);
  const setting = page.getByRole('region', {
    name: 'What do you use?',
  });
  const box = setting.getByRole('checkbox', {
    name: /^Manufacturing/,
  });
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(setting).toContainText('Saved.');
  await expect(box).toBeChecked();
  expect(writes).toEqual(['/v1/manufacturing/settings']);
  await visit(page, `/manufacturing/assembly-orders?${query}`);
  await expect(sidebar).toBeVisible();
  // The order now offers the assembly, and its process bar has the stage.
  await visit(page, orderPage);
  await expect(
    page
      .getByRole('region', { name: /^Status/ })
      .getByRole('button', { name: 'Create assembly' }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Sales order navigation' }),
  ).toContainText('Assembly');
});

test('fixture: an assembly order number opens the order from the search', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL);
  await createAssembly(page);
  await (await openWorkspaceSearch(page)).fill('ao-1');
  const hit = workspaceSearchDialog(page)
    .getByRole('group', { name: 'Assembly orders' })
    .getByRole('option');
  await expect(hit).toContainText('AO-00000001');
  await hit.click();
  await expect(page).toHaveURL(/\/manufacturing\/assembly-orders\//);
  await expect(page.getByRole('main')).toContainText('0 of 2 finished');
});

test('fixture: an assembly order number answered late does not leave the next page', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL);
  await createAssembly(page);
  await visit(page, `/manufacturing/assembly-orders?${query}`);
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  let answered = false;
  await page.route(
    '**/v1/manufacturing/assembly-orders?number=*',
    async (route) => {
      await held;
      await route.fallback();
      answered = true;
    },
  );
  const asked = page.waitForRequest(
    '**/v1/manufacturing/assembly-orders?number=*',
  );
  await searchThisPage(page, 'AO-1');
  await asked;
  await visit(page, `/?${query}`);
  await expect(page.getByRole('heading', { name: 'My tasks' })).toBeVisible();
  answer();
  await expect.poll(() => answered).toBe(true);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(`/?${query}`);
});

test('fixture: the notice about missing parts goes once their purchase order is issued', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, { more: ['procurement.purchase-order.issue'] });
  const each = (value: string) => ({ value, unit: 'EA' });
  const amount = { amount: '12.00', currency: 'EUR' };
  let purchase: Record<string, unknown> = {
    purchase_order_id: '00000000-0000-4000-8000-000000028590',
    purchase_order_number: null,
    sales_order_id: assemblyOrderId,
    revision: 1,
    state: 'draft',
    supplier: {
      id: '00000000-0000-4000-8000-000000028591',
      code: 'SUP-1',
      name: 'Springs Supply GmbH',
    },
    currency: 'EUR',
    total: amount,
    expected_date: '2027-01-05',
    due_date: '2027-01-05',
    due_date_source: 'expected',
    overdue: false,
    lines: [
      {
        line_id: '00000000-0000-4000-8000-000000028592',
        sku: 'SPR-2005',
        product_revision: 'A',
        name: 'Spring',
        quantity: each('1'),
        unit_price: { ...amount, per: each('1') },
        net: amount,
        lead_time_days: 5,
      },
    ],
    created_at: '2026-12-15T09:30:00Z',
    issued_at: null,
    cancellation: null,
  };
  await page.route('**/v1/procurement/order-purchase-orders**', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { items: [purchase], next_cursor: null } });
    purchase = {
      ...purchase,
      purchase_order_number: 'PO-00000042',
      revision: 2,
      state: 'issued',
      issued_at: '2026-12-16T08:00:00Z',
      issued_by: actor,
      issued_by_name: 'Sam Example',
    };
    return route.fulfill({ json: purchase });
  });
  await page.route('**/v1/sales/stage/sales-order/*', (route) => {
    const blocked = purchase['state'] === 'draft';
    return route.fulfill({
      json: {
        stages: [],
        item: {
          record: { kind: 'sales-order', id: assemblyOrderId },
          title: 'Synthetic Customer',
          stage: 'procurement',
          severity: blocked ? 'blocked' : 'ok',
          reasons: blocked
            ? [
                {
                  severity: 'blocked',
                  key: 'sales-order.reason.parts-missing',
                  params: { missing_parts: '1' },
                  text: '1 article is neither in stock nor ordered',
                },
              ]
            : [],
          file: `/v1/sales/orders/${assemblyOrderId}/file`,
        },
      },
    });
  });
  await visit(page, orderPage);
  const main = page.getByRole('main');
  const notice = main.getByRole('region', { name: /^Blocked/ });
  await expect(notice).toBeVisible();
  await main.getByRole('button', { name: 'Issue', exact: true }).click();
  await main.getByRole('button', { name: 'Issue this purchase order' }).click();
  await expect(main).toContainText('PO-00000042');
  await expect(notice).toBeHidden();
});

// The Virtual Factory finding: a machine reports pieces while the page is open.
async function openAssembly(
  page: Page,
  baseURL: string | undefined,
  ordered?: () => string,
) {
  const { scenario } = await serve(page, baseURL);
  await createAssembly(page);
  // The order's quantity was changed since.
  if (ordered)
    await page.route('**/v1/sales/order-directory**', (route) => {
      const { order } = scenario.entry as unknown as {
        order: { lines: { quantity: { value: string } }[] };
      };
      for (const { quantity } of order.lines) quantity.value = ordered();
      return route.fallback();
    });
  const created = scenario.handle(
    'GET',
    '/v1/manufacturing/assembly-orders',
    new URLSearchParams(),
    undefined,
  )!.json as { items: { id: string }[] };
  const path = `/v1/manufacturing/assembly-orders/${created.items[0]!.id}`;
  let reads = 0;
  let failing = false;
  await page.route(`**${path}`, (route) => {
    reads += 1;
    return failing ? route.fulfill({ status: 503 }) : route.fallback();
  });
  await page.clock.install();
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  const main = page.getByRole('main');
  await expect(main).toContainText('0 of 2 finished');
  await expect(main).toContainText('Not in stock yet: 1 × SPR-2005.');
  return {
    main,
    scenario,
    reads: () => reads,
    fail: (value: boolean) => (failing = value),
    /** Another person or a machine reports one piece. */
    machine: () =>
      expect(
        scenario.handle('POST', `${path}/completions`, new URLSearchParams(), {
          command_id: crypto.randomUUID(),
          quantity: { value: '1', unit: 'EA' },
        })!.status,
      ).toBe(201),
  };
}

test('fixture: pieces a machine reports appear by themselves until the order is finished', async ({
  page,
  baseURL,
}) => {
  const line = await openAssembly(page, baseURL);
  line.machine();
  await page.clock.runFor(5_000);
  await expect(line.main).toContainText('1 of 2 finished');
  // What stands beside the order follows: the serial number, the stock.
  await expect(line.main).toContainText('NM-FILLER-000001');
  await expect(line.main).toContainText('Parts missing · 0 of 1');

  // A failure in between keeps the last state; the next read goes on.
  line.fail(true);
  line.scenario.receive('SPR-2005', 1);
  line.machine();
  await page.clock.runFor(5_000);
  await expect(line.main).toContainText('1 of 2 finished');
  line.fail(false);
  await page.clock.runFor(5_000);
  await expect(line.main).toContainText('2 of 2 finished');
  await expect(line.main).not.toContainText('Not in stock yet');

  const finished = line.reads();
  await page.clock.runFor(20_000);
  expect(line.reads()).toBe(finished);
});

test('fixture: a hidden tab does not ask for the assembly order and catches up at once', async ({
  page,
  baseURL,
}) => {
  const line = await openAssembly(page, baseURL);
  const show = (state: 'hidden' | 'visible') =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => value,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await show('hidden');
  const before = line.reads();
  line.machine();
  await page.clock.runFor(20_000);
  expect(line.reads()).toBe(before);
  await show('visible');
  await expect(line.main).toContainText('1 of 2 finished');
});

test('fixture: an open entry stays as it is while a machine reports, and is repeated with its command ID', async ({
  page,
  baseURL,
}) => {
  const line = await openAssembly(page, baseURL);
  const commands: string[] = [];
  await page.route('**/completions', (route) => {
    commands.push(route.request().postDataJSON().command_id);
    return route.abort();
  });
  await line.main.getByRole('button', { name: 'Report finished' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Finished pieces').fill('1');
  await dialog.getByLabel('Serial numbers').fill('SYN-77');
  const report = dialog.getByRole('button', { name: 'Report finished' });
  await report.click();
  await expect(report).toBeEnabled();
  const before = line.reads();
  line.machine();
  await page.clock.runFor(20_000);
  expect(line.reads()).toBe(before);
  await expect(dialog.getByLabel('Finished pieces')).toHaveValue('1');
  await expect(dialog.getByLabel('Serial numbers')).toHaveValue('SYN-77');
  await report.click();
  await expect.poll(() => commands.length).toBe(2);
  expect(commands[1]).toBe(commands[0]);
  await expect(report).toBeEnabled();

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(line.main).toContainText('1 of 2 finished');
});

// The Virtual Factory finding: the order changes while it is being built.
test('fixture: an assembly order says when its order needs more or fewer pieces', async ({
  page,
  baseURL,
}) => {
  let pieces = '1';
  const line = await openAssembly(page, baseURL, () => pieces);
  await expect(line.main).toContainText(
    'The order needs only 1. Built or planned beyond that: 1.',
  );
  // Sales changes the quantity while the page is open.
  pieces = '3';
  await page.clock.runFor(5_000);
  await expect(line.main).toContainText(
    'The order needs 3. Built or planned so far: 2.',
  );
  await expect(line.main).not.toContainText('Order quantity changed');
  pieces = '1';
  await visit(page, orderPage);
  const assembly = page.getByRole('region', { name: 'Assembly' });
  await expect(assembly).toContainText('The order needs only 1.');

  pieces = '3';
  await page.clock.runFor(15_000);
  await expect(assembly).not.toContainText('Order quantity changed');
  line.scenario.receive('SPR-2005', 1);
  line.machine();
  line.machine();
  await page.getByRole('link', { name: 'AO-00000001' }).first().click();
  await expect(line.main).toContainText(
    'The order needs 3. Built or planned so far: 2.',
  );
  await expect(line.main).not.toContainText('ready to ship');
  await expect(line.main).toContainText('Order quantity changed');
  // Two pieces right after each other are one line with both numbers.
  const finished = line.main.getByRole('listitem').filter({
    hasText: 'NM-FILLER-000001',
  });
  await expect(finished.first()).toContainText('NM-FILLER-000002');
});

// The Virtual Factory again: the customer wants fewer, so fewer are built.
test('fixture: the rest of an assembly order is not built any more', async ({
  page,
  baseURL,
}) => {
  let pieces = '2';
  const line = await openAssembly(page, baseURL, () => pieces);
  line.machine();
  pieces = '1';
  await page.clock.runFor(5_000);
  await expect(line.main).toContainText('The order needs only 1.');
  const open = line.main.getByRole('button', {
    name: 'Stop building the rest',
  });
  await open.click();
  const dialog = page.getByRole('dialog');
  const total = dialog.getByLabel('Pieces in all');
  // What the order needs is proposed; what is finished stays.
  await expect(total).toHaveValue('1');
  await expect(dialog).toContainText('1 finished, 2 planned.');
  const confirm = dialog.getByRole('button', {
    name: 'Stop building the rest',
  });
  await total.fill('0');
  await confirm.click();
  await expect(dialog).toContainText('Enter whole pieces from 1 to 1.');
  await total.fill('1');
  await confirm.click();
  await expect(line.main).toContainText('It now builds 1 in all.');
  await expect(line.main).toContainText('1 of 1 finished');
  await expect(line.main).not.toContainText('The order needs only');
  await expect(open).toHaveCount(0);
});

test('fixture: a piece reported by mistake is taken back and finished again', async ({
  page,
  baseURL,
}) => {
  const line = await openAssembly(page, baseURL);
  line.machine();
  await page.clock.runFor(5_000);
  await expect(line.main).toContainText('1 of 2 finished');
  const undo = line.main.getByRole('button', { name: /^Take back the report/ });
  await undo.click();
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Take back' });
  // The only serial number is chosen already; a reason is needed.
  await expect(dialog.getByRole('checkbox')).toBeChecked();
  await confirm.click();
  await expect(dialog).toContainText('Enter a reason.');
  await dialog.getByLabel('Reason').fill('Counted twice');
  await confirm.click();
  await expect(line.main).toContainText('Taken back: 1 EA.');
  await expect(line.main).toContainText('0 of 2 finished');
  // The report stays, with the take-back next to it.
  await expect(line.main).toContainText('Counted twice');
  await expect(undo).toHaveCount(0);

  line.machine();
  await page.clock.runFor(5_000);
  await expect(line.main).toContainText('1 of 2 finished');
  // A delivered piece is not taken back; the refusal says what to do.
  await page.route('**/take-backs', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/problem+json',
      json: { code: 'inventory_refused', reason: 'already_shipped' },
    }),
  );
  await undo.click();
  await dialog.getByLabel('Reason').fill('Counted twice');
  await confirm.click();
  await expect(dialog).toContainText('If pieces came back, correct the stock');
});

test('fixture: an assembly order without a finished piece is dropped', async ({
  page,
  baseURL,
}) => {
  const line = await openAssembly(page, baseURL);
  await line.main
    .getByRole('button', { name: 'Stop building the rest' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Pieces in all')).toHaveValue('0');
  await expect(dialog).toContainText(
    'With 0 pieces the assembly order is cancelled.',
  );
  await dialog.getByRole('button', { name: 'Stop building the rest' }).click();
  await expect(line.main).toContainText('The assembly order is cancelled.');
  await expect(line.main).toContainText('nothing more is assembled');
  await expect(
    line.main.getByRole('button', { name: 'Report finished' }),
  ).toHaveCount(0);
  // The order can have its pieces assembled anew.
  await visit(page, orderPage);
  await expect(page.getByRole('region', { name: 'Assembly' })).toContainText(
    '2 to assemble',
  );
});

// Werkpost, 28 December: the lines followed a changed quantity, the parts of
// the page below them did not.
test('fixture: what is missing and the supply follow a changed order quantity', async ({
  page,
  baseURL,
}) => {
  const { scenario } = await serve(page, baseURL);
  const { order } = scenario.entry as unknown as {
    order: { revision: number; lines: { quantity: { value: string } }[] };
  };
  const ea = (value: number) => ({ value: String(value), unit: 'EA' });
  // Inventory hears of the change a moment after Sales.
  let known = { revision: 2, pieces: 2 };
  const first = scenario.handle(
    'GET',
    `/v1/procurement/sales-orders/${assemblyOrderId}/availability`,
    new URLSearchParams(),
    undefined,
  )!.json as { parts: { line_ids: string[] }[] };
  const lineId = first.parts[0]!.line_ids[0]!;
  await page.route('**/v1/procurement/sales-orders/*/availability', (route) =>
    route.fulfill({
      json: {
        ...first,
        sales_revision: known.revision,
        parts: [
          {
            ...first.parts[0],
            needed: ea(known.pieces),
            missing: ea(known.pieces),
          },
        ],
      },
    }),
  );
  await page.route('**/v1/inventory/reservations/**', (route) =>
    route.fulfill({
      json: {
        order_id: assemblyOrderId,
        line_id: lineId,
        requested: String(known.pieces),
        reserved: '0',
        outstanding: String(known.pieces),
        ordered: String(known.pieces),
        shipped: '0',
        unit: 'EA',
      },
    }),
  );
  await page.clock.install();
  await visit(page, orderPage);
  const missing = page
    .locator('section:has(#order-purchasing)')
    .getByRole('row')
    .filter({ hasText: 'NM-FILLER' });
  const supply = page.getByRole('region', { name: 'Supply' });
  await expect(supply).toContainText(/Ordered by the customer\s*2/);

  await expect(missing).not.toContainText('6');

  order.revision = 3;
  order.lines[0]!.quantity.value = '6';
  await page.clock.runFor(15_500);
  known = { revision: 3, pieces: 6 };
  await page.clock.runFor(2_500);
  await expect(supply).toContainText(/Ordered by the customer\s*6/);
  await expect(missing).toContainText('6');
});

test('fixture: the open assembly orders say when they are due and what can be built', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL);
  await createAssembly(page);
  await visit(page, `/manufacturing/assembly-orders?${query}`);
  const row = page.getByRole('row', { name: /AO-00000001/ });
  await expect(row).toContainText('Can be built');
  await expect(row).toContainText('1 of 2');
  await expect(row).toContainText('2027');
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  if (process.env['SHOT'])
    await page.screenshot({
      path: `${process.env['SHOT']}list.png`,
      fullPage: true,
    });
  // Manufacturing searches, not the page.
  await searchThisPage(page, 'pump');
  await expect(page.getByRole('main')).toContainText(/No .*match/);
  await searchThisPage(page, 'filling');
  await expect(row).toBeVisible();
  await row.getByRole('link', { name: 'AO-00000001' }).click();
  await reportFinished(page);
  await expect(page.getByRole('main')).toContainText('1 of 2 finished');
  await visit(page, `/manufacturing/assembly-orders?${query}`);
  await expect(row).toContainText('Waiting for parts');
});

for (const state of ['to build', 'being built'] as const)
  test(`fixture: a missing part that is ${state} names the way there`, async ({
    page,
    baseURL,
  }) => {
    const { scenario } = await serve(page, baseURL);
    await page.route('**/v1/manufacturing/assemblable-articles?*', (route) => {
      const skus = new URL(route.request().url()).searchParams.get('skus');
      return route.fulfill({
        json: {
          items: (skus ?? '').split(',').map((sku) => ({
            sku,
            assemblable: ['NM-FILLER', 'SPR-2005'].includes(sku),
            revisions: ['v1.0'],
          })),
        },
      });
    });
    await createAssembly(page);
    const own = '00000000-0000-4000-8000-000000028777';
    if (state === 'being built')
      await page.route(
        (url) =>
          url.pathname === '/v1/manufacturing/assembly-orders' &&
          url.searchParams.has('sales_order_id'),
        async (route) => {
          const json = scenario.handle(
            'GET',
            '/v1/manufacturing/assembly-orders',
            new URL(route.request().url()).searchParams,
            undefined,
          )?.json as { items: Record<string, unknown>[] };
          await route.fulfill({
            json: {
              ...json,
              items: [
                ...json.items,
                {
                  ...json.items[0],
                  id: own,
                  assembly_order_number: 'AO-00000002',
                  line_id: '00000000-0000-4000-8000-000000028602',
                  sku: 'SPR-2005',
                  article_name: 'Spring set',
                  quantity: { value: '1', unit: 'EA' },
                  completed: { value: '0', unit: 'EA' },
                  open: { value: '1', unit: 'EA' },
                },
              ],
            },
          });
        },
      );
    await page.getByRole('link', { name: 'AO-00000001' }).first().click();
    await reportFinished(page);
    const main = page.getByRole('main');
    await expect(main).toContainText('1 of 2 finished');
    await expect(
      state === 'being built'
        ? main.getByRole('link', { name: 'Open AO-00000002' })
        : main.getByRole('button', { name: /^Build beforehand/ }).first(),
    ).toBeVisible();
    await expect(
      main.getByRole('link', { name: 'What is missing' }),
    ).toHaveCount(0);
    // One highlighted action on the page.
    await expect(
      main.locator('[hlmBtn].bg-primary, .bg-primary[data-slot=button]'),
    ).toHaveCount(1);
    if (process.env['SHOT'])
      await page.screenshot({
        path: `${process.env['SHOT']}${state.replace(' ', '-')}.png`,
        fullPage: true,
      });
  });

test('fixture: finishing the last pieces asks about work steps nobody reported', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, {
    more: ['manufacturing.workload.read'],
  });
  let steps: Record<string, unknown>[] = [
    { id: crypto.randomUUID(), title: 'Milling', hours: '8', done: {} },
    {
      id: crypto.randomUUID(),
      title: 'Grinding',
      hours: '4',
      begun: { day: '2026-12-14' },
    },
    { id: crypto.randomUUID(), title: 'Measuring', hours: '2' },
  ];
  await createAssembly(page);
  const link = page
    .getByRole('region', { name: 'Assembly' })
    .getByRole('link', { name: 'AO-00000001' });
  const id = /assembly-orders\/([0-9a-f-]{36})/.exec(
    (await link.getAttribute('href')) ?? '',
  )?.[1];
  await page.route('**/v1/manufacturing/workload', (route) =>
    route.fulfill({
      json: {
        today: '2026-12-16',
        weeks: [],
        groups: [],
        truncated: false,
        jobs: [
          {
            kind: 'order',
            id: assemblyOrderId,
            late: false,
            full_week: false,
            steps_from: 'person',
            revision: 1,
            steps,
            assembly_orders: [
              {
                id,
                number: 'AO-00000001',
                article: 'Filling machine',
                quantity: 2,
                completed: 0,
              },
            ],
          },
        ],
      },
    }),
  );
  await link.click();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Report finished' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Finished pieces').fill('2');
  await expect(dialog).toContainText(
    'Not reported as done yet: Grinding, Measuring. Finish anyway?',
  );
  await expect(
    dialog.getByRole('button', { name: 'Finish anyway' }),
  ).toBeEnabled();
  if (process.env['SHOT'])
    await page.screenshot({ path: `${process.env['SHOT']}steps-left.png` });
  // While pieces are left, only what nobody has begun is a question.
  await dialog.getByLabel('Finished pieces').fill('1');
  await expect(dialog).toContainText('Not reported as done yet: Measuring.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  // Whoever reports no steps at all is not asked.
  steps = steps.map(({ id, title, hours }) => ({ id, title, hours }));
  await main.getByRole('button', { name: 'Report finished' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Report finished' }),
  ).toBeEnabled();
  await expect(dialog).not.toContainText('Not reported as done yet');
});
