import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { readAccessUsers, usersManageGrant } from './access-api';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { BrowserIdentity } from './browser-identity';
import {
  assistantMailGrant,
  dismissDuplicate,
  duplicateGrants,
  assistantRequestRoute,
  deleteAssistantRequest,
  finishAssistantRequest,
  listAssistantRequests,
  mergeDuplicate,
  readAssistantRequest,
  readAssistantSenders,
  readArticleGaps,
  readDuplicates,
  type ArticleGap,
  readStorageStatus,
  saveAssistantSenders,
  storageGrant,
  type AssistantRequest,
  type AssistantRequestDetail,
  type AssistantSender,
  type DuplicateCandidate,
  type DuplicateKind,
  type DuplicateRecord,
  type Duplicates,
  type StorageStatus,
} from './assistant-package-api';
import { ConfirmDialog } from './confirm-dialog';
import { DocumentsContext } from './documents-context';
import { Lookup, type LookupHit, type LookupSearch } from './lookup';
import type { Message } from './messages';
import { BomArticles } from './bom-articles';
import { Preferences } from './preferences';
import { RecordList, type RecordColumn } from './record-list';
import { RecordIcon } from './record-icon';
import { readDocument } from './documents-api';
import { recordScopeQuery } from './record-links';
import { SearchCenter } from './search-center';
import { Feedback, PageHeading, Section, StatusLabel } from './ui';
import { Values } from './values';

/** Loads once per company and grant; a new company or session starts over. */
abstract class ScopedPage {
  protected readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected lifetime = new AbortController();

