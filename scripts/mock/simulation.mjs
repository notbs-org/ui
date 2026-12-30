import { createTags, decorateTags, handleTags } from './tags.mjs';
import { contractedOrder } from './contracted.mjs';
import { readShelves, shelvesPermission } from './shelves.mjs';
import {
  assistantPackagePermission,
  newAssistantPackage,
  prepareFromSource,
  prepareTagging,
  simulateAssistantPackage,
  storageStatus,
} from './assistant-package.mjs';
import { createMailScenario, mailPermission } from './mail.mjs';
import {
  prepareAnswer,
  prepareFromMail,
  prepareQuestion,
} from './mail-prepare.mjs';
import {
  createSupplierInvoiceScenario,
  supplierInvoicePermission,
} from './supplier-invoices.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { articleAnswer } from '../../tests/fixtures/assistant-evidence.mjs';
import {
  createAdministrationScenario,
  platformPermissions,
  simulateAdministration,
  simulateAccess,
  usersManagePermission,
} from './administration.mjs';
import {
  classifiedArticles,
  readMockAssignment,
  writeMockAssignment,
  readMockClassification,
} from './article-classification.mjs';
import { simulateBom } from './bom.mjs';
import { releaseStock } from './release-stock.mjs';
import { listPermissions, listPreference } from './list-preferences.mjs';
import { mcpAccess } from './mcp.mjs';
import { workingTime } from './working-time.mjs';
import { workloadScenario } from './workload.mjs';
import { searchRanking } from './search-ranking.mjs';
import {
  companyProfilePermission,
  createCompanyProfileScenario,
} from './company-profile.mjs';
import { newDocumentsScenario, simulateDocuments } from './documents.mjs';
import {
  createImportScenario,
  importPermission,
  readUpload,
} from './imports.mjs';
import {
  createStockCorrectionScenario,
  stockCorrectionPermission,
} from './stock-corrections.mjs';
import {
  createKanbanScenario,
  kanbanPermission,
  kanbanPoint,
} from './kanban.mjs';
import { releaseBody, releasePath } from './releases.mjs';
import { createTaskScenario } from './tasks.mjs';
import {
  documentSearchStatus,
  effectiveModelStatus,
  initialModelPolicy,
  modelAdmin,
  modelPolicyWriter,
  modelStatusPath,
  replaceModelPolicy,
  searchAdmin,
  searchStatusPath,
} from './model-policy.mjs';
import { internalOrder } from './internal-order.mjs';
import {
  articles,
  customer,
  endPlateHistory,
  extraOrders,
  multiLineOrder,
  orderNumber,
  organization,
  partners,
  purchaseOrder,
  reservationPath,
  salesOrder,
  session,
  stock,
  directoryStock,
  supplier,
  tenant,
  warehouse,
  salesTexts,
} from './novamotion.mjs';
import {
  articleImages,
  articleImagesPath,
  primaryImage,
} from './article-images.mjs';
import {
  materialNeeds,
  materialNeedsPath,
  materialNeedsPermissions,
} from './material-needs.mjs';
import {
  createServiceScenario,
  isServiceDone,
  serviceDonePermission,
} from './service-lines.mjs';
import {
  createRemainderScenario,
  isRemainderCancellation,
} from './order-remainder.mjs';
import {
  assemblyPermissions,
  createAssemblyScenario,
  lateAssemblyId,
} from './assembly.mjs';
import {
  createSerialShippingScenario,
  serialShippingPermission,
} from './serial-shipping.mjs';
import {
  createFulfilledOrderScenario,
  fulfilledOrderPermission,
} from './fulfilled-order.mjs';
import {
  createDeliveredUnitScenario,
  deliveredUnitPermission,
} from './delivered-units.mjs';
import { deliveryProposal, orderDeliveryProposal } from './delivery-dates.mjs';
import {
  createOrderPurchasingScenario,
  orderPurchasingPermission,
  orderPurchasingPermissions,
} from './order-purchasing.mjs';
import { createInvoiceScenario, invoicePermission } from './invoices.mjs';
import {
  createRecurringInvoiceScenario,
  recurringInvoicePermission,
} from './recurring-invoices.mjs';
import { amendOrder } from './order-details.mjs';
import { createOrderBoardScenario } from './order-board.mjs';
import {
  createQuotationScenario,
  quotationPermission,
  quotationProducts,
  syntheticPdf,
} from './quotations.mjs';
import {
  createStockRunScenario,
  stockRunArticles,
  stockRunPermission,
  stockRunPermissions,
} from './stock-runs.mjs';
import {
  articleVersionPath,
  articleVersionWrite,
  createArticleVersionScenario,
} from './article-versions.mjs';
import { initialUnits, seededUnits, unitList } from './units.mjs';

const assemblyOrderLink = '00000000-0000-4000-8000-000000028501';
const issuer = '/__mock/identity';
const clientId = 'nabs-workspace';
const modes = [
  'normal',
  'latency',
  'empty',
  'denied',
  'conflict',
  'unavailable',
  'model-review',
  'kanban',
  'stock-runs',
  // Own assembly to order (core#854): SO-00000012 builds a filling machine.
  'assembly',
  'order-purchasing',
  // A supplier confirms the motor of SO-00000012's assembly two days late:
  // one exception on Today, the order and assembly order at risk.
  'late-supplier',
  // A trading company: the same order, own assembly switched off.
  'trading',
  // Article versions (core#753): a draft end plate ready for release.
  'article-versions',
  // Invoices for services without an order, single and recurring: only here
  // the person may also make the order behind them.
  'service-invoices',
  'host-agent-missing',
  // A fresh nabsctl install: one unnamed company, a newer release, no service updates.
  'fresh-install',
  // The unchanged standard sales role from the Registry access catalog
  // (ui#515): quotations for catalog articles, no planning read.
  'sales-role',
  // Tasks (core#826) where sales and purchasing have a colleague each:
  // take-over, "with colleagues" and absence. Every other scenario is a
  // company where each area is worked alone.
  'shared-area',
];
const salesRolePermissions = [
  'sales.quotation.read',
  'sales.quotation.draft.write',
  'sales.quotation.issue',
  'sales.quotation.record-decision',
  'sales.quotation.convert',
  'sales.order.read',
  'sales.order.draft.create',
  'sales.order.confirm',
  'sales.order.change',
  'sales.order.cancel',
  'sales.order.service-done',
  'sales.invoice.read',
  'sales.invoice.issue',
  'sales.payment.record',
  'sales.invoice.export',
  'inventory.warehouse.read',
  'inventory.warehouse-stock.read',
  'inventory.warehouse-stock.directory.read',
  'inventory.reservation.read',
  'inventory.warehouse-stock.reservation.read',
  'inventory.instance.read',
  'master-data.article.read',
  'master-data.article-image.read',
  'master-data.article-pack-rule.read',
  'master-data.article-substitution.read',
  'master-data.article-unit-roles.read',
  'master-data.unit.read',
  'master-data.classification.read',
  'master-data.partner.read',
  'master-data.partner.register',
  'master-data.partner.details.write',
  'master-data.partner.addresses.write',
  'master-data.partner.roles.assign',
  'master-data.company-profile.read',
  'documents.directory.read',
  'documents.document.read',
  'documents.version.read',
  'documents.upload',
  'documents.metadata.write',
  'documents.link.write',
  'documents.mail.read',
  'documents.mail.send',
  'documents.mail.process',
];
const articleRead = 'master-data.article.read';
const classificationRead = 'master-data.classification.read';
const partnerRead = 'master-data.partner.read';
const notificationPath = '/v1/workspace/notifications';
const authPath = `${issuer}/protocol/openid-connect`;
const pkceValue = /^[A-Za-z0-9_-]{43}$/;
const uuid = '[a-f0-9-]{36}';
const articlePath = new RegExp(
  `^/v1/articles/(${uuid})(/rename|/set-commercial)?$`,
);
const salesTextPath = new RegExp(`^/v1/articles/(${uuid})/sales-text$`);
const articleUnitsPath = new RegExp(
  `^/v1/articles/(${uuid})/(unit-roles|purchase-pack-rule)$`,
);
const articleManagementPath = new RegExp(`^/v1/articles/(${uuid})/management$`);
const articleHistoryPath = new RegExp(
  `^/v1/articles/(${uuid})/management-history$`,
);
const assignmentPath = new RegExp(
  `^/v1/articles/(${uuid})/classification(?:/revisions/([0-9]+))?$`,
);
const classifiedSearchPath = new RegExp(
  `^/v1/classification/classes/(${uuid})/revisions/([0-9]+)/articles:search$`,
);
// Who registered a Master Data record and when (article-v1, partner-v1).
const recordFacts = {
  created_by: '77ced91e-b988-4121-a4ed-f77055df87f5',
  created_at: '2026-11-02T08:00:00Z',
  schema_version: 1,
};
const poolPlace = {
  warehouse_id: warehouse,
  warehouse_code: null,
  warehouse_name: null,
  location_id: null,
  location_code: null,
  location_name: null,
  location_path: null,
};

export function send(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Nabs-Simulation': 'novamotion',
    'Content-Type': 'application/json; charset=utf-8',
    ...headers,
  });
  response.end(value === undefined ? undefined : JSON.stringify(value));
}

/** A generated file, e.g. an export for the tax advisor, as a download. */
function sendFile(response, file) {
  response.writeHead(200, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Nabs-Simulation': 'novamotion',
    'Content-Type': file.type,
    'Content-Disposition': `attachment; filename="${file.name}"`,
  });
  response.end(file.body);
}

async function readBody(request, limit = 4096, overflow = '') {
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length <= limit) chunks.push(chunk);
  }
  return length <= limit ? Buffer.concat(chunks).toString('utf8') : overflow;
}

// Partner records with the owner's revision; the customer carries a profile
// and addresses, the supplier starts without them (#525).
function partnerRecords() {
  const customerAddress = {
    street: 'Werkstraße 12',
    postal_code: '70173',
    city: 'Stuttgart',
    country: 'DE',
  };
  const customerDelivery = {
    street: 'Lagerweg 4',
    postal_code: '70565',
    city: 'Stuttgart',
    country: 'DE',
  };
  return structuredClone(partners).map((partner) =>
    partner.roles.includes('customer')
      ? {
          ...partner,
          revision: 1,
          profile: {
            contact: 'Mara Lind <mara.lind@atlas.example>',
            currency: 'EUR',
            language: 'de',
            payment_days: 30,
            cash_discount: { percent: '2', days: 10 },
            address: customerAddress,
            delivery_address: customerDelivery,
          },
          addresses: { billing: customerAddress, delivery: customerDelivery },
        }
      : {
          ...partner,
          revision: 1,
          profile: {
            contact: 'Jonas Weber, einkauf@vectordrive.example',
            currency: 'EUR',
            language: 'de',
            payment_days: 30,
            address: customerAddress,
            delivery_address: customerAddress,
          },
          addresses: { billing: customerAddress, delivery: customerAddress },
        },
  );
}

const partnerAddress = (value) =>
  value &&
  typeof value === 'object' &&
  ['street', 'postal_code', 'city'].every(
    (key) =>
      typeof value[key] === 'string' &&
      value[key].trim() === value[key] &&
      value[key].length > 0 &&
      value[key].length <= 120,
  ) &&
  typeof value.country === 'string' &&
  /^[A-Z]{2}$/.test(value.country)
    ? {
        street: value.street,
        postal_code: value.postal_code,
        city: value.city,
        country: value.country,
      }
    : null;

async function json(request) {
  try {
    return JSON.parse(await readBody(request));
  } catch {
    return null;
  }
}

