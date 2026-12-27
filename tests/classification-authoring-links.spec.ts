import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { forgetWorkspaceSignIn } from './support/preview-browser';
import { stubWorkspaceSignIn } from './support/stock-threshold-signin';
import {
  chooseScope,
  chosenScope,
  openPersonalSettings,
  setWorkspaceLanguage,
} from './support/workspace-preferences';

const classes = '/products/classifications';
const classId = '242a290f-4bbc-438e-aefe-e3697a8bcd16';
const definitionId = 'ddb965aa-c865-437d-adf7-9e11916fedde';
const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const alternate = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const reader = '2886c61e-85d8-4688-813a-b59c6641f9f8';
const scope = `tenant=${tenant}&organization=${organization}`;
const read = 'master-data.classification.read';
const define = 'master-data.classification.define';
const predecessor = `/v1/classification/classes/${classId}/revisions/1`;
const definition = `/v1/classification/attributes/${definitionId}`;

const editors = [
  {
    path: `${classes}/attributes/new`,
    en: 'Create a reusable attribute',
    de: 'Wiederverwendbares Attribut anlegen',
    back: 'Reusable attributes',
    catalog: `${classes}/attributes`,
    initialName: '',
    reads: [],
  },
  {
    path: `${classes}/new`,
    en: 'Compose an article class',
    de: 'Artikelklasse zusammenstellen',
    back: 'Article classes',
    catalog: classes,
    initialName: '',
    reads: [],
  },
  {
    path: `${classes}/${classId}/revisions/1/new`,
    en: 'Compose the next class revision',
    de: 'Nächste Klassenrevision zusammenstellen',
    back: 'Article classes',
    catalog: classes,
    initialName: 'Published Motor',
    reads: [predecessor, definition],
  },
];

async function signInFromEditor(page: Page, target: string) {
  await openPersonalSettings(page);
  const access = page.getByRole('menuitem', {
    name: /^(Workspace access|Anmeldung)$/,
  });
  await expect(access).toHaveAttribute(
    'href',
    `/local-access?returnTo=${encodeURIComponent(target)}`,
  );
  // Workspace access forwards straight to the provider and back.
  const [session] = await Promise.all([
    page.waitForResponse('**/v1/session'),
    access.press('Enter'),
  ]);
  expect(session.status()).toBe(200);
  await expect(page).toHaveURL(target);
}

async function stubSession(page: Page, allowed: () => boolean) {
  await stubWorkspaceSignIn(page, 'synthetic-classification-steward');
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: '0d499cf3-9df5-4efe-aab0-d847af4ecffd',
        grants: [
          {
            tenant_id: tenant,
            organization_id: alternate,
            permissions: [read, define],
          },
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: allowed() ? [read, define] : [read],
          },
          { tenant_id: tenant, organization_id: reader, permissions: [read] },
        ],
      },
    }),
  );
}

