import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { forgetWorkspaceSignIn } from './support/preview-browser';
import { connectStockReader } from './support/stock-threshold-signin';
import { test } from '@playwright/test';
import {
  chooseScope,
  openWorkspaceAccess,
  openWorkspaceSearch,
  setWorkspaceLanguage,
  showPageTools,
} from './support/workspace-preferences';
import {
  closeWorkspaceSearch,
  workspaceSearchTrigger,
} from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherOrganization = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const actor = '254474cf-c105-473e-9843-38dd023d8a39';
const article = {
  id: '242a290f-4bbc-438e-aefe-e3697a8bcd16',
  sku: 'NM-1',
  name: 'input sockets',
  revision: 1,
};
const write = 'procurement.manual-draft.write';
const read = 'procurement.manual-draft.read';
const articleRead = 'master-data.article.read';
const previewPath = '**/v1/procurement/manual-draft-preview';
const draftPath = '**/v1/procurement/manual-drafts/*';

async function signIn(
  page: Page,
  permissions = [articleRead, write, read],
  otherPermissions = [articleRead],
) {
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          { tenant_id: tenant, organization_id: organization, permissions },
          {
            tenant_id: tenant,
            organization_id: otherOrganization,
            permissions: otherPermissions,
          },
        ],
      },
    }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('synthetic-buyer');
  await page.getByRole('button', { name: 'Use for this session' }).click();
}

function previewScope(id = organization) {
  return {
    tenant_id: tenant,
    organization_id: id,
    actor_id: actor,
    quantity: '20',
    unit: 'EA',
  };
}

test('fixture: review by keyboard, retry the same save after a lost response and reopen', async ({
  page,
}) => {
  const prompt = 'Order twenty new input sockets for the machine.';
  let proposal: { draft_id: string; command: object } | undefined;
  const line = {
    description: article.name,
    quantity: '20',
    unit: 'EA',
    price: null,
    supplier_id: null,
    source: null,
  };
  const missing = ['supplier', 'price'];
  await page.route(previewPath, async (route) => {
    const request = route.request();
    const { draft_id, command_id } = request.postDataJSON();
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    expect(request.postDataJSON()).toEqual({
      origin: 'manual',
      draft_id,
      command_id,
      input: { kind: 'text', text: prompt },
    });
    proposal = {
      draft_id,
      command: { command_id, expected_revision: 0, line },
    };
    await route.fulfill({
      json: {
        ...previewScope(),
        resolution: {
          status: 'exact_article',
          article,
          proposal: { ...proposal, missing_details: missing },
        },
      },
    });
  });
  let saved: object | undefined;
  let writes = 0;
  let release = () => {};
  const pendingSave = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(draftPath, async (route) => {
    const request = route.request();
    expect(new URL(request.url()).pathname).toBe(
      `/v1/procurement/manual-drafts/${proposal?.draft_id}`,
    );
    if (request.method() === 'GET') {
      await route.fulfill({ json: saved });
      return;
    }
    expect(request.method()).toBe('POST');
    expect(request.postDataJSON()).toEqual(proposal?.command);
    if (++writes === 1) {
      await pendingSave;
      saved = {
        draft_id: proposal?.draft_id,
        status: 'draft',
        cost_attribution: 'unsupported',
        revision: 1,
        line: { ...line, supplier: null },
        missing_details: missing,
      };
      await route.abort('failed');
      return;
    }
    await route.fulfill({ json: saved }); // Owner returns the same saved revision on replay.
  });

  await signIn(page);
  await openWorkspaceSearch(page);
  await page.getByRole('link', { name: 'Prepare a purchase draft' }).click();
  const input = page.getByRole('textbox', {
    name: 'Describe what you need to buy',
  });
  await input.fill(prompt);
  await input.press('Enter');
  const review = page.getByRole('region', { name: 'Review purchase draft' });
  await expect(review.getByRole('heading')).toBeFocused();
  await expect(
    page.getByRole('link', { name: 'NM-1 — input sockets' }),
  ).toBeVisible();
  await expect(page.getByText('20 EA')).toBeVisible();
  await expect(
    page.getByText('Supplier and unit price are unresolved.'),
  ).toBeVisible();
  expect(writes).toBe(0);
  await expect(page.locator('form button.bg-primary')).toHaveText('Save draft');
  await expect(
    page.getByRole('button', { name: 'Preview request' }),
  ).not.toHaveClass(/bg-primary/);
  const scan = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(scan.violations).toEqual([]);
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  try {
    await save.click();
    await expect(page.getByRole('status')).toHaveText('Saving the draft …');
    await expect(save).toBeDisabled();
    await expect(
      page.getByRole('link', { name: 'Open saved draft' }),
    ).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByRole('status')).toContainText(
    'The save could not be confirmed',
  );
  await expect(input).toBeDisabled();
  await page
    .getByRole('button', { name: 'Retry the same save' })
    .press('Enter');
  await expect(page.getByRole('status')).toHaveText('Draft saved.');
  expect(writes).toBe(2);
  await page.getByRole('link', { name: 'Open saved draft' }).click();
  await expect(page).toHaveURL(
    `/purchase-drafts/${proposal?.draft_id}?tenant=${tenant}&organization=${organization}`,
  );
  await expect(page.getByRole('status')).toHaveText('Draft opened.');
  await expect(page.getByText('input sockets', { exact: true })).toBeVisible();
});

