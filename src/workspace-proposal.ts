import { bomExplorerRoute } from './bom-explorer-api';
import { deliveredUnitsRoute } from './delivered-unit-api';
import { ActionIcon } from './action-icon';
import { refusalText } from './refusal';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AssistantPanel } from './assistant-panel';
import { partnersRoute } from './partner-api';
import { HlmButton } from '@spartan-ng/helm/button';
import { PurchaseOrderChanges } from './purchase-order-changes';
import { SupplierTermsTable } from './supplier-terms-table';
import { InvitationLink } from './invitation-link';
import {
  purchaseProcess,
  salesProcess,
  type PurchaseStep,
  type SalesStep,
} from './process-stages';
import { ProcessStrip } from './process-strip';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { importRoute, stockImportRoute } from './master-data-import-api';
import { stockCorrectionRoute } from './stock-correction-api';
import { assemblyOrdersRoute } from './assembly-order-api';
import { Preferences } from './preferences';
import { WorkingTime } from './working-time';
import { workingTimeRoute } from './working-time-api';
import { Values } from './values';
import { recordScopeQuery } from './record-links';
import {
  cancelProposal,
  confirmProposal,
  type ConfirmResult,
  type Proposal,
  type ProposalDecision,
  type ProposalDetail,
  type ProposalFact,
  type ProposalOutcome,
  type ProposalSource,
} from './workspace-proposal-api';

const articleNewRoute = ['/products/new'];

type State =
  | { kind: 'open'; notice: Message | null }
  | { kind: 'working'; action: 'confirm' | 'cancel' }
  | ProposalDecision;

const facts: Readonly<Record<ProposalFact, Message>> = {
  sku: 'assistantFactSku',
  name: 'assistantFactName',
  quantity: 'assistantFactQuantity',
  keeps: 'assistantFactKeeps',
  shipped: 'supplyShipped',
  deliveryDate: 'assistantFactDeliveryDate',
  ready: 'assistantFactReady',
  open: 'assistantFactOpen',
  ordered: 'assistantFactOrdered',
  received: 'assistantFactReceived',
  booking: 'assistantFactBooking',
  unitPrice: 'assistantFactUnitPrice',
  salesPrice: 'articleSalesPrice',
  purchasePrice: 'articlePurchasePrice',
  supplier: 'assistantDetailSupplier',
  leadTime: 'assistantDetailLeadTime',
  supplierNumber: 'assistantDetailSupplierNumber',
  class: 'assistantFactClass',
  attributes: 'assistantFactAttributes',
  tags: 'assistantFactTags',
  net: 'assistantFactNet',
  number: 'assistantDetailCode',
};
const commandTitles: Readonly<Record<Proposal['command'], Message>> = {
  supplier_confirmation: 'assistantSupplierConfirmation',
  add_user: 'accessAddUser',
  set_user_roles: 'accessSaveRoles',
  sales_quotation: 'assistantProposalQuotation',
  sales_order_from_quotation: 'assistantProposalOrder',
  purchase_order_drafts: 'assistantProposalPurchase',
  goods_receipt: 'assistantProposalReceipt',
  shipment: 'assistantProposalShipment',
  master_data_import: 'assistantProposalImport',
  stock_correction: 'assistantProposalStockCorrection',
  stock_import: 'assistantProposalStockImport',
  order_remainder_cancellation: 'assistantProposalRemainder',
  order_delivery_date: 'assistantProposalDeliveryDate',
  reorder_purchase_orders: 'assistantProposalPurchase',
  stock_purchase_order: 'assistantProposalPurchase',
  quotation_mail: 'assistantProposalMail',
  invoice_mail: 'assistantProposalMail',
  purchase_order_mail: 'assistantProposalMail',
  assembly_order: 'assistantProposalAssembly',
  assembly_completion: 'assistantProposalAssemblyCompletion',
  service_case: 'assistantProposalServiceCase',
  working_time: 'assistantProposalWorkingTime',
  partner_note: 'assistantProposalNote',
  article_registration: 'assistantProposalArticle',
  partner_registration: 'assistantProposalPartner',
  record_tagging: 'assistantProposalTagging',
  company_profile: 'assistantProposalCompany',
  quotation_issue: 'assistantProposalQuotationIssue',
  quotation_decision: 'assistantProposalQuotationDecision',
  purchase_order_issue: 'assistantProposalPurchaseIssue',
  bill_of_materials: 'assistantProposalBom',
};
const details: Readonly<Record<ProposalDetail, Message>> = {
  unit: 'unitProduct',
  problem: 'serviceCaseProblem',
  assignee: 'assistantDetailAssignee',
  dueOn: 'assistantDetailDueOn',
  lastWork: 'unitLastWork',
  supplierNumber: 'assistantDetailSupplierNumber',
  price: 'assistantDetailPrice',
  manufacturer: 'assistantDetailManufacturer',
  leadTime: 'assistantDetailLeadTime',
  supplier: 'assistantDetailSupplier',
  attributes: 'assistantDetailAttributes',
  code: 'assistantDetailCode',
  address: 'assistantDetailAddress',
  contact: 'assistantDetailContact',
  tags: 'assistantDetailTags',
  tag: 'assistantDetailTag',
  newTag: 'assistantDetailNewTag',
  to: 'mailTo',
  subject: 'mailSubject',
  message: 'mailText',
  files: 'mailAttachment',
};
// What a registration could not take over; the person adds it on the record.
const missingParts: Readonly<
  Record<NonNullable<ProposalOutcome['incomplete']>[number], Message>
