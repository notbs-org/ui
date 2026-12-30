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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { RecordIcon } from './record-icon';
import { stepBy } from './actor-name';
import { ActionGroup } from './action-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { DateField } from './date-field';
import { FormattedText } from './formatted-text';
import {
  InvoicePreviewView,
  livePreview,
  previewBlocks,
  previewedTotal,
  totalChanged,
  type PreviewState,
} from './invoice-preview';
import {
  customerTerms,
  InvoiceTerms,
  InvoiceTermsFields,
  termsProblems,
  previewedLines,
} from './invoice-terms';
import type { Message } from './messages';
import type { OwnerFailure, OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordLink } from './record-link';
import { refusalText, type Refusal } from './refusal';
import { RequiredFields } from './required-fields';
import { salesInvoicesRoute } from './sales-invoice-api';
import { findSellableArticle } from './sales-quotation-api';
import {
  canBillServices,
  changeRecurringInvoice,
  issueRecurringInvoice,
  previewRecurringInvoice,
  readRecurringInvoice,
  recurringInvoicesRoute,
  type RecurringInvoice,
} from './service-invoice-api';
import { periodText } from './tax-text';
import { Feedback, PageHeading, StatusLabel, type Crumb } from './ui';
import { status, Values } from './values';

type Notice = { key: Message; refusal?: Refusal | null };
const failures = {
  denied: 'recurringWriteDenied',
  missing: 'recurringMissing',
  conflict: 'recurringChanged',
  invalid: 'invoiceDirectRefused',
  unknown: 'invoiceIssueUnknown',
} as const satisfies Record<OwnerFailure<OwnerWrite<unknown>>, Message>;
const today = () => new Date().toLocaleDateString('sv');

/** What is billed every period, and the invoice of the next one. Sales says
 * when it is due; several due periods are billed one after the other. */
