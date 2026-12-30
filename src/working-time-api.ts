import { assemblyOrdersRoute } from './assembly-order-api';
import { ownerRead, ownerWrite, type OwnerCall } from './owner-client';
import { salesOrdersRoute } from './sales-api';
import { serviceCasesRoute } from './service-case-api';

// Working time (core#730): what somebody works on until they say something
// else. One piece of work runs at a time; every entry can be corrected.
export const workingTimeRoute = '/working-time';
export const workingTimeGrants = {
  record: 'registry.working-time.record',
  everybody: 'registry.working-time.read',
} as const;
const path = '/v1/workspace/working-time';

export type WorkRecordKind =
  | 'sales_order'
  | 'assembly_order'
  | 'service_case'
  /** An article with a bill of materials, built beforehand. */
  | 'assembly';
/** A work step of an order, as it was called when the work was recorded. */
export interface WorkStep {
  id: string;
  title: string;
}
export interface WorkSubject {
  /** `other`: one's own words, recorded before that ended. */
  kind: WorkRecordKind | 'other';
  id: string | null;
  number: string | null;
  label: string;
  step?: WorkStep;
}
/** A record by its id or number. */
export type WorkOn = { kind: WorkRecordKind; step?: string } & (
  { id: string } | { number: string }
);

export interface RunningWork {
  id: string;
  subject: WorkSubject;
  day: string;
  startedAt: string;
  /** Goes back with a correction, so that it does not undo another one. */
  revision: number;
}
export interface WorkEntry {
  id: string;
  subject: WorkSubject;
  /** `YYYY-MM-DD`. */
  day: string;
  /** Null while nobody said how long forgotten work really took. */
  minutes: number | null;
  startedAt: string | null;
  endedAt: string | null;
  note: string | null;
  person: string | null;
  revision: number;
}
export interface WorkLeft {
  running: RunningWork | null;
  entry: WorkEntry | null;
}
export interface WorkList {
  running: RunningWork | null;
  /** What the person marked, in that order. */
  favourites: WorkSubject[];
  items: WorkEntry[];
  minutes: number;
  truncated: boolean;
}
export interface WorkOnRecord {
  minutes: number;
  people: { name: string; minutes: number }[];
  /** The hours by work step; those without one are only in the sum. */
  steps: (WorkStep & { minutes: number })[];
}

type Fields = Record<string, unknown>;
const object = (value: unknown): value is Fields =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null;
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const revision = ({ revision }: Fields) => (count(revision) ? revision : 0);
const kinds = [
  'sales_order',
  'assembly_order',
  'service_case',
  'assembly',
  'other',
];

function decodeStep(value: unknown): WorkStep | null {
  if (!object(value)) return null;
  const [id, title] = [text(value['id']), text(value['title'])];
  return id && title ? { id, title } : null;
}

function decodeSubject(value: unknown): WorkSubject | null {
  if (!object(value) || !kinds.includes(value['kind'] as string)) return null;
  const step = decodeStep(value['step']);
  return {
    kind: value['kind'] as WorkSubject['kind'],
    id: text(value['id']),
    number: text(value['number']),
    label: text(value['label']) ?? '',
    ...(step ? { step } : {}),
  };
}

function decodeRunning(value: unknown): RunningWork | null {
  if (!object(value)) return null;
  const subject = decodeSubject(value['subject']);
  const [id, day] = [text(value['id']), text(value['day'])];
  const startedAt = text(value['started_at']);
  return subject && id && day && startedAt
    ? { id, subject, day, startedAt, revision: revision(value) }
    : null;
}

function decodeEntry(value: unknown): WorkEntry | null {
  if (!object(value)) return null;
  const subject = decodeSubject(value['subject']);
  const [id, day] = [text(value['id']), text(value['day'])];
  const minutes = value['minutes'];
  if (!subject || !id || !day || (minutes !== null && !count(minutes)))
    return null;
  return {
    id,
    subject,
    day,
    minutes,
    startedAt: text(value['started_at']),
    endedAt: text(value['ended_at']),
    note: text(value['note']),
    person: object(value['person']) ? text(value['person']['name']) : null,
    revision: revision(value),
  };
}