> = {
  commercial: 'assistantMissingCommercial',
  tags: 'assistantMissingTags',
  document: 'assistantMissingDocument',
};
// What confirming changes, where the summary does not say it.
const effects: Partial<Record<Proposal['command'], Message>> = {
  article_registration: 'assistantProposalArticleEffect',
  partner_registration: 'assistantProposalPartnerEffect',
  record_tagging: 'assistantProposalTaggingEffect',
};
// Where the proposal's facts come from, as a Workspace page.
const sourceRoutes: Readonly<Record<ProposalSource['kind'], string>> = {
  document: '/documents',
  'sales-quotation': '/sales/quotations',
  'assistant-request': '/assistant/requests',
};
const sendMail = {
  confirm: 'mailSendConfirm',
  cancel: 'assistantProposalCancel',
} as const;
// Commands whose decision reads better in business words than Confirm/Cancel.
const decisionLabels: Partial<
  Record<Proposal['command'], { confirm: Message; cancel: Message }>
> = {
  order_remainder_cancellation: {
    confirm: 'remainderConfirm',
    cancel: 'remainderKeep',
  },
  order_delivery_date: {
    confirm: 'assistantDeliverySet',
    cancel: 'remainderKeep',
  },
  quotation_mail: sendMail,
  invoice_mail: sendMail,
  purchase_order_mail: sendMail,
  assembly_order: {
    confirm: 'assemblyCreate',
    cancel: 'assistantProposalCancel',
  },
  assembly_completion: {
    confirm: 'assemblyFinish',
    cancel: 'assistantProposalCancel',
  },
  service_case: {
    confirm: 'serviceCaseCreateFromMail',
    cancel: 'assistantProposalCancel',
  },
  partner_note: {
    confirm: 'assistantProposalNoteSave',
    cancel: 'assistantProposalCancel',
  },
  record_tagging: {
    confirm: 'assistantProposalTag',
    cancel: 'assistantProposalCancel',
  },
};
const outcomeLinks: Readonly<Record<string, Message>> = {
  [workingTimeRoute]: 'assistantProposalOpenWorkingTime',
  '/sales/quotations': 'assistantProposalOpenQuotation',
  '/sales/orders': 'assistantProposalOpenOrder',
  [importRoute]: 'assistantProposalOpenImport',
  [stockImportRoute]: 'assistantProposalOpenImport',
  [stockCorrectionRoute]: 'assistantProposalOpenStock',
  [assemblyOrdersRoute]: 'assistantProposalOpenAssembly',
  [deliveredUnitsRoute]: 'assistantProposalOpenUnit',
  '/products': 'assistantProposalOpenArticle',
  [bomExplorerRoute]: 'assistantProposalOpenBom',
  '/partners': 'assistantProposalOpenPartner',
  '/purchase-orders': 'orderRiskOpenPurchase',
  '/sales/invoices': 'assistantProposalOpenInvoice',
};
/** One prepared command: what it does, its facts and the person's decision.
 * Nothing is written until Confirm; the owner then checks its own grants. */
