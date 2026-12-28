import {
  Component,
  computed,
  effect,
  inject,
  signal,
  type TemplateRef,
  type Type,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  LucideClipboardList,
  LucideFileText,
  LucideOctagonExclamationPoint,
  LucideReceiptText,
  LucideShoppingCart,
  LucideStickyNote,
  LucideTrendingUp,
  LucideTriangleExclamationPoint,
  LucideTruck,
} from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import {
  FigureTiles,
  type FigureHistory,
  type FigureTile,
} from './figure-tiles';
import { ArticleApi, isArticleId } from './article-api';
import { inboundMailRoute } from './mail-api';
import { mailRecordLink } from './mail-work-links';
import type { Message } from './messages';
import {
  partnerRead,
  partnersRoute,
  readPartner,
  type PartnerRecord,
} from './partner-api';
import { PartnerTabs, partnerFileTitle } from './partner-tabs';
import { ConfirmDialog } from './confirm-dialog';
import { PartnerContacts } from './partner-contacts';
import { PartnerNoteForm, PartnerNotes } from './partner-notes';
import { finishNote, readNotes, type PartnerNote } from './partner-notes-api';
import { PartnerMerged } from './partner-merged';
import {
  readPartnerFile,
  type FileSection,
  type Figure,
  type PartnerFile as File,
} from './partner-file-api';
import { Preferences } from './preferences';
import type { RecordRef, TimelineEntry } from './record-file-api';
import { RecordFile, type FileTab } from './record-file';
import { RecordIcon } from './record-icon';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
  partnerCatalogQuery,
  partnerRoleParam,
} from './record-links';
import { recordState, recordTitle, recordVariant } from './record-texts';
import { timelineItems, type TimelineItem } from './record-timeline';
import { Feedback, PageHeading } from './ui';
import { statuses, Values, type StatusKind, type Tone } from './values';

const sectionNames: Record<FileSection, Message> = {
  quotations: 'partnerFileSectionQuotations',
  orders: 'partnerFileSectionOrders',
  invoices: 'partnerFileSectionInvoices',
  purchase_orders: 'partnerFileSectionPurchaseOrders',
  goods_receipts: 'partnerFileSectionGoodsReceipts',
  supplier_invoices: 'partnerFileSectionSupplierInvoices',
  service_cases: 'serviceCases',
  notes: 'notes',
  mail: 'partnerFileSectionMail',
};

const figureNames: Record<Exclude<Figure['key'], 'revenue'>, Message> = {
  open_orders: 'partnerFileOpenOrders',
  open_quotations: 'partnerFileOpenQuotations',
  open_items: 'partnerFileOpenItems',
  open_purchase_orders: 'partnerFileOpenPurchaseOrders',
  delivery_reliability: 'partnerFileReliability',
  open_supplier_invoices: 'partnerFileOpenSupplierInvoices',
};

const figureIcons: Record<Figure['key'], Type<unknown>> = {
  revenue: LucideTrendingUp,
  open_items: LucideReceiptText,
  open_orders: LucideClipboardList,
  open_quotations: LucideFileText,
  open_purchase_orders: LucideShoppingCart,
  delivery_reliability: LucideTruck,
  open_supplier_invoices: LucideReceiptText,
};

/** What the months of a figure count: what came in, not what was open. */
const historyNames: Record<Exclude<Figure['key'], 'open_items'>, Message> = {
  revenue: 'partnerFileRevenueMonths',
  open_orders: 'partnerFileOrdersMonths',
  open_quotations: 'partnerFileQuotationsMonths',
  open_purchase_orders: 'partnerFilePurchaseOrdersMonths',
  delivery_reliability: 'partnerFileReliabilityMonths',
  open_supplier_invoices: 'partnerFileSupplierInvoicesMonths',
};

/** Which status words an entry's state is, by the entry's key. */
const statusKinds: Record<string, readonly StatusKind[]> = {
  'partner-file.sales-order': ['salesOrder', 'shipping'],
  'partner-file.delivery': ['shipping'],
  'partner-file.sales-quotation': ['quotation'],
  'partner-file.sales-invoice': ['invoice'],
  'partner-file.purchase-order': ['purchaseOrder'],
  'partner-file.goods-receipt': ['purchaseOrder'],
  'partner-file.supplier-invoice': ['supplierInvoice'],
};