@Component({
  imports: [
    RecordIcon,
    ActionGroup,
    ActionIcon,
    DateField,
    Feedback,
    FormattedText,
    HlmButtonImports,
    HlmDialogImports,
    HlmLabelImports,
    InvoicePreviewView,
    InvoiceTermsFields,
    PageHeading,
    ReactiveFormsModule,
    RecordLink,
    RequiredFields,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading
      [title]="record()?.title ?? t()('recurringInvoices')"
      [crumbs]="crumbs"
      [subtitle]="record()?.customer?.name"
    >
      @if (record(); as saved) {
        @if (canBill()) {
          <nabs-action-group>
            <a
              hlmBtn
              variant="outline"
              [routerLink]="[recurringRoute, saved.id, 'edit']"
              [queryParams]="scopeQuery()"
            >
              <nabs-action-icon action="edit" />
              {{ t()('recurringChange') }}
            </a>
            @if (saved.state !== 'ended') {
              <ng-template #more>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  [disabled]="busy()"
                  (click)="askEnd()"
                >
                  <nabs-action-icon action="stop" />
                  {{ t()('recurringStop') }}
                </button>
              </ng-template>
            }
          </nabs-action-group>
        }
      }
    </nabs-page-heading>
    @if (notice(); as said) {
      <nabs-feedback
        class="mb-(--section-gap) block"
        [tone]="said === 'busy' ? 'neutral' : 'error'"
        [message]="t()(said)"
      />
      @if (said === 'recurringUnavailable') {
        <button
          hlmBtn
          variant="outline"
          type="button"
          (click)="reloads.set(reloads() + 1)"
        >
          <nabs-action-icon action="retry" />
          {{ t()('recurringRetry') }}
        </button>
      }
    }
    @if (record(); as saved) {
      @let state = stateOf(saved);
      <div class="grid min-w-0 items-start gap-(--section-gap) xl:grid-cols-2">
        <section
          id="recurring-next"
          class="grid min-w-0 gap-4 rounded-lg border bg-card p-4 text-card-foreground"
          aria-labelledby="recurring-next-title"
        >
          <h2 class="m-0 text-base font-semibold" id="recurring-next-title">
            @if (saved.nextPeriod; as period) {
              {{
                t()('recurringIssueTitle').replace(
                  '{period}',
                  periodText(t(), format(), period)
                )
              }}
            } @else {
              {{ t()('recurringNext') }}
            }
          </h2>
          @if (!saved.nextPeriod) {
            <p class="m-0">{{ t()('recurringNothingLeft') }}</p>
          } @else if (saved.state !== 'due') {
            <p class="m-0">
              {{
                t()('recurringNotDue').replace(
                  '{date}',
                  format().date(saved.nextPeriod.from)
                )
              }}
            </p>
          } @else if (!canBill()) {
            <p class="m-0">{{ t()('recurringWriteDenied') }}</p>
          } @else {
            <form
              id="recurring-issue"
              class="grid min-w-0 gap-4"
              (submit)="$event.preventDefault(); issue()"
            >
              <nabs-invoice-preview
                [state]="preview()"
                [terms]="terms"
                [customerId]="saved.customer.id"
                [failure]="failure()"
                [busy]="busy()"
              />
              <nabs-invoice-terms prefix="recurring-issue" [terms]="terms" />
              <div class="flex flex-wrap items-center gap-3">
                <button hlmBtn type="submit" [disabled]="busy() || blocked()">
                  <nabs-action-icon action="confirm" />
                  {{ t()('invoiceIssueConfirm') }}
                </button>
                @if (moreDue(saved)) {
                  <small class="text-sm text-muted-foreground">{{
                    t()('recurringMoreDue')
                  }}</small>
                }
              </div>
            </form>
          }
          <nabs-feedback
            [tone]="message()?.key === 'busy' ? 'neutral' : 'error'"
            [message]="text(message())"
          />
        </section>
        <section
          id="recurring-terms"
          class="grid min-w-0 gap-4 rounded-lg border bg-card p-4 text-card-foreground"
          aria-labelledby="recurring-terms-title"
        >
          <h2
            class="m-0 flex flex-wrap items-center gap-2 text-base font-semibold"
            id="recurring-terms-title"
          >
            {{ t()('recurringTerms') }}
            <nabs-status-label [tone]="state.tone" [icon]="state.icon">{{
              t()(state.label)
            }}</nabs-status-label>
          </h2>
          <dl
            class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [overflow-wrap:anywhere] [&_dd]:m-0 [&_dt]:text-muted-foreground"
          >
            <dt>{{ t()('customer') }}</dt>
            <dd>
              <nabs-record-link kind="partner" [ref]="saved.customer.id">{{
                saved.customer.name
              }}</nabs-record-link>
            </dd>
            <dt>{{ t()('recurringInterval') }}</dt>
            <dd>{{ every(saved) }}</dd>
            <dt>{{ t()('recurringStart') }}</dt>
            <dd>{{ format().date(saved.startsOn) }}</dd>
            @if (saved.endsOn) {
              <dt>{{ t()('recurringEnd') }}</dt>
              <dd>{{ format().date(saved.endsOn) }}</dd>
            }
            <dt>
              {{
                t()(
                  saved.pricesIncludeVat
                    ? 'recurringAmountGross'
                    : 'recurringAmount'
                )
              }}
            </dt>
            <dd class="font-semibold">{{ format().money(saved.total) }}</dd>
            @if (saved.offer?.customer_reference; as reference) {
              <dt>{{ t()('customerReference') }}</dt>
              <dd>{{ reference }}</dd>
            }
            <dt>{{ t()('recurringBilled') }}</dt>
            <dd>
              {{ saved.billedPeriods }}
              @if (saved.billedUntil; as day) {
                ({{ billedUntil(day) }})
              }
            </dd>
            @if (saved.lastInvoice; as last) {
              <dt>{{ t()('recurringLast') }}</dt>
              <dd>
                <a
                  [routerLink]="[invoicesRoute, last.id]"
                  [queryParams]="scopeQuery()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="invoice"
                  />{{ last.number }}</a
                >
              </dd>
            }
            <dt>{{ t()('recurringCreatedAt') }}</dt>
            <dd>
              {{ format().instantDay(saved.created.at) }} {{ createdBy(saved) }}
            </dd>
          </dl>
          <div class="grid min-w-0 gap-2">
            <h3 class="m-0 text-sm font-semibold" id="recurring-lines-title">
              {{ t()('quotationLines') }}
            </h3>
            <ul
              class="m-0 list-none divide-y p-0"
              aria-labelledby="recurring-lines-title"
            >
              @for (line of saved.offer?.lines; track $index) {
                <li class="grid gap-1 py-2">
                  <span
                    class="flex flex-wrap justify-between gap-x-4 [overflow-wrap:anywhere]"
                  >
                    <span>{{ nameOf(line) }}</span>
                    <span class="text-muted-foreground tabular-nums">
                      {{
                        format().quantity(
                          line.quantity.value,
                          line.quantity.unit
                        )
                      }}
                      ·
                      @if (line.unit_price; as price) {
                        {{
                          format().unitPrice(
                            price.amount,
                            price.per.value,
                            price.per.unit,
                            price.currency
                          )
                        }}
                      } @else {
                        {{ t()('recurringCatalogPrice') }}
                      }
                      @if (line.discount_percent; as percent) {
                        · − {{ format().percent(percent) }}
                      }
                    </span>
                  </span>
                  @if (line.text) {
                    <nabs-formatted-text
                      class="text-sm text-muted-foreground"
                      [text]="line.text"
                    />
                  }
                </li>
              }
            </ul>
          </div>
        </section>
      </div>
    }
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle class="pe-6">{{ t()('recurringStopTitle') }}</h2>
          <p hlmDialogDescription>
            {{ t()('recurringStopHelp') }}
            @if (record()?.billedUntil; as day) {
              {{
                t()('recurringStopBilled').replace('{date}', format().date(day))
              }}
            }
          </p>
        </hlm-dialog-header>
        <form
          id="recurring-stop-form"
          class="grid gap-2"
          (submit)="$event.preventDefault(); end()"
        >
          <label hlmLabel for="recurring-stop-day">{{
            t()('recurringStopLast')
          }}</label>
          <nabs-date-field
            inputId="recurring-stop-day"
            [formControl]="lastDay"
            [required]="true"
          />
          <nabs-feedback
            [tone]="endMessage()?.key === 'busy' ? 'neutral' : 'error'"
            [message]="text(endMessage())"
          />
        </form>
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
            form="recurring-stop-form"
            [disabled]="busy()"
          >
            <nabs-action-icon action="stop" />
            {{ t()('recurringStop') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class RecurringInvoiceDetail {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly periodText = periodText;
  protected readonly recurringRoute = recurringInvoicesRoute;
  protected readonly invoicesRoute = salesInvoicesRoute;
  protected readonly crumbs = [
    { label: 'recurringInvoices', route: recurringInvoicesRoute },
  ] as const satisfies readonly Crumb[];
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, {
    requireSync: true,
  });
  protected readonly canBill = computed(
    () =>
      this.api.freshCredential() &&
      canBillServices(this.api.grant()?.permissions ?? []),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly record = signal<RecurringInvoice | null>(null);
  protected readonly notice = signal<Message | null>('busy');
  protected readonly message = signal<Notice | null>(null);
  protected readonly endMessage = signal<Notice | null>(null);
  protected readonly busy = signal(false);
  protected readonly reloads = signal(0);
  private readonly dialog = viewChild(HlmDialog);
  protected readonly lastDay = new FormControl('', { nonNullable: true });
  // Sales keeps the article number only; the names come from Master Data.
  private readonly names = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly terms: InvoiceTerms = new InvoiceTerms(
    customerTerms(() => this.record()?.customer.id),
    previewedLines(
      () => this.record()?.offer?.lines.map((_, index) => index) ?? [],
      (): PreviewState => this.preview(),
    ),
  );
  /** The due period, and the command that issues its invoice once. */
  private readonly next = computed(
    () => {
      const saved = this.record();
      return saved?.state === 'due' && saved.nextPeriod
        ? {
            id: saved.id,
            revision: saved.revision,
            from: saved.nextPeriod.from,
          }
        : null;
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private readonly command = computed(() => {
    const next = this.next();
    return next && { ...next, commandId: crypto.randomUUID() };
  });
  protected readonly preview = livePreview(() => {
    const command = this.canBill() ? this.command() : null;
    const terms = this.terms.input();
    this.api.scopedContext();
    return (
      command &&
      terms &&
      ((signal) =>
        previewRecurringInvoice(
          command.id,
          command.commandId,
          command.from,
          terms,
          this.api.requestHeaders(),
          signal,
        ))
    );
  });
  protected readonly blocked = computed(() => previewBlocks(this.preview()));
  protected readonly failure = computed(() => {
    const preview = this.preview();
    return preview.kind === 'failed'
      ? this.text({
          key: 'invoicePreviewUnavailable',
          refusal: preview.refusal,
        })
      : '';
  });
  private lifetime = new AbortController();

  constructor() {
    // Corrected terms need no hint any more.
    effect(() => {
      if (this.terms.input())
        this.message.update((notice) =>
          notice && termsProblems.includes(notice.key) ? null : notice,
        );
    });
    effect((onCleanup) => {
      const id = this.params().get('recurringId') ?? '';
      this.api.scopedContext();
      this.reloads();
      const controller = new AbortController();
      this.lifetime = controller;
      onCleanup(() => controller.abort());
      untracked(() => void this.read(id, controller.signal));
    });
    effect(() => {
      this.terms.customer();
      untracked(() => this.terms.reset());
    });
  }

  protected readonly stateOf = ({ state }: RecurringInvoice) =>
    status('recurringInvoice', state);
  /** The period after the next one has begun too. */
  protected moreDue({ nextPeriod, endsOn }: RecurringInvoice) {
    const to = nextPeriod?.to;
    return !!to && to < today() && (!endsOn || to < endsOn);
  }
  protected every({ interval }: RecurringInvoice) {
    return this.t()(`recurringEvery_${interval}`);
  }
  protected createdBy({ created }: RecurringInvoice) {
    return (
      stepBy(this.t(), this.api.actorId(), created.by, created.byName) ?? ''
    );
  }
  protected nameOf({ title, sku }: { title?: string; sku?: string }) {
    const name = title ?? (sku && this.names().get(sku));
    return name && sku ? `${sku} · ${name}` : (name ?? sku ?? '');
  }

  /** The owner's own words for `invalid` speak of delivery notes. */
  protected text(notice: Notice | null) {
    if (!notice) return '';
    return notice.refusal?.code === 'sales-invoice-invalid'
      ? this.t()('invoiceDirectInvalid')
      : (refusalText(this.t(), notice.refusal ?? null) ?? this.t()(notice.key));
  }

  private async read(id: string, signal: AbortSignal) {
    this.busy.set(false);
    this.message.set(null);
    if (!this.api.freshCredential() || !this.api.credentialStillCurrent()) {
      this.record.set(null);
      this.notice.set('invoiceSignIn');
      return;
    }
    if (this.record()?.id !== id.toLowerCase()) this.record.set(null);
    this.notice.set('busy');
    const read = await readRecurringInvoice(
      id,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    if (read.kind !== 'ok') {
      this.record.set(null);
      this.notice.set(
        read.kind === 'missing'
          ? 'recurringMissing'
          : read.kind === 'denied'
            ? 'recurringReadRequired'
            : 'recurringUnavailable',
      );
      return;
    }
    this.notice.set(null);
    this.record.set(read.value);
    void this.readNames(read.value, signal);
  }

  private async readNames({ offer }: RecurringInvoice, signal: AbortSignal) {
    const skus = new Set(
      offer?.lines.flatMap(({ sku, title }) => (sku && !title ? [sku] : [])),
    );
    await Promise.all(
      [...skus].map(async (sku) => {
        const found = await findSellableArticle(
          sku,
          this.api.requestHeaders(),
          signal,
        );
        if (!signal.aborted && found.kind === 'found')
          this.names.update((names) =>
            new Map(names).set(sku, found.article.name),
          );
      }),
    );
  }

  protected async issue() {
    const command = this.command();
    if (
      !command ||
      this.busy() ||
      this.blocked() ||
      !this.canBill() ||
      !this.api.credentialStillCurrent()
    )
      return;
    const terms = this.terms.input();
    if (!terms) {
      this.message.set({ key: this.terms.correct('recurring-issue') });
      return;
    }
    const { signal } = this.lifetime;
    this.busy.set(true);
    this.message.set({ key: 'busy' });
    const result = await issueRecurringInvoice(
      command.id,
      command.commandId,
      command.from,
      command.revision,
      { ...terms, ...previewedTotal(this.preview()) },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      void this.router.navigate([salesInvoicesRoute, result.value.id], {
        queryParams: this.scopeQuery(),
      });
      return;
    }
    if (result.refusal?.code === totalChanged) this.preview.reload();
    // Somebody else was faster: show what is due now, and say why.
    if (
      [
        'sales-recurring-invoice-period-billed',
        'sales-recurring-invoice-changed',
        'sales-recurring-invoice-not-due',
      ].includes(result.refusal?.code ?? '')
    )
      await this.read(command.id, signal);
    if (signal.aborted) return;
    const refusal =
      result.refusal?.code === 'sales-recurring-invoice-changed'
        ? null
        : result.refusal;
    this.message.set({ key: failures[result.kind], refusal });
  }

  protected billedUntil(day: string) {
    return this.t()('recurringBilledUntil').replace(
      '{date}',
      this.format().date(day),
    );
  }

  protected askEnd() {
    this.endMessage.set(null);
    this.lastDay.reset(this.record()?.endsOn ?? today());
    this.dialog()?.open();
  }

  protected async end() {
    const saved = this.record();
    const endsOn = this.lastDay.value;
    if (
      !saved?.offer ||
      !endsOn ||
      this.lastDay.invalid ||
      this.busy() ||
      !this.api.credentialStillCurrent()
    )
      return;
    const { signal } = this.lifetime;
    this.busy.set(true);
    this.endMessage.set({ key: 'busy' });
    // The offer goes back as it was read, so Sales does not price it anew.
    const result = await changeRecurringInvoice(
      saved,
      { ...saved, endsOn },
      saved.offer,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'ok') {
      this.endMessage.set({
        key:
          result.kind === 'invalid'
            ? 'recurringInvalid'
            : result.kind === 'unknown'
              ? 'recurringUnknown'
              : result.kind === 'conflict'
                ? 'recurringConflict'
                : failures[result.kind],
        refusal: result.refusal,
      });
      return;
    }
    this.record.set(result.value);
    this.dialog()?.close();
    toast.success(
      this.t()('recurringStopped')
        .replace('{title}', saved.title)
        .replace('{date}', this.format().date(endsOn)),
    );
  }
}
