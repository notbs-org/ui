import { HlmLabel } from '@spartan-ng/helm/label';
import { RecordIcon } from './record-icon';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  linkedSignal,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { FormArray, FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import { deliveredUnitRead, deliveredUnitsRoute } from './delivered-unit-api';
import { RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { focusField } from './entry-problem';
import type { Message } from './messages';
import { refusalText, type Refusal } from './refusal';
import {
  orderShippingGrants as grants,
  isSerialNumber,
  readDeliveryNote,
  readOrderShipments,
  shipOrder,
  type Fulfillment,
  type OrderShipments,
  type Shipment,
  type ShipmentLine,
  type ShippableLine,
  type ShippingRead,
  type ShippingWrite,
} from './order-shipping-api';
import { PrintLabel } from './print-label';
import { openPdfBlob } from './owner-pdf';
import { NgTemplateOutlet } from '@angular/common';
import type { MailRecord, MailReference } from './mail-api';
import { RecordMail, type DeliveryNoteMail } from './record-mail';
import { Preferences } from './preferences';
import {
  fullestShelf,
  readOrderShelves,
  shelfCode,
  shelfGrants,
  shelvesHolding,
  type ShelfPieces,
} from './shelf-api';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { statuses, Values } from './values';
import { Feedback, StatusLabel } from './ui';

export type ShippingOrder = {
  id: string;
  status: 'draft' | 'confirmed' | 'cancelled';
  lines: {
    id?: string;
    name: string | null;
    sku: string;
    product_revision: string | null;
  }[];
  fulfillment: Fulfillment | null;
  // For mailing a delivery note to the customer.
  orderNumber?: string | null;
  customer?: { id?: string };
};

const readFailures = {
  denied: 'orderShippingReadDenied',
  missing: 'orderShippingReadMissing',
  unavailable: 'orderShippingReadUnavailable',
} as const satisfies Record<Exclude<ShippingRead['kind'], 'ok'>, Message>;
const writeFailures = {
  denied: 'orderShippingWriteDenied',
  missing: 'orderShippingReadMissing',
  conflict: 'orderShippingConflict',
  invalid: 'orderShippingInvalid',
  unknown: 'orderShippingUnknown',
  serialTaken: 'orderShippingSerialTaken',
  serialRefused: 'orderShippingSerialRefused',
} as const satisfies Record<Exclude<ShippingWrite['kind'], 'ok'>, Message>;
/** Inventory takes at most 200 serial numbers in one shipment. */
const maxSerials = 200;

// Shipped and open quantities as Sales reports them, the delivery note per
// shipment, and an explicit shipment from Inventory's reserved stock. The page
// ships only on the actor's confirmation and never computes a figure itself.
@Component({
  selector: 'nabs-order-shipping',
  imports: [
    RecordIcon,
    ArticleVersionBadge,
    RecordLink,
    HlmLabel,
    ActionIcon,
    HlmInputImports,
    HlmButtonImports,
    HlmNativeSelectImports,
    Feedback,
    ReactiveFormsModule,
    StatusLabel,
    RecordCell,
    RecordList,
    RouterLink,
    NgTemplateOutlet,
    PrintLabel,
    RecordMail,
  ],
  template: `
    <ng-template #split let-versions>
      @for (part of versions; track part.label) {
        <span class="whitespace-nowrap"
          ><nabs-article-version [label]="part.label" /> ×
          {{ format().quantity(part.pieces, 'EA') }}</span
        >{{ $last ? '' : ' · ' }}
      }
    </ng-template>
    <ng-template #openNoteButton let-shipment>
      <button
        hlmBtn
        variant="outline"
        type="button"
        [disabled]="noteBusy() === shipment.id"
        (click)="openNote(shipment)"
      >
        <nabs-action-icon action="file" />
        {{ t()('orderShippingOpenNote').replace('{note}', shipment.note) }}
      </button>
      <nabs-print-label [path]="labelPath(shipment.id)" [of]="shipment.note" />
    </ng-template>
    <section
      class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
      aria-labelledby="order-shipping"
    >
      <h2 class="mt-0 mb-3 text-base font-semibold" id="order-shipping">
        {{ t()('orderShipping') }}
        @if (awaitingSales()) {
          <nabs-status-label>{{ t()('supplySettling') }}</nabs-status-label>
        } @else if (order().fulfillment; as fulfillment) {
          <nabs-status-label
            [tone]="tone(fulfillment.status)"
            [icon]="shippingStatus[fulfillment.status].icon"
            >{{ t()(statusLabel(fulfillment.status)) }}</nabs-status-label
          >
        }
      </h2>
      @if (order().fulfillment; as fulfillment) {
        <nabs-record-list
          [caption]="t()('orderShipping')"
          [hideCaption]="true"
          [columns]="lineColumns()"
          [rows]="fulfillment.lines"
          [key]="lineKey"
        />
        <h3>{{ t()('orderShippingShipments') }}</h3>
        @if (fulfillment.shipments.length) {
          <ul class="shipments">
            @for (shipment of fulfillment.shipments; track shipment.id) {
              <li>
                <strong>{{
                  t()('orderShippingNote').replace('{note}', shipment.note)
                }}</strong>
                ·
                {{
                  t()('orderShippingShippedAt').replace(
                    '{date}',
                    format().instant(shipment.shippedAt)
                  )
                }}
                <ul>
                  @for (line of shipment.lines; track line.lineId) {
                    <li>
                      {{ lineName(line.lineId) }}:
                      {{ format().quantity(line.quantity, 'EA') }}
                      @let versions = shippedVersions(shipment, line);
                      @if (versions.length) {
                        <div class="text-sm">
                          {{ t()('orderShippingVersions') }}:
                          <ng-container
                            [ngTemplateOutlet]="split"
                            [ngTemplateOutletContext]="{ $implicit: versions }"
                          />
                        </div>
                      }
                      @if (line.serialNumbers.length) {
                        @if (unitQuery(); as query) {
                          <small class="block text-muted-foreground"
                            >{{
                              t()('orderShippingSerialList').replace(
                                '{serials}',
                                ''
                              )
                            }}
                            @for (
                              serial of line.serialNumbers;
                              track serial;
                              let last = $last
                            ) {
                              <a
                                [routerLink]="[deliveredUnits, serial]"
                                [queryParams]="query"
                                ><nabs-record-icon
                                  class="me-1.5 align-[-0.15em]"
                                  kind="delivered-unit"
                                />{{ serial }}</a
                              >{{ last ? '' : ', ' }}
                            }
                          </small>
                        } @else {
                          <small class="block text-muted-foreground">{{
                            t()('orderShippingSerialList').replace(
                              '{serials}',
                              line.serialNumbers.join(', ')
                            )
                          }}</small>
                        }
                      }
                    </li>
                  }
                </ul>
                @let mail = noteMail().get(shipment.id);
                @if (mail) {
                  <!-- The delivery note goes to the customer's contact. -->
                  <nabs-record-mail
                    [record]="mail.record"
                    [number]="shipment.note"
                    [partnerId]="mail.customer"
                    [label]="
                      t()('mailSendDeliveryNote').replace(
                        '{number}',
                        shipment.note
                      )
                    "
                    letter="delivery-note"
                    purpose="sales"
                    [references]="mail.references"
                    [deliveryNote]="mail.note"
                    audience="customer"
                  >
                    <ng-container
                      [ngTemplateOutlet]="openNoteButton"
                      [ngTemplateOutletContext]="{ $implicit: shipment }"
                    />
                  </nabs-record-mail>
                } @else {
                  <ng-container
                    [ngTemplateOutlet]="openNoteButton"
                    [ngTemplateOutletContext]="{ $implicit: shipment }"
                  />
                }
              </li>
            }
          </ul>
          @if (historyMessage(); as message) {
            <nabs-feedback
              [tone]="message === 'busy' ? 'neutral' : 'error'"
              [message]="t()(message)"
            />
            @if (
              message !== 'busy' && message !== 'orderShippingHistoryDenied'
            ) {
              <button
                hlmBtn
                variant="outline"
                type="button"
                (click)="retryHistory.emit()"
              >
                <nabs-action-icon action="retry" />
                {{ t()('orderShippingRetry') }}
              </button>
            }
          }
        } @else {
          <p>{{ t()('orderShippingNoShipments') }}</p>
        }
      } @else {
        <p>{{ t()('orderShippingNoFulfillment') }}</p>
      }
      <nabs-feedback
        [tone]="noteMessage() === 'busy' ? 'neutral' : 'error'"
        [message]="noteMessage() ? t()(noteMessage()!) : ''"
      />

      @if (canShip()) {
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <button
            hlmBtn
            variant="outline"
            type="button"
            [attr.aria-expanded]="panelOpen()"
            aria-controls="order-shipping-panel"
            (click)="toggle()"
          >
            <nabs-action-icon action="dispatch" />
            {{ t()('orderShippingStart') }}
          </button>
        </div>
      }
      @if (recorded(); as shipment) {
        <nabs-feedback
          tone="success"
          [message]="
            t()(
              awaitingSales()
                ? 'orderShippingRecordedSoon'
                : 'orderShippingRecorded'
            ).replace('{note}', shipment.note)
          "
        />
        @if (awaitingSales()) {
          @for (line of shipment.lines; track line.lineId) {
            @if (line.versions.length) {
              <div class="text-sm">
                <nabs-record-link kind="article" [ref]="line.sku">{{
                  line.sku
                }}</nabs-record-link>
                · {{ t()('orderShippingVersions') }}:
                <ng-container
                  [ngTemplateOutlet]="split"
                  [ngTemplateOutletContext]="{ $implicit: line.versions }"
                />
              </div>
            }
          }
        }
      }
      @if (panelOpen()) {
        <div
          id="order-shipping-panel"
          class="panel"
          role="group"
          aria-labelledby="order-shipping-panel-heading"
        >
          <h3 id="order-shipping-panel-heading">
            {{ t()('orderShippingPanel') }}
          </h3>
          <p>{{ t()('orderShippingPanelIntro') }}</p>
          @if (shippable(); as current) {
            @if (anyReady()) {
              <nabs-record-list
                [caption]="t()('orderShippingPanel')"
                [hideCaption]="true"
                [columns]="shipColumns()"
                [rows]="current.lines"
                [key]="lineKey"
              >
                <ng-template
                  [nabsCellOf]="current.lines"
                  nabsCell="now"
                  let-line
                >
                  <input
                    hlmInput
                    inputmode="numeric"
                    autocomplete="off"
                    [id]="
                      'order-shipping-quantity-' + current.lines.indexOf(line)
                    "
                    [attr.aria-label]="
                      t()('orderShippingQuantity').replace(
                        '{line}',
                        lineName(line.lineId)
                      )
                    "
                    [formControl]="quantities.at(current.lines.indexOf(line))"
                    [readonly]="line.ready === '0' || busy()"
                  />
                </ng-template>
                <ng-template
                  [nabsCellOf]="current.lines"
                  nabsCell="shelf"
                  let-line
                >
                  @let index = current.lines.indexOf(line);
                  @if (shelfChoices()[index]?.length) {
                    <label
                      hlmLabel
                      class="sr-only mt-3 mb-1 first:mt-0"
                      [for]="'order-shipping-shelf-' + index"
                      >{{
                        t()('shelfLineFrom').replace(
                          '{line}',
                          lineName(line.lineId)
                        )
                      }}</label
                    >
                    <hlm-native-select
                      class="min-w-0 max-w-full"
                      [selectId]="'order-shipping-shelf-' + index"
                      [formControl]="shelves.at(index)"
                    >
                      <option hlmNativeSelectOption value="">
                        {{ t()('shelfAny') }}
                      </option>
                      @for (shelf of shelfChoices()[index]; track shelf.id) {
                        <option hlmNativeSelectOption [value]="shelf.id">
                          {{ shelfCode(shelf) }} ({{ shelf.pieces }})
                        </option>
                      }
                    </hlm-native-select>
                  }
                </ng-template>
              </nabs-record-list>
              @for (line of current.lines; track line.lineId; let i = $index) {
                @if (line.serialNumbered && serials.at(i).length) {
                  <fieldset class="serials">
                    <legend>
                      {{
                        t()('orderShippingSerials').replace(
                          '{line}',
                          lineName(line.lineId)
                        )
                      }}
                    </legend>
                    <small>{{ t()('orderShippingSerialsHelp') }}</small>
                    @for (
                      control of serials.at(i).controls;
                      track $index;
                      let n = $index
                    ) {
                      <label
                        hlmLabel
                        class="mt-3 mb-1 first:mt-0"
                        [for]="'order-shipping-serial-' + i + '-' + n"
                        >{{
                          t()('orderShippingSerialUnit').replace(
                            '{n}',
                            String(n + 1)
                          )
                        }}</label
                      >
                      <input
                        hlmInput
                        [id]="'order-shipping-serial-' + i + '-' + n"
                        [formControl]="control"
                        maxlength="64"
                        autocomplete="off"
                        spellcheck="false"
                        [readonly]="busy()"
                      />
                    }
                  </fieldset>
                }
              }
              <div class="mt-3 flex flex-wrap items-center gap-2">
                <button
                  hlmBtn
                  type="button"
                  [disabled]="busy()"
                  data-step="confirm"
                  (click)="ship()"
                >
                  <nabs-action-icon action="dispatch" />
                  {{
                    t()('orderShippingConfirm').replace(
                      '{count}',
                      format().quantity(String(total()))
                    )
                  }}
                </button>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  [disabled]="busy()"
                  (click)="toggle()"
                >
                  <nabs-action-icon action="cancel" />
                  {{ t()('orderShippingCancel') }}
                </button>
              </div>
            } @else {
              <p>{{ t()('orderShippingNothingReady') }}</p>
            }
          }
          @if (panelMessage() === 'busy' && !shippable()) {
            <nabs-record-list
              [caption]="t()('orderShippingPanel')"
              [hideCaption]="true"
              [columns]="shipColumns()"
              [rows]="null"
              [key]="lineKey"
            />
          } @else {
            <nabs-feedback
              [tone]="
                panelMessage() === 'busy' ||
                panelMessage() === 'orderShippingSending'
                  ? 'neutral'
                  : 'error'
              "
              [message]="
                panelMessage()
                  ? (panelRefusal() ??
                    t()(panelMessage()!)
                      .replace('{serial}', takenSerial())
                      .replace('{line}', tooMany().line)
                      .replace('{max}', tooMany().max))
                  : ''
              "
            />
          }
          @if (readFailed()) {
            <button hlmBtn variant="outline" type="button" (click)="load()">
              <nabs-action-icon action="retry" />
              {{ t()('orderShippingRetry') }}
            </button>
          }
        </div>
      }
    </section>
  `,
  styles: `
    h2 {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    input[inputmode='numeric'] {
      inline-size: 7ch;
      text-align: end;
    }
    .shipments {
      display: grid;
      gap: var(--space-3);
      padding-inline-start: var(--space-4);
    }
    .shipments li > button {
      margin-block-start: var(--space-1);
    }
    .serials {
      display: grid;
      gap: var(--space-1);
      grid-template-columns: minmax(0, 24rem);
      margin-block-start: var(--space-3);
    }
    .panel {
      border-block-start: 1px solid var(--edge);
      margin-block-start: var(--space-3);
      padding-block-start: var(--space-2);
    }
  `,
})
export class OrderShipping {
  protected readonly shippingStatus = statuses.shipping;
  private readonly api = inject(ArticleApi);
  protected readonly deliveredUnits = deliveredUnitsRoute;
  // Shipped serial numbers open their delivered unit when Inventory lets
  // this session read units.
  protected readonly unitQuery = computed(() => {
    const grant = this.api.grant();
    return grant?.permissions.includes(deliveredUnitRead)
      ? recordScopeQuery(grant)
      : undefined;
  });
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly String = String;
  protected readonly format = inject(Values).format;
  protected readonly lineKey = (line: { lineId: string }) => line.lineId;
  private figure<T>(key: string, label: Message, amount: (row: T) => string) {
    const { quantity } = this.format();
    return {
      key,
      label: this.t()(label),
      numeric: true,
      value: (row: T) => quantity(amount(row)),
      sort: (row: T) => Number(amount(row)),
    };
  }
  protected readonly lineColumns = computed(
    (): RecordColumn<Fulfillment['lines'][number]>[] => {
      return [
        {
          key: 'line',
          label: this.t()('orderShippingLine'),
          header: true,
          wrap: true,
          value: (line) => this.lineName(line.lineId),
        },
        this.figure('ordered', 'orderShippingOrdered', (l) => l.ordered),
        this.figure('shipped', 'orderShippingDone', (l) => l.shipped),
        this.figure('open', 'orderShippingOpen', (l) => l.open),
      ];
    },
  );
  protected readonly shipColumns = computed(
    (): RecordColumn<ShippableLine>[] => {
      return [
        {
          key: 'line',
          label: this.t()('orderShippingLine'),
          header: true,
          wrap: true,
          value: (line) => this.lineName(line.lineId),
        },
        this.figure('ready', 'orderShippingReady', (l) => l.ready),
        this.figure('waiting', 'orderShippingWaiting', (l) => l.outstanding),
        {
          key: 'now',
          label: this.t()('orderShippingNow'),
          numeric: true,
          sort: (_, index) => {
            const value = this.quantities.at(index)?.value;
            return value ? Number(value) : null;
          },
        },
        ...(this.anyShelf()
          ? [{ key: 'shelf', label: this.t()('shelfFrom') }]
          : []),
      ];
    },
  );
  readonly order = input.required<ShippingOrder>();
  readonly history = input.required<ReadonlyMap<string, Shipment>>();
  readonly historyMessage = input.required<Message | null>();
  readonly retryHistory = output<void>();
  /** The shipment Inventory last recorded here, kept across Sales re-reads. */
  readonly recorded = input<Shipment | null>(null);
  // Per shipment: what mailing its delivery note needs. Documents prints it
  // from Sales for the mail (documents-v1 1.10).
  protected readonly noteMail = computed(() => {
    const order = this.order();
    const customer = order.customer?.id;
    const shipments = order.fulfillment?.shipments ?? [];
    const mails = new Map<
      string,
      {
        record: MailRecord;
        customer: string;
        references: MailReference[];
        note: DeliveryNoteMail;
      }
    >();
    if (order.status !== 'confirmed' || !customer || !order.orderNumber)
      return mails;
    const record: MailRecord = { kind: 'sales-order', id: order.id };
    const references: MailReference[] = [
      { kind: 'sales-order', id: order.id, number: order.orderNumber },
      { kind: 'partner', id: customer },
    ];
    for (const shipment of shipments)
      mails.set(shipment.id, {
        record,
        customer,
        references,
        note: {
          shipmentId: shipment.id,
          fileName: `${shipment.note}.pdf`,
          read: (headers, signal) =>
            readDeliveryNote(order.id, shipment.id, headers, signal),
        },
      });
    return mails;
  });
  protected readonly awaitingSales = computed(() => {
    const recorded = this.recorded();
    return (
      recorded &&
      !this.order().fulfillment?.shipments.some(
        (shipment) => shipment.id.toLowerCase() === recorded.id,
      )
    );
  });
  protected shippedVersions(shipment: Shipment, line: ShipmentLine) {
    const stock = this.history().get(shipment.id);
    const actual = stock?.lines.find(
      (item) => item.lineId === line.lineId.toLowerCase(),
    );
    return actual?.versions ?? [];
  }
  /** Inventory recorded a shipment; Sales learns it asynchronously. */
  readonly shipped = output<Shipment>();

  protected readonly canShip = computed(() => {
    const held = this.api.grant()?.permissions ?? [];
    return (
      this.order().status === 'confirmed' &&
      this.order().fulfillment?.status !== 'shipped' &&
      held.includes(grants.read) &&
      held.includes(grants.ship)
    );
  });
  protected readonly panelOpen = signal(false);
  protected readonly shippable = signal<OrderShipments | null>(null);
  protected readonly panelMessage = signal<Message | null>(null);
  /** The line with a quantity that cannot be shipped, and what can. */
  protected readonly tooMany = signal({ line: '', max: '' });
  // Why Inventory refused the shipment; a new message clears it.
  private readonly refusal = linkedSignal<Message | null, Refusal | null>({
    source: this.panelMessage,
    computation: () => null,
  });
  protected readonly panelRefusal = computed(() =>
    refusalText(this.t(), this.refusal()),
  );
  protected readonly readFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly noteBusy = signal<string | null>(null);
  protected readonly noteMessage = signal<Message | null>(null);
  protected readonly quantities = new FormArray<FormControl<string>>([]);
  /** Per shippable line: the shelf the pieces are taken from (core#860). */
  protected readonly shelves = new FormArray<FormControl<string>>([]);
  protected readonly shelfCode = shelfCode;
  protected readonly shelfChoices = signal<ShelfPieces[][]>([]);
  protected readonly anyShelf = computed(() =>
    this.shelfChoices().some((choices) => choices.length > 0),
  );
  /** Per shippable line: one field per unit of a serial-numbered article. */
  protected readonly serials = new FormArray<FormArray<FormControl<string>>>(
    [],
  );
  protected readonly takenSerial = signal('');
  private readonly values = signal<string[]>([]);
  protected readonly total = computed(() =>
    this.values().reduce(
      (sum, value) => sum + (/^\d{1,7}$/.test(value.trim()) ? +value : 0),
      0,
    ),
  );
  protected readonly anyReady = computed(
    () => this.shippable()?.lines.some((line) => line.ready !== '0') ?? false,
  );
  private lifetime = new AbortController();
  // Reused only to repeat the same shipment after a lost answer.
  private retry: { key: string; id: string } | null = null;

  constructor() {
    this.quantities.valueChanges.subscribe(() => {
      this.values.set(this.quantities.getRawValue());
      this.syncSerials();
    });
    effect(() => {
      this.order().id;
      this.api.scopedContext();
      untracked(() => {
        this.lifetime.abort();
        this.lifetime = new AbortController();
        this.retry = null;
        this.panelOpen.set(false);
        this.shippable.set(null);
        this.panelMessage.set(null);
        this.noteMessage.set(null);
        this.noteBusy.set(null);
        this.busy.set(false);
      });
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  /** Opens the shipment, from the order's next step. */
  start() {
    if (this.canShip() && !this.panelOpen()) this.toggle();
  }

  protected toggle() {
    if (this.panelOpen()) {
      this.panelOpen.set(false);
      this.retry = null;
      return;
    }
    this.panelOpen.set(true);
    void this.load();
  }

  protected async load() {
    const signal = this.lifetime.signal;
    const id = this.order().id;
    this.shippable.set(null);
    this.readFailed.set(false);
    this.panelMessage.set('busy');
    const result = await readOrderShipments(
      id,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    if (result.kind !== 'ok') {
      this.panelMessage.set(readFailures[result.kind]);
      this.readFailed.set(true);
      return;
    }
    // Start from what is ready: the actor lowers it for a partial shipment.
    this.quantities.clear({ emitEvent: false });
    for (const line of result.value.lines)
      this.quantities.push(new FormControl(line.ready, { nonNullable: true }), {
        emitEvent: false,
      });
    this.values.set(this.quantities.getRawValue());
    this.serials.clear({ emitEvent: false });
    for (const _ of result.value.lines)
      this.serials.push(new FormArray<FormControl<string>>([]), {
        emitEvent: false,
      });
    this.shelves.clear({ emitEvent: false });
    for (const _ of result.value.lines)
      this.shelves.push(new FormControl('', { nonNullable: true }), {
        emitEvent: false,
      });
    this.shelfChoices.set([]);
    this.shippable.set(result.value);
    this.syncSerials();
    this.panelMessage.set(null);
    void this.loadShelves(result.value);
  }

  // Offer the shelves that hold each article; the fullest is proposed.
  private async loadShelves(current: OrderShipments) {
    const held = this.api.grant()?.permissions ?? [];
    if (!held.includes(shelfGrants.shelves)) return;
    const signal = this.lifetime.signal;
    const read = await readOrderShelves({
      headers: this.api.requestHeaders(),
      signal,
    });
    if (signal.aborted || read.kind !== 'ok' || this.shippable() !== current)
      return;
    // One shelf is no choice.
    const shelves = read.value.flatMap((warehouse) => warehouse.shelves);
    if (shelves.length < 2) return;
    this.shelfChoices.set(
      current.lines.map((line) =>
        shelvesHolding(read.value, line.sku, line.revision),
      ),
    );
    // A shelf that holds too little is not proposed: without one the pieces
    // are taken from wherever they lie.
    for (const [index, line] of current.lines.entries()) {
      const best = fullestShelf(read.value, line.sku, line.revision);
      const holds = this.shelfChoices()[index].find(({ id }) => id === best);
      this.shelves
        .at(index)
        ?.setValue(holds && holds.pieces >= Number(line.ready) ? holds.id : '');
    }
  }

  /** One serial number field per unit to ship of a serial-numbered line. */
  private syncSerials() {
    const current = this.shippable();
    if (!current) return;
    for (const [index, line] of current.lines.entries()) {
      const fields = this.serials.at(index);
      if (!fields) continue;
      const value = this.quantities.at(index)?.value.trim() ?? '';
      const units =
        line.serialNumbered &&
        /^(?:0|[1-9]\d{0,6})$/.test(value) &&
        +value <= +line.ready
          ? Math.min(+value, maxSerials)
          : 0;
      while (fields.length > units) fields.removeAt(fields.length - 1);
      while (fields.length < units)
        fields.push(
          new FormControl(line.proposedSerials[fields.length] ?? '', {
            nonNullable: true,
          }),
        );
    }
  }

  private chosen():
    | {
        lineId: string;
        quantity: string;
        serialNumbers?: string[];
        shelf?: string;
      }[]
    | Message {
    const current = this.shippable();
    if (!current) return 'orderShippingInvalidQuantity';
    const lines: {
      lineId: string;
      quantity: string;
      serialNumbers?: string[];
      shelf?: string;
    }[] = [];
    const seen = new Set<string>();
    for (const [index, line] of current.lines.entries()) {
      const value = this.quantities.at(index).value.trim();
      if (!/^(?:0|[1-9]\d{0,6})$/.test(value) || +value > +line.ready) {
        this.tooMany.set({
          line: this.lineName(line.lineId),
          max: this.format().amount(+line.ready, 'EA'),
        });
        focusField(`order-shipping-quantity-${index}`);
        return 'orderShippingUpTo';
      }
      if (value === '0') continue;
      const shelf = this.shelves.at(index)?.value || undefined;
      if (!line.serialNumbered) {
        lines.push({ lineId: line.lineId, quantity: value, shelf });
        continue;
      }
      const numbers = this.serials
        .at(index)
        .getRawValue()
        .map((serial) => serial.trim());
      if (
        numbers.length !== +value ||
        !numbers.every((serial) => isSerialNumber(serial))
      )
        return 'orderShippingSerialsMissing';
      for (const serial of numbers) {
        if (seen.has(serial)) return 'orderShippingSerialsTwice';
        seen.add(serial);
      }
      lines.push({
        lineId: line.lineId,
        quantity: value,
        serialNumbers: numbers,
        shelf,
      });
    }
    return lines.length ? lines : 'orderShippingInvalidQuantity';
  }

  protected async ship() {
    if (this.busy()) return;
    const lines = this.chosen();
    if (typeof lines === 'string') {
      this.panelMessage.set(lines);
      return;
    }
    const id = this.order().id;
    const key = JSON.stringify([id, lines]);
    if (this.retry?.key !== key) this.retry = { key, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.panelMessage.set('orderShippingSending');
    const result = await shipOrder(
      id,
      this.retry.id,
      lines,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.panelMessage.set('orderShippingUnknown');
      return;
    }
    this.retry = null;
    if (result.kind === 'ok') {
      this.panelOpen.set(false);
      this.panelMessage.set(null);
      this.shipped.emit(result.value);
      return;
    }
    // Keep what was entered so the actor can correct the serial numbers.
    if (result.kind === 'serialTaken') {
      this.takenSerial.set(result.serial);
      this.panelMessage.set(writeFailures[result.kind]);
      return;
    }
    // Refused or stale: show Inventory's current figures with the reason.
    await this.load();
    if (signal.aborted) return;
    this.panelMessage.set(writeFailures[result.kind]);
    if ('refusal' in result) this.refusal.set(result.refusal ?? null);
  }

  protected labelPath(shipment: string) {
    return `/v1/sales/orders/${encodeURIComponent(this.order().id)}/shipments/${encodeURIComponent(shipment)}/label`;
  }

  protected async openNote(shipment: Shipment) {
    if (this.noteBusy()) return;
    const signal = this.lifetime.signal;
    this.noteBusy.set(shipment.id);
    this.noteMessage.set('busy');
    const result = await readDeliveryNote(
      this.order().id,
      shipment.id,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.noteBusy.set(null);
    if (result.kind === 'ready') {
      this.noteMessage.set(null);
      openPdfBlob(result.pdf);
      return;
    }
    this.noteMessage.set(
      result.kind === 'denied'
        ? 'orderShippingNoteDenied'
        : result.kind === 'missing'
          ? 'orderShippingNoteMissing'
          : 'orderShippingNoteUnavailable',
    );
  }

  protected lineName(lineId: string) {
    const line = this.order().lines.find(
      (entry) => entry.id?.toLowerCase() === lineId.toLowerCase(),
    );
    if (!line) return lineId;
    const code = line.product_revision
      ? `${line.sku} / ${line.product_revision}`
      : line.sku;
    return line.name ? `${line.name} (${code})` : code;
  }

  protected statusLabel(status: Fulfillment['status']): Message {
    return statuses.shipping[status].label;
  }

  protected tone(status: Fulfillment['status']) {
    return status === 'shipped'
      ? 'success'
      : status === 'partly_shipped'
        ? 'warning'
        : 'neutral';
  }
}
