import { HlmButton } from '@spartan-ng/helm/button';
import { NgComponentOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  type Type,
} from '@angular/core';
import { RouterLink, type Params } from '@angular/router';
import {
  LucideBadgeCheck,
  LucideCircleDashed,
  LucideCog,
  LucideFileText,
  LucideFileUp,
  LucideListTree,
  LucideMail,
  LucideOctagonExclamationPoint,
  LucidePaperclip,
  LucidePlug,
  LucideReceipt,
  LucideSparkles,
  LucideTriangleExclamationPoint,
  LucideUser,
  LucideWorkflow,
} from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmTraceImports } from '@spartan-ng/helm/trace';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import {
  readTimeline,
  type EntrySeverity,
  type RecordRef,
  type Timeline,
  type TimelineAttachment,
  type TimelineEntry,
  type TimelineSource,
} from './record-file-api';
import { RecordIcon } from './record-icon';
import { recordTitle, recordVariant } from './record-texts';
import { StatusLabel } from './ui';
import { formatInstantDay, inARow, type Tone } from './values';

/** Where a linked record opens in the UI; null when it has no page here. */
export type RecordRoute = (
  record: RecordRef,
) => { route: readonly string[]; queryParams?: Params } | null;

export interface TimelineRefView {
  readonly key: string;
  readonly label: string;
  readonly route?: readonly string[];
  readonly queryParams?: Params;
}

/** One entry as the timeline shows it, already in the reader's language. */
export interface TimelineItem {
  readonly id: string;
  readonly at: string;
  readonly source: TimelineSource | 'program';
  readonly severity: EntrySeverity;
  readonly title: string;
  /** Short facts under the title, joined with a dot. */
  readonly context: readonly string[];
  readonly refs: readonly TimelineRefView[];
  readonly attachments: readonly TimelineAttachment[];
  /** The record type: its symbol replaces the source's (partner files). */
  readonly kind?: string;
  /** The record's state as a word with its tone. */
  readonly status?: { readonly label: string; readonly tone: Tone };
  /** Where the entry's own record opens: its title becomes the link. */
  readonly link?: {
    readonly route: readonly string[];
    readonly queryParams?: Params;
  };
  /** A fact known by day only: no time of day is shown. */
  readonly dateOnly?: boolean;
}

export const sourceNames: Record<TimelineItem['source'], Message> = {
  user: 'recordSourceUser',
  program: 'recordSourceProgram',
  assistant: 'recordSourceAssistant',
  mail: 'recordSourceMail',
  document: 'recordSourceDocument',
  bom: 'recordSourceBom',
  supplier_confirmation: 'recordSourceSupplierConfirmation',
  e_invoice: 'recordSourceEInvoice',
  import: 'recordSourceImport',
  rule: 'recordSourceRule',
  system: 'recordSourceSystem',
  unrecorded: 'recordSourceUnrecorded',
};

const sourceIcons: Record<TimelineItem['source'], Type<unknown>> = {
  user: LucideUser,
  program: LucidePlug,
  assistant: LucideSparkles,
  mail: LucideMail,
  document: LucideFileText,
  bom: LucideListTree,
  supplier_confirmation: LucideBadgeCheck,
  e_invoice: LucideReceipt,
  import: LucideFileUp,
  rule: LucideWorkflow,
  system: LucideCog,
  unrecorded: LucideCircleDashed,
};

/** An API access signs in as this account, never a person. */
const programAccount = 'service-account-';
const piecesOf = /^(\d+)( x .+)$/;

/**
 * Pieces that a machine reports one by one are one entry with their sum,
 * at the time of the latest. Everything else stays as the owner wrote it.
 */
