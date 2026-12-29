import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { ArticleApi, isArticleId } from './article-api';
import { assignMail, readWorkMail, type WorkMail } from './mail-work-api';
import { calculationGrants } from './calculation-api';
import { calculationsRoute, startCalculation } from './calculation-list-api';
import type { Message } from './messages';
import { readPartner } from './partner-api';
import { Preferences } from './preferences';
import {
  QuotationOfferForm,
  type QuotationPrefill,
} from './quotation-offer-form';
import { recordScopeQuery } from './record-links';
import { refusalText, type Refusal } from './refusal';
import {
  createQuotation,
  quotationGrants,
  quotationParty,
  salesQuotationsRoute,
  type QuotationCommand,
  type QuotationOfferInput,
} from './sales-quotation-api';
import { mailLines } from './sales-quotations';
import { Feedback, PageHeading, type Crumb } from './ui';

const crumbs = [
  { label: 'salesQuotationList', route: salesQuotationsRoute },
] as const satisfies readonly Crumb[];

/** A new quotation on its own page, in the style of the new article page.
 * Sales resolves the customer and prices and computes every amount. */
@Component({
  imports: [Feedback, PageHeading, QuotationOfferForm, RouterLink],
  template: `
    <nabs-page-heading
      [title]="t()('quotationNew')"
      [description]="t()('quotationNewIntro')"
      [crumbs]="crumbs"
    />
    @if (!canWrite()) {
      <nabs-feedback
        [message]="
          t()(
            api.freshCredential() ? 'quotationWriteDenied' : 'quotationSignIn'
          )
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else {
      @if (sourceMail(); as mail) {
        <nabs-feedback
          class="mb-(--section-gap) block"
          [message]="t()(fromMailNotice()).replace('{subject}', mail.subject)"
        />
      }
      <nabs-quotation-offer-form
        headingId="quotation-new"
        [page]="true"
        [title]="t()('quotationNew')"
        [submitLabel]="t()('quotationCreate')"
        [busy]="saving()"
        [status]="formMessage()"
        [detail]="formDetail()"
        [prefill]="prefill()"
        [calculable]="canCalculate()"
        (submitted)="create($event)"
        (calculate)="create($event, true)"
        (cancelled)="close()"
      />
    }
  `,
})
export class QuotationNew {
  protected readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  readonly t = inject(Preferences).t;
  protected readonly crumbs = crumbs;
  private readonly has = (permission: string) =>
    this.api.grant()?.permissions.includes(permission) ?? false;
  protected readonly canWrite = computed(
    () =>
      this.api.freshCredential() &&
      this.has(quotationGrants.draft) &&
      this.api.canReadPartners(),
  );
  protected readonly canCalculate = computed(() =>
    [calculationGrants.read, calculationGrants.write].every(this.has),
  );
  private readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly editor = viewChild(QuotationOfferForm);
  private draftScope?: AbortController;
  readonly saving = signal(false);
  protected readonly formMessage = signal<Message | null>(null);
  // Why Sales refused the new quotation, in words naming the customer.
  private readonly formRefusal = signal<Refusal | null>(null);
  protected readonly formDetail = computed(() =>
    refusalText(this.t(), this.formRefusal()),
  );
  private command?: { identity: string; id: string };
  /** The customer's mail the new quotation is filled in from and tied to. */
  protected readonly sourceMail = signal<WorkMail | null>(null);
  protected readonly prefill = signal<QuotationPrefill | null>(null);
  /** Says "filled in" only for what the mail really gave. */
  protected readonly fromMailNotice = computed(() => {
    const prefill = this.prefill();
    const known = [!!prefill?.customer, !!prefill?.lines.length];
    return known.every(Boolean)
      ? 'quotationFromMail'
      : known.some(Boolean)
        ? 'quotationFromMailPartly'
        : 'quotationFromMailNone';
  });

  constructor() {
    const link = toSignal(inject(ActivatedRoute).queryParamMap, {
      requireSync: true,
    });
    effect((onCleanup) => {
      const mail = link().get('mail');
      if (!mail || !isArticleId(mail)) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      untracked(() => void this.fromMail(mail, controller.signal));
    });
    // A company change drops the pending save; the form starts over.
    effect((onCleanup) => {
      this.api.scopedContext();
      this.saving.set(false);
      this.formMessage.set(null);
      this.command = undefined;
      const controller = new AbortController();
      this.draftScope = controller;
      onCleanup(() => controller.abort());
    });
  }

