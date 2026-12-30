import { syntheticPdf } from './quotations.mjs';

// The order flow board and order files (core#821, ui#520) for a
// company with its own production: twelve customer orders across the
// stages Sales reports, three at risk and one blocked, with merged timelines
// from Sales, Procurement, Inventory (goods receipts) and Documents (mail and
// linked documents), and the next step Sales suggests (core#835). Dates
// follow today. Names, addresses and numbers are synthetic.
const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const eur = (amount) => ({ amount, currency: 'EUR' });
const ea = (value) => ({ value, unit: 'EA' });
const people = {
  jonas: { id: id(52001), name: 'Jonas Weber' },
  mira: { id: id(52002), name: 'Mira Okafor' },
  tilda: { id: id(52003), name: 'Tilda Sommer' },
  ravi: { id: id(52004), name: 'Ravi Kessler' },
};
const supplier = 'Talgrund Antriebstechnik';
const supplierMail = 'auftrag@talgrund-antriebe.example';

const stages = [
  ['received', 'Order received'],
  ['procurement', 'Procurement'],
  ['production', 'Production'],
  ['inspection', 'Inspection'],
  ['shipment', 'Shipment'],
  ['invoicing', 'Invoicing'],
  ['payment', 'Payment'],
  ['done', 'Done'],
].map(([stage, text]) => ({
  id: stage,
  key: `sales-order.stage.${stage}`,
  text,
}));

// number, customer, article, stage, due in days, price, pieces, progress.
// Who took a step over comes from the task scenario (core#826).
const plan = [
  [null, 'Ostweg Anlagenbau', 'Hubachse HZ-200', 'received', 9, '6120.00', 1],
  [
    null,
    'Quellbach Automation',
    'Servoantrieb 48 V',
    'received',
    10,
    '1890.00',
    4,
  ],
  [
    'SO-00000141',
    'Silberau Systeme',
    'Drehtisch DT-400',
    'procurement',
    6,
    '11250.00',
    1,
  ],
  [
    'SO-00000142',
    'Mühlgrund Maschinenbau',
    'Linearachse LA-800',
    'procurement',
    4,
    '8450.00',
    1,
    [8, 12],
  ],
  [
    'SO-00000143',
    'Brückfeld Metall',
    'Spannmodul SM-60',
    'procurement',
    11,
    '2380.00',
    6,
    [5, 6],
  ],
  [
    'SO-00000144',
    'Nordhafen Robotik',
    'Ventilinsel VI-12',
    'procurement',
    8,
    '3960.00',
    2,
    [3, 4],
  ],
  [
    'SO-00000145',
    'Feldkamp Montagetechnik',
    'Greifmodul GM-40',
    'production',
    12,
    '5240.00',
    2,
    [8, 12],
  ],
  [
    'SO-00000146',
    'Rosenhain Technik',
    'Rollenförderer RF-3',
    'production',
    19,
    '14700.00',
    1,
  ],
  [
    'SO-00000147',
    'Wendlinger Handling',
    'Portalachse PA-2',
    'inspection',
    -1,
    '9980.00',
    1,
  ],
  [
    'SO-00000148',
    'Lindwerk Automation',
    'Servogreifer SG-25',
    'inspection',
    25,
    '4410.00',
    3,
  ],
  [
    'SO-00000149',
    'Kestrel Fördersysteme',
    'Förderband FB-1200',
    'shipment',
    27,
    '7320.00',
    1,
  ],
  [
    'SO-00000150',
    'Talheim Robotik',
    'Montagekit MK-7',
    'shipment',
    28,
    '1260.00',
    10,
  ],
];

const day = (offset, time = '00:00') => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return `${date.toISOString().slice(0, 10)}T${time}:00Z`;
};
const date = (offset) => day(offset).slice(0, 10);
const ref = (kind, recordId, number) =>
  number ? { kind, id: recordId, number } : { kind, id: recordId };
const pdf = (name, href) => ({ name, media_type: 'application/pdf', href });

