import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { ArticleNumberField } from './article-number-field';
import { blank, RequiredFields } from './required-fields';
import {
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { readStockedRevisions } from './article-stock-api';
import {
  decodeTerms,
  sameBin,
  type KanbanPoint,
  type KanbanSetup,
} from './kanban-api';
import type { Message } from './messages';
import {
  WarehouseBinPicker,
  type WarehouseBinChoice,
} from './warehouse-bin-picker';
import { Preferences } from './preferences';
import { Feedback } from './ui';
import { typedQuantity, quantityInput } from './part-quantity';
import { TypedStockUnit } from './stock-unit';
import { UnitPipe } from './unit-pipe';
import { warehouseSku } from './warehouse-api';

export interface PointReview {
  body: KanbanSetup;
  sourceLabel: string;
  destinationLabel: string;
}

@Component({
  selector: 'nabs-kanban-point-editor',
  imports: [
    ArticleNumberField,
    HlmCardImports,
    HlmLabel,
    HlmInputGroupImports,
    UnitPipe,
    HlmButton,
    HlmCheckbox,
    HlmNativeSelectImports,
    RequiredFields,
    ActionIcon,
    Feedback,
    WarehouseBinPicker,
    ReactiveFormsModule,
  ],
  template: `
    <form
      class="new-record"
      [formGroup]="form"
      novalidate
      aria-labelledby="kanban-setup"
      (ngSubmit)="review()"
    >
      <div class="main-column">
        <section hlmCard aria-labelledby="kanban-setup">
          <div hlmCardHeader>
            <h2 hlmCardTitle id="kanban-setup">
              {{ t()(point() ? 'kanbanEdit' : 'kanbanNew') }}
            </h2>
            @if (point()) {
              <p hlmCardDescription>{{ t()('kanbanPointChange') }}</p>
            }
          </div>
          <fieldset
            hlmCardContent
            class="fields"
            [disabled]="!form.controls.active.value"
          >
            <div class="field">
              <label hlmLabel for="kanban-sku">{{ t()('warehouseSku') }}</label>
              <nabs-article-number-field
                inputId="kanban-sku"
                [control]="form.controls.sku"
                [disabled]="!form.controls.active.value"
              />
            </div>
            @if (stocked(); as versions) {
              <div class="field">
                <label hlmLabel for="kanban-revision">{{
                  t()('kanbanVersion')
                }}</label>
                <hlm-native-select
                  class="block"
                  selectId="kanban-revision"
                  formControlName="revision"
                >
                  @for (version of versions; track version) {
                    <option hlmNativeSelectOption [value]="version ?? ''">
                      {{ version ?? t()('kanbanNoVersion') }}
                    </option>
                  }
                </hlm-native-select>
                <small>{{ t()('kanbanVersionHint') }}</small>
              </div>
            }
            <div class="field">
              <label hlmLabel for="kanban-quantity">{{
                t()('kanbanContainer')
              }}</label>
              <hlm-input-group>
                <input
                  hlmInputGroupInput
                  id="kanban-quantity"
                  formControlName="quantity"
                  [attr.inputmode]="unit() === 'EA' ? 'numeric' : 'decimal'"
                  maxlength="11"
                  autocomplete="off"
                  required
                />
                @if (unit() !== 'EA') {
                  <hlm-input-group-addon align="inline-end">
                    <span hlmInputGroupText>{{ unit() | nabsUnit }}</span>
                  </hlm-input-group-addon>
                }
              </hlm-input-group>
            </div>
          </fieldset>
        </section>
        <section hlmCard aria-labelledby="kanban-bins">
          <div hlmCardHeader>
            <h2 hlmCardTitle id="kanban-bins">{{ t()('kanbanBins') }}</h2>
          </div>
          <div hlmCardContent class="fields">
            <div class="field">
              @if (initialSource(); as bin) {
                <small>{{ t()('kanbanCurrentBin') }}: {{ bin.label }}</small>
              }
              <nabs-warehouse-bin-picker
                [headers]="headers()"
                warehouseLabel="kanbanSourceWarehouse"
                binLabel="kanbanSource"
                [disabled]="!form.controls.active.value"
                (selected)="source.set($event ?? initialSource() ?? null)"
              />
            </div>
            <div class="field">
              @if (initialDestination(); as bin) {
                <small>{{ t()('kanbanCurrentBin') }}: {{ bin.label }}</small>
              }
              <nabs-warehouse-bin-picker
                [headers]="headers()"
                warehouseLabel="kanbanDestinationWarehouse"
                binLabel="kanbanDestination"
                [disabled]="!form.controls.active.value"
                (selected)="
                  destination.set($event ?? initialDestination() ?? null)
                "
              />
            </div>
          </div>
        </section>
      </div>
      <div class="side-column">
        @if (point()) {
          <section hlmCard aria-labelledby="kanban-state">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="kanban-state">{{ t()('kanbanPoint') }}</h2>
            </div>
            <div hlmCardContent>
              <label hlmLabel class="leading-normal"
                ><hlm-checkbox formControlName="active" />
                {{ t()('kanbanPointActive') }}</label
              >
            </div>
          </section>
        }
        <section hlmCard aria-labelledby="kanban-next">
          <div hlmCardHeader>
            <h2 hlmCardTitle id="kanban-next">{{ t()('purchaseNewNext') }}</h2>
          </div>
          <div hlmCardContent>
            <small>{{ t()('kanbanNext') }}</small>
          </div>
        </section>
      </div>
      <div class="action-bar">
        <button hlmBtn type="submit" [disabled]="checking()" #reviewTrigger>
          <nabs-action-icon action="review" />
          {{ t()('kanbanReviewPoint') }}
        </button>
        <nabs-feedback
          tone="error"
          [message]="problem() ? t()(problem()!) : ''"
        />
        <button
          hlmBtn
          variant="outline"
          type="button"
          class="cancel"
          (click)="dismissed.emit()"
        >
          <nabs-action-icon action="cancel" />
          {{ t()('cancel') }}
        </button>
      </div>
    </form>
  `,
  styleUrl: './record-new.css',
})
export class KanbanPointEditor implements OnInit {
  readonly headers = input.required<Record<string, string>>();
  readonly point = input<KanbanPoint>();
  readonly initialSource = input<WarehouseBinChoice>();
  readonly initialDestination = input<WarehouseBinChoice>();
  readonly reviewed = output<PointReview>();
  readonly dismissed = output<void>();
  private readonly reviewTrigger =
    viewChild.required<ElementRef<HTMLButtonElement>>('reviewTrigger');
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly typedUnit = new TypedStockUnit();
  protected readonly unit = this.typedUnit.unit;
  protected readonly source = signal<WarehouseBinChoice | null>(null);
  protected readonly destination = signal<WarehouseBinChoice | null>(null);
  protected readonly problem = signal<Message | null>(null);
  protected readonly checking = signal(false);
  /** Offered only when the article lies in stock in several versions. */
  protected readonly stocked = signal<(string | null)[] | null>(null);
  private readonly reading = new AbortController();
  protected readonly form = new FormGroup({
    sku: new FormControl('', { nonNullable: true }),
    revision: new FormControl('', { nonNullable: true }),
    quantity: new FormControl('', { nonNullable: true }),
    active: new FormControl(true, { nonNullable: true }),
  });

  constructor() {
    this.form.controls.sku.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((sku) => {
        const terms = this.point()?.terms;
        this.stocked.set(null);
        this.form.controls.revision.setValue(
          sku === terms?.sku ? (terms.revision ?? '') : '',
        );
      });
    this.form.controls.sku.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe((sku) => void this.readUnit(sku));
    inject(DestroyRef).onDestroy(() => this.reading.abort());
  }

  private readUnit(sku: string) {
    return this.typedUnit.read(
      sku.trim().toUpperCase(),
      this.headers(),
      this.reading.signal,
    );
  }

  ngOnInit() {
    const point = this.point();
    if (!point) return;
    this.source.set(this.initialSource() ?? null);
    this.destination.set(this.initialDestination() ?? null);
    const { sku, revision, unit, container_quantity } = point.terms;
    this.unit.set(unit);
    this.form.setValue({
      sku,
      revision: revision ?? '',
      quantity: quantityInput(container_quantity, this.preferences.locale()),
      active: point.active,
    });
  }

  /** The version a container is filled with is the one in stock. Null when
   * the person has to choose between several, or nothing could be read. */
  private async version(sku: string): Promise<{ label: string | null } | null> {
    const terms = this.point()?.terms;
    if (sku === terms?.sku) return { label: terms.revision };
    if (this.stocked())
      return { label: this.form.controls.revision.value || null };
    this.checking.set(true);
    const found = await readStockedRevisions(sku, {
      headers: this.headers(),
      signal: this.reading.signal,
    });
    this.checking.set(false);
    if (this.reading.signal.aborted) return null;
    if (found.kind === 'unavailable') {
      this.problem.set('unavailable');
      return null;
    }
    const versions = found.kind === 'ok' ? found.value : [];
    if (versions.length < 2) return { label: versions[0] ?? null };
    this.form.controls.revision.setValue(versions[0] ?? '');
    this.stocked.set(versions);
    this.problem.set('kanbanChooseVersion');
    return null;
  }

  protected async review() {
    if (this.checking()) return;
    const point = this.point();
    const input = this.form.getRawValue();
    const { active } = input;
    this.problem.set(null);
    // Empty required fields are marked and counted by the form.
    if ([input.sku, input.quantity].some(blank)) return;
    const sku = input.sku.trim().toUpperCase();
    const unit =
      sku === point?.terms.sku ? point.terms.unit : await this.readUnit(sku);
    const quantity = typedQuantity(
      input.quantity,
      unit,
      this.preferences.locale(),
    );
    const source = active ? this.source() : this.initialSource();
    const destination = active ? this.destination() : this.initialDestination();
    const problem = !warehouseSku.test(sku)
      ? 'stockInvalidSku'
      : quantity === null
        ? unit === 'EA'
          ? 'kanbanInvalidContainer'
          : 'kanbanInvalidMeasure'
        : !source || !destination
          ? 'kanbanChooseBins'
          : sameBin(source.bin, destination.bin)
            ? 'kanbanSameBin'
            : null;
    if (problem || !source || !destination) {
      this.problem.set(problem);
      return;
    }
    let terms = !active && point ? point.terms : null;
    if (!terms) {
      const version = await this.version(sku);
      if (!version) return;
      terms = decodeTerms({
        source: source.bin,
        destination: destination.bin,
        sku,
        revision: version.label,
        unit,
        container_quantity: quantity,
      });
    }
    if (!terms) {
      this.problem.set('unavailable');
      return;
    }
    this.reviewed.emit({
      body: { expected_revision: point?.revision ?? 0, active, terms },
      sourceLabel: source.label,
      destinationLabel: destination.label,
    });
  }

  focusReview() {
    this.reviewTrigger().nativeElement.focus();
  }
}
