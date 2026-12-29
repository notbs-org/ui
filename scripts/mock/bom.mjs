import { stockRunBoms } from './stock-runs.mjs';

const unit = 'EA';
const released = 'released';
const source = 'authored';
const parent = {
  sku: 'NM-PACKER',
  revision: 'v1.0',
  name: 'Packaging station',
  identifier: 'NM-PACKER/v1.0',
  usage: 'top_level',
  status: released,
  source,
  version: 2,
  line_count: 4,
  valid_from: '2026-01-01',
  reference: { family: 'Packaging stations' },
};
const { reference: _family, ...plain } = parent;
const drive = {
  ...plain,
  line_count: 4,
  sku: 'NM-DRIVE',
  name: 'Drive module',
  identifier: 'NM-DRIVE/v1.0',
  usage: 'subassembly',
};
const gearbox = {
  ...drive,
  sku: 'NM-GEARBOX',
  name: 'Planetary gearbox 1:10',
  identifier: 'NM-GEARBOX/v1.0',
  line_count: 2,
};
const draft = {
  ...plain,
  revision: 'draft',
  identifier: 'NM-PACKER/draft',
  status: 'draft',
  version: 1,
  line_count: 3,
  based_on_revision: 'v1.0',
  valid_from: undefined,
  // Sent by an API access (core boms:import); a person releases it.
  origin: {
    kind: 'import',
    import_id: '6a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
    actor_name: 'CAD-Import',
    cad_revision: 'B.2',
    drawing_number: 'ZN-4711',
    imported_at: '2026-12-18T14:32:00Z',
    report: {
      key: 'NM-PACKER/draft',
      dry_run: false,
      imported_at: '2026-12-18T14:32:00Z',
      actor_name: 'CAD-Import',
      source: { sku: 'NM-PACKER', revision: 'draft', cad_revision: 'B.2' },
      articles: {
        created: [
          {
            sku: 'NM-SENSOR-IOL',
            name: 'Inductive sensor M12 IO-Link',
            filled: ['kind', 'purchase_price'],
          },
        ],
        updated: [],
        unchanged: ['NM-DRIVE', 'NM-FERRULE', 'NM-PACKER'],
      },
      revisions: [
        {
          sku: 'NM-DRIVE',
          revision: 'v1.0',
          identifier: 'NM-DRIVE/v1.0',
          outcome: 'unchanged',
          status: released,
        },
        {
          sku: 'NM-PACKER',
          revision: 'draft',
          identifier: 'NM-PACKER/draft',
          outcome: 'created',
          status: 'draft',
          version: 1,
        },
      ],
      draft: {
        sku: 'NM-PACKER',
        revision: 'draft',
        identifier: 'NM-PACKER/draft',
        outcome: 'created',
        status: 'draft',
        version: 1,
      },
      conflicts: [
        {
          sku: 'NM-FERRULE',
          field: 'name',
          stored: 'Cable ferrule',
          imported: 'Wire end ferrule 1.5 mm²',
          detail: 'The stored name is kept.',
        },
        {
          sku: 'NM-PACKER',
          field: 'net_weight_kg',
          imported: '1.2',
          detail:
            'NM-PACKER has no kind yet; its weight is filled by an import after somebody chose one',
        },
      ],
      drawings: [
        { sku: 'NM-PACKER', drawing_number: 'ZN-4711', cad_revision: 'B.2' },
      ],
    },
  },
};
const ea = (pieces) => ({ value: String(pieces), unit });
const assemblyLine = (position, record, pieces) => ({
  position,
  sku: record.sku,
  revision: record.revision,
  name: record.name,
  pieces,
  quantity: ea(pieces),
  unit,
  kind: 'assembly',
});
const partLine = (position, sku, name, pieces) => ({
  position,
  sku,
  name,
  pieces,
  quantity: ea(pieces),
  unit,
  kind: 'component',
});
const driveLine = assemblyLine(1, drive, 2);
const motorLine = partLine(1, 'NM-MOTOR-24', 'Drive motor 24 V, 250 W', 1);
// Three levels: packaging station > drive module > gearbox.
const lines = {
  [parent.identifier]: [
    driveLine,
    partLine(2, 'NM-SENSOR', 'Inductive sensor M12', 4),
    partLine(3, 'NM-FERRULE', 'Cable ferrule', 20),
    partLine(4, 'NM-CABLE', 'Control cable 5 m', 2),
  ],
  [drive.identifier]: [
    motorLine,
    partLine(2, 'NM-ENDPLATE', 'Motor mounting end plate', 2),
    assemblyLine(3, gearbox, 1),
    partLine(4, 'NM-FERRULE', 'Cable ferrule', 6),
  ],
  [gearbox.identifier]: [
    partLine(1, 'NM-SHAFT', 'Output shaft 20 mm', 1),
    partLine(2, 'NM-BEARING', 'Ball bearing 6204', 2),
  ],
  // Planning recipes for the exact products in the shared Sales catalog.
  'NM-MOTOR-24/v1.0': [
    partLine(1, 'NM-ENDPLATE', 'Motor mounting end plate', 2),
    partLine(2, 'NM-TERMINAL', 'Terminal block', 1),
  ],
  'NM-MOTOR-48/v1.0': [
    partLine(1, 'NM-ENDPLATE', 'Motor mounting end plate', 2),
    partLine(2, 'NM-SENSOR', 'Inductive sensor M12', 1),
    partLine(3, 'NM-WASHER', 'Lock washer M8', 4),
  ],
  'NM-DRIVE/v1.1': [
    motorLine,
    assemblyLine(2, gearbox, 1),
    partLine(3, 'NM-FERRULE', 'Cable ferrule', 6),
  ],
  // The draft forgets the cable, takes a pricier sensor and triples the ferrules.
  [draft.identifier]: [
    driveLine,
    partLine(2, 'NM-SENSOR-IOL', 'Inductive sensor M12 IO-Link', 4),
    partLine(3, 'NM-FERRULE', 'Cable ferrule', 60),
  ],
};
// Purchase prices in EUR cents and whether a preferred supplier is set.
const purchase = {
  'NM-SENSOR': [3850, true],
  'NM-SENSOR-IOL': [6190, false],
  'NM-FERRULE': [12, true],
  'NM-CABLE': [1480, true],
  'NM-MOTOR-24': [18900, true],
  'NM-ENDPLATE': [1240, true],
  'NM-SHAFT': [2250, true],
  'NM-BEARING': [695, false],
};
const euro = (cents) => ({
  amount: `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`,
  currency: 'EUR',
});
// A unit price is exact and comes without trailing zeros.
const unitPrice = (cents) => {
  const { amount, currency } = euro(cents);
  return { amount: String(Number(amount)), currency };
};
// Unit price, cost and supplier per node, rolled up into assemblies.
function priced(nodes) {
  return nodes.map((node) => {
    if (node.kind === 'assembly') {
      const children = priced(node.children);
      const sum = children.every((child) => child.cents !== undefined)
        ? children.reduce((total, child) => total + child.cents, 0n)
        : undefined;
      return {
        ...node,
        children,
        cents: sum,
        ...(sum === undefined ? {} : { cost: euro(sum) }),
      };
    }
    const [price, preferred] = purchase[node.sku] ?? [];
    const cents =
      price === undefined ? undefined : BigInt(price) * BigInt(node.quantity);
    return {
      ...node,
      cents,
      ...(price === undefined
        ? {}
        : {
            unit_price: {
              ...unitPrice(BigInt(price)),
              per: { value: '1', unit },
            },
            cost: euro(cents),
          }),
      supplier: preferred ? 'preferred' : 'missing',
    };
  });
}
const strip = (nodes) =>
  nodes.map(({ cents: _cents, ...node }) => ({
    ...node,
    children: strip(node.children),
  }));
