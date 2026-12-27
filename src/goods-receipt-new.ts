import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { entryProblem, focusField } from './entry-problem';
import { FilterBar } from './filter-bar';
import { readFailures } from './goods-receipt';
import { goodsReceiptGrants, goodsReceiptRoute } from './goods-receipt-route';
import type { Message } from './messages';
import {
  orderPurchasingGrants as grants,
  readOrderPurchaseOrder,
  readReceipts,
  receiveGoods,
  type OrderPurchaseOrder,
  type ReceiptLine,
} from './order-purchasing-api';
import { PageSearch, type PageSearchContext } from './page-search';
import { Preferences } from './preferences';
import { PurchaseDue } from './purchase-due';
import { RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { NewRecordActions } from './record-new-actions';
import { refusalText, type Refusal } from './refusal';
import { RequiredFields } from './required-fields';
import {
  fullestShelf,
  readOrderShelves,
  shelfCode,
  shelfGrants,
  type Shelf,
} from './shelf-api';
import { typedDecimal } from './typed-number';
import { Feedback, PageHeading, type Crumb } from './ui';
import { Values } from './values';

type Row = ReceiptLine & {
  name: string;
  position: number;
  supplierNumber: string | null;
};
// From here on the central search finds the line in the order.
const searchFrom = 11;
const rowForm = (pieces: string) =>
  new FormGroup({
    pieces: new FormControl(pieces, { nonNullable: true }),
    shelf: new FormControl('', { nonNullable: true }),
    lot: new FormControl('', { nonNullable: true }),
  });

/** Books what arrived for one purchase order: the open quantity of each line
 * is proposed (in a long order only what is ticked), and the shelf where the article already lies. Inventory checks
 * it and splits it onto the waiting sales orders. */
@Component({
  imports: [
    ActionIcon,
    RecordLink,
    Feedback,
    FilterBar,
    HlmButton,
    HlmCardImports,
    HlmCheckbox,
    HlmInput,
    HlmNativeSelectImports,
    NewRecordActions,
    PageHeading,
    PurchaseDue,
    ReactiveFormsModule,
    RequiredFields,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('goodsReceiptBook')"
      [description]="
        t()(partial() ? 'goodsReceiptTickHelp' : 'goodsReceiptBookHelp')
      "
      [crumbs]="crumbs()"
    />
    @if (loadMessage(); as notice) {
      <nabs-feedback
        [tone]="notice === 'busy' ? 'neutral' : 'error'"
        [message]="t()(notice)"
      />
    }
    @if (order(); as saved) {
      @if (!rows().length) {
        <nabs-feedback [message]="t()('receiptNewNothing')" />
      } @else {
        <form
          class="new-record"
          [formGroup]="form"
          novalidate
          [attr.aria-busy]="busy()"
          (ngSubmit)="save()"
        >
          <div class="main-column">
            <section hlmCard aria-labelledby="receipt-new-lines">
              <div hlmCardHeader>
                <div class="card-head">
                  <h2 hlmCardTitle id="receipt-new-lines">
                    {{ t()('receiptNewArrived') }}
                  </h2>
                  <button
                    hlmBtn
                    variant="outline"
                    size="sm"
                    type="button"
                    [disabled]="busy()"
                    [title]="partial() ? '' : t()('goodsReceiptPartialHelp')"
                    (click)="setPartial(!partial())"
                  >
                    <nabs-action-icon [action]="partial() ? 'check' : 'edit'" />
                    {{
                      t()(
                        partial()
                          ? 'goodsReceiptEverything'
                          : 'goodsReceiptPartial'
                      )
                    }}
                  </button>
                </div>
              </div>
              <div hlmCardContent class="stack">
                @if (query()) {
                  <div class="card-head">
                    <nabs-filter-bar
                      [chipsOnly]="true"
                      [active]="[{ key: 'text', label: query() }]"
                      (removed)="query.set('')"
                      (cleared)="query.set('')"
                    />
                    <small>{{
                      t()('goodsReceiptFound')
                        .replace('{n}', shown().size.toString())
                        .replace('{total}', rows().length.toString())
                    }}</small>
                  </div>
                } @else if (searchable()) {
                  <small>{{ t()('goodsReceiptSearchHint') }}</small>
                }
                <div class="lines" formArrayName="lines">
                  <div class="line-head" aria-hidden="true">
                    <span>{{ t()('goodsReceiptArticle') }}</span>
                    <span>{{ t()('goodsReceiptOpen') }}</span>
                    <span>{{ t()('goodsReceiptThisReceipt') }}</span>
                    @if (shelves().length) {
                      <span>{{ t()('shelfInto') }}</span>
                    }
                  </div>
                  @for (row of rows(); track row.lineId; let i = $index) {
                    @let id = 'receipt-new-' + i;
                    @if (shown().has(row)) {
                      <fieldset class="line" [formGroupName]="i">
                        <legend class="sr-only">{{ row.name }}</legend>
                        <div class="article flex min-w-0 items-start gap-3">
                          @if (partial()) {
                            <hlm-checkbox
                              class="mt-0.5"
                              [checked]="ticked(i)"
                              [disabled]="busy()"
                              [aria-label]="
                                t()('goodsReceiptTick').replace(
                                  '{line}',
                                  row.name
                                )
                              "
                              (checkedChange)="tick(i, $event)"
                            />
                          }
                          <div class="min-w-0">
                            <bdi class="block font-medium wrap-anywhere">{{
                              row.name
                            }}</bdi>
                            <bdi class="font-mono text-xs text-muted-foreground"
                              ><nabs-record-link
                                kind="article"
                                [ref]="row.sku"
                                >{{ row.sku }}</nabs-record-link
                              ></bdi
                            >
                          </div>
                        </div>
                        <div class="tabular-nums">
                          <span class="short text-muted-foreground"
                            >{{ t()('goodsReceiptOpen') }}:
                          </span>
                          {{ format().quantity(row.open, 'EA') }}
                        </div>
                        <div class="field">
                          <span class="short" aria-hidden="true">{{
                            t()('goodsReceiptThisReceipt')
                          }}</span>
                          <label class="sr-only" [for]="id + '-pieces'">{{
                            t()('goodsReceiptBookQuantity').replace(
                              '{line}',
                              row.name
                            )
                          }}</label>
                          <input
                            hlmInput
                            [id]="id + '-pieces'"
                            formControlName="pieces"
                            inputmode="numeric"
                            autocomplete="off"
                          />
                        </div>
                        @if (shelves().length) {
                          <div class="field shelf">
                            <span class="short" aria-hidden="true">{{
                              t()('shelfInto')
                            }}</span>
                            <label class="sr-only" [for]="id + '-shelf'">{{
                              t()('shelfLineInto').replace('{line}', row.name)
                            }}</label>
                            <hlm-native-select
                              class="block w-full min-w-0"
                              [selectId]="id + '-shelf'"
                              formControlName="shelf"
                            >
                              <option hlmNativeSelectOption value="">
                                {{ t()('shelfUnnamed') }}
                              </option>
                              @for (shelf of shelves(); track shelf.id) {
                                <option
                                  hlmNativeSelectOption
                                  [value]="shelf.id"
                                >
                                  {{ shelfCode(shelf) }} · {{ shelf.name }}
                                </option>
                              }
                            </hlm-native-select>
                          </div>
                        }
                        @if (row.lotTracked) {
                          <div class="lot flex items-center gap-2">
                            <label
                              class="text-sm text-muted-foreground"
                              [for]="id + '-lot'"
                              >{{ t()('goodsReceiptLot') }}</label
                            >
                            <input
                              hlmInput
                              class="max-w-60"
                              [id]="id + '-lot'"
                              [attr.aria-label]="
                                t()('goodsReceiptLot') + ': ' + row.name
                              "
                              formControlName="lot"
                              maxlength="64"
                              autocomplete="off"
                            />
                          </div>
                        }
                      </fieldset>
                    }
                  }
                </div>
                @if (shelves().length) {
                  <small>{{ t()('receiptNewShelfHint') }}</small>
                } @else if (place(); as only) {
                  <small
                    >{{ t()('stockRunBin') }}: {{ only.name }} ·
                    {{ only.code }}</small
                  >
                }
              </div>
            </section>
          </div>
          <div class="side-column">
            <section hlmCard aria-labelledby="receipt-new-order">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="receipt-new-order">
                  {{ t()('receiptNewAbout') }}
                </h2>
              </div>
              <div hlmCardContent>
                <dl
                  class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
                >
                  <dt>{{ t()('goodsReceiptOrder') }}</dt>
                  <dd>
                    <bdi>{{ saved.number }}</bdi>
                  </dd>
                  <dt>{{ t()('goodsReceiptSupplier') }}</dt>
                  <dd>
                    <nabs-record-link kind="partner" [ref]="saved.supplier.id"
                      ><bdi>{{ saved.supplier.name }}</bdi></nabs-record-link
                    >
                  </dd>
                  <dt>{{ t()('goodsReceiptExpected') }}</dt>
                  <dd><nabs-purchase-due [order]="saved" /></dd>
                </dl>
              </div>
            </section>
          </div>
          <nabs-new-actions
            class="action-bar"
            icon="receive"
            [label]="bookLabel()"
            [busy]="busy()"
            [message]="notice()"
            [cancelRoute]="receiptRoute()"
            [cancelQuery]="scopeQuery()"
          />
        </form>
      }
    }
  `,
  styleUrl: './record-new.css',
  styles: `
    .lines {
      --line-columns: minmax(0, 1.4fr) 5rem 6rem minmax(0, 1fr);
    }
    /* On a phone: the article, then what is open beside what arrived. */
    @container (max-width: 35.99rem) {
      .line {
        grid-template-columns: minmax(0, 1fr) 8rem;
        align-items: end;
        gap: var(--space-2) var(--space-3);
      }
      .article,
      .shelf {
        grid-column: 1 / -1;
      }
    }
    .lot {
      grid-column: 1 / -1;
    }
    .short {
      font-size: 0.8125rem;
    }
    @container (min-width: 36rem) {
      .short {
        display: none;
      }
    }
  `,
})
export class GoodsReceiptNew {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly preferences = inject(Preferences);
  readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, {
    requireSync: true,
  });
  private readonly reference = computed(() => this.params().get('id') ?? '');
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly receiptRoute = computed(() => [
    goodsReceiptRoute,
    this.order()?.number ?? this.reference(),
  ]);
  protected readonly crumbs = computed<readonly Crumb[]>(() => {
    const queryParams = this.scopeQuery();
    const text = this.order()?.number;
    return [
      { label: 'goodsReceipts', route: goodsReceiptRoute, queryParams },
      ...(text ? [{ text, route: this.receiptRoute(), queryParams }] : []),
    ];
  });
  protected readonly order = signal<OrderPurchaseOrder | null>(null);
  protected readonly rows = signal<Row[]>([]);
  protected readonly shelfCode = shelfCode;
  protected readonly shelves = signal<Shelf[]>([]);
  /** The only shelf: everything goes there. */
  protected readonly place = signal<Shelf | null>(null);
  protected readonly loadMessage = signal<Message | null>(null);
  readonly busy = signal(false);
  private readonly message = signal<Message | null>(null);
  private readonly refusal = signal<Refusal | null>(null);
  /** Which line is wrong and what it may be. */
  private readonly problem = signal<string | null>(null);
  protected readonly notice = computed(() => {
    const problem = this.problem();
    if (problem) return problem;
    const message = this.message();
    return message
      ? (refusalText(this.t(), this.refusal()) ?? this.t()(message))
      : '';
  });
  protected readonly lines = new FormArray<ReturnType<typeof rowForm>>([]);
  protected readonly form = new FormGroup({ lines: this.lines });
  private readonly typed = toSignal(this.form.valueChanges);
  /** Only what arrived is ticked or entered, as a long order starts; else all
   * that is open is proposed. */
  protected readonly partial = signal(false);
  protected readonly query = signal('');
  protected readonly searchable = computed(
    () => this.rows().length >= searchFrom,
  );
  protected readonly shown = computed(() => {
    const text = this.query().toLowerCase();
    return new Set(
      this.rows().filter((row) =>
        [row.sku, row.name, row.supplierNumber].some((value) =>
          value?.toLowerCase().includes(text),
        ),
      ),
    );
  });
  // The central search narrows a long order to the lines wanted.
  private readonly pageSearchContext: PageSearchContext = {
    label: 'goodsReceiptBook',
    placeholder: 'goodsReceiptSearch',
    url: 'memory',
    available: this.searchable,
    query: this.query.asReadonly(),
    search: (text) => this.query.set(text.trim()),
    clear: () => this.query.set(''),
  };
  /** Says what the button books. */
  protected readonly bookLabel = computed(() => {
    this.typed();
    const t = this.t();
    const chosen = this.chosen();
    if (!chosen.length) return t('goodsReceiptBookSave');
    const total = this.rows().length;
    const pieces = chosen.some(({ valid }) => !valid)
      ? null
      : chosen.reduce((sum, line) => sum + Number(line.pieces), 0);
    return t(
      pieces === null
        ? 'goodsReceiptBookLinesOf'
        : total === 1
          ? 'goodsReceiptBookPieces'
          : 'goodsReceiptBookPiecesOf',
    )
      .replace('{pieces}', this.format().quantity(String(pieces), 'EA'))
      .replace('{n}', String(chosen.length))
      .replace('{total}', String(total));
  });
  private lifetime = new AbortController();
  // Reused only to repeat the same receipt after a lost answer.
  private retry: { key: string; id: string } | null = null;

  constructor() {
    inject(PageSearch).register(this.pageSearchContext);
    // What was wrong is being corrected; booking checks it again.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.busy()) return;
      this.message.set(null);
      this.problem.set(null);
    });
    effect((onCleanup) => {
      const reference = this.reference();
      this.api.scopedContext();
      const held = this.api.grant()?.permissions ?? [];
      const controller = new AbortController();
      this.lifetime = controller;
      onCleanup(() => controller.abort());
      untracked(() => {
        this.order.set(null);
        this.rows.set([]);
        this.shelves.set([]);
        this.place.set(null);
        this.lines.clear();
        this.busy.set(false);
        this.message.set(null);
        this.problem.set(null);
        this.partial.set(false);
        this.query.set('');
        if (
          ![...goodsReceiptGrants, grants.receive].every((name) =>
            held.includes(name),
          )
        ) {
          this.loadMessage.set('goodsReceiptDenied');
          return;
        }
        this.loadMessage.set('busy');
        void this.load(reference, controller.signal);
      });
    });
  }

  dirty() {
    return this.form.dirty;
  }

  private async load(reference: string, signal: AbortSignal) {
    const headers = this.api.requestHeaders();
    const order = await readOrderPurchaseOrder(reference, headers, signal);
    if (signal.aborted) return;
    if (order.kind !== 'ok') {
      this.loadMessage.set(readFailures[order.kind]);
      return;
    }
    const receipts = await readReceipts(order.value.id, headers, signal);
    if (signal.aborted) return;
    if (receipts.kind !== 'ok') {
      this.loadMessage.set(
        receipts.kind === 'missing'
          ? 'goodsReceiptNotInInventory'
          : readFailures[receipts.kind],
      );
      return;
    }
    const ordered = new Map(
      order.value.lines.map((line) => [line.lineId, line]),
    );
    const open =
      order.value.state === 'issued' || order.value.state === 'partly_received'
        ? receipts.value.lines.filter((line) => line.open !== '0')
        : [];
    this.partial.set(open.length >= searchFrom);
    for (const line of open)
      this.lines.push(rowForm(this.partial() ? '' : line.open));
    this.rows.set(
      open.map((line) => ({
        ...line,
        name: ordered.get(line.lineId)?.name ?? line.sku,
        position:
          order.value.lines.findIndex(({ lineId }) => lineId === line.lineId) +
          1,
        supplierNumber: ordered.get(line.lineId)?.supplierArticleNumber ?? null,
      })),
    );
    this.loadMessage.set(null);
    this.order.set(order.value);
    if (this.api.grant()?.permissions.includes(shelfGrants.shelves))
      await this.loadShelves(headers, signal);
  }

  // Propose the shelf where most of the article already lies.
  private async loadShelves(
    headers: Record<string, string>,
    signal: AbortSignal,
  ) {
    const read = await readOrderShelves({ headers, signal });
    if (signal.aborted || read.kind !== 'ok') return;
    const shelves = read.value.flatMap((warehouse) => warehouse.shelves);
    // One shelf is no choice: everything goes there.
    if (shelves.length > 1) this.shelves.set(shelves);
    else this.place.set(shelves[0] ?? null);
    const only = this.place()?.id ?? '';
    this.rows().forEach((row, index) => {
      const shelf = fullestShelf(read.value, row.sku, row.revision) ?? only;
      this.lines.at(index).controls.shelf.setValue(shelf);
    });
  }

  /** Empties every quantity, or proposes all that is open again. */
  protected setPartial(partial: boolean) {
    this.partial.set(partial);
    this.rows().forEach((row, index) =>
      this.lines.at(index).controls.pieces.setValue(partial ? '' : row.open),
    );
    this.form.markAsDirty();
  }

  protected ticked(index: number) {
    this.typed();
    return !!this.lines.at(index).controls.pieces.value.trim();
  }

  /** The line arrived with all that is open, or not at all. */
  protected tick(index: number, arrived: boolean) {
    const row = this.rows()[index];
    const { pieces } = this.lines.at(index).controls;
    pieces.setValue(arrived && row ? row.open : '');
    pieces.markAsDirty();
  }

  /** The lines with a quantity, as they would be booked. */
  private chosen() {
    const german = this.preferences.german();
    const rows = this.rows();
    return this.lines
      .getRawValue()
      .flatMap(({ pieces: typed, shelf, lot }, index) => {
        const row = rows[index];
        const pieces = typedDecimal(typed, german, 0) ?? '';
        if (!row || !typed.trim() || pieces === '0') return [];
        const valid = pieces !== '' && +pieces <= +row.open;
        return [
          {
            row,
            index,
            typed,
            pieces,
            shelf: shelf || null,
            lot: lot.trim() || null,
            valid,
          },
        ];
      });
  }

  protected async save() {
    const order = this.order();
    if (this.busy() || !order) return;
    const chosen = this.chosen();
    this.refusal.set(null);
    this.problem.set(null);
    const wrong = chosen.find(({ valid }) => !valid);
    if (wrong) {
      const { row, index, typed } = wrong;
      const t = this.t();
      // The line may be hidden by the search.
      if (!this.shown().has(row)) this.query.set('');
      this.problem.set(
        entryProblem(
          t,
          this.preferences.german(),
          this.format(),
          `${t('entryLine').replace('{line}', String(row.position))} · ${row.name} (${row.sku})`,
          row.open === '1'
            ? t('entryPiece')
            : t('entryPieces').replace(
                '{max}',
                this.format().quantity(row.open),
              ),
          typed,
        ),
      );
      focusField(`receipt-new-${index}-pieces`);
      return;
    }
    if (!chosen.length) {
      this.message.set('orderPurchasingReceiveInvalid');
      return;
    }
    const lines = chosen.map(({ row, pieces, shelf, lot }) => ({
      lineId: row.lineId,
      pieces,
      shelf,
      lot,
    }));
    const key = JSON.stringify([order.id, lines]);
    if (this.retry?.key !== key) this.retry = { key, id: crypto.randomUUID() };
    const { signal } = this.lifetime;
    this.busy.set(true);
    this.message.set('busy');
    const result = await receiveGoods(
      order.id,
      this.retry.id,
      lines,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.message.set('orderPurchasingReceiveUnknown');
      return;
    }
    this.retry = null;
    if (result.kind === 'ok') {
      this.message.set(null);
      this.form.markAsPristine();
      // Show the receipt just booked.
      void this.router.navigate([...this.receiptRoute(), result.value.id], {
        queryParams: this.scopeQuery(),
        replaceUrl: true,
      });
      return;
    }
    this.refusal.set(result.refusal ?? null);
    this.message.set(
      result.kind === 'denied'
        ? 'goodsReceiptDenied'
        : result.kind === 'conflict'
          ? 'orderPurchasingStale'
          : 'orderPurchasingReceiveTooMuch',
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.busy()) event.preventDefault();
  }
}
