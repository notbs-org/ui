import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  assemblyOrderId,
  assemblyPermissions,
  createAssemblyScenario,
  lateAssemblyId,
} from '../scripts/mock/assembly.mjs';
import { openFixtureWorkspace, scope } from './support/fixture';

// A supplier confirms the motor of an assembly two days late (core: late
// supplier part): one exception on Today with its evidence and next
// actions, the order and its assembly order at risk, and the risk gone once
// the order has the later date. Synthetic data only.
const actor = 'b068aac8-d2e9-4eba-bd35-d0fbadc70d34';
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const stages = ['received', 'procurement', 'shipment', 'done'].map((id) => ({
  id,
  key: `sales-order.stage.${id}`,
  text: id,
}));
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

type Card = {
  item: {
    record: { kind: string; id: string; number: string };
    severity: string;
    due: string;
    reasons: {
      key: string;
      params: Record<string, string>;
      text: string;
      record?: { kind: string; id: string; number?: string };
      refs?: { kind: string; id: string; number?: string }[];
    }[];
  };
};

async function serve(page: Page, baseURL: string | undefined) {
  const scenario = createAssemblyScenario(actor, 'Sam Example', {
    late: true,
  });
  const card = () => (scenario.lateCard() as Card[])[0]!;
  const changes: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'sales.order.read',
      'sales.order.change',
      'procurement.purchase-order.read',
      'master-data.article.read',
      'master-data.partner.read',
      ...assemblyPermissions,
    ],
    async (route, url) => {
      const request = route.request();
      const method = request.method();
      const path = url.pathname;
      if (
        method === 'GET' &&
        [
          '/v1/sales/order-directory',
          '/v1/sales/order-directory/combined',
        ].includes(path)
      ) {
        const wanted = url.searchParams.get('order_id');
        const items =
          !wanted || wanted === assemblyOrderId
            ? [
                path.endsWith('combined')
                  ? { kind: 'legacy', ...scenario.entry }
                  : scenario.entry,
              ]
            : [];
        return route.fulfill({ json: { items, next_after: null } });
      }
      if (path === `/v1/sales/stage/sales-order/${assemblyOrderId}`)
        return route.fulfill({
          json: { stages, item: card().item, incomplete: [] },
        });
      // Registry: one item for the order, its evidence from the reason.
      if (path === '/v1/workspace/tasks') {
        const { item } = card();
        const [reason] = item.reasons;
        const mine =
          item.severity === 'at_risk' && reason
            ? [
                {
                  id: `sales-order-at-risk:${assemblyOrderId}`,
                  kind: 'sales-order-at-risk',
                  record: item.record,
                  area: 'sales',
                  title: {
                    key: 'task.sales-order-at-risk',
                    params: {
                      order: item.record.number,
                      customer: 'Synthetic Customer',
                    },
                    text: `Order ${item.record.number} is at risk`,
                  },
                  detail: {
                    key: reason.key,
                    params: reason.params,
                    text: reason.text,
                  },
                  refs: [reason.record, ...(reason.refs ?? [])],
                  due: item.due,
                  severity: 'warning',
                  shared: false,
                  derived_at: '2026-12-18T10:00:00Z',
                },
              ]
            : [];
        return route.fulfill({
          json: {
            mine,
            unowned: [],
            others: [],
            shared: false,
            me: { absent: false, until: null },
            incomplete: [],
          },
        });
      }
      if (path === `/v1/sales/orders/${assemblyOrderId}/change`) {
        const body = request.postDataJSON() as {
          delivery_date: string;
          expected_revision: number;
        };
        const order = scenario.entry.order as unknown as {
          delivery_date: string;
          revision: number;
        };
        expect(body.expected_revision).toBe(order.revision);
        changes.push(body.delivery_date);
        order.delivery_date = body.delivery_date;
        order.revision += 1;
        return route.fulfill({ json: scenario.entry.order });
      }
      const body = request.postData() ? request.postDataJSON() : undefined;
      const result = scenario.handle(method, path, url.searchParams, body);
      if (!result) return route.fulfill({ status: 404 });
      return route.fulfill({
        status: result.status,
        contentType: result.problem
          ? 'application/problem+json'
          : 'application/json',
        body: JSON.stringify(result.json),
      });
    },
    [],
    { settings: {} },
  );
  return { scenario, changes, unexpected };
}

