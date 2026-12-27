import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideChevronRight } from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmBubbleImports } from '@spartan-ng/helm/bubble';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmMessageImports } from '@spartan-ng/helm/message';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { RecordIcon } from './record-icon';
import { ActionGroup } from './action-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  MailDeleteDialog,
  MailReplyDialog,
  type MailPartner,
} from './mail-dialogs';
import {
  mailAttachmentUrl,
  mailWorkGrants,
  markMailDone,
  readConversation,
  readWorkMail,
  setMailPriority,
  type MailPriority,
  type MailRef,
  type WorkAttachment,
  type WorkMail,
} from './mail-work-api';
import {
  mailRecordLabel,
  mailRecordLink,
  mailThreads,
  type MailThread,
} from './mail-work-links';
import { mailAddress, mailsSent } from './mail-api';
import { MailPrepare } from './mail-prepare';
import { mailErrorText } from './mail-errors';
import type { Message } from './messages';
import { readPartner } from './partner-api';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { saveBlob } from './sales-invoice-api';
import { readFile } from './supplier-invoice-api';
import { Feedback, StatusLabel } from './ui';
import { Values } from './values';

const priorities: MailPriority[] = ['high', 'normal', 'low'];

// The "Mail" section of a record (core#820): the conversation in both
// directions as collapsible threads, received mail on the left and our
// answers on the right (spartan Message and Bubble), each body as plain
// text, attachments as downloads, and how the mail was matched to the
// record. Reply, done, priority and delete act on one received mail.
@Component({
  selector: 'nabs-mail-conversation',
  imports: [
    RecordIcon,
    ActionGroup,
    ActionIcon,
    Feedback,
    HlmBadge,
    HlmBubbleImports,
    HlmButtonImports,
    HlmCollapsibleImports,
    HlmMessageImports,
    HlmSkeleton,
    LucideChevronRight,
    MailDeleteDialog,
    MailReplyDialog,
    RouterLink,
    StatusLabel,
  ],
  template: `
    @if (allowed()) {
      <section
        class="grid min-w-0 gap-3 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
        [attr.aria-labelledby]="sectionId() + '-heading'"
      >
        <h2
          class="m-0 flex items-center gap-2 text-base font-semibold"
          [id]="sectionId() + '-heading'"
        >
          <nabs-action-icon action="mail" />
          {{ t()('mwSection') }}
          @if (open() > 0) {
            <span hlmBadge variant="secondary">{{
              t()('mwOpenCount').replace('{count}', '' + open())
            }}</span>
          }
        </h2>
        @let state = loaded();
        @if (state === 'loading') {
          <div class="grid gap-2" role="status">
            <span class="sr-only">{{ t()('busy') }}</span>
            <div hlmSkeleton class="h-10 w-full"></div>
            <div hlmSkeleton class="h-10 w-2/3"></div>
          </div>
        } @else if (state === 'failed') {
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
        } @else if (!threads().length) {
          <p class="m-0 text-sm text-muted-foreground">
            {{ t()('mwSectionEmpty') }}
          </p>
        }
        <nabs-feedback
          [tone]="notice()?.tone === 'error' ? 'error' : 'neutral'"
          [message]="noticeText()"
        />
        @for (thread of threads(); track thread.id) {
          <div
            hlmCollapsible
            class="rounded-md border"
            [expanded]="expanded().has(thread.id)"
            (expandedChange)="toggle(thread, $event)"
          >
            <button
              hlmCollapsibleTrigger
              class="group/thread flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-3 py-2 text-start text-foreground hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <svg
                lucideChevronRight
                aria-hidden="true"
                class="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/thread:rotate-90 motion-reduce:transition-none"
              ></svg>
              <span class="min-w-0 flex-1">
                <bdi class="block truncate font-medium">{{
                  thread.subject
                }}</bdi>
                @if (thread.summary) {
                  <bdi class="block text-sm text-muted-foreground">{{
                    thread.summary
                  }}</bdi>
                }
                <span class="block text-xs text-muted-foreground">
                  {{
                    thread.mails.length === 1
                      ? t()('mwThreadOne')
                      : t()('mwThreadCount').replace(
                          '{count}',
                          '' + thread.mails.length
                        )
                  }}
                  · {{ format().instant(thread.last) }}
                </span>
              </span>
              @if (thread.high) {
                <nabs-status-label tone="error">{{
                  t()('mwPriority_high')
                }}</nabs-status-label>
              }
              @if (thread.fresh) {
                <span hlmBadge>{{ t()('mwState_new') }}</span>
              }
            </button>
            <hlm-collapsible-content>
              <div hlmMessageGroup class="gap-3 border-t px-3 py-3">
                @for (mail of thread.mails; track mail.id) {
                  @let out = mail.direction === 'outbound';
                  <article
                    hlmMessage
                    [align]="out ? 'end' : 'start'"
                    [attr.aria-label]="
                      (out ? t()('mwOut') : t()('mwIn')) + ': ' + mail.subject
                    "
                  >
                    <div
                      hlmMessageContent
                      class="grid max-w-[min(42rem,92%)] min-w-0 gap-1"
                      [class.justify-items-end]="out"
                    >
                      <div
                        hlmMessageHeader
                        class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground"
                      >
                        <strong class="font-medium text-foreground"
                          ><bdi>{{
                            out
                              ? t()('mwSentTo').replace(
                                  '{to}',
                                  mail.to.join(', ')
                                )
                              : t()('mwReceivedFrom').replace(
                                  '{from}',
                                  mail.from
                                )
                          }}</bdi></strong
                        >
                        <time [attr.datetime]="mail.sentAt ?? mail.createdAt">{{
                          format().instant(mail.sentAt ?? mail.createdAt)
                        }}</time>
                        @if (matched(mail); as source) {
                          <span>· {{ t()(source) }}</span>
                        }
                        @if (!out && mail.work; as work) {
                          @if (work.priority !== 'normal') {
                            <nabs-status-label
                              [tone]="
                                work.priority === 'high' ? 'error' : 'neutral'
                              "
                              >{{
                                t()('mwSetPriority').replace(
                                  '{priority}',
                                  t()(priorityLabel[work.priority])
                                )
                              }}</nabs-status-label
                            >
                          }
                          @if (work.state === 'done') {
                            <nabs-status-label tone="success">{{
                              t()('mwState_done')
                            }}</nabs-status-label>
                          } @else if (work.state === 'new') {
                            <span hlmBadge>{{ t()('mwState_new') }}</span>
                          }
                        }
                        @if (!out && mail.senderKnown === false) {
                          <nabs-status-label tone="warning">{{
                            t()('mwSenderUnknown')
                          }}</nabs-status-label>
                        }
                        @if (mail.state === 'failed') {
                          <nabs-status-label tone="error">{{
                            t()('mwFailed')
                          }}</nabs-status-label>
                        }
                      </div>
                      <div
                        hlmBubble
                        [align]="out ? 'end' : 'start'"
                        class="w-full rounded-2xl bg-muted px-3 py-2 text-sm data-[align=end]:rounded-se-sm data-[align=end]:bg-primary/10 data-[align=start]:rounded-ss-sm"
                      >
                        <bdi class="mb-1 block font-medium">{{
                          mail.subject
                        }}</bdi>
                        @let body = texts().get(mail.id);
                        @if (body === undefined) {
                          <span class="text-muted-foreground">{{
                            t()('mwTextLoading')
                          }}</span>
                        } @else if (body) {
                          <div
                            hlmBubbleContent
                            class="m-0 font-sans whitespace-pre-wrap"
                            dir="auto"
                            [textContent]="body"
                          ></div>
                        } @else {
                          <span class="text-muted-foreground">{{
                            t()('mwTextNone')
                          }}</span>
                        }
                      </div>
                      @if (mail.attachments.length) {
                        <ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
                          @for (file of mail.attachments; track $index) {
                            <li>
                              @if (
                                !out &&
                                file.status !== 'skipped' &&
                                !file.removed
                              ) {
                                <button
                                  hlmBtn
                                  variant="outline"
                                  size="xs"
                                  type="button"
                                  [disabled]="busy()"
                                  (click)="download(mail, file, $index)"
                                >
                                  <nabs-action-icon action="download" />
                                  <bdi>{{ file.fileName }}</bdi>
                                </button>
                              } @else {
                                <span
                                  class="inline-flex items-center gap-1 text-xs text-muted-foreground"
                                >
                                  <nabs-action-icon action="file" />
                                  <bdi>{{ attachmentText(file) }}</bdi>
                                </span>
                              }
                            </li>
                          }
                        </ul>
                      }
                      @if (!out && (actionable(mail) || prepares.can(mail))) {
                        <div hlmMessageFooter class="pt-1">
                          <nabs-action-group>
                            @if (canSend() && actionable(mail)) {
                              <button
                                hlmBtn
                                size="sm"
                                type="button"
                                aria-haspopup="dialog"
                                [disabled]="busy()"
                                (click)="reply.open(mail, partnerInfo())"
                              >
                                <nabs-action-icon action="reply" />
                                {{ t()('mwReply') }}
                              </button>
                            }
                            @if (prepares.can(mail)) {
                              <button
                                hlmBtn
                                variant="outline"
                                size="sm"
                                type="button"
                                [title]="t()('mwPrepareHint')"
                                (click)="prepares.prepare(mail)"
                              >
                                <nabs-action-icon action="prepare" />
                                {{ t()('mwPrepare') }}
                              </button>
                            }
                            @if (prepares.quotation(mail); as target) {
                              <a
                                hlmBtn
                                variant="outline"
                                size="sm"
                                class="no-underline"
                                [routerLink]="target.route"
                                [queryParams]="target.queryParams"
                              >
                                <nabs-action-icon action="create" />
                                {{ t()('mwCreateQuotation') }}
                              </a>
                            }
                            @if (canProcess() && actionable(mail)) {
                              @if (mail.work?.state !== 'done') {
                                <button
                                  hlmBtn
                                  variant="outline"
                                  size="sm"
                                  type="button"
                                  [disabled]="busy()"
                                  (click)="done(mail)"
                                >
                                  <nabs-action-icon action="check" />
                                  {{ t()('mwDone') }}
                                </button>
                              }
                              <ng-template #more>
                                @for (level of priorities; track level) {
                                  @if (level !== mail.work?.priority) {
                                    <button
                                      hlmBtn
                                      variant="outline"
                                      type="button"
                                      [disabled]="busy()"
                                      (click)="prioritize(mail, level)"
                                    >
                                      <nabs-action-icon action="priority" />
                                      {{
                                        t()('mwSetPriority').replace(
                                          '{priority}',
                                          t()(priorityLabel[level])
                                        )
                                      }}
                                    </button>
                                  }
                                }
                                <button
                                  hlmBtn
                                  variant="outline"
                                  type="button"
                                  aria-haspopup="dialog"
                                  [disabled]="busy()"
                                  (click)="remove.open(mail)"
                                >
                                  <nabs-action-icon action="delete" />
                                  {{ t()('mwDelete') }}
                                </button>
                              </ng-template>
                            }
                          </nabs-action-group>
                        </div>
                      }
                      @for (
                        ref of otherRecords(mail);
                        track ref.kind + ref.id
                      ) {
                        @if (link(ref); as target) {
                          <a
                            class="text-xs"
                            [routerLink]="target.route"
                            [queryParams]="target.queryParams"
                            ><nabs-record-icon
                              class="me-1.5 align-[-0.15em]"
                              [kind]="target.route[0]"
                            />{{ label(ref) }}</a
                          >
                        }
                      }
                    </div>
                  </article>
                }
              </div>
            </hlm-collapsible-content>
          </div>
        }
      </section>
      <nabs-mail-reply-dialog #reply (sent)="replied($event)" />
      <nabs-mail-delete-dialog #remove (changed)="removed($event)" />
    }
  `,
})
export class MailConversation {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly prepares = inject(MailPrepare);
  /** The record whose conversation is shown, as Documents names it. */
  readonly reference = input<{ kind: string; id: string } | null>(null);
  /** Records whose mail belongs to this conversation too, such as the
   * quotation an order came from: the customer's order mail answers it. */
  readonly also = input<readonly { kind: string; id: string }[]>([]);
  /** Or its number, also before a mail is tied to the record. */
  readonly number = input<string | null>(null);
  /** The record's partner: a reply to another address gets a warning. */
  readonly partnerId = input<string | null | undefined>(null);
  readonly sectionId = input('record-mail');
  protected readonly priorities = priorities;
  protected readonly priorityLabel = {
    high: 'mwPriority_high',
    normal: 'mwPriority_normal',
    low: 'mwPriority_low',
  } as const satisfies Record<MailPriority, Message>;
  private readonly granted = (name: string) =>
    this.api.grant()?.permissions.includes(name) ?? false;
  protected readonly allowed = computed(
    () =>
      this.granted(mailWorkGrants.read) &&
      (!!this.reference() || !!this.number()),
  );
  private readonly replyDialog = viewChild(MailReplyDialog);
  protected readonly canProcess = computed(() =>
    this.granted(mailWorkGrants.process),
  );
  protected readonly canSend = computed(() =>
    this.granted(mailWorkGrants.send),
  );
  private readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  protected readonly loaded = signal<'loading' | 'failed' | 'ok'>('loading');
  protected readonly mails = signal<WorkMail[]>([]);
  protected readonly threads = computed(() => mailThreads(this.mails()));
  protected readonly open = computed(
    () =>
      this.mails().filter(
        (mail) =>
          mail.direction === 'inbound' &&
          (mail.work?.state === 'new' || mail.work?.state === 'assigned'),
      ).length,
  );
  protected readonly texts = signal(new Map<string, string | null>());
  protected readonly expanded = signal(new Set<string>());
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
  protected readonly partnerInfo = signal<MailPartner | null>(null);
  private readonly reloads = signal(0);
  private lifetime = new AbortController();

