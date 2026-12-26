import { articles } from './novamotion.mjs';
import { syntheticPdf } from './quotations.mjs';
import {
  createExportLog,
  earlierRun,
  openItemsAnswer,
  overdueDays,
} from './invoice-exports.mjs';

// Synthetic customer invoices and incoming payments (sales-v1.yaml,
// core#768): one open, one partly paid, one overdue and one paid invoice,
// and SO-00000007, shipped in two deliveries, of which DN-00000021 is billed
// and DN-00000022 is ready for its final invoice. Sales owns the figures;
// this scenario mirrors its rules (whole delivery notes, VAT per rate,
// half-up, no payment above the balance).
const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const eur = (amount) => ({ amount, currency: 'EUR' });
const ea = (value) => ({ value, unit: 'EA' });
const text = (cents) =>
  `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
const cents = (amount) => BigInt(amount.replace('.', ''));
const day = 24 * 60 * 60 * 1000;
const dateAt = (offset) =>
  new Date(Date.now() + offset * day).toISOString().slice(0, 10);
const instantAt = (offset, time = '09:00:00') => `${dateAt(offset)}T${time}Z`;

export const invoiceGrants = {
  read: 'sales.invoice.read',
  issue: 'sales.invoice.issue',
  payment: 'sales.payment.record',
  export: 'sales.invoice.export',
};
const numbersPath = '/v1/sales/invoice-numbers';
const exportsRoot = '/v1/sales/invoice-exports';
export const invoicePermissions = Object.values(invoiceGrants);

export function invoicePermission(method, path) {
  if (/^\/v1\/sales\/orders\/[^/]+\/invoices(?::preview)?$/.test(path))
    return method === 'POST'
      ? [
          invoiceGrants.issue,
          'sales.order.read',
          'master-data.company-profile.read',
        ]
      : null;
  if (path === exportsRoot || path.startsWith(`${exportsRoot}/`))
    return [invoiceGrants.export, invoiceGrants.read];
  if (path === numbersPath)
    return method === 'PUT'
      ? [invoiceGrants.issue, invoiceGrants.read]
      : [invoiceGrants.read];
  if (path !== '/v1/sales/invoices' && !path.startsWith('/v1/sales/invoices/'))
    return null;
  if (method === 'GET') return [invoiceGrants.read];
  if (method === 'POST' && /\/credits(?::preview)?$/.test(path))
    return [invoiceGrants.issue, invoiceGrants.read];
  if (method === 'POST' && /\/(?:payments|reversal)$/.test(path))
    return [invoiceGrants.payment, invoiceGrants.read];
  return null;
}

const line = (lineId, article, quantity, price) => ({
  id: lineId,
  name: article.name,
  sku: article.sku,
  product_revision: 'A',
  quantity: ea(quantity),
  unit_price: { ...eur(price), per: ea('1') },
  net: eur(text(BigInt(quantity) * cents(price))),
});

/** Half-up percent of an amount in cents. */
const percentOf = (amount, percent) => {
  const [whole, fraction = ''] = percent.split('.');
  const scale = 10n ** BigInt(fraction.length);
  const numerator = amount * BigInt(whole + fraction);
  const denominator = 100n * scale;
  return (numerator * 2n + denominator) / (denominator * 2n);
};

export function createInvoiceScenario(customer, actor, actorName) {
  const motor = articles.find((item) => item.sku === 'NM-MOTOR-24');
  const sensor = articles.find((item) => item.sku === 'NM-SENSOR');
  const orderId = id(27801);
  const motorLine = id(27802);
  const sensorLine = id(27803);
  const first = id(27804);
  const second = id(27805);
  const shipment = (shipmentId, note, offset, lineId, article, quantity) => ({
    shipment_id: shipmentId,
    delivery_note_number: note,
    shipped_at: instantAt(offset, '10:30:00'),
    lines: [
      {
        line_id: lineId,
        sku: article.sku,
        product_revision: 'A',
        quantity: ea(quantity),
        shipped_total: ea(quantity),
      },
    ],
  });
  const order = {
    id: orderId,
    get customer() {
      return snapshot;
    },
    status: 'confirmed',
    revision: 2,
    currency: 'EUR',
    lines: [
      line(motorLine, motor, '4', '149.00'),
      line(sensorLine, sensor, '10', '18.50'),
    ],
    subtotal: eur('781.00'),
    total: eur('781.00'),
    delivery_date: dateAt(-6),
    customer_reference: '4500081273',
    // The delivery notes on an invoice.
    get billed_shipment_ids() {
      return invoices.flatMap((invoice) =>
        invoice.order_id === orderId
          ? invoice.delivery_notes.map((item) => item.shipment_id)
          : [],
      );
    },
    fulfillment: {
      status: 'shipped',
      lines: [
        {
          line_id: motorLine,
          ordered: ea('4'),
          shipped: ea('4'),
          open: ea('0'),
        },
        {
          line_id: sensorLine,
          ordered: ea('10'),
          shipped: ea('10'),
          open: ea('0'),
        },
      ],
      shipments: [
        shipment(first, 'DN-00000021', -9, motorLine, motor, '4'),
        shipment(second, 'DN-00000022', -2, sensorLine, sensor, '10'),
      ],
    },
  };
  const entry = { order_number: 'SO-00000007', order };
  const snapshot = {
    ...customer,
    revision: 1,
    profile: {
      contact: 'Mara Lind <mara.lind@atlas.example>',
      address: {
        street: 'Werkstraße 12',
        postal_code: '70173',
        city: 'Stuttgart',
        country: 'DE',
      },
      get delivery_address() {
        return this.address;
      },
      payment_days: 30,
      cash_discount: { percent: '2', days: 10 },
      currency: 'EUR',
      language: 'de',
    },
  };

  const secondCustomer = {
    ...snapshot,
    id: id(27890),
    code: 'CUS-MUSTER',
    name: 'Muster Anlagenbau GmbH',
    profile: {
      ...snapshot.profile,
      contact: 'Kai Berger <kai.berger@muster.example>',
      address: {
        street: 'Am Hafen 3',
        postal_code: '28195',
        city: 'Bremen',
        country: 'DE',
      },
      delivery_address: snapshot.profile.address,
      payment_days: 14,
      cash_discount: undefined,
    },
  };
  /** One tax per rate, and the totals of these lines. */
  const totals = (lines) => {
    const net = lines.reduce((sum, item) => sum + cents(item.net.amount), 0n);
    const rates = new Map();
    for (const item of lines)
      rates.set(
        item.vat_percent,
        (rates.get(item.vat_percent) ?? 0n) + cents(item.net.amount),
      );
    const taxes = [...rates].map(([percent, taxable]) => ({
      percent,
      taxable: eur(text(taxable)),
      amount: eur(text(percentOf(taxable, percent))),
    }));
    const vat = taxes.reduce((sum, tax) => sum + cents(tax.amount.amount), 0n);
    return {
      taxes,
      net: eur(text(net)),
      vat: eur(text(vat)),
      total: eur(text(net + vat)),
    };
  };
  // An issued invoice as Sales saves it: lines, one tax per rate, totals.
  const issue = (
    number,
    source,
    notes,
    lines,
    issuedOffset,
    days,
    final,
    discount = null,
  ) => {
    const amounts = totals(lines);
    return {
      id: id(27600 + Number(number.slice(-2))),
      invoice_number: number,
      order_id: source.id,
      order_number: source.number,
      ...(source.id === orderId && order.customer_reference
        ? { customer_reference: order.customer_reference }
        : {}),
      issued_at: instantAt(issuedOffset),
      issued_by: actor,
      letterhead_revision: 1,
      customer: snapshot,
      payment_days: days,
      due_date: dateAt(issuedOffset + days),
      final_invoice: final,
      delivery_notes: notes,
      lines,
      ...amounts,
      ...(discount
        ? {
            cash_discount: {
              ...discount,
              until: dateAt(issuedOffset + discount.days),
              amount: eur(
                text(percentOf(cents(amounts.total.amount), discount.percent)),
              ),
            },
          }
        : {}),
    };
  };
  const billed = (lineId, article, quantity, price, vat = '19', discount) => {
    const gross = BigInt(quantity) * cents(price);
    return {
      line_id: lineId,
      sku: article.sku,
      name: article.name,
      quantity: ea(quantity),
      unit_price: { ...eur(price), per: ea('1') },
      discount_percent: discount ?? null,
      order_discount: eur('0.00'),
      net: eur(text(discount ? gross - percentOf(gross, discount) : gross)),
      vat_percent: vat,
    };
  };
  const note = (shipmentId, number, offset) => ({
    shipment_id: shipmentId,
    delivery_note_number: number,
    shipped_at: instantAt(offset, '10:30:00'),
  });
  const invoices = [
    // Open: the first delivery of SO-00000007, due in three weeks.
    issue(
      'INV-00000004',
      { id: orderId, number: 'SO-00000007' },
      [note(first, 'DN-00000021', -9)],
      [billed(motorLine, motor, '4', '149.00')],
      -9,
      30,
      false,
      snapshot.profile.cash_discount,
    ),
    // Partly paid: the frame kit and sensors of a finished order.
    issue(
      'INV-00000003',
      { id: id(22), number: 'SO-00000002' },
      [note(id(27811), 'DN-00000013', -14)],
      [
        billed(id(23), articles[1], '6', '149.00', '19', '10'),
        billed(id(24), articles[3], '20', '18.50'),
      ],
      -14,
      30,
      true,
      // Its last day is over.
      snapshot.profile.cash_discount,
    ),
    // Overdue: the two motors already shipped from SO-00000005.
    issue(
      'INV-00000002',
      { id: id(27401), number: 'SO-00000005' },
      [note(id(27405), 'DN-00000011', -40)],
      [billed(id(27402), articles[0], '2', '420.00')],
      -40,
      14,
      false,
    ),
    // A second customer: one invoice over 30 and one over 60 days late.
    {
      ...issue(
        'INV-00000005',
        { id: id(27821), number: 'SO-00000011' },
        [note(id(27822), 'DN-00000015', -60)],
        [billed(id(27823), articles[0], '3', '420.00')],
        -59,
        14,
        true,
      ),
      customer: secondCustomer,
    },
    {
      ...issue(
        'INV-00000006',
        { id: id(27831), number: 'SO-00000012' },
        [note(id(27832), 'DN-00000016', -96)],
        [billed(id(27833), articles[3], '40', '18.50')],
        -95,
        30,
        true,
      ),
      customer: secondCustomer,
    },
    // Paid in two transfers.
    issue(
      'INV-00000001',
      { id: id(20), number: 'SO-00000001' },
      [note(id(27812), 'DN-00000010', -60)],
      [billed(id(21), articles[1], '10', '149.00')],
      -60,
      30,
      true,
    ),
  ].sort((a, b) => a.id.localeCompare(b.id));
  const payments = new Map(invoices.map((invoice) => [invoice.id, []]));
  // Payments taken back, by invoice.
  const reversed = new Map();
  // A new company may continue the numbers of its earlier system.
  let firstNumber = 1;
  // Credit notes over a part of an invoice, by invoice.
  const credits = new Map();
  const creditsOf = (invoice) => credits.get(invoice.id) ?? [];
  const sum = (list, amount) =>
    list.reduce((all, entry) => all + amount(entry), 0n);
  /** What came in or was granted as cash discount, less what went back. */
  const received = (invoice) =>
    sum(payments.get(invoice.id), ({ payment, cash_discount: granted }) =>
      payment.refund
        ? -cents(payment.amount.amount)
        : cents(payment.amount.amount) +
          cents(granted?.amount.amount ?? '0.00'),
    );
  const credited = (invoice) =>
    sum(creditsOf(invoice), ({ entry }) => cents(entry.total.amount));
  /** Below zero the customer gets money back. */
  const balance = (invoice) =>
    cents(invoice.total.amount) - credited(invoice) - received(invoice);
  const remaining = (invoice) => {
    const left = balance(invoice);
    return eur(text(left > 0n ? left : 0n));
  };
  const pay = (invoice, amount, offset, reference) => {
    const list = payments.get(invoice.id);
    const before = remaining(invoice);
    list.push({
      payment: {
        command_id: id(
          27700 + Number(invoice.invoice_number.slice(-2)) * 10 + list.length,
        ),
        amount: eur(amount),
        payment_date: dateAt(offset),
        reference,
      },
      recorded_by: actor,
      recorded_at: instantAt(offset, '15:10:00'),
      remaining: eur(text(cents(before.amount) - cents(amount))),
    });
  };
  const byNumber = (number) =>
    invoices.find((invoice) => invoice.invoice_number === number);
  pay(
    byNumber('INV-00000003'),
    '500.00',
    -3,
    'Atlas Handling INV-00000003 Teil 1',
  );
  const paid = byNumber('INV-00000001');
  pay(paid, '1000.00', -35, 'Atlas Handling INV-00000001');
  pay(
    paid,
    text(cents(paid.total.amount) - 100000n),
    -31,
    'Atlas Handling INV-00000001 Rest',
  );

  /** What is left to credit of each line. */
  const creditable = (invoice) =>
    invoice.lines.map((line) => {
      const asked = creditsOf(invoice).flatMap(({ input, entry }) =>
        input.lines
          .filter((own) => own.line_id === line.line_id)
          .map((own) => ({
            quantity: BigInt(own.quantity?.value ?? 0),
            amount: cents(
              entry.lines.find((row) => row.line_id === line.line_id).net
                .amount,
            ),
          })),
      );
      const amount = cents(line.net.amount) - sum(asked, (own) => own.amount);
      const quantity =
        BigInt(line.quantity.value) - sum(asked, (own) => own.quantity);
      return {
        line_id: line.line_id,
        name: line.name,
        ...(quantity > 0n && amount > 0n
          ? { quantity: { ...line.quantity, value: String(quantity) } }
          : {}),
        amount: eur(text(amount)),
      };
    });
  /** The lines and amounts of a credit note, or null when it is too much. */
  const creditedLines = (invoice, asked) => {
    const left = creditable(invoice);
    const lines = asked.map((own) => {
      const line = invoice.lines.find((row) => row.line_id === own.line_id);
      const rest = left.find((row) => row.line_id === own.line_id);
      if (!line || !rest) return null;
      if (own.amount)
        return cents(own.amount.amount) > 0n &&
          cents(own.amount.amount) <= cents(rest.amount.amount)
          ? {
              ...line,
              quantity: { value: '1', unit: 'LS' },
              unit_price: { ...own.amount, per: { value: '1', unit: 'LS' } },
              discount_percent: null,
              net: own.amount,
            }
          : null;
      const pieces = BigInt(own.quantity?.value ?? 0);
      const whole = BigInt(rest.quantity?.value ?? 0);
      if (pieces <= 0n || pieces > whole) return null;
      const share =
        (cents(rest.amount.amount) * pieces * 2n + whole) / (whole * 2n);
      return { ...line, quantity: own.quantity, net: eur(text(share)) };
    });
    return lines.length && lines.every(Boolean) ? lines : null;
  };
  const refuse = (status, code) => ({
    status,
    problem: true,
    json: {
      type: `https://notbs.org/problems/${code}`,
      title: code,
      status,
    },
  });
  const credit = (invoice, body, preview, at = new Date().toISOString()) => {
    const list = creditsOf(invoice);
    const replay = list.find(
      ({ input }) => input.command_id === body?.command_id,
    );
    if (replay && !preview)
      return JSON.stringify(replay.input) === JSON.stringify(body)
        ? ok(replay.entry)
        : refuse(409, 'sales-invoice-credit-conflict');
    const reason = body?.reason;
    const lines =
      typeof reason === 'string' && reason.trim() && reason.length <= 140
        ? creditedLines(invoice, body.lines ?? [])
        : null;
    if (!lines) return refuse(422, 'sales-invoice-credit-invalid');
    const amounts = { lines, ...totals(lines) };
    if (preview) return ok(amounts);
    const count = sum([...credits.values()], (own) => BigInt(own.length));
    const entry = {
      id: body.command_id,
      credit_number: `CAN-${String(count + 1n).padStart(8, '0')}`,
      reason,
      issued_at: at,
      issued_by: actor,
      issued_by_name: actorName,
      letterhead_revision: 1,
      ...amounts,
      remaining: remaining(invoice),
    };
    credits.set(invoice.id, [...list, { input: body, entry }]);
    entry.remaining = remaining(invoice);
    return { status: 201, json: entry };
  };
  /** Still settles the invoice; after a credit note of what is left of it. */
  const discountOf = (invoice) =>
    invoice.cash_discount && balance(invoice) > 0n
      ? {
          ...invoice.cash_discount,
          amount: eur(
            text(
              percentOf(
                cents(invoice.total.amount) - credited(invoice),
                invoice.cash_discount.percent,
              ),
            ),
          ),
        }
      : null;
  const item = (invoice) => {
    const discount = discountOf(invoice);
    const left = remaining(invoice);
    const own = creditsOf(invoice);
    const back = -balance(invoice);
    const status =
      left.amount === '0.00'
        ? 'paid'
        : invoice.due_date < dateAt(0)
          ? 'overdue'
          : left.amount === invoice.total.amount
            ? 'open'
            : 'partly_paid';
    return {
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      order_id: invoice.order_id,
      order_number: invoice.order_number,
      issued_at: invoice.issued_at,
      customer: invoice.customer.name,
      due_date: invoice.due_date,
      total: invoice.total,
      remaining: left,
      status,
      ...(invoice.progress ? { progress: true } : {}),
      ...(own.length
        ? {
            credits: own.map(({ entry }) => ({
              id: entry.id,
              credit_number: entry.credit_number,
              issued_at: entry.issued_at,
              reason: entry.reason,
              total: entry.total,
            })),
            credited: eur(text(credited(invoice))),
          }
        : {}),
      ...(discount ? { cash_discount: discount } : {}),
      ...(back > 0n ? { to_refund: eur(text(back)) } : {}),
    };
  };
  const ok = (json) => ({ status: 200, json });
  const fail = (status, code) => ({ status, json: { code } });
  // One of the ten frame kits came back after the invoice was paid.
  credit(
    paid,
    {
      command_id: id(27980),
      reason: 'Ein Gestell verkratzt geliefert',
      lines: [{ line_id: id(21), quantity: ea('1') }],
    },
    false,
    instantAt(-20),
  );
  // Receivables as Sales answers them (sales-v1 4.15.0, core#805).
  const openItem = (invoice) => {
    const row = item(invoice);
    return {
      invoice_id: invoice.id,
      direction: 'receivable',
      document_number: invoice.invoice_number,
      partner_name: invoice.customer.name,
      invoice_date: invoice.issued_at.slice(0, 10),
      due_date: invoice.due_date,
      overdue_days: overdueDays(invoice.due_date),
      total: invoice.total,
      open_amount: row.remaining,
      status: row.status,
      order_id: invoice.order_id,
      order_number: invoice.order_number,
    };
  };
  const exportRow = (invoice) => ({
    invoice_id: invoice.id,
    document_number: invoice.invoice_number,
    partner_name: invoice.customer.name,
    date: invoice.issued_at.slice(0, 10),
    gross: invoice.total.amount,
    ...(invoice.progress ? { tax_case: 'progress_19' } : {}),
  });
  const lastMonth = invoices.filter(
    (invoice) =>
      invoice.issued_at.slice(0, 7) ===
      earlierRun({ rows: [], actor: {} }).from.slice(0, 7),
  );
  const exports = createExportLog({
    label: 'Ausgangsrechnungen',
    side: 'S',
    actor: { id: actor, name: actorName },
    inPeriod: (from, to) =>
      invoices
        .filter((invoice) => {
          const issued = invoice.issued_at.slice(0, 10);
          return from <= issued && issued <= to;
        })
        .map(exportRow),
    // Granted cash discounts, by the invoice they reduce.
    discounts: (from, to) =>
      invoices.flatMap((invoice) =>
        payments.get(invoice.id).some((entry) => {
          const day = entry.recorded_at.slice(0, 10);
          return entry.cash_discount && from <= day && day <= to;
        })
          ? [invoice.invoice_number]
          : [],
      ),
    extra: () => ({}),
    seed: lastMonth.length
      ? [
          earlierRun({
            id: id(27950),
            side: 'S',
            rows: lastMonth.map(exportRow),
            actor: { id: id(9901), name: 'Jonas Weber' },
            settings: {
              advisor_number: '1234567',
              client_number: '10001',
              partner_account: '10000',
              accounts: { 19: '8400', 7: '8300' },
            },
          }),
        ]
      : [],
  });
  const commands = new Map();
  /** What progress invoices of an order billed and no invoice took off. */
  const openProgress = (order) =>
    invoices
      .filter((own) => own.order_id === order && own.progress)
      .flatMap((own) => {
        const taken = sum(
          invoices.flatMap((later) => later.deductions ?? []),
          (deduction) =>
            deduction.invoice_id === own.id ? cents(deduction.net.amount) : 0n,
        );
        const credits = sum(creditsOf(own), ({ entry }) =>
          cents(entry.net.amount),
        );
        const left = cents(own.net.amount) - taken - credits;
        return left > 0n ? [{ own, left }] : [];
      });
  /** Takes the progress invoices off an invoice, oldest first. */
  const deduct = (invoice) => {
    let work = cents(invoice.net.amount);
    const deductions = [];
    for (const { own, left } of openProgress(invoice.order_id)) {
      const net = left < work ? left : work;
      if (net === 0n) continue;
      work -= net;
      const { taxes, ...amounts } = totals([
        { net: eur(text(net)), vat_percent: own.lines[0].vat_percent },
      ]);
      deductions.push({
        invoice_id: own.id,
        invoice_number: own.invoice_number,
        issued_at: own.issued_at,
        taxes,
        ...amounts,
      });
    }
    if (!deductions.length) return invoice;
    const less = (key) =>
      eur(
        text(
          cents(invoice[key].amount) -
            sum(deductions, (own) => cents(own[key].amount)),
        ),
      );
    const [tax] = invoice.taxes;
    return {
      ...invoice,
      deductions,
      taxes: [{ ...tax, taxable: less('net'), amount: less('vat') }],
      net: less('net'),
      vat: less('vat'),
      total: less('total'),
      ...(invoice.cash_discount
        ? {
            cash_discount: {
              ...invoice.cash_discount,
              amount: eur(
                text(
                  percentOf(
                    cents(less('total').amount),
                    invoice.cash_discount.percent,
                  ),
                ),
              ),
            },
          }
        : {}),
    };
  };
  /** A part of an order in one line; null when it is more than is left. */
  const progressLine = (order, { percent, amount }, vat) => {
    const whole = sum(order.lines, (line) => cents(line.net.amount));
    const billedBefore = sum(
      invoices.filter((own) => own.order_id === order.id && !own.progress),
      (own) => sum(own.lines, (line) => cents(line.net.amount)),
    );
    const ahead = sum(openProgress(order.id), ({ left }) => left);
    const net = percent ? percentOf(whole, percent) : cents(amount.amount);
    if (net <= 0n || net > whole - billedBefore - ahead) return null;
    const flat = { value: '1', unit: 'LS' };
    return {
      line_id: order.lines[0].id,
      name: percent ? `Abschlag ${percent.replace('.', ',')} %` : 'Abschlag',
      quantity: flat,
      unit_price: { ...eur(text(net)), per: flat },
      discount_percent: null,
      order_discount: eur('0.00'),
      net: eur(text(net)),
      vat_percent: vat,
    };
  };
  // Half of the sensors was billed before they shipped.
  const ahead = {
    ...issue(
      'INV-00000007',
      { id: orderId, number: 'SO-00000007' },
      [],
      [progressLine(order, { amount: eur('90.00') }, '19')],
      -5,
      14,
      false,
    ),
    progress: { amount: eur('90.00') },
  };
  invoices.push(ahead);
  payments.set(ahead.id, []);

  /** `find` gives another order of the sandbox for a progress invoice. */
  const issueFor = (path, body, find) => {
    const orderPath =
      /^\/v1\/sales\/orders\/([^/]+)\/invoices(:preview)?$/.exec(path);
    const preview = !!orderPath[2];
    const ordered =
      orderPath[1] === orderId ? entry : body?.progress && find(orderPath[1]);
    if (!ordered) return fail(404, 'not_found');
    if (
      typeof body?.command_id !== 'string' ||
      (body.shipment_ids !== undefined && !Array.isArray(body.shipment_ids)) ||
      (body.cash_discount &&
        !(body.cash_discount.days <= (body.payment_days ?? 30))) ||
      (body.vat_rates !== undefined && !Array.isArray(body.vat_rates))
    )
      return fail(400, 'invalid_command');
    const replay = commands.get(body.command_id);
    if (replay && !preview)
      return JSON.stringify(replay.body) === JSON.stringify(body)
        ? ok(replay.invoice)
        : fail(409, 'command_reused');
    if (body.expected_revision !== ordered.order.revision)
      return fail(409, 'stale_revision');
    const usual = ordered.order.customer.profile?.cash_discount ?? null;
    const days = body.payment_days ?? 30;
    const discount =
      body.cash_discount === undefined
        ? usual && usual.days <= days
          ? usual
          : null
        : body.cash_discount;
    const number = `INV-${String(invoices.length + 1).padStart(8, '0')}`;
    const finish = (invoice) => {
      const left =
        invoice.final_invoice &&
        sum(openProgress(invoice.order_id), (own) => own.left) -
          sum(invoice.deductions ?? [], (own) => cents(own.net.amount));
      if (preview) {
        const earlier =
          invoice.final_invoice &&
          invoices.findLast(
            (own) => own.final_invoice && own.order_id === invoice.order_id,
          );
        const {
          id: _id,
          invoice_number: _number,
          order_id: _order,
          order_number: _orderNumber,
          issued_at: _at,
          issued_by: _by,
          letterhead_revision: _letterhead,
          customer: _customer,
          delivery_notes: _notes,
          ...amounts
        } = invoice;
        return ok({
          prices_include_vat: false,
          ...amounts,
          seller_missing: [],
          e_invoice_missing: [],
          hints: [],
          ...(earlier
            ? {
                earlier_final: {
                  invoice_id: earlier.id,
                  invoice_number: earlier.invoice_number,
                  issued_at: earlier.issued_at,
                },
              }
            : {}),
          ...(left ? { progress_left: eur(text(left)) } : {}),
        });
      }
      if (left) return refuse(409, 'sales-progress-left');
      invoices.push(invoice);
      invoices.sort((a, b) => a.id.localeCompare(b.id));
      payments.set(invoice.id, []);
      commands.set(body.command_id, { body, invoice });
      return { status: 201, json: invoice };
    };
    if (body.progress) {
      const line = progressLine(
        ordered.order,
        body.progress,
        body.vat_rates?.[0]?.percent ?? '19',
      );
      if (!line) return refuse(422, 'sales-invoice-invalid');
      return finish({
        ...issue(
          number,
          { id: ordered.order.id, number: ordered.order_number },
          [],
          [line],
          0,
          days,
          false,
          discount,
        ),
        id: body.command_id,
        issued_at: new Date().toISOString(),
        progress: body.progress,
      });
    }
    const taken = new Set(
      invoices.flatMap((invoice) =>
        invoice.delivery_notes.map((item) => item.shipment_id),
      ),
    );
    // Without notes Sales bills every note not billed yet (core#855).
    const wanted = body.shipment_ids?.length
      ? body.shipment_ids
      : order.fulfillment.shipments
          .map((item) => item.shipment_id)
          .filter((id) => !taken.has(id));
    if (!wanted.length) return fail(422, 'nothing_to_bill');
    const chosen = order.fulfillment.shipments.filter((item) =>
      wanted.includes(item.shipment_id),
    );
    if (chosen.length !== wanted.length) return fail(422, 'unknown_delivery');
    if (chosen.some((item) => taken.has(item.shipment_id)))
      return fail(409, 'already_billed');
    const lineIds = [
      ...new Set(chosen.flatMap((item) => item.lines.map((l) => l.line_id))),
    ];
    const rates = body.vat_rates ?? [];
    // A line without a rate takes the article's rate.
    const rate = (lineId) =>
      rates.find((item) => item.line_id === lineId)?.percent ?? '19';
    if (
      rates.some((item) => !lineIds.includes(item.line_id)) ||
      lineIds.some(
        (lineId) => !/^(?:100|[1-9]?[0-9])$/.test(rate(lineId) ?? ''),
      )
    )
      return fail(422, 'invalid_vat');
    if (
      body.payment_days !== undefined &&
      (!Number.isInteger(body.payment_days) ||
        body.payment_days < 0 ||
        body.payment_days > 365)
    )
      return fail(422, 'invalid_terms');
    const lines = lineIds.map((lineId) => {
      const own = order.lines.find((item) => item.id === lineId);
      const quantity = chosen
        .flatMap((item) => item.lines)
        .filter((item) => item.line_id === lineId)
        .reduce((sum, item) => sum + BigInt(item.quantity.value), 0n);
      return billed(
        lineId,
        own,
        String(quantity),
        own.unit_price.amount,
        rate(lineId),
      );
    });
    const final = order.fulfillment.shipments.every(
      (item) => taken.has(item.shipment_id) || chosen.includes(item),
    );
    return finish({
      ...deduct(
        issue(
          number,
          { id: orderId, number: entry.order_number },
          chosen.map((item) => ({
            shipment_id: item.shipment_id,
            delivery_note_number: item.delivery_note_number,
            shipped_at: item.shipped_at,
          })),
          lines,
          0,
          days,
          final,
          discount,
        ),
      ),
      id: body.command_id,
      issued_at: new Date().toISOString(),
    });
  };

  /** The invoice this command issued before. */
  const replay = (body) => {
    const before = commands.get(body?.command_id);
    if (!before) return null;
    return JSON.stringify(before.body) === JSON.stringify(body)
      ? ok(before.invoice)
      : refuse(409, 'sales-invoice-command-in-use');
  };
  /** An invoice for services without an order, as the recurring invoices
   * price them. */
  const direct = ({
    command,
    body,
    preview,
    at = new Date().toISOString(),
    buyer,
    period,
    reference,
    lines,
  }) => {
    const known = [snapshot, secondCustomer].find(({ id }) => id === buyer.id);
    const profile = {
      ...(known ?? snapshot).profile,
      ...buyer.profile,
    };
    const days = body.payment_days ?? profile.payment_days ?? 14;
    const usual = profile.cash_discount;
    const discount =
      body.cash_discount === undefined
        ? usual?.days <= days
          ? usual
          : null
        : body.cash_discount;
    if (
      !Number.isInteger(days) ||
      days < 0 ||
      days > 365 ||
      discount?.days > days ||
      (period && !(period.from <= period.to))
    )
      return refuse(422, 'sales-invoice-invalid');
    const rows = lines.map(({ off, ...line }) => {
      const chosen = body.vat_rates?.find(
        ({ line_id }) => line_id === line.line_id,
      );
      const part = (cents(line.net.amount) * off + 5000n) / 10000n;
      return {
        line_id: line.line_id,
        ...(line.sku ? { sku: line.sku } : {}),
        name: line.name,
        quantity: line.quantity,
        unit_price: line.unit_price,
        discount_percent: line.discount_percent ?? null,
        order_discount: eur(text(part)),
        net: eur(text(cents(line.net.amount) - part)),
        vat_percent: chosen?.percent ?? '19',
        ...(chosen?.tax_case ? { tax_case: chosen.tax_case } : {}),
        performed_at: at,
        ...(line.text ? { text: line.text } : {}),
      };
    });
    const amounts = totals(rows);
    const offset = Math.round((Date.parse(at) - Date.now()) / day);
    const terms = {
      ...amounts,
      lines: rows,
      payment_days: days,
      due_date: dateAt(offset + days),
      final_invoice: true,
      direct: true,
      prices_include_vat: false,
      ...(period ? { service_period: period } : {}),
      ...(discount
        ? {
            cash_discount: {
              ...discount,
              until: dateAt(offset + discount.days),
              amount: eur(
                text(percentOf(cents(amounts.total.amount), discount.percent)),
              ),
            },
          }
        : {}),
    };
    if (preview)
      return ok({
        ...terms,
        seller_missing: [],
        e_invoice_missing: [],
        hints: [],
      });
    const number = String(invoices.length + 1);
    const invoice = {
      ...terms,
      id: command,
      invoice_number: `INV-${number.padStart(8, '0')}`,
      order_id: id(28100 + Number(number)),
      order_number: `SO-${String(900 + Number(number)).padStart(8, '0')}`,
      ...(reference ? { customer_reference: reference } : {}),
      issued_at: at,
      issued_by: actor,
      issued_by_name: actorName,
      letterhead_revision: 1,
      customer: {
        ...snapshot,
        id: buyer.id,
        code: buyer.code,
        name: buyer.name,
        profile,
      },
      delivery_notes: [],
    };
    invoices.push(invoice);
    invoices.sort((a, b) => a.id.localeCompare(b.id));
    payments.set(invoice.id, []);
    commands.set(command, { body, invoice });
    return { status: 201, json: invoice };
  };

  const record = (invoice, body) => {
    const list = payments.get(invoice.id);
    const replay = list.find(
      (entry) => entry.payment.command_id === body?.command_id,
    );
    if (replay)
      return JSON.stringify(replay.payment) === JSON.stringify(body)
        ? ok(replay)
        : { status: 409, json: { code: 'command_reused' } };
    const amount = body?.amount?.amount;
    const reference = typeof body?.reference === 'string' ? body.reference : '';
    if (
      typeof body?.command_id !== 'string' ||
      body?.amount?.currency !== 'EUR' ||
      !/^(?:0|[1-9]\d{0,17})\.\d{2}$/.test(amount ?? '') ||
      amount === '0.00' ||
      typeof body.payment_date !== 'string' ||
      body.payment_date > dateAt(0) ||
      !reference ||
      reference.length > 140 ||
      reference.trim() !== reference
    )
      return { status: 422, json: { code: 'invalid_payment' } };
    const most = body.refund ? -balance(invoice) : balance(invoice);
    if (cents(amount) > most)
      return refuse(409, 'sales-payment-exceeds-balance');
    const discount = body.cash_discount ? discountOf(invoice) : null;
    const short = most - cents(amount);
    if (body.cash_discount) {
      if (!discount || short <= 0n || short > cents(discount.amount.amount))
        return refuse(409, 'sales-payment-exceeds-balance');
      if (body.payment_date > discount.until && !body.late_cash_discount)
        return refuse(409, 'sales-cash-discount-late');
    }
    const net = percentOf(short * 10000n, '84.0336134453782') / 10000n;
    const saved = {
      payment: body,
      recorded_by: actor,
      recorded_at: new Date().toISOString(),
      remaining: remaining(invoice),
      ...(discount
        ? {
            cash_discount: {
              amount: eur(text(short)),
              taxes: [
                {
                  percent: '19',
                  taxable: eur(text(net)),
                  amount: eur(text(short - net)),
                },
              ],
            },
          }
        : {}),
    };
    list.push(saved);
    saved.remaining = remaining(invoice);
    return ok(saved);
  };

  const ledger = (invoice) => {
    const taken = reversed.get(invoice.id);
    return {
      item: item(invoice),
      payments: payments.get(invoice.id),
      ...(taken ? { reversed: taken } : {}),
    };
  };
  const reverse = (invoice, paymentId, body) => {
    const taken = reversed.get(invoice.id) ?? [];
    const before = taken.find((entry) => entry.id === body?.command_id);
    if (before)
      return before.entry.payment.command_id === paymentId &&
        before.reason === body.reason
        ? ok(ledger(invoice))
        : fail(409, 'command_reused');
    const reason = body?.reason;
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 140)
      return fail(422, 'invalid_reason');
    const list = payments.get(invoice.id);
    const at = list.findIndex((own) => own.payment.command_id === paymentId);
    if (at < 0) return fail(404, 'not_found');
    const [entry] = list.splice(at, 1);
    for (const later of list.slice(at))
      later.remaining = eur(
        text(
          cents(later.remaining.amount) + cents(entry.payment.amount.amount),
        ),
      );
    reversed.set(invoice.id, [
      ...taken,
      {
        id: body.command_id,
        entry,
        reason,
        reversed_at: new Date().toISOString(),
        reversed_by: actor,
        reversed_by_name: actorName,
      },
    ]);
    return ok(ledger(invoice));
  };
  const numbers = (method, body, empty) => {
    if (method === 'PUT') {
      if (!empty) return fail(409, 'numbers_started');
      if (!(Number.isInteger(body?.next) && body.next > 0 && body.next < 1e8))
        return fail(422, 'invalid_number');
      firstNumber = body.next;
    }
    const next = empty ? firstNumber : invoices.length + 1;
    return ok({
      next_number: `INV-${String(next).padStart(8, '0')}`,
      next,
      changeable: empty,
    });
  };

  const handle = (method, path, query, body, { empty, find }) => {
    if (path === numbersPath) return numbers(method, body, empty);
    if (method === 'POST' && /\/invoices(?::preview)?$/.test(path))
      return empty ? fail(404, 'not_found') : issueFor(path, body, find);
    const visible = empty ? [] : invoices;
    if (path === exportsRoot || path.startsWith(`${exportsRoot}/`))
      return empty && method === 'GET' && path === exportsRoot
        ? ok({ items: [] })
        : exports.handle(method, path.slice(exportsRoot.length), query, body);
    if (method === 'GET' && path === '/v1/sales/invoices/open-items')
      return ok(
        openItemsAnswer(
          visible
            .filter((invoice) => item(invoice).status !== 'paid')
            .map(openItem),
          query,
        ),
      );
    if (method === 'GET' && path === '/v1/sales/invoices') {
      const after = query.get('after') ?? '';
      const limit = Number(query.get('limit') ?? 25);
      const unpaid = query.get('unpaid') === 'true';
      const overdue = query.get('overdue') === 'true';
      const paid = query.get('paid') === 'true';
      const matches = visible
        .map(item)
        .filter(
          (row) =>
            row.invoice_id > after &&
            (!unpaid || row.status !== 'paid') &&
            (!paid || row.status === 'paid') &&
            (!overdue || row.status === 'overdue'),
        );
      if (query.get('count_only') === 'true')
        return ok({ items: [], next_after: null, count: matches.length });
      const page = matches.slice(0, limit);
      return ok({
        items: page,
        next_after:
          matches.length > page.length ? page.at(-1).invoice_id : null,
      });
    }
    const byNumberPath = /^\/v1\/sales\/invoices\/by-number\/([^/]+)$/.exec(
      path,
    );
    if (byNumberPath) {
      const found = visible.find(
        (invoice) => invoice.invoice_number === byNumberPath[1],
      );
      return found ? ok(found) : fail(404, 'not_found');
    }
    const reversal =
      /^\/v1\/sales\/invoices\/([^/]+)\/payments\/([^/]+)\/reversal$/.exec(
        path,
      );
    const wrong = reversal && visible.find((own) => own.id === reversal[1]);
    if (wrong && method === 'POST') return reverse(wrong, reversal[2], body);
    const match =
      /^\/v1\/sales\/invoices\/([^/]+)(?:\/(payments|pdf|xml|credits(?::preview)?|credits\/[^/]+\/(?:pdf|xml)))?$/.exec(
        path,
      );
    const invoice = match && visible.find((entry) => entry.id === match[1]);
    if (!invoice) return fail(404, 'not_found');
    const [, , action] = match;
    if (action === 'credits' && method === 'GET')
      return ok({
        items: creditsOf(invoice).map(({ entry }) => entry),
        creditable: creditable(invoice),
      });
    if (action === 'credits' || action === 'credits:preview')
      return credit(invoice, body, action !== 'credits');
    if (action?.startsWith('credits/')) {
      const [, creditId, file] = action.split('/');
      const entry = creditsOf(invoice).find(
        (own) => own.entry.id === creditId,
      )?.entry;
      if (!entry) return fail(404, 'not_found');
      const name = entry.credit_number;
      return file === 'pdf'
        ? {
            pdf: syntheticPdf([
              `Credit note ${name} for ${invoice.invoice_number} (synthetic)`,
              entry.reason,
              '',
              `Total EUR ${entry.total.amount}`,
            ]),
            name,
          }
        : {
            xml: [
              '<?xml version="1.0" encoding="UTF-8"?>',
              '<!-- Synthetic sandbox file, not a valid e-invoice. -->',
              `<CreditNote><ID>${name}</ID></CreditNote>`,
              '',
            ].join('\n'),
            name,
          };
    }
    if (action === 'payments')
      return method === 'POST' ? record(invoice, body) : ok(ledger(invoice));
    if (action === 'pdf')
      return {
        pdf: syntheticPdf([
          `${invoice.direct ? 'Invoice' : invoice.progress ? 'Progress invoice' : invoice.final_invoice ? 'Final invoice' : 'Partial invoice'} ${invoice.invoice_number} (synthetic)`,
          `${invoice.customer.code} - ${invoice.customer.name}`,
          `Order ${invoice.order_number}, due ${invoice.due_date}`,
          '',
          ...invoice.lines.map(
            (row) =>
              `${row.sku ?? row.name}  ${row.quantity.value} ${row.quantity.unit} x EUR ${row.unit_price.amount} = EUR ${row.net.amount}  VAT ${row.vat_percent} %`,
          ),
          '',
          `Net EUR ${invoice.net.amount}`,
          `VAT EUR ${invoice.vat.amount}`,
          `Total EUR ${invoice.total.amount}`,
        ]),
        name: invoice.invoice_number,
      };
    if (action === 'xml')
      return {
        xml: [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">',
          '  <!-- Synthetic sandbox file, not a valid e-invoice. -->',
          `  <rsm:ExchangedDocument><ram:ID>${invoice.invoice_number}</ram:ID></rsm:ExchangedDocument>`,
          `  <ram:GrandTotalAmount>${invoice.total.amount}</ram:GrandTotalAmount>`,
          '</rsm:CrossIndustryInvoice>',
          '',
        ].join('\n'),
        name: invoice.invoice_number,
      };
    return ok(invoice);
  };
  // Inventory's view of the two deliveries, read by the shipping section.
  const shipments = () => ({
    sales_order_id: orderId,
    lines: order.fulfillment.lines.map(
      ({ line_id, ordered, shipped, open }) => ({
        line_id,
        sku: order.lines.find((item) => item.id === line_id).sku,
        product_revision: 'A',
        ordered,
        shipped,
        ready: ea('0'),
        outstanding: open,
      }),
    ),
    shipments: order.fulfillment.shipments.map((delivery) => ({
      ...delivery,
      sales_order_id: orderId,
      lines: delivery.lines.map((item) => ({
        ...item,
        ordered: order.fulfillment.lines.find(
          (row) => row.line_id === item.line_id,
        ).ordered,
      })),
    })),
  });
  return {
    entry,
    handle,
    direct,
    replay,
    shipments,
    shipmentsPath: `/v1/inventory/sales-orders/${orderId}/shipments`,
  };
}
