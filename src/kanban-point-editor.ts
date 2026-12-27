import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { ActionIcon } from './action-icon';
import { ArticleNumberField } from './article-number-field';
import { blank, RequiredFields } from './required-fields';
import {
  Component,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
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
import {
  warehouseItemRevision,
  warehousePieces,
  warehouseSku,
} from './warehouse-api';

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
    HlmInput,
    HlmButton,
    HlmCheckbox,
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
            <div class="field">
              <label hlmLabel for="kanban-revision">{{
                t()('stockRevision')
              }}</label>
              <input
                hlmInput
                id="kanban-revision"
                formControlName="revision"
                maxlength="32"
                autocomplete="off"
                required
              />
            </div>
            <div class="field">
              <label hlmLabel for="kanban-quantity">{{
                t()('kanbanContainer')
              }}</label>
              <input
                hlmInput
                id="kanban-quantity"
                formControlName="quantity"
                inputmode="numeric"
                maxlength="7"
                autocomplete="off"
                required
              />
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
        <button hlmBtn type="submit" #reviewTrigger>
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
  protected readonly t = inject(Preferences).t;
  protected readonly source = signal<WarehouseBinChoice | null>(null);
  protected readonly destination = signal<WarehouseBinChoice | null>(null);
  protected readonly problem = signal<Message | null>(null);
  protected readonly form = new FormGroup({
    sku: new FormControl('', { nonNullable: true }),
    revision: new FormControl('', { nonNullable: true }),
    quantity: new FormControl('', { nonNullable: true }),
    active: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit() {
    const point = this.point();
    if (!point) return;
    this.source.set(this.initialSource() ?? null);
    this.destination.set(this.initialDestination() ?? null);
    const { sku, revision, container_quantity } = point.terms;
    this.form.setValue({
      sku,
      revision,
      quantity: container_quantity,
      active: point.active,
    });
  }

  protected review() {
    const point = this.point();
    const input = this.form.getRawValue();
    const { active } = input;
    this.problem.set(null);
    // Empty required fields are marked and counted by the form.
    if ([input.sku, input.revision, input.quantity].some(blank)) return;
    const sku = input.sku.trim().toUpperCase();
    const revision = input.revision.trim();
    const quantity = input.quantity.trim();
    const source = active ? this.source() : this.initialSource();
    const destination = active ? this.destination() : this.initialDestination();
    const terms =
      !active && point
        ? point.terms
        : decodeTerms({
            source: source?.bin,
            destination: destination?.bin,
            sku,
            revision,
            unit: 'EA',
            container_quantity: quantity,
          });
    if (terms && source && destination) {
      this.reviewed.emit({
        body: { expected_revision: point?.revision ?? 0, active, terms },
        sourceLabel: source.label,
        destinationLabel: destination.label,
      });
      return;
    }
    this.problem.set(
      !warehouseSku.test(sku)
        ? 'stockInvalidSku'
        : !warehouseItemRevision.test(revision)
          ? 'kanbanInvalidRevision'
          : !warehousePieces.test(quantity)
            ? 'kanbanInvalidContainer'
            : source && destination && sameBin(source.bin, destination.bin)
              ? 'kanbanSameBin'
              : 'kanbanChooseBins',
    );
  }

  focusReview() {
    this.reviewTrigger().nativeElement.focus();
  }
}