@Component({
  selector: 'nabs-workspace-proposal',
  imports: [
    ActionIcon,
    InvitationLink,
    HlmButton,
    ProcessStrip,
    RouterLink,
    SupplierTermsTable,
  ],
  template: `
    @let item = proposal();
    @let current = state();
    <section
      class="proposal"
      [class.comparing]="item.comparisons.length > 0"
      [attr.aria-labelledby]="headingId"
    >
      <h4 [id]="headingId">
        {{
          t()(
            item.command === 'master_data_import' && item.groups.length
              ? item.changesOnly
                ? 'assistantProposalArticleChanges'
                : 'assistantProposalArticles'
              : commandTitles[item.command]
          )
        }}
      </h4>
      @if (process(); as bar) {
        <nabs-process-strip
          [label]="bar.label"
          [parent]="bar.parent"
          [stages]="bar.stages"
          [current]="bar.current"
          [sticky]="false"
        />
      }
      @if (item.program; as program) {
        <p class="note">
          {{ t()('mcpPreparedBy').replace('{name}', program) }}
        </p>
      }
      @if (item.summary !== answer()) {
        <p dir="auto">{{ item.summary }}</p>
      }
      @if (item.party || item.reference || item.details.length || item.source) {
        <dl>
          @if (item.party; as party) {
            <dt>
              {{
                t()(
                  party.role === 'customer'
                    ? 'assistantFactCustomer'
                    : 'assistantFactSupplier'
                )
              }}
            </dt>
            <dd>
              <bdi>{{ party.text }}</bdi>
            </dd>
          }
          @if (item.reference; as reference) {
            <dt>{{ t()('assistantFactReference') }}</dt>
            <dd>
              <bdi>{{ reference }}</bdi>
            </dd>
          }
          @for (detail of item.details; track detail.fact) {
            <dt>{{ t()(detailNames[detail.fact]) }}</dt>
            <dd>
              <bdi>{{ shown(detail.value) }}</bdi>
            </dd>
          }
          @if (item.source; as source) {
            <dt>{{ t()('assistantProposalSource') }}</dt>
            <dd>
              <a
                [routerLink]="[sourceRoutes[source.kind], source.id]"
                [queryParams]="scopeQuery()"
                (click)="checkLink($event)"
                ><bdi>{{ source.label }}</bdi></a
              >
            </dd>
          }
        </dl>
      }
      @if (item.similar.length) {
        <div class="similar" role="note">
          <p>{{ t()('assistantProposalSimilar') }}</p>
          <ul>
            @for (entry of item.similar; track $index) {
              <li>
                <bdi>{{ entry }}</bdi>
              </li>
            }
          </ul>
        </div>
      }
      @if (effects[item.command]; as effect) {
        <p class="note">{{ t()(effect) }}</p>
      }
      @for (comparison of item.comparisons; track $index) {
        <nabs-supplier-terms-table [comparison]="comparison" />
      }
      @for (group of item.groups; track $index) {
        @if (group.party || group.expected || group.total) {
          <p class="group">
            @if (group.party; as party) {
              <bdi>{{ party.text }}</bdi>
            }
            @if (group.expected; as expected) {
              · {{ t()('assistantFactExpected') }} {{ expected }}
            }
            @if (group.total; as total) {
              · {{ t()('assistantFactTotal') }} {{ shown(total) }}
            }
          </p>
        }
        @if (group.lines.length) {
          <ul class="lines">
            @for (line of group.lines; track $index) {
              <li>
                @for (fact of line; track fact.fact) {
                  @if (!$first) {
                    ·
                  }
                  <span
                    >{{
                      fact.fact === 'net' && item.pricesIncludeVat
                        ? t()('quotationLineGross')
                        : t()(facts[fact.fact])
                    }}:
                    @if (fact.before; as before) {
                      <bdi>{{ shown(before) }}</bdi> →
                    }
                    <bdi>{{ shown(fact.value) }}</bdi></span
                  >
                }
              </li>
            }
          </ul>
        }
      }
      @if (item.total; as total) {
        <p class="total">
          {{
            format().priceLabel('assistantFactTotal', item.pricesIncludeVat)
          }}:
          {{ shown(total) }}
        </p>
      }
      @switch (current.kind) {
        @case ('confirmed') {
          @if (current.outcome.mailError !== undefined) {
            <p class="result" role="alert">
              {{
                t()('mailSendFailed').replace(
                  '{error}',
                  current.outcome.mailError
                )
              }}
            </p>
          } @else {
            <p class="result" role="status">
              {{
                t()(
                  current.replayed
                    ? 'assistantProposalReplayed'
                    : 'assistantProposalConfirmed'
                )
              }}
              @if (current.outcome.text; as reference) {
                <bdi>{{ reference }}</bdi>
              }
            </p>
          }
          @if (current.outcome.incomplete; as missing) {
            <p class="result" role="alert">
              {{ t()('assistantProposalIncomplete') }}
              {{ missingText(missing) }}
            </p>
          }
          @if (current.outcome.invitation; as invitation) {
            <nabs-invitation-link
              [invitation]="invitation"
              [email]="current.outcome.email ?? null"
              [label]="t()('invitationNew')"
            />
          }
          @if (current.outcome.link; as link) {
            <a
              hlmBtn
              variant="outline"
              [routerLink]="link"
              [queryParams]="scopeQuery()"
              (click)="checkLink($event)"
              ><nabs-action-icon action="open" />
              {{ t()(outcomeLinks[link[0]]) }}
            </a>
          }
        }
        @case ('cancelled') {
          <p class="result" role="status">
            {{
              t()(
                proposal().command === 'company_profile'
                  ? 'assistantProposalCompanyCancelled'
                  : 'assistantProposalCancelled'
              )
            }}
          </p>
        }
        @case ('refused') {
          <div class="result" role="alert">
            <p>{{ t()('assistantProposalRefused') }}</p>
            @if (why(t(), current.refusal); as reason) {
              <p>{{ reason }}</p>
            } @else {
              @if (current.title; as title) {
                <p dir="auto">{{ title }}</p>
              }
              @if (current.detail; as detail) {
                <p dir="auto">{{ detail }}</p>
              }
            }
          </div>
        }
        @case ('closed') {
          <p class="result" role="status">{{ t()(current.notice) }}</p>
        }
        @default {
          <p class="note">
            {{ t()('assistantProposalNotSaved') }}
            {{ t()('assistantProposalValidUntil') }}
            <time [attr.datetime]="expiresIso()">{{ expiresText() }}</time>
            {{ leftText() }}.
          </p>
          @if (current.kind === 'open' && current.notice; as notice) {
            <p class="result" role="alert">{{ t()(notice) }}</p>
          }
          <div class="actions">
            <button
              type="button"
              hlmBtn
              size="sm"
              [disabled]="current.kind === 'working'"
              (click)="confirm()"
            >
              <nabs-action-icon action="confirm" />
              {{
                t()(
                  current.kind === 'working' && current.action === 'confirm'
                    ? 'assistantProposalConfirming'
                    : (decisions[item.command]?.confirm ??
                        'assistantProposalConfirm')
                )
              }}
            </button>
            @if (item.draft) {
              <button
                type="button"
                hlmBtn
                size="sm"
                variant="outline"
                [disabled]="current.kind === 'working'"
                (click)="edit()"
              >
                <nabs-action-icon action="edit" />
                {{ t()('assistantProposalEdit') }}
              </button>
            }
            <button
              type="button"
              hlmBtn
              size="sm"
              variant="outline"
              [disabled]="current.kind === 'working'"
              (click)="cancel()"
            >
              <nabs-action-icon action="cancel" />
              {{
                t()(
                  decisions[item.command]?.cancel ?? 'assistantProposalCancel'
                )
              }}
            </button>
          </div>
        }
      }
    </section>
  `,
  styles: `
    .proposal {
      margin-block: var(--space-3);
      border: var(--border-width) solid var(--edge);
      border-radius: var(--radius);
      padding: var(--space-3);
    }

    .proposal h4 {
      margin-block-start: 0;
    }

    dl {
      display: grid;
      grid-template-columns: fit-content(45%) minmax(0, 1fr);
      gap: var(--space-1) var(--space-3);
    }

    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    /* A prepared mail keeps its lines. */
    dd bdi {
      white-space: pre-line;
    }

    .lines {
      padding-inline-start: var(--space-5);
    }

    .comparing h4 {
      margin-block-end: var(--space-2);
    }

    @media (width > 760px) {
      .comparing dl {
        grid-template-columns: max-content minmax(0, 1fr) max-content auto;
      }
    }

    .comparing .actions {
      margin-block-start: var(--space-2);
    }

    .total {
      font-weight: 600;
    }

    .similar {
      border-inline-start: 3px solid var(--warning, var(--edge));
      padding-inline-start: var(--space-2);
    }

    .similar ul {
      margin: 0;
      padding-inline-start: var(--space-5);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
  `,
})
export class WorkspaceProposal {
  private static next = 0;
  protected readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly why = refusalText;
  readonly proposal = input.required<Proposal>();
  // The answer usually is the summary; it is then not repeated.
  readonly answer = input<string | null>(null);
  readonly decided = output<ProposalDecision>();
  protected readonly headingId = `workspace-proposal-${WorkspaceProposal.next++}`;
  protected readonly facts = facts;
  protected readonly format = inject(Values).format;
  // An owner's plain amount (`EUR 2400.00`) in the reader's number format;
  // other values stay exactly as reported.
  protected shown(value: string) {
    // "2026-12-29" or "2026-12-15 · Motor replaced".
    const day = /^(\d{4}-\d{2}-\d{2})($| · .*)/s.exec(value);
    if (day) return this.format().date(day[1]) + day[2];
    const money = /^([A-Z]{3}) (\d{1,18}(?:\.\d{1,18})?)$/.exec(value);
    if (money) return this.format().money(money[2], money[1]);
    const count = /^(\d{1,18}(?:\.\d{1,18})?) ([A-Z][A-Z0-9]{0,7})$/.exec(
      value,
    );
    if (count) return this.format().quantity(count[1], count[2]);
    const price =
      /^([A-Z]{3}) (\d{1,18}(?:\.\d{1,18})?) \/ (\d{1,18}(?:\.\d{1,18})?) ([A-Z][A-Z0-9]{0,7})$/.exec(
        value,
      );
    return price
      ? this.format().unitPrice(price[2], price[3], price[4], price[1])
      : value;
  }
  protected missingText(missing: NonNullable<ProposalOutcome['incomplete']>) {
    const t = this.t();
    return missing.map((part) => t(missingParts[part])).join(', ') + '.';
  }
  protected readonly commandTitles = commandTitles;
  protected readonly detailNames = details;
  protected readonly effects = effects;
  protected readonly sourceRoutes = sourceRoutes;
  protected readonly decisions = decisionLabels;
  protected readonly outcomeLinks = outcomeLinks;
  // A proposal kept from an earlier visit may have expired meanwhile.
  protected readonly state = linkedSignal<State>(() => {
    const { decision, status, expiresAt } = this.proposal();
    if (decision) return decision;
    if (status === 'confirmed')
      return {
        kind: 'confirmed',
        replayed: true,
        outcome: { text: null, link: null },
      };
    return Date.now() >= expiresAt
      ? { kind: 'closed', notice: 'assistantProposalExpired' }
      : { kind: 'open', notice: null };
  });
  private readonly grant = this.api.grant();
  private readonly purchases = inject(PurchaseOrderChanges);
  protected readonly scopeQuery = computed(() => recordScopeQuery(this.grant));
  // The step this proposal prepares, on the same bar as the process pages.
  // A confirmed record links its own page from the button below; the bar
  // links the Sales order it belongs to.
  protected readonly process = computed(() => {
    const t = this.t();
    const command = this.proposal().command;
    const current = this.state();
    const link = current.kind === 'confirmed' ? current.outcome.link : null;
    const scope = this.scopeQuery();
    const order =
      link && link[0] === '/sales/orders' && scope
        ? { route: [...link], queryParams: scope }
        : null;
    const sales = (step: SalesStep) => ({
      label: t('salesNavigation'),
      parent: undefined,
      current: step,
      stages: salesProcess(
        t,
        {
          [step]: { state: current.kind === 'confirmed' ? 'done' : 'current' },
          ...(step === 'order' ? {} : { order: { link: order } }),
        },
        step === 'assembly' ? 'assembly' : 'trading',
      ),
    });
    const purchase = (step: PurchaseStep) => ({
      label: t('purchaseFlow'),
      parent: order ? { label: t('processBackToOrder'), ...order } : undefined,
      current: step,
      stages: purchaseProcess(t, {
        [step]: { state: current.kind === 'confirmed' ? 'done' : 'current' },
      }),
    });
    switch (command) {
      case 'sales_quotation':
      case 'quotation_issue':
      case 'quotation_decision':
        return sales('quotation');
      case 'sales_order_from_quotation':
      case 'order_remainder_cancellation':
      case 'order_delivery_date':
        return sales('order');
      case 'shipment':
        return sales('shipment');
      case 'assembly_order':
      case 'assembly_completion':
        return sales('assembly');
      case 'purchase_order_drafts':
      case 'reorder_purchase_orders':
      case 'stock_purchase_order':
      case 'purchase_order_issue':
        return purchase('purchase-order');
      case 'supplier_confirmation':
        return purchase('confirmation');
      case 'goods_receipt':
        return purchase('receipt');
      default:
        return null;
    }
  });
  protected readonly expiresIso = computed(() =>
    new Date(this.proposal().expiresAt).toISOString(),
  );
  // A proposal lasts a working day: past today it names the day as well.
  protected readonly expiresText = computed(() => {
    const expires = new Date(this.proposal().expiresAt);
    const today = new Date().toDateString() === expires.toDateString();
    return new Intl.DateTimeFormat(this.preferences.locale(), {
      ...(today ? {} : { weekday: 'short', day: 'numeric', month: 'short' }),
      hour: '2-digit',
      minute: '2-digit',
    }).format(expires);
  });
  // How long it still holds, in plain hours or minutes.
  protected readonly leftText = computed(() => {
    const minutes = Math.round(
      (this.proposal().expiresAt - Date.now()) / 60_000,
    );
    if (minutes <= 0) return '';
    return minutes >= 60
      ? this.t()('assistantProposalHoursLeft').replace(
          '{hours}',
          String(Math.round(minutes / 60)),
        )
      : this.t()('assistantProposalMinutesLeft').replace(
          '{minutes}',
          String(minutes),
        );
  });
  private readonly abort = new AbortController();
  private readonly router = inject(Router);
  private readonly panel = inject(AssistantPanel);
  private readonly workingTime = inject(WorkingTime);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.abort.abort());
  }

  protected checkLink(event: MouseEvent) {
    if (!this.current()) event.preventDefault();
  }

  // The credential and scope that prepared the proposal must still hold.
  private current(): boolean {
    return (
      !this.abort.signal.aborted &&
      this.api.credentialStillCurrent() &&
      this.api.grant() === this.grant
    );
  }

  protected async confirm() {
    if (this.state().kind !== 'open' || !this.current()) return;
    if (Date.now() >= this.proposal().expiresAt) {
      this.state.set({ kind: 'closed', notice: 'assistantProposalExpired' });
      return;
    }
    this.state.set({ kind: 'working', action: 'confirm' });
    const result = await confirmProposal(
      this.proposal(),
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (!this.current()) return;
    if (
      result.kind === 'confirmed' &&
      result.proposal.command === 'supplier_confirmation'
    )
      this.purchases.refresh();
    if (
      result.kind === 'confirmed' &&
      result.proposal.command === 'working_time'
    )
      void this.workingTime.refresh();
    this.settled(this.settle(result));
  }

  private settled(state: State) {
    this.state.set(state);
    if (state.kind !== 'open' && state.kind !== 'working')
      this.decided.emit(state);
  }

  private settle(result: ConfirmResult): State {
    if (result.kind === 'confirmed')
      return {
        kind: 'confirmed',
        replayed: result.replayed,
        outcome: result.outcome,
      };
    // 503 or no answer: the outcome is unknown. Confirming again resends the
    // same command ID, which the owner applies at most once.
    if (result.status === 503 || result.status === 0)
      return { kind: 'open', notice: 'assistantProposalUnknown' };
    if (result.status === 429)
      return { kind: 'open', notice: 'assistantProposalBusy' };
    if (result.status === 410)
      return { kind: 'closed', notice: 'assistantProposalExpired' };
    // Owner refusals (403, 404, 409, 422) and this API's own 404 and 409 are
    // final for the proposal; their problem text says why.
    if (result.kind === 'problem')
      return {
        kind: 'refused',
        title: result.title,
        detail: result.detail,
        refusal: result.refusal,
      };
    return {
      kind: 'closed',
      notice:
        result.status === 404
          ? 'assistantProposalGone'
          : 'assistantProposalFailed',
    };
  }

  // Opens the create page filled with the proposal; the proposal itself is
  // discarded once the page is open, so it is not applied twice.
  protected async edit() {
    const draft = this.proposal().draft;
    if (this.state().kind !== 'open' || !draft || !this.current()) return;
    const route =
      draft.kind === 'article' ? articleNewRoute : [partnersRoute, 'new'];
    const opened = await this.router.navigate(route, {
      queryParams: this.scopeQuery(),
      state: { assistantDraft: draft },
    });
    if (!opened) return;
    this.panel.close();
    if (this.state().kind === 'open') await this.cancel();
  }

  protected async cancel() {
    if (this.state().kind !== 'open' || !this.current()) return;
    this.state.set({ kind: 'working', action: 'cancel' });
    const status = await cancelProposal(
      this.proposal(),
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    this.settled(
      status === 204
        ? { kind: 'cancelled' }
        : status === 404
          ? { kind: 'closed', notice: 'assistantProposalGone' }
          : status === 409
            ? { kind: 'closed', notice: 'assistantProposalCancelConflict' }
            : { kind: 'open', notice: 'assistantProposalCancelFailed' },
    );
  }
}
