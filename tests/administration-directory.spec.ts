import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  administrationArea,
  navigateInApp,
  openAdministrationArea,
} from './support/administration';
import {
  expectScope,
  openWorkspaceAccess,
} from './support/workspace-preferences';
import { searchPage } from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const actor = '6a0f5d3e-2a4b-4c1d-9e8f-7a6b5c4d3e2f';
const robin = '242a290f-4bbc-438e-aefe-e3697a8bcd16';
const manage = 'registry.users.manage';

function session(permissions: string[]) {
  return {
    actor_id: actor,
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
  };
}

type Access = (route: Route, method: string, path: string) => Promise<void>;

async function serve(
  page: Page,
  permissions: string[],
  access?: Access,
  path = '/administration/companies',
) {
  const requested: string[] = [];
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/v1/session')
      return route.fulfill({ json: session(permissions) });
    if (
      /^\/v1\/admin\/(users|roles|permissions|api-accesses)/.test(url.pathname)
    ) {
      requested.push(`${request.method()} ${url.pathname}`);
      expect(request.headers()['x-nabs-tenant']).toBe(tenant);
      expect(request.headers()['x-nabs-organization']).toBe(organization);
      if (access) return access(route, request.method(), url.pathname);
    }
    return route.fulfill({ status: 403 });
  });
  await page.goto(path);
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic-administrator');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await expectScope(page);
  await page.goBack();
  await expect(page).toHaveURL(path);
  return requested;
}

test('fixture: people and roles stay out of reach without their grant', async ({
  page,
}) => {
  const requested = await serve(page, ['registry.workspace-model.admin']);
  await expect(administrationArea(page, 'Users')).toHaveCount(0);
  await navigateInApp(page, '/administration/users');
  await expect(page.getByRole('main')).toContainText(
    'Your session may not manage users and roles in this company.',
  );
  expect(requested).toEqual([]);
});

