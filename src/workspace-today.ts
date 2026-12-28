import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideCalendar } from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCard } from '@spartan-ng/helm/card';
import { HlmItemImports } from '@spartan-ng/helm/item';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { AssistantPanel } from './assistant-panel';
import type { Message } from './messages';
import type { OwnerRead } from './owner-client';
import { Preferences } from './preferences';
import { RecordIcon, recordKind } from './record-icon';
import { recordTitle } from './record-texts';
import { Feedback } from './ui';
import { Values } from './values';
import {
  readToday,
  todayStep,
  type Today,
  type TodayItem,
  type TodayView,
} from './workspace-today-api';
import { finishNote } from './partner-notes-api';
import {
  TaskActions,
  TaskException,
  WorkspaceTasksFeed,
  type TaskMode,
} from './workspace-tasks';
import type { WorkTask } from './workspace-tasks-api';
import { taskIcon } from './workspace-tasks-api';

const day = () => new Date().toISOString().slice(0, 10);

/** "Heute" on the start page: the work of one viewpoint (management,
 * sales, purchasing, warehouse, production), most important first, each
 * with the button that opens the place to act. */
@Component({
  selector: 'nabs-workspace-today',
  imports: [
    ActionIcon,
    Feedback,
    HlmBadge,
    HlmButtonImports,
    HlmCard,
    HlmItemImports,
    HlmToggleGroupImports,
    LucideCalendar,
    RecordIcon,
    RouterLink,
    TaskActions,
    TaskException,
  ],
  template: `
    @if (feed.scopeQuery()) {
      @let today = shown();
      <section aria-labelledby="today-view-title" class="grid gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="today-view-title"
            class="m-0 flex items-center gap-2 text-lg font-semibold"
          >
            {{ t()('todayTitle') }}
            @if (today?.items?.length) {
              <span hlmBadge variant="secondary">{{
                today!.items.length
              }}</span>
            }
          </h2>
          @if (today && today.views.length > 1) {
            <div
              hlmToggleGroup
              class="flex-wrap"
              type="single"
              variant="outline"
              size="sm"
              [spacing]="1"
              role="group"
              [attr.aria-label]="t()('todayViewLabel')"
              [value]="today.view"
              (valueChange)="choose($any($event))"
            >
              @for (option of today.views; track option) {
                <button
                  hlmToggleGroupItem
                  type="button"
                  class="data-[state=on]:bg-(--accent-soft) data-[state=on]:font-semibold data-[state=on]:text-(--accent)"
                  [value]="option"
                  [attr.data-view]="option"
                >
                  {{ t()(viewLabel(option)) }}
                </button>
              }
            </div>
          }
        </div>
        @if (today) {
          @if (today.items.length) {
            <ul
              hlmCard
              hlmItemGroup
              class="gap-0 overflow-hidden border p-0 ring-0"
              [attr.data-today-view]="today.view"
            >
              @for (item of visible(today.items); track item.id) {
                <li class="flex flex-col">
                  @if (!$first) {
                    <hlm-item-separator />
                  }
                  <div
                    hlmItem
                    size="sm"
                    class="rounded-none px-3 py-2 sm:flex-nowrap"
                    [attr.data-kind]="item.kind"
                  >
                    <span hlmItemMedia>
                      @if (recordKind(item.record.kind)) {
                        <nabs-record-icon
                          [class]="tones[item.severity]"
                          [kind]="item.record.kind"
                        />
                      } @else {
                        <nabs-action-icon
                          [class]="tones[item.severity]"
                          [action]="icon(item.kind)"
                        />
                      }
                    </span>
                    <div hlmItemContent class="min-w-0 gap-0.5">
                      <span
                        hlmItemTitle
                        class="block font-medium [overflow-wrap:anywhere]"
                      >
                        @if (item.severity !== 'info') {
                          <span class="sr-only"
                            >{{ t()(severity(item)) }}:</span
                          >
                        }
                        <bdi>{{ text(item.title) }}</bdi>
                      </span>
                      <span
                        class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground"
                      >
                        @if (item.detail; as detail) {
                          <bdi class="min-w-0 [overflow-wrap:anywhere]">{{
                            text(detail)
                          }}</bdi>
                        }
                        @if (item.due; as due) {
                          <span
                            class="inline-flex items-center gap-1 whitespace-nowrap"
                            [class.text-destructive]="due < today_"
                          >
                            <svg
                              lucideCalendar
                              class="size-3.5"
                              aria-hidden="true"
                            ></svg>
                            <span class="sr-only">{{ t()('tasksDue') }}:</span>
                            <time [attr.datetime]="due">{{
                              format().date(due)
                            }}</time>
                            @if (due < today_) {
                              <span>({{ t()('tasksOverdue') }})</span>
                            }
                          </span>
                        }
                        @if (item.takenOverBy?.name; as name) {
                          <span>{{
                            t()('tasksTakenOverBy').replace('{name}', name)
                          }}</span>
                        }
                      </span>
                    </div>
                    @let own = owned().get(item.id);
                    @if (
                      item.kind === 'assistant-proposal' && panel.enabled()
                    ) {
                      <div
                        hlmItemActions
                        class="max-sm:basis-full max-sm:flex-wrap max-sm:justify-end"
                      >
                        <button
                          hlmBtn
                          size="sm"
                          type="button"
                          [variant]="$first ? 'default' : 'outline'"
                          [title]="t()('todayStep_proposal')"
                          [attr.aria-label]="
                            t()('todayStep_proposal') + ': ' + text(item.title)
                          "
                          (click)="panel.review(item.record.id)"
                        >
                          <nabs-action-icon action="review" />
                          <span>{{ t()('todayStep_proposal') }}</span>
                        </button>
                      </div>
                    } @else if (step(item) || own) {
                      <div
                        hlmItemActions
                        class="max-sm:basis-full max-sm:flex-wrap max-sm:justify-end"
                      >
                        @if (step(item); as next) {
                          <a
                            hlmBtn
                            size="sm"
                            [variant]="$first ? 'default' : 'outline'"
                            class="no-underline"
                            [routerLink]="next.route"
                            [queryParams]="next.queryParams"
                            [fragment]="next.fragment"
                            [title]="t()(next.label)"
                            [attr.aria-label]="
                              t()(next.label) + ': ' + text(item.title)
                            "
                          >
                            <nabs-action-icon [action]="next.icon" />
                            <span>{{ t()(next.label) }}</span>
                          </a>
                        }
                        @if (item.kind === 'note-reminder') {
                          <button
                            hlmBtn
                            size="sm"
                            variant="outline"
                            type="button"
                            [disabled]="finishing()"
                            [attr.aria-label]="
                              t()('noteDoneThis').replace(
                                '{text}',
                                text(item.title)
                              )
                            "
                            (click)="finish(item)"
                          >
                            <nabs-action-icon action="choose" />
                            <span>{{ t()('noteDone') }}</span>
                          </button>
                        }
                        @if (own) {
                          <nabs-task-actions
                            [task]="own.task"
                            [mode]="own.mode"
                          />
                        }
                      </div>
                    }
                  </div>
                  <nabs-task-exception [task]="item" />
                </li>
              }
            </ul>
            @if (today.items.length > limit && !all()) {
              <button
                hlmBtn
                variant="link"
                size="sm"
                type="button"
                class="justify-self-start px-0"
                (click)="all.set(true)"
              >
                {{
                  t()('tasksShowAll').replace(
                    '{count}',
                    '' + today.items.length
                  )
                }}
              </button>
            }
          } @else {
            <p class="m-0 text-sm text-muted-foreground">
              {{ t()(nothing(today.view)) }}
            </p>
          }
          @if (incomplete(); as sources) {
            <p
              class="m-0 flex items-center gap-2 text-sm text-muted-foreground"
            >
              <nabs-action-icon action="warning" />
              {{ t()('tasksIncomplete').replace('{sources}', sources) }}
            </p>
            <button
              hlmBtn
              variant="outline"
              size="sm"
              type="button"
              class="justify-self-start"
              (click)="reload()"
            >
              <nabs-action-icon action="retry" />{{ t()('tasksRetry') }}
            </button>
          }
        } @else if (read()?.kind === 'unavailable') {
          <nabs-feedback tone="error" [message]="t()('todayFailed')" />
          <button
            hlmBtn
            variant="outline"
            size="sm"
            type="button"
            class="justify-self-start"
            (click)="reload()"
          >
            <nabs-action-icon action="retry" />{{ t()('tasksRetry') }}
          </button>
        } @else if (!read()) {
          <nabs-feedback [message]="t()('busy')" />
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: contents;
      --action-icon-size: 1.15rem;
    }
  `,
})
export class WorkspaceToday {
  protected readonly feed = inject(WorkspaceTasksFeed);
  protected readonly panel = inject(AssistantPanel);
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly today_ = day();
  protected readonly recordKind = recordKind;
  protected readonly icon = taskIcon;
  protected readonly limit = 8;
  protected readonly all = signal(false);
  protected readonly tones = {
    problem: 'text-destructive',
    warning: 'text-warning',
    info: 'text-primary',
  } as const;
  /** The chosen viewpoint; null follows the person's roles. */
  private readonly selected = signal<TodayView | null>(null);
  protected readonly finishing = signal(false);
  private readonly attempt = signal(0);
  protected readonly read = signal<OwnerRead<Today> | null>(null);
  /** The last answer stays while another viewpoint loads. */
  private readonly last = signal<Today | null>(null);
  protected readonly shown = computed(() => {
    const read = this.read();
    return read?.kind === 'ok' ? read.value : this.last();
  });

