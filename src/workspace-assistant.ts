import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  Injectable,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmBubbleImports } from '@spartan-ng/helm/bubble';
import { HlmMessageImports } from '@spartan-ng/helm/message';
import { HlmTraceImports } from '@spartan-ng/helm/trace';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { toast } from '@spartan-ng/brain/sonner';
import {
  LucideArrowUpRight,
  LucideCheck,
  LucideSparkles,
  LucideSquare,
} from '@lucide/angular';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { goodsReceiptGrants } from './goods-receipt-route';
import {
  Handbook,
  HandbookAnswer,
  receiptQuestion,
  type HandbookResult,
} from './handbook';
import { checkImport } from './master-data-import-api';
import { messages, type Message } from './messages';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import {
  askWorkspaceAssistant,
  validAssistantQuestion,
  type AssistantResult,
  type AssistantStep,
} from './workspace-assistant-api';
import {
  AssistantTable,
  linkedAnswer,
  moreRows,
} from './workspace-assistant-table';
import type {
  Proposal,
  ProposalCandidate,
  ProposalDecision,
} from './workspace-proposal-api';
import { RecordIcon } from './record-icon';
import type { AssistantAbout } from './search-center';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { WorkspaceDocumentSources } from './workspace-document-sources';
import { WorkspaceProposal } from './workspace-proposal';

export type Turn = {
  question: string;
  result: AssistantResult | HandbookResult;
  steps: AssistantStep[];
};
const { en } = messages;
const stepNames: Readonly<
  Record<AssistantStep['kind'], readonly [Message, Message]>
> = {
  search_articles: [
    'assistantStepSearchArticles',
    'assistantStepSearchArticlesDone',
  ],
  search_partners: [
    'assistantStepSearchPartners',
    'assistantStepSearchPartnersDone',
  ],
  read_documents: [
    'assistantStepReadDocuments',
    'assistantStepReadDocumentsDone',
  ],
  read_orders: ['assistantStepReadOrders', 'assistantStepReadOrdersDone'],
  read_stock: ['assistantStepReadStock', 'assistantStepReadStockDone'],
  read_purchases: [
    'assistantStepReadPurchases',
    'assistantStepReadPurchasesDone',
  ],
  prepare_proposal: [
    'assistantStepPrepareProposal',
    'assistantStepPrepareProposalDone',
  ],
  other: ['assistantStepOther', 'assistantStepOtherDone'],
};
const sourceNames: Readonly<Record<string, Message | undefined>> = {
  sales_order: 'assistantSourceSalesOrder',
  sales_order_file: 'assistantSourceOrderFile',
  sales_order_availability: 'assistantSourceAvailability',
  purchase_order: 'assistantSourcePurchaseOrder',
  assembly_order: 'assistantSourceAssemblyOrder',
  delivery_date_proposal: 'assistantSourceDeliveryDate',
  article_stock: 'assistantSourceArticleStock',
  article: 'assistantSourceArticle',
  partner: 'assistantSourcePartner',
  stock_threshold: 'assistantSourceThreshold',
  material_shortages: 'assistantSourceShortages',
  invoice: 'assistantCustomerInvoice',
  supplier_invoice: 'assistantSupplierInvoice',
};

/** The question with its longest run of words that every candidate's code or
 * name contains replaced by the chosen code; else the question plus the code. */
export function rephrase(
  question: string,
  chosen: ProposalCandidate,
  candidates: readonly ProposalCandidate[],
): string {
  const words = question.split(/(\s+)/);
  const matches = (text: string) =>
    candidates.every((candidate) =>
      [candidate.label, candidate.name].some((value) =>
        value.toLocaleLowerCase().includes(text.toLocaleLowerCase()),
      ),
    );
  let best: [number, number, number] | null = null;
  for (let start = 0; start < words.length; start += 2)
    for (let end = start; end < words.length; end += 2) {
      const text = words
        .slice(start, end + 1)
        .join('')
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (!text || !matches(text)) break;
      if (text.length >= 3 && (!best || text.length > best[2]))
        best = [start, end, text.length];
    }
  if (!best) return `${question.trim()} (${chosen.label})`;
  const [start, end] = best;
  const original = words.slice(start, end + 1).join('');
  const core = original.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return [
    ...words.slice(0, start),
    original.replace(core, chosen.label),
    ...words.slice(end + 1),
  ].join('');
}

