import {
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import { AssistantPanel } from './assistant-panel';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  LucideBanknote,
  LucideBoxes,
  LucideBuilding2,
  LucideCalculator,
  LucideCalendarClock,
  LucideCoins,
  LucideFactory,
  LucideList,
  LucideUser,
} from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ActionIcon } from './action-icon';
import { ArticleApi, isArticleId, salesOrderRead } from './article-api';
import { CompanyFunctionsSetting } from './company-functions';
import { calculationsRoute } from './calculation-list-api';
import {
  documentGrants,
  readDocument,
  readDocumentVersion,
} from './documents-api';
import { documentFailure, DocumentsContext } from './documents-context';
import { mailRecordLabel } from './mail-work-links';
import { FigureTiles } from './figure-tiles';
import type { Message } from './messages';
import { openPdfBlob, readOwnerPdf } from './owner-pdf';
import { costTiles, OrderCostsTable } from './order-costs';
import {
  orderCostGrants,
  readOrderCosts,
  type OrderCosts,
} from './order-costs-api';
import { OrderViews } from './order-views';
import { Preferences } from './preferences';
import type { ProcessStage } from './process-strip';
import {
  readStage,
  readTimeline,
  type OneStage,
  type Timeline,
  type TimelineAttachment,
} from './record-file-api';
import {
  RecordFile,
  type FileFact,
  type FileHint,
  type FileLink,
  type FileNextStep,
  type FileTab,
} from './record-file';
import { RecordLink } from './record-link';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { recordState, recordTitle, recordVariant } from './record-texts';
import { joinCompletions, timelineItems } from './record-timeline';
import { readSalesOrderDetail, salesOrdersRoute } from './sales-api';
import {
  receiptOrder,
  receivedAt,
  salesOrderBoardRoute,
  salesOrderFilePath,
  salesOrderStagePath,
  salesRecordRoute,
  salesStageIcon,
} from './sales-order-flow';
import { Feedback } from './ui';
import { Values } from './values';
import { OrderWorkSteps } from './work-steps';
import { workloadGrants } from './workload-api';

type SavedOrder = Extract<
  Awaited<ReturnType<typeof readSalesOrderDetail>>,
  { kind: 'found' }
>['order'];
type Part<T> = 'busy' | 'denied' | 'missing' | 'failed' | T;
const failure = (kind: string) =>
  kind === 'denied' || kind === 'missing' ? kind : 'failed';

/**
 * Order file (Auftragsakte, core#821): the generic record file filled
 * from Sales' order file (the merged timeline of the order and its linked
 * records), the order's stage and the saved order for facts and lines.
 */