function costSummary(tree) {
  const parts = totals(tree, 'component');
  const prices = parts.map((part) => purchase[part.sku] ?? []);
  const unpriced = prices.filter(([price]) => price === undefined).length;
  const total = tree.reduce(
    (sum, node) =>
      sum === undefined || node.cents === undefined
        ? undefined
        : sum + node.cents,
    0n,
  );
  return {
    ...(unpriced || total === undefined ? {} : { total: euro(total) }),
    priced: parts.length - unpriced,
    unpriced,
    without_supplier: prices.filter(([, preferred]) => !preferred).length,
  };
}

const released_ = [parent, drive, gearbox];
const reference = ({ sku, revision, name, identifier }) => ({
  sku,
  revision,
  name,
  identifier,
});

function explode(record, quantity, path, level) {
  return (lines[record.identifier] ?? record.lines).map((line) => {
    const total = String(quantity * BigInt(line.pieces));
    if (line.kind === 'component')
      return {
        sku: line.sku,
        name: line.name,
        kind: 'component',
        quantity: total,
        unit,
        path: `${path}>${line.sku}`,
        level,
        pieces_per_parent: line.pieces,
        quantity_per_parent: ea(line.pieces),
        children: [],
      };
    const child = [...released_, ...stockRunBoms].find(
      (row) => row.sku === line.sku && row.revision === line.revision,
    );
    const childPath = `${path}>${child.identifier}`;
    return {
      sku: child.sku,
      name: child.name,
      revision: child.revision,
      kind: 'assembly',
      quantity: total,
      unit,
      path: childPath,
      level,
      pieces_per_parent: line.pieces,
      quantity_per_parent: ea(line.pieces),
      children: explode(child, BigInt(total), childPath, level + 1),
    };
  });
}