/** Opens the link of a saved draft signed out, on a phone. `owner` is what
 * the session and Procurement answer from now on. */
async function openSavedDraftLink(page: Page) {
  const id = 'a0405c65-051a-41f0-8049-d63d3d9addbf';
  const target = `/purchase-drafts/${id}?tenant=${tenant}&organization=${organization}`;
  const otherTenant = '7ce39b13-bd32-46be-8cf5-e2f2341dd853';
  const owner = { permitted: true, status: 200 };
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id: otherTenant,
            organization_id: otherOrganization,
            permissions: [read],
          },
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: owner.permitted ? [read, write, articleRead] : [write],
          },
        ],
      },
    }),
  );
  const operations: string[] = [];
  await page.route(
    (url) => url.pathname.startsWith('/v1/procurement/manual-draft'),
    (route) => {
      const request = route.request();
      operations.push(request.method());
      expect(request.method()).toBe('GET');
      expect(new URL(request.url()).pathname).toBe(
        `/v1/procurement/manual-drafts/${id}`,
      );
      expect(request.headers()['x-nabs-tenant']).toBe(tenant);
      expect(request.headers()['x-nabs-organization']).toBe(organization);
      if (owner.status !== 200) return route.fulfill({ status: owner.status });
      return route.fulfill({
        json: {
          draft_id: id,
          status: 'draft',
          cost_attribution: 'unsupported',
          revision: 1,
          line: {
            description: 'Synthetic input sockets',
            quantity: '20',
            unit: 'EA',
            price: null,
            supplier: null,
            source: null,
          },
          missing_details: ['supplier', 'price'],
        },
      });
    },
  );
  await connectStockReader(page, 'synthetic-draft-reader');
  await page.setViewportSize({ width: 320, height: 800 });
  // Opening a link in a signed-in tab would first try a silent provider sign-in.
  await forgetWorkspaceSignIn(page);
  await page.goto(target);
  const main = page.getByRole('main');
  const description = main.getByText('Synthetic input sockets', {
    exact: true,
  });
  const signInFromDraft = async () => {
    await openWorkspaceAccess(page, { keyboard: true });
    await page.getByRole('button', { name: 'Sign in with Keycloak' }).click();
    await expect(page).toHaveURL(target);
  };
  await expect(main).toContainText('Sign in to open this purchase draft.');
  await signInFromDraft();
  return { target, owner, operations, main, description, signInFromDraft };
}

test('fixture: a saved draft link restores scope after sign-in and history, without purchasing writes', async ({
  page,
}) => {
  const { target, operations, main, description, signInFromDraft } =
    await openSavedDraftLink(page);
  await expect(main).toContainText('This link belongs to another company');
  await expect(main).toContainText('Company (2)');
  expect(operations).toEqual([]);
  await chooseScope(page, '1');
  await expect(description).toBeVisible();
  await expect(workspaceSearchTrigger(page)).toBeVisible();
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320);
  await main
    .getByRole('link', { name: 'Prepare another draft' })
    .press('Enter');
  await expect(page).toHaveURL('/purchase-drafts');
  await page.goBack();
  await expect(page).toHaveURL(target);
  await expect(description).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL('/purchase-drafts');
  await page.goBack();
  await expect(description).toBeVisible();
  expect(operations).toEqual(['GET', 'GET', 'GET']);

  await chooseScope(page, '0');
  await expect(description).toHaveCount(0);
  await expect(main).toContainText('This link belongs to another company');
  await forgetWorkspaceSignIn(page);
  await page.reload();
  await expect(main).toContainText('Sign in to open this purchase draft.');
  await signInFromDraft();
  await chooseScope(page, '1');
  await expect(description).toBeVisible();
  expect(operations).toEqual(['GET', 'GET', 'GET', 'GET']);
});

