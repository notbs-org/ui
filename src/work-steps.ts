import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { DateField, isoDay } from './date-field';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import { Feedback, StatusLabel } from './ui';
import { Values } from './values';
import {
  readOrderSteps,
  readWorkload,
  reportStep,
  stepAssemblies,
  stepDone,
  stepHours,
  workProblem,
  mayReportWork,
  workloadGrants,
  type Job,
  type PlannedStep,
  type StepReport,
  type Workload,
} from './workload-api';
import { WorkStepsDialog } from './work-steps-dialog';
import { WorkingTime } from './working-time';
import { clock, readWorkOnRecord, type WorkOnRecord } from './working-time-api';

/** The work steps of one order in their order, each reported as begun and as
 * done with one click. */
@Component({
  selector: 'nabs-work-steps',
  imports: [
    ActionIcon,
    DateField,
    Feedback,
    HlmButton,
    HlmLabel,
    HlmPopoverImports,
    ReactiveFormsModule,
    RecordLink,
    StatusLabel,
    WorkStepsDialog,
  ],
  host: { class: 'grid gap-3' },
  template: `
    @if (job().steps.length) {
      <ol class="m-0 grid list-none gap-0 p-0">
        @for (step of job().steps; track step.id) {
          <li
            class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t py-2 first:border-t-0"
          >
            <div class="min-w-48 flex-1">
              <span class="font-semibold [overflow-wrap:anywhere]">{{
                step.title
              }}</span>
              <span
                class="flex flex-wrap gap-x-3 text-sm text-muted-foreground"
              >
                @if (where(step); as place) {
                  <span>{{ place }}</span>
                }
                @if (perPiece(step); as each) {
                  <span class="tabular-nums">{{ each }}</span>
                }
                @if (step.built; as built) {
                  <span class="tabular-nums">{{ progress(built) }}</span>
                }
                @if (booked(step); as own) {
                  @if (own.over) {
                    <nabs-status-label tone="warning">{{
                      own.text
                    }}</nabs-status-label>
                  } @else {
                    <span class="tabular-nums">{{ own.text }}</span>
                  }
                }
                @for (own of assemblies(step); track own.id) {
                  <nabs-record-link kind="assembly-order" [ref]="own.id">{{
                    own.number
                  }}</nabs-record-link>
                }
              </span>
            </div>
            <span class="tabular-nums">{{ amount(step) }}</span>
            <span class="min-w-44 text-sm tabular-nums">{{ when(step) }}</span>
            <span
              class="flex min-w-36 flex-wrap justify-end gap-2 max-sm:justify-start"
            >
              @if (here(step)) {
                <button
                  hlmBtn
                  type="button"
                  variant="secondary"
                  size="sm"
                  class="tabular-nums"
                  [disabled]="busy()"
                  [title]="t()('workingTimeStopHint')"
                  [attr.aria-label]="
                    t()('workingTimeStopHint') +
                    ' · ' +
                    clock(work.minutes()) +
                    ' · ' +
                    step.title
                  "
                  (click)="stop()"
                >
                  <nabs-action-icon action="pause" />
                  {{ clock(work.minutes()) }}
                </button>
              } @else if (records() && !step.external_days && !finished(step)) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  [disabled]="busy()"
                  [title]="t()('workingTimeNow')"
                  [attr.aria-label]="t()('workingTimeNow') + ': ' + step.title"
                  (click)="start(step)"
                >
                  <nabs-action-icon action="timer" />
                </button>
              }
              @if (step.done) {
                @if (mayReport()) {
                  <button
                    hlmBtn
                    type="button"
                    variant="ghost"
                    size="sm"
                    [disabled]="busy()"
                    [attr.aria-label]="named('workStepTakeBack', step)"
                    (click)="report(step, { done: false })"
                  >
                    <nabs-action-icon action="undo" />
                    {{ t()('workStepDone') }}
                  </button>
                } @else {
                  <nabs-status-label tone="success">{{
                    t()('workStepDone')
                  }}</nabs-status-label>
                }
              } @else if (finished(step)) {
                <nabs-status-label tone="success">{{
                  t()('workStepDone')
                }}</nabs-status-label>
              } @else if (mayReport()) {
                @if (step.begun; as begun) {
                  <hlm-popover align="end" sideOffset="6">
                    <button
                      hlmBtn
                      hlmPopoverTrigger
                      type="button"
                      variant="secondary"
                      size="sm"
                      class="tabular-nums"
                      [disabled]="busy()"
                      [attr.aria-label]="since(step) + ' · ' + step.title"
                      (click)="day.reset(begun.day)"
                    >
                      <nabs-action-icon [action]="startIcon(step)" />
                      {{ since(step) }}
                    </button>
                    <form
                      hlmPopoverContent
                      class="w-[min(20rem,calc(100vw-1rem))] gap-3"
                      *hlmPopoverPortal="let ctx"
                      (submit)="
                        $event.preventDefault(); correct(step, ctx.close)
                      "
                    >
                      <div class="grid gap-1.5">
                        <label hlmLabel for="work-step-begun-day">{{
                          t()(
                            step.external_days
                              ? 'workStepSentOn'
                              : 'workStepBegunOn'
                          )
                        }}</label>
                        <nabs-date-field
                          inputId="work-step-begun-day"
                          [max]="today"
                          [formControl]="day"
                        />
                      </div>
                      <nabs-feedback
                        tone="error"
                        [message]="
                          wrongDay() ? t()('workStepBegunInvalid') : ''
                        "
                      />
                      <div class="flex flex-wrap justify-end gap-2">
                        <button
                          hlmBtn
                          type="button"
                          variant="outline"
                          size="sm"
                          (click)="ctx.close(); report(step, { begun: false })"
                        >
                          <nabs-action-icon action="undo" />
                          {{ t()('workStepBegunUndo') }}
                        </button>
                        <button hlmBtn type="submit" size="sm">
                          <nabs-action-icon action="save" />
                          {{ t()('workStepBegunSave') }}
                        </button>
                      </div>
                    </form>
                  </hlm-popover>
                } @else {
                  <button
                    hlmBtn
                    type="button"
                    variant="outline"
                    size="sm"
                    [disabled]="busy()"
                    [attr.aria-label]="
                      named(
                        step.external_days
                          ? 'workStepSendOf'
                          : 'workStepBeginOf',
                        step
                      )
                    "
                    (click)="report(step, { begun: true })"
                  >
                    <nabs-action-icon [action]="startIcon(step)" />
                    {{
                      t()(step.external_days ? 'workStepSend' : 'workStepBegin')
                    }}
                  </button>
                }
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  [disabled]="busy()"
                  [attr.aria-label]="named('workStepReportOf', step)"
                  (click)="report(step, { done: true })"
                >
                  <nabs-action-icon action="choose" />
                  {{ t()('workStepReport') }}
                </button>
              } @else if (step.begun) {
                <nabs-status-label>{{ since(step) }}</nabs-status-label>
              }
            </span>
            @if (step.impossible) {
              <nabs-feedback
                class="w-full"
                tone="error"
                [message]="t()('workStepImpossible')"
              />
            }
          </li>
        }
      </ol>
    } @else {
      <p class="m-0 text-muted-foreground">{{ t()('workStepsNone') }}</p>
    }
    @if (rest(); as text) {
      <p class="m-0 text-sm text-muted-foreground tabular-nums">{{ text }}</p>
    }
    <nabs-feedback tone="error" [message]="problem() ? t()(problem()!) : ''" />
    @if (mayWrite()) {
      <button
        hlmBtn
        type="button"
        variant="outline"
        class="justify-self-start"
        aria-haspopup="dialog"
        (click)="dialog().open(job(), groups())"
      >
        <nabs-action-icon [action]="job().steps.length ? 'edit' : 'create'" />
        {{ t()(job().steps.length ? 'workStepsEdit' : 'workStepsAdd') }}
      </button>
      <nabs-work-steps-dialog (saved)="problem.set($event); changed.emit()" />
    }
  `,
})
export class WorkSteps {
  readonly job = input.required<Job>();
  readonly groups = input.required<Workload['groups']>();
  /** Something was saved: the dates have to be read again. */
  readonly changed = output();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  protected readonly dialog = viewChild.required(WorkStepsDialog);
  protected readonly busy = signal(false);
  protected readonly problem = signal<Message | null>(null);
  protected readonly mayWrite = computed(
    () =>
      this.job().kind === 'order' &&
      !!this.api.grant()?.permissions.includes(workloadGrants.write),
  );
  protected readonly mayReport = computed(
    () =>
      this.job().kind === 'order' &&
      mayReportWork(this.api.grant()?.permissions),
  );
  /** The day a step began, while a person corrects it. */
  protected readonly day = new FormControl('', { nonNullable: true });
  protected readonly wrongDay = signal(false);
  protected readonly today = isoDay(new Date());
  private readonly closed = new AbortController();
  protected readonly work = inject(WorkingTime);
  protected readonly clock = clock;
  /** Hours are recorded for orders only, by whoever records their time. */
  protected readonly records = computed(
    () => this.job().kind === 'order' && this.work.available(),
  );
  private readonly hours = workedOn(() =>
    this.records() ? this.job().id : null,
  );
  /** Hours on the order that belong to none of these steps. */
  protected readonly rest = computed(() => {
    const read = this.hours();
    const own = new Set(this.job().steps.map(({ id }) => id));
    const minutes = (read?.steps ?? [])
      .filter(({ id }) => own.has(id))
      .reduce((left, step) => left - step.minutes, read?.minutes ?? 0);
    return own.size && minutes
      ? this.t()('workStepHoursElse').replace('{time}', clock(minutes))
      : '';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.closed.abort());
    this.day.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.wrongDay.set(false));
  }

  protected booked(step: PlannedStep) {
    return bookedText(step, this.hours(), this.t(), this.format());
  }

  protected here({ id }: PlannedStep) {
    const subject = this.work.running()?.subject;
    return subject?.id === this.job().id && subject.step?.id === id;
  }

  /** Whoever works on a step has begun it. */
  protected async start(step: PlannedStep) {
    const { id } = this.job();
    if (
      (await this.clocked(
        this.work.start({ kind: 'sales_order', id, number: null, step }),
      )) &&
      this.mayReport() &&
      !step.begun
    )
      await this.report(step, { begun: true });
  }

  protected stop() {
    return this.clocked(this.work.stop());
  }

  private async clocked(write: Promise<Message | null>) {
    this.busy.set(true);
    this.problem.set(null);
    const problem = await write;
    if (this.closed.signal.aborted) return false;
    this.busy.set(false);
    this.problem.set(problem);
    return !problem;
  }

  protected readonly startIcon = ({ external_days }: PlannedStep) =>
    external_days ? 'dispatch' : 'play';

  protected since({ begun, external_days }: PlannedStep) {
    return this.t()(external_days ? 'workStepSent' : 'workStepBegun').replace(
      '{date}',
      this.format().date(begun?.day ?? ''),
    );
  }

  /** "90 min. to set up · 100 × 6 min." */
  protected perPiece(step: PlannedStep) {
    if (!step.piece_minutes) return '';
    const { plain } = this.format();
    const own = this.job().assembly_orders?.find(
      ({ id }) => id === step.assembly_order_id,
    );
    const pieces = this.t()('workStepPieceShort')
      .replace('{count}', String(own?.quantity ?? this.job().pieces ?? 0))
      .replace('{minutes}', plain(step.piece_minutes));
    return Number(step.setup_minutes ?? 0)
      ? `${this.t()('workStepSetupShort').replace('{setup}', plain(step.setup_minutes ?? ''))} · ${pieces}`
      : pieces;
  }

  protected correct(step: PlannedStep, close: () => void) {
    const day = this.day.value;
    if (!day || this.day.invalid || day > this.today)
      return this.wrongDay.set(true);
    close();
    if (day !== step.begun?.day) void this.report(step, { begun: true, day });
  }

  protected named(message: Message, step: PlannedStep) {
    return this.t()(message).replace('{step}', () => step.title);
  }

  protected readonly finished = stepDone;
  protected readonly assemblies = (step: PlannedStep) =>
    stepAssemblies(this.job(), step);

  protected progress({ finished, total }: { finished: number; total: number }) {
    return this.t()('workStepBuilt')
      .replace('{done}', String(finished))
      .replace('{total}', String(total));
  }

  protected where(step: PlannedStep) {
    if (step.external_days) return this.t()('workStepOutside');
    const group = this.groups().find(({ id }) => id === step.group_id);
    if (!group) return this.t()('workStepOpen');
    return group.name === step.title ? '' : group.name;
  }

  protected amount(step: PlannedStep) {
    if (step.external_days)
      return this.t()('workStepOutsideDays').replace(
        '{count}',
        String(step.external_days),
      );
    const hours = stepHours(step);
    return hours ? this.format().quantity(hours, 'H') : '';
  }

  protected when(step: PlannedStep) {
    const { done, from, to } = step;
    const { date } = this.format();
    if (done)
      return this.t()(done.by_name ? 'workStepDoneBy' : 'workStepDoneAt')
        .replace('{date}', date(done.at.slice(0, 10)))
        .replace('{name}', () => done.by_name ?? '');
    if (!from) return '';
    return to && to !== from ? `${date(from)} – ${date(to)}` : date(from);
  }

  protected async report(step: PlannedStep, report: StepReport) {
    this.busy.set(true);
    this.problem.set(null);
    const written = await reportStep(this.job().id, step.id, report, {
      headers: this.api.requestHeaders(),
      signal: this.closed.signal,
    });
    if (this.closed.signal.aborted) return;
    this.busy.set(false);
    if (written.kind === 'ok') return this.changed.emit();
    this.problem.set(workProblem(written.kind));
    if (written.kind === 'conflict') this.changed.emit();
  }
}

