import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmButton } from '@spartan-ng/helm/button';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { RecordLink } from './record-link';
import { blank, RequiredFields } from './required-fields';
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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import {
  isCountQuantity,
  readCountBasis,
  readStockCounts,
  reconcileStockCount,
  recordStockCount,
  stockCountGrants,
  type CountAdjustment,
  type CountBasis,
  type CountConflict,
  type CountPage,
  type CountWrite,
  type RecordCount,
  type StockCount,
} from './stock-count-api';
import { RecordList, RecordCell } from './record-list';
import { Feedback } from './ui';
import {
  warehouseGrants,
  warehouseItemRevision,
  warehouseText,
  type Location,
  type Warehouse,
  type WarehouseResult,
} from './warehouse-api';
import { typedCount } from './part-quantity';
import { UnitPipe } from './unit-pipe';
import { Values } from './values';

const field = () => new FormControl('', { nonNullable: true });
const countSku = /^[A-Z0-9-]{1,32}(?![\s\S])/;

const readErrors = {
  denied: 'stockCountsDenied',
  missing: 'stockCountsUnavailable',
  failed: 'warehouseReadFailed',
  invalid: 'warehouseInvalid',
  conflict: 'warehouseConflict',
  stale: 'warehouseStale',
  unavailable: 'stockOwnerUnavailable',
} as const satisfies Record<
  Exclude<WarehouseResult<unknown>['kind'], 'ok'>,
  Message
>;

const conflictMessages = {
  stale_snapshot: 'stockCountStale',
  inactive_position: 'stockCountInactive',
  replay_conflict: 'stockCountReplay',
  reservation_conflict: 'stockCountReservationConflict',
  no_discrepancy: 'stockCountNoDiscrepancy',
} as const satisfies Record<CountConflict, Message>;

type Notice = { message: Message; tone: 'neutral' | 'success' | 'error' };

