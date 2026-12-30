import type { Message } from './messages';
import {
  ownerRead,
  ownerWrite,
  type OwnerCall,
  type OwnerWrite,
} from './owner-client';

// How full the machine groups are per week (manufacturing-v1, getWorkload).
// Manufacturing works every date out anew; only machine groups and the steps
// a person changed or reported as done are saved.
export const workloadRoute = '/manufacturing/workload';
export const workloadTryRoute = `${workloadRoute}/try`;
export const workloadGrants = {
  read: 'manufacturing.workload.read',
  write: 'manufacturing.workload.write',
  report: 'manufacturing.workload.report',
  groups: 'manufacturing.settings.write',
} as const;
/** Begun, done and "machine stands still": also for whoever may change the plan. */
export const mayReportWork = (permissions: readonly string[] = []) =>
  permissions.includes(workloadGrants.report) ||
  permissions.includes(workloadGrants.write);
const path = '/v1/manufacturing/workload';
const groupsPath = '/v1/manufacturing/machine-groups';

export interface OtherHours {
  from: string;
  through: string;
  hours: string;
  reason?: string;
}
export interface MachineGroup {
  id: string;
  name: string;
  machines: number;
  /** Usable hours of one machine from Monday to Sunday. */
  hours: string[];
  /** Services of the calculation whose hours belong here. */
  services?: string[];
  exceptions?: OtherHours[];
}
export interface MachineGroups {
  revision: number;
  groups: MachineGroup[];
  /** Working days between two steps. */
  gap_days: number;
}
export interface GroupWeek {
  capacity: string;
  orders: string;
  quotations: string;
  /** Absent while the group has no hours that week. */
  percent?: number;
  percent_with_quotations?: number;
}
export interface StepInput {
  id: string;
  title: string;
  group_id?: string;
  hours?: string;
  /** Instead of the hours: they follow the quantity. */
  piece_minutes?: string;
  /** To set up, once for all pieces. */
  setup_minutes?: string;
  external_days?: number;
  start?: string;
  /** Finished with this assembly order; else with all the order has. */
  assembly_order_id?: string;
  /** No assembly order finishes it; a person reports it. */
  by_hand?: boolean;
}
export interface PlannedStep extends StepInput {
  /** Somebody works on it, or it was sent away, since that day. */
  begun?: { day: string; by_name?: string };
  done?: { at: string; by_name?: string };
  from?: string;
  to?: string;
  weeks?: Record<string, string>;
  impossible?: boolean;
  /** The pieces that say how much of it is finished. */
  built?: { finished: number; total: number };
  /** Setting up and all pieces, with a time per piece. */
  total_hours?: string;
  /** What is still to do, once it began or some pieces are finished. */
  open_hours?: string;
}
export interface JobAssembly {
  id: string;
  number: string;
  article: string;
  quantity: number;
  completed: number;
}
export interface Job {
  kind: 'order' | 'quotation';
  id: string;
  number?: string;
  customer?: string;
  subject?: string;
  delivery_date?: string;
  ready?: string;
  late: boolean;
  /** The machine group where it waits longest for the orders in front. */
  waits_at?: string;
  /** Some of its work falls in a week over 100 percent, and nobody saved the
   * steps of all the orders there. */
  full_week: boolean;
  steps_from: 'calculation' | 'person' | 'missing' | 'none';
  revision: number;
  steps: PlannedStep[];
  /** What a step makes that names no assembly order. */
  pieces?: number;
  assembly_orders?: JobAssembly[];
}
/** Machines of a group that stand still. */
export interface Standstill {
  id: string;
  machines: number;
  since: string;
  /** The day they probably run again. */
  until: string;
  reason?: string;
  by_name?: string;
}
export interface Workload {
  today: string;
  weeks: { start: string; number: number }[];
  groups: {
    id: string;
    name: string;
    machines: number;
    standstills?: Standstill[];
    weeks: GroupWeek[];
  }[];
  jobs: Job[];
  truncated: boolean;
}

type Fields = Record<string, unknown>;
const object = (value: unknown): value is Fields =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown, check: (row: Fields) => boolean) =>
  Array.isArray(value) && value.every((row) => object(row) && check(row));
const text = (value: unknown) => typeof value === 'string' && value !== '';
const maybe = (value: unknown) => value === undefined || text(value);
const hours = (value: unknown) =>
  typeof value === 'string' && /^\d{1,7}(?:\.\d{1,2})?$/.test(value);
