import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { navigateInApp } from './support/administration';
import {
  expectScope,
  openWorkspaceAccess,
} from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const address = `https://nabs.example.test/mcp/${tenant}/${organization}`;
const program = 'mcp-5d1f0c3a9b7e4826a1c0d9e8f7b6a504';

/** A company with the switch, and the person's programs. */
async function serve(page: Page, permissions: string[], enabled: boolean) {
  const state = {
    enabled,
    proposals: false,
    connected: true,
    failing: false,
  };
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/v1/session')
      return route.fulfill({
        json: {
          actor_id: '6a0f5d3e-2a4b-4c1d-9e8f-7a6b5c4d3e2f',
          display_name: 'Ada Operator',
          grants: [
            {
              tenant_id: tenant,
              organization_id: organization,
              tenant_name: 'NovaMotion GmbH',
              organization_name: 'Plant North',
              permissions,
            },
          ],
          platform_permissions: [],
        },
      });
    if (!path.includes('mcp')) return route.fulfill({ status: 403 });
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    if (state.failing) return route.fulfill({ status: 503 });
    if (path === '/v1/admin/mcp-access') {
      if (request.method() === 'PUT')
        Object.assign(state, request.postDataJSON());
      return route.fulfill({
        json: { enabled: state.enabled, proposals: state.proposals },
      });
    }
    if (path === '/v1/workspace/mcp')
      return route.fulfill({
        json: {
          enabled: state.enabled,
          proposals: state.proposals,
          address,
          programs: state.connected
            ? [
                {
                  id: program,
                  name: 'Notebook assistant',
                  connected_at: '2026-12-01T08:00:00Z',
                },
              ]
            : [],
        },
      });
    expect(`${request.method()} ${path}`).toBe(
      `DELETE /v1/workspace/mcp/programs/${program}`,
    );
    state.connected = false;
    return route.fulfill({ status: 204 });
  });
  await page.goto('/');
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await expectScope(page);
  return state;
}

test('a person copies the address and disconnects a program', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await serve(page, ['sales.order.read'], true);
  await page.getByRole('button', { name: /Ada Operator/ }).click();
  await page.getByRole('menuitem', { name: 'Own AI programs' }).click();
  await expect(
    page.getByRole('heading', { name: 'Own AI programs', level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel(/^Address for NovaMotion GmbH/)).toHaveValue(
    address,
  );
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByText('Address copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    address,
  );
  await expect(
    page.getByText('goes to the model set up in that program'),
  ).toBeVisible();
  // What the person agrees to: also money, and every company of theirs.
  await expect(
    page.getByText(/invoices, open items, revenue .* every company/),
  ).toBeVisible();
  // The connection is the person's; what it may do depends on the company.
  await expect(
    page.getByText(/^NovaMotion GmbH.* lets them read\.$/),
  ).toBeVisible();
  const results = await new AxeBuilder({ page }).include('main').analyze();
  expect(results.violations).toEqual([]);

  await page
    .getByRole('button', { name: 'Disconnect Notebook assistant' })
    .click();
  await expect(
    page.getByText('Notebook assistant is disconnected.'),
  ).toBeVisible();
  await expect(page.getByText('No program is connected yet.')).toBeVisible();
});

test('switched off, the page says who can change that', async ({ page }) => {
  await serve(page, ['sales.order.read'], false);
  await navigateInApp(page, '/ai-programs');
  await expect(
    page.getByText('Your company has not switched this on.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy' })).toHaveCount(0);
  await expect(page.getByText(/they get nothing from here/)).toBeVisible();
});

test('an administrator switches it on and off', async ({ page }) => {
  const state = await serve(page, ['registry.mcp.manage'], false);
  await navigateInApp(page, '/administration/api-access');
  const box = page.getByRole('checkbox', {
    name: /People may read with their own AI program/,
  });
  await expect(box).not.toBeChecked();
  await expect(
    page.getByText('goes to the model set up in that program'),
  ).toBeVisible();
  await box.click();
  await expect(page.getByText('Own AI programs may only read.')).toBeVisible();
  expect(state).toMatchObject({ enabled: true, proposals: false });
  const prepare = page.getByRole('checkbox', {
    name: /Programs may prepare changes/,
  });
  await expect(prepare).not.toBeChecked();
  await prepare.click();
  await expect(
    page.getByText('Own AI programs may read and prepare changes.'),
  ).toBeVisible();
  expect(state).toMatchObject({ enabled: true, proposals: true });
  // A failed save shows the state that still holds.
  state.failing = true;
  await box.click();
  await expect(
    page.getByText('The setting could not be saved. Try again.'),
  ).toBeVisible();
  await expect(box).toBeChecked();
});

test('without the permission there is no switch', async ({ page }) => {
  await serve(page, ['master-data.identity-directory.read'], false);
  await navigateInApp(page, '/administration/api-access');
  await expect(
    page.getByRole('heading', { name: 'API & AI programs', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Own AI programs (MCP)' }),
  ).toHaveCount(0);
});