const lockout = {
  type: 'https://notbs.org/problems/access',
  title: 'Lockout',
  status: 409,
  detail: 'Nobody else could manage users and roles afterwards.',
};
const accessRoles = [
  {
    id: 'administrator',
    name: 'Administrator',
    predefined: true,
    modified: false,
    permissions: ['registry.users.manage', 'sales.order.read'],
    new_permissions: [],
  },
  {
    id: 'sales',
    name: 'Sales',
    predefined: true,
    modified: false,
    permissions: ['sales.order.read'],
    new_permissions: ['sales.order.cancel'],
  },
  {
    id: 'night-shift',
    name: 'Night shift',
    predefined: false,
    modified: false,
    permissions: [],
    new_permissions: [],
  },
];
const accessUsers = [
  {
    id: actor,
    username: 'ada@example.com',
    first_name: 'Ada',
    last_name: 'Operator',
    email: 'ada@example.com',
    enabled: true,
    roles: ['administrator'],
    last_sign_in: '2026-12-01T08:00:00Z',
    invited_until: null,
  },
  {
    id: robin,
    username: 'robin@example.com',
    first_name: 'Robin',
    last_name: 'Example',
    email: 'robin@example.com',
    enabled: true,
    roles: ['sales'],
    last_sign_in: null,
    invited_until: '2099-01-05T08:00:00Z',
  },
];
const areas = [
  {
    id: 'sales',
    label: 'Sales',
    permissions: [
      { id: 'sales.order.read', label: 'View sales orders' },
      { id: 'sales.order.cancel', label: 'Cancel sales orders' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    permissions: [
      { id: 'registry.users.manage', label: 'Manage users and roles' },
    ],
  },
];

test('fixture: users get roles, a link for their password and plain conflicts', async ({
  page,
}) => {
  const bodies: unknown[] = [];
  const kim = {
    ...accessUsers[1],
    id: '0d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6',
    first_name: 'Kim',
    last_name: 'New',
    email: 'kim@example.com',
    roles: ['sales'],
  };
  const expires = '2027-01-01T00:00:00Z';
  const mailed: unknown[] = [];
  let added = false;
  let saved = accessUsers;
  await serve(
    page,
    [manage],
    async (route, method, path) => {
      const body = route.request().postDataJSON() as unknown;
      if (body) bodies.push(body);
      if (method === 'GET' && path === '/v1/admin/users')
        return route.fulfill({
          json: {
            users: added ? [...saved, kim] : saved,
            takes_effect_within_seconds: 30,
          },
        });
      if (method === 'GET' && path === '/v1/admin/roles')
        return route.fulfill({ json: { roles: accessRoles } });
      if (method === 'POST' && path === '/v1/admin/users') {
        if ((body as { email: string }).email === 'robin@example.com')
          return route.fulfill({ status: 409, json: { status: 409 } });
        added = true;
        return route.fulfill({
          status: 201,
          json: {
            user: kim,
            invitation: { token: 'ab'.repeat(32), expires_at: expires },
            takes_effect_within_seconds: 30,
          },
        });
      }
      if (method === 'POST' && path.endsWith('/disable'))
        return route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          body: JSON.stringify(lockout),
        });
      if (method === 'POST' && path.endsWith('/password-reset'))
        return route.fulfill({
          json: {
            invitation: { token: 'cd'.repeat(32), expires_at: expires },
          },
        });
      if (method === 'PUT' && path === `/v1/admin/users/${robin}/roles`) {
        const changed = {
          ...accessUsers[1],
          roles: ['sales', 'night-shift'],
        };
        saved = [accessUsers[0], changed];
        return route.fulfill({ json: changed });
      }
      return route.fulfill({ status: 500 });
    },
    '/administration/users',
  );
  const people = page.getByRole('table', { name: 'People' });
  await expect(
    people.getByRole('row', { name: /Robin Example/ }),
  ).toContainText(
    /Sales\s*Enabled\s*Invited, the link works until Jan 5, 2099/,
  );

  await test.step('roles are saved with the time until they apply', async () => {
    await people.getByRole('link', { name: 'Robin Example' }).click();
    await expect(page).toHaveURL(`/administration/users/${robin}`);
    const roles = page.getByRole('group', { name: 'Roles' });
    await expect(roles.getByRole('checkbox', { name: 'Sales' })).toBeChecked();
    const nightShift = roles.getByRole('checkbox', { name: 'Night shift' });
    await nightShift.click();
    await expect(nightShift).toBeChecked();
    await page.getByRole('button', { name: 'Save roles' }).click();
    await expect(
      page.getByText('Saved. Takes effect within 30 seconds.'),
    ).toBeVisible();
    await expect(
      people.getByRole('row', { name: /Robin Example/ }),
    ).toContainText('Sales, Night shift');
  });

  await test.step('a lockout shows the owner explanation inline', async () => {
    await people.getByRole('link', { name: 'Ada Operator' }).click();
    const account = page.getByRole('region', { name: 'Account' });
    await account.getByRole('button', { name: 'Disable' }).click();
    const confirm = page.getByRole('dialog', { name: 'Ada Operator' });
    await expect(confirm).toContainText('signed out at once');
    await confirm.getByRole('button', { name: 'Disable' }).click();
    await expect(account).toContainText(lockout.detail);
    await account.getByRole('button', { name: 'Reset password' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Reset password' })
      .click();
    await expect(
      account.getByRole('group', { name: 'Link to set the password' }),
    ).toContainText('/invitation#' + 'cd'.repeat(32));
    await page.getByRole('link', { name: 'Cancel' }).click();
  });

  await test.step('a new person gets a link, copied or mailed', async () => {
    await page.getByRole('link', { name: 'Add a person' }).click();
    const form = page.getByRole('main');
    await form.getByLabel('First name').fill('Kim');
    await form.getByLabel('Last name').fill('New');
    await form.getByLabel('E-mail').fill('robin@example.com');
    const sales = form.getByRole('checkbox', { name: 'Sales' });
    await sales.click();
    await expect(sales).toBeChecked();
    await form.getByRole('button', { name: 'Add person' }).click();
    await expect(form).toContainText(
      'Someone with this e-mail address already exists.',
    );
    await form.getByLabel('E-mail').fill('kim@example.com');
    await form.getByRole('button', { name: 'Add person' }).click();
    const secret = form.getByRole('group', {
      name: 'Link for Kim New',
    });
    await expect(secret).toContainText('/invitation#' + 'ab'.repeat(32));
    await page.route('**/v1/documents/mail/invitation', async (route) => {
      mailed.push(route.request().postDataJSON());
      await route.fulfill({ status: mailed.length === 1 ? 409 : 204 });
    });
    const send = secret.getByRole('button', { name: 'Send by e-mail' });
    await send.click();
    await expect(secret).toContainText('No mailbox is set up');
    await send.click();
    await expect(secret).toContainText('Sent to kim@example.com.');
    expect(mailed[1]).toEqual({
      to: 'kim@example.com',
      token: 'ab'.repeat(32),
    });
    await expect(form).toContainText('Added. Takes effect within 30 seconds.');
    await form.getByRole('link', { name: 'Back to the users' }).click();
    await expect(people.getByRole('row', { name: /Kim New/ })).toBeVisible();
  });

  // The central search narrows the people on the page without a request.
  await searchPage(page, 'kim');
  await expect(people.getByRole('row', { name: /Robin Example/ })).toHaveCount(
    0,
  );
  expect(bodies).toEqual([
    { roles: ['sales', 'night-shift'] },
    {
      first_name: 'Kim',
      last_name: 'New',
      email: 'robin@example.com',
      roles: ['sales'],
    },
    {
      first_name: 'Kim',
      last_name: 'New',
      email: 'kim@example.com',
      roles: ['sales'],
    },
  ]);
});

test('fixture: a new role copies permissions, adds more and is saved in one step', async ({
  page,
}) => {
  const bodies: unknown[] = [];
  await serve(
    page,
    [manage],
    async (route, method, path) => {
      if (method === 'GET' && path === '/v1/admin/permissions')
        return route.fulfill({
          json: { areas, takes_effect_within_seconds: 30 },
        });
      if (method === 'GET' && path === '/v1/admin/roles')
        return route.fulfill({ json: { roles: accessRoles } });
      if (method === 'POST' && path === '/v1/admin/roles') {
        const body = route.request().postDataJSON() as { name: string };
        bodies.push(body);
        if (body.name === 'Sales')
          return route.fulfill({ status: 409, json: { status: 409 } });
        return route.fulfill({
          status: 201,
          json: {
            id: 'shipping',
            predefined: false,
            modified: false,
            new_permissions: [],
            ...body,
          },
        });
      }
      return route.fulfill({ status: 500 });
    },
    '/administration/roles',
  );
  await page.getByRole('link', { name: 'New role' }).click();
  const main = page.getByRole('main');
  const name = main.getByLabel('Role name');
  const create = main.getByRole('button', { name: 'Create role' });
  await create.click();
  await expect(name).toBeFocused();
  await name.fill('Sales');
  await main
    .getByLabel('Start with the permissions of')
    .selectOption({ label: 'Sales' });
  await expect(
    main.getByRole('checkbox', { name: 'View sales orders' }),
  ).toBeChecked();
  const cancel = main.getByRole('checkbox', { name: 'Cancel sales orders' });
  await cancel.click();
  await expect(cancel).toBeChecked();
  await expect(main).toContainText('2 permissions chosen');
  await create.click();
  await expect(main).toContainText('A role with this name already exists.');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await name.fill('Shipping');
  await create.click();
  await expect(page).toHaveURL(/\/administration\/roles$/);
  const permissions = ['sales.order.read', 'sales.order.cancel'];
  expect(bodies).toEqual([
    { name: 'Sales', permissions },
    { name: 'Shipping', permissions },
  ]);
});

test('fixture: the roles matrix saves ticked permissions and keeps roles in use', async ({
  page,
}) => {
  const bodies: unknown[] = [];
  await serve(
    page,
    [manage],
    async (route, method, path) => {
      const body = route.request().postDataJSON() as unknown;
      if (method === 'GET' && path === '/v1/admin/permissions')
        return route.fulfill({
          json: { areas, takes_effect_within_seconds: 30 },
        });
      if (method === 'GET' && path === '/v1/admin/roles')
        return route.fulfill({ json: { roles: accessRoles } });
      if (method === 'PUT') {
        bodies.push(body);
        return route.fulfill({
          json: {
            ...accessRoles.find(({ id }) => path.endsWith(`/${id}`)),
            modified: true,
            new_permissions: [],
            ...(body as object),
          },
        });
      }
      if (method === 'DELETE' && path === '/v1/admin/roles/night-shift')
        return route.fulfill({ status: 409, json: { status: 409 } });
      return route.fulfill({ status: 500 });
    },
    '/administration/roles',
  );
  const matrix = page.getByRole('table', { name: 'Permissions by role' });
  const cancel = matrix.getByRole('checkbox', {
    name: 'Cancel sales orders – Sales',
  });
  await expect(cancel).not.toBeChecked();
  const warning = page
    .getByRole('group', { name: 'Permissions by role' })
    .getByText(/no longer receives automatic permission updates/);
  await expect(warning).toBeHidden();
  await expect(
    matrix.getByRole('row', { name: /Cancel sales orders/ }),
  ).toContainText('New');
  // The spartan checkbox renders its state after the click.
  await cancel.click();
  await expect(cancel).toBeChecked();
  await expect(page.getByText('Unsaved changes: Sales')).toBeVisible();
  await expect(warning).toBeVisible();
  await matrix
    .getByRole('button', { name: 'Sales', exact: true })
    .press('Enter');
  await expect(cancel).toBeChecked();
  expect(bodies).toHaveLength(0);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('main')).toContainText(
    'Saved. Takes effect within 30 seconds.',
  );
  await expect(warning).toBeHidden();
  await expect(
    page.getByRole('row', { name: /^Sales/ }).getByText('Predefined, changed'),
  ).toBeVisible();
  expect(bodies).toEqual([
    { name: 'Sales', permissions: ['sales.order.read', 'sales.order.cancel'] },
  ]);

  await page.getByRole('link', { name: 'Night shift', exact: true }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Night shift' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page.getByRole('main')).toContainText(
    'People still have this role. Take it away from them first.',
  );

  await test.step('a role gets a new name and permission on its own page', async () => {
    await page.getByLabel('Role name').fill('Late shift');
    const read = page
      .getByRole('group', { name: 'Sales', exact: true })
      .getByRole('checkbox', { name: 'View sales orders' });
    await read.click();
    await expect(read).toBeChecked();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL('/administration/roles');
    expect(bodies.at(-1)).toEqual({
      name: 'Late shift',
      permissions: ['sales.order.read'],
    });
  });
});

test('fixture: an API access shows its secret once and can get a new one', async ({
  page,
}) => {
  const tokenUrl = 'https://sign-in.example.test/realms/nabs/token';
  const existing = {
    id: '0c9f6d4e-58a1-4b8e-9f3a-2d7c1e6b5a40',
    client_id: 'api-3f9a1c7e2b40',
    name: 'Drawing bridge',
    roles: ['sales'],
    created_at: '2026-12-01T09:15:00Z',
    rotated_at: null,
  };
  const bodies: unknown[] = [];
  const requested = await serve(
    page,
    [manage],
    async (route, method, path) => {
      if (method === 'GET' && path === '/v1/admin/roles')
        return route.fulfill({ json: { roles: accessRoles } });
      if (method === 'GET' && path === '/v1/admin/api-accesses')
        return route.fulfill({
          json: {
            api_accesses: [existing],
            token_url: tokenUrl,
            takes_effect_within_seconds: 30,
          },
        });
      if (method === 'POST' && path === '/v1/admin/api-accesses') {
        const body = route.request().postDataJSON() as { name: string };
        bodies.push(body);
        if (body.name === existing.name)
          return route.fulfill({ status: 409, json: { status: 409 } });
        return route.fulfill({
          status: 201,
          json: {
            api_access: {
              ...existing,
              id: '5b7d1e2f-3a4c-4d5e-8f6a-7b8c9d0e1f2a',
              client_id: 'api-9e8d7c6b5a41',
              name: body.name,
              roles: ['night-shift'],
              created_at: '2026-12-20T10:00:00Z',
            },
            client_secret: 'synthetic-secret-one-0001',
            token_url: tokenUrl,
            takes_effect_within_seconds: 30,
          },
        });
      }
      if (
        method === 'POST' &&
        path === `/v1/admin/api-accesses/${existing.id}/secret`
      )
        return route.fulfill({
          json: {
            api_access: { ...existing, rotated_at: '2026-12-20T10:05:00Z' },
            client_secret: 'synthetic-secret-two-0002',
            token_url: tokenUrl,
          },
        });
      if (
        method === 'DELETE' &&
        path === `/v1/admin/api-accesses/${existing.id}`
      )
        return route.fulfill({ status: 204 });
      return route.fulfill({ status: 500 });
    },
    '/administration/api-access',
  );
  await expect(
    page.getByRole('heading', { name: 'API & AI programs', level: 1 }),
  ).toBeVisible();
  const list = page.getByRole('region', { name: 'API accesses' });
  await expect(list).toContainText('Drawing bridge');
  await expect(list).toContainText('api-3f9a1c7e2b40');
  await expect(list).toContainText('Sales');

  // A role is required; a taken name says so.
  await page.getByRole('link', { name: 'Create API access' }).click();
  await expect(page).toHaveURL('/administration/api-access/new');
  const name = page.getByLabel('Name', { exact: true });
  const create = page.getByRole('button', { name: 'Create API access' });
  await name.fill('Drawing bridge');
  await create.click();
  await expect(page.getByRole('main')).toContainText('Pick at least one role.');
  expect(bodies).toHaveLength(0);
  const nightShift = page.getByRole('checkbox', { name: 'Night shift' });
  await nightShift.click();
  await expect(nightShift).toBeChecked();
  await create.click();
  await expect(page.getByRole('main')).toContainText(
    'An API access with this name already exists.',
  );
  await name.fill('Parts list sync');
  await create.click();
  const secret = page.getByRole('region', {
    name: 'Secret for Parts list sync',
  });
  await expect(secret).toContainText('synthetic-secret-one-0001');
  await expect(secret).toContainText('api-9e8d7c6b5a41');
  await expect(secret).toContainText(tokenUrl);
  await expect(secret).toContainText('shown only this once');
  await expect(
    secret.getByRole('button', { name: 'Copy Secret' }),
  ).toBeVisible();
  expect(bodies.at(-1)).toEqual({
    name: 'Parts list sync',
    roles: ['night-shift'],
  });
  await secret.getByRole('link', { name: 'Back to the API accesses' }).click();
  await expect(page.getByText('synthetic-secret-one-0001')).toHaveCount(0);

  // A new secret only after confirming; the old one stops working.
  await list.getByRole('button', { name: 'New secret Drawing bridge' }).click();
  const rotate = page.getByRole('dialog', { name: 'New secret' });
  await expect(rotate).toContainText('The old secret stops working at once.');
  await rotate.getByRole('button', { name: 'New secret' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Secret for Drawing bridge' }),
  ).toContainText('synthetic-secret-two-0002');
  await page.getByRole('button', { name: 'Done' }).click();

  await list.getByRole('button', { name: 'Delete Drawing bridge' }).click();
  await page
    .getByRole('dialog', { name: 'Delete' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(list).toContainText('Drawing bridge was deleted.');
  await expect(list.getByRole('row', { name: /api-3f9a1c7e2b40/ })).toHaveCount(
    0,
  );
  expect(requested).toContain(`DELETE /v1/admin/api-accesses/${existing.id}`);
});