test('fixture: a saved draft link names an unavailable, missing or denied draft', async ({
  page,
}) => {
  const { owner, operations, main, description, signInFromDraft } =
    await openSavedDraftLink(page);
  owner.status = 503;
  await chooseScope(page, '1');
  await expect(main).toContainText('The service is unavailable');
  await expect(description).toHaveCount(0);
  owner.status = 404;
  await main
    .getByRole('button', { name: 'Retry opening draft' })
    .press('Enter');
  await expect(main).toContainText('No draft was found for this ID');
  await chooseScope(page, '0');
  owner.status = 403;
  await chooseScope(page, '1');
  await expect(main).toContainText(
    'requires permission in the selected organization',
  );
  expect(operations).toEqual(Array<string>(3).fill('GET'));

  owner.permitted = false;
  await forgetWorkspaceSignIn(page);
  await page.reload();
  await signInFromDraft();
  await chooseScope(page, '1');
  await expect(main).toContainText('where you may not open this');
  await expect(description).toHaveCount(0);
  expect(operations).toHaveLength(3);
  await setWorkspaceLanguage(page, 'de');
  await expect(main).toContainText('in der du das nicht öffnen darfst');
  const help = page.getByRole('button', { name: 'Hilfe zum Bereich' });
  await showPageTools(page);
  await help.press('Enter');
  const guide = page.getByRole('dialog', {
    name: 'Hilfe zum manuellen Einkaufsentwurf',
  });
  await expect(guide.getByRole('heading', { level: 2 })).toBeFocused();
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
});

test('fixture: changing organization aborts a pending preview and clears a previous review', async ({
  page,
}) => {
  let release: () => void = () => {};
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route(previewPath, async (route) => {
    requests++;
    const currentOrganization = route.request().headers()[
      'x-nabs-organization'
    ];
    const exact = currentOrganization === organization;
    const { draft_id, command_id, input } = route.request().postDataJSON();
    if (exact && requests === 2) {
      await delayed;
      return;
    }
    if (input.kind === 'free_text')
      return route.fulfill({
        json: {
          ...previewScope(currentOrganization),
          resolution: {
            status: 'free_text',
            proposal: {
              draft_id,
              missing_details: ['supplier', 'price'],
              command: {
                command_id,
                expected_revision: 0,
                line: {
                  description: input.description,
                  quantity: '20',
                  unit: 'EA',
                  price: null,
                  supplier_id: null,
                  source: null,
                },
              },
            },
          },
        },
      });
    await route.fulfill({
      json: {
        ...previewScope(currentOrganization),
        resolution: exact
          ? {
              status: 'exact_article',
              article,
              proposal: {
                draft_id,
                missing_details: ['supplier', 'price'],
                command: {
                  command_id,
                  expected_revision: 0,
                  line: {
                    description: article.name,
                    quantity: '20',
                    unit: 'EA',
                    price: null,
                    supplier_id: null,
                    source: null,
                  },
                },
              },
            }
          : { status: 'no_match' },
      },
    });
  });
  await signIn(page, [articleRead, write, read], [articleRead, write, read]);
  await openWorkspaceSearch(page);
  await page.getByRole('link', { name: 'Prepare a purchase draft' }).click();
  const input = page.getByRole('textbox', {
    name: 'Describe what you need to buy',
  });
  const preview = page.getByRole('button', { name: 'Preview request' });
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  await input.fill('Order 20 new input sockets for the machine');
  await preview.click();
  await expect(save).toBeVisible();
  const canceled = page.waitForEvent('requestfailed', {
    predicate: (request) => request.url().endsWith('/manual-draft-preview'),
  });
  const requested = page.waitForRequest((request) =>
    request.url().endsWith('/manual-draft-preview'),
  );
  try {
    await preview.click();
    await requested;
    await expect(page.getByRole('status')).toHaveText(
      'Interpreting the request …',
    );
    await chooseScope(page, '1');
    await canceled;
  } finally {
    release();
  }
  await expect(save).toHaveCount(0);
  await expect(input).toHaveValue('');
  await input.fill('Order 20 new input sockets for the machine');
  await preview.click();
  // No article in this organization: the text stays as an unverified description.
  await expect(
    page.getByText('This description has no verified article match.'),
  ).toBeVisible();
});

