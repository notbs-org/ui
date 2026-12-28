import {
  CdkDrag,
  CdkDragPlaceholder,
  CdkDropList,
  CdkDropListGroup,
  type CdkDragDrop,
} from '@angular/cdk/drag-drop';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  HostListener,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideGripVertical } from '@lucide/angular';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInput } from '@spartan-ng/helm/input';
import { ActionIcon } from './action-icon';
import { ArticleApi, salesOrderRead } from './article-api';
import { AssemblySetting } from './assembly-setting';
import { DocumentDropZone } from './document-drop-zone';
import { formatForFile } from './document-types';
import { UploadTask } from './document-upload-task';
import { documentGrants } from './documents-api';
import { DocumentsContext } from './documents-context';
import { FilterBar } from './filter-bar';
import { readFailures } from './goods-receipt';
import {
  GoodsReceiptPlace,
  type Place,
  type Placed,
} from './goods-receipt-place';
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
import { exact } from './part-quantity';
import { Preferences } from './preferences';
import { PurchaseDue } from './purchase-due';
import { RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { NewRecordActions } from './record-new-actions';
import { refusalText, type Refusal } from './refusal';
import { readSalesOrder } from './sales-api';
import {
  fullestShelf,
  readOrderShelves,
  shelfCode,
  shelfGrants,
  type Shelf,
} from './shelf-api';
import { Feedback, PageHeading, type Crumb } from './ui';
import { Values } from './values';

type Row = ReceiptLine & {
  name: string;
  supplierNumber: string | null;
  lot: FormControl<string>;
  /** The shelf where most of the article lies, '' without one. */
  proposed: string;
};
type OpenRow = Row & { left: number };
/** What of a line is put onto one place. */
interface Part {
  key: string;
  lineId: string;
  name: string;
  quantity: number;
  unit: string;
  place: string;
  lot: string;
}
// From here on the central search finds the line in the order.
const searchFrom = 11;

/** What arrived is put onto its shelf: dragged there, or tapped and then asked
 * where. One click books everything as proposed: all open pieces, each article
 * onto the shelf where it already lies. Inventory checks it and splits it onto
 * the waiting sales orders. */
@Component({
  imports: [
    ActionIcon,
    CdkDrag,
    CdkDragPlaceholder,
    CdkDropList,
    CdkDropListGroup,
    DocumentDropZone,
    Feedback,
    FilterBar,
    GoodsReceiptPlace,
    HlmButton,
    HlmCardImports,
    HlmInput,
    LucideGripVertical,
    NewRecordActions,
    PageHeading,
    PurchaseDue,
    ReactiveFormsModule,
    RecordLink,
  ],
  templateUrl: './goods-receipt-new.html',
  styleUrls: ['./record-new.css', './goods-receipt-new.css'],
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
  /** The sales order it was bought for, with its number once read. */
  protected readonly salesOrder = signal<{
    id: string;
    number: string | null;
  } | null>(null);
  protected readonly rows = signal<Row[]>([]);
  private readonly shelves = signal<Shelf[]>([]);
  private readonly assembly = inject(AssemblySetting);
  /** The shelves and, for what is needed at once, none. */
  protected readonly places = computed((): Place[] => {
    const shelves = this.shelves().map((shelf) => ({
      id: shelf.id,
      code: shelfCode(shelf),
      name: shelf.name,
    }));
    // One shelf is no choice: everything goes there.
    if (shelves.length === 1) return shelves;
    const none = !shelves.length
      ? 'goodsReceiptNoShelves'
      : this.assembly.active()
        ? 'goodsReceiptDirect'
        : 'shelfUnnamed';
    return [...shelves, { id: '', code: '', name: this.t()(none) }];
  });
  protected readonly parts = signal<readonly Part[]>([]);
  protected readonly partsOn = computed(() => {
    const parts = this.parts();
    return new Map(
      this.places().map(({ id }) => [
        id,
        parts.filter(({ place }) => place === id),
      ]),
    );
  });
  /** What is still to be unpacked. */
  protected readonly open = computed((): OpenRow[] => {
    const parts = this.parts();
    return this.rows().flatMap((row) => {
      const put = parts
        .filter(({ lineId }) => lineId === row.lineId)
        .reduce((sum, { quantity }) => sum + quantity, 0);
      const left = exact(Number(row.open) - put);
      return left > 0 ? [{ ...row, left }] : [];
    });
  });
  /** The article in hand: its shelf is outlined. */
  protected readonly near = signal<Row | null>(null);
  /** Articles and shelves beside each other, wide enough to drag. */
  protected readonly wide = signal(true);
  protected readonly dragDelay = { touch: 200, mouse: 0 };
  protected readonly never = () => false;
  private readonly dialog = viewChild(GoodsReceiptPlace);
  private asked: Row | null = null;
  protected readonly notes = signal<readonly File[]>([]);
  private readonly documents = inject(DocumentsContext);
  protected readonly canFile = computed(
    () =>
      this.documents.can(documentGrants.upload, documentGrants.link) &&
      this.documents.canAttach('order-purchase-order'),
  );
  protected readonly loadMessage = signal<Message | null>(null);
  readonly busy = signal(false);
  private readonly message = signal<Message | null>(null);
  private readonly refusal = signal<Refusal | null>(null);
  protected readonly notice = computed(() => {
    const message = this.message();
    return message
      ? (refusalText(this.t(), this.refusal()) ?? this.t()(message))
      : '';
  });
  protected readonly query = signal('');
  protected readonly searchable = computed(
    () => this.rows().length >= searchFrom,
  );
  protected readonly shown = computed(() => {
    const text = this.query().toLowerCase();
    return this.open().filter((row) =>
      [row.sku, row.name, row.supplierNumber].some((value) =>
        value?.toLowerCase().includes(text),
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
  /** Says what the button books: everything until something was put away. */
  protected readonly bookLabel = computed(() => {
    const parts = this.parts();
    const total = this.rows().length;
    const lines = new Set(parts.map(({ lineId }) => lineId)).size;
    const booked = parts.length
      ? parts
      : this.rows().map(({ open, unit }) => ({ quantity: +open, unit }));
    const [{ unit } = { unit: 'EA' }] = booked;
    // Metres and pieces have no sum: then the lines are counted.
    const summed = booked.every((part) => part.unit === unit);
    const sum = exact(booked.reduce((all, part) => all + part.quantity, 0));
    const t = this.t();
    return t(
      !parts.length
        ? 'goodsReceiptBookAll'
        : lines === total && !this.open().length
          ? 'goodsReceiptBookPieces'
          : summed
            ? 'goodsReceiptBookPiecesOf'
            : 'goodsReceiptBookLinesOf',
    )
      .replace(
        '{pieces}',
        summed
          ? this.format().quantity(String(sum), unit)
          : t('goodsReceiptBookLines').replace('{lines}', String(total)),
      )
      .replace('{n}', String(lines))
      .replace('{total}', String(total));
  });
  private lifetime = new AbortController();
  // Reused only to repeat the same receipt after a lost answer.
  private retry: { key: string; id: string } | null = null;

  constructor() {
    inject(PageSearch).register(this.pageSearchContext);
    const media = matchMedia('(min-width: 1024px)');
    const fit = () => this.wide.set(media.matches);
    fit();
    media.addEventListener('change', fit);
    inject(DestroyRef).onDestroy(() =>
      media.removeEventListener('change', fit),
    );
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
        this.salesOrder.set(null);
        this.parts.set([]);
        this.notes.set([]);
        this.near.set(null);
        this.busy.set(false);
        this.message.set(null);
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
    return this.parts().length > 0 || this.notes().length > 0;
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
    this.rows.set(
      open.map((line) => ({
        ...line,
        name: ordered.get(line.lineId)?.name ?? line.sku,
        supplierNumber: ordered.get(line.lineId)?.supplierArticleNumber ?? null,
        lot: new FormControl('', { nonNullable: true }),
        proposed: '',
      })),
    );
    this.loadMessage.set(null);
    this.order.set(order.value);
    const permissions = this.api.grant()?.permissions ?? [];
    await Promise.all([
      this.loadPurpose(order.value, permissions, headers, signal),
      permissions.includes(shelfGrants.shelves) &&
        this.loadShelves(headers, signal),
    ]);
  }

  private async loadPurpose(
    order: OrderPurchaseOrder,
    permissions: readonly string[],
    headers: Record<string, string>,
    signal: AbortSignal,
  ) {
    const id = order.salesOrderId ?? order.forSalesOrderId;
    if (!id) return;
    this.salesOrder.set({ id, number: null });
    if (!permissions.includes(salesOrderRead)) return;
    const read = await readSalesOrder(id, headers, signal);
    if (!signal.aborted && read.kind === 'found')
      this.salesOrder.set({ id, number: read.order.orderNumber ?? null });
  }

  // Propose the shelf where most of the article already lies.
  private async loadShelves(
    headers: Record<string, string>,
    signal: AbortSignal,
  ) {
    const read = await readOrderShelves({ headers, signal });
    if (signal.aborted || read.kind !== 'ok') return;
    const shelves = read.value.flatMap((warehouse) => warehouse.shelves);
    const only = shelves.length === 1 ? shelves[0].id : '';
    const rows = this.rows().map((row) => ({
      ...row,
      proposed: fullestShelf(read.value, row.sku, row.revision) ?? only,
    }));
    const wanted = new Set(rows.map(({ proposed }) => proposed));
    // The shelves these articles lie on come first.
    this.shelves.set([
      ...shelves.filter(({ id }) => wanted.has(id)),
      ...shelves.filter(({ id }) => !wanted.has(id)),
    ]);
    this.rows.set(rows);
  }

  protected codeOf(id: string) {
    return this.places().find((place) => place.id === id)?.code ?? '';
  }

  /** How many arrived? Without a place also: onto which shelf? */
  protected ask(row: OpenRow, place?: string) {
    this.asked = row;
    this.dialog()?.open(
      {
        name: row.name,
        sku: row.sku,
        left: row.left,
        unit: row.unit,
        place: place ?? row.proposed,
        choose: place === undefined,
        lot: row.lotTracked ? row.lot : null,
      },
      this.places(),
    );
  }

  protected put({ place, quantity }: Placed) {
    if (this.asked) this.add(this.asked, place, quantity);
    this.asked = null;
  }

  private add(row: Row, place: string, quantity: number) {
    const lot = row.lot.value.trim();
    // The next pieces may be of another lot.
    row.lot.setValue('');
    this.lay({
      key: JSON.stringify([row.lineId, place, lot]),
      lineId: row.lineId,
      name: row.name,
      quantity,
      unit: row.unit,
      place,
      lot,
    });
  }

  /** The same line, place and lot is one part. */
  private lay(part: Part) {
    this.message.set(null);
    this.parts.update((parts) => {
      const lying = parts.find(({ key }) => key === part.key);
      return [
        ...parts.filter((other) => other !== lying),
        { ...part, quantity: exact(part.quantity + (lying?.quantity ?? 0)) },
      ];
    });
  }

  protected takeBack(part: Part) {
    this.parts.update((parts) => parts.filter((other) => other !== part));
    this.rows()
      .find(({ lineId }) => lineId === part.lineId)
      ?.lot.setValue(part.lot);
  }

  protected dropped(event: CdkDragDrop<string, unknown, OpenRow | Part>) {
    if (!event.isPointerOverContainer) return;
    const place = event.container.data;
    const item = event.item.data;
    if ('left' in item) return this.ask(item, place);
    if (item.place === place) return;
    this.parts.update((parts) => parts.filter((other) => other !== item));
    this.lay({
      ...item,
      place,
      key: JSON.stringify([item.lineId, place, item.lot]),
    });
  }

  /** The rest arrived too and goes where it is proposed. */
  protected placeRest() {
    for (const row of this.open()) this.add(row, row.proposed, row.left);
  }

  /** The supplier's delivery note waits for the booking: leaving files nothing. */
  protected addNotes(files: readonly File[]) {
    if (this.canFile() && !this.busy())
      this.notes.update((notes) => [...notes, ...files]);
  }

  protected dropNote(note: File) {
    this.notes.update((notes) => notes.filter((kept) => kept !== note));
  }

  /** Files the delivery notes at the purchase order; names those that failed. */
  private async fileNotes(order: OrderPurchaseOrder) {
    const { signal } = this.lifetime;
    const filed = this.notes().map(async (file) => {
      const task = new UploadTask(
        {
          headers: () => this.api.requestHeaders(),
          current: () => !signal.aborted,
          signal,
        },
        file,
        formatForFile(file.name)?.mediaType ?? '',
      );
      await task.start({
        document: {
          title: this.t()('goodsReceiptNoteTitle').replace(
            '{number}',
            order.number ?? '',
          ),
          references: [{ kind: 'order-purchase-order', id: order.id }],
        },
      });
      return task.state().kind === 'done' ? [] : [file.name];
    });
    return (await Promise.all(filed)).flat();
  }

  protected async save() {
    const order = this.order();
    if (this.busy() || !order) return;
    this.refusal.set(null);
    // Nothing was put away by hand: everything arrived, as proposed.
    if (!this.parts().length) this.placeRest();
    const lines = this.parts().map(
      ({ lineId, quantity, unit, place, lot }) => ({
        lineId,
        quantity: String(quantity),
        unit,
        shelf: place || null,
        lot: lot || null,
      }),
    );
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
    if (result.kind === 'ok') {
      this.retry = null;
      const missing = await this.fileNotes(order);
      if (signal.aborted) return;
      for (const name of missing)
        toast.error(this.t()('goodsReceiptNoteFailed').replace('{name}', name));
      this.notes.set([]);
      this.busy.set(false);
      this.message.set(null);
      this.parts.set([]);
      // Show the receipt just booked.
      void this.router.navigate([...this.receiptRoute(), result.value.id], {
        queryParams: this.scopeQuery(),
        replaceUrl: true,
      });
      return;
    }
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.message.set('orderPurchasingReceiveUnknown');
      return;
    }
    this.retry = null;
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