const day = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const count = Number.isSafeInteger;

const step = (row: Fields) =>
  text(row['id']) &&
  text(row['title']) &&
  maybe(row['group_id']) &&
  (row['hours'] === undefined || hours(row['hours'])) &&
  ['start', 'from', 'to'].every(
    (key) => row[key] === undefined || day(row[key]),
  ) &&
  (row['weeks'] === undefined ||
    (object(row['weeks']) && Object.values(row['weeks']).every(hours))) &&
  ['open_hours', 'total_hours', 'piece_minutes', 'setup_minutes'].every(
    (key) => row[key] === undefined || hours(row[key]),
  ) &&
  (row['begun'] === undefined ||
    (object(row['begun']) && day(row['begun']['day']))) &&
  (row['built'] === undefined ||
    (object(row['built']) &&
      count(row['built']['finished']) &&
      count(row['built']['total']))) &&
  (row['done'] === undefined || object(row['done']));
const job = (row: Fields) =>
  (row['kind'] === 'order' || row['kind'] === 'quotation') &&
  text(row['id']) &&
  ['number', 'customer', 'subject', 'waits_at'].every((key) =>
    maybe(row[key]),
  ) &&
  ['delivery_date', 'ready'].every(
    (key) => row[key] === undefined || day(row[key]),
  ) &&
  typeof row['late'] === 'boolean' &&
  typeof row['full_week'] === 'boolean' &&
  ['calculation', 'person', 'missing', 'none'].includes(
    row['steps_from'] as string,
  ) &&
  (row['assembly_orders'] === undefined ||
    list(
      row['assembly_orders'],
      (own) =>
        text(own['id']) &&
        text(own['number']) &&
        text(own['article']) &&
        count(own['quantity']) &&
        count(own['completed']),
    )) &&
  (row['pieces'] === undefined || count(row['pieces'])) &&
  count(row['revision']) &&
  list(row['steps'], step);

const standstill = (row: Fields) =>
  text(row['id']) &&
  count(row['machines']) &&
  day(row['since']) &&
  day(row['until']) &&
  maybe(row['reason']);

function decodeWorkload(value: unknown): Workload | null {
  if (!object(value) || !Array.isArray(value['weeks'])) return null;
  const weeks = value['weeks'].length;
  const cell = (row: Fields) =>
    ['capacity', 'orders', 'quotations'].every((key) => hours(row[key]));
  return day(value['today']) &&
    list(value['weeks'], (row) => day(row['start']) && count(row['number'])) &&
    list(
      value['groups'],
      (row) =>
        text(row['id']) &&
        text(row['name']) &&
        (row['standstills'] === undefined ||
          list(row['standstills'], standstill)) &&
        list(row['weeks'], cell) &&
        (row['weeks'] as unknown[]).length === weeks,
    ) &&
    list(value['jobs'], job) &&
    typeof value['truncated'] === 'boolean'
    ? (value as unknown as Workload)
    : null;
}

function decodeGroups(value: unknown): MachineGroups | null {
  return object(value) &&
    count(value['revision']) &&
    count(value['gap_days']) &&
    list(
      value['groups'],
      (row) =>
        text(row['id']) &&
        text(row['name']) &&
        count(row['machines']) &&
        Array.isArray(row['hours']) &&
        row['hours'].length === 7 &&
        row['hours'].every(hours),
    )
    ? (value as unknown as MachineGroups)
    : null;
}

const decodeSaved = (value: unknown) =>
  object(value) && count(value['revision']) && list(value['steps'], step)
    ? { revision: value['revision'] as number }
    : null;

/** Reported by a person, or built with the assembly orders it follows. */
export const stepDone = ({ done, built }: PlannedStep) =>
  !!done || (!!built && built.finished >= built.total);

/** The hours still to do, as they are shown. */
export const stepHours = (step: PlannedStep) =>
  step.open_hours ?? step.total_hours ?? step.hours;

export const openHours = (step: PlannedStep) =>
  stepDone(step) ? 0 : Number(stepHours(step) ?? 0);

/** The assembly orders a step is finished with. */
export const stepAssemblies = (job: Job, step: PlannedStep) =>
  step.by_hand
    ? []
    : (job.assembly_orders ?? []).filter(
        ({ id }) => !step.assembly_order_id || id === step.assembly_order_id,
      );