export function joinCompletions(
  entries: readonly TimelineEntry[],
  locale: string,
): TimelineEntry[] {
  const pieces = (entry: TimelineEntry) =>
    entry.title.key === 'assembly-order.completed'
      ? piecesOf.exec(entry.title.params['lines'] ?? '')
      : null;
  const together = (a: TimelineEntry, b: TimelineEntry) =>
    !!pieces(a) &&
    pieces(a)?.[2] === pieces(b)?.[2] &&
    a.record.id === b.record.id &&
    a.actor?.id === b.actor?.id &&
    formatInstantDay(locale, a.at) === formatInstantDay(locale, b.at);
  return inARow(entries, ({ at }) => at, together).map((run) => {
    const latest = run.reduce((a, b) =>
      Date.parse(b.at) > Date.parse(a.at) ? b : a,
    );
    if (run.length === 1) return latest;
    const sum = run.reduce((all, e) => all + Number(pieces(e)?.[1]), 0);
    return {
      ...latest,
      title: {
        ...latest.title,
        params: {
          ...latest.title.params,
          lines: `${sum}${pieces(latest)?.[2]}`,
        },
      },
    };
  });
}

/**
 * The view of an owner timeline: the title and detail line in the reader's
 * language, the actor, the entry's own record when it is not the file's
 * record, and the other records it names as links where the area has a page.
 */
export function timelineItems(
  timeline: Timeline,
  locale: 'en' | 'de',
  route: RecordRoute,
): TimelineItem[] {
  const self = timeline.record.id;
  const view = (record: RecordRef): TimelineRefView | null =>
    record.number
      ? {
          key: `${record.kind}:${record.id}`,
          label: record.number,
          ...(route(record) ?? {}),
        }
      : null;
  return timeline.entries.map((entry) => {
    const detail = recordVariant(locale, entry.title, 'detail');
    const program = !!entry.actor?.name?.startsWith(programAccount);
    const refs = [entry.record, ...entry.refs]
      .filter((record) => record.id !== self)
      .map(view)
      .filter((ref): ref is TimelineRefView => ref !== null)
      .filter(
        (ref, index, all) => all.findIndex((r) => r.key === ref.key) === index,
      );
    return {
      id: entry.id,
      at: entry.at,
      source: program ? 'program' : entry.source,
      severity: entry.severity,
      title: recordTitle(locale, entry.title),
      context: [detail, program ? null : entry.actor?.name].filter(
        (part): part is string => !!part,
      ),
      refs,
      attachments: entry.attachments,
    };
  });
}

let timelines = 0;

interface Day {
  readonly key: string;
  readonly label: string;
  readonly items: readonly TimelineItem[];
}

/**
 * A record's timeline grouped by day, newest first (record-timeline-v1).
 * Each entry: time, a round icon for its source, the title, one line of
 * context with the actor, linked records and attachments. Deviations and
 * problems stand out by icon, colour and a spoken word. Knows no area.
 */
