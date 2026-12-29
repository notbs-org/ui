import { customer } from './novamotion.mjs';

// Own assembly to order (core#854): a filling machine sold on SO-00000012 is
// built from its released BOM. Manufacturing creates the assembly order,
// Inventory reserves its components (one spring is short), a completion
// books them out and the machine in with a serial number, and the shipment
// proposes those serial numbers. Synthetic data only.
const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const eur = (amount) => ({ amount, currency: 'EUR' });
const ea = (value) => ({ value: String(value), unit: 'EA' });
export const assemblyOrderId = id(28501);
export const assemblyLineId = id(28502);
export const assemblyOrderNumber = 'SO-00000012';
export const lateAssemblyId = id(28510);
const latePurchaseId = id(28511);
const machine = { sku: 'NM-FILLER', name: 'Filling machine FM-200' };
const ordered = 2;
const bom = {
  sku: machine.sku,
  revision: 'v1.0',
  name: machine.name,
  identifier: `${machine.sku}/A`,
  usage: 'top_level',
  status: 'released',
  source: 'authored',
  version: 1,
  line_count: 3,
  valid_from: '2026-01-01',
};
const components = [
  { sku: 'NM-FRAME-200', name: 'Machine frame FM-200', per: 1 },
  { sku: 'NM-MOTOR-24', name: 'Drive motor 24 V, 250 W', per: 1 },
  { sku: 'SPR-2005', name: 'Compression spring 20 × 5', per: 2 },
];
const ordersPath = '/v1/manufacturing/assembly-orders';
const orderPath = new RegExp(`^${ordersPath}/([0-9a-f-]{36})$`);
const completionPath = new RegExp(
  `^${ordersPath}/([0-9a-f-]{36})/completions$`,
);
const takeBackPath = new RegExp(`^${ordersPath}/([0-9a-f-]{36})/take-backs$`);
const quantityPath = new RegExp(`^${ordersPath}/([0-9a-f-]{36})/quantity$`);
const latePartsPath =
  /^\/v1\/inventory\/assembly-orders\/([0-9a-f-]{36})\/late-parts$/;
const unitsPath = /^\/v1\/inventory\/assembly-orders\/([0-9a-f-]{36})\/units$/;
const stockPath = /^\/v1\/inventory\/assembly-orders\/([0-9a-f-]{36})$/;
const shipmentsPath = `/v1/inventory/sales-orders/${assemblyOrderId}/shipments`;
const availabilityPath = `/v1/procurement/sales-orders/${assemblyOrderId}/availability`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const assemblyPermissions = [
  'manufacturing.assembly-order.read',
  'manufacturing.assembly-order.create',
  'manufacturing.assembly-order.complete',
  'inventory.reservation.read',
  'inventory.shipment.write',
  'manufacturing.settings.write',
];
const settingsPath = '/v1/manufacturing/settings';

/** The permissions a path of this scenario needs, or null if it is not one. */
export function assemblyPermission(method, path, query) {
  if (path === ordersPath)
    return method === 'POST'
      ? ['manufacturing.assembly-order.create']
      : ['manufacturing.assembly-order.read'];
  if (orderPath.test(path)) return ['manufacturing.assembly-order.read'];
  if (takeBackPath.test(path))
    return [
      'manufacturing.assembly-order.create',
      'manufacturing.assembly-order.complete',
    ];
  if (quantityPath.test(path)) return ['manufacturing.assembly-order.create'];
  if ([completionPath, latePartsPath, unitsPath].some((p) => p.test(path)))
    return ['manufacturing.assembly-order.complete'];
  if (stockPath.test(path)) return ['inventory.reservation.read'];
  if (path === shipmentsPath)
    return [
      method === 'POST'
        ? 'inventory.shipment.write'
        : 'inventory.reservation.read',
    ];
  if (path === availabilityPath) return ['procurement.purchase-order.read'];
  if (
    path === '/v1/procurement/order-purchase-orders' &&
    query?.get('sales_order_id') === assemblyOrderId
  )
    return ['procurement.purchase-order.read'];
  if (path === '/v1/manufacturing/assemblable-articles')
    return ['manufacturing.assembly-order.read'];
  if (path === settingsPath)
    return [
      method === 'PUT'
        ? 'manufacturing.settings.write'
        : 'manufacturing.assembly-order.read',
    ];
  return null;
}

