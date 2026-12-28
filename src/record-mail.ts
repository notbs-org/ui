import { ActionIcon } from './action-icon';
import { blank, RequiredFields } from './required-fields';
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
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ArticleApi } from './article-api';
import {
  listMail,
  mailRecipients,
  mailGrants,
  mailsSent,
  mailTemplate,
  sendRecordMail,
  type Mail,
  type MailLetter,
  type MailPrint,
  type MailPurpose,
  type MailRecord,
  type MailReference,
} from './mail-api';
import { mailErrorText } from './mail-errors';
import { readMailboxStatus, type MailboxPurpose } from './mail-work-api';
import type { Message } from './messages';
import { openPdfBlob, readOwnerPdf, type OwnerPdf } from './owner-pdf';
import { readPartner } from './partner-api';
import { readInvoiceXml } from './sales-invoice-api';
import { versionAttachments } from './article-versions-api';
import { Preferences } from './preferences';
import { Feedback } from './ui';
import { Values } from './values';

/** The delivery note of an order's shipment. Documents prints it from
 * Sales for the mail (documents-v1 1.10); the dialog reads it to preview. */
export type DeliveryNoteMail = {
  shipmentId: string;
  /** As Sales names it, such as DN-00000002.pdf. */
  fileName: string;
  read: (
    headers: Record<string, string>,
    signal: AbortSignal,
  ) => Promise<OwnerPdf>;
};

