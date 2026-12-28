import { randomUUID } from 'node:crypto';
import { organization, tenant } from './novamotion.mjs';

const warehouseSeed = {
  id: '90909090-9090-4090-8090-909090909091',
  code: 'WORKSHOP',
  name: 'Machining warehouse',
  revision: 1,
  active: true,
  linked_existing: false,
  primary: false,
};
const binSeed = {
  id: '90909090-9090-4090-8090-909090909092',
  code: 'CELL-01',
  name: 'Shaft cell',
  capacity: { value: '40', unit: 'EA' },
  parent_id: null,
  active: true,
};
const root = `/v1/inventory/warehouses/${warehouseSeed.id}`;
const stockRuns =
  /^\/v1\/(manufacturing|inventory)\/stock-runs\/([a-f0-9-]{36})\/(completion|posting)$/;
export const stockRunPermissions = [
  'inventory.warehouse.write',
  'manufacturing.stock-run.read',
  'manufacturing.stock-run.complete',
  'master-data.article-unit-roles.read',
  'inventory.stock-run.read',
  'inventory.stock-run.post',
  // Physical counts at the same bin (core#574).
  'inventory.warehouse-stock.count.read',
  'inventory.warehouse-stock.count.record',
  'inventory.warehouse-stock.count.reconcile',
  // The warehouse stock list the central search narrows.
  'inventory.warehouse-stock.directory.read',
];
const counts = `${root}/stock-counts`;
const reconciliation = new RegExp(`^${counts}/([a-f0-9-]{36})/reconciliation$`);

export const stockRunArticles = [
  ['RAW-BAR', 'Steel bar'],
  ['Z-CAP', 'End cap'],
  ['CUT-BLANK', 'Cut blank'],
  ['FINISHED-SHAFT', 'Finished shaft'],
].map(([sku, name], index) => ({
  id: `81000000-0000-4000-8000-00000000000${index}`,
  sku,
  name,
  revision: 1,
}));

const line = (index, position, revision) => ({
  sku: stockRunArticles[index].sku,
  name: stockRunArticles[index].name,
  position,
  pieces: 1,
  quantity: { value: '1', unit: 'EA' },
  unit: 'EA',
  ...(revision ? { revision, kind: 'assembly' } : { kind: 'component' }),
});

export const stockRunBoms = [
  [2, 'A', [line(0, 1), line(1, 2)]],
  [3, 'B', [line(2, 1, 'A')]],
].map(([index, revision, lines]) => {
  const { sku, name } = stockRunArticles[index];
  return {
    sku,
    name,
    revision,
    identifier: `${sku}/${revision}`,
    usage: index === 2 ? 'subassembly' : 'top_level',
    status: 'released',
    source: 'authored',
    version: 2,
    line_count: lines.length,
    lines,
  };
});

// The releases of an article with a second major version.
const versions = ['v1.0', 'v2.0'].map((label, index) => ({
  id: `82000000-0000-4000-8000-00000000000${index + 1}`,
  label,
  line: index + 1,
  order: 0,
  state: 'released',
  files: [],
  revision: 1,
  created_by: '82000000-0000-4000-8000-000000000009',
  created_at: '2026-12-01T08:00:00Z',
  released_at: '2026-12-01T08:00:00Z',
}));
export const stockRunVersions = (article_id) => ({
  article_id,
  current_version_id: versions[1].id,
  stock: { unit: 'EA', increment: '1' },
  items: versions.map((item) => ({ ...item, article_id })).reverse(),
});