function totals(tree, kind, withCost = false) {
  const sums = new Map();
  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.kind === kind) {
        const key = `${node.sku}/${node.revision ?? ''}`;
        const entry = sums.get(key) ?? {
          sku: node.sku,
          name: node.name,
          ...(node.revision ? { revision: node.revision } : {}),
          quantity: 0n,
          unit,
        };
        entry.quantity += BigInt(node.quantity);
        sums.set(key, entry);
      }
      walk(node.children);
    }
  };
  walk(tree);
  return [...sums.values()].map((entry) => {
    const quantity = String(entry.quantity);
    const [price] = purchase[entry.sku] ?? [];
    return {
      ...entry,
      quantity,
      // Priced trees carry the cost of each bought part, as the owner does.
      ...(withCost && kind === 'component' && price !== undefined
        ? {
            unit_price: {
              ...unitPrice(BigInt(price)),
              per: { value: '1', unit },
            },
            cost: euro(BigInt(price) * entry.quantity),
          }
        : {}),
    };
  });
}

// Every path from a top-level revision down to a direct use of `sku`.
function usagePaths(sku) {
  const found = [];
  const walk = (record, steps) => {
    for (const line of lines[record.identifier]) {
      const next = [
        ...steps,
        {
          ...reference(record),
          pieces: line.pieces,
          quantity: ea(line.pieces),
        },
      ];
      if (line.sku === sku) found.push(next);
      else if (line.kind === 'assembly')
        walk(
          released_.find((row) => row.sku === line.sku),
          next,
        );
    }
  };
  walk(parent, []);
  return found;
}

