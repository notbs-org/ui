import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Contacts of a customer and notes with a reminder. Synthetic data only.
const customer = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const colleague = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e60';
const theirs = {
  id: '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e61',
  text: 'Wants a second oven in spring.',
  at: '2026-12-01T09:00:00Z',
  remind_on: null as string | null,
  person: { id: colleague, name: 'Alex Example' },
};
const main = { name: 'Mara Lind', email: 'mara.lind@bakery.example' };
type Note = typeof theirs;
type Person = Record<string, string>;

async function open(page: Page, baseURL: string | undefined, path = '/file') {
  const state = {
    me: '',
    notes: [theirs] as Note[],
    contacts: [main] as Person[],
    revision: 2,
    writes: [] as [string, string, unknown][],
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['master-data.partner.read', 'master-data.partner.details.write'],
    (route, { pathname }) => {
      const request = route.request();
      const method = request.method();
      const partner = {
        id: customer,
        code: 'K-10002',
        name: 'Synthetic Bakery',
        roles: ['customer'],
      };
      const body = method === 'GET' ? null : request.postDataJSON();
      if (method !== 'GET') state.writes.push([method, pathname, body]);
      if (pathname === `/v1/partners/${customer}`)
        return route.fulfill({
          json: {
            ...partner,
            ...scope,
            schema_version: 1,
            revision: state.revision,
            contacts: state.contacts,
          },
        });
      if (pathname === `/v1/partners/${customer}/set-contacts`) {
        state.contacts = body.contacts;
        state.revision += 1;
        return route.fulfill({ status: 204 });
      }
      if (pathname === `/v1/workspace/partners/${customer}/file`) {
        const due = state.notes.filter((note) => note.remind_on);
        return route.fulfill({
          json: {
            partner,
            figures: [],
            exceptions: due.map((note) => ({
              severity: 'warning',
              record: { kind: 'partner-note', id: note.id },
              title: {
                key: 'partner-file.reminder',
                params: { text: note.text },
                text: `Reminder: ${note.text}`,
              },
              due: note.remind_on,
            })),
            entries: state.notes.map((note) => ({
              id: `partner-note:${note.id}:noted`,
              at: note.at,
              record: { kind: 'partner-note', id: note.id },
              source: 'user',
              title: {
                key: 'partner-file.note',
                params: { text: note.text },
                text: note.text,
              },
              actor: note.person,
              refs: [],
              attachments: [],
              severity: 'info',
            })),
            next_before: null,
            omitted: [],
          },
        });
      }
      if (pathname === `/v1/workspace/partners/${customer}/notes`) {
        if (method === 'GET')
          return route.fulfill({ json: { items: state.notes } });
        const note = {
          id: body.id,
          text: body.text,
          at: '2026-12-02T09:00:00Z',
          remind_on: body.remind_on,
          person: { id: state.me, name: 'Kim Sample' },
        };
        state.notes = [note, ...state.notes];
        return route.fulfill({ status: 201, json: note });
      }
      const [, id, done] =
        /^\/v1\/workspace\/notes\/([^/]+)(\/done)?$/.exec(pathname) ?? [];
      if (!id) return undefined;
      const note = state.notes.find((known) => known.id === id);
      if (!note) return route.fulfill({ status: 404 });
      if (method === 'DELETE') {
        state.notes = state.notes.filter((known) => known !== note);
        return route.fulfill({ status: 204 });
      }
      const changed = { ...note, ...(done ? { remind_on: null } : body) };
      state.notes = state.notes.map((known) =>
        known === note ? changed : known,
      );
      return route.fulfill({ json: changed });
    },
  );
  state.me = await page.evaluate(async () => {
    const answer = await fetch('/v1/session', {
      headers: { Authorization: 'Bearer synthetic-walkthrough' },
    });
    return ((await answer.json()) as { actor_id: string }).actor_id;
  });
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/partners/${customer}${path}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  return { state, unexpected };
}

