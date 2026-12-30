import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { recordTitle, recordVariant } from '../src/record-texts';
import { setWorkspaceLanguage } from './support/workspace-preferences';
import { openFixtureWorkspace, scope } from './support/fixture';

// The generic board and record file with the customer order adapter
// (core#821, ui#520), from the owner contracts record-stage-v1 and
// record-timeline-v1. Synthetic data only.
const orderId = '6d1f1d3e-4b8c-4f0a-9a51-2f6f1b0c0a12';
const otherId = '6d1f1d3e-4b8c-4f0a-9a51-2f6f1b0c0a13';
const purchase = {
  kind: 'order-purchase-order',
  id: '0b7a3c2e-5d4f-4e7a-8c1b-9e2d3f4a5b6c',
  number: 'PO-00000007',
};
const order = { kind: 'sales-order', id: orderId, number: 'SO-00000012' };
const columns = [
  ['received', 'Order received', 0],
  ['procurement', 'Procurement', 1],
  // A stage this UI has no words or icon for still shows the owner's text.
  ['commissioning', 'Commissioning', 1],
  ['done', 'Done', 0],
] as const;
const stages = columns.map(([id, text]) => ({
  id,
  key: `sales-order.stage.${id}`,
  text,
}));
const blocked = {
  record: order,
  title: 'Synthetic Customer',
  subtitle: 'Linear axis LA-800',
  stage: 'procurement',
  severity: 'blocked',
  reasons: [
    {
      severity: 'blocked',
      key: 'sales-order.reason.missing-parts',
      params: { parts: '1' },
      text: '1 articles are neither in stock nor ordered',
    },
    {
      severity: 'at_risk',
      key: 'sales-order.reason.supply-after-due',
      params: {
        purchase_order: 'PO-00000007',
        supply_date: '2027-01-10',
        due_date: '2027-01-05',
      },
      text: 'Purchase order PO-00000007 arrives 2027-01-10 after the delivery date 2027-01-05',
      record: purchase,
    },
  ],
  due: '2027-01-05',
  progress: { done: 8, total: 12 },
  file: `/v1/sales/orders/${orderId}/file`,
  next_step: {
    key: 'sales-order.next.expedite-purchase-order',
    params: {
      purchase_order: 'PO-00000007',
      supplier: 'Synthetic Parts',
      supply_date: '2027-01-10',
      due_date: '2027-01-05',
    },
    text: 'Ask Synthetic Parts to deliver PO-00000007 by 2027-01-05 instead of 2027-01-10, or agree a later delivery date with the customer',
    record: purchase,
  },
};
const fine = {
  record: { kind: 'sales-order', id: otherId, number: 'SO-00000013' },
  title: 'Other Customer',
  stage: 'commissioning',
  severity: 'ok',
  reasons: [
    {
      severity: 'ok',
      key: 'sales-order.reason.date-unchecked',
      params: {},
      text: 'Whether the delivery date holds could not be checked',
    },
  ],
  due: '2027-02-01',
  due_unchecked: true,
  file: `/v1/sales/orders/${otherId}/file`,
};
const board = {
  kind: 'sales-order',
  columns: columns.map(([id, text, count]) => ({
    id,
    key: `sales-order.stage.${id}`,
    text,
    count,
  })),
  summary: { ok: 1, at_risk: 0, blocked: 1, unchecked: 1 },
  items: [blocked, fine],
  truncated: false,
  incomplete: [],
};
const file = {
  record: order,
  entries: [
    {
      id: `order-purchase-order:${purchase.id}:confirmed`,
      at: '2026-12-16T10:42:00Z',
      record: purchase,
      source: 'supplier_confirmation',
      actor: {
        id: '3f6c1a2b-7d8e-4f90-a1b2-c3d4e5f6a7b8',
        name: 'Alex Example',
      },
      title: {
        key: 'order-purchase-order.confirmed',
        params: {
          supplier: 'Synthetic Parts',
          delivery_date: '2026-12-21',
          expected_date: '2026-12-18',
        },
        text: 'Synthetic Parts confirmed delivery for 2026-12-21 (expected 2026-12-18)',
      },
      refs: [{ kind: 'sales-order', id: orderId }],
      attachments: [],
      severity: 'warning',
    },
    {
      id: `sales-order:${orderId}:legacy`,
      at: '2026-12-15T08:00:00Z',
      record: order,
      source: 'something-new',
      title: { key: 'sales-order.unknown', params: {}, text: 'Imported fact' },
      refs: [],
      attachments: [],
      severity: 'info',
    },
    {
      id: `sales-order:${orderId}:confirmed`,
      at: '2026-12-14T08:15:00Z',
      record: order,
      source: 'user',
      title: {
        key: 'sales-order.confirmed',
        params: { number: 'SO-00000012' },
        text: 'Order SO-00000012 confirmed',
      },
      refs: [],
      attachments: [
        {
          name: 'SO-00000012.pdf',
          media_type: 'application/pdf',
          href: `/v1/sales/orders/${orderId}/pdf`,
        },
      ],
      severity: 'info',
    },
  ],
  links: [
    {
      record: purchase,
      state: 'issued',
      timeline: `/v1/procurement/timeline/order-purchase-order/${purchase.id}`,
    },
  ],
  incomplete: ['documents', 'sales-quotation'],
};

