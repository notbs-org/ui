import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { workloadScenario } from '../scripts/mock/workload.mjs';
import { workingTime } from '../scripts/mock/working-time.mjs';
import { openFixtureWorkspace } from './support/fixture';

const now = new Date('2026-12-16T09:00:00Z');
const read = 'manufacturing.workload.read';
const write = 'manufacturing.workload.write';
const report = 'manufacturing.workload.report';
const setUp = 'manufacturing.settings.write';
const orderLine = '00000000-0000-4000-8000-000000000921';

async function open(
  page: Page,
  origin: string | undefined,
  permissions: string[],
  more: (path: string) => object | undefined = () => undefined,
) {
  await page.clock.install({ time: now });
  const plan = workloadScenario([], now.getTime());
  const company = workingTime(
    plan.jobs().map(({ id, number }) => ({
      kind: 'sales_order',
      id,
      number,
      label: '',
    })),
    null,
    plan.jobs,
  );
  await openFixtureWorkspace(page, origin, permissions, (route, url) => {
    const request = route.request();
    const body = request.postDataJSON() as unknown;
    const grant = { permissions };
    const answer =
      plan.handle(request.method(), url.pathname, body, grant) ??
      (/^\/v1\/(registry\/functions$|workspace\/working-time)/.test(
        url.pathname,
      )
        ? company.handle(
            request.method(),
            url.pathname,
            url.searchParams,
            body,
            grant,
          )
        : null);
    const other = more(url.pathname);
    return answer
      ? route.fulfill({ status: answer.status, json: answer.json })
      : other && route.fulfill({ json: other });
  });
  await page.getByRole('link', { name: 'Manufacturing', exact: true }).click();
  await page.getByRole('link', { name: 'Workload', exact: true }).click();
  await expect(page.getByRole('table').first()).toBeVisible();
  return { plan, company };
}

test('fixture: the week that is too full names its orders, and a step is reported as done', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, [read, write, 'sales.order.read']);
  const full = page.getByRole('button', {
    name: '5-axis milling, week 52: 137% planned',
  });
  await full.click();
  const week = page.getByRole('region', { name: /5-axis milling · Week 52/ });
  await expect(week).toContainText('52 of 38 h planned');
  await expect(week).toContainText('SO-00000021');
  await expect(week).toContainText('Not done in time');
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  // Nobody without the right sets up machine groups.
  await expect(
    page.getByRole('button', { name: 'Machine group', exact: true }),
  ).toHaveCount(0);

  const steps = page.getByRole('button', {
    name: 'Show the steps of SO-00000021',
  });
  await steps.click();
  await page
    .getByRole('button', { name: 'Report as done: 5-axis milling' })
    .click();
  await expect(
    page.getByRole('button', { name: '5-axis milling, week 52: 37% planned' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Done: undo “5-axis milling”' })
    .click();
  await expect(full).toBeVisible();
  await week.getByRole('link', { name: 'SO-00000021' }).click();
  await expect(page).toHaveURL(/#work-steps$/);
});

test('fixture: whoever may only report leaves the plan as it is', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, [read, report]);
  await page
    .getByRole('button', { name: 'Show the steps of SO-00000021' })
    .click();
  await expect(page.getByRole('button', { name: 'Edit steps' })).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Report as done: 5-axis milling' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Done: undo “5-axis milling”' }),
  ).toBeVisible();
});

test('fixture: the order file shows its new status when a step is reported', async ({
  page,
  baseURL,
}) => {
  const number = 'SO-00000021';
  const customer = { id: orderLine, code: 'K-1', name: 'Synthetic Customer' };
  let ends = '2027-02-16';
  let id = '';
  const { plan } = await open(
    page,
    baseURL,
    [read, write, 'sales.order.read'],
    (path) => {
      const record = { kind: 'sales-order', id, number };
      if (path === `/v1/sales/orders/${id}/file`)
        return { record, entries: [], links: [], incomplete: [] };
      if (path === '/v1/sales/order-directory')
        return {
          items: [
            {
              order_number: number,
              order: {
                id,
                revision: 2,
                status: 'confirmed',
                currency: 'EUR',
                customer,
                lines: [
                  {
                    id: orderLine,
                    sku: 'LA-800',
                    name: 'Linear axis',
                    quantity: { value: '1', unit: 'EA' },
                    unit_price: {
                      amount: '100',
                      currency: 'EUR',
                      per: { value: '1', unit: 'EA' },
                    },
                    net: { amount: '100.00', currency: 'EUR' },
                  },
                ],
                total: { amount: '100.00', currency: 'EUR' },
              },
            },
          ],
          next_after: null,
        };
      if (path === `/v1/sales/stage/sales-order/${id}`)
        return {
          stages: [{ id: 'production', key: 'x', text: 'Production' }],
          item: {
            record,
            title: customer.name,
            stage: 'production',
            severity: 'at_risk',
            reasons: [
              {
                severity: 'at_risk',
                key: 'synthetic',
                params: {},
                text: `The work steps end on ${ends}`,
              },
            ],
            file: `/v1/sales/orders/${id}/file`,
          },
          incomplete: [],
        };
      return undefined;
    },
  );
  id = plan.jobs().find((job) => job.number === number)?.id ?? '';
  const search = new URL(page.url()).search;
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/sales/orders/${id}/file${search}#work-steps`);
  const main = page.getByRole('main');
  await expect(main).toContainText('The work steps end on 2027-02-16');
  ends = '2027-01-28';
  await main
    .getByRole('button', { name: /^Report as done: .*$/ })
    .first()
    .click();
  await expect(main).toContainText('The work steps end on 2027-01-28');
});