  constructor() {
    effect(() => {
      const reference = this.reference();
      const also = this.also();
      const number = this.number();
      this.reloads();
      mailsSent();
      this.api.scopedContext();
      if (!this.allowed()) return;
      untracked(
        () => void this.load(reference ? [reference, ...also] : null, number),
      );
    });
    effect(() => {
      const partner = this.partnerId();
      this.api.scopedContext();
      if (!partner || !this.allowed() || !this.api.canReadPartners()) return;
      untracked(() => void this.loadPartner(partner));
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected reload() {
    this.reloads.update((n) => n + 1);
  }

  private async load(
    reference: { kind: string; id: string }[] | null,
    number: string | null,
  ) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.busy.set(false);
    const signal = this.lifetime.signal;
    this.loaded.set('loading');
    const at = reference ? { reference } : { number: number ?? '' };
    const result = await readConversation(
      at,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    if (result.kind !== 'ok') {
      this.loaded.set('failed');
      return;
    }
    this.mails.set(result.value);
    this.loaded.set('ok');
    // The newest thread and every thread with new mail start open.
    const threads = mailThreads(result.value);
    const open = new Set(
      threads
        .filter((thread, index) => index === 0 || thread.fresh || thread.high)
        .map((thread) => thread.id),
    );
    this.expanded.set(open);
    for (const thread of threads)
      if (open.has(thread.id)) void this.loadTexts(thread);
  }

  private async loadPartner(id: string) {
    const result = await readPartner(
      this.api.requestHeaders(),
      this.lifetime.signal,
      id,
    );
    if (result.kind !== 'ready') return;
    const contact = result.partner.profile
      ? mailAddress(result.partner.profile.contact)
      : null;
    this.partnerInfo.set({ name: result.partner.name, contact });
  }

  private async loadTexts(thread: MailThread) {
    const signal = this.lifetime.signal;
    await Promise.all(
      thread.mails.map(async (mail) => {
        if (this.texts().has(mail.id)) return;
        if (mail.text !== null) {
          this.setText(mail.id, mail.text);
          return;
        }
        const read = await readWorkMail(
          mail.id,
          this.api.requestHeaders(),
          signal,
        );
        if (signal.aborted) return;
        this.setText(mail.id, read.kind === 'ok' ? read.value.text : null);
      }),
    );
  }

  private setText(id: string, text: string | null) {
    this.texts.update((map) => new Map(map).set(id, text));
  }

  protected toggle(thread: MailThread, open: boolean) {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (open) next.add(thread.id);
      else next.delete(thread.id);
      return next;
    });
    if (open) void this.loadTexts(thread);
  }

  /** How this mail came to the record, in plain words. */
  protected matched(mail: WorkMail): Message | null {
    const reference = this.reference();
    const number = this.number();
    const ref =
      mail.references.find(
        (entry) =>
          (reference &&
            entry.kind === reference.kind &&
            entry.id === reference.id) ||
          (number && entry.number === number),
      ) ?? mail.references[0];
    return ref ? (`mwMatched_${ref.source}` as Message) : null;
  }

  /** Other records the mail belongs to, such as the quotation of an order. */
  protected otherRecords(mail: WorkMail) {
    const reference = this.reference();
    return mail.references.filter(
      (ref) =>
        ref.id &&
        ref.kind !== 'partner' &&
        !(reference && ref.kind === reference.kind && ref.id === reference.id),
    );
  }
  protected link(ref: MailRef) {
    return mailRecordLink(ref, this.scope());
  }
  protected label(ref: MailRef) {
    return mailRecordLabel(this.t(), ref);
  }

  /** The newest received mail that can be answered here. */
  private readonly latest = computed(() =>
    this.mails()
      .filter((mail) => mail.direction === 'inbound' && this.actionable(mail))
      .reduce<WorkMail | null>(
        (last, mail) => (last && last.createdAt > mail.createdAt ? last : mail),
        null,
      ),
  );
  readonly reachable = computed(
    () => (this.canSend() && !!this.latest()) || !!this.partnerInfo()?.contact,
  );

  /** Answers the partner's last mail, or else begins one in the mail program. */
  write(subject: string) {
    const mail = this.latest();
    const partner = this.partnerInfo();
    if (mail && this.canSend()) this.replyDialog()?.open(mail, partner);
    else if (partner?.contact)
      location.href = `mailto:${partner.contact}?subject=${encodeURIComponent(subject)}`;
  }

  protected actionable(mail: WorkMail) {
    return (
      mail.state === 'received' &&
      mail.work?.state !== 'deleted' &&
      (this.canSend() || this.canProcess())
    );
  }

  protected attachmentText(file: WorkAttachment) {
    if (file.status === 'skipped')
      return this.t()('mwAttachmentSkipped')
        .replace('{name}', file.fileName)
        .replace('{reason}', mailErrorText(file.reason ?? '–', this.t()));
    if (file.removed)
      return this.t()('mwAttachmentRemoved').replace('{name}', file.fileName);
    return file.fileName;
  }

  private replace(mail: WorkMail) {
    this.mails.update((list) =>
      list.some((entry) => entry.id === mail.id)
        ? list.map((entry) =>
            entry.id === mail.id ? { ...mail, text: entry.text } : entry,
          )
        : [mail, ...list],
    );
  }

  private async act(
    mail: WorkMail,
    call: (
      signal: AbortSignal,
    ) => Promise<
      | { kind: 'ok'; value: WorkMail }
      | { kind: 'denied' | 'missing' | 'conflict' | 'invalid' | 'unknown' }
    >,
    success: Message,
  ) {
    if (this.busy()) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.notice.set({ key: 'busy', tone: 'neutral' });
    const result = await call(signal);
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.replace(result.value);
      this.notice.set({ key: success, tone: 'neutral' });
    } else if (result.kind === 'conflict') {
      this.notice.set({ key: 'mwConflict', tone: 'error' });
      this.reload();
    } else
      this.notice.set({
        key: result.kind === 'denied' ? 'mwDenied' : 'mwActionFailed',
        tone: 'error',
      });
    void mail;
  }

