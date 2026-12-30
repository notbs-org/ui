import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmEmptyImports } from '@spartan-ng/helm/empty';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ActionIcon } from './action-icon';
import { ArticleApi, isArticleId } from './article-api';
import { calculationGrants } from './calculation-api';
import { calculationsRoute } from './calculation-list-api';
import { MachineGroupDialog } from './machine-group-dialog';
import { MachineStandstill } from './machine-standstill';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { Values } from './values';
import { WorkSteps } from './work-steps';
import {
  openHours,
  readMachineGroups,
  readWorkload,
  stepDone,
  mayReportWork,
  workloadGrants,
  workloadTryRoute,
  type GroupWeek,
  type Job,
  type Workload,
} from './workload-api';

type Loaded =
  { kind: 'busy' | 'failed' | 'denied' } | { kind: 'ok'; value: Workload };
type Shown = 'all' | 'late' | 'full' | 'missing';
/** The same weeks as figures or as columns, as the person left them. */
type View = 'figures' | 'columns';
/** What is too late does not count again as a week that is too full. */
const is: Record<Shown, (job: Job) => boolean> = {
  all: () => true,
  late: ({ late }) => late,
  full: ({ late, full_week }) => !late && full_week,
  missing: ({ steps_from }) => steps_from === 'missing',
};
const viewKey = 'nabs.workload-view.v1';

function savedView(): View {
  try {
    return localStorage.getItem(viewKey) === 'columns' ? 'columns' : 'figures';
  } catch {
    return 'figures';
  }
}

/** How full the machine groups are per week, what fills them, and which
 * orders will not be done in time. A person decides what to do about it. */
@Component({
  selector: 'nabs-workload',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmEmptyImports,
    HlmTableImports,
    HlmToggleGroupImports,
    ListPanel,
    MachineGroupDialog,
    MachineStandstill,
    PageHeading,
    RecordLink,
    RouterLink,
    StatusLabel,
    WorkSteps,
  ],
  templateUrl: './workload.html',
  styleUrl: './workload.css',
})
export class WorkloadPage {
  private readonly api = inject(ArticleApi);
  private readonly injector = inject(Injector);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  private readonly dialog = viewChild.required(MachineGroupDialog);
  protected readonly tryRoute = workloadTryRoute;
  protected readonly loaded = signal<Loaded>({ kind: 'busy' });
  private readonly attempt = signal(0);
  protected readonly problem = signal<Message | null>(null);
  /** The week of a group a person looks into. */
  protected readonly chosen = signal<{ group: string; week: number } | null>(
    null,
  );
  protected readonly shown = signal<Shown>('all');
  protected readonly view = signal<View>(savedView());
  /** The fullest week sets the height of all columns; at least a full week. */
  private readonly peak = computed(() =>
    Math.max(
      100,
      ...(this.work()?.groups ?? []).flatMap(({ weeks }) =>
        weeks.map(({ percent = 0, percent_with_quotations: more = 0 }) =>
          Math.max(percent, more),
        ),
      ),
    ),
  );
  /** How high something stands in a column, in percent of its height. */
  protected readonly height = (percent = 0, from = 0) =>
    (Math.max(0, percent - from) / this.peak()) * 100;
  protected readonly opened = signal<string | null>(null);