test('fixture: full weeks, empty weeks and finished pieces are told as they are', async ({
  page,
  baseURL,
}) => {
  const { plan } = await open(page, baseURL, [
    read,
    write,
    'manufacturing.assembly-order.read',
  ]);
  const top = page.getByRole('group', { name: 'Too full:' });
  await expect(top).toContainText('5-axis milling');
  await top
    .getByRole('button', { name: '5-axis milling · Week 52', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: /5-axis milling · Week 52/ }),
  ).toBeFocused();
  // A week without work is nothing to click on.
  await expect(
    page.getByRole('button', { name: /^Turning, week 52/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /: \d+%, \d+% with quotations/ }),
  ).not.toHaveCount(0);
  // Parts from stock have nothing to plan.
  await expect(page.getByRole('main')).not.toContainText('SO-00000024');

  await page.getByRole('button', { name: /^Week too full \(/ }).click();
  await expect(page.getByRole('row', { name: 'SO-00000022' })).toContainText(
    'at the earliest',
  );
  await page.getByRole('button', { name: /^All \(/ }).click();
  await page
    .getByRole('button', { name: 'Show the steps of SO-00000025' })
    .click();
  const main = page.getByRole('main');
  await expect(main).toContainText('4 of 6');
  await expect(
    main.getByRole('link', { name: 'AO-00000001' }).first(),
  ).toBeVisible();
  if (process.env['SHOT'])
    await page.screenshot({
      path: `${process.env['SHOT']}steps.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Edit steps' }).click();
  const box = page.getByRole('dialog', { name: 'Work steps' });
  await box.getByLabel('Finished with').selectOption({ index: 0 });
  await box.getByRole('button', { name: 'Save steps' }).click();
  await expect(box).toBeHidden();
  expect(
    plan.jobs().find(({ number }) => number === 'SO-00000025'),
  ).toBeTruthy();
});

test('fixture: an order without hours gets its steps', async ({
  page,
  baseURL,
}) => {
  const painting = 'Painting · Frame, covers, control cabinet and safety fence';
  const { plan } = await open(page, baseURL, [read, write]);
  await page.getByRole('button', { name: 'Without hours (1)' }).click();
  await page
    .getByRole('button', { name: 'Show the steps of SO-00000023' })
    .click();
  await page.getByRole('button', { name: 'Add steps' }).click();
  const box = page.getByRole('dialog', { name: 'Work steps' });
  await box.getByLabel('Work step', { exact: true }).fill('Assembly');
  await box.getByRole('button', { name: 'Save steps' }).click();
  await expect(box).toContainText('1 field still missing');
  await box.getByLabel('Hours').fill('1.255');
  await box.getByRole('button', { name: 'Save steps' }).click();
  await expect(box).toContainText(
    'Work step 1 · Hours: more than 0 hours with at most two decimals. Entered: 1.255.',
  );
  await expect(box.getByLabel('Hours')).toBeFocused();
  await box.getByLabel('Where').selectOption({ label: 'Assembly' });
  await box.getByLabel('Hours').fill('12.5');
  await box.getByRole('button', { name: 'Add step' }).click();
  await box.getByLabel('Work step', { exact: true }).nth(1).fill(painting);
  await box.getByLabel('Where').nth(1).selectOption({ label: 'Outside' });
  await box.getByLabel('Working days').fill('4');
  await box.getByRole('button', { name: 'Move up' }).nth(1).click();
  await box.getByRole('button', { name: 'Save steps' }).click();
  await expect(box).toBeHidden();
  expect(
    plan
      .jobs()
      .find(({ number }) => number === 'SO-00000023')
      ?.steps.map(({ title, hours, external_days }) => [
        title,
        hours,
        external_days,
      ]),
  ).toEqual([
    [painting, undefined, 4],
    ['Assembly', '12.5', undefined],
  ]);
  // The long name of the next step wraps instead of widening the table.
  await page.getByRole('button', { name: /^All \(/ }).click();
  const row = page.getByRole('row', { name: 'SO-00000023' }).first();
  await expect(row).toContainText(painting);
  expect(
    await row.evaluate((own) => {
      const box = own.closest('table')!.parentElement!;
      return box.scrollWidth - box.clientWidth;
    }),
  ).toBe(0);
});

test('fixture: a machine group is added with its hours and a holiday', async ({
  page,
  baseURL,
}) => {
  const { plan } = await open(page, baseURL, [read, setUp]);
  await page
    .getByRole('button', { name: 'Machine group', exact: true })
    .click();
  const box = page.getByRole('dialog', { name: 'New machine group' });
  await box.getByLabel('Name').fill('turning');
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(box).toContainText('There is already a group with this name');
  await expect(box.getByLabel('Name')).toBeFocused();
  await box.getByLabel('Name').fill('Grinding');
  await box.getByLabel('Thu').fill('25');
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(box).toContainText('Thu: 0–24');
  await expect(box.getByLabel('Thu')).toBeFocused();
  await box.getByLabel('Thu').fill('8');
  await box.getByLabel('How many').fill('2');
  await box.getByLabel('Fri').fill('6.5');
  await box.getByRole('button', { name: 'Add period' }).click();
  await box.getByLabel('From', { exact: true }).fill('2026-12-24');
  await box.getByLabel('Through', { exact: true }).fill('2027-01-01');
  await box.getByLabel('Reason').fill('Holidays');
  expect(
    (await new AxeBuilder({ page }).include('[role=dialog]').analyze())
      .violations,
  ).toEqual([]);
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(box).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Edit Grinding' }),
  ).toBeVisible();
  expect(plan.plant().groups.at(-1)).toMatchObject({
    name: 'Grinding',
    machines: 2,
    hours: ['8', '8', '8', '8', '6.5', '0', '0'],
    exceptions: [
      {
        from: '2026-12-24',
        through: '2027-01-01',
        hours: '0',
        reason: 'Holidays',
      },
    ],
  });
});

test('fixture: a company switches the workload off and on', async ({
  page,
  baseURL,
}) => {
  const { company } = await open(page, baseURL, [
    read,
    'registry.functions.manage',
  ]);
  const menu = page.getByRole('navigation', { name: 'Modules' });
  await menu.getByRole('link', { name: 'Administration', exact: true }).click();
  await menu.getByRole('link', { name: 'Companies', exact: true }).click();
  const choice = page.getByRole('checkbox', {
    name: /^See the workload of production/,
  });
  await expect(choice).toBeChecked();
  await choice.click();
  await expect(page.getByRole('main')).toContainText('Saved.');
  expect(company.functions.workload).toBe(false);
  // Nothing else of production is open to this person.
  await expect(menu.getByRole('link', { name: 'Manufacturing' })).toHaveCount(
    0,
  );
});

test('fixture: the weeks can be seen as a chart, and the choice stays', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, [read]);
  await page.getByRole('button', { name: 'Chart', exact: true }).click();
  await expect(page.getByText('Full week')).toBeVisible();
  const full = page.getByRole('button', {
    name: '5-axis milling, week 52: 137% planned',
  });
  await expect(full).toContainText('137%');
  if (process.env['SHOT'])
    await page.screenshot({
      path: `${process.env['SHOT']}chart.png`,
      fullPage: true,
    });
  await full.click();
  await expect(
    page.getByRole('region', { name: /5-axis milling · Week 52/ }),
  ).toContainText('52 of 38 h planned');
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await open(page, baseURL, [read]);
  await expect(
    page.getByRole('button', { name: 'Chart', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('fixture: a step begins, on an earlier day too, and has a time per piece', async ({
  page,
  baseURL,
}) => {
  const { plan } = await open(page, baseURL, [read, write]);
  const steps = () =>
    plan.jobs().find(({ number }) => number === 'SO-00000022')?.steps ?? [];
  await page
    .getByRole('button', { name: 'Show the steps of SO-00000022' })
    .click();
  // Without another day it began today; a click on the day corrects it.
  await page.getByRole('button', { name: 'Start “5-axis milling”' }).click();
  const begun = page.getByRole('button', {
    name: /^Started .+ · 5-axis milling$/,
  });
  await begun.click();
  const day = page.getByRole('textbox', { name: 'Started on' });
  await expect(day).not.toHaveValue('');
  await day.fill('01/02/2030');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Choose today or an earlier day.')).toBeVisible();
  await day.fill('12/14/2026');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(begun).toContainText('14');
  expect(steps()[0]).toMatchObject({ begun: { day: '2026-12-14' } });
  if (process.env['SHOT'])
    await page.screenshot({
      path: `${process.env['SHOT']}begun.png`,
      fullPage: true,
    });
  // Work outside was sent away; a mistake is taken back.
  await page
    .getByRole('button', { name: /^Sent away .+ · Hardening by a supplier$/ })
    .click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Send away “Hardening by a supplier”' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Edit steps' }).click();
  const box = page.getByRole('dialog', { name: 'Work steps' });
  const milling = box.getByRole('group', { name: 'Work step 1' });
  // The hours of before are no minutes, and no days.
  await expect(milling.getByLabel('Hours')).not.toHaveValue('');
  await milling.getByLabel('Time per piece').click();
  await expect(milling.getByLabel('Min. per piece')).toHaveValue('');
  await milling.getByLabel('Min. per piece').fill('6');
  await milling.getByLabel('Where').selectOption('outside');
  await expect(milling.getByLabel('Working days')).toHaveValue('');
  await milling.getByLabel('Where').selectOption('5-axis milling');
  await milling.getByLabel('Min. per piece').fill('6');
  await milling.getByLabel('Set up once').fill('90');
  await expect(milling).toContainText('3.5 h for 20 pieces');
  if (process.env['SHOT'])
    await page.screenshot({ path: `${process.env['SHOT']}piece.png` });
  await milling.getByLabel('Set up once').fill('90.555');
  await box.getByRole('button', { name: 'Save steps' }).click();
  await expect(box).toContainText('Work step 1 · Set up once (min.): 0 to');
  await milling.getByLabel('Set up once').fill('90');
  await box.getByRole('button', { name: 'Save steps' }).click();
  await expect(box).toBeHidden();
  await expect(page.getByRole('main')).toContainText(
    '90 min. to set up · 20 × 6 min.',
  );
  expect(steps()[0]).toMatchObject({
    piece_minutes: '6',
    setup_minutes: '90',
    begun: { day: '2026-12-14' },
  });
});

test('fixture: hours are recorded on a step and stand beside the planned ones', async ({
  page,
  baseURL,
}) => {
  const time = 'registry.working-time.record';
  const { plan, company } = await open(page, baseURL, [read, report, time]);
  const { id, steps } = plan.jobs()[0];
  const subject = { kind: 'sales_order', id, number: 'SO-00000021', label: '' };
  company.book({ ...subject, step: steps[0] }, 0, 19 * 60);
  company.book(subject, 0, 30);
  await page
    .getByRole('button', { name: 'Show the steps of SO-00000021' })
    .click();
  const main = page.getByRole('main');
  // Turning took longer than planned; nobody said what the half hour was for.
  await expect(main).toContainText(/19:00 h worked of 18\sh planned/);
  await expect(main).toContainText('Other hours on the order: 0:30 h');

  // Whoever works on a step has begun it.
  await main
    .getByRole('button', { name: 'I am working on this: 5-axis milling' })
    .click();
  const stop = main.getByRole('button', {
    name: /^Break or end of the day · 0:0/,
  });
  await expect(stop).toBeVisible();
  await expect(
    main.getByRole('button', { name: /^Started .* · 5-axis milling$/ }),
  ).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await stop.click();
  await expect(stop).toHaveCount(0);
  await expect(
    main.getByRole('button', { name: 'I am working on this: 5-axis milling' }),
  ).toBeVisible();
});

test('fixture: a machine stands still, its hours are missing until it runs again', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, [read, write]);
  const row = page.getByRole('row', { name: /^Assembly/ });
  await row
    .getByRole('button', { name: 'Machine stands still · Assembly' })
    .click();
  await page.getByLabel('How many of 3').fill('4');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(
    page.getByText('The group does not have so many machines.'),
  ).toBeVisible();
  await page.getByLabel('How many of 3').fill('1');
  await page
    .getByRole('textbox', { name: 'Probably runs again on' })
    .fill('12/21/2026');
  await page.getByLabel('Reason').fill('Lifting table');
  if (process.env['SHOT'])
    await page.screenshot({ path: `${process.env['SHOT']}stands.png` });
  expect(
    (await new AxeBuilder({ page }).include('[role=dialog]').analyze())
      .violations,
  ).toEqual([]);
  await save.click();
  const stands = row.getByRole('button', {
    name: /^1 standing still since .+ · Assembly$/,
  });
  await expect(stands).toBeVisible();
  await expect(row).toContainText('Lifting table');
  if (process.env['SHOT'])
    await page.screenshot({
      path: `${process.env['SHOT']}standing.png`,
      fullPage: true,
    });
  await stands.click();
  await page.getByRole('button', { name: 'Runs again' }).click();
  await expect(stands).toHaveCount(0);

  // Whoever is too late behind others sees where.
  await expect(page.getByRole('row', { name: /SO-00000021/ })).toContainText(
    'waits at 5-axis milling',
  );
});

test('fixture: ways are tried out, compared and one is taken over', async ({
  page,
  baseURL,
}) => {
  const { plan } = await open(page, baseURL, [read, write, setUp]);
  await page.getByRole('link', { name: 'Try out' }).click();
  await expect(page).toHaveURL(/\/manufacturing\/workload\/try/);
  const main = page.getByRole('main');
  const take = main.getByRole('button', { name: 'Take over' });
  await expect(take).toBeDisabled();
  const effect = page.getByRole('region', { name: 'What it means' });
  await expect(effect.getByRole('row', { name: /SO-00000021/ })).toBeVisible();

  // Dragged: the milling of SO-00000022 makes room in the full week.
  const chip = main.getByRole('button', {
    name: /^SO-00000022 .+: 5-axis milling, week 52$/,
  });
  const from = (await chip.boundingBox())!;
  const later = main
    .getByRole('row', { name: /^5-axis milling/ })
    .getByRole('cell')
    .nth(2);
  const to = (await later.boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 12, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(chip).toHaveCount(0);
  await expect(
    main.getByRole('button', {
      name: /^SO-00000022 .+: 5-axis milling, week 53$/,
    }),
  ).toBeVisible();
  await expect(take).toBeEnabled();

  // The second way starts from the first: a quotation and a Saturday.
  await main.getByRole('button', { name: 'Another way' }).click();
  await main
    .getByRole('button', {
      name: /^AN-00000031 .+: 5-axis milling, week 53$/,
    })
    .click();
  const box = page.getByRole('dialog');
  await expect(box).toContainText('This quotation is not sold yet.');
  await box.getByLabel('Start in').selectOption('2027-01-18');
  await box.getByRole('button', { name: 'Move' }).click();
  await main
    .getByRole('button', { name: 'More hours: 5-axis milling, week 52' })
    .click();
  await box.getByLabel('Hours a day, per machine').fill('30');
  await box.getByRole('button', { name: 'Add hours' }).click();
  await expect(box).toContainText('More than 0 and up to 24 hours.');
  // The same hours for two weeks in one go; one of them is taken out again.
  await box.getByLabel('Until').selectOption({ label: 'Week 53' });
  await box.getByLabel('Hours a day, per machine').fill('6');
  expect(
    (await new AxeBuilder({ page }).include('[role=dialog]').analyze())
      .violations,
  ).toEqual([]);
  await box.getByRole('button', { name: 'Add hours' }).click();
  const saturdays = main.getByRole('button', { name: /^Remove Sat 6/ });
  await expect(saturdays).toHaveCount(2);
  await saturdays.last().click();
  await expect(saturdays).toHaveCount(1);
  await expect(
    effect.getByRole('columnheader', { name: /Way B/ }),
  ).toContainText(/\d+ (earlier|later), \d+.+ in all/);
  await expect(effect.getByRole('columnheader')).toHaveCount(5);
  await expect(effect.getByRole('row', { name: /AN-00000031/ })).toBeVisible();
  if (process.env['SHOT'])
    await page.screenshot({
      path: `${process.env['SHOT']}try.png`,
      fullPage: true,
    });
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  // Nothing was saved so far; taking over saves the order and the hours.
  const order = () =>
    plan.jobs().find(({ number }) => number === 'SO-00000022');
  expect(order()?.revision).toBe(2);
  await take.click();
  await expect(box).toContainText('Orders with another start: 1.');
  await expect(box).toContainText('Quotations stay quotations.');
  await box.getByRole('button', { name: 'Take over' }).click();
  await expect(page).toHaveURL(/\/manufacturing\/workload\?/);
  expect(order()).toMatchObject({
    revision: 3,
    steps: [{ start: '2026-12-28' }, {}, {}],
  });
  expect(plan.plant().groups[0]?.['exceptions']).toContainEqual({
    from: '2026-12-26',
    through: '2026-12-26',
    hours: '6',
    reason: 'Overtime',
  });
});
