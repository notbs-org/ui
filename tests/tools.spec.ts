import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// The company's own tools (stage 13): a unit with a serial number that
// somebody has or that is in its place. Synthetic.
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
type Tool = Record<string, unknown> & { instance_id: string };
const tool = (n: number, serial: string, holder?: string): Tool => ({
  instance_id: id(n),
  serial_number: serial,
  sku: 'NM-DRILL',
  article_id: id(9500),
  state: 'tool',
  open_cases: 0,
  ...(holder ? { holder, held_since: '2026-12-15T09:00:00Z' } : {}),
});
const read = ['inventory.instance.read', 'master-data.article.read'];
const write = [...read, 'inventory.instance.change'];
const link = `/tools?tenant=${scope.tenant_id}&organization=${scope.organization_id}`;

async function open(page: Page, baseURL: string | undefined, rights: string[]) {
  const state = {
    tools: [tool(9501, 'DRILL-1', 'Kim Example'), tool(9502, 'DRILL-2')],
    refuse: false,
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    rights,
    (route, url) => {
      const { pathname: path, searchParams } = url;
      const request = route.request();
      if (path === '/v1/inventory/instances') {
        const serial = searchParams.get('serial_number');
        const items = serial
          ? state.tools.filter((row) => row['serial_number'] === serial)
          : state.tools;
        if (!serial) expect(searchParams.get('state')).toBe('tool');
        return route.fulfill({ json: { items, total: items.length } });
      }
      const one = /^\/v1\/inventory\/instances\/([^/]+)(\/changes)?$/.exec(
        path,
      );
      if (one)
        return route.fulfill({
          json: one[2]
            ? {
                revision: 0,
                delivered_components: [],
                current_components: [],
                details: [],
                units: [],
                items: [],
                next_after_revision: null,
              }
            : state.tools.find((row) => row.instance_id === one[1]),
        });
      if (path === '/v1/inventory/service-cases')
        return route.fulfill({ json: { items: [], next_after: null } });
      if (path === '/v1/inventory/tools') {
        const { sku, serial_number } = request.postDataJSON();
        expect(sku).toBe('NM-DRILL');
        if (state.refuse)
          return route.fulfill({
            status: 409,
            contentType: 'application/problem+json',
            json: {
              type: 'https://notbs.org/problems/inventory-tool-not-in-house',
              title: 'Not in house',
              status: 409,
              detail: 'This unit was delivered or built into another one.',
            },
          });
        const added = tool(9503, serial_number);
        state.tools.push(added);
        return route.fulfill({ status: 201, json: added });
      }
      const change = /^\/v1\/inventory\/tools\/([^/]+)(\/holder)?$/.exec(path);
      if (change) {
        const row = state.tools.find((item) => item.instance_id === change[1]);
        const n = Number(change[1].slice(-4));
        const serial = String(row?.['serial_number']);
        const changed = change[2]
          ? tool(n, serial, request.postDataJSON().holder)
          : { ...tool(n, serial), state: 'in_house' };
        state.tools = state.tools.map((item) =>
          item === row ? changed : item,
        );
        return route.fulfill({ json: changed });
      }
      if (path === '/v1/articles:search')
        return route.fulfill({
          json: { matches: [{ id: null, sku: 'NM-DRILL', name: 'Drill' }] },
        });
      return undefined;
    },
  );
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, link);
  return { state, unexpected };
}

test('fixture: a tool is handed out and taken back in the list', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, write);
  const row = (serial: string) =>
    page.getByRole('row', { name: new RegExp(serial) });
  await expect(row('DRILL-1')).toContainText('Kim Example');
  await expect(row('DRILL-2')).toContainText('In its place');
  await row('DRILL-1')
    .getByRole('button', { name: /Take back/ })
    .click();
  await expect(row('DRILL-1')).toContainText('In its place');

  await row('DRILL-2')
    .getByRole('button', { name: /Hand out/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name or place').fill('Site Linz');
  expect(
    (await new AxeBuilder({ page }).include('hlm-dialog-content').analyze())
      .violations,
  ).toEqual([]);
  await dialog.getByRole('button', { name: 'Hand out' }).click();
  await expect(dialog).toBeHidden();
  await expect(row('DRILL-2')).toContainText('Site Linz');
});

test('fixture: a unit becomes a tool; a refusal says why', async ({
  page,
  baseURL,
}) => {
  const { state } = await open(page, baseURL, write);
  await page.getByRole('button', { name: 'Add tool' }).click();
  const dialog = page.getByRole('dialog');
  const add = dialog.getByRole('button', { name: 'Add tool' });
  await add.click();
  await expect(dialog).toContainText('2 fields still missing');
  await dialog.getByLabel('Article').fill('nm-drill');
  await dialog.getByLabel('Serial number').fill('DRILL-3');
  state.refuse = true;
  await add.click();
  await expect(dialog).toContainText(
    'This unit was delivered or built into another one.',
  );
  state.refuse = false;
  await add.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('row', { name: /DRILL-3/ })).toBeVisible();
});

test('fixture: the file of a tool says who has it', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, write);
  await page.getByRole('link', { name: 'DRILL-1' }).click();
  const main = page.getByRole('main');
  await expect(main).toContainText('Kim Example');
  await main.getByRole('button', { name: 'Take back' }).click();
  await expect(main).toContainText('In its place');
  await expect(main.getByRole('button', { name: 'Hand out' })).toBeVisible();
  await main.getByRole('button', { name: 'No longer a tool' }).click();
  await expect(main.getByRole('button', { name: 'Hand out' })).toHaveCount(0);
  await expect(page.getByText('In house', { exact: true })).toBeVisible();
});

test('fixture: without the right to change, the list only shows who has what', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, read);
  await expect(page.getByRole('row', { name: /DRILL-1/ })).toContainText(
    'Kim Example',
  );
  await expect(
    page.getByRole('button', { name: /Hand out|Take back|Add tool/ }),
  ).toHaveCount(0);
});
