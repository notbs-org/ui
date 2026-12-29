import { isDeepStrictEqual } from 'node:util';
import {
  calculate,
  calculatedLines,
  createCalculations,
  exampleCalculation,
} from './calculations.mjs';
import { articles } from './novamotion.mjs';

// A synthetic customer address, as the Master Data partner profile has one.
const site = {
  street: 'Werkstrasse 4',
  postal_code: '70173',
  city: 'Stuttgart',
  country: 'DE',
};

// Synthetic Sales quotations (sales-v1.yaml, core#541). Sales owns
// numbering, prices, validity and expiry; this scenario mirrors those rules.
const root = '/v1/sales/quotations';
const calculationsPath = '/v1/sales/calculations';
const textsPath = '/v1/sales/quotation-line-texts';
const productsPath = '/v1/manufacturing/products';
const grants = {
  read: 'sales.quotation.read',
  draft: 'sales.quotation.draft.write',
  issue: 'sales.quotation.issue',
  decide: 'sales.quotation.record-decision',
  convert: 'sales.quotation.convert',
};
export const quotationPermissions = Object.values(grants);
export const quotationProducts = [
  {
    sku: 'NM-MOTOR-24',
    revision: 'A',
    name: 'Drive motor 24 V, 250 W',
    price_eur: '149.00',
  },
  {
    sku: 'NM-MOTOR-48',
    revision: 'A',
    name: 'Servo motor 48 V, 750 W',
    price_eur: '289.00',
  },
  {
    sku: 'NM-DRIVE',
    revision: 'B',
    name: 'Drive module',
    price_eur: '1290.00',
  },
];
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const result = (status, json) => ({ status, json });
const ok = (json) => result(200, json);
const fail = (status, error) => result(status, { error });
const refused = ({ problem, sku }, status = 422) =>
  result(status, {
    type: `https://notbs.org/problems/${problem}`,
    title: 'Refused',
    status,
    detail: sku
      ? `${sku} has no sales price in EUR. Enter a price on the line.`
      : problem,
    ...(sku ? { sku } : {}),
  });

export function quotationPermission(method, path, body) {
  if (path === productsPath)
    return method === 'GET' ? ['manufacturing.plan.read'] : null;
  if (path === textsPath) return method === 'GET' ? [grants.read] : null;
  if (path === calculationsPath || path.startsWith(`${calculationsPath}/`))
    return method === 'GET'
      ? ['sales.calculation.read']
      : ['sales.calculation.read', 'sales.calculation.write', grants.draft];
  if (path !== root && !path.startsWith(`${root}/`)) return null;
  const [first, action, step] = path.slice(root.length + 1).split('/');
  if (action === 'calculation') {
    if (step === 'offer') return ['sales.calculation.read', grants.draft];
    if (step === 'copy')
      return [
        'sales.calculation.read',
        'sales.calculation.write',
        grants.draft,
      ];
    return [
      method === 'GET' ? 'sales.calculation.read' : 'sales.calculation.write',
    ];
  }
  if (action === 'versions')
    return [method === 'GET' ? grants.read : grants.draft];
  if (action === 'draft-version') return [grants.draft];
  if (
    method === 'GET' &&
    (!action || action === 'pdf' || first === 'by-number')
  )
    return [grants.read];
  // Catalog articles need no planning read (ui#515); Sales checks
  // a manufacturing product under the actor's own grants.
  if (method === 'POST' && path === root)
    return [grants.draft, 'master-data.partner.read'];
  if (method === 'PUT' && (!action || action === 'heading'))
    return [grants.draft, 'master-data.partner.read'];
  if (method !== 'POST') return null;
  if (action === 'issue') return [grants.issue];
  if (action === 'accept' || action === 'decline') return [grants.decide];
  if (action === 'conversion')
    return [grants.convert, 'sales.order.draft.create', 'sales.order.confirm'];
  void body;
  return null;
}

