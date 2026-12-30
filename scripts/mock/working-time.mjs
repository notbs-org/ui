import { randomUUID } from 'node:crypto';

// Optional functions of the company and working time (registry-v1, tags
// "Functions" and "Working time"). Times are kept while the mock runs.
const path = '/v1/workspace/working-time';
const day = (offset = 0) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

/** `records` names orders, assembly orders and service cases:
 * `{kind, id, number, label}`; `jobs` are those of the workload. */
export function workingTime(records = [], person = null, jobs = () => []) {
  const functions = {
    revision: 1,
    warehouse: true,
    working_time: true,
    bank_statement: true,
    workload: true,
    works_alone: false,
  };
  let running = null;
  let entries = [];
  let favourites = [];
  const minutesOf = (work) =>
    Math.round((Date.now() - Date.parse(work.started_at)) / 60000);
  const view = (work) => work && { ...work, minutes: minutesOf(work) };
  const sum = (items) =>
    items.reduce((total, { minutes }) => total + (minutes ?? 0), 0);
  const minutesOn = (entry) =>
    sum([
      ...entries.filter(({ id, day }) => id !== entry.id && day === entry.day),
      entry,
    ]);
  const named = ({ kind, id, number, label, step: wanted }) => {
    if (kind === 'other') return { kind, label };
    const found = records.find(
      (known) =>
        known.kind === kind && (known.id === id || known.number === number),
    );
    if (!found || !wanted) return found;
    const step = jobs()
      .find((job) => job.id === found.id)
      ?.steps.find((own) => own.id === wanted);
    return step && { ...found, step: { id: step.id, title: step.title } };
  };
  const end = () => {
    if (!running) return null;
    const minutes = minutesOf(running);
    const entry = minutes && {
      id: running.id,
      subject: running.subject,
      day: running.day,
      minutes,
      started_at: running.started_at,
      ended_at: new Date().toISOString(),
      note: running.note,
      revision: running.revision + 1,
    };
    running = null;
    if (!entry) return null;
    entries.unshift(entry);
    return entry;
  };
  const left = (entry, status = 200) => ({
    status,
    json: { running: view(running), entry },
  });
  const begin = (subject, minutes = 0) => {
    running = {
      id: randomUUID(),
      subject,
      day: day(),
      started_at: new Date(Date.now() - minutes * 60000).toISOString(),
      note: null,
      revision: 0,
    };
  };
  const book = (subject, offset, minutes, note = null) =>
    entries.push({
      id: randomUUID(),
      subject,
      day: day(offset),
      minutes,
      started_at: null,
      ended_at: null,
      note,
      revision: 0,
    });
  return {
    begin,
    book,
    entries: () => entries,
    functions,
    /** The answer to one request, or null when it is not ours. */
    handle(method, requested, query, body, grant) {
      if (requested === '/v1/registry/functions') {
        if (method === 'PUT') {
          if (!grant.permissions.includes('registry.functions.manage'))
            return { status: 403 };
          if (body?.expected_revision !== functions.revision)
            return { status: 409 };
          functions.revision += 1;
          functions.warehouse = body.warehouse !== false;
          functions.working_time = body.working_time === true;
          functions.bank_statement = body.bank_statement === true;
          functions.workload = body.workload === true;
          functions.works_alone = body.works_alone === true;
        }
        return { status: 200, json: { ...functions } };
      }
      if (!requested.startsWith(path)) return null;
      if (!grant.permissions.includes('registry.working-time.record'))
        return { status: 403 };
      if (!functions.working_time) return { status: 409 };
      const record = /\/records\/([a-z_]+)\/([^/]+)$/.exec(requested);
      if (record) {
        const on = entries.filter(({ subject }) => subject.id === record[2]);
        return {
          status: 200,
          json: {
            minutes: sum(on),
            own_minutes: sum(on),
            running: running?.subject.id === record[2] ? 1 : 0,
            steps: [
              ...Map.groupBy(
                on.filter(({ subject }) => subject.step),
                ({ subject }) => subject.step.id,
              ).values(),
            ].map((own) => ({ ...own[0].subject.step, minutes: sum(own) })),
          },
        };
      }
      if (requested === path && method === 'GET') {
        const from = query.get('from') ?? day(-6);
        const to = query.get('to') ?? day(1);
        const items = entries.filter((row) => row.day >= from && row.day <= to);
        return {
          status: 200,
          json: {
            running: view(running),
            favourites,
            items: query.get('person')
              ? items.map((row) => ({ ...row, person }))
              : items,
            minutes: sum(items),
            truncated: false,
          },
        };
      }
      if (requested === `${path}:stop`)
        return running && body?.id && body.id !== running.id
          ? { status: 409 }
          : left(end());
      const subject = body?.subject && named(body.subject);
      if (body?.subject && !subject) return { status: 404 };
      if (requested === `${path}:favourite`) {
        favourites = favourites.filter(
          ({ id, label, step }) =>
            id !== subject.id ||
            label !== subject.label ||
            step?.id !== subject.step?.id,
        );
        if (body.favourite) favourites.push(subject);
        return { status: 200, json: { favourites } };
      }
      if (requested === `${path}:start`) {
        const entry = end();
        begin(subject, body.minutes);
        running.id = body.id;
        return left(entry);
      }
      if (requested === path) {
        const known = entries.find(({ id }) => id === body.id);
        if (known)
          return known.minutes === body.minutes
            ? left(known, 201)
            : { status: 409 };
        const entry = {
          id: body.id,
          subject,
          day: body.day ?? day(),
          minutes: body.minutes,
          started_at: null,
          ended_at: null,
          note: body.note ?? null,
          revision: 0,
        };
        if (minutesOn(entry) > 1440) return { status: 422 };
        entries.unshift(entry);
        return left(entry, 201);
      }
      const id = /\/([^/]+)\/correct$/.exec(requested)?.[1];
      const entry = entries.find((row) => row.id === id);
      if (!entry) return { status: 404 };
      if ((body.expected_revision ?? entry.revision) !== entry.revision)
        return { status: 409 };
      if (minutesOn({ ...entry, ...body }) > 1440) return { status: 422 };
      entry.revision += 1;
      if (body.minutes === 0) {
        entries = entries.filter((row) => row !== entry);
        return left(null);
      }
      if (body.minutes) {
        entry.minutes = body.minutes;
        entry.started_at = null;
        entry.ended_at = null;
      }
      if (subject) entry.subject = subject;
      if (body.day) entry.day = body.day;
      if (body.note !== undefined) entry.note = body.note || null;
      return left(entry);
    },
  };
}
