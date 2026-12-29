import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  LucideBoxes,
  LucideCalculator,
  LucideFactory,
  LucideFileText,
  LucideTruck,
} from '@lucide/angular';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmEmptyImports } from '@spartan-ng/helm/empty';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  calculationGrants,
  calculationInput,
  emptyCalculation,
  readCalculation,
  readCalculationPdf,
  readPriceChanges,
  recalculate,
  saveCalculation,
  writeOffer,
  type Calculation,
  type CalculationChanges,
  type CalculationInput,
  type CalculationPackage,
  type Cost,
  type CostInput,
} from './calculation-api';
import { CalculationAssistant } from './calculation-assistant';
import { offerExport } from './table-export';
import { CalculationCostDialog } from './calculation-cost-dialog';
import { CalculationCopyDialog } from './calculation-copy-dialog';
import { calculationsRoute } from './calculation-list-api';
import { typedEur } from './calculation-form';
import { RecordLink } from './record-link';
import { firstCost } from './calculation-source';
import {
  CalculationPackageDialog,
  type PackageFacts,
} from './calculation-package-dialog';
import type { Message } from './messages';
import { openPdfBlob } from './owner-pdf';
import type { OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import { RecordLayout } from './record-layout';
import { TaskNavigator, type WorkTask } from './task-navigator';
import { bomExplorerRoute } from './bom-explorer-api';
import { recordScopeQuery } from './record-links';
import { refusalText } from './refusal';
import { QuotationCustomer } from './quotation-customer';
import {
  quotationGrants,
  setQuotationHeading,
  type Quotation,
} from './sales-quotation-api';
import { Feedback } from './ui';
import { CompanyFunctionsSetting } from './company-functions';
import { workloadGrants, workloadRoute } from './workload-api';
import { Values } from './values';
import { shownDecimal, typedDecimal } from './typed-number';

type State =
  | { kind: 'busy' | 'none' | 'denied' | 'unavailable' }
  | { kind: 'ready'; calculation: Calculation };

/** The internal calculation of a quotation: packages with their costs, the
 * costs of the whole project and the way to the price. Every change is saved
 * at once and comes back computed by Sales. */
@Component({
  selector: 'nabs-quotation-calculation',
  imports: [
    LucideFactory,
    ArticleVersionBadge,
    RouterLink,
    HlmTooltip,
    ActionIcon,
    CalculationAssistant,
    CalculationCopyDialog,
    CalculationCostDialog,
    CalculationPackageDialog,
    RecordLink,
    Feedback,
    HlmAlertImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmCardImports,
    HlmDialogImports,
    HlmEmptyImports,
    HlmInputGroupImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmTableImports,
    NgTemplateOutlet,
    QuotationCustomer,
    ReactiveFormsModule,
    RecordLayout,
    TaskNavigator,
  ],
  template: `
    @let state = result();
    @switch (state.kind) {
      @case ('busy') {
        <nabs-feedback [message]="t()('busy')" />
      }
      @case ('denied') {
        <nabs-feedback tone="error" [message]="t()('calcDenied')" />
      }
      @case ('unavailable') {
        <nabs-feedback tone="error" [message]="t()('calcUnavailable')" />
        <button hlmBtn variant="outline" type="button" (click)="reload()">
          <nabs-action-icon action="retry" />
          {{ t()('calcRetry') }}
        </button>
      }
      @case ('none') {
        <section hlmEmpty class="rounded-lg border bg-card">
          <div hlmEmptyHeader>
            <h2 hlmEmptyTitle>{{ t()('calcStartEmpty') }}</h2>
            <p hlmEmptyDescription>
              {{ t()(mayStart() ? 'calcStartHelp' : 'calcNoneForVersion') }}
            </p>
          </div>
          @if (mayStart()) {
            <div hlmEmptyContent>
              <button
                hlmBtn
                type="button"
                [disabled]="saving()"
                (click)="start()"
              >
                <nabs-action-icon action="calculate" />
                {{ t()('calcStart') }}
              </button>
              <nabs-feedback tone="error" [message]="notice() ?? ''" />
            </div>
          }
        </section>
      }
      @case ('ready') {
        @let saved = state.calculation;
        <nabs-record-layout roomy>
          <nabs-task-navigator
            aside
            id="calculation-tasks"
            [label]="t()('recordTasks')"
            [tasks]="tasks()"
            [current]="currentTask()"
          />
          <div class="new-record">
            <div class="main-column">
              <dl
                class="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 [&_dt]:text-muted-foreground"
              >
                <dt class="self-end leading-(--control)">
                  {{ t()('customer') }}
                </dt>
                <dd class="m-0">
                  <nabs-quotation-customer
                    fieldId="calculation-customer"
                    [quotation]="quotation()"
                    [locked]="saving()"
                    (changed)="addressed.emit($event)"
                  />
                </dd>
                @if (editable() && mayOffer()) {
                  <dt>
                    <label
                      hlmLabel
                      class="font-normal"
                      for="calculation-subject"
                      >{{ t()('quotationSubjectShort') }}</label
                    >
                  </dt>
                  <dd class="m-0">
                    <input
                      hlmInput
                      id="calculation-subject"
                      class="max-w-md"
                      [value]="subject() ?? ''"
                      maxlength="80"
                      autocomplete="off"
                      #field
                      (change)="rename(field)"
                      (keydown.enter)="field.blur()"
                    />
                  </dd>
                } @else if (subject(); as subject) {
                  <dt>{{ t()('quotationSubjectShort') }}</dt>
                  <dd class="m-0 [overflow-wrap:anywhere]">{{ subject }}</dd>
                }
              </dl>
              @if (priceChanges(); as changes) {
                <hlm-alert role="status">
                  <h2 hlmAlertTitle>{{ t()('calcPricesChanged') }}</h2>
                  <div hlmAlertDescription class="grid gap-2">
                    <ul class="m-0 grid gap-1 p-0 ps-4">
                      @for (change of changes.costs; track change.id) {
                        <li>
                          {{ change.name }}:
                          {{ amountOf(change.before?.cost) }} →
                          {{ amountOf(change.after?.cost) }}
                        </li>
                      }
                    </ul>
                    <p class="m-0">
                      {{
                        t()('calcPricesChangedTotal')
                          .replace('{after}', eur(changes.after.price))
                          .replace('{before}', eur(changes.before.price))
                      }}
                    </p>
                    <div class="flex flex-wrap gap-2">
                      <button
                        hlmBtn
                        type="button"
                        size="sm"
                        [disabled]="saving()"
                        (click)="refresh(saved)"
                      >
                        <nabs-action-icon action="retry" />
                        {{ t()('calcRecalculate') }}
                      </button>
                      <button
                        hlmBtn
                        type="button"
                        size="sm"
                        variant="ghost"
                        (click)="priceChanges.set(null)"
                      >
                        <nabs-action-icon action="cancel" />
                        {{ t()('calcKeepPrices') }}
                      </button>
                    </div>
                  </div>
                </hlm-alert>
              }
              @if (saved.template) {
                <nabs-feedback [message]="t()('calculationTemplateNote')" />
              }
              @if (saved.frozen) {
                <nabs-feedback
                  [message]="
                    t()('calcFrozen').replace('{version}', '' + saved.version)
                  "
                />
              }
              <section hlmCard aria-labelledby="calculation-packages">
                <div hlmCardHeader class="card-head">
                  <h2 hlmCardTitle id="calculation-packages">
                    {{ t()('calcPackages') }}
                    <span
                      hlmBadge
                      variant="outline"
                      class="ms-2 align-middle"
                      >{{ t()('calcInternal') }}</span
                    >
                  </h2>
                  @if (editable()) {
                    <button
                      hlmBtn
                      type="button"
                      variant="outline"
                      size="sm"
                      [disabled]="saving()"
                      data-step="package"
                      (click)="packageDialog()?.open(null)"
                    >
                      <nabs-action-icon action="create" />
                      {{ t()('calcAddPackage') }}
                    </button>
                  }
                </div>
                <div hlmCardContent>
                  @if (saved.packages.length) {
                    <div hlmTableContainer>
                      <table hlmTable>
                        <thead hlmTHead>
                          <tr hlmTr>
                            <th hlmTh scope="col">{{ t()('calcPackage') }}</th>
                            <th hlmTh scope="col" class="wide-only text-end">
                              {{ t()('calcMaterial') }}
                            </th>
                            <th hlmTh scope="col" class="wide-only text-end">
                              {{ t()('calcLabour') }}
                            </th>
                            <th hlmTh scope="col" class="wide-only text-end">
                              {{ t()('calcShare') }}
                            </th>
                            <th hlmTh scope="col" class="text-end">
                              {{ t()('calcPrice') }}
                            </th>
                          </tr>
                        </thead>
                        <tbody hlmTBody>
                          @for (
                            item of saved.packages;
                            track item.id;
                            let first = $first
                          ) {
                            @let open = expanded().has(item.id);
                            <tr hlmTr>
                              <th
                                hlmTh
                                scope="row"
                                class="h-auto py-1.5 font-medium whitespace-normal"
                              >
                                <button
                                  hlmBtn
                                  type="button"
                                  variant="ghost"
                                  class="h-auto min-h-(--control) max-w-full justify-start px-1 text-start whitespace-normal"
                                  [attr.aria-expanded]="open"
                                  [attr.aria-label]="
                                    t()(
                                      open ? 'calcCollapse' : 'calcExpand'
                                    ).replace('{package}', item.title)
                                  "
                                  (click)="toggle(item.id)"
                                >
                                  <nabs-action-icon
                                    [action]="open ? 'collapse' : 'expand'"
                                  />
                                  @if (item.pieces > 1) {
                                    {{ item.pieces }} ×
                                  }
                                  {{ item.title }}
                                </button>
                                @if (item.sku) {
                                  <span
                                    class="block ps-8 text-xs text-muted-foreground"
                                  >
                                    <nabs-record-link
                                      kind="article"
                                      [ref]="item.sku"
                                    />
                                  </span>
                                }
                              </th>
                              <td hlmTd class="wide-only text-end tabular-nums">
                                {{ figure(item.figures.material) }}
                              </td>
                              <td hlmTd class="wide-only text-end tabular-nums">
                                {{ figure(item.figures.labour) }}
                                <span
                                  class="block text-xs text-muted-foreground"
                                  >{{ hours(item.figures.hours) }}</span
                                >
                              </td>
                              <td hlmTd class="wide-only text-end tabular-nums">
                                {{ figure(item.figures.shared) }}
                              </td>
                              <td
                                hlmTd
                                class="text-end font-semibold tabular-nums"
                              >
                                {{ figure(item.figures.price) }}
                                @if (item.pieces > 1) {
                                  <span
                                    class="block text-xs font-normal text-muted-foreground"
                                    >{{ each(item) }}</span
                                  >
                                }
                              </td>
                            </tr>
                            @if (open) {
                              <tr hlmTr class="hover:bg-transparent">
                                <td
                                  hlmTd
                                  colspan="5"
                                  class="bg-muted/30 whitespace-normal"
                                >
                                  <ng-container
                                    *ngTemplateOutlet="
                                      costs;
                                      context: {
                                        $implicit: item.costs,
                                        packageId: item.id,
                                        title: item.title,
                                      }
                                    "
                                  />
                                  @if (editable()) {
                                    <div class="mt-1 flex flex-wrap gap-1">
                                      <button
                                        hlmBtn
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        class="h-auto min-h-(--control) max-w-full whitespace-normal text-start"
                                        [attr.aria-label]="
                                          t()('calcAddCostTo').replace(
                                            '{package}',
                                            item.title
                                          )
                                        "
                                        data-step="cost"
                                        (click)="addCost(item)"
                                      >
                                        <nabs-action-icon action="create" />
                                        {{ t()('calcAddCost') }}
                                      </button>
                                      <button
                                        hlmBtn
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        class="min-h-(--control)"
                                        (click)="editPackage(item)"
                                      >
                                        <nabs-action-icon action="edit" />
                                        {{ t()('calcEditPackage') }}
                                      </button>
                                      @if (!first) {
                                        <button
                                          hlmBtn
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          class="min-h-(--control)"
                                          [disabled]="saving()"
                                          (click)="moveUp(saved, item.id)"
                                        >
                                          <nabs-action-icon action="moveUp" />
                                          {{ t()('calcMoveUp') }}
                                        </button>
                                      }
                                    </div>
                                  }
                                </td>
                              </tr>
                            }
                          }
                        </tbody>
                        <tfoot hlmTFoot>
                          <tr hlmTr>
                            <th hlmTh scope="row">{{ t()('calcTotal') }}</th>
                            <td hlmTd class="wide-only text-end tabular-nums">
                              {{ figure(saved.figures.material) }}
                            </td>
                            <td hlmTd class="wide-only text-end tabular-nums">
                              {{ figure(saved.figures.labour) }}
                              <span
                                class="block text-xs text-muted-foreground"
                                >{{ hours(saved.figures.hours) }}</span
                              >
                            </td>
                            <td hlmTd class="wide-only text-end tabular-nums">
                              {{ figure(saved.figures.shared) }}
                            </td>
                            <td
                              hlmTd
                              class="text-end font-semibold tabular-nums"
                              data-total
                            >
                              {{ figure(saved.figures.price) }}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  } @else {
                    <p class="m-0 text-muted-foreground">
                      {{ t()('calcPackageHelp') }}
                    </p>
                  }
                </div>
              </section>

              <section hlmCard aria-labelledby="calculation-shared">
                <div hlmCardHeader class="card-head flex-wrap">
                  <h2 hlmCardTitle id="calculation-shared">
                    {{ t()('calcShared') }}
                  </h2>
                  <div class="flex items-center gap-2">
                    <label hlmLabel for="calculation-allocation">{{
                      t()('calcAllocation')
                    }}</label>
                    <hlm-native-select
                      selectId="calculation-allocation"
                      [formControl]="allocation"
                    >
                      <option hlmNativeSelectOption value="hours">
                        {{ t()('calcByHours') }}
                      </option>
                      <option hlmNativeSelectOption value="value">
                        {{ t()('calcByValue') }}
                      </option>
                    </hlm-native-select>
                  </div>
                </div>
                <div hlmCardContent class="grid gap-2">
                  @if (
                    saved.shared.length &&
                    saved.packages.length &&
                    saved.allocatedBy !== saved.settings.allocation
                  ) {
                    <p class="m-0 text-sm text-muted-foreground">
                      {{
                        t()('calcAllocatedOtherwise').replace(
                          '{basis}',
                          t()(
                            saved.allocatedBy === 'value'
                              ? 'calcByValue'
                              : 'calcEqually'
                          )
                        )
                      }}
                    </p>
                  }
                  @if (saved.shared.length) {
                    <ng-container
                      *ngTemplateOutlet="
                        costs;
                        context: {
                          $implicit: saved.shared,
                          packageId: null,
                          title: t()('calcShared'),
                        }
                      "
                    />
                  } @else {
                    <p class="m-0 text-muted-foreground">
                      {{ t()('calcSharedNone') }} {{ t()('calcSharedHelp') }}
                    </p>
                  }
                  @if (editable()) {
                    <button
                      hlmBtn
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="h-auto min-h-(--control) max-w-full justify-self-start whitespace-normal"
                      [attr.aria-label]="
                        t()('calcAddCostTo').replace(
                          '{package}',
                          t()('calcShared')
                        )
                      "
                      (click)="addCost(null)"
                    >
                      <nabs-action-icon action="create" />
                      {{ t()('calcAddCost') }}
                    </button>
                  }
                </div>
              </section>
            </div>

            <aside class="side-column">
              <section
                hlmCard
                aria-labelledby="calculation-bridge"
                [attr.data-step]="hasCosts(saved) ? 'price' : null"
              >
                <div hlmCardHeader>
                  <h2 hlmCardTitle id="calculation-bridge">
                    {{ t()('calcBridge') }}
                  </h2>
                </div>
                <div hlmCardContent class="grid gap-3">
                  <dl class="figures">
                    <dt>{{ t()('calcMaterial') }}</dt>
                    <dd>{{ figure(saved.figures.material) }}</dd>
                    <dt>
                      {{ t()('calcMarkup') }}
                      {{ percent(saved.settings.material_markup_percent) }}
                    </dt>
                    <dd>{{ figure(saved.figures.markup) }}</dd>
                    <dt>
                      {{ t()('calcLabour') }} {{ hours(saved.figures.hours) }}
                    </dt>
                    <dd>{{ figure(saved.figures.labour) }}</dd>
                    <dt>{{ t()('calcTravelOther') }}</dt>
                    <dd>{{ figure(saved.figures.other) }}</dd>
                    <dt class="rule">{{ t()('calcSubtotal') }}</dt>
                    <dd class="rule">{{ figure(saved.figures.subtotal) }}</dd>
                    <dt>
                      {{ t()('calcReserve') }}
                      {{ percent(saved.settings.reserve_percent) }}
                    </dt>
                    <dd>{{ figure(saved.figures.reserve) }}</dd>
                    <dt class="text-muted-foreground">
                      {{ rounded(saved) }}
                    </dt>
                    <dd></dd>
                    <dt class="rule text-base font-semibold">
                      {{ t()('calcNet') }}
                    </dt>
                    <dd class="rule text-base font-semibold" data-price>
                      {{ eur(saved.figures.price) }}
                    </dd>
                  </dl>
                  @if (!saved.packages.length) {
                    <p class="m-0 text-sm text-muted-foreground">
                      {{ t()('calcPackageHelp') }}
                    </p>
                  } @else if (saved.figures.margin; as margin) {
                    <div
                      class="flex h-2 overflow-hidden rounded-full bg-muted"
                      aria-hidden="true"
                    >
                      <span
                        class="bg-primary"
                        [style.flex-basis.%]="costShare(saved)"
                      ></span>
                    </div>
                    <p class="m-0 text-sm" data-margin>
                      {{ t()('calcCost') }} {{ eur(saved.figures.cost!) }} ·
                      <strong [class.text-destructive]="margin.startsWith('-')"
                        >{{ t()('calcMargin') }} {{ eur(margin) }}
                        @if (saved.figures.marginPercent; as share) {
                          ({{ percent(share) }})
                        }
                      </strong>
                    </p>
                  } @else {
                    <p class="m-0 text-sm" data-margin>
                      {{
                        t()('calcMarginUnknown').replace(
                          '{names}',
                          names(saved)
                        )
                      }}
                    </p>
                  }
                  @if (openLines(saved); as open) {
                    <nabs-feedback
                      tone="error"
                      [message]="
                        t()('calcPriceMissing').replace('{names}', open)
                      "
                    />
                  }
                  @if (editable()) {
                    <form
                      class="grid gap-3 border-t pt-3"
                      [formGroup]="settings"
                      (ngSubmit)="saveSettings(saved)"
                    >
                      @for (field of settingFields; track field.id) {
                        <div class="setting">
                          <label
                            hlmLabel
                            class="font-normal"
                            [for]="'calculation-' + field.id"
                            >{{ t()(field.label) }}</label
                          >
                          <div hlmInputGroup>
                            <input
                              hlmInputGroupInput
                              class="text-end"
                              [id]="'calculation-' + field.id"
                              [formControlName]="field.id"
                              inputmode="decimal"
                              autocomplete="off"
                            />
                            <div hlmInputGroupAddon align="inline-end">
                              {{ field.unit }}
                            </div>
                          </div>
                        </div>
                      }
                      @if (settings.dirty) {
                        <button
                          hlmBtn
                          type="submit"
                          variant="outline"
                          class="justify-self-start"
                          [disabled]="saving()"
                        >
                          <nabs-action-icon action="save" />
                          {{ t()('calcSave') }}
                        </button>
                      }
                    </form>
                  }
                </div>
              </section>
              @if (editable()) {
                <nabs-calculation-assistant
                  [calculation]="saved"
                  [busy]="saving()"
                  (changed)="keep($event)"
                />
              }
            </aside>

            <div class="action-bar" id="calculation-offer">
              @if (saved.template) {
                @if (mayCopy()) {
                  <button
                    hlmBtn
                    type="button"
                    aria-haspopup="dialog"
                    [disabled]="saving()"
                    (click)="
                      copyDialog()?.open({
                        ...copySource(saved),
                        template: true,
                      })
                    "
                  >
                    <nabs-action-icon action="calculate" />
                    {{ t()('calculationStart') }}
                  </button>
                }
              } @else if (
                editable() && mayOffer() && !saved.offer?.pricesIncludeVat
              ) {
                <button
                  hlmBtn
                  type="button"
                  [disabled]="
                    saving() ||
                    !saved.packages.length ||
                    !!openLines(saved) ||
                    (!!saved.offer?.matches && !settings.dirty)
                  "
                  [attr.data-step]="saved.offer?.matches ? 'offered' : 'offer'"
                  (click)="askOffer(saved)"
                >
                  <nabs-action-icon action="publish" />
                  {{ t()('calcWriteOffer') }}
                </button>
              }
              <button
                hlmBtn
                type="button"
                variant="outline"
                [disabled]="pdfBusy()"
                (click)="openPdf(saved)"
              >
                <nabs-action-icon action="file" />
                {{ t()('calcPdf') }}
              </button>
              @if (showsWorkload() && !saved.template) {
                <a
                  hlmBtn
                  variant="outline"
                  [routerLink]="workloadRoute"
                  [queryParams]="{ quotation: saved.quotationId }"
                >
                  <svg lucideFactory aria-hidden="true"></svg>
                  {{ t()('workloadShow') }}
                </a>
              }
              @if (mayCopy() && !saved.template) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  aria-haspopup="dialog"
                  (click)="copyDialog()?.open(copySource(saved))"
                >
                  <nabs-action-icon action="copy" />
                  {{ t()('calcCopy') }}
                </button>
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  aria-haspopup="dialog"
                  (click)="copyDialog()?.open(copySource(saved), true)"
                >
                  <nabs-action-icon action="save" />
                  {{ t()('calculationSaveTemplate') }}
                </button>
              }
              <nabs-feedback
                [tone]="notice() ? 'error' : 'neutral'"
                [message]="notice() ?? status(saved)"
              />
              <small class="ms-auto max-w-prose">{{
                t()('calcInternalNote')
              }}</small>
            </div>
          </div>
        </nabs-record-layout>
      }
    }

    <ng-template #costs let-lines let-packageId="packageId" let-title="title">
      <ul class="m-0 grid list-none gap-0 p-0" [attr.aria-label]="title">
        @for (line of asCosts(lines); track line.input.id) {
          <li class="cost">
            <span class="min-w-0">
              <span class="font-medium [overflow-wrap:anywhere]">{{
                line.name
              }}</span>
              <span class="block text-xs text-muted-foreground">
                {{ describe(line) }}
                @if (line.input.sku; as sku) {
                  @if (line.input.bom_revision; as revision) {
                    ·
                    @if (mayOpenBom()) {
                      <a
                        [routerLink]="[bomRoute, sku, revision]"
                        [queryParams]="scopeQuery()"
                        >{{ sku }} <nabs-article-version [label]="revision"
                      /></a>
                    } @else {
                      {{ sku }} <nabs-article-version [label]="revision" />
                    }
                  }
                }
                @if (line.source?.draft) {
                  <span hlmBadge variant="outline">{{
                    t()('calcDraftBom')
                  }}</span>
                }
              </span>
              @for (gap of missingParts(line); track gap) {
                <span class="block text-xs text-warning">{{ gap }}</span>
              }
            </span>
            <span class="text-end tabular-nums">
              @if (line.value !== null) {
                {{ figure(line.value) }}
              } @else {
                <span class="text-destructive">{{
                  t()(
                    line.input.kind === 'other'
                      ? 'calcAmountUnknown'
                      : line.input.quantity
                        ? 'calcPriceUnknown'
                        : 'calcQuantityUnknown'
                  )
                }}</span>
              }
              @if (line.input.kind === 'labour' && line.input.quantity) {
                <span class="block text-xs text-muted-foreground">{{
                  line.cost === null
                    ? t()('calcCostUnknown')
                    : t()('calcCost') + ' ' + figure(line.cost)
                }}</span>
              }
            </span>
            @if (editable()) {
              <button
                hlmBtn
                type="button"
                variant="ghost"
                size="icon"
                [attr.aria-label]="
                  t()('calcEditNamed').replace('{name}', line.name)
                "
                [hlmTooltip]="t()('calcEditNamed').replace('{name}', line.name)"
                (click)="editCost(line, packageId, title)"
              >
                <nabs-action-icon action="edit" />
              </button>
            }
          </li>
        }
      </ul>
    </ng-template>

    <nabs-calculation-cost-dialog
      (saved)="saveCost($event)"
      (removed)="removeCost($event)"
    />
    <nabs-calculation-package-dialog
      (saved)="savePackage($event)"
      (removed)="removePackage($event)"
    />
    <hlm-dialog #replaceDialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()('calcReplaceOffer') }}</h2>
          <p hlmDialogDescription>{{ t()('calcReplaceOfferHelp') }}</p>
        </hlm-dialog-header>
        <hlm-dialog-footer>
          <button hlmBtn type="button" variant="outline" (click)="ctx.close()">
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
          <button
            hlmBtn
            type="button"
            [disabled]="saving()"
            (click)="ctx.close(); offer()"
          >
            <nabs-action-icon action="publish" />
            {{ t()('calcReplaceConfirm') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
    <nabs-calculation-copy-dialog (copied)="openCopied($event)" />
  `,
  styleUrl: './record-new.css',
  styles: `
    .cost {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: var(--space-2) var(--space-3);
      align-items: center;
      padding-block: var(--space-2);
      border-block-end: 1px solid var(--edge);
    }
    .figures {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-1) var(--space-3);
      margin: 0;
    }
    .figures dd {
      margin: 0;
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
    .figures .rule {
      margin-block-start: var(--space-1);
      padding-block-start: var(--space-2);
      border-block-start: 1px solid var(--edge);
    }
    .setting {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 8rem;
      gap: var(--space-2);
      align-items: center;
    }
    @media (max-width: 760px) {
      .wide-only {
        display: none;
      }
    }
  `,
})
export class QuotationCalculation {
  readonly quotation = input.required<Quotation>();
  /** The offer was written: the page shows the quotation Sales returned. */
  readonly offered = output<Quotation>();
  /** The customer or the subject was changed. */
  readonly addressed = output<Quotation>();
  protected readonly subject = computed(() => {
    const { offer, draft } = this.quotation();
    return (draft?.offer ?? offer).subject;
  });

  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  private readonly router = inject(Router);
  private readonly functions = inject(CompanyFunctionsSetting);
  protected readonly t = this.preferences.t;
  private readonly format = inject(Values).format;
  private readonly german = computed(() =>
    this.preferences.locale().startsWith('de'),
  );
  private readonly costDialog = viewChild(CalculationCostDialog);
  protected readonly packageDialog = viewChild(CalculationPackageDialog);
  private readonly replaceDialog = viewChild<HlmDialog>('replaceDialog');
  protected readonly copyDialog = viewChild(CalculationCopyDialog);
  protected readonly copySource = ({ quotationId, version }: Calculation) => ({
    quotationId,
    version,
    subject: this.subject(),
  });

  protected readonly result = signal<State>({ kind: 'busy' });
  protected readonly saving = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly pdfBusy = signal(false);
  protected readonly priceChanges = signal<CalculationChanges | null>(null);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** The package an open dialog is about; null for the whole project. */
  private costPackage: string | null = null;
  private readonly retry = signal(0);
  private readonly lifetime = new AbortController();

  protected readonly settingFields = [
    { id: 'markup', label: 'calcMarkup', unit: '%' },
    { id: 'reserve', label: 'calcReserve', unit: '%' },
    { id: 'step', label: 'calcRounding', unit: 'EUR' },
  ] as const satisfies readonly { id: string; label: Message; unit: string }[];
  protected readonly settings = new FormGroup({
    markup: new FormControl('', { nonNullable: true }),
    reserve: new FormControl('', { nonNullable: true }),
    step: new FormControl('', { nonNullable: true }),
  });
  protected readonly allocation = new FormControl<'hours' | 'value'>('hours', {
    nonNullable: true,
  });

  private readonly has = (grant: string) =>
    this.api.grant()?.permissions.includes(grant) ?? false;
  /** The version somebody writes now: the first draft or the next one. */
  private readonly working = computed(() => {
    const quotation = this.quotation();
    if (quotation.draft) return quotation.draft.version;
    return quotation.issuance ? null : quotation.version;
  });
  protected readonly bomRoute = bomExplorerRoute;
  protected readonly workloadRoute = workloadRoute;
  protected readonly showsWorkload = computed(
    () => this.functions.workload() && this.has(workloadGrants.read),
  );
  protected readonly mayOpenBom = computed(() =>
    this.has('manufacturing.plan.read'),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly mayStart = computed(
    () => this.has(calculationGrants.write) && this.working() !== null,
  );
  protected readonly mayOffer = computed(() => this.has(quotationGrants.draft));
  protected readonly mayCopy = computed(
    () =>
      this.has(calculationGrants.write) &&
      this.has(quotationGrants.draft) &&
      this.api.canReadPartners(),
  );
  protected readonly editable = computed(() => {
    const state = this.result();
    return (
      this.mayStart() &&
      state.kind === 'ready' &&
      !state.calculation.frozen &&
      state.calculation.version === this.working()
    );
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    offerExport(() => {
      const state = this.result();
      return state.kind === 'ready'
        ? {
            path: `/v1/sales/quotations/${this.quotation().id}/calculation`,
            query: { version: String(state.calculation.version) },
          }
        : null;
    });
    // A quotation read again keeps its calculation; another version has its
    // own.
    const key = computed(() => {
      const quotation = this.quotation();
      return `${quotation.id}:${this.working() ?? quotation.version}`;
    });
    effect((onCleanup) => {
      key();
      this.retry();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      untracked(() => void this.read(controller.signal));
    });
    effect(() => {
      if (this.editable()) this.allocation.enable({ emitEvent: false });
      else this.allocation.disable({ emitEvent: false });
    });
    this.allocation.valueChanges.subscribe((allocation) =>
      this.change((next) => {
        next.settings = { ...next.settings, allocation };
      }),
    );
  }

  private async read(signal: AbortSignal) {
    this.result.set({ kind: 'busy' });
    this.priceChanges.set(null);
    this.notice.set(null);
    const { id } = this.quotation();
    const found = await readCalculation(id, this.api.requestHeaders(), signal);
    if (signal.aborted) return;
    if (found.kind !== 'ok') {
      this.result.set({ kind: found.kind === 'missing' ? 'none' : found.kind });
      return;
    }
    this.show(found.value);
    if (!this.editable()) return;
    // Only a notice: prices are taken when somebody asks for it.
    const changes = await readPriceChanges(
      id,
      this.api.requestHeaders(),
      signal,
    );
    if (!signal.aborted && changes.kind === 'ok' && changes.value.costs.length)
      this.priceChanges.set(changes.value);
  }

  protected reload() {
    this.retry.update((attempt) => attempt + 1);
  }

  private show(calculation: Calculation) {
    const german = this.german();
    const { settings } = calculation;
    this.result.set({ kind: 'ready', calculation });
    // What somebody typed and did not save yet stays until it is saved.
    if (!this.settings.dirty)
      this.settings.reset({
        markup: shownDecimal(settings.material_markup_percent, german),
        reserve: shownDecimal(settings.reserve_percent, german),
        step: shownDecimal(settings.rounding_step.amount, german),
      });
    this.allocation.setValue(settings.allocation, { emitEvent: false });
  }

  // --- saving ---------------------------------------------------------------

  private get current() {
    const state = this.result();
    return state.kind === 'ready' ? state.calculation : null;
  }

  /** Why a write failed, in words; reads again when somebody was faster. */
  private failed(result: Exclude<OwnerWrite<unknown>, { kind: 'ok' }>) {
    if (result.kind === 'conflict' || result.kind === 'unknown') this.reload();
    return (
      refusalText(this.t(), result.refusal) ??
      this.t()(
        (
          {
            denied: 'calcWriteDenied',
            missing: 'calcUnavailable',
            conflict: 'calcStale',
            invalid: 'calcInvalid',
            unknown: 'calcWriteUnknown',
          } as const
        )[result.kind],
      )
    );
  }

  private async run<T>(
    write: (signal: AbortSignal) => Promise<OwnerWrite<T>>,
    done: (value: T) => void,
  ): Promise<string | null> {
    if (this.saving()) return this.t()('calcSaving');
    this.saving.set(true);
    this.notice.set(null);
    const result = await write(this.lifetime.signal);
    this.saving.set(false);
    if (this.lifetime.signal.aborted) return null;
    if (result.kind !== 'ok') {
      const reason = this.failed(result);
      this.notice.set(reason);
      return reason;
    }
    done(result.value);
    return null;
  }

  /** Saves the calculation as it would be after `edit`. */
  private save(input: CalculationInput) {
    return this.run(
      (signal) =>
        saveCalculation(
          this.quotation().id,
          this.current?.revision ?? 0,
          input,
          this.api.requestHeaders(),
          signal,
        ),
      (saved) => this.show(saved),
    );
  }

  private change(edit: (input: CalculationInput) => void) {
    const saved = this.current;
    if (!saved) return Promise.resolve(null);
    const input = calculationInput(saved);
    edit(input);
    return this.save(input);
  }

  /** The subject names the project; an empty one stays as it was. */
  protected async rename(field: HTMLInputElement) {
    const subject = field.value.trim();
    if (!subject || subject === this.subject()) {
      field.value = this.subject() ?? '';
      return;
    }
    const failure = await this.run<Quotation>(
      async (signal) => {
        const result = await setQuotationHeading(
          this.quotation(),
          { subject },
          this.api.requestHeaders(),
          signal,
        );
        return result.kind === 'saved'
          ? { kind: 'ok', value: result.quotation }
          : {
              ...result,
              kind: result.kind === 'unavailable' ? 'unknown' : result.kind,
            };
      },
      (quotation) => this.addressed.emit(quotation),
    );
    if (failure) this.notice.set(failure);
  }

  /** The price says something only once there are costs. */
  protected hasCosts(saved: Calculation) {
    return saved.packages.some((item) => item.costs.length > 0);
  }

  protected start() {
    void this.save(emptyCalculation());
  }

  /** The assistant's card took something over. */
  protected keep(input: CalculationInput) {
    void this.save(input);
  }

  protected refresh(saved: Calculation) {
    void this.run(
      (signal) => recalculate(saved, this.api.requestHeaders(), signal),
      (next) => {
        this.priceChanges.set(null);
        this.show(next);
      },
    );
  }

  /** Null once saved, else why not. */
  protected async saveSettings(saved: Calculation): Promise<string | null> {
    const german = this.german();
    const typed = this.settings.getRawValue();
    const markup = typedDecimal(typed.markup, german, 2);
    const reserve = typedDecimal(typed.reserve, german, 2);
    const step = typedEur(typed.step, german);
    if (
      markup === null ||
      reserve === null ||
      Number(markup) > 1000 ||
      Number(reserve) > 100
    ) {
      const reason = this.t()('calcPercentInvalid');
      this.notice.set(reason);
      return reason;
    }
    if (!step) {
      const reason = this.t()('calcStepInvalid');
      this.notice.set(reason);
      return reason;
    }
    this.settings.markAsPristine();
    const failure = await this.change((next) => {
      next.settings = {
        material_markup_percent: markup,
        reserve_percent: reserve,
        rounding_step: step,
        allocation: saved.settings.allocation,
      };
    });
    if (failure) this.settings.markAsDirty();
    return failure;
  }

  // --- packages and costs ---------------------------------------------------

  protected toggle(id: string) {
    this.expanded.update((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected editPackage(item: CalculationPackage) {
    const { id, title, text, sku, pieces } = item;
    this.packageDialog()?.open({
      id,
      title,
      ...(text ? { text } : {}),
      ...(sku ? { sku, pieces } : {}),
    });
  }

  /** The price of one piece; the package is rounded so that it is exact. */
  protected each({ figures, pieces }: CalculationPackage) {
    return this.t()('calcEach').replace(
      '{price}',
      this.figure(String(Number(figures.price) / pieces)),
    );
  }

  protected async savePackage(facts: PackageFacts) {
    const dialog = this.packageDialog();
    dialog?.state(true);
    const { sku, pieces = 1 } = facts;
    const before = this.current?.packages.find(({ id }) => id === facts.id);
    // What the article costs comes with it, once.
    const cost =
      sku && sku !== before?.sku
        ? await firstCost(this.api, sku, pieces, this.lifetime.signal)
        : null;
    if (this.lifetime.signal.aborted) return;
    const failure = await this.change((next) => {
      const known = next.packages.findIndex((item) => item.id === facts.id);
      const costs = (next.packages[known]?.costs ?? []).map((line) =>
        // The article's own line counts as many pieces as are sold.
        line.kind === 'material' &&
        !!line.sku &&
        line.sku === before?.sku &&
        line.quantity?.unit === 'EA' &&
        Number(line.quantity.value) === before?.pieces
          ? { ...line, quantity: { value: String(pieces), unit: 'EA' } }
          : line,
      );
      const item = {
        ...facts,
        costs:
          cost && !costs.some((line) => line.sku === cost.sku)
            ? [...costs, cost]
            : costs,
      };
      if (known < 0) next.packages.push(item);
      else next.packages[known] = item;
    });
    if (failure) dialog?.state(false, failure);
    else {
      // The next thing to enter are its costs.
      this.expanded.update((open) => new Set(open).add(facts.id));
      dialog?.close();
    }
  }

  protected async removePackage(id: string) {
    const dialog = this.packageDialog();
    dialog?.state(true);
    const failure = await this.change((next) => {
      next.packages = next.packages.filter((item) => item.id !== id);
    });
    if (failure) dialog?.state(false, failure);
    else dialog?.close();
  }

  protected moveUp(saved: Calculation, id: string) {
    void this.change((next) => {
      const at = next.packages.findIndex((item) => item.id === id);
      const [item] = next.packages.splice(at, 1);
      next.packages.splice(Math.max(0, at - 1), 0, item);
    });
  }

  protected addCost(item: CalculationPackage | null) {
    this.costPackage = item?.id ?? null;
    this.costDialog()?.open(item?.title ?? this.t()('calcShared'), null);
  }

  protected editCost(line: Cost, packageId: string | null, title: string) {
    this.costPackage = packageId;
    this.costDialog()?.open(title, line);
  }

  private async changeCosts(edit: (costs: CostInput[]) => CostInput[]) {
    const dialog = this.costDialog();
    dialog?.state(true);
    const failure = await this.change((next) => {
      const item = next.packages.find(({ id }) => id === this.costPackage);
      if (item) item.costs = edit(item.costs);
      else next.shared = edit(next.shared);
    });
    if (failure) dialog?.state(false, failure);
    else dialog?.close();
  }

  protected saveCost(line: CostInput) {
    void this.changeCosts((costs) =>
      costs.some(({ id }) => id === line.id)
        ? costs.map((known) => (known.id === line.id ? line : known))
        : [...costs, line],
    );
  }

  protected removeCost(id: string) {
    void this.changeCosts((costs) => costs.filter((line) => line.id !== id));
  }

  // --- the offer, the paper and a copy --------------------------------------

  protected async askOffer(shown: Calculation) {
    // The offer is written from what the page shows, typed settings included.
    if (this.settings.dirty && (await this.saveSettings(shown))) return;
    const saved = this.current ?? shown;
    const quotation = this.quotation();
    const lines = (quotation.draft?.offer ?? quotation.offer).lines;
    const packages = new Set(saved.packages.map(({ id }) => id));
    // Lines somebody wrote by hand would be lost.
    if (lines.some((line) => !line.id || !packages.has(line.id)))
      this.replaceDialog()?.open();
    else this.offer();
  }

  protected offer() {
    const saved = this.current;
    if (!saved) return;
    void this.run(
      (signal) =>
        writeOffer(saved, this.quotation(), this.api.requestHeaders(), signal),
      (quotation) => {
        this.result.set({
          kind: 'ready',
          calculation: {
            ...saved,
            offer: {
              total: (quotation.draft?.offer ?? quotation.offer).total,
              pricesIncludeVat: false,
              matches: true,
            },
          },
        });
        this.offered.emit(quotation);
      },
    );
  }

  protected async openPdf(saved: Calculation) {
    this.pdfBusy.set(true);
    const read = await readCalculationPdf(
      saved,
      this.german() ? 'de' : 'en',
      this.api.requestHeaders(),
      this.lifetime.signal,
    );
    this.pdfBusy.set(false);
    if (this.lifetime.signal.aborted) return;
    if (read.kind === 'ready') openPdfBlob(read.pdf);
    else this.notice.set(this.t()('calcPdfFailed'));
  }

  protected openCopied(quotation: Quotation) {
    void this.router.navigate([calculationsRoute, quotation.id], {
      queryParams: recordScopeQuery(this.api.grant()),
    });
  }

  // --- words for the template -----------------------------------------------

  protected readonly asCosts = (lines: unknown) => lines as Cost[];
  protected readonly eur = (amount: string) => this.format().money(amount);
  protected figure(amount: string) {
    // The column says what it is; the currency would only repeat.
    return this.format()
      .money(amount)
      .replace(/^EUR\u00a0/, '');
  }
  protected amountOf(amount: string | null | undefined) {
    return amount ? this.eur(amount) : '–';
  }
  protected percent(value: string) {
    return this.format().percent(value);
  }
  protected hours(value: string) {
    return this.format().quantity(value, 'H');
  }

  protected rounded(saved: Calculation) {
    const { amount } = saved.settings.rounding_step;
    return Number(amount)
      ? this.t()('calcRoundingTo').replace('{step}', this.eur(amount))
      : '';
  }

  /** The width of the cost bar; a picture only, the figures are Sales'. */
  protected costShare(saved: Calculation) {
    const price = Number(saved.figures.price);
    const cost = Number(saved.figures.cost);
    return price > 0 ? Math.min(100, (cost / price) * 100) : 100;
  }

  protected names(saved: Calculation) {
    return this.some(saved.gaps);
  }

  /** The lines that keep the offer back, or an empty text. */
  protected openLines(saved: Calculation) {
    return this.some(saved.gaps.filter(({ missing }) => missing !== 'cost'));
  }

  /** The first three names and how many more; the lines say it themselves. */
  private some(gaps: Calculation['gaps']) {
    const names = gaps.slice(0, 3).map(({ name }) => name);
    const more = gaps.length - names.length;
    return more > 0
      ? `${names.join(', ')} ${this.t()('calcMore').replace('{count}', `${more}`)}`
      : names.join(', ');
  }

  /** The way through the calculation, read from what Sales computed. */
  protected readonly tasks = computed((): WorkTask[] => {
    const state = this.result();
    if (state.kind !== 'ready') return [];
    const saved = state.calculation;
    const t = this.t();
    const costs = this.hasCosts(saved);
    const gaps = !!this.openLines(saved);
    const noMargin = costs && !gaps && !saved.figures.margin;
    const { version, draft, issuance } = this.quotation();
    return [
      {
        id: 'packages',
        label: t('calcPackages'),
        icon: LucideBoxes,
        fragment: 'calculation-packages',
        state: costs ? 'done' : 'open',
      },
      {
        id: 'shared',
        label: t('calcStepShared'),
        icon: LucideTruck,
        fragment: 'calculation-shared',
        state: saved.shared.length ? 'done' : 'optional',
      },
      {
        id: 'price',
        label: t(noMargin ? 'calcStepPriceOnly' : 'calcStepPrice'),
        icon: LucideCalculator,
        fragment: 'calculation-bridge',
        state: gaps || noMargin ? 'at_risk' : costs ? 'done' : undefined,
      },
      {
        id: 'offer',
        label:
          issuance && draft
            ? t('calcStepOfferVersions')
                .replace('{version}', `${version}`)
                .replace('{next}', `${draft.version}`)
            : t('calcStepOffer'),
        icon: LucideFileText,
        fragment: 'calculation-offer',
        state: saved.offer?.matches
          ? 'done'
          : costs && !gaps
            ? 'open'
            : undefined,
      },
    ];
  });
  protected readonly currentTask = computed(
    () =>
      this.tasks().find(({ state }) => state === 'open' || state === 'at_risk')
        ?.id,
  );

  protected describe(line: Cost) {
    const { quantity, sku, bom_revision, note, charge_rate, cost_rate, kind } =
      line.input;
    const format = this.format();
    const rate =
      kind === 'labour'
        ? (charge_rate ?? line.source?.chargeRate)
        : // The cost of a bill of materials is for all pieces together.
          bom_revision
          ? null
          : (cost_rate ?? line.source?.costRate);
    return [
      quantity && format.quantity(quantity.value, quantity.unit),
      rate &&
        format.unitPrice(rate.amount, rate.per.value, rate.per.unit, 'EUR'),
      !bom_revision && sku,
      note,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  protected missingParts(line: Cost) {
    const { withoutPrice = 0, withoutSupplier = 0 } = line.source ?? {};
    return [
      withoutPrice &&
        this.t()(
          withoutPrice === 1 ? 'calcPartWithoutPrice' : 'calcPartsWithoutPrice',
        ).replace('{count}', `${withoutPrice}`),
      withoutSupplier &&
        this.t()(
          withoutSupplier === 1
            ? 'calcPartWithoutSupplier'
            : 'calcPartsWithoutSupplier',
        ).replace('{count}', `${withoutSupplier}`),
    ].filter((text) => typeof text === 'string');
  }

  /** Sales compares packages and prices only; the texts are compared here. */
  private textsDiffer(saved: Calculation) {
    if (saved.version !== this.working()) return false;
    const { offer, draft } = this.quotation();
    const texts = new Map(
      (draft?.offer ?? offer).lines.map(({ id, text }) => [id, text]),
    );
    return saved.packages.some(
      ({ id, text }) =>
        texts.has(id) && (texts.get(id) || null) !== (text || null),
    );
  }

  protected status(saved: Calculation) {
    if (this.saving()) return this.t()('calcSaving');
    if (!this.editable()) return '';
    if (saved.offer?.pricesIncludeVat)
      return this.t()('refusalSalesCalculationGross');
    if (saved.offer?.matches && this.textsDiffer(saved))
      return this.t()('calcOfferTextsDiffer');
    if (saved.offer?.matches && saved.packages.length)
      return this.t()('calcOfferMatches');
    if (saved.offer && Number(saved.offer.total) && saved.packages.length)
      return this.t()('calcOfferDiffers').replace(
        '{total}',
        this.eur(saved.offer.total),
      );
    return this.t()('calcSaved').replace(
      '{time}',
      this.format().instant(saved.updatedAt),
    );
  }
}