/** `quotation` also counts one that is still written. */
export function readWorkload(call: OwnerCall, quotation?: string) {
  const query = quotation ? `?${new URLSearchParams({ quotation })}` : '';
  return ownerRead(`${path}${query}`, call, decodeWorkload);
}

/** A step starts on another day; without one, as late as its date allows. */
export interface MovedStep {
  id: string;
  step_id: string;
  start?: string;
}
/** Other hours of a machine group, tried or added to its own. */
export interface TriedHours extends OtherHours {
  group_id: string;
}

/** The workload as it would be. Nothing is saved. */
export const tryWorkload = (
  trial: { moved: readonly MovedStep[]; hours: readonly TriedHours[] },
  call: OwnerCall,
) => ownerWrite(`${path}:try`, trial, call, decodeWorkload);

export const readMachineGroups = (call: OwnerCall) =>
  ownerRead(groupsPath, call, decodeGroups);

export const saveMachineGroups = (
  { revision, groups, gap_days }: MachineGroups,
  call: OwnerCall,
): Promise<OwnerWrite<MachineGroups>> =>
  ownerWrite(
    groupsPath,
    { expected_revision: revision, groups, gap_days },
    { ...call, method: 'PUT' },
    decodeGroups,
  );

/** Stands still, or runs again since `ended`. */
export const reportStandstill = (
  group: string,
  id: string,
  report: Pick<Standstill, 'machines' | 'since' | 'until' | 'reason'> & {
    ended?: string;
  },
  call: OwnerCall,
) =>
  ownerWrite(
    `${groupsPath}/${encodeURIComponent(group)}/standstills/${encodeURIComponent(id)}`,
    report,
    { ...call, method: 'PUT' },
    (value) => (object(value) && standstill(value) ? value : null),
  );

/** The steps a report of finished pieces leaves open, for companies that report
 * their steps: with the last pieces every step that is not done, before that
 * the ones nobody has begun. */
export function stepsLeft(job: Job, assembly: string, last: boolean) {
  const reported = job.steps.some(({ begun, done }) => begun || done);
  return reported
    ? job.steps.filter(
        (step) =>
          !step.done &&
          (last || !step.begun) &&
          stepAssemblies(job, step).some(
            ({ id }) => id.toLowerCase() === assembly,
          ),
      )
    : [];
}

/** The steps as they are saved, without what the owner worked out. */
export const stepInputs = (job: Job): StepInput[] =>
  job.steps.map((step) => {
    const {
      begun: _begun,
      done: _done,
      from: _from,
      to: _to,
      weeks: _weeks,
      impossible: _impossible,
      built: _built,
      total_hours: _total,
      open_hours: _open,
      ...input
    } = step;
    return input;
  });

/** The steps of one order, also of one with nothing left to do. */
export const readOrderSteps = (order: string, call: OwnerCall) =>
  ownerRead(
    `${path}/orders/${encodeURIComponent(order)}/steps`,
    call,
    (value) =>
      object(value) && list(value['steps'], step)
        ? (value['steps'] as unknown as PlannedStep[])
        : null,
  );

export const saveSteps = (
  { id, revision }: Pick<Job, 'id' | 'revision'>,
  steps: StepInput[],
  call: OwnerCall,
) =>
  ownerWrite(
    `${path}/orders/${encodeURIComponent(id)}/steps`,
    { expected_revision: revision, steps },
    { ...call, method: 'PUT' },
    decodeSaved,
  );

/** Began on a day, today without one, or done; `false` takes it back. */
export type StepReport = { done: boolean } | { begun: boolean; day?: string };

export const reportStep = (
  order: string,
  stepId: string,
  report: StepReport,
  call: OwnerCall,
) =>
  ownerWrite(
    `${path}/orders/${encodeURIComponent(order)}/steps/${encodeURIComponent(stepId)}/${'done' in report ? 'done' : 'begun'}`,
    report,
    { ...call, method: 'PUT' },
    decodeSaved,
  );

/** What a person is told when a change was not saved. */
export const workProblem = (kind: OwnerWrite<unknown>['kind']): Message =>
  kind === 'conflict'
    ? 'workChanged'
    : kind === 'denied'
      ? 'workDenied'
      : 'workFailed';
