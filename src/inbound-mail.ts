import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { MailDeleteDialog } from './mail-dialogs';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { formatBytes } from './administration-format';
import { ArticleApi, isArticleId } from './article-api';
import { DocumentTitle } from './document-title';
import {
  inboundMailRoute,
  mailAttachmentPath,
  mailGrants,
  readMail,
  type Mail,
  type MailAttachment,
} from './mail-api';
import { mailErrorText } from './mail-errors';
import type { Message } from './messages';
import { Preferences } from './preferences';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { FilterBar, type ActiveFilter } from './filter-bar';
import {
  mailRecords,
  mailWorkGrants,
  readMailWork,
  readReceived,
  readWorkMail,
  type MailWorkState,
  type WorkMail,
} from './mail-work-api';
import { MailPrepare } from './mail-prepare';
import { MailAssignDialog } from './mail-dialogs';
import { mailRecordLabel, mailRecordLink } from './mail-work-links';
import { saveBlob } from './sales-invoice-api';
import { quotationGrants, salesQuotationsRoute } from './sales-quotation-api';
import {
  readFile,
  receiveFromMail,
  supplierInvoiceGrants,
  supplierInvoicesRoute,
} from './supplier-invoice-api';
import {
  receiveNotice,
  ReceiveNoticeView,
  type ReceiveNotice,
} from './supplier-invoice-upload';
import {
  Feedback,
  ListPanel,
  PageHeading,
  parentCrumbs,
  StatusLabel,
} from './ui';
import { Values } from './values';

const kinds: Record<string, Message> = {
  pdf: 'inboxKind_pdf',
  e_invoice: 'inboxKind_e_invoice',
  png: 'inboxKind_png',
  jpeg: 'inboxKind_jpeg',
  text: 'inboxKind_text',
  csv: 'inboxKind_csv',
};

/** The owner's reason as a sentence of its own. */
const sentence = (text: string) =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** "Attachment X skipped: reason" or "file · kind", in plain words. */
function attachmentText(
  t: (key: Message) => string,
  attachment: MailAttachment,
) {
  if (attachment.status === 'skipped')
    return t('inboxAttachmentSkipped')
      .replace('{name}', attachment.fileName)
      .replace('{reason}', mailErrorText(attachment.reason ?? '–', t));
  return `${attachment.fileName} · ${t(kinds[attachment.kind ?? ''] ?? 'inboxKindOther')}`;
}