function controls(response, mode) {
  response.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
  });
  response.end(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>NovaMotion simulation</title><h1>NovaMotion simulation</h1>
    <p>Only synthetic data. Changing the scenario resets all simulated records.</p>
    <form method="post" action="/__mock">
      <label>Scenario <select name="scenario">${modes
        .map(
          (value) =>
            `<option${value === mode ? ' selected' : ''}>${value}</option>`,
        )
        .join('')}</select></label>
      <button>Apply and reset</button>
    </form>
    <form method="post" action="/__mock">
      <button name="advance" value="day">Advance the simulated search ranking clock by one day</button>
    </form><p><a href="/">Return to Workspace</a></p>${
      mode === 'kanban'
        ? `<p><a href="/warehouses/kanban/points/${kanbanPoint}?tenant=${tenant}&amp;organization=${organization}">Open the ferrule replenishment point</a></p>`
        : mode === 'stock-runs'
          ? '<p><a href="/manufacturing/stock-runs">Open stockable production runs</a></p>'
          : mode === 'assembly' || mode === 'trading'
            ? `<p><a href="/sales/orders/${assemblyOrderLink}?tenant=${tenant}&amp;organization=${organization}">Open SO-00000012 and create its assembly</a></p>`
            : mode === 'late-supplier'
              ? '<p><a href="/">Open Today: the late motor puts SO-00000012 at risk</a></p>'
              : mode === 'order-purchasing'
                ? `<p><a href="/sales/orders/${multiLineOrder.id}?tenant=${tenant}&amp;organization=${organization}">Open SO-00000002 and order the missing parts</a></p>`
                : mode === 'service-invoices'
                  ? '<p><a href="/sales/recurring-invoices">Open the recurring invoices</a></p>'
                  : mode === 'article-versions'
                    ? `<p><a href="/products/${articles[0].id}?tenant=${tenant}&amp;organization=${organization}#versions">Open the end plate versions</a></p>`
                    : ''
    }</html>`);
}

function withPermissions(extra) {
  return {
    ...session,
    grants: session.grants.map((grant) =>
      grant.tenant_id === tenant
        ? { ...grant, permissions: [...grant.permissions, ...extra] }
        : grant,
    ),
  };
}

function onlyPermissions(permissions) {
  return {
    ...session,
    grants: session.grants.map((grant) =>
      grant.tenant_id === tenant ? { ...grant, permissions } : grant,
    ),
  };
}

function unnamedCompany() {
  const { tenant_name, organization_name, ...grant } = session.grants[0];
  return { ...session, grants: [grant] };
}

function initialScenario(mode) {
  const rehearsal = mode === 'stock-runs';
  const catalog = structuredClone(
    rehearsal ? [...articles, ...stockRunArticles] : articles,
  );
  const history = new Map();
  if (mode === 'article-versions') {
    const plate = catalog.find(({ sku }) => sku === 'NM-ENDPLATE');
    plate.revision = endPlateHistory[0].article_revision;
    history.set(plate.id, endPlateHistory);
  }
  const tasks = createTaskScenario({
    shared: mode === 'shared-area',
    me: { id: session.actor_id, name: session.display_name },
    colleagues: [
      { id: '2f9d4c6a-8b1e-4d3f-a5c7-9e0b1d2f3a4c', name: 'Jonas Weber' },
      { id: '8c3e1f5b-6d2a-4b9e-8f7c-1a2b3c4d5e6f', name: 'Mira Okafor' },
    ],
  });
  const assembly =
    mode === 'assembly' || mode === 'late-supplier' || mode === 'trading'
      ? createAssemblyScenario(session.actor_id, session.display_name, {
          late: mode === 'late-supplier',
          assembly: mode !== 'trading',
        })
      : null;
  const orderBoard = createOrderBoardScenario(
    (record) => tasks.assignee(record),
    () => assembly?.lateCard() ?? [],
  );
  const documents = newDocumentsScenario(
    `${tenant}/${organization}`,
    session.actor_id,
    Object.fromEntries(articles.map((article) => [article.sku, article.id])),
    {
      id: purchaseOrder.order.purchase_order_id,
      number: purchaseOrder.purchase_order_number,
      supplierId: purchaseOrder.order.supplier.id,
      supplierCode: purchaseOrder.order.supplier.code,
    },
    session.display_name,
    orderBoard.documents,
  );
  const articleVersions = createArticleVersionScenario(
    articles,
    (articleId) => {
      for (const item of documents.documents.values())
        if (
          item.category === 'drawing' &&
          item.references.some((ref) => ref.id === articleId)
        )
          return { id: item.id, version: item.versions.length };
      return null;
    },
    session,
    mode === 'article-versions',
  );
  const serialShipping = createSerialShippingScenario(
    session.actor_id,
    session.display_name,
    mode === 'article-versions' ? articleVersions : null,
  );
  // Sales snapshots this release once, before any subsequent catalog edits.
  const motor = articles.find((item) => item.sku === 'NM-MOTOR-48');
  const motorVersion =
    mode === 'article-versions' ? articleVersions.ordered(motor.id) : null;
  const invoices = createInvoiceScenario(
    customer,
    session.actor_id,
    session.display_name,
  );
  const workload = workloadScenario(
    [
      [orderNumber, salesOrder],
      ['SO-00000002', multiLineOrder],
    ].map(([number, order]) => ({
      id: order.id,
      number,
      customer: customer.name,
    })),
  );
  return {
    mode,
    catalog,
    history,
    // Order purchasing writes only in its own scenario; reads everywhere.
    session: rehearsal
      ? withPermissions(stockRunPermissions)
      : mode === 'assembly' || mode === 'late-supplier' || mode === 'trading'
        ? withPermissions(assemblyPermissions)
        : mode === 'order-purchasing'
          ? withPermissions(orderPurchasingPermissions)
          : mode === 'article-versions'
            ? withPermissions([articleVersionWrite])
            : mode === 'fresh-install'
              ? unnamedCompany()
              : mode === 'sales-role'
                ? onlyPermissions(salesRolePermissions)
                : mode === 'service-invoices'
                  ? withPermissions([
                      'sales.order.draft.create',
                      'sales.order.confirm',
                    ])
                  : mode === 'normal' || mode === 'shared-area'
                    ? withPermissions([classificationRead])
                    : session,
    mail: createMailScenario(
      new Date().toISOString().slice(0, 10),
      (documentId, version) =>
        documents.documents.get(documentId)?.versions[version - 1] ?? null,
    ),
    supplierInvoices: createSupplierInvoiceScenario(
      new Date().toISOString().slice(0, 10),
      supplier,
      multiLineOrder.lines[0],
      session,
    ),
    orderPurchasing: createOrderPurchasingScenario(
      multiLineOrder,
      supplier,
      new Date().toISOString().slice(0, 10),
      session,
      (sku) => {
        const found = articles.find((article) => article.sku === sku);
        return found ? articleVersions.ordered(found.id) : null;
      },
    ),
    stockRuns: rehearsal ? createStockRunScenario(session.actor_id) : null,
    companyProfile: createCompanyProfileScenario(session.actor_id, mode),
    imports: null,
    stockCorrections: null,
    releaseStock:
      mode === 'article-versions' ? releaseStock(articleVersions) : null,
    listPreferences: new Map(),
    units: seededUnits(
      { tenant_id: tenant, organization_id: organization },
      catalog,
    ),
    ranking: searchRanking(),
    mcp: mcpAccess(),
    workload,
    workingTime: workingTime(
      [
        [orderNumber, salesOrder],
        ['SO-00000002', multiLineOrder],
      ].map(([number, order]) => ({
        kind: 'sales_order',
        id: order.id,
        number,
        label: customer.name,
      })),
      { id: session.actor_id, name: session.display_name },
      workload.jobs,
    ),
    modelPolicy: initialModelPolicy(mode),
    documents,
    articleVersions,
    partners: partnerRecords(),
    kanban: createKanbanScenario(session.actor_id),
    services: createServiceScenario(session.actor_id, motorVersion),
    administration: createAdministrationScenario(
      mode,
      session.actor_id,
      session.display_name,
    ),
    remainder: createRemainderScenario(session.actor_id, session.display_name),
    serialShipping,
    assembly,
    fulfilledOrder: createFulfilledOrderScenario(session.actor_id),
    deliveredUnits: createDeliveredUnitScenario(
      serialShipping.shipments,
      (articleId) => articleVersions.shippedReleases(articleId)[0],
      session,
    ),
    invoices,
    recurringInvoices: createRecurringInvoiceScenario(
      invoices,
      customer,
      session.actor_id,
      session.display_name,
    ),
    tasks,
    tags: createTags(),
    orderBoard,
    salesTexts: new Map(Object.entries(salesTexts)),
    quotations: createQuotationScenario(
      session.actor_id,
      customer,
      salesOrder.id,
      session.display_name,
      motorVersion,
    ),
  };
}

function directoryPeople(current) {
  const all = current.grants[0].permissions;
  return [
    [current.actor_id, current.display_name, 'enabled', all],
    [
      '2f9d4c6a-8b1e-4d3f-a5c7-9e0b1d2f3a4c',
      'Jonas Weber',
      'enabled',
      all.filter((permission) => permission.startsWith('sales.')),
    ],
    [
      '8c3e1f5b-6d2a-4b9e-8f7c-1a2b3c4d5e6f',
      'Mira Okafor',
      'enabled',
      all.filter((permission) => permission.startsWith('inventory.')),
    ],
    ['4d6b8a2c-1e3f-4a5b-9c8d-7e6f5a4b3c2d', 'Lena Brandt', 'disabled', []],
  ];
}

function prefersGerman(acceptLanguage = '') {
  let best = 0;
  let german = false;
  for (const entry of acceptLanguage.toLowerCase().split(',')) {
    const [tag, weight = '1'] = entry.trim().split(/\s*;\s*q=/);
    const language = tag.split('-')[0];
    if (language !== 'de' && language !== 'en') continue;
    const quality = Number(weight);
    if (quality > best && quality <= 1) {
      best = quality;
      german = language === 'de';
    }
  }
  return german;
}

export function createSimulation(origin = 'http://127.0.0.1:4200') {
  const callback = `${origin}/auth/callback`;
  let scenario = initialScenario('normal');
  const token = randomUUID();
  const codes = new Map();

  return async (request, response) => {
    const url = new URL(request.url, origin);
    const { pathname: path, searchParams: query } = url;
    const method = request.method;
    const get = method === 'GET';
    const reply = (value) => send(response, 200, value);
    const reject = (status, error) => send(response, status, { error });
    const missing = () => reject(404, 'simulation_record_missing');
    const unsupported = () =>
      reject(501, 'simulation_endpoint_not_implemented');

    if (get && path === '/__mock') return controls(response, scenario.mode);
    if (method === 'POST' && path === '/__mock') {
      if (request.headers.origin !== origin)
        return reject(403, 'loopback_origin_required');
      const form = new URLSearchParams(await readBody(request));
      if (form.get('advance') === 'day') {
        scenario.ranking.advance();
        return send(response, 303, undefined, { Location: '/__mock' });
      }
      const choice = form.get('scenario');
      if (!modes.includes(choice)) return reject(400, 'unknown_scenario');
      scenario.ranking.stop();
      scenario = initialScenario(choice);
      return send(response, 303, undefined, { Location: '/__mock' });
    }

    if (get && path === '/demo-oidc.json')
      return reply({
        issuer: origin + issuer,
        clientId,
        workspaceAssistant: true,
        workspaceAttention: true,
      });
    if (get && path === `${authPath}/auth`) {
      const challenge = query.get('code_challenge');
      const state = query.get('state');
      if (
        query.get('redirect_uri') !== callback ||
        query.get('client_id') !== clientId ||
        query.get('code_challenge_method') !== 'S256' ||
        !pkceValue.test(challenge ?? '') ||
        !pkceValue.test(state ?? '')
      )
        return reject(400, 'invalid_simulation_callback');
      // The local provider exists only to exercise the app's normal callback.
      if (codes.size >= 32) codes.delete(codes.keys().next().value);
      const code = randomUUID();
      codes.set(code, { challenge, expires: Date.now() + 60_000 });
      return send(response, 302, undefined, {
        Location: `${callback}?${new URLSearchParams({ code, state })}`,
      });
    }
    if (method === 'POST' && path === `${authPath}/token`) {
      if (request.headers.origin !== origin)
        return reject(403, 'loopback_origin_required');
      const form = new URLSearchParams(await readBody(request));
      const code = form.get('code');
      const pending = codes.get(code);
      codes.delete(code);
      const verifier = form.get('code_verifier') ?? '';
      if (
        !pending ||
        pending.expires < Date.now() ||
        !pkceValue.test(verifier) ||
        createHash('sha256').update(verifier).digest('base64url') !==
          pending.challenge ||
        form.get('redirect_uri') !== callback ||
        form.get('client_id') !== clientId ||
        form.get('grant_type') !== 'authorization_code'
      )
        return reject(400, 'invalid_simulation_exchange');
      return reply({ access_token: token, token_type: 'Bearer' });
    }
    if (get && path === `${authPath}/logout`)
      return send(response, 302, undefined, { Location: '/local-access' });
    if (method === 'HEAD' && path === '/v1/workspace/goals')
      return send(response, 204, undefined, {
        'X-Nabs-Workspace-Assistant-Contract': 'assistant-v1',
      });
    if (get && path === releasePath) return reply(releaseBody);
    if (get && path === '/maintenance.json')
      return reply(scenario.administration.maintenance ?? { on: false });
    if (get && path === '/maintenance-progress.json') return reply({});
    if (!/^\/v\d+\//.test(path)) return unsupported();
    if (request.headers.authorization !== `Bearer ${token}`)
      return reject(401, 'simulation_sign_in_required');
    if (get && path === '/v1/session')
      return reply(
        scenario.mode === 'denied'
          ? scenario.session
          : { ...scenario.session, platform_permissions: platformPermissions },
      );
    if (/^\/v1\/admin\/users\/[^/]+\/absence$/.test(path)) {
      if (scenario.mode === 'denied') return reject(403, 'simulation_denied');
      const result = scenario.tasks.handle(method, path, await json(request));
      return result
        ? send(response, result.status, result.json)
        : unsupported();
    }
    if (path.startsWith('/v1/admin/')) {
      if (path.endsWith('/diagnostic-logs') && scenario.mode === 'denied')
        return reject(403, 'simulation_denied');
      const handled = await simulateAdministration(
        {
          method,
          path,
          query,
          json: () => json(request),
          respond: (status, value) => {
            send(response, status, value);
            return true;
          },
          actor: scenario.session.actor_id,
          tenant: request.headers['x-nabs-tenant'],
          organization: request.headers['x-nabs-organization'],
          people: directoryPeople(scenario.session),
        },
        scenario.administration,
      );
      if (handled) return;
    }

    const grant = scenario.session.grants.find(
      ({ tenant_id, organization_id }) =>
        tenant_id === request.headers['x-nabs-tenant'] &&
        organization_id === request.headers['x-nabs-organization'],
    );
    if (!grant) return reject(403, 'simulation_scope_denied');
    const activeScenario = scenario;
    const { mode: activeMode, catalog } = activeScenario;
    if (activeMode === 'latency') await delay(800);
    const allowed = (...permissions) =>
      activeMode !== 'denied' &&
      permissions.every((permission) => grant.permissions.includes(permission));
    const scoped = (permissions, action) => {
      if (!allowed(...permissions)) return reject(403, 'simulation_denied');
      if (activeMode === 'unavailable')
        return reject(503, 'simulation_unavailable');
      return action();
    };
    if (
      path === '/v1/tags' ||
      path.startsWith('/v1/tags/') ||
      path.endsWith(':tag')
    ) {
      const answer = handleTags(activeScenario.tags, {
        method,
        path,
        body:
          method === 'POST' || method === 'PUT' ? await json(request) : null,
        allowed,
      });
      if (answer)
        return answer.status === 403
          ? reject(403, 'simulation_denied')
          : send(response, answer.status, answer.json);
    }
    decorateTags(activeScenario.tags, method, path, query.get('tag'), response);
    const assemblyAccess =
      activeScenario.assembly && grant.tenant_id === tenant
        ? activeScenario.assembly.permission(method, path, query)
        : null;
    if (assemblyAccess)
      return scoped(assemblyAccess, async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.assembly.handle(
          method,
          path,
          query,
          body,
        );
        if (!result) return send(response, 404, { code: 'not_found' });
        return send(
          response,
          result.status,
          result.json,
          result.problem ? { 'Content-Type': 'application/problem+json' } : {},
        );
      });
    const attention = () =>
      activeMode === 'empty' || grant.tenant_id !== tenant
        ? { overdue: 0, unconfirmed: 0 }
        : activeScenario.orderPurchasing(
            'GET',
            '/v1/procurement/order-purchase-orders/attention-today',
          ).json;
    if (get && /^\/v1\/sales\/customers\/[^/]+\/delivery-abroad$/.test(path))
      return scoped(['sales.order.read'], () =>
        reply({
          abroad: false,
          country: 'DE',
          within_eu: true,
          vat_id_missing: false,
          goods: 'domestic',
          services: 'domestic',
        }),
      );
    // Order flow board and order files (core#821): reads only.
    const boardRead =
      get && activeMode !== 'empty' && grant.tenant_id === tenant
        ? activeScenario.orderBoard.handle(path, query)
        : null;
    if (boardRead)
      return scoped(['sales.order.read'], () => {
        if (!boardRead.pdf)
          return send(response, boardRead.status, boardRead.json);
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${boardRead.name}.pdf"`,
        });
        return response.end(boardRead.pdf);
      });
    // Tasks, take-over and absence (core#826), derived from the owners'
    // lists the person may read.
    const empty = activeMode === 'empty' || grant.tenant_id !== tenant;
    const sources = () =>
      empty
        ? {}
        : {
            board: allowed('sales.order.read')
              ? activeScenario.orderBoard.handle(
                  '/v1/sales/board/sales-order',
                  new URLSearchParams(),
                ).json
              : null,
            mails: allowed('documents.mail.process')
              ? activeScenario.mail(
                  'GET',
                  '/v1/documents/mail/work',
                  new URLSearchParams({ state: 'new', limit: '50' }),
                )?.json
              : null,
            invoices: allowed('procurement.supplier-invoice.read')
              ? activeScenario.supplierInvoices.handle(
                  'GET',
                  '/v1/procurement/supplier-invoices',
                  new URLSearchParams(),
                ).json
              : null,
            recurring: allowed('sales.invoice.read')
              ? activeScenario.recurringInvoices.handle(
                  'GET',
                  '/v1/sales/recurring-invoices',
                  new URLSearchParams({ due: 'true', limit: '50' }),
                  undefined,
                  { empty: false, partners: activeScenario.partners },
                ).json
              : null,
          };
    if (
      path.startsWith('/v1/workspace/tasks') ||
      path === '/v1/workspace/today' ||
      path === '/v1/workspace/absence' ||
      path === '/v1/workspace/absences'
    )
      return scoped([], async () => {
        const body = method === 'PUT' ? await json(request) : undefined;
        const result = activeScenario.tasks.handle(
          method,
          path,
          body,
          sources,
          {
            id: activeScenario.session.actor_id,
          },
          query,
        );
        if (!result) return unsupported();
        return send(response, result.status, result.json);
      });
    if (get && path === '/v1/registry/people')
      return scoped(['inventory.warehouse-stock.journal.read'], () => {
        const { session, administration } = activeScenario;
        const people = [
          { id: session.actor_id, name: session.display_name },
          ...administration.access.users.map((user) => ({
            id: user.id,
            name: [user.first_name, user.last_name].filter(Boolean).join(' '),
          })),
        ];
        return send(response, 200, {
          people: [...new Map(people.map((row) => [row.id, row])).values()],
        });
      });
    if (
      path.startsWith('/v1/manufacturing/machine-groups') ||
      path.startsWith('/v1/manufacturing/workload')
    )
      return scoped([], async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.workload.handle(
          method,
          path,
          body,
          grant,
          activeScenario.session.display_name,
        );
        if (!result) return unsupported();
        return send(response, result.status, result.json);
      });
    if (
      path === '/v1/registry/functions' ||
      path.startsWith('/v1/workspace/working-time')
    )
      return scoped([], async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.workingTime.handle(
          method,
          path,
          query,
          body,
          grant,
        );
        if (!result) return unsupported();
        return send(response, result.status, result.json);
      });
    if (path === '/v1/admin/mcp-access' || path.startsWith('/v1/workspace/mcp'))
      return scoped([], async () => {
        const body = method === 'PUT' ? await json(request) : undefined;
        const result = activeScenario.mcp.handle(method, path, body, grant);
        if (!result) return unsupported();
        return send(response, result.status, result.json);
      });
    if (get && path === '/v1/workspace/attention-today')
      return scoped(['procurement.purchase-order.read'], () => {
        if (query.size) return reject(400, 'invalid_filter');
        const { overdue, unconfirmed } = attention();
        return reply({
          items: [
            {
              key: 'overdue_purchase_orders',
              count: overdue,
              filter: { overdue: true },
            },
            {
              key: 'unconfirmed_purchase_orders',
              count: unconfirmed,
              filter: { unconfirmed: true },
            },
          ],
        });
      });
    if (
      path === '/v1/workspace/search-ranking' ||
      path === '/v1/workspace/search-ranking/selections'
    )
      return scoped([], async () => {
        const result = activeScenario.ranking.request({
          scenario: activeScenario,
          grant,
          method,
          selection: path.endsWith('/selections'),
          conflict: activeMode === 'conflict',
          body: get ? null : await json(request),
        });
        return send(response, result.status, result.json);
      });
    const preference = /^\/v1\/workspace\/preferences\/([^/]+)$/.exec(path);
    if (preference) {
      let key;
      try {
        key = decodeURIComponent(preference[1]);
      } catch {
        return reject(400, 'invalid_list');
      }
      const permissions = listPermissions(key);
      if (!permissions) return reject(400, 'invalid_list');
      const company = permissions.filter((p) => !p.startsWith('platform.'));
      if (
        permissions.some(
          (p) => p.startsWith('platform.') && !platformPermissions.includes(p),
        )
      )
        return reject(403, 'simulation_denied');
      return scoped(company, async () => {
        const result = listPreference({
          store: activeScenario.listPreferences,
          actor: activeScenario.session.actor_id,
          grant,
          key,
          method,
          conflict: activeMode === 'conflict',
          contentType: request.headers['content-type'],
          body: method === 'PUT' ? await readBody(request, 8192, null) : null,
        });
        return send(response, result.status, result.json);
      });
    }
    const records =
      activeMode === 'empty' || grant.tenant_id !== tenant ? [] : catalog;
    const released =
      get &&
      grant.tenant_id === tenant &&
      grant.organization_id === organization &&
      activeScenario.releaseStock?.(path, query);
    if (released)
      return scoped([released.permission], () =>
        released.value ? reply(released.value) : missing(),
      );
    const stockRunAccess =
      activeMode === 'stock-runs' ? stockRunPermission(method, path) : null;
    if (stockRunAccess)
      return scoped(stockRunAccess, async () => {
        const result = activeScenario.stockRuns(
          method,
          path,
          query,
          get ? undefined : await json(request),
        );
        return send(response, result.status, result.json);
      });
    const kanban =
      activeMode === 'kanban' ? kanbanPermission(method, path) : null;
    if (kanban)
      return scoped([kanban], async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.kanban(method, path, query, body);
        return send(response, result.status, result.json);
      });
    const recurringAccess = recurringInvoicePermission(method, path);
    if (recurringAccess)
      return scoped(recurringAccess, async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.recurringInvoices.handle(
          method,
          path,
          query,
          body,
          {
            empty: activeMode === 'empty' || grant.tenant_id !== tenant,
            partners: activeScenario.partners,
          },
        );
        return send(
          response,
          result.status,
          result.json,
          result.problem ? { 'Content-Type': 'application/problem+json' } : {},
        );
      });
    const invoiceAccess = invoicePermission(method, path);
    if (invoiceAccess)
      return scoped(invoiceAccess, async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.invoices.handle(
          method,
          path,
          query,
          body,
          {
            empty: activeMode === 'empty' || grant.tenant_id !== tenant,
            // Another order can be billed in advance.
            find: (id) => {
              const entry = [
                { order_number: orderNumber, order: salesOrder },
                ...extraOrders,
                activeScenario.services.entry,
                activeScenario.remainder.entry,
                activeScenario.serialShipping.entry,
                ...activeScenario.orderBoard.entries,
              ].find(({ order }) => order.id === id);
              return entry && { ...entry, order: contractedOrder(entry.order) };
            },
          },
        );
        if (result.file) return sendFile(response, result.file);
        if (result.pdf || result.xml) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Nabs-Simulation': 'novamotion',
            'Content-Type': result.pdf
              ? 'application/pdf'
              : 'application/xml; charset=utf-8',
            'Content-Disposition': result.pdf
              ? `inline; filename="${result.name}.pdf"`
              : `attachment; filename="${result.name}.xml"`,
          });
          return response.end(result.pdf ?? result.xml);
        }
        return send(
          response,
          result.status,
          result.json,
          result.problem ? { 'Content-Type': 'application/problem+json' } : {},
        );
      });
    const quotationAccess = quotationPermission(method, path);
    if (quotationAccess)
      return scoped(quotationAccess, async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.quotations(method, path, query, body, {
          empty: activeMode === 'empty' || grant.tenant_id !== tenant,
          customers: activeScenario.partners
            .filter(({ roles }) => roles.includes('customer'))
            .map(({ id }) => id),
          partners: activeScenario.partners,
        });
        if (result.pdf) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Nabs-Simulation': 'novamotion',
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${result.name}.pdf"`,
          });
          return response.end(result.pdf);
        }
        return send(
          response,
          result.status,
          result.json,
          result.json?.type
            ? { 'Content-Type': 'application/problem+json' }
            : {},
        );
      });
    const importAccess = importPermission(method, path);
    if (importAccess)
      return scoped(importAccess, async () => {
        const body =
          method === 'POST' && path === '/v1/imports'
            ? await readUpload(request)
            : undefined;
        activeScenario.imports ??= createImportScenario(session.actor_id, {
          partners: () => activeScenario.partners,
          articles: () => activeScenario.catalog,
          write(kind, key, cells) {
            const list =
              kind === 'partners'
                ? activeScenario.partners
                : activeScenario.catalog;
            const field = kind === 'partners' ? 'code' : 'sku';
            const stored = list.find((record) => record[field] === key);
            if (stored) {
              stored.name = cells.name;
              stored.revision += 1;
            } else
              list.push({
                id: randomUUID(),
                [field]: key,
                name: cells.name,
                revision: 1,
                ...(kind === 'partners'
                  ? {
                      roles:
                        cells.roles === 'both'
                          ? ['customer', 'supplier']
                          : [cells.roles],
                    }
                  : {}),
              });
          },
        });
        const result = activeScenario.imports(
          method,
          path,
          query,
          body,
          request.headers['content-type']?.split(';')[0]?.trim(),
        );
        if (result.problem) {
          response.writeHead(result.status, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Nabs-Simulation': 'novamotion',
            'Content-Type': 'application/problem+json',
          });
          return response.end(JSON.stringify(result.problem));
        }
        return send(response, result.status, result.json);
      });
    const correctionAccess = stockCorrectionPermission(method, path);
    if (correctionAccess)
      return scoped(correctionAccess, async () => {
        const body =
          method === 'POST' && path === '/v1/inventory/stock-imports'
            ? await readUpload(request)
            : method === 'POST'
              ? await json(request)
              : undefined;
        activeScenario.stockCorrections ??= createStockCorrectionScenario({
          actor: session.actor_id,
          warehouse,
          stock,
          order: salesOrder,
        });
        const result = activeScenario.stockCorrections(
          method,
          path,
          query,
          body,
          request.headers['content-type']?.split(';')[0]?.trim(),
        );
        if (result.problem) {
          response.writeHead(result.status, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Nabs-Simulation': 'novamotion',
            'Content-Type': 'application/problem+json',
          });
          return response.end(JSON.stringify(result.problem));
        }
        return send(response, result.status, result.json);
      });
    const profileAccess = companyProfilePermission(method, path);
    if (profileAccess)
      return scoped(profileAccess, async () => {
        const body = method === 'PUT' ? await json(request) : undefined;
        const result =
          grant.tenant_id === tenant
            ? activeScenario.companyProfile.handle(
                method,
                path,
                query,
                body,
                activeScenario.documents,
              )
            : { status: 404, json: { code: 'company_profile_missing' } };
        if (result.png) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Nabs-Simulation': 'novamotion',
            'Content-Type': 'image/png',
          });
          return response.end(result.png);
        }
        return send(response, result.status, result.json);
      });
    const packageAccess =
      grant.tenant_id === tenant
        ? assistantPackagePermission(method, path)
        : null;
    if (packageAccess)
      return scoped(packageAccess, async () => {
        activeScenario.assistantPackage ??= newAssistantPackage();
        const result = simulateAssistantPackage(
          activeScenario.assistantPackage,
          method,
          path,
          query,
          get ? undefined : await json(request),
        );
        return send(response, result.status, result.json);
      });
    const mailAccess = mailPermission(method, path);
    if (mailAccess && grant.tenant_id === tenant)
      return scoped(mailAccess, async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.mail(method, path, query, body);
        if (result.file) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Nabs-Simulation': 'novamotion',
            'Content-Type': result.file.type,
            'Content-Disposition': `attachment; filename="${result.file.name}"`,
          });
          return response.end(result.file.body);
        }
        return send(response, result.status, result.json);
      });
    const supplierInvoiceAccess = supplierInvoicePermission(method, path);
    if (
      supplierInvoiceAccess &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped(supplierInvoiceAccess, async () => {
        const file = activeScenario.supplierInvoices.original(path);
        if (get && file) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Nabs-Simulation': 'novamotion',
            'Content-Type': file.type,
            'Content-Disposition': `attachment; filename="${file.name}"`,
          });
          return response.end(file.body);
        }
        const upload =
          method === 'POST' && path === '/v1/procurement/supplier-invoices';
        const body = get
          ? undefined
          : upload
            ? await readBody(request, 2 * 1024 * 1024)
            : await json(request);
        const result = activeScenario.supplierInvoices.handle(
          method,
          path,
          query,
          body,
        );
        if (result.file) return sendFile(response, result.file);
        return send(
          response,
          result.status,
          result.json,
          result.problem ? { 'Content-Type': 'application/problem+json' } : {},
        );
      });
    if (get && path === searchStatusPath)
      return scoped([searchAdmin], () =>
        reply({ ...documentSearchStatus(), ...storageStatus() }),
      );
    if (path === '/v1/documents' || path.startsWith('/v1/documents/'))
      return simulateDocuments(activeScenario.documents, {
        request,
        response,
        path,
        query,
        json,
        send,
        scoped,
        reject,
        actor: session.actor_id,
        allowed,
        // Owner records by Documents reference kind, with the owner's read
        // and attach grants from documents.md.
        owners: {
          article: {
            ids: records.map(({ id }) => id),
            read: [articleRead],
            attach: [articleRead, 'master-data.article.rename'],
          },
          partner: {
            ids:
              activeMode === 'empty'
                ? []
                : activeScenario.partners.map(({ id }) => id),
            read: [partnerRead],
            attach: [partnerRead, 'master-data.partner.details.write'],
          },
          'sales-order': {
            ids:
              activeMode === 'empty'
                ? []
                : [
                    salesOrder.id,
                    ...extraOrders.map(({ order }) => order.id),
                    activeScenario.invoices.entry.order.id,
                    activeScenario.serialShipping.entry.order.id,
                    ...(activeScenario.assembly
                      ? [activeScenario.assembly.entry.order.id]
                      : []),
                    activeScenario.fulfilledOrder.entry.order.id,
                    ...activeScenario.orderBoard.entries.map(
                      ({ order }) => order.id,
                    ),
                  ],
            read: ['sales.order.read'],
            attach: ['sales.order.read', 'sales.order.draft.create'],
          },
          'sales-quotation': {
            ids: activeMode === 'empty' ? [] : activeScenario.quotations.ids(),
            read: ['sales.quotation.read'],
            attach: ['sales.quotation.read', 'sales.quotation.draft.write'],
          },
          'company-profile': {
            ids: [activeScenario.companyProfile.id()].filter(Boolean),
            read: ['master-data.company-profile.read'],
            attach: [
              'master-data.company-profile.read',
              'master-data.company-profile.write',
            ],
          },
          'order-purchase-order': {
            ids:
              activeMode === 'empty'
                ? []
                : [purchaseOrder.order.purchase_order_id],
            read: ['procurement.purchase-order.read'],
            attach: [
              'procurement.purchase-order.read',
              'procurement.purchase-order.issue',
            ],
          },
        },
      });
    const references = (term, role) =>
      activeMode === 'empty'
        ? []
        : activeScenario.partners.filter(
            ({ code, name, roles }) =>
              (!role || roles.includes(role)) &&
              `${code} ${name}`.toLowerCase().includes(term.toLowerCase()),
          );
    const scopedPartner = (partner) => ({
      ...recordFacts,
      ...partner,
      tenant_id: tenant,
      organization_id: organization,
    });
    const scopedArticle = (article) => ({
      ...recordFacts,
      ...article,
      tenant_id: tenant,
      organization_id: organization,
    });
    const search = (text) =>
      records.filter(({ name, sku }) =>
        `${sku} ${name}`.toLowerCase().includes(text.toLowerCase().trim()),
      );

    const assignment = assignmentPath.exec(path);
    if (method === 'PUT' && assignment?.[2])
      return scoped(['master-data.classification.assign'], async () => {
        const result = writeMockAssignment(
          records,
          assignment[1],
          assignment[2],
          await json(request),
        );
        return send(response, result.status, result.json, result.headers);
      });
    if (get && (assignment || path.startsWith('/v1/classification/'))) {
      const permissions = [classificationRead];
      if (path.endsWith('/facets') || path.endsWith('/articles'))
        permissions.push(articleRead);
      return scoped(permissions, () => {
        const result = assignment
          ? readMockAssignment(records, assignment[1], assignment[2])
          : readMockClassification(path, query, records);
        return send(response, result.status, result.json, result.headers);
      });
    }

    if (get && path === '/v1/articles')
      return scoped([articleRead], () => {
        const items = records.filter(
          ({ sku, name }) =>
            sku.startsWith(query.get('sku_prefix') ?? '') &&
            (!query.has('name') || name === query.get('name')),
        );
        if (query.get('sort') === 'name')
          items.sort(
            (a, b) =>
              a.name.localeCompare(b.name) || a.sku.localeCompare(b.sku),
          );
        return reply({ items, next_after: null });
      });
    const classSearch = classifiedSearchPath.exec(path);
    if (
      method === 'POST' &&
      (classSearch ||
        [
          '/v1/articles:search-page',
          '/v1/articles:search',
          '/v1/articles:catalog',
        ].includes(path))
    )
      return scoped([articleRead], async () => {
        const body = await json(request);
        if (
          !body ||
          (classSearch && !body.query) ||
          (body.query !== undefined && typeof body.query !== 'string')
        )
          return reject(400, 'invalid_query');
        const catalog = path === '/v1/articles:catalog';
        if (!catalog && body.classification) return unsupported();
        let matches = search(body.query ?? '');
        if (classSearch || body.classification !== undefined) {
          if (!allowed(classificationRead))
            return reject(403, 'simulation_denied');
          const result = classifiedArticles(
            matches,
            classSearch
              ? {
                  class_id: classSearch[1],
                  class_revision: Number(classSearch[2]),
                  criteria: body.criteria,
                }
              : (body.classification ?? {}),
          );
          if (result.status)
            return send(response, result.status, result.json, result.headers);
          matches = result.articles;
        }
        const { lifecycle, preferred, tag, skus, without_skus } =
          body.filters ?? {};
        const tagged = (article) =>
          !tag ||
          (activeScenario.tags.records.get(`article:${article.id}`) ?? []).some(
            (known) => known.toLowerCase() === tag.toLowerCase(),
          );
        const items = matches.filter(
          (article) =>
            !catalog ||
            (tagged(article) &&
              (!skus || skus.includes(article.sku)) &&
              !without_skus?.includes(article.sku) &&
              (!lifecycle ||
                lifecycle.includes(
                  article.management?.lifecycle ?? 'active',
                )) &&
              (preferred === undefined ||
                preferred === (article.management?.preferred ?? false))),
        );
        if (body.sort === 'name')
          items.sort(
            (a, b) =>
              a.name.localeCompare(b.name) || a.sku.localeCompare(b.sku),
          );
        if (body.sort === 'sku')
          items.sort((a, b) => a.sku.localeCompare(b.sku));
        if (body.query) {
          const exact = items.findIndex(
            ({ sku }) => sku === body.query.trim().toUpperCase(),
          );
          if (exact > 0) items.unshift(...items.splice(exact, 1));
        }
        const rows = catalog
          ? items.map((article) => {
              const facts = article.management ?? {
                lifecycle: 'active',
                preferred: false,
              };
              return {
                ...article,
                ...(article.commercial
                  ? { kind: article.commercial.kind }
                  : {}),
                management: {
                  new_document_use:
                    facts.lifecycle === 'active' ? 'allowed' : 'discouraged',
                  standard_kind: 'regular',
                  standard_references: [],
                  has_image: !!primaryImage(article),
                  image_count: primaryImage(article) ? 1 : 0,
                  replacement_count: 0,
                  ...facts,
                },
                primary_image: primaryImage(article),
              };
            })
          : items.map(({ id, sku, name, revision }) => ({
              id,
              sku,
              name,
              revision,
              ...(classSearch ? { assignment_revision: 1 } : {}),
            }));
        if (path === '/v1/articles:search')
          return reply({ matches: rows, truncated: false });
        const limit = body.limit ?? 25;
        if (!Number.isInteger(limit) || limit < 1 || limit > 50)
          return reject(422, 'invalid_limit');
        const start = body.after
          ? rows.findIndex(
              ({ sku, name }) =>
                sku === body.after.sku && name === body.after.name,
            ) + 1
          : 0;
        if (body.after && !start) return reject(422, 'invalid_position');
        const page = rows.slice(start, start + limit);
        const last = page.at(-1);
        return reply({
          items: page,
          next_after:
            start + limit < rows.length
              ? { sku: last.sku, name: last.name }
              : null,
          truncated: false,
        });
      });
    if (
      /^\/v1\/manufacturing\/(?:boms(?:\/|$)|explosions$|where-used\/)/.test(
        path,
      )
    )
      return scoped(['manufacturing.plan.read'], () => {
        const result = simulateBom(path, query, method, activeMode);
        return typeof result.status === 'number'
          ? send(
              response,
              result.status,
              result.status === 204 ? undefined : result,
            )
          : reply(result);
      });

    if (
      ['/v1/articles:find-by-sku', '/v1/articles:find-by-name'].includes(path)
    )
      return scoped([articleRead], () => {
        if (method === 'HEAD') return send(response, 204);
        if (!get) return unsupported();
        if (path.endsWith('-name'))
          return reply({
            matches: records.filter(({ name }) => name === query.get('name')),
            hasMore: false,
          });
        const found = records.find(({ sku }) => sku === query.get('sku'));
        return found ? reply(scopedArticle(found)) : missing();
      });
    const history = articleHistoryPath.exec(path);
    if (get && history)
      return scoped([articleRead], () => {
        const id = history[1];
        if (!records.some((article) => article.id === id)) return missing();
        const limit = Number(query.get('limit') ?? 20);
        const before = Number(
          query.get('before_revision') ?? Number.MAX_SAFE_INTEGER,
        );
        if (
          !Number.isInteger(limit) ||
          limit < 1 ||
          limit > 50 ||
          !Number.isSafeInteger(before) ||
          before < 1
        )
          return reject(400, 'invalid_history_page');
        const rows = (activeScenario.history.get(id) ?? []).filter(
          (entry) => entry.article_revision < before,
        );
        const items = rows.slice(0, limit);
        return reply({
          items,
          next_before_revision:
            rows.length > limit ? items.at(-1).article_revision : null,
        });
      });
    const images = articleImagesPath.exec(path);
    if (get && images)
      return scoped(['master-data.article-image.read'], () => {
        const found = records.find(({ id }) => id === images[1]);
        const answer = found && articleImages(found, images);
        if (!answer) return missing();
        if (answer.json) return reply(answer.json);
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Type': 'image/png',
        });
        return response.end(answer.png);
      });
    const management = articleManagementPath.exec(path);
    if (get && management)
      return scoped([articleRead], () => {
        const found = records.find(({ id }) => id === management[1]);
        return found
          ? reply({
              article_id: found.id,
              article_revision: found.revision,
              lifecycle: found.management.lifecycle,
              standard_kind: 'regular',
              standard_references: [],
              preferred: found.management.preferred,
              new_document_use:
                found.management.lifecycle === 'active'
                  ? 'allowed'
                  : 'discouraged',
              image_count: primaryImage(found) ? 1 : 0,
              images_revision: primaryImage(found) ? 1 : 0,
              replacement_count: 0,
            })
          : missing();
      });
    const versionMatch = articleVersionPath.exec(path);
    if (versionMatch)
      return scoped(
        get ? [articleRead] : [articleRead, articleVersionWrite],
        async () => {
          const body = get ? undefined : await json(request);
          const result = activeScenario.articleVersions.handle(
            method,
            versionMatch,
            body,
            activeMode === 'conflict',
          );
          return send(response, result.status, result.json);
        },
      );
    if (get && path === '/v1/units')
      return scoped(['master-data.unit.read'], () =>
        reply(unitList(prefersGerman(request.headers['accept-language']))),
      );
    if (get && path === '/v1/articles:next-sku')
      return scoped(['master-data.article.read'], () => {
        const prefix = url.searchParams.get('prefix') ?? '';
        const digits = records
          .filter((found) => found.sku.startsWith(prefix))
          .map((found) => found.sku.slice(prefix.length))
          .filter((rest) => /^\d{1,15}$/.test(rest))
          .sort((a, b) => Number(b) - Number(a))[0];
        const next = String(Number(digits ?? 0) + 1);
        reply({ sku: prefix + next.padStart(digits?.length ?? 3, '0') });
      });
    if (method === 'POST' && path === '/v1/articles:register')
      return scoped(['master-data.article.register'], async () => {
        const body = await json(request);
        const sku = body?.sku;
        const name = body?.name?.trim();
        if (
          typeof sku !== 'string' ||
          !/^[A-Z0-9-]{1,32}$/.test(sku) ||
          !name ||
          name.length > 120
        )
          return reject(422, 'invalid_article');
        if (records.some((found) => found.sku === sku))
          return reject(409, 'sku_already_registered');
        const id = randomUUID();
        let units = null;
        if (body.units) {
          if (
            !allowed('master-data.article-unit-roles.write') ||
            (body.units.purchase &&
              !allowed('master-data.article-pack-rule.write'))
          )
            return reject(403, 'simulation_denied');
          units = initialUnits(
            { tenant_id: tenant, organization_id: organization },
            id,
            body.units,
          );
          if (units.error) return reject(units.error, 'invalid_units');
        }
        const created = {
          id,
          sku,
          name,
          revision: 1,
          management: {
            lifecycle: body.lifecycle === 'draft' ? 'draft' : 'active',
            preferred: false,
          },
        };
        records.push(created);
        if (units) activeScenario.units.set(id, units);
        return send(response, 201, scopedArticle(created), {
          Location: `/v1/articles/${id}`,
        });
      });
    const unitPart = articleUnitsPath.exec(path);
    if (get && unitPart) {
      const roles = unitPart[2] === 'unit-roles';
      return scoped(
        [
          roles
            ? 'master-data.article-unit-roles.read'
            : 'master-data.article-pack-rule.read',
        ],
        () => {
          if (!records.some(({ id }) => id === unitPart[1])) return missing();
          const saved = activeScenario.units.get(unitPart[1]);
          const value = roles ? saved?.roles : saved?.packRule;
          return value
            ? reply(value)
            : send(
                response,
                404,
                {
                  status: 404,
                  detail: roles
                    ? 'Article unit roles not found'
                    : 'Article pack rule not found',
                },
                { 'Content-Type': 'application/problem+json' },
              );
        },
      );
    }
    const salesText = salesTextPath.exec(path);
    if (salesText && (get || method === 'PUT'))
      return scoped(
        [get ? articleRead : 'master-data.article-commercial.write'],
        async () => {
          const found = records.find(({ id }) => id === salesText[1]);
          if (!found) return missing();
          if (!get) {
            const body = await json(request);
            if (body?.expected_revision !== found.revision)
              return reject(409, 'stale_revision');
            found.revision += 1;
            activeScenario.salesTexts.set(found.sku, body.text);
          }
          const text = activeScenario.salesTexts.get(found.sku);
          return reply({
            article_id: found.id,
            revision: found.revision,
            ...(text
              ? {
                  text,
                  updated_at: '2026-12-01T09:00:00Z',
                  updated_by: session.actor_id,
                }
              : {}),
          });
        },
      );
    const article = articlePath.exec(path);
    if (get && article && !article[2])
      return scoped([articleRead], () => {
        const found = records.find(({ id }) => id === article[1]);
        return found
          ? reply({
              ...scopedArticle(found),
              current_version: activeScenario.articleVersions.currentVersion(
                found.id,
              ),
            })
          : missing();
      });
    if (method === 'POST' && article?.[2] === '/set-commercial')
      return scoped(['master-data.article-commercial.write'], async () => {
        const body = await json(request);
        const found = records.find(({ id }) => id === article[1]);
        if (!found) return missing();
        const price = (value) =>
          value === undefined ||
          (value &&
            /^(?:0|[1-9]\d{0,17}(?:\.\d{0,5}[1-9])?|0\.\d{0,5}[1-9])$/.test(
              value.amount,
            ) &&
            /^[A-Z]{3}$/.test(value.currency) &&
            value.per?.value &&
            value.per?.unit);
        const supplier = body?.preferred_supplier;
        if (
          !Number.isSafeInteger(body?.expected_revision) ||
          !['machine', 'spare_part', 'bought_in_part'].includes(body.kind) ||
          !price(body.sales_price) ||
          !price(body.purchase_price) ||
          (supplier !== undefined &&
            (!Number.isInteger(supplier?.lead_time_days) ||
              supplier.lead_time_days < 0 ||
              supplier.lead_time_days > 365))
        )
          return reject(400, 'invalid_commercial_facts');
        // Quantity breaks as Master Data checks them (core#803).
        const breakProblem = (base, steps) => {
          if (!steps?.length) return null;
          if (!base) return 'Price breaks need a price from the first unit';
          if (steps.length > 10) return 'At most 10 price breaks per price';
          let previous = 1;
          for (const step of steps) {
            if (
              step?.price?.currency !== base.currency ||
              step.price.per?.unit !== base.per.unit ||
              step.from?.unit !== base.per.unit
            )
              return 'A price break uses the currency and unit of its price';
            if (!(Number(step.from.value) > previous))
              return 'Price breaks start above one unit and ascend';
            previous = Number(step.from.value);
          }
          return null;
        };
        const detail =
          breakProblem(body.sales_price, body.sales_price_breaks) ??
          breakProblem(body.purchase_price, body.purchase_price_breaks);
        if (detail)
          return send(response, 422, {
            type: 'about:blank',
            title: 'Unprocessable Entity',
            status: 422,
            detail,
          });
        if (
          activeMode === 'conflict' ||
          found.revision !== body.expected_revision
        )
          return reject(409, 'simulation_revision_conflict');
        if (
          supplier &&
          !activeScenario.partners.some(
            ({ id, roles }) =>
              id === supplier.partner_id && roles.includes('supplier'),
          )
        )
          return reject(422, 'preferred_supplier_not_a_supplier');
        const { expected_revision: _expected, ...facts } = body;
        void _expected;
        // Omitted breaks stay while their price stays; [] or null clears.
        for (const [list, price] of [
          ['sales_price_breaks', 'sales_price'],
          ['purchase_price_breaks', 'purchase_price'],
        ]) {
          if (!(list in facts) && facts[price] && found.commercial?.[list])
            facts[list] = found.commercial[list];
          if (!facts[list]?.length) delete facts[list];
        }
        found.commercial = {
          ...facts,
          updated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        };
        found.revision++;
        return reply(found);
      });
    if (method === 'POST' && article?.[2] === '/rename')
      return scoped(['master-data.article.rename'], async () => {
        const body = await json(request);
        const found = records.find(({ id }) => id === article[1]);
        if (!found) return missing();
        if (
          typeof body?.name !== 'string' ||
          !body.name.trim() ||
          body.name.length > 200 ||
          !Number.isSafeInteger(body.expectedRevision)
        )
          return reject(422, 'invalid_article_name_or_revision');
        if (
          activeMode === 'conflict' ||
          found.revision !== body.expectedRevision
        )
          return reject(409, 'simulation_revision_conflict');
        found.name = body.name.trim();
        found.revision++;
        return reply(found);
      });

    // The stock directory by article number prefix, one warehouse.
    if (get && path === '/v1/inventory/stock/ages')
      return scoped(['inventory.warehouse-stock.directory.read'], () => {
        const ago = (days) =>
          days === null
            ? null
            : new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
        const slowest = query.get('sort') === 'slowest';
        const all = (activeMode === 'empty' ? [] : directoryStock)
          .filter(({ physical }) => Number(physical) > 0)
          .map(({ sku, physical }, index) => {
            const inStock = [412, 38, 205, 96, 610, 15][index % 6];
            const issue = [260, 6, null, 41, 330, 2][index % 6];
            return {
              sku,
              on_hand: { value: String(physical), unit: 'EA' },
              in_stock_since: ago(inStock),
              days_in_stock: inStock,
              last_issue: ago(issue),
              days_without_issue: issue ?? inStock,
              issued_last_year: {
                value: issue === null || issue > 365 ? '0' : String(6 + index),
                unit: 'EA',
              },
              recorded_since: index % 6 === 4 ? null : ago(inStock),
              at_least: index % 6 === 4,
            };
          })
          .filter((row) => !query.has('sku') || row.sku === query.get('sku'))
          .filter(
            (row) =>
              (slowest ? row.days_without_issue : row.days_in_stock) >=
              Number(query.get('min_days') ?? 0),
          )
          .sort((a, b) =>
            slowest
              ? b.days_without_issue - a.days_without_issue
              : b.days_in_stock - a.days_in_stock,
          );
        return reply({ rows: all, total: all.length });
      });
    if (get && path === '/v1/inventory/stock')
      return scoped(['inventory.warehouse-stock.directory.read'], () => {
        const prefix = query.get('sku_prefix') ?? '';
        return reply({
          rows:
            activeMode === 'empty' || query.has('after')
              ? []
              : directoryStock
                  .filter(({ sku }) => sku.startsWith(prefix))
                  .map(({ sku, revision, available, physical }) => ({
                    // Pool stock of a warehouse without a layout.
                    ...poolPlace,
                    sku,
                    revision,
                    unit: 'EA',
                    physical,
                    reserved: null,
                    available,
                  })),
          next_after: null,
        });
      });
    if (method === 'POST' && path === '/v1/sales/internal-orders')
      return scoped(
        ['sales.order.draft.create', 'sales.order.confirm'],
        async () => {
          const body = await json(request);
          if (!body?.command_id || !body.title?.trim())
            return send(response, 422, { code: 'sales-line-invalid' });
          const entry =
            extraOrders.find(({ order }) => order.id === body.command_id) ??
            internalOrder(
              body,
              `SO-${String(900 + extraOrders.length).padStart(8, '0')}`,
            );
          if (!extraOrders.includes(entry)) extraOrders.push(entry);
          return send(response, 201, {
            ...contractedOrder(entry.order),
            order_number: entry.order_number,
          });
        },
      );
    // Orders by business number carry their number in the body (core#855).
    const orderByNumber =
      /^\/v1\/sales\/orders\/by-number\/(SO-\d{8,19})$/.exec(path);
    if (get && orderByNumber && activeMode !== 'empty')
      return scoped(['sales.order.read'], () => {
        const entry = [
          { order_number: orderNumber, order: salesOrder },
          ...extraOrders,
          activeScenario.services.entry,
          activeScenario.remainder.entry,
          activeScenario.serialShipping.entry,
          ...(activeScenario.assembly ? [activeScenario.assembly.entry] : []),
          activeScenario.invoices.entry,
          activeScenario.fulfilledOrder.entry,
          ...activeScenario.orderBoard.entries,
        ].find(({ order_number }) => order_number === orderByNumber[1]);
        if (!entry) return send(response, 404, { code: 'not_found' });
        return reply({
          ...contractedOrder(entry.order),
          order_number: entry.order_number,
        });
      });
    if (
      get &&
      [
        '/v1/sales/order-directory',
        '/v1/sales/order-directory/combined',
      ].includes(path)
    )
      return scoped(['sales.order.read'], () => {
        const combined = path.endsWith('/combined');
        const rows =
          activeMode === 'empty'
            ? []
            : [
                {
                  kind: 'legacy',
                  order_number: orderNumber,
                  order: contractedOrder(salesOrder),
                },
                ...[
                  ...extraOrders,
                  activeScenario.services.entry,
                  activeScenario.remainder.entry,
                  activeScenario.serialShipping.entry,
                  ...(activeScenario.assembly
                    ? [activeScenario.assembly.entry]
                    : []),
                  activeScenario.invoices.entry,
                  activeScenario.fulfilledOrder.entry,
                  ...activeScenario.orderBoard.entries,
                ].map((entry) => ({
                  kind: 'legacy',
                  ...entry,
                  order: contractedOrder(entry.order),
                })),
              ];
        const key = ({ kind, order }) =>
          combined ? `${order.id}:${kind}` : order.id;
        const after = query.get('after') ?? '';
        const limit = Number(query.get('limit') ?? 25);
        // The combined directory names late orders and lists them first
        // (core#858); the rest follow by ID.
        const today = new Date().toISOString().slice(0, 10);
        const late = ({ kind, order }) =>
          kind === 'legacy' &&
          order.status === 'confirmed' &&
          !!order.delivery_date &&
          order.delivery_date < today &&
          order.fulfillment?.status !== 'shipped';
        const ordered = combined
          ? [
              ...rows
                .filter(late)
                .sort((a, b) =>
                  a.order.delivery_date.localeCompare(b.order.delivery_date),
                ),
              ...rows
                .filter((row) => !late(row))
                .sort((a, b) => key(a).localeCompare(key(b))),
            ].map((row) => ({ ...row, late: late(row) }))
          : rows;
        const start = combined
          ? ordered.findIndex((row) => key(row) === after) + 1
          : 0;
        const matches = ordered.slice(start).filter((row) => {
          const { order, order_number, kind } = row;
          const fields = {
            order_number,
            order_id: order.id,
            customer_code: order.customer.code,
            customer_id: order.customer.id,
          };
          const lines = order.lines ?? [order.line];
          return (
            (combined || key(row) > after) &&
            Object.entries(fields).every(
              ([name, value]) => !query.has(name) || query.get(name) === value,
            ) &&
            (!query.has('sku') ||
              lines.some(({ sku }) => sku === query.get('sku'))) &&
            // Delivered and not billed yet.
            (!query.has('to_bill') ||
              order.id === activeScenario.invoices.entry.order.id)
          );
        });
        const page = matches.slice(0, limit);
        return reply({
          items: combined
            ? page
            : page.map(({ order_number, order }) => ({ order_number, order })),
          next_after: matches.length > page.length ? key(page.at(-1)) : null,
        });
      });
    const deliveryGrants = [
      'procurement.purchase-order.read',
      'inventory.reservation.read',
      'master-data.article.read',
      'master-data.partner.read',
    ];
    const orderDelivery =
      /^\/v1\/procurement\/sales-orders\/([^/]+)\/delivery-date-proposal$/.exec(
        path,
      );
    if (
      get &&
      orderDelivery &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped(deliveryGrants, () => {
        const entry = [
          { order: salesOrder },
          ...extraOrders,
          activeScenario.services.entry,
          activeScenario.remainder.entry,
          activeScenario.serialShipping.entry,
          ...(activeScenario.assembly ? [activeScenario.assembly.entry] : []),
          activeScenario.invoices.entry,
          activeScenario.fulfilledOrder.entry,
        ].find(({ order }) => order.id === orderDelivery[1]);
        if (!entry) return send(response, 404, { code: 'not_found' });
        if (entry.order.status === 'cancelled')
          return send(response, 409, { code: 'order_cancelled' });
        return reply(orderDeliveryProposal(entry.order));
      });
    if (
      method === 'POST' &&
      path === '/v1/procurement/delivery-date-proposal' &&
      grant.tenant_id === tenant
    )
      return scoped(deliveryGrants, async () => {
        const body = await json(request);
        const lines = Array.isArray(body?.lines) ? body.lines : [];
        if (!lines.length || lines.length > 50)
          return send(response, 400, { code: 'invalid_lines' });
        return reply(
          deliveryProposal(
            lines.map((item) => ({
              sku: item.sku,
              product_revision: item.product_revision,
              quantity: item.quantity?.value,
            })),
          ),
        );
      });
    if (
      get &&
      path === activeScenario.invoices.shipmentsPath &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped(['inventory.reservation.read'], () =>
        send(response, 200, activeScenario.invoices.shipments()),
      );
    if (
      get &&
      path === activeScenario.remainder.shipmentsPath &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped(['inventory.reservation.read'], () =>
        send(response, 200, activeScenario.remainder.shipments()),
      );
    const unitAccess = deliveredUnitPermission(method, path);
    if (unitAccess && activeMode !== 'empty' && grant.tenant_id === tenant)
      return scoped(
        get ? [unitAccess] : ['inventory.instance.read', unitAccess],
        async () => {
          const body = get ? undefined : await json(request);
          const result = activeScenario.deliveredUnits(
            path,
            query,
            method,
            body,
          );
          return send(response, result.status, result.json);
        },
      );
    const fulfilledAccess = fulfilledOrderPermission(method, path);
    if (fulfilledAccess && activeMode !== 'empty' && grant.tenant_id === tenant)
      return scoped([fulfilledAccess], () => {
        const result = activeScenario.fulfilledOrder.handle(method, path);
        if (result.pdf) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${result.name}.pdf"`,
          });
          return response.end(result.pdf);
        }
        return send(response, result.status, result.json);
      });
    const serialShipping = serialShippingPermission(method, path);
    if (serialShipping && activeMode !== 'empty' && grant.tenant_id === tenant)
      return scoped([serialShipping], async () => {
        const body = get ? undefined : await json(request);
        const result = activeScenario.serialShipping.handle(method, path, body);
        if (result.pdf) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${result.name}.pdf"`,
          });
          return response.end(result.pdf);
        }
        return send(response, result.status, result.json);
      });
    if (get && path === materialNeedsPath)
      return scoped(materialNeedsPermissions, () => {
        const wanted = {
          sku: query.get('sku'),
          revision: query.get('product_revision'),
        };
        const structure = simulateBom(
          '/v1/manufacturing/explosions',
          new URLSearchParams(wanted),
          'GET',
          activeMode,
        );
        if (!structure.tree) return reject(404, 'not_found');
        const available = activeScenario.stockRuns
          ? activeScenario.stockRuns.available
          : (sku) =>
              directoryStock
                .filter((row) => row.sku === sku)
                .reduce((sum, row) => sum + Number(row.available), 0);
        return reply(
          materialNeeds(
            structure.root,
            structure.tree,
            Number(query.get('quantity') ?? 1),
            available,
          ),
        );
      });
    const purchasingAccess = orderPurchasingPermission(method, path);
    // An empty company has nothing to reorder; Today shows that as zero.
    if (
      purchasingAccess &&
      get &&
      path === '/v1/procurement/reorder-proposal' &&
      (activeMode === 'empty' || grant.tenant_id !== tenant)
    )
      return scoped(purchasingAccess, () =>
        reply({
          complete: true,
          articles: [],
          purchase_orders: [],
          unresolved: [],
        }),
      );
    if (
      purchasingAccess &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped(purchasingAccess, async () => {
        const body = get ? undefined : await json(request);
        if (body?.amendments && !allowed('procurement.purchase-order.issue'))
          return reject(403, 'simulation_denied');
        const result = activeScenario.orderPurchasing(
          method,
          path,
          query,
          body,
        );
        if (result.pdf) {
          response.writeHead(200, {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${result.name}.pdf"`,
          });
          return response.end(result.pdf);
        }
        return send(response, result.status, result.json);
      });
    if (
      isServiceDone(method, path) &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped([serviceDonePermission], () => {
        const result = activeScenario.services.done(path);
        return send(response, result.status, result.json);
      });
    // A proposed delivery date taken over (core#714), or the details of an
    // order corrected.
    const orderChange = /^\/v1\/sales\/orders\/([^/]+)\/(change|details)$/.exec(
      path,
    );
    if (
      method === 'POST' &&
      orderChange &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped(['sales.order.change'], async () => {
        const body = await json(request);
        const entry = [
          ...extraOrders,
          activeScenario.services.entry,
          activeScenario.remainder.entry,
          activeScenario.serialShipping.entry,
          ...(activeScenario.assembly ? [activeScenario.assembly.entry] : []),
          activeScenario.invoices.entry,
          activeScenario.fulfilledOrder.entry,
        ].find(({ order }) => order.id === orderChange[1]);
        if (!entry) return send(response, 404, { code: 'not_found' });
        const { order } = entry;
        if (orderChange[2] === 'details') {
          const result = amendOrder(order, body);
          return send(response, result.status, result.json);
        }
        if (body?.lines || typeof body?.delivery_date !== 'string')
          return send(response, 422, { code: 'unsupported_in_simulation' });
        if (body.expected_revision !== order.revision)
          return send(response, 409, { code: 'stale_revision' });
        order.delivery_date = body.delivery_date;
        order.revision += 1;
        return reply(order);
      });
    if (
      isRemainderCancellation(method, path) &&
      activeMode !== 'empty' &&
      grant.tenant_id === tenant
    )
      return scoped(['sales.order.cancel'], async () => {
        const result = activeScenario.remainder.cancel(
          path,
          await json(request),
        );
        return send(response, result.status, result.json);
      });
    const orderPdf = /^\/v1\/sales\/orders\/([^/]+)\/pdf$/.exec(path);
    if (get && orderPdf && activeMode !== 'empty' && grant.tenant_id === tenant)
      return scoped(['sales.order.read'], () => {
        const entry = [
          ...extraOrders,
          activeScenario.invoices.entry,
          activeScenario.fulfilledOrder.entry,
        ].find(({ order }) => order.id === orderPdf[1]);
        if (!entry) return send(response, 404, { code: 'not_found' });
        const { order, order_number: number } = entry;
        const pdf = syntheticPdf([
          `Order confirmation ${number} r${order.revision} (synthetic)`,
          `${order.customer.code} - ${order.customer.name}`,
          ...(order.status === 'cancelled' ? ['CANCELLED'] : []),
          ...(order.delivery_date
            ? [`Requested delivery ${order.delivery_date}`]
            : []),
          '',
          ...order.lines.map(
            (line) =>
              `${line.sku}/${line.product_revision}  ${line.quantity.value} EA x EUR ${line.unit_price.amount} = EUR ${line.net.amount}`,
          ),
          '',
          `Total EUR ${order.total.amount}`,
        ]);
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Nabs-Simulation': 'novamotion',
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${number}-r${order.revision}.pdf"`,
        });
        return response.end(pdf);
      });
    if (get && path === '/v1/partners')
      return scoped([partnerRead], () => {
        const items = query.has('after')
          ? []
          : references(query.get('query') ?? '', query.get('role')).map(
              scopedPartner,
            );
        if (query.get('sort') === 'name')
          items.sort(
            (a, b) =>
              a.name.localeCompare(b.name) || a.code.localeCompare(b.code),
          );
        return reply({ items, next_after: null });
      });
    if (method === 'POST' && path === '/v1/partners:search')
      return scoped([partnerRead], async () => {
        const body = await json(request);
        if (
          typeof body?.query !== 'string' ||
          !body.query.trim() ||
          !['customer', 'supplier'].includes(body.role)
        )
          return reject(400, 'invalid_partner_search');
        return reply({
          matches: references(body.query.trim(), body.role),
          truncated: false,
        });
      });
    const partner = activeScenario.partners.find(
      ({ id }) => path === `/v1/partners/${id}`,
    );
    if (get && partner)
      return scoped([partnerRead], () =>
        activeMode === 'empty'
          ? missing()
          : reply({ ...scopedPartner(partner), schema_version: 1 }),
      );
    const partnerCommand = activeScenario.partners
      .map((record) => ({
        record,
        command: ['set-addresses', 'assign-role', 'update-details'].find(
          (name) => path === `/v1/partners/${record.id}/${name}`,
        ),
      }))
      .find(({ command }) => command);
    if (method === 'POST' && partnerCommand) {
      const { record, command } = partnerCommand;
      const permission =
        {
          'set-addresses': 'master-data.partner.addresses.write',
          'update-details': 'master-data.partner.details.write',
        }[command] ?? 'master-data.partner.roles.assign';
      return scoped([permission], async () => {
        if (activeMode === 'empty') return missing();
        const body = await json(request);
        if (!Number.isSafeInteger(body?.expected_revision))
          return reject(400, 'invalid_partner_command');
        if (command === 'update-details') {
          const details = body.profile_details;
          if (typeof body.name !== 'string' || !body.name.trim())
            return reject(400, 'invalid_partner_name');
          if (body.expected_revision !== record.revision)
            return reject(409, 'stale_partner_revision');
          record.name = body.name;
          if (details) {
            const { contact: _, ...kept } = record.profile ?? {};
            // Left out the VAT ID and the cash discount stay; null ends them.
            record.profile = Object.fromEntries(
              Object.entries({
                ...kept,
                currency: 'EUR',
                language: 'de',
                payment_days: 30,
                ...details,
              }).filter(([, value]) => value !== null),
            );
          }
        } else if (command === 'set-addresses') {
          const billing = partnerAddress(body.addresses?.billing);
          const delivery = partnerAddress(body.addresses?.delivery);
          if (!billing || !delivery)
            return reject(400, 'invalid_partner_addresses');
          if (body.expected_revision !== record.revision)
            return reject(409, 'stale_partner_revision');
          record.addresses = { billing, delivery };
          if (record.profile)
            record.profile = {
              ...record.profile,
              address: billing,
              delivery_address: delivery,
            };
        } else {
          if (!['customer', 'supplier'].includes(body.role))
            return reject(400, 'invalid_partner_role');
          if (
            body.expected_revision !== record.revision ||
            record.roles.includes(body.role)
          )
            return reject(409, 'stale_partner_revision');
          record.roles = ['customer', 'supplier'].filter(
            (role) => role === body.role || record.roles.includes(role),
          );
        }
        record.revision += 1;
        return send(response, 204);
      });
    }
    if (get && path === reservationPath)
      return scoped(['inventory.reservation.read'], () =>
        activeMode === 'empty'
          ? missing()
          : reply({
              order_id: salesOrder.id,
              line_id: salesOrder.line.id,
              warehouse_id: warehouse,
              sku: salesOrder.line.sku,
              product_revision: salesOrder.line.product_revision,
              unit: 'EA',
              // Without `ordered` and `shipped`, as an Inventory before
              // inventory-v1 1.21: the panel falls back to Sales' figures.
              requested: '10',
              reserved: '6',
              outstanding: '4',
              source_event_id: '00000000-0000-4000-8000-000000000031',
            }),
      );
    if (get && path === `${notificationPath}/settings`)
      return scoped([], () => {
        const answer = activeScenario.tasks.settings('GET');
        return send(response, answer.status, answer.json);
      });
    if (method === 'PUT' && path === `${notificationPath}/settings`)
      return scoped([], async () => {
        const answer = activeScenario.tasks.settings(
          'PUT',
          await json(request),
        );
        return send(response, answer.status, answer.json);
      });
    if (get && [notificationPath, `${notificationPath}/count`].includes(path)) {
      // Every member reads the inbox Registry derives about records.
      return scoped([], () => {
        const entries = activeScenario.tasks
          .notifications(sources())
          .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
        return reply(
          path === notificationPath
            ? { items: entries, nextCursor: null }
            : {
                total: entries.length,
                unread: entries.filter(({ state }) => state === 'unread')
                  .length,
                truncated: false,
              },
        );
      });
    }
    const marked = new RegExp(`^${notificationPath}/(${uuid})/state$`).exec(
      path,
    );
    if (method === 'PUT' && marked)
      return scoped([], async () => {
        if (activeMode === 'empty') return missing();
        const body = await json(request);
        if (!['read', 'acknowledged'].includes(body?.state))
          return reject(422, 'invalid_notification_state');
        return activeScenario.tasks.mark(marked[1], body.state, sources())
          ? send(response, 204)
          : missing();
      });
    if (get && path === modelStatusPath)
      return scoped([modelAdmin], () =>
        reply(effectiveModelStatus(activeScenario.modelPolicy)),
      );
    if (get && path === `${modelStatusPath}/policy`)
      return scoped([modelAdmin], () => reply(activeScenario.modelPolicy));
    if (method === 'PUT' && path === `${modelStatusPath}/policy`)
      return scoped([modelAdmin, modelPolicyWriter], async () => {
        const body = await json(request);
        const result = replaceModelPolicy(
          activeScenario.modelPolicy,
          body,
          activeMode,
        );
        if (!result.policy) return send(response, result.status);
        activeScenario.modelPolicy = result.policy;
        return reply(result.policy);
      });
    const probe =
      /^\/v1\/admin\/workspace-models\/(assistant|reasoning)\/connection-test$/.exec(
        path,
      );
    if (method === 'POST' && probe)
      return scoped([modelAdmin], () =>
        activeScenario.modelPolicy.active[probe[1]]
          ? reply({ observation: 'responded' })
          : send(response, 409),
      );
    const pending = activeScenario.pendingProposal;
    if (pending && pending.grant === grant) {
      const { proposal } = pending;
      if (
        method === 'DELETE' &&
        path === `/v1/workspace/proposals/${proposal.id}`
      ) {
        delete activeScenario.pendingProposal;
        return send(response, 204);
      }
      if (
        method === 'POST' &&
        path === proposal.confirm &&
        pending.confirmFromMail
      )
        return scoped([proposal.permission], () => {
          delete activeScenario.pendingProposal;
          const result = pending.confirmFromMail(
            activeScenario,
            activeScenario.partners
              .filter(({ roles }) => roles.includes('customer'))
              .map(({ id }) => id),
          );
          return reply({
            proposal: { ...proposal, status: 'confirmed' },
            replayed: false,
            result,
          });
        });
      if (
        method === 'POST' &&
        path === proposal.confirm &&
        proposal.command === 'supplier_confirmation'
      )
        return scoped(
          [proposal.permission, 'procurement.purchase-order.issue'],
          () => {
            delete activeScenario.pendingProposal;
            const { path, body } = proposal.request;
            const result = activeScenario.orderPurchasing(
              'POST',
              path,
              query,
              body,
            );
            if (result.status !== 200)
              return send(response, result.status, result.json);
            return reply({
              proposal: { ...proposal, status: 'confirmed' },
              replayed: false,
              result: {
                service: 'procurement',
                status: 200,
                body: result.json,
              },
            });
          },
        );
      if (method === 'POST' && path === proposal.confirm)
        return scoped([usersManagePermission], () => {
          delete activeScenario.pendingProposal;
          return simulateAccess(
            {
              ...proposal.request,
              json: () => proposal.request.body,
              respond: (status, body) =>
                send(
                  response,
                  status,
                  status !== 201
                    ? body
                    : {
                        proposal: { ...proposal, status: 'confirmed' },
                        result: { service: 'registry', status, body },
                        replayed: false,
                      },
                ),
            },
            activeScenario.administration.access,
          );
        });
    }
    if (method === 'POST' && path === '/v1/workspace/goals')
      return scoped([], async () => {
        const body = await json(request);
        // A stored file or a mailed request: a proposal without a model.
        if (
          body?.mode === 'assistant_v1' &&
          (typeof body.document_id === 'string' ||
            typeof body.request_id === 'string')
        ) {
          const prepared = prepareFromSource(body);
          activeScenario.pendingProposal = {
            grant,
            proposal: prepared.proposal,
            confirmFromMail: () => prepared.result,
          };
          return reply({
            kind: 'assistant_answer',
            source: 'deterministic',
            grounding: 'verified',
            answer: prepared.summary,
            proposal: prepared.proposal,
            sources: [],
            steps: [
              {
                step: 1,
                tool: body.document_id ? 'document_text' : 'assistant_request',
                arguments: {},
                evidence: body.document_id
                  ? `/v1/documents/${body.document_id}/text`
                  : `/v1/documents/assistant/requests/${body.request_id}`,
                outcome: 'found',
                data_truncated: false,
              },
            ],
          });
        }
        if (
          body?.mode !== 'assistant_v1' ||
          body.allow_model !== true ||
          typeof body.text !== 'string'
        )
          return reject(422, 'invalid_assistant_request');
        const text = body.text.trim();
        const tagging = prepareTagging(
          text,
          activeScenario.catalog ?? [],
          activeScenario.tags.vocabulary,
        );
        if (tagging && allowed('master-data.tag.assign')) {
          activeScenario.pendingProposal = {
            grant,
            proposal: tagging.proposal,
            confirmFromMail: (state) => {
              const answer = handleTags(state.tags, {
                method: 'POST',
                path: tagging.request.path,
                body: tagging.request.body,
                allowed: () => true,
              });
              return {
                service: 'master-data',
                status: answer.status,
                body: answer.json,
              };
            },
          };
          return reply({
            kind: 'assistant_answer',
            source: 'deterministic',
            grounding: 'verified',
            answer: tagging.summary,
            proposal: tagging.proposal,
            sources: [],
            steps: [
              {
                step: 1,
                tool: 'record_tagging',
                arguments: {},
                evidence: '/v1/articles:search',
                outcome: 'found',
                data_truncated: false,
              },
            ],
          });
        }
        const todayGerman =
          /^was (?:steht heute an|ist heute wichtig|(?:braucht|erfordert) heute meine aufmerksamkeit)\??$/i.test(
            text,
          );
        if (todayGerman || /^what needs my attention today\??$/i.test(text))
          return scoped(['procurement.purchase-order.read'], () => {
            const { overdue, unconfirmed } = attention();
            const result = {
              kind: 'attention_today',
              columns: [
                {
                  key: 'overdue_purchase_orders',
                  label: todayGerman
                    ? 'Überfällige Bestellungen'
                    : 'Overdue purchase orders',
                  type: 'number',
                },
                {
                  key: 'unconfirmed_purchase_orders',
                  label: todayGerman
                    ? 'Ohne Lieferantenbestätigung'
                    : 'Awaiting supplier confirmation',
                  type: 'number',
                },
              ],
              rows: [
                {
                  overdue_purchase_orders: overdue,
                  unconfirmed_purchase_orders: unconfirmed,
                },
              ],
              total: 1,
              query: { tool: 'attention_today', arguments: {} },
            };
            return reply({
              kind: 'assistant_answer',
              source: 'deterministic',
              grounding: 'verified',
              answer: todayGerman
                ? `Offene Bestellungen heute: ${overdue} überfällig, ${unconfirmed} ohne Lieferantenbestätigung.`
                : `Open purchase orders today: ${overdue} overdue, ${unconfirmed} awaiting supplier confirmation.`,
              steps: [
                {
                  step: 1,
                  tool: 'attention_today',
                  arguments: {},
                  evidence: '/v1/workspace/attention-today',
                  outcome: 'found',
                  data_truncated: false,
                  data: result,
                },
              ],
              result,
            });
          });
        // "Can we deliver order 12 on Friday?" from Procurement's proposal,
        // without a model (core: late supplier part).
        const onDay =
          /^(?:(können wir auftrag) (?:SO-0*)?12 am freitag liefern|can we deliver order (?:SO-0*)?12 on friday)\??$/i.exec(
            text,
          );
        const late = activeScenario.assembly?.lateDates;
        if (onDay && late && grant.tenant_id === tenant)
          return scoped(
            [
              'sales.order.read',
              'procurement.purchase-order.read',
              'inventory.reservation.read',
            ],
            () => {
              const german = !!onDay[1];
              const now = new Date();
              now.setUTCDate(
                now.getUTCDate() + ((5 - now.getUTCDay() + 7) % 7),
              );
              const friday = now.toISOString().slice(0, 10);
              const order = activeScenario.assembly.entry.order;
              const number = 'SO-00000012';
              const yes = late.ready <= friday;
              // German dates, as the assistant writes them (core: 31.12.2026, "Fr., 31.12.").
              const de = (iso) => iso.split('-').reverse().join('.');
              const deDay = (iso) =>
                `${['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'][new Date(`${iso}T00:00:00Z`).getUTCDay()]}, ${de(iso).slice(0, 6)}`;
              const sentences = german
                ? [
                    yes
                      ? `Ja. Auftrag ${number} kann am ${deDay(friday)} geliefert werden: alles ist bis ${de(late.ready)} da.`
                      : `Nein. Auftrag ${number} kann frühestens am ${de(late.ready)} geliefert werden, nach ${deDay(friday)}`,
                    `NM-FILLER: 2 montiert in AO-00000001 bis ${de(late.ready)}: NM-MOTOR-24 auf ${late.purchase.number} bestätigt für ${de(late.confirmed)}, plus ${late.lead} Tage Montage.`,
                    `Vereinbart ist der ${de(order.delivery_date)}.`,
                    ...(yes
                      ? []
                      : [
                          `Nächster Schritt: dem Kunden den ${de(late.ready)} vorschlagen („Liefertermin für Auftrag ${number} vorschlagen“) oder den Lieferanten um frühere Lieferung bitten. Die Frage hat nichts geändert.`,
                        ]),
                  ]
                : [
                    yes
                      ? `Yes. Order ${number} can be delivered on Friday ${friday}: everything is there by ${late.ready}.`
                      : `No. Order ${number} can be delivered on ${late.ready} at the earliest, after Friday ${friday}.`,
                    `NM-FILLER: 2 assembled in AO-00000001 by ${late.ready}: NM-MOTOR-24 confirmed on ${late.purchase.number} for ${late.confirmed}, plus ${late.lead} days of assembly.`,
                    `The agreed delivery date is ${order.delivery_date}.`,
                    ...(yes
                      ? []
                      : [
                          `Next: propose ${late.ready} to the customer ("Propose a delivery date for order ${number}") or ask the supplier to deliver earlier. Asking changed nothing.`,
                        ]),
                  ];
              const proposal = `/v1/procurement/sales-orders/${order.id}/delivery-date-proposal`;
              return reply({
                kind: 'assistant_answer',
                source: 'deterministic',
                grounding: 'verified',
                answer: sentences.join(' '),
                sources: [
                  {
                    service: 'procurement',
                    resource: 'delivery_date_proposal',
                    id: order.id,
                    label: number,
                    api: proposal,
                    ui: `/sales/orders/${order.id}`,
                  },
                  {
                    service: 'procurement',
                    resource: 'purchase_order',
                    id: late.purchase.id,
                    label: late.purchase.number,
                    api: `/v1/procurement/order-purchase-orders/${late.purchase.id}`,
                    ui: `/sales/orders/${order.id}`,
                  },
                  {
                    service: 'manufacturing',
                    resource: 'assembly_order',
                    id: lateAssemblyId,
                    label: 'AO-00000001',
                    api: `/v1/manufacturing/assembly-orders/${lateAssemblyId}`,
                  },
                ],
                steps: [
                  {
                    step: 1,
                    tool: 'order_delivery_date',
                    arguments: { number },
                    evidence: proposal,
                    outcome: 'found',
                    data: null,
                    data_truncated: false,
                  },
                ],
              });
            },
          );
        if (
          activeMode === 'order-purchasing' &&
          grant.tenant_id === tenant &&
          /^(?:check supplier confirmation for|prüfe die auftragsbestätigung für) PO-00000802[.?]?$/i.test(
            text,
          )
        ) {
          const permission = 'procurement.purchase-order.confirmation.write';
          return scoped(
            [
              'documents.mail.read',
              'procurement.purchase-order.read',
              permission,
              'procurement.purchase-order.issue',
            ],
            () => {
              const path =
                '/v1/procurement/order-purchase-orders/00000000-0000-4000-8000-000000000802';
              const order = activeScenario.orderPurchasing(
                'GET',
                path,
                query,
              ).json;
              const [line] = order.lines;
              const id = randomUUID();
              const delivery_date = new Date(
                Date.parse(order.expected_date) + 3 * 864e5,
              )
                .toISOString()
                .slice(0, 10);
              const confirmed = {
                delivery_date,
                quantity: { value: '12', unit: 'EA' },
                unit_price: { ...line.unit_price, amount: '95' },
              };
              const summary = /^prüfe/i.test(text)
                ? 'Liefertermine übernehmen. Die abweichende Menge und der Preis werden in der Bestellung geändert.'
                : 'Record the supplier’s delivery dates. The quantity and price differ and will change on the order.';
              const proposal = {
                id,
                summary,
                status: 'pending',
                command: 'supplier_confirmation',
                permission,
                confirm: `/v1/workspace/proposals/${id}/confirmation`,
                expires_at: new Date(Date.now() + 900_000).toISOString(),
                details: {
                  supplier: order.supplier,
                  purchase_order: {
                    purchase_order_number: order.purchase_order_number,
                  },
                  lines: [
                    {
                      line_id: line.line_id,
                      supplier_article_number: line.supplier_article_number,
                      ordered: {
                        delivery_date: order.expected_date,
                        quantity: line.quantity,
                        unit_price: line.unit_price,
                      },
                      confirmed,
                    },
                  ],
                },
                request: {
                  service: 'procurement',
                  method: 'POST',
                  path: `${path}/supplier-confirmation`,
                  body: {
                    command_id: randomUUID(),
                    expected_revision: order.revision,
                    delivery_date,
                    lines: [{ line_id: line.line_id, delivery_date }],
                    amendments: [
                      {
                        line_id: line.line_id,
                        quantity: confirmed.quantity,
                        unit_price: confirmed.unit_price,
                      },
                    ],
                  },
                },
              };
              activeScenario.pendingProposal = { grant, proposal };
              return reply({
                kind: 'assistant_answer',
                source: 'deterministic',
                grounding: 'verified',
                answer: summary,
                proposal,
                sources: [],
                steps: [
                  {
                    tool: 'read_confirmation',
                    outcome: 'found',
                    evidence: '/v1/documents/mail',
                    data_truncated: false,
                  },
                ],
              });
            },
          );
        }
        // "Prepare" on a received mail (core#827).
        const fromMail = prepareQuestion(text);
        if (fromMail && grant.tenant_id === tenant)
          return scoped(['documents.mail.read'], () => {
            const read = activeScenario.mail(
              'GET',
              `/v1/documents/mail/${fromMail.id}`,
              new URLSearchParams(),
            );
            const prepared = prepareFromMail(
              read?.status === 200 ? read.json : null,
              fromMail.german,
            );
            const { proposal, body: answer } = prepareAnswer(prepared, allowed);
            if (proposal)
              activeScenario.pendingProposal = {
                grant,
                proposal,
                confirmFromMail: prepared.confirm,
              };
            return reply(answer);
          });
        const add =
          /^add ([a-z]+) ([a-z]+) \(([\w.-]+@example\.test)\) as (?:a )?buyer[.?]?$/i.exec(
            body.text,
          );
        if (add)
          return scoped([usersManagePermission], () => {
            const [, first_name, last_name, email] = add;
            const id = randomUUID();
            const summary = `Add ${first_name} ${last_name} (${email}) with these roles: Purchasing.`;
            const proposal = {
              id,
              summary,
              command: 'add_user',
              status: 'pending',
              details: { roles: ['purchasing'] },
              permission: usersManagePermission,
              expires_at: new Date(Date.now() + 900_000).toISOString(),
              confirm: `/v1/workspace/proposals/${id}/confirmation`,
              request: {
                service: 'registry',
                method: 'POST',
                path: '/v1/admin/users',
                body: { first_name, last_name, email, roles: ['purchasing'] },
              },
            };
            activeScenario.pendingProposal = { grant, proposal };
            return reply({
              kind: 'assistant_answer',
              source: 'deterministic',
              grounding: 'verified',
              answer: summary,
              proposal,
              sources: [],
              steps: [
                {
                  tool: 'read_roles',
                  outcome: 'found',
                  evidence: '/v1/admin/roles',
                  data_truncated: false,
                },
              ],
            });
          });
        // The BOM workbench asks the model to explain the check's findings.
        const findings =
          /(?:befunde der stückliste|findings of the bill of materials) ([\w-]+\/[\w-]+)/i.exec(
            text,
          );
        if (findings)
          return scoped(['manufacturing.plan.read'], () => {
            const german = /befunde/i.test(text);
            return reply({
              kind: 'assistant_answer',
              source: 'model',
              grounding: 'verified',
              answer: german
                ? `Zuerst das Steuerkabel: ${findings[1]} hat keins, die Referenz braucht zwei pro Station – ohne Kabel lässt sich die Station nicht anschließen. Dann die Aderendhülsen: 72 statt 32 sieht nach einer Verwechslung von Stück und Packung aus. Der IO-Link-Sensor ist 61 % teurer; wenn die Diagnose nicht gebraucht wird, reicht der bisherige Sensor und die Materialkosten liegen wieder bei der Referenz.`
                : `Start with the control cable: ${findings[1]} has none, the reference needs two per station – without it the station cannot be connected. Then the ferrules: 72 instead of 32 looks like pieces and packs mixed up. The IO-Link sensor costs 61 % more; if the diagnostics are not needed, the previous sensor will do and material cost is back at the reference.`,
              sources: [],
              steps: [
                {
                  step: 1,
                  tool: 'bom_plausibility',
                  arguments: { sku: findings[1].split('/')[0] },
                  evidence: '/v1/manufacturing/boms',
                  outcome: 'found',
                  data: null,
                  data_truncated: false,
                },
              ],
            });
          });
        // An empty plain search answers with a sentence (core#819).
        const plain = /^([\p{L}\p{N}-]{2,40})\??$/u.exec(text)?.[1];
        if (plain && !search(plain).length)
          return scoped([articleRead], () => {
            const german = prefersGerman(request.headers['accept-language']);
            return reply({
              kind: 'assistant_answer',
              source: 'deterministic',
              grounding: 'verified',
              answer: german
                ? `Keine Artikel zu „${plain}“ gefunden. Gesucht wurde in Artikelnummern und Bezeichnungen. Versuche einen kürzeren oder anderen Begriff, die Einzahl, die Artikelnummer oder die Bezeichnung in der Sprache der Stammdaten.`
                : `No articles found for “${plain}”. Article numbers and names were searched. Try a shorter or different term, the singular, the article number, or the name in the language of the master data.`,
              steps: [
                {
                  step: 1,
                  tool: 'article_search',
                  arguments: { query: plain },
                  evidence: '/v1/articles:search',
                  outcome: 'no_match',
                  data: null,
                  data_truncated: false,
                },
              ],
            });
          });
        // Open quotations are answered exactly, with the newest five named.
        const openGerman = /^gibt es offene angebote\??$/i.test(text);
        if (openGerman || /^are there open quotations\??$/i.test(text))
          return scoped(['sales.quotation.read'], () => {
            const total = 37;
            const customers = [
              'Novamotion GmbH',
              'Helix Antriebe AG',
              'Kessler Maschinenbau',
              'Brandt Fördertechnik',
            ];
            const rows = Array.from({ length: total }, (_, index) => {
              const number = total - index;
              return {
                quotation_number: `SQ-${String(number).padStart(8, '0')}`,
                customer: customers[index % customers.length],
                total: {
                  amount: (1250 + number * 137.5).toFixed(2),
                  currency: 'EUR',
                },
                valid_until: `2027-01-${String(8 + (index % 20)).padStart(2, '0')}`,
                quotation_id: `00000000-0000-4000-8000-0000000005${String(number).padStart(2, '0')}`,
              };
            });
            const result = {
              kind: 'quotation',
              columns: [
                { key: 'quotation_number', label: 'Quotation', type: 'text' },
                { key: 'customer', label: 'Customer', type: 'text' },
                { key: 'total', label: 'Net total', type: 'money' },
                { key: 'valid_until', label: 'Valid until', type: 'text' },
              ],
              rows,
              total,
              query: {
                service: 'sales',
                tool: 'open_quotations',
                arguments: {},
              },
            };
            const newest = rows
              .slice(0, 5)
              .map(
                (row) =>
                  `${row.quotation_number} (${row.customer}, ${row.total.amount} EUR, ${openGerman ? 'gültig bis' : 'valid until'} ${row.valid_until})`,
              )
              .join('; ');
            return reply({
              kind: 'assistant_answer',
              source: 'deterministic',
              grounding: 'verified',
              answer: openGerman
                ? `Offene Verkaufsangebote: ${total}. Neueste: ${newest}; und ${total - 5} weitere.`
                : `Open sales quotations: ${total}. Newest: ${newest}; and ${total - 5} more.`,
              steps: [
                {
                  step: 1,
                  tool: 'open_quotations',
                  arguments: {},
                  evidence: 'sales open_quotations',
                  outcome: 'found',
                  data_truncated: false,
                  data: result,
                },
              ],
              result,
            });
          });
        if (!allowed(articleRead)) return reject(403, 'simulation_denied');
        const role = body.effort === 'deep' ? 'reasoning' : 'assistant';
        if (
          grant.tenant_id !== tenant ||
          !activeScenario.modelPolicy.active[role]
        )
          return reply({ kind: 'clarification', reason: 'model_disabled' });
        const germanMotor =
          /^welche teile haben motor in ihrer bezeichnung\??$/i.test(text);
        const germanStock = /^wie viel (?:motor-?)?bestand haben wir\??$/i.test(
          text,
        );
        const german =
          germanMotor ||
          germanStock ||
          prefersGerman(request.headers['accept-language']);
        const motorQuestion =
          germanMotor ||
          /^which parts have motor in their description\??$/i.test(text);
        const stockQuestion =
          germanStock ||
          /^how much (?:motor )?stock do we have\??$/i.test(text);
        if (!motorQuestion && !stockQuestion)
          return reply({
            kind: 'clarification',
            reason: 'unsupported',
            examples: german
              ? [
                  'Welche Teile haben Motor in ihrer Bezeichnung?',
                  'Wie viel Motorbestand haben wir?',
                ]
              : [
                  'Which parts have motor in their description?',
                  'How much motor stock do we have?',
                ],
          });
        const matches = search('motor');
        const answer = articleAnswer('motor', matches);
        if (stockQuestion) {
          answer.answer = german
            ? `Wir haben ${stock.length} Motorvarianten auf Lager. Bei NM-MOTOR-24 ist die verfügbare Menge am geringsten.`
            : `${stock.length} motor articles have stock; NM-MOTOR-24 has the fewest available.`;
          answer.result = {
            kind: 'article_stock',
            columns: [
              {
                key: 'sku',
                label: german ? 'Artikelnummer' : 'Article number',
                type: 'id',
              },
              {
                key: 'name',
                label: german ? 'Bezeichnung' : 'Name',
                type: 'text',
              },
              {
                key: 'available',
                label: german ? 'Verfügbar' : 'Available',
                type: 'quantity',
              },
              {
                key: 'physical',
                label: german ? 'Lagerbestand' : 'On hand',
                type: 'quantity',
              },
            ],
            rows: stock.map(({ sku, available, physical }) => ({
              sku,
              name: records.find((item) => item.sku === sku)?.name,
              available: { value: available, unit: 'EA' },
              physical: { value: physical, unit: 'EA' },
            })),
            total: stock.length,
            query: { tool: 'article_stock', arguments: { query: 'motor' } },
          };
        } else if (german) {
          answer.answer = matches.length
            ? `Diese Artikel haben „Motor“ in der Bezeichnung: ${matches.map(({ sku, name }) => `${sku} (${name})`).join(', ')}.`
            : 'Im ausgewählten Bereich gibt es keine passenden Artikel.';
        }
        // Registry streams its steps when asked (core#735).
        if (!request.headers.accept?.includes('text/event-stream'))
          return reply(answer);
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Type': 'text/event-stream',
        });
        const event = (name, value) =>
          response.write(`event: ${name}\ndata: ${JSON.stringify(value)}\n\n`);
        const steps = [
          ['1', 'search_articles', matches.length],
          ...(stockQuestion ? [['2', 'read_stock', stock.length]] : []),
        ];
        for (const [id, kind, count] of steps) {
          event('step', { id, kind, state: 'running' });
          await delay(900);
          event('step', { id, kind, count, state: 'done' });
        }
        event('result', answer);
        return response.end();
      });
    const shelfAccess = shelvesPermission(method, path);
    if (shelfAccess && activeMode !== 'empty')
      return scoped([shelfAccess], () => reply(readShelves(path)));
    return unsupported();
  };
}
