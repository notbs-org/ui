import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  expectScope,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';
import { registryPageRead } from './support/registry-page-reads';
import { openAdministrationArea } from './support/administration';
import { openWorkspaceSearch, workspaceGoal } from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const health = 'platform.health.read';
const modelPath = '/v1/admin/workspace-model-health';
const legacy = {
  fast: 'configured',
  last_observation: null,
  configuration_error: null,
};
const usable = { configured: true, usable: true, reason: null };
const invalidSecret = {
  configured: true,
  usable: false,
  reason: 'invalid_secret',
};
const capabilities = (chat: unknown, assistant: unknown) => ({
  ...legacy,
  capabilities: { chat, assistant },
});

async function openAdministration(page: Page, platformPermissions: string[]) {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: ['master-data.article.read', health],
          },
        ],
        platform_permissions: platformPermissions,
      },
    }),
  );
  await page.route('**/v1/admin/application-health', (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto('/administration');
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic-model-status');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await expectScope(page);
  const administration = page.getByRole('link', { name: 'Administration' });
  if (platformPermissions.length) {
    await administration.press('Enter');
  } else {
    // Load the direct route without creating a new document and losing the session.
    await page.goBack();
  }
}

test('announces independent capability results, legacy status, denial and recovery', async ({
  page,
}) => {
  const canary = 'fixture-detail-must-not-be-rendered';
  let response: { status: number; json: unknown } = {
    status: 200,
    json: capabilities(usable, invalidSecret),
  };
  let requestCount = 0;
  const unexpectedRequests: string[] = [];
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname !== modelPath) {
      if (!registryPageRead(url.pathname))
        unexpectedRequests.push(url.pathname);
      return route.fulfill({ status: 404 });
    }
    requestCount++;
    expect(request.method()).toBe('GET');
    expect(url.search).toBe('');
    expect(request.postData()).toBeNull();
    const headers = request.headers();
    expect(headers['authorization']).toBe('Bearer synthetic-model-status');
    expect(headers['x-nabs-tenant']).toBeUndefined();
    expect(headers['x-nabs-organization']).toBeUndefined();
    await route.fulfill(response);
  });
  await openAdministration(page, [health]);
  await openAdministrationArea(page, 'AI & models');
  const panel = page.getByRole('region', {
    name: 'Optional model capabilities',
  });
  const check = panel.getByRole('button', { name: 'Check model status' });
  const liveStatus = panel.getByRole('status');
  await expect(panel).not.toContainText('does not contact the provider');
  const help = page.getByRole('button', { name: 'View help' });
  await help.press('Enter');
  await expect(page.getByText(/does not contact the provider/)).toBeVisible();
  await expect(
    page.getByText('Classic business search works without AI.'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await expect(liveStatus).toContainText('has not been checked');
  expect(requestCount).toBe(0);

  await check.press('Enter');
  await expect(liveStatus).toMatchAriaSnapshot(`
    - status:
      - term: Chat (fast route)
      - definition: Configured and locally usable
      - term: Assistant
      - definition: Configured but unusable — the access key is invalid
  `);
  await expect(check).toBeFocused();
  expect(
    (
      await new AxeBuilder({ page })
        .include('section[aria-labelledby="model-capabilities-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);

  response.json = {
    ...legacy,
    capabilities: {
      chat: { configured: false, usable: false, reason: 'unrouted' },
      assistant: { configured: true, usable: false, reason: 'disabled' },
    },
  };
  await check.press('Space');
  await expect(liveStatus.getByRole('term')).toHaveText([
    'Chat (fast route)',
    'Assistant',
  ]);
  await expect(liveStatus.getByRole('definition')).toHaveText([
    'Not configured — no model is chosen',
    'Configured but unusable — the models are switched off',
  ]);

  response.json = capabilities(
    {
      configured: true,
      usable: false,
      reason: 'invalid_secret',
      detail: canary,
    },
    { configured: 'true', usable: true, reason: null },
  );
  await check.press('Enter');
  await expect(liveStatus.getByRole('definition')).toHaveText([
    'Configured but unusable — the access key is invalid',
    'Unknown — no usable capability report',
  ]);
  await expect(panel).not.toContainText(canary);

  response.json = capabilities(
    { configured: true, usable: false, reason: canary },
    { configured: false, usable: false, reason: 'disabled' },
  );
  await check.press('Enter');
  await expect(liveStatus.getByRole('definition')).toHaveText([
    'Configured but unusable — unknown reason',
    'Not configured — the models are switched off',
  ]);
  await expect(panel).not.toContainText(canary);

  response = { status: 200, json: legacy };
  await check.press('Enter');
  await expect(liveStatus.getByRole('definition')).toHaveText([
    'Unknown — no usable capability report',
  ]);

  response.status = 403;
  await check.press('Enter');
  await expect(liveStatus).toHaveText(
    'Your roles do not include the model status. An administrator can add it.',
  );
  await expect(liveStatus.getByRole('term')).toHaveCount(0);
  response.status = 503;
  await check.press('Enter');
  await expect(liveStatus).toContainText(
    'Model status is currently unavailable.',
  );
  await expect(liveStatus.getByRole('term')).toHaveCount(0);

  response = { status: 200, json: capabilities(usable, invalidSecret) };
  await check.press('Enter');
  await expect(liveStatus).toContainText('Configured and locally usable');
  expect(requestCount).toBe(8);
  expect(unexpectedRequests).toEqual([]);

  await page.setViewportSize({ width: 360, height: 800 });
  await setWorkspaceLanguage(page, 'de');
  const germanPanel = page.getByRole('region', {
    name: 'Optionale Modellfunktionen',
  });
  await expect(
    germanPanel.getByRole('status').getByRole('definition'),
  ).toHaveText([
    'Konfiguriert und lokal nutzbar',
    'Konfiguriert, aber nicht nutzbar — der Zugangsschlüssel ist ungültig',
  ]);
  expect(
    await germanPanel.evaluate((element) => element.scrollWidth),
  ).toBeLessThanOrEqual(
    await germanPanel.evaluate((element) => element.clientWidth),
  );
});

test('a scoped business reader cannot read model status and can still search classically', async ({
  page,
}) => {
  const unexpectedRequests: string[] = [];
  await page.route('**/v1/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (!registryPageRead(pathname)) unexpectedRequests.push(pathname);
    return route.fulfill({ status: 404 });
  });
  await page.route('**/v1/articles:find-by-sku**', (route) => {
    if (route.request().method() === 'HEAD')
      return route.fulfill({ status: 204 });
    expect(route.request().method()).toBe('GET');
    expect(new URL(route.request().url()).searchParams.get('sku')).toBe('NM-1');
    expect(route.request().headers()['x-nabs-organization']).toBe(organization);
    return route.fulfill({
      json: {
        id: '242a290f-4bbc-438e-aefe-e3697a8bcd16',
        sku: 'NM-1',
        name: 'Gearbox',
        revision: 1,
      },
    });
  });
  await openAdministration(page, []);
  await expect(page).toHaveURL(/\/administration\/system$/);
  await expect(
    page.getByText('Your account does not include the system view.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Optional model capabilities' }),
  ).toHaveCount(0);
  const input = workspaceGoal(page);
  await openWorkspaceSearch(page);
  await input.fill('NM-1');
  await input.press('Enter');
  await expect(
    page.getByRole('link', { name: 'NM-1 — Gearbox' }),
  ).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});
