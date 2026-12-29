import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  type Type,
} from '@angular/core';
import { ActivatedRoute, RouterLink, type Params } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { ProcessMarker } from './process-marker';
import { Values } from './values';
import type { ActionName } from './action-icon';
import { RecordLayout } from './record-layout';
import { StepActions } from './step-actions';

// Owner-backed state of one step for this record, as on the process bar.
// `open` means the owner reports it as not done yet; `at_risk` that something
// in it needs a look; absent means unknown.
export type TaskState =
  'done' | 'open' | 'optional' | 'at_risk' | 'blocked' | 'unavailable';

// A command the page runs when the step is the current one.
export interface StepAction {
  readonly id: string;
  readonly label: string;
  readonly symbol: ActionName;
  // The step's main command is filled; alternatives are outlined.
  readonly primary?: boolean;
  readonly disabled?: boolean;
}

export interface WorkTask {
  readonly id: string;
  readonly label: string;
  // The step's icon; matching steps use the process bar's icon.
  readonly icon: Type<unknown>;
  // A fragment on the current page or a route; absent when unavailable.
  readonly fragment?: string;
  readonly route?: readonly string[];
  readonly queryParams?: Params;
  readonly state?: TaskState;
  // Offered only at the current step; the page handles `(act)`.
  readonly actions?: readonly StepAction[];
  // Who recorded a done step and when (an owner instant, shown local), and
  // its outcome where the step has more than one, e.g. "Accepted".
  readonly done?: {
    readonly at: string;
    readonly by?: string;
    readonly outcome?: string;
  } | null;
  // The business phase the step belongs to, named as on the process bar
  // (e.g. "Quotation"). A finished phase of several steps folds into one
  // line; steps without a phase never fold.
  readonly phase?: string;
  // When the phase begins with a different stage, use its own symbol folded.
  readonly phaseIcon?: Type<unknown>;
}

// One row of the list: a step, or a finished phase folded into one line.
type Row =
  | { readonly kind: 'task'; readonly id: string; readonly task: WorkTask }
  | {
      readonly kind: 'phase';
      readonly id: string;
      readonly label: string;
      readonly tasks: readonly WorkTask[];
    };

const stateText: Record<TaskState, Message> = {
  done: 'taskComplete',
  open: 'taskOpen',
  optional: 'taskOptional',
  at_risk: 'taskAttention',
  blocked: 'taskBlocked',
  unavailable: 'taskUnavailable',
};

/**
 * Vertical bar = the detail process within one page: the work steps of this
 * record (e.g. create, issue, customer decision, order draft) with icons,
 * state and the current step's commands. The horizontal nabs-process-strip is
 * the coarse business flow around the record. Both are generic: pages pass
 * steps and the current position. Pages with one work step show no bar.
 * Content projected into the navigator is the current step's open panel
 * (e.g. a confirmation form). On a phone it collapses to "Step 2 of 4: …".
 */