@Component({
  selector: 'nabs-stock-count',
  imports: [
    ArticleVersionBadge,
    RecordLink,
    HlmLabel,
    HlmInput,
    HlmInputGroupImports,
    HlmButton,
    UnitPipe,
    LucideChevronRight,
    HlmCollapsibleImports,
    HlmNativeSelectImports,
    RequiredFields,
    ActionIcon,
    Feedback,
    ReactiveFormsModule,
    RecordList,
    RecordCell,
  ],
  template: `
    <p>{{ t()('stockCountsIntro') }}</p>
    @if (page(); as result) {
      @if (result.kind === 'loading') {
        <p role="status">{{ t()('stockCountsLoading') }}</p>
      } @else if (result.kind === 'ok') {
        @if (result.value.rows.length) {
          <nabs-record-list
            listId="stock-counts"
            [pageOnly]="!!after() || !!result.value.next_after"
            [caption]="t()('stockCountsCaption')"
            [rows]="result.value.rows"
            key="count_id"
          >
            <ng-template
              [nabsCellOf]="result.value.rows"
              [sortValue]="(row) => row.recorded_at"
              nabsCell="stockCountRecordedAt"
              [label]="t()('stockCountRecordedAt')"
              let-row
              ><time [attr.datetime]="row.recorded_at">{{
                time(row.recorded_at)
              }}</time></ng-template
            >
            <ng-template
              [nabsCellOf]="result.value.rows"
              [sortValue]="(row) => binName(row.location_id)"
              nabsCell="stockCountBin"
              [label]="t()('stockCountBin')"
              let-row
              >{{ binName(row.location_id) }}</ng-template
            >
            <ng-template
              [nabsCellOf]="result.value.rows"
              [sortValue]="(row) => row.sku"
              nabsCell="stockCountItem"
              [label]="t()('stockCountItem')"
              let-row
              ><nabs-record-link kind="article" [ref]="row.sku"
                ><bdi>{{ row.sku }}</bdi></nabs-record-link
              >
              <nabs-article-version [label]="row.revision" />
            </ng-template>
            <ng-template
              [nabsCellOf]="result.value.rows"
              [sortValue]="(row) => +row.expected_physical"
              nabsCell="stockCountExpected"
              [label]="t()('stockCountExpected')"
              let-row
              numeric
              >{{ amount(row.expected_physical, row.unit) }}</ng-template
            >
            <ng-template
              [nabsCellOf]="result.value.rows"
              [sortValue]="(row) => +row.observed_physical"
              nabsCell="stockCountObserved"
              [label]="t()('stockCountObserved')"
              let-row
              numeric
              >{{ amount(row.observed_physical, row.unit) }}</ng-template
            >
            <ng-template
              [nabsCellOf]="result.value.rows"
              [sortValue]="(row) => +row.variance"
              nabsCell="stockCountVariance"
              [label]="t()('stockCountVariance')"
              let-row
              numeric
              >{{ signed(row.variance)
              }}{{
                row.unit === 'EA' ? '' : ' ' + (row.unit | nabsUnit)
              }}</ng-template
            >
            <ng-template
              [nabsCellOf]="result.value.rows"
              [sortValue]="(row) => t()(statusLabel[row.status])"
              nabsCell="stockCountStatus"
              [label]="t()('stockCountStatus')"
              let-row
              >{{ t()(statusLabel[row.status]) }}
              @if (
                row.status === 'discrepancy' && canReconcile() && !adjusting()
              ) {
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  [disabled]="busy()"
                  (click)="startAdjustment(row)"
                >
                  <nabs-action-icon action="edit" />
                  {{ t()('stockCountAdjust') }}
                </button>
              }
            </ng-template>
          </nabs-record-list>
        } @else {
          <p>{{ t()('stockCountsEmpty') }}</p>
        }
        <div class="warehouse-toolbar">
          @if (after()) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="busy()"
              (click)="readPage(null)"
            >
              <nabs-action-icon action="back" />
              {{ t()('stockCountsFirst') }}
            </button>
          }
          @if (result.value.next_after; as next) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="busy()"
              (click)="readPage(next)"
            >
              <nabs-action-icon action="next" />
              {{ t()('stockCountsNext') }}
            </button>
          }
          <button
            hlmBtn
            variant="outline"
            type="button"
            [disabled]="busy()"
            (click)="readPage(after())"
          >
            <nabs-action-icon action="retry" />
            {{ t()('warehouseRefresh') }}
          </button>
        </div>
      } @else {
        <nabs-feedback tone="error" [message]="t()(readErrors[result.kind])" />
      }
    }

    @if (adjusting(); as adjust) {
      <section class="warehouse-review" aria-labelledby="stock-count-adjust">
        <h3 id="stock-count-adjust" tabindex="-1" #adjustHeading>
          {{ t()('stockCountAdjustHeading') }}
        </h3>
        <p>
          <bdi>{{ adjust.count.sku }}</bdi>
          <nabs-article-version [label]="adjust.count.revision" /> ·
          {{ binName(adjust.count.location_id) }}
        </p>
        <p>
          {{
            t()(
              adjust.count.unit === 'EA'
                ? 'stockCountAdjustNote'
                : 'stockCountAdjustMeasure'
            )
              .replace('{variance}', signed(adjust.count.variance))
              .replace('{unit}', adjust.count.unit | nabsUnit)
          }}
        </p>
        @if (adjustment(); as posted) {
          <h4>{{ t()('stockCountAdjustment') }}</h4>
          <dl class="entity-details">
            <dt>{{ t()('stockCountBefore') }}</dt>
            <dd>
              {{ format().plain(posted.before.physical) }}
              {{ adjust.count.unit | nabsUnit }}
            </dd>
            <dt>{{ t()('stockCountDelta') }}</dt>
            <dd>
              {{ signed(posted.warehouse_delta) }}
              {{ adjust.count.unit | nabsUnit }}
            </dd>
            <dt>{{ t()('stockCountAfter') }}</dt>
            <dd>
              {{ format().plain(posted.after.physical) }}
              {{ adjust.count.unit | nabsUnit }}
            </dd>
          </dl>
          <div class="warehouse-toolbar">
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="closeAdjustment()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('close') }}
            </button>
          </div>
        } @else {
          <label
            hlmLabel
            class="mt-3 mb-1 first:mt-0"
            for="stock-count-adjust-reason"
            >{{ t()('stockCountReason') }}</label
          >
          <input
            hlmInput
            id="stock-count-adjust-reason"
            [formControl]="adjustReason"
            maxlength="120"
            autocomplete="off"
            aria-describedby="stock-count-adjust-reason-help"
          />
          <small id="stock-count-adjust-reason-help">{{
            t()('stockCountReasonHelp')
          }}</small>
          <div class="warehouse-toolbar">
            <button
              hlmBtn
              type="button"
              [disabled]="busy()"
              (click)="postAdjustment()"
            >
              <nabs-action-icon action="confirm" />
              {{
                t()(
                  adjust.body ? 'stockCountRetry' : 'stockCountPostAdjustment'
                )
              }}
            </button>
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="busy()"
              (click)="closeAdjustment()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
          </div>
        }
      </section>
    }

    @if (canRecord()) {
      <div
        hlmCollapsible
        [expanded]="countOpen()"
        (expandedChange)="toggled($event)"
      >
        <button hlmCollapsibleTrigger type="button" class="fold-trigger">
          <svg lucideChevronRight aria-hidden="true"></svg>
          {{ t()('stockCountStart') }}
        </button>
        <hlm-collapsible-content>
          @if (result(); as recorded) {
            <h3 id="stock-count-result" tabindex="-1" #resultHeading>
              {{ t()('stockCountResult') }}
            </h3>
            <dl class="entity-details">
              <dt>{{ t()('stockCountBin') }}</dt>
              <dd>{{ binName(recorded.location_id) }}</dd>
              <dt>{{ t()('stockCountItem') }}</dt>
              <dd>
                <bdi>{{ recorded.sku }}</bdi>
                <nabs-article-version [label]="recorded.revision" />
              </dd>
              <dt>{{ t()('stockCountExpected') }}</dt>
              <dd>
                {{ format().plain(recorded.expected_physical) }}
                {{ recorded.unit | nabsUnit }}
              </dd>
              <dt>{{ t()('stockCountObserved') }}</dt>
              <dd>
                {{ format().plain(recorded.observed_physical) }}
                {{ recorded.unit | nabsUnit }}
              </dd>
              <dt>{{ t()('stockCountVariance') }}</dt>
              <dd>
                {{ signed(recorded.variance) }} {{ recorded.unit | nabsUnit }}
              </dd>
              <dt>{{ t()('stockCountStatus') }}</dt>
              <dd>{{ t()(statusLabel[recorded.status]) }}</dd>
            </dl>
            <div class="warehouse-toolbar">
              @if (recorded.status === 'discrepancy' && canReconcile()) {
                <button
                  hlmBtn
                  type="button"
                  [disabled]="busy() || !!adjusting()"
                  (click)="startAdjustment(recorded)"
                >
                  <nabs-action-icon action="edit" />
                  {{ t()('stockCountAdjust') }}
                </button>
              }
              <button
                hlmBtn
                variant="outline"
                type="button"
                [disabled]="busy()"
                (click)="newCount()"
              >
                <nabs-action-icon action="create" />
                {{ t()('stockCountStart') }}
              </button>
            </div>
          } @else if (uncertain() && command(); as body) {
            <section
              class="warehouse-review"
              aria-labelledby="stock-count-unconfirmed"
            >
              <h3
                id="stock-count-unconfirmed"
                tabindex="-1"
                #unconfirmedHeading
              >
                {{ binName(body.location_id) }} · <bdi>{{ body.sku }}</bdi>
              </h3>
              <p>
                {{ t()('stockCountObserved') }}:
                {{ format().plain(body.observed_physical) }}
                {{ body.unit | nabsUnit }} · {{ body.reason }}
              </p>
              <div class="warehouse-toolbar">
                <button
                  hlmBtn
                  type="button"
                  [disabled]="busy()"
                  (click)="sendCount()"
                >
                  <nabs-action-icon action="retry" />
                  {{ t()('stockCountRetry') }}
                </button>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  [disabled]="busy()"
                  (click)="editCount()"
                >
                  <nabs-action-icon action="cancel" />
                  {{ t()('cancel') }}
                </button>
              </div>
            </section>
          } @else {
            <form
              class="count-form"
              [formGroup]="selection"
              (ngSubmit)="readBasis()"
            >
              <div class="warehouse-fields">
                <label hlmLabel class="block"
                  >{{ t()('stockCountBinInput') }}
                  <hlm-native-select
                    class="mt-1 block"
                    formControlName="bin"
                    required
                  >
                    <option hlmNativeSelectOption value="">
                      {{ t()('stockCountChooseBin') }}
                    </option>
                    @for (bin of activeLocations(); track bin.id) {
                      <option hlmNativeSelectOption [value]="bin.id">
                        {{ bin.code }} · {{ bin.name }}
                      </option>
                    }
                  </hlm-native-select>
                </label>
                <label hlmLabel class="block"
                  >{{ t()('warehouseSku')
                  }}<input
                    class="mt-1"
                    hlmInput
                    formControlName="sku"
                    maxlength="32"
                    autocomplete="off"
                    required
                /></label>
                <label hlmLabel class="block"
                  >{{ t()('stockRevision')
                  }}<input
                    class="mt-1"
                    hlmInput
                    formControlName="revision"
                    maxlength="32"
                    autocomplete="off"
                    [placeholder]="t()('stockNoRevision')"
                /></label>
              </div>
              <div class="warehouse-toolbar">
                <button hlmBtn type="submit" [disabled]="busy()">
                  <nabs-action-icon action="open" />
                  {{ t()('stockCountEnter') }}
                </button>
              </div>
            </form>
            @if (basis(); as read) {
              @if (!read.value.snapshot) {
                <p>{{ t()('stockCountNoSnapshot') }}</p>
              } @else if (expected(read.value)) {
                <!-- What should lie there shows only with the recorded count. -->
                <form
                  class="count-form"
                  [formGroup]="observation"
                  (ngSubmit)="recordCount()"
                >
                  <div class="warehouse-fields">
                    <label hlmLabel class="block"
                      >{{
                        t()(
                          read.value.stock.unit === 'EA'
                            ? 'stockCountObservedInput'
                            : 'stockCountedMeasure'
                        )
                      }}
                      <hlm-input-group class="mt-1">
                        <input
                          hlmInputGroupInput
                          formControlName="observed"
                          [attr.inputmode]="
                            read.value.stock.unit === 'EA'
                              ? 'numeric'
                              : 'decimal'
                          "
                          autocomplete="off"
                          required
                        />
                        @if (read.value.stock.unit !== 'EA') {
                          <hlm-input-group-addon align="inline-end">
                            <span hlmInputGroupText>{{
                              read.value.stock.unit | nabsUnit
                            }}</span>
                          </hlm-input-group-addon>
                        }
                      </hlm-input-group>
                    </label>
                    <label hlmLabel class="block"
                      >{{ t()('stockCountReason')
                      }}<input
                        class="mt-1"
                        hlmInput
                        formControlName="reason"
                        maxlength="120"
                        autocomplete="off"
                        required
                        aria-describedby="stock-count-reason-help"
                      />
                      <small id="stock-count-reason-help">{{
                        t()('stockCountReasonHelp')
                      }}</small>
                    </label>
                  </div>
                  <div class="warehouse-toolbar">
                    <button hlmBtn type="submit" [disabled]="busy()">
                      <nabs-action-icon action="save" />
                      {{ t()('stockCountRecord') }}
                    </button>
                  </div>
                </form>
              } @else {
                <p>{{ t()('stockCountUnknownPhysical') }}</p>
              }
            }
          }
        </hlm-collapsible-content>
      </div>
    }
    @if (notice(); as shown) {
      <nabs-feedback [tone]="shown.tone" [message]="t()(shown.message)" />
    }
  `,
  styleUrl: './warehouse-workspace.css',
})
export class StockCountPanel {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  readonly warehouseId = input.required<string>();
  readonly warehouse = input.required<Warehouse | null>();
  readonly locations = input.required<Location[]>();
  /** What to count, brought along from a correction. */
  readonly article = input<{
    sku: string;
    revision: string;
    bin: string;
  } | null>(null);
  /** Emitted after Inventory posted an adjustment, so stock reads refresh. */
  readonly stockChanged = output<void>();
  protected readonly readErrors = readErrors;
  protected readonly statusLabel = {
    matched: 'stockCountMatched',
    discrepancy: 'stockCountDiscrepancy',
    reconciled: 'stockCountReconciled',
  } as const satisfies Record<StockCount['status'], Message>;