test('fixture: separates unavailable, denied and ambiguous previews', async ({
  page,
}) => {
  let attempt = 0;
  await page.route(previewPath, (route) => {
    switch (++attempt) {
      case 1:
        return route.fulfill({ status: 503 });
      case 2:
        return route.fulfill({ status: 403 });
      default:
        return route.fulfill({
          json: {
            ...previewScope(),
            resolution: {
              status: 'ambiguous',
              candidates: [article, { ...article, sku: 'NM-2', id: actor }],
              has_more: false,
            },
          },
        });
    }
  });
  await signIn(page);
  await openWorkspaceSearch(page);
  await page.getByRole('link', { name: 'Prepare a purchase draft' }).click();
  await page
    .getByRole('textbox', { name: 'Describe what you need to buy' })
    .fill('Bestelle zwanzig neue Eingangsbuchsen für die Maschine');
  const preview = page.getByRole('button', { name: 'Preview request' });
  await preview.click();
  await expect(page.getByRole('status')).toContainText(
    'The service is unavailable',
  );
  await preview.click();
  await expect(page.getByRole('status')).toContainText('requires permission');
  await preview.click();
  await expect(page.getByRole('status')).toContainText(
    'Several articles match',
  );
  await expect(
    page.getByRole('button', { name: 'NM-1 — input sockets' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save draft', exact: true }),
  ).toHaveCount(0);
  await chooseScope(page, '1');
  await openWorkspaceSearch(page);
  await expect(
    page.getByRole('link', { name: 'Prepare a purchase draft' }),
  ).toHaveCount(0);
  await closeWorkspaceSearch(page);
  await expect(page.getByRole('status')).toContainText('requires permission');
  expect(attempt).toBe(3);
});

test('fixture: a buyer without article access can explicitly preview an unverified description', async ({
  page,
}) => {
  const description = 'On-site calibration';
  let mismatchedScope = true;
  await page.route(previewPath, (route) => {
    const request = route.request();
    const { draft_id, command_id, input } = request.postDataJSON();
    expect(input).toEqual({ kind: 'free_text', description, quantity: 20 });
    return route.fulfill({
      json: {
        ...previewScope(mismatchedScope ? otherOrganization : organization),
        resolution: {
          status: 'free_text',
          proposal: {
            draft_id,
            missing_details: ['supplier', 'price'],
            command: {
              command_id,
              expected_revision: 0,
              line: {
                description,
                quantity: '20',
                unit: 'EA',
                price: null,
                supplier_id: null,
                source: null,
              },
            },
          },
        },
      },
    });
  });
  await signIn(page, [write]);
  await openWorkspaceSearch(page);
  await page.getByRole('link', { name: 'Prepare a purchase draft' }).click();
  await expect(
    page.getByRole('button', { name: 'Find article NM-1000', exact: true }),
  ).toHaveCount(0);
  await page.getByLabel('Describe what you need to buy').fill(description);
  const pieces = page.getByLabel('Number of pieces');
  await expect(pieces).toHaveAccessibleDescription(/Empty means 1/);
  await pieces.fill('20');
  const help = page.getByRole('button', { name: 'View help' });
  await help.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Manual purchase draft guide' }),
  ).toContainText('Preview creates no draft.');
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await expect(pieces).toHaveValue('20');
  const preview = page.getByRole('button', { name: 'Preview request' });
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  await preview.click();
  await expect(page.getByRole('status')).toContainText(
    'The service is unavailable',
  );
  await expect(save).toHaveCount(0);
  mismatchedScope = false;
  await preview.click();
  await expect(
    page.getByText('This description has no verified article match.'),
  ).toBeVisible();
  await expect(save).toBeEnabled();
  await page.route(draftPath, (route) => {
    expect(route.request().method()).toBe('POST');
    return route.fulfill({ status: 403 });
  });
  await save.click();
  await expect(page.getByRole('status')).toContainText('requires permission');
  await expect(save).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Saved purchase draft' }),
  ).toHaveCount(0);
});

test('fixture: one field, one piece by default, and an unknown article becomes an unverified description', async ({
  page,
}) => {
  const description = 'Calibration gauge set';
  const inputs: unknown[] = [];
  await page.route(previewPath, (route) => {
    const { draft_id, command_id, input } = route.request().postDataJSON();
    inputs.push(input);
    if (input.kind === 'exact_name')
      return route.fulfill({
        json: {
          ...previewScope(),
          quantity: '1',
          resolution: { status: 'no_match' },
        },
      });
    return route.fulfill({
      json: {
        ...previewScope(),
        quantity: '1',
        resolution: {
          status: 'free_text',
          proposal: {
            draft_id,
            missing_details: ['supplier', 'price'],
            command: {
              command_id,
              expected_revision: 0,
              line: {
                description,
                quantity: '1',
                unit: 'EA',
                price: null,
                supplier_id: null,
                source: null,
              },
            },
          },
        },
      },
    });
  });
  await signIn(page);
  await openWorkspaceSearch(page);
  await page.getByRole('link', { name: 'Prepare a purchase draft' }).click();
  await page.getByLabel('Describe what you need to buy').fill(description);
  await page.getByRole('button', { name: 'Preview request' }).click();
  await expect(
    page.getByText('This description has no verified article match.'),
  ).toBeVisible();
  expect(inputs).toEqual([
    { kind: 'exact_name', name: description, quantity: 1 },
    { kind: 'free_text', description, quantity: 1 },
  ]);
});
