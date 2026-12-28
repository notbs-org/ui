import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { DateField } from './date-field';
import { NgTemplateOutlet } from '@angular/common';
import { RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideCalendar, LucideChevronRight } from '@lucide/angular';
import { HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCard } from '@spartan-ng/helm/card';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmItemImports } from '@spartan-ng/helm/item';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { RecordIcon, recordKind } from './record-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import type { OwnerRead } from './owner-client';
import { Preferences } from './preferences';
import { deliveryDateGrants } from './delivery-date-api';
import { mailRecordLabel } from './mail-work-links';
import { evidenceLink } from './order-risk';
import { recordScopeQuery } from './record-links';
import { salesOrdersRoute } from './sales-api';
import { salesOrderChangeGrant } from './sales-order-command-api';
import { recordTitle } from './record-texts';
import { Feedback } from './ui';
import { Values } from './values';
import {
  readTasks,
  releaseTask,
  saveAbsence,
  takeOverTask,
  taskIcon,
  taskLink,
  taskRecord,
  taskSources,
  type Absence,
  type TaskList,
  type TaskSource,
  type WorkTask,
} from './workspace-tasks-api';

const today = () => new Date().toISOString().slice(0, 10);

export const personInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** How old the task list may be when the start page shows it again. */
const STALE_MS = 10_000;

/** One read of the caller's tasks per scope, shared by the start page, the
 * account menu and the Today counts. Registry's workspace serves it, so it
 * follows the same runtime switch as the saved list preferences. */
@Injectable({ providedIn: 'root' })
export class WorkspaceTasksFeed {
  private readonly api = inject(ArticleApi);
  private readonly attempt = signal(0);
  private readonly scope = computed(() => {
    if (!this.api.freshCredential()) return null;
    const query = recordScopeQuery(this.api.grant());
    return query
      ? { query, key: JSON.stringify([this.api.scopedContext(), query]) }
      : null;
  });
  private readonly state = signal<{
    key: string | null;
    attempt: number;
    read: OwnerRead<TaskList> | null;
  }>({ key: null, attempt: -1, read: null });

  /** The last answer for this scope; kept while a refresh runs. */
  readonly read = computed(() => {
    const state = this.state();
    return state.key && state.key === this.scope()?.key ? state.read : null;
  });
  readonly list = computed(() => {
    const read = this.read();
    return read?.kind === 'ok' ? read.value : null;
  });
  readonly loading = computed(
    () =>
      !!this.scope() &&
      (this.state().attempt !== this.attempt() || !this.read()),
  );
  readonly shared = computed(() => this.list()?.shared ?? false);
  readonly me = computed(() => this.list()?.me ?? null);
  /** Sources this list covers completely: Today leaves their counts out. */
  readonly covered = computed((): ReadonlySet<TaskSource> => {
    const list = this.list();
    return new Set(
      list ? taskSources.filter((s) => !list.incomplete.includes(s)) : [],
    );
  });
  readonly scopeQuery = computed(() => this.scope()?.query ?? null);
  /** Counts every reload so "Heute" reads again with the list. */
  readonly reloads = this.attempt.asReadonly();
  /** Items "Heute" shows: the sections below leave them out, so each item
   * has one place on the start page. */
  readonly inToday = signal<ReadonlySet<string>>(new Set());
  readonly busy = signal<string | null>(null);
  readonly notice = signal<Message | null>(null);