function entry(record, fact, at, source, key, params, text, extra = {}) {
  return {
    id: `${record.kind}:${record.id}:${fact}`,
    at,
    record,
    source,
    title: { key, params, text },
    refs: [],
    attachments: [],
    severity: 'info',
    ...extra,
  };
}

/** `extra()` adds orders another scenario owns, read on every request:
 * `{ order, record, item, entries }` (late supplier part, core#854). */
export function createOrderBoardScenario(
  assignee = () => undefined,
  extra = () => [],
) {
  const withAssignee = (item) => {
    const person = assignee(item.record);
    return person ? { ...item, assignee: person } : item;
  };
  const orders = plan.map(
    ([number, name, article, stage, dueIn, price, pieces, progress], index) => {
      const orderId = id(52100 + index);
      const lineId = id(52200 + index);
      const net = (Number(price) * pieces).toFixed(2);
      const order = {
        id: orderId,
        customer: {
          id: id(52300 + index),
          code: `CUS-${String(index + 41).padStart(3, '0')}`,
          name,
        },
        status: number ? 'confirmed' : 'draft',
        revision: number ? 2 : 1,
        currency: 'EUR',
        lines: [
          {
            id: lineId,
            name: article,
            sku: `NM-${article.split(' ').at(-1)}`,
            product_revision: 'A',
            quantity: ea(String(pieces)),
            unit_price: { ...eur(price), per: ea('1') },
            net: eur(net),
          },
        ],
        subtotal: eur(net),
        total: eur(net),
        delivery_date: date(dueIn),
      };
      const record = ref('sales-order', orderId, number);
      const item = {
        record,
        title: name,
        subtitle: article,
        stage,
        severity: 'ok',
        reasons: [],
        due: date(dueIn),
        ...(progress
          ? { progress: { done: progress[0], total: progress[1] } }
          : {}),
        file: `/v1/sales/orders/${orderId}/file`,
      };
      return { number, order, record, item, index };
    },
  );
  const byNumber = (number) => orders.find((order) => order.number === number);

  // SO-00000142 waits for a motor that arrives after its delivery date and
  // has one part neither in stock nor ordered.
  const blocked = byNumber('SO-00000142');
  const motorOrder = ref('order-purchase-order', id(52401), 'PO-00000071');
  const sensorOrder = ref('order-purchase-order', id(52402), 'PO-00000072');
  const quotation = ref('sales-quotation', id(52403), 'SQ-00000031');
  blocked.item.severity = 'blocked';
  blocked.item.reasons = [
    {
      severity: 'blocked',
      key: 'sales-order.reason.missing-parts',
      params: { parts: '1' },
      text: '1 articles are neither in stock nor ordered',
    },
    {
      severity: 'at_risk',
      key: 'sales-order.reason.supply-after-due',
      params: {
        purchase_order: motorOrder.number,
        supply_date: date(6),
        due_date: date(4),
      },
      text: `Purchase order ${motorOrder.number} arrives ${date(6)} after the delivery date ${date(4)}`,
      record: motorOrder,
    },
  ];
  blocked.item.next_step = {
    key: 'sales-order.next.order-part',
    params: { sku: 'NM-ES-12', missing: '2', more_parts: '0' },
    text: 'Order 2 x NM-ES-12: nobody reserved or ordered it yet; create the purchase order from the purchase proposal',
  };
  // Nobody could look whether the parts of this one come in time.
  const unchecked = byNumber('SO-00000143');
  unchecked.item.due_unchecked = true;
  unchecked.item.reasons = [
    {
      severity: 'ok',
      key: 'sales-order.reason.date-unchecked',
      params: {},
      text: 'Whether the delivery date holds could not be checked',
    },
  ];
  const atRisk = byNumber('SO-00000144');
  const valveOrder = ref('order-purchase-order', id(52404), 'PO-00000073');
  atRisk.item.severity = 'at_risk';
  atRisk.item.reasons = [
    {
      severity: 'at_risk',
      key: 'sales-order.reason.supply-after-due',
      params: {
        purchase_order: valveOrder.number,
        supply_date: date(10),
        due_date: date(8),
      },
      text: `Purchase order ${valveOrder.number} arrives ${date(10)} after the delivery date ${date(8)}`,
      record: valveOrder,
    },
  ];
  atRisk.item.next_step = {
    key: 'sales-order.next.expedite-purchase-order',
    params: {
      purchase_order: valveOrder.number,
      supplier: 'Vellmar Pneumatik',
      supply_date: date(10),
      due_date: date(8),
    },
    text: `Ask Vellmar Pneumatik to deliver ${valveOrder.number} by ${date(8)} instead of ${date(10)}, or agree a later delivery date with the customer`,
    record: valveOrder,
  };
  const work = byNumber('SO-00000145');
  work.item.severity = 'at_risk';
  work.item.reasons = [
    {
      severity: 'at_risk',
      key: 'sales-order.reason.work-after-due',
      params: { ready_date: date(14), due_date: date(12) },
      text: `The work ends on ${date(14)}, too late for the delivery date ${date(12)}`,
    },
  ];
  work.item.next_step = {
    key: 'sales-order.next.advance-work',
    params: { ready_date: date(14), due_date: date(12) },
    text: `Bring the work forward, or agree a later delivery date with the customer: it ends on ${date(14)}, delivery is on ${date(12)}`,
  };
  const late = byNumber('SO-00000147');
  late.item.severity = 'at_risk';
  late.item.reasons = [
    {
      severity: 'at_risk',
      key: 'sales-order.reason.late',
      params: { due_date: date(-1) },
      text: `Delivery date ${date(-1)} has passed`,
    },
  ];
  late.item.next_step = {
    key: 'sales-order.next.agree-date',
    params: { due_date: date(-1) },
    text: `Agree a new delivery date with the customer; ${date(-1)} has passed`,
  };
  // The stage's own step where nothing is pressing, as Sales derives it.
  const stageSteps = {
    received: ['confirm', 'Confirm the order'],
    production: [
      'finish-work',
      'Build the order and report the finished pieces',
    ],
    shipment: ['ship', 'Ship the order: every part is there'],
  };
  for (const { item } of orders) {
    const step = stageSteps[item.stage];
    if (step && !item.next_step)
      item.next_step = {
        key: `sales-order.next.${step[0]}`,
        params: {},
        text: step[1],
      };
  }

  const mail = (n) => id(52500 + n);
  const files = new Map();
  for (const { number, order, record, index } of orders) {
    const customerMail = `einkauf@kunde-${index + 41}.example`;
    const requestMail = ref('mail', mail(index * 3));
    const orderMail = ref('mail', mail(index * 3 + 1));
    const entries = [
      entry(
        requestMail,
        'received',
        day(-12 + (index % 3), '08:40'),
        'mail',
        'mail.received',
        {
          from: customerMail,
          to: 'vertrieb@novamotion.example',
          subject: `Anfrage ${order.lines[0].name}`,
        },
        `Mail from ${customerMail}: Anfrage ${order.lines[0].name}`,
        { refs: [record] },
      ),
      entry(
        orderMail,
        'received',
        day(-4 - (index % 3), '08:10'),
        'mail',
        'mail.received',
        {
          from: customerMail,
          to: 'vertrieb@novamotion.example',
          subject: `Bestellung ${order.lines[0].name}`,
        },
        `Mail from ${customerMail}: Bestellung ${order.lines[0].name}`,
        {
          refs: [record],
          attachments: [
            pdf(
              `Bestellung-${4400 + index}.pdf`,
              `/v1/documents/mail/${orderMail.id}/attachments/0`,
            ),
          ],
        },
      ),
      entry(
        record,
        'created',
        day(-4 - (index % 3), '09:05'),
        'user',
        'sales-order.created',
        {},
        'Order drafted',
        { actor: people.jonas },
      ),
    ];
    if (number)
      entries.push(
        entry(
          record,
          'confirmed',
          day(-3 - (index % 3), '09:20'),
          'user',
          'sales-order.confirmed',
          { number },
          `Order ${number} confirmed`,
          {
            actor: people.jonas,
            attachments: [
              pdf(`${number}.pdf`, `/v1/sales/orders/${order.id}/pdf`),
            ],
          },
        ),
      );
    files.set(order.id, { record, entries, links: [] });
  }

  // The blocked order's file in full: request, quotation, order, the
  // assistant's purchase proposal, the purchase orders, the supplier's
  // confirmation with a later date and the mails in between.
  const file = files.get(blocked.order.id);
  const quoteMail = ref('mail', mail(90));
  const poMail = ref('mail', mail(91));
  const confirmationMail = ref('mail', mail(92));
  const customerMail = 'einkauf@muehlgrund.example';
  const receipt = ref('goods-receipt', id(52405));
  const signed = ref('document', id(52406));
  const specification = ref('document', id(52407));
  const documentEntry = (document, fact, at, key, params, text, actor) =>
    entry(document, fact, at, 'document', key, params, text, {
      actor,
      refs: [blocked.record],
      attachments: [
        {
          name: params.file_name,
          media_type: 'application/pdf',
          document_id: document.id,
        },
      ],
    });
  file.entries = [
    entry(
      receipt,
      'received',
      day(0, '11:20'),
      'user',
      'goods-receipt.received',
      {
        purchase_order: sensorOrder.number,
        lines: '4 x NM-SENSOR-PX',
        complete: 'true',
        reserved: '4',
      },
      `Goods received for ${sensorOrder.number}: 4 x NM-SENSOR-PX`,
      { actor: people.ravi, refs: [sensorOrder, blocked.record] },
    ),
    documentEntry(
      specification,
      'version:2',
      day(-1, '15:45'),
      'document.revised',
      {
        title: 'Technische Spezifikation LA-800',
        file_name: 'spezifikation-la-800-v2.pdf',
        version: '2',
      },
      'Document revised: Technische Spezifikation LA-800 (version 2)',
      people.jonas,
    ),
    entry(
      motorOrder,
      'confirmed',
      day(0, '10:42'),
      'supplier_confirmation',
      'order-purchase-order.confirmed',
      {
        supplier,
        delivery_date: date(6),
        expected_date: date(1),
        supplier_reference: 'AB-7781',
      },
      `${supplier} confirmed delivery for ${date(6)} (expected ${date(1)})`,
      { actor: people.mira, refs: [blocked.record], severity: 'warning' },
    ),
    entry(
      confirmationMail,
      'received',
      day(0, '10:30'),
      'mail',
      'mail.received',
      {
        from: supplierMail,
        to: 'einkauf@novamotion.example',
        subject: `AB ${motorOrder.number}: neuer Liefertermin`,
      },
      `Mail from ${supplierMail}: AB ${motorOrder.number}`,
      {
        refs: [motorOrder],
        attachments: [
          pdf(
            'AB-7781.pdf',
            `/v1/documents/mail/${confirmationMail.id}/attachments/0`,
          ),
        ],
      },
    ),
    entry(
      sensorOrder,
      'confirmed',
      day(0, '08:55'),
      'supplier_confirmation',
      'order-purchase-order.confirmed',
      {
        supplier: 'Brenntal Sensorik',
        delivery_date: date(1),
        expected_date: date(1),
      },
      `Brenntal Sensorik confirmed delivery for ${date(1)} (expected ${date(1)})`,
      { actor: people.mira, refs: [blocked.record] },
    ),
    entry(
      blocked.record,
      'changed:3',
      day(0, '08:10'),
      'user',
      'sales-order.changed',
      { revision: '3' },
      'Order changed (revision 3)',
      { actor: people.jonas },
    ),
    entry(
      poMail,
      'sent',
      day(-2, '16:05'),
      'mail',
      'mail.sent',
      {
        from: 'einkauf@novamotion.example',
        to: supplierMail,
        subject: `Bestellung ${motorOrder.number}`,
      },
      `Mail to ${supplierMail}: Bestellung ${motorOrder.number}`,
      {
        actor: { id: people.mira.id },
        refs: [motorOrder],
        attachments: [
          pdf(
            `${motorOrder.number}.pdf`,
            `/v1/procurement/order-purchase-orders/${motorOrder.id}/pdf`,
          ),
        ],
      },
    ),
    entry(
      motorOrder,
      'issued',
      day(-2, '14:30'),
      'user',
      'order-purchase-order.issued',
      {
        number: motorOrder.number,
        supplier,
        total: '1240.00',
        expected_date: date(1),
      },
      `Purchase order ${motorOrder.number} sent to ${supplier}`,
      { actor: people.mira, refs: [blocked.record] },
    ),
    entry(
      motorOrder,
      'drafted',
      day(-2, '14:12'),
      'assistant',
      'order-purchase-order.drafted',
      { supplier },
      `Purchase order drafted for ${supplier}`,
      { actor: people.mira, refs: [blocked.record] },
    ),
    entry(
      sensorOrder,
      'issued',
      day(-2, '11:20'),
      'user',
      'order-purchase-order.issued',
      {
        number: sensorOrder.number,
        supplier: 'Brenntal Sensorik',
        total: '312.40',
        expected_date: date(1),
      },
      `Purchase order ${sensorOrder.number} sent to Brenntal Sensorik`,
      { actor: people.mira, refs: [blocked.record] },
    ),
    entry(
      blocked.record,
      'confirmed',
      day(-3, '09:20'),
      'user',
      'sales-order.confirmed',
      { number: blocked.number },
      `Order ${blocked.number} confirmed`,
      {
        actor: people.jonas,
        attachments: [
          pdf(
            `${blocked.number}.pdf`,
            `/v1/sales/orders/${blocked.order.id}/pdf`,
          ),
        ],
      },
    ),
    entry(
      blocked.record,
      'created',
      day(-3, '09:05'),
      'user',
      'sales-order.converted',
      { quotation: quotation.number },
      `Order created from quotation ${quotation.number}`,
      { actor: people.jonas, refs: [quotation] },
    ),
    documentEntry(
      signed,
      'linked',
      day(-3, '09:30'),
      'document.linked',
      {
        title: 'Unterschriebene Bestellung',
        file_name: 'bestellung-4471-unterschrieben.pdf',
        version: '1',
      },
      'Document added: Unterschriebene Bestellung',
      { id: people.jonas.id },
    ),
    documentEntry(
      specification,
      'linked',
      day(-3, '09:32'),
      'document.linked',
      {
        title: 'Technische Spezifikation LA-800',
        file_name: 'spezifikation-la-800-v2.pdf',
        version: '2',
      },
      'Document added: Technische Spezifikation LA-800',
      { id: people.jonas.id },
    ),
    entry(
      ref('mail', mail(93)),
      'received',
      day(-3, '08:40'),
      'mail',
      'mail.received',
      {
        from: customerMail,
        to: 'vertrieb@novamotion.example',
        subject: `Bestellung zu ${quotation.number}`,
      },
      `Mail from ${customerMail}: Bestellung zu ${quotation.number}`,
      {
        refs: [blocked.record],
        attachments: [
          pdf(
            'Bestellung-4471.pdf',
            `/v1/documents/mail/${mail(93)}/attachments/0`,
          ),
        ],
      },
    ),
    entry(
      quotation,
      'issued',
      day(-9, '15:10'),
      'user',
      'sales-quotation.issued',
      { number: quotation.number, valid_until: date(21) },
      `Quotation ${quotation.number} issued, valid until ${date(21)}`,
      {
        actor: people.jonas,
        attachments: [
          pdf(
            `${quotation.number}.pdf`,
            `/v1/sales/quotations/${quotation.id}/pdf`,
          ),
        ],
      },
    ),
    entry(
      quoteMail,
      'received',
      day(-10, '11:02'),
      'mail',
      'mail.received',
      {
        from: customerMail,
        to: 'vertrieb@novamotion.example',
        subject: 'Anfrage Linearachse LA-800',
      },
      `Mail from ${customerMail}: Anfrage Linearachse LA-800`,
      { refs: [blocked.record] },
    ),
  ];
  file.links = [
    {
      record: quotation,
      state: 'accepted',
      timeline: `/v1/sales/timeline/sales-quotation/${quotation.id}`,
    },
    {
      record: motorOrder,
      state: 'confirmed',
      timeline: `/v1/procurement/timeline/order-purchase-order/${motorOrder.id}`,
    },
    {
      record: sensorOrder,
      state: 'confirmed',
      timeline: `/v1/procurement/timeline/order-purchase-order/${sensorOrder.id}`,
    },
    {
      record: receipt,
      timeline: `/v1/inventory/timeline/goods-receipt/${receipt.id}`,
    },
  ];
  // The documents behind the document entries, served by the Documents mock.
  const pdfFile = (name, title, at, by) => [
    name,
    syntheticPdf([`${title} (synthetic)`, blocked.number]),
    at,
    by,
  ];
  const linkedDocuments = [
    {
      id: signed.id,
      title: 'Unterschriebene Bestellung',
      category: 'correspondence',
      mediaType: 'application/pdf',
      refs: [{ kind: 'sales-order', id: blocked.order.id }],
      versions: [
        pdfFile(
          'bestellung-4471-unterschrieben.pdf',
          'Unterschriebene Bestellung',
          day(-3, '09:30'),
          people.jonas,
        ),
      ],
    },
    {
      id: specification.id,
      title: 'Technische Spezifikation LA-800',
      category: 'data-sheet',
      mediaType: 'application/pdf',
      refs: [{ kind: 'sales-order', id: blocked.order.id }],
      versions: [
        pdfFile(
          'spezifikation-la-800-v1.pdf',
          'Technische Spezifikation LA-800, Version 1',
          day(-3, '09:32'),
          people.jonas,
        ),
        pdfFile(
          'spezifikation-la-800-v2.pdf',
          'Technische Spezifikation LA-800, Version 2',
          day(-1, '15:45'),
          people.jonas,
        ),
      ],
    },
  ];
  const valveFile = files.get(atRisk.order.id);
  valveFile.entries.unshift(
    entry(
      valveOrder,
      'confirmed',
      day(-1, '13:15'),
      'supplier_confirmation',
      'order-purchase-order.confirmed',
      {
        supplier: 'Vellmar Pneumatik',
        delivery_date: date(10),
        expected_date: date(5),
      },
      `Vellmar Pneumatik confirmed delivery for ${date(10)} (expected ${date(5)})`,
      { actor: people.ravi, refs: [atRisk.record], severity: 'warning' },
    ),
    entry(
      valveOrder,
      'issued',
      day(-2, '10:00'),
      'user',
      'order-purchase-order.issued',
      {
        number: valveOrder.number,
        supplier: 'Vellmar Pneumatik',
        total: '886.00',
        expected_date: date(5),
      },
      `Purchase order ${valveOrder.number} sent to Vellmar Pneumatik`,
      { actor: people.ravi, refs: [atRisk.record] },
    ),
  );
  valveFile.links = [
    {
      record: valveOrder,
      state: 'confirmed',
      timeline: `/v1/procurement/timeline/order-purchase-order/${valveOrder.id}`,
    },
  ];
  files
    .get(late.order.id)
    .entries.unshift(
      entry(
        late.record,
        'changed:3',
        day(-1, '17:40'),
        'user',
        'sales-order.date-changed',
        { revision: '3', from: date(-4), to: date(-1) },
        `Delivery date moved from ${date(-4)} to ${date(-1)}`,
        { actor: people.tilda },
      ),
    );

  const pdfs = new Map();
  for (const { entries } of files.values())
    for (const { attachments, title } of entries)
      for (const attachment of attachments)
        if (attachment.href)
          pdfs.set(attachment.href, [attachment.name, title.text]);

  const board = (query) => {
    const dueTo = query.get('due_to');
    const matching = [...orders, ...extra()].filter(
      ({ item }) => !dueTo || item.due <= dueTo,
    );
    const items = matching
      .filter(
        ({ item }) =>
          (!query.has('stage') || item.stage === query.get('stage')) &&
          (!query.has('severity') || item.severity === query.get('severity')),
      )
      .map(({ item }) => withAssignee(item))
      .sort((a, b) => a.due.localeCompare(b.due));
    const count = (severity) =>
      matching.filter(({ item }) => item.severity === severity).length;
    return {
      kind: 'sales-order',
      columns: stages.map((stage) => ({
        ...stage,
        count: matching.filter(({ item }) => item.stage === stage.id).length,
      })),
      summary: {
        ok: count('ok'),
        at_risk: count('at_risk'),
        blocked: count('blocked'),
        unchecked: matching.filter(({ item }) => item.due_unchecked).length,
      },
      items,
      truncated: false,
      incomplete: [],
    };
  };

  return {
    /** Order directory rows, so the orders open on their own pages. */
    entries: orders.map(({ number, order }) => ({
      order_number: number,
      order,
    })),
    /** Documents linked to the orders, for the Documents owner. */
    documents: linkedDocuments,
    handle(path, query) {
      if (path === '/v1/sales/board/sales-order')
        return { status: 200, json: board(query) };
      const stage = /^\/v1\/sales\/stage\/sales-order\/([^/]+)$/.exec(path);
      const found =
        stage &&
        [...orders, ...extra()].find(({ order }) => order.id === stage[1]);
      if (found)
        return {
          status: 200,
          json: { stages, item: withAssignee(found.item), incomplete: [] },
        };
      const filePath = /^\/v1\/sales\/orders\/([^/]+)\/file$/.exec(path);
      const added =
        filePath && extra().find(({ order }) => order.id === filePath[1]);
      const recordFile = added
        ? { record: added.record, entries: added.entries, links: added.links }
        : filePath && files.get(filePath[1]);
      if (recordFile)
        return {
          status: 200,
          json: {
            record: recordFile.record,
            entries: [...recordFile.entries].sort((a, b) =>
              b.at.localeCompare(a.at),
            ),
            links: recordFile.links,
            incomplete: [],
          },
        };
      const costPath = /^\/v1\/sales\/orders\/([^/]+)\/costs$/.exec(path);
      const costed =
        costPath &&
        [...orders, ...extra()].find(({ order }) => order.id === costPath[1]);
      if (costed)
        return {
          status: 200,
          json: {
            net: costed.order.total,
            complete: false,
            quotation: {
              id: id(52403),
              quotation_number: 'SQ-00000031',
              accepted_revision: 2,
            },
            planned: {
              material: eur('4800.00'),
              hours: { value: '60', unit: 'H' },
              labour: eur('3120.00'),
              other: eur('450.00'),
              cost: eur('8370.00'),
              margin: eur('2130.00'),
              margin_percent: '20.3',
            },
            so_far: {
              material: eur('5120.50'),
              hours: { value: '34.5', unit: 'H' },
              labour: eur('1794.00'),
              other: eur('450.00'),
              cost: eur('7364.50'),
            },
            other_as_planned: true,
            missing: ['part_price'],
            bought: [
              {
                sku: 'NM-MOTOR-24',
                name: 'Antriebsmotor 24 V',
                quantity: { value: '12', unit: 'EA' },
                unit_price: { ...eur('149'), per: ea('1') },
                net: eur('1788.00'),
                purchase_order: { id: id(52401), number: 'PO-00000071' },
                state: 'used',
                invoiced: true,
              },
              {
                sku: 'NM-SENSOR',
                name: 'Lichtschranke',
                quantity: { value: '4', unit: 'EA' },
                state: 'ordered',
                purchase_order: { id: id(52402), number: 'PO-00000072' },
                invoiced: false,
              },
              {
                name: 'Schaltschrank verdrahten',
                quantity: { value: '1', unit: 'EA' },
                net: eur('3332.50'),
                state: 'service',
                invoiced: false,
              },
            ],
          },
        };
      const attachment = pdfs.get(path);
      if (attachment)
        return {
          pdf: syntheticPdf([`${attachment[0]} (synthetic)`, attachment[1]]),
          name: attachment[0].replace(/\.pdf$/, ''),
        };
      return null;
    },
  };
}
