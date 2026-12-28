import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  bomExplorerRoute,
  bomReadGrant,
  readBomDetail,
} from './bom-explorer-api';
import { BusinessDocuments } from './business-documents';
import { documentReadGrant } from './documents-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { exact } from './part-quantity';
import { articleLink, RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { RecordList, type RecordColumn } from './record-list';
import {
  bookStockRun,
  stockRunCompletion,
  stockRunGrants,
  stockRunPosting,
  stockRunsRoute,
  type MissingInput,
  type StockRunPosting,
} from './stock-run-api';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { Values } from './values';
import {
  readWarehouseLayout,
  warehouseGrants,
  warehouseRoute,
} from './warehouse-api';

interface Used {
  sku: string;
  revision: string | null;
  name: string;
  unit: string;
  used: number;
  expected: number | null;
}

// One production run: what was built from what, and whether its stock is
// booked. The booking can be repeated until it succeeds; it counts once.
@Component({
  selector: 'nabs-stock-run-detail',
  imports: [
    ArticleVersionBadge,
    RecordLink,
    ActionIcon,
    BusinessDocuments,
    Feedback,
    HlmButtonImports,
    HlmCardImports,
    ListPanel,
    PageHeading,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading
      [title]="bom()?.name ?? completion()?.sku ?? t()('stockRun')"
      [subtitle]="
        completion()
          ? completion()?.sku + ' ' + completion()?.revision
          : undefined
      "
      [crumbs]="crumbs()"
    >
      @if (posting()) {
        <nabs-status-label headingStatus tone="success">{{
          t()('stockRunPosted')
        }}</nabs-status-label>
      } @else if (unbooked()) {
        <nabs-status-label headingStatus tone="warning">{{
          t()('stockRunUnposted')
        }}</nabs-status-label>
      }
      @if (completion(); as run) {
        <a
          hlmBtn
          variant="outline"
          class="no-underline"
          [routerLink]="[runs]"
          [queryParams]="again(run)"
          ><nabs-action-icon action="assemble" />{{ t()('stockRunAgain') }}</a
        >
      }
    </nabs-page-heading>
    <div class="grid min-w-0 gap-(--section-gap)">
      @if (reading()) {
        <nabs-feedback [message]="t()('busy')" />
      } @else if (failure(); as message) {
        <nabs-feedback tone="error" [message]="t()(message)" />
        <div>
          <button hlmBtn variant="outline" type="button" (click)="reload()">
            <nabs-action-icon action="retry" />{{ t()('stockRunReadAgain') }}
          </button>
        </div>
      }
      @if (!posting() && (unbooked() || notice())) {
        <section hlmCard aria-labelledby="run-booking">
          <div hlmCardHeader>
            <h2 hlmCardTitle id="run-booking">
              {{ t()('stockRunUnposted') }}
            </h2>
            <p hlmCardDescription>{{ t()('stockRunUnpostedHint') }}</p>
          </div>
          <div hlmCardContent class="grid gap-3">
            @if (busy()) {
              <nabs-feedback [message]="t()('stockRunBooking')" />
            } @else if (notice(); as message) {
              <nabs-feedback tone="error" [message]="t()(message)" />
            }
            @if (missing().length) {
              <ul class="m-0 ps-4">
                @for (part of missing(); track part.sku) {
                  <li>
                    {{ name(part.sku) }}
                    <bdi class="font-mono text-xs"
                      ><nabs-record-link kind="article" [ref]="part.sku">{{
                        part.sku
                      }}</nabs-record-link
                      ><nabs-article-version [label]="part.revision" /></bdi
                    >: {{ lacks(part) }}
                  </li>
                }
              </ul>
            }
            @if (canPost()) {
              <div>
                <button
                  hlmBtn
                  type="button"
                  [disabled]="busy()"
                  (click)="book()"
                >
                  <nabs-action-icon action="finish" />{{
                    t()(notice() ? 'stockRunPostAgain' : 'stockRunPost')
                  }}
                </button>
              </div>
            } @else {
              <p class="m-0">{{ t()('stockRunPostReadOnly') }}</p>
            }
          </div>
        </section>
      }
      @if (completion(); as run) {
        <section hlmCard aria-labelledby="run-facts">
          <div hlmCardHeader>
            <h2 hlmCardTitle id="run-facts">{{ t()('stockRunOutput') }}</h2>
          </div>
          <div hlmCardContent>
            <dl
              class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
            >
              <dt>{{ t()('stockRunGood') }}</dt>
              <dd class="tabular-nums">
                <strong>{{ format().quantity(run.good_output, 'EA') }}</strong>
              </dd>
              @if (run.unexplained_shortfall !== '0') {
                <dt>{{ t()('stockRunPlanned') }}</dt>
                <dd class="tabular-nums">
                  {{ format().quantity(run.planned_output, 'EA') }}
                </dd>
              }
              @if (run.recorded_at; as at) {
                <dt>{{ t()('stockRunReported') }}</dt>
                <dd>{{ format().instant(at) }}</dd>
              }
              @if (posting(); as saved) {
                <dt>{{ t()('stockRunPosted') }}</dt>
                <dd>{{ format().instant(saved.posted_at) }}</dd>
              }
              @if (place(); as label) {
                <dt>{{ t()('stockRunBin') }}</dt>
                <dd>{{ label }}</dd>
              }
              @if (allowed(bomGrant)) {
                <dt>{{ t()('bomRevision') }}</dt>
                <dd>
                  <a
                    [routerLink]="[bomRoute, run.sku, run.revision]"
                    [queryParams]="scope()"
                    >{{ run.sku }} <nabs-article-version [label]="run.revision"
                  /></a>
                </dd>
              }
              @if (run.version; as version) {
                <dt>{{ t()('stockRunVersion') }}</dt>
                <dd><nabs-article-version [label]="version" /></dd>
              }
              @if (posting() && allowed(journalGrant)) {
                <dt>{{ t()('warehouseJournal') }}</dt>
                <dd>
                  <a
                    [routerLink]="[warehouseRoute, run.warehouse_id]"
                    [queryParams]="scope()"
                    fragment="warehouse-journal"
                    >{{ t()('stockRunJournalLink') }}</a
                  >
                </dd>
              }
            </dl>
          </div>
        </section>
      }
      @if (used(); as rows) {
        <section
          nabsListPanel
          headingId="run-used"
          aria-labelledby="run-used"
          [title]="t()('stockRunUsed')"
        >
          <nabs-record-list
            listId="stock-run-used"
            [caption]="t()('stockRunUsed')"
            [hideCaption]="true"
            [columns]="columns()"
            [rows]="rows"
            [key]="key"
          />
        </section>
      }
      @if (canReadDocuments() && completion()) {
        <nabs-business-documents
          kind="stock-run-completion"
          [entityId]="id()"
          [scope]="documentScope()"
        />
      }
    </div>
  `,
})
export class StockRunDetail {
  readonly id = input.required<string>();
  /** Reported a moment ago: book it without another click. */
  readonly bookNow = input(false);
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly documentScope = computed(() => this.api.grant());
  protected readonly canReadDocuments = computed(() =>
    this.allowed(documentReadGrant),
  );
  private readonly lifetime = new AbortController();
  private readonly context = this.api.scopedContext();
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  protected readonly runs = stockRunsRoute;
  protected readonly warehouseRoute = warehouseRoute;
  protected readonly bomRoute = bomExplorerRoute;
  protected readonly bomGrant = bomReadGrant;
  protected readonly journalGrant = warehouseGrants.journal;
  protected readonly crumbs = computed(() => [
    {
      label: 'stockRuns' as const,
      route: stockRunsRoute,
      queryParams: this.scope(),
    },
  ]);
  private readonly headers = computed(() => this.api.requestHeaders());
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly missing = signal<MissingInput[]>([]);
  private readonly booked = signal<StockRunPosting | null>(null);

  private readonly completionRead = resource({
    params: () =>
      this.allowed(stockRunGrants.read)
        ? { id: this.id(), headers: this.headers() }
        : undefined,
    loader: ({ params, abortSignal }) =>
      stockRunCompletion(params.id, params.headers, abortSignal),
  });
  private readonly postingRead = resource({
    params: () =>
      this.allowed(stockRunGrants.posting)
        ? { id: this.id(), headers: this.headers() }
        : undefined,
    loader: ({ params, abortSignal }) =>
      stockRunPosting(params.id, params.headers, abortSignal),
  });
  protected readonly completion = computed(() => {
    const result = this.completionRead.value();
    return result?.kind === 'ok' ? result.value : null;
  });
  protected readonly posting = computed(() => {
    const result = this.postingRead.value();
    return result?.kind === 'ok' ? result.value : this.booked();
  });
  protected readonly reading = computed(
    () => this.completionRead.isLoading() || this.postingRead.isLoading(),
  );
  /** Inventory answered: there is no booking of this run yet. */
  protected readonly unbooked = computed(
    () => !!this.completion() && this.postingRead.value()?.kind === 'missing',
  );
  protected readonly failure = computed((): Message | null => {
    const run = this.completionRead.value();
    const posting = this.postingRead.value();
    if (run && run.kind !== 'ok' && !(run.kind === 'denied' && this.posting()))
      return run.kind === 'missing'
        ? 'stockRunNoCompletion'
        : run.kind === 'denied'
          ? 'stockRunDenied'
          : 'stockRunReadFailed';
    // Not knowing whether it is booked is not the same as "not booked".
    return posting &&
      posting.kind !== 'ok' &&
      posting.kind !== 'missing' &&
      !this.booked()
      ? 'stockRunPostingUnknown'
      : null;
  });
  private readonly basis = resource({
    params: () => {
      const run = this.completion();
      return run && this.allowed(bomReadGrant)
        ? { pin: run, headers: this.headers() }
        : undefined;
    },
    loader: ({ params, abortSignal: signal }) =>
      readBomDetail(
        {
          headers: params.headers,
          signal,
          current: () => this.current(),
        },
        params.pin,
      ),
  });
  protected readonly bom = computed(() => {
    const result = this.basis.value();
    return result && 'value' in result ? result.value : null;
  });
  private readonly layout = resource({
    params: () => {
      const run = this.completion();
      return run && this.allowed(warehouseGrants.layout)
        ? { id: run.warehouse_id, headers: this.headers() }
        : undefined;
    },
    loader: ({ params, abortSignal }) =>
      readWarehouseLayout(params.id, params.headers, abortSignal),
  });
  protected readonly place = computed(() => {
    const layout = this.layout.value();
    const id = this.completion()?.location_id;
    if (layout?.kind !== 'ok') return null;
    const bin = layout.value.locations.find((row) => row.id === id);
    return bin ? `${layout.value.warehouse.name} / ${bin.name}` : null;
  });
  protected readonly canPost = computed(
    () =>
      this.allowed(stockRunGrants.read) &&
      this.allowed(stockRunGrants.posting) &&
      this.allowed(stockRunGrants.post),
  );
  protected readonly key = (row: Used) => row.sku;
  protected readonly used = computed((): Used[] | null => {
    const run = this.completion();
    const inputs =
      run?.inputs ??
      this.posting()
        ?.movements.filter((row) => row.quantity.startsWith('-'))
        .map((row) => ({ ...row, quantity: row.quantity.slice(1) }));
    return (
      inputs?.map(({ sku, revision, quantity, unit }) => {
        const line = this.bom()?.lines.find((row) => row.sku === sku);
        return {
          sku,
          revision,
          name: line?.name ?? sku,
          unit,
          used: Number(quantity),
          expected:
            run && line
              ? exact(Number(line.quantity) * Number(run.planned_output))
              : null,
        };
      }) ?? null
    );
  });
  protected readonly columns = computed((): RecordColumn<Used>[] => {
    const t = this.t();
    const amount = (value: number, unit?: string) =>
      this.format().quantity(`${value}`, unit);
    return [
      {
        key: 'article',
        label: t('goodsReceiptArticle'),
        header: true,
        wrap: true,
        summary: 'title',
        value: (row) => `${row.name} · ${row.sku}`,
        version: (row) => row.revision,
        part: (row) => (row.revision ? 'assembly' : 'part'),
        link: (row) => articleLink(this.api.grant(), row.sku),
      },
      ...(this.bom()
        ? [
            {
              key: 'expected',
              label: t('stockRunExpected'),
              numeric: true,
              value: (row: Used) =>
                row.expected === null ? '' : amount(row.expected, row.unit),
            },
          ]
        : []),
      {
        key: 'used',
        label: t('stockRunMeasured'),
        numeric: true,
        summary: 'figure',
        value: (row) => {
          const extra =
            row.expected === null ? 0 : exact(row.used - row.expected);
          const note = extra
            ? ` (${t(extra > 0 ? 'stockRunMore' : 'stockRunLess').replace('{count}', amount(Math.abs(extra), row.unit === 'EA' ? undefined : row.unit))})`
            : '';
          return amount(row.used, row.unit) + note;
        },
      },
    ];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect(() => {
      if (this.bookNow() && this.canPost()) untracked(() => void this.book());
    });
  }

  protected allowed(permission: string) {
    return this.api.grant()?.permissions.includes(permission) === true;
  }

  protected again(run: { sku: string; revision: string }) {
    return { ...this.scope(), sku: run.sku, revision: run.revision };
  }

  protected name(sku: string) {
    return this.bom()?.lines.find((row) => row.sku === sku)?.name ?? '';
  }

  protected lacks(part: MissingInput) {
    const { quantity } = this.format();
    return this.t()('stockRunLacks')
      .replace('{needed}', quantity(part.needed, part.unit))
      .replace('{free}', quantity(part.free, part.unit));
  }

  protected reload() {
    this.completionRead.reload();
    this.postingRead.reload();
  }

  protected async book() {
    if (this.busy() || this.posting() || !this.current()) return;
    this.busy.set(true);
    this.notice.set(null);
    this.missing.set([]);
    const result = await bookStockRun(
      this.id(),
      this.headers(),
      this.lifetime.signal,
    );
    if (!this.current()) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.booked.set(result.value);
      return;
    }
    if (result.kind === 'short') this.missing.set(result.missing);
    this.notice.set(
      result.kind === 'short'
        ? 'stockRunShort'
        : result.kind === 'denied'
          ? 'stockRunDenied'
          : result.kind === 'refused'
            ? 'stockRunPostConflict'
            : 'stockRunPostUncertain',
    );
  }

  private current() {
    return (
      !this.lifetime.signal.aborted &&
      this.context === this.api.scopedContext() &&
      this.api.credentialStillCurrent()
    );
  }
}
