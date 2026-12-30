import { RecordIcon } from './record-icon';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { blank, RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  linkedSignal,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, merge } from 'rxjs';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  LucideClipboardPen,
  LucideListChecks,
  LucidePackageCheck,
} from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmStepperImports } from '@spartan-ng/helm/stepper';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { RecordList, RecordCell } from './record-list';
import { ArticleApi } from './article-api';
import { ArticleNumberField } from './article-number-field';
import { readArticleStock, readStockedRevisions } from './article-stock-api';
import { focusField } from './entry-problem';
import {
  readArticleShelves,
  shelfCode,
  type ArticleShelves,
} from './shelf-api';
import { stockCountGrants } from './stock-count-api';
import { warehouseRoute } from './warehouse-api';
import {
  stockCorrectionGrants,
  stockImportRoute,
} from './master-data-import-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordLayout } from './record-layout';
import { salesOrdersRoute } from './sales-api';
import { readOrderLabels } from './sales-order-labels';
import {
  bookStockCorrection,
  previewStockCorrection,
  readStockCorrections,
  stockRevision,
  stockSku,
  type CorrectionLine,
  type CorrectionOutcome,
  type StockCorrection,
  stockReason,
} from './stock-correction-api';
import { Feedback, PageHeading } from './ui';
import { formatDate, formatInstant, Values } from './values';
import { TypedStockUnit } from './stock-unit';
import { typedCount } from './part-quantity';
import { UnitPipe } from './unit-pipe';

type Field = 'sku' | 'revision' | 'counted' | 'reason';
type Preview =
  | {
      kind:
        'idle' | 'checking' | 'denied' | 'refused' | 'unknown' | 'unavailable';
    }
  | {
      kind: 'ok';
      value: CorrectionOutcome;
      version: string | null;
      command: string;
      reason: string;
      /** Other material revisions of the article that are in stock. */
      others: (string | null)[];
    };
type History =
  | { kind: 'idle' | 'loading' | 'failed' }
  | { kind: 'ok'; sku: string; items: StockCorrection[] };

const fieldError: Record<Field, Message> = {
  sku: 'stockInvalidSku',
  revision: 'stockInvalidRevision',
  counted: 'stockInvalidCounted',
  reason: 'stockInvalidReason',
};
const fieldClass = 'm-0 grid min-w-0 content-start gap-1.5';
const text = () => new FormControl('', { nonNullable: true });

