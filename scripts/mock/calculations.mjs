import { randomUUID } from 'node:crypto';

// The internal calculation of a synthetic quotation (sales-v1.yaml). Sales
// computes for real; this mirrors its steps in whole cents so the sandbox
// shows consistent figures.
export const calculationPermissions = [
  'sales.calculation.read',
  'sales.calculation.write',
];

const cents = (money) => Math.round(Number(money.amount) * 100);
const eur = (value) => ({ amount: (value / 100).toFixed(2), currency: 'EUR' });
const sum = (values) => values.reduce((total, value) => total + value, 0);
const rate = (amount, unit) => ({
  amount,
  currency: 'EUR',
  per: { value: '1', unit },
});

/** Splits a total by weights; the largest remainders get the cents left. */
function split(total, weights) {
  const all = sum(weights);
  const used = all ? weights : weights.map(() => 1);
  const base = all || weights.length;
  const parts = used.map((weight) => Math.floor((total * weight) / base));
  const order = used
    .map((weight, index) => [((total * weight) / base) % 1, index])
    .sort((a, b) => b[0] - a[0]);
  for (const [, index] of order.slice(0, total - sum(parts))) parts[index] += 1;
  return parts;
}

/** What a service article costs in the sandbox. */
const services = {
  'NM-SERVICE-COMM': {
    name: 'Commissioning on site',
    cost: '65',
    charge: '110',
  },
};

function costed(input) {
  const known = services[input.sku];
  const time = '2026-12-01T09:00:00Z';
  const source = input.sku && {
    name: known?.name ?? input.sku,
    ...(known
      ? {
          cost_rate: rate(known.cost, 'H'),
          charge_rate: rate(known.charge, 'H'),
        }
      : {}),
    taken_at: time,
  };
  const at = (price) =>
    price && input.quantity && price.per.unit === input.quantity.unit
      ? eur(
          Math.round(
            (Number(input.quantity.value) * Number(price.amount) * 100) /
              Number(price.per.value),
          ),
        )
      : undefined;
  const cost =
    input.kind === 'other'
      ? input.amount
      : at(input.cost_rate ?? source?.cost_rate);
  const value =
    input.kind === 'labour'
      ? at(input.charge_rate ?? source?.charge_rate)
      : cost;
  return {
    ...input,
    name: input.title ?? source?.name,
    ...(source ? { source } : {}),
    ...(cost ? { cost } : {}),
    ...(value ? { value } : {}),
  };
}

function sums(costs) {
  const of = (kind) =>
    sum(
      costs
        .filter((line) => line.kind === kind && line.value)
        .map((line) => cents(line.value)),
    );
  return {
    material: of('material'),
    labour: of('labour'),
    other: of('other'),
    hours: sum(
      costs
        .filter(
          ({ kind, quantity }) => kind === 'labour' && quantity?.unit === 'H',
        )
        .map(({ quantity }) => Number(quantity.value)),
    ),
    cost: costs.every((line) => line.cost)
      ? sum(costs.map((line) => cents(line.cost)))
      : null,
  };
}

function figures(own, markup, shared, reserve, price, inside = true) {
  const subtotal =
    own.material + markup + own.labour + own.other + (inside ? shared : 0);
  const margin = own.cost === null ? null : price - own.cost;
  return {
    material: eur(own.material),
    markup: eur(markup),
    hours: String(own.hours),
    labour: eur(own.labour),
    other: eur(own.other),
    shared: eur(shared),
    subtotal: eur(subtotal),
    reserve: eur(reserve),
    before_rounding: eur(subtotal + reserve),
    price: eur(price),
    ...(margin === null
      ? {}
      : {
          cost: eur(own.cost),
          margin: eur(margin),
          ...(price
            ? {
                margin_percent: String(
                  Math.round((margin * 1000) / price) / 10,
                ),
              }
            : {}),
        }),
  };
}