@Component({
  selector: 'nabs-task-navigator',
  imports: [
    ProcessMarker,
    StepActions,
    HlmButtonImports,
    NgTemplateOutlet,
    RouterLink,
  ],
  template: `
    @if (tasks().length > 1) {
      <nav [attr.aria-label]="label()">
        <button
          hlmBtn
          variant="ghost"
          size="sm"
          type="button"
          class="text-start font-semibold aria-expanded:bg-transparent"
          [class]="
            beside()
              ? '-ms-2 justify-start'
              : 'min-h-11 w-full justify-between border border-border bg-card text-[1rem]'
          "
          [attr.aria-expanded]="open()"
          [attr.aria-controls]="id() + '-list'"
          (click)="open.set(!open())"
        >
          <span [id]="id() + '-heading'">{{
            open() ? label() : summary()
          }}</span>
          <span class="sr-only">{{ open() ? '' : ' · ' + label() }}</span>
        </button>
        @if (!open() && currentTask(); as task) {
          <ng-container
            *ngTemplateOutlet="work; context: { $implicit: task }"
          />
        }
        <ol
          role="list"
          class="m-0 mt-1 grid list-none gap-2 p-0"
          [id]="id() + '-list'"
          [hidden]="!open()"
        >
          @for (row of rows(); track row.id) {
            <li [class]="rowClass">
              @if (row.kind === 'task') {
                <ng-container
                  *ngTemplateOutlet="step; context: { $implicit: row.task }"
                />
              } @else {
                @let shown = unfolded().has(row.id);
                <nabs-process-marker
                  [icon]="row.tasks[0].phaseIcon ?? row.tasks[0].icon"
                  state="done"
                />
                <div
                  class="flex min-h-7 min-w-0 flex-col justify-center text-sm"
                >
                  @let detail = phaseSummary(row.tasks);
                  <!-- Two lines in any column width: the phase, then its
                       muted summary cut with an ellipsis (full in the title). -->
                  <button
                    hlmBtn
                    variant="ghost"
                    size="sm"
                    type="button"
                    class="-ms-2 h-auto min-h-7 max-w-full min-w-0 flex-col items-start justify-center gap-0 px-2 py-0.5 text-start font-normal"
                    [attr.aria-expanded]="shown"
                    [attr.aria-controls]="id() + '-' + row.id"
                    [title]="row.label + ' · ' + detail"
                    (click)="unfold(row.id)"
                  >
                    <span class="max-w-full truncate font-semibold"
                      >{{ row.label
                      }}<span class="sr-only">
                        · {{ states().done }}</span
                      ></span
                    ><span class="sr-only"> · </span
                    ><span
                      class="block max-w-full truncate text-xs text-muted-foreground"
                      >{{ detail }}</span
                    >
                  </button>
                  <ol
                    role="list"
                    class="m-0 mt-2 grid list-none gap-2 p-0"
                    [id]="id() + '-' + row.id"
                    [hidden]="!shown"
                  >
                    @for (task of row.tasks; track task.id) {
                      <li [class]="rowClass">
                        <ng-container
                          *ngTemplateOutlet="step; context: { $implicit: task }"
                        />
                      </li>
                    }
                  </ol>
                </div>
              }
            </li>
          }
        </ol>
      </nav>
    }
    <ng-template #step let-task>
      @let here = task.id === current();
      @let state = stateOf(task);
      <nabs-process-marker [icon]="task.icon" [state]="state" [here]="here" />
      <div class="flex min-h-[1.6rem] min-w-0 flex-col justify-center text-sm">
        <span [class.font-semibold]="here">
          @if (state !== 'unavailable' && (task.route || task.fragment)) {
            <a
              [class.text-primary]="here"
              [routerLink]="task.route ?? []"
              [queryParams]="task.route ? task.queryParams : undefined"
              [queryParamsHandling]="task.route ? null : 'preserve'"
              [fragment]="task.fragment"
              [attr.aria-current]="here ? 'step' : null"
              (click)="reveal(task)"
              >{{ task.label }}</a
            >
          } @else {
            <span
              [class.text-muted-foreground]="state === 'unavailable'"
              [attr.aria-current]="here ? 'step' : null"
              >{{ task.label }}</span
            >
          }
          @if (state) {
            <span
              [class]="
                state === 'optional'
                  ? 'ms-1 text-xs font-normal text-muted-foreground'
                  : 'sr-only'
              "
            >
              {{ states()[state] }}</span
            >
          }
        </span>
        @if (state === 'done' && task.done; as done) {
          <span class="text-xs text-muted-foreground">
            <time [attr.datetime]="done.at">{{
              format().instant(done.at)
            }}</time>
            @if (done.outcome) {
              · {{ done.outcome }}
            }
            @if (done.by) {
              · {{ done.by }}
            }
          </span>
        }
        @if (here && open()) {
          <ng-container
            *ngTemplateOutlet="work; context: { $implicit: task }"
          />
        }
      </div>
    </ng-template>
    <ng-template #work let-task>
      @if (task.actions?.length) {
        <nabs-step-actions
          class="mt-2 block"
          [actions]="task.actions"
          (act)="act.emit($event)"
        />
      }
      <div
        class="mt-2 min-w-0 text-sm empty:hidden [&_[data-slot=button]]:text-start"
      >
        <ng-content />
      </div>
    </ng-template>
  `,
})
export class TaskNavigator {
  readonly id = input.required<string>();
  readonly label = input.required<string>();
  readonly tasks = input.required<readonly WorkTask[]>();
  readonly current = input<string>();
  readonly act = output<string>();
  private readonly layout = inject(RecordLayout, { optional: true });
  protected readonly beside = computed(() => this.layout?.beside() ?? true);
  // Above the work the list starts collapsed; the button reopens it.
  protected readonly open = linkedSignal(() => this.beside());
  // Finished phases the user unfolded.
  protected readonly unfolded = signal<ReadonlySet<string>>(new Set());
  protected readonly rowClass =
    'relative grid grid-cols-[1.6rem_minmax(0,1fr)] gap-x-3 [overflow-wrap:anywhere] not-last:after:absolute not-last:after:start-[0.8rem] not-last:after:top-[1.6rem] not-last:after:-bottom-2 not-last:after:border-s not-last:after:border-muted-foreground/40';
  // The current phase stays in full; each finished phase of several steps
  // folds into one entry (the phase name over a muted "3 steps · Accepted ·
  // by …") that unfolds on demand. A phase is a run of steps with the same name.
  protected readonly rows = computed<readonly Row[]>(() => {
    const runs: { phase: string | undefined; tasks: WorkTask[] }[] = [];
    for (const task of this.tasks()) {
      const run = runs.at(-1);
      if (run && task.phase && run.phase === task.phase) run.tasks.push(task);
      else runs.push({ phase: task.phase, tasks: [task] });
    }
    return runs.flatMap(({ phase, tasks }): Row[] =>
      phase &&
      tasks.length > 1 &&
      tasks.every((task) => task.state === 'done' && task.id !== this.current())
        ? [{ kind: 'phase', id: `phase-${tasks[0].id}`, label: phase, tasks }]
        : tasks.map((task) => ({ kind: 'task', id: task.id, task })),
    );
  });
  private readonly t = inject(Preferences).t;