  protected readonly activeLocations = computed(() =>
    this.locations().filter((location) => location.active),
  );
  protected readonly canRecord = computed(
    () =>
      !!this.warehouse()?.active &&
      this.allowed(stockCountGrants.record) &&
      this.allowed(warehouseGrants.stock),
  );
  protected readonly canReconcile = computed(() =>
    this.allowed(stockCountGrants.reconcile),
  );
  private readonly context = computed(() => ({
    scope: this.api.scopedContext(),
    warehouse: this.warehouseId(),
  }));
  private currentContext?: ReturnType<typeof this.context>;
  private lifetime = new AbortController();

  protected readonly page = signal<
    WarehouseResult<CountPage> | { kind: 'loading' } | null
  >(null);
  protected readonly after = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly notice = signal<Notice | null>(null);
  protected readonly selection = new FormGroup({
    bin: field(),
    sku: field(),
    revision: field(),
  });
  protected readonly observation = new FormGroup({
    observed: field(),
    reason: field(),
  });
  protected readonly basis = signal<{
    location_id: string;
    value: CountBasis;
  } | null>(null);
  protected readonly countOpen = signal(false);
  protected readonly command = signal<RecordCount | null>(null);
  protected readonly uncertain = signal(false);
  protected readonly result = signal<StockCount | null>(null);
  protected readonly adjusting = signal<{
    count: StockCount;
    body: { movement_id: string; reason: string } | null;
  } | null>(null);
  protected readonly adjustment = signal<CountAdjustment | null>(null);
  protected readonly adjustReason = field();

