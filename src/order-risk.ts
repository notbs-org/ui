import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideOctagonExclamationPoint,
  LucideTriangleExclamationPoint,
} from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { RecordIcon } from './record-icon';
import { ArticleApi, salesOrderRead } from './article-api';
import { assemblyOrdersRoute } from './assembly-order-api';
import { mailRecordLabel, mailRecordLink } from './mail-work-links';
import type { Message } from './messages';
import { Preferences } from './preferences';
import {
  readStage,
  type RecordRef,
  type RecordStage,
  type StageReason,
} from './record-file-api';
import { recordScopeQuery } from './record-links';
import { recordTitle } from './record-texts';
import { heldUpBy } from './sales-order-board';
import { salesOrderStagePath } from './sales-order-flow';

/** Where a record named as evidence opens, in the verified scope. */
export function evidenceLink(
  ref: Pick<RecordRef, 'kind' | 'id' | 'number'>,
  scope: Record<string, string> | null | undefined,
): { route: string[]; queryParams: Record<string, string> } | null {
  if (!scope) return null;
  if (ref.kind === 'assembly-order')
    return { route: [assemblyOrdersRoute, ref.id], queryParams: scope };
  if (ref.kind === 'article')
    return { route: ['/products', ref.id], queryParams: scope };
  return mailRecordLink({ ...ref, number: ref.number ?? null }, scope);
}

/** A purchase order, whether one order or the stock asked for it. */
export const isPurchaseOrder = ({ kind }: Pick<RecordRef, 'kind'>) =>
  kind === 'purchase-order' || kind === 'order-purchase-order';

/** The records a reason names: its own record first, then the further ones. */
export function reasonEvidence(reason: StageReason): RecordRef[] {
  const refs = [
    ...(reason.record ? [reason.record] : []),
    ...(reason.refs ?? []),
  ];
  return refs.filter(
    (ref, index) => refs.findIndex((other) => other.id === ref.id) === index,
  );
}

const areaLabels: Record<string, Message> = {
  sales: 'orderFlowAreaSales',
  purchasing: 'orderFlowAreaPurchasing',
  assembly: 'orderFlowAreaAssembly',
  warehouse: 'orderFlowAreaWarehouse',
  finance: 'orderFlowAreaFinance',
};

/**
 * Why an order is at risk or blocked, as Sales derives it on the order
 * board (record-stage-v1): the reason, who it hangs on, the evidence and
 * Sales' next step. On an assembly order only the reasons naming it show.
 * The actions of the page go in as content.
 */
