import { modelAdmin, modelPolicyWriter, searchAdmin } from './model-policy.mjs';

export const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
export const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const service = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
export const warehouse = '90909090-9090-4090-8090-909090909090';
export const person = 'Alexandra Marie Fischer–von Hohenberg';
export const company =
  'NovaMotion International Drive Systems & Industrial Automation GmbH';
const permissions = [
  'master-data.article.read',
  'master-data.article.register',
  'master-data.unit.read',
  'master-data.article-unit-roles.read',
  'master-data.article-unit-roles.write',
  'master-data.article-pack-rule.read',
  'master-data.article-pack-rule.write',
  'master-data.article.rename',
  'master-data.article-commercial.write',
  'master-data.purchase-price.read',
  'master-data.article-image.read',
  'master-data.classification.read',
  'master-data.classification.assign',
  'documents.document.read',
  'documents.version.read',
  'documents.upload',
  'documents.directory.read',
  'documents.metadata.write',
  'documents.link.write',
  'documents.audit.read',
  'master-data.partner.read',
  'master-data.partner.addresses.write',
  'master-data.partner.details.write',
  'master-data.partner.roles.assign',
  'inventory.stock-threshold.read',
  'inventory.reservation.read',
  'inventory.shipment.write',
  'inventory.instance.read',
  'inventory.instance.change',
  'inventory.stock-correction.write',
  'inventory.warehouse.read',
  'inventory.warehouse-stock.read',
  'inventory.warehouse-stock.reserve',
  'inventory.warehouse-stock.settle',
  'inventory.warehouse-stock.transfer',
  'inventory.warehouse-stock.journal.read',
  'inventory.warehouse-stock.directory.read',
  'inventory.kanban.read',
  'inventory.kanban.setup',
  'inventory.kanban.signal',
  'inventory.kanban.fulfill',
  'manufacturing.plan.read',
  'manufacturing.bom-revision.draft',
  'manufacturing.bom-revision.release',
  'sales.order.read',
  'sales.order.service-done',
  'sales.order.cancel',
  'sales.order.change',
  'sales.calculation.read',
  'sales.calculation.write',
  'sales.quotation.read',
  'sales.quotation.draft.write',
  'sales.quotation.issue',
  'sales.quotation.record-decision',
  'sales.invoice.read',
  'sales.invoice.issue',
  'sales.payment.record',
  'sales.invoice.export',
  'procurement.purchase-order.read',
  'procurement.supplier-invoice.read',
  'procurement.supplier-invoice.receive',
  'procurement.supplier-invoice.approve',
  'procurement.supplier-invoice.export',
  'master-data.company-profile.read',
  'master-data.company-profile.write',
  'master-data.identity-directory.read',
  'registry.users.manage',
  'registry.mcp.manage',
  'registry.functions.manage',
  'manufacturing.workload.read',
  'manufacturing.workload.write',
  'manufacturing.settings.write',
  'registry.working-time.record',
  'registry.working-time.read',
  'master-data.import.check',
  'master-data.import.apply',
  'documents.mail.read',
  'documents.mail.send',
  'documents.mailbox.manage',
  'documents.mail.configure',
  'documents.mail.process',
  'master-data.tag.read',
  'master-data.tag.define',
  'master-data.tag.assign',
  'master-data.article.merge',
  'master-data.partner.merge',
  'sales.tag.assign',
  'procurement.tag.assign',
  'manufacturing.tag.assign',
  'documents.tag.assign',
  modelAdmin,
  modelPolicyWriter,
  searchAdmin,
];
export const session = {
  actor_id: '77ced91e-b988-4121-a4ed-f77055df87f5',
  display_name: person,
  grants: [
    {
      tenant_id: tenant,
      organization_id: organization,
      tenant_name: company,
      organization_name: 'Assembly and Distribution',
      permissions,
    },
    {
      tenant_id: '7ce39b13-bd32-46be-8cf5-e2f2341dd853',
      organization_id: service,
      tenant_name: 'VectorDrive Components GmbH',
      organization_name: 'Service',
      permissions: ['master-data.article.read'],
    },
  ],
};

const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const eurPerEach = (amount) => ({
  amount,
  currency: 'EUR',
  per: { value: '1', unit: 'EA' },
});
// Quantity breaks (core#803): from the break quantity on, its price applies.
const breaks = (...steps) =>
  steps.map(([from, amount]) => ({
    from: { value: String(from), unit: 'EA' },
    price: eurPerEach(amount),
  }));