  /** Items of the person's task list: taking over or giving back happens
   * here, since the list below leaves them out. */
  protected readonly owned = computed(() => {
    const list = this.feed.list();
    const owned = new Map<string, { task: WorkTask; mode: TaskMode }>();
    for (const task of list?.mine ?? [])
      owned.set(task.id, { task, mode: 'mine' });
    for (const task of list?.unowned ?? [])
      owned.set(task.id, { task, mode: 'unowned' });
    return owned;
  });

  protected readonly incomplete = computed(() =>
    (this.shown()?.incomplete ?? [])
      .map((source) => {
        const key = `tasksSource_${source}` as Message;
        const word = this.t()(key);
        return word === key ? source : word;
      })
      .join(', '),
  );

  constructor() {
    effect((cleanup) => {
      const scope = this.feed.scopeQuery();
      const selected = this.selected();
      this.attempt();
      this.feed.reloads();
      if (!scope || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      const headers = untracked(() => this.api.requestHeaders());
      untracked(() => this.read.set(null));
      void readToday(selected, { headers, signal: controller.signal }).then(
        (read) => {
          if (controller.signal.aborted) return;
          this.read.set(read);
          if (read.kind === 'ok') this.last.set(read.value);
        },
      );
    });
    effect(() => {
      const items = this.shown()?.items ?? [];
      this.feed.inToday.set(new Set(items.map((item) => item.id)));
    });
    inject(DestroyRef).onDestroy(() => this.feed.inToday.set(new Set()));
  }

  protected choose(view: TodayView | null | undefined) {
    if (!view || view === this.shown()?.view) return;
    this.all.set(false);
    this.selected.set(view);
  }

  protected reload() {
    this.attempt.update((n) => n + 1);
  }

  /** Somebody came back to what they had noted. */
  protected async finish(item: TodayItem) {
    this.finishing.set(true);
    await finishNote(item.record.id, {
      headers: this.api.requestHeaders(),
      signal: AbortSignal.timeout(15_000),
    });
    this.finishing.set(false);
    // Either way the list says how it is now.
    this.feed.reload();
  }

  protected visible(items: readonly TodayItem[]) {
    return this.all() ? items : items.slice(0, this.limit);
  }

  protected viewLabel(view: TodayView) {
    return `todayView_${view}` as Message;
  }

  protected nothing(view: TodayView) {
    return `todayNothing_${view}` as Message;
  }

  protected severity(item: TodayItem) {
    return `tasksSeverity_${item.severity}` as Message;
  }

  protected text(text: TodayItem['title']) {
    return recordTitle(this.preferences.locale(), text);
  }

  protected step(item: TodayItem) {
    return todayStep(item, this.feed.scopeQuery());
  }
}