@Component({
  selector: 'nabs-order-risk',
  imports: [
    RecordIcon,
    HlmBadge,
    LucideOctagonExclamationPoint,
    LucideTriangleExclamationPoint,
    RouterLink,
  ],
  template: `
    @if (shown(); as risk) {
      <section
        class="risk min-w-0 rounded-lg border p-4 text-card-foreground [overflow-wrap:anywhere]"
        [class.blocked]="risk.blocked"
        [attr.aria-labelledby]="id + '-title'"
        [attr.data-severity]="risk.blocked ? 'blocked' : 'at_risk'"
      >
        <h2
          class="mt-0 mb-2 flex flex-wrap items-center gap-2 text-base font-semibold"
          [id]="id + '-title'"
        >
          @if (risk.blocked) {
            <svg
              lucideOctagonExclamationPoint
              class="size-5 text-destructive"
              aria-hidden="true"
            ></svg>
          } @else {
            <svg
              lucideTriangleExclamationPoint
              class="size-5 text-warning"
              aria-hidden="true"
            ></svg>
          }
          {{ t()(risk.blocked ? 'recordHintBlocked' : 'recordHintAtRisk') }}
          @if (risk.areas) {
            <span hlmBadge variant="outline" class="font-normal">
              {{ t()('orderFlowHeldUpBy') }}: {{ risk.areas }}
            </span>
          }
        </h2>
        @for (reason of risk.reasons; track $index) {
          <p class="mt-0 mb-1">{{ reason.text }}</p>
          @if (reason.evidence.length) {
            <p class="mt-0 mb-2 text-sm text-muted-foreground">
              {{ t()('orderRiskEvidence') }}:
              @for (ref of reason.evidence; track ref.key) {
                @if (!$first) {
                  ·
                }
                @if (ref.link; as link) {
                  <a
                    class="font-medium"
                    [routerLink]="link.route"
                    [queryParams]="link.queryParams"
                    ><nabs-record-icon
                      class="me-1.5 align-[-0.15em]"
                      [kind]="link.route[0]"
                    />{{ ref.label }}</a
                  >
                } @else {
                  <span>{{ ref.label }}</span>
                }
              }
            </p>
          }
        }
        @if (risk.next) {
          <p class="mt-2 mb-0 text-sm">
            <span class="font-semibold">{{ t()('recordNextStep') }}:</span>
            {{ risk.next }}
          </p>
        }
        <div class="mt-3 flex flex-wrap gap-2 empty:hidden">
          <ng-content />
        </div>
      </section>
    }
  `,
  styles: `
    .risk {
      border-color: color-mix(in oklab, var(--warning) 55%, transparent);
      background: color-mix(in oklab, var(--warning) 6%, var(--surface));
    }
    .risk.blocked {
      border-color: color-mix(in oklab, var(--error) 55%, transparent);
      background: color-mix(in oklab, var(--error) 5%, var(--surface));
    }
  `,
})
export class OrderRisk {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  /** The Sales order whose stage is read. */
  readonly orderId = input.required<string>();
  /** The order's revision: a changed order (a new date) is read again. */
  readonly revision = input<number>();
  /** On an assembly order: only the reasons that name it. */
  readonly assemblyOrderId = input<string>();
  /** Only reads the card; the page says itself what matters. */
  readonly silent = input(false);
  /** The order's card as Sales reports it, once read (null: none). */
  readonly found = output<RecordStage | null>();
  protected readonly id = `order-risk-${Math.random().toString(36).slice(2, 8)}`;
  private readonly item = signal<RecordStage | null>(null);

  private readonly reads = signal(0);
  /** Reads the card again after something it depends on was changed. */
  reload() {
    this.reads.update((count) => count + 1);
  }

  constructor() {
    effect((onCleanup) => {
      const orderId = this.orderId();
      this.revision();
      this.reads();
      const permissions = this.api.grant()?.permissions ?? [];
      this.item.set(null);
      if (
        !permissions.includes(salesOrderRead) ||
        !this.api.credentialStillCurrent()
      )
        return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const headers = untracked(() => this.api.requestHeaders());
      void readStage(salesOrderStagePath(orderId), {
        headers,
        signal: controller.signal,
      }).then((read) => {
        if (controller.signal.aborted) return;
        const item = read.kind === 'ok' ? read.value.item : null;
        this.item.set(item);
        this.found.emit(item);
      });
    });
  }

  protected readonly shown = computed(() => {
    const item = this.item();
    if (!item || item.severity === 'ok' || this.silent()) return null;
    const assembly = this.assemblyOrderId()?.toLowerCase();
    const reasons = item.reasons.filter(
      (reason) =>
        reason.severity !== 'ok' &&
        (!assembly ||
          reasonEvidence(reason).some(
            (ref) =>
              ref.kind === 'assembly-order' &&
              ref.id.toLowerCase() === assembly,
          )),
    );
    if (!reasons.length) return null;
    const t = this.t();
    const locale = this.preferences.locale();
    const scope = recordScopeQuery(this.api.grant());
    const areas = [...heldUpBy({ ...item, reasons })]
      .map((area) => areaLabels[area])
      .filter((label): label is Message => !!label)
      .map((label) => t(label))
      .join(', ');
    return {
      blocked: reasons.some((reason) => reason.severity === 'blocked'),
      areas,
      reasons: reasons.map((reason) => ({
        text: recordTitle(locale, reason),
        evidence: reasonEvidence(reason)
          .filter((ref) => ref.id.toLowerCase() !== assembly)
          .map((ref) => ({
            key: `${ref.kind}:${ref.id}`,
            label: mailRecordLabel(t, {
              kind: ref.kind,
              number: ref.number ?? null,
            }),
            link: evidenceLink(ref, scope),
          })),
      })),
      next: item.nextStep ? recordTitle(locale, item.nextStep) : null,
    };
  });
}