export function simulateBom(path, query, method, mode) {
  const records =
    mode === 'stock-runs' ? stockRunBoms : [drive, gearbox, parent, draft];
  const missing = {
    status: 404,
    code: 'not_found',
    detail: 'No synthetic revision in this scope.',
  };
  const own =
    /^\/v1\/manufacturing\/boms\/([^/]+)\/([^/]+)\/(plausibility|reference)$/.exec(
      path,
    );
  const target =
    own &&
    mode !== 'stock-runs' &&
    records.find((row) => row.sku === own[1] && row.revision === own[2]);
  if (own && method === 'POST' && own[3] === 'plausibility')
    return target ? plausibility(target) : missing;
  if (
    own &&
    own[3] === 'reference' &&
    (method === 'PUT' || method === 'DELETE')
  ) {
    if (!target) return missing;
    if (target.status !== released)
      return {
        status: 409,
        code: 'not_released',
        detail: 'Only a released revision can be a reference.',
      };
    if (method === 'DELETE') {
      delete target.reference;
      return { status: 204 };
    }
    target.reference = { family: target.sku };
    return target;
  }
  if (method !== 'GET')
    return mode === 'conflict'
      ? {
          status: 409,
          code: 'stale_revision',
          detail: 'Synthetic concurrent draft update.',
        }
      : {
          status: 501,
          code: 'unsupported',
          detail: 'Use the live owner rehearsal for BOM writes.',
        };
  const empty = mode === 'empty';
  const asOf = query.get('as_of') || undefined;
  if (path === '/v1/manufacturing/boms') {
    const text = query.get('q')?.toLowerCase();
    const sku = query.get('sku');
    const status = query.get('status') ?? released;
    const items = empty
      ? []
      : records.filter(
          (row) =>
            (!text ||
              `${row.identifier} ${row.name}`.toLowerCase().includes(text)) &&
            (!sku || row.sku === sku) &&
            (status === 'all' || row.status === status),
        );
    if (query.get('sort') === 'name')
      items.sort((a, b) => a.name.localeCompare(b.name));
    return {
      items: items.map((row) => ({
        ...row,
        ...(asOf
          ? { effective: row.status === released && row.valid_from <= asOf }
          : {}),
      })),
      next_after: null,
    };
  }
  if (path === '/v1/manufacturing/assembly-skus')
    return {
      skus: empty ? [] : [...new Set(records.map(({ sku }) => sku))].sort(),
      truncated: false,
    };
  if (path === '/v1/manufacturing/bom-articles') {
    const revisions = (sku) =>
      records
        .filter((row) => row.sku === sku)
        .sort((a, b) => b.status.localeCompare(a.status))
        .map(({ revision, status }) => ({ revision, status, effective: true }));
    return {
      items: (empty ? [] : (query.get('skus') ?? '').split(','))
        .map((sku) => ({ sku, revisions: revisions(sku) }))
        .filter((item) => item.revisions.length),
    };
  }
  if (path === '/v1/manufacturing/explosions') {
    const sku = query.get('sku');
    const revision = query.get('revision');
    // A named revision may be a draft, as on the BOM page.
    const root = records.find(
      (row) =>
        row.sku === sku &&
        (row.status === released || revision) &&
        (!revision || row.revision === revision),
    );
    if (empty || !root) return missing;
    const quantity = query.get('quantity') ?? '1';
    const costs = query.getAll('include').includes('costs');
    const exploded = explode(root, BigInt(quantity), root.identifier, 1);
    const rolled = costs ? priced(exploded) : exploded;
    const tree = costs ? strip(rolled) : exploded;
    let depth = 0;
    let edges = 0;
    const measure = (nodes) => {
      for (const node of nodes) {
        edges += 1;
        depth = Math.max(depth, node.level);
        measure(node.children);
      }
    };
    measure(tree);
    return {
      root,
      basis: 'gross',
      tree,
      materials: totals(tree, 'component', costs),
      assemblies: totals(tree, 'assembly'),
      unit,
      quantity,
      as_of: asOf,
      depth,
      edges,
      ...(costs ? { cost: costSummary(rolled) } : {}),
    };
  }
  if (path.startsWith('/v1/manufacturing/where-used/')) {
    const component = path.split('/').at(-1);
    const view = query.get('mode') ?? 'paths';
    const paths = empty ? [] : usagePaths(component);
    const product = (steps) =>
      String(steps.reduce((total, step) => total * BigInt(step.pieces), 1n));
    const direct = new Map();
    for (const steps of paths) {
      const last = steps.at(-1);
      direct.set(last.identifier, {
        cursor: last.identifier,
        relation: 'direct',
        parent: reference(last),
        pieces: last.pieces,
        quantity: ea(last.pieces),
      });
    }
    const items =
      view === 'direct'
        ? [...direct.values()]
        : view === 'paths'
          ? paths.map((steps) => ({
              cursor: steps.map((step) => step.identifier).join('>'),
              relation: steps.length === 1 ? 'direct' : 'indirect',
              top_level: reference(steps[0]),
              steps,
              quantity_per_top_level_piece: product(steps),
              unit,
            }))
          : paths.length
            ? [
                {
                  cursor: parent.identifier,
                  top_level: reference(parent),
                  path_count: paths.length,
                  unit,
                  quantity_per_top_level_piece: String(
                    paths.reduce(
                      (sum, steps) => sum + BigInt(product(steps)),
                      0n,
                    ),
                  ),
                },
              ]
            : [];
    return {
      component,
      mode: view,
      as_of: asOf,
      complete: true,
      next_after: null,
      items,
    };
  }
  const identifier = path.slice('/v1/manufacturing/boms/'.length);
  const record = records.find((row) => row.identifier === identifier);
  return empty || !record
    ? missing
    : {
        ...record,
        lines: record.lines ?? lines[record.identifier],
        revisions: records.filter((row) => row.sku === record.sku),
        // The report carries the check as it was at import.
        ...(record.origin && {
          origin: {
            ...record.origin,
            report: {
              ...record.origin.report,
              plausibility: plausibility(record),
            },
          },
        }),
      };
}

