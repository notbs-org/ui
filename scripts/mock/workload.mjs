// The workload of the machine groups (manufacturing-v1, getWorkload). The
// dates are given, not worked out; a step that is done frees its hours.
// Synthetic data only.
const day = 86400000;
const iso = (time) => new Date(time).toISOString().slice(0, 10);
const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
export const machineGroupIds = {
  milling: id(71001),
  turning: id(71002),
  assembly: id(71003),
};
const ids = machineGroupIds;
/** The assembly order of assembly.mjs that waits for a late motor. */
const assembly = id(28510);
const isoWeek = (monday) => {
  const thursday = new Date(monday + 3 * day);
  const first = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.ceil(((thursday - first) / day + 1) / 7);
};

/** `orders` are the first and second order: `{id, number, customer}`. */
export function workloadScenario(orders = [], now = Date.now()) {
  const today = Date.parse(iso(now));
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * day;
  const week = (index) => iso(monday + index * 7 * day);
  const at = (index, weekday) => iso(monday + (index * 7 + weekday) * day);
  let plant = {
    revision: 1,
    gap_days: 2,
    groups: [
      {
        id: ids.milling,
        name: '5-axis milling',
        machines: 1,
        hours: ['8', '8', '8', '8', '6', '0', '0'],
        exceptions: [
          { from: at(3, 0), through: at(3, 4), hours: '0', reason: 'Service' },
        ],
      },
      {
        id: ids.turning,
        name: 'Turning',
        machines: 1,
        hours: ['7.5', '7.5', '7.5', '7.5', '6', '0', '0'],
      },
      {
        id: ids.assembly,
        name: 'Assembly',
        machines: 3,
        hours: ['7.5', '7.5', '7.5', '7.5', '6', '0', '0'],
        services: ['SRV-5001'],
      },
    ],
  };
  const standing = [];
  const step = (number, title, group_id, from, to, weeks) => ({
    id: id(number),
    title,
    group_id,
    hours: String(Object.values(weeks).reduce((sum, h) => sum + Number(h), 0)),
    from,
    to,
    weeks,
  });
  const [first, second] = orders;
  let jobs = [
    {
      kind: 'order',
      id: first?.id ?? id(72001),
      number: first?.number ?? 'SO-00000021',
      customer: first?.customer ?? 'Synthetic Pumps Ltd',
      subject: 'Shafts and flanges',
      delivery_date: at(1, 2),
      ready: at(1, 4),
      waits_at: ids.milling,
      late: true,
      full_week: true,
      steps_from: 'calculation',
      revision: 0,
      steps: [
        step(73001, 'Turning', ids.turning, at(0, 2), at(0, 4), {
          [week(0)]: '18',
        }),
        step(73002, '5-axis milling', ids.milling, at(0, 4), at(1, 4), {
          [week(0)]: '6',
          [week(1)]: '38',
        }),
      ],
    },
    {
      kind: 'order',
      id: second?.id ?? id(72002),
      number: second?.number ?? 'SO-00000022',
      customer: second?.customer ?? 'Example Conveyors Inc.',
      subject: 'Housings to drawing, 20 pieces',
      delivery_date: at(5, 3),
      ready: at(5, 2),
      late: false,
      full_week: true,
      steps_from: 'person',
      revision: 2,
      pieces: 20,
      steps: [
        step(73011, '5-axis milling', ids.milling, at(1, 2), at(2, 4), {
          [week(1)]: '14',
          [week(2)]: '30',
        }),
        {
          id: id(73012),
          title: 'Hardening by a supplier',
          external_days: 5,
          begun: { day: at(-1, 1), by: id(1), by_name: 'Synthetic Person' },
          from: at(-1, 1),
          to: at(4, 0),
        },
        step(73013, 'Turning', ids.turning, at(4, 3), at(5, 2), {
          [week(4)]: '13.5',
          [week(5)]: '18.5',
        }),
      ],
    },
    {
      kind: 'quotation',
      id: id(72003),
      number: 'AN-00000031',
      customer: 'Demo Packaging Ltd',
      subject: 'Brackets for a conveyor line',
      delivery_date: at(6, 1),
      ready: at(5, 4),
      late: false,
      full_week: false,
      steps_from: 'calculation',
      revision: 0,
      steps: [
        step(73021, '5-axis milling', ids.milling, at(2, 3), at(4, 4), {
          [week(2)]: '12',
          [week(4)]: '30',
        }),
      ],
    },
    {
      kind: 'order',
      id: id(72004),
      number: 'SO-00000023',
      customer: 'Synthetic Pumps Ltd',
      delivery_date: at(7, 0),
      late: false,
      full_week: false,
      steps_from: 'missing',
      revision: 0,
      steps: [],
      assembly_orders: [
        {
          id: id(72104),
          number: 'AO-00000008',
          article: 'Feed pump',
          quantity: 2,
          completed: 0,
        },
      ],
    },
    // Parts from stock: there is nothing to plan.
    {
      kind: 'order',
      id: id(72005),
      number: 'SO-00000024',
      customer: 'Demo Packaging Ltd',
      delivery_date: at(1, 0),
      late: false,
      full_week: false,
      steps_from: 'none',
      revision: 0,
      steps: [],
    },
    {
      kind: 'order',
      id: id(72006),
      number: 'SO-00000025',
      customer: 'Example Conveyors Inc.',
      delivery_date: at(4, 0),
      ready: at(2, 4),
      late: false,
      full_week: false,
      steps_from: 'calculation',
      revision: 0,
      steps: [
        {
          ...step(73061, 'Assembly', ids.assembly, at(2, 0), at(2, 4), {
            [week(2)]: '8',
          }),
          hours: '24',
          open_hours: '8',
          built: { finished: 4, total: 6 },
          assembly_order_id: assembly,
        },
      ],
      assembly_orders: [
        {
          id: assembly,
          number: 'AO-00000001',
          article: 'Filling machine FM-200',
          quantity: 6,
          completed: 4,
        },
      ],
    },
  ];
  const workdays = (group, index) => {
    const other = group.exceptions ?? [];
    return group.hours.reduce((sum, hours, weekday) => {
      const date = at(index, weekday);
      if (Date.parse(date) < today) return sum;
      const own = other.find(
        ({ from, through }) => from <= date && date <= through,
      );
      const still = standing
        .filter((own) => own.group === group.id && !own.ended)
        .filter(({ since, until }) => since <= date && date < until)
        .reduce((count, { machines }) => count + machines, 0);
      return sum + Number(own?.hours ?? hours) * (group.machines - still);
    }, 0);
  };
  /** A trial moves the weeks and the end of a job; nothing is kept. */
  const tried = ({ moved = [] }) =>
    jobs.map((job) => {
      const own = moved.filter(({ id }) => id === job.id);
      if (!own.length) return job;
      let ready = job.ready;
      const steps = job.steps.map((step) => {
        const move = own.find(({ step_id }) => step_id === step.id);
        if (!move) return step;
        const first = Object.keys(step.weeks ?? {}).sort()[0];
        if (!move.start || !first) return { ...step, start: move.start };
        const to = Date.parse(move.start);
        const by = to - ((new Date(to).getUTCDay() + 6) % 7) * day;
        const shift = by - Date.parse(first);
        const later = (text) => iso(Date.parse(text) + shift);
        ready = later(job.ready);
        return {
          ...step,
          start: move.start,
          from: move.start,
          to: later(step.to),
          weeks: Object.fromEntries(
            Object.entries(step.weeks).map(([own, hours]) => [
              later(own),
              hours,
            ]),
          ),
        };
      });
      return {
        ...job,
        steps,
        steps_from: 'person',
        ready,
        late: !!job.delivery_date && ready >= job.delivery_date,
      };
    });
  const load = (jobs = tried({}), plan = plant) => ({
    today: iso(today),
    weeks: Array.from({ length: 12 }, (_, index) => ({
      start: week(index),
      number: isoWeek(monday + index * 7 * day),
    })),
    groups: plan.groups.map((group) => ({
      id: group.id,
      name: group.name,
      machines: group.machines,
      standstills: standing
        .filter((own) => own.group === group.id && !own.ended)
        .map(({ group: _, ...own }) => own),
      weeks: Array.from({ length: 12 }, (_, index) => {
        const sum = (kind) =>
          jobs
            .filter(
              (job) =>
                (job.steps_from === 'person' ? 'order' : job.kind) === kind,
            )
            .flatMap(({ steps }) => steps)
            .filter((own) => own.group_id === group.id && !own.done)
            .reduce(
              (total, own) => total + Number(own.weeks?.[week(index)] ?? 0),
              0,
            );
        const capacity = workdays(group, index);
        const [sold, open] = [sum('order'), sum('quotation')];
        return {
          capacity: String(capacity),
          orders: String(sold),
          quotations: String(open),
          ...(capacity
            ? {
                percent: Math.round((sold / capacity) * 100),
                percent_with_quotations: Math.round(
                  ((sold + open) / capacity) * 100,
                ),
              }
            : {}),
        };
      }),
    })),
    jobs,
    truncated: false,
  });
  const view = (job) => ({
    order_id: job.id,
    revision: job.revision,
    steps: job.steps.map((own) =>
      Object.fromEntries(
        Object.entries(own).filter(
          ([key]) =>
            !['from', 'to', 'weeks', 'total_hours', 'open_hours'].includes(key),
        ),
      ),
    ),
  });
  return {
    jobs: () => jobs,
    plant: () => plant,
    /** The answer to one request, or null when it is not ours. */
    handle(method, path, body, grant, name = 'Demo Person') {
      const may = (permission) =>
        grant.permissions.includes(`manufacturing.${permission}`);
      if (path === '/v1/manufacturing/machine-groups') {
        if (method === 'PUT') {
          if (!may('settings.write')) return { status: 403 };
          if (body?.expected_revision !== plant.revision)
            return { status: 409 };
          plant = {
            revision: plant.revision + 1,
            groups: body.groups,
            gap_days: body.gap_days,
          };
        }
        return may('settings.write') || may('workload.read')
          ? { status: 200, json: plant }
          : { status: 403 };
      }
      if (path === '/v1/manufacturing/workload:try' && method === 'POST')
        return may('workload.read')
          ? {
              status: 200,
              json: load(tried(body), {
                groups: plant.groups.map((group) => ({
                  ...group,
                  exceptions: [
                    ...(body.hours ?? []).filter(
                      ({ group_id }) => group_id === group.id,
                    ),
                    ...(group.exceptions ?? []),
                  ],
                })),
              }),
            }
          : { status: 403 };
      const [, group, still] =
        /^\/v1\/manufacturing\/machine-groups\/([^/]+)\/standstills\/([^/]+)$/.exec(
          path,
        ) ?? [];
      if (group && method === 'PUT') {
        if (!may('workload.write') && !may('workload.report'))
          return { status: 403 };
        const saved = {
          id: still,
          group,
          ...body,
          updated_at: new Date().toISOString(),
          by: id(1),
          by_name: name,
        };
        const known = standing.findIndex((own) => own.id === still);
        if (known < 0) standing.push(saved);
        else standing[known] = saved;
        const { group: _, ...json } = saved;
        return { status: 200, json };
      }
      if (path === '/v1/manufacturing/workload')
        return may('workload.read')
          ? { status: 200, json: load() }
          : { status: 403 };
      const [, order, , stepId, reported] =
        /^\/v1\/manufacturing\/workload\/orders\/([^/]+)\/steps(\/([^/]+)\/(done|begun))?$/.exec(
          path,
        ) ?? [];
      if (order && !stepId && method === 'GET') {
        const own = jobs.find(({ id }) => id === order);
        if (!may('workload.read')) return { status: 403 };
        return own ? { status: 200, json: view(own) } : { status: 404 };
      }
      if (!order || method !== 'PUT') return null;
      if (!may('workload.write') && !(stepId && may('workload.report')))
        return { status: 403 };
      const job = jobs.find((own) => own.id === order);
      if (!job) return { status: 404 };
      if (!stepId && body?.expected_revision !== job.revision)
        return { status: 409 };
      const steps = stepId
        ? job.steps.map((own) =>
            own.id !== stepId
              ? own
              : reported === 'begun'
                ? {
                    ...own,
                    begun: body.begun
                      ? {
                          day: body.day ?? iso(Date.now()),
                          by: id(1),
                          by_name: name,
                        }
                      : undefined,
                  }
                : {
                    ...own,
                    done: body.done
                      ? {
                          at: new Date().toISOString(),
                          by: id(1),
                          by_name: name,
                        }
                      : undefined,
                  },
          )
        : body.steps.map((own) => {
            const known = job.steps.find(({ id }) => id === own.id);
            const sum =
              Number(own.setup_minutes ?? 0) +
              Number(own.piece_minutes ?? 0) * (job.pieces ?? 0);
            return {
              ...known,
              hours: undefined,
              piece_minutes: undefined,
              setup_minutes: undefined,
              total_hours: own.piece_minutes
                ? String(Math.ceil((sum * 100) / 60) / 100)
                : undefined,
              ...own,
            };
          });
      const saved = {
        ...job,
        revision: job.revision + 1,
        steps_from: steps.length ? 'person' : 'missing',
        steps,
      };
      jobs = jobs.map((own) => (own === job ? saved : own));
      return { status: 200, json: view(saved) };
    },
  };
}