// Mail received in the company mailbox (core#812): sender, subject, date
// and what happened to each attachment. Skipped mail and attachments show
// the intake filter's reason; nothing skipped was stored or opened.
@Component({
  imports: [
    HlmTooltip,
    MailDeleteDialog,
    ActionIcon,
    Feedback,
    FilterBar,
    HlmButton,
    ListPanel,
    PageHeading,
    RecordCell,
    RecordList,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading [title]="t()('inboundMail')" />
    @if (!canRead()) {
      <nabs-feedback
        [message]="t()(api.freshCredential() ? 'inboxDenied' : 'siSignIn')"
      />
    } @else {
      <section
        nabsListPanel
        headingId="inbound-mail-results"
        [showTitle]="false"
        [title]="t()('inboundMail')"
      >
        <nabs-filter-bar
          [chipsOnly]="true"
          [facets]="facets()"
          [active]="activeFilters()"
          (chosen)="show($event.value)"
          (cleared)="show('all')"
          (removed)="show('all')"
        />
        @let state = loaded();
        @if (state.kind === 'loading') {
          <nabs-feedback [message]="t()('busy')" />
        } @else if (state.kind === 'denied') {
          <nabs-feedback tone="error" [message]="t()('inboxDenied')" />
        } @else if (state.kind === 'failed') {
          <nabs-feedback tone="error" [message]="t()('inboxUnavailable')" />
          <button hlmBtn variant="outline" type="button" (click)="reload()">
            <nabs-action-icon action="retry" />
            {{ t()('inboxRetry') }}
          </button>
        } @else if (state.kind === 'ok') {
          @let items = state.items;
          @if (items.length) {
            <nabs-record-list
              [caption]="t()('inboundMail')"
              [hideCaption]="true"
              [columns]="columns()"
              [rows]="items"
              key="id"
            >
              <ng-template [nabsCellOf]="items" nabsCell="attachments" let-mail>
                @if (mail.attachments.length) {
                  <ul class="m-0 grid list-none gap-0.5 p-0">
                    @for (file of mail.attachments; track $index) {
                      <li
                        class="inline-flex items-start gap-1"
                        [class.text-muted-foreground]="
                          file.status === 'skipped'
                        "
                      >
                        <nabs-action-icon
                          class="mt-0.5"
                          [action]="
                            file.status === 'skipped'
                              ? 'stop'
                              : file.kind === 'e_invoice'
                                ? 'eInvoice'
                                : 'file'
                          "
                        />
                        {{ attachmentText(t(), file) }}
                      </li>
                    }
                  </ul>
                } @else {
                  <span class="text-muted-foreground">{{
                    t()('inboxNoAttachments')
                  }}</span>
                }
              </ng-template>
              <ng-template [nabsCellOf]="items" nabsCell="work" let-mail>
                @if (mail.work; as work) {
                  <span class="grid justify-items-start gap-0.5">
                    <nabs-status-label
                      [tone]="workTone[work.state]"
                      [icon]="workIcon[work.state]"
                      >{{ t()(workLabel[work.state]) }}</nabs-status-label
                    >
                    @if (work.state === 'deleted' && mail.trash; as trash) {
                      <span class="text-xs text-muted-foreground">{{
                        t()(trashLabel[trash.state])
                      }}</span>
                    } @else if (
                      work.state === 'new' && !recordsOf(mail).length
                    ) {
                      <span class="text-xs text-muted-foreground">{{
                        t()('inboxUnassigned')
                      }}</span>
                    } @else {
                      <span class="text-xs text-muted-foreground">{{
                        recordText(mail)
                      }}</span>
                    }
                  </span>
                }
              </ng-template>
              <ng-template [nabsCellOf]="items" nabsCell="status" let-mail>
                @if (mail.state === 'skipped') {
                  <span class="grid justify-items-start gap-0.5">
                    <nabs-status-label tone="warning">{{
                      t()('mailSkipped')
                    }}</nabs-status-label>
                    @if (mail.reason) {
                      <span class="text-sm text-muted-foreground">{{
                        sentence(mailErrorText(mail.reason, t()))
                      }}</span>
                    }
                  </span>
                } @else {
                  <nabs-status-label>{{
                    t()('mailReceived')
                  }}</nabs-status-label>
                }
              </ng-template>
              <ng-template [nabsCellOf]="items" nabsCell="actions" let-mail>
                @if (mail.work && mail.work.state !== 'deleted') {
                  <button
                    hlmBtn
                    variant="ghost"
                    size="icon-sm"
                    type="button"
                    aria-haspopup="dialog"
                    [hlmTooltip]="t()('mwDelete')"
                    [attr.aria-label]="t()('mwDelete') + ': ' + mail.subject"
                    (click)="remove.open(mail)"
                  >
                    <nabs-action-icon action="delete" />
                  </button>
                }
              </ng-template>
            </nabs-record-list>
          } @else {
            <nabs-feedback [message]="t()('inboxEmpty')" />
          }
          @if (state.more && view() === 'all') {
            <button
              hlmBtn
              variant="outline"
              size="sm"
              type="button"
              [disabled]="moreBusy()"
              (click)="more(items)"
            >
              <nabs-action-icon action="history" />
              {{ t()('inboxMore') }}
            </button>
          }
        }
      </section>
      <nabs-mail-delete-dialog #remove (changed)="reload()" />
    }
  `,
})
export class InboundMail {
  protected readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  protected readonly attachmentText = attachmentText;
  protected readonly sentence = sentence;
  protected readonly mailErrorText = mailErrorText;
  private readonly router = inject(Router);
  private readonly link = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  /** `unassigned`: new received mail that no record holds yet. */
  protected readonly view = computed(() =>
    this.link().get('view') === 'unassigned' &&
    (this.api.grant()?.permissions.includes(mailWorkGrants.process) ?? false)
      ? 'unassigned'
      : 'all',
  );
  protected readonly workLabel = {
    new: 'mwState_new',
    assigned: 'mwState_assigned',
    done: 'mwState_done',
    deleted: 'mwState_deleted',
  } as const satisfies Record<MailWorkState, Message>;
  protected readonly workTone = {
    new: 'warning',
    assigned: 'neutral',
    done: 'success',
    deleted: 'neutral',
  } as const;
  protected readonly workIcon = {
    new: 'attention',
    assigned: 'pending',
    done: 'done',
    deleted: 'stopped',
  } as const;
  protected readonly trashLabel = {
    pending: 'inboxTrashPending',
    moved: 'inboxTrashMoved',
    not_found: 'inboxTrashNotFound',
    failed: 'inboxTrashFailed',
  } as const satisfies Record<string, Message>;
  protected readonly facets = computed(() =>
    this.api.grant()?.permissions.includes(mailWorkGrants.process)
      ? [
          {
            key: 'view',
            label: this.t()('inboxShow'),
            options: [
              { value: 'all', label: this.t()('inboxAll') },
              {
                value: 'unassigned',
                label: this.t()('inboxFilterUnassigned'),
              },
            ],
          },
        ]
      : [],
  );
  protected readonly activeFilters = computed((): ActiveFilter[] =>
    this.view() === 'unassigned'
      ? [
          {
            key: 'view',
            label: `${this.t()('inboxShow')}: ${this.t()('inboxFilterUnassigned')}`,
          },
        ]
      : [],
  );
  protected show(value: string) {
    const view = value === 'unassigned' ? 'unassigned' : null;
    void this.router.navigate([], {
      queryParams: { view },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  protected recordsOf(mail: WorkMail) {
    return mailRecords(mail);
  }
  /** The records the mail belongs to, or else the partner it is tied to. */
  protected recordText(mail: WorkMail) {
    const records = mailRecords(mail);
    return (
      records.length
        ? records
        : mail.references.filter(({ kind }) => kind === 'partner')
    )
      .map((ref) => mailRecordLabel(this.t(), ref))
      .join(', ');
  }
  protected readonly canRead = computed(
    () =>
      this.api.freshCredential() &&
      (this.api.grant()?.permissions.includes(mailGrants.read) ?? false),
  );
  private readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly reloads = signal(0);
  protected readonly loaded = signal<
    | { kind: 'loading' | 'denied' | 'failed' }
    | { kind: 'ok'; items: WorkMail[]; more: boolean }
  >({ kind: 'loading' });
  protected readonly moreBusy = signal(false);
  private controller = new AbortController();
  protected readonly columns = computed((): RecordColumn<WorkMail>[] => {
    const t = this.t();
    const format = this.format();
    const scope = this.scopeQuery();
    return [
      {
        key: 'received',
        label: t('inboxReceived'),
        value: (mail) => format.instant(mail.createdAt),
        sort: (mail) => mail.createdAt,
      },
      {
        key: 'from',
        summary: 'reference',
        label: t('inboxFrom'),
        value: (mail) => mail.from,
        sort: (mail) => mail.from,
      },
      {
        key: 'subject',
        summary: 'title',
        label: t('mailSubject'),
        header: true,
        wrap: true,
        value: (mail) => mail.subject,
        sort: (mail) => mail.subject,
        link: (mail) =>
          scope
            ? { route: [inboundMailRoute, mail.id], queryParams: scope }
            : null,
      },
      { key: 'attachments', label: t('inboxAttachments') },
      { key: 'work', label: t('inboxWork') },
      { key: 'status', summary: 'status', label: t('inboxStatus') },
      ...(this.api.grant()?.permissions.includes(mailWorkGrants.process)
        ? [{ key: 'actions', label: t('mwDelete'), hiddenLabel: true }]
        : []),
    ];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
    effect((onCleanup) => {
      this.api.scopedContext();
      this.reloads();
      const view = this.view();
      if (!this.canRead() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      this.controller = controller;
      onCleanup(() => controller.abort());
      this.loaded.set({ kind: 'loading' });
      this.moreBusy.set(false);
      const headers = this.api.requestHeaders();
      if (view === 'unassigned') {
        // New mail of every purpose; those without a record are unassigned.
        void readMailWork(
          { state: 'new', limit: 200 },
          headers,
          controller.signal,
        ).then((read) => {
          if (controller.signal.aborted) return;
          this.loaded.set(
            read.kind === 'ok'
              ? {
                  kind: 'ok',
                  items: read.value.items
                    .filter((mail) => !mailRecords(mail).length)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
                  more: false,
                }
              : { kind: read.kind === 'denied' ? 'denied' : 'failed' },
          );
        });
        return;
      }
      void readReceived(headers, controller.signal).then((read) => {
        if (controller.signal.aborted) return;
        this.loaded.set(
          read.kind === 'ok'
            ? { kind: 'ok', items: read.value, more: read.value.length >= 50 }
            : { kind: read.kind === 'denied' ? 'denied' : 'failed' },
        );
      });
    });
  }

  protected reload() {
    this.reloads.update((value) => value + 1);
  }

  protected async more(items: WorkMail[]) {
    const last = items.at(-1);
    if (!last || this.moreBusy()) return;
    const controller = this.controller;
    this.moreBusy.set(true);
    const read = await readReceived(
      this.api.requestHeaders(),
      controller.signal,
      last.createdAt,
    );
    if (controller.signal.aborted) return;
    this.moreBusy.set(false);
    if (read.kind !== 'ok') {
      this.loaded.set({ kind: read.kind === 'denied' ? 'denied' : 'failed' });
      return;
    }
    const known = new Set(items.map(({ id }) => id));
    this.loaded.set({
      kind: 'ok',
      items: [...items, ...read.value.filter(({ id }) => !known.has(id))],
      more: read.value.length >= 50,
    });
  }
}

type Row = MailAttachment & { index: number };

// One received mail: its plain text (never rendered as markup) and the
// attachments; kept ones download with the bearer token, an e-invoice can
// be checked as a supplier invoice.
@Component({
  imports: [
    RecordIcon,
    ActionIcon,
    Feedback,
    HlmButton,
    MailAssignDialog,
    PageHeading,
    ReceiveNoticeView,
    RecordCell,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading
      [title]="mail()?.subject ?? t()('inboundMail')"
      [subtitle]="mail()?.from"
      [crumbs]="crumbs()"
    />
    @if (message(); as notice) {
      <nabs-feedback
        [tone]="notice === 'busy' ? 'neutral' : 'error'"
        [message]="t()(notice)"
      />
    }
    @if (mail(); as current) {
      <div class="grid gap-4">
        @if (assigned(); as label) {
          <nabs-feedback
            tone="neutral"
            [message]="t()('mwAssignSaved').replace('{record}', label)"
          />
        }
        @if (quotation() || preparable() || assignable() || serviceCase()) {
          <div class="flex flex-wrap gap-2">
            @if (preparable(); as work) {
              <!-- The assistant prepares what the mail asks for, e.g. the
                   supplier's dates on the purchase order; one click confirms. -->
              <button
                hlmBtn
                type="button"
                [title]="t()('mwPrepareHint')"
                (click)="prepares.prepare(work)"
              >
                <nabs-action-icon action="prepare" />
                {{ t()('mwPrepare') }}
              </button>
            }
            @if (quotation()) {
              <a
                hlmBtn
                [variant]="preparable() ? 'outline' : 'default'"
                class="no-underline"
                [routerLink]="quotationRoute"
                [queryParams]="{ mail: current.id }"
              >
                <nabs-action-icon action="create" />
                {{ t()('mwCreateQuotation') }}
              </a>
            }
            @if (serviceCase(); as target) {
              <a
                hlmBtn
                variant="outline"
                class="no-underline"
                [routerLink]="target.route"
                [queryParams]="target.queryParams"
              >
                <nabs-action-icon action="service" />
                {{ t()('serviceCaseCreateFromMail') }}
              </a>
            }
            @if (assignable(); as work) {
              <button
                hlmBtn
                type="button"
                variant="outline"
                aria-haspopup="dialog"
                (click)="assign.open(work)"
              >
                <nabs-action-icon action="link" />
                {{ t()('mwAssign') }}
              </button>
            }
          </div>
          <nabs-mail-assign-dialog
            #assign
            (assigned)="work.set($event.mail); assigned.set($event.label)"
          />
        }
        <section
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="inbound-mail-facts"
        >
          <h2 id="inbound-mail-facts" class="mt-0 mb-3 text-base font-semibold">
            {{ t()('inboxMessage') }}
          </h2>
          @if (current.state === 'skipped') {
            <nabs-feedback
              tone="error"
              [message]="
                t()('inboxMailSkipped').replace(
                  '{reason}',
                  mailErrorText(current.reason ?? '–', t())
                )
              "
            />
          }
          <dl
            class="m-0 mb-3 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
          >
            <dt>{{ t()('inboxFrom') }}</dt>
            <dd>{{ current.from }}</dd>
            <dt>{{ t()('mailTo') }}</dt>
            <dd>{{ current.to.join(', ') }}</dd>
            <dt>{{ t()('inboxReceived') }}</dt>
            <dd>{{ format().instant(current.createdAt) }}</dd>
            @if (records().length) {
              <dt>{{ t()('mwBelongsTo') }}</dt>
              <dd class="flex flex-wrap gap-x-3">
                @for (record of records(); track record.route[1]) {
                  <a
                    [routerLink]="record.route"
                    [queryParams]="record.queryParams"
                    ><nabs-record-icon
                      class="me-1.5 align-[-0.15em]"
                      [kind]="record.route[0]"
                    />{{ record.label }}</a
                  >
                }
              </dd>
            }
            @if (current.size !== null) {
              <dt>{{ t()('inboxSize') }}</dt>
              <dd>{{ size(current.size) }}</dd>
            }
          </dl>
          @if (current.text) {
            <pre
              class="m-0 max-h-[32rem] overflow-auto rounded-md border bg-muted/40 p-3 font-sans text-sm whitespace-pre-wrap"
              >{{ current.text }}</pre>
          } @else {
            <p class="m-0 text-muted-foreground">{{ t()('inboxTextNone') }}</p>
          }
        </section>
        <section
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="inbound-mail-attachments"
        >
          <h2
            id="inbound-mail-attachments"
            class="mt-0 mb-3 text-base font-semibold"
          >
            {{ t()('inboxAttachments') }}
          </h2>
          @let rows = attachmentRows();
          <nabs-record-list
            [caption]="t()('inboxAttachments')"
            [hideCaption]="true"
            [columns]="columns()"
            [rows]="rows"
            [phoneSort]="false"
            [emptyText]="t()('inboxNoAttachments')"
            key="index"
          >
            <ng-template [nabsCellOf]="rows" nabsCell="status" let-row>
              @if (row.status === 'skipped') {
                <span class="grid justify-items-start gap-0.5">
                  <nabs-status-label tone="warning">{{
                    t()('mailSkipped')
                  }}</nabs-status-label>
                  <span class="text-sm text-muted-foreground">{{
                    sentence(mailErrorText(row.reason ?? '', t()))
                  }}</span>
                </span>
              } @else {
                <nabs-status-label tone="success">{{
                  t()('inboxAttachmentKept')
                }}</nabs-status-label>
              }
            </ng-template>
            <ng-template
              [nabsCellOf]="rows"
              nabsCell="actions"
              [hiddenLabel]="true"
              let-row
            >
              @if (
                row.status !== 'skipped' && current.direction === 'inbound'
              ) {
                <span class="flex flex-wrap gap-2">
                  @if (row.kind === 'e_invoice' && canReceive()) {
                    <button
                      hlmBtn
                      size="sm"
                      type="button"
                      [disabled]="busy()"
                      (click)="check(current, row)"
                    >
                      <nabs-action-icon action="invoice" />
                      {{ t()('inboxCheckInvoice') }}
                    </button>
                  }
                  <button
                    hlmBtn
                    size="sm"
                    variant="outline"
                    type="button"
                    [disabled]="busy()"
                    (click)="download(current, row)"
                  >
                    <nabs-action-icon action="download" />
                    {{ t()('inboxDownload') }}
                  </button>
                </span>
              }
            </ng-template>
          </nabs-record-list>
          <nabs-receive-notice [notice]="notice()" />
        </section>
      </div>
    }
  `,
})
export class InboundMailDetail {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  private readonly path = toSignal(this.route.url, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly access = computed(() => {
    const id = this.path()[2]?.path;
    const scope =
      this.query().keys.length === 2
        ? recordLinkScope(this.query())
        : 'invalid';
    if (!id || !isArticleId(id) || !scope || scope === 'invalid')
      return { error: 'recordScopeDenied' } as const;
    if (!this.api.freshCredential()) return { error: 'siSignIn' } as const;
    const error = recordScopeStatus(
      scope,
      this.api.grant(),
      this.api.grants(),
      mailGrants.read,
    );
    if (error) return { error };
    return { id: id.toLowerCase(), context: this.api.scopedContext() };
  });
  private readonly result = linkedSignal<
    unknown,
    { kind: 'ok'; value: Mail } | { kind: 'failed'; message: Message } | null
  >({ source: this.access, computation: () => null });
  protected readonly mail = computed(() => {
    const result = this.result();
    return result?.kind === 'ok' ? result.value : null;
  });
  protected readonly prepares = inject(MailPrepare);
  /** The work view of the mail: what the assistant can prepare from it. */
  protected readonly work = linkedSignal<unknown, WorkMail | null>({
    source: this.access,
    computation: () => null,
  });
  protected readonly assigned = linkedSignal<unknown, string | null>({
    source: this.access,
    computation: () => null,
  });
  /** The records the mail belongs to, each a link. */
  protected readonly records = computed(() =>
    (this.work()?.references ?? []).flatMap((ref) => {
      const link = mailRecordLink(ref, recordScopeQuery(this.api.grant()));
      return link ? [{ ...link, label: mailRecordLabel(this.t(), ref) }] : [];
    }),
  );
  /** Received mail still to work on can be assigned here, as in its list. */
  protected readonly assignable = computed(() => {
    const work = this.work();
    return work &&
      work.direction === 'inbound' &&
      work.work?.state !== 'done' &&
      work.work?.state !== 'deleted' &&
      (this.api.grant()?.permissions.includes(mailWorkGrants.process) ?? false)
      ? work
      : null;
  });
  protected readonly preparable = computed(() => {
    const work = this.work();
    return work && this.prepares.can(work) ? work : null;
  });
  /** A customer's request becomes a quotation the person checks and saves. */
  protected readonly quotationRoute = [salesQuotationsRoute];
  protected readonly serviceCase = computed(() => {
    const work = this.work();
    return work ? this.prepares.serviceCase(work) : null;
  });
  protected readonly quotation = computed(() => {
    const mail = this.mail();
    const permissions = this.api.grant()?.permissions ?? [];
    return (
      !!mail?.customerRequest &&
      mail.direction === 'inbound' &&
      mail.state === 'received' &&
      permissions.includes(quotationGrants.read) &&
      permissions.includes(quotationGrants.draft)
    );
  });
  protected readonly message = computed<Message | null>(() => {
    const error = this.access().error;
    if (error) return error;
    const result = this.result();
    if (!result) return 'busy';
    return result.kind === 'ok' ? null : result.message;
  });
  protected readonly crumbs = computed(() =>
    parentCrumbs({ label: this.t()('inboundMail'), route: [inboundMailRoute] }),
  );
  protected readonly canReceive = computed(
    () =>
      this.api.grant()?.permissions.includes(supplierInvoiceGrants.receive) ??
      false,
  );
  protected readonly attachmentRows = computed((): Row[] =>
    (this.mail()?.attachments ?? []).map((attachment, index) => ({
      ...attachment,
      index,
    })),
  );
  protected readonly columns = computed((): RecordColumn<Row>[] => {
    const t = this.t();
    return [
      {
        key: 'file',
        summary: 'title',
        label: t('inboxFile'),
        header: true,
        wrap: true,
        value: (row) => row.fileName,
      },
      {
        key: 'type',
        label: t('inboxType'),
        value: (row) =>
          row.status === 'skipped'
            ? row.mediaType
            : t(kinds[row.kind ?? ''] ?? 'inboxKindOther'),
      },
      {
        key: 'size',
        label: t('inboxSize'),
        numeric: true,
        value: (row) => this.size(row.size),
      },
      { key: 'status', summary: 'status', label: t('inboxStatus') },
      { key: 'actions', label: t('inboxDownload'), hiddenLabel: true },
    ];
  });
  protected readonly size = (bytes: number) =>
    formatBytes(this.preferences.locale(), bytes).split(' (')[0];
  protected readonly sentence = sentence;
  protected readonly mailErrorText = mailErrorText;
  protected readonly busy = signal(false);
  protected readonly notice = signal<ReceiveNotice | null>(null);
  private lifetime = new AbortController();

  constructor() {
    inject(DocumentTitle).record(() => this.mail()?.subject);
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect((onCleanup) => {
      const access = this.access();
      if (!access.id || !this.api.credentialStillCurrent()) return;
      this.lifetime.abort();
      this.lifetime = new AbortController();
      this.notice.set(null);
      this.busy.set(false);
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readWorkMail(
        access.id,
        this.api.requestHeaders(),
        controller.signal,
      ).then((read) => {
        if (!controller.signal.aborted && read.kind === 'ok')
          this.work.set(read.value);
      });
      void readMail(
        access.id,
        this.api.requestHeaders(),
        controller.signal,
      ).then((read) => {
        if (controller.signal.aborted) return;
        this.result.set(
          read.kind === 'ok'
            ? read
            : {
                kind: 'failed',
                message:
                  read.kind === 'denied'
                    ? 'inboxDenied'
                    : read.kind === 'missing'
                      ? 'inboxMissing'
                      : 'inboxReadFailed',
              },
        );
      });
    });
  }

  protected async download(mail: Mail, row: Row) {
    if (this.busy()) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.notice.set({ message: 'busy', tone: 'neutral' });
    const read = await readFile(
      mailAttachmentPath(mail.id, row.index),
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (read.kind !== 'ready') {
      this.notice.set({ message: 'inboxDownloadFailed', tone: 'error' });
      return;
    }
    this.notice.set(null);
    saveBlob(read.file, row.fileName);
  }

  protected async check(mail: Mail, row: Row) {
    if (this.busy()) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.notice.set({ message: 'busy', tone: 'neutral' });
    const result = await receiveFromMail(
      mail.id,
      row.index,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.notice.set(null);
      void this.router.navigate([supplierInvoicesRoute, result.value.id], {
        queryParams: recordScopeQuery(this.api.grant()),
      });
      return;
    }
    this.notice.set(receiveNotice(result));
  }
}

@Component({
  selector: 'nabs-inbound-mail-guide',
  template: `
    <p>{{ t()('inboxGuideIntro') }}</p>
    <p>{{ t()('inboxGuideSkipped') }}</p>
    <p>{{ t()('inboxGuideInvoices') }}</p>
  `,
})
export class InboundMailGuide {
  protected readonly t = inject(Preferences).t;
}