// The deterministic plausibility check against the family's reference, as
// Manufacturing reports it: bought parts per piece of the product.
const parts = (record) => priced(explode(record, 1n, record.identifier, 1));
function bought(record) {
  return totals(parts(record), 'component').map((part) => {
    const [price, preferred] = purchase[part.sku] ?? [];
    return {
      ...part,
      quantity: BigInt(part.quantity),
      price: price === undefined ? undefined : BigInt(price),
      preferred: !!preferred,
    };
  });
}
const signed = (value) => (value > 0n ? `+${value}` : String(value));
function percent(candidate, reference) {
  if (reference <= 0n) return undefined;
  const scaled = (candidate - reference) * 200n;
  const rounded = ((scaled < 0n ? -scaled : scaled) / reference + 1n) / 2n;
  return scaled < 0n ? -rounded : rounded;
}
const stem = (name) => {
  const head = name.split(/\d/)[0].trim().toLowerCase();
  return head.length >= 3 ? head : undefined;
};
const sum = (rows) =>
  rows.every((row) => row.price !== undefined)
    ? rows.reduce((total, row) => total + row.price * row.quantity, 0n)
    : undefined;
const priceOf = (cents) =>
  cents === undefined ? {} : { ...unitPrice(cents), per: { value: '1', unit } };
