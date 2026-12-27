import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { test } from '@playwright/test';
import { openWorkspaceAccess } from './support/workspace-preferences';

async function useCredential(page: Page, principal: string) {
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill(principal);
  const verified = page.waitForResponse((response) =>
    response.url().endsWith('/v1/session'),
  );
  await page.getByRole('button', { name: 'Use for this session' }).click();
  expect((await verified).ok()).toBe(true);
}

test('a service update shows the change, asks for confirmation and reports the outcome', async ({
  page,
}) => {
  const now = new Date('2026-01-01T12:00:00Z');
  const exp = now.getTime() / 1000 + 600;
  const operatorToken = `fixture.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.fixture`;
  const deployment = '0b6f3c1e-5a2d-4e8f-9c71-3d2a6b8e4f10';
  const preview = '6f1d2c3b-4a5e-4f60-8172-93a4b5c6d7e8';
  const image = (tag: string) => `registry.example.test/nabs/sales:${tag}`;
  const executed: unknown[] = [];
  let agent = true;

  await page.clock.install({ time: now });
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [],
        platform_permissions: [
          'platform.service.restart',
          'platform.service.update',
          'platform.services.read',
        ],
      },
    }),
  );
  await page.route('**/v1/admin/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/v1/admin/service-releases')
      return agent
        ? route.fulfill({
            json: {
              deployment_id: deployment,
              services: [
                {
                  service_id: 'sales',
                  installed: image('7c3d5e2'),
                  available: image('8e41f07'),
                  previous: null,
                  update_available: true,
                },
              ],
              history: [],
            },
          })
        : route.fulfill({
            status: 503,
            json: { state: 'not_started', reason: 'host_unavailable' },
          });
    if (pathname === '/v1/admin/service-updates:preview') {
      expect(route.request().postDataJSON()).toEqual({
        deployment_id: deployment,
        service_id: 'sales',
        operation: 'update',
      });
      return route.fulfill({
        json: {
          preview_id: preview,
          target: {
            deployment_id: deployment,
            service_id: 'sales',
            operation: 'update',
          },
          snapshot: {
            revision: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
            state: 'running',
            change: { from: image('7c3d5e2'), to: image('8e41f07') },
          },
          expires_at_unix_ms: now.getTime() + 60_000,
        },
      });
    }
    if (pathname === '/v1/admin/service-updates:execute') {
      executed.push(route.request().postDataJSON());
      return route.fulfill({
        status: 503,
        json: { state: 'rolled_back', reason: 'rolled_back' },
      });
    }
    return route.fulfill({ status: 403 });
  });

  await page.goto('/administration/services/sales');
  await useCredential(page, operatorToken);
  await page.goBack();
  const lifecycle = page.getByRole('region', { name: 'Update and restart' });
  await expect(
    lifecycle.getByRole('button', { name: 'Roll back' }),
  ).toHaveCount(0);
  await lifecycle.getByRole('button', { name: 'Update' }).click();
  await expect(lifecycle).toContainText(/From\s*7c3d5e2\s*To\s*8e41f07/);
  await expect(
    page.getByRole('navigation', { name: 'Update steps' }),
  ).toContainText('Confirm');
  await lifecycle.getByRole('button', { name: 'Confirm' }).click();
  await expect(lifecycle).toContainText(
    'The new version did not start; the previous one runs again.',
  );
  expect(executed).toEqual([
    {
      preview_id: preview,
      target: {
        deployment_id: deployment,
        service_id: 'sales',
        operation: 'update',
      },
      confirm_update: true,
    },
  ]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  agent = false;
  await page.clock.fastForward(31_000);
  await expect(lifecycle).toContainText(
    'Updates and restarts from this page need the host agent on the server.',
  );
  await expect(lifecycle.getByRole('button')).toHaveCount(0);
});