export function stockRunPermission(method, path) {
  if (method === 'PUT' && path === `${root}/locations/${binSeed.id}`)
    return ['inventory.warehouse.write'];
  if (method === 'GET' && path === `${root}/bin-usage`)
    return [
      'inventory.warehouse.read',
      'inventory.warehouse-stock.directory.read',
    ];
  const route = stockRuns.exec(path);
  if (route?.[1] === 'manufacturing' && route[3] === 'completion')
    return method === 'POST'
      ? stockRunPermissions.slice(0, 3)
      : [stockRunPermissions[0]];
  if (route?.[1] === 'inventory' && route[3] === 'posting')
    return method === 'POST'
      ? [stockRunPermissions[3], stockRunPermissions[4], stockRunPermissions[0]]
      : [stockRunPermissions[3]];
  if (method === 'GET' && path === '/v1/manufacturing/stock-runs')
    return ['manufacturing.stock-run.read'];
  if (path === counts)
    return [
      method === 'POST'
        ? 'inventory.warehouse-stock.count.record'
        : 'inventory.warehouse-stock.count.read',
    ];
  if (reconciliation.test(path))
    return [
      method === 'PUT'
        ? 'inventory.warehouse-stock.count.reconcile'
        : 'inventory.warehouse-stock.count.read',
    ];
  if (method !== 'GET') return null;
  if (['/v1/inventory/warehouses', root, `${root}/locations`].includes(path))
    return ['inventory.warehouse.read'];
  if (path === `${root}/stock`) return ['inventory.warehouse-stock.read'];
  if (path === '/v1/inventory/stock')
    return ['inventory.warehouse-stock.directory.read'];
  if (path === `${root}/stock-movements`)
    return ['inventory.warehouse-stock.journal.read'];
  return null;
}

const reply = (json, status = 200) => ({ status, json });
const missing = () => reply({ code: 'not_found' }, 404);
const rejected = (status) =>
  reply({ code: 'synthetic_command_rejected' }, status);
const itemKey = ({ sku, revision }) => `${sku}/${revision ?? ''}`;
const pieces = (value) => /^(?:[1-9]\d{0,5}|1000000)$/.test(value);