function decodeLeft(value: unknown): WorkLeft | null {
  if (!object(value)) return null;
  const running = decodeRunning(value['running']);
  const entry = decodeEntry(value['entry']);
  return (value['running'] && !running) || (value['entry'] && !entry)
    ? null
    : { running, entry };
}

function decodeFavourites(value: unknown): WorkSubject[] | null {
  if (!object(value) || !Array.isArray(value['favourites'])) return null;
  const subjects = value['favourites'].map(decodeSubject);
  return subjects.includes(null) ? null : (subjects as WorkSubject[]);
}

function decodeList(value: unknown): WorkList | null {
  if (
    !object(value) ||
    !Array.isArray(value['items']) ||
    !count(value['minutes'])
  )
    return null;
  const items = value['items'].map(decodeEntry);
  const running = decodeRunning(value['running']);
  const favourites = decodeFavourites(value);
  if (!favourites || items.includes(null) || (value['running'] && !running))
    return null;
  return {
    running,
    favourites,
    items: items.filter((item): item is WorkEntry => item !== null),
    minutes: value['minutes'],
    truncated: value['truncated'] === true,
  };
}

export function readWork(
  range: { from?: string; to?: string; everybody?: boolean },
  call: OwnerCall,
) {
  const query = new URLSearchParams();
  if (range.from) query.set('from', range.from);
  if (range.to) query.set('to', range.to);
  if (range.everybody) query.set('person', 'all');
  return ownerRead(query.size ? `${path}?${query}` : path, call, decodeList);
}

export const startWork = (
  command: { id: string; subject: WorkOn; day: string },
  call: OwnerCall,
) => ownerWrite(`${path}:start`, command, call, decodeLeft);

/** Ends the work with this id, not something begun since. */
export const stopWork = (id: string, call: OwnerCall) =>
  ownerWrite(`${path}:stop`, { id }, call, decodeLeft);

export const addWork = (
  command: {
    id: string;
    subject: WorkOn;
    day: string;
    minutes: number;
    note?: string;
  },
  call: OwnerCall,
) => ownerWrite(path, command, call, decodeLeft);

/** Keeps work at hand, or no longer. */
export const markWork = (
  subject: WorkOn,
  favourite: boolean,
  call: OwnerCall,
) =>
  ownerWrite(
    `${path}:favourite`,
    { subject, favourite },
    call,
    decodeFavourites,
  );

/** Only what is given changes; 0 minutes remove the entry. */
export const correctWork = (
  { id, revision }: Pick<WorkEntry, 'id' | 'revision'>,
  change: { subject?: WorkOn; day?: string; minutes?: number; note?: string },
  call: OwnerCall,
) =>
  ownerWrite(
    `${path}/${encodeURIComponent(id)}/correct`,
    { ...change, expected_revision: revision },
    call,
    decodeLeft,
  );

export const readWorkOnRecord = (
  kind: WorkRecordKind,
  id: string,
  call: OwnerCall,
) =>
  ownerRead(
    `${path}/records/${kind}/${encodeURIComponent(id)}`,
    call,
    (value): WorkOnRecord | null =>
      object(value) && count(value['minutes'])
        ? {
            minutes: value['minutes'],
            people: (Array.isArray(value['people']) ? value['people'] : [])
              .filter(object)
              .map((person) => ({
                name: text(person['name']) ?? '–',
                minutes: count(person['minutes']) ? person['minutes'] : 0,
              })),
            steps: (Array.isArray(value['steps']) ? value['steps'] : [])
              .filter(object)
              .flatMap((own) => {
                const [step, minutes] = [decodeStep(own), own['minutes']];
                return step && count(minutes) ? [{ ...step, minutes }] : [];
              }),
          }
        : null,
  );

