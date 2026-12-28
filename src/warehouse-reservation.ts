import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmButton } from '@spartan-ng/helm/button';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { ActionIcon } from './action-icon';
import { blank, failed, onlyMissing, RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import {
  decodeAllocation,
  decodeLocatedReservation,
  decodeSettlement,
  decodeStock,
  warehouseGrants,
  warehouseRequest,
  warehouseRoute,
  warehousesPath,
  warehouseText,
  type LocatedReservation,
  type Location,
  type ReserveStock,
  type SettleStock,
  type Stock,
  type StockAllocation,
  type StockSettlement,
  type Warehouse,
  type WarehouseResult,
} from './warehouse-api';
import { typedQuantity } from './part-quantity';
import { UnitPipe } from './unit-pipe';
import { Values } from './values';

const field = () => new FormControl('', { nonNullable: true });

const errors = {
  denied: 'stockDenied',
  conflict: 'warehouseConflict',
  failed: 'warehouseReadFailed',
  invalid: 'warehouseInvalid',
  missing: 'locatedMissing',
  stale: 'warehouseStale',
  unavailable: 'stockOwnerUnavailable',
} as const satisfies Record<
  Exclude<WarehouseResult<unknown>['kind'], 'ok'>,
  Message
>;

interface StockEvidence {
  layoutRevision: number;
  value: Stock;
}

type Command =
  | { kind: 'reserve'; body: ReserveStock; unit: string }
  | { kind: 'settle'; body: SettleStock; allocation: StockAllocation };

function matchesReserve(
  allocation: StockAllocation,
  body: Omit<ReserveStock, 'expected_revision'>,
) {
  return (
    allocation.reservation_id === body.reservation_id &&
    allocation.location_id === body.location_id &&
    allocation.sku === body.sku &&
    allocation.revision === body.revision &&
    allocation.requested === body.quantity &&
    allocation.business_reference === body.business_reference
  );
}

function sameAllocation(left: StockAllocation, right: StockAllocation) {
  return (
    matchesReserve(left, {
      ...right,
      quantity: right.requested,
    }) &&
    left.unit === right.unit &&
    left.allocated === right.allocated &&
    left.shortage === right.shortage &&
    left.actor === right.actor &&
    left.recorded_at === right.recorded_at
  );
}

@Component({
  selector: 'nabs-warehouse-reservation',
  imports: [
    HlmLabel,
    HlmInput,
    HlmInputGroupImports,
    HlmButton,
    UnitPipe,
    LucideChevronRight,
    HlmCollapsibleImports,
    RequiredFields,
    ActionIcon,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './warehouse-reservation.html',
  styleUrl: './warehouse-workspace.css',
})
export class WarehouseReservation {
  private readonly api = inject(ArticleApi);
  protected readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly unit = computed(() => this.evidence()?.value.unit ?? 'EA');
  readonly warehouseId = input.required<string>();
  readonly warehouse = input.required<Warehouse | null>();
  readonly locations = input.required<Location[]>();
  readonly reservationId = input.required<string | null>();
  readonly scopeLabel = input.required<string>();
  readonly stockChanged = output<void>();
  readonly layoutChanged = output<void>();
  protected readonly warehouseRoute = warehouseRoute;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly activeLocations = computed(() =>
    this.locations().filter((location) => location.active),
  );
  private readonly context = computed(() => ({
    scope: this.api.scopedContext(),
    warehouse: this.warehouseId(),
    reservation: this.reservationId(),
  }));
  private currentContext?: ReturnType<typeof this.context>;
  private lifetime = new AbortController();
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  // The stock row the person chose to reserve from.
  protected readonly selection = signal<{
    sku: string;
    bin: string;
    revision: string | null;
  } | null>(null);
  protected readonly request = new FormGroup({
    quantity: field(),
    reference: field(),
  });
  protected readonly reason = field();
  protected readonly evidence = signal<StockEvidence | null>(null);
  protected readonly command = signal<Command | null>(null);
  protected readonly uncertain = signal(false);
  protected readonly allocation = signal<StockAllocation | null>(null);
  protected readonly settlement = signal<StockSettlement | null>(null);
  protected readonly record = signal<LocatedReservation | null>(null);
  protected readonly reservationKey = computed(() => {
    const command = this.command();
    return (
      this.reservationId() ??
      this.allocation()?.reservation_id ??
      (command?.kind === 'reserve' ? command.body.reservation_id : null)
    );
  });
  protected readonly canReview = computed(() => {
    const evidence = this.evidence();
    const warehouse = this.warehouse();
    return (
      this.allowed('reserve') &&
      !!warehouse?.active &&
      !!evidence &&
      evidence.layoutRevision === warehouse.revision &&
      (evidence.value.total === null || evidence.value.total.physical !== null)
    );
  });
  protected readonly canSettle = computed(() => {
    const record = this.record();
    return (
      !!record &&
      !record.settlement &&
      !this.uncertain() &&
      this.allowed('settle')
    );
  });
  protected readonly holdUnknown = computed(
    () =>
      !this.settlement() &&
      (this.uncertain() ||
        (!this.record() && !!(this.allocation() || this.reservationId()))),
  );
  private readonly reviewHeading =
    viewChild<ElementRef<HTMLElement>>('reviewHeading');
  private readonly resultHeading =
    viewChild<ElementRef<HTMLElement>>('resultHeading');

  constructor() {
    effect(() => {
      const context = this.context();
      untracked(() => this.enter(context));
    });
    effect(() => this.reviewHeading()?.nativeElement.focus());
    effect(() => this.resultHeading()?.nativeElement.focus());
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  private enter(context: ReturnType<typeof this.context>) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.currentContext = context;
    this.busy.set(false);
    this.notice.set(null);
    this.selection.set(null);
    this.request.reset();
    this.reason.reset();
    this.command.set(null);
    this.uncertain.set(false);
    this.allocation.set(null);
    this.settlement.set(null);
    this.record.set(null);
    if (context.reservation) void this.readCommitment();
  }

  protected allowed(
    permission: 'reserve' | 'reservation' | 'settle' | 'stock',
  ) {
    return (
      this.api.grant()?.permissions.includes(warehouseGrants[permission]) ??
      false
    );
  }

  protected binName(id: string | null) {
    const bin = this.locations().find((row) => row.id === id);
    return bin ? `${bin.code} · ${bin.name}` : id;
  }

  private valid(signal: AbortSignal) {
    return (
      !signal.aborted &&
      this.context() === this.currentContext &&
      this.api.credentialStillCurrent()
    );
  }

  private async run(task: (signal: AbortSignal) => Promise<void>) {
    const signal = this.lifetime.signal;
    if (this.busy() || !this.valid(signal)) return;
    this.busy.set(true);
    try {
      await task(signal);
    } finally {
      if (this.valid(signal)) this.busy.set(false);
    }
  }

  private get path() {
    return `${warehousesPath}/${this.warehouseId()}/stock-reservations`;
  }

  /** Start a reservation from one row of the warehouse stock list. */
  async reserveFrom(row: {
    sku: string;
    revision: string | null;
    locationId: string;
  }) {
    const warehouse = this.warehouse();
    if (
      this.command() ||
      this.busy() ||
      !warehouse?.active ||
      !this.activeLocations().some((bin) => bin.id === row.locationId)
    )
      return;
    const chosen = this.selection();
    // Choosing the same row again keeps the typed quantity and reference.
    if (
      chosen?.sku !== row.sku ||
      chosen.bin !== row.locationId ||
      chosen.revision !== row.revision
    )
      this.request.reset();
    this.selection.set({
      sku: row.sku,
      bin: row.locationId,
      revision: row.revision,
    });
    this.allocation.set(null);
    this.settlement.set(null);
    await this.run(async (signal) => {
      this.notice.set('stockLoading');
      this.evidence.set(null);
      const evidence = await this.loadStock(
        signal,
        row.sku,
        warehouse.revision,
        row.locationId,
        row.revision,
      );
      if (evidence) this.notice.set(null);
    });
  }

  private async loadStock(
    signal: AbortSignal,
    sku: string,
    layoutRevision: number,
    bin: string,
    revision: string | null,
    reportError = true,
  ) {
    const query = { sku, revision, location_id: bin };
    const params = new URLSearchParams({ sku, location_id: bin });
    if (revision) params.set('revision', revision);
    const warehouse = this.warehouseId();
    const result = await warehouseRequest(
      `${warehousesPath}/${warehouse}/stock?${params}`,
      this.api.requestHeaders(),
      signal,
      (raw) => decodeStock(raw, warehouse, query),
    );
    if (!this.valid(signal)) return false;
    if (result.kind !== 'ok') {
      if (reportError)
        this.notice.set(
          result.kind === 'missing'
            ? 'warehouseStockMissing'
            : errors[result.kind],
        );
      return false;
    }
    this.evidence.set({ layoutRevision, value: result.value });
    return true;
  }

  protected reviewReserve() {
    const evidence = this.evidence();
    const { quantity, reference } = this.request.getRawValue();
    if (
      !evidence ||
      !evidence.value.location_id ||
      !this.canReview() ||
      this.busy() ||
      this.command() ||
      this.allocation()
    )
      return;
    const { unit } = evidence.value;
    const amount = typedQuantity(quantity, unit, this.preferences.locale());
    if (amount === null || !warehouseText(reference)) {
      // Empty required fields are marked and counted by the form.
      this.notice.set(
        onlyMissing(
          ...failed(
            [amount === null, quantity],
            [!warehouseText(reference), reference],
          ),
        )
          ? null
          : 'warehouseInvalid',
      );
      return;
    }
    this.notice.set(null);
    this.command.set({
      kind: 'reserve',
      unit,
      body: {
        reservation_id: crypto.randomUUID(),
        location_id: evidence.value.location_id,
        expected_revision: evidence.layoutRevision,
        sku: evidence.value.sku,
        revision: evidence.value.revision,
        quantity: amount,
        business_reference: reference,
      },
    });
  }

  protected reviewSettlement(action: SettleStock['action']) {
    const record = this.record();
    if (
      !record ||
      !this.canSettle() ||
      this.busy() ||
      this.command() ||
      (action === 'consume' && record.allocation.allocated === '0')
    )
      return;
    const reason = this.reason.value;
    if (!warehouseText(reason)) {
      // An empty required field is marked and counted by the form.
      this.notice.set(blank(reason) ? null : 'warehouseInvalid');
      return;
    }
    this.notice.set(null);
    this.command.set({
      kind: 'settle',
      body: { action, reason },
      allocation: record.allocation,
    });
  }

  protected cancelReview() {
    if (this.uncertain() || this.busy()) return;
    this.command.set(null);
    this.notice.set(null);
  }

  protected startAnother() {
    if (this.busy() || this.command()) return;
    this.allocation.set(null);
    this.record.set(null);
    this.settlement.set(null);
    this.notice.set(null);
    this.request.reset();
    this.reason.reset();
  }

  protected async submit() {
    const command = this.command();
    if (!command || !this.allowed(command.kind)) return;
    if (command.kind === 'reserve' && !this.uncertain() && !this.canReview()) {
      this.command.set(null);
      this.notice.set('warehouseStale');
      return;
    }
    await this.run(async (signal) => {
      const headers = this.api.requestHeaders();
      const actor = this.api.actorId();
      const result =
        command.kind === 'reserve'
          ? await warehouseRequest(
              this.path,
              headers,
              signal,
              (raw) => {
                const allocation = decodeAllocation(raw);
                return allocation &&
                  (!actor || allocation.actor === actor) &&
                  matchesReserve(allocation, command.body)
                  ? allocation
                  : null;
              },
              { method: 'POST', body: command.body },
            )
          : await warehouseRequest(
              `${this.path}/${command.allocation.reservation_id}/settlement`,
              headers,
              signal,
              (raw) => {
                const settlement = decodeSettlement(
                  raw,
                  command.allocation.allocated,
                );
                return settlement &&
                  (!actor || settlement.actor === actor) &&
                  settlement.action === command.body.action &&
                  settlement.reason === command.body.reason
                  ? settlement
                  : null;
              },
              { method: 'PUT', body: command.body },
            );
      if (!this.valid(signal)) return;
      if (result.kind === 'ok') {
        if ('reservation_id' in result.value) this.allocation.set(result.value);
        else this.settlement.set(result.value);
        await this.finishCommand(
          signal,
          result.status === 200 ? 'locatedReplayed' : 'locatedRecorded',
        );
      } else if (
        this.uncertain() ||
        result.kind === 'failed' ||
        result.kind === 'unavailable'
      ) {
        this.uncertain.set(true);
        this.notice.set(
          result.kind === 'failed' ? 'locatedUncertain' : errors[result.kind],
        );
      } else {
        this.command.set(null);
        this.notice.set(errors[result.kind]);
        if (result.kind !== 'conflict') return;
        if (command.kind === 'reserve') {
          this.evidence.set(null);
          this.layoutChanged.emit();
        } else {
          this.record.set(null);
          await this.loadCommitment(signal, command.allocation.reservation_id);
        }
      }
    });
  }

  protected async readCommitment() {
    const id = this.reservationKey();
    if (!id || !this.allowed('reservation')) return;
    await this.run(async (signal) => {
      this.notice.set('stockLoading');
      const result = await this.loadCommitment(signal, id);
      if (!this.valid(signal) || !result) return;
      const pending = this.command();
      if (!pending) {
        this.notice.set(null);
        return;
      }
      const actor = this.api.actorId();
      const { allocation, settlement } = result;
      const matches =
        pending.kind === 'reserve'
          ? allocation.actor === actor &&
            matchesReserve(allocation, pending.body)
          : settlement?.actor === actor &&
            settlement?.action === pending.body.action &&
            settlement?.reason === pending.body.reason;
      if (matches) {
        await this.finishCommand(signal, 'locatedRecorded', false);
      } else if (pending.kind === 'settle' && settlement && actor) {
        // The owner has a single immutable settlement slot.
        await this.finishCommand(signal, 'warehouseConflict', false);
      } else {
        this.notice.set('locatedUncertain');
      }
    });
  }

  private async loadCommitment(signal: AbortSignal, id: string) {
    if (!this.allowed('reservation')) return null;
    const known = this.allocation();
    const settlement = this.settlement();
    const pending = this.command();
    const result = await warehouseRequest(
      `${this.path}/${id}`,
      this.api.requestHeaders(),
      signal,
      (raw) => {
        const record = decodeLocatedReservation(raw, id);
        if (
          !record ||
          (known && !sameAllocation(known, record.allocation)) ||
          (pending?.kind === 'reserve' &&
            !matchesReserve(record.allocation, pending.body))
        )
          return null;
        if (
          settlement &&
          (settlement.action !== record.settlement?.action ||
            settlement.reason !== record.settlement.reason ||
            settlement.actor !== record.settlement.actor ||
            settlement.recorded_at !== record.settlement.recorded_at)
        )
          return null;
        return record;
      },
    );
    if (!this.valid(signal)) return null;
    if (result.kind !== 'ok') {
      this.record.set(null);
      this.notice.set(errors[result.kind]);
      return null;
    }
    this.record.set(result.value);
    this.allocation.set(result.value.allocation);
    this.settlement.set(result.value.settlement);
    return result.value;
  }

  private async finishCommand(
    signal: AbortSignal,
    notice: Message,
    readBack = true,
  ) {
    this.command.set(null);
    this.uncertain.set(false);
    this.notice.set(notice);
    const id = this.reservationKey();
    if (readBack && id) {
      this.record.set(null);
      await this.loadCommitment(signal, id);
    }
    if (!this.valid(signal)) return;
    const evidence = this.evidence();
    if (evidence && evidence.value.location_id) {
      this.evidence.set(null);
      const loaded = await this.loadStock(
        signal,
        evidence.value.sku,
        evidence.layoutRevision,
        evidence.value.location_id,
        evidence.value.revision,
        false,
      );
      if (this.valid(signal) && !loaded) this.evidence.set(null);
    }
    if (this.valid(signal)) this.stockChanged.emit();
  }
}
