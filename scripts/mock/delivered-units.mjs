import { articles, customer, salesOrder } from './novamotion.mjs';

// Delivered units ("as built", core#753, step 2 core#810) in the
// NovaMotion simulation: each serial number shipped from the packaging station
// order becomes an immutable unit with the version that shipped. Both
// stations carry the parts recorded at delivery, among them a numbered drive
// module with its own parts; PS-2026-0011 also has a retrofit, an inspection
// and a replaced motor inside the drive module. Synthetic only.
//
// `GET /v1/inventory/instances?serial_number=` (or `contains_article_id`,
// `contains_version_id`, `current` for where-used) and
// `GET|POST /v1/inventory/instances/{id}/changes` follow inventory-v1 1.20.
const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const uuid = '[a-f0-9-]{36}';
const listPath = '/v1/inventory/instances';
const settingsPath = '/v1/inventory/service-settings';
const casesPath = '/v1/inventory/service-cases';
const casePath = new RegExp(`^${casesPath}/(${uuid})$`);
const warrantyPath = new RegExp(`^${listPath}/(${uuid})/warranty$`);
const unitPath = new RegExp(`^${listPath}/(${uuid})$`);
export const unitTimelinePath = new RegExp(
  `^/v1/documents/timeline/delivered-unit/(${uuid})$`,
);
/** The service mail in the inbox that opened the first case. */
export const serviceMail = id(7240);
export const serviceMailUnit = id(75301);
const historyPath = new RegExp(`^${listPath}/(${uuid})/changes$`);
const recordPath = new RegExp(`^${listPath}/(${uuid})/parts-to-record$`);
export const deliveredUnitRead = 'inventory.instance.read';
export const deliveredUnitChange = 'inventory.instance.change';
const kinds = [
  'maintenance',
  'repair',
  'part_replaced',
  'retrofit',
  'inspection',
  'commissioning',
  'details',
  'assembly',
];

export const deliveredUnitPermission = (method, path) =>
  method === 'GET' &&
  (path === listPath ||
    path === casesPath ||
    path === settingsPath ||
    [historyPath, unitPath, casePath, recordPath].some((known) =>
      known.test(path),
    ))
    ? deliveredUnitRead
    : (method === 'POST' && (path === casesPath || historyPath.test(path))) ||
        (method === 'PUT' &&
          (path === settingsPath ||
            [casePath, warrantyPath].some((known) => known.test(path))))
      ? deliveredUnitChange
      : null;

const ea = (value) => ({ value: String(value), unit: 'EA' });
const article = (sku) => articles.find((item) => item.sku === sku);
const same = (a, b) =>
  a.article_id === b.article_id &&
  a.version_id === b.version_id &&
  (a.instance_id ?? null) === (b.instance_id ?? null) &&
  (a.serial_number ?? null) === (b.serial_number ?? null) &&
  (a.lot ?? null) === (b.lot ?? null) &&
  a.quantity.unit === b.quantity.unit;
const amount = (value) => Math.round(Number(value) * 1e6);
const text = (value) => String(value / 1e6);

/** The parts after one entry, or a status the owner would answer. */
function apply(parts, command) {
  const next = structuredClone(parts);
  // What comes in stands where the first part went out.
  let place = -1;
  for (const remove of command.removed ?? []) {
    let left = amount(remove.quantity?.value);
    if (!(left > 0)) return 422;
    if (place < 0) place = next.findIndex((item) => same(item, remove));
    for (const part of next.filter((item) => same(item, remove))) {
      const take = Math.min(left, amount(part.quantity.value));
      left -= take;
      part.quantity = {
        ...part.quantity,
        value: text(amount(part.quantity.value) - take),
      };
    }
    if (left) return 409;
    for (let at = next.length - 1; at >= 0; at -= 1)
      if (next[at].quantity.value === '0') next.splice(at, 1);
  }
  for (const add of command.installed ?? []) {
    if (!(amount(add.quantity?.value) > 0)) return 422;
    if ((add.components ?? []).some((inner) => inner.components?.length))
      return 422;
    const taken = next
      .flatMap((part) => [part, ...(part.components ?? [])])
      .some(
        (part) =>
          add.serial_number &&
          part.serial_number === add.serial_number &&
          part.article_id === add.article_id,
      );
    if (taken) return 409;
    const found = next.find(
      (part) =>
        same(part, add) &&
        JSON.stringify(part.details ?? []) ===
          JSON.stringify(add.details ?? []),
    );
    if (found)
      found.quantity = {
        ...found.quantity,
        value: text(amount(found.quantity.value) + amount(add.quantity.value)),
      };
    else if (place < 0) next.push(structuredClone(add));
    else next.splice(place++, 0, structuredClone(add));
  }
  return next;
}

