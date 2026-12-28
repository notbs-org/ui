import type { ActionName } from './action-icon';
import { goodsReceiptRoute } from './goods-receipt-route';
import type { Message } from './messages';
import { ownerRead, type OwnerRead } from './owner-client';
import { salesOrdersRoute } from './sales-api';
import {
  decodeTask,
  taskLink,
  taskRecord,
  type WorkTask,
} from './workspace-tasks-api';

// "Heute" (Registry GET /v1/workspace/today): the task list's open items
// seen from one role's viewpoint, sorted by business impact. The default
// viewpoint follows the person's roles; they may switch.
export const todayPath = '/v1/workspace/today';

export const todayViews = [
  'management',
  'sales',
  'purchasing',
  'warehouse',
  'production',
] as const;
export type TodayView = (typeof todayViews)[number];

export interface TodayItem extends WorkTask {
  readonly impact: number;
}

export interface Today {
  readonly view: TodayView;
  readonly default: TodayView;
  readonly views: readonly TodayView[];
  readonly items: readonly TodayItem[];
  readonly incomplete: readonly string[];
}

const view = (value: unknown): value is TodayView =>
  typeof value === 'string' &&
  (todayViews as readonly string[]).includes(value);

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function decodeToday(body: unknown): Today | null {
  if (!object(body)) return null;
  const { items, views, incomplete } = body;
  if (
    !view(body['view']) ||
    !view(body['default']) ||
    !Array.isArray(views) ||
    !views.length ||
    !views.every(view) ||
    !Array.isArray(items) ||
    !Array.isArray(incomplete) ||
    !incomplete.every((entry) => typeof entry === 'string')
  )
    return null;
  const decoded: TodayItem[] = [];
  for (const entry of items as unknown[]) {
    if (!object(entry)) return null;
    const impact = entry['impact'];
    const task = decodeTask({ ...entry, shared: false });
    if (!task || typeof impact !== 'number' || !Number.isInteger(impact))
      return null;
    decoded.push({ ...task, impact });
  }
  return {
    view: body['view'],
    default: body['default'],
    views: views as TodayView[],
    items: decoded,
    incomplete: incomplete as string[],
  };
}

export function readToday(
  selected: TodayView | null,
  call: { headers: Record<string, string>; signal: AbortSignal },
): Promise<OwnerRead<Today>> {
  return ownerRead(
    selected ? `${todayPath}?view=${selected}` : todayPath,
    { ...call, credentials: 'omit', timeout: 20000 },
    decodeToday,
  );
}

/** The next step of an item: what the button says, its symbol and where it
 * opens. Unknown kinds open their record. */
export interface TodayStep {
  readonly label: Message;
  readonly icon: ActionName;
  readonly route: string[];
  readonly queryParams: Record<string, string>;
  readonly fragment?: string;
}

const steps: Record<string, { label: Message; icon: ActionName }> = {
  'mail-new': { label: 'todayStep_mail', icon: 'mail' },
  'mailbox-failing': { label: 'todayStep_mailbox', icon: 'mail' },
  'supplier-confirmation-mail': { label: 'todayStep_apply', icon: 'confirm' },
  'quotation-issue': { label: 'todayStep_issue', icon: 'send' },
  'quotation-customer': { label: 'chooseCustomer', icon: 'choose' },
  'quotation-convert': { label: 'todayStep_convert', icon: 'create' },
  'note-reminder': { label: 'todayStep_reminder', icon: 'open' },
  'quotation-follow-up': { label: 'todayStep_followUp', icon: 'reply' },
  'sales-order-confirm': { label: 'todayStep_confirm', icon: 'confirm' },
  'sales-order-blocked': { label: 'todayStep_resolve', icon: 'open' },
  'sales-order-at-risk': { label: 'todayStep_date', icon: 'deliveryDate' },
  'sales-order-ship': { label: 'todayStep_ship', icon: 'dispatch' },
  'purchase-order-unconfirmed': { label: 'todayStep_record', icon: 'waiting' },
  'purchase-order-overdue': { label: 'todayStep_chase', icon: 'late' },
  'goods-receipt-expected': { label: 'todayStep_receive', icon: 'receive' },
  'supplier-invoice-check': { label: 'todayStep_check', icon: 'review' },
  'supplier-invoice-overdue': { label: 'todayStep_pay', icon: 'payment' },
  'sales-invoice-overdue': { label: 'todayStep_payment', icon: 'invoice' },
  'recurring-invoice-due': { label: 'todayStep_invoice', icon: 'invoice' },
  reorder: { label: 'todayStep_reorder', icon: 'reorder' },
  'service-case': { label: 'todayStep_service', icon: 'service' },
  'assembly-order-complete': { label: 'todayStep_assemble', icon: 'assemble' },
};

export function todayStep(
  task: WorkTask,
  scope: Record<string, string> | null,
): TodayStep | null {
  if (!scope) return null;
  const step = steps[task.kind] ?? { label: 'todayStep_open', icon: 'open' };
  const { id } = task.record;
  switch (task.kind) {
    case 'sales-order-ship':
      return {
        ...step,
        route: [salesOrdersRoute, id],
        queryParams: scope,
        fragment: 'sales-order-shipping',
      };
    case 'sales-order-confirm':
      return { ...step, route: [salesOrdersRoute, id], queryParams: scope };
    case 'goods-receipt-expected':
      return { ...step, route: [goodsReceiptRoute, id], queryParams: scope };
  }
  const link = taskLink(taskRecord(task), scope);
  return link ? { ...step, ...link } : null;
}
