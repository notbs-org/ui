import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmCard } from '@spartan-ng/helm/card';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  formatBytes,
  observedTime,
  ADMINISTRATION_DETAILS_STYLE,
} from './administration-format';
import {
  ApplicationHealth,
  checkLabel,
  READINESS_LABELS,
  type Readiness,
} from './application-health';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordList, RecordCell } from './record-list';
import { Feedback, StatusLabel } from './ui';
import { ServiceReleases } from './service-releases-api';
import { mailRoute } from './mail-api';
import {
  mailWorkGrants,
  readMailboxStatus,
  type MailboxPoll,
} from './mail-work-api';
import { Metric } from './metric';

type Tone = 'neutral' | 'success' | 'warning' | 'error';
interface Tile {
  readonly id: string;
  readonly title: Message;
  readonly status: Message;
  readonly tone: Tone;
  readonly counts: readonly { label: Message; value: number; tone: Tone }[];
  readonly total?: number;
  /** Values that are no counts: space, times. */
  readonly facts?: readonly { label: Message; value: string }[];
  /** Where to put it right. */
  readonly action?: { label: Message; route: string };
}

// Below a tenth or 10 GB the next update or backup may fail.
const LOW_SHARE = 0.1;
const LOW_BYTES = 10e9;
const BACKUP_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const MAIL_POLL_MS = 60_000;

