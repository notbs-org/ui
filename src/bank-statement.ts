import { Component, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideBanknote,
  LucideFileUp,
  LucideListChecks,
} from '@lucide/angular';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmStepperImports } from '@spartan-ng/helm/stepper';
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
/** Record the payment; `grant` also gives the discount that came too late. */
type Mark = 'record' | 'grant';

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
    HlmCardImports,
    HlmCheckbox,
    HlmStepperImports,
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
    <input
      #file
      type="file"
      class="sr-only"
      tabindex="-1"
      accept=".xml,application/xml,text/xml"
      aria-hidden="true"
      (change)="chosen(file)"
    />
    <nabs-page-heading [title]="t()('bankStatementTitle')">
      @if (ready()) {
        @if (step() > 0) {
          <button
            hlmBtn
            type="button"
            variant="outline"
            [disabled]="busy()"
            (click)="file.click()"
          >
            <nabs-action-icon action="upload" />
            {{ t()('bankStatementOther') }}
          </button>
        }
        @if (step() === 1) {
          <button
            hlmBtn
            type="button"
            [disabled]="busy() || !selected().length"
            (click)="go(2)"
          >
            <nabs-action-icon action="next" />
            {{ counted('bankStatementNext', selected()) }}
          </button>
        } @else if (step() === 2 && !booked()) {
          <button
            hlmBtn
            type="button"
            [disabled]="busy() || !selected().length"
            (click)="record()"
          >
            <nabs-action-icon action="payment" />
            {{ counted('bankStatementRecordAll', selected()) }}
          </button>
        } @else if (step() === 2 && waiting(); as left) {
          <button hlmBtn type="button" [disabled]="busy()" (click)="go(1)">
            <nabs-action-icon action="back" />
            {{ t()('bankStatementRest').replace('{count}', '' + left) }}
          </button>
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
      <hlm-stepper
        [label]="t()('bankStatementSteps')"
        [step]="step()"
        (selectedIndexChange)="go($event)"
      >
        <hlm-step
          [label]="t()('bankStatementStepFile')"
          [icon]="icons.file"
          [completed]="!!entries()?.length"
        >
          <section hlmCard aria-labelledby="bank-statement-file">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="bank-statement-file">
                {{ t()('bankStatementStepFile') }}
              </h2>
            </div>
            <div hlmCardContent class="grid justify-items-start gap-4">
              <p class="m-0 max-w-prose">{{ t()('bankStatementHelp') }}</p>
              @if (entries() && !entries()?.length) {
                <nabs-feedback [message]="t()('bankStatementEmpty')" />
              }
              <button
                hlmBtn
                type="button"
                [disabled]="busy()"
                (click)="file.click()"
              >
                <nabs-action-icon action="upload" />
                {{ t()('bankStatementChoose') }}
              </button>
            </div>
          </section>
        </hlm-step>
        <hlm-step
          [label]="t()('bankStatementStepCheck')"
          [icon]="icons.check"
          [completed]="!!selected().length || !!booked()"
        >
          @for (group of groups(); track group.id) {
            @let rows = group.rows;
            <section
              nabsListPanel
              [headingId]="'bank-statement-' + group.id"
              [title]="t()(group.title) + ' (' + rows.length + ')'"
            >
              <nabs-record-list
                [caption]="t()(group.title)"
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
                      <small class="text-muted-foreground">{{
                        t()(text)
                      }}</small>
                    }
                    @if (failed(entry); as text) {
                      <small role="status" class="text-destructive">{{
                        text
                      }}</small>
                    }
                  </div>
                </ng-template>
                <ng-template [nabsCellOf]="rows" nabsCell="action" let-entry>
                  <div class="grid gap-2">
                    @for (option of options(entry); track option.mark) {
                      <label
                        hlmLabel
                        class="min-h-8 font-normal whitespace-nowrap"
                      >
                        <hlm-checkbox
                          [checked]="mark(entry) === option.mark"
                          [disabled]="busy() || !target(entry)"
                          (checkedChange)="select(entry, $event && option.mark)"
                        />
                        <span
                          >{{ t()(option.label)
                          }}<span class="sr-only"
                            >: {{ entry.payer ?? entry.reference }},
                            {{ format().money(entry.amount) }}</span
                          ></span
                        >
                      </label>
                    }
                  </div>
                </ng-template>
              </nabs-record-list>
            </section>
          }
        </hlm-step>
        <hlm-step
          [label]="t()('bankStatementStepRecord')"
          [icon]="icons.record"
          [completed]="false"
        >
          @let chosenRows = booked() ?? selected();
          <section
            nabsListPanel
            headingId="bank-statement-selection"
            [title]="
              t()(booked() ? 'bankStatementDone' : 'bankStatementSelection')
            "
          >
            <nabs-record-list
              [caption]="t()('bankStatementSelection')"
              [hideCaption]="true"
              [columns]="selectionColumns()"
              [rows]="chosenRows"
              [key]="entryKey"
            >
              <ng-template
                [nabsCellOf]="chosenRows"
                nabsCell="invoice"
                let-entry
              >
                <span class="grid max-w-sm gap-0.5 whitespace-normal">
                  @for (hit of towards(entry); track hit.key) {
                    <span
                      ><a
                        class="whitespace-nowrap"
                        [routerLink]="[invoicesRoute, hit.key]"
                        [queryParams]="scopeQuery()"
                        ><nabs-record-icon
                          class="me-1.5 align-[-0.15em]"
                          kind="invoice"
                        />{{ hit.label }}</a
                      >
                      <small class="text-muted-foreground">
                        {{ hit.detail }}</small
                      ></span
                    >
                  }
                  @if (failed(entry); as text) {
                    <small role="status" class="text-destructive">{{
                      text
                    }}</small>
                  } @else if (remark(entry); as text) {
                    <small class="text-muted-foreground">{{ t()(text) }}</small>
                  }
                </span>
              </ng-template>
              <ng-template [nabsCellOf]="chosenRows" nabsCell="state" let-entry>
                @let recorded = entry.state === 'recorded';
                <nabs-status-label
                  [tone]="
                    recorded ? 'success' : failed(entry) ? 'error' : 'neutral'
                  "
                  >{{
                    t()(
                      recorded
                        ? 'bankStatementRecorded'
                        : booked()
                          ? 'bankStatementNotRecorded'
                          : 'bankStatementChosen'
                    )
                  }}</nabs-status-label
                >
              </ng-template>
            </nabs-record-list>
          </section>
        </hlm-step>
      </hlm-stepper>
    }
  `,
})
export class BankStatement {
  protected readonly icons = {
    file: LucideFileUp,
    check: LucideListChecks,
    record: LucideBanknote,
  };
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
  /** The step the person is at. */
  protected readonly step = this.perScope(() => 0);
  /** What the person said about recording a payment; a clear one is chosen
   * until they take it out. */
  private readonly marks = this.perScope(() => new Map<string, Mark | false>());
  /** The payments of the last recording, as Sales reads them now. */
  private readonly attempted = this.perScope<ReadonlySet<string> | null>(
    () => null,
  );
  private statement?: Blob;
  private openItems?: Promise<OwnerRead<OpenItems>>;

  /** What needs a person first, then the clear ones, then what is there. */
  protected readonly groups = computed(() => {
    const failures = this.failures();
    const of = (entry: BankEntry) =>
      entry.state === 'recorded' || entry.state === 'probably_recorded'
        ? 'known'
        : entry.state === 'clear' && !failures.has(entry.commandId)
          ? 'clear'
          : 'check';
    const all = this.entries() ?? [];
    return (
      [
        ['check', 'bankStatementCheck'],
        ['clear', 'bankStatementGroupClear'],
        ['known', 'bankStatementGroupKnown'],
      ] as const
    )
      .map(([id, title]) => ({
        id,
        title,
        rows: all.filter((entry) => of(entry) === id),
      }))
      .filter(({ rows }) => rows.length);
  });
  protected readonly selected = computed(
    () => this.entries()?.filter((entry) => this.mark(entry)) ?? [],
  );
  protected readonly booked = computed(() => {
    const wanted = this.attempted();
    return wanted
      ? (this.entries() ?? []).filter(({ commandId }) => wanted.has(commandId))
      : null;
  });
  /** Payments a person can still decide about here. */
  protected readonly waiting = computed(
    () =>
      this.entries()?.filter(
        (entry) =>
          entry.state !== 'recorded' && entry.state !== 'probably_recorded',
      ).length ?? 0,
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
  /** "Record 3 payments · EUR 590.00" */
  protected counted(
    text: 'bankStatementNext' | 'bankStatementRecordAll',
    entries: readonly BankEntry[],
  ) {
    const one = `${text}One` as const;
    const label = this.t()(entries.length === 1 ? one : text).replace(
      '{count}',
      String(entries.length),
    );
    const cents = entries.reduce(
      (total, { amount }) => total + Math.round(Number(amount) * 100),
      0,
    );
    return cents
      ? `${label} · ${this.format().money((cents / 100).toFixed(2))}`
      : label;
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

  protected readonly selectionColumns = computed(() => {
    const columns = this.columns().filter(({ key }) => key !== 'action');
    return columns.map((column) =>
      column.key === 'payer'
        ? {
            ...column,
            value: (entry: BankEntry) => entry.payer ?? entry.reference,
          }
        : column,
    );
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
        return {
          label: 'bankStatementSeveral',
          tone: entry.parts.length ? 'neutral' : 'warning',
        };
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
        if (!entry.parts.length) return 'bankStatementSeveralHelp';
        return entry.parts.some(({ cashDiscount }) => cashDiscount)
          ? 'bankStatementPartsDiscountHelp'
          : 'bankStatementPartsHelp';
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
    // Choosing the invoice is the decision; another one is asked about again.
    this.marks.update((all) =>
      new Map(all).set(commandId, hit ? 'record' : false),
    );
    this.failures.update((all) => {
      const left = new Map(all);
      left.delete(commandId);
      return left;
    });
  }

  protected go(step: number) {
    if (step < 2) this.attempted.set(null);
    this.step.set(step);
  }

  /** How the payment is chosen for recording, if it is. */
  protected mark(entry: BankEntry): Mark | false {
    if (!this.recordable(entry) || !this.target(entry)) return false;
    const mark = this.marks().get(entry.commandId) ?? entry.state === 'clear';
    return mark === 'grant' && !this.grantable(entry)
      ? false
      : mark === true
        ? 'record'
        : mark;
  }

  protected select({ commandId }: BankEntry, mark: Mark | false) {
    this.marks.update((all) => new Map(all).set(commandId, mark));
  }

  protected options(entry: BankEntry): { mark: Mark; label: Message }[] {
    if (!this.recordable(entry)) return [];
    return [
      ...(this.grantable(entry)
        ? [{ mark: 'grant', label: 'bankStatementCashDiscountGrant' } as const]
        : []),
      {
        mark: 'record',
        label: this.again(entry)
          ? 'bankStatementRecordAnyway'
          : 'bankStatementRecord',
      },
    ];
  }

  /** The invoices the payment goes to, for the last look. */
  protected towards(entry: BankEntry) {
    const picked = this.picks(entry) ? this.picked(entry) : null;
    return picked
      ? [picked]
      : entry.invoices.map((named) => ({
          ...this.hit(named.number, named),
          detail: `${named.customer} · ${this.balance(named)}`,
        }));
  }

  /** What is special about recording it. */
  protected remark(entry: BankEntry): Message | null {
    if (entry.state === 'recorded') return null;
    return this.mark(entry) === 'grant'
      ? 'bankStatementCashDiscountGrant'
      : this.again(entry)
        ? 'bankStatementRecordAnyway'
        : this.settles(entry)
          ? 'bankStatementCashDiscount'
          : null;
  }

  protected recordable(entry: BankEntry) {
    if (entry.doubt === 'date') return false;
    return (
      entry.state === 'clear' ||
      entry.state === 'probably_recorded' ||
      entry.parts.length > 0 ||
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
    this.marks.set(new Map());
    this.go(0);
    // Kept in this page only, to read it again after recording.
    const statement = new Blob([await file.arrayBuffer().catch(() => '')]);
    element.value = '';
    const read = await this.read(statement);
    if (this.api.scopedContext() !== context) return;
    this.statement = statement;
    this.busy.set(false);
    this.entries.set(read.kind === 'ok' ? read.value : null);
    if (read.kind === 'ok') this.step.set(read.value.length ? 1 : 0);
    else
      this.notice.set(
        refusalText(this.t(), read.refusal) ??
          this.t()(readFailures[read.kind]),
      );
  }

  /** Records what the person confirmed, one after the other. */
  protected async record() {
    const entries = this.selected();
    if (this.busy() || !this.statement) return;
    const context = this.api.scopedContext();
    this.busy.set(true);
    this.notice.set(null);
    const failures = new Map(this.failures());
    const recorded = new Map<string, Partial<BankEntry>>();
    for (const entry of entries) {
      const target = this.target(entry);
      if (!target) continue;
      const grant = this.mark(entry) === 'grant';
      const payment = {
        ...entry,
        second: entry.second || this.again(entry),
        cashDiscount: grant || this.settles(entry),
        lateCashDiscount: grant,
      };
      const save = (invoiceId: string, own: typeof payment) =>
        recordPayment(
          invoiceId,
          own.commandId,
          own,
          this.api.requestHeaders(),
          new AbortController().signal,
        );
      const [first, ...others] = entry.parts;
      let saved = await save(first?.invoiceId ?? target.id, {
        ...payment,
        ...first,
      });
      for (const part of others) {
        if (saved.kind !== 'ok' || this.api.scopedContext() !== context) break;
        saved = await save(part.invoiceId, { ...payment, ...part });
      }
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
    // What was refused waits for another decision.
    this.marks.update((all) => {
      const next = new Map(all);
      for (const id of failures.keys()) next.set(id, false);
      return next;
    });
    this.busy.set(false);
    const wanted = new Set(entries.map((entry) => entry.commandId));
    this.attempted.set(wanted);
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
    else this.notice.set(text('bankStatementSavedSome'));
  }
}