  private readonly unconfirmedHeading =
    viewChild<ElementRef<HTMLElement>>('unconfirmedHeading');
  private readonly resultHeading =
    viewChild<ElementRef<HTMLElement>>('resultHeading');
  private readonly adjustHeading =
    viewChild<ElementRef<HTMLElement>>('adjustHeading');

  constructor() {
    effect(() => {
      const context = this.context();
      untracked(() => this.enter(context));
    });
    effect(() => {
      const article = this.article();
      if (!article) return;
      untracked(() => {
        // A count being written is not replaced.
        if (this.command()) return;
        this.selection.reset(article);
        this.countOpen.set(true);
      });
    });
    effect(() => this.unconfirmedHeading()?.nativeElement.focus());
    effect(() => this.resultHeading()?.nativeElement.focus());
    effect(() => this.adjustHeading()?.nativeElement.focus());
    this.selection.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.basis.set(null));
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  private allowed(permission: string) {
    return this.api.grant()?.permissions.includes(permission) ?? false;
  }

  private enter(context: ReturnType<typeof this.context>) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.currentContext = context;
    this.busy.set(false);
    this.notice.set(null);
    const article = this.article();
    this.selection.reset(article ?? undefined);
    this.observation.reset();
    this.basis.set(null);
    this.command.set(null);
    this.countOpen.set(!!article);
    this.uncertain.set(false);
    this.result.set(null);
    this.adjusting.set(null);
    this.adjustment.set(null);
    this.page.set(null);
    this.after.set(null);
    if (context.scope && this.allowed(stockCountGrants.read))
      void this.readPage(null);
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