async function serve(
  page: Page,
  baseURL: string | undefined,
  items: object[] = board.items,
) {
  const reads: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read', 'documents.mail.read'],
    (route, url) => {
      if (route.request().method() !== 'GET') return undefined;
      const path = url.pathname;
      reads.push(path);
      if (path === '/v1/sales/board/sales-order')
        return route.fulfill({ json: { ...board, items } });
      if (path === `/v1/sales/stage/sales-order/${orderId}`)
        return route.fulfill({
          json: { stages, item: blocked, incomplete: [] },
        });
      if (path === `/v1/sales/orders/${orderId}/file`)
        return route.fulfill({ json: file });
      if (path === '/v1/sales/order-directory')
        return route.fulfill({ json: { items: [], next_after: null } });
      return undefined;
    },
  );
  return { reads, unexpected };
}

const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

test('fixture: the order board shows the owner columns and opens the order file', async ({
  page,
  baseURL,
}) => {
  const { reads, unexpected } = await serve(page, baseURL);
  await visit(page, '/order-flow');
  const main = page.getByRole('main');
  const columnsList = main.getByRole('list', { name: 'Order flow' });
  await expect(
    columnsList.getByRole('heading', { name: /Commissioning\s*1/ }),
  ).toBeVisible();
  await expect(
    columnsList.getByRole('heading', { name: /Procurement\s*1/ }),
  ).toBeVisible();
  const card = columnsList.getByRole('link', { name: /SO-00000012/ });
  await expect(card).toContainText('Parts missing');
  await expect(card).toContainText('8/12');
  // Nobody could look at the parts of the other one: that is no all-clear.
  await expect(
    columnsList.getByRole('link', { name: /SO-00000013/ }),
  ).toContainText('Date not checked');

  const unchecked = main.getByRole('button', { name: '1 with unchecked date' });
  await unchecked.click();
  await expect(columnsList.getByRole('link')).toHaveCount(1);
  await expect(columnsList.getByRole('link')).toContainText('SO-00000013');
  await unchecked.click();

  // "Blocked" narrows the board to the blocked order.
  await main.getByRole('button', { name: '1 blocked' }).click();
  await expect(columnsList.getByRole('link')).toHaveCount(1);
  await main.getByRole('button', { name: '1 blocked' }).click();
  await expect(columnsList.getByRole('link')).toHaveCount(2);

  // "Held up by" keeps the orders that area has to act on.
  const heldUpBy = main.getByLabel('Held up by');
  await heldUpBy.selectOption('purchasing');
  await expect(columnsList.getByRole('link')).toHaveCount(1);
  await expect(main).toContainText(/1 order(?!s)/);
  await heldUpBy.selectOption('sales');
  await expect(columnsList.getByRole('link')).toHaveCount(0);
  await heldUpBy.selectOption('all');
  await expect(columnsList.getByRole('link')).toHaveCount(2);

  await main.getByRole('button', { name: 'List' }).click();
  const table = main.getByRole('table', { name: 'Order flow' });
  await expect(table.getByRole('row', { name: /SO-00000013/ })).toContainText(
    'Commissioning',
  );
  await main.getByRole('button', { name: 'Board' }).click();

  // The hover card reads the file only when it opens.
  expect(reads).not.toContain(`/v1/sales/orders/${orderId}/file`);
  await card.hover();
  await expect(page.getByText('Latest entries')).toBeVisible();
  await expect(
    page.locator('hlm-hover-card-content').getByText('Delivery date confirmed'),
  ).toBeVisible();
  await page.mouse.move(1, 1);

  await card.click();
  await expect(page).toHaveURL(
    new RegExp(
      `/sales/orders/${orderId}/file\\?tenant=${scope.tenant_id}&organization=${scope.organization_id}$`,
    ),
  );
  await expect(page.getByText('Blocked').first()).toBeVisible();
  const timeline = main.getByRole('tabpanel');
  await expect(timeline).toContainText('Delivery date confirmed');
  await expect(timeline).toContainText(
    'Synthetic Parts · Dec 18, 2026 → Dec 21, 2026',
  );
  // Unknown keys and sources show the owner's text, never a guess.
  await expect(timeline).toContainText('Imported fact');
  await expect(timeline).toContainText('Source: Source not recorded');
  await expect(timeline).toContainText(
    'Some parts could not be read (Documents)', // no right to read quotations
  );
  await expect(main).toContainText(
    'Purchase order PO-00000007 is expected on Jan 10, 2027, after the delivery date Jan 5, 2027.',
  );
  await expect(main).toContainText(
    '1 article is neither in stock nor ordered.',
  );
  await expect(
    main.getByRole('link', { name: 'PO-00000007' }).first(),
  ).toBeVisible();
  await expect(
    main.getByRole('navigation', { name: 'Sales order navigation' }),
  ).toContainText('Commissioning');

  await main.getByRole('tab', { name: /Documents/ }).click();
  await expect(main.getByRole('tabpanel')).toContainText('SO-00000012.pdf');

  // Colours are read once transitions (a tab switch) have finished.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map(({ finished }) => finished)),
  );
  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);
  expect(unexpected).toEqual([]);
});