@Component({
  selector: 'nabs-timeline',
  imports: [
    HlmButton,
    HlmBadge,
    HlmTraceImports,
    NgComponentOutlet,
    RecordIcon,
    RouterLink,
    LucidePaperclip,
    StatusLabel,
  ],
  template: `
    @if (items().length === 0) {
      <p class="m-0 py-4 text-sm text-muted-foreground">
        {{ t()('recordTimelineEmpty') }}
      </p>
    }
    @for (day of days(); track day.key) {
      <section class="day" [attr.aria-labelledby]="ids + day.key">
        <h3
          [id]="ids + day.key"
          class="m-0 rounded-md bg-muted px-3 py-1.5 text-sm font-semibold"
        >
          {{ day.label }}
        </h3>
        <ol hlmTrace class="m-0 list-none p-0">
          @for (item of day.items; track item.id) {
            <li class="entry" [attr.data-severity]="item.severity">
              <time
                hlmTraceDescription
                class="time text-sm"
                [attr.datetime]="item.at"
                >{{ item.dateOnly ? '' : time(item.at) }}</time
              >
              <span
                hlmTraceIcon
                class="icon"
                [attr.title]="sourceLabel(item.source)"
              >
                @if (item.kind && item.severity === 'info') {
                  <nabs-record-icon [kind]="item.kind" />
                } @else {
                  <ng-container *ngComponentOutlet="icon(item)" />
                }
              </span>
              <div class="body min-w-0">
                <p class="m-0 font-semibold text-foreground">
                  @if (item.link; as link) {
                    <a
                      hlmTraceTitle
                      class="whitespace-normal"
                      [routerLink]="link.route"
                      [queryParams]="link.queryParams"
                      >{{ item.title }}</a
                    >
                  } @else {
                    <span hlmTraceTitle class="whitespace-normal">{{
                      item.title
                    }}</span>
                  }
                  @if (item.severity !== 'info') {
                    <span class="sr-only">
                      ·
                      {{
                        t()(
                          item.severity === 'problem'
                            ? 'recordSeverityProblem'
                            : 'recordSeverityWarning'
                        )
                      }}</span
                    >
                  }
                  <span class="sr-only"> · {{ sourceLabel(item.source) }}</span>
                  @if (item.status; as state) {
                    <nabs-status-label class="ms-2" [tone]="state.tone">{{
                      state.label
                    }}</nabs-status-label>
                  }
                </p>
                @if (item.context.length || item.refs.length) {
                  <p
                    class="m-0 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground"
                  >
                    @for (part of item.context; track $index) {
                      @if (!$first) {
                        <span aria-hidden="true">·</span>
                      }
                      <span class="[overflow-wrap:anywhere]">{{ part }}</span>
                    }
                    @for (ref of item.refs; track ref.key) {
                      @if (item.context.length || !$first) {
                        <span aria-hidden="true">·</span>
                      }
                      @if (ref.route) {
                        <a
                          class="font-mono text-xs"
                          [routerLink]="ref.route"
                          [queryParams]="ref.queryParams"
                          >{{ ref.label }}</a
                        >
                      } @else {
                        <span class="font-mono text-xs">{{ ref.label }}</span>
                      }
                    }
                  </p>
                }
                @if (item.attachments.length) {
                  <ul class="m-0 mt-1.5 flex list-none flex-wrap gap-2 p-0">
                    @for (file of item.attachments; track $index) {
                      <li>
                        @if (file.href || file.documentId) {
                          <button
                            hlmBtn
                            variant="outline"
                            type="button"
                            hlmBadge
                            variant="outline"
                            class="h-7 cursor-pointer gap-1.5 rounded-md bg-card px-2.5 text-sm"
                            [attr.aria-label]="attachmentLabel(file.name)"
                            (click)="attachment.emit(file)"
                          >
                            <svg lucidePaperclip aria-hidden="true"></svg>
                            {{ file.name }}
                          </button>
                        } @else {
                          <span
                            hlmBadge
                            variant="outline"
                            class="h-7 gap-1.5 rounded-md px-2.5 text-sm"
                          >
                            <svg lucidePaperclip aria-hidden="true"></svg>
                            {{ file.name }}
                          </span>
                        }
                      </li>
                    }
                  </ul>
                }
              </div>
            </li>
          }
        </ol>
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-3);
    }
    .day {
      display: grid;
      gap: var(--space-2);
    }
    .entry {
      position: relative;
      display: grid;
      /* Fits "02:27 PM" in one line. */
      --time: 4.75rem;
      grid-template-columns: var(--time) 2.25rem minmax(0, 1fr);
      gap: var(--space-3);
      align-items: start;
      padding-block: var(--space-2);
    }
    /* The line between the icons of one day. */
    .entry:not(:last-child)::after {
      content: '';
      position: absolute;
      inset-block: calc(var(--space-2) + 2.25rem) calc(-1 * var(--space-2));
      inset-inline-start: calc(var(--time) + var(--space-3) + 1.125rem - 1px);
      border-inline-start: 2px solid var(--edge);
    }
    .time {
      padding-block-start: 0.45rem;
      text-align: end;
      white-space: nowrap;
      color: var(--muted);
    }
    .icon {
      inline-size: 2.25rem;
      block-size: 2.25rem;
      border-radius: 50%;
      background: var(--accent-soft);
      color: var(--accent);
      --action-icon-size: 1.15rem;
    }
    .icon :is(svg) {
      inline-size: 1.15rem;
      block-size: 1.15rem;
    }
    .entry[data-severity='warning'] .icon {
      background: color-mix(in srgb, var(--warning) 16%, transparent);
      color: var(--warning);
    }
    .entry[data-severity='problem'] .icon {
      background: color-mix(in srgb, var(--error) 14%, transparent);
      color: var(--error);
    }
    .entry[data-severity='problem'] .body > p:first-child {
      color: var(--error);
    }
    .body {
      display: grid;
      gap: 0.15rem;
      padding-block-start: 0.35rem;
    }
  `,
})
export class RecordTimeline {
  readonly items = input.required<readonly TimelineItem[]>();
  readonly attachment = output<TimelineAttachment>();
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly ids = `timeline-${++timelines}-`;

