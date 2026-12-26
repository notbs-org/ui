import { createHash } from 'node:crypto';
import { articles } from './novamotion.mjs';
import { priceOffer } from './quotations.mjs';

// Synthetic invoices for services without an order, once or every period
// (sales-v1.yaml 4.31.0): a yearly maintenance contract that is due, a
// monthly licence billed up to this month and a remote monitoring nobody
// billed for two months. `invoices` issues what this scenario bills.
const directPath = '/v1/sales/invoices';
const root = '/v1/sales/recurring-invoices';
const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const day = 24 * 60 * 60 * 1000;
const iso = (time) => new Date(time).toISOString().slice(0, 10);
const today = () => iso(Date.now());
const months = { month: 1, quarter: 3, year: 12 };

export function recurringInvoicePermission(method, path) {
  const direct = [directPath, `${directPath}:preview`].includes(path);
  if (!direct && path !== root && !path.startsWith(`${root}/`)) return null;
  if (method === 'GET') return direct ? null : ['sales.invoice.read'];
  return [
    'sales.invoice.issue',
    'sales.order.read',
    'sales.order.draft.create',
    'sales.order.confirm',
    'sales.order.service-done',
    'master-data.partner.read',
    'master-data.company-profile.read',
  ];
}

/** The start of a period, on the last day of a month too short for it. */
function shifted(from, count) {
  const [year, month, date] = from.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return iso(Date.UTC(year, month - 1 + count, Math.min(date, last)));
}
const periodOf = ({ starts_on, interval }, index) => ({
  from: shifted(starts_on, index * months[interval]),
  to: iso(Date.parse(shifted(starts_on, (index + 1) * months[interval])) - day),
});
/** Sales derives the line IDs of an invoice from its command. */
const lineId = (command, index) => {
  const hex = createHash('sha256').update(`${command}:${index}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

export function createRecurringInvoiceScenario(
  invoices,
  customer,
  actor,
  name,
) {
  const step = (at = new Date().toISOString()) => ({
    at,
    by: actor,
    by_name: name,
  });
  const refuse = (status, code, facts = {}) => ({
    status,
    problem: true,
    json: {
      type: `https://notbs.org/problems/${code}`,
      title: code,
      status,
      ...facts,
    },
  });

  /** The offer with its prices, or why Sales does not take it. */
  const priced = (offer, partners) => {
    const buyer = partners.find(
      (partner) =>
        partner.id === offer?.customer_id && partner.roles.includes('customer'),
    );
    const lines = [];
    for (const line of offer?.lines ?? []) {
      const { value, unit } = line.quantity ?? {};
      const article = articles.find(({ sku }) => sku === line.sku);
      if (line.sku && article?.commercial?.kind !== 'service')
        return article
          ? { problem: 'sales-direct-invoice-goods', sku: line.sku }
          : { problem: 'sales-line-article-unknown', sku: line.sku };
      const usual = article?.commercial.sales_price;
      const price =
        line.unit_price?.amount ??
        (usual?.per.unit === unit ? usual.amount : undefined);
      if (!price) return { problem: 'sales-line-price-missing', sku: line.sku };
      if (!['H', 'LS'].includes(unit) || !/^\d+(?:\.\d{1,2})?$/.test(value))
        return { problem: 'sales-invoice-invalid' };
      lines.push({
        product: { sku: line.sku, name: line.title ?? article.name },
        pieces: value,
        unit,
        price,
        discount: line.discount_percent,
        text: line.text,
      });
    }
    return buyer && lines.length
      ? { buyer, offer: priceOffer(null, lines, offer.discount_percent) }
      : { problem: 'sales-invoice-invalid' };
  };
  /** Issues an invoice for services, or previews it. */
  const bill = (command, body, offer, period, partners, preview, at) => {
    const found = priced(offer, partners);
    if (found.problem)
      return refuse(422, found.problem, found.sku ? { sku: found.sku } : {});
    const percent = BigInt(
      Math.round(Number(offer.discount_percent ?? 0) * 100),
    );
    return invoices.direct({
      command,
      body,
      preview,
      at,
      buyer: found.buyer,
      period,
      reference: offer.customer_reference,
      lines: found.offer.lines.map((line, index) => ({
        ...line,
        line_id: lineId(command, index),
        off: percent,
      })),
    });
  };

  const maintenance = iso(Date.now() - 3 * day);
  const thisMonth = `${today().slice(0, 7)}-01`;
  const seed = (number, terms, offer, billed = 0) => ({
    id: id(number),
    revision: 1 + billed,
    offer: { customer_id: customer.id, ...offer },
    billed,
    ...terms,
    created: step(`${terms.starts_on}T08:00:00Z`),
  });
  const flat = { value: '1', unit: 'LS' };
  const euro = (amount, unit = 'LS') => ({
    amount,
    currency: 'EUR',
    per: { value: '1', unit },
  });
  const records = new Map(
    [
      seed(
        28001,
        {
          title: 'Wartungsvertrag Verpackungsstation',
          interval: 'year',
          starts_on: maintenance,
        },
        {
          customer_reference: 'WV-2026-118',
          lines: [
            {
              title: 'Jährliche Wartung mit Prüfprotokoll',
              quantity: flat,
              unit_price: euro('1450'),
              text: 'Sichtprüfung, Funktionstest und Austausch der **Verschleißteile**.',
            },
            { sku: 'NM-SERVICE-COMM', quantity: { value: '4', unit: 'H' } },
          ],
        },
      ),
      seed(
        28002,
        {
          title: 'Lizenz Anlagenmonitor',
          interval: 'month',
          starts_on: shifted(thisMonth, -2),
        },
        {
          lines: [
            {
              title: 'Softwarelizenz Anlagenmonitor, 5 Plätze',
              quantity: flat,
              unit_price: euro('245'),
            },
          ],
        },
        2,
      ),
      seed(
        28003,
        {
          title: 'Fernüberwachung Linie 2',
          interval: 'month',
          starts_on: shifted(thisMonth, -1),
        },
        {
          lines: [
            {
              title: 'Fernüberwachung',
              quantity: flat,
              unit_price: euro('89'),
              discount_percent: '10',
            },
          ],
        },
      ),
    ].map((record) => [record.id, record]),
  );
  const next = (record) => {
    const period = periodOf(record, record.billed);
    return record.ends_on && period.from > record.ends_on ? null : period;
  };
  const duePeriods = (record) => {
    let count = 0;
    for (;;) {
      const { from } = periodOf(record, record.billed + count);
      if (from > today() || (record.ends_on && from > record.ends_on))
        return count;
      count += 1;
    }
  };
  const view = (record, partners, detail = true) => {
    const { offer, billed, ...terms } = record;
    const period = next(record);
    const { buyer, offer: sums } = priced(offer, partners);
    const { id: customerId, code, name: called } = buyer ?? customer;
    return {
      ...terms,
      state: !period ? 'ended' : period.from <= today() ? 'due' : 'active',
      customer: { id: customerId, code, name: called },
      prices_include_vat: false,
      total: sums.total,
      billed_periods: billed,
      ...(billed ? { billed_until: periodOf(record, billed - 1).to } : {}),
      due_periods: duePeriods(record),
      ...(period ? { next_period: period } : {}),
      ...(detail ? { offer } : {}),
    };
  };
  const billPeriod = (record, body, partners, preview, at) => {
    const replay = preview ? null : invoices.replay(body);
    if (replay) return replay;
    const period = next(record);
    if (!period || body?.period_from !== period.from)
      return refuse(409, 'sales-recurring-invoice-period-billed');
    if (period.from > today())
      return refuse(422, 'sales-recurring-invoice-not-due');
    const result = bill(
      body.command_id,
      body,
      record.offer,
      period,
      partners,
      preview,
      at,
    );
    if (!preview && result.status === 201) {
      record.billed += 1;
      record.revision += 1;
      record.last_invoice = {
        id: result.json.id,
        invoice_number: result.json.invoice_number,
      };
    }
    return result;
  };
  // The licence of this month went out on its first day.
  const seller = [{ ...customer, roles: ['customer'] }];
  const licence = records.get(id(28002));
  billPeriod(
    licence,
    { command_id: id(28012), period_from: thisMonth },
    seller,
    false,
    `${thisMonth}T07:30:00Z`,
  );

  const save = (record, body, partners) => {
    const { title, offer, interval, starts_on, ends_on } = body ?? {};
    const unchanged =
      record && JSON.stringify(record.offer) === JSON.stringify(offer);
    const found = unchanged ? {} : priced(offer, partners);
    if (found.problem)
      return refuse(
        422,
        found.problem === 'sales-invoice-invalid'
          ? 'sales-recurring-invoice-invalid'
          : found.problem,
        found.sku ? { sku: found.sku } : {},
      );
    if (
      typeof title !== 'string' ||
      !title.trim() ||
      title.length > 120 ||
      !(interval in months) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(starts_on)
    )
      return refuse(422, 'sales-recurring-invoice-invalid');
    if (
      record?.billed &&
      (record.interval !== interval || record.starts_on !== starts_on)
    )
      return refuse(422, 'sales-recurring-invoice-schedule-fixed');
    const saved = {
      ...(record ?? { id: body.id, billed: 0, created: step() }),
      revision: (record?.revision ?? 0) + 1,
      title: title.trim(),
      offer,
      interval,
      starts_on,
      ends_on: ends_on ?? undefined,
      ...(record ? { changed: step() } : {}),
    };
    records.set(saved.id, saved);
    return { status: record ? 200 : 201, json: view(saved, partners) };
  };

  const handle = (method, path, query, body, { empty, partners }) => {
    if (path === directPath || path === `${directPath}:preview`) {
      const preview = path.endsWith(':preview');
      const replay = preview ? null : invoices.replay(body);
      return (
        replay ??
        bill(
          body?.command_id,
          body,
          body?.offer,
          body?.service_period,
          partners,
          preview,
        )
      );
    }
    if (path === root && method === 'GET') {
      const all = (empty ? [] : [...records.values()])
        .reverse()
        .map((record) => view(record, partners, false))
        .filter(({ state }) => query.get('due') !== 'true' || state === 'due');
      const start =
        all.findIndex((record) => record.id === query.get('after')) + 1;
      const items = all.slice(start, start + Number(query.get('limit') ?? 25));
      return {
        status: 200,
        json: {
          items,
          next_after:
            start + items.length < all.length ? items.at(-1).id : null,
          total: all.length,
        },
      };
    }
    if (path === root)
      return records.has(body?.id)
        ? refuse(409, 'sales-recurring-invoice-id-in-use')
        : save(null, body, partners);
    const [recordId, action] = path.slice(root.length + 1).split('/');
    const record = empty ? undefined : records.get(recordId);
    if (!record) return { status: 404, json: { code: 'not_found' } };
    if (method === 'GET') return { status: 200, json: view(record, partners) };
    if (method === 'PUT')
      return body?.expected_revision === record.revision
        ? save(record, body, partners)
        : refuse(409, 'sales-recurring-invoice-changed');
    return billPeriod(record, body, partners, action === 'invoices:preview');
  };
  return { handle };
}