const numbered = [
  [/^(?:so|auftrag|order)[\s-]*(\d{1,8})$/i, 'sales_order', 'SO'],
  [
    /^(?:ao|montageauftrag|assembly order)[\s-]*(\d{1,8})$/i,
    'assembly_order',
    'AO',
  ],
  [/^(?:sf|servicefall|service case)[\s-]*(\d{1,8})$/i, 'service_case', 'SF'],
] as const;

/** `SO-12` or "Auftrag 12" names an order, `AO-3` an assembly order, `SF-7` a
 * service case; `12` alone may be each of them, in this order. */
export function workNumbers(
  said: string,
): { kind: WorkRecordKind; number: string }[] {
  const text = said.trim().replace(/\s+/g, ' ');
  const bare = /^\d{1,8}$/.test(text);
  return numbered.flatMap(([shape, kind, prefix]) => {
    const digits = bare ? text : shape.exec(text)?.[1];
    return digits
      ? [{ kind, number: `${prefix}-${digits.padStart(8, '0')}` }]
      : [];
  });
}

export type WorkNamed = Pick<WorkSubject, 'kind' | 'id' | 'number' | 'step'>;
/** The same work again; null for one's own words from before. */
export function sameWork({ kind, id, number, step }: WorkNamed): WorkOn | null {
  if (kind === 'other') return null;
  const on = step ? { kind, step: step.id } : { kind };
  if (id) return { ...on, id };
  return number ? { ...on, number } : null;
}

export const workKey = ({ kind, id, number, label, step }: WorkSubject) =>
  `${kind}:${id ?? number ?? label.toLowerCase()}${step ? `:${step.id}` : ''}`;

export const workName = ({ number, label }: WorkSubject) => number ?? label;

/** What stands beside the number: the work step, then whom or what it is for. */
export const workAbout = ({ number, label, step }: WorkSubject) =>
  number ? [step?.title, label].filter(Boolean).join(' · ') : '';

/** `SO-12`, where there is little room. */
export const workNameShort = (subject: WorkSubject) =>
  workName(subject).replace(/^([A-Z]{2}-)0+(?=\d+$)/, '$1');

export function workLink({ kind, id }: WorkSubject): string[] | null {
  if (!id || kind === 'other') return null;
  return [
    {
      sales_order: salesOrdersRoute,
      assembly_order: assemblyOrdersRoute,
      service_case: serviceCasesRoute,
      assembly: '/articles',
    }[kind],
    id,
  ];
}

/** `2:05` */
export const clock = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** `45 min`, `1:30 h`: a duration nobody can take for the other unit. */
export const lasting = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${clock(minutes)} h`;

/** Minutes from `1:30`, `0130`, `1,5`, `1.5 h`, `2 Std`, `90 min`; null when it is
 * none of these or more than a day. A bare number means hours with one digit, `8`,
 * and minutes with two or three, `45` or `120`. */
export function parseMinutes(said: string): number | null {
  const value = said.trim().toLowerCase();
  // `0730` and `1230` are a clock without its colon, never minutes.
  const [, hours, rest] =
    /^(\d{1,2}):([0-5]\d)(?:\s*h)?$/.exec(value) ??
    /^(\d\d|0)([0-5]\d)$/.exec(value) ??
    [];
  if (hours && rest) return checked(+hours * 60 + +rest);
  const [, amount, unit] =
    /^(\d{1,3}(?:[.,]\d{1,2})?|\d{4}(?=\s*m))\s*(h|std\.?|stunden?|hours?|m|min\.?|minuten?|minutes?)?$/.exec(
      value,
    ) ?? [];
  if (!amount) return null;
  const figure = Number(amount.replace(',', '.'));
  const inMinutes = unit ? unit.startsWith('m') : /^\d{2,}$/.test(amount);
  return checked(Math.round(inMinutes ? figure : figure * 60));
}
const checked = (minutes: number) => (minutes <= 24 * 60 ? minutes : null);
