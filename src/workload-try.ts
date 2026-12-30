import {
  CdkDrag,
  CdkDragPlaceholder,
  CdkDropList,
  CdkDropListGroup,
  type CdkDragDrop,
} from '@angular/cdk/drag-drop';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { typedDecimal } from './typed-number';
import { Feedback, ListPanel, PageHeading } from './ui';
import { Values } from './values';
import {
  readMachineGroups,
  readWorkload,
  saveMachineGroups,
  saveSteps,
  stepDone,
  stepInputs,
  tryWorkload,
  workloadGrants,
  workloadRoute,
  workProblem,
  type GroupWeek,
  type Job,
  type MovedStep,
  type PlannedStep,
  type TriedHours,
  type Workload,
} from './workload-api';

/** One way to do it: what was moved and added, and what comes out. */
interface Way {
  name: 'A' | 'B' | 'C';
  moved: readonly MovedStep[];
  hours: readonly TriedHours[];
  /** Null until the owner has worked it out the first time. */
  result: Workload | null;
}
interface Card {
  job: Job;
  step: PlannedStep;
  hours: string;
  /** The week it starts in; in the others it only goes on. */
  first: boolean;
}
type Loaded =
  { kind: 'busy' | 'failed' | 'denied' } | { kind: 'ok'; value: Workload };

const names = ['A', 'B', 'C'] as const;
const cards = 6;
const text = (value = '') => new FormControl(value, { nonNullable: true });
const fresh = (name: Way['name'], result: Workload | null): Way => ({
  name,
  moved: [],
  hours: [],
  result,
});
/** Days after a day, as text. */
const later = (day: string, count: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000)
    .toISOString()
    .slice(0, 10);

/** Up to three ways to plan the open work, side by side. The owner works every
 * one out anew; nothing is saved until a person takes one over. */
@Component({
  selector: 'nabs-workload-try',
  imports: [
    ActionIcon,
    CdkDrag,
    CdkDragPlaceholder,
    CdkDropList,
    CdkDropListGroup,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    HlmNativeSelectImports,
    HlmTableImports,
    HlmToggleGroupImports,
    ListPanel,
    PageHeading,
    ReactiveFormsModule,
    RecordLink,
    RouterLink,
  ],
  templateUrl: './workload-try.html',
  styleUrl: './workload-try.css',
})
export class WorkloadTry {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly workloadRoute = workloadRoute;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  private readonly may = (grant: string) =>
    !!this.api.grant()?.permissions.includes(grant);
  protected readonly mayTake = computed(() => this.may(workloadGrants.write));
  protected readonly mayHours = computed(() => this.may(workloadGrants.groups));
  /** A long touch drags, a short one scrolls. */
  protected readonly dragDelay = { touch: 200, mouse: 0 };