const documentId = '4f5a6b7c-8d9e-4f0a-9b1c-2d3e4f5a6b7c';
const receiptId = '3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b';
const laterReceiptId = '3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6c';
const receiptEntry = {
  id: `goods-receipt:${laterReceiptId}:received`,
  at: '2026-12-16T15:20:00Z',
  record: { kind: 'goods-receipt', id: laterReceiptId },
  source: 'user',
  title: {
    key: 'goods-receipt.received',
    params: {
      purchase_order: 'PO-00000007',
      lines: '2 x BRG-6204',
      complete: 'true',
    },
    text: 'Goods received for PO-00000007: 2 x BRG-6204',
  },
  refs: [purchase, { kind: 'sales-order', id: orderId }],
  attachments: [],
  severity: 'info',
};
const grantId = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';
const signedPdf = Buffer.from('%PDF-1.4\n% synthetic signed order\n%%EOF\n');
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const linkedFile = {
  ...file,
  links: [receiptId, laterReceiptId].map((id) => ({
    record: { kind: 'goods-receipt', id },
    timeline: `/v1/inventory/timeline/goods-receipt/${id}`,
  })),
  entries: [
    receiptEntry,
    {
      id: `goods-receipt:${receiptId}:received`,
      at: '2026-12-16T14:05:00Z',
      record: { kind: 'goods-receipt', id: receiptId },
      source: 'user',
      actor: {
        id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
        name: 'Sam Example',
      },
      title: {
        key: 'goods-receipt.received',
        params: {
          purchase_order: 'PO-00000007',
          lines: '4 x BRG-6204',
          complete: 'false',
          reserved: '4',
        },
        text: 'Goods received for PO-00000007: 4 x BRG-6204 (partly)',
      },
      refs: [purchase, { kind: 'sales-order', id: orderId }],
      attachments: [],
      severity: 'info',
    },
    {
      id: `document:${documentId}:linked`,
      at: '2026-12-15T09:00:00Z',
      record: { kind: 'document', id: documentId },
      source: 'document',
      actor: { id: '3f6c1a2b-7d8e-4f90-a1b2-c3d4e5f6a7b8' },
      title: {
        key: 'document.linked',
        params: {
          title: 'Signed order',
          file_name: 'signed-order.pdf',
          version: '1',
        },
        text: 'Document added: Signed order',
      },
      refs: [order],
      attachments: [
        {
          name: 'signed-order.pdf',
          media_type: 'application/pdf',
          document_id: documentId,
        },
      ],
      severity: 'info',
    },
  ],
  incomplete: [],
};
const signedDocument = {
  document_id: documentId,
  title: 'Signed order',
  description: null,
  category: null,
  revision: 1,
  current: {
    version: 1,
    file_name: 'signed-order.pdf',
    media_type: 'application/pdf',
    size_bytes: signedPdf.length,
  },
  references: [
    { kind: 'sales-order', id: orderId, linked_at: '2026-12-15T09:00:00Z' },
  ],
  created_at: '2026-12-15T09:00:00Z',
  updated_at: '2026-12-15T09:00:00Z',
};