  dirty() {
    return this.editor()?.dirty() ?? false;
  }

  /** Fills in what the mail asks for; the person checks it and saves. */
  private async fromMail(id: string, signal: AbortSignal) {
    if (!this.canWrite() || !this.api.credentialStillCurrent()) return;
    const headers = this.api.requestHeaders();
    const read = await readWorkMail(id, headers, signal);
    if (signal.aborted || read.kind !== 'ok') return;
    const mail = read.value;
    const partner = mail.references.find(
      (ref) => ref.kind === 'partner' && ref.id,
    )?.id;
    const found = partner ? await readPartner(headers, signal, partner) : null;
    if (signal.aborted) return;
    this.sourceMail.set(mail);
    this.prefill.set({
      customer:
        found?.kind === 'ready'
          ? {
              id: found.partner.id,
              code: found.partner.code,
              name: found.partner.name,
            }
          : null,
      lines: mailLines(mail),
    });
  }

  protected close() {
    void this.router.navigate([salesQuotationsRoute], {
      queryParams: this.scopeQuery(),
    });
  }

  private async startCalculation(
    quotation_id: string,
    { customer_id, subject, delivery_date }: QuotationOfferInput,
    signal: AbortSignal,
  ): Promise<QuotationCommand> {
    const result = await startCalculation(
      { quotation_id, customer_id, subject, delivery_date },
      this.api.requestHeaders(),
      signal,
    );
    return result.kind === 'ok'
      ? { kind: 'saved', quotation: result.value }
      : {
          kind: result.kind === 'unknown' ? 'unavailable' : result.kind,
          refusal: result.refusal,
        };
  }

  protected async create(offer: QuotationOfferInput, calculate = false) {
    const controller = this.draftScope;
    if (
      !controller ||
      controller.signal.aborted ||
      this.saving() ||
      !this.canWrite() ||
      !this.api.credentialStillCurrent()
    )
      return;
    // The same reviewed offer reuses its ID, so a lost response is recovered.
    const identity = JSON.stringify(offer);
    if (this.command?.identity !== identity)
      this.command = { identity, id: crypto.randomUUID() };
    const { id } = this.command;
    this.saving.set(true);
    this.formMessage.set('busy');
    this.formRefusal.set(null);
    const result = calculate
      ? await this.startCalculation(id, offer, controller.signal)
      : await createQuotation(
          id,
          offer,
          this.api.requestHeaders(),
          controller.signal,
        );
    if (controller.signal.aborted) return;
    this.saving.set(false);
    if (result.kind !== 'saved') {
      this.formMessage.set(
        result.kind === 'invalid'
          ? 'quotationInvalid'
          : result.kind === 'denied'
            ? 'quotationWriteDenied'
            : result.kind === 'conflict'
              ? 'quotationIdConflict'
              : 'quotationSaveUnconfirmed',
      );
      this.formRefusal.set(result.refusal ?? null);
      if (result.kind === 'conflict') this.command = undefined;
      return;
    }
    this.formMessage.set(null);
    this.command = undefined;
    const quotation = result.quotation;
    // The mail belongs to the quotation from now on.
    const mail = this.sourceMail();
    if (mail) {
      const linked = await assignMail(
        mail.id,
        { references: [{ kind: 'sales-quotation', id: quotation.id }] },
        this.api.requestHeaders(),
        controller.signal,
      );
      if (linked.kind !== 'ok' && !controller.signal.aborted)
        toast.error(this.t()('quotationMailNotLinked'));
    }
    const open = () =>
      void this.router.navigate(
        [calculate ? calculationsRoute : salesQuotationsRoute, quotation.id],
        { queryParams: this.scopeQuery() },
      );
    const editor = this.editor();
    const next = editor?.next() ?? false;
    editor?.clear();
    if (!next) {
      open();
      return;
    }
    toast.success(
      this.t()('quotationNewCreated').replace(
        '{name}',
        quotationParty(quotation.offer),
      ),
      { action: { label: this.t()('articleNewOpen'), onClick: open } },
    );
    if (mail) {
      this.sourceMail.set(null);
      this.prefill.set(null);
      void this.router.navigate([], {
        queryParams: { mail: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }
}
