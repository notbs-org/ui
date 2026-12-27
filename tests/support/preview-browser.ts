import { expect, type Page } from '@playwright/test';
import { openWorkspaceSearch } from './workspace-search';

export const novaMotion = {
  'x-nabs-tenant': 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5',
  'x-nabs-organization': '3e793fb5-75a7-45f6-8f66-45a58fcec674',
};
export const health = '/v1/admin/application-health';

export async function checkAuditorOwnerDenials(
  page: Page,
  authorization: string,
) {
  // Bypass UI navigation, still using the same reviewed UI ingress and owners.
  const statuses = await page.evaluate(
    async ({ authorization, novaMotion, health }) => {
      const readStatus = async (
        path: string,
        headers: Record<string, string>,
      ) =>
        (
          await fetch(path, {
            headers: { Authorization: authorization, ...headers },
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          })
        ).status;
      return Promise.all([
        readStatus('/v1/manufacturing/products', novaMotion),
        readStatus(health, {}),
      ]);
    },
    { authorization, novaMotion, health },
  );
  expect(statuses).toEqual([403, 403]);
}

export async function fillKeycloakLogin(
  page: Page,
  issuer: string,
  user: string,
  password: string,
  beforeEntry?: () => Promise<void>,
) {
  // Signed out, the access page forwards to the login form by itself; when
  // it already did so moments ago it shows its button instead.
  if (!page.url().startsWith(issuer)) {
    const button = page.getByRole('button', { name: 'Sign in with Keycloak' });
    await Promise.race([
      page.waitForURL(`${issuer}/**`, { waitUntil: 'commit' }),
      button
        .waitFor()
        .then(() => button.click())
        .catch(() => undefined),
    ]);
    await page.waitForURL(`${issuer}/**`, { waitUntil: 'commit' });
  }
  if (beforeEntry) await beforeEntry();
  await page.locator('#username').fill(user);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
}

export async function checkNovaMotionCalculation(page: Page) {
  await page.getByRole('link', { name: 'Manufacturing' }).click();
  const product = page.getByLabel('Article and version');
  const released = product.getByRole('option', {
    name: /^NM-1000 · .+ \(A\)$/,
  });
  await product.selectOption({ label: (await released.innerText()).trim() });
  await page.getByLabel('Pieces', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Calculate gross needs' }).click();
  await expect(
    page.getByRole('row').filter({ hasText: 'NM-ENDPLATE' }),
  ).toContainText('20 EA');
}

export async function checkApplicationReadiness(page: Page) {
  await page.getByRole('link', { name: 'Administration' }).click();
  const diagnostics = page.getByRole('button', {
    name: 'Technical details',
    exact: true,
  });
  const health = page.getByRole('heading', { name: 'Application health' });
  // Older published images expose the checks directly.
  await expect(diagnostics.or(health).first()).toBeVisible();
  if (await diagnostics.isVisible()) await diagnostics.click();
  await expect(health).toBeVisible();
  const checks = page.getByRole('table', { name: 'Application health' });
  // Published images show owner IDs; current sources show readable names.
  for (const service of [
    /^(master-data|Master data)$/,
    /^(manufacturing|Manufacturing)$/,
    /^(jetstream|NATS JetStream)$/,
  ]) {
    await expect(
      checks
        .getByRole('row')
        .filter({
          has: page.getByRole('rowheader', { name: service }),
        })
        .getByRole('cell', { name: 'Ready', exact: true }),
    ).toBeVisible();
  }
}

// Find a confirmed order by its number in the central search the way a user
// would, then open its reservation.
export async function openOrderReservation(page: Page, orderNumber: string) {
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Sales', exact: true })
    .click();
  // A search opened before the navigation ends closes with it; wait for the list.
  await expect(page).toHaveURL(/\/sales\/orders(?:\?|$)/);
  await expect(
    page.getByRole('heading', { name: 'Orders', level: 1, exact: true }),
  ).toBeVisible();
  const goal = await openWorkspaceSearch(page);
  await page.locator('#sales-search-field').selectOption('order_number');
  await goal.fill(orderNumber);
  await goal.press('Enter');
  const rows = page
    .getByRole('table', { name: 'Saved orders' })
    .getByRole('row');
  await expect(rows).toHaveCount(2);
  await rows.nth(1).getByRole('link', { name: 'Check reservation' }).click();
}

// Opening a bookmark in a new tab has no tab-scoped sign-in hint, so the
// Workspace does not attempt a silent provider sign-in; outside browser
// fixtures it opens the login form instead. Model that here.
export async function forgetWorkspaceSignIn(page: Page) {
  await page.evaluate(() => {
    sessionStorage.removeItem('nabs.workspace-signed-in');
    sessionStorage.removeItem('nabs.workspace-resume-sign-in');
  });
}
