import {
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { LucideCalendarDays } from '@lucide/angular';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { CompanyFunctionsSetting } from './company-functions';
import { isoDay } from './date-field';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { Feedback, ListPanel, PageHeading } from './ui';
import { Values } from './values';
import { WorkingTime } from './working-time';
import { WorkingTimeForm } from './working-time-form';
import {
  clock,
  readWork,
  workAbout,
  workLink,
  workName,
  type WorkEntry,
  type WorkList,
} from './working-time-api';
import { WorkingTimeWeek } from './working-time-week';

type Loaded = { kind: 'busy' | 'failed' } | { kind: 'ok'; list: WorkList };

const plus = (day: Date, days: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
const monday = (day: Date) => plus(day, -((day.getDay() + 6) % 7));

/** One's own times of a week, each to be corrected with a click; everybody's
 * for people with that right. */
@Component({
  selector: 'nabs-working-time-page',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmCheckbox,
    HlmLabel,
    HlmToggleGroupImports,
    LucideCalendarDays,
    ListPanel,
    PageHeading,
    RecordCell,
    RecordList,
    WorkingTimeForm,
    WorkingTimeWeek,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('workingTime')"
      [description]="t()('workingTimeGuide')"
    />
    @if (work.available()) {
      <section
        nabsListPanel
        headingId="working-time-week"
        aria-labelledby="working-time-week"
        [showTitle]="false"
        [title]="week()"
      >
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div class="flex items-center gap-1">
            <button
              hlmBtn
              type="button"
              variant="ghost"
              size="icon"
              [attr.aria-label]="t()('workingTimeEarlier')"
              [title]="t()('workingTimeEarlier')"
              (click)="move(-7)"
            >
              <nabs-action-icon action="back" />
            </button>
            <span class="text-center" aria-live="polite">{{ week() }}</span>
            <button
              hlmBtn
              type="button"
              variant="ghost"
              size="icon"
              [disabled]="latest()"
              [attr.aria-label]="t()('workingTimeLater')"
              [title]="t()('workingTimeLater')"
              (click)="move(7)"
            >
              <nabs-action-icon action="next" />
            </button>
          </div>
          @let state = loaded();
          @if (state.kind === 'ok') {
            <strong class="tabular-nums">{{
              t()('workingTimeSum').replace('{time}', clock(state.list.minutes))
            }}</strong>
          }
          <hlm-toggle-group
            type="single"
            variant="outline"
            size="sm"
            class="ms-auto"
            [nullable]="false"
            [value]="list() ? 'list' : 'week'"
            [attr.aria-label]="t()('workingTimeView')"
            (valueChange)="show($event === 'list')"
          >
            <button hlmToggleGroupItem value="week">
              <svg lucideCalendarDays aria-hidden="true"></svg>
              {{ t()('workingTimeAsWeek') }}
            </button>
            <button hlmToggleGroupItem value="list">
              <nabs-action-icon action="list" />
              {{ t()('workingTimeAsList') }}
            </button>
          </hlm-toggle-group>
          @if (work.everybody()) {
            <label hlmLabel class="flex items-center gap-2">
              <hlm-checkbox
                [checked]="all()"
                (checkedChange)="all.set($event)"
              />
              {{ t()('workingTimeEverybody') }}
            </label>
          }
        </div>
        @if (state.kind === 'busy') {
          <nabs-feedback [message]="t()('busy')" />
        } @else if (state.kind === 'failed') {
          <nabs-feedback
            tone="error"
            [message]="t()('workingTimeReadFailed')"
          />
          <button
            hlmBtn
            type="button"
            variant="outline"
            class="justify-self-start"
            (click)="attempt.set(attempt() + 1)"
          >
            <nabs-action-icon action="retry" />
            {{ t()('workingTimeRetry') }}
          </button>
        } @else if (state.kind === 'ok') {
          @if (state.list.truncated) {
            <nabs-feedback [message]="t()('workingTimeTruncated')" />
          }
          @if (list()) {
            <nabs-record-list
              listId="working-time"
              [caption]="week()"
              [hideCaption]="true"
              [columns]="columns()"
              [rows]="state.list.items"
              [emptyText]="t()('workingTimeNone')"
              key="id"
            >
              <ng-template
                [nabsCellOf]="state.list.items"
                nabsCell="actions"
                let-item
              >
                @if (!item.person) {
                  <button
                    hlmBtn
                    type="button"
                    size="sm"
                    [variant]="item.minutes === null ? 'default' : 'ghost'"
                    [attr.aria-label]="editLabel(item)"
                    (click)="form().open(item)"
                  >
                    <nabs-action-icon action="edit" />
                    {{
                      t()(
                        item.minutes === null
                          ? 'workingTimeOpen'
                          : 'workingTimeEdit'
                      )
                    }}
                  </button>
                }
              </ng-template>
            </nabs-record-list>
          } @else {
            <nabs-working-time-week
              [from]="from()"
              [entries]="state.list.items"
              (correct)="form().open($event)"
            />
          }
        }
      </section>
    }
    @if (!work.available()) {
      <nabs-feedback
        [message]="
          t()(
            functions.workingTime()
              ? 'workingTimeNoRight'
              : functions.settings()
                ? 'workingTimeOff'
                : 'busy'
          )
        "
      />
    }
    <nabs-working-time-form />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
    }
  `,
})
export class WorkingTimePage {
  private readonly api = inject(ArticleApi);
  protected readonly work = inject(WorkingTime);
  protected readonly functions = inject(CompanyFunctionsSetting);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly format = inject(Values).format;
  protected readonly clock = clock;
  protected readonly form = viewChild.required(WorkingTimeForm);
  private readonly start = signal(monday(new Date()));
  protected readonly all = signal(false);
  private readonly asList = signal(false);
  protected readonly list = computed(() => this.asList() || this.all());
  protected readonly from = computed(() => this.range().from);
  protected readonly attempt = signal(0);
  protected readonly loaded = signal<Loaded>({ kind: 'busy' });
  private readonly range = computed(() => ({
    from: isoDay(this.start()),
    to: isoDay(plus(this.start(), 6)),
  }));
  protected readonly latest = computed(
    () => this.range().to >= isoDay(new Date()),
  );
  protected readonly week = computed(() =>
    this.t()('workingTimeWeek')
      .replace('{from}', this.format().date(this.range().from))
      .replace('{to}', this.format().date(this.range().to)),
  );
  protected readonly columns = computed<readonly RecordColumn<WorkEntry>[]>(
    () => {
      const t = this.t();
      const format = this.format();
      const clockTime = new Intl.DateTimeFormat(this.preferences.locale(), {
        hour: '2-digit',
        minute: '2-digit',
      });
      const time = (at: string) => clockTime.format(new Date(at));
      return [
        {
          key: 'day',
          label: t('workingTimeDay'),
          value: (row) => format.date(row.day),
          sort: (row) => row.day,
          summary: 'status',
        },
        {
          key: 'work',
          label: t('workingTimeOn'),
          header: true,
          wrap: true,
          value: (row) => workName(row.subject),
          sort: (row) => workName(row.subject),
          link: (row) => {
            const route = workLink(row.subject);
            return route
              ? { route, queryParams: recordScopeQuery(this.api.grant()) }
              : null;
          },
          summary: 'reference',
        },
        {
          key: 'about',
          label: t('workingTimeAbout'),
          value: (row) =>
            [workAbout(row.subject), row.note ?? '']
              .filter(Boolean)
              .join(' · ') || '–',
          summary: 'title',
        },
        ...(this.all()
          ? [
              {
                key: 'person',
                label: t('workingTimePerson'),
                value: (row: WorkEntry) => row.person ?? '–',
                sort: (row: WorkEntry) => row.person ?? '',
              },
            ]
          : []),
        {
          key: 'from',
          label: t('workingTimeFrom'),
          value: (row) =>
            row.startedAt && row.endedAt
              ? `${time(row.startedAt)} – ${time(row.endedAt)}`
              : '–',
        },
        {
          key: 'duration',
          label: t('workingTimeDuration'),
          numeric: true,
          value: (row) => (row.minutes === null ? '–' : clock(row.minutes)),
          sort: (row) => row.minutes ?? 0,
          summary: 'figure',
        },
        ...(this.all()
          ? []
          : [
              {
                key: 'actions',
                label: t('workingTimeEdit'),
                hiddenLabel: true,
              },
            ]),
      ];
    },
  );

  constructor() {
    effect((cleanup) => {
      this.attempt();
      this.work.changed();
      this.api.scopedContext();
      const [range, everybody] = [this.range(), this.all()];
      if (!this.work.available() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void readWork(
        { ...range, everybody },
        { headers: this.api.requestHeaders(), signal: controller.signal },
      ).then((read) => {
        if (!controller.signal.aborted)
          this.loaded.set(
            read.kind === 'ok'
              ? { kind: 'ok', list: read.value }
              : { kind: 'failed' },
          );
      });
    });
  }

  /** Everybody's times are a list; one's own week has none of them. */
  protected show(list: boolean) {
    this.asList.set(list);
    if (!list) this.all.set(false);
  }

  protected move(days: number) {
    this.loaded.set({ kind: 'busy' });
    this.start.update((day) => plus(day, days));
  }

  protected editLabel(item: WorkEntry) {
    return this.t()(
      item.minutes === null ? 'workingTimeOpenLabel' : 'workingTimeEditLabel',
    )
      .replace('{name}', workName(item.subject))
      .replace('{day}', this.format().date(item.day));
  }
}