  constructor() {
    effect((cleanup) => {
      const scope = this.scope();
      const attempt = this.attempt();
      if (!scope || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      const headers = untracked(() => this.api.requestHeaders());
      void readTasks({ headers, signal: controller.signal }).then((read) => {
        if (controller.signal.aborted) return;
        this.readAt = Date.now();
        this.state.set({ key: scope.key, attempt, read });
      });
    });
  }

  reload() {
    this.attempt.update((n) => n + 1);
  }

  private readAt = 0;
  /** Reads again when the last answer is older than a few seconds: work
   * done on other pages or in another tab shows when the person comes back,
   * without polling. */
  refreshIfStale() {
    if (this.read() && Date.now() - this.readAt > STALE_MS) this.reload();
  }

  call() {
    return {
      headers: this.api.requestHeaders(),
      signal: AbortSignal.timeout(15000),
    };
  }

  async takeOver(task: WorkTask) {
    await this.change(task, () => takeOverTask(task.id, this.call()));
  }

  async release(task: WorkTask) {
    await this.change(task, () => releaseTask(task.id, this.call()));
  }

  private async change(
    task: WorkTask,
    command: () => Promise<{ kind: string }>,
  ) {
    this.busy.set(task.id);
    this.notice.set(null);
    const result = await command();
    this.busy.set(null);
    if (result.kind !== 'ok')
      this.notice.set(
        result.kind === 'missing' || result.kind === 'conflict'
          ? 'tasksChanged'
          : 'tasksActionFailed',
      );
    // The owner decides the sections; read them again either way.
    this.reload();
  }
}

export type TaskMode = 'mine' | 'unowned' | 'others';

/** Take over an open item of the area, or give one back. */
@Component({
  selector: 'nabs-task-actions',
  imports: [HlmTooltip, ActionIcon, HlmButtonImports],
  template: `
    @let item = task();
    @if (mode() === 'unowned') {
      <button
        hlmBtn
        variant="outline"
        size="sm"
        type="button"
        [disabled]="feed.busy() === item.id"
        [attr.aria-label]="t()('tasksTakeOverFor').replace('{title}', title())"
        (click)="feed.takeOver(item)"
      >
        <nabs-action-icon action="takeOver" />
        {{ t()('tasksTakeOver') }}
      </button>
    } @else if (mode() === 'mine' && item.shared && item.takenOverBy) {
      <button
        hlmBtn
        variant="ghost"
        size="icon-sm"
        type="button"
        [disabled]="feed.busy() === item.id"
        [hlmTooltip]="t()('tasksRelease')"
        [attr.aria-label]="t()('tasksReleaseFor').replace('{title}', title())"
        (click)="feed.release(item)"
      >
        <nabs-action-icon action="undo" />
      </button>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class TaskActions {
  readonly task = input.required<WorkTask>();
  readonly mode = input.required<TaskMode>();
  protected readonly feed = inject(WorkspaceTasksFeed);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly title = computed(() =>
    recordTitle(this.preferences.locale(), this.task().title),
  );
}

/** A step with evidence is an exception: the records it rests on and the
 * next permitted actions, e.g. a late part that puts an order at risk. */
@Component({
  selector: 'nabs-task-exception',
  imports: [RecordIcon, ActionIcon, HlmButtonImports, RouterLink],
  template: `
    @if (exception(); as more) {
      <div
        class="flex flex-wrap items-center gap-x-3 gap-y-2 ps-12 pe-3 pb-3 text-sm"
        [attr.data-exception]="task().kind"
      >
        <span class="text-muted-foreground">
          {{ t()('orderRiskEvidence') }}:
          @for (ref of more.evidence; track ref.key) {
            @if (!$first) {
              ·
            }
            @if (ref.link; as target) {
              <a
                class="font-medium"
                [routerLink]="target.route"
                [queryParams]="target.queryParams"
                ><nabs-record-icon
                  class="me-1.5 align-[-0.15em]"
                  [kind]="target.route[0]"
                />{{ ref.label }}</a
              >
            } @else {
              <span>{{ ref.label }}</span>
            }
          }
        </span>
        <span class="flex flex-wrap gap-2">
          @if (more.propose; as target) {
            <a
              hlmBtn
              size="sm"
              class="no-underline"
              [routerLink]="target.route"
              [queryParams]="target.queryParams"
              fragment="sales-order-delivery-date"
            >
              <nabs-action-icon action="deliveryDate" />
              {{ t()('orderRiskPropose') }}
            </a>
          }
          @if (more.purchase; as target) {
            <a
              hlmBtn
              variant="outline"
              size="sm"
              class="no-underline"
              [routerLink]="target.route"
              [queryParams]="target.queryParams"
            >
              <nabs-action-icon action="open" />
              {{ t()('orderRiskOpenPurchase') }}
            </a>
          }
        </span>
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class TaskException {
  readonly task = input.required<WorkTask>();
  private readonly feed = inject(WorkspaceTasksFeed);
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly exception = computed(() => {
    const task = this.task();
    if (!task.refs.length) return null;
    const scope = this.feed.scopeQuery();
    const t = this.t();
    const permissions = this.api.grant()?.permissions ?? [];
    const purchase = task.refs.find(
      (ref) => ref.kind === 'order-purchase-order',
    );
    return {
      evidence: task.refs.map((ref) => ({
        key: `${ref.kind}:${ref.id}`,
        label: mailRecordLabel(t, {
          kind: ref.kind,
          number: ref.number ?? null,
        }),
        link: evidenceLink(ref, scope),
      })),
      propose:
        task.kind === 'sales-order-at-risk' &&
        scope &&
        permissions.includes(salesOrderChangeGrant) &&
        deliveryDateGrants.every((grant) => permissions.includes(grant))
          ? { route: [salesOrdersRoute, task.record.id], queryParams: scope }
          : null,
      purchase: purchase ? evidenceLink(purchase, scope) : null,
    };
  });
}

/** "Abwesend bis …" for oneself (account menu) or, by an administrator, for
 * a member (user administration). The day is optional. */
@Component({
  selector: 'nabs-absence-dialog',
  imports: [
    DateField,
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    ReactiveFormsModule,
  ],
  template: `
    <hlm-dialog #dialog (closed)="notice.set(null)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>
            {{
              person()
                ? t()('absenceTitleFor').replace('{name}', person()!.name)
                : t()('absenceTitle')
            }}
          </h2>
          <p hlmDialogDescription>
            {{
              person()
                ? t()('absenceHelpFor').replace('{name}', person()!.name)
                : t()('absenceHelp')
            }}
          </p>
        </hlm-dialog-header>
        <form
          id="absence-form"
          class="grid gap-1.5"
          (submit)="$event.preventDefault(); save(true, ctx)"
        >
          <label hlmLabel for="absence-until">{{ t()('absenceUntil') }}</label>
          <nabs-date-field
            inputId="absence-until"
            class="sm:max-w-48"
            aria-describedby="absence-until-hint"
            [min]="first"
            [formControl]="until"
          />
          <small id="absence-until-hint" class="text-muted-foreground">{{
            t()('absenceUntilHint')
          }}</small>
        </form>
        <nabs-feedback
          tone="error"
          [message]="notice() ? t()(notice()!) : ''"
        />
        <hlm-dialog-footer>
          <button hlmBtn variant="outline" type="button" (click)="ctx.close()">
            {{ t()('absenceCancel') }}
          </button>
          @if (current()?.absent) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="busy()"
              (click)="save(false, ctx)"
            >
              <nabs-action-icon action="undo" />
              {{ t()(person() ? 'absenceBackFor' : 'absenceBack') }}
            </button>
          }
          <button hlmBtn type="submit" form="absence-form" [disabled]="busy()">
            <nabs-action-icon action="absent" />
            {{ t()('absenceSet') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class AbsenceDialog {
  private readonly api = inject(ArticleApi);
  readonly t = inject(Preferences).t;
  private readonly dialog = viewChild<HlmDialog>('dialog');
  readonly saved = output<{ userId: string | null; absence: Absence }>();
  readonly person = signal<{ id: string; name: string } | null>(null);
  readonly current = signal<Absence | null>(null);
  readonly busy = signal(false);
  readonly notice = signal<Message | null>(null);
  readonly until = new FormControl('', { nonNullable: true });
  first = today();

  /** `person` null: oneself. */
  open(
    current: Absence | null,
    person: { id: string; name: string } | null = null,
  ) {
    this.first = today();
    this.person.set(person);
    this.current.set(current);
    this.until.setValue(current?.absent ? (current.until ?? '') : '');
    this.notice.set(null);
    this.dialog()?.open();
  }

  async save(absent: boolean, ctx: { close: () => void }) {
    if (absent && this.until.invalid) return;
    const until = this.until.value;
    if (absent && until && until < today()) {
      this.notice.set('absenceInvalid');
      return;
    }
    this.busy.set(true);
    this.notice.set(null);
    const person = this.person();
    const result = await saveAbsence(
      absent ? { absent, until: until || null } : { absent },
      {
        headers: this.api.requestHeaders(),
        signal: AbortSignal.timeout(15000),
      },
      person?.id,
    );
    this.busy.set(false);
    if (result.kind !== 'ok') {
      this.notice.set(
        result.kind === 'invalid' ? 'absenceInvalid' : 'absenceFailed',
      );
      return;
    }
    this.saved.emit({ userId: person?.id ?? null, absence: result.value });
    ctx.close();
  }
}

/** The absence dialog behind the account menu entry; the entry shows only
 * where someone else works the same area or you are marked absent. */
@Component({
  selector: 'nabs-absence-entry',
  imports: [AbsenceDialog],
  template: `<nabs-absence-dialog #dialog (saved)="feed.reload()" />`,
})
export class AbsenceEntry {
  protected readonly feed = inject(WorkspaceTasksFeed);
  private readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  private readonly dialog = viewChild.required(AbsenceDialog);
  readonly available = computed(() => {
    const me = this.feed.me();
    return !!me && (this.feed.shared() || me.absent);
  });

  label(): string {
    const me = this.feed.me();
    if (!me?.absent) return this.t()('absenceMenu');
    return me.until
      ? this.t()('absenceMenuUntil').replace(
          '{date}',
          this.format().date(me.until),
        )
      : this.t()('absenceMenuOpen');
  }

  open() {
    const me = this.feed.me();
    if (me) this.dialog().open(me);
  }
}

/** "Meine Aufgaben" on the start page. With one person in an area there is
 * nothing to take over: everything is simply mine. */
@Component({
  selector: 'nabs-workspace-tasks',
  imports: [
    ActionIcon,
    Feedback,
    HlmAvatarImports,
    HlmBadge,
    HlmButtonImports,
    HlmCard,
    HlmCollapsibleImports,
    HlmItemImports,
    LucideCalendar,
    LucideChevronRight,
    NgTemplateOutlet,
    RecordIcon,
    RouterLink,
    TaskActions,
    TaskException,
  ],
  template: `
    @if (feed.scopeQuery()) {
      @let list = feed.list();
      @let rest = sections();
      <section aria-labelledby="tasks-mine-title" class="grid gap-2">
        <h2
          id="tasks-mine-title"
          class="flex items-center gap-2 text-lg font-semibold"
        >
          {{ t()('tasksMine') }}
          @if (rest?.mine?.length) {
            <span hlmBadge variant="secondary">{{ rest!.mine.length }}</span>
          }
        </h2>
        @if (list) {
          @if (list.me.absent) {
            <nabs-feedback [message]="absentText(list.me)" />
          }
          @if (rest!.mine.length) {
            <ng-container
              *ngTemplateOutlet="
                rows;
                context: { $implicit: rest!.mine, mode: 'mine' }
              "
            />
          } @else {
            <p class="m-0 text-sm text-muted-foreground">
              {{ t()(list.mine.length ? 'tasksInToday' : 'tasksNothing') }}
            </p>
          }
        } @else if (feed.loading()) {
          <nabs-feedback [message]="t()('busy')" />
        } @else if (feed.read()?.kind === 'unavailable') {
          <nabs-feedback tone="error" [message]="t()('tasksFailed')" />
          <button
            hlmBtn
            variant="outline"
            size="sm"
            type="button"
            class="justify-self-start"
            (click)="feed.reload()"
          >
            <nabs-action-icon action="retry" />{{ t()('tasksRetry') }}
          </button>
        }
      </section>
      @if (list?.shared) {
        <section aria-labelledby="tasks-unowned-title" class="grid gap-2">
          <h2
            id="tasks-unowned-title"
            class="flex items-center gap-2 text-lg font-semibold"
          >
            {{ t()('tasksUnowned') }}
            @if (rest!.unowned.length) {
              <span hlmBadge variant="secondary">{{
                rest!.unowned.length
              }}</span>
            }
          </h2>
          @if (rest!.unowned.length) {
            <ng-container
              *ngTemplateOutlet="
                rows;
                context: { $implicit: rest!.unowned, mode: 'unowned' }
              "
            />
          } @else {
            <p class="m-0 text-sm text-muted-foreground">
              {{
                t()(
                  list!.unowned.length ? 'tasksInToday' : 'tasksUnownedNothing'
                )
              }}
            </p>
          }
          @if (rest!.others.length) {
            <div hlmCollapsible class="grid gap-2">
              <button
                hlmCollapsibleTrigger
                class="group/others flex w-fit cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent p-0 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <svg
                  lucideChevronRight
                  aria-hidden="true"
                  class="size-4 transition-transform group-aria-expanded/others:rotate-90 motion-reduce:transition-none"
                ></svg>
                {{ t()('tasksOthers') }}
                <span hlmBadge variant="outline">{{
                  rest!.others.length
                }}</span>
              </button>
              <hlm-collapsible-content>
                <ng-container
                  *ngTemplateOutlet="
                    rows;
                    context: { $implicit: rest!.others, mode: 'others' }
                  "
                />
              </hlm-collapsible-content>
            </div>
          }
        </section>
      }
      @if (list && incomplete(); as sources) {
        <p class="m-0 text-sm text-muted-foreground">
          {{ t()('tasksIncomplete').replace('{sources}', sources) }}
        </p>
      }
      @let notice = feed.notice();
      <nabs-feedback
        [tone]="notice === 'tasksActionFailed' ? 'error' : 'neutral'"
        [message]="notice ? t()(notice) : ''"
      />
    }

    <ng-template #rows let-tasks let-mode="mode">
      <ul hlmCard hlmItemGroup class="gap-0 overflow-hidden border p-0 ring-0">
        @for (task of visible(tasks, mode); track task.id) {
          <li class="flex flex-col">
            @if (!$first) {
              <hlm-item-separator />
            }
            <div class="flex items-center gap-1 pe-2">
              @if (link(task); as target) {
                <a
                  hlmItem
                  size="sm"
                  class="min-w-0 flex-1 flex-nowrap rounded-none px-3 py-2 text-foreground no-underline"
                  [routerLink]="target.route"
                  [queryParams]="target.queryParams"
                >
                  <ng-container
                    *ngTemplateOutlet="
                      row;
                      context: { $implicit: task, mode: mode }
                    "
                  />
                </a>
              } @else {
                <div
                  hlmItem
                  size="sm"
                  class="min-w-0 flex-1 flex-nowrap rounded-none px-3 py-2"
                >
                  <ng-container
                    *ngTemplateOutlet="
                      row;
                      context: { $implicit: task, mode: mode }
                    "
                  />
                </div>
              }
              <nabs-task-actions [task]="asTask(task)" [mode]="mode" />
            </div>
            <nabs-task-exception [task]="asTask(task)" />
          </li>
        }
      </ul>
      @if (asTasks(tasks).length > limit && !all().has(mode)) {
        <button
          hlmBtn
          variant="link"
          size="sm"
          type="button"
          class="justify-self-start px-0"
          (click)="showAll(mode)"
        >
          {{
            t()('tasksShowAll').replace('{count}', '' + asTasks(tasks).length)
          }}
        </button>
      }
    </ng-template>

    <ng-template #row let-task let-mode="mode">
      <!-- The record's type; the title says what is wrong with it. -->
      <span hlmItemMedia>
        @if (recordKind(asTask(task).record.kind)) {
          <nabs-record-icon
            [class]="tones[asTask(task).severity]"
            [kind]="asTask(task).record.kind"
          />
        } @else {
          <nabs-action-icon
            [class]="tones[asTask(task).severity]"
            [action]="icon(asTask(task).kind)"
          />
        }
      </span>
      <div hlmItemContent class="min-w-0 gap-0.5">
        <span hlmItemTitle class="block font-medium [overflow-wrap:anywhere]">
          @if (severityLabel(asTask(task)); as label) {
            <span class="sr-only">{{ t()(label) }}:</span>
          }
          <bdi>{{ title(asTask(task)) }}</bdi>
        </span>
        <span
          class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground"
        >
          @if (asTask(task).detail; as detail) {
            <bdi class="min-w-0 [overflow-wrap:anywhere]">{{
              text(detail)
            }}</bdi>
          }
          @if (asTask(task).due; as due) {
            <span
              class="inline-flex items-center gap-1 whitespace-nowrap"
              [class.text-destructive]="due < day"
            >
              <svg lucideCalendar class="size-3.5" aria-hidden="true"></svg>
              <span class="sr-only">{{ t()('tasksDue') }}:</span>
              <time [attr.datetime]="due">{{ format().date(due) }}</time>
              @if (due < day) {
                <span>({{ t()('tasksOverdue') }})</span>
              }
            </span>
          }
          @if (mode === 'others' && asTask(task).takenOverBy; as person) {
            <span class="inline-flex items-center gap-1.5">
              @if (person.name) {
                <span hlmAvatar size="sm" aria-hidden="true">
                  <span
                    hlmAvatarFallback
                    class="bg-primary/10 text-[0.65rem] font-semibold text-primary"
                    >{{ initials(person.name) }}</span
                  >
                </span>
                {{ t()('tasksTakenOverBy').replace('{name}', person.name) }}
              } @else {
                {{ t()('tasksTakenOver') }}
              }
            </span>
          }
        </span>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: contents;
      --action-icon-size: 1.15rem;
    }
  `,
})
export class WorkspaceTasks {
  protected readonly feed = inject(WorkspaceTasksFeed);
  // Coming back to the start page or to the browser tab shows the current
  // tasks, not the ones read before the person changed something.
  private readonly fresh = (() => {
    this.feed.refreshIfStale();
    const refresh = () => {
      if (document.visibilityState === 'visible') this.feed.refreshIfStale();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    });
  })();
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly day = today();
  protected readonly icon = taskIcon;
  protected readonly recordKind = recordKind;
  protected readonly initials = personInitials;
  protected readonly tones = {
    problem: 'text-destructive',
    warning: 'text-warning',
    info: 'text-primary',
  } as const;
  protected severityLabel(task: WorkTask): Message | null {
    return task.severity === 'info' ? null : `tasksSeverity_${task.severity}`;
  }

  /** The sections without what "Heute" already shows. */
  protected readonly sections = computed(() => {
    const list = this.feed.list();
    if (!list) return null;
    const shown = this.feed.inToday();
    const rest = (tasks: readonly WorkTask[]) =>
      tasks.filter((task) => !shown.has(task.id));
    return {
      mine: rest(list.mine),
      unowned: rest(list.unowned),
      others: rest(list.others),
    };
  });

  protected readonly incomplete = computed(() => {
    const sources = this.feed.list()?.incomplete ?? [];
    return sources
      .map((source) => {
        const key = `tasksSource_${source}` as Message;
        const word = this.t()(key);
        return word === key ? source : word;
      })
      .join(', ');
  });

  /** Long lists show the most pressing first; the rest on request. */
  protected readonly limit = 8;
  protected readonly all = signal(new Set<string>());

  protected visible(tasks: unknown, mode: string) {
    const list = this.asTasks(tasks);
    return this.all().has(mode) ? list : list.slice(0, this.limit);
  }

  protected showAll(mode: string) {
    this.all.update((current) => new Set(current).add(mode));
  }

  // Template contexts are untyped; the rows only ever hold tasks.
  protected asTasks(value: unknown) {
    return value as readonly WorkTask[];
  }
  protected asTask(value: unknown) {
    return value as WorkTask;
  }

  protected title(task: WorkTask) {
    return recordTitle(this.preferences.locale(), task.title);
  }

  protected text(detail: NonNullable<WorkTask['detail']>) {
    return recordTitle(this.preferences.locale(), detail);
  }

  protected link(task: WorkTask) {
    return taskLink(taskRecord(task), this.feed.scopeQuery());
  }

  protected absentText(me: Absence) {
    return me.until
      ? this.t()('tasksAbsent').replace('{date}', this.format().date(me.until))
      : this.t()('tasksAbsentOpen');
  }
}