@Component({
  selector: 'nabs-sales-order-file',
  imports: [
    RecordLink,
    ActionIcon,
    Feedback,
    FigureTiles,
    HlmButton,
    HlmTableImports,
    OrderCostsTable,
    OrderViews,
    OrderWorkSteps,
    RecordFile,
  ],
  template: `
    @let file = timeline();
    @if (problem(); as message) {
      <nabs-feedback [message]="t()(message)" />
      @if (message === 'salesOrderFileUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="retry()">
          <nabs-action-icon action="retry" />
          {{ t()('salesOrderFileRetry') }}
        </button>
      }
    } @else if (file === 'busy') {
      <div class="grid gap-3" aria-busy="true">
        <div class="h-10 w-80 animate-pulse rounded-md bg-muted"></div>
        <div class="h-12 animate-pulse rounded-md bg-muted"></div>
        <div class="h-96 animate-pulse rounded-lg bg-muted"></div>
      </div>
    } @else if (typeof file === 'object') {
      <nabs-record-file
        [title]="title()"
        [subtitle]="subtitle()"
        [crumbs]="crumbs"
        [status]="status()"
        [processLabel]="t()('salesNavigation')"
        [stages]="stages()"
        [current]="current()"
        [items]="items()"
        [incomplete]="incomplete()"
        [links]="links()"
        [facts]="facts()"
        [factsTitle]="t()('salesOrderFileFacts')"
        [factsAbove]="true"
        [hints]="hints()"
        [next]="next()"
        [tabs]="tabs()"
        (attachment)="open($event)"
      >
        <nabs-order-views views [orderId]="file.record.id" current="file" />
        @if (pdfProblem(); as message) {
          <nabs-feedback notice tone="error" [message]="t()(message)" />
        }
        @if (showsCosts() && costs() !== 'failed') {
          <div notice class="mb-(--section-gap)">
            @if (costs() === 'busy') {
              <div
                class="h-24 animate-pulse rounded-lg bg-muted"
                aria-busy="true"
              ></div>
            } @else {
              <nabs-figure-tiles
                [label]="t()('orderCosts')"
                [tiles]="costTiles()"
              />
            }
          </div>
        }
        @if (stageNotice(); as message) {
          <div notice class="flex flex-wrap items-center gap-2">
            <nabs-feedback [message]="t()(message)" />
            @if (message === 'salesOrderFileStatusFailed') {
              <button
                hlmBtn
                variant="outline"
                size="sm"
                type="button"
                (click)="retryStage()"
              >
                <nabs-action-icon action="retry" />
                {{ t()('salesOrderFileStatusRetry') }}
              </button>
            }
          </div>
        }
      </nabs-record-file>
    }
    <ng-template #lines>
      @let saved = order();
      @if (saved && typeof saved === 'object') {
        <div hlmTableContainer>
          <table hlmTable>
            <caption class="sr-only">
              {{
                t()('salesOrderFileLines')
              }}
            </caption>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh scope="col">{{ t()('sku') }}</th>
                <th hlmTh scope="col">{{ t()('name') }}</th>
                <th hlmTh scope="col" class="text-end">
                  {{ t()('salesOrderFileQuantity') }}
                </th>
                <th hlmTh scope="col" class="text-end">
                  {{
                    t()(
                      saved.pricesIncludeVat
                        ? 'quotationLineGross'
                        : 'quotationLineNet'
                    )
                  }}
                </th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (line of saved.lines; track $index) {
                <tr hlmTr>
                  <th hlmTd scope="row" class="font-mono font-normal">
                    <nabs-record-link kind="article" [ref]="line.sku">{{
                      line.sku
                    }}</nabs-record-link>
                  </th>
                  <td hlmTd>{{ line.name ?? '–' }}</td>
                  <td hlmTd class="text-end tabular-nums">
                    {{ format().quantity(line.pieces, line.unit) }}
                  </td>
                  <td hlmTd class="text-end tabular-nums">
                    {{
                      line.net ? format().money(line.net, saved.currency) : '–'
                    }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </ng-template>
    <ng-template #workSteps>
      @if (saved(); as order) {
        <nabs-order-work-steps [orderId]="order.id" />
      }
    </ng-template>
    <ng-template #costTable>
      @if (order(); as saved) {
        @if (typeof saved === 'object') {
          <nabs-order-costs [costs]="costs()" (retry)="retryCosts()" />
        }
      }
    </ng-template>
  `,
})
export class SalesOrderFile {
  private readonly api = inject(ArticleApi);
  private readonly documents = inject(DocumentsContext);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly orders = salesOrdersRoute;
  protected readonly crumbs = [
    { label: 'salesOrderList' as const, route: salesOrdersRoute },
    { label: 'salesOrderBoard' as const, route: salesOrderBoardRoute },
  ];
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly linesTemplate = viewChild<TemplateRef<unknown>>('lines');
  private readonly stepsTemplate = viewChild<TemplateRef<unknown>>('workSteps');
  private readonly functions = inject(CompanyFunctionsSetting);
  private readonly costsTemplate = viewChild<TemplateRef<unknown>>('costTable');