const keptTurns = 20;
const resultKinds = new Set(['answer', 'notice', 'deterministic', 'handbook']);
const lists = [
  'evidence',
  'sources',
  'documents',
  'missingPermissions',
  'candidates',
] as const;

/** Turns this browser kept for the person; anything unexpected is left out. */
export function restoreTurns(raw: string | null): {
  session: string;
  turns: Turn[];
} | null {
  if (!raw || raw.length > 2_000_000) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== 'object' ||
      typeof (value as { session?: unknown }).session !== 'string' ||
      !Array.isArray((value as { turns?: unknown }).turns)
    )
      return null;
    const { session, turns } = value as { session: string; turns: unknown[] };
    const kept = turns.filter((turn): turn is Turn => {
      if (!turn || typeof turn !== 'object') return false;
      const { question, result, steps } = turn as Partial<Turn>;
      if (
        typeof question !== 'string' ||
        !Array.isArray(steps) ||
        !result ||
        typeof result !== 'object' ||
        !resultKinds.has(result.kind)
      )
        return false;
      if (result.kind === 'notice')
        return typeof result.message === 'string' && result.message in en;
      if (result.kind === 'deterministic')
        return Array.isArray(result.evidence);
      if (result.kind === 'answer')
        return lists.every((list) => Array.isArray(result[list]));
      return typeof result.href === 'string';
    });
    return { session, turns: kept.slice(-keptTurns) };
  } catch {
    return null;
  }
}

/** The assistant conversation. It outlives the sheet, so closing and
 * reopening keeps it; this browser keeps it per person and company, and a
 * new scope shows that scope's conversation. */
@Injectable({ providedIn: 'root' })
export class WorkspaceConversation {
  private readonly api = inject(ArticleApi);
  readonly context = computed(() => ({
    scope: this.api.scopedContext(),
    grant: this.api.signedIn() ? this.api.grant() : undefined,
  }));
  readonly transcript = signal<{
    context: ReturnType<WorkspaceConversation['context']>;
    turns: Turn[];
  } | null>(null);
  // The conversation key: a follow-up may refer to the last result.
  session: string = crypto.randomUUID();
  private readonly storageKey = computed(() => {
    const actor = this.api.actorId();
    const grant = this.context().grant;
    return actor && grant
      ? `nabs.assistant.${actor}.${grant.tenant_id}.${grant.organization_id}`
      : null;
  });

  constructor() {
    effect(() => {
      const context = this.context();
      const key = this.storageKey();
      untracked(() => {
        const kept = key ? restoreTurns(read(key)) : null;
        this.session = kept?.session ?? crypto.randomUUID();
        this.transcript.set(
          kept?.turns.length ? { context, turns: kept.turns } : null,
        );
      });
    });
    effect(() => {
      const transcript = this.transcript();
      const key = untracked(this.storageKey);
      if (
        !key ||
        (transcript && transcript.context !== untracked(this.context))
      )
        return;
      write(
        key,
        transcript?.turns.length
          ? JSON.stringify({
              session: this.session,
              turns: transcript.turns.slice(-keptTurns),
            })
          : null,
      );
    });
  }

  /** Adds a turn to the current conversation. */
  add(turn: Turn) {
    const context = this.context();
    const transcript = this.transcript();
    this.transcript.set({
      context,
      turns: [
        ...(transcript?.context === context ? transcript.turns : []),
        turn,
      ].slice(-keptTurns),
    });
  }

  /** Keeps how a proposal of this conversation ended, so that it is not
   * offered again. An invitation link is shown once and never kept. */
  decide(proposal: Proposal, decision: ProposalDecision) {
    proposal.decision =
      decision.kind === 'confirmed'
        ? {
            ...decision,
            outcome: { ...decision.outcome, invitation: undefined },
          }
        : decision;
    this.transcript.update((transcript) => transcript && { ...transcript });
  }

  reset() {
    this.transcript.set(null);
    this.session = crypto.randomUUID();
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Blocked or full storage: the conversation stays for this page.
  }
}