export function calculate({ settings, packages = [], shared = [] }) {
  const project = shared.map(costed);
  const rows = packages.map((item) => ({
    ...item,
    costs: (item.costs ?? []).map(costed),
  }));
  const own = rows.map((item) => sums(item.costs));
  const common = sums(project);
  const all = sums([...rows.flatMap((item) => item.costs), ...project]);
  const percent = (value, text) => Math.round((value * Number(text)) / 100);
  const markup = percent(all.material, settings.material_markup_percent);
  const markups = split(
    markup,
    [...own, common].map((one) => one.material),
  );
  const commonMarkup = markups.pop();
  const values = own.map(
    (one, index) => one.material + markups[index] + one.labour + one.other,
  );
  const hours = own.map((one) => one.hours);
  const allocation = settings.allocation ?? 'hours';
  const by =
    allocation === 'hours' && sum(hours)
      ? 'hours'
      : sum(values)
        ? 'value'
        : 'equal';
  const weights = by === 'hours' ? hours : values;
  const projectValue =
    common.material + commonMarkup + common.labour + common.other;
  const shares = split(projectValue, weights);
  const subtotals = values.map((value, index) => value + shares[index]);
  const reserve = percent(
    Math.max(sum(subtotals), projectValue),
    settings.reserve_percent,
  );
  const reserves = split(reserve, subtotals);
  const costs = common.cost === null ? null : split(common.cost, weights);
  const step = cents(settings.rounding_step);
  const priced = rows.map((item, index) => {
    const before = subtotals[index] + reserves[index];
    const pieces = item.pieces ?? 1;
    const by = pieces > 1 ? Math.max(step, 1) * pieces : step;
    const price =
      !by || !before
        ? before
        : Math.max(by, Math.floor(before / by + 0.5) * by);
    const cost =
      own[index].cost === null || !costs
        ? null
        : own[index].cost + costs[index];
    return {
      ...item,
      figures: figures(
        { ...own[index], cost },
        markups[index],
        shares[index],
        reserves[index],
        price,
      ),
    };
  });
  const total = sum(priced.map((item) => cents(item.figures.price)));
  const gaps = [...rows.flatMap((item) => item.costs), ...project].flatMap(
    (line) => {
      const missing =
        !line.quantity && line.kind !== 'other'
          ? 'quantity'
          : !line.value
            ? 'price'
            : !line.cost
              ? 'cost'
              : null;
      return missing ? [{ cost_id: line.id, name: line.name, missing }] : [];
    },
  );
  return {
    settings: { ...settings, allocation },
    packages: priced,
    shared: project,
    figures: figures(all, markup, projectValue, reserve, total, false),
    allocated_by: by,
    ...(gaps.length ? { gaps } : {}),
  };
}

const compared = (line) =>
  JSON.stringify([line.quantity, line.cost, line.value]);
const side = ({ quantity, cost, value }) => ({
  ...(quantity ? { quantity } : {}),
  ...(cost ? { cost } : {}),
  ...(value ? { value } : {}),
});

function difference(before, after) {
  const lines = (state) => [
    ...state.packages.flatMap((item) =>
      item.costs.map((line) => ({ line, package: item.title })),
    ),
    ...state.shared.map((line) => ({ line })),
  ];
  const old = new Map(lines(before).map((row) => [row.line.id, row]));
  const now = new Map(lines(after).map((row) => [row.line.id, row]));
  const row = (kind, found, was, is) => ({
    cost_id: found.line.id,
    ...(found.package ? { package: found.package } : {}),
    name: found.line.name,
    kind,
    ...(was ? { before: side(was.line) } : {}),
    ...(is ? { after: side(is.line) } : {}),
  });
  const changed =
    JSON.stringify(before.settings) !== JSON.stringify(after.settings);
  return {
    costs: [
      ...[...now].flatMap(([id, is]) => {
        const was = old.get(id);
        if (!was) return [row('added', is, null, is)];
        return compared(was.line) === compared(is.line)
          ? []
          : [row('changed', is, was, is)];
      }),
      ...[...old].flatMap(([id, was]) =>
        now.has(id) ? [] : [row('removed', was, was, null)],
      ),
    ],
    ...(changed
      ? { settings: { before: before.settings, after: after.settings } }
      : {}),
    before: before.figures,
    after: after.figures,
  };
}