  private readonly access = computed(
    (): { error: Message } | { id: string; context: unknown } => {
      const id = this.params().get('orderId');
      const scope = recordLinkScope(this.query());
      if (!id || !isArticleId(id) || scope === 'invalid')
        return { error: 'recordScopeDenied' };
      if (!this.api.freshCredential()) return { error: 'salesOrderSignIn' };
      const error = recordScopeStatus(
        scope,
        this.api.grant(),
        this.api.grants(),
        salesOrderRead,
      );
      if (error) return { error };
      if (!this.api.canReadSales()) return { error: 'salesOrderFileDenied' };
      return { id: id.toLowerCase(), context: this.api.scopedContext() };
    },
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly attempt = signal(0);
  protected readonly timeline = signal<Part<Timeline>>('busy');
  protected readonly stage = signal<Part<OneStage>>('busy');
  protected readonly order = signal<Part<SavedOrder>>('busy');
  protected readonly pdfProblem = signal<Message | null>(null);

  constructor() {
    effect((onCleanup) => {
      this.costsAttempt();
      const id = this.saved()?.id;
      this.costs.set('busy');
      if (!id || !this.showsCosts()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readOrderCosts(id, {
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((read) => {
        if (!controller.signal.aborted)
          this.costs.set(read.kind === 'ok' ? read.value : 'failed');
      });
    });
    inject(AssistantPanel).about(() => {
      const order = this.order();
      return typeof order === 'object' && order.orderNumber
        ? {
            kind: 'sales-order',
            code: order.orderNumber,
            name: order.customer.name,
          }
        : null;
    });
    effect((onCleanup) => {
      this.attempt();
      const access = this.access();
      if (!('id' in access)) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const call = {
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      };
      const current = () =>
        !controller.signal.aborted && this.api.credentialStillCurrent();
      this.timeline.set('busy');
      this.stage.set('busy');
      this.order.set('busy');
      this.pdfProblem.set(null);
      // The three reads are independent; each part shows when it arrives.
      void readTimeline(salesOrderFilePath(access.id), call).then((result) => {
        if (current())
          this.timeline.set(
            result.kind === 'ok' ? result.value : failure(result.kind),
          );
      });
      this.loadStage(access.id, call, current);
      void readSalesOrderDetail(
        access.id,
        call.headers,
        controller.signal,
      ).then((result) => {
        if (current())
          this.order.set(
            result.kind === 'found' ? result.order : failure(result.kind),
          );
      });
    });
  }

  /** Costs start with the confirmed order, for who may see calculations. */
  protected readonly showsCosts = computed(() => {
    const held = this.api.grant()?.permissions ?? [];
    return (
      this.saved()?.status === 'confirmed' &&
      orderCostGrants.every((grant) => held.includes(grant))
    );
  });
  protected readonly costs = signal<OrderCosts | 'busy' | 'failed'>('busy');
  private readonly costsAttempt = signal(0);
  protected readonly costTiles = computed(() => {
    const costs = this.costs();
    return typeof costs === 'object'
      ? costTiles(costs, this.format(), this.t())
      : [];
  });

  protected retryCosts() {
    this.costsAttempt.update((count) => count + 1);
  }

  /** The status is the order's health; until Sales answers it is unknown,
   * never "no warning". */
  private loadStage(
    id: string,
    call: { headers: Record<string, string>; signal: AbortSignal },
    current: () => boolean,
  ) {
    this.stage.set('busy');
    void readStage(salesOrderStagePath(id), call).then((result) => {
      if (current())
        this.stage.set(
          result.kind === 'ok' ? result.value : failure(result.kind),
        );
    });
  }

  private stageRead: AbortController | null = null;
  protected retryStage() {
    const access = this.access();
    if (!('id' in access)) return;
    this.stageRead?.abort();
    const controller = new AbortController();
    this.stageRead = controller;
    this.loadStage(
      access.id,
      { headers: this.api.requestHeaders(), signal: controller.signal },
      () => !controller.signal.aborted && this.api.credentialStillCurrent(),
    );
  }

  protected readonly problem = computed((): Message | null => {
    const access = this.access();
    if ('error' in access) return access.error;
    const file = this.timeline();
    return file === 'denied'
      ? 'salesOrderFileDenied'
      : file === 'missing'
        ? 'salesOrderFileMissing'
        : file === 'failed'
          ? 'salesOrderFileUnavailable'
          : null;
  });
  /** The stage read alone failing leaves the file readable. Sales has no
   * stage for a cancelled order. */
  protected readonly stageNotice = computed((): Message | null => {
    if (this.cancelled()) return 'salesOrderFileCancelled';
    const stage = this.stage();
    return this.order() !== 'busy' &&
      (stage === 'failed' || stage === 'denied' || stage === 'missing')
      ? 'salesOrderFileStatusFailed'
      : null;
  });

  protected readonly saved = computed(() => {
    const order = this.order();
    return typeof order === 'object' ? order : null;
  });
  private readonly cancelled = computed(
    () => this.saved()?.status === 'cancelled',
  );
  private readonly item = computed(() => {
    const stage = this.stage();
    return typeof stage === 'object' ? stage.item : null;
  });
  private readonly locale = this.preferences.locale;

  protected readonly title = computed(() => {
    const file = this.timeline();
    const number =
      (typeof file === 'object' ? file.record.number : undefined) ??
      this.item()?.record.number ??
      this.t()('salesOrderFileDraft');
    return this.t()('salesOrderFileTitle').replace('{number}', number);
  });
  protected readonly subtitle = computed(() => {
    const order = this.saved();
    const item = this.item();
    const customer = order?.customer.name ?? item?.title;
    const article = order?.lines[0]?.name;
    return [customer, article].filter(Boolean).join(' · ') || undefined;
  });
  protected readonly status = computed(() => {
    const item = this.item();
    const t = this.t();
    const stage = this.stage();
    if (this.cancelled())
      return {
        severity: 'neutral' as const,
        label: t('salesStatusCancelled'),
      };
    if (stage === 'busy' || (!item && this.order() === 'busy'))
      return {
        severity: 'neutral' as const,
        label: t('salesOrderFileStatusLoading'),
      };
    if (stage === 'failed' || stage === 'denied' || stage === 'missing')
      return {
        severity: 'neutral' as const,
        label: t('salesOrderFileStatusUnknown'),
      };
    if (!item) return undefined;
    return {
      severity: item.severity,
      label: t(
        item.severity === 'blocked'
          ? 'recordStateBlocked'
          : item.severity === 'at_risk'
            ? 'recordStateAtRisk'
            : 'recordStateOk',
      ),
    };
  });
  protected readonly current = computed(() => this.item()?.stage ?? '');
  protected readonly stages = computed((): ProcessStage[] => {
    const stage = this.stage();
    if (typeof stage !== 'object') return [];
    const locale = this.locale();
    const at = stage.stages.findIndex(({ id }) => id === stage.item.stage);
    return stage.stages.map((step, index) => ({
      id: step.id,
      label: recordTitle(locale, { ...step, params: {} }),
      icon: salesStageIcon(step.id),
      // Nothing goes on in the last stage: who is there is done.
      ...(index < at ||
      (index === at && step.id === 'done' && stage.item.severity === 'ok')
        ? { state: 'done' as const }
        : index === at
          ? {
              state:
                stage.item.severity === 'blocked'
                  ? ('blocked' as const)
                  : stage.item.severity === 'at_risk'
                    ? ('at_risk' as const)
                    : ('current' as const),
            }
          : {}),
    }));
  });
  protected readonly items = computed(() => {
    const file = this.timeline();
    return typeof file === 'object'
      ? timelineItems(
          { ...file, entries: joinCompletions(file.entries, this.locale()) },
          this.locale(),
          salesRecordRoute(this.scopeQuery(), file),
        )
      : [];
  });
  protected readonly incomplete = computed(() => {
    const file = this.timeline();
    return typeof file === 'object' ? file.incomplete : [];
  });
  protected readonly links = computed((): FileLink[] => {
    const file = this.timeline();
    if (typeof file !== 'object') return [];
    const t = this.t();
    const locale = this.locale();
    const route = salesRecordRoute(this.scopeQuery(), file);
    const costs = this.costs();
    // The calculation belongs to the quotation the order comes from.
    const calculation =
      typeof costs === 'object' && costs.planned && costs.quotation;
    const receipts = file.links.filter(
      ({ record }) => record.kind === 'goods-receipt',
    ).length;
    const links: FileLink[] = file.links.map((link) => ({
      key: `${link.record.kind}:${link.record.id}`,
      kind: link.record.kind,
      label:
        link.record.number ??
        mailRecordLabel(t, { kind: link.record.kind, number: null }),
      detail: [
        link.record.number
          ? mailRecordLabel(t, { kind: link.record.kind, number: null })
          : null,
        link.record.kind === 'goods-receipt'
          ? receiptOrder(file, link.record.id)
          : null,
        // A second delivery of one purchase order has the same number.
        link.record.kind === 'goods-receipt' && receipts > 1
          ? receivedAt(file, link.record.id, this.format().instant)
          : null,
        link.state ? recordState(locale, link.state) : null,
      ]
        .filter(Boolean)
        .join(' · '),
      ...(route(link.record) ?? {}),
    }));
    return calculation
      ? [
          {
            key: 'calculation',
            icon: LucideCalculator,
            label: t('calculation'),
            detail: calculation.number ?? undefined,
            route: [calculationsRoute, calculation.id],
            queryParams: this.scopeQuery(),
          },
          ...links,
        ]
      : links;
  });
  protected readonly facts = computed((): FileFact[] => {
    const t = this.t();
    const format = this.format();
    const order = this.saved();
    const item = this.item();
    const due = order?.deliveryDate ?? item?.due;
    const pieces = order?.lines.every((line) => line.unit === 'EA')
      ? order.lines.reduce((sum, line) => sum + Number(line.pieces), 0)
      : null;
    return [
      ...(order && !order.internal
        ? [
            {
              label: t('customer'),
              icon: LucideBuilding2,
              value: order.customer.name,
              partnerId: order.customer.id,
            },
          ]
        : []),
      ...(due
        ? [
            {
              label: t('salesOrderFileDelivery'),
              icon: LucideCalendarClock,
              value: format.date(due),
            },
          ]
        : []),
      ...(pieces !== null
        ? [
            {
              label: t('salesOrderFileQuantity'),
              icon: LucideBoxes,
              value: format.quantity(String(pieces), 'EA'),
            },
          ]
        : []),
      ...(order && !order.internal
        ? [
            {
              label: format.priceLabel(
                'salesOrderFileValue',
                order.pricesIncludeVat,
              ),
              icon: LucideBanknote,
              value: format.money(order.total, order.currency),
            },
          ]
        : []),
      ...(item?.assignee?.name
        ? [
            {
              label: t('recordAssignee'),
              icon: LucideUser,
              value: item.assignee.name,
              person: true,
            },
          ]
        : []),
    ];
  });
  protected readonly hints = computed((): FileHint[] => {
    const item = this.item();
    const locale = this.locale();
    const file = this.timeline();
    // A late purchase order is what the person has to look at first.
    const linked = typeof file === 'object' ? file.links : [];
    const records = [
      ...linked.filter(({ record }) => record.kind === 'purchase-order'),
      ...linked.filter(({ record }) => record.kind !== 'purchase-order'),
    ].map(({ record }) => record);
    const route =
      typeof file === 'object'
        ? salesRecordRoute(this.scopeQuery(), file)
        : () => null;
    return (item?.reasons ?? [])
      .filter((reason) => reason.severity !== 'ok')
      .map((reason) => {
        const next = recordVariant(locale, reason, 'next');
        const text = recordTitle(locale, reason);
        const cause = records.find(
          ({ number }) => !!number && text.includes(number),
        );
        const link = cause && route(cause);
        return {
          severity: reason.severity as FileHint['severity'],
          text,
          ...(next ? { next } : {}),
          ...(cause && link
            ? {
                cause: {
                  label: mailRecordLabel(this.t(), {
                    kind: cause.kind,
                    number: cause.number ?? null,
                  }),
                  ...link,
                },
              }
            : {}),
        };
      });
  });
  /** Sales' next step; without it the hint card keeps the reasons' steps. */
  protected readonly next = computed((): FileNextStep | undefined => {
    const step = this.item()?.nextStep;
    if (!step) return undefined;
    const about = step.record;
    const link = about ? salesRecordRoute(this.scopeQuery())(about) : null;
    return {
      text: recordTitle(this.locale(), step),
      ...(about && link
        ? {
            label: mailRecordLabel(this.t(), {
              kind: about.kind,
              number: about.number ?? null,
            }),
            ...link,
          }
        : {}),
    };
  });
  protected readonly tabs = computed((): FileTab[] => {
    const template = this.linesTemplate();
    const costs = this.costsTemplate();
    const steps = this.stepsTemplate();
    const order = this.saved();
    if (!order) return [];
    return [
      ...(template
        ? [
            {
              id: 'lines',
              label: this.t()('salesOrderFileLines'),
              icon: LucideList,
              count: order.lines.length,
              template,
            },
          ]
        : []),
      ...(steps &&
      order.orderNumber &&
      this.functions.workload() &&
      this.api.grant()?.permissions.includes(workloadGrants.read)
        ? [
            {
              id: 'work-steps',
              label: this.t()('workSteps'),
              icon: LucideFactory,
              template: steps,
            },
          ]
        : []),
      ...(costs && this.showsCosts()
        ? [
            {
              id: 'costs',
              label: this.t()('orderCosts'),
              icon: LucideCoins,
              template: costs,
            },
          ]
        : []),
    ];
  });

  protected retry() {
    this.attempt.update((value) => value + 1);
  }

  /**
   * Files open through their owner with the reader's own token; a linked
   * document is saved from its current version through a download grant.
   */
  protected open(file: TimelineAttachment) {
    this.pdfProblem.set(null);
    if (file.documentId) {
      void this.download(file.documentId);
      return;
    }
    if (!file.href) return;
    void readOwnerPdf(
      file.href,
      this.api.requestHeaders(),
      new AbortController().signal,
    ).then((result) => {
      if (result.kind === 'ready') openPdfBlob(result.pdf);
      else this.pdfProblem.set('recordAttachmentFailed');
    });
  }

  private async download(documentId: string) {
    if (!this.documents.can(documentGrants.read, documentGrants.download)) {
      this.pdfProblem.set('documentsDenied');
      return;
    }
    const signal = AbortSignal.timeout(60000);
    const headers = this.documents.headers();
    const document = await readDocument(documentId, headers, signal);
    const version = document.ok
      ? await readDocumentVersion(
          documentId,
          document.value.current.version,
          headers,
          signal,
        )
      : document;
    const failure = version.ok
      ? await this.documents.save(version.value, signal)
      : documentFailure(version.status);
    if (failure) this.pdfProblem.set(failure);
  }
}