test('fixture: a late part is one exception on Today; two clicks reschedule the order and it resolves', async ({
  page,
  baseURL,
}) => {
  const { scenario, changes } = await serve(page, baseURL);
  const ready = scenario.lateDates!.ready;
  const main = page.getByRole('main');
  const mine = main.getByRole('list').first();
  // What happened and why it matters, once.
  await expect(mine.getByRole('listitem')).toHaveCount(1);
  await expect(
    mine.getByRole('link', {
      name: /Order SO-00000012 for Synthetic Customer is at risk/,
    }),
  ).toContainText(
    /Assembly order AO-00000001 is ready on .*, after the delivery date .*: NM-MOTOR-24 from PO-00000031 arrives on .*, plus 2 days of assembly\./,
  );
  // The evidence and the next permitted actions.
  await expect(
    mine.getByRole('link', { name: 'Purchase order PO-00000031', exact: true }),
  ).toBeVisible();
  await expect(
    mine.getByRole('link', { name: 'Assembly order AO-00000001', exact: true }),
  ).toHaveAttribute(
    'href',
    `/manufacturing/assembly-orders/${lateAssemblyId}?${query}`,
  );
  await expect(
    mine.getByRole('link', { name: 'Open purchase order' }),
  ).toBeVisible();
  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);

  // Click 1: the order opens with the proposal for the later date.
  await mine.getByRole('link', { name: 'Propose delivery date' }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `/sales/orders/${assemblyOrderId}\\?${query}#sales-order-delivery-date$`,
    ),
  );
  const risk = main.locator('nabs-order-risk');
  await expect(risk).toContainText('Held up by: Purchasing');
  await expect(risk).toContainText('Next step:');
  // The one highlighted step leads to the late purchase order.
  await expect(
    risk.getByRole('link', { name: 'Open purchase order PO-00000031' }),
  ).toHaveAttribute('href', /^\/purchase-orders\//);
  const proposal = page.locator('#sales-order-delivery-date');
  await expect(proposal).toContainText(
    /assembled by .*NM-MOTOR-24 confirmed on PO-00000031 for .*plus 2 days of assembly/,
  );
  await expect(
    page.locator('nabs-process-strip li[data-state="at_risk"]'),
  ).toHaveCount(1);

  // Click 2: the later date becomes the order's; the risk is gone.
  await proposal.getByRole('button', { name: 'Use this date' }).click();
  await expect(main).toContainText('The delivery date was set.');
  expect(changes).toEqual([ready]);
  await expect(risk.locator('section')).toHaveCount(0);
  await expect(
    page.locator('nabs-process-strip li[data-state="at_risk"]'),
  ).toHaveCount(0);
});

test('fixture: the assembly order shows the late part that holds it up', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL);
  await visit(
    page,
    `/manufacturing/assembly-orders/${lateAssemblyId}?${query}`,
  );
  const risk = page.getByRole('region', { name: /Date at risk/ });
  await expect(risk).toContainText(
    /Assembly order AO-00000001 is ready on .*NM-MOTOR-24 from PO-00000031 arrives on .*/,
  );
  await expect(risk).toContainText('Held up by: Purchasing');
  await expect(
    risk.getByRole('link', { name: 'Purchase order PO-00000031', exact: true }),
  ).toBeVisible();
  await expect(
    risk.getByRole('link', { name: 'Propose delivery date' }),
  ).toHaveAttribute(
    'href',
    `/sales/orders/${assemblyOrderId}?${query}#sales-order-delivery-date`,
  );
  await expect(
    risk.getByRole('link', { name: 'Open purchase order' }),
  ).toBeVisible();
  await expect(
    page.locator('nabs-process-strip li[data-state="at_risk"]'),
  ).toHaveCount(1);
  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);
});