  protected done(mail: WorkMail) {
    void this.act(
      mail,
      (signal) => markMailDone(mail.id, this.api.requestHeaders(), signal),
      'mwDoneSaved',
    );
  }

  protected prioritize(mail: WorkMail, priority: MailPriority) {
    void this.act(
      mail,
      (signal) =>
        setMailPriority(mail.id, priority, this.api.requestHeaders(), signal),
      'mwChanged',
    );
  }

  protected replied(mail: WorkMail) {
    this.replace(mail);
    const thread = mailThreads(this.mails()).find((entry) =>
      entry.mails.some((item) => item.id === mail.id),
    );
    if (thread) {
      this.expanded.update((set) => new Set(set).add(thread.id));
      void this.loadTexts(thread);
    }
    this.notice.set(
      mail.state === 'failed'
        ? {
            key: 'mwReplyFailed',
            tone: 'error',
            values: { error: mailErrorText(mail.error ?? '', this.t()) },
          }
        : {
            key: 'mwReplySent',
            tone: 'neutral',
            values: { to: mail.to.join(', ') },
          },
    );
  }

  protected removed(change: { mail: WorkMail; deleted: boolean }) {
    if (change.deleted)
      this.mails.update((list) =>
        list.filter((entry) => entry.id !== change.mail.id),
      );
    else this.replace(change.mail);
    this.notice.set({
      key: change.deleted ? 'mwDeleted' : 'mwDoneSaved',
      tone: 'neutral',
    });
  }

  protected async download(
    mail: WorkMail,
    file: WorkAttachment,
    index: number,
  ) {
    if (this.busy()) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    const read = await readFile(
      mailAttachmentUrl(mail.id, index),
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (read.kind === 'ready') saveBlob(read.file, file.fileName);
    else this.notice.set({ key: 'mwDownloadFailed', tone: 'error' });
  }
}