// Sends an issued quotation, invoice, order confirmation, delivery note or
// purchase order with its PDF to the partner's contact address
// (core#728/#734/#822). The person reviews the prefilled mail in a dialog
// and sends it explicitly; Documents sends from the company mailbox.
@Component({
  selector: 'nabs-record-mail',
  imports: [
    RequiredFields,
    ActionIcon,
    HlmButtonImports,
    HlmCheckbox,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmTextarea,
    Feedback,
    ReactiveFormsModule,
  ],
  template: `
    <!-- The record's other actions join this row (one row, not a stack). -->
    <div class="flex flex-wrap items-center gap-2 empty:hidden">
      <ng-content />
      @if (pdfPath()) {
        <button
          hlmBtn
          variant="outline"
          type="button"
          [disabled]="busy()"
          (click)="openPdf()"
        >
          <nabs-action-icon action="file" />
          {{ t()('mailOpenPdf') }}
        </button>
      }
      @if (canSend() && showButton()) {
        <button
          hlmBtn
          variant="outline"
          type="button"
          aria-haspopup="dialog"
          [disabled]="busy()"
          (click)="prepare()"
        >
          <nabs-action-icon action="mail" />
          {{ sendLabel() }}
        </button>
      }
      <ng-content select="[mailRowEnd]" />
    </div>
    <hlm-dialog #mailDialog (closed)="closed()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ dialogTitle() }}</h2>
          <p hlmDialogDescription [id]="id('help')">
            {{ t()('mailSendHelp') }}
          </p>
        </hlm-dialog-header>
        @if (draft(); as mail) {
          <form
            class="grid gap-3"
            [id]="id('form')"
            (submit)="$event.preventDefault(); send()"
          >
            <dl
              class="m-0 grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-4 gap-y-1 [&_dt]:text-muted-foreground"
            >
              @if (mail.from) {
                <dt>{{ t()('mailFrom') }}</dt>
                <dd class="m-0">
                  <bdi>{{ mail.from }}</bdi>
                </dd>
              }
              <dt>{{ t()('mailTo') }}</dt>
              <dd class="m-0">
                @if (mail.people.length > 1) {
                  <hlm-native-select
                    class="w-full min-w-0"
                    [aria-label]="t()('mailTo')"
                    [formControl]="to"
                  >
                    @for (person of mail.people; track person.address) {
                      <option hlmNativeSelectOption [value]="person.address">
                        {{ person.label }}
                      </option>
                    }
                  </hlm-native-select>
                } @else {
                  <bdi>{{ mail.people[0].address }}</bdi>
                }
              </dd>
              <dt>{{ t()('mailAttachment') }}</dt>
              <dd class="m-0 flex flex-wrap items-center gap-2">
                <span>{{ attachmentName() }}</span>
                @if (canPreview()) {
                  <button
                    hlmBtn
                    variant="outline"
                    size="sm"
                    type="button"
                    [disabled]="busy()"
                    (click)="previewPdf()"
                  >
                    <nabs-action-icon action="file" />
                    {{ t()('mailPreviewPdf') }}
                  </button>
                }
              </dd>
              @if (mail.xml !== 'off') {
                <dt>{{ t()('mailEInvoice') }}</dt>
                <dd class="m-0 grid gap-1">
                  <label hlmLabel class="font-normal">
                    <hlm-checkbox
                      [checked]="withXml()"
                      [disabled]="busy() || mail.xml !== 'ready'"
                      (checkedChange)="withXml.set($event)"
                    />
                    {{ t()('mailAttachXml') }}
                  </label>
                  @if (mail.xml === 'ready') {
                    <span class="text-sm text-muted-foreground">{{
                      number() + '.xml'
                    }}</span>
                  } @else {
                    <span class="text-sm text-muted-foreground">{{
                      t()('mailXmlUnavailable')
                    }}</span>
                  }
                </dd>
              }
              @if (mail.files.length) {
                <dt>{{ t()('mailMoreAttachments') }}</dt>
                <dd class="m-0">
                  {{
                    t()('mailDrawingsAttached').replace(
                      '{count}',
                      mail.files.length.toString()
                    )
                  }}
                </dd>
              }
            </dl>
            <div class="grid gap-1.5">
              <label hlmLabel [for]="id('subject')">{{
                t()('mailSubject')
              }}</label>
              <input
                hlmInput
                [id]="id('subject')"
                [formControl]="subject"
                maxlength="200"
                required
              />
            </div>
            <div class="grid gap-1.5">
              <label hlmLabel [for]="id('text')">{{ t()('mailText') }}</label>
              <textarea
                hlmTextarea
                [id]="id('text')"
                class="min-h-48"
                [formControl]="text"
                maxlength="20000"
                required
              ></textarea>
            </div>
            <nabs-feedback [tone]="tone()" [message]="dialogMessage()" />
          </form>
        }
        <hlm-dialog-footer>
          <button
            hlmBtn
            variant="outline"
            type="button"
            [disabled]="busy()"
            (click)="ctx.close()"
          >
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
          <button
            hlmBtn
            type="submit"
            [attr.form]="id('form')"
            [attr.aria-describedby]="id('help')"
            [disabled]="busy()"
          >
            <nabs-action-icon action="send" />
            {{ t()('mailSendConfirm') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
    @if (!draft()) {
      <nabs-feedback [tone]="tone()" [message]="message()" />
    }
    @if (history().length) {
      <p class="m-0 text-sm text-muted-foreground">
        {{ t()('mailHistory') }}:
        @for (mail of history(); track mail.id; let last = $last) {
          {{ t()(stateLabel[mail.state]) }}
          {{ format().instant(mail.sentAt ?? mail.createdAt) }} ·
          <bdi>{{ mail.to.join(', ') }}</bdi>{{ last ? '' : ';' }}
        }
      </p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      margin-block: var(--space-2);
      overflow-wrap: anywhere;
    }
  `,
})
export class RecordMail {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  readonly record = input.required<MailRecord>();
  /** The issued number, such as SQ-… or PO-…. */
  readonly number = input.required<string>();
  readonly partnerId = input.required<string>();
  readonly audience = input.required<'customer' | 'supplier'>();
  /** The owner's PDF, opened in a new tab; omitted where the page has one. */
  readonly pdfPath = input<string | null>(null);
  /** The PDF the mail carries, for the preview in the dialog. */
  readonly attachmentPath = input<string | null>(null);
  /** false: only the PDF, such as for a cancelled order. */
  readonly sendable = input(true);
  /** false: the page shows its own send button and calls prepare(). */
  readonly showButton = input(true);
  /** The send button's label; "Send to customer/supplier" otherwise. */
  readonly label = input<string | null>(null);
  /** The letter's wording; the record's kind otherwise. */
  readonly letter = input<MailLetter | null>(null);
  /** Send this credit note over a part of the invoice instead of it. */
  readonly creditId = input<string | null>(null);
  /** The mailbox purpose Documents sends from (documents-v1 1.9). */
  readonly purpose = input<MailPurpose | null>(null);
  /** More records the mail belongs to, such as the customer. */
  readonly references = input<MailReference[]>([]);
  /** Send the delivery note of this shipment instead of the order's PDF. */
  readonly deliveryNote = input<DeliveryNoteMail | null>(null);
  /** Offer the sales invoice's EN 16931 XML as a second attachment, on by
   * default when Sales renders it (documents-v1 1.10). */
  readonly eInvoice = input(false);
  /** Article versions the record orders; their drawings go with the PDF. */
  readonly articleVersions = input<{ articleId: string; versionId: string }[]>(
    [],
  );
  protected readonly stateLabel = {
    received: 'mailReceived',
    skipped: 'mailSkipped',
    sending: 'mailSending',
    sent: 'mailSent',
    failed: 'mailFailed',
  } as const satisfies Record<Mail['state'], Message>;
  private readonly permissions = computed(
    () => this.api.grant()?.permissions ?? [],
  );
  readonly canSend = computed(
    () =>
      this.sendable() &&
      this.permissions().includes(mailGrants.send) &&
      this.api.canReadPartners(),
  );
  protected readonly sendLabel = computed(
    () =>
      this.label() ??
      this.t()(
        this.audience() === 'customer'
          ? 'mailSendCustomer'
          : 'mailSendSupplier',
      ),
  );
  protected readonly dialogTitle = computed(() => {
    const letter = this.letter() ?? this.record().kind;
    const key = (
      {
        'sales-quotation': 'mailTitleQuotation',
        'sales-invoice': 'mailTitleInvoice',
        'sales-order': 'mailTitleOrder',
        'order-purchase-order': 'mailTitlePurchaseOrder',
        'delivery-note': 'mailTitleDeliveryNote',
        'invoice-cancellation': 'mailTitleCancellation',
        'invoice-credit': 'mailTitleCredit',
      } as const satisfies Record<MailLetter, Message>
    )[letter];
    return this.t()(key).replace('{number}', this.number());
  });
  protected readonly attachmentName = computed(
    () => this.deliveryNote()?.fileName ?? `${this.number()}.pdf`,
  );
  protected readonly canPreview = computed(
    () => !!this.deliveryNote() || !!(this.attachmentPath() ?? this.pdfPath()),
  );
  private readonly dialog = viewChild<HlmDialog>('mailDialog');
  protected readonly draft = signal<{
    /** The address it leaves from, where answers go; null: not readable. */
    from: string | null;
    /** Who can get it, the main contact first. */
    people: { address: string; label: string }[];
    files: { document_id: string; version: number }[];
    /** off: no e-invoice is offered; missing: Sales cannot render it. */
    xml: 'off' | 'ready' | 'missing';
  } | null>(null);
  protected readonly withXml = signal(false);
  protected readonly to = new FormControl('', { nonNullable: true });
  protected readonly subject = new FormControl('', { nonNullable: true });
  protected readonly text = new FormControl('', { nonNullable: true });
  readonly busy = signal(false);
  private readonly notice = signal<{
    key: Message;
    tone: 'neutral' | 'error';
    values?: Record<string, string>;
  } | null>(null);
  protected readonly message = computed(() => {
    const notice = this.notice();
    if (!notice) return '';
    let text = this.t()(notice.key);
    for (const [key, value] of Object.entries(notice.values ?? {}))
      text = text.replace(`{${key}}`, value);
    return text;
  });
  protected readonly dialogMessage = computed(() =>
    this.draft() ? this.message() : '',
  );
  protected readonly tone = computed(() => this.notice()?.tone ?? 'neutral');
  protected readonly history = signal<Mail[]>([]);
  /** The mail carries the document that cancels the invoice. */
  private readonly cancels = computed(
    () => this.letter() === 'invoice-cancellation',
  );
  private lifetime = new AbortController();
  private retry: { key: string; id: string } | null = null;

