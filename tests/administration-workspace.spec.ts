import { answerRegistryPageReads } from './support/registry-page-reads';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import {
  administrationArea,
  navigateInApp,
  openAdministrationArea,
} from './support/administration';
import { test } from '@playwright/test';
import {
  choosePreference,
  chooseScope,
  expectScope,
  scopeSwitcher,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherOrganization = 'f9503f4e-3031-4759-8386-468f5eb2ae57';
const actor = '6a0f5d3e-2a4b-4c1d-9e8f-7a6b5c4d3e2f';
const session = {
  actor_id: actor,
  display_name: 'Ada Operator',
  grants: [
    {
      tenant_id: tenant,
      organization_id: organization,
      tenant_name: 'NovaMotion GmbH',
      organization_name: 'Plant North',
      permissions: [
        'registry.functions.manage',
        'registry.workspace-model.admin',
        'sales.order.read',
      ],
    },
    {
      tenant_id: tenant,
      organization_id: otherOrganization,
      permissions: ['sales.order.read'],
    },
  ],
  platform_permissions: ['platform.health.read', 'platform.synthetic.fixture'],
};
// Users and Roles need registry.users.manage, which this session lacks.
const areas = ['Companies', 'AI & models', 'System'];

async function useCredential(page: Page) {
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic-administrator');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await expectScope(page);
}

test('administration lists its areas in the module navigation and shows the system on one page', async ({
  page,
}) => {
  const requested = new Set<string>();
  await page.clock.install();
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    requested.add(`${request.method()} ${pathname}`);
    if (pathname === '/v1/session') return route.fulfill({ json: session });
    if (pathname === '/v1/admin/application-health')
      return route.fulfill({
        json: {
          observed_at_unix_ms: await page.evaluate(() => Date.now()),
          application_checks: [
            { service: 'master-data', readiness: 'ready' },
            { service: 'manufacturing', readiness: 'unready' },
            { service: 'jetstream', readiness: 'ready' },
          ],
          jetstream: {
            stream: { messages: 10079, bytes: 13916312 },
            consumers: [
              {
                name: 'article-receipts',
                metrics: { pending: 0, ack_pending: 0, redelivered: 0 },
              },
              {
                name: 'inventory-sales-v1',
                metrics: { pending: 1234, ack_pending: 2, redelivered: 0 },
              },
              { name: 'sales-shipments-v1', metrics: null },
            ],
          },
          article_relay_heartbeat: {
            state: 'fresh',
            interval_seconds: 15,
            instance_id: 'relay-fixture',
            age_seconds: 3,
          },
          unjoined_articles: 2,
        },
      });
    return route.fulfill({ status: 403 });
  });
  await answerRegistryPageReads(page);

  await test.step('a former tab link opens its new place and focuses it after sign-in', async () => {
    await page.goto('/administration#messaging');
    await useCredential(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/administration\/system#messaging$/);
    await expect(
      page.getByRole('navigation', { name: 'Modules' }),
    ).toContainText(areas.join(''));
    await expect(administrationArea(page, 'System')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.locator('#messaging')).toBeFocused();
    const messaging = page.getByRole('region', { name: 'JetStream counters' });
    await expect(messaging).toContainText('10,079');
    await expect(messaging).toContainText('13.9 MB (13,916,312 bytes)');
    await expect(
      messaging.getByRole('row', { name: /Sales orders to Inventory/ }),
    ).toContainText('1,234');
    await expect(messaging).toContainText('Reported recently');
    await expect(page.getByRole('main')).not.toContainText(/#\d{2,}/);
  });

  await test.step('the health summary on top summarizes each observation separately', async () => {
    const state = page.getByRole('region', { name: 'System state' });
    const tile = (name: string) =>
      state
        .getByRole('listitem')
        .filter({ has: page.getByRole('heading', { name, exact: true }) });
    await expect(tile('Application checks')).toContainText(
      'Application checks: warning',
    );
    await expect(tile('Application checks')).toContainText(/Unready\s*1/);
    await expect(
      page.getByRole('region', { name: 'Application health' }),
    ).toContainText('Old stock of 2 article(s) could not be taken over.');
    // Without the runtime permission the tile is left out.
    await expect(tile('Container runtime')).toHaveCount(0);
    for (const name of ['Master data', 'Manufacturing', 'NATS JetStream'])
      await expect(
        page
          .getByRole('table', { name: 'Application health' })
          .getByRole('rowheader', { name, exact: true }),
      ).toBeVisible();
  });

  await test.step('companies follow the header scope without moving focus', async () => {
    await openAdministrationArea(page, 'Companies');
    const scopes = page.getByRole('table', { name: 'Your companies' });
    const named = scopes.getByRole('row', {
      name: /NovaMotion GmbH \/ Plant North/,
    });
    const unnamed = scopes.getByRole('row', {
      name: /Company \(2\)/,
    });
    await expect(named).toContainText('Selected');
    await expect(unnamed).not.toContainText('Selected');
    await chooseScope(page, '1');
    await expect(unnamed).toContainText('Selected');
    await expect(named).not.toContainText('Selected');
    // Choosing returns focus to the switcher.
    await expect(await scopeSwitcher(page)).toBeFocused();
    await chooseScope(page, '0');
  });

  await test.step('former tab links redirect to their new entry', async () => {
    for (const [from, to] of [
      ['/administration#maintenance', /\/administration\/system#services$/],
      ['/administration#organizations', /\/administration\/companies$/],
      ['/administration#models', /\/administration\/ai-models$/],
    ] as const) {
      await navigateInApp(page, from);
      await expect(page).toHaveURL(to);
    }
  });

  await test.step('service rows open the matching service detail', async () => {
    await openAdministrationArea(page, 'System');
    await page.getByText('Technical details', { exact: true }).click();
    await page
      .getByRole('rowheader', { name: 'NATS JetStream', exact: true })
      .getByRole('link', { name: 'NATS JetStream' })
      .press('Enter');
    await expect(page).toHaveURL('/administration/services/jetstream');
    await expect(
      page.getByRole('heading', { level: 1, name: 'NATS JetStream' }),
    ).toBeVisible();
    // Without update or restart permissions the actions stay hidden.
    await expect(
      page.getByRole('region', { name: 'Update and restart' }),
    ).toHaveCount(0);
    await page.goBack();
    await expect(administrationArea(page, 'System')).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  await test.step('German, dark and narrow layouts stay readable and accessible', async () => {
    await setWorkspaceLanguage(page, 'de');
    await openAdministrationArea(page, 'System');
    await page.getByText('Technische Details', { exact: true }).click();
    const messaging = page.getByRole('region', { name: 'JetStream-Zähler' });
    await expect(messaging).toContainText('10.079');
    await expect(messaging).toContainText(/13,9\sMB \(13\.916\.312 Byte\)/);
    await choosePreference(page, /^Farbschema/, 'Dunkles Design');
    await page.setViewportSize({ width: 360, height: 800 });
    for (const [route, title] of [
      ['/administration/users', 'Benutzer'],
      ['/administration/companies', 'Firmen'],
      ['/administration/system', 'System'],
    ]) {
      await navigateInApp(page, route);
      await expect(
        page.getByRole('heading', { level: 1, name: title }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(360);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    }
  });

  expect([...requested].sort()).toEqual([
    'GET /v1/admin/application-health',
    // The former models tab now opens AI & models, which reads its settings.
    'GET /v1/admin/workspace-models',
    'GET /v1/admin/workspace-models/policy',
    'GET /v1/session',
  ]);
  // The footer keeps polling health; let a request still in flight end quietly.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