@Component({
  selector: 'nabs-assistant-steps',
  imports: [HlmTraceImports, HlmSpinner, LucideCheck],
  template: `
    <ol hlmTrace class="m-0 list-none gap-2 p-0 text-sm">
      @for (step of steps(); track step.id) {
        <li
          hlmTraceLine
          class="gap-2"
          [status]="step.state === 'running' ? 'running' : undefined"
        >
          <span hlmTraceIcon>
            @if (step.state === 'running') {
              <hlm-spinner aria-hidden="true" />
            } @else {
              <svg lucideCheck class="text-success" aria-hidden="true"></svg>
            }
          </span>
          <span hlmTraceTitle class="whitespace-normal">{{
            stepText(step)
          }}</span>
        </li>
      }
    </ol>
  `,
})
class AssistantSteps {
  readonly steps = input.required<readonly AssistantStep[]>();
  private readonly t = inject(Preferences).t;
  protected stepText(step: AssistantStep): string {
    const [running, done] = stepNames[step.kind];
    const text = this.t()(step.state === 'done' ? done : running);
    return step.count === null
      ? text
      : `${text}: ${this.t()('assistantStepCount').replace('{count}', String(step.count))}`;
  }
}

@Component({
  selector: 'nabs-workspace-assistant',
  imports: [
    ActionIcon,
    AssistantSteps,
    HlmButton,
    HlmMessageImports,
    HlmBubbleImports,
    HlmTraceImports,
    HlmSpinner,
    AssistantTable,
    LucideArrowUpRight,
    LucideSparkles,
    LucideSquare,
    RecordIcon,
    RouterLink,
    WorkspaceDocumentSources,
    HandbookAnswer,
    WorkspaceProposal,
  ],
  template: `
    @if (open()) {
      @if (context().grant) {
        @let message = status();
        <p
          class="feedback"
          [class.sr-only]="
            !message ||
            message === 'assistantLoading' ||
            message === 'workspaceHistoryAssistAnswered' ||
            message === lastNotice()
          "
          role="status"
          aria-atomic="true"
        >
          @if (message) {
            {{ t()(message) }}
          }
        </p>
        @if (turns().length) {
          <ol class="assistant-turns">
            @for (turn of turns(); track turn) {
              <li>
                <div hlmMessage align="end" class="relative">
                  <span class="sr-only start-0">{{ t()('assistantYou') }}</span>
                  <div hlmBubble variant="tinted" class="max-w-4/5">
                    <h3 hlmBubbleContent class="question" dir="auto">
                      {{ turn.question }}
                    </h3>
                  </div>
                </div>
                <div hlmMessage>
                  <div hlmMessageContent>
                    <div hlmMessageHeader class="author">
                      <svg lucideSparkles aria-hidden="true"></svg>
                      {{ t()('assistantTitle') }}
                    </div>
                    @if (turn.steps.length) {
                      <hlm-trace-collapsible class="mb-2">
                        <button
                          hlmTraceCollapsibleTrigger
                          class="gap-1 px-0 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {{
                            t()('assistantStepsTaken').replace(
                              '{count}',
                              '' + turn.steps.length
                            )
                          }}
                        </button>
                        <hlm-trace-collapsible-content
                          contentInnerClasses="py-2 ps-2"
                        >
                          <nabs-assistant-steps [steps]="turn.steps" />
                        </hlm-trace-collapsible-content>
                      </hlm-trace-collapsible>
                    }
                    @let result = turn.result;
                    @if (result.kind === 'handbook') {
                      <nabs-handbook-answer [answer]="result" />
                    } @else if (result.kind === 'notice') {
                      <p dir="auto">
                        {{ result.text ?? t()(result.message) }}
                      </p>
                      @if (result.examples; as examples) {
                        <p class="examples-label">
                          {{ t()('assistantExamples') }}
                        </p>
                        <ul class="candidates examples">
                          @for (example of examples; track $index) {
                            <li>
                              <button
                                type="button"
                                hlmBtn
                                variant="outline"
                                dir="auto"
                                (click)="draft.emit(example)"
                              >
                                <svg
                                  lucideArrowUpRight
                                  aria-hidden="true"
                                ></svg>
                                {{ example }}
                              </button>
                            </li>
                          }
                        </ul>
                      }
                    } @else {
                      @if (result.kind === 'answer') {
                        <p class="answer" dir="auto">
                          @for (
                            part of linkedAnswer(
                              result.answer ?? t()('assistantWithheld'),
                              result.table
                            );
                            track $index
                          ) {
                            @if (part.route; as link) {
                              <a
                                [routerLink]="link"
                                [queryParams]="scopeQuery()"
                                (click)="checkLink($event)"
                                ><bdi>{{ part.text }}</bdi></a
                              >
                            } @else {
                              <ng-container>{{ part.text }}</ng-container>
                            }
                          }
                        </p>
                        @if (result.customerText; as text) {
                          <blockquote class="customer-text" dir="auto">
                            {{ text }}
                          </blockquote>
                          <button
                            type="button"
                            hlmBtn
                            size="sm"
                            variant="outline"
                            (click)="copy(text)"
                          >
                            <nabs-action-icon action="copy" />
                            {{ t()('assistantCopyCustomerText') }}
                          </button>
                        }
                        @if (result.table; as table) {
                          <nabs-assistant-table
                            [table]="table"
                            [linkQuery]="scopeQuery()"
                            (linkClick)="checkLink($event)"
                          />
                          @if (moreRows(table, result.answer); as more) {
                            <p class="more">
                              <a
                                hlmBtn
                                variant="link"
                                class="h-auto px-0"
                                [routerLink]="more.route"
                                [queryParams]="
                                  more.view
                                    ? { ...scopeQuery(), view: more.view }
                                    : scopeQuery()
                                "
                                (click)="checkLink($event)"
                              >
                                <svg
                                  lucideArrowUpRight
                                  aria-hidden="true"
                                ></svg>
                                {{
                                  t()('assistantTableMore').replace(
                                    '{count}',
                                    '' + more.count
                                  )
                                }}
                              </a>
                            </p>
                          }
                        }
                        @if (result.missingPermissions.length) {
                          <p class="note">
                            {{
                              t()('assistantMissingPermissions').replace(
                                '{permissions}',
                                result.missingPermissions.join(', ')
                              )
                            }}
                          </p>
                        }
                        @if (result.proposal; as proposal) {
                          <nabs-workspace-proposal
                            [proposal]="proposal"
                            [answer]="result.answer"
                            (decided)="decided(proposal, $event, result.next)"
                          />
                          @if (result.next && !proposal.decision) {
                            <p class="note">
                              {{
                                t()('assistantNextStep').replace(
                                  '{step}',
                                  result.next
                                )
                              }}
                            </p>
                          }
                        }
                        @if (result.candidates.length) {
                          <p>{{ t()('assistantCandidates') }}</p>
                          <ul class="candidates">
                            @for (
                              candidate of result.candidates;
                              track candidate.id
                            ) {
                              <li>
                                <button
                                  type="button"
                                  hlmBtn
                                  variant="outline"
                                  (click)="
                                    choose(
                                      turn.question,
                                      candidate,
                                      result.candidates
                                    )
                                  "
                                >
                                  {{
                                    t()(
                                      candidate.resource === 'partner'
                                        ? 'assistantCandidatePartner'
                                        : 'assistantCandidateArticle'
                                    )
                                  }}:
                                  <bdi
                                    >{{ candidate.label }} —
                                    {{ candidate.name }}</bdi
                                  >
                                </button>
                              </li>
                            }
                          </ul>
                        }
                        @if (
                          result.documents.length || result.documentsIncomplete
                        ) {
                          <nabs-workspace-document-sources
                            [citations]="result.documents"
                            [incomplete]="result.documentsIncomplete"
                            [ranking]="result.documentsRanking"
                            [headingId]="'assistant-documents-' + $index"
                          />
                        }
                      }
                      @if (
                        result.kind === 'deterministic' ||
                        result.evidence.length
                      ) {
                        @for (step of result.evidence; track $index) {
                          <!-- An answer sentence already says nothing matched. -->
                          @if (
                            step.outcome === 'no_match' &&
                            (result.kind === 'deterministic' || !result.answer)
                          ) {
                            <p>{{ t()('assistantNoMatch') }}</p>
                          } @else if (step.outcome === 'no_evidence') {
                            <p>{{ t()('assistantEvidenceMissing') }}</p>
                          } @else if (step.outcome === 'rejected') {
                            <p>{{ t()('assistantEvidenceRejected') }}</p>
                          }
                          @if (step.truncated) {
                            <p>{{ t()('assistantEvidenceLimited') }}</p>
                          }
                        }
                      }
                      @let cited = sourceLinks(result);
                      @if (cited.length) {
                        <p hlmMessageFooter class="sources flex-wrap gap-1">
                          {{ t()('assistantSources') }}:
                          @for (source of cited; track $index) {
                            @if (!$first) {
                              ·
                            }
                            @if (source.link; as link) {
                              <a
                                class="inline-flex items-center gap-1"
                                [routerLink]="link"
                                [queryParams]="scopeQuery()"
                                [attr.title]="source.label"
                                (click)="checkLink($event)"
                                ><nabs-record-icon
                                  [kind]="source.kind"
                                /><bdi>{{ source.text }}</bdi></a
                              >
                            } @else {
                              <span class="inline-flex items-center gap-1"
                                ><nabs-record-icon [kind]="source.kind" /><bdi
                                  [attr.title]="source.label"
                                  >{{ source.text }}</bdi
                                ></span
                              >
                            }
                          }
                        </p>
                      }
                    }
                  </div>
                </div>
              </li>
            }
          </ol>
        }
        @if (pending()) {
          <section class="running" aria-labelledby="assistant-running">
            <div hlmMessage align="end">
              <div hlmBubble variant="tinted" class="max-w-4/5">
                <h3
                  hlmBubbleContent
                  id="assistant-running"
                  class="question"
                  dir="auto"
                >
                  {{ asking() }}
                </h3>
              </div>
            </div>
            <p class="working">
              <hlm-spinner aria-hidden="true" />
              {{ t()('assistantWorking') }}
            </p>
            @if (slow()) {
              <p class="slow">{{ t()('assistantSlow') }}</p>
            }
            @if (steps().length) {
              <nabs-assistant-steps class="mt-2 block" [steps]="steps()" />
            }
            <button
              hlmBtn
              variant="outline"
              class="cancel"
              type="button"
              (click)="cancel(); focusPrompt.emit()"
            >
              <svg lucideSquare aria-hidden="true"></svg>
              {{ t()('assistantCancel') }}
            </button>
          </section>
        }
      } @else {
        <p>{{ t()('workspaceAiUnavailable') }}</p>
      }
    }
  `,
  styles: `
    .sources {
      color: var(--muted);
      font-size: 0.875rem;
    }

    .cancel {
      margin-block-start: var(--space-3);
    }

    .assistant-turns {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .assistant-turns > li + li {
      margin-block-start: var(--space-6);
    }

    .author {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin-block-end: var(--space-2);
      color: var(--accent);
      font-weight: 600;
    }

    [hlmMessageContent] > p:not(.sources) {
      color: var(--ink);
      line-height: 1.65;
    }

    /* Long questions and answers wrap; an answer keeps its line breaks. */
    .question,
    .answer {
      overflow-wrap: anywhere;
      max-inline-size: 72ch;
    }

    .answer {
      white-space: pre-line;
    }

    .customer-text {
      margin: 0 0 var(--space-2);
      padding: var(--space-3);
      border: var(--border-width) solid var(--edge);
      border-radius: var(--radius);
      background: var(--surface);
      user-select: all;
    }

    .answer:has(+ nabs-workspace-proposal) {
      max-inline-size: none;
    }

    .question {
      margin: 0 0 var(--space-4);
      padding: var(--space-2) var(--space-4);
      border-radius: var(--radius-lg) var(--radius-lg) var(--radius-sm)
        var(--radius-lg);
      background: var(--accent-soft);
      font-weight: 500;
      font-size: 1rem;
      line-height: 1.55;
    }

    .running {
      margin-block-start: var(--space-4);
    }

    .slow {
      margin: var(--space-2) 0 0;
      color: var(--muted);
      font-size: 0.875rem;
    }

    .more {
      margin: 0;
      font-size: 0.875rem;
    }

    .working {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      margin: 0;
      font-weight: 600;
    }

    @media (max-width: 760px) {
      button {
        min-block-size: 44px;
      }
    }

    .candidates {
      list-style: none;
      padding: 0;
      display: grid;
      gap: var(--space-2);
    }

    .candidates button {
      text-align: start;
    }

    .examples-label {
      font-size: 0.9rem;
    }

    .examples {
      margin: var(--space-2) 0 0;
      display: flex;
      flex-wrap: wrap;
    }

    .examples button {
      font-weight: 500;
      color: var(--accent);
      border-color: var(--edge);
      border-radius: var(--radius);
    }
  `,
})
export class WorkspaceAssistant {
  protected readonly api = inject(ArticleApi);
  private readonly handbook = inject(Handbook);
  private readonly host = inject(ElementRef);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  readonly open = input.required<boolean>();
  readonly focusPrompt = output();
  readonly cleared = output();
  // A question for the prompt; the person reviews and sends it.
  readonly draft = output<string>();

