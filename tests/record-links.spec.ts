import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { forgetWorkspaceSignIn } from './support/preview-browser';
import { ownerRecordRoute, recordReturnTarget } from '../src/record-links';
import { connectStockReader } from './support/stock-threshold-signin';
import {
  chooseScope,
  chosenScope,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherTenant = '7ce39b13-bd32-46be-8cf5-e2f2341dd853';
const otherOrganization = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const order = '242a290f-4bbc-438e-aefe-e3697a8bcd16';
const line = 'f77b278a-9b67-4c7e-b8ca-04ce05e84fb8';
const query = `tenant=${tenant}&organization=${organization}`;
const reservation = `/sales/orders/${order}/reservations/${line}?${query}`;
const allocation = `/sales/orders/${order}/warehouse-allocation/${line}`;
const ownerReservation = `/v1/inventory/reservations/${order}/${line}`;
const article = `/products/${order}`;
const draft = `/purchase-drafts/${order}`;
const purchases = '/purchase-orders';
const numberedPurchase = `${purchases}/PO-00000001`;
const historicalPurchase = `${purchases}/${order}`;
const boms = '/manufacturing/boms';
const bomRevision = `${boms}/MACHINE-A/A`;
const classification = '/products/classifications';
const newAttribute = `${classification}/attributes/new`;
const newClass = `${classification}/new`;
const successor = `${classification}/${order}/revisions/1/new`;

test('sign-in return targets accept only supported routes and validated record scope', () => {
  for (const target of [
    '/products',
    '/partners',
    '/search',
    `/search/results?${query}&q=motor&type=articles&lifecycle=active&preferred=no&articleSort=name`,
    '/sales/orders',
    purchases,
    ...[purchases, numberedPurchase, historicalPurchase].map(
      (path) => `${path}?${query}`,
    ),
    boms,
    `${boms}?${query}&q=machine`,
    `${boms}?${query}&sku=MACHINE-A`,
    ...[
      bomRevision,
      `${bomRevision}/structure`,
      `${boms}/article/MACHINE-A`,
      `${boms}/where-used/DRIVE/A`,
    ].map((path) => `${path}?${query}`),
    article,
    draft,
    `${draft}?${query}`,
    `/?proposal=${order}&${query}`,
    `/partners/${order}?${query}`,
    `/partners/${order}?${query}&role=supplier`,
    `/partners?${query}&role=customer`,
    reservation,
    `${boms}?${query}&status=draft`,
    `/manufacturing/stock-runs?${query}&sku=MACHINE-A&revision=A&quantity=3`,
    newAttribute,
    newClass,
    ...[newAttribute, newClass, successor].map((path) => `${path}?${query}`),
  ]) {
    expect(recordReturnTarget(target)).toBe(target);
  }
  for (const target of [
    `//example.test${article}`,
    `/products;id=${order}`,
    `/?proposal=${order}`,
    `/?proposal=not-a-uuid&${query}`,
    `/auth/callback`,
    ...[
      'q=private+search',
      'q=ghp_fixture_example_only',
      'q=motor%0A',
      'q=motor&q=gearbox',
      'q=motor&prompt=example',
      'q=motor&type=unknown',
      'q=motor&preferred=false',
      'q=motor&organization=extra',
      'q=motor#fragment',
    ].map((options) => `/search/results?${query}&${options}`),
    `${draft};preview=true?${query}`,
    `${draft}?tenant=${tenant}`,
    `${draft}?${query}&role=supplier`,
    `${draft}?${query}&organization=${organization}`,
    `${draft}?${query}&token=example`,
    `/purchase-drafts/00000000-0000-0000-0000-000000000000?${query}`,
    `/purchase-drafts/${order.toUpperCase()}?${query}`,
    numberedPurchase,
    historicalPurchase,
    `${numberedPurchase}?tenant=${tenant}`,
    `${historicalPurchase}?${query}&organization=${otherOrganization}`,
    `${numberedPurchase}?${query}&sku=FILTER`,
    `${numberedPurchase};edit=true?${query}`,
    `${purchases}/PO-0000001?${query}`,
    `${boms}?q=machine`,
    `${boms}?${query}&q=machine&sku=MACHINE-A`,
    `${bomRevision}?tenant=${tenant}`,
    `${bomRevision}?${query}&q=machine`,
    `${bomRevision}/release?${query}`,
    `/v1/procurement/manual-drafts/${order}?${query}`,
    `${article}?token=example`,
    `${article}?${query}&q=private+search`,
    `/partners/${order}?${query}&q=private+search`,
    `/partners?${query}&role=customer&q=private+search`,
    `/partners?${query}&role=customer&role=supplier`,
    `/partners?${query}&role=unknown`,
    `/partners?role=customer`,
    `${article}?${query}&role=customer`,
    `/partners/not-a-uuid?${query}`,
    `${article}?${query}&organization=${organization}`,
    `${article}?tenant=${tenant}`,
    `${reservation}#section`,
    allocation,
    `${allocation}?${query}`,
    `/manufacturing/stock-runs?${query}&sku=MACHINE-A&revision=A&quantity=0`,
    successor,
    successor.replace('/1/new', '/2147483647/new') + `?${query}`,
    successor.replace('/1/new', '/01/new') + `?${query}`,
    successor.replace(order, 'not-a-class-id') + `?${query}`,
    `${classification}/attributes/new/extra?${query}`,
    ...[newAttribute, newClass, successor].flatMap((path) => [
      `https://example.test${path}?${query}`,
      `${path};draft=example?${query}`,
      `${path}?tenant=${tenant}`,
      `${path}?${query}&tenant=${otherTenant}`,
      `${path}?${query}&draft=example`,
      `${path}?${query}&view=canonical`,
      `${path}?${query}#section`,
    ]),
  ]) {
    expect(recordReturnTarget(target)).toBeNull();
  }
});

test('owner invoice paths open the invoice pages and nothing else', () => {
  expect(ownerRecordRoute(`/v1/sales/invoices/${order.toUpperCase()}`)).toEqual(
    ['/sales/invoices', order],
  );
  expect(
    ownerRecordRoute(`/v1/procurement/supplier-invoices/${order}`),
  ).toEqual(['/purchasing/supplier-invoices', order]);
  for (const api of [
    '/v1/sales/invoices/open-items',
    `/v1/sales/invoices/${order}/pdf`,
    `/v1/sales/orders/${order}`,
  ])
    expect(ownerRecordRoute(api)).toBeNull();
});

async function signInFromRecord(page: Page) {
  await openWorkspaceAccess(page);
  await page.getByRole('button', { name: 'Sign in with Keycloak' }).click();
}

test('a direct reservation link waits for its verified company and organization and only reads', async ({
  page,
}) => {
  const permissions = ['inventory.reservation.read'];
  let permitted = true;
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id: otherTenant,
            organization_id: otherOrganization,
            permissions,
          },
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: permitted ? permissions : [],
          },
        ],
      },
    }),
  );
  const reads: string[] = [];
  await page.route(new RegExp(`${ownerReservation}$`), (route) => {
    const request = route.request();
    expect(request.method()).toBe('GET');
    expect(request.headers()['x-nabs-tenant']).toBe(tenant);
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    const path = new URL(request.url()).pathname;
    reads.push(path);
    return path === ownerReservation
      ? route.fulfill({
          json: {
            order_id: order,
            line_id: line,
            warehouse_id: '90909090-9090-4090-8090-909090909090',
            source_event_id: '6ed2ef3a-ebe6-4748-81d1-ca06399fd826',
            sku: 'LINK-RECORD',
            product_revision: 'A',
            requested: '4',
            reserved: '1',
            outstanding: '3',
            unit: 'EA',
          },
        })
      : route.fulfill({ status: 404 });
  });
  await connectStockReader(page, 'synthetic-reservation-reader');
  // Opening a link in a signed-in tab would first try a silent provider sign-in.
  await forgetWorkspaceSignIn(page);
  await page.goto(reservation);
  const heading = page.getByRole('heading', { name: 'LINK-RECORD · A' });
  await expect(page.getByRole('main')).toContainText(
    'You do not have permission to read reservations',
  );
  expect(reads).toEqual([]);
  await signInFromRecord(page);
  await expect(page).toHaveURL(reservation);
  await expect(page.getByRole('main')).toContainText(
    'This link belongs to another company',
  );
  expect(reads).toEqual([]);
  await expect(await chosenScope(page)).toBe(0);
  await chooseScope(page, '1');
  await expect(heading).toBeVisible();
  await expect.poll(() => reads).toEqual([ownerReservation]);

  await chooseScope(page, '0');
  await expect(heading).toHaveCount(0);
  permitted = false;
  // A reload in a signed-in tab would first try a silent provider sign-in.
  await forgetWorkspaceSignIn(page);
  await page.reload();
  await signInFromRecord(page);
  await expect(page).toHaveURL(reservation);
  await expect(page.getByRole('main')).toContainText(
    'where you may not open this',
  );
  await chooseScope(page, '1');
  await expect(heading).toHaveCount(0);
  expect(reads).toHaveLength(1);
});