  private readonly may = (grant: string) =>
    !!this.api.grant()?.permissions.includes(grant);
  protected readonly mayRead = computed(() => this.may(workloadGrants.read));
  protected readonly mayReport = computed(() =>
    mayReportWork(this.api.grant()?.permissions),
  );
  protected readonly maySetUp = computed(() => this.may(workloadGrants.groups));
  /** A calculation that is still written, to see where it would fit. */
  private readonly asked = computed(() => {
    const id = this.query().get('quotation');
    return id && isArticleId(id) && this.may(calculationGrants.read)
      ? id.toLowerCase()
      : undefined;
  });

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const asked = this.asked();
      this.api.scopedContext();
      if (!this.mayRead()) return this.loaded.set({ kind: 'denied' });
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readWorkload(
        { headers: this.api.requestHeaders(), signal: controller.signal },
        asked,
      ).then((read) => {
        if (controller.signal.aborted) return;
        this.loaded.set(
          read.kind === 'ok'
            ? read
            : { kind: read.kind === 'denied' ? 'denied' : 'failed' },
        );
      });
    });
  }

  private readonly work = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' ? loaded.value : null;
  });
  protected readonly quotationsShown = computed(
    () =>
      !!this.work()?.groups.some(({ weeks }) =>
        weeks.some(({ quotations }) => Number(quotations)),
      ),
  );
  /** Orders that need no work steps are left out. */
  private readonly toPlan = computed(() =>
    (this.work()?.jobs ?? []).filter(({ steps_from }) => steps_from !== 'none'),
  );
  protected readonly askedJob = computed(() =>
    this.work()?.jobs.find(({ id }) => id === this.asked()),
  );
  protected readonly counts = computed(() => {
    const jobs = this.toPlan();
    return {
      all: jobs.length,
      late: jobs.filter(is.late).length,
      full: jobs.filter(is.full).length,
      missing: jobs.filter(is.missing).length,
    };
  });
  protected readonly jobs = computed(() =>
    this.toPlan().filter(is[this.shown()]),
  );
  protected readonly full = is.full;
  protected readonly finished = ({ steps }: Job) =>
    steps.length > 0 && steps.every(stepDone);

  /** The groups with weeks over 100 percent, for the line on top. */
  protected readonly tooFull = computed(() => {
    const work = this.work();
    return (work?.groups ?? []).flatMap(({ id, name, weeks }) => {
      const over = weeks.flatMap((cell, index) =>
        this.over(cell)
          ? [{ index, number: work?.weeks[index]?.number ?? 0 }]
          : [],
      );
      return over.length ? [{ id, name, weeks: over }] : [];
    });
  });

  /** What fills the chosen week, the most hours first. */
  protected readonly detail = computed(() => {
    const [work, chosen] = [this.work(), this.chosen()];
    const group = work?.groups.find(({ id }) => id === chosen?.group);
    const week = chosen && work?.weeks[chosen.week];
    if (!work || !group || !week) return null;
    const rows = work.jobs.flatMap((job) =>
      job.steps.flatMap((step) => {
        const hours = step.weeks?.[week.start];
        return step.group_id === group.id && hours
          ? [{ job, step, hours }]
          : [];
      }),
    );
    rows.sort((a, b) => Number(b.hours) - Number(a.hours));
    return { group, week, cell: group.weeks[chosen.week], rows };
  });

  protected readonly over = ({ percent = 0 }: GroupWeek) => percent > 100;
  /** The width of a part of the bar; a full bar is a full week. */
  protected readonly share = (percent = 0, from = 0) =>
    Math.max(0, Math.min(100, percent) - Math.min(100, from));

  /** Something is planned there, or it is too full to plan more. */
  protected readonly busy = (cell: GroupWeek) =>
    Number(cell.orders) > 0 || Number(cell.quotations) > 0;

  /** "2 places · 80 h a week"; the current week has fewer days left, any
   * other difference is left to the weeks themselves. */
  protected places({ machines, weeks }: Workload['groups'][number]) {
    const [, next, ...later] = weeks;
    const usual = next?.capacity;
    const places = this.t()(
      machines === 1 ? 'workloadPlace' : 'workloadPlaces',
    ).replace('{count}', String(machines));
    if (later.some(({ capacity }) => Number(capacity) !== Number(usual)))
      return `${places} · ${this.t()('workloadVaries')}`;
    return usual && Number(usual)
      ? `${places} · ${this.t()('workloadAWeek').replace('{hours}', this.format().plain(usual))}`
      : places;
  }

  protected withQuotations(cell: GroupWeek) {
    const { percent, percent_with_quotations: more } = cell;
    return more !== undefined && more !== percent
      ? this.t()('workloadWithQuotations').replace(
          '{percent}',
          this.format().percent(String(more)),
        )
      : '';
  }

  /** From the line on top straight to what fills the week. */
  protected open(group: string, week: number) {
    this.chosen.set({ group, week });
    afterNextRender(() => document.getElementById('workload-week')?.focus(), {
      injector: this.injector,
    });
  }

  protected cellText(name: string, number: number, cell: GroupWeek) {
    const { percent, percent_with_quotations: more } = cell;
    const { percent: shown } = this.format();
    return this.t()(
      percent === undefined
        ? 'workloadCellNone'
        : this.withQuotations(cell)
          ? 'workloadCellMore'
          : 'workloadCell',
    )
      .replace('{group}', () => name)
      .replace('{number}', String(number))
      .replace('{percent}', shown(String(percent ?? 0)))
      .replace('{more}', shown(String(more ?? 0)));
  }

  protected planned(cell: GroupWeek) {
    const { plain } = this.format();
    const more = Number(cell.quotations)
      ? this.t()('workloadPlusQuotations').replace(
          '{hours}',
          plain(cell.quotations),
        )
      : '';
    return (
      this.t()('workloadOf')
        .replace('{hours}', plain(cell.orders))
        .replace('{capacity}', plain(cell.capacity)) + more
    );
  }

  /** Machines that run, so one more can be reported. */
  protected readonly running = ({
    machines,
    standstills = [],
  }: Workload['groups'][number]) =>
    standstills.reduce((left, own) => left - own.machines, machines) > 0;

  /** "waits at Sawing": others are due earlier there. */
  protected waits({ waits_at }: Job) {
    const group = this.work()?.groups.find(({ id }) => id === waits_at);
    return group
      ? this.t()('workloadWaits').replace('{group}', () => group.name)
      : '';
  }

  protected name({ number, subject, customer }: Job) {
    return number ?? subject ?? customer ?? '–';
  }

  protected readonly quotationRoute = (id: string) => [calculationsRoute, id];

  protected next(job: Job) {
    return job.steps.find((step) => !stepDone(step))?.title ?? '–';
  }

  /** The hours still to do. */
  protected left(job: Job) {
    const hundredths = job.steps.reduce(
      (sum, step) => sum + Math.round(openHours(step) * 100),
      0,
    );
    return hundredths
      ? this.format().quantity(String(hundredths / 100), 'H')
      : '–';
  }

  protected choose(group: string, week: number) {
    const now = this.chosen();
    this.chosen.set(
      now?.group === group && now.week === week ? null : { group, week },
    );
  }

  protected look(value: unknown) {
    const view: View = value === 'columns' ? 'columns' : 'figures';
    this.view.set(view);
    try {
      localStorage.setItem(viewKey, view);
    } catch {
      // Blocked storage: the choice stays for this page.
    }
  }

  protected show(value: unknown) {
    this.shown.set(
      value === 'late' || value === 'full' || value === 'missing'
        ? value
        : 'all',
    );
  }

  protected toggle(id: string) {
    this.opened.update((opened) => (opened === id ? null : id));
  }

  /** Something was saved, or somebody else was faster: read it anew. */
  protected again(problem: Message | null = null) {
    this.problem.set(problem);
    this.attempt.update((value) => value + 1);
  }

  protected async edit(id?: string) {
    this.problem.set(null);
    const read = await readMachineGroups({
      headers: this.api.requestHeaders(),
      signal: new AbortController().signal,
    });
    if (read.kind === 'ok') this.dialog().open(read.value, id);
    else this.problem.set('workFailed');
  }
}
