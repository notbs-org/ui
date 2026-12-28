import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleVersionBadge, PartIcon } from './article-version';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { readVersions } from './article-versions-api';
import { exact, quantityInput, typedQuantity } from './part-quantity';
import {
  bomExplorerRoute,
  readBomDetail,
  type BomLine,
} from './bom-explorer-api';
import type { RevisionPin } from './bom-pin';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import { NewRecordActions } from './record-new-actions';
import { recordScopeQuery } from './record-links';
import { RequiredFields } from './required-fields';
import {
  eligibleStockRunBom,
  sameStockRunActuals,
  stockRunCompletion,
  stockRunsRoute,
  type StockRunActuals,
} from './stock-run-api';
import { findArticleBySku } from './supplier-catalog-api';
import { Feedback, PageHeading, StatusLabel } from './ui';
import { Values } from './values';
import { warehousePieces } from './warehouse-api';
import {
  WarehouseBinPicker,
  type WarehouseBinChoice,
} from './warehouse-bin-picker';

/** Asks the page of the run to book it on arrival. */
export const bookOnArrival = { bookStockRun: true };

const pieces = (value = '') =>
  new FormControl(value, {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(warehousePieces)],
  });

// "What have we finished?": the good pieces and what was used for them, both
// proposed from the bill of materials, so only a difference is typed. One
// button reports and books.
@Component({
  selector: 'nabs-stock-run-record',
  imports: [
    ArticleVersionBadge,
    PartIcon,
    RecordLink,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmCardImports,
    HlmInput,
    HlmLabel,
    HlmNativeSelectImports,
    NewRecordActions,
    PageHeading,
    ReactiveFormsModule,
    RequiredFields,
    RouterLink,
    StatusLabel,
    WarehouseBinPicker,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('stockRunRecord')"
      [subtitle]="bom()?.name"
      [crumbs]="crumbs()"
    >
      <a
        [routerLink]="[bomRoute, pin().sku, pin().revision]"
        [queryParams]="scope()"
        >{{ t()('bomRevision') }} · {{ pin().sku }}
        <nabs-article-version [label]="pin().revision"
      /></a>
    </nabs-page-heading>
    @if (bom(); as item) {
      <form
        class="new-record"
        [formGroup]="form"
        novalidate
        [attr.aria-busy]="busy()"
        (ngSubmit)="submit()"
      >
        <div class="main-column">
          <section hlmCard aria-labelledby="run-output">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="run-output">{{ t()('stockRunOutput') }}</h2>
            </div>
            <div hlmCardContent class="fields">
              <div class="field">
                <label hlmLabel for="run-planned">{{
                  t()('stockRunPlanned')
                }}</label>
                <input
                  hlmInput
                  id="run-planned"
                  formControlName="planned"
                  required
                  inputmode="numeric"
                  maxlength="7"
                  autocomplete="off"
                />
              </div>
              <div class="field">
                <label hlmLabel for="run-good">{{ t()('stockRunGood') }}</label>
                <input
                  hlmInput
                  id="run-good"
                  formControlName="good"
                  required
                  inputmode="numeric"
                  maxlength="7"
                  autocomplete="off"
                />
                @if (scrap(); as count) {
                  <nabs-status-label tone="warning">{{
                    t()('stockRunScrap').replace('{count}', '' + count)
                  }}</nabs-status-label>
                }
              </div>
              @if (versions().length > 1) {
                <div class="field">
                  <label hlmLabel for="run-version">{{
                    t()('stockRunVersion')
                  }}</label>
                  <hlm-native-select
                    selectId="run-version"
                    formControlName="version"
                  >
                    @for (version of versions(); track version.id) {
                      <option hlmNativeSelectOption [value]="version.id">
                        {{ version.label }}
                      </option>
                    }
                  </hlm-native-select>
                </div>
              }
            </div>
          </section>
          <section hlmCard aria-labelledby="run-used">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="run-used">{{ t()('stockRunUsed') }}</h2>
              <p hlmCardDescription>{{ t()('stockRunUsedHint') }}</p>
            </div>
            <div hlmCardContent>
              <div class="lines" formArrayName="used">
                <div class="line-head" aria-hidden="true">
                  <span>{{ t()('goodsReceiptArticle') }}</span>
                  <span>{{ t()('stockRunExpected') }}</span>
                  <span>{{ t()('stockRunMeasured') }}</span>
                </div>
                @for (line of item.lines; track line.position; let i = $index) {
                  @let expected = expectations()[i];
                  <div class="line">
                    <div class="min-w-0">
                      <bdi class="block font-medium"
                        ><nabs-part-icon [assembly]="!!line.revision" />{{
                          line.name
                        }}</bdi
                      >
                      <bdi class="font-mono text-xs text-muted-foreground"
                        ><nabs-record-link kind="article" [ref]="line.sku">{{
                          line.sku
                        }}</nabs-record-link
                        ><nabs-article-version [label]="line.revision"
                      /></bdi>
                    </div>
                    <div class="tabular-nums">
                      <span class="planned"
                        >{{ t()('stockRunExpected') }}:
                      </span>
                      {{
                        expected === null
                          ? '–'
                          : format().quantity('' + expected, line.unit)
                      }}
                    </div>
                    <div class="field">
                      <label hlmLabel [for]="'run-used-' + i">{{
                        t()('stockRunUsedOf').replace('{part}', line.name)
                      }}</label>
                      <input
                        hlmInput
                        [id]="'run-used-' + i"
                        [formControlName]="i"
                        required
                        [attr.inputmode]="
                          line.unit === 'EA' ? 'numeric' : 'decimal'
                        "
                        maxlength="11"
                        autocomplete="off"
                        [attr.aria-describedby]="
                          deviation(i) ? 'run-deviation-' + i : null
                        "
                      />
                      @if (deviation(i); as text) {
                        <nabs-status-label
                          [id]="'run-deviation-' + i"
                          tone="warning"
                          >{{ text }}</nabs-status-label
                        >
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          </section>
        </div>
        <div class="side-column">
          <section hlmCard aria-labelledby="run-place">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="run-place">{{ t()('stockRunBin') }}</h2>
              <p hlmCardDescription>{{ t()('stockRunBinHint') }}</p>
            </div>
            <div hlmCardContent>
              <nabs-warehouse-bin-picker
                [headers]="headers()"
                warehouseLabel="stockRunWarehouse"
                binLabel="stockRunBin"
                [disabled]="busy() || !!attempt()"
                (selected)="bin.set($event)"
              />
            </div>
          </section>
        </div>
        <nabs-new-actions
          class="action-bar"
          icon="finish"
          [label]="t()(attempt() ? 'stockRunReplay' : 'stockRunFinish')"
          [busy]="busy()"
          [message]="notice() ? t()(notice()!) : ''"
          [cancelRoute]="[runs]"
          [cancelQuery]="scope()"
        />
      </form>
    } @else if (basis.isLoading()) {
      <nabs-feedback [message]="t()('busy')" />
    } @else if (basis.value(); as result) {
      <nabs-feedback
        tone="error"
        [message]="
          t()('message' in result ? result.message : 'stockRunIneligible')
        "
      />
      <button hlmBtn variant="outline" type="button" (click)="basis.reload()">
        <nabs-action-icon action="retry" />
        {{ t()('bomReadAgain') }}
      </button>
    }
  `,
  styleUrl: './record-new.css',
  styles: `
    .lines {
      --line-columns: minmax(0, 1.4fr) 6rem minmax(0, 1fr);
    }
    /* The column has a heading on a wide page. */
    @container (min-width: 36rem) {
      .planned {
        display: none;
      }
    }
  `,
})
export class StockRunRecord {
  readonly pin = input.required<RevisionPin>();
  /** The pieces asked for on the page before. */
  readonly quantity = input('1');
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly lifetime = new AbortController();
  private readonly context = this.api.scopedContext();
  protected readonly t = inject(Preferences).t;
  private readonly locale = inject(Preferences).locale;
  protected readonly format = inject(Values).format;
  protected readonly headers = computed(() => this.api.requestHeaders());
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  protected readonly runs = stockRunsRoute;
  protected readonly bomRoute = bomExplorerRoute;
  protected readonly crumbs = computed(() => [
    {
      label: 'stockRuns' as const,
      route: this.runs,
      queryParams: this.scope(),
    },
  ]);
  protected readonly basis = resource({
    params: () => ({ pin: this.pin(), headers: this.headers() }),
    loader: ({ params, abortSignal: signal }) =>
      readBomDetail(
        {
          headers: params.headers,
          signal,
          current: () => this.current(),
        },
        params.pin,
      ),
  });
  protected readonly bom = computed(() => {
    const result = this.basis.value();
    return result && 'value' in result && eligibleStockRunBom(result.value)
      ? result.value
      : null;
  });
  /** What was built, newest first; the person is asked when there are several. */
  private readonly released = resource({
    params: () => {
      const bom = this.bom();
      return bom ? { sku: bom.sku, headers: this.headers() } : undefined;
    },
    loader: async ({ params: { sku, headers }, abortSignal: signal }) => {
      const found = await findArticleBySku(sku, headers, signal);
      if (found.kind !== 'found') return null;
      const read = await readVersions(found.article.id, headers, signal);
      return read.kind === 'ok' ? read.value : null;
    },
  });
  protected readonly versions = computed(() =>
    (this.released.value()?.items ?? []).filter(
      (version) => version.state !== 'draft',
    ),
  );
  private readonly version = new FormControl('', { nonNullable: true });
  private readonly planned = pieces();
  private readonly good = pieces();
  private readonly used = new FormArray<FormControl<string>>([]);
  protected readonly form = new FormGroup({
    planned: this.planned,
    good: this.good,
    version: this.version,
    used: this.used,
  });
  private readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  protected readonly bin = signal<WarehouseBinChoice | null>(null);
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  /** Sent, but the answer was lost: only the same command is repeated. */
  protected readonly attempt = signal<{
    id: string;
    actuals: StockRunActuals;
  } | null>(null);
  protected readonly expectations = computed(() => {
    const planned = this.values().planned ?? '';
    return (this.bom()?.lines ?? []).map((line) =>
      warehousePieces.test(planned)
        ? exact(Number(line.quantity) * Number(planned))
        : null,
    );
  });
  protected readonly scrap = computed(() => {
    const { planned = '', good = '' } = this.values();
    return warehousePieces.test(planned) && warehousePieces.test(good)
      ? Math.max(0, Number(planned) - Number(good))
      : 0;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect(() => {
      const bom = this.bom();
      const quantity = this.quantity();
      untracked(() => {
        this.used.clear({ emitEvent: false });
        for (const line of bom?.lines ?? [])
          this.used.push(this.usedField(line));
        this.form.markAsPristine();
        this.planned.setValue(quantity);
        this.propose();
      });
    });
    effect(() => {
      const current = this.released.value()?.currentId;
      if (current && this.version.pristine) this.version.setValue(current);
    });
    this.planned.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.propose());
  }

  private usedField({ unit }: BomLine) {
    return new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        ({ value }) =>
          typedQuantity(value, unit, this.locale()) ? null : { pattern: true },
      ],
    });
  }

  /** What the bill of materials says, in every field nobody has typed in. */
  private propose() {
    const planned = this.planned.value;
    if (!warehousePieces.test(planned)) return;
    if (this.good.pristine) this.good.setValue(planned);
    this.bom()?.lines.forEach((line, index) => {
      const control = this.used.at(index);
      if (control.pristine)
        control.setValue(
          quantityInput(
            String(exact(Number(line.quantity) * Number(planned))),
            this.locale(),
          ),
        );
    });
  }

  protected deviation(index: number) {
    const expected = this.expectations()[index];
    const line = this.bom()?.lines[index];
    const used = line
      ? typedQuantity(
          this.values().used?.[index] ?? '',
          line.unit,
          this.locale(),
        )
      : null;
    if (!line || expected === null || used === null) return null;
    const difference = exact(Number(used) - expected);
    return difference
      ? this.t()(difference > 0 ? 'stockRunMore' : 'stockRunLess').replace(
          '{count}',
          this.format().quantity(
            String(Math.abs(difference)),
            line.unit === 'EA' ? undefined : line.unit,
          ),
        )
      : null;
  }

  protected async submit() {
    const bom = this.bom();
    if (!bom || this.busy() || !this.current()) return;
    const attempt = this.attempt() ?? this.prepare();
    if (!attempt) return;
    this.busy.set(true);
    this.notice.set('busy');
    this.form.disable({ emitEvent: false });
    const result = await stockRunCompletion(
      attempt.id,
      this.headers(),
      this.lifetime.signal,
      attempt.actuals,
    );
    if (!this.current()) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      if (!sameStockRunActuals(attempt.actuals, result.value)) {
        this.notice.set('stockRunReadFailed');
        return;
      }
      await this.router.navigate([this.runs, attempt.id], {
        queryParams: this.scope(),
        state: bookOnArrival,
        replaceUrl: true,
      });
      return;
    }
    if (result.kind === 'failed' || result.kind === 'unavailable') {
      this.attempt.set(attempt);
      this.notice.set('stockRunUncertain');
      return;
    }
    this.attempt.set(null);
    this.form.enable({ emitEvent: false });
    // A version may have been released in between.
    this.released.reload();
    this.notice.set(
      result.kind === 'denied'
        ? 'stockRunDenied'
        : result.kind === 'conflict'
          ? 'stockRunRecordConflict'
          : 'stockRunRejected',
    );
  }

  private prepare() {
    const bom = this.bom();
    const chosen = this.bin();
    const { planned, good, used, version } = this.form.getRawValue();
    // Empty required fields are marked and counted by the form.
    if ([planned, good, ...used].some((value) => !value.trim())) {
      this.notice.set(null);
      return null;
    }
    if (!bom || this.form.invalid || Number(good) > Number(planned)) {
      this.notice.set('stockRunInvalidActuals');
      return null;
    }
    if (!chosen) {
      this.notice.set('stockRunNoBin');
      return null;
    }
    const actuals: StockRunActuals = {
      ...chosen.bin,
      sku: bom.sku,
      revision: bom.revision,
      bom_version: bom.version,
      unit: 'EA',
      planned_output: planned,
      good_output: good,
      unexplained_shortfall: String(Number(planned) - Number(good)),
      inputs: bom.lines.map((line, index) => ({
        sku: line.sku,
        revision: line.revision ?? null,
        quantity: typedQuantity(used[index], line.unit, this.locale()) ?? '',
        unit: line.unit,
      })),
      ...(this.versions().length > 1 && version
        ? { article_version_id: version }
        : {}),
    };
    return { id: crypto.randomUUID(), actuals };
  }

  private current() {
    return (
      !this.lifetime.signal.aborted &&
      this.context === this.api.scopedContext() &&
      this.api.credentialStillCurrent()
    );
  }
}