  constructor() {
    effect(() => {
      const record = this.record();
      this.api.scopedContext();
      const canRead = this.permissions().includes(mailGrants.read);
      untracked(() => {
        this.lifetime.abort();
        this.lifetime = new AbortController();
        this.busy.set(false);
        this.dialog()?.close();
        this.draft.set(null);
        this.notice.set(null);
        this.history.set([]);
        if (canRead) void this.loadHistory(record);
      });
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected id(part: string) {
    const note = this.deliveryNote();
    const own =
      note?.shipmentId ??
      this.creditId() ??
      (this.cancels() ? 'cancellation' : null);
    return `record-mail-${this.record().id}${own ? '-' + own : ''}-${part}`;
  }

  private async loadHistory(record: MailRecord) {
    const signal = this.lifetime.signal;
    const result = await listMail(
      { about: record },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted || result.kind !== 'ok') return;
    // A delivery note's, cancellation's or credit note's mails are the ones
    // that carried it.
    const own =
      this.deliveryNote()?.fileName ??
      (this.cancels() || this.creditId() ? this.attachmentName() : null);
    this.history.set(
      result.value
        .filter(
          (mail) =>
            mail.direction === 'outbound' &&
            (!own || mail.attachments.some((file) => file.fileName === own)),
        )
        .slice(0, 3),
    );
  }

  protected closed() {
    if (this.busy()) return;
    this.draft.set(null);
    if (this.notice()?.tone === 'error') this.notice.set(null);
  }

  /** The mailbox Documents sends from: the one for the purpose, else the
   * general one; false when there is none. */
  private async sender(signal: AbortSignal): Promise<string | null | false> {
    if (!this.permissions().includes(mailGrants.read)) return null;
    const read = await readMailboxStatus(this.api.requestHeaders(), signal);
    if (read.kind !== 'ok') return null;
    const kind = this.record().kind;
    const wanted: MailboxPurpose =
      this.purpose() ??
      (kind === 'order-purchase-order'
        ? 'purchasing'
        : kind === 'sales-invoice'
          ? 'invoices_out'
          : 'sales');
    const of = (purpose: MailboxPurpose) =>
      read.value.mailboxes.find(
        (mailbox) => mailbox.enabled && mailbox.purposes.includes(purpose),
      );
    const mailbox = of(wanted) ?? of('general');
    return mailbox ? mailbox.address : false;
  }

  async prepare() {
    if (!this.canSend() || this.busy()) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.notice.set({ key: 'busy', tone: 'neutral' });
    const result = await readPartner(
      this.api.requestHeaders(),
      signal,
      this.partnerId(),
    );
    if (signal.aborted) return;
    if (result.kind !== 'ready') {
      this.busy.set(false);
      this.notice.set({ key: 'mailPartnerUnavailable', tone: 'error' });
      return;
    }
    // Documents mails at most five attachments: the PDF and four drawings.
    const files = await versionAttachments(
      this.articleVersions(),
      this.api.requestHeaders(),
      signal,
      4,
    );
    if (signal.aborted) return;
    // The e-invoice is offered when Sales renders it for this invoice.
    const record = this.record();
    let xml: 'off' | 'ready' | 'missing' = 'off';
    if (this.eInvoice() && record.kind === 'sales-invoice') {
      const credit = this.creditId();
      const probe = await readInvoiceXml(
        record.id,
        this.number(),
        this.api.requestHeaders(),
        signal,
        credit ? `credits/${credit}` : this.cancels() ? 'cancellation' : null,
      );
      if (signal.aborted) return;
      xml = probe.kind === 'ready' ? 'ready' : 'missing';
    }
    const from = await this.sender(signal);
    if (signal.aborted) return;
    this.busy.set(false);
    if (from === false) {
      this.notice.set({ key: 'mailSendNoMailbox', tone: 'error' });
      return;
    }
    const { partner } = result;
    const people = mailRecipients(partner);
    if (!people.length) {
      this.notice.set({ key: 'mailNoRecipient', tone: 'error' });
      return;
    }
    const template = mailTemplate(
      this.letter() ?? this.record().kind,
      partner.profile?.language ?? 'en',
      this.number(),
      partner.name,
    );
    this.subject.setValue(template.subject);
    this.text.setValue(template.text);
    this.notice.set(null);
    this.withXml.set(xml === 'ready');
    this.to.setValue(people[0].address);
    this.draft.set({ from, people, files, xml });
    this.dialog()?.open();
  }

  /** The PDF or the e-invoice of what the letter carries. */
  private printed(record: MailRecord, xml: boolean): MailPrint {
    if (record.kind !== 'sales-invoice') return record;
    const own = { kind: record.kind, id: record.id };
    const credit = this.creditId();
    if (credit)
      return {
        ...own,
        print: xml ? 'credit-xml' : 'credit',
        credit_id: credit,
      };
    if (this.cancels())
      return { ...own, print: xml ? 'cancellation-xml' : 'cancellation' };
    return xml ? { ...own, print: 'xml' } : record;
  }

  protected async send() {
    const draft = this.draft();
    const subject = this.subject.value.trim();
    const text = this.text.value;
    if (!draft || this.busy()) return;
    this.notice.set(null);
    // Empty fields are marked and counted by the form.
    if (blank(subject) || blank(text)) return;
    const record = this.record();
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.notice.set({ key: 'busy', tone: 'neutral' });
    const note = this.deliveryNote();
    const prints: MailPrint[] =
      note && record.kind === 'sales-order'
        ? [
            {
              kind: 'sales-order',
              id: record.id,
              print: 'delivery-note',
              shipment_id: note.shipmentId,
            },
          ]
        : [
            this.printed(record, false),
            ...(record.kind === 'sales-invoice' &&
            draft.xml === 'ready' &&
            this.withXml()
              ? [this.printed(record, true)]
              : []),
          ];
    const files = draft.files;
    const to = this.to.value;
    const key = JSON.stringify([record, to, files, prints, subject, text]);
    const again = this.retry?.key === key;
    if (this.retry?.key !== key) this.retry = { key, id: crypto.randomUUID() };
    const result = await sendRecordMail(
      this.retry.id,
      record,
      { to, subject, text },
      this.api.requestHeaders(),
      signal,
      files,
      {
        purpose: this.purpose(),
        references: this.references(),
        prints,
      },
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.notice.set({ key: 'mailSendUnknown', tone: 'error' });
      return;
    }
    // The same mail is still being sent: keep the command, or it goes out twice.
    if (result.kind === 'conflict' && again) {
      this.notice.set({ key: 'mailSendConflict', tone: 'error' });
      return;
    }
    if (result.kind !== 'ok') {
      this.retry = null;
      this.notice.set({
        key:
          result.kind === 'denied'
            ? 'mailSendDenied'
            : result.kind === 'conflict'
              ? 'mailSendNoMailbox'
              : 'mailSendRefused',
        tone: 'error',
      });
      return;
    }
    const mail = result.value;
    // A failed attempt may be sent again with the same command.
    if (mail.state === 'failed') {
      this.notice.set({
        key: 'mailSendFailed',
        tone: 'error',
        values: { error: mailErrorText(mail.error ?? '', this.t()) },
      });
    } else {
      this.retry = null;
      this.dialog()?.close();
      this.draft.set(null);
      this.notice.set({
        key: 'mailSentTo',
        tone: 'neutral',
        values: { to: mail.to.join(', ') },
      });
    }
    mailsSent.update((count) => count + 1);
    this.history.update((list) =>
      [mail, ...list.filter((entry) => entry.id !== mail.id)].slice(0, 3),
    );
  }

  protected async previewPdf() {
    const note = this.deliveryNote();
    if (note) {
      if (this.busy()) return;
      const signal = this.lifetime.signal;
      this.busy.set(true);
      const result = await note.read(this.api.requestHeaders(), signal);
      if (signal.aborted) return;
      this.busy.set(false);
      if (result.kind === 'ready') openPdfBlob(result.pdf);
      else this.notice.set({ key: 'mailPdfUnavailable', tone: 'error' });
      return;
    }
    await this.openPdf(this.attachmentPath() ?? this.pdfPath());
  }

  protected async openPdf(path = this.pdfPath()) {
    if (!path || this.busy()) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    const result = await readOwnerPdf(path, this.api.requestHeaders(), signal);
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ready') {
      if (!this.draft()) this.notice.set(null);
      openPdfBlob(result.pdf);
    } else this.notice.set({ key: 'mailPdfUnavailable', tone: 'error' });
  }
}