const day = 24 * 60 * 60 * 1000;
const money = (cents) => ({ amount: centsText(cents), currency: 'EUR' });
const centsText = (cents) =>
  `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
// Canonical decimal text (sales-v1.yaml 3.0.0): no insignificant zeros.
const canonical = (text) =>
  text.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
const scaled = (text, digits) => {
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole + fraction.padEnd(digits, '0'));
};
// Exact division rounded once, half to even, as Sales rounds amounts.
const halfEven = (numerator, denominator) => {
  const quotient = numerator / denominator;
  const twice = 2n * (numerator % denominator);
  if (twice > denominator || (twice === denominator && quotient % 2n === 1n))
    return quotient + 1n;
  return quotient;
};
const pricePattern =
  /^(?:0|[1-9][0-9]{0,17}(?:\.[0-9]{0,5}[1-9])?|0\.[0-9]{0,5}[1-9])$/;
const percentPattern = /^(?:100|[1-9]?[0-9](?:\.[0-9]?[1-9])?)$/;
const piecesPattern = /^(?:[1-9][0-9]{0,5}|1000000)$/;

/** A Sales 3.0 offer: each line net and the document discount are rounded
 * once, half-even; subtotal is the sum of the nets. */
export function priceOffer(customer, lines, documentDiscount) {
  const priced = lines.map((line, index) => {
    const unit = line.unit ?? 'EA';
    const price = scaled(line.price, 6);
    const off = scaled(line.discount ?? '0', 2);
    const net = halfEven(
      scaled(line.pieces, 2) * price * (10000n - off),
      10000000000n,
    );
    return {
      id:
        line.id ??
        `51000000-0000-4000-8000-${String(line.key ?? index + 1).padStart(12, '0')}`,
      ...(line.product.sku ? { sku: line.product.sku } : {}),
      ...(line.articleVersion
        ? { article_version: line.articleVersion }
        : line.product.revision
          ? { product_revision: line.product.revision }
          : {}),
      name: line.product.name,
      quantity: { value: line.pieces, unit },
      unit_price: {
        amount: canonical(line.price),
        currency: 'EUR',
        per: { value: '1', unit },
      },
      ...(line.discount ? { discount_percent: line.discount } : {}),
      net,
      // A quantity break or a price entered for the line (core#803).
      ...(line.breakFrom
        ? { price_break_from: { value: line.breakFrom, unit: 'EA' } }
        : {}),
      ...(line.manual ? { manual_price: true } : {}),
      ...(line.ownTitle ? { own_title: true } : {}),
      ...(line.text ? { text: line.text } : {}),
    };
  });
  const subtotal = priced.reduce((sum, line) => sum + line.net, 0n);
  const off = documentDiscount
    ? halfEven(subtotal * scaled(documentDiscount, 2), 10000n)
    : 0n;
  return {
    // Absent while the customer of a draft is open.
    ...(customer
      ? {
          customer: {
            revision: 1,
            profile: { address: site, delivery_address: site, currency: 'EUR' },
            ...customer,
          },
        }
      : {}),
    lines: priced.map((line) => ({ ...line, net: money(line.net) })),
    currency: 'EUR',
    subtotal: money(subtotal),
    ...(documentDiscount
      ? { discount: { percent: documentDiscount, amount: money(off) } }
      : {}),
    total: money(subtotal - off),
  };
}
const product = (sku) => quotationProducts.find((row) => row.sku === sku);
const catalogLine = (sku, pieces, extra = {}) => ({
  product: product(sku),
  pieces,
  price: product(sku).price_eur,
  ...extra,
});
const iso = (time) => new Date(time).toISOString().replace('.000Z', 'Z');

/** An offer is valid through a whole day; the simulated company uses UTC. */
function validity(day) {
  const end = Date.parse(`${day}T00:00:00Z`) + 86_400_000;
  return Number.isNaN(end)
    ? null
    : { valid_through: day, valid_until: iso(end) };
}

// Sales records the actor's name from the token with each step (core#699);
// the seeded conversion has none, like a step recorded before names.
export function createQuotationScenario(
  actor,
  customer,
  linkedOrderId,
  actorName,
  motorVersion,
) {
  const named = (key) => (actorName ? { [key]: actorName } : {});
  const now = Date.now();
  const other = '6a1c3f2e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
  // Sales 3.0 reads single-line quotations in the multi-line shape too.
  const snapshot = (sku, pieces) =>
    priceOffer(customer, [catalogLine(sku, pieces)]);
  const issued = (number, revision, validUntil, at = now - 3 * day) => ({
    quotation_number: number,
    issued_at: iso(at),
    issued_by: actor,
    ...named('issued_by_name'),
    issued_revision: revision,
    ...validity(iso(validUntil).slice(0, 10)),
  });
  const decision = (outcome, revision) => ({
    outcome,
    decided_at: iso(now - day),
    recorded_by: other,
    recorded_by_name: 'Jordan Example',
    revision,
  });
  const created = iso(now - 5 * day);
  const records = new Map(
    [
      {
        id: '50000000-0000-4000-8000-000000000001',
        revision: 1,
        status: 'draft',
        created_at: created,
        updated_at: created,
        offer: snapshot('NM-MOTOR-24', '5'),
      },
      {
        id: '50000000-0000-4000-8000-000000000002',
        revision: 2,
        status: 'issued',
        created_at: created,
        updated_at: iso(now - 3 * day),
        offer: priceOffer(customer, [
          catalogLine('NM-MOTOR-48', '12', { articleVersion: motorVersion }),
        ]),
        ...issued('SQ-00000001', 2, now + 14 * day),
      },
      {
        id: '50000000-0000-4000-8000-000000000003',
        revision: 3,
        status: 'accepted',
        created_at: created,
        updated_at: iso(now - day),
        offer: snapshot('NM-MOTOR-24', '10'),
        ...issued('SQ-00000002', 2, now + 10 * day),
        decision: decision('accepted', 3),
        ...(linkedOrderId
          ? {
              conversion: {
                order_id: linkedOrderId,
                converted_at: iso(now - day + 3600000),
                converted_by: other,
              },
            }
          : {}),
      },
      {
        id: '50000000-0000-4000-8000-000000000004',
        revision: 2,
        status: 'issued',
        created_at: created,
        updated_at: iso(now - 20 * day),
        offer: snapshot('NM-DRIVE', '2'),
        ...issued('SQ-00000003', 2, now - 2 * day, now - 20 * day),
      },
      {
        // Several lines with line and document discounts (core#637).
        id: '50000000-0000-4000-8000-000000000006',
        revision: 2,
        status: 'issued',
        created_at: created,
        updated_at: iso(now - 2 * day),
        offer: priceOffer(
          customer,
          [
            catalogLine('NM-DRIVE', '2', { key: 101 }),
            // 8 EA reach the article's quantity break from 5 EA.
            catalogLine('NM-MOTOR-48', '8', {
              key: 102,
              discount: '5',
              price: '279',
              breakFrom: '5',
            }),
            catalogLine('NM-MOTOR-24', '4', {
              key: 103,
              price: '139',
              manual: true,
              text: 'Ersatz für die **vorhandenen Antriebe**, mit Einbausatz.',
            }),
            {
              key: 104,
              product: {
                sku: 'NM-SERVICE-COMM',
                name: 'Commissioning on site',
              },
              unit: 'LS',
              pieces: '1',
              price: '450',
              manual: true,
              text: 'Inbetriebnahme vor Ort:\n\n- Aufstellung und Anschluss\n- Probelauf mit deinen Teilen\n- *Einweisung* der Bediener',
            },
          ],
          '2',
        ),
        ...issued('SQ-00000005', 2, now + 5 * day, now - 2 * day),
      },
      {
        id: '50000000-0000-4000-8000-000000000005',
        revision: 3,
        status: 'declined',
        created_at: created,
        updated_at: iso(now - day),
        offer: snapshot('NM-DRIVE', '4'),
        ...issued('SQ-00000004', 2, now + 7 * day),
        decision: decision('declined', 3),
      },
    ].map((row) => [row.id, row]),
  );
  // The approved example as a project: version 1 issued from its
  // calculation, version 2 being written with a dearer control cabinet.
  const calculations = createCalculations(actor);
  const project = '50000000-0000-4000-8000-000000000007';
  const example = exampleCalculation();
  calculations.save(project, 1, calculate(example));
  calculations.freeze(project, 1);
  const cabinet = structuredClone(example);
  cabinet.packages[4].costs[1].quantity.value = '140';
  calculations.save(project, 2, calculate(cabinet));
  const calculatedOffer = (version) => ({
    ...priceOffer(
      customer,
      calculatedLines(calculations.get(project, version).state),
    ),
    subject: 'Maschinenbeladung',
  });
  records.set(project, {
    id: project,
    revision: 5,
    status: 'issued',
    created_at: created,
    updated_at: iso(now - day),
    offer: calculatedOffer(1),
    ...issued('SQ-00000006', 3, now + 20 * day, now - 4 * day),
    draft: {
      version: 2,
      offer: calculatedOffer(2),
      created_at: iso(now - day),
      created_by: actor,
    },
  });
  for (const row of records.values()) row.version = 1;
  // Replaced versions by quotation, the oldest first.
  const archive = new Map();
  const commands = new Map();
  let numbers = 6;
  let orders = 0;
  // Sales derives expiry when it reads: an undecided offer past its cutoff.
  const view = (row) =>
    row.status === 'issued' && Date.parse(row.valid_until) <= Date.now()
      ? { ...row, status: 'expired' }
      : row;
  // Sales 3.0 write shape: null is malformed (400), undefined is a
  // well-formed offer Sales cannot price (422).
  const keysWithin = (value, required, optional = []) =>
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    required.every((key) => key in value) &&
    Object.keys(value).every(
      (key) => required.includes(key) || optional.includes(key),
    );
  // The sandbox's partner of that ID, else the scenario's customer.
  const who = (id, partners) => {
    const { code, name } = partners.find((row) => row.id === id) ?? customer;
    return { id, code, name };
  };
  const offerFrom = (input, customers, partners) => {
    if (
      !keysWithin(
        input,
        ['lines'],
        ['customer_id', 'discount_percent', 'delivery_date', 'subject'],
      ) ||
      (input.delivery_date !== undefined &&
        !/^\d{4}-\d{2}-\d{2}$/.test(input.delivery_date)) ||
      !Array.isArray(input.lines) ||
      input.lines.length > 50 ||
      (input.discount_percent !== undefined &&
        !percentPattern.test(input.discount_percent))
    )
      return null;
    const lines = [];
    for (const [index, line] of input.lines.entries()) {
      const price = line?.unit_price;
      const unit = line?.quantity?.unit;
      if (
        !keysWithin(
          line,
          ['quantity'],
          [
            'sku',
            'title',
            'product_revision',
            'unit_price',
            'discount_percent',
            'text',
          ],
        ) ||
        !(line.sku || (line.title && price)) ||
        !keysWithin(line.quantity, ['value', 'unit']) ||
        !['EA', 'H', 'LS'].includes(unit) ||
        !/^[0-9]+(?:\.[0-9]{1,2})?$/.test(line.quantity.value) ||
        (line.text !== undefined &&
          (typeof line.text !== 'string' || !line.text)) ||
        (price !== undefined &&
          (!keysWithin(price, ['amount', 'currency', 'per']) ||
            price.currency !== 'EUR' ||
            !pricePattern.test(price.amount) ||
            !isDeepStrictEqual(price.per, { value: '1', unit }))) ||
        (line.discount_percent !== undefined &&
          !percentPattern.test(line.discount_percent))
      )
        return null;
      if (!line.sku) {
        lines.push({
          product: { name: line.title },
          pieces: line.quantity.value,
          price: price.amount,
          discount: line.discount_percent,
          key: index + 1,
          unit,
          manual: true,
          ownTitle: true,
          text: line.text,
        });
        continue;
      }
      // Without a product revision Sales prices a Master Data article.
      const article =
        line.product_revision === undefined
          ? articles.find((row) => row.sku === line.sku)
          : null;
      const item = article
        ? {
            sku: article.sku,
            revision: null,
            name: article.name,
            price_eur:
              article.commercial?.sales_price?.per.unit === unit
                ? article.commercial.sales_price.amount
                : undefined,
          }
        : quotationProducts.find(
            (row) =>
              row.sku === line.sku && row.revision === line.product_revision,
          );
      const service = article?.commercial?.kind === 'service';
      if (!item || service === (unit === 'EA')) return undefined;
      if (unit !== 'H' && !piecesPattern.test(line.quantity.value))
        return undefined;
      if (!price && !item.price_eur)
        return { problem: 'sales-line-price-missing', sku: line.sku };
      lines.push({
        ...(article && !service
          ? {
              articleVersion: {
                article_id: article.id,
                version_id: article.id.replace(/^0/, '6'),
                label: `v${article.revision}.0`,
              },
            }
          : {}),
        product: line.title ? { ...item, name: line.title } : item,
        ownTitle: !!line.title,
        pieces: line.quantity.value,
        price: price?.amount ?? item.price_eur,
        discount: line.discount_percent,
        key: index + 1,
        unit,
        manual: !!price,
        text: line.text,
      });
    }
    const open = input.customer_id === undefined;
    if (open && !input.subject) return { problem: 'sales-quotation-unnamed' };
    if (!open && !customers.includes(input.customer_id)) return undefined;
    return {
      ...priceOffer(
        open ? null : who(input.customer_id, partners),
        lines,
        input.discount_percent,
      ),
      ...(input.delivery_date ? { delivery_date: input.delivery_date } : {}),
      ...(input.subject ? { subject: input.subject } : {}),
    };
  };
  const convertible = (offer) =>
    offer.lines.length === 1 &&
    !Number(offer.lines[0].discount_percent ?? 0) &&
    !Number(offer.discount?.percent ?? 0);
  // A one-page synthetic A4 document; Sales renders the real one.
  const pdf = (row) => quotationPdf(row);
  const working = (row) =>
    row.draft?.version ?? (row.status === 'draft' ? row.version : null);
  const offerOf = (row, version) =>
    row.draft?.version === version
      ? row.draft.offer
      : row.version === version
        ? row.offer
        : undefined;
  // With its first lines a calculation has become a quotation.
  const writeOffer = (row, offer) => {
    if (offer.lines.length) delete row.calculation_only;
    return row.draft ? { draft: { ...row.draft, offer } } : { offer };
  };

  const calculationStep = (row, method, step, query, body, partners) => {
    const wanted = Number(query.get('version') ?? working(row) ?? row.version);
    const saved = calculations.get(row.id, wanted);
    if (method === 'PUT' && !step) {
      const version = working(row);
      const known = version && calculations.get(row.id, version);
      if (!version || (known?.revision ?? 0) !== body?.expected_revision)
        return fail(409, 'stale_calculation');
      calculations.save(row.id, version, calculate(body.calculation));
      return ok(calculations.view(row.id, version, offerOf(row, version)));
    }
    if (!saved) return fail(404, 'calculation_missing');
    if (method === 'GET') {
      if (!step)
        return ok(calculations.view(row.id, wanted, offerOf(row, wanted)));
      if (step === 'price-changes')
        return ok(calculations.unchanged(row.id, wanted));
      if (step === 'changes')
        return calculations.get(row.id, wanted - 1)
          ? ok({
              since_version: wanted - 1,
              ...calculations.changes(row.id, wanted),
            })
          : fail(404, 'calculation_missing');
      if (step === 'suggestions')
        return ok({
          items: saved.state.shared.some(({ name }) => name === 'Transport')
            ? []
            : [
                {
                  kind: 'missing',
                  cost_kind: 'other',
                  name: 'Transport',
                  amount: { amount: '890.00', currency: 'EUR' },
                  quotation_id: '50000000-0000-4000-8000-000000000003',
                  version: 1,
                  quotation_number: 'SQ-00000002',
                  customer: customer.name,
                },
              ],
        });
      if (step === 'pdf')
        return {
          status: 200,
          name: `${row.quotation_number ?? 'kalkulation'}-intern`,
          pdf: syntheticPdf([
            'INTERN - nicht an den Kunden geben',
            `Angebot netto EUR ${saved.state.figures.price.amount}`,
          ]),
        };
      return fail(404, 'unknown_read');
    }
    if (step === 'copy') {
      if (!uuid.test(body?.quotation_id ?? '')) return fail(400, 'invalid_id');
      const subject = body.subject ?? row.offer.subject;
      if (!body.customer_id && !subject)
        return refused({ problem: 'sales-quotation-unnamed' });
      const time = iso(Date.now());
      const target = {
        id: body.quotation_id,
        revision: 1,
        status: 'draft',
        version: 1,
        calculation_only: true,
        created_at: time,
        updated_at: time,
        offer: {
          ...priceOffer(
            body.customer_id ? who(body.customer_id, partners) : null,
            [],
          ),
          ...(subject ? { subject } : {}),
        },
      };
      records.set(target.id, target);
      calculations.save(
        target.id,
        1,
        calculations.renew(saved.state),
        body.template === true,
      );
      return result(201, target);
    }
    if (wanted !== working(row) || saved.revision !== body?.expected_revision)
      return fail(409, 'stale_calculation');
    if (step === 'recalculate') {
      calculations.save(row.id, wanted, saved.state);
      return ok(calculations.view(row.id, wanted, offerOf(row, wanted)));
    }
    if (step === 'offer') {
      if (saved.template) return fail(409, 'template');
      if (row.revision !== body.expected_quotation_revision)
        return fail(409, 'stale_revision');
      const { subject } = offerOf(row, wanted);
      const offer = {
        ...priceOffer(
          offerOf(row, wanted).customer ?? null,
          calculatedLines(saved.state),
        ),
        ...(subject ? { subject } : {}),
      };
      Object.assign(row, {
        ...writeOffer(row, offer),
        revision: row.revision + 1,
        updated_at: iso(Date.now()),
      });
      return ok(view(row));
    }
    return fail(501, 'simulation_endpoint_not_implemented');
  };

  const versionViews = (row) => {
    const current = view(row);
    const { quotation_number, issued_at, issued_by, issued_by_name } = current;
    const issuedFacts = issued_at && {
      quotation_number,
      issued_at,
      issued_by,
      ...(issued_by_name ? { issued_by_name } : {}),
      issued_revision: current.issued_revision,
      valid_through: current.valid_through,
      valid_until: current.valid_until,
      ...(current.replaces ? { replaces: current.replaces } : {}),
    };
    return [
      ...(row.draft
        ? [
            {
              version: row.draft.version,
              status: 'draft',
              total: row.draft.offer.total,
              offer: row.draft.offer,
            },
          ]
        : []),
      {
        version: row.version,
        status: current.status,
        total: row.offer.total,
        ...issuedFacts,
        offer: row.offer,
      },
      ...(archive.get(row.id) ?? []).toReversed(),
    ];
  };
  const changed = (before, after) => {
    const line = ({ name, quantity, net }) => ({ name, quantity, net });
    const old = new Map(before.lines.map((row) => [row.name, row]));
    const lines = after.lines.flatMap((row) => {
      const was = old.get(row.name);
      old.delete(row.name);
      if (!was)
        return [{ kind: 'added', after: line(row), text_changed: false }];
      return was.net.amount === row.net.amount && was.text === row.text
        ? []
        : [
            {
              kind: 'changed',
              before: line(was),
              after: line(row),
              text_changed: was.text !== row.text,
            },
          ];
    });
    for (const was of old.values())
      lines.push({ kind: 'removed', before: line(was), text_changed: false });
    return {
      lines,
      total_before: before.total,
      total_after: after.total,
    };
  };
  const versionRead = (row, number, part) => {
    const all = versionViews(row);
    if (!number)
      return ok({ items: all.map(({ offer: _offer, ...item }) => item) });
    const at = all.findIndex(({ version }) => version === Number(number));
    if (at < 0) return fail(404, 'version_missing');
    if (part === 'pdf')
      return all[at].status === 'draft'
        ? fail(409, 'quotation_draft')
        : {
            status: 200,
            pdf: pdf(all[at]),
            name: `${all[at].quotation_number}-v${number}`,
          };
    const before = all[at + 1];
    return ok({
      ...all[at],
      ...(before ? { changes: changed(before.offer, all[at].offer) } : {}),
    });
  };

  const stage = (row) => {
    if (row.draft || !row.offer.lines.length) return 'in_work';
    const { status } = view(row);
    return status === 'draft' ? 'offered' : status;
  };
  const calculationList = (
    method,
    path,
    query,
    body,
    { empty, customers, partners },
  ) => {
    const [id, step] = path.slice(calculationsPath.length + 1).split('/');
    if (method === 'POST' && step === 'discard') {
      const row = records.get(id);
      const saved = row && calculations.get(id, row.version);
      if (!saved) return fail(404, 'calculation_missing');
      if (
        row.status !== 'draft' ||
        row.revision !== body?.expected_quotation_revision ||
        saved.revision !== body.expected_revision
      )
        return refused({ problem: 'sales-calculation-not-discardable' }, 409);
      calculations.drop(id, row.version);
      records.delete(id);
      return result(204);
    }
    if (method === 'POST') {
      const { quotation_id, calculation, template, ...head } = body ?? {};
      if (!uuid.test(quotation_id ?? '')) return fail(400, 'invalid_id');
      if (records.has(quotation_id)) return ok(records.get(quotation_id));
      const offer = offerFrom({ ...head, lines: [] }, customers, partners);
      if (!offer) return fail(422, 'invalid_offer');
      if (offer.problem) return refused(offer);
      const time = iso(Date.now());
      const row = {
        id: quotation_id,
        revision: 1,
        status: 'draft',
        version: 1,
        calculation_only: true,
        created_at: time,
        updated_at: time,
        offer,
      };
      records.set(row.id, row);
      calculations.save(row.id, 1, calculate(calculation), template === true);
      return result(201, row);
    }
    const text = (query.get('text') ?? '').toLocaleLowerCase();
    const rows = (empty ? [] : [...records.values()]).flatMap((row) => {
      const version = working(row) ?? row.version;
      const saved = calculations.get(row.id, version);
      if (!saved) return [];
      if (!!saved.template !== (query.get('templates') === 'true')) return [];
      const { customer: who, subject } = offerOf(row, version);
      const { price, margin, margin_percent } = saved.state.figures;
      const names = [subject, who?.name, who?.code, row.quotation_number];
      if (
        !names.some((name) => (name ?? '').toLocaleLowerCase().includes(text))
      )
        return [];
      return [
        {
          quotation_id: row.id,
          quotation_revision: row.revision,
          version,
          revision: saved.revision,
          status: stage(row),
          ...(subject ? { subject } : {}),
          ...(who
            ? { customer: { id: who.id, code: who.code, name: who.name } }
            : {}),
          ...(row.quotation_number
            ? { quotation_number: row.quotation_number }
            : {}),
          price,
          ...(margin ? { margin } : {}),
          ...(margin_percent ? { margin_percent } : {}),
          discardable: row.status === 'draft',
          updated_at: saved.updated_at,
          updated_by: saved.updated_by,
          ...named('updated_by_name'),
        },
      ];
    });
    const by = {
      updated: (row) => Date.parse(row.updated_at),
      price: (row) => Number(row.price.amount),
      margin: (row) => Number(row.margin?.amount ?? -Infinity),
      subject: (row) => row.subject ?? '',
      customer: (row) => row.customer?.name ?? '',
      status: (row) => row.status,
    }[query.get('sort') ?? 'updated'];
    const shown = rows
      .filter(
        (row) =>
          (!query.get('status') || row.status === query.get('status')) &&
          (query.get('without_customer') !== 'true' || !row.customer),
      )
      .sort((a, b) => {
        const [one, two] = [by(a), by(b)];
        return typeof one === 'number' ? two - one : one.localeCompare(two);
      });
    const offset = Number(query.get('offset') ?? 0);
    const limit = Number(query.get('limit') ?? 25);
    return ok({
      items: shown.slice(offset, offset + limit),
      total: shown.length,
    });
  };

  const handle = (
    method,
    path,
    query,
    body,
    { empty = false, customers = [], partners = [] } = {},
  ) => {
    if (path === textsPath) {
      const sku = query.get('sku');
      const used = new Map();
      for (const row of empty ? [] : [...records.values()].map(view))
        for (const line of row.offer.lines)
          if (line.sku === sku && line.text && !used.has(line.text))
            used.set(line.text, {
              text: line.text,
              ...(row.offer.customer
                ? { customer: row.offer.customer.name }
                : {}),
              ...(row.offer.subject ? { subject: row.offer.subject } : {}),
              used_at: row.updated_at,
              quotation_id: row.id,
              ...(row.quotation_number
                ? { quotation_number: row.quotation_number }
                : {}),
            });
      return ok({ items: [...used.values()].slice(0, 10) });
    }
    if (path === calculationsPath || path.startsWith(`${calculationsPath}/`))
      return calculationList(method, path, query, body, {
        empty,
        customers,
        partners,
      });
    if (path === productsPath) return ok(empty ? [] : quotationProducts);
    const [id, action, step, part] = path.slice(root.length + 1).split('/');
    if (method === 'GET' && path === root) {
      const after = query.get('after') ?? '';
      const limit = Math.min(Number(query.get('limit') ?? 25), 50);
      const exact = query.get('quotation_number');
      const prefix = query.get('number_prefix')?.toUpperCase();
      const numbered = (row) => {
        const number = view(row).quotation_number;
        if (exact !== null) return number === exact;
        return prefix === undefined || !!number?.startsWith(prefix);
      };
      const rows = empty
        ? []
        : [...records.values()]
            .filter(
              (row) =>
                !row.calculation_only &&
                row.id > after &&
                numbered(row) &&
                (query.get('pending') !== 'answer' ||
                  view(row).status === 'issued'),
            )
            .sort((a, b) => a.id.localeCompare(b.id));
      const page = rows.slice(0, limit);
      return ok({
        // Pages leave the line texts out.
        items: page.map((row) => ({
          ...view(row),
          offer: {
            ...row.offer,
            lines: row.offer.lines.map(({ text: _text, ...line }) => line),
          },
          ...(row.draft
            ? {
                draft: {
                  ...row.draft,
                  offer: {
                    ...row.draft.offer,
                    lines: row.draft.offer.lines.map(
                      ({ text: _text, ...line }) => line,
                    ),
                  },
                },
              }
            : {}),
        })),
        next_after: rows.length > page.length ? page.at(-1).id : null,
      });
    }
    if (method === 'POST' && path === root) {
      if (!body || !uuid.test(body.id ?? '')) return fail(400, 'invalid_id');
      const offer = offerFrom(body.offer, customers, partners);
      if (offer === null) return fail(400, 'invalid_offer');
      if (!offer) return fail(422, 'invalid_offer');
      if (offer.problem) return refused(offer);
      const previous = commands.get(body.id);
      if (previous)
        return previous.actor === actor &&
          isDeepStrictEqual(previous.offer, body.offer)
          ? ok(view(records.get(body.id)))
          : fail(409, 'quotation_id_in_use');
      const time = iso(Date.now());
      const row = {
        id: body.id,
        revision: 1,
        status: 'draft',
        version: 1,
        created_at: time,
        updated_at: time,
        offer,
      };
      records.set(row.id, row);
      commands.set(row.id, { actor, offer: body.offer });
      return result(201, row);
    }
    // Issued quotations read by business number (core#855).
    if (method === 'GET' && id === 'by-number') {
      const found = empty
        ? undefined
        : [...records.values()].find(
            (candidate) => view(candidate).quotation_number === action,
          );
      return found ? ok(view(found)) : fail(404, 'quotation_missing');
    }
    const row = empty ? undefined : records.get(id?.toLowerCase());
    if (!row) return fail(404, 'quotation_missing');
    if (method === 'GET' && !action) return ok(view(row));
    if (method === 'GET' && action === 'pdf')
      return row.status === 'draft'
        ? fail(409, 'quotation_draft')
        : { status: 200, pdf: pdf(view(row)), name: row.quotation_number };
    if (action === 'calculation')
      return calculationStep(row, method, step, query, body, partners);
    if (method === 'GET' && action === 'versions')
      return versionRead(row, step, part);
    if (body?.expected_revision !== row.revision)
      return fail(409, 'stale_revision');
    const current = view(row);
    const time = iso(Date.now());
    if (method === 'PUT' && !action) {
      if (!working(row)) return fail(409, 'not_draft');
      const offer = offerFrom(body.offer, customers, partners);
      if (offer === null) return fail(400, 'invalid_offer');
      if (!offer) return fail(422, 'invalid_offer');
      if (offer.problem) return refused(offer);
      Object.assign(row, {
        ...writeOffer(row, offer),
        revision: row.revision + 1,
        updated_at: time,
      });
      return ok(view(row));
    }
    if (action === 'heading') {
      if (!working(row)) return fail(409, 'not_draft');
      if (body.customer_id && row.draft)
        return refused({ problem: 'sales-quotation-customer-kept' });
      if (body.customer_id && !customers.includes(body.customer_id))
        return fail(422, 'invalid_customer');
      Object.assign(row, {
        ...writeOffer(row, {
          ...offerOf(row, working(row)),
          ...(body.customer_id
            ? {
                customer: priceOffer(who(body.customer_id, partners), [])
                  .customer,
              }
            : {}),
          ...(body.subject ? { subject: body.subject } : {}),
        }),
        revision: row.revision + 1,
        updated_at: time,
      });
      return ok(view(row));
    }
    if (action === 'versions') {
      if (row.draft || ['draft', 'accepted'].includes(current.status))
        return fail(409, 'version_not_startable');
      Object.assign(row, {
        draft: {
          version: row.version + 1,
          offer: structuredClone(row.offer),
          created_at: time,
          created_by: actor,
        },
        revision: row.revision + 1,
        updated_at: time,
      });
      calculations.copy(row.id, row.version, row.version + 1);
      return result(201, view(row));
    }
    if (action === 'draft-version') {
      if (!row.draft) return fail(409, 'no_draft_version');
      calculations.drop(row.id, row.draft.version);
      delete row.draft;
      Object.assign(row, { revision: row.revision + 1, updated_at: time });
      return ok(view(row));
    }
    if (action === 'issue') {
      if (!working(row)) return fail(409, 'not_draft');
      if (!offerOf(row, working(row)).customer)
        return refused({ problem: 'sales-quotation-customer-missing' });
      if (!offerOf(row, working(row)).lines.length)
        return fail(422, 'empty_offer');
      const valid = validity(String(body.valid_until ?? '').slice(0, 10));
      if (!valid || Date.parse(valid.valid_until) <= Date.now())
        return fail(422, 'invalid_validity');
      calculations.freeze(row.id, working(row));
      const replaced = row.draft && {
        version: row.version,
        issued_at: row.issued_at,
      };
      if (row.draft) {
        archive.set(row.id, [
          ...(archive.get(row.id) ?? []),
          { ...versionViews(row)[1], status: 'replaced' },
        ]);
        Object.assign(row, {
          version: row.draft.version,
          offer: row.draft.offer,
          replaces: replaced,
        });
        delete row.draft;
        delete row.decision;
      } else numbers += 1;
      Object.assign(row, {
        status: 'issued',
        revision: row.revision + 1,
        updated_at: time,
        quotation_number:
          row.quotation_number ?? `SQ-${String(numbers).padStart(8, '0')}`,
        issued_at: time,
        issued_by: actor,
        ...named('issued_by_name'),
        issued_revision: row.revision + 1,
        ...valid,
      });
      return ok(view(row));
    }
    if (action === 'accept' || action === 'decline') {
      if (current.status !== 'issued') return fail(409, 'not_open');
      const outcome = action === 'accept' ? 'accepted' : 'declined';
      if (row.draft && outcome === 'accepted') {
        calculations.drop(row.id, row.draft.version);
        delete row.draft;
      }
      Object.assign(row, {
        status: outcome,
        revision: row.revision + 1,
        updated_at: time,
        decision: {
          outcome,
          decided_at: time,
          recorded_by: actor,
          ...named('recorded_by_name'),
          revision: row.revision + 1,
        },
      });
      return ok(view(row));
    }
    if (action === 'conversion') {
      if (
        row.status !== 'accepted' ||
        row.conversion ||
        !uuid.test(body.command_id ?? '')
      )
        return fail(409, 'not_convertible');
      if (!convertible(row.offer))
        return fail(422, 'several_lines_or_discount');
      // Sales creates the order confirmed, with its number (core#858).
      orders += 1;
      const order = {
        id: body.command_id,
        status: 'confirmed',
        revision: 2,
        order_number: `SO-${String(900 + orders).padStart(8, '0')}`,
      };
      row.conversion = {
        order_id: order.id,
        converted_at: time,
        converted_by: actor,
        ...named('converted_by_name'),
      };
      return result(201, order);
    }
    return fail(501, 'simulation_endpoint_not_implemented');
  };
  // Documents checks the owner record before it links a file.
  handle.ids = () => [...records.keys()];
  return handle;
}

// Minimal PDF 1.4 with one Helvetica page listing the issued offer.
function quotationPdf(row) {
  return syntheticPdf([
    `Quotation ${row.quotation_number} (synthetic)`,
    `${row.offer.customer.code} - ${row.offer.customer.name}`,
    `Valid until ${row.valid_through}`,
    '',
    ...row.offer.lines.map(
      (line) =>
        `${line.sku ?? line.name}${!line.sku ? '' : line.article_version ? ` ${line.article_version.label}` : `/${line.product_revision}`}  ${line.quantity.value} ${line.quantity.unit} x EUR ${line.unit_price.amount}` +
        `${line.discount_percent ? ` -${line.discount_percent} %` : ''} = EUR ${line.net.amount}`,
    ),
    '',
    `Subtotal EUR ${row.offer.subtotal.amount}`,
    ...(row.offer.discount
      ? [
          `Document discount ${row.offer.discount.percent} % - EUR ${row.offer.discount.amount.amount}`,
        ]
      : []),
    `Total EUR ${row.offer.total.amount}`,
  ]);
}

/** A one-page synthetic PDF with one text row per line. */
export function syntheticPdf(rows) {
  const escape = (text) => text.replace(/[\\()]/g, (char) => `\\${char}`);
  const content = [
    'BT /F1 11 Tf 56 780 Td 15 TL',
    ...rows.map((text) => `(${escape(text)}) '`),
    'ET',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(body);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