  protected readonly conversation = inject(WorkspaceConversation);
  protected readonly context = this.conversation.context;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.context().grant),
  );
  private readonly transcript = this.conversation.transcript;
  protected readonly turns = computed(() => {
    const transcript = this.transcript();
    return transcript?.context === this.context() ? transcript.turns : [];
  });
  protected readonly pending = signal<AbortController | null>(null);
  protected readonly asking = signal('');
  protected readonly steps = signal<AssistantStep[]>([]);
  // A calm hint once a question takes longer than usual.
  protected readonly slow = signal(false);
  private slowTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly moreRows = moreRows;
  protected readonly linkedAnswer = linkedAnswer;
  readonly working = computed(() => this.pending() !== null);
  readonly hasConversation = computed(
    () => this.working() || this.turns().length > 0,
  );
  private readonly announcement = signal<Message | null>(null);
  // The latest turn already shows its notice; the status only announces it.
  protected readonly lastNotice = computed(() => {
    const result = this.turns().at(-1)?.result;
    return result?.kind === 'notice' ? result.message : null;
  });
  protected readonly status = computed(() =>
    this.pending() ? 'assistantLoading' : this.announcement(),
  );

  constructor() {
    // A new scope starts afresh; reopening the search keeps the conversation.
    effect(() => {
      this.context();
      untracked(() => {
        this.stop();
        this.announcement.set(null);
      });
    });
    effect(() => {
      if (!this.open()) {
        this.stop();
        this.announcement.set(null);
      }
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Every record the answer relies on, once: owner sources and the
   * records a deterministic lookup found. */
  protected sourceLinks(result: AssistantResult) {
    const t = this.t();
    const seen = new Set<string>();
    const links: {
      label: string;
      text: string;
      link: readonly string[] | null;
      kind: string;
    }[] = [];
    const add = (
      label: string,
      text: string,
      link: readonly string[] | null,
      kind: string,
    ) => {
      const key = link ? link.join('/') : `${label}:${text}`;
      if (seen.has(key)) return;
      seen.add(key);
      links.push({ label, text, link, kind });
    };
    if (result.kind === 'answer')
      for (const source of result.sources)
        add(
          t(this.sourceName(source.resource)),
          source.resource === 'sales_order_file'
            ? `${t('assistantSourceOrderFile')} ${source.text}`
            : source.text,
          // A purchase order opens by its number, not on the order it is for.
          source.resource === 'purchase_order' && /^PO-\d+$/.test(source.text)
            ? [purchaseDirectoryRoute, source.text]
            : source.link,
          source.resource,
        );
    if (result.kind === 'answer' || result.kind === 'deterministic')
      for (const step of result.evidence)
        for (const record of step.records)
          add(
            t(
              step.catalog === '/products'
                ? 'assistantSourceArticle'
                : 'assistantSourcePartner',
            ),
            `${record.code} — ${record.name}`,
            [step.catalog, record.id],
            step.catalog,
          );
    return links;
  }

  protected sourceName(resource: string): Message {
    return (
      (Object.hasOwn(sourceNames, resource) && sourceNames[resource]) ||
      'assistantSourceOther'
    );
  }

  protected async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(this.t()('assistantCopied'));
    } catch {
      toast.error(this.t()('assistantCopyFailed'));
    }
  }

  protected checkLink(event: MouseEvent) {
    if (
      !this.api.credentialStillCurrent() ||
      this.transcript()?.context !== this.context()
    ) {
      event.preventDefault();
    }
  }

  // Put the chosen record's exact code in place of the ambiguous words, so
  // the next question names it; the person sends it.
  protected choose(
    question: string,
    chosen: ProposalCandidate,
    candidates: readonly ProposalCandidate[],
  ) {
    this.draft.emit(rephrase(question, chosen, candidates));
  }

  cancel() {
    this.stop();
    this.announcement.set('assistantCancelled');
  }

  clear() {
    this.stop();
    this.conversation.reset();
    this.announcement.set('assistantCleared');
    this.cleared.emit();
  }

  private stop() {
    untracked(this.pending)?.abort();
    this.pending.set(null);
    this.settle();
  }

  private settle() {
    clearTimeout(this.slowTimer);
    this.slow.set(false);
  }

  // A file is a spreadsheet to import (core#682): Master Data checks it
  // first, then the assistant answers with the dry run and a proposal.
  // `label` is shown in place of a question a page's action composed.
  // The person asked for more than this change: once it is confirmed, the
  // assistant prepares the next one. Each is confirmed on its own.
  protected decided(
    proposal: Proposal,
    decision: ProposalDecision,
    next?: string,
  ) {
    this.conversation.decide(proposal, decision);
    if (next && decision.kind === 'confirmed')
      void this.ask(this.t()('assistantGoOn').replace('{step}', next));
  }

  async ask(text: string, file?: File, label?: string, about?: AssistantAbout) {
    const context = this.context();
    const question = text.trim();
    if (
      this.pending() ||
      !validAssistantQuestion(question) ||
      !context.grant ||
      !this.api.credentialStillCurrent()
    )
      return;

    const controller = new AbortController();
    const isCurrent = () =>
      !controller.signal.aborted &&
      this.pending() === controller &&
      this.context() === context &&
      this.api.credentialStillCurrent();
    this.pending.set(controller);
    const shown = label ?? (file ? `${question}: ${file.name}` : question);
    this.asking.set(shown);
    this.steps.set([]);
    this.announcement.set(null);
    this.settle();
    this.slowTimer = setTimeout(() => {
      if (this.pending() === controller) this.slow.set(true);
    }, 10_000);
    this.reveal('.running');
    let result: Turn['result'];
    const upload = file
      ? await checkImport(file, this.api.requestHeaders(), controller.signal)
      : null;
    if (!file && receiptQuestion(question))
      result = goodsReceiptGrants.every((grant) =>
        context.grant?.permissions.includes(grant),
      )
        ? await this.handbook.receipt(controller.signal)
        : { kind: 'notice', message: 'goodsReceiptDenied' };
    else if (upload?.kind === 'unreadable')
      result = {
        kind: 'answer',
        answer: this.t()('importUnreadable').replace('{detail}', upload.detail),
        evidence: [],
        sources: [],
        documents: [],
        documentsIncomplete: false,
        documentsRanking: null,
        missingPermissions: [],
        proposal: null,
        candidates: [],
        table: null,
      };
    else if (upload && upload.kind !== 'ok')
      result = {
        kind: 'notice',
        message: (
          {
            'too-large': 'importTooLarge',
            type: 'importWrongType',
            denied: 'importDenied',
            unavailable: 'importUploadFailed',
            conflict: 'importUploadFailed',
          } as const
        )[upload.kind],
      };
    else
      result = await askWorkspaceAssistant(
        question,
        context.grant,
        this.api.requestHeaders(),
        controller.signal,
        isCurrent,
        upload?.value.id,
        upload ? undefined : this.conversation.session,
        (step) =>
          this.steps.update((steps) =>
            steps.some(({ id }) => id === step.id)
              ? steps.map((known) => (known.id === step.id ? step : known))
              : [...steps, step].slice(-12),
          ),
        about,
      );
    if (!isCurrent()) return;
    this.pending.set(null);
    this.settle();
    this.conversation.add({
      question: shown,
      result,
      // A final answer does not confirm unfinished stream events.
      steps: this.steps().filter((step) => step.state === 'done'),
    });
    this.announcement.set(
      result.kind === 'notice'
        ? result.message
        : 'workspaceHistoryAssistAnswered',
    );
    this.reveal('.assistant-turns > li:last-child');
  }

  // Bring the newest question into view once it is drawn.
  private reveal(selector: string) {
    setTimeout(() =>
      (this.host.nativeElement as HTMLElement)
        .querySelector(selector)
        ?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    );
  }
}