/** `shipments()` lists Inventory's shipments of the packaging station order;
 * `release(articleId)` gives an article's first released version reference. */
export function createDeliveredUnitScenario(shipments, release, actor) {
  const ids = new Map();
  const part = (sku, quantity, extra = {}) => {
    const { article_id, version_id } = release(article(sku).id);
    return { article_id, version_id, quantity: ea(quantity), ...extra };
  };
  const driveModule = (serial, motor) =>
    part('NM-DRIVE', 1, {
      serial_number: serial,
      components: [
        part('NM-MOTOR-48', 1, { serial_number: motor }),
        part('NM-GEARBOX', 1),
      ],
    });
  // Recorded with the shipment of the two packaging stations.
  const delivered = new Map([
    [
      'PS-2026-0011',
      [
        driveModule('DM-4471', 'SM48-20931'),
        part('NM-SENSOR', 4),
        part('NM-VALVE', 2),
        part('NM-TERMINAL', 12),
      ],
    ],
    [
      'PS-2026-0012',
      [
        driveModule('DM-4472', 'SM48-20944'),
        part('NM-SENSOR', 4),
        part('NM-VALVE', 2),
        part('NM-TERMINAL', 12),
      ],
    ],
    [
      'DM-4480',
      [
        part('NM-MOTOR-48', 1, { serial_number: 'SM48-21410' }),
        part('NM-GEARBOX', 1, { lot: 'G-88' }),
      ],
    ],
  ]);
  const entry = (revision, at, command) => ({
    revision,
    changed_by: actor.actor_id,
    changed_at: at,
    command: {
      command_id: id(75390 + revision),
      expected_revision: revision - 1,
      ...command,
    },
  });
  const changes = new Map([
    [
      'PS-2026-0011',
      [
        entry(1, '2026-12-08T09:40:00Z', {
          kind: 'retrofit',
          performed_on: '2026-12-08',
          reason: 'Zwei Endlagensensoren gegen Endschalter getauscht.',
          removed: [part('NM-SENSOR', 2)],
          installed: [part('NM-SWITCH', 2)],
        }),
        entry(2, '2026-12-12T15:05:00Z', {
          kind: 'inspection',
          performed_on: '2026-12-12',
          reason:
            'Jährliche Sicherheitsprüfung: Schutzgitter und Not-Halt geprüft.',
        }),
        entry(3, '2026-12-16T11:20:00Z', {
          kind: 'part_replaced',
          performed_on: '2026-12-15',
          reason: 'Antriebsmotor getauscht, das Lager war laut.',
          case_id: id(75401),
          removed: [{ ...part('NM-DRIVE', 1), serial_number: 'DM-4471' }],
          installed: [driveModule('DM-4471', 'SM48-21307')],
        }),
      ],
    ],
  ]);
  const opened = (number, at, unit, serial, facts) => ({
    id: id(75400 + number),
    number: `SF-${String(number).padStart(8, '0')}`,
    revision: 1,
    kind: 'fault',
    state: 'open',
    instance_id: id(unit),
    serial_number: serial,
    sku: 'NM-PACKER',
    article_id: article('NM-PACKER').id,
    customer_id: customer.id,
    created_at: at,
    created_by: actor.actor_id,
    ...facts,
  });
  const cases = [
    opened(1, '2026-12-14T08:20:00Z', 75301, 'PS-2026-0011', {
      revision: 2,
      state: 'done',
      problem: 'Antrieb wird laut',
      contact: 'Jo Beispiel',
      done_at: '2026-12-16T11:20:00Z',
      work_revision: 3,
    }),
    opened(2, '2026-12-21T09:12:00Z', 75301, 'PS-2026-0011', {
      revision: 2,
      state: 'in_work',
      problem: 'Förderband bleibt stehen',
      contact: 'Jo Beispiel',
      assignee: 'Lars Lager',
      due_on: '2026-12-22',
      mail_id: serviceMail,
    }),
    opened(3, '2026-12-22T14:40:00Z', 75302, 'PS-2026-0012', {
      problem: 'Sensor am Einlauf meldet falsch',
      due_on: '2027-01-12',
    }),
    opened(4, '2026-12-22T15:10:00Z', 75302, 'PS-2026-0012', {
      kind: 'commissioning',
      problem: 'Anlage beim Kunden in Betrieb nehmen',
      assignee: 'Lars Lager',
      due_on: '2027-01-08',
    }),
  ];
  // The warranty runs from the acceptance, else from the delivery.
  let settings = { revision: 1, warranty_months: 24 };
  const accepted = new Map([['PS-2026-0011', '2026-12-05']]);
  const agreed = new Map();
  const warranty = (serial, unitId, shippedAt) => {
    const from = accepted.get(serial);
    const busy = cases.some(
      (item) =>
        item.instance_id === unitId &&
        item.kind === 'commissioning' &&
        item.state !== 'done',
    );
    const end = new Date(from ?? shippedAt);
    end.setUTCMonth(end.getUTCMonth() + (settings.warranty_months ?? 0));
    const until =
      agreed.get(serial) ??
      (busy || !settings.warranty_months
        ? undefined
        : end.toISOString().slice(0, 10));
    const state = busy
      ? 'commissioning'
      : !until
        ? undefined
        : until < new Date().toISOString().slice(0, 10)
          ? 'warranty_over'
          : 'in_warranty';
    return {
      ...(state ? { state } : {}),
      ...(from ? { accepted_on: from } : {}),
      ...(until
        ? { warranty_until: until, warranty_agreed: agreed.has(serial) }
        : {}),
    };
  };
  // Both stations left with an earlier order until the open one ships.
  const packer = release(article('NM-PACKER').id);
  const earlier = {
    sales_order_id: salesOrder.id,
    shipment_id: id(75601),
    shipped_at: '2026-12-04T10:30:00Z',
    lines: [
      {
        sku: 'NM-PACKER',
        versions: [
          {
            article_version: { label: 'v1.0', ...packer },
            quantity: ea(2),
          },
        ],
        serials: [
          { serial_number: 'PS-2026-0011' },
          { serial_number: 'PS-2026-0012' },
        ],
      },
    ],
  };
  const shipped = () => {
    const now = shipments();
    return now.length ? now : [earlier];
  };
  // One station is still being built; a drive module for it waits in stock.
  const buildingId = id(75313);
  const own = (number, serial_number, sku, assembly, built_at) => {
    const version = release(article(sku).id);
    return {
      instance_id: id(number),
      serial_number,
      sku,
      ...version,
      version: 'v1.0',
      sales_order_id: salesOrder.id,
      assembly_order_id: id(assembly),
      ...(built_at ? { built_at } : {}),
      open_cases: 0,
    };
  };
  const inHouse = () => {
    const station = own(75313, 'PS-2026-0013', 'NM-PACKER', 75502);
    const module = own(
      75314,
      'DM-4480',
      'NM-DRIVE',
      75503,
      '2026-12-18T13:20:00Z',
    );
    const inside = current(station.serial_number).some(
      (item) => item.instance_id === module.instance_id,
    );
    return [
      { ...station, state: 'building' },
      {
        ...module,
        state: inside ? 'installed' : 'in_house',
        ...(inside
          ? {
              installed_in: station.serial_number,
              installed_in_id: station.instance_id,
              installed_in_sku: station.sku,
            }
          : {}),
      },
    ];
  };
  /** The planned parts of the station with their numbers and lots. */
  const toRecord = (unitId) => {
    if (unitId !== buildingId) return [];
    const parts = current('PS-2026-0013');
    const pieces = (sku) =>
      parts
        .filter((item) => item.article_id === article(sku).id)
        .reduce((sum, item) => sum + Number(item.quantity.value), 0);
    const planned = (sku, quantity, extra) => ({
      ...release(article(sku).id),
      version: 'v1.0',
      sku,
      name: article(sku).name,
      quantity: ea(quantity),
      recorded: ea(pieces(sku)),
      serial_numbered: false,
      lot_tracked: false,
      units: [],
      lots: [],
      ...extra,
    });
    return [
      planned('NM-DRIVE', 1, {
        serial_numbered: true,
        units: inHouse()
          .filter((item) => item.state === 'in_house')
          .map(({ instance_id, serial_number, version_id, version }) => ({
            instance_id,
            serial_number,
            version_id,
            version,
          })),
      }),
      planned('NM-MOTOR-48', 2, { serial_numbered: true }),
      planned('NM-SENSOR', 4, {
        lot_tracked: true,
        lots: ['L-2026-117', 'L-2026-098'],
      }),
    ];
  };
  const inside = (parts) =>
    parts
      .filter((item) => item.instance_id)
      .flatMap((item) =>
        inHouse()
          .filter((unit) => unit.instance_id === item.instance_id)
          .map(({ instance_id, serial_number, sku, version }) => ({
            instance_id,
            serial_number,
            sku,
            version,
            components: current(serial_number),
            details: kept(serial_number),
          })),
      );
  const units = () => [...delivery(), ...inHouse()];
  const delivery = () =>
    shipped().flatMap((shipment) =>
      shipment.lines.flatMap((line) => {
        const picks = (line.versions ?? []).flatMap(
          ({ article_version, quantity }) =>
            Array(Number(quantity.value)).fill(article_version),
        );
        return (line.serials ?? []).map(({ serial_number }, index) => {
          if (!ids.has(serial_number))
            ids.set(serial_number, id(75300 + ids.size + 1));
          const version = picks[index];
          return {
            instance_id: ids.get(serial_number),
            serial_number,
            sku: line.sku,
            ...(version
              ? {
                  article_id: version.article_id,
                  version_id: version.version_id,
                  version: version.label,
                }
              : {}),
            customer_id: customer.id,
            sales_order_id: shipment.sales_order_id,
            shipment_id: shipment.shipment_id,
            shipped_at: shipment.shipped_at,
            ...warranty(
              serial_number,
              ids.get(serial_number),
              shipment.shipped_at,
            ),
            open_cases: cases.filter(
              (item) =>
                item.instance_id === ids.get(serial_number) &&
                item.state !== 'done',
            ).length,
          };
        });
      }),
    );
  const current = (serial) => {
    let parts = delivered.get(serial) ?? [];
    for (const { command } of changes.get(serial) ?? []) {
      const next = apply(parts, command);
      if (Array.isArray(next)) parts = next;
    }
    return parts;
  };
  const kept = (serial) =>
    (changes.get(serial) ?? []).reduce(
      (known, { command }) => command.details ?? known,
      [],
    );
  const foundBy = (serial, text) => {
    const parts = current(serial).flatMap((item) => [
      item,
      ...(item.components ?? []),
    ]);
    const starts = (value) => value?.toUpperCase().startsWith(text);
    const number = parts.find((item) => starts(item.serial_number));
    if (number) return number.serial_number;
    const detail = [
      ...kept(serial),
      ...parts.flatMap(({ details }) => details ?? []),
    ].find(({ name, value }) => starts(name) || starts(value));
    return detail && [detail.name, detail.value].filter(Boolean).join(': ');
  };
  const contains = (parts, articleId, versionId) =>
    parts
      .flatMap((item) => [item, ...(item.components ?? [])])
      .some(
        (item) =>
          (!articleId || item.article_id === articleId) &&
          (!versionId || item.version_id === versionId),
      );
  const find = (query) => {
    const serial = query.get('serial_number');
    const articleId = query.get('contains_article_id');
    const versionId = query.get('contains_version_id');
    const now = query.get('current');
    if (serial && !articleId && !versionId && now === null)
      return {
        status: 200,
        json: {
          items: units().filter((unit) => unit.serial_number === serial),
        },
      };
    if (!serial && !articleId && !versionId && now === null) {
      const text = (query.get('query') ?? '').toUpperCase();
      const owner = query.get('customer_id');
      const state = query.get('state');
      const offset = Number(query.get('offset') ?? 0);
      const items = units()
        .filter((unit) => !owner || unit.customer_id === owner)
        .filter((unit) =>
          state ? unit.state === state : text || unit.shipped_at,
        )
        .filter(
          (unit) =>
            unit.serial_number.startsWith(text) ||
            unit.sku.startsWith(text) ||
            foundBy(unit.serial_number, text),
        )
        .map((unit) =>
          unit.serial_number.startsWith(text) || unit.sku.startsWith(text)
            ? unit
            : { ...unit, found_by: foundBy(unit.serial_number, text) },
        )
        .sort((a, b) =>
          (b.shipped_at ?? '~').localeCompare(a.shipped_at ?? '~'),
        );
      return {
        status: 200,
        json: { items: items.slice(offset, offset + 50), total: items.length },
      };
    }
    if (serial || (!articleId && !versionId))
      return { status: 400, json: { code: 'invalid_query' } };
    const sku = query.get('sku');
    const items = units()
      .filter((unit) => !sku || unit.sku === sku)
      .filter((unit) =>
        contains(
          now === 'true'
            ? current(unit.serial_number)
            : (delivered.get(unit.serial_number) ?? []),
          articleId,
          versionId,
        ),
      )
      .sort((a, b) => (b.shipped_at ?? '~').localeCompare(a.shipped_at ?? '~'));
    return {
      status: 200,
      json: { items: items.slice(0, 50), total: items.length },
    };
  };
  const record = (serial, command) => {
    const entries = changes.get(serial) ?? [];
    const repeated = entries.find(
      (item) => item.command.command_id === command?.command_id,
    );
    if (repeated) return { status: 200, json: repeated };
    const removed = command?.removed ?? [];
    const installed = command?.installed ?? [];
    const tomorrow = new Date(Date.now() + 86_400_000)
      .toISOString()
      .slice(0, 10);
    if (
      typeof command?.reason !== 'string' ||
      !command.reason.trim() ||
      command.reason.length > 500 ||
      (command.kind !== undefined && !kinds.includes(command.kind)) ||
      (command.kind === 'part_replaced' &&
        (!removed.length || !installed.length)) ||
      (command.performed_on !== undefined &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(command.performed_on) ||
          command.performed_on > tomorrow))
    )
      return { status: 422, json: { code: 'invalid_change' } };
    if (command.expected_revision !== entries.length)
      return { status: 409, json: { code: 'stale_revision' } };
    const next = apply(current(serial), command);
    if (!Array.isArray(next))
      return { status: next, json: { code: 'component_mismatch' } };
    const created = {
      revision: entries.length + 1,
      changed_by: actor.actor_id,
      changed_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      command,
    };
    changes.set(serial, [...entries, created]);
    const closed = cases.find((item) => item.id === command.case_id);
    // Only the customer's acceptance ends a commissioning.
    if (closed && (closed.kind === 'commissioning') !== !!command.accepted)
      return { status: 409, json: {} };
    if (closed?.kind === 'commissioning')
      accepted.set(
        serial,
        command.performed_on ?? created.changed_at.slice(0, 10),
      );
    if (closed)
      Object.assign(closed, {
        state: 'done',
        revision: closed.revision + 1,
        done_at: created.changed_at,
        work_revision: created.revision,
      });
    return { status: 201, json: created };
  };
  const facts = (body) => ({
    problem: body?.problem,
    contact: body?.contact,
    assignee: body?.assignee,
    due_on: body?.due_on,
  });
  const serviceCases = (path, query, method, body) => {
    const one = casePath.exec(path)?.[1];
    if (method === 'GET' && !one) {
      const items = cases
        .filter(
          (item) =>
            (!query.get('instance_id') ||
              item.instance_id === query.get('instance_id')) &&
            (!query.get('customer_id') ||
              item.customer_id === query.get('customer_id')) &&
            (!query.get('number') || item.number === query.get('number')) &&
            (!query.get('state') ||
              (query.get('state') === 'done') === (item.state === 'done')),
        )
        .sort((a, b) =>
          query.get('order') === 'due'
            ? (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999')
            : b.number.localeCompare(a.number),
        );
      return { status: 200, json: { items, next_after: null } };
    }
    if (method === 'POST') {
      const repeated = cases.find((item) => item.id === body?.id);
      if (repeated) return { status: 200, json: repeated };
      const unit = units().find(
        (item) => item.instance_id === body?.instance_id,
      );
      if (!unit) return { status: 404, json: { code: 'not_found' } };
      if (!body.problem?.trim())
        return { status: 422, json: { code: 'invalid_case' } };
      const created = {
        ...opened(
          cases.length + 1,
          new Date().toISOString(),
          0,
          unit.serial_number,
          facts(body),
        ),
        id: body.id,
        kind: body.kind ?? 'fault',
        instance_id: unit.instance_id,
        mail_id: body.mail_id,
      };
      cases.push(created);
      return { status: 201, json: created };
    }
    const item = cases.find((known) => known.id === one);
    if (!item) return { status: 404, json: { code: 'not_found' } };
    if (method === 'PUT') {
      if (item.state === 'done' || item.revision !== body?.expected_revision)
        return { status: 409, json: { code: 'stale_revision' } };
      Object.assign(item, facts(body), {
        state: body.state,
        revision: item.revision + 1,
      });
    }
    return { status: 200, json: item };
  };
  return (path, query, method = 'GET', body) => {
    if (path === settingsPath) {
      if (method === 'PUT') {
        if (body?.expected_revision !== settings.revision)
          return { status: 409, json: { code: 'stale_revision' } };
        settings = {
          revision: settings.revision + 1,
          ...(body.warranty_months
            ? { warranty_months: body.warranty_months }
            : {}),
        };
      }
      return { status: 200, json: settings };
    }
    const agree = warrantyPath.exec(path)?.[1];
    if (agree) {
      const found = units().find((item) => item.instance_id === agree);
      if (!found) return { status: 404, json: { code: 'not_found' } };
      if (body?.warranty_until)
        agreed.set(found.serial_number, body.warranty_until);
      else agreed.delete(found.serial_number);
      path = `${listPath}/${agree}`;
    }
    if (path.startsWith(casesPath))
      return serviceCases(path, query, method, body);
    if (path === listPath) return find(query);
    const single = unitPath.exec(path)?.[1];
    if (single) {
      const found = units().find((item) => item.instance_id === single);
      return found
        ? {
            status: 200,
            json: {
              ...(found.shipped_at
                ? {
                    assembly_order_id: id(75501),
                    built_at: '2026-12-02T15:10:00Z',
                  }
                : {}),
              ...found,
            },
          }
        : { status: 404, json: { code: 'not_found' } };
    }
    const wanted = recordPath.exec(path)?.[1];
    if (wanted) return { status: 200, json: { items: toRecord(wanted) } };
    const match = historyPath.exec(path);
    const unit = units().find((item) => item.instance_id === match?.[1]);
    if (!unit) return { status: 404, json: { code: 'not_found' } };
    const serial = unit.serial_number;
    if (method === 'POST') return record(serial, body);
    const after = Number(query.get('after_revision') ?? 0);
    const entries = changes.get(serial) ?? [];
    return {
      status: 200,
      json: {
        revision: entries.length,
        delivered_components: delivered.get(serial) ?? [],
        current_components: current(serial),
        details: kept(serial),
        units: inside(current(serial)),
        items: entries.filter((item) => item.revision > after).slice(0, 25),
        next_after_revision: null,
      },
    };
  };
}