export function createStockRunScenario(actor) {
  const warehouse = structuredClone(warehouseSeed);
  const bin = structuredClone(binSeed);
  const completions = new Map();
  const postings = new Map();
  const stock = new Map([
    ['RAW-BAR/', 10],
    ['Z-CAP/', 10],
  ]);
  const journal = [];
  // Every stock change bumps the balance revision a count is taken against.
  const revisions = new Map();
  const change = (key, delta) => {
    stock.set(key, (stock.get(key) ?? 0) + delta);
    revisions.set(key, (revisions.get(key) ?? 1) + 1);
  };
  const countRecords = [];
  const adjustments = new Map();

  function recordCount(body) {
    const known = countRecords.find(
      ({ count_id }) => count_id === body?.count_id,
    );
    if (known)
      return known.observed_physical === body.observed_physical &&
        known.reason === body.reason
        ? reply(known)
        : reply({ code: 'replay_conflict' }, 409);
    const key = itemKey(body ?? {});
    if (
      body?.unit !== 'EA' ||
      body.location_id !== bin.id ||
      !/^(?:0|[1-9]\d{0,9})$/.test(body.observed_physical) ||
      typeof body.reason !== 'string' ||
      !body.reason.trim()
    )
      return rejected(400);
    if (!stock.has(key)) return missing();
    if (
      body.snapshot?.warehouse_revision !== warehouse.revision ||
      body.snapshot?.stock_revision !== (revisions.get(key) ?? 1)
    )
      return reply({ code: 'stale_snapshot' }, 409);
    const expected = stock.get(key);
    const variance = Number(body.observed_physical) - expected;
    const record = {
      count_id: body.count_id,
      warehouse_id: warehouse.id,
      location_id: bin.id,
      sku: body.sku,
      revision: body.revision ?? null,
      unit: 'EA',
      snapshot: body.snapshot,
      expected_physical: String(expected),
      expected_reserved: '0',
      observed_physical: body.observed_physical,
      variance: String(variance),
      reason: body.reason,
      actor,
      recorded_at: new Date().toISOString(),
      status: variance ? 'discrepancy' : 'matched',
      movement_id: null,
    };
    countRecords.push(record);
    return reply(record, 201);
  }

  function reconcileCount(method, id, body) {
    const record = countRecords.find(({ count_id }) => count_id === id);
    if (!record) return missing();
    const posted = adjustments.get(id);
    if (method === 'GET') return posted ? reply(posted) : missing();
    if (posted)
      return posted.movement_id === body?.movement_id
        ? reply(posted)
        : reply({ code: 'replay_conflict' }, 409);
    if (record.status === 'matched')
      return reply({ code: 'no_discrepancy' }, 409);
    const key = itemKey(record);
    if ((revisions.get(key) ?? 1) !== record.snapshot.stock_revision)
      return reply({ code: 'stale_snapshot' }, 409);
    const before = stock.get(key);
    change(key, Number(record.variance));
    const quantities = (physical) => ({
      physical: String(physical),
      reserved: '0',
      available: String(physical),
    });
    const recorded_at = new Date().toISOString();
    const adjustment = {
      kind: 'stock-count-adjustment',
      movement_id: body.movement_id,
      count_id: id,
      warehouse_id: warehouse.id,
      location_id: bin.id,
      sku: record.sku,
      revision: record.revision,
      unit: 'EA',
      snapshot: record.snapshot,
      recorded_at,
      actor,
      reason: body.reason,
      warehouse_delta: record.variance,
      before: quantities(before),
      after: quantities(stock.get(key)),
    };
    Object.assign(record, {
      status: 'reconciled',
      movement_id: body.movement_id,
    });
    adjustments.set(id, adjustment);
    return reply(adjustment, 201);
  }

  const answer = (method, path, query, body) => {
    if (path === '/v1/manufacturing/stock-runs')
      return reply({
        items: [...completions.values()]
          .map(({ record }) => record)
          .filter(({ sku }) => sku === (query.get('sku') ?? sku))
          .reverse(),
      });
    if (path === '/v1/inventory/warehouses')
      return reply({ rows: [warehouse], next_after: null });
    if (path === root) return reply(warehouse);
    if (path === `${root}/locations/${bin.id}` && method === 'PUT') {
      if (body?.expected_revision !== warehouse.revision || !body.active)
        return rejected(409);
      if (body.capacity !== undefined) bin.capacity = body.capacity;
      bin.name = body.name;
      warehouse.revision++;
      return reply({ ...bin, warehouse_revision: warehouse.revision });
    }
    if (path === `${root}/bin-usage`)
      return reply({
        warehouse_revision: warehouse.revision,
        rows: [
          {
            warehouse: warehouse.code,
            location_id: bin.id,
            code: bin.code,
            capacity: bin.capacity,
            used: bin.capacity
              ? String([...stock.values()].reduce((a, b) => a + b, 0))
              : null,
          },
        ],
      });
    if (path === `${root}/locations`)
      return reply({
        rows: [bin],
        next_after: null,
        warehouse_revision: warehouse.revision,
      });
    if (path === '/v1/inventory/stock') {
      const prefix = query.get('sku_prefix') ?? '';
      const rows = [...stock]
        .filter(([key, value]) => value > 0 && key.startsWith(prefix))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => {
          const [sku, revision] = key.split('/');
          return {
            warehouse_id: warehouse.id,
            warehouse_code: warehouse.code,
            warehouse_name: warehouse.name,
            location_id: bin.id,
            location_code: bin.code,
            location_name: bin.name,
            location_path: [bin.code],
            sku,
            revision: revision || null,
            unit: 'EA',
            physical: String(value),
            reserved: '0',
            available: String(value),
          };
        });
      return reply({ rows, next_after: null });
    }
    if (path === `${root}/stock`) {
      const item = { sku: query.get('sku'), revision: query.get('revision') };
      if (query.get('location_id') !== bin.id) return missing();
      const value = stock.get(itemKey(item));
      const total =
        value === undefined
          ? null
          : {
              physical: String(value),
              available: String(value),
              reserved: '0',
            };
      return reply({
        ...item,
        unit: 'EA',
        warehouse_id: warehouse.id,
        location_id: bin.id,
        ...(total
          ? {
              count_snapshot: {
                warehouse_revision: warehouse.revision,
                stock_revision: revisions.get(itemKey(item)) ?? 1,
              },
            }
          : {}),
        total,
        buckets: total ? [{ ...total, location_id: bin.id }] : [],
      });
    }
    if (path === `${root}/stock-movements`)
      return reply({ rows: journal, next_after: null });
    if (path === counts && method === 'GET')
      return reply({ rows: countRecords, next_after: null });
    if (path === counts) return recordCount(body);
    const adjusting = reconciliation.exec(path);
    if (adjusting) return reconcileCount(method, adjusting[1], body);

    const [, , id, operation] = stockRuns.exec(path) ?? [];
    const saved = completions.get(id);
    const posted = postings.get(id);
    if (operation === 'completion') {
      if (method === 'GET') return saved ? reply(saved.record) : missing();
      if (saved)
        return JSON.stringify(body) === saved.intent
          ? reply(saved.record)
          : rejected(409);
      const bom = stockRunBoms.find(
        ({ sku, revision }) => sku === body?.sku && revision === body.revision,
      );
      if (!bom) return missing();
      if (bom.version !== body.bom_version) return rejected(409);
      const planned = Number(body.planned_output);
      if (
        body.unit !== 'EA' ||
        body.warehouse_id !== warehouse.id ||
        body.location_id !== bin.id ||
        !pieces(body.planned_output) ||
        !pieces(body.good_output) ||
        !/^(?:0|[1-9]\d{0,5})$/.test(body.unexplained_shortfall) ||
        String(planned - Number(body.good_output)) !==
          body.unexplained_shortfall ||
        body.inputs?.length !== bom.lines.length ||
        !bom.lines.every((item) =>
          body.inputs.some(
            (input) =>
              itemKey(input) === itemKey(item) && pieces(input.quantity),
          ),
        )
      )
        return rejected(422);
      const record = {
        ...body,
        run_id: id,
        tenant_id: tenant,
        organization_id: organization,
        recorded_by: actor,
        recorded_at: new Date().toISOString(),
        article_version: {
          article_id: stockRunArticles.find((item) => item.sku === body.sku).id,
          version_id: body.article_version_id ?? versions[0].id,
          label: (
            versions.find((item) => item.id === body.article_version_id) ??
            versions[0]
          ).label,
        },
        unit_role_pins: [body, ...body.inputs].map(({ sku }) => ({
          sku,
          article_id: stockRunArticles.find((item) => item.sku === sku).id,
          unit_roles_revision: 0,
        })),
      };
      completions.set(id, { intent: JSON.stringify(body), record });
      return reply(record, 201);
    }

    if (posted) return reply(posted);
    if (method === 'GET' || !saved) return missing();
    const { sku, revision, inputs, good_output } = saved.record;
    const short = inputs.filter(
      (item) => (stock.get(itemKey(item)) ?? 0) < Number(item.quantity),
    );
    if (short.length)
      return reply(
        {
          type: 'https://notbs.org/problems/inventory-inputs-short',
          title: 'Conflict',
          status: 409,
          detail: 'Parts are missing from free stock.',
          missing: short.map((item) => ({
            sku: item.sku,
            revision: item.revision,
            needed: item.quantity,
            free: String(stock.get(itemKey(item)) ?? 0),
          })),
        },
        409,
      );
    const posting_id = randomUUID();
    const posted_at = new Date().toISOString();
    const movements = [
      ...inputs.map((item) => ({ ...item, quantity: `-${item.quantity}` })),
      { sku, revision, quantity: good_output },
    ].map((item) => {
      const movement_id = randomUUID();
      const key = itemKey(item);
      const delta = Number(item.quantity);
      change(key, delta);
      const endpoint = { location_id: bin.id };
      journal.unshift({
        kind: 'production-posting',
        recorded_at: posted_at,
        actor,
        item: { sku: item.sku, revision: item.revision },
        unit: 'EA',
        quantity: item.quantity,
        warehouse_delta: item.quantity,
        source: delta < 0 ? endpoint : null,
        destination: delta > 0 ? endpoint : null,
        references: { posting_id, movement_id },
      });
      return { ...item, movement_id };
    });
    const posting = {
      run_id: id,
      posting_id,
      warehouse_id: warehouse.id,
      location_id: bin.id,
      posted_at,
      posted_by: actor,
      unit: 'EA',
      movements,
    };
    postings.set(id, posting);
    return reply(posting, 201);
  };
  /** Free pieces of an article in every revision. */
  answer.available = (sku) =>
    [...stock]
      .filter(([key]) => key.startsWith(`${sku}/`))
      .reduce((sum, [, pieces]) => sum + pieces, 0);
  return answer;
}