  protected readonly days = computed((): Day[] => {
    const locale = this.preferences.locale();
    const t = this.t();
    const key = (date: Date) =>
      `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const long = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
    const days: { key: string; label: string; items: TimelineItem[] }[] = [];
    for (const item of this.items()) {
      // A day-only fact stays on its day, whatever the reader's zone.
      const date = item.dateOnly
        ? new Date(`${item.at.slice(0, 10)}T00:00:00`)
        : new Date(item.at);
      const day = key(date);
      let group = days.at(-1);
      if (group?.key !== day) {
        const label = long.format(date);
        group = {
          key: day,
          label:
            day === key(today)
              ? `${t('recordToday')}, ${label}`
              : day === key(yesterday)
                ? `${t('recordYesterday')}, ${label}`
                : label,
          items: [],
        };
        days.push(group);
      }
      group.items.push(item);
    }
    return days;
  });

  private readonly clock = computed(
    () =>
      new Intl.DateTimeFormat(this.preferences.locale(), {
        hour: '2-digit',
        minute: '2-digit',
      }),
  );
  protected time(at: string) {
    return this.clock().format(new Date(at));
  }
  protected icon(item: TimelineItem) {
    return item.severity === 'problem'
      ? LucideOctagonExclamationPoint
      : item.severity === 'warning'
        ? LucideTriangleExclamationPoint
        : sourceIcons[item.source];
  }
  protected sourceLabel(source: TimelineItem['source']) {
    const t = this.t();
    return t('recordSourceLabel').replace('{source}', t(sourceNames[source]));
  }
  protected attachmentLabel(name: string) {
    return this.t()('recordAttachment').replace('{name}', name);
  }
}

/**
 * The latest entries of a record's timeline, read when shown (a board's
 * hover card). Links stay out: the card itself opens the file.
 */
@Component({
  selector: 'nabs-timeline-peek',
  imports: [RecordTimeline],
  template: `
    <p class="mt-0 mb-2 text-sm font-semibold">{{ t()('recordLatest') }}</p>
    @let state = read();
    @if (state === 'busy') {
      <div class="grid gap-2" aria-busy="true">
        @for (row of [1, 2, 3]; track row) {
          <div class="h-8 animate-pulse rounded-md bg-muted"></div>
        }
      </div>
    } @else if (state === 'failed') {
      <p class="m-0 text-sm text-muted-foreground">
        {{ t()('recordLatestUnavailable') }}
      </p>
    } @else {
      <nabs-timeline class="peek" [items]="state" />
    }
  `,
  styles: `
    .peek {
      font-size: 0.875rem;
      --space-3: 0.5rem;
    }
  `,
})
export class TimelinePeek {
  /** The owner's timeline or file path. */
  readonly path = input.required<string>();
  readonly count = input(3);
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly read = signal<'busy' | 'failed' | TimelineItem[]>('busy');
  constructor() {
    effect((onCleanup) => {
      const path = this.path();
      const count = this.count();
      const locale = this.preferences.locale();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.read.set('busy');
      void readTimeline(path, {
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((result) => {
        if (controller.signal.aborted) return;
        this.read.set(
          result.kind === 'ok'
            ? timelineItems(
                {
                  ...result.value,
                  entries: joinCompletions(result.value.entries, locale).slice(
                    0,
                    count,
                  ),
                },
                locale,
                () => null,
              ).map((item) => ({ ...item, attachments: [] }))
            : 'failed',
        );
      });
    });
  }
}