test('fixture: what the company assembles itself does not hang on Purchasing', async ({
  page,
  baseURL,
}) => {
  const assemble = (more_parts: string) => ({
    ...blocked,
    reasons: blocked.reasons.slice(0, 1),
    next_step: {
      key: 'sales-order.next.assemble-part',
      params: { sku: 'NM-1000', missing: '2', more_parts },
      text: 'Create the assembly order for 2 x NM-1000',
    },
  });
  await serve(page, baseURL, [
    assemble('0'),
    { ...assemble('1'), record: fine.record, title: fine.title },
  ]);
  await visit(page, '/order-flow');
  const main = page.getByRole('main');
  const cards = main
    .getByRole('list', { name: 'Order flow' })
    .getByRole('link');
  await expect(cards).toHaveCount(2);
  const heldUpBy = main.getByLabel('Held up by');
  await heldUpBy.selectOption('assembly');
  await expect(cards).toHaveCount(2);
  // Another part is missing too; it may have to be bought.
  await heldUpBy.selectOption('purchasing');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('SO-00000013');
});

test('texts: reasons and next steps read in whole sentences, singular and plural', () => {
  const missing = (parts: string) => ({
    key: 'sales-order.reason.missing-parts',
    params: { parts },
    text: `${parts} articles are neither in stock nor ordered`,
  });
  expect(recordTitle('de', missing('1'))).toBe(
    '1 Artikel ist weder am Lager noch bestellt.',
  );
  expect(recordTitle('de', missing('3'))).toBe(
    '3 Artikel sind weder am Lager noch bestellt.',
  );
  expect(
    recordTitle('de', {
      key: 'sales-order.reason.late',
      params: { due_date: '2027-01-05' },
      text: 'Delivery date 2027-01-05 has passed',
    }),
  ).toBe('Der Liefertermin 05.01. ist überschritten.');
  expect(recordTitle('en', missing('1'))).toBe(
    '1 article is neither in stock nor ordered.',
  );
  // A count that does not read falls back to the owner's text.
  expect(recordTitle('en', missing('some'))).toBe(
    'some articles are neither in stock nor ordered',
  );
  const part = (more: string) => ({
    key: 'sales-order.next.order-part',
    params: { sku: 'BRG-6204', missing: '4', more_parts: more },
    text: 'Order 4 x BRG-6204',
  });
  expect(recordTitle('de', part('0'))).toBe(
    '4 × BRG-6204 bestellen: weder reserviert noch bestellt. Bestellung aus dem Bestellvorschlag anlegen.',
  );
  expect(recordTitle('de', part('1'))).toMatch(/ 1 weiterer Artikel fehlt\.$/);
  expect(recordTitle('en', part('2'))).toMatch(
    / 2 more articles are missing\.$/,
  );
  // Without a supplier name the step still reads.
  expect(
    recordTitle('de', {
      key: 'sales-order.next.chase-purchase-order',
      params: {
        purchase_order: 'PO-00000007',
        supplier: '',
        supply_date: '2027-01-10',
      },
      text: 'Ask when PO-00000007 arrives',
    }),
  ).toBe(
    'Bei dem Lieferanten nachfragen, wann PO-00000007 kommt; sie war am 10.01. fällig.',
  );
  // A part on its way has a day; an overdue one only the day it was due.
  const late = (params: Record<string, string>) => ({
    key: 'sales-order.reason.assembly-after-due',
    params: {
      assembly_order: 'AO-00000012',
      ready_date: '2027-01-06',
      due_date: '2027-01-05',
      part: 'SPR-2005',
      purchase_order: 'PO-00000007',
      lead_time_days: '2',
      ...params,
    },
    text: 'Assembly order AO-00000012 is ready on 2027-01-06',
  });
  expect(recordTitle('en', late({ supply_date: '2027-01-04' }))).toBe(
    'Assembly order AO-00000012 is ready on Jan 6, 2027, after the delivery date Jan 5, 2027: SPR-2005 from PO-00000007 arrives on Jan 4, 2027, plus 2 days of assembly.',
  );
  expect(recordTitle('de', late({ was_due: '2026-12-20' }))).toBe(
    'Montageauftrag AO-00000012 ist erst am 06.01. fertig, nach dem Liefertermin 05.01.: SPR-2005 aus PO-00000007 ist seit 20.12. überfällig, dazu 2 Tage Montage.',
  );
  const own = late({ own_build: '1', purchase_order: '' });
  expect(recordTitle('de', own)).toBe(
    'Montageauftrag AO-00000012 ist frühestens am 06.01. fertig, nach dem Liefertermin 05.01.: SPR-2005 ist Eigenfertigung, Termin offen, dazu 2 Tage Montage.',
  );
  expect(recordVariant('de', own, 'short')).toBe('Termin offen');
  expect(recordVariant('de', late({}), 'short')).toBe('Teil verspätet');
  const receipt = {
    key: 'goods-receipt.received',
    params: {
      purchase_order: 'PO-00000007',
      lines: '4 x BRG-6204',
      complete: 'true',
    },
    text: 'Goods received for PO-00000007: 4 x BRG-6204',
  };
  expect(recordTitle('de', receipt)).toBe('Wareneingang zu PO-00000007');
  expect(recordVariant('de', receipt, 'detail')).toBe('4 x BRG-6204');
  expect(
    recordTitle('de', {
      ...receipt,
      params: { ...receipt.params, complete: 'false' },
    }),
  ).toBe('Wareneingang zu PO-00000007 (Teillieferung)');
});