test('inventory says why it cannot go back alone', async ({ page }) => {
  const now = new Date('2026-01-01T12:00:00Z');
  const exp = now.getTime() / 1000 + 600;
  const operatorToken = `fixture.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.fixture`;
  const image = (tag: string) => `registry.example.test/nabs/inventory:${tag}`;
  await page.clock.install({ time: now });
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [],
        platform_permissions: [
          'platform.service.update',
          'platform.services.read',
        ],
      },
    }),
  );
  await page.route('**/v1/admin/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/v1/admin/services')
      return route.fulfill({
        json: {
          observed_at_unix_ms: now.getTime(),
          expires_at_unix_ms: now.getTime() + 30_000,
          services: [
            {
              id: 'inventory',
              display_name: 'Inventory',
              readiness: 'ready',
              version: '0.1.0',
            },
          ],
        },
      });
    if (pathname === '/v1/admin/service-releases')
      return route.fulfill({
        json: {
          deployment_id: '0b6f3c1e-5a2d-4e8f-9c71-3d2a6b8e4f10',
          services: [
            {
              service_id: 'inventory',
              installed: image('8e41f07'),
              available: null,
              previous: image('7c3d5e2'),
              update_available: false,
            },
          ],
          history: [],
        },
      });
    if (pathname === '/v1/admin/service-updates:preview')
      return route.fulfill({
        status: 409,
        json: { state: 'not_started', reason: 'not_alone' },
      });
    return route.fulfill({ status: 403 });
  });

  await page.goto('/administration/services/inventory');
  await useCredential(page, operatorToken);
  await page.goBack();
  const lifecycle = page.getByRole('region', { name: 'Update and restart' });
  await lifecycle.getByRole('button', { name: 'Roll back' }).click();
  await expect(lifecycle).toContainText(
    'Inventory cannot go back on its own: older versions cannot read today’s stock.',
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a release update shows what changes, runs after confirmation and reads the result after a restart', async ({
  page,
}) => {
  const now = new Date('2026-01-01T12:00:00Z');
  const exp = now.getTime() / 1000 + 600;
  const operatorToken = `fixture.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.fixture`;
  const deployment = '0b6f3c1e-5a2d-4e8f-9c71-3d2a6b8e4f10';
  const preview = '6f1d2c3b-4a5e-4f60-8172-93a4b5c6d7e8';
  const posts: unknown[] = [];
  let finish: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => (finish = resolve));

  await page.clock.install({ time: now });
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [],
        platform_permissions: [
          'platform.service.update',
          'platform.services.read',
        ],
      },
    }),
  );
  let releaseReads = 0;
  const history: unknown[] = [];
  let hold: { on: boolean; reason?: string; revision?: string } = { on: false };
  await page.route('**/maintenance.json', (route) =>
    route.fulfill({ json: hold }),
  );
  await page.route('**/v1/admin/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/v1/admin/maintenance') {
      const body = route.request().postDataJSON();
      posts.push(body);
      hold = body.on
        ? { on: true, reason: body.reason, revision: preview }
        : { on: false };
      return route.fulfill({ json: { on: hold.on } });
    }
    if (pathname === '/v1/admin/service-releases' && ++releaseReads)
      return route.fulfill({
        json: {
          deployment_id: deployment,
          services: [],
          history,
          release: '2026.12.15.2',
          available_release: '2026.12.16.1',
          whats_new: [
            {
              release: '2026.12.16.1',
              changes: [{ group: 'ui', text: 'Lists remember their sort.' }],
            },
            { release: '2026.12.15.2', changes: [] },
          ],
          components: [],
          builds: [
            { service: 'diagnostics', commit: null, built_at: null },
            {
              service: 'sales',
              commit: '7'.repeat(40),
              built_at: '2026-12-15T08:12:00Z',
            },
          ],
        },
      });
    if (pathname === '/v1/admin/release-updates:preview') {
      posts.push(route.request().postDataJSON());
      return route.fulfill({
        json: {
          preview_id: preview,
          deployment_id: deployment,
          release: '2026.12.16.1',
          expires_at_unix_ms: now.getTime() + 60_000,
          plan: {
            from: '2026.12.15.2',
            to: '2026.12.16.1',
            images: ['sales', 'ui'],
            configuration_changed: true,
            nabsctl_changed: false,
          },
        },
      });
    }
    if (pathname === '/v1/admin/release-updates:execute') {
      posts.push(route.request().postDataJSON());
      await finished;
      // The services restart with the update, so its answer gets lost.
      history.push({
        at_unix_ms: now.getTime() + 1000,
        actor_id: preview,
        service_id: 'stack',
        operation: 'release_update',
        change: { from: '2026.12.15.2', to: '2026.12.16.1' },
        outcome: 'update_verified',
      });
      return route.abort();
    }
    return route.fulfill({ status: 403 });
  });

  await page.goto('/administration/system');
  await useCredential(page, operatorToken);
  await page.goBack();
  const card = page.getByRole('region', { name: 'Release update' });
  await expect(card).toContainText(
    'Release 2026.12.16.1 is available. This installation runs 2026.12.15.2.',
  );
  // The footer's version panel shows the builds of the same observation.
  const reads = releaseReads;
  await page.locator('.desktop-status .version-trigger').click();
  const panel = page.getByRole('dialog');
  await expect(
    panel.getByRole('rowheader', { name: 'Diagnostics' }),
  ).toBeVisible();
  await expect(panel.getByRole('rowheader', { name: 'Sales' })).toBeVisible();
  await expect(panel).toContainText('Update available: 2026.12.16.1');
  await expect(panel).not.toContainText('host agent');
  expect(releaseReads).toBe(reads);
  await page.keyboard.press('Escape');
  await expect(card).toContainText('Lists remember their sort.');
  await card
    .getByRole('button', { name: 'Update to release 2026.12.16.1' })
    .click();
  await expect(card).toContainText('Services with a new version: sales, ui');
  await expect(card).toContainText('The installation settings');
  await card.getByRole('button', { name: 'Confirm update' }).click();
  await expect(
    page.getByText(
      'The installation is being updated to release 2026.12.16.1.',
    ),
  ).toBeVisible();
  await expect(card).toContainText(
    'The update to release 2026.12.16.1 is running.',
  );
  finish();
  await expect(card).toContainText(
    'The installation runs release 2026.12.16.1.',
    { timeout: 15_000 },
  );
  await expect(
    card.getByRole('button', { name: 'Load the new version' }),
  ).toBeVisible();
  await expect(card).not.toContainText('did not answer');
  expect(posts).toEqual([
    { deployment_id: deployment, release: '2026.12.16.1' },
    {
      preview_id: preview,
      deployment_id: deployment,
      release: '2026.12.16.1',
      confirm_update: true,
    },
  ]);
  // Only an independent manual action needs a reason. Ending it names
  // the specific notice the administrator saw, even after a release update.
  const reason = page.getByLabel('Reason shown to everyone');
  await reason.fill('Restore');
  await reason.press('Enter');
  await expect(page.locator('nabs-system-banner')).toContainText('Restore');
  await page.getByRole('button', { name: 'End maintenance' }).click();
  await expect(reason).toHaveValue('');
  expect(posts.slice(2)).toEqual([
    { deployment_id: deployment, on: true, reason: 'Restore' },
    { deployment_id: deployment, on: false, revision: preview },
  ]);
});

