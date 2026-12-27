import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  nominalFromInput,
  readAssignment,
  saveAssignment,
  type Assignment,
} from '../src/article-classification-api';
import {
  chooseScope,
  expectScope,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';
import { openWorkspaceSearch } from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherTenant = '67d93148-98a5-4c6e-98ef-178aab0a6288';
const otherOrganization = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const key = (n: number) =>
  `d3e793fb-75a7-45f6-8f66-${String(n).padStart(12, '0')}`;
const article = {
  id: key(1),
  sku: 'PART-215',
  name: 'Test screw',
  revision: 1,
};
const classId = key(2);
const material = key(3);
const thread = key(4);
const mass = key(5);
const count = key(6);
const finish = key(7);
const galvanized = key(8);
const treatments = key(9);
const samples = key(10);
const detail = `/products/${article.id}?tenant=${tenant}&organization=${organization}`;
const current = `/v1/articles/${article.id}/classification`;
const classPath = `/v1/classification/classes/${classId}/revisions`;
const schema = {
  name: 'Machine screw',
  attributes: [
    { attribute_id: material, required: true },
    { attribute_id: thread, required: true },
    { attribute_id: mass, required: false },
    { attribute_id: count, required: false },
    { attribute_id: finish, required: false },
  ],
};
const definitions = {
  [material]: {
    name: 'Material',
    constraint: { type: 'enum', allowed_values: ['Steel', 'Brass'] },
  },
  [thread]: { name: 'Thread', constraint: { type: 'text' } },
  [mass]: { name: 'Nominal mass', constraint: { type: 'decimal', unit: 'KG' } },
  [count]: { name: 'Test count', constraint: { type: 'integer' } },
  [finish]: { name: 'Finish', constraint: { type: 'text' } },
  [galvanized]: { name: 'Galvanized', constraint: { type: 'boolean' } },
  [treatments]: {
    name: 'Surface treatments',
    constraint: {
      type: 'multi_select',
      allowed_ids: ['oiled', 'sanded', 'sealed'],
      max_selections: 2,
    },
  },
  [samples]: {
    name: 'Sample treatments',
    constraint: {
      type: 'multi_select',
      allowed_ids: ['oiled', 'sanded', 'sealed'],
      max_selections: 2,
    },
  },
};

const zeros: Assignment = {
  class_id: classId,
  class_revision: 2,
  values: [
    { attribute_id: material, nominal: { type: 'enum', value: 'Steel' } },
    { attribute_id: thread, nominal: { type: 'text', value: ' M8 ' } },
    {
      attribute_id: mass,
      nominal: { type: 'decimal', value: '0', unit: 'KG' },
    },
    { attribute_id: count, nominal: { type: 'integer', value: 0 } },
  ],
};

test('fixture: assignment transport preserves nominal precision and requires an exact owner acknowledgement', async () => {
  const decimal = { type: 'decimal', unit: 'KG' } as const;
  expect(nominalFromInput(decimal, '999999999999999999,123456', true)).toEqual({
    type: 'decimal',
    value: '999999999999999999.123456',
    unit: 'KG',
  });
  expect(nominalFromInput(decimal, '0,00', true)).toEqual({
    type: 'decimal',
    value: '0',
    unit: 'KG',
  });
  for (const invalid of [
    '',
    '-1',
    '+0',
    '1e3',
    '1,1234567',
    '1000000000000000000',
  ])
    expect(nominalFromInput(decimal, invalid, true), invalid).toBeNull();
  expect(nominalFromInput({ type: 'integer' }, '-2147483648', true)).toEqual({
    type: 'integer',
    value: -2147483648,
  });
  expect(nominalFromInput({ type: 'integer' }, '2147483648', true)).toBeNull();

  const originalFetch = globalThis.fetch;
  const requests: {
    input: string;
    method: string | undefined;
    body: BodyInit | null | undefined;
  }[] = [];
  let response = new Response(null, { status: 404 });
  const signal = new AbortController().signal;
  try {
    globalThis.fetch = async (input, init) => {
      requests.push({
        input: String(input),
        method: init?.method,
        body: init?.body,
      });
      return response;
    };
    expect(await readAssignment({}, signal, article.id, null)).toEqual({
      kind: 'unavailable',
    });
    response = Response.json(
      { status: 404, detail: 'Classification resource not found' },
      {
        status: 404,
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );
    expect(await readAssignment({}, signal, article.id, null)).toEqual({
      kind: 'unknown',
    });
    response = Response.json(zeros, {
      status: 201,
      headers: { 'Content-Location': `${current}/revisions/2` },
    });
    expect(
      await saveAssignment(
        {},
        signal,
        article.id,
        {
          revision: 1,
          assignment: zeros,
        },
        new Set(),
      ),
    ).toBe('uncertain');
    expect(requests.at(-1)).toEqual({
      input: `${current}/revisions/1`,
      method: 'PUT',
      body: JSON.stringify(zeros),
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fixture: multi-select assignment decoding keeps empty distinct from omitted and rejects noncanonical owner IDs', async () => {
  const originalFetch = globalThis.fetch;
  const signal = new AbortController().signal;
  const revision = 1;
  const path = `${current}/revisions/${revision}`;
  let response = new Response(null, { status: 406 });
  try {
    globalThis.fetch = async (input, init) => {
      expect(input).toBe(path);
      expect(
        new Headers(init?.headers).get('X-Nabs-Classification-Multi-Select'),
      ).toBe('true');
      return response;
    };
    const read = () => readAssignment({}, signal, article.id, revision);
    expect(await read()).toEqual({ kind: 'unsupported' });
    const omitted = { class_id: classId, class_revision: 2, values: [] };
    response = Response.json(omitted, {
      headers: { 'Content-Location': path },
    });
    expect(await read()).toEqual({
      kind: 'ready',
      value: { revision, assignment: omitted },
    });
    for (const [ids, canonical] of [
      [[], true],
      [['oiled', 'sanded'], true],
      [['sanded', 'oiled'], false],
      [['oiled', 'oiled'], false],
      [['Oiled'], false],
      [Array.from({ length: 9 }, (_, i) => `id${i}`), false],
    ] as const) {
      const assignment = {
        class_id: classId,
        class_revision: 2,
        values: [
          {
            attribute_id: treatments,
            nominal: { type: 'multi_select', values: ids },
          },
        ],
      };
      response = Response.json(assignment, {
        headers: { 'Content-Location': path },
      });
      expect(await read()).toEqual(
        canonical
          ? { kind: 'ready', value: { revision, assignment } }
          : { kind: 'unavailable' },
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function missing(route: Route) {
  return route.fulfill({
    status: 404,
    contentType: 'application/problem+json',
    body: JSON.stringify({
      status: 404,
      detail: 'Classification resource not found',
    }),
  });
}

async function connect(page: Page) {
  await openWorkspaceAccess(page);
  await page.getByLabel('Demo token').fill('synthetic-nominal-fixture');
  await page
    .getByRole('button', { name: 'Use for this session' })
    .press('Enter');
  await expectScope(page);
}

async function fixture(
  page: Page,
  options: {
    writer?: boolean;
    boolean?: boolean;
    multiSelect?: boolean;
    baseline?: Assignment;
    put?: (
      route: Route,
      command: Assignment,
      history: Map<number, Assignment>,
    ) => Promise<void>;
    exact?: (route: Route) => Promise<void>;
  } = {},
) {
  const reads: string[] = [];
  const writes: { path: string; command: Assignment }[] = [];
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: key(100),
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: [
              'master-data.article.read',
              'master-data.classification.read',
              ...(options.writer ? ['master-data.classification.assign'] : []),
            ],
          },
          {
            tenant_id: tenant,
            organization_id: otherOrganization,
            permissions: ['master-data.article.read'],
          },
          {
            tenant_id: otherTenant,
            organization_id: organization,
            permissions: ['master-data.article.read'],
          },
        ],
      },
    }),
  );
  await page.route(`**/v1/articles/${article.id}`, (route) =>
    route.fulfill({ json: article }),
  );
  await page.route('**/v1/articles:find-by-sku**', (route) => {
    const request = route.request();
    if (request.method() === 'HEAD') return route.fulfill({ status: 204 });
    expect(request.method()).toBe('GET');
    expect(new URL(request.url()).searchParams.get('sku')).toBe(article.sku);
    return route.fulfill({ json: article });
  });
  const history = new Map<number, Assignment>();
  if (options.baseline) history.set(1, options.baseline);
  await page.route(`**${current}**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const optIn = request.headers()['x-nabs-classification-types'];
    const multiSelect = request.headers()['x-nabs-classification-multi-select'];
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    if (request.method() === 'PUT') {
      const command: Assignment = request.postDataJSON();
      expect(optIn).toBe(
        options.boolean && command.class_revision === 2 ? 'boolean' : undefined,
      );
      expect(multiSelect).toBe(options.multiSelect ? 'true' : undefined);
      writes.push({ path: pathname, command });
      if (options.put) return options.put(route, command, history);
      history.set(Number(pathname.split('/').at(-1)), command);
      return route.fulfill({
        status: 201,
        headers: { 'Content-Location': pathname },
        json: command,
      });
    }
    expect(request.method()).toBe('GET');
    expect(optIn).toBe('boolean');
    expect(multiSelect).toBe('true');
    reads.push(pathname);
    if (pathname !== current && options.exact) return options.exact(route);
    const revision =
      pathname === current
        ? Math.max(...history.keys())
        : Number(pathname.split('/').at(-1));
    const assignment = history.get(revision);
    return assignment
      ? route.fulfill({
          headers: { 'Content-Location': `${current}/revisions/${revision}` },
          json: assignment,
        })
      : missing(route);
  });
  await page.route('**/v1/classification/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/v1/classification/classes')
      return route.fulfill({
        json: {
          items: [{ id: classId, revision: 2, articles: 1, class: schema }],
        },
      });
    if (pathname === `${classPath}/1` || pathname === `${classPath}/2`)
      return route.fulfill({
        json: {
          ...schema,
          name: pathname.endsWith('/1') ? 'Historical screw' : schema.name,
          attributes: [
            ...schema.attributes,
            ...(options.boolean && pathname.endsWith('/2')
              ? [{ attribute_id: galvanized, required: false }]
              : []),
            ...(options.multiSelect
              ? [
                  { attribute_id: treatments, required: true },
                  { attribute_id: samples, required: false },
                ]
              : []),
          ],
        },
      });
    return route.fulfill({
      json: definitions[pathname.split('/').at(-1) ?? ''],
    });
  });
  return { reads, writes };
}

async function openDetail(page: Page) {
  await page.goto(detail);
  await connect(page);
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  await expect(page).toHaveURL(detail);
  await openClassification(page);
}

// The attributes sit on the article overview.
async function openClassification(page: Page) {
  await expect(
    page.getByRole('heading', { name: 'Attributes', exact: true }),
  ).toBeVisible();
}

async function draft(page: Page) {
  await page.getByRole('button', { name: 'Choose a class' }).press('Enter');
  await page
    .getByRole('combobox', { name: 'Class', exact: true })
    .selectOption(`${classId}@2`);
  await expect(page.getByLabel('Thread', { exact: true })).toBeVisible();
}

async function fillZeros(page: Page) {
  await page.getByLabel('Material', { exact: true }).selectOption('Steel');
  await page.getByLabel('Thread', { exact: true }).fill(' M8 ');
  await page.getByLabel('Nominal mass', { exact: true }).fill('0,000');
  await page.getByLabel('Test count', { exact: true }).fill('0');
}

test('fixture: a required multi-select records known none while an optional slot stays unknown', async ({
  page,
}) => {
  const { writes } = await fixture(page, {
    writer: true,
    multiSelect: true,
    boolean: true,
  });
  await openDetail(page);
  await draft(page);
  await fillZeros(page);
  const save = page.getByRole('button', { name: 'Save attributes' });
  const treatmentsGroup = page.getByRole('group', {
    name: 'Surface treatments',
  });
  const known = treatmentsGroup.getByRole('checkbox', {
    name: 'The selection is known',
  });
  await save.press('Enter');
  await expect(known).toBeFocused();
  await expect(known).toHaveAttribute('aria-invalid', 'true');
  await expect(
    treatmentsGroup.getByText(/leaving all options empty then means none/),
  ).toBeVisible();
  await known.press('Space');
  for (const id of ['sealed', 'sanded', 'oiled'])
    await treatmentsGroup.getByRole('checkbox', { name: id }).press('Space');
  await save.press('Enter');
  await expect(
    treatmentsGroup.getByText('Choose fewer options.'),
  ).toBeVisible();
  await known.press('Space');
  await known.press('Space');
  await setWorkspaceLanguage(page, 'de');
  await expect(known).toHaveCount(0);
  await expect(
    treatmentsGroup.getByRole('checkbox', {
      name: 'Die Auswahl ist bekannt',
    }),
  ).toBeChecked();
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await setWorkspaceLanguage(page, 'en');
  expect(writes).toHaveLength(0);
  await save.press('Enter');
  await expect(page.getByText('Attributes saved.')).toBeVisible();
  await page.getByRole('link', { name: 'Open this version' }).press('Enter');
  const main = page.getByRole('main');
  await expect(
    main.getByRole('definition').filter({ hasText: /^None$/ }),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(
    writes[0].command.values.filter(
      ({ nominal }) => nominal.type === 'multi_select',
    ),
  ).toEqual([
    { attribute_id: treatments, nominal: { type: 'multi_select', values: [] } },
  ]);
});

test('fixture: Workspace leads to inline-validated typed values saved in one step with scoped immutable readback', async ({
  page,
}) => {
  const { reads, writes } = await fixture(page, {
    writer: true,
    boolean: true,
  });
  await page.goto('/');
  await connect(page);
  const goal = await openWorkspaceSearch(page);
  await goal.fill('Find article PART-215');
  await goal.press('Enter');
  await page
    .getByRole('link', { name: 'PART-215 — Test screw' })
    .press('Enter');
  await expect(page).toHaveURL(detail);
  await openClassification(page);
  await draft(page);
  const save = page.getByRole('button', { name: 'Save attributes' });
  await save.press('Enter');
  await expect(page.getByLabel('Material', { exact: true })).toBeFocused();
  await expect(
    page.getByText('Enter a value; this attribute is required.').first(),
  ).toBeVisible();
  await fillZeros(page);
  const decimal = page.getByLabel('Nominal mass', { exact: true });
  await expect(decimal).toHaveAccessibleDescription(/KG/);
  await decimal.fill('1e3');
  await save.press('Enter');
  await expect(decimal).toBeFocused();
  await expect(decimal).toHaveAttribute('aria-invalid', 'true');
  await decimal.fill('999999999999999999.123456');
  await expect(decimal).not.toHaveAttribute('aria-invalid', 'true');
  expect(writes).toEqual([]);
  await decimal.fill('0,000');
  await page.getByLabel('Galvanized').selectOption({ label: 'No' });
  await save.press('Enter');
  await expect(page.getByText('Attributes saved.')).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^0 KG$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^0$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^Unknown$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^No$/ }),
  ).toBeVisible();
  expect(writes).toEqual([
    {
      path: `${current}/revisions/1`,
      command: {
        ...zeros,
        values: [
          ...zeros.values,
          {
            attribute_id: galvanized,
            nominal: { type: 'boolean', value: false },
          },
        ],
      },
    },
  ]);
  const exact = page.getByRole('link', {
    name: 'Open this version',
  });
  await expect(exact).toHaveAttribute(
    'href',
    `${detail}&assignment=1#classification`,
  );
  await exact.press('Enter');
  await expect(
    page.getByRole('link', { name: 'Back to the current attributes' }),
  ).toBeVisible();
  await expect(page.getByText('Machine screw', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^0 KG$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^Unknown$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^No$/ }),
  ).toBeVisible();
  expect(reads.at(-1)).toBe(`${current}/revisions/1`);
});

test('fixture: readers see historical schema and values; foreign tenant and organization cannot use the bookmark', async ({
  page,
}) => {
  const baseline = { ...zeros, class_revision: 1 };
  const { reads, writes } = await fixture(page, { baseline });
  await openDetail(page);
  await expect(
    page.getByText('Historical screw', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Edit attributes' }),
  ).toHaveCount(0);
  const exact = page.getByRole('link', {
    name: 'Open this version',
  });
  const exactPath = `${current}/revisions/1`;
  const exactRead = page.waitForResponse(
    (response) => new URL(response.url()).pathname === exactPath,
  );
  await exact.press('Enter');
  await expect(page).toHaveURL(`${detail}&assignment=1#classification`);
  expect((await exactRead).status()).toBe(200);
  await expect(
    page.getByRole('link', { name: 'Back to the current attributes' }),
  ).toBeVisible();
  await expect(
    page.getByText('Historical screw', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^0 KG$/ }),
  ).toBeVisible();
  for (const index of ['1', '2']) {
    await chooseScope(page, index);
    await expect(
      page.getByText(/This link belongs to another company/),
    ).toBeVisible();
    await expect(
      page.getByText('Historical screw', { exact: true }),
    ).toHaveCount(0);
    expect(reads).toEqual([current, exactPath]);
  }
  expect(writes).toEqual([]);
});

test('fixture: a 409 compares the exact attempted revision and requires a fresh read before another save', async ({
  page,
}) => {
  const existing = { ...zeros, class_revision: 1 };
  const { reads, writes } = await fixture(page, {
    writer: true,
    boolean: true,
    baseline: existing,
    put: (route, _command, history) => {
      history.set(2, existing);
      return route.fulfill({ status: 409 });
    },
  });
  await openDetail(page);
  await page.getByRole('button', { name: 'Edit attributes' }).press('Enter');
  await expect(page.getByLabel('Thread', { exact: true })).toHaveValue(' M8 ');
  await page
    .getByRole('combobox', { name: 'Class version' })
    .selectOption(`${classId}@2`);
  await expect(page.getByLabel('Galvanized')).toBeVisible();
  await expect(page.getByLabel('Thread', { exact: true })).toHaveValue(' M8 ');
  await page.getByLabel('Thread', { exact: true }).fill('M10');
  await page.getByRole('button', { name: 'Save attributes' }).press('Enter');
  await expect(
    page.getByText(/Someone else changed the attributes/),
  ).toBeVisible();
  expect(reads).toEqual([current, `${current}/revisions/2`]);
  expect(writes.map(({ path }) => path)).toEqual([`${current}/revisions/2`]);
  expect(writes[0].command.class_revision).toBe(2);
  await expect(
    page.getByRole('button', { name: 'Save attributes' }),
  ).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Load current values' })
    .press('Enter');
  await expect(
    page.getByRole('button', { name: 'Edit attributes' }),
  ).toBeVisible();
  expect(reads.at(-1)).toBe(current);
  await page.getByRole('button', { name: 'Edit attributes' }).press('Enter');
  await page.getByRole('button', { name: 'Save attributes' }).press('Enter');
  await expect(page.getByText('Attributes version: 3')).toBeVisible();
  expect(writes.map(({ path }) => path)).toEqual([
    `${current}/revisions/2`,
    `${current}/revisions/3`,
  ]);
});

test('fixture: uncertain save stays unresolved until exact readback matches independently of slot order', async ({
  page,
}) => {
  let exactReads = 0;
  const { reads, writes } = await fixture(page, {
    writer: true,
    put: (route) => route.fulfill({ status: 503 }),
    exact: (route) =>
      ++exactReads === 1
        ? missing(route)
        : route.fulfill({
            headers: { 'Content-Location': `${current}/revisions/1` },
            json: { ...zeros, values: [...zeros.values].reverse() },
          }),
  });
  await openDetail(page);
  await draft(page);
  await fillZeros(page);
  await page.getByRole('button', { name: 'Save attributes' }).press('Enter');
  await expect(
    page.getByText(/not certain that the attributes were saved/),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save attributes' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Check again' }).press('Enter');
  await expect(page.getByText('Attributes saved.')).toBeVisible();
  expect(reads.slice(0, 3)).toEqual([
    current,
    `${current}/revisions/1`,
    `${current}/revisions/1`,
  ]);
  expect(writes).toHaveLength(1);
});

test('fixture: owner denial is shown without retrying; German editor is accessible at mobile width', async ({
  page,
}) => {
  const { reads, writes } = await fixture(page, {
    writer: true,
    boolean: true,
    put: (route) => route.fulfill({ status: 403 }),
  });
  await openDetail(page);
  await draft(page);
  await fillZeros(page);
  await page.setViewportSize({ width: 320, height: 760 });
  await setWorkspaceLanguage(page, 'de');
  await expect(
    page.getByRole('heading', { name: 'Merkmale', exact: true }),
  ).toBeVisible();
  const boolean = page.getByLabel('Galvanized');
  await expect(boolean.getByRole('option', { name: 'Unbekannt' })).toHaveCount(
    1,
  );
  await expect(
    boolean.getByRole('option', { name: 'Ja', exact: true }),
  ).toHaveCount(1);
  await expect(
    boolean.getByRole('option', { name: 'Nein', exact: true }),
  ).toHaveCount(1);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.getByRole('button', { name: 'Merkmale speichern' }).press('Enter');
  await expect(
    page.getByText('Du hast keinen Zugriff auf Artikelklassen.'),
  ).toBeVisible();
  expect(reads).toEqual([current]);
  expect(writes).toHaveLength(1);
  expect(writes[0].command).toEqual(zeros);
});

test('fixture: an unsupported exact revision stays distinct from a missing assignment', async ({
  page,
}) => {
  const { reads, writes } = await fixture(page, {
    writer: true,
    baseline: zeros,
    exact: (route) => route.fulfill({ status: 406 }),
  });
  await openDetail(page);
  await page.getByRole('link', { name: 'Open this version' }).press('Enter');
  await expect(
    page.getByText('This class contains attributes that cannot be shown here.'),
  ).toBeVisible();
  await expect(
    page.getByText('This version of the attributes was not found.'),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Edit attributes' }),
  ).toHaveCount(0);
  expect(reads).toEqual([current, `${current}/revisions/1`]);
  expect(writes).toEqual([]);
});