const commercialFacts = {
  'NM-MOTOR-48': {
    kind: 'bought_in_part',
    sales_price: eurPerEach('289'),
    sales_price_breaks: breaks([5, '279'], [10, '269']),
    purchase_price: eurPerEach('171.4'),
    purchase_price_breaks: breaks([20, '165'], [50, '158.9']),
    preferred_supplier: {
      partner_id: id(11),
      lead_time_days: 14,
      supplier_article_number: 'VD-SM48-750',
    },
    minimum_stock: { value: '10', unit: 'EA' },
    updated_at: '2026-12-01T09:00:00Z',
  },
  // Spare parts sold and bought cheaper by quantity.
  'NM-SENSOR': {
    kind: 'spare_part',
    sales_price: eurPerEach('21.9'),
    sales_price_breaks: breaks([10, '18.5'], [50, '16.9']),
    purchase_price: eurPerEach('12.4'),
    purchase_price_breaks: breaks([40, '11.2'], [100, '10.5']),
    preferred_supplier: {
      partner_id: id(11),
      lead_time_days: 10,
      supplier_article_number: 'VD-IS-M12',
    },
    minimum_stock: { value: '40', unit: 'EA' },
    updated_at: '2026-12-01T09:00:00Z',
  },
  'NM-BEARING': {
    kind: 'spare_part',
    sales_price: eurPerEach('14.6'),
    sales_price_breaks: breaks([25, '12.9'], [100, '11.4']),
    purchase_price: eurPerEach('6.9'),
    purchase_price_breaks: breaks([50, '6.2']),
    preferred_supplier: { partner_id: id(11), lead_time_days: 7 },
    updated_at: '2026-12-01T09:00:00Z',
  },
  'NM-PACKER': {
    kind: 'machine',
    sales_price: eurPerEach('48900'),
    // Each packaging station ships with its own serial number (core#687).
    serial_numbered: true,
    updated_at: '2026-12-01T09:00:00Z',
  },
  // A service sold by the hour or, at an own price, as a flat rate.
  'NM-SERVICE-COMM': {
    kind: 'service',
    sales_price: {
      amount: '95',
      currency: 'EUR',
      per: { value: '1', unit: 'H' },
    },
    updated_at: '2026-12-01T09:00:00Z',
  },
};
/** Templates for the text of quotation lines, by SKU. */
export const salesTexts = {
  'NM-PACKER':
    '**Verpackungsstation mit Schaltschrank.** Enthalten sind:\n\n- Aufstellung und Verdrahtung\n- Einweisung vor Ort',
};
export const articles = [
  ['NM-ENDPLATE', 'Motor mounting end plate'],
  ['NM-MOTOR-24', 'Drive motor 24 V, 250 W'],
  ['NM-MOTOR-48', 'Servo motor 48 V, 750 W'],
  ['NM-SENSOR', 'Inductive sensor M12'],
  ['NM-PACKER', 'Packaging station'],
  ['NM-DRIVE', 'Drive module'],
  ['NM-FERRULE', 'Cable ferrule'],
  // A three-level bill of materials (ui#385): the gearbox sits in the
  // drive module, which sits in the packaging station.
  ['NM-GEARBOX', 'Planetary gearbox 1:10'],
  ['NM-SHAFT', 'Output shaft 20 mm'],
  ['NM-BEARING', 'Ball bearing 6204'],
  ['NM-SPACER', 'Spacer ring 12 mm'],
  ['NM-SPRING', 'Compression spring'],
  ['NM-SWITCH', 'Limit switch'],
  ['NM-TERMINAL', 'Terminal block'],
  ['NM-VALVE', 'Solenoid valve 24 V'],
  ['NM-WASHER', 'Lock washer M8'],
  ['NM-SERVICE-COMM', 'Commissioning on site'],
].map(([sku, name], index) => ({
  id: id(index + 1),
  sku,
  name,
  revision: 1,
  management: {
    lifecycle: index === 2 ? 'phase_out' : 'active',
    preferred: index === 1,
  },
  // Commercial facts (core#647) for a bought-in motor and a machine.
  ...(commercialFacts[sku] ? { commercial: commercialFacts[sku] } : {}),
}));

// The end plate in the article-versions scenario passed an inspection
// before the current design change. A version release is not a lifecycle edit.
export const endPlateHistory = [
  [3, 'blocked', 'active', '2026-12-10T09:30:00Z', 'Bore diameter verified.'],
  [2, 'active', 'blocked', '2026-12-09T14:00:00Z', 'Check the bore diameter.'],
].map(([article_revision, before, after, at, reason]) => {
  const policy = {
    standard_kind: 'regular',
    standard_references: [],
    preferred: false,
  };
  return {
    article_revision,
    kind: 'lifecycle',
    before: { ...policy, lifecycle: before },
    after: { ...policy, lifecycle: after },
    preference_cleared: false,
    actor: session.actor_id,
    at,
    reason,
  };
});

