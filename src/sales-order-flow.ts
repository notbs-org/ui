import type { Type } from '@angular/core';
import {
  LucideCircleCheck,
  LucideClipboardList,
  LucideFactory,
  LucideInbox,
  LucideReceipt,
  LucideShoppingCart,
  LucideTruck,
  LucideWallet,
  LucideWorkflow,
} from '@lucide/angular';
import { mailRecordLink } from './mail-work-links';
import type { Message } from './messages';
import type { RecordStage, Timeline } from './record-file-api';
import type { RecordRoute } from './record-timeline';
import {
  recordAmount,
  recordTitle,
  recordVariant,
  type RecordLocale,
} from './record-texts';
import type { BoardCardView } from './record-board';
import { salesOrdersRoute } from './sales-api';
import { assemblyOrdersRoute } from './assembly-order-api';
import { goodsReceiptRoute } from './goods-receipt-route';

// The customer order adapter of the generic board and file (core#821,
// ui#520): where Sales serves them, how a stage looks and where a
// linked record opens. Stages and their order come from Sales.
export const salesOrderBoardRoute = '/order-flow';
export const salesOrderFileSegment = 'file';
export const salesOrderBoardPath = '/v1/sales/board/sales-order';
export const salesOrderStagePath = (id: string) =>
  `/v1/sales/stage/sales-order/${encodeURIComponent(id)}`;
export const salesOrderFilePath = (id: string) =>
  `/v1/sales/orders/${encodeURIComponent(id)}/file`;

const stageIcons: Record<string, Type<unknown>> = {
  received: LucideInbox,
  procurement: LucideShoppingCart,
  production: LucideFactory,
  inspection: LucideClipboardList,
  shipment: LucideTruck,
  invoicing: LucideReceipt,
  payment: LucideWallet,
  done: LucideCircleCheck,
};
/** A stage Sales reports later without its own icon here still shows. */
export const salesStageIcon = (id: string) => stageIcons[id] ?? LucideWorkflow;

/** Linked records open on their own pages, in the verified scope. A goods
 * receipt opens at its purchase order, which `file` names. */
export const salesRecordRoute =
  (
    scope: Record<string, string> | undefined,
    file?: Pick<Timeline, 'entries'>,
  ): RecordRoute =>
  (record) => {
    if (scope && record.kind === 'assembly-order')
      return { route: [assemblyOrdersRoute, record.id], queryParams: scope };
    if (scope && record.kind === 'goods-receipt') {
      const order = receiptOrder(file, record.id);
      return order
        ? { route: [goodsReceiptRoute, order, record.id], queryParams: scope }
        : null;
    }
    return mailRecordLink({ ...record, number: record.number ?? null }, scope);
  };

const receiptEntry = (
  file: Pick<Timeline, 'entries'> | undefined,
  receipt: string,
) =>
  file?.entries.find(
    ({ record }) => record.kind === 'goods-receipt' && record.id === receipt,
  );

/** When the goods receipt was booked. */
export const receivedAt = (
  file: Pick<Timeline, 'entries'>,
  receipt: string,
  format: (instant: string) => string,
) => {
  const at = receiptEntry(file, receipt)?.at;
  return at ? format(at) : null;
};

/** The number of the purchase order a goods receipt in the file belongs to. */
export const receiptOrder = (
  file: Pick<Timeline, 'entries'> | undefined,
  receipt: string,
) =>
  receiptEntry(file, receipt)?.refs.find(
    ({ kind }) => kind === 'order-purchase-order',
  )?.number;

const progressLabels: Record<string, Message> = {
  procurement: 'salesOrderProgressParts',
  production: 'salesOrderProgressParts',
  shipment: 'salesOrderProgressShipped',
};

/** A Sales board item as a card that opens the order file. */
export function salesOrderCard(
  item: RecordStage,
  locale: RecordLocale,
  t: (key: Message) => string,
  scope: Record<string, string> | undefined,
): BoardCardView {
  const reasons = item.reasons.map((reason) => recordTitle(locale, reason));
  const first = item.reasons[0];
  // Nothing shipped yet: the count is of parts that are ready.
  const parts = item.progress && item.progress.done === item.progress.total;
  const label = parts ? 'salesOrderProgressParts' : progressLabels[item.stage];
  return {
    id: item.record.id,
    number: item.record.number ?? t('salesOrderFileDraft'),
    title: item.title,
    ...(item.subtitle ? { subtitle: recordAmount(locale, item.subtitle) } : {}),
    stage: item.stage,
    severity: item.severity,
    ...(first
      ? { badge: recordVariant(locale, first, 'short') ?? reasons[0] }
      : {}),
    reasons,
    ...(item.progress
      ? {
          progress: {
            ...item.progress,
            ...(label ? { label: t(label) } : {}),
          },
        }
      : {}),
    ...(item.due ? { due: item.due } : {}),
    ...(item.dueUnchecked ? { dueUnchecked: true } : {}),
    ...(item.assignee?.name ? { assignee: item.assignee.name } : {}),
    route: [salesOrdersRoute, item.record.id, salesOrderFileSegment],
    ...(scope ? { queryParams: scope } : {}),
    timeline: item.file,
  };
}