test('fixture: an installation without a service catalog or database diagnostics reports no failure', async ({
  page,
}) => {
  let reads = 0;
  await page.clock.install();
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [],
        platform_permissions: [
          'platform.health.read',
          'platform.services.read',
          'platform.database.read',
        ],
      },
    }),
  );
  await page.route('**/v1/admin/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/v1/admin/application-health')
      return route.fulfill({
        json: {
          observed_at_unix_ms: await page.evaluate(() => Date.now()),
          application_checks: [{ service: 'sales', readiness: 'ready' }],
          jetstream: { stream: { messages: 1, bytes: 1 }, consumers: [] },
          article_relay_heartbeat: {
            state: 'fresh',
            interval_seconds: 15,
            instance_id: 'relay-fixture',
            age_seconds: 3,
          },
          unjoined_articles: 0,
        },
      });
    if (pathname === '/v1/admin/databases') reads++;
    return route.fulfill({ status: 404 });
  });
  await page.goto('/administration/system#services');
  await useCredential(page, 'synthetic-operator');
  await page.goBack();
  const main = page.getByRole('main');
  await expect(main.getByRole('row', { name: /Sales/ }).first()).toBeVisible();
  await expect(main).not.toContainText('service catalog');
  await expect(
    main.getByRole('heading', { name: 'MongoDB storage' }),
  ).toHaveCount(0);
  await page.clock.runFor(20_000);
  expect(reads).toBe(1);
});