/** The approved example: loading a machine with a robot, five packages. */
export function exampleCalculation() {
  const id = (number) =>
    `52000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
  const work = (number, title, hours) => ({
    id: id(number),
    kind: 'labour',
    title,
    quantity: { value: hours, unit: 'H' },
    cost_rate: rate('75', 'H'),
    charge_rate: rate('110', 'H'),
  });
  const packages = [
    [
      'Roboter und Sockel',
      '34050',
      '84',
      'Sechsachsroboter auf geschweißtem Sockel:\n\n- Lieferung und Aufbau\n- Referenzlauf mit Ihren Teilen',
    ],
    [
      'Greifer',
      '11400',
      '80',
      'Greifer für **zwei Blechformate** mit Teileüberwachung.',
    ],
    ['Schutzzaun', '2000', '48'],
    ['Zuführband', '3790', '68'],
    ['Schaltschrank', '6760', '124'],
  ].map(([title, material, hours, text], index) => ({
    id: id(index + 1),
    title,
    ...(text ? { text } : {}),
    costs: [
      {
        id: id(100 + index),
        kind: 'material',
        title: `Zukaufteile ${title}`,
        quantity: { value: '1', unit: 'EA' },
        cost_rate: rate(material, 'EA'),
      },
      work(200 + index, 'Montage und Prüfung', hours),
    ],
  }));
  return {
    settings: {
      material_markup_percent: '15',
      reserve_percent: '5',
      rounding_step: { amount: '100.00', currency: 'EUR' },
      allocation: 'hours',
    },
    packages,
    shared: [
      work(300, 'Projektleitung', '172'),
      {
        id: id(301),
        kind: 'other',
        title: 'Reisekosten',
        amount: { amount: '1055.00', currency: 'EUR' },
      },
    ],
  };
}

/** The offer lines a calculation writes, as `priceOffer` takes them. */
export const calculatedLines = (state) =>
  state.packages.map((item) => ({
    id: item.id,
    product: { sku: item.sku, name: item.title },
    unit: item.sku ? 'EA' : 'LS',
    pieces: String(item.pieces ?? 1),
    price: String(Number(item.figures.price.amount) / (item.pieces ?? 1)),
    manual: true,
    ownTitle: true,
    text: item.text,
  }));

/** Calculations by quotation and version, next to the quotations. */
export function createCalculations(actor) {
  const kept = new Map();
  const key = (id, version) => `${id}:${version}`;
  const get = (id, version) => kept.get(key(id, version));
  const save = (id, version, state, template) => {
    const old = get(id, version);
    const saved = {
      revision: (old?.revision ?? 0) + 1,
      updated_at: new Date().toISOString(),
      updated_by: actor,
      ...((template ?? old?.template) ? { template: true } : {}),
      state,
    };
    kept.set(key(id, version), saved);
    return saved;
  };
  const view = (id, version, offer) => {
    const { state, ...saved } = get(id, version);
    return {
      quotation_id: id,
      version,
      ...saved,
      ...(offer
        ? {
            offer: {
              total: offer.total,
              matches:
                offer.lines.length === state.packages.length &&
                state.packages.every(
                  (item, index) =>
                    offer.lines[index].name === item.title &&
                    offer.lines[index].net.amount === item.figures.price.amount,
                ),
            },
          }
        : {}),
      ...state,
    };
  };
  return {
    get,
    save,
    view,
    freeze: (id, version) => {
      const saved = get(id, version);
      if (saved) saved.frozen_at = new Date().toISOString();
    },
    copy: (id, from, to, target = id) => {
      const saved = get(id, from);
      if (saved) save(target, to, structuredClone(saved.state));
    },
    renew: (state) => {
      const input = structuredClone(state);
      const lines = [
        ...input.packages.flatMap((item) => item.costs),
        ...input.shared,
      ];
      for (const row of [...input.packages, ...lines]) row.id = randomUUID();
      return calculate({
        settings: input.settings,
        packages: input.packages.map(({ figures: _figures, ...item }) => ({
          ...item,
          costs: item.costs.map(entered),
        })),
        shared: input.shared.map(entered),
      });
    },
    drop: (id, version) => kept.delete(key(id, version)),
    changes: (id, version) =>
      difference(get(id, version - 1).state, get(id, version).state),
    unchanged: (id, version) => {
      const { state } = get(id, version);
      return difference(state, state);
    },
  };
}

/** A line as a person entered it, without what was computed. */
function entered({ name: _n, source: _s, cost: _c, value: _v, ...line }) {
  return line;
}