// Stock → Correct stock (ui#408): the counted pieces of one article
// against what Inventory expects, the orders that get or give back pieces,
// then one explicit booking guarded by the expected stock.
@Component({
  selector: 'nabs-stock-correction',
  host: { class: 'block' },
  imports: [
    ArticleNumberField,
    RecordIcon,
    ArticleVersionBadge,
    UnitPipe,
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmCardImports,
    HlmInputImports,
    HlmInputGroupImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    RecordList,
    RecordCell,
    NgTemplateOutlet,
    PageHeading,
    ReactiveFormsModule,
    RecordLayout,
    RouterLink,
    HlmStepperImports,
    HlmBadge,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('stockCorrectionTitle')"
      [description]="t()('stockCorrectionIntro')"
    />
    <nabs-record-layout class="max-w-3xl">
      @if (!canRead()) {
        <nabs-feedback tone="error" [message]="t()('stockCorrectionDenied')" />
      } @else {
        @let state = preview();
        <hlm-stepper
          [label]="t()('stockCorrectionSteps')"
          [step]="step()"
          (selectedIndexChange)="step.set($event)"
        >
          <hlm-step
            [label]="t()('stockStepCount')"
            [icon]="icons.count"
            [completed]="state.kind === 'ok'"
            [editable]="!booked()"
          >
            <section hlmCard aria-labelledby="count-heading">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="count-heading">
                  {{ t()('stockCountHeading') }}
                </h2>
              </div>
              <div hlmCardContent class="@container [overflow-wrap:anywhere]">
                <form
                  class="grid gap-3"
                  novalidate
                  [formGroup]="form"
                  (ngSubmit)="check()"
                >
                  <div
                    class="rounded-md border-s-3 border-primary bg-muted px-3 py-2 text-sm"
                  >
                    <p class="m-0">{{ t()('stockCountScope') }}</p>
                    @if (spread(); as all) {
                      <p class="m-0 mt-1">{{ all.text }}</p>
                      @if (all.warehouse; as id) {
                        <a
                          class="mt-1 inline-block"
                          [routerLink]="[warehouseRoute, id]"
                          [queryParams]="all.query"
                          fragment="warehouse-counts"
                          >{{ t()('stockCountOnePlace') }}</a
                        >
                      }
                    }
                  </div>
                  <div class="grid gap-3 @xl:grid-cols-3">
                    <p class="${fieldClass}">
                      <label hlmLabel for="correction-sku">{{
                        t()('sku')
                      }}</label>
                      <nabs-article-number-field
                        inputId="correction-sku"
                        [control]="form.controls.sku"
                      />
                      @if (invalid('sku')) {
                        <small
                          id="correction-sku-error"
                          class="text-destructive"
                          >{{ t()(fieldError.sku) }}</small
                        >
                      }
                    </p>
                    <p class="${fieldClass}">
                      <label hlmLabel for="correction-revision">{{
                        t()('stockRevision')
                      }}</label>
                      <input
                        hlmInput
                        id="correction-revision"
                        formControlName="revision"
                        autocomplete="off"
                        maxlength="32"
                        [placeholder]="t()('stockNoRevision')"
                        [attr.aria-invalid]="invalid('revision') || null"
                        [aria-describedby]="hint('revision')"
                      />
                      @if (invalid('revision')) {
                        <small
                          id="correction-revision-error"
                          class="text-destructive"
                          >{{ t()(fieldError.revision) }}</small
                        >
                      }
                    </p>
                    <p class="${fieldClass}">
                      <label hlmLabel for="correction-counted">{{
                        t()(
                          unit() === 'EA'
                            ? 'stockCountedPieces'
                            : 'stockCountedMeasure'
                        )
                      }}</label>
                      <hlm-input-group>
                        <input
                          hlmInputGroupInput
                          id="correction-counted"
                          formControlName="counted"
                          [attr.inputmode]="
                            unit() === 'EA' ? 'numeric' : 'decimal'
                          "
                          autocomplete="off"
                          maxlength="11"
                          required
                          [attr.aria-invalid]="invalid('counted') || null"
                          [attr.aria-describedby]="hint('counted')"
                        />
                        @if (unit() !== 'EA') {
                          <hlm-input-group-addon align="inline-end">
                            <span hlmInputGroupText>{{
                              unit() | nabsUnit
                            }}</span>
                          </hlm-input-group-addon>
                        }
                      </hlm-input-group>
                      @if (invalid('counted')) {
                        <small
                          id="correction-counted-error"
                          class="text-destructive"
                          >{{
                            t()(
                              unit() === 'EA'
                                ? fieldError.counted
                                : 'stockInvalidMeasured'
                            )
                          }}</small
                        >
                      }
                    </p>
                  </div>
                  @if (versions().length) {
                    <p class="${fieldClass}">
                      <label hlmLabel for="correction-version">{{
                        t()('stockVersion')
                      }}</label>
                      <hlm-native-select
                        selectId="correction-version"
                        formControlName="version"
                        required
                        aria-describedby="correction-version-hint"
                      >
                        <option hlmNativeSelectOption value="">
                          {{ t()('stockVersionChoose') }}
                        </option>
                        @for (version of versions(); track version.id) {
                          <option hlmNativeSelectOption [value]="version.id">
                            {{ version.label }}
                          </option>
                        }
                      </hlm-native-select>
                      <small
                        id="correction-version-hint"
                        class="text-muted-foreground"
                        >{{ t()('stockVersionHint') }}</small
                      >
                    </p>
                  }
                  <p class="${fieldClass}">
                    <label hlmLabel for="correction-reason">{{
                      t()('stockReason')
                    }}</label>
                    <input
                      hlmInput
                      id="correction-reason"
                      formControlName="reason"
                      autocomplete="off"
                      maxlength="200"
                      required
                      [attr.aria-invalid]="invalid('reason') || null"
                      [aria-describedby]="
                        invalid('reason')
                          ? 'correction-reason-error'
                          : 'correction-reason-hint'
                      "
                    />
                    @if (invalid('reason')) {
                      <small
                        id="correction-reason-error"
                        class="text-destructive"
                        >{{ t()(fieldError.reason) }}</small
                      >
                    } @else {
                      <small
                        id="correction-reason-hint"
                        class="text-muted-foreground"
                        >{{ t()('stockReasonHint') }}</small
                      >
                    }
                  </p>
                  <div class="flex flex-wrap items-center gap-3">
                    <button
                      hlmBtn
                      type="submit"
                      [disabled]="preview().kind === 'checking' || busy()"
                    >
                      <nabs-action-icon action="review" />
                      {{
                        t()(
                          preview().kind === 'checking'
                            ? 'stockChecking'
                            : 'stockCheck'
                        )
                      }}
                    </button>
                    @if (canBook()) {
                      <a
                        hlmBtn
                        variant="link"
                        class="px-0 no-underline"
                        [routerLink]="stockImportRoute"
                        [queryParams]="scopeQuery()"
                        ><nabs-action-icon action="upload" />{{
                          t()('stockImportLink')
                        }}</a
                      >
                    }
                  </div>
                </form>
              </div>
            </section>
            @switch (state.kind) {
              @case ('denied') {
                <nabs-feedback
                  tone="error"
                  [message]="t()('stockCorrectionDenied')"
                />
              }
              @case ('refused') {
                <nabs-feedback tone="error" [message]="t()('stockRefused')" />
              }
              @case ('unknown') {
                <nabs-feedback
                  tone="error"
                  [message]="t()('stockErrorUnknownArticle')"
                />
              }
              @case ('unavailable') {
                <nabs-feedback
                  tone="error"
                  [message]="t()('stockPreviewFailed')"
                />
              }
            }
          </hlm-step>
          <hlm-step
            [label]="t()('stockStepCheck')"
            [icon]="icons.check"
            [completed]="!!booked()"
            [editable]="!booked()"
          >
            @if (!booked()) {
              <ng-container *ngTemplateOutlet="outcomeCard" />
            }
          </hlm-step>
          <hlm-step
            [label]="t()('stockStepResult')"
            [icon]="icons.result"
            [completed]="false"
          >
            @if (booked()) {
              <ng-container *ngTemplateOutlet="outcomeCard" />
            }
          </hlm-step>
        </hlm-stepper>
        <ng-template #outcomeCard>
          @if (state.kind === 'ok') {
            @let outcome = booked() ?? state.value;
            <section hlmCard aria-labelledby="preview-heading">
              <div hlmCardHeader>
                <h2
                  hlmCardTitle
                  id="preview-heading"
                  class="focus:outline-none"
                  tabindex="-1"
                  #previewHeading
                >
                  {{
                    t()(
                      booked() ? 'stockResultHeading' : 'stockPreviewHeading'
                    )
                  }}:
                  <bdi>{{ outcome.sku }}</bdi>
                  <nabs-article-version
                    [label]="outcome.version ?? outcome.revision"
                  />
                </h2>
              </div>
              <div hlmCardContent class="@container [overflow-wrap:anywhere]">
                @if (!booked()) {
                  <p class="mt-0 mb-3">
                    <span hlmBadge variant="outline">{{
                      t()('stockNotBooked')
                    }}</span>
                  </p>
                }
                <dl class="m-0 grid grid-cols-2 gap-3 @xl:grid-cols-4">
                  <div class="grid gap-0.5">
                    <dt class="text-sm text-muted-foreground">
                      {{ t()('stockExpected') }}
                    </dt>
                    <dd class="m-0 text-lg font-semibold tabular-nums">
                      {{ format().quantity(outcome.expected, outcome.unit) }}
                    </dd>
                  </div>
                  <div class="grid gap-0.5">
                    <dt class="text-sm text-muted-foreground">
                      {{ t()('stockCounted') }}
                    </dt>
                    <dd class="m-0 text-lg font-semibold tabular-nums">
                      {{ format().quantity(outcome.counted, outcome.unit) }}
                    </dd>
                  </div>
                  <div class="grid gap-0.5">
                    <dt class="text-sm text-muted-foreground">
                      {{ t()('stockDifference') }}
                    </dt>
                    <dd
                      class="m-0 text-lg font-semibold tabular-nums"
                      [class.text-destructive]="
                        outcome.difference.startsWith('-')
                      "
                    >
                      {{ signed(outcome.difference, outcome.unit) }}
                    </dd>
                  </div>
                  <div class="grid gap-0.5">
                    <dt class="text-sm text-muted-foreground">
                      {{ t()('stockAvailableAfter') }}
                    </dt>
                    <dd class="m-0 text-lg font-semibold tabular-nums">
                      {{ format().quantity(outcome.available, outcome.unit) }}
                    </dd>
                  </div>
                </dl>
                @if (outcome.allocations.length) {
                  <h3 class="mt-4 mb-1 text-sm font-semibold">
                    {{ t()('stockAllocations') }}
                  </h3>
                  <ng-container
                    *ngTemplateOutlet="
                      orders;
                      context: { $implicit: outcome.allocations }
                    "
                  />
                }
                @if (outcome.withdrawals.length) {
                  <h3 class="mt-4 mb-1 text-sm font-semibold">
                    {{ t()('stockWithdrawals') }}
                  </h3>
                  <ng-container
                    *ngTemplateOutlet="
                      orders;
                      context: { $implicit: outcome.withdrawals }
                    "
                  />
                }
                <div class="mt-4 flex flex-wrap items-center gap-3">
                  @if (!booked()) {
                    <div>
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        [disabled]="busy()"
                        (click)="recount()"
                      >
                        <nabs-action-icon action="edit" />
                        {{ t()('stockChangeCount') }}
                      </button>
                    </div>
                  }
                  @if (booked(); as done) {
                    <nabs-feedback
                      class="basis-full"
                      tone="success"
                      [message]="bookedNote(done)"
                    />
                    <div>
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        (click)="another()"
                      >
                        <nabs-action-icon action="create" />
                        {{ t()('stockAnother') }}
                      </button>
                    </div>
                  } @else if (outcome.difference === '0') {
                    <p class="order-first m-0 basis-full text-sm">
                      {{ t()('stockNoChange') }}
                    </p>
                  } @else if (!canBook()) {
                    <p class="order-first m-0 basis-full text-sm">
                      {{ t()('stockBookDenied') }}
                    </p>
                  } @else {
                    @if (state.others.length) {
                      <nabs-feedback
                        class="order-first basis-full"
                        [message]="othersNote(state.others)"
                      />
                    }
                    @if (bookError(); as error) {
                      <nabs-feedback
                        class="order-first basis-full"
                        tone="error"
                        [message]="t()(error)"
                      />
                    }
                    @if (bookError() === 'stockChangedSince') {
                      <div class="ms-auto">
                        <button hlmBtn type="button" (click)="check()">
                          <nabs-action-icon action="retry" />
                          {{ t()('stockCheckAgain') }}
                        </button>
                      </div>
                    } @else {
                      <div class="ms-auto">
                        <button
                          hlmBtn
                          type="button"
                          [disabled]="busy()"
                          (click)="book(state)"
                        >
                          <nabs-action-icon action="confirm" />
                          {{ t()(busy() ? 'stockBooking' : 'stockBook') }}
                        </button>
                      </div>
                    }
                  }
                </div>
              </div>
            </section>
          }
        </ng-template>
        @let past = history();
        @if (past.kind === 'failed') {
          <nabs-feedback tone="error" [message]="t()('stockHistoryFailed')" />
        } @else if (past.kind === 'ok') {
          <section hlmCard aria-labelledby="history-heading">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="history-heading">
                {{ t()('stockHistory') }}: <bdi>{{ past.sku }}</bdi>
              </h2>
            </div>
            <div hlmCardContent class="@container [overflow-wrap:anywhere]">
              @if (!past.items.length) {
                <p class="m-0 text-sm text-muted-foreground">
                  {{ t()('stockHistoryEmpty') }}
                </p>
              } @else {
                <nabs-record-list
                  key="id"
                  [caption]="t()('stockHistory') + ': ' + past.sku"
                  [hideCaption]="true"
                  [rows]="past.items"
                >
                  <ng-template
                    [nabsCellOf]="past.items"
                    [sortValue]="(item) => item.recordedAt"
                    nabsCell="stockDate"
                    [label]="t()('stockDate')"
                    let-item
                  >
                    {{ instant(item.recordedAt) }}
                  </ng-template>
                  <ng-template
                    [nabsCellOf]="past.items"
                    [sortValue]="(item) => +item.difference"
                    nabsCell="stockChange"
                    [label]="t()('stockChange')"
                    let-item
                    numeric
                  >
                    {{ format().quantity(item.expected) }} →
                    {{ format().quantity(item.counted, item.unit) }}
                    <span
                      class="text-muted-foreground"
                      [class.text-destructive]="item.difference.startsWith('-')"
                      >({{ signed(item.difference) }})</span
                    >
                    @if (item.revision || item.version) {
                      <div>
                        <nabs-article-version
                          [label]="item.version ?? item.revision"
                        />
                      </div>
                    }
                  </ng-template>
                  <ng-template
                    [nabsCellOf]="past.items"
                    [sortValue]="(item) => item.reason"
                    nabsCell="stockReason"
                    [label]="t()('stockReason')"
                    let-item
                  >
                    {{ stockReason(t(), item.reason) }}
                  </ng-template>
                  <ng-template
                    [nabsCellOf]="past.items"
                    [sortValue]="(item) => lines(item).length"
                    nabsCell="stockOrders"
                    [label]="t()('stockCorrectionOrders')"
                    let-item
                  >
                    <ng-container
                      *ngTemplateOutlet="
                        orders;
                        context: { $implicit: lines(item) }
                      "
                    />
                  </ng-template>
                </nabs-record-list>
              }
            </div>
          </section>
        }
      }
    </nabs-record-layout>
    <ng-template #orders let-lines>
      @if (lines.length) {
        <ul class="m-0 grid list-none gap-1 p-0 text-sm">
          @for (line of lines; track $index) {
            <li>
              @if (orderLabels().get(line.orderId); as label) {
                <a
                  [routerLink]="[salesOrdersRoute, line.orderId]"
                  [queryParams]="scopeQuery()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="sales-order"
                  />{{ label }}</a
                >
              } @else {
                {{ t()('stockOrderHidden') }}
              }
              · {{ format().quantity(line.quantity, line.unit) }}
              @if (line.deliveryDate) {
                · {{ delivery(line.deliveryDate) }}
              }
            </li>
          }
        </ul>
      }
    </ng-template>
  `,
})
export class StockCorrectionPage {
  protected readonly icons = {
    count: LucideClipboardPen,
    check: LucideListChecks,
    result: LucidePackageCheck,
  };
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  private readonly route = inject(ActivatedRoute);
  protected readonly t = this.preferences.t;
  protected readonly fieldError = fieldError;
  protected readonly stockReason = stockReason;
  protected readonly salesOrdersRoute = salesOrdersRoute;
  protected readonly stockImportRoute = stockImportRoute;
  protected readonly form = new FormGroup({
    sku: text(),
    revision: text(),
    version: text(),
    counted: text(),
    reason: text(),
  });
  protected readonly format = inject(Values).format;
  /** What the article is counted in. */
  private readonly typedUnit = new TypedStockUnit();
  protected readonly unit = this.typedUnit.unit;
  protected readonly warehouseRoute = warehouseRoute;
  /** Where the article lies now: a count is about all of it. */
  private readonly shelves = signal<ArticleShelves | null>(null);
  protected readonly spread = computed(() => {
    const stock = this.shelves();
    if (!stock?.shelves.length) return null;
    const [only, ...more] = stock.shelves;
    return {
      // Where to count, not how much should lie there.
      text: this.t()('stockCountSpread').replace('{places}', () =>
        [
          ...stock.shelves.slice(0, 5).map(shelfCode),
          ...(stock.shelves.length > 5 ? ['…'] : []),
          ...(stock.unshelved ? [this.t()('stockCountUnshelved')] : []),
        ].join(' · '),
      ),
      warehouse: this.permissions().includes(stockCountGrants.record)
        ? stock.warehouseId
        : null,
      query: {
        ...this.scopeQuery(),
        count: this.form.controls.sku.value.trim().toUpperCase(),
        ...(this.form.controls.revision.value.trim()
          ? { revision: this.form.controls.revision.value.trim() }
          : {}),
        ...(more.length ? {} : { place: only.id }),
      },
    };
  });
  protected readonly preview = signal<Preview>({ kind: 'idle' });
  protected readonly booked = signal<StockCorrection | null>(null);
  /** The versions to choose from, once Inventory asks for one. */
  protected readonly versions = signal<{ id: string; label: string }[]>([]);
  protected readonly bookError = signal<Message | null>(null);
  protected readonly busy = signal(false);
  protected readonly history = signal<History>({ kind: 'idle' });
  protected readonly orderLabels = signal<ReadonlyMap<string, string>>(
    new Map(),
  );
  private readonly errors = signal<ReadonlySet<Field>>(new Set());
  private readonly previewHeading =
    viewChild<ElementRef<HTMLElement>>('previewHeading');
  private controller = new AbortController();
  private readonly lifetime = new AbortController();
  private places?: AbortController;

  private readonly permissions = computed(
    () => this.api.grant()?.permissions ?? [],
  );
  protected readonly canRead = computed(() =>
    this.permissions().includes(stockCorrectionGrants.read),
  );
  protected readonly canBook = computed(() =>
    this.permissions().includes(stockCorrectionGrants.write),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );

  /** Counting, checking the difference, the booked result. The person may go
   * back to the count until it is booked. */
  protected readonly step = linkedSignal<number>(() =>
    this.booked() ? 2 : this.preview().kind === 'ok' ? 1 : 0,
  );

  constructor() {
    const query = this.route.snapshot.queryParamMap;
    this.form.patchValue({
      sku: (query.get('sku') ?? '').toUpperCase(),
      revision: query.get('revision') ?? '',
    });
    inject(DestroyRef).onDestroy(() => {
      this.controller.abort();
      this.places?.abort();
      this.lifetime.abort();
    });
    // A changed count needs a new check; the reason does not.
    for (const name of ['sku', 'revision', 'version', 'counted'] as const)
      this.form.controls[name].valueChanges.subscribe(() => {
        if (this.preview().kind !== 'idle' && !this.booked()) this.clear();
      });
    // The versions belong to the article they were read for.
    for (const name of ['sku', 'revision'] as const)
      this.form.controls[name].valueChanges.subscribe(() =>
        this.offerVersions([]),
      );
    this.form.controls.sku.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe((sku) => void this.readUnit(sku.trim().toUpperCase()));
    merge(
      this.form.controls.sku.valueChanges,
      this.form.controls.revision.valueChanges,
    )
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => void this.readShelves());
    // Another company, organization or session starts over.
    effect(() => {
      this.api.scopedContext();
      const canRead = this.canRead();
      untracked(() => {
        this.restart();
        this.offerVersions([]);
        this.orderLabels.set(new Map());
        this.history.set({ kind: 'idle' });
        const sku = this.form.controls.sku.value;
        if (canRead && stockSku.test(sku)) {
          void this.readUnit(sku);
          void this.readShelves();
          this.loadHistory(sku);
        }
      });
    });
  }

  // An empty required field is marked orange and counted by the form.
  protected invalid(field: Field) {
    return this.errors().has(field) && !blank(this.form.getRawValue()[field]);
  }

  protected hint(field: Field) {
    return this.invalid(field) ? `correction-${field}-error` : null;
  }

  private readUnit(sku: string) {
    return this.typedUnit.read(
      sku,
      this.api.requestHeaders(),
      this.lifetime.signal,
    );
  }

  private async readShelves() {
    this.places?.abort();
    this.shelves.set(null);
    const sku = this.form.controls.sku.value.trim().toUpperCase();
    const revision = this.form.controls.revision.value.trim();
    if (!this.canRead() || !stockSku.test(sku)) return;
    const { signal } = (this.places = new AbortController());
    const read = await readArticleShelves(sku, revision || null, {
      headers: this.api.requestHeaders(),
      signal,
    });
    // With several warehouses it would not be clear which one is counted.
    if (!signal.aborted && read.kind === 'ok' && read.value.length === 1)
      this.shelves.set(read.value[0]);
  }

  protected async check() {
    const {
      sku: typed,
      revision,
      version,
      counted,
      reason,
    } = this.form.getRawValue();
    const sku = typed.trim().toUpperCase();
    const errors = new Set<Field>();
    if (!stockSku.test(sku)) errors.add('sku');
    if (revision.trim() && !stockRevision.test(revision.trim()))
      errors.add('revision');
    const amount = typedCount(
      counted,
      await this.readUnit(sku),
      this.preferences.locale(),
    );
    if (amount === null) errors.add('counted');
    if (!reason.trim() || reason.trim().length > 200) errors.add('reason');
    this.errors.set(errors);
    const missing = this.versions().length && !version ? ['version'] : [];
    const [first] = [...errors, ...missing];
    if (first || amount === null) {
      document.getElementById(`correction-${first}`)?.focus();
      return;
    }
    this.restart();
    const controller = this.controller;
    this.preview.set({ kind: 'checking' });
    const result = await previewStockCorrection(
      sku,
      revision.trim() || null,
      version || null,
      amount,
      this.api.requestHeaders(),
      controller.signal,
    );
    if (controller.signal.aborted) return;
    if (
      result.kind === 'refused' &&
      (await this.askVersion(sku, revision.trim() || null, controller.signal))
    )
      return;
    if (result.kind !== 'ok') {
      this.preview.set({
        kind:
          result.kind === 'refused' ||
          result.kind === 'unknown' ||
          result.kind === 'denied'
            ? result.kind
            : 'unavailable',
      });
      return;
    }
    const others = await this.otherRevisions(result.value, controller.signal);
    if (controller.signal.aborted) return;
    this.preview.set({
      kind: 'ok',
      others,
      value: result.value,
      version: version || null,
      command: crypto.randomUUID(),
      reason: reason.trim(),
    });
    this.label([...result.value.allocations, ...result.value.withdrawals]);
    this.loadHistory(sku);
    setTimeout(() => this.previewHeading()?.nativeElement.focus());
  }

  protected async book(state: Extract<Preview, { kind: 'ok' }>) {
    if (this.busy() || !this.canBook()) return;
    const controller = this.controller;
    this.busy.set(true);
    this.bookError.set(null);
    const { value } = state;
    const result = await bookStockCorrection(
      {
        command_id: state.command,
        sku: value.sku,
        product_revision: value.revision,
        version_id: state.version,
        counted: value.counted,
        expected: value.expected,
        unit: value.unit,
        // The reason as typed now; the count stays as checked.
        reason: this.form.controls.reason.value.trim() || state.reason,
      },
      this.api.requestHeaders(),
      controller.signal,
    );
    if (controller.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.booked.set(result.value);
      this.label([...result.value.allocations, ...result.value.withdrawals]);
      this.loadHistory(value.sku);
      setTimeout(() => this.previewHeading()?.nativeElement.focus());
      return;
    }
    this.bookError.set(
      result.kind === 'conflict' || result.kind === 'missing'
        ? 'stockChangedSince'
        : result.kind === 'invalid'
          ? 'stockNothingToBook'
          : result.kind === 'denied'
            ? 'stockBookDenied'
            : 'stockBookLost',
    );
  }

  protected recount() {
    this.step.set(0);
    focusField('correction-counted');
  }

  protected another() {
    this.restart();
    this.form.reset();
    this.history.set({ kind: 'idle' });
    document.getElementById('correction-sku')?.focus();
  }

  protected signed(difference: string, unit?: string) {
    return this.format().signed(difference, unit).replace('-', '−');
  }

  protected instant(at: string) {
    return formatInstant(this.preferences.locale(), at);
  }

  protected delivery(date: string) {
    return this.t()('stockDelivery').replace(
      '{date}',
      formatDate(this.preferences.locale(), date),
    );
  }

  protected bookedNote(correction: StockCorrection) {
    return this.t()('stockBookedOn').replace(
      '{date}',
      this.instant(correction.recordedAt),
    );
  }

  protected lines(item: StockCorrection) {
    return [...item.allocations, ...item.withdrawals];
  }

  /** Where nothing is expected, the pieces may belong to another material
   * revision. */
  private async otherRevisions(
    outcome: CorrectionOutcome,
    signal: AbortSignal,
  ) {
    if (outcome.expected !== '0') return [];
    const stocked = await readStockedRevisions(outcome.sku, {
      headers: this.api.requestHeaders(),
      signal,
    });
    return stocked.kind === 'ok'
      ? stocked.value.filter((revision) => revision !== outcome.revision)
      : [];
  }

  protected othersNote(revisions: (string | null)[]) {
    return this.t()('stockOtherRevisions').replace(
      '{revisions}',
      revisions
        .map((revision) => revision ?? this.t()('stockNoRevision'))
        .join(', '),
    );
  }

  /** True when the check waits for a version, or is no longer wanted. */
  private async askVersion(
    sku: string,
    revision: string | null,
    signal: AbortSignal,
  ) {
    const stock = await readArticleStock(sku, revision, {
      headers: this.api.requestHeaders(),
      signal,
    });
    if (signal.aborted) return true;
    const found = new Map(
      stock.kind === 'ok'
        ? [...stock.value.values()].flatMap(({ rows }) =>
            rows.map(({ id, label }) => [id, { id, label }] as const),
          )
        : [],
    );
    if (found.size < 2 || found.has(this.form.controls.version.value))
      return false;
    this.offerVersions([...found.values()]);
    this.preview.set({ kind: 'idle' });
    setTimeout(() => document.getElementById('correction-version')?.focus());
    return true;
  }

  private offerVersions(versions: { id: string; label: string }[]) {
    this.versions.set(versions);
    this.form.controls.version.setValue('');
  }

  private clear() {
    this.controller.abort();
    this.controller = new AbortController();
    this.preview.set({ kind: 'idle' });
    this.bookError.set(null);
    this.busy.set(false);
  }

  private restart() {
    this.clear();
    this.booked.set(null);
  }

  private loadHistory(sku: string) {
    const controller = this.controller;
    const known = this.history();
    if (known.kind !== 'ok' || known.sku !== sku)
      this.history.set({ kind: 'loading' });
    void readStockCorrections(
      sku,
      this.api.requestHeaders(),
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted) return;
      if (result.kind !== 'ok') {
        this.history.set({ kind: 'failed' });
        return;
      }
      this.history.set({ kind: 'ok', sku, items: result.value });
      this.label(result.value.flatMap((item) => this.lines(item)));
    });
  }

  // Order numbers and customers for the affected Sales orders.
  private label(lines: readonly CorrectionLine[]) {
    const known = this.orderLabels();
    const wanted = lines
      .map((line) => line.orderId)
      .filter((id) => !known.has(id));
    if (!wanted.length) return;
    const controller = this.controller;
    void readOrderLabels(
      wanted,
      this.permissions(),
      this.api.requestHeaders(),
      controller.signal,
    ).then((labels) => {
      if (controller.signal.aborted) return;
      this.orderLabels.update((current) => new Map([...current, ...labels]));
    });
  }
}
