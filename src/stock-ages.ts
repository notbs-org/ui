import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideHourglass, LucideSnail } from '@lucide/angular';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ArticleApi } from './article-api';
import type { OwnerRead } from './owner-client';
import { Preferences } from './preferences';
import { articleBySkuRoute } from './record-link';
import { recordScopeQuery } from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import {
  monthsLeft,
  rangeText,
  youngRecord,
  readStockAges,
  stockAgeGrants,
  stockAgeSorts,
  type StockAge,
  type StockAges as AgeList,
} from './stock-age-api';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { formatQuantity, Values } from './values';

const periods = [0, 90, 180, 365] as const;

/** What lies in stock and no longer moves, and what has been there longest. */
@Component({
  imports: [
    Feedback,
    HlmToggleGroupImports,
    ListPanel,
    LucideHourglass,
    LucideSnail,
    PageHeading,
    RecordCell,
    RecordList,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading [title]="t()('stockAges')" />
    @if (!allowed()) {
      <nabs-feedback [message]="t()('stockAgesReadRequired')" />
    } @else {
      <div class="mb-(--section-gap) flex flex-wrap items-center gap-3">
        <hlm-toggle-group
          type="single"
          variant="outline"
          [nullable]="false"
          [value]="sort()"
          [attr.aria-label]="t()('stockAgesView')"
          (valueChange)="show({ sort: $any($event) })"
        >
          <button
            hlmToggleGroupItem
            class="data-[state=on]:bg-(--accent-soft) data-[state=on]:font-semibold data-[state=on]:text-(--accent)"
            value="slowest"
          >
            <svg lucideSnail aria-hidden="true"></svg>{{ t()('stockAgesSlow') }}
          </button>
          <button
            hlmToggleGroupItem
            class="data-[state=on]:bg-(--accent-soft) data-[state=on]:font-semibold data-[state=on]:text-(--accent)"
            value="oldest"
          >
            <svg lucideHourglass aria-hidden="true"></svg
            >{{ t()('stockAgesOld') }}
          </button>
        </hlm-toggle-group>
        <hlm-toggle-group
          type="single"
          variant="outline"
          [nullable]="false"
          [value]="'' + days()"
          [attr.aria-label]="t()('stockAgesPeriod')"
          (valueChange)="show({ days: $any($event) })"
        >
          @for (period of periods; track period) {
            <button
              hlmToggleGroupItem
              class="data-[state=on]:bg-(--accent-soft) data-[state=on]:font-semibold data-[state=on]:text-(--accent)"
              [value]="'' + period"
            >
              {{
                period
                  ? t()('stockAgesFrom').replace('{days}', '' + period)
                  : t()('stockAgesAll')
              }}
            </button>
          }
        </hlm-toggle-group>
      </div>
      <section
        nabsListPanel
        headingId="stock-age-results"
        [title]="t()(sort() === 'slowest' ? 'stockAgesSlow' : 'stockAgesOld')"
      >
        @switch (loaded().kind) {
          @case ('loading') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('ok') {
            @if (list(); as value) {
              @if (value.rows.length) {
                <nabs-record-list
                  [caption]="t()('stockAges')"
                  [hideCaption]="true"
                  [columns]="columns()"
                  [rows]="value.rows"
                  [key]="itemKey"
                >
                  <ng-template
                    [nabsCellOf]="value.rows"
                    nabsCell="idle"
                    let-row
                  >
                    @if (row.idle !== null) {
                      <nabs-status-label
                        [tone]="
                          row.idle >= 180
                            ? 'error'
                            : row.idle >= 90
                              ? 'warning'
                              : 'neutral'
                        "
                        >{{ dayText(row.idle) }}</nabs-status-label
                      >
                    } @else {
                      <span class="text-muted-foreground">{{
                        t()('stockAgesUnknown')
                      }}</span>
                    }
                  </ng-template>
                </nabs-record-list>
                @if (value.total > value.rows.length) {
                  <nabs-feedback
                    [message]="
                      t()('stockAgesMore').replace(
                        '{count}',
                        '' + value.rows.length
                      )
                    "
                  />
                }
              } @else {
                <nabs-feedback [message]="t()('stockAgesEmpty')" />
              }
            }
          }
          @default {
            <nabs-feedback
              tone="error"
              [message]="
                t()(
                  loaded().kind === 'denied'
                    ? 'stockAgesReadRequired'
                    : 'stockAgesUnavailable'
                )
              "
            />
          }
        }
      </section>
    }
  `,
})
export class StockAgesPage {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly format = inject(Values).format;
  protected readonly periods = periods;
  protected readonly allowed = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    return stockAgeGrants.every((grant) => permissions.includes(grant));
  });
  private readonly params = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  protected readonly sort = computed(
    () =>
      stockAgeSorts.find((sort) => sort === this.params().get('sort')) ??
      'slowest',
  );
  protected readonly days = computed(
    () => periods.find((days) => `${days}` === this.params().get('days')) ?? 90,
  );
  protected readonly loaded = signal<OwnerRead<AgeList> | { kind: 'loading' }>({
    kind: 'loading',
  });
  protected readonly list = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' ? loaded.value : null;
  });
  protected readonly itemKey = (row: StockAge) => row.sku;
  protected readonly columns = computed((): RecordColumn<StockAge>[] => {
    const t = this.t();
    const locale = this.preferences.locale();
    const date = (value: string | null) =>
      value ? this.format().date(value) : t('stockAgesUnknown');
    const amount = (value: number, unit: string) =>
      formatQuantity(locale, String(value), unit);
    return [
      {
        key: 'sku',
        header: true,
        summary: 'reference',
        label: t('sku'),
        value: (row) => row.sku,
        sort: (row) => row.sku,
        link: (row) => ({
          route: [articleBySkuRoute, row.sku],
          queryParams: recordScopeQuery(this.api.grant()),
        }),
      },
      {
        key: 'onHand',
        summary: 'figure',
        numeric: true,
        label: t('stockAgesOnHand'),
        value: (row) => amount(row.onHand, row.unit),
        sort: (row) => row.onHand,
      },
      {
        key: 'idle',
        summary: 'status',
        label: t('stockAgesIdle'),
        sort: (row) => row.idle ?? -1,
      },
      {
        key: 'lastIssue',
        label: t('stockAgesLastIssue'),
        value: (row) =>
          row.lastIssue || !row.since
            ? date(row.lastIssue)
            : t('stockAgesNever'),
        sort: (row) => row.lastIssue ?? '',
      },
      {
        key: 'since',
        label: t('stockAgesSince'),
        value: (row) =>
          row.atLeast && row.since
            ? t('stockAgesAtLeast').replace('{date}', date(row.since))
            : date(row.since),
        sort: (row) => row.since ?? '',
      },
      {
        key: 'used',
        numeric: true,
        label: t('stockAgesUsed'),
        value: (row) => {
          const day = youngRecord(row);
          return day
            ? `${amount(row.issuedLastYear, row.unit)} · ${t('stockAgesRecorded').replace('{date}', date(day))}`
            : amount(row.issuedLastYear, row.unit);
        },
        sort: (row) => row.issuedLastYear,
      },
      {
        key: 'range',
        numeric: true,
        label: t('stockAgesRange'),
        value: (row) => rangeText(this.t(), locale, row),
        sort: (row) => monthsLeft(row) ?? Number.MAX_SAFE_INTEGER,
      },
    ];
  });

  constructor() {
    effect((cleanup) => {
      if (!this.allowed()) return;
      const asked = { sort: this.sort(), minDays: this.days() };
      const context = this.api.scopedContext();
      const controller = new AbortController();
      cleanup(() => controller.abort());
      this.loaded.set({ kind: 'loading' });
      void readStockAges(
        asked,
        this.api.requestHeaders(),
        controller.signal,
      ).then((result) => {
        if (!controller.signal.aborted && context === this.api.scopedContext())
          this.loaded.set(result);
      });
    });
  }

  protected dayText(days: number) {
    return this.t()(days === 1 ? 'stockAgesDay' : 'stockAgesDays').replace(
      '{days}',
      days.toLocaleString(this.preferences.locale()),
    );
  }

  protected show(queryParams: Record<string, string>) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }
}