/** Invoices are dated by day; the workspace puts them at the day's start. */
const dayOnly = new Set([
  'partner-file.sales-invoice',
  'partner-file.supplier-invoice',
]);

type Read = 'busy' | 'denied' | 'missing' | 'failed' | File;

/**
 * Customer and supplier file (Kundenakte, Lieferantenakte): key figures,
 * what needs doing first, then everything that happened with the partner,
 * newest first. Read from the workspace with the reader's own token; parts
 * the reader may not read are named, never guessed.
 */
@Component({
  selector: 'nabs-partner-file',
  imports: [
    ActionIcon,
    Feedback,
    FigureTiles,
    HlmButton,
    LucideOctagonExclamationPoint,
    LucideTriangleExclamationPoint,
    PageHeading,
    ConfirmDialog,
    PartnerContacts,
    PartnerMerged,
    PartnerNoteForm,
    PartnerNotes,
    PartnerTabs,
    RecordFile,
    RecordIcon,
    RouterLink,
  ],
  template: `
    @let file = read();
    @if (problem(); as message) {
      <nabs-page-heading
        [forceTitle]="true"
        [title]="t()('partnerFileOpen')"
        [crumbs]="crumbs()"
      />
      @if (partnerId(); as id) {
        <nabs-partner-tabs
          [partner]="id"
          current="file"
          [queryParams]="catalogQuery()"
        />
      }
      <nabs-feedback [message]="t()(message)" />
      @if (message === 'partnerFileUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="retry()">
          <nabs-action-icon action="retry" />
          {{ t()('partnerFileRetry') }}
        </button>
      }
    } @else if (file === 'busy') {
      <div class="grid gap-3" aria-busy="true">
        <div class="h-10 w-80 animate-pulse rounded-md bg-muted"></div>
        <div class="h-24 animate-pulse rounded-lg bg-muted"></div>
        <div class="h-96 animate-pulse rounded-lg bg-muted"></div>
      </div>
    } @else if (typeof file === 'object') {
      <nabs-record-file
        [title]="file.partner.name"
        [subtitle]="subtitle()"
        [crumbs]="crumbs()"
        [items]="items()"
        [tabs]="tabs()"
      >
        @if (!partner()?.mergedInto) {
          <button actions hlmBtn type="button" (click)="noteForm.open()">
            <nabs-action-icon action="create" />
            {{ t()('noteAdd') }}
          </button>
        }
        <nabs-partner-tabs
          notice
          [partner]="file.partner.id"
          current="file"
          [queryParams]="catalogQuery()"
        />
        @if (partner()?.mergedInto; as into) {
          <nabs-partner-merged notice [into]="into" />
        }
        @if (partner()?.merged?.length) {
          <p notice class="mt-0 mb-(--section-gap) text-sm">
            {{ t()('partnerMergedRecords') }}
            @for (merged of partner()?.merged; track merged.id) {
              <a
                class="me-3"
                [routerLink]="[partners, merged.id, 'file']"
                queryParamsHandling="preserve"
                ><nabs-record-icon
                  class="me-1.5 align-[-0.15em]"
                  kind="partner"
                />{{ merged.name }} ({{ merged.code }})</a
              >
            }
          </p>
        }
        <nabs-figure-tiles
          notice
          class="mb-(--section-gap)"
          [label]="t()('partnerFileFigures')"
          [tiles]="tiles()"
        />
        <section
          facts
          class="todo rounded-lg border bg-card p-4 text-card-foreground"
          aria-labelledby="partner-file-todo"
        >
          <h2 id="partner-file-todo" class="mt-0 mb-2 text-base font-semibold">
            {{ t()('partnerFileToDo') }}
          </h2>
          @for (note of omitted(); track $index) {
            <p
              role="status"
              class="mt-0 mb-3 rounded-md border-s-3 border-warning bg-warning/10 px-3 py-2 text-sm"
            >
              {{ note }}
            </p>
          }
          @if (exceptions().length) {
            <ul class="m-0 grid list-none gap-0 p-0">
              @for (item of exceptions(); track $index) {
                <li
                  class="flex items-start gap-3 border-b py-2.5 last:border-b-0"
                  [attr.data-severity]="item.severity"
                >
                  @if (item.severity === 'problem') {
                    <svg
                      lucideOctagonExclamationPoint
                      class="mt-0.5 size-5 flex-none text-destructive"
                      aria-hidden="true"
                    ></svg>
                  } @else {
                    <svg
                      lucideTriangleExclamationPoint
                      class="mt-0.5 size-5 flex-none text-warning"
                      aria-hidden="true"
                    ></svg>
                  }
                  <div class="grid min-w-0 gap-0.5">
                    <p class="m-0 font-semibold">{{ item.text }}</p>
                    @if (item.next) {
                      <p class="m-0 text-sm text-muted-foreground">
                        {{ item.next }}
                      </p>
                    }
                    @if (item.kind === 'partner-note') {
                      <button
                        hlmBtn
                        size="sm"
                        variant="outline"
                        type="button"
                        class="mt-1 justify-self-start"
                        [attr.aria-label]="
                          t()('noteDoneThis').replace('{text}', item.text)
                        "
                        (click)="finish(item.id)"
                      >
                        <nabs-action-icon action="choose" />
                        {{ t()('noteDone') }}
                      </button>
                    }
                    @if (item.label) {
                      <p class="m-0 inline-flex items-center gap-1 text-sm">
                        <nabs-record-icon [kind]="item.kind" />
                        @if (item.link; as link) {
                          <a
                            [class.font-mono]="item.number"
                            [class.text-xs]="item.number"
                            [routerLink]="link.route"
                            [queryParams]="link.queryParams"
                            >{{ item.label }}</a
                          >
                        } @else {
                          <span class="font-mono text-xs">{{
                            item.label
                          }}</span>
                        }
                      </p>
                    }
                  </div>
                </li>
              }
            </ul>
          } @else {
            <p class="m-0 text-sm text-muted-foreground">
              {{ t()('partnerFileNothingToDo') }}
            </p>
          }
        </section>
        @if (partner(); as row) {
          <nabs-partner-contacts
            facts
            [partner]="row"
            (saved)="partner.set($event)"
          />
        }
        <div timelineEnd class="mt-3">
          @if (file.nextBefore) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="more() === 'busy'"
              (click)="older(file)"
            >
              <nabs-action-icon action="moveDown" />
              {{ t()('partnerFileMore') }}
            </button>
          }
          @if (more() === 'failed') {
            <nabs-feedback
              tone="error"
              [message]="t()('partnerFileMoreFailed')"
            />
          }
        </div>
      </nabs-record-file>
      <ng-template #notesTab>
        <nabs-partner-notes
          [notes]="notes()"
          (edit)="noteForm.open($event)"
          (remove)="askRemove($event)"
          (changed)="refresh()"
        />
      </ng-template>
      <nabs-partner-note-form
        #noteForm
        [partner]="file.partner.id"
        [name]="file.partner.name"
        (saved)="refresh()"
      />
      <nabs-confirm-dialog (confirmed)="notesList()?.delete($event)" />
    }
  `,
})
export class PartnerFile {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly format = inject(Values).format;
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });

  private readonly access = computed(
    (): { error: Message } | { id: string; context: unknown } => {
      const id = this.params().get('id');
      const scope = recordLinkScope(this.query());
      if (!id || !isArticleId(id) || scope === 'invalid')
        return { error: 'recordScopeDenied' };
      if (!this.api.freshCredential())
        return { error: 'partnerSignInRequired' };
      const error = recordScopeStatus(
        scope,
        this.api.grant(),
        this.api.grants(),
        partnerRead,
      );
      if (error) return { error };
      if (!this.api.canReadPartners()) return { error: 'partnerFileDenied' };
      return { id: id.toLowerCase(), context: this.api.scopedContext() };
    },
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  /** Keeps the list's role filter for the way back. */
  protected readonly catalogQuery = computed(() =>
    partnerCatalogQuery(
      this.api.grant() ?? undefined,
      partnerRoleParam(this.query()),
    ),
  );
  protected readonly partnerId = computed(() => {
    const access = this.access();
    return 'id' in access ? access.id : null;
  });
  private readonly attempt = signal(0);
  protected readonly read = signal<Read>('busy');
  protected readonly more = signal<'idle' | 'busy' | 'failed'>('idle');
  /** Says what the partner was merged into or which duplicates it took over. */
  protected readonly partner = signal<PartnerRecord | null>(null);
  protected readonly partners = partnersRoute;
  /** Null when they cannot be read. */
  protected readonly notes = signal<readonly PartnerNote[] | null>(null);
  private readonly notesTab = viewChild<TemplateRef<unknown>>('notesTab');
  protected readonly notesList = viewChild(PartnerNotes);
  private readonly confirm =
    viewChild<ConfirmDialog<PartnerNote>>(ConfirmDialog);
  protected readonly tabs = computed((): FileTab[] => {
    const template = this.notesTab();
    const notes = this.notes();
    return template
      ? [
          {
            id: 'notes',
            label: this.t()('notes'),
            icon: LucideStickyNote,
            template,
            ...(notes ? { count: notes.length } : {}),
          },
        ]
      : [];
  });
  private controller = new AbortController();

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const access = this.access();
      if (!('id' in access)) return;
      const controller = new AbortController();
      this.controller = controller;
      onCleanup(() => controller.abort());
      this.read.set('busy');
      this.more.set('idle');
      this.partner.set(null);
      this.notes.set(null);
      void this.readNotes(access.id, controller);
      const { headers, signal } = this.call(controller);
      void readPartner(headers, signal, access.id).then((result) => {
        if (!signal.aborted && result.kind === 'ready')
          this.partner.set(result.partner);
      });
      void readPartnerFile(access.id, null, this.call(controller)).then(
        (result) => {
          if (controller.signal.aborted || !this.api.credentialStillCurrent())
            return;
          this.read.set(
            result.kind === 'ok'
              ? result.value
              : result.kind === 'denied' || result.kind === 'missing'
                ? result.kind
                : 'failed',
          );
        },
      );
    });
  }

  private async readNotes(id: string, controller: AbortController) {
    const result = await readNotes(id, this.call(controller));
    if (!controller.signal.aborted)
      this.notes.set(result.kind === 'ok' ? result.value : null);
  }

  /** Reads notes, chronicle and what is to do again, without a flicker. */
  protected refresh() {
    const id = this.partnerId();
    const controller = this.controller;
    if (!id) return;
    void this.readNotes(id, controller);
    void readPartnerFile(id, null, this.call(controller)).then((result) => {
      if (!controller.signal.aborted && result.kind === 'ok') {
        this.read.set(result.value);
        this.more.set('idle');
      }
    });
  }

  protected async finish(id: string) {
    const done = await finishNote(id, this.call(this.controller));
    if (done.kind === 'ok') this.refresh();
  }

  protected askRemove(note: PartnerNote) {
    const t = this.t();
    this.confirm()?.ask({
      value: note,
      title: t('noteRemoveTitle'),
      text: note.text,
      action: t('noteDelete'),
      icon: 'delete',
      destructive: true,
    });
  }

  private call(controller: AbortController) {
    return { headers: this.api.requestHeaders(), signal: controller.signal };
  }

  protected readonly problem = computed((): Message | null => {
    const access = this.access();
    if ('error' in access) return access.error;
    const file = this.read();
    return file === 'denied'
      ? 'partnerFileDenied'
      : file === 'missing'
        ? 'partnerFileMissing'
        : file === 'failed'
          ? 'partnerFileUnavailable'
          : null;
  });

  private readonly file = computed(() => {
    const file = this.read();
    return typeof file === 'object' ? file : null;
  });

  protected readonly subtitle = computed(() => {
    const partner = this.file()?.partner;
    return partner
      ? this.t()(partnerFileTitle(partner.roles)).replace(
          '{code}',
          partner.code,
        )
      : '';
  });
  protected readonly crumbs = computed(() => [
    {
      label: 'partners' as const,
      route: partnersRoute,
      queryParams: this.catalogQuery(),
    },
  ]);
  /** Received mail opens in the inbox; other records on their own pages. */
  private readonly recordRoute = (record: RecordRef) =>
    record.kind === 'mail'
      ? this.scopeQuery()
        ? {
            route: [inboundMailRoute, record.id],
            queryParams: this.scopeQuery() ?? {},
          }
        : null
      : mailRecordLink(
          { ...record, number: record.number ?? null },
          this.scopeQuery(),
        );

  /** One tile per figure; what is part of its sum stands below it. */
  protected readonly tiles = computed((): FigureTile[] => {
    const t = this.t();
    const format = this.format();
    const money = (sums: Figure['amounts']) =>
      sums.map((sum) => format.money(sum.amount, sum.currency)).join(' · ');
    return (this.file()?.figures ?? []).map((figure): FigureTile => {
      const history = this.history(figure);
      const common = {
        id: `${figure.key}-${figure.year ?? ''}`,
        icon: figureIcons[figure.key],
        ...(history ? { history } : {}),
      };
      if (figure.key === 'revenue')
        return {
          ...common,
          label: t('partnerFileRevenue').replace(
            '{year}',
            String(figure.year ?? ''),
          ),
          value: money(figure.amounts) || format.money('0', 'EUR'),
          notes: [],
        };
      if (figure.key === 'delivery_reliability')
        return {
          ...common,
          label: t(figureNames[figure.key]),
          value: figure.of
            ? t('partnerFileOnTime')
                .replace('{count}', String(figure.count ?? 0))
                .replace('{of}', String(figure.of))
                .replace('{percent}', format.percent(String(figure.percent)))
            : t('partnerFileNoDelivery'),
          notes: [],
        };
      const amounts = money(figure.amounts);
      // Partly received orders: the value still to come.
      const outstanding = money(figure.outstanding);
      return {
        ...common,
        label: `${t(figureNames[figure.key])} (${figure.count ?? 0})`,
        value: amounts || String(figure.count ?? 0),
        notes: [
          ...(outstanding && outstanding !== amounts
            ? [`${t('partnerFileOutstanding')}: ${outstanding}`]
            : []),
          ...(figure.overdue
            ? [`${t('partnerFileOverdueOf')}: ${figure.overdue}`]
            : []),
        ],
      };
    });
  });

  private history(figure: Figure): FigureHistory | null {
    const months = figure.history;
    if (
      figure.key === 'open_items' ||
      !months.some((month) => month.count || month.of)
    )
      return null;
    const t = this.t();
    const format = this.format();
    const title = t(historyNames[figure.key]).replace(
      '{year}',
      String(figure.year ?? ''),
    );
    if (figure.key === 'delivery_reliability')
      return {
        title,
        full: 1,
        series: [
          months.map(({ month, count, of = 0 }) => ({
            month,
            value: of
              ? t('partnerFileOf')
                  .replace('{count}', String(count))
                  .replace('{of}', String(of))
              : '–',
            size: of ? count / of : 0,
          })),
        ],
      };
    const currencies = [
      ...new Set(
        months.flatMap(({ amounts }) => amounts.map((sum) => sum.currency)),
      ),
    ];
    return {
      title,
      series: currencies.length
        ? currencies.map((currency) =>
            months.map(({ month, amounts }) => {
              const sum = amounts.find((item) => item.currency === currency);
              return {
                month,
                value: sum ? format.shortMoney(sum.amount, currency) : '–',
                size: Number(sum?.amount ?? 0),
              };
            }),
          )
        : [
            months.map(({ month, count }) => ({
              month,
              value: String(count),
              size: count,
            })),
          ],
    };
  }

  protected readonly exceptions = computed(() => {
    const file = this.file();
    if (!file) return [];
    const locale = this.preferences.locale();
    const t = this.t();
    const format = this.format();
    return file.exceptions.map((item) => {
      const mail = item.record.kind === 'mail';
      const link = this.recordRoute(item.record);
      const label = mail
        ? link
          ? t('partnerFileOpenMail')
          : undefined
        : item.record.number;
      const due =
        item.due && !item.title.params['due_date']
          ? t('partnerFileDue').replace('{date}', format.date(item.due))
          : undefined;
      // A reason without the owner's step still says what to do.
      const next = item.next
        ? recordTitle(locale, item.next)
        : recordVariant(locale, item.title, 'next');
      return {
        severity: item.severity,
        kind: item.record.kind,
        id: item.record.id,
        // "…, fällig 01.01.2027" follows the title without its full stop.
        text: due
          ? `${recordTitle(locale, item.title).replace(/\.$/, '')}, ${due}`
          : recordTitle(locale, item.title),
        ...(next ? { next } : {}),
        ...(label ? { label } : {}),
        number: !mail,
        link,
      };
    });
  });

  protected readonly omitted = computed(() => {
    const file = this.file();
    if (!file) return [];
    const t = this.t();
    return (['denied', 'unavailable'] as const)
      .map((reason) => {
        const parts = file.omitted
          .filter((note) => note.reason === reason)
          .map((note) => t(sectionNames[note.section]));
        return parts.length
          ? t(
              reason === 'denied'
                ? 'partnerFileDeniedParts'
                : 'partnerFileUnavailableParts',
            ).replace('{parts}', parts.join(', '))
          : null;
      })
      .filter((note): note is string => note !== null);
  });

  protected readonly items = computed((): TimelineItem[] => {
    const file = this.file();
    if (!file) return [];
    const locale = this.preferences.locale();
    const items = timelineItems(
      {
        record: { kind: 'partner', id: file.partner.id },
        entries: file.entries,
        links: [],
        incomplete: [],
      },
      locale,
      this.recordRoute,
    );
    return items.map((item, index) => {
      const entry = file.entries[index];
      const status = this.status(entry);
      const link = this.recordRoute(entry.record);
      const own = `${entry.record.kind}:${entry.record.id}`;
      return {
        ...item,
        // The title opens the entry's record; its number is not repeated.
        ...(link
          ? {
              link,
              refs: item.refs.filter((ref) => ref.key !== own),
            }
          : {}),
        dateOnly: dayOnly.has(entry.title.key),
        kind:
          entry.title.key === 'partner-file.delivery'
            ? 'shipment'
            : entry.record.kind === 'goods-receipt'
              ? 'article'
              : entry.record.kind,
        ...(status ? { status } : {}),
      };
    });
  });

  private status(
    entry: TimelineEntry,
  ): { label: string; tone: Tone } | undefined {
    const state = entry.title.params['state'];
    if (!state) return undefined;
    const t = this.t();
    if (entry.record.kind === 'mail')
      return {
        label: recordState(this.preferences.locale(), state),
        tone: state === 'failed' ? 'error' : 'neutral',
      };
    for (const kind of statusKinds[entry.title.key] ?? []) {
      const known = (
        statuses[kind] as Record<string, { label: Message; tone: Tone }>
      )[state];
      if (known) return { label: t(known.label), tone: known.tone };
    }
    return undefined;
  }

  protected retry() {
    this.attempt.update((value) => value + 1);
  }

  /** Reads the next page and adds its entries below. */
  protected older(file: File) {
    if (!file.nextBefore) return;
    const controller = this.controller;
    this.more.set('busy');
    void readPartnerFile(
      file.partner.id,
      file.nextBefore,
      this.call(controller),
    ).then((result) => {
      if (controller.signal.aborted || this.read() !== file) return;
      if (result.kind !== 'ok') {
        this.more.set('failed');
        return;
      }
      this.more.set('idle');
      this.read.set({
        ...file,
        entries: [...file.entries, ...result.value.entries],
        nextBefore: result.value.nextBefore,
      });
    });
  }
}