test('fixture: a note reminds its author and is done with one click', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await open(page, baseURL);
  const file = page.getByRole('main');
  await file.getByRole('button', { name: 'Add note' }).click();
  const dialog = page.getByRole('dialog', { name: 'New note' });
  await dialog
    .getByLabel('What was said or agreed?')
    .fill('Ask whether the budget is approved.');
  await dialog.getByRole('button', { name: 'In 1 week' }).click();
  expect(
    (await new AxeBuilder({ page }).include('hlm-dialog-content').analyze())
      .violations,
  ).toEqual([]);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  const [, , sent] = state.writes[0];
  const week = new Date();
  week.setDate(week.getDate() + 7);
  expect(sent).toMatchObject({
    text: 'Ask whether the budget is approved.',
    remind_on: `${week.getFullYear()}-${String(week.getMonth() + 1).padStart(2, '0')}-${String(week.getDate()).padStart(2, '0')}`,
  });
  const todo = file.getByRole('region', { name: 'To do' });
  await expect(todo).toContainText('Reminder: Ask whether');
  await expect(file.getByRole('tabpanel')).toContainText('Kim Sample');

  await file.getByRole('tab', { name: /Notes/ }).click();
  const notes = file.getByRole('tabpanel');
  await expect(notes.getByRole('listitem')).toHaveCount(2);
  // Only one's own words can be changed.
  await expect(notes.getByRole('button', { name: /^Edit/ })).toHaveCount(1);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await todo.getByRole('button', { name: /^Done/ }).click();
  await expect(todo).toContainText('Nothing needs you right now.');
  await expect(notes).toContainText('Ask whether the budget is approved.');
  await expect(notes).not.toContainText('Reminder');

  await notes.getByRole('button', { name: /^Delete: Ask/ }).click();
  const ask = page.getByRole('dialog', { name: 'Delete this note for good?' });
  await ask.getByRole('button', { name: 'Delete' }).click();
  await expect(notes.getByRole('listitem')).toHaveCount(1);
  expect(state.writes.map(([method]) => method)).toEqual([
    'POST',
    'POST',
    'DELETE',
  ]);
  expect(unexpected).toEqual([]);
});

test('fixture: several contacts, the first is the main one', async ({
  page,
  baseURL,
}) => {
  const { state, unexpected } = await open(page, baseURL);
  const contacts = page.getByRole('region', { name: 'Contacts' });
  await expect(
    contacts.getByRole('link', { name: main.email }),
  ).toHaveAttribute('href', `mailto:${main.email}`);
  await contacts.getByRole('button', { name: 'Add contact' }).click();
  const dialog = page.getByRole('dialog', { name: 'New contact' });
  await dialog.getByLabel('Name').fill('Jo Sample');
  await dialog.getByLabel('Role').fill('Site manager');
  await dialog.getByLabel('Phone').fill('+49 711 / 000-12');
  await dialog.getByLabel('E-mail').fill('jo@bakery');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toContainText('Check the e-mail address.');
  await dialog.getByLabel('E-mail').fill('');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  const jo = {
    name: 'Jo Sample',
    role: 'Site manager',
    phone: '+49 711 / 000-12',
  };
  expect(state.writes).toEqual([
    [
      'POST',
      `/v1/partners/${customer}/set-contacts`,
      { expected_revision: 2, contacts: [main, jo] },
    ],
  ]);
  await expect(contacts.getByRole('link', { name: jo.phone })).toHaveAttribute(
    'href',
    'tel:+4971100012',
  );
  await expect(contacts.getByRole('listitem').first()).toContainText(
    'Main contact',
  );
  await contacts.getByRole('button', { name: 'Edit Jo Sample' }).click();
  await page.getByRole('checkbox', { name: 'Make main contact' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(contacts.getByRole('listitem').first()).toContainText('Jo');
  expect(state.contacts).toEqual([jo, main]);
  await contacts.getByRole('button', { name: 'Edit Mara Lind' }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(contacts.getByRole('listitem')).toHaveCount(1);
  expect(state.contacts).toEqual([jo]);
  expect(unexpected).toEqual([]);
});
