import { Component, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmLabel } from '@spartan-ng/helm/label';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { CompanyFunctionsSetting } from './company-functions';
import { Lookup, type LookupHit, type LookupSearch } from './lookup';
import type { Message } from './messages';
import { listOpenItems, type OpenItems } from './open-items-api';
import type { OwnerFailure, OwnerRead, OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { refusalText, type Refusal } from './refusal';
import {
  invoiceGrants,
  readBankStatement,
  recordPayment,
  salesInvoicesRoute,
  type BankEntry,
  type InvoiceItem,
} from './sales-invoice-api';
import { salesOrdersRoute } from './sales-api';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { Values } from './values';

/** An invoice a payment can be recorded on. */
type Target = Pick<InvoiceItem, 'id' | 'customer' | 'remaining'>;
type Failure = { message: Message; refusal?: Refusal };

const readFailures = {
  denied: 'bankStatementDenied',
  missing: 'bankStatementUnavailable',
  conflict: 'bankStatementUnavailable',
  invalid: 'refusalSalesBankStatement',
  unknown: 'bankStatementUnavailable',
} as const satisfies Record<OwnerFailure<OwnerWrite<unknown>>, Message>;
const paymentFailures = {
  denied: 'invoicePaymentDenied',
  missing: 'invoiceMissing',
  conflict: 'invoicePaymentConflict',
  invalid: 'invoicePaymentRefused',
  unknown: 'invoicePaymentUnknown',
} as const satisfies Record<OwnerFailure<OwnerWrite<unknown>>, Message>;

const doubts = {
  repeated: 'bankStatementRepeated',
  total: 'bankStatementTotal',
  reversal: 'bankStatementReversal',
  date: 'bankStatementDate',
  payer: 'bankStatementOtherPayer',
  number: 'bankStatementUnknownNumber',
  together: 'bankStatementTogether',
  cash_discount_late: 'bankStatementCashDiscountLate',
} as const satisfies Record<NonNullable<BankEntry['doubt']>, Message>;

const settled = (invoice: InvoiceItem) => invoice.remaining === '0.00';
const pickLimit = 20;

// The incoming payments of a bank statement next to the invoices they are for.
// Sales reads the file, says which invoice each payment names or may be for,
// and keeps nothing of it. A person confirms what is recorded; afterwards Sales
// reads the same file again, so the list always shows what is recorded now.
@Component({
  imports: [
    RecordIcon,
    ActionIcon,
    Feedback,
    HlmButton,
    HlmLabel,
    ListPanel,
    Lookup,
    PageHeading,
    RecordCell,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading [title]="t()('bankStatementTitle')">
      @if (ready()) {
        <input
          #file
          type="file"
          class="sr-only"
          tabindex="-1"
          accept=".xml,application/xml,text/xml"
          aria-hidden="true"
          (change)="chosen(file)"
        />
        <button
          hlmBtn
          type="button"
          [variant]="clear().length ? 'outline' : 'default'"
          [disabled]="busy()"
          (click)="file.click()"
        >
          <nabs-action-icon action="upload" />
          {{ t()('bankStatementChoose') }}
        </button>
        @if (clear(); as entries) {
          @if (entries.length) {
            <button
              hlmBtn
              type="button"
              [disabled]="busy()"
              (click)="record(entries)"
            >
              <nabs-action-icon action="payment" />
              {{
                t()(
                  entries.length === 1
                    ? 'bankStatementRecordOne'
                    : 'bankStatementRecordAll'
                ).replace('{count}', '' + entries.length)
              }}
              · {{ sum(entries) }}
            </button>
          }
        }
      }
    </nabs-page-heading>
    @if (!allowed()) {
      <nabs-feedback
        [message]="
          t()(api.freshCredential() ? 'bankStatementDenied' : 'invoiceSignIn')
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else if (!ready()) {
      <nabs-feedback
        [message]="t()(functions.settings() ? 'bankStatementOff' : 'busy')"
      />
    } @else {
      <nabs-feedback
        [tone]="notice() ? 'error' : 'neutral'"
        [message]="notice() ?? (busy() ? t()('busy') : '')"
      />
      @if (entries(); as rows) {
        @if (rows.length) {
          <section
            nabsListPanel
            headingId="bank-statement-payments"
            [title]="t()('bankStatementPayments')"
          >
            <nabs-record-list
              [caption]="t()('bankStatementPayments')"
              [hideCaption]="true"
              [columns]="columns()"
              [rows]="rows"
              [key]="entryKey"
            >
              <ng-template [nabsCellOf]="rows" nabsCell="payer" let-entry>
                <span class="grid max-w-xs min-w-0 gap-0.5 whitespace-normal">
                  <bdi>{{ entry.payer ?? '–' }}</bdi>
                  @if (entry.reference !== entry.payer) {
                    <bdi
                      class="text-xs font-normal wrap-anywhere text-muted-foreground"
                      >{{ entry.reference }}</bdi
                    >
                  }
                </span>
              </ng-template>
              <ng-template [nabsCellOf]="rows" nabsCell="state" let-entry>
                @let state = shown(entry);
                <nabs-status-label [tone]="state.tone">{{
                  t()(state.label)
                }}</nabs-status-label>
              </ng-template>
              <ng-template [nabsCellOf]="rows" nabsCell="invoice" let-entry>
                <div
                  class="grid w-full max-w-sm min-w-0 gap-1 py-1 whitespace-normal"
                >
                  @for (invoice of entry.invoices; track invoice.id) {
                    <span
                      ><a
                        class="whitespace-nowrap"
                        [routerLink]="[invoicesRoute, invoice.id]"
                        [queryParams]="scopeQuery()"
                        ><nabs-record-icon
                          class="me-1.5 align-[-0.15em]"
                          kind="invoice"
                        />{{ invoice.number }}</a
                      >
                      <small class="text-muted-foreground">
                        {{ invoice.customer }} · {{ balance(invoice) }}</small
                      ></span
                    >
                  }
                  @for (order of entry.orders; track order.id) {
                    <span
                      ><a
                        class="whitespace-nowrap"
                        [routerLink]="[ordersRoute, order.id]"
                        [queryParams]="scopeQuery()"
                        >{{ order.number }}</a
                      >
                      <small class="text-muted-foreground">
                        {{ order.customer }}</small
                      ></span
                    >
                  }
                  @for (number of entry.unknownOrders; track number) {
                    <small class="text-warning-foreground">{{
                      t()('bankStatementOrderUnknown').replace(
                        '{number}',
                        number
                      )
                    }}</small>
                  }
                  @if (otherPayer(entry); as proposal) {
                    <span
                      ><a
                        class="whitespace-nowrap"
                        [routerLink]="[invoicesRoute, proposal.invoice.id]"
                        [queryParams]="scopeQuery()"
                        ><nabs-record-icon
                          class="me-1.5 align-[-0.15em]"
                          kind="invoice"
                        />{{ proposal.invoice.number }}</a
                      >
                      <small class="text-muted-foreground">
                        {{ proposal.invoice.customer }} ·
                        {{ balance(proposal.invoice) }}</small
                      ></span
                    >
                  }
                  @if (picks(entry)) {
                    @let id = 'bank-statement-invoice-' + entry.commandId;
                    <label hlmLabel class="sr-only" [for]="id"
                      >{{ t()('bankStatementPick') }}:
                      {{ entry.payer ?? entry.reference }}</label
                    >
                    <nabs-lookup
                      [inputId]="id"
                      [placeholder]="t()('bankStatementPickHint')"
                      [search]="findInvoice"
                      [empty]="t()('bankStatementPickNone')"
                      [disabled]="busy()"
                      [value]="picked(entry)"
                      (valueChange)="pick(entry, $event)"
                    />
                    @if (entry.state !== 'check' && picked(entry); as hit) {
                      <small class="text-muted-foreground">{{
                        hit.detail
                      }}</small>
                    }
                  }
                  @if (hint(entry); as text) {
                    <small class="text-muted-foreground">{{ t()(text) }}</small>
                  }
                  @if (failed(entry); as text) {
                    <small role="status" class="text-destructive">{{
                      text
                    }}</small>
                  }
                </div>
              </ng-template>
              <ng-template [nabsCellOf]="rows" nabsCell="action" let-entry>
                <div class="flex flex-wrap justify-end gap-2">
                  @if (grantable(entry)) {
                    <button
                      hlmBtn
                      type="button"
                      size="sm"
                      variant="outline"
                      class="whitespace-nowrap"
                      [disabled]="busy()"
                      [attr.aria-label]="
                        t()('bankStatementCashDiscountGrant') +
                        ': ' +
                        (entry.payer ?? entry.reference) +
                        ', ' +
                        format().money(entry.amount)
                      "
                      (click)="record([entry], true)"
                    >
                      <nabs-action-icon action="confirm" />
                      {{ t()('bankStatementCashDiscountGrant') }}
                    </button>
                  }
                  @if (recordable(entry)) {
                    @let label =
                      t()(
                        again(entry)
                          ? 'bankStatementRecordAnyway'
                          : 'bankStatementRecord'
                      );
                    <button
                      hlmBtn
                      type="button"
                      size="sm"
                      variant="outline"
                      class="whitespace-nowrap"
                      [disabled]="busy() || !target(entry)"
                      [attr.aria-label]="
                        label +
                        ': ' +
                        (entry.payer ?? entry.reference) +
                        ', ' +
                        format().money(entry.amount)
                      "
                      (click)="record([entry])"
                    >
                      <nabs-action-icon action="payment" />
                      {{ label }}
                    </button>
                  }
                </div>
              </ng-template>
            </nabs-record-list>
          </section>
        } @else {
          <nabs-feedback [message]="t()('bankStatementEmpty')" />
        }
      } @else {
        <p class="m-0 max-w-prose">{{ t()('bankStatementHelp') }}</p>
      }
    }
  `,
})
export class BankStatement {
  protected readonly api = inject(ArticleApi);
  protected readonly functions = inject(CompanyFunctionsSetting);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly invoicesRoute = salesInvoicesRoute;
  protected readonly ordersRoute = salesOrdersRoute;
  protected readonly allowed = computed(() => {
    const permissions = this.api.freshCredential()
      ? (this.api.grant()?.permissions ?? [])
      : [];
    return [invoiceGrants.read, invoiceGrants.payment].every((grant) =>
      permissions.includes(grant),
    );
  });
  protected readonly ready = computed(
    () => this.allowed() && this.functions.bankStatement(),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  // Another company or person starts without a statement.
  private perScope<T>(empty: () => T) {
    return linkedSignal<unknown, T>({
      source: this.api.scopedContext,
      computation: empty,
    });
  }
  protected readonly entries = this.perScope<BankEntry[] | null>(() => null);
  protected readonly notice = this.perScope<string | null>(() => null);
  protected readonly busy = this.perScope(() => false);
  /** Why a payment was not recorded, per entry. */
  private readonly failures = this.perScope(() => new Map<string, Failure>());
  /** The invoice a person chose, per entry; null after they cleared it. */
  private readonly choices = this.perScope(
    () => new Map<string, LookupHit<Target> | null>(),
  );
  private statement?: Blob;
  private openItems?: Promise<OwnerRead<OpenItems>>;

  protected readonly clear = computed(
    () => this.entries()?.filter((entry) => entry.state === 'clear') ?? [],
  );
  private readonly proposals = computed(() => {
    const hits = new Map<string, LookupHit<Target>>();
    for (const entry of this.entries() ?? [])
      if (entry.proposal && !this.otherPayer(entry))
        hits.set(
          entry.commandId,
          this.hit(entry.proposal.invoice.number, entry.proposal.invoice),
        );
    return hits;
  });
  /** The proposal, when somebody other than its customer paid and only a
   * number in the text speaks for it: the person chooses the invoice. */
  protected otherPayer({ payer, proposal, unknownOrders }: BankEntry) {
    return proposal &&
      payer &&
      !proposal.customerMatches &&
      (proposal.orderMatches || unknownOrders.length)
      ? proposal
      : null;
  }
  protected sum(entries: readonly BankEntry[]) {
    const cents = entries.reduce(
      (total, { amount }) => total + Math.round(Number(amount) * 100),
      0,
    );
    return this.format().money((cents / 100).toFixed(2));
  }
  protected readonly entryKey = (entry: BankEntry) => entry.commandId;
  protected readonly columns = computed((): RecordColumn<BankEntry>[] => {
    const t = this.t();
    const format = this.format();
    return [
      {
        key: 'date',
        summary: 'reference',
        label: t('invoicePaymentDate'),
        value: (entry) => format.date(entry.paymentDate),
        sort: (entry) => entry.paymentDate,
      },
      {
        key: 'payer',
        summary: 'title',
        header: true,
        wrap: true,
        label: t('bankStatementPayer'),
        sort: (entry) => entry.payer ?? '',
      },
      {
        key: 'amount',
        summary: 'figure',
        numeric: true,
        label: t('invoicePaymentAmount'),
        value: (entry) => format.money(entry.amount),
        sort: (entry) => Number(entry.amount),
      },
      {
        key: 'state',
        summary: 'status',
        label: t('bankStatementState'),
        sort: (entry) => t(this.shown(entry).label),
      },
      { key: 'invoice', label: t('invoice') },
      { key: 'action', label: t('bankStatementAction'), hiddenLabel: true },
    ];
  });

  private hit(
    number: string,
    { id, customer, remaining }: Target,
  ): LookupHit<Target> {
    return {
      key: id,
      label: number,
      detail: `${customer} · ${this.openText(remaining)}`,
      value: { id, customer, remaining },
    };
  }

  private openText(amount: string) {
    return this.t()('bankStatementOpen').replace(
      '{amount}',
      this.format().money(amount),
    );
  }

  protected balance(invoice: InvoiceItem) {
    return invoice.status === 'cancelled'
      ? this.t()('invoiceStatusCancelled')
      : settled(invoice)
        ? this.t()('invoiceStatusPaid')
        : this.openText(invoice.remaining);
  }

  protected shown(entry: BankEntry): {
    label: Message;
    tone: 'neutral' | 'success' | 'warning';
  } {
    switch (entry.state) {
      case 'recorded':
        return { label: 'bankStatementRecorded', tone: 'success' };
      case 'probably_recorded':
        return { label: 'bankStatementProbablyRecorded', tone: 'warning' };
      case 'clear':
        return { label: 'bankStatementClear', tone: 'neutral' };
      case 'check':
        return { label: 'bankStatementCheck', tone: 'warning' };
      case 'exceeds':
        return {
          label: !entry.invoices.every(settled)
            ? 'bankStatementExceeds'
            : entry.invoices[0].status === 'cancelled'
              ? 'invoiceStatusCancelled'
              : 'bankStatementSettled',
          tone: 'warning',
        };
      case 'several':
        return { label: 'bankStatementSeveral', tone: 'warning' };
      case 'unnamed': {
        const { proposal } = entry;
        if (this.otherPayer(entry))
          return { label: 'bankStatementPayerDiffers', tone: 'warning' };
        const label = !proposal
          ? entry.orders.length
            ? 'bankStatementOrderNamed'
            : 'bankStatementUnnamed'
          : proposal.orderMatches
            ? 'bankStatementOrderMatches'
            : proposal.amountMatches && proposal.customerMatches
              ? 'bankStatementBothMatch'
              : proposal.amountMatches
                ? 'bankStatementAmountMatches'
                : 'bankStatementCustomerMatches';
        return { label, tone: 'neutral' };
      }
    }
  }

  /** What to do about it. */
  protected hint(entry: BankEntry): Message | null {
    if (entry.doubt) return doubts[entry.doubt];
    switch (entry.state) {
      case 'clear':
        return entry.cashDiscount ? 'bankStatementCashDiscount' : null;
      case 'probably_recorded':
        return 'bankStatementProbablyRecordedHelp';
      case 'exceeds':
        return entry.invoices.every(settled)
          ? 'bankStatementSettledHelp'
          : 'bankStatementExceedsHelp';
      case 'several':
        return 'bankStatementSeveralHelp';
      case 'unnamed': {
        if (this.otherPayer(entry))
          return this.picked(entry) ? null : 'bankStatementPayerDiffersHelp';
        const proposed = this.proposals().get(entry.commandId);
        return proposed && this.picked(entry)?.key === proposed.key
          ? this.settles(entry)
            ? 'bankStatementCashDiscountProposal'
            : 'bankStatementProposal'
          : !proposed && entry.orders.length
            ? 'bankStatementOrderNamedHelp'
            : null;
      }
      default:
        return null;
    }
  }

  /** The payment does not lead to an invoice with a balance: a person chooses. */
  protected picks({ state, invoices }: BankEntry) {
    return (
      state === 'unnamed' ||
      state === 'check' ||
      ((state === 'exceeds' || state === 'probably_recorded') &&
        invoices.every(settled))
    );
  }

  protected picked(entry: BankEntry): LookupHit<Target> | null {
    const choice = this.choices().get(entry.commandId);
    if (choice !== undefined) return choice;
    // Somebody else's money: the person says where it belongs.
    const [named] =
      entry.state === 'check' && entry.doubt !== 'payer' ? entry.invoices : [];
    return named
      ? this.hit(named.number, named)
      : (this.proposals().get(entry.commandId) ?? null);
  }

  protected pick({ commandId }: BankEntry, hit: LookupHit<Target> | null) {
    this.choices.update((all) => new Map(all).set(commandId, hit));
    this.failures.update((all) => {
      const left = new Map(all);
      left.delete(commandId);
      return left;
    });
  }

  protected recordable(entry: BankEntry) {
    if (entry.doubt === 'date') return false;
    return (
      entry.state === 'clear' ||
      entry.state === 'probably_recorded' ||
      this.picks(entry)
    );
  }

  /** Paid after the last day: only a person grants the discount then. */
  protected grantable(entry: BankEntry) {
    return (
      entry.doubt === 'cash_discount_late' &&
      this.target(entry)?.id === entry.invoices[0]?.id
    );
  }

  /** In time and exactly the balance less the discount, as Sales says. */
  private settles(entry: BankEntry) {
    return (
      !!entry.cashDiscount ||
      (!!entry.proposal?.cashDiscount &&
        this.target(entry)?.id === entry.proposal.invoice.id)
    );
  }

  protected target(entry: BankEntry): Target | undefined {
    return this.picks(entry) ? this.picked(entry)?.value : entry.invoices[0];
  }

  /** The invoice has such a payment: recording it means a second one came. */
  protected again({ state, doubt, commandId }: BankEntry) {
    return (
      doubt === 'repeated' ||
      state === 'probably_recorded' ||
      this.failures().get(commandId)?.refusal?.code === 'sales-payment-repeated'
    );
  }

  protected failed({ state, commandId }: BankEntry) {
    const failure = this.failures().get(commandId);
    return failure && state !== 'recorded'
      ? (refusalText(this.t(), failure.refusal) ?? this.t()(failure.message))
      : null;
  }

  /** The open invoices whose number, customer or amount has every word. */
  protected readonly findInvoice: LookupSearch<Target> = async (text) => {
    this.openItems ??= listOpenItems(
      'receivable',
      {},
      this.api.requestHeaders(),
      new AbortController().signal,
    );
    const read = await this.openItems;
    if (read.kind !== 'ok') {
      this.openItems = undefined;
      return { note: this.t()('openItemsUnavailable') };
    }
    const words = text.toLowerCase().split(/\s+/u);
    return read.value.items
      .filter(({ number, partner, open }) => {
        const all =
          `${number} ${partner} ${open.amount} ${this.format().money(open.amount)}`.toLowerCase();
        return words.every((word) => all.includes(word));
      })
      .slice(0, pickLimit)
      .map(({ invoiceId, number, partner, open }) =>
        this.hit(number, {
          id: invoiceId,
          customer: partner,
          remaining: open.amount,
        }),
      );
  };

  private read(statement: Blob) {
    this.openItems = undefined;
    return readBankStatement(statement, this.api.requestHeaders());
  }

  protected async chosen(element: HTMLInputElement) {
    const file = element.files?.[0];
    if (!file || this.busy()) return;
    const context = this.api.scopedContext();
    this.busy.set(true);
    this.notice.set(null);
    this.failures.set(new Map());
    this.choices.set(new Map());
    // Kept in this page only, to read it again after recording.
    const statement = new Blob([await file.arrayBuffer().catch(() => '')]);
    element.value = '';
    const read = await this.read(statement);
    if (this.api.scopedContext() !== context) return;
    this.statement = statement;
    this.busy.set(false);
    this.entries.set(read.kind === 'ok' ? read.value : null);
    if (read.kind !== 'ok')
      this.notice.set(
        refusalText(this.t(), read.refusal) ??
          this.t()(readFailures[read.kind]),
      );
  }

  /** Records what the person confirmed, one after the other. */
  protected async record(entries: readonly BankEntry[], grant = false) {
    if (this.busy() || !this.statement) return;
    const context = this.api.scopedContext();
    this.busy.set(true);
    this.notice.set(null);
    const failures = new Map(this.failures());
    const recorded = new Map<string, Partial<BankEntry>>();
    for (const entry of entries) {
      const target = this.target(entry);
      if (!target) continue;
      const saved = await recordPayment(
        target.id,
        entry.commandId,
        {
          ...entry,
          second: entry.second || this.again(entry),
          cashDiscount: grant || this.settles(entry),
          lateCashDiscount: grant,
        },
        this.api.requestHeaders(),
        new AbortController().signal,
      );
      if (this.api.scopedContext() !== context) return;
      if (saved.kind === 'ok') {
        failures.delete(entry.commandId);
        recorded.set(entry.commandId, { state: 'recorded' });
        continue;
      }
      failures.set(entry.commandId, {
        message: paymentFailures[saved.kind],
        refusal: saved.refusal,
      });
      // The next ones would fail or wait just the same.
      if (saved.kind === 'denied' || saved.kind === 'unknown') break;
    }
    const read = await this.read(this.statement);
    if (this.api.scopedContext() !== context) return;
    const now =
      read.kind === 'ok'
        ? read.value
        : (this.entries() ?? []).map((entry) => ({
            ...entry,
            ...recorded.get(entry.commandId),
          }));
    this.entries.set(now);
    this.failures.set(failures);
    this.busy.set(false);
    const wanted = new Set(entries.map((entry) => entry.commandId));
    const done = now.filter(
      (entry) => entry.state === 'recorded' && wanted.has(entry.commandId),
    ).length;
    const text = (key: Message) =>
      this.t()(key)
        .replace('{done}', String(done))
        .replace('{count}', String(wanted.size));
    if (done === wanted.size)
      toast.success(
        text(done === 1 ? 'bankStatementSaved' : 'bankStatementSavedAll'),
      );
    else if (wanted.size > 1) this.notice.set(text('bankStatementSavedSome'));
  }
}
