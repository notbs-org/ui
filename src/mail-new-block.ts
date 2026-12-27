import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { inboundMailRoute } from './mail-api';
import { MailAssignDialog, MailDeleteDialog } from './mail-dialogs';
import { MailPrepare } from './mail-prepare';
import {
  mailRecords,
  mailStep,
  mailWorkGrants,
  markMailDone,
  readMailWork,
  stepPurpose,
  type MailPriority,
  type MailStep,
  type WorkMail,
} from './mail-work-api';
import { mailAge, mailRecordLabel, mailRecordLink } from './mail-work-links';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { Feedback, StatusLabel } from './ui';

const rank: Record<MailPriority, number> = { high: 0, normal: 1, low: 2 };

// "New by mail" at the top of a process list (core#820): received mail
// whose purpose and record belong to this step, highest priority first.
// Each entry links its record or offers Assign; Done and Delete act on it
// here. Without new mail, or without the right to work on mail, the block
// is not shown.
@Component({
  selector: 'nabs-mail-new',
  imports: [
    RecordIcon,
    HlmTooltip,
    ActionIcon,
    Feedback,
    HlmBadge,
    HlmButtonImports,
    MailAssignDialog,
    MailDeleteDialog,
    RecordCell,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    @if (allowed() && (items().length || failed() || notice())) {
      <section
        class="grid min-w-0 gap-2 rounded-lg border border-primary/30 bg-card px-4 py-3 text-card-foreground"
        [attr.aria-labelledby]="headingId()"
      >
        <h2
          class="m-0 flex flex-wrap items-center gap-2 text-base font-semibold"
          [id]="headingId()"
        >
          <nabs-action-icon action="mail" />
          {{ t()('newByMail') }} · {{ t()(stepTitle()) }}
          @if (items().length) {
            <span hlmBadge>{{
              t()('newByMailCount').replace('{count}', '' + items().length)
            }}</span>
          }
          @if (high()) {
            <span hlmBadge variant="destructive">{{
              t()('newByMailHigh').replace('{count}', '' + high())
            }}</span>
          }
        </h2>
        @if (failed()) {
          <nabs-feedback tone="error" [message]="t()('mwUnavailable')" />
          <button
            hlmBtn
            variant="outline"
            size="sm"
            type="button"
            class="w-fit"
            (click)="reload()"
          >
            <nabs-action-icon action="retry" />
            {{ t()('mwRetry') }}
          </button>
        }
        <nabs-feedback
          [tone]="notice()?.tone === 'error' ? 'error' : 'neutral'"
          [message]="noticeText()"
        />
        @let rows = items();
        @if (rows.length) {
          <nabs-record-list
            [caption]="t()('newByMail') + ' · ' + t()(stepTitle())"
            [hideCaption]="true"
            [columns]="columns()"
            [rows]="rows"
            [phoneSort]="false"
            key="id"
          >
            <ng-template [nabsCellOf]="rows" nabsCell="sender" let-mail>
              <span class="grid justify-items-start gap-0.5">
                <bdi>{{ mail.from }}</bdi>
                @if (mail.senderKnown === false) {
                  <nabs-status-label tone="warning">{{
                    t()('mwSenderUnknown')
                  }}</nabs-status-label>
                }
              </span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="priority" let-mail>
              @if (mail.work; as work) {
                @if (work.priority === 'high') {
                  <nabs-status-label tone="error">{{
                    t()(priorityLabel[work.priority])
                  }}</nabs-status-label>
                } @else {
                  <span class="text-muted-foreground">{{
                    t()(priorityLabel[work.priority])
                  }}</span>
                }
              }
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="record" let-mail>
              @let records = recordsOf(mail);
              @if (records.length) {
                <span class="grid gap-0.5">
                  @for (ref of records; track ref.id) {
                    @if (link(ref); as target) {
                      <a
                        [routerLink]="target.route"
                        [queryParams]="target.queryParams"
                        ><nabs-record-icon
                          class="me-1.5 align-[-0.15em]"
                          [kind]="target.route[0]"
                        />{{ label(ref) }}</a
                      >
                    } @else {
                      <span>{{ label(ref) }}</span>
                    }
                  }
                </span>
              } @else {
                <span class="flex flex-wrap items-center gap-2">
                  <span class="grid gap-0.5">
                    <span class="text-muted-foreground">{{
                      t()('mwUnassigned')
                    }}</span>
                    @if (partnerOf(mail); as partner) {
                      @if (link(partner); as target) {
                        <a
                          class="text-xs"
                          [routerLink]="target.route"
                          [queryParams]="target.queryParams"
                          ><nabs-record-icon
                            class="me-1.5 align-[-0.15em]"
                            [kind]="target.route[0]"
                          />{{ label(partner) }}</a
                        >
                      }
                    }
                  </span>
                  <button
                    hlmBtn
                    variant="outline"
                    size="sm"
                    type="button"
                    aria-haspopup="dialog"
                    [disabled]="busy()"
                    [attr.aria-label]="t()('mwAssign') + ': ' + mail.subject"
                    (click)="assign.open(mail)"
                  >
                    <nabs-action-icon action="link" />
                    {{ t()('mwAssign') }}
                  </button>
                </span>
              }
            </ng-template>
            <ng-template
              [nabsCellOf]="rows"
              nabsCell="actions"
              [hiddenLabel]="true"
              let-mail
            >
              <span class="flex justify-end gap-1">
                @if (prepares.can(mail)) {
                  <button
                    hlmBtn
                    variant="ghost"
                    size="icon-sm"
                    type="button"
                    [attr.aria-label]="t()('mwPrepare') + ': ' + mail.subject"
                    [hlmTooltip]="t()('mwPrepareHint')"
                    (click)="prepares.prepare(mail)"
                  >
                    <nabs-action-icon action="prepare" />
                  </button>
                }
                @if (prepares.quotation(mail); as target) {
                  <a
                    hlmBtn
                    variant="ghost"
                    size="icon-sm"
                    [routerLink]="target.route"
                    [queryParams]="target.queryParams"
                    [attr.aria-label]="
                      t()('mwCreateQuotation') + ': ' + mail.subject
                    "
                    [hlmTooltip]="t()('mwCreateQuotation')"
                  >
                    <nabs-action-icon action="create" />
                  </a>
                }
                <button
                  hlmBtn
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  [disabled]="busy()"
                  [attr.aria-label]="t()('mwDone') + ': ' + mail.subject"
                  [hlmTooltip]="t()('mwDone')"
                  (click)="done(mail)"
                >
                  <nabs-action-icon action="check" />
                </button>
                <button
                  hlmBtn
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  aria-haspopup="dialog"
                  [disabled]="busy()"
                  [attr.aria-label]="t()('mwDelete') + ': ' + mail.subject"
                  [hlmTooltip]="t()('mwDelete')"
                  (click)="remove.open(mail)"
                >
                  <nabs-action-icon action="delete" />
                </button>
              </span>
            </ng-template>
          </nabs-record-list>
        }
      </section>
      <nabs-mail-assign-dialog #assign (assigned)="assigned($event)" />
      <nabs-mail-delete-dialog #remove (changed)="removed($event)" />
    }
  `,
})
export class MailNewBlock {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly prepares = inject(MailPrepare);
  readonly step = input.required<MailStep>();
  protected readonly priorityLabel = {
    high: 'mwPriority_high',
    normal: 'mwPriority_normal',
    low: 'mwPriority_low',
  } as const satisfies Record<MailPriority, Message>;
  protected readonly headingId = computed(() => `mail-new-${this.step()}`);
  protected readonly stepTitle = computed(
    () => `mwStep_${this.step()}` as Message,
  );
  protected readonly allowed = computed(
    () =>
      this.api.grant()?.permissions.includes(mailWorkGrants.process) ?? false,
  );
  private readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  private readonly mails = signal<WorkMail[]>([]);
  protected readonly items = computed(() =>
    this.mails()
      .filter(
        (mail) => mail.work?.state === 'new' && mailStep(mail) === this.step(),
      )
      .sort(
        (a, b) =>
          rank[a.work?.priority ?? 'normal'] -
            rank[b.work?.priority ?? 'normal'] ||
          a.createdAt.localeCompare(b.createdAt),
      ),
  );
  protected readonly high = computed(
    () => this.items().filter((mail) => mail.work?.priority === 'high').length,
  );
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal<{
    key: Message;
    tone: 'neutral' | 'error';
    values?: Record<string, string>;
  } | null>(null);
  protected readonly noticeText = computed(() => {
    const notice = this.notice();
    if (!notice) return '';
    let text = this.t()(notice.key);
    for (const [key, value] of Object.entries(notice.values ?? {}))
      text = text.replace(`{${key}}`, value);
    return text;
  });
  private readonly reloads = signal(0);
  private lifetime = new AbortController();
  protected readonly columns = computed((): RecordColumn<WorkMail>[] => {
    const t = this.t();
    const scope = this.scope();
    return [
      {
        key: 'subject',
        label: t('mwSubject'),
        header: true,
        wrap: true,
        summary: 'title',
        value: (mail) => mail.subject,
        link: (mail) =>
          scope
            ? { route: [inboundMailRoute, mail.id], queryParams: scope }
            : null,
      },
      {
        key: 'summary',
        label: t('mwSummary'),
        value: (mail) => mail.analysis?.summary ?? '',
      },
      { key: 'sender', label: t('mwSender'), summary: 'reference' },
      {
        key: 'age',
        label: t('mwAge'),
        value: (mail) => mailAge(t, mail.createdAt),
        sort: (mail) => mail.createdAt,
      },
      { key: 'priority', label: t('mwPriority'), summary: 'status' },
      { key: 'record', label: t('mwRecord') },
      { key: 'actions', label: t('mwDone'), hiddenLabel: true },
    ];
  });

  constructor() {
    effect(() => {
      const step = this.step();
      this.reloads();
      this.api.scopedContext();
      if (!this.allowed() || !this.api.freshCredential()) return;
      untracked(() => void this.load(step));
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected reload() {
    this.reloads.update((n) => n + 1);
  }

  private async load(step: MailStep) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.busy.set(false);
    const signal = this.lifetime.signal;
    const read = await readMailWork(
      { state: 'new', purpose: stepPurpose[step], limit: 50 },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.failed.set(read.kind !== 'ok' && read.kind !== 'denied');
    this.mails.set(read.kind === 'ok' ? read.value.items : []);
  }

  protected recordsOf(mail: WorkMail) {
    return mailRecords(mail);
  }
  /** The partner the sender was matched to, while no record holds the mail. */
  protected partnerOf(mail: WorkMail) {
    const ref = mail.references.find((entry) => entry.kind === 'partner');
    return ref?.id ? { ...ref, id: ref.id } : null;
  }
  protected link(ref: { kind: string; id: string; number: string | null }) {
    return mailRecordLink(ref, this.scope());
  }
  protected label(ref: { kind: string; number: string | null }) {
    return mailRecordLabel(this.t(), ref);
  }

  private replace(mail: WorkMail) {
    this.mails.update((list) =>
      list.map((entry) => (entry.id === mail.id ? mail : entry)),
    );
  }

  protected async done(mail: WorkMail) {
    if (this.busy()) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    const result = await markMailDone(
      mail.id,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.replace(result.value);
      this.notice.set({ key: 'mwDoneSaved', tone: 'neutral' });
    } else if (result.kind === 'conflict') {
      this.notice.set({ key: 'mwConflict', tone: 'error' });
      this.reload();
    } else
      this.notice.set({
        key: result.kind === 'denied' ? 'mwDenied' : 'mwActionFailed',
        tone: 'error',
      });
  }

  protected assigned(change: { mail: WorkMail; label: string }) {
    this.replace(change.mail);
    this.notice.set({
      key: 'mwAssignSaved',
      tone: 'neutral',
      values: { record: change.label },
    });
  }

  protected removed(change: { mail: WorkMail; deleted: boolean }) {
    this.mails.update((list) =>
      list.filter((entry) => entry.id !== change.mail.id),
    );
    this.notice.set({
      key: change.deleted ? 'mwDeleted' : 'mwDoneSaved',
      tone: 'neutral',
    });
  }
}