/** The hours recorded for a step beside those planned for it. */
function bookedText(
  step: PlannedStep,
  read: WorkOnRecord | null,
  t: (message: Message) => string,
  format: ReturnType<Values['format']>,
) {
  const minutes = read?.steps.find(({ id }) => id === step.id)?.minutes;
  if (!minutes) return null;
  const planned = Number(step.total_hours ?? step.hours ?? 0);
  const time = clock(minutes);
  return planned
    ? {
        text: t('workStepBooked')
          .replace('{time}', time)
          .replace('{planned}', format.quantity(String(planned), 'H')),
        over: minutes > planned * 60,
      }
    : { text: t('workingTimeBooked').replace('{time}', time), over: false };
}

/** The hours recorded for an order, read again with every change. */
function workedOn(order: () => string | null) {
  const api = inject(ArticleApi);
  const work = inject(WorkingTime);
  const hours = signal<WorkOnRecord | null>(null);
  const id = computed(order);
  effect((onCleanup) => {
    work.changed();
    const own = id();
    if (!own) return hours.set(null);
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    void readWorkOnRecord('sales_order', own, {
      headers: api.requestHeaders(),
      signal: controller.signal,
    }).then((read) => {
      if (!controller.signal.aborted)
        hours.set(read.kind === 'ok' ? read.value : null);
    });
  });
  return hours;
}