  protected readonly loaded = signal<Loaded>({ kind: 'busy' });
  private readonly attempt = signal(0);
  protected readonly ways = signal<readonly Way[]>([]);
  private readonly picked = signal<Way['name']>('A');
  protected readonly way = computed(
    () => this.ways().find(({ name }) => name === this.picked()) ?? null,
  );
  protected readonly working = signal(false);
  protected readonly problem = signal<Message | null>(null);
  protected readonly more = signal<ReadonlySet<string>>(new Set());
  private readonly running = new Map<Way['name'], AbortController>();
  private readonly closed = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.closed.abort();
      for (const own of this.running.values()) own.abort();
    });
    effect((onCleanup) => {
      this.attempt();
      this.api.scopedContext();
      if (!this.may(workloadGrants.read))
        return this.loaded.set({ kind: 'denied' });
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readWorkload({
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((read) => {
        if (controller.signal.aborted) return;
        if (read.kind !== 'ok')
          return this.loaded.set({
            kind: read.kind === 'denied' ? 'denied' : 'failed',
          });
        this.loaded.set(read);
        untracked(() => this.begin(read.value));
      });
    });
  }

  /** Ways a person has made stay when the work is read again. */
  private begin(now: Workload) {
    if (!this.ways().length) return this.ways.set([fresh('A', now)]);
    for (const way of this.ways()) void this.work(way);
  }

  private readonly now = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' ? loaded.value : null;
  });
  protected readonly shown = computed(() => this.way()?.result ?? this.now());
  protected readonly missing = computed(
    () =>
      (this.now()?.jobs ?? []).filter(
        ({ steps_from }) => steps_from === 'missing',
      ).length,
  );

  /** What stands in every week of every group. */
  protected readonly rows = computed(() => {
    const work = this.shown();
    return (work?.groups ?? []).map((group) => ({
      group,
      cells: (work?.weeks ?? []).map((week, index) => ({
        week,
        key: `${group.id}/${week.start}`,
        load: group.weeks[index],
        hours: (this.way()?.hours ?? []).filter(
          ({ group_id, from }) =>
            group_id === group.id &&
            from >= week.start &&
            from <= later(week.start, 6),
        ),
        cards: (work?.jobs ?? []).flatMap((job) =>
          job.steps.flatMap((step): Card[] => {
            const hours = step.weeks?.[week.start];
            if (step.group_id !== group.id || !hours || stepDone(step))
              return [];
            const weeks = Object.keys(step.weeks ?? {}).sort();
            return [{ job, step, hours, first: weeks[0] === week.start }];
          }),
        ),
      })),
    }));
  });

  protected readonly visible = (key: string, all: readonly Card[]) =>
    this.more().has(key) || all.length <= cards + 1 ? all : all.slice(0, cards);

  protected expand(key: string) {
    this.more.update((open) => new Set([...open, key]));
  }

  protected readonly over = ({ percent = 0 }: GroupWeek) => percent > 100;
  protected readonly name = ({ number, subject, customer }: Job) =>
    number ?? subject ?? customer ?? '–';
  protected readonly movedStep = (job: Job, step: PlannedStep) =>
    this.way()?.moved.find(
      (own) => own.id === job.id && own.step_id === step.id,
    );
  /** An offer that nobody took along: it fills no week. */
  protected readonly offered = (job: Job) =>
    job.kind === 'quotation' && job.steps_from !== 'person';
  protected readonly late = (work: Workload | null) =>
    (work?.jobs ?? []).filter((job) => job.late && !this.offered(job)).length;
  /** How many orders are done on another day than now, and by how many days:
   * a way can help although no order gets in time by it. */
  protected gain({ result }: Way) {
    const t = this.t();
    const told = new Intl.NumberFormat(this.preferences.locale(), {
      style: 'unit',
      unit: 'day',
      unitDisplay: 'long',
    });
    const before = new Map(
      this.now()?.jobs.map(({ id, ready }) => [id, ready]),
    );
    const days = (result?.jobs ?? []).flatMap((job) => {
      const [was, is] = [before.get(job.id), job.ready];
      const by = was && is ? (Date.parse(was) - Date.parse(is)) / 86400000 : 0;
      return job.kind === 'order' && by ? [by] : [];
    });
    return (['workloadTryEarlier', 'workloadTryLater'] as const).flatMap(
      (key) => {
        const own = days.filter(
          (by) => by > 0 === (key === 'workloadTryEarlier'),
        );
        const sum = own.reduce((all, by) => all + Math.abs(by), 0);
        return own.length
          ? [
              t(key)
                .replace('{count}', String(own.length))
                .replace('{days}', told.format(sum)),
            ]
          : [];
      },
    );
  }
  protected readonly changed = (way: Way) =>
    way.moved.length + way.hours.length > 0;
  protected readonly full = computed(() => this.ways().length === names.length);

  /** The orders for which it matters, one column for every way. */
  protected readonly effect = computed(() => {
    const now = this.now();
    const ways = this.ways();
    const rows = (now?.jobs ?? []).flatMap((job) => {
      const told = ways.map(
        ({ result }) => result?.jobs.find(({ id }) => id === job.id) ?? job,
      );
      const matters =
        told.some((own) => own.ready !== job.ready || own.late !== job.late) ||
        (job.kind === 'order' && job.late);
      return matters
        ? [
            {
              job,
              columns: [job, ...told].map((own) => ({
                ready: own.ready,
                late: own.late,
                other: own.ready !== job.ready,
              })),
            },
          ]
        : [];
    });
    // First what a way changes, then what stays too late.
    const other = (row: (typeof rows)[number]) =>
      row.columns.some((own) => own.other || own.late !== row.job.late);
    return [...rows.filter(other), ...rows.filter((row) => !other(row))];
  });

  protected pick(name: unknown) {
    const way = this.ways().find((own) => own.name === name);
    if (way) this.picked.set(way.name);
  }

  /** The next way starts from the one a person looks at. */
  protected add() {
    const now = this.way();
    const name = names.find(
      (own) => !this.ways().some((way) => way.name === own),
    );
    if (!now || !name) return;
    this.ways.update((all) =>
      [...all, { ...now, name }].sort((a, b) => a.name.localeCompare(b.name)),
    );
    this.picked.set(name);
  }

  protected reset() {
    this.change({ moved: [], hours: [] });
  }

  private change(part: Partial<Pick<Way, 'moved' | 'hours'>>) {
    const now = this.way();
    if (!now) return;
    const way = { ...now, ...part };
    this.ways.update((all) =>
      all.map((own) => (own.name === way.name ? way : own)),
    );
    this.problem.set(null);
    void this.work(way);
  }

  private async work({ name, moved, hours }: Way) {
    this.running.get(name)?.abort();
    const controller = new AbortController();
    this.running.set(name, controller);
    this.working.set(true);
    const read = await tryWorkload(
      { moved, hours },
      { headers: this.api.requestHeaders(), signal: controller.signal },
    );
    if (controller.signal.aborted) return;
    this.running.delete(name);
    this.working.set(this.running.size > 0);
    if (read.kind !== 'ok') return this.problem.set(workProblem(read.kind));
    this.ways.update((all) =>
      all.map((own) =>
        own.name === name ? { ...own, result: read.value } : own,
      ),
    );
  }

  // -- moving ----------------------------------------------------------------

  protected readonly fits = (
    drag: CdkDrag<Card>,
    drop: CdkDropList<{ group: string; week: string }>,
  ) => drag.data.step.group_id === drop.data.group;

  protected drop({
    item,
    container,
    previousContainer,
  }: CdkDragDrop<
    { group: string; week: string },
    { group: string; week: string },
    Card
  >) {
    if (container === previousContainer) return;
    const { job, step } = item.data;
    this.move(job, step, container.data.week);
  }

  /** `week` is the Monday, empty for no day of its own, null to undo. */
  private move(job: Job, step: PlannedStep, week: string | null) {
    const others = (this.way()?.moved ?? []).filter(
      (own) => own.id !== job.id || own.step_id !== step.id,
    );
    const today = this.now()?.today ?? '';
    this.change({
      moved:
        week === null
          ? others
          : [
              ...others,
              {
                id: job.id,
                step_id: step.id,
                ...(week ? { start: week > today ? week : today } : {}),
              },
            ],
    });
  }

  private readonly moveDialog = viewChild.required<HlmDialog>('moveDialog');
  protected readonly card = signal<Card | null>(null);
  protected readonly target = text();

  protected ask(card: Card) {
    this.card.set(card);
    this.target.setValue(
      this.shown()?.weeks.find(({ start }) => card.step.weeks?.[start])
        ?.start ?? '',
    );
    this.moveDialog().open();
  }

  protected moveTo(undo = false) {
    const card = this.card();
    if (!card) return;
    this.moveDialog().close();
    this.move(card.job, card.step, undo ? null : this.target.value);
  }

  // -- more hours ------------------------------------------------------------

  private readonly hoursDialog = viewChild.required<HlmDialog>('hoursDialog');
  protected readonly place = signal<{
    group: Workload['groups'][number];
    week: Workload['weeks'][number];
  } | null>(null);
  protected readonly extra = new FormGroup({
    when: text('saturday'),
    until: text(),
    hours: text(),
  });
  protected readonly extraProblem = signal<Message | null>(null);
  protected readonly later = later;

  protected askHours(
    group: Workload['groups'][number],
    week: Workload['weeks'][number],
  ) {
    this.place.set({ group, week });
    this.extraProblem.set(null);
    this.extra.reset({ when: 'saturday', until: week.start, hours: '8' });
    this.hoursDialog().open();
  }

  protected addHours() {
    const place = this.place();
    const { when, until, hours } = this.extra.getRawValue();
    const typed = typedDecimal(hours, this.preferences.german(), 2);
    const amount = Number(typed);
    if (!place || !typed || !(amount > 0 && amount <= 24))
      return this.extraProblem.set('workloadTryHoursInvalid');
    const added = this.weeksFrom(place.week.start)
      .filter(({ start }) => start <= until)
      .map(({ start }): TriedHours => {
        const [first, last] = when === 'saturday' ? [5, 5] : [0, 4];
        return {
          group_id: place.group.id,
          from: later(start, first),
          through: later(start, last),
          hours: typed,
          reason: this.t()('workloadTryOvertime'),
        };
      });
    this.hoursDialog().close();
    this.change({
      hours: [
        ...(this.way()?.hours ?? []).filter(
          (own) =>
            own.group_id !== place.group.id ||
            !added.some(({ from }) => from === own.from),
        ),
        ...added,
      ],
    });
  }

  protected readonly weeksFrom = (first: string) =>
    (this.shown()?.weeks ?? []).filter(({ start }) => start >= first);

  /** "Sat 8 h", "Mon–Fri 10 h". */
  protected hoursText({ from, through, hours }: TriedHours) {
    const day = new Intl.DateTimeFormat(this.preferences.locale(), {
      weekday: 'short',
      timeZone: 'UTC',
    });
    const [first, last] = [from, through].map((own) =>
      day.format(new Date(`${own}T00:00:00Z`)),
    );
    const days = from === through ? first : `${first}–${last}`;
    return `${days} ${this.format().quantity(hours, 'H')}`;
  }

  protected dropHours(own: TriedHours) {
    this.change({
      hours: (this.way()?.hours ?? []).filter((other) => other !== own),
    });
  }

  // -- taking one over -------------------------------------------------------

  private readonly takeDialog = viewChild.required<HlmDialog>('takeDialog');
  protected readonly saving = signal(false);
  protected readonly takeProblem = signal<Message | null>(null);
  /** The orders with a moved step, as they would be saved. */
  protected readonly toSave = computed(() => {
    const way = this.way();
    return (way?.result?.jobs ?? []).filter(
      ({ id, kind }) =>
        kind === 'order' && way?.moved.some((own) => own.id === id),
    );
  });
  protected readonly groupsMore = computed(
    () => new Set(this.way()?.hours.map(({ group_id }) => group_id)).size,
  );
  protected readonly withQuotations = computed(() => {
    const way = this.way();
    return (way?.result?.jobs ?? []).some(
      ({ id, kind }) =>
        kind === 'quotation' && way?.moved.some((own) => own.id === id),
    );
  });
  /** Something is left to save, and it is worked out. */
  protected readonly ready = computed(
    () =>
      !this.working() &&
      (this.toSave().length > 0 ||
        (this.mayHours() && !!this.way()?.hours.length)),
  );

  protected askTake() {
    this.takeProblem.set(null);
    this.takeDialog().open();
  }

  /** Saves the hours and every order; what is saved is not sent again. */
  protected async take() {
    const way = this.way();
    if (!way || this.saving()) return;
    this.saving.set(true);
    const problem = await this.store(way);
    if (this.closed.signal.aborted) return;
    this.saving.set(false);
    if (!problem) {
      this.takeDialog().close();
      return void this.router.navigate([workloadRoute], {
        queryParams: this.scope(),
      });
    }
    this.takeProblem.set(problem);
    // Somebody was faster, or a part is saved: work it out from what is there.
    this.attempt.update((value) => value + 1);
  }

  private async store(way: Way): Promise<Message | null> {
    const call = {
      headers: this.api.requestHeaders(),
      signal: this.closed.signal,
    };
    if (way.hours.length && this.mayHours()) {
      const read = await readMachineGroups(call);
      if (read.kind !== 'ok') return 'workFailed';
      const saved = await saveMachineGroups(
        {
          ...read.value,
          groups: read.value.groups.map((group) => {
            const own = way.hours
              .filter(({ group_id }) => group_id === group.id)
              .map(({ group_id: _, ...hours }) => hours);
            return own.length
              ? { ...group, exceptions: [...(group.exceptions ?? []), ...own] }
              : group;
          }),
        },
        call,
      );
      if (saved.kind !== 'ok') return workProblem(saved.kind);
      this.keep(way.name, (own) => ({ ...own, hours: [] }));
    }
    for (const job of this.toSave()) {
      const saved = await saveSteps(job, stepInputs(job), call);
      if (saved.kind !== 'ok') return workProblem(saved.kind);
      this.keep(way.name, (own) => ({
        ...own,
        moved: own.moved.filter(({ id }) => id !== job.id),
      }));
    }
    return null;
  }

  private keep(name: Way['name'], change: (way: Way) => Way) {
    this.ways.update((all) =>
      all.map((own) => (own.name === name ? change(own) : own)),
    );
  }

  protected again() {
    this.attempt.update((value) => value + 1);
  }
}