function plausibility(record) {
  const ref = (row) => ({
    sku: row.sku,
    revision: row.revision,
    identifier: row.identifier,
    name: row.name,
  });
  const ours = bought(record);
  const findings = [];
  for (const part of ours) {
    if (part.price === undefined)
      findings.push({
        severity: 'warning',
        code: 'no_price',
        sku: part.sku,
        name: part.name,
        evidence: {},
        suggestion: `Record a purchase price for ${part.name}.`,
      });
    if (!part.preferred)
      findings.push({
        severity: 'warning',
        code: 'no_supplier',
        sku: part.sku,
        name: part.name,
        evidence: {},
        suggestion: `Choose a preferred supplier for ${part.name}.`,
      });
  }
  const model = [parent, drive, gearbox].find(
    (row) => row.reference && row !== record,
  );
  if (!model) {
    findings.unshift({
      severity: 'info',
      code: 'no_reference',
      evidence: {},
      suggestion: 'Mark a released revision of a similar product as reference.',
    });
    return {
      basis: 'deterministic',
      subject: ref(record),
      ...(record.reference ? { family: record.reference.family } : {}),
      references: [],
      ...(sum(ours) === undefined ? {} : { cost: euro(sum(ours)) }),
      findings,
    };
  }
  const theirs = bought(model);
  const against = model.identifier;
  for (const part of ours) {
    const other = theirs.find((row) => row.sku === part.sku);
    if (
      other &&
      (part.quantity * 2n >= other.quantity * 3n ||
        part.quantity * 3n <= other.quantity * 2n)
    )
      findings.push({
        severity: 'warning',
        code: 'quantity_deviation',
        sku: part.sku,
        name: part.name,
        evidence: {
          quantity: String(part.quantity),
          unit,
          reference_quantity: String(other.quantity),
          reference_unit: unit,
          percent: signed(percent(part.quantity, other.quantity)),
        },
        suggestion: `Check the quantity of ${part.name}: ${part.quantity} pieces here, ${other.quantity} in ${against}.`,
      });
  }
  const extra = ours.filter(
    (part) => !theirs.some((row) => row.sku === part.sku),
  );
  for (const other of theirs) {
    if (ours.some((row) => row.sku === other.sku)) continue;
    const index = extra.findIndex(
      (part) => stem(other.name) && stem(part.name) === stem(other.name),
    );
    if (index < 0) {
      findings.push({
        severity: 'error',
        code: 'missing_part',
        sku: other.sku,
        name: other.name,
        evidence: {
          reference_quantity: String(other.quantity),
          reference_unit: unit,
          ...(other.price === undefined
            ? {}
            : {
                reference_unit_price: priceOf(other.price),
                reference_cost: euro(other.price * other.quantity),
              }),
        },
        suggestion: `Check whether ${other.name} is missing: ${against} needs ${other.quantity} pieces.`,
      });
      continue;
    }
    const [part] = extra.splice(index, 1);
    const change =
      part.price !== undefined && other.price !== undefined
        ? percent(part.price, other.price)
        : undefined;
    const notable =
      change !== undefined && (change < 0n ? -change : change) >= 20n;
    findings.push({
      severity: notable ? 'warning' : 'info',
      code: 'replaced_part',
      sku: part.sku,
      name: part.name,
      evidence: {
        quantity: String(part.quantity),
        unit,
        reference_quantity: String(other.quantity),
        reference_unit: unit,
        ...(part.price === undefined
          ? {}
          : {
              unit_price: priceOf(part.price),
              cost: euro(part.price * part.quantity),
            }),
        ...(other.price === undefined
          ? {}
          : {
              reference_unit_price: priceOf(other.price),
              reference_cost: euro(other.price * other.quantity),
            }),
        ...(change === undefined ? {} : { percent: signed(change) }),
        replaces: { sku: other.sku, name: other.name },
      },
      suggestion: notable
        ? `${part.name} replaces ${other.name} at a ${signed(change)} % different price; check whether the change is intended.`
        : `${part.name} replaces ${other.name} of ${against}.`,
    });
  }
  for (const part of extra)
    findings.push({
      severity: 'info',
      code: 'extra_part',
      sku: part.sku,
      name: part.name,
      evidence: { quantity: String(part.quantity), unit },
      suggestion: `${part.name} is not in ${against}; check that it belongs here.`,
    });
  const cost = sum(ours);
  const referenceCost = sum(theirs);
  const change =
    cost !== undefined && referenceCost !== undefined
      ? percent(cost, referenceCost)
      : undefined;
  if (change !== undefined && (change < 0n ? -change : change) >= 10n)
    findings.push({
      severity: 'warning',
      code: 'cost_deviation',
      evidence: {
        cost: euro(cost),
        reference_cost: euro(referenceCost),
        percent: signed(change),
      },
      suggestion: `The material cost is ${signed(change)} % off ${against}; check the parts above.`,
    });
  return {
    basis: 'deterministic',
    subject: ref(record),
    family: model.reference.family,
    reference: ref(model),
    references: [],
    ...(cost === undefined ? {} : { cost: euro(cost) }),
    ...(referenceCost === undefined
      ? {}
      : { reference_cost: euro(referenceCost) }),
    findings,
  };
}
