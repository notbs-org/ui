import { Component, computed, effect, inject, signal } from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordBoard, type BoardView } from './record-board';
import { readBoard, type Board, type RecordStage } from './record-file-api';
import { recordTitle } from './record-texts';
import { recordScopeQuery } from './record-links';
import {
  salesOrderBoardPath,
  salesOrderCard,
  salesStageIcon,
} from './sales-order-flow';
import { Feedback, PageHeading } from './ui';
import { incompleteNotice } from './record-incomplete';

type Due = 'all' | 'today' | 'week' | 'month';
type Area =
  'all' | 'sales' | 'purchasing' | 'assembly' | 'warehouse' | 'finance';

/** Who has to act on an order that is at risk or blocked, from the reasons
 * Sales gives: supply reasons are Purchasing's, except for what the company
 * assembles itself, a late order in the shipment stage is the warehouse's, an
 * overdue invoice is Finance's, any other late order Sales'. */
export function heldUpBy(item: RecordStage): ReadonlySet<Area> {
  const areas = new Set<Area>();
  const next = item.nextStep;
  const assembled =
    next?.key === 'sales-order.next.assemble-part' ||
    next?.key === 'sales-order.next.build-part';
  for (const reason of item.reasons) {
    switch (reason.key) {
      case 'sales-order.reason.missing-parts':
        if (assembled) areas.add('assembly');
        // The next step names one part; the others may have to be bought.
        if (!assembled || next.params['more_parts'] !== '0')
          areas.add('purchasing');
        break;
      case 'sales-order.reason.purchase-overdue':
      case 'sales-order.reason.supply-after-due':
      case 'sales-order.reason.draft-after-due':
        areas.add('purchasing');
        break;
      // A supplier confirmed a part late, or the company builds it itself.
      case 'sales-order.reason.assembly-after-due':
        areas.add(reason.params['own_build'] ? 'assembly' : 'purchasing');
        break;
      case 'sales-order.reason.work-after-due':
        areas.add('assembly');
        break;
      case 'sales-order.reason.late':
        areas.add(item.stage === 'shipment' ? 'warehouse' : 'sales');
        break;
      case 'sales-order.reason.invoice-overdue':
        areas.add('finance');
        break;
    }
  }
  return areas;
}
const dueDays: Record<Exclude<Due, 'all'>, number> = {
  today: 0,
  week: 7,
  month: 30,
};

/**
 * Order flow (Auftragsdurchlauf): every open customer order in its stage,
 * with the orders at risk or blocked and why. Read-only: a card opens the
 * order file; state changes stay actions on the order (ui#520).
 */
