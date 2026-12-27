import { expect, test } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

test('fixture: allowed senders that could not be read are never saved as an empty list', async ({
  page,
  baseURL,
}) => {
  let failing = true;
  const writes: unknown[] = [];
  const sender = {
    address: 'jo@example.test',
    user_id: 'a1b2c3d4-0000-4000-8000-000000000001',
    name: 'Jo Example',
  };
  await openFixtureWorkspace(
    page,
    baseURL,
    ['documents.mail.configure'],
    (route, url) => {
      if (url.pathname === '/v1/documents/assistant/requests')
        return route.fulfill({ json: { items: [] } });
      if (url.pathname !== '/v1/documents/assistant/senders') return undefined;
      if (route.request().method() === 'PUT')
        writes.push(route.request().postDataJSON());
      return failing
        ? route.fulfill({ status: 503 })
        : route.fulfill({ json: { items: [sender] } });
    },
  );
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/administration/assistant-mail?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  const main = page.getByRole('main');
  await expect(main.getByText('could not be loaded completely')).toBeVisible();
  await expect(main.getByText('No sender yet')).toHaveCount(0);
  const save = main.getByRole('button', { name: 'Save senders' });
  await expect(save).toHaveCount(0);

  failing = false;
  await main.getByRole('button', { name: 'Try again' }).click();
  await expect(main.getByLabel('Mail address')).toHaveValue(sender.address);
  await save.click();
  await expect(main.getByText('Senders saved.')).toBeVisible();
  expect(writes).toEqual([{ items: [sender] }]);
});

test('fixture: a mail to the assistant shows where it stands and can be deleted', async ({
  page,
  baseURL,
}) => {
  const deleted: string[] = [];
  const request = (last: number, fields: object) => ({
    id: `a1b2c3d4-0000-4000-8000-00000000010${last}`,
    received_at: '2026-12-27T08:00:00Z',
    from: 'jo@example.test',
    subject: `Mail ${last}`,
    state: 'accepted',
    reason: null,
    user_id: 'a1b2c3d4-0000-4000-8000-000000000001',
    user_name: 'Jo Example',
    reply: 'sent',
    attachments: [],
    done_at: null,
    ...fields,
  });
  await openFixtureWorkspace(
    page,
    baseURL,
    ['documents.mail.configure'],
    (route, url) => {
      if (url.pathname === '/v1/documents/assistant/senders')
        return route.fulfill({ json: { items: [] } });
      if (url.pathname === '/v1/documents/assistant/requests')
        return route.fulfill({
          json: {
            items: [
              request(1, {}),
              request(2, { done_at: '2026-12-27T09:00:00Z' }),
              request(3, { state: 'ignored', reason: 'unknown_sender' }),
            ],
          },
        });
      if (route.request().method() !== 'DELETE') return undefined;
      deleted.push(url.pathname);
      return route.fulfill({ status: 204 });
    },
  );
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/administration/assistant-mail?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  const main = page.getByRole('main');
  const row = (name: string) => main.getByRole('row').filter({ hasText: name });
  await expect(row('Mail 1')).toContainText('Open');
  await expect(row('Mail 1').getByRole('link')).toHaveAttribute(
    'href',
    /\/assistant\/requests\/a1b2c3d4-0000-4000-8000-000000000101/,
  );
  await expect(row('Mail 2')).toContainText('Done');
  await expect(row('Mail 3').getByRole('link')).toHaveCount(0);

  await row('Mail 3').getByRole('button').click();
  expect(deleted).toEqual([]);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete mail' })
    .click();
  await expect(row('Mail 3')).toHaveCount(0);
  expect(deleted).toEqual([
    '/v1/documents/assistant/requests/a1b2c3d4-0000-4000-8000-000000000103',
  ]);
});