@Component({
  selector: 'nabs-administration-overview',
  imports: [ActionIcon, HlmButton, HlmCard, Metric, RouterLink, StatusLabel],
  template: `
    @if (tiles().length) {
      <section aria-labelledby="system-state-title">
        <h2 class="sr-only" id="system-state-title">
          {{ t()('adminSystemState') }}
        </h2>
        <ul class="tiles">
          @for (tile of tiles(); track tile.id) {
            <li
              hlmCard
              class="border px-4 ring-0"
              [class.checks]="tile.id === 'checks'"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3>{{ t()(tile.title) }}</h3>
                @if (tile.tone === 'neutral') {
                  <p class="note">{{ t()(tile.status) }}</p>
                } @else {
                  <p>
                    <nabs-status-label [tone]="tile.tone">{{
                      t()(tile.status)
                    }}</nabs-status-label>
                  </p>
                }
              </div>
              @if (tile.counts.length) {
                <div class="metrics">
                  @for (item of tile.counts; track item.label) {
                    <nabs-metric
                      [label]="t()(item.label)"
                      [value]="item.value"
                      [total]="tile.total"
                      [tone]="item.tone"
                    />
                  }
                </div>
              }
              @if (tile.facts; as facts) {
                <dl>
                  @for (fact of facts; track fact.label) {
                    <div>
                      <dt>{{ t()(fact.label) }}</dt>
                      <dd>{{ fact.value }}</dd>
                    </div>
                  }
                </dl>
              }
              @if (tile.action; as action) {
                <a
                  hlmBtn
                  variant="outline"
                  size="sm"
                  class="w-fit"
                  [routerLink]="action.route"
                  queryParamsHandling="merge"
                >
                  <nabs-action-icon action="mail" />
                  {{ t()(action.label) }}
                </a>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: [
    ADMINISTRATION_DETAILS_STYLE,
    `
      :host:empty {
        display: none;
      }
      .tiles {
        display: flex;
        flex-wrap: wrap;
        gap: var(--content-gap);
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .tiles > li {
        flex: 1 1 19rem;
        display: grid;
        align-content: start;
        gap: var(--space-3);
        min-inline-size: 0;
        overflow-wrap: anywhere;
      }
      .tiles > li.checks {
        flex: 2 1 29rem;
      }
      .metrics {
        display: grid;
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
        align-items: end;
        gap: var(--space-3);
        padding-block-start: var(--space-3);
        border-block-start: 1px solid var(--edge);
      }
      dl {
        display: grid;
        gap: var(--space-1);
        margin: 0;
        padding-block-start: var(--space-3);
        border-block-start: 1px solid var(--edge);
      }
      dl > div {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 0 var(--space-3);
      }
      dt {
        color: var(--muted);
      }
      dd {
        margin: 0;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }
      .tiles :is(h3, p) {
        margin: 0;
      }
      h3 {
        font-size: 1rem;
        font-weight: 600;
      }
      .note {
        color: var(--muted);
      }
    `,
  ],
})
export class AdministrationOverview {
  readonly health = inject(ApplicationHealth);
  private readonly preferences = inject(Preferences);
  readonly t = this.preferences.t;
  private readonly releases = inject(ServiceReleases);
  readonly tiles = computed<readonly Tile[]>(() => [
    // Only what this account may see; no tile only says access is missing.
    // Containers and messaging live under Technical details below.
    ...(this.health.allowed() ? [this.checksTile()] : []),
    ...this.mailTile(),
    ...(this.releases.allowed() ? this.serverTile() : []),
  ]);

  private readonly api = inject(ArticleApi);
  private readonly mailboxes = signal<readonly MailboxPoll[]>([]);

  constructor() {
    effect((onCleanup) => {
      this.mailboxes.set([]);
      if (!this.api.grant()?.permissions.includes(mailWorkGrants.read)) return;
      const headers = this.api.requestHeaders();
      const lifetime = new AbortController();
      const read = async () => {
        const status = await readMailboxStatus(headers, lifetime.signal);
        if (!lifetime.signal.aborted && status.kind === 'ok')
          this.mailboxes.set(status.value.mailboxes);
      };
      void read();
      const poll = window.setInterval(() => void read(), MAIL_POLL_MS);
      onCleanup(() => {
        window.clearInterval(poll);
        lifetime.abort();
      });
    });
  }

  private checksTile(): Tile {
    const state = this.health.state();
    const checks =
      state.kind === 'observed' ? state.report.application_checks : [];
    const tone: Tone =
      state.kind === 'observed'
        ? checks.length && checks.every((check) => check.readiness === 'ready')
          ? 'success'
          : 'warning'
        : state.kind === 'stale'
          ? 'warning'
          : state.kind === 'denied' || state.kind === 'unavailable'
            ? 'error'
            : 'neutral';
    return {
      id: 'checks',
      title: 'adminChecks',
      status: this.health.label(),
      tone,
      counts: checks.length
        ? (Object.keys(READINESS_LABELS) as Readiness[]).map((readiness) => ({
            label: READINESS_LABELS[readiness],
            value: checks.filter((check) => check.readiness === readiness)
              .length,
            tone:
              readiness === 'ready'
                ? 'success'
                : readiness === 'unready'
                  ? 'error'
                  : 'warning',
          }))
        : [],
      total: checks.length,
    };
  }

  /** The mailboxes of the chosen company; none set up is no state to show. */
  private mailTile(): Tile[] {
    const active = this.mailboxes().filter((mailbox) => mailbox.enabled);
    if (!active.length) return [];
    const failing = active.filter((mailbox) => mailbox.lastError);
    const shown = failing.length ? failing : active;
    const times = shown.map((mailbox) => mailbox.lastSuccessAt);
    const oldest = times.includes(null)
      ? null
      : times.map((time) => Date.parse(time ?? '')).sort((a, b) => a - b)[0];
    return [
      {
        id: 'mail',
        title: 'adminMailboxes',
        status: failing.length ? 'adminMailFailing' : 'adminMailOk',
        tone: failing.length ? 'error' : 'success',
        counts: [],
        facts: [
          {
            label: 'adminMailLast',
            value:
              oldest === null
                ? this.t()('adminMailNever')
                : observedTime(this.preferences.locale(), oldest).label,
          },
        ],
        ...(failing.length
          ? { action: { label: 'adminMailCheck', route: mailRoute } }
          : {}),
      },
    ];
  }

  private serverTile(): Tile[] {
    const state = this.releases.state();
    const host = state.kind === 'observed' ? state.overview?.host : null;
    if (!host) return [];
    const t = this.t();
    const locale = this.preferences.locale();
    const size = (bytes: number) => formatBytes(locale, bytes).split(' (')[0];
    const share = (free: number | null, total: number | null) =>
      free === null
        ? []
        : [
            total === null
              ? size(free)
              : t('adminOf')
                  .replace('{value}', size(free))
                  .replace('{total}', size(total)),
          ];
    const low =
      host.diskFree !== null &&
      (host.diskFree < LOW_BYTES ||
        (host.diskTotal !== null &&
          host.diskFree < host.diskTotal * LOW_SHARE));
    const old =
      host.lastBackupAt === null ||
      Date.now() - host.lastBackupAt > BACKUP_MAX_AGE_MS;
    return [
      {
        id: 'server',
        title: 'adminServer',
        status: low
          ? 'adminServerDisk'
          : old
            ? 'adminServerBackup'
            : 'adminServerOk',
        tone: low ? 'error' : old ? 'warning' : 'success',
        counts: [],
        facts: [
          ...share(host.diskFree, host.diskTotal).map((value) => ({
            label: 'adminDiskFree' as const,
            value,
          })),
          ...share(host.memoryAvailable, host.memoryTotal).map((value) => ({
            label: 'adminMemoryFree' as const,
            value,
          })),
          {
            label: 'adminLastBackup',
            value:
              host.lastBackupAt === null
                ? t('adminNoBackup')
                : observedTime(locale, host.lastBackupAt).label,
          },
        ],
      },
    ];
  }
}

/** Readiness of each application check, for Diagnostics. */
@Component({
  selector: 'nabs-application-checks',
  imports: [Feedback, StatusLabel, RecordList, RecordCell],
  template: `
    @if (health.allowed()) {
      <section class="card" aria-labelledby="application-health">
        <h2 id="application-health" tabindex="-1">
          {{ t()('applicationHealth') }}
        </h2>
        <nabs-feedback [message]="notice()" />
        @if (observed(); as time) {
          <p>
            {{ t()('healthObservedAt') }}:
            <time [attr.datetime]="time.iso">{{ time.label }}</time>
          </p>
        }
        @if (current(); as latest) {
          @if (latest.unjoined_articles; as articles) {
            <nabs-feedback
              tone="error"
              [message]="t()('svcUnjoined').replace('{n}', '' + articles)"
            />
          }
          <nabs-record-list
            key="service"
            listId="admin.health"
            [caption]="t()('applicationHealth')"
            [hideCaption]="true"
            [rows]="latest.application_checks"
          >
            <ng-template
              [nabsCellOf]="latest.application_checks"
              [sortValue]="(row) => serviceName(row.service)"
              nabsCell="healthService"
              [label]="t()('healthService')"
              let-row
              let-i="index"
            >
              <span [id]="'probe-' + i" tabindex="-1">{{
                serviceName(row.service)
              }}</span>
            </ng-template>
            <ng-template
              [nabsCellOf]="latest.application_checks"
              [sortValue]="(row) => t()(readinessLabels[row.readiness])"
              nabsCell="healthReadiness"
              [label]="t()('healthReadiness')"
              let-row
            >
              <nabs-status-label [tone]="readinessTone(row.readiness)">{{
                t()(readinessLabels[row.readiness])
              }}</nabs-status-label>
            </ng-template>
          </nabs-record-list>
        }
      </section>
    }
  `,
  styles: [ADMINISTRATION_DETAILS_STYLE],
})
export class ApplicationChecks {
  readonly health = inject(ApplicationHealth);
  private readonly preferences = inject(Preferences);
  readonly t = this.preferences.t;
  readonly readinessLabels = READINESS_LABELS;
  readonly current = computed(() => {
    const state = this.health.state();
    return state.kind === 'observed' ? state.report : null;
  });
  readonly observed = computed(() => {
    const state = this.health.state();
    return 'report' in state
      ? observedTime(
          this.preferences.locale(),
          state.report.observed_at_unix_ms,
        )
      : null;
  });
  readonly notice = computed(() => {
    const kind = this.health.state().kind;
    return kind === 'observed' || kind === 'restricted'
      ? ''
      : this.t()(this.health.label());
  });
  serviceName(service: string) {
    const label = checkLabel(service);
    return label ? this.t()(label) : service;
  }
  readinessTone(readiness: Readiness): Tone {
    return readiness === 'ready'
      ? 'success'
      : readiness === 'unready'
        ? 'warning'
        : 'error';
  }
}