const problem = (status, code, detail) => ({
  status,
  problem: true,
  json: { status, code, detail },
});

const day = (offset) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

/** With `late`, the assembly order exists and waits for one motor that the
 * supplier confirmed two days late (core: late supplier part). With
 * `assembly: false` the company has not switched own assembly on. */
export function createAssemblyScenario(
  actor,
  actorName,
  { late = false, assembly: on = true } = {},
) {
  const settings = { revision: 1, assembly: on, released_boms: true };
  const order = {
    id: assemblyOrderId,
    customer,
    status: 'confirmed',
    revision: 2,
    currency: 'EUR',
    delivery_date: late ? day(10) : '2027-01-29',
    lines: [
      {
        id: assemblyLineId,
        name: machine.name,
        sku: machine.sku,
        product_revision: 'v1.0',
        quantity: ea(ordered),
        unit_price: { ...eur('38500'), per: ea(1) },
        net: eur('77000.00'),
      },
    ],
    subtotal: eur('77000.00'),
    total: eur('77000.00'),
    fulfillment: {
      status: 'not_shipped',
      lines: [
        {
          line_id: assemblyLineId,
          ordered: ea(ordered),
          shipped: ea(0),
          open: ea(ordered),
        },
      ],
      shipments: [],
    },
  };
  const entry = { order_number: assemblyOrderNumber, order };
  // Free stock in the warehouse: enough for one machine, one spring short
  // of the second.
  const free = new Map([
    ['NM-FRAME-200', 2],
    ['NM-MOTOR-24', 2],
    ['SPR-2005', 3],
  ]);
  const assemblies = [];
  if (late) {
    // Frames and springs are there; one motor comes on PO-00000031.
    free.set('NM-FRAME-200', 0);
    free.set('NM-MOTOR-24', 0);
    free.set('SPR-2005', 0);
    assemblies.push({
      id: lateAssemblyId,
      number: 'AO-00000001',
      quantity: ordered,
      completed: 0,
      completions: [],
      reserved: new Map([
        ['NM-FRAME-200', 2],
        ['NM-MOTOR-24', 1],
        ['SPR-2005', 4],
      ]),
      consumed: new Map(components.map((part) => [part.sku, 0])),
      late: new Map(components.map((part) => [part.sku, 0])),
      createdAt: `${day(-3)}T09:30:00Z`,
    });
  }
  const shipments = [];
  // Finished pieces not shipped yet, oldest first.
  const ready = [];
  let shipped = 0;
  let serial = 0;

  const openOf = (assembly) =>
    assembly.cancelled ? 0 : assembly.quantity - assembly.completed;
  const view = (assembly) => {
    const open = openOf(assembly);
    return {
      id: assembly.id,
      assembly_order_number: assembly.number,
      state: assembly.cancelled ? 'cancelled' : open ? 'open' : 'completed',
      sales_order_id: assemblyOrderId,
      sales_order_number: assemblyOrderNumber,
      line_id: assemblyLineId,
      sku: machine.sku,
      article_name: machine.name,
      bom_revision: assembly.revision ?? 'v1.0',
      bom_version: 1,
      quantity: ea(assembly.quantity),
      completed: ea(assembly.completed),
      open: ea(open),
      components: components.map((part) => ({
        sku: part.sku,
        revision: null,
        name: part.name,
        per_unit: ea(part.per),
        quantity: ea(part.per * assembly.quantity),
      })),
      completions: assembly.completions,
      ...(assembly.takeBacks ? { take_backs: assembly.takeBacks } : {}),
      created_by: actor,
      created_at: assembly.createdAt,
    };
  };
  const stock = (assembly) => {
    const open = openOf(assembly);
    return {
      assembly_order_id: assembly.id,
      sales_order_id: assemblyOrderId,
      line_id: assemblyLineId,
      sku: machine.sku,
      product_revision: 'v1.0',
      quantity: ea(assembly.quantity),
      completed: ea(assembly.completed),
      open: ea(open),
      components: components.map((part, index) => {
        const late = assembly.late.get(part.sku);
        const needed = part.per * open + late;
        const reserved = assembly.reserved.get(part.sku);
        return {
          line_id: id(28600 + assemblies.indexOf(assembly) * 10 + index),
          sku: part.sku,
          product_revision: null,
          per_unit: ea(part.per),
          needed: ea(needed),
          reserved: ea(reserved),
          outstanding: ea(needed - reserved),
          consumed: ea(assembly.consumed.get(part.sku)),
          late: ea(late),
        };
      }),
      completions: assembly.completions,
      units: assembly.units ?? [],
      serial_numbered: true,
    };
  };
  const startUnit = (assembly, body) => {
    const units = (assembly.units ??= []);
    if (units.some((unit) => unit.instance_id === body?.instance_id))
      return { status: 200, json: stock(assembly) };
    units.push({
      instance_id: body.instance_id,
      serial_number: `${machine.sku}-${String((serial += 1)).padStart(6, '0')}`,
      finished: false,
    });
    return { status: 201, json: stock(assembly) };
  };
  const building = () => assemblies.reduce((sum, a) => sum + openOf(a), 0);
  const assigned = () =>
    assemblies.reduce((sum, a) => sum + a.completed + openOf(a), 0);

  const create = (body) => {
    const repeated = assemblies.find((a) => a.id === body?.id);
    if (!repeated && !settings.assembly)
      return problem(
        409,
        'assembly_off',
        'Own assembly is switched off for this company',
      );
    const count = Number(body?.quantity?.value);
    if (repeated)
      return repeated.quantity === count
        ? { status: 200, json: view(repeated) }
        : problem(
            409,
            'assembly_order_exists',
            'This assembly order ID is already used',
          );
    if (
      typeof body?.id !== 'string' ||
      !uuid.test(body.id) ||
      body.sales_order_id !== assemblyOrderId ||
      body.line_id !== assemblyLineId ||
      body.quantity?.unit !== 'EA' ||
      !Number.isInteger(count) ||
      count < 1
    )
      return problem(
        422,
        'invalid_assembly_order',
        'Check the order line and the pieces',
      );
    const left = ordered - assigned() - shipped;
    if (count > left)
      return problem(
        409,
        'inventory_refused',
        `Only ${left} pieces of the line are left to assemble`,
      );
    const assembly = {
      id: body.id,
      number: `AO-${String(assemblies.length + 1).padStart(8, '0')}`,
      revision: 'v1.0',
      quantity: count,
      completed: 0,
      completions: [],
      reserved: new Map(),
      consumed: new Map(components.map((part) => [part.sku, 0])),
      late: new Map(components.map((part) => [part.sku, 0])),
      createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    // Inventory takes free stock now; the rest waits for goods receipt.
    for (const part of components) {
      const take = Math.min(free.get(part.sku), part.per * count);
      free.set(part.sku, free.get(part.sku) - take);
      assembly.reserved.set(part.sku, take);
    }
    assemblies.push(assembly);
    return { status: 201, json: view(assembly) };
  };

  /** A goods receipt of a component: Inventory reserves it for the open
   * assembly orders first. */
  const receive = (sku, count) => {
    let left = count;
    for (const assembly of assemblies) {
      const part = components.find((item) => item.sku === sku);
      const open = openOf(assembly);
      const short =
        part.per * open + assembly.late.get(sku) - assembly.reserved.get(sku);
      const take = Math.min(short, left);
      if (take > 0) {
        assembly.reserved.set(sku, assembly.reserved.get(sku) + take);
        left -= take;
      }
    }
    free.set(sku, free.get(sku) + left);
  };

  const take = (assembly, sku, used) => {
    assembly.reserved.set(sku, assembly.reserved.get(sku) - used);
    assembly.consumed.set(sku, assembly.consumed.get(sku) + used);
  };

  /** The parts of pieces finished without them are fitted. */
  const fitLate = (assembly) => {
    for (const { sku } of components) {
      const late = assembly.late.get(sku);
      const used = Math.min(late, assembly.reserved.get(sku));
      take(assembly, sku, used);
      assembly.late.set(sku, late - used);
    }
    return { status: 200, json: stock(assembly) };
  };

  /** Fewer pieces in all; the parts of the others are free again. */
  const lower = (assembly, body) => {
    const count = Number(body?.quantity?.value);
    if (assembly.cancelled ? !count : count === assembly.quantity)
      return { status: 200, json: view(assembly) };
    if (assembly.cancelled || count > assembly.quantity)
      return problem(409, 'inventory_refused', 'It can only build fewer');
    const started = (assembly.units ?? []).filter((u) => !u.finished).length;
    if (count < assembly.completed + started)
      return problem(
        409,
        'inventory_refused',
        'It builds at least the started',
      );
    if (count) assembly.quantity = count;
    else assembly.cancelled = true;
    for (const { sku, per } of components) {
      const needed = per * openOf(assembly) + assembly.late.get(sku);
      const back = Math.max(0, assembly.reserved.get(sku) - needed);
      assembly.reserved.set(sku, assembly.reserved.get(sku) - back);
      free.set(sku, free.get(sku) + back);
    }
    return { status: 200, json: view(assembly) };
  };

  /** Pieces reported by mistake: their parts are reserved again. */
  const takeBack = (assembly, body) => {
    const taken = (assembly.takeBacks ??= []);
    if (taken.some((item) => item.command_id === body?.command_id))
      return { status: 200, json: view(assembly) };
    const count = Number(body?.quantity?.value);
    const done = assembly.completions.find(
      (item) => item.command_id === body?.completion_id,
    );
    const numbers = body?.serial_numbers ?? done?.serial_numbers ?? [];
    if (!numbers.every((value) => ready.includes(value)))
      return {
        status: 409,
        problem: true,
        json: {
          status: 409,
          code: 'inventory_refused',
          detail: 'It has been shipped',
          reason: 'already_shipped',
        },
      };
    for (const value of numbers) {
      ready.splice(ready.indexOf(value), 1);
      (assembly.units ??= []).push({
        instance_id: crypto.randomUUID(),
        serial_number: value,
        finished: false,
      });
    }
    for (const { sku, per } of components) {
      const used = per * count;
      assembly.consumed.set(sku, assembly.consumed.get(sku) - used);
      assembly.reserved.set(sku, assembly.reserved.get(sku) + used);
    }
    assembly.completed -= count;
    taken.push({
      command_id: body.command_id,
      completion_id: body.completion_id,
      quantity: body.quantity,
      serial_numbers: numbers,
      reason: body.reason,
      taken_back_by: actor,
      ...(actorName ? { taken_back_by_name: actorName } : {}),
      taken_back_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
    return { status: 201, json: view(assembly) };
  };

  const complete = (assembly, body) => {
    const count = Number(body?.quantity?.value);
    const serials = body?.serial_numbers ?? [];
    const done = assembly.completions.find(
      (item) => item.command_id === body?.command_id,
    );
    if (done)
      return Number(done.quantity.value) === count
        ? { status: 200, json: view(assembly) }
        : problem(
            409,
            'completion_exists',
            'This completion was already recorded with other facts',
          );
    if (
      typeof body?.command_id !== 'string' ||
      !uuid.test(body.command_id) ||
      !Number.isInteger(count) ||
      count < 1 ||
      !Array.isArray(serials) ||
      (serials.length && serials.length !== count)
    )
      return problem(
        422,
        'invalid_completion',
        'Check the pieces and serial numbers',
      );
    const open = assembly.quantity - assembly.completed;
    if (count > open)
      return {
        ...problem(
          409,
          'inventory_refused',
          `Only ${open} of ${assembly.quantity} pieces are left to complete`,
        ),
        json: {
          status: 409,
          code: 'inventory_refused',
          detail: `Only ${open} of ${assembly.quantity} pieces are left to complete`,
          pieces_left: ea(open),
        },
      };
    // Inventory names what is missing as facts (manufacturing 1.8).
    const missing = components
      .map((part) => [part, part.per * count - assembly.reserved.get(part.sku)])
      .filter(([, short]) => short > 0)
      .map(([part, short]) => ({ sku: part.sku, quantity: ea(short) }));
    if (missing.length && !body.parts_later)
      return {
        status: 409,
        problem: true,
        json: {
          status: 409,
          code: 'inventory_refused',
          detail: `Not enough components reserved for ${count} pieces`,
          missing,
        },
      };
    // A started file is finished first.
    const started = (assembly.units ?? [])
      .filter((unit) => !unit.finished)
      .slice(0, serials.length ? 0 : count);
    for (const unit of started) unit.finished = true;
    const numbers = serials.length
      ? serials
      : started
          .map((unit) => unit.serial_number)
          .concat(
            Array.from(
              { length: count - started.length },
              () => `${machine.sku}-${String((serial += 1)).padStart(6, '0')}`,
            ),
          );
    for (const part of components) {
      const used = Math.min(part.per * count, assembly.reserved.get(part.sku));
      take(assembly, part.sku, used);
      assembly.late.set(
        part.sku,
        assembly.late.get(part.sku) + part.per * count - used,
      );
    }
    assembly.completed += count;
    assembly.completions.push({
      command_id: body.command_id,
      quantity: ea(count),
      serial_numbers: numbers,
      completed_by: actor,
      completed_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
    ready.push(...numbers);
    return { status: 201, json: view(assembly) };
  };

  const shipmentView = () => ({
    sales_order_id: assemblyOrderId,
    lines: [
      {
        line_id: assemblyLineId,
        sku: machine.sku,
        product_revision: 'v1.0',
        ordered: ea(ordered),
        shipped: ea(shipped),
        ready: ea(ready.length),
        outstanding: ea(ordered - shipped - ready.length),
        serial_numbered: true,
        serial_numbers: [...ready],
      },
    ],
    shipments,
  });

  const ship = (body) => {
    const repeated = shipments.find(
      (item) => item.shipment_id === body?.command_id,
    );
    if (repeated) return { status: 200, json: repeated };
    const [line] = body?.lines ?? [];
    const count = Number(line?.quantity?.value);
    if (
      body?.lines?.length !== 1 ||
      line.line_id !== assemblyLineId ||
      !Number.isInteger(count) ||
      count < 1
    )
      return problem(400, 'invalid_command', 'Check the lines');
    if (count > ready.length)
      return problem(422, 'over_shipment', 'More than is ready');
    const serials = (line.serial_numbers ?? []).map((value) =>
      String(value).trim(),
    );
    if (serials.length !== count || new Set(serials).size !== count)
      return problem(
        422,
        'invalid_command',
        'Enter one serial number per unit',
      );
    if (!serials.every((value) => ready.includes(value)))
      return problem(
        409,
        'serial_unknown',
        `Serial number ${serials.find((value) => !ready.includes(value))} is not ready for this line`,
      );
    for (const value of serials) ready.splice(ready.indexOf(value), 1);
    shipped += count;
    const shipment = {
      shipment_id: body.command_id,
      sales_order_id: assemblyOrderId,
      delivery_note_number: `DN-${String(41 + shipments.length).padStart(8, '0')}`,
      shipped_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      shipped_by: actor,
      ...(actorName ? { shipped_by_name: actorName } : {}),
      lines: [
        {
          line_id: assemblyLineId,
          sku: machine.sku,
          product_revision: 'v1.0',
          quantity: ea(count),
          shipped_total: ea(shipped),
          ordered: ea(ordered),
          serials: serials.map((serial_number) => ({ serial_number })),
        },
      ],
    };
    shipments.push(shipment);
    const fulfillment = order.fulfillment;
    fulfillment.lines[0] = {
      ...fulfillment.lines[0],
      shipped: ea(shipped),
      open: ea(ordered - shipped),
    };
    fulfillment.status = shipped === ordered ? 'shipped' : 'partly_shipped';
    fulfillment.shipments.push({
      shipment_id: shipment.shipment_id,
      delivery_note_number: shipment.delivery_note_number,
      shipped_at: shipment.shipped_at,
      lines: shipment.lines.map(({ ordered: _ordered, ...rest }) => rest),
    });
    return { status: 201, json: shipment };
  };

  // What is missing for the order: the machine is built, its components
  // are bought (procurement 1.25.0).
  const availability = () => {
    const parts = [
      {
        sku: machine.sku,
        product_revision: 'v1.0',
        line_ids: [assemblyLineId],
        needed: ea(ordered - shipped),
        in_stock: ea(ready.length),
        available: ea(0),
        reserved: ea(ready.length),
        in_assembly: ea(building()),
        drafted: ea(0),
        ordered: ea(0),
        missing: ea(Math.max(0, ordered - shipped - ready.length - building())),
      },
    ];
    components.forEach((part, index) => {
      const needed = assemblies.reduce(
        (sum, a) => sum + part.per * openOf(a),
        0,
      );
      if (!needed) return;
      const reserved = assemblies.reduce(
        (sum, a) => sum + a.reserved.get(part.sku),
        0,
      );
      parts.push({
        sku: part.sku,
        product_revision: null,
        line_ids: [id(28600 + index)],
        needed: ea(needed),
        in_stock: ea(free.get(part.sku) + reserved),
        available: ea(free.get(part.sku)),
        reserved: ea(reserved),
        in_assembly: ea(0),
        drafted: ea(0),
        ordered: ea(0),
        missing: ea(needed - reserved),
      });
    });
    return {
      sales_order_id: assemblyOrderId,
      order_state: 'active',
      blocked: false,
      parts,
    };
  };

  const list = (query) => {
    const number = query.get('number');
    const wanted = number
      ? `AO-${number.replace(/^(?:AO-|#)/i, '').padStart(8, '0')}`
      : null;
    const text = query.get('q')?.toLowerCase();
    const byDate = query.get('sort') === 'delivery_date';
    const items = assemblies
      .map((assembly) => {
        const open = openOf(assembly);
        return {
          ...view(assembly),
          ...(open
            ? {
                buildable: Math.min(
                  open,
                  ...components.map((part) =>
                    Math.floor(assembly.reserved.get(part.sku) / part.per),
                  ),
                ),
              }
            : {}),
          ...(byDate ? { delivery_date: order.delivery_date } : {}),
        };
      })
      .filter(
        (item) =>
          (!query.get('sales_order_id') ||
            item.sales_order_id === query.get('sales_order_id')) &&
          (!text ||
            [item.article_name, item.sku, item.sales_order_number].some(
              (value) => value.toLowerCase().includes(text),
            )) &&
          (!wanted || item.assembly_order_number === wanted) &&
          (!query.get('state') || item.state === query.get('state')),
      );
    return {
      status: 200,
      json: {
        items,
        next_after: null,
        ...(byDate ? { truncated: false } : {}),
      },
    };
  };

  /** One request of this scenario, or null when it is not one. */
  const handle = (method, path, query, body) => {
    if (path === ordersPath)
      return method === 'POST' ? create(body) : list(query);
    const one = orderPath.exec(path);
    if (one && method === 'GET') {
      const found = assemblies.find((a) => a.id === one[1]);
      return found
        ? { status: 200, json: view(found) }
        : problem(404, 'not_found', 'No such assembly order');
    }
    const completion = completionPath.exec(path);
    if (completion && method === 'POST') {
      const found = assemblies.find((a) => a.id === completion[1]);
      return found
        ? complete(found, body)
        : problem(404, 'not_found', 'No such assembly order');
    }
    const back = takeBackPath.exec(path);
    if (back && method === 'POST') {
      const found = assemblies.find((a) => a.id === back[1]);
      return found
        ? takeBack(found, body)
        : problem(404, 'not_found', 'No such assembly order');
    }
    const fewer = quantityPath.exec(path);
    if (fewer && method === 'PUT') {
      const found = assemblies.find((a) => a.id === fewer[1]);
      return found
        ? lower(found, body)
        : problem(404, 'not_found', 'No such assembly order');
    }
    const fitted = latePartsPath.exec(path);
    if (fitted && method === 'POST') {
      const found = assemblies.find((a) => a.id === fitted[1]);
      return found ? fitLate(found) : { status: 404, json: {} };
    }
    const file = unitsPath.exec(path);
    if (file && method === 'POST') {
      const found = assemblies.find((a) => a.id === file[1]);
      return found ? startUnit(found, body) : { status: 404, json: {} };
    }
    const held = stockPath.exec(path);
    if (held && method === 'GET') {
      const found = assemblies.find((a) => a.id === held[1]);
      return found
        ? { status: 200, json: stock(found) }
        : { status: 404, json: {} };
    }
    if (path === shipmentsPath)
      return method === 'POST'
        ? ship(body)
        : { status: 200, json: shipmentView() };
    if (path === availabilityPath) return { status: 200, json: availability() };
    if (path === '/v1/procurement/order-purchase-orders')
      return { status: 200, json: { items: [], next_cursor: null } };
    if (path === settingsPath) {
      if (method === 'PUT') {
        if (body?.expected_revision !== settings.revision)
          return problem(409, 'settings_changed', 'Settings changed');
        settings.assembly = body.assembly === true;
        settings.revision += 1;
      }
      return { status: 200, json: { ...settings } };
    }
    if (path === '/v1/manufacturing/assemblable-articles')
      return {
        status: 200,
        json: {
          items: [...new Set((query.get('skus') ?? '').split(','))]
            .filter(Boolean)
            .map((sku) => ({
              sku,
              assemblable: settings.assembly && sku === bom.sku,
              revisions: settings.assembly && sku === bom.sku ? ['v1.0'] : [],
            })),
        },
      };
    return null;
  };

  // The late motor: PO-00000031 was expected in 7 days, the supplier
  // confirmed 9. The assembly takes 2 days after its last part, so it is
  // ready in 11 days; the order is at risk while its date is earlier.
  const purchase = {
    kind: 'order-purchase-order',
    id: latePurchaseId,
    number: 'PO-00000031',
  };
  const lateDates = {
    expected: day(7),
    confirmed: day(9),
    ready: day(11),
    lead: 2,
  };
  const lateAssembly = () => assemblies.find((a) => a.id === lateAssemblyId);
  const record = {
    kind: 'sales-order',
    id: assemblyOrderId,
    number: assemblyOrderNumber,
  };
  const at = (offset, time) => `${day(offset)}T${time}:00Z`;
  const timeline = (ref, fact, when, key, params, text, extra = {}) => ({
    id: `${ref.kind}:${ref.id}:${fact}`,
    at: when,
    record: ref,
    source: 'user',
    actor: { id: actor, ...(actorName ? { name: actorName } : {}) },
    title: { key, params, text },
    refs: [record],
    attachments: [],
    severity: 'info',
    ...extra,
  });

  /** The order on the board, read on every request (core: late supplier
   * part): at risk while the assembly is ready after the delivery date. */
  const lateCard = () => {
    const assembly = lateAssembly();
    if (!late || !assembly || assembly.completed) return [];
    const due = order.delivery_date;
    const ref = {
      kind: 'assembly-order',
      id: assembly.id,
      number: assembly.number,
    };
    const atRisk = lateDates.ready > due;
    const params = {
      assembly_order: assembly.number,
      ready_date: lateDates.ready,
      due_date: due,
      part: 'NM-MOTOR-24',
      supply_date: lateDates.confirmed,
      date_basis: 'confirmed',
      purchase_order: purchase.number,
      lead_time_days: String(lateDates.lead),
    };
    const item = {
      record,
      title: customer.name,
      subtitle: machine.name,
      stage: 'procurement',
      severity: atRisk ? 'at_risk' : 'ok',
      ...(atRisk ? { severity_since: at(-3, '09:20') } : {}),
      reasons: atRisk
        ? [
            {
              severity: 'at_risk',
              key: 'sales-order.reason.assembly-after-due',
              params,
              text: `Assembly order ${assembly.number} is ready on ${lateDates.ready} after the delivery date ${due}: NM-MOTOR-24 arrives on ${lateDates.confirmed} (confirmed on ${purchase.number}), plus ${lateDates.lead} days of assembly`,
              record: purchase,
              refs: [ref],
            },
          ]
        : [],
      due,
      progress: { done: 2, total: 3 },
      file: `/v1/sales/orders/${assemblyOrderId}/file`,
      ...(atRisk
        ? {
            next_step: {
              key: 'sales-order.next.propose-date',
              params: {
                ready_date: lateDates.ready,
                due_date: due,
                purchase_order: purchase.number,
                supplier: 'Drives Supply GmbH',
                part: 'NM-MOTOR-24',
              },
              text: `Propose ${lateDates.ready} as the new delivery date to the customer, or ask Drives Supply GmbH to deliver NM-MOTOR-24 earlier`,
            },
          }
        : {}),
    };
    const entries = [
      timeline(
        record,
        'confirmed',
        at(-3, '09:20'),
        'sales-order.confirmed',
        { number: assemblyOrderNumber },
        `Order ${assemblyOrderNumber} confirmed`,
      ),
      timeline(
        purchase,
        'issued',
        at(-3, '10:05'),
        'order-purchase-order.issued',
        {
          number: purchase.number,
          supplier: 'Drives Supply GmbH',
          expected_date: lateDates.expected,
        },
        `Purchase order ${purchase.number} sent to Drives Supply GmbH, expected ${lateDates.expected}`,
      ),
      timeline(
        purchase,
        `confirmed:${id(28520)}`,
        at(0, '08:15'),
        'order-purchase-order.confirmed',
        {
          supplier: 'Drives Supply GmbH',
          delivery_date: lateDates.confirmed,
          expected_date: lateDates.expected,
          late_parts: 'NM-MOTOR-24',
        },
        `Drives Supply GmbH confirmed delivery for ${lateDates.confirmed} (expected ${lateDates.expected})`,
        { source: 'supplier_confirmation', severity: 'warning' },
      ),
    ];
    return [
      {
        order,
        record,
        item,
        entries,
        links: [
          {
            record: purchase,
            state: 'issued',
            timeline: `/v1/procurement/timeline/order-purchase-order/${purchase.id}`,
          },
        ],
      },
    ];
  };

  /** Procurement's proposal for the order: the assembly is ready the lead
   * time after the late motor. */
  const lateProposal = () => ({
    sales_order_id: assemblyOrderId,
    sales_revision: order.revision,
    blocked: false,
    today: day(0),
    delivery_date: lateDates.ready,
    lines: [
      {
        line_id: assemblyLineId,
        sku: machine.sku,
        product_revision: 'v1.0',
        name: machine.name,
        quantity: ea(ordered),
        delivery_date: lateDates.ready,
        unknown: null,
        sources: [
          {
            source: 'assembly',
            quantity: ea(ordered),
            date: lateDates.ready,
            assembly_order_id: lateAssemblyId,
            lead_time_days: lateDates.lead,
            parts_date: lateDates.confirmed,
            latest_part: {
              sku: 'NM-MOTOR-24',
              product_revision: null,
              purchase_order_id: latePurchaseId,
              purchase_order_number: purchase.number,
              date_basis: 'confirmed',
            },
          },
        ],
      },
    ],
  });
  const proposalPath = `/v1/procurement/sales-orders/${assemblyOrderId}/delivery-date-proposal`;

  /** The permissions a path of this scenario needs, or null. */
  const permission = (method, path, query) =>
    late && method === 'GET' && path === proposalPath
      ? ['procurement.purchase-order.read', 'inventory.reservation.read']
      : assemblyPermission(method, path, query);
  const answer = (path) =>
    late && path === proposalPath
      ? { status: 200, json: lateProposal() }
      : null;

  return {
    entry,
    handle: (method, path, query, body) =>
      answer(path) ?? handle(method, path, query, body),
    receive,
    permission,
    lateCard,
    lateDates: late ? { ...lateDates, purchase } : null,
  };
}