test('fixture: the order file shows the next step, goods receipts and linked documents', async ({
  page,
  baseURL,
}) => {
  const requests: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read', 'documents.document.read', 'documents.version.read'],
    (route, url) => {
      const key = `${route.request().method()} ${url.pathname}`;
      requests.push(key);
      const root = '/v1/documents';
      if (key === `GET /v1/sales/stage/sales-order/${orderId}`)
        return route.fulfill({
          json: { stages, item: blocked, incomplete: [] },
        });
      if (key === `GET /v1/sales/orders/${orderId}/file`)
        return route.fulfill({ json: linkedFile });
      if (key === 'GET /v1/sales/order-directory')
        return route.fulfill({ json: { items: [], next_after: null } });
      if (key === `GET ${root}/${documentId}`)
        return route.fulfill({ json: signedDocument });
      if (key === `GET ${root}/${documentId}/versions/1`)
        return route.fulfill({
          json: {
            ...signedDocument.current,
            document_id: documentId,
            sha256: sha(signedPdf),
            released_at: '2026-12-15T09:00:00Z',
            released_by: '3f6c1a2b-7d8e-4f90-a1b2-c3d4e5f6a7b8',
          },
        });
      if (key === `POST ${root}/${documentId}/versions/1/download-grants`)
        return route.fulfill({
          status: 201,
          json: {
            grant: 'b'.repeat(64),
            expires_at: '2026-12-16T10:00:00Z',
            redeem_path: `${root}/downloads/${grantId}`,
          },
        });
      if (key === `POST ${root}/downloads/${grantId}`)
        return route.fulfill({
          body: signedPdf,
          headers: { 'X-Document-Sha256': sha(signedPdf) },
        });
      return undefined;
    },
  );
  await setWorkspaceLanguage(page, 'de');
  await visit(page, `/sales/orders/${orderId}/file`);
  const main = page.getByRole('main');
  const hint = main.locator('section.hint');
  await expect(hint).toContainText(
    '1 Artikel ist weder am Lager noch bestellt.',
  );
  // Sales' next step replaces the fixed one and links to its record.
  await expect(hint).toContainText(
    'Bei Synthetic Parts Lieferung von PO-00000007 bis 05.01. statt 10.01. anfragen oder mit dem Kunden einen späteren Liefertermin vereinbaren.',
  );
  await expect(hint).not.toContainText('Frühere Lieferung');
  await expect(
    hint.getByRole('link', { name: 'Bestellung PO-00000007' }),
  ).toBeVisible();

  const timeline = main.getByRole('tabpanel');
  await expect(timeline).toContainText(
    'Wareneingang zu PO-00000007 (Teillieferung)',
  );
  await expect(timeline).toContainText('4 x BRG-6204, davon 4 reserviert');
  // Two deliveries of one purchase order are told apart by their time.
  for (const minutes of ['05', '20'])
    await expect(
      main.getByRole('listitem').filter({
        hasText: new RegExp(`^\\s*Wareneingang\\s*PO-00000007.*\\d:${minutes}`),
      }),
    ).toHaveCount(1);
  await expect(timeline).toContainText('Dokument hinzugefügt: Signed order');

  // Colours are read once transitions (a tab switch) have finished.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map(({ finished }) => finished)),
  );
  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);

  const download = page.waitForEvent('download');
  await timeline.getByRole('button', { name: /signed-order\.pdf/ }).click();
  expect((await download).suggestedFilename()).toBe('signed-order.pdf');
  expect(requests).toContain(
    `POST /v1/documents/${documentId}/versions/1/download-grants`,
  );
  await main.getByRole('tab', { name: /Dokumente/ }).click();
  await expect(
    main
      .getByRole('tabpanel')
      .getByRole('button', { name: 'signed-order.pdf' }),
  ).toBeVisible();

  expect(unexpected).toEqual([]);
});