for (const editor of editors) {
  test(`fixture: scoped ${editor.en} reopens in both languages without replaying a draft`, async ({
    page,
  }) => {
    let allowed = true;
    await stubSession(page, () => allowed);
    const calls: string[] = [];
    await page.route('**/v1/classification/**', (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      // The catalogs list their canonical names on arrival.
      if (
        path === '/v1/classification/classes' ||
        path === '/v1/classification/attributes'
      )
        return route.fulfill({ json: { items: [] } });
      calls.push(path);
      expect(request.method()).toBe('GET');
      expect(request.headers()['x-nabs-tenant']).toBe(tenant);
      expect(request.headers()['x-nabs-organization']).toBe(organization);
      expect(editor.reads).toContain(path);
      return route.fulfill({
        json:
          path === predecessor
            ? {
                name: editor.initialName,
                attributes: [{ attribute_id: definitionId, required: true }],
              }
            : { name: 'Pole pairs', constraint: { type: 'integer' } },
      });
    });
    const target = `${editor.path}?${scope}`;
    const main = page.getByRole('main');
    const name = main.getByLabel(/^(Canonical name|Name)$/);
    await page.goto(target);
    await expect(main.getByRole('heading', { name: editor.en })).toBeVisible();
    await expect(main).toContainText(
      /Sign in to (create an attribute|see article classes)/,
    );
    await signInFromEditor(page, target);
    await expect(main).toContainText('This link belongs to another company');
    expect(await chosenScope(page)).toBe(0);
    await expect(name).toHaveCount(0);
    expect(calls).toEqual([]);
    await chooseScope(page, '1');
    await expect(name).toHaveValue(editor.initialName);
    expect(calls).toEqual(editor.reads);
    await name.fill('Unsubmitted name');

    await main
      .getByRole('link', { name: editor.back, exact: true })
      .press('Enter');
    await expect(page).toHaveURL(editor.catalog);
    await expect(name).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(target);
    await expect(name).toHaveValue(editor.initialName);
    await page.goForward();
    await expect(page).toHaveURL(editor.catalog);
    await expect(name).toHaveCount(0);
    await page.goBack();
    await expect(name).toHaveValue(editor.initialName);

    await setWorkspaceLanguage(page, 'de');
    await expect(main.getByRole('heading', { name: editor.de })).toBeVisible();
    await expect(name).toHaveValue(editor.initialName);
    if (editor === editors[0]) {
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    }
    await name.fill('Nicht gespeicherter Name');
    await forgetWorkspaceSignIn(page);
    await page.reload();
    await expect(name).toHaveCount(0);
    await signInFromEditor(page, target);
    await expect(main.getByRole('heading', { name: editor.de })).toBeVisible();
    await chooseScope(page, '1');
    await expect(name).toHaveValue(editor.initialName);
    const expectedReads = Array.from({ length: 4 }, () => editor.reads).flat();
    expect(calls).toEqual(expectedReads);

    if (editor === editors[0]) {
      await name.fill('Nicht zur Wiederherstellung');
      await page.evaluate(() => {
        window.dispatchEvent(
          new PageTransitionEvent('pageshow', { persisted: true }),
        );
      });
      await expect(name).toHaveCount(0);
      await signInFromEditor(page, target);
      await chooseScope(page, '1');
      await expect(name).toHaveValue('');
    }

    allowed = false;
    await forgetWorkspaceSignIn(page);
    await page.reload();
    await signInFromEditor(page, target);
    // The tab stays in the company chosen before, also after signing in again.
    await expect(name).toHaveCount(0);
    await expect(main).toContainText(
      'Du darfst in dieser Firma keine Klassen und Attribute anlegen.',
    );
    expect(calls).toEqual(expectedReads);
  });
}

test('fixture: authoring links reject malformed or foreign selections even with a verified steward session', async ({
  page,
}) => {
  await stubSession(page, () => true);
  const requests: string[] = [];
  await page.route('**/v1/classification/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({ status: 404 });
  });
  const target = `${editors[0].path}?${scope}`;
  await page.goto(target);
  await signInFromEditor(page, target);
  await chooseScope(page, '1');
  const main = page.getByRole('main');
  const name = main.getByLabel('Canonical name');
  await expect(name).toHaveValue('');
  for (const { path } of editors) {
    for (const [url, error] of [
      [`${path}?${scope}&draft=example`, 'This link is not valid.'],
      [`${path}?${scope}&organization=${alternate}`, 'This link is not valid.'],
      [`${path}?tenant=${tenant}`, 'This link is not valid.'],
      [`${path}?${scope}#section`, 'This link is not valid.'],
      [`${path};mode=preview?${scope}`, 'This link is not valid.'],
      [
        `${path}?${scope.replace(organization, reader)}`,
        'where you may not open this',
      ],
      [
        `${path}?${scope.replace(tenant, reader)}`,
        'where you may not open this',
      ],
    ]) {
      await page.evaluate((target) => {
        history.pushState(null, '', target);
        dispatchEvent(new PopStateEvent('popstate'));
      }, url);
      await expect(main).toContainText(error);
      await expect(name).toHaveCount(0);
    }
  }
  expect(requests).toEqual([]);
});