export const stock = [
  {
    sku: 'NM-MOTOR-24',
    revision: 'A',
    available: '4',
    physical: '12',
    held: '8',
  },
  {
    sku: 'NM-MOTOR-48',
    revision: 'A',
    available: '8',
    physical: '12',
    held: '4',
  },
];

// The stock directory also covers the parts of the packaging station, so its
// bill of materials shows in stock, short and on order.
export const directoryStock = [
  ...stock,
  { sku: 'NM-SENSOR', revision: 'A', available: '24', physical: '24' },
  { sku: 'NM-ENDPLATE', revision: 'A', available: '2', physical: '2' },
  { sku: 'NM-FERRULE', revision: 'A', available: '40', physical: '40' },
  { sku: 'NM-SHAFT', revision: 'A', available: '6', physical: '6' },
  { sku: 'NM-BEARING', revision: 'A', available: '1', physical: '1' },
].sort((a, b) => a.sku.localeCompare(b.sku));

export const orderNumber = 'SO-00000001';
export const customer = {
  id: id(10),
  code: 'ATLAS',
  name: 'Atlas Handling Technologies GmbH',
};
export const supplier = {
  id: id(11),
  code: 'VECTOR',
  name: 'VectorDrive Components GmbH',
};
export const partners = [
  { ...customer, roles: ['customer'] },
  { ...supplier, roles: ['supplier'] },
];
export const salesOrder = {
  id: id(20),
  customer,
  status: 'confirmed',
  revision: 2,
  currency: 'EUR',
  // Exact values on the wire since core#648.
  total: { amount: '1490.00', currency: 'EUR' },
  line: {
    id: id(21),
    name: articles[1].name,
    sku: articles[1].sku,
    product_revision: 'A',
    quantity: { value: '10', unit: 'EA' },
    unit_price: {
      amount: '149',
      currency: 'EUR',
      per: { value: '1', unit: 'EA' },
    },
    net: { amount: '1490.00', currency: 'EUR' },
  },
};

// Orders with several lines (core#657) and a cancelled order, read-only in
// the simulation: directory, detail and the order confirmation PDF.
const eur = (amount) => ({ amount, currency: 'EUR' });
const orderLine = (number, article, pieces, price, net, discount, from) => ({
  id: id(number),
  name: articles[article].name,
  sku: articles[article].sku,
  product_revision: 'A',
  quantity: { value: pieces, unit: 'EA' },
  unit_price: { ...eur(price), per: { value: '1', unit: 'EA' } },
  ...(discount ? { discount_percent: discount } : {}),
  net: eur(net),
  // Priced from the article's quantity break (core#803).
  ...(from ? { price_break_from: { value: from, unit: 'EA' } } : {}),
});
export const multiLineOrder = {
  id: id(22),
  customer,
  status: 'confirmed',
  revision: 2,
  currency: 'EUR',
  lines: [
    orderLine(23, 1, '6', '149', '804.60', '10'),
    orderLine(24, 3, '20', '18.50', '370.00', undefined, '10'),
  ],
  subtotal: eur('1174.60'),
  discount: { percent: '2', amount: eur('23.49') },
  total: eur('1151.11'),
  delivery_date: '2027-01-29',
};
const cancelledLine = orderLine(26, 4, '1', '4900', '4900.00');
export const cancelledOrder = {
  id: id(25),
  customer,
  status: 'cancelled',
  revision: 3,
  currency: 'EUR',
  lines: [cancelledLine],
  line: cancelledLine,
  subtotal: eur('4900.00'),
  total: eur('4900.00'),
  cancellation: {
    reason: 'Customer moved the packaging project to next year.',
    cancelled_at: '2026-12-11T14:20:00Z',
    cancelled_by: '77ced91e-b988-4121-a4ed-f77055df87f5',
  },
};
export const extraOrders = [
  { order_number: 'SO-00000002', order: multiLineOrder },
  { order_number: 'SO-00000003', order: cancelledOrder },
];

const pieces = '12';
const purchaseLineId = id(41);
/** The issued purchase order that mails and documents refer to. */
export const purchaseOrder = {
  purchase_order_number: 'PO-00000001',
  order: {
    purchase_order_id: id(40),
    supplier,
    lines: [
      {
        purchase_line_id: purchaseLineId,
        sku: articles[0].sku,
        unit: 'EA',
        pieces,
        unit_price: '2.00',
      },
    ],
  },
};

export const reservationPath = `/v1/inventory/reservations/${salesOrder.id}/${salesOrder.line.id}`;