  constructor() {
    // An address that names a step opens at its section.
    const fragment = inject(ActivatedRoute).snapshot.fragment;
    afterNextRender(() => {
      const named = this.tasks().find(
        (task) => !task.route && task.fragment === fragment,
      );
      if (named) this.reveal(named);
    });
  }

  protected readonly format = inject(Values).format;
  protected readonly currentTask = computed(() =>
    this.tasks().find((task) => task.id === this.current()),
  );
  // "Step 2 of 4: Issue", or the list's name where no step is current.
  protected readonly summary = computed(() => {
    // What nobody has to do is not a step to count.
    const tasks = this.tasks().filter(({ state }) => state !== 'optional');
    const at = tasks.findIndex((task) => task.id === this.current());
    return at < 0
      ? (this.currentTask()?.label ?? this.label())
      : this.t()('processStepOf')
          .replace('{step}', `${at + 1}`)
          .replace('{count}', `${tasks.length}`)
          .replace('{label}', tasks[at].label);
  });

  // Typed access for the step template, whose context is untyped.
  protected stateOf(task: WorkTask): TaskState | undefined {
    return task.state;
  }

  protected unfold(id: string) {
    this.unfolded.update((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // "3 steps · Accepted · by …": the count, then the last step's outcome
  // (else its name) and who did it.
  protected phaseSummary(tasks: readonly WorkTask[]) {
    const t = this.t();
    const last = tasks.at(-1);
    return [
      tasks.length === 1
        ? t('taskPhaseStep')
        : t('taskPhaseSteps').replace('{count}', `${tasks.length}`),
      last?.done?.outcome ?? last?.label,
      last?.done?.by,
    ]
      .filter((part) => part !== undefined)
      .join(' · ');
  }

  // The router does not scroll to fragments; move to the section and its
  // heading so keyboard users continue there.
  protected reveal(task: WorkTask) {
    if (task.route || !task.fragment) return;
    const fragment = task.fragment;
    setTimeout(() => {
      const target = document.getElementById(fragment);
      if (!target) return;
      target.scrollIntoView({ block: 'start' });
      if (target.tabIndex < 0 && !target.hasAttribute('tabindex'))
        target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    });
  }

  protected readonly states = computed(() => {
    const t = this.t();
    return Object.fromEntries(
      Object.entries(stateText).map(([key, message]) => [key, t(message)]),
    ) as Record<TaskState, string>;
  });
}