test('fixture: the file of a cancelled order says so instead of a failed status', async ({
  page,
  baseURL,
}) => {
  const cancelled = {
    id: orderId,
    revision: 2,
    status: 'cancelled',
    currency: 'EUR',
    customer: { id: otherId, code: 'K-10001', name: 'Synthetic Customer' },
    lines: [
      {
        id: otherId,
        sku: 'LA-800',
        name: 'Linear axis',
        quantity: { value: '1', unit: 'EA' },
        unit_price: {
          amount: '100',
          currency: 'EUR',
          per: { value: '1', unit: 'EA' },
        },
        net: { amount: '100.00', currency: 'EUR' },
      },
    ],
    total: { amount: '100.00', currency: 'EUR' },
    cancellation: {
      reason: 'No longer needed',
      cancelled_at: '2026-12-16T09:30:00Z',
    },
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read'],
    (route, url) => {
      const key = `${route.request().method()} ${url.pathname}`;
      // Sales has no stage for a cancelled order.
      if (key === `GET /v1/sales/stage/sales-order/${orderId}`)
        return route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          json: { type: 'about:blank', title: 'Conflict', status: 409 },
        });
      if (key === `GET /v1/sales/orders/${orderId}/file`)
        return route.fulfill({ json: linkedFile });
      if (key === 'GET /v1/sales/order-directory')
        return route.fulfill({
          json: {
            items: [{ order_number: 'SO-00000012', order: cancelled }],
            next_after: null,
          },
        });
      return undefined;
    },
  );
  await visit(page, `/sales/orders/${orderId}/file`);
  const main = page.getByRole('main');
  await expect(main).toContainText(
    'The order is cancelled; it has no process stage.',
  );
  await expect(main.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(main).not.toContainText('Status unknown');
  await expect(
    main.getByRole('button', { name: 'Check status again' }),
  ).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('fixture: pieces a machine reports one by one are one entry that names a program', async ({
  page,
  baseURL,
}) => {
  const piece = (
    minute: number,
    lines = '1 x MCH-1',
    name = 'service-account-api-1',
  ) => ({
    id: `assembly-order:${purchase.id}:completed:${minute}`,
    at: `2026-12-16T10:${String(minute).padStart(2, '0')}:00Z`,
    record: { kind: 'assembly-order', id: purchase.id, number: 'AO-00000001' },
    source: 'user',
    actor: {
      id:
        name === 'Sam Example'
          ? '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d'
          : '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0e',
      name,
    },
    title: {
      key: 'assembly-order.completed',
      params: { number: 'AO-00000001', lines },
      text: 'Assembled',
    },
    refs: [],
    attachments: [],
    severity: 'info',
  });
  await serve(page, baseURL);
  await page.route(`**/v1/sales/orders/${orderId}/file`, (route) =>
    route.fulfill({
      json: {
        ...file,
        entries: [
          piece(20, '1 x MCH-1', 'Sam Example'),
          piece(12),
          piece(11, '2 x MCH-1'),
          piece(10),
          piece(9, '1 x MCH-2'),
        ],
      },
    }),
  );
  // A finished order stands in the last stage, and nothing goes on there.
  await page.route(`**/v1/sales/stage/sales-order/${orderId}`, (route) =>
    route.fulfill({
      json: {
        stages,
        item: { ...fine, record: order, stage: 'done', reasons: [] },
        incomplete: [],
      },
    }),
  );
  await visit(page, `/sales/orders/${orderId}/file`);
  const last = page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ has: page.locator('[aria-current="step"]') });
  await expect(last).toHaveText(/Done\s+· recorded as done/);
  const timeline = page.getByRole('main').getByRole('tabpanel');
  await expect(timeline.getByText('Assembled for AO-00000001')).toHaveCount(3);
  await expect(timeline).toContainText('4 x MCH-1');
  await expect(timeline).toContainText('1 x MCH-2');
  await expect(timeline).toContainText('Sam Example');
  await expect(timeline).toContainText('Source: Connected program');
  await expect(timeline).not.toContainText('service-account');
});