/** The work steps on the order's own page. */
@Component({
  selector: 'nabs-order-work-steps',
  imports: [ActionIcon, Feedback, HlmButton, StatusLabel, WorkSteps],
  template: `
    @let read = loaded();
    @if (read === 'busy') {
      <div
        class="h-24 animate-pulse rounded-lg bg-muted"
        aria-busy="true"
      ></div>
    } @else if (read === 'failed') {
      <nabs-feedback tone="error" [message]="t()('workloadFailed')" />
      <button
        hlmBtn
        type="button"
        variant="outline"
        (click)="attempt.set(attempt() + 1)"
      >
        <nabs-action-icon action="retry" />
        {{ t()('workloadRetry') }}
      </button>
    } @else if (job(); as own) {
      <nabs-work-steps
        [job]="own"
        [groups]="read.groups"
        (changed)="attempt.set(attempt() + 1); changed.emit()"
      />
    } @else {
      <nabs-feedback [message]="t()('workStepsClosed')" />
      @if (past().length) {
        <ul class="m-0 mt-3 grid list-none gap-2 p-0">
          @for (own of past(); track own.id) {
            <li class="flex flex-wrap items-center gap-x-4">
              <span class="font-semibold">{{ own.title }}</span>
              @if (own.over) {
                <nabs-status-label tone="warning">{{
                  own.text
                }}</nabs-status-label>
              } @else {
                <span class="tabular-nums">{{ own.text }}</span>
              }
            </li>
          }
        </ul>
      }
    }
  `,
})
export class OrderWorkSteps {
  readonly orderId = input.required<string>();
  readonly changed = output();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly attempt = signal(0);
  protected readonly loaded = signal<'busy' | 'failed' | Workload>('busy');
  protected readonly job = computed(() => {
    const read = this.loaded();
    return typeof read === 'object'
      ? read.jobs.find(({ id }) => id === this.orderId())
      : undefined;
  });
  private readonly format = inject(Values).format;
  private readonly work = inject(WorkingTime);
  /** Nothing is left to do: what remains is how long it took. */
  private readonly closedOrder = computed(() =>
    typeof this.loaded() === 'object' && !this.job() && this.work.available()
      ? this.orderId()
      : null,
  );
  private readonly hours = workedOn(this.closedOrder);
  private readonly planned = signal<readonly PlannedStep[]>([]);
  protected readonly past = computed(() =>
    (this.hours()?.steps ?? []).flatMap(({ id, title }) => {
      const step = this.planned().find((own) => own.id === id) ?? { id, title };
      const own = bookedText(step, this.hours(), this.t(), this.format());
      return own ? [{ id, title, ...own }] : [];
    }),
  );

  constructor() {
    effect((onCleanup) => {
      const id = this.closedOrder();
      this.planned.set([]);
      if (!id) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readOrderSteps(id, {
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((read) => {
        if (!controller.signal.aborted && read.kind === 'ok')
          this.planned.set(read.value);
      });
    });
    effect((onCleanup) => {
      this.orderId();
      this.attempt();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readWorkload({
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((read) => {
        if (!controller.signal.aborted)
          this.loaded.set(read.kind === 'ok' ? read.value : 'failed');
      });
    });
  }
}