@Component({
  selector: 'nabs-sales-order-board',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmLabel,
    HlmNativeSelectImports,
    PageHeading,
    RecordBoard,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('salesOrderBoard')"
      [crumbs]="crumbs"
      [subtitle]="subtitle()"
    />
    @let state = read();
    @if (problem(); as message) {
      <nabs-feedback [message]="t()(message)" />
      @if (message === 'salesOrderBoardUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="retry()">
          <nabs-action-icon action="retry" />
          {{ t()('salesOrderBoardRetry') }}
        </button>
      }
    } @else if (state === 'busy') {
      <div class="grid grid-cols-5 gap-3" aria-busy="true">
        @for (column of [1, 2, 3, 4, 5]; track column) {
          <div class="h-64 animate-pulse rounded-lg bg-muted"></div>
        }
      </div>
    } @else if (state !== 'denied' && state !== 'failed') {
      @if (state.incomplete.length || state.truncated) {
        <nabs-feedback [message]="notice(state)" />
      }
      <nabs-board
        [label]="t()('salesOrderBoard')"
        [columns]="columns()"
        [cards]="cards()"
        [summary]="state.summary"
        [(view)]="view"
      >
        <div filters class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div class="flex items-center gap-2">
            <label hlmLabel class="whitespace-nowrap" for="order-board-due">{{
              t()('salesOrderBoardDue')
            }}</label>
            <hlm-native-select
              selectId="order-board-due"
              size="sm"
              class="min-w-40"
              [value]="due()"
              (valueChange)="due.set($any($event) ?? 'all')"
            >
              @for (option of dueOptions; track option.value) {
                <option hlmNativeSelectOption [value]="option.value">
                  {{ t()(option.label) }}
                </option>
              }
            </hlm-native-select>
          </div>
          <div class="flex items-center gap-2">
            <label hlmLabel class="whitespace-nowrap" for="order-board-area">{{
              t()('orderFlowHeldUpBy')
            }}</label>
            <hlm-native-select
              selectId="order-board-area"
              size="sm"
              class="min-w-40"
              [value]="area()"
              (valueChange)="area.set($any($event) ?? 'all')"
            >
              @for (option of areaOptions; track option.value) {
                <option hlmNativeSelectOption [value]="option.value">
                  {{ t()(option.label) }}
                </option>
              }
            </hlm-native-select>
          </div>
        </div>
      </nabs-board>
    }
  `,
})
export class SalesOrderBoard {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  // A top-level page of its own: no parent list.
  protected readonly crumbs = [];
  protected readonly view = signal<BoardView>('board');
  protected readonly due = signal<Due>('all');
  protected readonly area = signal<Area>('all');
  protected readonly areaOptions: { value: Area; label: Message }[] = [
    { value: 'all', label: 'orderFlowHeldUpByAll' },
    { value: 'sales', label: 'orderFlowAreaSales' },
    { value: 'purchasing', label: 'orderFlowAreaPurchasing' },
    { value: 'assembly', label: 'orderFlowAreaAssembly' },
    { value: 'warehouse', label: 'orderFlowAreaWarehouse' },
    { value: 'finance', label: 'orderFlowAreaFinance' },
  ];
  /** The orders the area filter keeps. */
  private readonly items = computed(() => {
    const state = this.read();
    if (typeof state !== 'object') return [];
    const area = this.area();
    return area === 'all'
      ? state.items
      : state.items.filter((item) => heldUpBy(item).has(area));
  });
  protected readonly dueOptions: { value: Due; label: Message }[] = [
    { value: 'all', label: 'salesOrderBoardDueAll' },
    { value: 'today', label: 'salesOrderBoardDueToday' },
    { value: 'week', label: 'salesOrderBoardDueWeek' },
    { value: 'month', label: 'salesOrderBoardDueMonth' },
  ];
  private readonly attempt = signal(0);
  protected readonly read = signal<'busy' | 'denied' | 'failed' | Board>(
    'busy',
  );
  private readonly scope = computed(() => recordScopeQuery(this.api.grant()));

  protected readonly problem = computed((): Message | null => {
    if (!this.api.freshCredential()) return 'salesOrderSignIn';
    if (!this.api.canReadSales()) return 'salesOrderBoardDenied';
    const state = this.read();
    return state === 'denied'
      ? 'salesOrderBoardDenied'
      : state === 'failed'
        ? 'salesOrderBoardUnavailable'
        : null;
  });
  protected readonly subtitle = computed(() => {
    const state = this.read();
    return typeof state === 'object'
      ? this.t()(
          this.items().length === 1
            ? 'salesOrderBoardOne'
            : 'salesOrderBoardCount',
        ).replace('{count}', String(this.items().length))
      : undefined;
  });
  protected readonly columns = computed(() => {
    const state = this.read();
    const locale = this.preferences.locale();
    const items = this.items();
    const filtered = this.area() !== 'all';
    return typeof state === 'object'
      ? state.columns.map((column) => ({
          id: column.id,
          label: recordTitle(locale, { ...column, params: {} }),
          icon: salesStageIcon(column.id),
          count: filtered
            ? items.filter((item) => item.stage === column.id).length
            : column.count,
        }))
      : [];
  });
  protected readonly cards = computed(() => {
    const state = this.read();
    const locale = this.preferences.locale();
    const t = this.t();
    const scope = this.scope();
    return typeof state === 'object'
      ? this.items().map((item) => salesOrderCard(item, locale, t, scope))
      : [];
  });

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const due = this.due();
      const allowed = this.api.freshCredential() && this.api.canReadSales();
      this.api.scopedContext();
      if (!allowed) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.read.set('busy');
      const query = new URLSearchParams();
      if (due !== 'all') {
        const until = new Date();
        until.setDate(until.getDate() + dueDays[due]);
        query.set('due_to', until.toISOString().slice(0, 10));
      }
      const path = query.size
        ? `${salesOrderBoardPath}?${query}`
        : salesOrderBoardPath;
      void readBoard(path, {
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((result) => {
        if (controller.signal.aborted || !this.api.credentialStillCurrent())
          return;
        this.read.set(
          result.kind === 'ok'
            ? result.value
            : result.kind === 'denied'
              ? 'denied'
              : 'failed',
        );
      });
    });
  }

  protected retry() {
    this.attempt.update((value) => value + 1);
  }
  protected notice(board: Board) {
    const t = this.t();
    return [
      incompleteNotice(t, board.incomplete, this.api.grant()?.permissions),
      board.truncated ? t('recordBoardTruncated') : '',
    ]
      .filter(Boolean)
      .join(' ');
  }
}