  constructor() {
    effect(() => {
      this.api.scopedContext();
      this.api.grant();
      untracked(() => void this.reload());
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected may(permission: string): boolean {
    return this.api.grant()?.permissions.includes(permission) ?? false;
  }

  protected call() {
    return { headers: this.api.requestHeaders(), signal: this.lifetime.signal };
  }

  protected reload() {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    return this.load();
  }

  protected abstract load(): Promise<void>;
}

const reasonNames: Readonly<Record<string, Message>> = {
  same_name: 'duplicatesReason_same_name',
  similar_name: 'duplicatesReason_similar_name',
  similar_sku: 'duplicatesReason_similar_sku',
  same_supplier_article_number: 'duplicatesReason_same_supplier_article_number',
  same_attributes: 'duplicatesReason_same_attributes',
  same_mail_domain: 'duplicatesReason_same_mail_domain',
};

/** Records Master Data finds alike, side by side. A person decides; "not a
 * duplicate" is remembered for the company, nothing else changes. */
@Component({
  imports: [
    ActionIcon,
    Feedback,
    HlmBadge,
    HlmButtonImports,
    HlmToggleGroupImports,
    PageHeading,
    RecordList,
    RouterLink,
    Section,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('duplicatesTitle')"
      [description]="t()('duplicatesLead')"
    />
    <nabs-feedback
      [message]="notice() ? t()(notice()!) : merged()"
      [tone]="
        merged() && !notice()
          ? 'success'
          : notice() === 'duplicatesIgnored' || notice() === 'busy'
            ? 'neutral'
            : 'error'
      "
    />
    @if (gaps(); as gaps) {
      <nabs-section [title]="t()('gapsTitle')">
        @if (gaps === 'failed') {
          <nabs-feedback tone="error" [message]="t()('gapsFailed')" />
        } @else {
          <hlm-toggle-group
            type="single"
            variant="outline"
            class="flex-wrap"
            [nullable]="false"
            [value]="gap()?.missing"
            [attr.aria-label]="t()('gapsTitle')"
            (valueChange)="chosenGap.set($any($event))"
          >
            @for (gap of gaps; track gap.missing) {
              <button
                hlmToggleGroupItem
                class="data-[state=on]:bg-(--accent-soft) data-[state=on]:font-semibold data-[state=on]:text-(--accent)"
                [value]="gap.missing"
              >
                {{ t()(gapNames[gap.missing]) }}
                <span hlmBadge variant="secondary">{{ gap.count }}</span>
              </button>
            }
          </hlm-toggle-group>
          @if (gap(); as gap) {
            @if (gap.articles.length) {
              <nabs-record-list
                [caption]="t()(gapNames[gap.missing])"
                [hideCaption]="true"
                [columns]="gapColumns()"
                [rows]="gap.articles"
                [key]="gapKey"
              />
              @if (gap.count > gap.articles.length) {
                <p class="note">
                  {{
                    t()('gapsMore')
                      .replace('{shown}', '' + gap.articles.length)
                      .replace('{count}', '' + gap.count)
                  }}
                </p>
              }
            } @else {
              <p>{{ t()('gapsNone') }}</p>
            }
          }
        }
      </nabs-section>
    }
    @for (kind of kinds(); track kind) {
      @let found = results()[kind];
      @let articles = kind === 'articles';
      <nabs-section
        [title]="
          t()(kind === 'articles' ? 'duplicatesArticles' : 'duplicatesPartners')
        "
      >
        @if (found === 'failed') {
          <nabs-feedback
            tone="error"
            [message]="
              t()(
                articles
                  ? 'duplicatesArticlesFailed'
                  : 'duplicatesPartnersFailed'
              )
            "
          />
          <button
            hlmBtn
            variant="outline"
            size="sm"
            type="button"
            (click)="load()"
          >
            <nabs-action-icon action="retry" />
            {{ t()('duplicatesRetry') }}
          </button>
        } @else if (found) {
          @if (!found.complete) {
            <p class="note">
              {{
                t()('duplicatesIncomplete').replace(
                  '{count}',
                  '' + found.checked
                )
              }}
            </p>
          }
          @for (candidate of found.items; track candidate.id) {
            <article class="pair">
              <p class="reasons">
                @for (reason of candidate.reasons; track reason) {
                  <span>{{ reasonText(reason) }}</span>
                }
              </p>
              <div class="records">
                @for (record of candidate.records; track record.id) {
                  <dl>
                    <dt>
                      <a
                        [routerLink]="[route(kind), record.id]"
                        [queryParams]="scopeQuery()"
                        class="font-mono"
                        >{{ record.code }}</a
                      >
                    </dt>
                    <dd>
                      <bdi>{{ record.name }}</bdi>
                    </dd>
                    @for (fact of record.facts; track fact.key) {
                      <dd class="fact">
                        <bdi>{{ factText(fact) }}</bdi>
                      </dd>
                    }
                  </dl>
                }
              </div>
              @if (merging() === candidate.id) {
                <div
                  class="merge"
                  role="group"
                  [attr.aria-label]="t()('duplicatesMerge')"
                >
                  <p>{{ t()('duplicatesMergeChoose') }}</p>
                  <p class="note">
                    {{
                      t()(
                        kind === 'articles'
                          ? 'duplicatesMergeArticleEffect'
                          : 'duplicatesMergePartnerEffect'
                      )
                    }}
                  </p>
                  <div class="actions">
                    @for (record of candidate.records; track record.id) {
                      <button
                        hlmBtn
                        size="sm"
                        type="button"
                        [disabled]="working()"
                        (click)="merge(kind, candidate, record)"
                      >
                        <nabs-action-icon action="confirm" />
                        {{
                          t()('duplicatesMergeKeep').replace(
                            '{code}',
                            record.code
                          )
                        }}
                      </button>
                    }
                    <button
                      hlmBtn
                      variant="ghost"
                      size="sm"
                      type="button"
                      [disabled]="working()"
                      (click)="merging.set(null)"
                    >
                      <nabs-action-icon action="cancel" />
                      {{ t()('duplicatesMergeCancel') }}
                    </button>
                  </div>
                </div>
              } @else {
                <div class="actions">
                  @if (canMerge(kind)) {
                    <button
                      hlmBtn
                      variant="outline"
                      size="sm"
                      type="button"
                      [disabled]="working()"
                      (click)="merging.set(candidate.id)"
                    >
                      <nabs-action-icon action="move" />
                      {{ t()('duplicatesMerge') }}
                    </button>
                  }
                  @if (canDismiss(kind)) {
                    <button
                      hlmBtn
                      variant="outline"
                      size="sm"
                      type="button"
                      [disabled]="working()"
                      (click)="dismiss(kind, candidate)"
                    >
                      <nabs-action-icon action="stop" />
                      {{ t()('duplicatesIgnore') }}
                    </button>
                  }
                </div>
              }
            </article>
          } @empty {
            <p>
              {{
                t()(
                  articles ? 'duplicatesArticlesNone' : 'duplicatesPartnersNone'
                ).replace('{count}', '' + found.checked)
              }}
            </p>
          }
        }
      </nabs-section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--section-gap, var(--space-4));
    }
    .pair {
      display: grid;
      gap: var(--space-2);
      border-block-end: var(--border-width) solid var(--edge);
      padding-block: var(--space-3);
    }
    .reasons {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin: 0;
      font-size: 0.875rem;
      color: var(--muted);
    }
    .records {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
      gap: var(--space-3);
    }
    dl {
      margin: 0;
      border: var(--border-width) solid var(--edge);
      border-radius: var(--radius);
      padding: var(--space-2) var(--space-3);
    }
    dd {
      margin: 0;
    }
    .fact {
      font-size: 0.875rem;
      color: var(--muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .merge {
      display: grid;
      gap: var(--space-2);
      border: var(--border-width) solid var(--edge);
      border-radius: var(--radius);
      padding: var(--space-3);
    }
    .merge p {
      margin: 0;
    }
  `,
})
export class DuplicatesPage extends ScopedPage {
  protected readonly gapNames = {
    class: 'gapsClass',
    sales_price: 'gapsSalesPrice',
    supplier: 'gapsSupplier',
  } as const satisfies Record<ArticleGap['missing'], Message>;
  private readonly bomArticles = inject(BomArticles);
  protected readonly gaps = signal<ArticleGap[] | 'failed' | null>(null);
  protected readonly chosenGap = signal<ArticleGap['missing'] | null>(null);
  /** The chosen gap, else the first that has something to do. */
  protected readonly gap = computed(() => {
    const gaps = this.gaps();
    if (!gaps || gaps === 'failed') return null;
    return (
      gaps.find((gap) => gap.missing === this.chosenGap()) ??
      gaps.find((gap) => gap.count) ??
      gaps[0]
    );
  });
  protected readonly gapKey = (row: ArticleGap['articles'][number]) => row.id;
  protected readonly gapColumns = computed(
    (): RecordColumn<ArticleGap['articles'][number]>[] => [
      {
        key: 'sku',
        label: this.t()('sku'),
        summary: 'reference',
        header: true,
        value: (row) => row.sku,
        link: (row) => ({
          route: ['/products', row.id],
          queryParams: this.scopeQuery(),
        }),
      },
      {
        key: 'name',
        label: this.t()('name'),
        summary: 'title',
        value: (row) => row.name,
      },
    ],
  );
  protected readonly results = signal<
    Partial<Record<DuplicateKind, Duplicates | 'failed'>>
  >({});
  protected readonly notice = signal<Message | null>(null);
  protected readonly working = signal(false);
  /** The pair whose kept record the person is choosing. */
  protected readonly merging = signal<string | null>(null);
  protected readonly merged = signal('');
  protected readonly kinds = computed(() =>
    (['articles', 'partners'] as const).filter((kind) =>
      this.may(duplicateGrants[kind]),
    ),
  );

  protected route(kind: DuplicateKind) {
    return kind === 'articles' ? '/products' : '/partners';
  }

  protected reasonText(reason: string) {
    const name = reasonNames[reason];
    return name ? this.t()(name) : reason;
  }

  /** Roles come as codes, e.g. `customer, supplier`. */
  protected factText({ key, value }: { key: string; value: string }) {
    if (key !== 'roles') return value;
    return value
      .split(', ')
      .map((role) =>
        role === 'customer' || role === 'supplier' ? this.t()(role) : role,
      )
      .join(', ');
  }

  protected canDismiss(kind: DuplicateKind) {
    return this.may(
      kind === 'articles'
        ? duplicateGrants.dismissArticles
        : duplicateGrants.dismissPartners,
    );
  }

  protected async load() {
    this.results.set({});
    this.gaps.set(null);
    this.notice.set('busy');
    const signal = this.lifetime.signal;
    if (this.may(duplicateGrants.articles))
      void readArticleGaps(this.call()).then(async (read) => {
        const gaps =
          read.kind === 'ok' ? await this.withoutOwn(read.value) : 'failed';
        if (!signal.aborted) this.gaps.set(gaps);
      });
    // Each kind answers on its own: a failed one does not hide the other.
    const found: Partial<Record<DuplicateKind, Duplicates | 'failed'>> = {};
    for (const kind of untracked(this.kinds)) {
      const read = await readDuplicates(kind, this.call());
      if (signal.aborted) return;
      found[kind] = read.kind === 'ok' ? read.value : 'failed';
    }
    this.results.set(found);
    this.notice.set(null);
  }

  /** What the company builds itself needs no supplier. Only Manufacturing
   * knows its assemblies; without it the list stays as it is. */
  private async withoutOwn(gaps: ArticleGap[]): Promise<ArticleGap[]> {
    const supplier = gaps.find(({ missing }) => missing === 'supplier');
    if (!supplier?.articles.length || !untracked(this.bomArticles.shown))
      return gaps;
    const { headers, signal } = this.call();
    const own = await this.bomArticles.read(
      {
        headers,
        signal,
        current: () => !signal.aborted && this.api.credentialStillCurrent(),
      },
      supplier.articles.map(({ sku }) => sku),
    );
    if (!own?.size) return gaps;
    const articles = supplier.articles.filter(({ sku }) => !own.has(sku));
    const left = {
      ...supplier,
      articles,
      count: supplier.count - (supplier.articles.length - articles.length),
    };
    return gaps.map((gap) => (gap === supplier ? left : gap));
  }

  protected canMerge(kind: DuplicateKind) {
    return this.may(
      kind === 'articles'
        ? duplicateGrants.mergeArticles
        : duplicateGrants.mergePartners,
    );
  }

  protected async merge(
    kind: DuplicateKind,
    candidate: DuplicateCandidate,
    kept: DuplicateRecord,
  ) {
    const duplicate = candidate.records.find((record) => record !== kept);
    if (!duplicate) return;
    this.working.set(true);
    this.merged.set('');
    const written = await mergeDuplicate(kind, duplicate, kept, this.call());
    this.working.set(false);
    this.merging.set(null);
    if (written.kind !== 'ok') {
      this.notice.set(
        written.kind === 'conflict' || written.kind === 'invalid'
          ? 'duplicatesMergeRefused'
          : 'duplicatesMergeFailed',
      );
      return;
    }
    this.forget(kind, candidate);
    this.merged.set(
      this.t()('duplicatesMerged')
        .replace('{merged}', written.value.merged.code)
        .replace('{kept}', written.value.kept.code),
    );
    this.notice.set(null);
  }

  protected async dismiss(kind: DuplicateKind, candidate: DuplicateCandidate) {
    this.working.set(true);
    this.merged.set('');
    const written = await dismissDuplicate(kind, candidate, this.call());
    this.working.set(false);
    if (written.kind !== 'ok') {
      this.notice.set('duplicatesFailed');
      return;
    }
    this.forget(kind, candidate);
    this.notice.set('duplicatesIgnored');
  }

  private forget(kind: DuplicateKind, candidate: DuplicateCandidate) {
    this.results.update((results) => {
      const current = results[kind];
      return current && current !== 'failed'
        ? {
            ...results,
            [kind]: {
              ...current,
              items: current.items.filter((item) => item.id !== candidate.id),
            },
          }
        : results;
    });
  }
}

const requestStates = {
  open: { label: 'assistantRequestOpen', tone: 'warning', icon: 'pending' },
  done: { label: 'assistantRequestDone', tone: 'success', icon: 'done' },
  ignored: {
    label: 'assistantRequestIgnored',
    tone: 'neutral',
    icon: 'stopped',
  },
  rejected: {
    label: 'assistantRequestRejected',
    tone: 'error',
    icon: 'attention',
  },
} as const;

const requestState = (request: AssistantRequest) =>
  requestStates[
    request.state === 'accepted'
      ? request.doneAt
        ? 'done'
        : 'open'
      : request.state
  ];

type SenderRow = { address: string; person: LookupHit<string> | null };

/** Who may write to the assistant, and every mail it received. The mailbox
 * itself is set up with the purpose "assistant" under Mail. */
@Component({
  imports: [
    HlmLabel,
    HlmTooltip,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmInputImports,
    HlmTableImports,
    ConfirmDialog,
    Lookup,
    PageHeading,
    RouterLink,
    Section,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('assistantRequestsTitle')"
      [description]="t()('assistantRequestsLead')"
    />
    <nabs-feedback
      [message]="notice() ? t()(notice()!) : ''"
      [tone]="
        notice() === 'assistantSendersSaved' || notice() === 'mwDeleted'
          ? 'success'
          : notice() === 'busy' || !notice()
            ? 'neutral'
            : 'error'
      "
    />
    @if (notice() === 'assistantMailFailed') {
      <button hlmBtn variant="outline" type="button" (click)="reload()">
        <nabs-action-icon action="retry" />
        {{ t()('duplicatesRetry') }}
      </button>
    }
    @if (rows(); as senders) {
      <nabs-section [title]="t()('assistantSenders')">
        <p class="note">{{ t()('assistantSendersLead') }}</p>
        @for (row of senders; track $index; let index = $index) {
          <div class="sender">
            <label hlmLabel class="block">
              <span>{{ t()('assistantSenderAddress') }}</span>
              <input
                class="mt-1"
                hlmInput
                type="email"
                autocomplete="off"
                [value]="row.address"
                (input)="address(index, $any($event.target).value)"
              />
            </label>
            <div class="person">
              <label
                hlmLabel
                class="mt-3 mb-1 first:mt-0"
                [for]="'assistant-sender-' + index"
                >{{ t()('assistantSenderPerson') }}</label
              >
              <nabs-lookup
                [inputId]="'assistant-sender-' + index"
                [search]="people"
                [value]="row.person"
                (valueChange)="person(index, $event)"
              />
            </div>
            <button
              hlmBtn
              variant="outline"
              size="icon-sm"
              type="button"
              [hlmTooltip]="t()('assistantSenderRemove')"
              [attr.aria-label]="t()('assistantSenderRemove')"
              (click)="remove(index)"
            >
              <nabs-action-icon action="delete" />
            </button>
          </div>
        } @empty {
          <p>{{ t()('assistantSendersEmpty') }}</p>
        }
        <div class="actions">
          <button hlmBtn type="button" [disabled]="saving()" (click)="save()">
            <nabs-action-icon action="save" />
            {{ t()('assistantSendersSave') }}
          </button>
          <button hlmBtn variant="outline" type="button" (click)="add()">
            <nabs-action-icon action="create" />
            {{ t()('assistantSenderAdd') }}
          </button>
        </div>
      </nabs-section>
    }
    @if (requests(); as log) {
      <nabs-section [title]="t()('assistantRequestLog')">
        <div class="overflow-x-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh scope="col">{{ t()('assistantRequestReceived') }}</th>
                <th hlmTh scope="col">{{ t()('assistantRequestFrom') }}</th>
                <th hlmTh scope="col">{{ t()('mailSubject') }}</th>
                <th hlmTh scope="col">{{ t()('assistantRequestState') }}</th>
                <th hlmTh scope="col">{{ t()('assistantRequestPerson') }}</th>
                <th hlmTh scope="col">{{ t()('assistantRequestReply') }}</th>
                <th hlmTh scope="col">
                  <span class="sr-only">{{ t()('mwDelete') }}</span>
                </th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (request of log; track request.id) {
                <tr hlmTr>
                  <td hlmTd>{{ format().instant(request.receivedAt) }}</td>
                  <td hlmTd>
                    <bdi>{{ request.from }}</bdi>
                  </td>
                  <td hlmTd class="whitespace-normal">
                    @if (request.state === 'accepted') {
                      <a
                        [routerLink]="[requestRoute, request.id]"
                        [queryParams]="scopeQuery()"
                        ><bdi>{{ request.subject || '–' }}</bdi></a
                      >
                    } @else {
                      <bdi>{{ request.subject }}</bdi>
                    }
                  </td>
                  <td
                    hlmTd
                    class="whitespace-normal"
                    [title]="request.reason ?? ''"
                  >
                    @let state = stateOf(request);
                    <nabs-status-label
                      [tone]="state.tone"
                      [icon]="state.icon"
                      >{{ t()(state.label) }}</nabs-status-label
                    >
                  </td>
                  <td hlmTd>{{ request.userName ?? '—' }}</td>
                  <td hlmTd>
                    {{
                      request.reply === null
                        ? '—'
                        : t()(
                            request.reply === 'sent'
                              ? 'assistantRequestSent'
                              : 'assistantRequestNotSent'
                          )
                    }}
                  </td>
                  <td hlmTd class="text-end">
                    <button
                      hlmBtn
                      variant="ghost"
                      size="icon-sm"
                      type="button"
                      aria-haspopup="dialog"
                      [hlmTooltip]="t()('mwDelete')"
                      [attr.aria-label]="
                        t()('mwDelete') + ': ' + request.subject
                      "
                      (click)="askDelete(request)"
                    >
                      <nabs-action-icon action="delete" />
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr hlmTr>
                  <td hlmTd colspan="7">{{ t()('assistantRequestsEmpty') }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </nabs-section>
    }
    <nabs-confirm-dialog #confirm (confirmed)="deleteRequest($event)" />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap, var(--space-4));
    }
    .sender {
      display: grid;
      grid-template-columns: minmax(12rem, 1fr) minmax(12rem, 1fr) auto;
      align-items: end;
      gap: var(--space-2);
      margin-block-end: var(--space-2);
    }
    label,
    .person {
      display: grid;
      gap: var(--space-1);
      font-size: 0.875rem;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin-block-start: var(--space-3);
    }
  `,
})
export class AssistantMailPage extends ScopedPage {
  /** Null until read: saving replaces the whole list. */
  protected readonly rows = signal<SenderRow[] | null>(null);
  protected readonly requests = signal<AssistantRequest[] | null>(null);
  protected readonly notice = signal<Message | null>(null);
  protected readonly saving = signal(false);
  protected readonly stateOf = requestState;
  protected readonly requestRoute = assistantRequestRoute;
  private readonly confirm =
    viewChild.required<ConfirmDialog<AssistantRequest>>('confirm');
  private users: LookupHit<string>[] = [];

  // People of the company by name, user name or mail address.
  protected readonly people: LookupSearch<string> = async (text) => {
    const wanted = text.toLowerCase();
    return this.users
      .filter(
        (user) =>
          user.label.toLowerCase().includes(wanted) ||
          user.detail?.toLowerCase().includes(wanted),
      )
      .slice(0, 20);
  };

  protected async load() {
    this.notice.set('busy');
    this.rows.set(null);
    this.requests.set(null);
    const signal = this.lifetime.signal;
    if (!this.may(assistantMailGrant)) {
      this.notice.set('denied');
      return;
    }
    if (this.may(usersManageGrant)) {
      const people = await readAccessUsers(this.call());
      if (signal.aborted) return;
      this.users =
        people.kind === 'ok'
          ? people.value.users.map((user) => ({
              key: user.id,
              value: user.id,
              label:
                [user.firstName, user.lastName].filter(Boolean).join(' ') ||
                user.username,
              detail: user.email ?? user.username,
            }))
          : [];
    }
    const [senders, requests] = await Promise.all([
      readAssistantSenders(this.call()),
      listAssistantRequests(this.call()),
    ]);
    if (signal.aborted) return;
    if (senders.kind === 'ok')
      this.rows.set(
        senders.value.map((sender) => ({
          address: sender.address,
          person: this.users.find((user) => user.key === sender.user_id) ?? {
            key: sender.user_id,
            value: sender.user_id,
            label: sender.name ?? sender.user_id,
          },
        })),
      );
    if (requests.kind === 'ok') this.requests.set(requests.value);
    this.notice.set(
      senders.kind === 'ok' && requests.kind === 'ok'
        ? null
        : 'assistantMailFailed',
    );
  }

  protected askDelete(request: AssistantRequest) {
    const t = this.t();
    this.confirm().ask({
      value: request,
      title: t('mwDeleteTitle'),
      text: `${request.subject}\n${t('assistantRequestDeleteHelp')}`.trim(),
      action: t('mwDeleteConfirm'),
      icon: 'delete',
      destructive: true,
    });
  }

  protected async deleteRequest(request: AssistantRequest) {
    const signal = this.lifetime.signal;
    const deleted = await deleteAssistantRequest(request.id, this.call());
    if (signal.aborted) return;
    if (deleted.kind === 'ok') {
      this.requests.update(
        (log) => log?.filter(({ id }) => id !== request.id) ?? null,
      );
      this.notice.set('mwDeleted');
    } else this.notice.set('mwActionFailed');
  }

  protected add() {
    this.rows.update((rows) => [
      ...(rows ?? []),
      { address: '', person: null },
    ]);
  }

  protected remove(index: number) {
    this.rows.update((rows) => rows?.filter((_, at) => at !== index) ?? null);
  }

  protected address(index: number, value: string) {
    this.change(index, { address: value });
  }

  protected person(index: number, value: LookupHit<string> | null) {
    this.change(index, { person: value });
  }

  private change(index: number, change: Partial<SenderRow>) {
    this.rows.update(
      (rows) =>
        rows?.map((row, at) => (at === index ? { ...row, ...change } : row)) ??
        null,
    );
  }

  protected async save() {
    const items: AssistantSender[] = [];
    for (const { address, person } of this.rows() ?? []) {
      if (!address.includes('@') || !person) {
        this.notice.set('assistantSendersInvalid');
        return;
      }
      items.push({
        address: address.trim(),
        user_id: person.value,
        name: person.label.slice(0, 120),
      });
    }
    this.saving.set(true);
    const saved = await saveAssistantSenders(items, this.call());
    this.saving.set(false);
    this.notice.set(
      saved.kind === 'ok'
        ? 'assistantSendersSaved'
        : saved.kind === 'invalid'
          ? 'assistantSendersInvalid'
          : 'assistantSendersFailed',
    );
  }
}

/** One mailed request of the signed-in person: what was asked, and the
 * assistant preparing proposals from it with this person's own rights. */
@Component({
  imports: [ActionIcon, Feedback, HlmButtonImports, PageHeading, Section],
  template: `
    @let request = detail();
    <nabs-page-heading
      [title]="request?.subject || t()('assistantRequestTitle')"
      [crumbs]="[{ label: 'assistantTitle', route: '/' }]"
    >
      @if (request && request.state === 'accepted' && !request.doneAt) {
        @if (assistant()) {
          <button hlmBtn type="button" (click)="prepare(request)">
            <nabs-action-icon action="prepare" />
            {{ t()('assistantRequestPrepare') }}
          </button>
        }
        <button
          hlmBtn
          variant="outline"
          type="button"
          [disabled]="working()"
          (click)="finish(request)"
        >
          <nabs-action-icon action="finish" />
          {{ t()('assistantRequestDone') }}
        </button>
      }
    </nabs-page-heading>
    <nabs-feedback
      [message]="notice() ? t()(notice()!) : ''"
      [tone]="notice() === 'busy' || !notice() ? 'neutral' : 'error'"
    />
    @if (request) {
      <dl class="facts">
        <dt>{{ t()('assistantRequestFrom') }}</dt>
        <dd>
          <bdi>{{ request.from }}</bdi>
        </dd>
        <dt>{{ t()('assistantRequestReceived') }}</dt>
        <dd>{{ format().instant(request.receivedAt) }}</dd>
        @if (request.attachments.length) {
          <dt>{{ t()('assistantRequestAttachments') }}</dt>
          <dd>{{ request.attachments.join(', ') }}</dd>
        }
        @if (request.doneAt; as done) {
          <dt>{{ t()('assistantRequestState') }}</dt>
          <dd>
            {{
              t()('assistantRequestIsDone').replace(
                '{date}',
                format().instant(done)
              )
            }}
          </dd>
        }
      </dl>
      <nabs-section [title]="t()('assistantRequestText')">
        <pre dir="auto">{{ request.text }}</pre>
      </nabs-section>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--section-gap, var(--space-4));
    }
    .facts {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: var(--space-1) var(--space-3);
      margin: 0;
    }
    dd {
      margin: 0;
    }
    pre {
      margin: 0;
      white-space: pre-wrap;
      font-family: inherit;
    }
  `,
})
export class AssistantRequestPage extends ScopedPage {
  private readonly id = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id'))),
  );
  private readonly searchCenter = inject(SearchCenter);
  private readonly identity = inject(BrowserIdentity);
  protected readonly assistant = computed(
    () => this.identity.available()?.workspaceAssistant === true,
  );
  protected readonly detail = signal<AssistantRequestDetail | null>(null);
  protected readonly notice = signal<Message | null>(null);
  protected readonly working = signal(false);

  constructor() {
    super();
    effect(() => {
      this.id();
      untracked(() => void this.reload());
    });
  }

  protected async load() {
    const id = this.id();
    this.detail.set(null);
    if (!id) return;
    this.notice.set('busy');
    const read = await readAssistantRequest(id, this.call());
    if (this.lifetime.signal.aborted) return;
    if (read.kind === 'ok') {
      this.detail.set(read.value);
      this.notice.set(null);
    } else
      this.notice.set(
        read.kind === 'missing'
          ? 'assistantRequestMissing'
          : 'assistantRequestFailed',
      );
  }

  protected prepare(request: AssistantRequestDetail) {
    this.searchCenter.ask(
      request.subject || request.text.slice(0, 200),
      undefined,
      {
        request_id: request.id,
      },
    );
  }

  protected async finish(request: AssistantRequestDetail) {
    this.working.set(true);
    const done = await finishAssistantRequest(request.id, this.call());
    this.working.set(false);
    if (done.kind === 'ok') await this.reload();
    else this.notice.set('assistantRequestFailed');
  }
}

/** What Documents keeps: documents by kind, the search index backlog and the
 * object storage, from the owner's status. */
@Component({
  imports: [
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmTableImports,
    PageHeading,
    RecordIcon,
    RouterLink,
    Section,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('storageTitle')"
      [description]="t()('storageLead')"
    >
      <button hlmBtn variant="outline" type="button" (click)="reload()">
        <nabs-action-icon action="retry" />
        {{ t()('documentsRefresh') }}
      </button>
    </nabs-page-heading>
    <nabs-feedback
      [message]="notice() ? t()(notice()!) : ''"
      [tone]="notice() === 'busy' || !notice() ? 'neutral' : 'error'"
    />
    @if (status(); as current) {
      <div class="metrics">
        <nabs-section [title]="t()('storageObjects')">
          <p class="figure">{{ current.storage.objects }}</p>
          <p class="note">
            {{ t()('storageSize') }}:
            {{ documents.size(current.storage.bytes) }}
          </p>
          <p [class.error]="!current.storage.reachable">
            <nabs-action-icon
              [action]="current.storage.reachable ? 'confirm' : 'warning'"
            />
            {{
              t()(
                current.storage.reachable
                  ? 'storageReachable'
                  : 'storageUnreachable'
              )
            }}
          </p>
        </nabs-section>
        <nabs-section [title]="t()('storageIndexing')">
          <p class="figure">{{ current.indexing.pending }}</p>
          <p class="note">{{ t()('storagePending') }}</p>
          <p [class.error]="current.indexing.failed > 0">
            {{ t()('storageFailed') }}: {{ current.indexing.failed }}
          </p>
        </nabs-section>
      </div>
      <nabs-section [title]="t()('storageDocuments')">
        <table hlmTable>
          <thead hlmTHead>
            <tr hlmTr>
              <th hlmTh scope="col">{{ t()('documentsCategory') }}</th>
              <th hlmTh scope="col" class="text-right">
                {{ t()('storageCount') }}
              </th>
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (kind of current.documents; track kind.category) {
              <tr hlmTr>
                <td hlmTd>
                  {{
                    documents.categoryName(kind.category) ||
                      t()('storageUncategorized')
                  }}
                </td>
                <td hlmTd class="text-right tabular-nums">{{ kind.count }}</td>
              </tr>
            }
          </tbody>
        </table>
      </nabs-section>
      @if (current.indexing.errors.length) {
        <nabs-section [title]="t()('storageErrors')">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh scope="col">{{ t()('storageDocument') }}</th>
                <th hlmTh scope="col">{{ t()('storageVersion') }}</th>
                <th hlmTh scope="col">{{ t()('storageAt') }}</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (error of current.indexing.errors; track $index) {
                <tr hlmTr>
                  <td hlmTd>
                    <a
                      [routerLink]="['/documents', error.documentId]"
                      [queryParams]="scopeQuery()"
                      ><nabs-record-icon
                        class="me-1.5 align-[-0.15em]"
                        kind="document"
                      /><bdi>{{
                        titles().get(error.documentId) ?? t()('storageDocument')
                      }}</bdi></a
                    >
                  </td>
                  <td hlmTd>{{ error.version }}</td>
                  <td hlmTd>{{ format().instant(error.at) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </nabs-section>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--section-gap, var(--space-4));
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
      gap: var(--section-gap, var(--space-4));
    }
    .figure {
      margin: 0;
      font-size: 1.75rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    p {
      margin-block: var(--space-1);
    }
    .error {
      color: var(--error);
    }
  `,
})
export class StoragePage extends ScopedPage {
  protected readonly documents = inject(DocumentsContext);
  protected readonly status = signal<StorageStatus | null>(null);
  protected readonly titles = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly notice = signal<Message | null>(null);

  protected async load() {
    if (!this.may(storageGrant)) {
      this.notice.set('denied');
      return;
    }
    this.notice.set('busy');
    const read = await readStorageStatus(this.call());
    if (this.lifetime.signal.aborted) return;
    this.status.set(read.kind === 'ok' ? read.value : null);
    this.notice.set(read.kind === 'ok' ? null : 'storageFailedLoad');
    if (read.kind === 'ok') void this.name(read.value);
  }

  /** What could not be read is named, so the person knows which file it is. */
  private async name(status: StorageStatus) {
    const { headers, signal } = this.call();
    const ids = new Set(
      status.indexing.errors.map((error) => error.documentId),
    );
    const read = await Promise.all(
      [...ids].map(async (id) => {
        const result = await readDocument(id, headers, signal);
        return result.ok ? [[id, result.value.title] as const] : [];
      }),
    );
    if (!signal.aborted) this.titles.set(new Map(read.flat()));
  }
}