  protected binName(id: string) {
    const bin = this.locations().find((row) => row.id === id);
    return bin ? `${bin.code} · ${bin.name}` : id;
  }

  protected signed(value: string) {
    const figure = this.format().plain(value);
    return value.startsWith('-') || value === '0' ? figure : `+${figure}`;
  }

  /** In a column of pieces only another unit is named. */
  protected amount(value: string, unit: string) {
    return unit === 'EA' ? value : this.format().quantity(value, unit);
  }

  protected time(value: string) {
    return new Intl.DateTimeFormat(this.preferences.locale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  protected expected(basis: CountBasis) {
    const bucket = basis.stock.buckets.find(
      ({ location_id }) => location_id === basis.stock.location_id,
    );
    return bucket?.physical != null && bucket.reserved != null
      ? { physical: bucket.physical, reserved: bucket.reserved }
      : null;
  }

  protected async readPage(after: string | null) {
    if (!this.allowed(stockCountGrants.read)) return;
    await this.run(async (signal) => {
      this.page.set({ kind: 'loading' });
      const result = await readStockCounts(
        this.warehouseId(),
        after,
        this.api.requestHeaders(),
        signal,
      );
      if (!this.valid(signal)) return;
      this.after.set(after);
      this.page.set(result);
    });
  }

  protected async readBasis() {
    const { bin, sku, revision } = this.selection.getRawValue();
    const item = sku.trim();
    const version = revision.trim();
    // Empty required fields are marked and counted by the form.
    if (blank(bin) || blank(item)) {
      this.notice.set(null);
      return;
    }
    if (
      !this.activeLocations().some(({ id }) => id === bin) ||
      !countSku.test(item) ||
      (version && !warehouseItemRevision.test(version))
    ) {
      this.notice.set({ message: 'warehouseInvalid', tone: 'error' });
      return;
    }
    await this.run(async (signal) => {
      this.notice.set(null);
      this.basis.set(null);
      const result = await readCountBasis(
        this.warehouseId(),
        { sku: item, revision: version || null, location_id: bin },
        this.api.requestHeaders(),
        signal,
      );
      if (!this.valid(signal)) return;
      if (result.kind !== 'ok') {
        this.notice.set({
          message:
            result.kind === 'missing'
              ? 'warehouseMissing'
              : readErrors[result.kind],
          tone: 'error',
        });
        return;
      }
      this.observation.reset();
      this.basis.set({ location_id: bin, value: result.value });
    });
  }

  protected async recordCount() {
    // A second click must not replace the ID a repeat relies on.
    if (this.busy()) return;
    const read = this.basis();
    const snapshot = read?.value.snapshot;
    const { observed, reason } = this.observation.getRawValue();
    const unit = read?.value.stock.unit ?? 'EA';
    const typed = observed.trim();
    // A bin may hold more pieces than are ever typed for one movement.
    const count =
      typedCount(typed, unit, this.preferences.locale()) ??
      (unit === 'EA' ? typed : null);
    if (!read || !snapshot || !this.expected(read.value)) return;
    // Empty required fields are marked and counted by the form.
    if (blank(typed) || blank(reason)) {
      this.notice.set(null);
      return;
    }
    if (!isCountQuantity(count, unit) || !warehouseText(reason.trim())) {
      this.notice.set({
        message: unit === 'EA' ? 'stockCountInvalid' : 'stockInvalidMeasured',
        tone: 'error',
      });
      return;
    }
    this.notice.set(null);
    this.uncertain.set(false);
    this.command.set({
      count_id: crypto.randomUUID(),
      location_id: read.location_id,
      sku: read.value.stock.sku,
      revision: read.value.stock.revision,
      unit,
      snapshot,
      observed_physical: count,
      reason: reason.trim(),
    });
    await this.sendCount();
  }

  protected toggled(open: boolean) {
    this.countOpen.set(open);
  }

  protected editCount() {
    this.command.set(null);
    this.uncertain.set(false);
    this.notice.set(null);
  }

  protected newCount() {
    this.result.set(null);
    this.command.set(null);
    this.basis.set(null);
    this.observation.reset();
    this.notice.set(null);
  }

  private writeNotice(result: Exclude<CountWrite<unknown>, { kind: 'ok' }>) {
    if (result.kind === 'conflict')
      return result.code ? conflictMessages[result.code] : 'warehouseConflict';
    return result.kind === 'missing'
      ? 'warehouseMissing'
      : result.kind === 'denied'
        ? 'stockCountsDenied'
        : result.kind === 'invalid'
          ? 'stockCountInvalid'
          : 'stockCountUncertain';
  }

  protected async sendCount() {
    const body = this.command();
    if (!body || !this.canRecord()) return;
    await this.run(async (signal) => {
      const result = await recordStockCount(
        this.warehouseId(),
        body,
        this.api.requestHeaders(),
        signal,
      );
      if (!this.valid(signal)) return;
      if (result.kind === 'ok') {
        this.uncertain.set(false);
        this.command.set(null);
        this.basis.set(null);
        this.result.set(result.value);
        this.notice.set({
          message: result.created
            ? 'stockCountRecorded'
            : 'stockCountRecordedAgain',
          tone: 'success',
        });
        this.busy.set(false);
        await this.readPage(this.after());
        return;
      }
      const uncertain =
        result.kind === 'failed' || result.kind === 'unavailable';
      this.uncertain.set(uncertain);
      if (!uncertain) {
        this.command.set(null);
        if (result.kind === 'conflict' && result.code === 'stale_snapshot')
          this.basis.set(null);
      }
      this.notice.set({ message: this.writeNotice(result), tone: 'error' });
    });
  }

  protected startAdjustment(count: StockCount) {
    this.adjustment.set(null);
    // The reason of the count usually explains the adjustment, too.
    this.adjustReason.setValue(count.reason);
    this.notice.set(null);
    this.adjusting.set({ count, body: null });
  }

  protected closeAdjustment() {
    this.adjusting.set(null);
    this.adjustment.set(null);
    this.notice.set(null);
  }

  protected async postAdjustment() {
    const adjust = this.adjusting();
    if (!adjust || !this.canReconcile()) return;
    const body = adjust.body ?? {
      movement_id: crypto.randomUUID(),
      reason: this.adjustReason.value.trim(),
    };
    if (!warehouseText(body.reason)) {
      this.notice.set({ message: 'stockCountReasonMissing', tone: 'error' });
      return;
    }
    await this.run(async (signal) => {
      const result = await reconcileStockCount(
        adjust.count,
        body,
        this.api.requestHeaders(),
        signal,
      );
      if (!this.valid(signal)) return;
      if (result.kind === 'ok') {
        this.adjusting.set({ count: adjust.count, body });
        this.adjustment.set(result.value);
        this.notice.set({ message: 'stockCountAdjusted', tone: 'success' });
        if (this.result()?.count_id === adjust.count.count_id)
          this.result.set(null);
        this.stockChanged.emit();
        this.busy.set(false);
        await this.readPage(this.after());
        return;
      }
      const uncertain =
        result.kind === 'failed' || result.kind === 'unavailable';
      // Keep the identical movement for a retry; a refused one starts over.
      this.adjusting.set({
        count: adjust.count,
        body: uncertain ? body : null,
      });
      this.notice.set({ message: this.writeNotice(result), tone: 'error' });
    });
  }
}
