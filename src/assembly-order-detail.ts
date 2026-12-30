import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { whileVisible } from './while-visible';
import { RecordIcon } from './record-icon';
import { ArticleVersionBadge, PartIcon } from './article-version';
import { AssistantPanel } from './assistant-panel';
import { RecordLink } from './record-link';
import { RequiredFields } from './required-fields';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { merge } from 'rxjs';
import { LucideBoxes, LucideHammer, LucideTruck } from '@lucide/angular';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { ArticleApi, isArticleId, salesOrderRead } from './article-api';
import {
  assemblableArticles,
  assemblyGrants,
  assemblyOrdersRoute,
  assemblyStanding,
  buildable,
  completeAssemblyOrder,
  standing,
  takeBackCompletion,
  type AssemblyCompletion,
  createAssemblyOrder,
  fitLateParts,
  lowerAssemblyOrder,
  orderAssemblies,
  readAssemblyOrder,
  readAssemblyStock,
  startAssemblyUnit,
  type AssemblyOrder,
  type AssemblyStock,
} from './assembly-order-api';
import { deliveredUnitRead, deliveredUnitsRoute } from './delivered-unit-api';
import { deliveryDateGrants } from './delivery-date-api';
import { CompanyFunctionsSetting } from './company-functions';
import { DocumentTitle } from './document-title';
import { evidenceLink, OrderRisk } from './order-risk';
import type { RecordStage } from './record-file-api';
import { salesOrderChangeGrant } from './sales-order-command-api';
import type { Message } from './messages';
import { assembledPieces } from './order-assembly';
import type { OwnerRead } from './owner-client';
import { bomExplorerRoute } from './bom-explorer-api';
import { partnerRead, partnersRoute } from './partner-api';
import { Preferences } from './preferences';
import { WorkingTimeButton } from './working-time-button';
import { RecordHead } from './record-head';
import { RecordLayout } from './record-layout';
import { TaskNavigator, type WorkTask } from './task-navigator';
import { salesProcess } from './process-stages';
import { ProcessStrip } from './process-strip';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { readSalesOrderDetail, salesOrdersRoute } from './sales-api';
import {
  Feedback,
  PageHeading,
  parentCrumbs,
  Section,
  StatusLabel,
} from './ui';
import { inARow, status, Values } from './values';
import {
  openHours,
  readWorkload,
  stepAssemblies,
  stepsLeft,
  type Job,
  workloadGrants,
  workloadRoute,
} from './workload-api';

/** Inventory's stable reasons that a reader can do something about. */
const assemblyRefusals: Record<string, Message | undefined> = {
  order_cancelled: 'assemblyWhyOrderCancelled',
  already_shipped: 'assemblyWhyShipped',
  already_installed: 'assemblyWhyInstalled',
  not_in_stock: 'assemblyWhyNotInStock',
  serial_number_used: 'assemblyWhySerialUsed',
  serial_number_unknown: 'assemblyWhySerialUnknown',
  serial_number_count: 'assemblySerialsCount',
  product_file_started: 'assemblyWhyFileStarted',
};

const refreshEvery = 5_000;

type ComponentRow = {
  lineId: string | null;
  sku: string;
  revision: string | null;
  name: string;
  unit: string;
  perUnit: number;
  needed: number | null;
  reserved: number | null;
  outstanding: number | null;
  consumed: number | null;
};
type SalesOrder = Extract<
  Awaited<ReturnType<typeof readSalesOrderDetail>>,
  { kind: 'found' }
>['order'];
type Refused = { kind: string; problem?: string; reason?: string };
type Notice = { text: string; tone: 'neutral' | 'success' | 'error' };

// One assembly order (core#854): which order and article it builds, its
// components with what is reserved, outstanding and consumed, and "Report
// finished". Manufacturing and Inventory decide on the confirmed command.
@Component({
  imports: [
    RecordHead,
    RecordIcon,
    ArticleVersionBadge,
    PartIcon,
    WorkingTimeButton,
    RecordLayout,
    RecordLink,
    TaskNavigator,
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmCheckbox,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    OrderRisk,
    PageHeading,
    ProcessStrip,
    ReactiveFormsModule,
    RecordCell,
    RecordList,
    RouterLink,
    Section,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading
      [title]="order()?.number ?? t()('assemblyOrder')"
      [subtitle]="articleName()"
      [crumbs]="crumbs()"
    >
      @if (order(); as saved) {
        <nabs-working-time-button kind="assembly_order" [record]="saved.id" />
      }
    </nabs-page-heading>
    <nabs-process-strip
      [label]="t()('salesNavigation')"
      [stages]="stages()"
      current="assembly"
    />
    @if (message(); as text) {
      <nabs-feedback
        [tone]="text === 'busy' ? 'neutral' : 'error'"
        [message]="t()(text)"
      />
      @if (text === 'assemblyUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="reload()">
          <nabs-action-icon action="retry" />
          {{ t()('assemblyRetry') }}
        </button>
      }
    }
    @if (order(); as saved) {
      <nabs-record-layout>
        <nabs-task-navigator
          aside
          id="assembly-order-tasks"
          [label]="t()('recordTasks')"
          [tasks]="tasks()"
          [current]="currentTask()"
        />
        <nabs-order-risk
          [orderId]="saved.salesOrderId"
          [assemblyOrderId]="saved.id"
          (found)="stageItem.set($event)"
        >
          @if (canProposeDate()) {
            <a
              hlmBtn
              class="no-underline"
              [variant]="main() === 'date' ? 'default' : 'outline'"
              [routerLink]="[salesOrdersRoute, saved.salesOrderId]"
              [queryParams]="scopeQuery()"
              fragment="sales-order-delivery-date"
            >
              <nabs-action-icon action="deliveryDate" />
              {{ t()('orderRiskPropose') }}
            </a>
          }
          @if (latePurchase(); as purchase) {
            <a
              hlmBtn
              variant="outline"
              class="no-underline"
              [routerLink]="purchase.route"
              [queryParams]="purchase.queryParams"
            >
              <nabs-action-icon action="open" />
              {{ t()('orderRiskOpenPurchase') }}
            </a>
          }
        </nabs-order-risk>
        <section
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="assembly-order-facts"
        >
          <nabs-record-head
            headingId="assembly-order-facts"
            [figure]="progress(saved)"
          >
            <nabs-status-label
              state
              [tone]="standing().tone"
              [icon]="standing().icon"
              >{{ t()(standing().label) }}</nabs-status-label
            >
            @if (possible(); as text) {
              <p class="m-0">
                <span class="text-muted-foreground"
                  >{{ t()('assemblyBuildable') }}:</span
                >
                {{ text }}
              </p>
            }
            <div action class="flex flex-wrap gap-2 empty:hidden">
              @if (canFinish()) {
                <button
                  hlmBtn
                  type="button"
                  aria-haspopup="dialog"
                  [variant]="currentTask() === 'finish' ? 'default' : 'outline'"
                  (click)="openFinish()"
                >
                  <nabs-action-icon action="finish" />
                  {{ t()('assemblyFinish') }}
                </button>
              } @else if (canShip()) {
                <a
                  hlmBtn
                  class="no-underline"
                  [routerLink]="[salesOrdersRoute, saved.salesOrderId]"
                  [queryParams]="scopeQuery()"
                  fragment="sales-order-shipping"
                >
                  <nabs-action-icon action="dispatch" />
                  {{ t()('orderShippingStart') }}
                </a>
              } @else if (installLink(); as outer) {
                <a
                  hlmBtn
                  class="no-underline"
                  [routerLink]="[assemblyOrdersRoute, outer.id]"
                  [queryParams]="scopeQuery()"
                >
                  <nabs-action-icon action="assemble" />
                  {{
                    t()('assemblyStepInstall').replace('{number}', outer.number)
                  }}
                </a>
              }
              @if (canFit()) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  [disabled]="busy()"
                  (click)="fitLate()"
                >
                  <nabs-action-icon action="finish" />
                  {{ t()('assemblyLateFit') }}
                </button>
              }
              @if (toBuild(); as part) {
                <button
                  hlmBtn
                  type="button"
                  [variant]="main() === 'build' ? 'default' : 'outline'"
                  [class.-order-1]="main() === 'build'"
                  [disabled]="busy()"
                  [attr.aria-label]="
                    t()('assemblyBuildAhead') + ': ' + part.name
                  "
                  (click)="buildAhead(part)"
                >
                  <nabs-action-icon action="assemble" />
                  {{ t()('assemblyBuildAhead') }}
                </button>
              }
              @if (builtIn(); as own) {
                <a
                  hlmBtn
                  class="no-underline"
                  [variant]="main() === 'open' ? 'default' : 'outline'"
                  [class.-order-1]="main() === 'open'"
                  [routerLink]="[assemblyOrdersRoute, own.id]"
                  [queryParams]="scopeQuery()"
                >
                  <nabs-action-icon action="open" />
                  {{
                    t()('assemblyOpenNumber').replace('{number}', own.number)
                  }}
                </a>
              }
              @if (toBuy()) {
                <a
                  hlmBtn
                  class="no-underline"
                  [variant]="main() === 'buy' ? 'default' : 'outline'"
                  [class.-order-1]="main() === 'buy'"
                  [routerLink]="[salesOrdersRoute, saved.salesOrderId]"
                  [queryParams]="scopeQuery()"
                  fragment="order-purchasing"
                >
                  <nabs-action-icon action="reorder" />
                  {{ t()('assemblyBuyMissing') }}
                </a>
              }
              @if (canLower()) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  aria-haspopup="dialog"
                  (click)="openLower()"
                >
                  <nabs-action-icon action="stop" />
                  {{ t()('assemblyLower') }}
                </button>
              }
            </div>
          </nabs-record-head>
          <dl
            class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
          >
            @if (
              saved.salesOrderNumber ?? salesOrder()?.orderNumber;
              as number
            ) {
              <dt>{{ t()('assemblySalesOrder') }}</dt>
              <dd>
                <a
                  [routerLink]="[salesOrdersRoute, saved.salesOrderId]"
                  [queryParams]="scopeQuery()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="sales-order"
                  />{{ number }}</a
                >
              </dd>
            }
            @if (salesOrder(); as sales) {
              <dt>{{ t()('assemblyCustomer') }}</dt>
              <dd>
                @if (sales.customer.id && canReadPartner()) {
                  <a
                    [routerLink]="[partnersRoute, sales.customer.id, 'file']"
                    [queryParams]="scopeQuery()"
                    ><nabs-record-icon
                      class="me-1.5 align-[-0.15em]"
                      kind="partner"
                    />{{ sales.customer.name }}</a
                  >
                } @else {
                  {{ sales.customer.name }}
                }
              </dd>
            }
            <dt>{{ t()('assemblyArticle') }}</dt>
            <dd>
              {{ articleName() }}
              <bdi class="font-mono text-xs text-muted-foreground"
                ><nabs-record-link kind="article" [ref]="saved.sku">{{
                  saved.sku
                }}</nabs-record-link></bdi
              >
            </dd>
            <dt>{{ t()('assemblyBomRevision') }}</dt>
            <dd>
              @if (canReadBom()) {
                <a
                  [routerLink]="[bomRoute, saved.sku, saved.bomRevision]"
                  [queryParams]="scopeQuery()"
                  ><nabs-article-version [label]="saved.bomRevision"
                /></a>
              } @else {
                <nabs-article-version [label]="saved.bomRevision" />
              }
            </dd>
            @if (goesInto(); as outer) {
              <dt>{{ t()('assemblyGoesInto') }}</dt>
              <dd>
                <a
                  [routerLink]="[assemblyOrdersRoute, outer.id]"
                  [queryParams]="scopeQuery()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="assembly-order"
                  />{{ outer.number }}</a
                >
              </dd>
            }
            <dt>{{ t()('assemblyQuantity') }}</dt>
            <dd>{{ format().quantity(saved.quantity.toString(), 'EA') }}</dd>
            @if (planned(); as work) {
              <dt>{{ t()('assemblyPlanned') }}</dt>
              <dd class="grid gap-0.5">
                @for (step of work; track $index) {
                  <a
                    [routerLink]="workloadRoute"
                    [queryParams]="scopeQuery()"
                    >{{ step }}</a
                  >
                }
              </dd>
            }
          </dl>
          @if (quantityNote(); as text) {
            <p class="mt-3 mb-0 flex flex-wrap items-center gap-2">
              @if (saved.state === 'completed' || surplus()) {
                <nabs-status-label tone="warning" icon="attention">{{
                  t()('assemblyOrderChanged')
                }}</nabs-status-label>
              }
              <span>{{ text }}</span>
            </p>
          } @else if (canShip()) {
            <p class="mt-3 mb-0">{{ t()('assemblyNothingOpen') }}</p>
          } @else if (installLink(); as outer) {
            <p class="mt-3 mb-0">
              {{
                t()('assemblyNothingOpenInto').replace('{number}', outer.number)
              }}
            </p>
          }
          @if (lateText(); as text) {
            <p class="mt-3 mb-0">{{ text }}</p>
          }
          @if (saved.state === 'cancelled') {
            <p class="mt-3 mb-0">{{ t()('assemblyCancelledNote') }}</p>
          }
          <nabs-feedback
            [tone]="notice()?.tone ?? 'neutral'"
            [message]="notice()?.text ?? ''"
          />
        </section>
        @if (units().length || canStartUnit()) {
          <section
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
            aria-labelledby="assembly-order-units"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="m-0 text-base font-semibold" id="assembly-order-units">
                {{ t()('assemblyUnits') }}
              </h2>
              @if (canStartUnit()) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  [disabled]="busy()"
                  (click)="startUnit()"
                >
                  <nabs-action-icon action="create" />
                  {{ t()('assemblyUnitStart') }}
                </button>
              }
            </div>
            @if (units().length) {
              <ul class="mt-3 mb-0 grid list-none gap-1.5 p-0">
                @for (unit of units(); track unit.id) {
                  <li class="flex flex-wrap items-center gap-x-3 gap-y-1">
                    @if (canReadUnits()) {
                      <a
                        [routerLink]="[unitsRoute, unit.serial]"
                        [queryParams]="unitQuery(unit.id)"
                        ><nabs-record-icon
                          class="me-1.5 align-[-0.15em]"
                          kind="delivered-unit"
                        />{{ unit.serial }}</a
                      >
                    } @else {
                      <bdi>{{ unit.serial }}</bdi>
                    }
                    <nabs-status-label
                      [tone]="unit.finished ? 'success' : 'neutral'"
                      [icon]="unit.finished ? 'done' : 'partial'"
                      >{{
                        t()(
                          unit.finished
                            ? 'assemblyUnitFinished'
                            : 'assemblyUnitBuilding'
                        )
                      }}</nabs-status-label
                    >
                  </li>
                }
              </ul>
            } @else {
              <p class="mt-2 mb-0 text-sm text-muted-foreground">
                {{ t()('assemblyUnitsHelp') }}
              </p>
            }
          </section>
        }
        <section
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="assembly-order-components"
        >
          <h2
            class="mt-0 mb-3 text-base font-semibold"
            id="assembly-order-components"
          >
            {{ t()('assemblyComponents') }}
          </h2>
          @if (outstandingText(); as text) {
            <p class="mt-0">{{ text }}</p>
          }
          <nabs-record-list
            [caption]="t()('assemblyComponents')"
            [hideCaption]="true"
            [columns]="componentColumns()"
            [rows]="components()"
            [key]="componentKey"
          >
            <ng-template
              [nabsCellOf]="components()"
              nabsCell="component"
              let-row
            >
              <nabs-part-icon [assembly]="!!row.revision" />{{ row.name }}
              <span class="block font-mono text-xs text-muted-foreground"
                ><nabs-record-link kind="article" [ref]="row.sku">{{
                  row.sku
                }}</nabs-record-link
                ><nabs-article-version [label]="row.revision"
              /></span>
            </ng-template>
            <ng-template [nabsCellOf]="components()" nabsCell="ahead" let-row>
              @for (own of aheadOf(row); track own.id) {
                <a
                  class="block"
                  [routerLink]="[assemblyOrdersRoute, own.id]"
                  [queryParams]="scopeQuery()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="assembly-order"
                  />{{ own.number }}</a
                >
              }
              @if (canBuildAhead(row)) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  [attr.aria-label]="
                    t()('assemblyBuildAhead') + ': ' + row.name
                  "
                  [disabled]="busy()"
                  (click)="buildAhead(row)"
                >
                  <nabs-action-icon action="assemble" />
                  {{ t()('assemblyBuildAhead') }}
                </button>
              }
            </ng-template>
          </nabs-record-list>
          @if (stockMessage(); as text) {
            <nabs-feedback tone="error" [message]="t()(text)" />
          }
        </section>
        @if (saved.completions.length) {
          <nabs-section [title]="t()('assemblyCompletions')">
            <ul class="m-0 grid list-none gap-2 p-0">
              @for (done of completions(); track done.id) {
                <li class="grid gap-1">
                  <div class="flex min-h-8 flex-wrap items-center gap-x-2">
                    <span>
                      {{ done.when }}:
                      {{ format().quantity(done.quantity.toString(), 'EA') }}
                      @if (done.serialNumbers.length) {
                        ·
                        <bdi class="font-mono">{{
                          done.serialNumbers.join(', ')
                        }}</bdi>
                      }
                    </span>
                    @if (canTakeBack() && done.left.length) {
                      <button
                        hlmBtn
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        [disabled]="busy()"
                        [title]="t()('assemblyTakeBack')"
                        [attr.aria-label]="
                          t()('assemblyTakeBackOf').replace('{when}', done.when)
                        "
                        (click)="openTakeBack(done.left)"
                      >
                        <nabs-action-icon action="undo" />
                      </button>
                    }
                  </div>
                  @for (back of done.takeBacks; track back.commandId) {
                    <p class="m-0 ps-4 text-sm text-muted-foreground">
                      {{ back.text }}
                      @if (back.serialNumbers.length) {
                        ·
                        <bdi class="font-mono">{{
                          back.serialNumbers.join(', ')
                        }}</bdi>
                      }
                      · {{ back.reason }}
                    </p>
                  }
                </li>
              }
            </ul>
          </nabs-section>
        }
      </nabs-record-layout>
      <hlm-dialog #finishDialog (closed)="closed()">
        <hlm-dialog-content
          *hlmDialogPortal="let ctx"
          class="sm:max-w-md"
          [closeLabel]="t()('shellClose')"
        >
          <hlm-dialog-header>
            <h2 hlmDialogTitle>
              {{ t()('assemblyFinishTitle').replace('{number}', saved.number) }}
            </h2>
            <p hlmDialogDescription>
              {{
                goesInto()
                  ? t()('assemblyFinishHelpInto').replace(
                      '{number}',
                      goesInto()?.number ?? ''
                    )
                  : t()('assemblyFinishHelp')
              }}
            </p>
          </hlm-dialog-header>
          <form
            id="assembly-order-finish"
            class="grid gap-3"
            (submit)="$event.preventDefault(); finish()"
          >
            <div class="grid gap-1.5 sm:max-w-48">
              <label hlmLabel for="assembly-finish-quantity">{{
                t()('assemblyFinishQuantity')
              }}</label>
              <input
                hlmInput
                id="assembly-finish-quantity"
                inputmode="numeric"
                autocomplete="off"
                aria-describedby="assembly-finish-allowed"
                [formControl]="quantity"
              />
              <p
                id="assembly-finish-allowed"
                class="m-0 text-xs text-muted-foreground"
              >
                {{ allowedText() }}
              </p>
            </div>
            <div class="grid gap-1.5">
              <label hlmLabel for="assembly-finish-serials">{{
                t()('assemblySerials')
              }}</label>
              <input
                hlmInput
                id="assembly-finish-serials"
                autocomplete="off"
                aria-describedby="assembly-finish-serials-help"
                [formControl]="serials"
              />
              <p
                id="assembly-finish-serials-help"
                class="m-0 text-xs text-muted-foreground"
              >
                {{ t()('assemblySerialsHelp') }}
              </p>
            </div>
            @if (openSteps(); as steps) {
              <p class="m-0 flex items-start gap-2 text-sm">
                <nabs-action-icon class="mt-0.5" action="warning" />
                {{ t()('assemblyFinishSteps').replace('{steps}', steps) }}
              </p>
            }
            <nabs-feedback
              [tone]="dialogNotice() && !short() ? 'error' : 'neutral'"
              [message]="dialogNotice() ?? (busy() ? t()('busy') : '')"
            />
          </form>
          <hlm-dialog-footer>
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="busy()"
              (click)="ctx.close()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
            <button
              hlmBtn
              type="submit"
              form="assembly-order-finish"
              [disabled]="busy()"
            >
              <nabs-action-icon action="finish" />
              {{
                t()(
                  short() || openSteps()
                    ? 'assemblyFinishAnyway'
                    : 'assemblyFinish'
                )
              }}
            </button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>
      <hlm-dialog #takeBackDialog (closed)="closed()">
        <hlm-dialog-content
          *hlmDialogPortal="let ctx"
          class="sm:max-w-md"
          [closeLabel]="t()('shellClose')"
        >
          <hlm-dialog-header>
            <h2 hlmDialogTitle>{{ t()('assemblyTakeBackTitle') }}</h2>
            <p hlmDialogDescription>{{ t()('assemblyTakeBackHelp') }}</p>
          </hlm-dialog-header>
          <form
            id="assembly-order-take-back"
            class="grid gap-3"
            (submit)="$event.preventDefault(); takeBack()"
          >
            @if (reports().length > 1) {
              <div class="grid gap-1.5">
                <label hlmLabel for="assembly-take-back-report">{{
                  t()('assemblyTakeBackReport')
                }}</label>
                <hlm-native-select
                  selectId="assembly-take-back-report"
                  [formControl]="report"
                >
                  @for (done of reports(); track done.commandId) {
                    <option hlmNativeSelectOption [value]="done.commandId">
                      {{ format().period(done.completedAt, done.completedAt) }}
                      ·
                      {{ format().quantity(done.quantity.toString(), 'EA') }}
                    </option>
                  }
                </hlm-native-select>
              </div>
            }
            @if (reported(); as done) {
              @if (done.serialNumbers.length) {
                <fieldset class="m-0 grid gap-2 border-0 p-0">
                  <legend class="mb-1.5 p-0 text-sm font-medium">
                    {{ t()('assemblyTakeBackSerials') }}
                  </legend>
                  <div class="grid max-h-48 gap-2 overflow-y-auto">
                    @for (serial of done.serialNumbers; track serial) {
                      <div class="flex items-center gap-2">
                        <hlm-checkbox
                          [inputId]="'take-back-' + serial"
                          [checked]="chosen().has(serial)"
                          (checkedChange)="choose(serial, $event)"
                        />
                        <label
                          hlmLabel
                          class="font-mono"
                          [for]="'take-back-' + serial"
                          >{{ serial }}</label
                        >
                      </div>
                    }
                  </div>
                </fieldset>
              } @else {
                <div class="grid gap-1.5">
                  <label hlmLabel for="assembly-take-back-quantity">{{
                    t()('assemblyTakeBackQuantity')
                  }}</label>
                  <input
                    hlmInput
                    id="assembly-take-back-quantity"
                    class="sm:max-w-48"
                    inputmode="numeric"
                    autocomplete="off"
                    [formControl]="backQuantity"
                  />
                </div>
              }
            }
            <div class="grid gap-1.5">
              <label hlmLabel for="assembly-take-back-reason">{{
                t()('assemblyTakeBackReason')
              }}</label>
              <input
                hlmInput
                id="assembly-take-back-reason"
                maxlength="200"
                autocomplete="off"
                [formControl]="reason"
              />
            </div>
            <nabs-feedback
              [tone]="dialogNotice() ? 'error' : 'neutral'"
              [message]="dialogNotice() ?? (busy() ? t()('busy') : '')"
            />
          </form>
          <hlm-dialog-footer>
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="busy()"
              (click)="ctx.close()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
            <button
              hlmBtn
              type="submit"
              form="assembly-order-take-back"
              [disabled]="busy()"
            >
              <nabs-action-icon action="undo" />
              {{ t()('assemblyTakeBack') }}
            </button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>
      <hlm-dialog #lowerDialog (closed)="closed()">
        <hlm-dialog-content
          *hlmDialogPortal="let ctx"
          class="sm:max-w-md"
          [closeLabel]="t()('shellClose')"
        >
          <hlm-dialog-header>
            <h2 hlmDialogTitle>
              {{ t()('assemblyLowerTitle').replace('{number}', saved.number) }}
            </h2>
            <p hlmDialogDescription>{{ t()('assemblyLowerHelp') }}</p>
          </hlm-dialog-header>
          <form
            id="assembly-order-lower"
            class="grid gap-3"
            (submit)="$event.preventDefault(); lower()"
          >
            <div class="grid gap-1.5">
              <label hlmLabel for="assembly-lower-quantity">{{
                t()('assemblyLowerQuantity')
              }}</label>
              <input
                hlmInput
                id="assembly-lower-quantity"
                class="sm:max-w-48"
                inputmode="numeric"
                autocomplete="off"
                aria-describedby="assembly-lower-range"
                [formControl]="total"
              />
              <p
                id="assembly-lower-range"
                class="m-0 text-xs text-muted-foreground"
              >
                {{ lowerRange() }}
              </p>
            </div>
            <nabs-feedback
              [tone]="dialogNotice() ? 'error' : 'neutral'"
              [message]="dialogNotice() ?? (busy() ? t()('busy') : '')"
            />
          </form>
          <hlm-dialog-footer>
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="busy()"
              (click)="ctx.close()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
            <button
              hlmBtn
              type="submit"
              form="assembly-order-lower"
              [disabled]="busy()"
            >
              <nabs-action-icon action="stop" />
              {{ t()('assemblyLower') }}
            </button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>
    }
  `,
})
export class AssemblyOrderDetail {
  private readonly api = inject(ArticleApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly salesOrdersRoute = salesOrdersRoute;
  protected readonly partnersRoute = partnersRoute;
  protected readonly assemblyOrdersRoute = assemblyOrdersRoute;
  protected readonly unitsRoute = deliveredUnitsRoute;
  private readonly router = inject(Router);
  private readonly functions = inject(CompanyFunctionsSetting);
  protected readonly bomRoute = bomExplorerRoute;
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly scope = computed(() => recordLinkScope(this.query()));
  private readonly access = computed(() => {
    const id = this.params().get('id');
    const scope = this.scope();
    if (!id || !isArticleId(id) || scope === 'invalid')
      return { error: 'recordScopeDenied' as Message };
    if (!this.api.freshCredential())
      return { error: 'assemblySignIn' as Message };
    const error =
      recordScopeStatus(
        scope,
        this.api.grant(),
        this.api.grants(),
        assemblyGrants.read,
      ) ??
      (this.api.grant()?.permissions.includes(assemblyGrants.read)
        ? null
        : 'assemblyReadDenied');
    if (error) return { error };
    return { id: id.toLowerCase(), context: this.api.scopedContext() };
  });
  private readonly reloads = signal(0);
  private readonly read = linkedSignal({
    source: this.access,
    computation: (): OwnerRead<AssemblyOrder> | null => null,
  });
  protected readonly order = computed(() => {
    const read = this.read();
    return read?.kind === 'ok' ? read.value : null;
  });
  private readonly stock = linkedSignal({
    source: this.access,
    computation: (): OwnerRead<AssemblyStock> | null => null,
  });
  /** The other assembly orders of the Sales order. */
  private readonly siblings = linkedSignal({
    source: this.access,
    computation: (): readonly AssemblyOrder[] => [],
  });
  /** Which missing parts are built here has been read. */
  private readonly partsKnown = linkedSignal({
    source: this.access,
    computation: () => false,
  });
  /** "Final assembly · 24 h · week 2", each with the way to the workload. */
  protected readonly planned = linkedSignal({
    source: this.access,
    computation: (): readonly string[] | null => null,
  });
  protected readonly workloadRoute = workloadRoute;
  /** Components we can build ourselves. */
  private readonly ownParts = linkedSignal({
    source: this.access,
    computation: (): ReadonlySet<string> => new Set<string>(),
  });
  protected readonly salesOrder = linkedSignal({
    source: this.access,
    computation: (): SalesOrder | null => null,
  });
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  /** The order's card as Sales reports it, with the reason naming this
   * assembly order when a late part holds it up. */
  protected readonly stageItem = signal<RecordStage | null>(null);
  private readonly riskReason = computed(() => {
    const id = this.order()?.id.toLowerCase();
    return (
      this.stageItem()?.reasons.find(
        (reason) =>
          reason.severity !== 'ok' &&
          reason.refs?.some(
            (ref) =>
              ref.kind === 'assembly-order' && ref.id.toLowerCase() === id,
          ),
      ) ?? null
    );
  });
  protected readonly latePurchase = computed(() => {
    const about = this.riskReason()?.record;
    return about?.kind === 'order-purchase-order'
      ? evidenceLink(about, this.scopeQuery())
      : null;
  });
  protected readonly canProposeDate = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    return (
      !!this.riskReason() &&
      permissions.includes(salesOrderChangeGrant) &&
      deliveryDateGrants.every((grant) => permissions.includes(grant))
    );
  });
  protected readonly canReadPartner = computed(
    () => this.api.grant()?.permissions.includes(partnerRead) ?? false,
  );
  protected readonly canReadBom = this.api.canPlan;
  protected readonly message = computed<Message | null>(() => {
    const access = this.access();
    if (access.error) return access.error;
    const read = this.read();
    if (!read) return 'busy';
    return read.kind === 'ok'
      ? null
      : read.kind === 'denied'
        ? 'assemblyReadDenied'
        : read.kind === 'missing'
          ? 'assemblyMissing'
          : 'assemblyUnavailable';
  });
  protected readonly stockMessage = computed<Message | null>(() => {
    const stock = this.stock();
    return !stock || stock.kind === 'ok'
      ? null
      : stock.kind === 'denied'
        ? 'assemblyStockDenied'
        : 'assemblyStockUnavailable';
  });
  protected readonly articleName = computed(() => {
    const order = this.order();
    return order?.articleName ?? order?.sku ?? '';
  });
  protected readonly crumbs = computed(() =>
    parentCrumbs({
      label: this.t()('assemblyOrders'),
      route: [assemblyOrdersRoute],
    }),
  );
  protected readonly stages = computed(() => {
    const order = this.order();
    const sales = this.salesOrder();
    const scope = this.scopeQuery();
    return salesProcess(
      this.t(),
      {
        order: {
          state: 'done',
          link:
            order && sales && scope
              ? {
                  route: [salesOrdersRoute, order.salesOrderId],
                  queryParams: scope,
                }
              : null,
        },
        assembly: {
          state:
            order?.state === 'completed'
              ? 'done'
              : this.riskReason()
                ? 'at_risk'
                : 'current',
        },
        shipment: { state: this.shipped() ? 'done' : undefined },
      },
      'assembly',
    );
  });
  private readonly stockOf = computed(() => {
    const stock = this.stock();
    return stock?.kind === 'ok' ? stock.value : null;
  });
  protected readonly components = computed((): ComponentRow[] | null => {
    const order = this.order();
    if (!order) return null;
    const stock = this.stockOf();
    return order.components.map((component) => {
      const held =
        stock?.components.find(
          (entry) =>
            entry.sku === component.sku &&
            (entry.revision ?? null) === (component.revision ?? null),
        ) ?? stock?.components.find((entry) => entry.sku === component.sku);
      return {
        lineId: held?.lineId ?? null,
        sku: component.sku,
        revision: component.revision,
        name: component.name,
        unit: component.unit,
        perUnit: component.perUnit,
        needed: held?.needed ?? null,
        reserved: held?.reserved ?? null,
        outstanding: held?.outstanding ?? null,
        consumed: held?.consumed ?? null,
      };
    });
  });
  protected readonly componentKey = (row: ComponentRow) =>
    `${row.sku}/${row.revision ?? ''}`;
  protected readonly componentColumns = computed(
    (): RecordColumn<ComponentRow>[] => {
      const t = this.t();
      const figure = (
        key: 'perUnit' | 'needed' | 'reserved' | 'outstanding' | 'consumed',
        label: Message,
      ): RecordColumn<ComponentRow> => ({
        key,
        label: t(label),
        numeric: true,
        value: (row) => {
          const value = row[key];
          return value === null ? '–' : this.format().amount(value, row.unit);
        },
        sort: (row) => row[key],
      });
      return [
        {
          key: 'component',
          label: t('assemblyComponent'),
          header: true,
          wrap: true,
          value: (row) =>
            `${row.name} (${row.revision ? `${row.sku} ${row.revision}` : row.sku})`,
          sort: (row) => row.sku,
        },
        figure('perUnit', 'assemblyPerUnit'),
        figure('needed', 'assemblyNeeded'),
        figure('reserved', 'assemblyReserved'),
        figure('outstanding', 'assemblyOutstanding'),
        figure('consumed', 'assemblyConsumed'),
        ...((this.components() ?? []).some(
          (row) => this.canBuildAhead(row) || this.aheadOf(row).length,
        )
          ? [
              {
                key: 'ahead',
                label: t('assemblyBuildAheadColumn'),
                value: () => '',
              },
            ]
          : []),
      ];
    },
  );
  private readonly may = (...permissions: string[]) => {
    const held = this.api.grant()?.permissions ?? [];
    return permissions.every((permission) => held.includes(permission));
  };
  protected readonly canReadUnits = computed(() => this.may(deliveredUnitRead));
  protected readonly units = computed(() => this.stockOf()?.units ?? []);
  /** A piece is still open whose file nobody started. */
  protected readonly canStartUnit = computed(() => {
    const stock = this.stockOf();
    return (
      !!stock?.serialNumbered &&
      this.may(assemblyGrants.complete, deliveredUnitRead) &&
      stock.units.filter((unit) => !unit.finished).length <
        (this.order()?.open ?? 0)
    );
  });
  /** This order builds a part of another one, not a line of the Sales order. */
  protected readonly goesInto = computed(() => {
    const order = this.order();
    const lines = this.salesOrder()?.lines;
    if (!order || !lines) return null;
    if (lines.some(({ id }) => id?.toLowerCase() === order.lineId)) return null;
    return (
      this.siblings().find(
        (other) =>
          other.id !== order.id &&
          other.components.some(({ sku }) => sku === order.sku),
      ) ?? null
    );
  });
  /** Pieces the line needs, and those its assembly orders have built or planned. */
  private readonly needed = computed(() => {
    const order = this.order();
    const line = this.salesOrder()?.lines.find(
      ({ id }) => id?.toLowerCase() === order?.lineId,
    );
    if (!order || !line || order.state === 'cancelled') return null;
    const own = this.siblings().filter(({ lineId }) => lineId === order.lineId);
    // This order counts as it was read last; without the others nothing is said.
    if (!own.some(({ id }) => id === order.id)) return null;
    return { ordered: Number(line.pieces), planned: assembledPieces(own) };
  });
  protected readonly surplus = computed(() => {
    const needed = this.needed();
    return needed ? Math.max(needed.planned - needed.ordered, 0) : 0;
  });
  /** The order needs more or fewer pieces than its assembly orders make. */
  protected readonly quantityNote = computed(() => {
    const needed = this.needed();
    if (!needed) return '';
    const { ordered, planned } = needed;
    if (this.surplus())
      return this.t()('assemblySurplus')
        .replace('{ordered}', String(ordered))
        .replace('{count}', String(this.surplus()));
    return planned < ordered
      ? this.t()('assemblyOrderNeedsMore')
          .replace('{ordered}', String(ordered))
          .replace('{planned}', String(planned))
      : '';
  });
  /** Pieces reported one after the other are one line: "11:10 – 11:16". */
  protected readonly completions = computed(() => {
    const order = this.order();
    if (!order) return [];
    return inARow(order.completions, (done) => done.completedAt).flatMap(
      (run) => {
        const [first, last] = [run[0], run.at(-1)];
        if (!first || !last) return [];
        const ids = new Set(run.map(({ commandId }) => commandId));
        return {
          id: first.commandId,
          when: this.format().period(first.completedAt, last.completedAt),
          quantity: run.reduce((sum, done) => sum + done.quantity, 0),
          serialNumbers: run.flatMap((done) => done.serialNumbers),
          left: run
            .map((done) => standing(order, done))
            .filter((done) => done.quantity > 0),
          takeBacks: order.takeBacks
            .filter((back) => ids.has(back.completionId))
            .map((back) => ({
              ...back,
              text: [
                this.t()('assemblyTakenBackLine').replace(
                  '{pieces}',
                  this.format().quantity(String(back.quantity), 'EA'),
                ),
                this.format().period(back.takenBackAt, back.takenBackAt),
                back.takenBackBy,
              ]
                .filter(Boolean)
                .join(' · '),
            })),
        };
      },
    );
  });
  protected readonly canTakeBack = computed(
    () =>
      this.order()?.state !== 'cancelled' &&
      this.may(
        assemblyGrants.create,
        assemblyGrants.complete,
        assemblyGrants.stock,
      ),
  );
  protected aheadOf(row: ComponentRow) {
    return this.siblings().filter(
      ({ lineId, state }) => lineId === row.lineId && state !== 'cancelled',
    );
  }
  private toBuildAhead(row: ComponentRow) {
    const building = this.aheadOf(row).reduce((sum, o) => sum + o.open, 0);
    return Math.max(0, (row.outstanding ?? 0) - building);
  }
  protected canBuildAhead(row: ComponentRow) {
    return (
      !!row.lineId &&
      this.ownParts().has(row.sku) &&
      this.toBuildAhead(row) > 0 &&
      this.may(assemblyGrants.create, assemblyGrants.stock)
    );
  }

  /** "Not in stock yet: 1 × SPR-2005." */
  protected readonly outstandingText = computed(() => {
    const stock = this.stockOf();
    if (!stock) return '';
    const list = stock.components
      .filter((component) => component.outstanding > 0)
      .map((component) =>
        this.format().partOf(
          component.outstanding,
          component.unit,
          component.sku,
        ),
      );
    return list.length
      ? this.t()('assemblyOutstandingHint').replace('{list}', list.join(', '))
      : '';
  });
  /** "To be fitted later: 1 × SPR-2005." */
  protected readonly lateText = computed(() => {
    const list = (this.stockOf()?.components ?? [])
      .filter((component) => component.late > 0)
      .map((component) =>
        this.format().partOf(component.late, component.unit, component.sku),
      );
    return list.length
      ? this.t()('assemblyLate').replace('{list}', list.join(', '))
      : '';
  });
  /** A part of a finished piece is there now. */
  protected readonly canFit = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    return (
      permissions.includes(assemblyGrants.complete) &&
      (this.stockOf()?.components.some((c) => c.late > 0 && c.reserved > 0) ??
        false)
    );
  });
  protected readonly standing = computed(() => {
    const order = this.order();
    const stock = this.stockOf();
    return status(
      'assembly',
      order
        ? assemblyStanding(order, stock ? buildable(stock, order.open) : null)
        : '',
    );
  });
  /** What is missing, once it is known which parts are built here. */
  private readonly missing = computed(() =>
    this.partsKnown()
      ? (this.components() ?? []).filter((row) => (row.outstanding ?? 0) > 0)
      : [],
  );
  /** A missing part that has to be built first. */
  protected readonly toBuild = computed(() =>
    this.missing().find((row) => this.canBuildAhead(row)),
  );
  /** The assembly order a missing part is being built in. */
  protected readonly builtIn = computed(() =>
    this.missing()
      .flatMap((row) => this.aheadOf(row))
      .find(({ open }) => open > 0),
  );
  /** "What is missing" on the order buys the parts nobody builds. */
  protected readonly toBuy = computed(
    () =>
      !!this.salesOrder() &&
      this.missing().some(
        (row) => this.toBuildAhead(row) > 0 && !this.canBuildAhead(row),
      ),
  );
  /** Built and waiting to go into another assembly. */
  protected readonly installLink = computed(() => {
    const outer = this.goesInto();
    return this.order()?.state === 'completed' && outer?.state === 'open'
      ? outer
      : null;
  });
  /** The one highlighted action, by what holds the order up. */
  protected readonly main = computed(() => {
    const date = this.canProposeDate() ? 'date' : undefined;
    if (this.currentTask() !== 'parts')
      return (this.currentTask() === 'finish' && this.canFinish()) ||
        this.canShip() ||
        this.installLink()
        ? 'next'
        : date;
    if (this.toBuild()) return 'build';
    // What is ordered already is not bought again; its date is the question.
    if (this.toBuy()) return this.latePurchase() && date ? date : 'buy';
    return this.builtIn() ? 'open' : date;
  });
  private readonly shipped = computed(
    () => this.salesOrder()?.fulfillment?.status === 'shipped',
  );
  /** Everything is built and the order still waits for its delivery. */
  protected readonly canShip = computed(() => {
    const sales = this.salesOrder();
    return (
      this.order()?.state === 'completed' &&
      !this.goesInto() &&
      sales?.status === 'confirmed' &&
      !this.shipped()
    );
  });
  protected readonly canFinish = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    const order = this.order();
    const stock = this.stockOf();
    return (
      !!order?.open &&
      // Without a single complete set there is nothing to report.
      (!stock || buildable(stock, order.open) > 0) &&
      permissions.includes(assemblyGrants.complete) &&
      permissions.includes(assemblyGrants.stock)
    );
  });
  /** Fewer than this cannot be built: finished pieces and started files. */
  private readonly least = computed(() => {
    const order = this.order();
    const started = this.stockOf()?.units.filter((u) => !u.finished).length;
    return order ? order.completed + Math.min(started ?? 0, order.open) : 0;
  });
  protected readonly canLower = computed(() => {
    const order = this.order();
    const permissions = this.api.grant()?.permissions ?? [];
    return (
      order?.state === 'open' &&
      this.least() < order.quantity &&
      permissions.includes(assemblyGrants.create) &&
      permissions.includes(assemblyGrants.stock)
    );
  });
  protected readonly lowerRange = computed(() => {
    const order = this.order();
    if (!order) return '';
    const units = this.least() - order.completed;
    const text = this.t()(
      units ? 'assemblyLowerRangeUnits' : 'assemblyLowerRange',
    )
      .replace('{done}', String(order.completed))
      .replace('{units}', String(units))
      .replace('{total}', String(order.quantity));
    return this.least() ? text : `${text} ${this.t()('assemblyLowerNone')}`;
  });
  /** Parts, building, delivery: read from the stock and both orders. */
  protected readonly tasks = computed((): WorkTask[] => {
    const order = this.order();
    if (!order || order.state === 'cancelled') return [];
    const t = this.t();
    const stock = this.stockOf();
    const sales = this.salesOrder();
    const built = order.state === 'completed';
    const late = !!this.lateText();
    const outer = this.goesInto();
    const short = stock?.components.some((part) => part.outstanding > 0);
    const last = order.completions.at(-1);
    return [
      {
        id: 'parts',
        label:
          !built && stock && short
            ? t('assemblyStepPartsMissing')
                .replace('{count}', String(buildable(stock, order.open)))
                .replace('{open}', String(order.open))
            : t(built && late ? 'assemblyStepPartsLate' : 'assemblyStepParts'),
        icon: LucideBoxes,
        fragment: 'assembly-order-components',
        state: built
          ? late
            ? 'at_risk'
            : 'done'
          : stock
            ? short
              ? 'at_risk'
              : 'done'
            : undefined,
      },
      {
        id: 'finish',
        label: t('assemblyStepFinish'),
        icon: LucideHammer,
        fragment: 'assembly-order-facts',
        state: built ? 'done' : 'open',
        done: built && last ? { at: last.completedAt } : null,
      },
      ...(outer
        ? [
            {
              id: 'install',
              label: t('assemblyStepInstall').replace('{number}', outer.number),
              icon: LucideBoxes,
              route: [assemblyOrdersRoute, outer.id],
              queryParams: this.scopeQuery() ?? undefined,
              state:
                outer.state === 'completed'
                  ? ('done' as const)
                  : this.installLink()
                    ? ('open' as const)
                    : undefined,
            },
          ]
        : []),
      ...(outer
        ? []
        : [
            {
              id: 'delivery',
              label: t('assemblyStepDelivery'),
              icon: LucideTruck,
              ...(sales
                ? {
                    route: [salesOrdersRoute, order.salesOrderId],
                    queryParams: this.scopeQuery() ?? undefined,
                    fragment: 'sales-order-shipping',
                  }
                : {}),
              state: this.shipped()
                ? ('done' as const)
                : this.canShip()
                  ? ('open' as const)
                  : undefined,
            },
          ]),
    ];
  });
  /** Missing parts come first only while nothing at all can be built. */
  protected readonly currentTask = computed(() => {
    const order = this.order();
    const stock = this.stockOf();
    if (!order || order.state === 'cancelled') return undefined;
    if (order.state === 'completed')
      return this.canShip()
        ? 'delivery'
        : this.installLink()
          ? 'install'
          : undefined;
    return stock &&
      stock.components.some((part) => part.outstanding > 0) &&
      !buildable(stock, order.open)
      ? 'parts'
      : 'finish';
  });
  protected progress(order: AssemblyOrder) {
    return this.t()('assemblyProgress')
      .replace('{done}', String(order.completed))
      .replace('{total}', String(order.quantity));
  }

  // Report finished.
  private readonly dialog = viewChild<HlmDialog>('finishDialog');
  private readonly lowerDialog = viewChild<HlmDialog>('lowerDialog');
  protected readonly quantity = new FormControl('', { nonNullable: true });
  protected readonly total = new FormControl('', { nonNullable: true });
  protected readonly serials = new FormControl('', { nonNullable: true });
  private readonly takeBackDialog = viewChild<HlmDialog>('takeBackDialog');
  /** The reports of the line whose pieces are taken back, with what is left. */
  protected readonly reports = signal<readonly AssemblyCompletion[]>([]);
  protected readonly report = new FormControl('', { nonNullable: true });
  private readonly reportId = toSignal(this.report.valueChanges, {
    initialValue: '',
  });
  protected readonly reported = computed(() =>
    this.reports().find(({ commandId }) => commandId === this.reportId()),
  );
  protected readonly backQuantity = new FormControl('', { nonNullable: true });
  protected readonly reason = new FormControl('', { nonNullable: true });
  /** The serial numbers to take back; a single one needs no choice. */
  protected readonly chosen = linkedSignal<ReadonlySet<string>>(() => {
    const serials = this.reported()?.serialNumbers ?? [];
    return new Set(serials.length === 1 ? serials : []);
  });
  protected readonly busy = signal(false);
  protected readonly dialogNotice = signal<string | null>(null);
  /** The entry Inventory refused for missing parts; sent again it finishes. */
  protected readonly short = signal<string | null>(null);
  protected readonly notice = signal<Notice | null>(null);
  private command: { key: string; id: string } | null = null;
  private readonly loaded = linkedSignal({
    source: this.access,
    computation: () => false,
  });
  /** The order changed and what stands beside it is still to be read. */
  private readonly behind = linkedSignal({
    source: this.access,
    computation: () => false,
  });
  /** An open order is read again and again, but never under an entry. */
  private readonly following = computed(
    () =>
      this.loaded() &&
      (this.order()?.state === 'open' || this.behind()) &&
      !this.busy() &&
      this.dialog()?.stateComputed() !== 'open' &&
      this.lowerDialog()?.stateComputed() !== 'open' &&
      this.takeBackDialog()?.stateComputed() !== 'open',
  );
  private readonly abort = new AbortController();
  /** "3 of 4": how many of the open pieces the parts are there for. */
  protected readonly possible = computed(() => {
    const order = this.order();
    const stock = this.stockOf();
    return order?.state === 'open' && stock && order.open > 0
      ? this.t()('assemblyBuildableOf')
          .replace('{count}', String(buildable(stock, order.open)))
          .replace('{open}', String(order.open))
      : '';
  });
  protected readonly allowedText = computed(() => {
    const order = this.order();
    const stock = this.stockOf();
    return order && stock
      ? this.t()('assemblyFinishAllowed')
          .replace('{count}', String(buildable(stock, order.open)))
          .replace('{open}', String(order.open))
      : '';
  });

  constructor() {
    // Another entry is asked about again.
    merge(
      this.quantity.valueChanges,
      this.serials.valueChanges,
      this.total.valueChanges,
      this.report.valueChanges,
      this.backQuantity.valueChanges,
      this.reason.valueChanges,
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.short.set(null);
        this.dialogNotice.set(null);
      });
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => this.abort.abort());
    inject(AssistantPanel).about(() => {
      const number = this.order()?.number;
      return number ? { kind: 'assembly-order', code: number } : null;
    });
    inject(DocumentTitle).record(() => this.order()?.number);
    effect((onCleanup) => {
      const access = this.access();
      this.reloads();
      if (!access.id || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(access.id, controller.signal);
    });
    effect((onCleanup) => {
      if (!this.following()) return;
      const { next, stop } = whileVisible(refreshEvery, (signal) =>
        this.refresh(signal),
      );
      untracked(() => void next());
      onCleanup(stop);
    });
  }

  private async load(id: string, signal: AbortSignal) {
    const headers = this.api.requestHeaders();
    const permissions = this.api.grant()?.permissions ?? [];
    const read = await readAssemblyOrder(id, headers, signal);
    if (signal.aborted) return;
    this.read.set(read);
    if (read.kind !== 'ok') return;
    void this.loadPlanned(read.value, signal);
    const complete = await this.loadRest(read.value, signal);
    if (signal.aborted) return;
    this.behind.set(!complete && read.value.state === 'open');
    this.loaded.set(true);
  }

  /** What stands beside the order; false when some of it has to be read again. */
  private async loadRest(order: AssemblyOrder, signal: AbortSignal) {
    const headers = this.api.requestHeaders();
    const permissions = this.api.grant()?.permissions ?? [];
    const [stock, sales] = await Promise.all([
      permissions.includes(assemblyGrants.stock)
        ? readAssemblyStock(order.id, headers, signal)
        : Promise.resolve(null),
      permissions.includes(salesOrderRead)
        ? readSalesOrderDetail(order.salesOrderId, headers, signal)
        : Promise.resolve(null),
    ]);
    if (signal.aborted) return false;
    // What cannot be read for a moment keeps its last state.
    if (stock?.kind !== 'unavailable' || !this.stockOf()) this.stock.set(stock);
    if (sales?.kind !== 'unavailable')
      this.salesOrder.set(sales?.kind === 'found' ? sales.order : null);
    if (stock?.kind === 'ok')
      await this.loadOwnParts(order, stock.value, signal);
    return (
      !signal.aborted &&
      stock?.kind !== 'unavailable' &&
      sales?.kind !== 'unavailable'
    );
  }

  /** Pieces somebody else or a machine reported, without anything jumping. */
  private async refresh(signal: AbortSignal) {
    const known = this.order();
    if (!known || !this.api.credentialStillCurrent()) return;
    const headers = this.api.requestHeaders();
    const [read, sales] = await Promise.all([
      readAssemblyOrder(known.id, headers, signal),
      this.api.grant()?.permissions.includes(salesOrderRead)
        ? readSalesOrderDetail(known.salesOrderId, headers, signal)
        : null,
    ]);
    if (signal.aborted || read.kind === 'unavailable') return;
    if (read.kind !== 'ok') {
      this.read.set(read);
      return;
    }
    if (JSON.stringify(read.value) !== JSON.stringify(known)) {
      this.behind.set(true);
      this.read.set(read);
      // A booking whose answer was lost is there: the next one is a new one.
      if (
        read.value.completions.some(
          ({ commandId }) => commandId === this.command?.id,
        )
      )
        this.command = null;
    }
    // Sales may have changed the quantity meanwhile.
    if (
      sales?.kind === 'found' &&
      JSON.stringify(sales.order) !== JSON.stringify(this.salesOrder())
    )
      this.behind.set(true);
    if (this.behind() && (await this.loadRest(read.value, signal)))
      this.behind.set(false);
  }

  /** Which missing parts can be built here, and what is building them. */
  private async loadOwnParts(
    order: AssemblyOrder,
    stock: AssemblyStock,
    signal: AbortSignal,
  ) {
    const headers = this.api.requestHeaders();
    const missing = stock.components
      .filter((component) => component.outstanding > 0)
      .map(({ sku }) => sku);
    const [orders, parts] = await Promise.all([
      orderAssemblies(order.salesOrderId, headers, signal),
      missing.length ? assemblableArticles(missing, headers, signal) : null,
    ]);
    if (signal.aborted) return;
    if (orders.kind !== 'unavailable')
      this.siblings.set(orders.kind === 'ok' ? orders.value : []);
    if (parts?.kind !== 'unavailable')
      this.ownParts.set(
        new Set(parts?.kind === 'ok' ? parts.value.keys() : []),
      );
    this.partsKnown.set(true);
  }

  /** Where and when the work of this order is planned. */
  private async loadPlanned(order: AssemblyOrder, signal: AbortSignal) {
    if (!this.functions.workload() || !this.may(workloadGrants.read)) return;
    const read = await readWorkload({
      headers: this.api.requestHeaders(),
      signal,
    });
    if (signal.aborted || read.kind !== 'ok') return;
    const { jobs, groups, weeks } = read.value;
    const job = jobs.find(({ id }) => id.toLowerCase() === order.salesOrderId);
    this.job.set(job ?? null);
    const lines = (job?.steps ?? []).flatMap((step) => {
      const hours = openHours(step);
      if (
        !job ||
        !hours ||
        !stepAssemblies(job, step).some(
          ({ id }) => id.toLowerCase() === order.id,
        )
      )
        return [];
      const week = weeks
        .filter(({ start }) => start <= (step.from ?? ''))
        .at(-1);
      return [
        [
          groups.find(({ id }) => id === step.group_id)?.name ?? step.title,
          this.format().quantity(String(hours), 'H'),
          ...(week
            ? [
                this.t()('workloadWeek').replace(
                  '{number}',
                  String(week.number),
                ),
              ]
            : []),
        ].join(' · '),
      ];
    });
    this.planned.set(lines.length ? lines : null);
  }

  protected unitQuery(unit: string) {
    return { ...this.scopeQuery(), unit };
  }

  /** In the reader's words where Inventory's reason is known. */
  private refused(result: Refused) {
    if (result.kind === 'denied') return this.t()('assemblyWriteDenied');
    if (result.kind === 'unknown') return this.t()('assemblyWriteUnknown');
    const text = assemblyRefusals[result.reason ?? ''];
    return text
      ? this.t()(text)
      : this.t()('assemblyRefused').replace('{detail}', result.problem ?? '');
  }

  private failed(result: Refused) {
    this.notice.set({ text: this.refused(result), tone: 'error' });
  }

  private unitId: string | null = null;
  /** Starts the next file and goes there: the parts are recorded in it. */
  protected async startUnit() {
    const order = this.order();
    if (!order || this.busy()) return;
    this.unitId ??= crypto.randomUUID();
    const unitId = this.unitId;
    this.busy.set(true);
    const result = await startAssemblyUnit(
      order.id,
      { unitId },
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    this.busy.set(false);
    // A lost answer is asked again with the same ID.
    if (result.kind === 'unknown') return this.failed(result);
    this.unitId = null;
    if (result.kind !== 'ok') return this.failed(result);
    const unit = result.value.units.find(({ id }) => id === unitId);
    if (unit)
      await this.router.navigate([deliveredUnitsRoute, unit.serial], {
        queryParams: this.unitQuery(unit.id),
      });
  }

  private ahead: { key: string; id: string } | null = null;
  protected async buildAhead(row: ComponentRow) {
    const order = this.order();
    const quantity = this.toBuildAhead(row);
    if (!order || !row.lineId || !quantity || this.busy()) return;
    const key = `${row.lineId}/${quantity}`;
    if (this.ahead?.key !== key) this.ahead = { key, id: crypto.randomUUID() };
    this.busy.set(true);
    const result = await createAssemblyOrder(
      {
        id: this.ahead.id,
        salesOrderId: order.salesOrderId,
        lineId: row.lineId,
        quantity,
      },
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') return this.failed(result);
    this.ahead = null;
    if (result.kind !== 'ok') return this.failed(result);
    this.notice.set({
      text: this.t()('assemblyBuildAheadDone')
        .replace('{number}', result.value.number)
        .replace('{count}', String(quantity))
        .replace('{sku}', row.sku),
      tone: 'success',
    });
    this.siblings.update((known) => [...known, result.value]);
  }

  protected reload() {
    this.reloads.update((value) => value + 1);
  }

  /** The work steps of the sales order, for a person who may see them. */
  private readonly job = linkedSignal<unknown, Job | null>({
    source: this.access,
    computation: () => null,
  });
  private readonly finishing = toSignal(this.quantity.valueChanges, {
    initialValue: '',
  });
  /** "Grinding, Measuring": what nobody reported yet. A question, no ban. */
  protected readonly openSteps = computed(() => {
    const [order, job] = [this.order(), this.job()];
    if (!order || !job) return '';
    const last = Number(this.finishing()) >= order.open;
    return stepsLeft(job, order.id, last)
      .map(({ title }) => title)
      .join(', ');
  });

  protected openFinish() {
    const order = this.order();
    if (!order) return;
    // Somebody may have reported a step since the page was opened.
    void this.loadPlanned(order, this.abort.signal);
    const stock = this.stockOf();
    const allowed = stock ? buildable(stock, order.open) : order.open;
    this.quantity.setValue(String(allowed || order.open));
    this.short.set(null);
    this.serials.setValue(this.t()('assemblySerialsAutomatic'));
    this.dialogNotice.set(null);
    this.notice.set(null);
    this.dialog()?.open();
  }

  /** What the order still needs is proposed; without a change, no more. */
  protected openLower() {
    const order = this.order();
    if (!order) return;
    const needed = this.surplus() ? order.quantity - this.surplus() : 0;
    this.total.setValue(String(Math.max(needed, this.least())));
    this.dialogNotice.set(null);
    this.notice.set(null);
    this.lowerDialog()?.open();
  }

  protected async lower() {
    const order = this.order();
    if (!order || this.busy()) return;
    const value = this.total.value.trim();
    const count = /^(?:0|[1-9][0-9]{0,6})$/.test(value) ? Number(value) : -1;
    if (count < this.least() || count >= order.quantity) {
      this.dialogNotice.set(
        this.t()('assemblyLowerInvalid')
          .replace('{least}', String(this.least()))
          .replace('{most}', String(order.quantity - 1)),
      );
      return;
    }
    this.busy.set(true);
    this.dialogNotice.set(null);
    const result = await lowerAssemblyOrder(
      order.id,
      count,
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'ok') {
      this.dialogNotice.set(this.refused(result));
      return;
    }
    this.read.set({ kind: 'ok', value: result.value });
    this.lowerDialog()?.close();
    this.notice.set({
      text: this.t()(count ? 'assemblyLowered' : 'assemblyDropped').replace(
        '{count}',
        String(count),
      ),
      tone: 'success',
    });
    await this.loadRest(result.value, this.abort.signal);
  }

  /** The last report is proposed: a mistake is mostly seen at once. */
  protected openTakeBack(reports: readonly AssemblyCompletion[]) {
    this.reports.set(reports);
    this.report.setValue(reports.at(-1)?.commandId ?? '');
    this.backQuantity.setValue('1');
    this.reason.setValue('');
    this.dialogNotice.set(null);
    this.notice.set(null);
    this.takeBackDialog()?.open();
  }

  protected choose(serial: string, taken: boolean) {
    const chosen = new Set(this.chosen());
    if (taken) chosen.add(serial);
    else chosen.delete(serial);
    this.chosen.set(chosen);
    this.dialogNotice.set(null);
  }

  protected async takeBack() {
    const order = this.order();
    const done = this.reported();
    if (!order || !done || this.busy()) return;
    const serialNumbers = [...this.chosen()];
    const typed = this.backQuantity.value.trim();
    const count = done.serialNumbers.length
      ? serialNumbers.length
      : /^[1-9][0-9]{0,6}$/.test(typed)
        ? Number(typed)
        : 0;
    const reason = this.reason.value.trim();
    if (!count || count > done.quantity || !reason) {
      this.dialogNotice.set(
        !reason && count && count <= done.quantity
          ? this.t()('assemblyTakeBackNoReason')
          : done.serialNumbers.length
            ? this.t()('assemblyTakeBackNoSerial')
            : this.t()('assemblyTakeBackInvalid').replace(
                '{most}',
                String(done.quantity),
              ),
      );
      return;
    }
    const facts = { completionId: done.commandId, serialNumbers, reason };
    const key = JSON.stringify([order.id, count, facts]);
    if (this.command?.key !== key)
      this.command = { key, id: crypto.randomUUID() };
    this.busy.set(true);
    this.dialogNotice.set(null);
    const result = await takeBackCompletion(
      order.id,
      { commandId: this.command.id, quantity: count, ...facts },
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'unknown') this.command = null;
    if (result.kind !== 'ok') {
      this.dialogNotice.set(this.refused(result));
      return;
    }
    this.read.set({ kind: 'ok', value: result.value });
    this.takeBackDialog()?.close();
    this.notice.set({
      text: this.t()('assemblyTakenBack').replace('{count}', String(count)),
      tone: 'success',
    });
    await this.loadRest(result.value, this.abort.signal);
  }

  protected closed() {
    if (!this.busy()) this.dialogNotice.set(null);
  }

  protected async fitLate() {
    const order = this.order();
    if (!order || this.busy()) return;
    this.busy.set(true);
    const result = await fitLateParts(
      order.id,
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') this.stock.set(result);
    this.notice.set(
      result.kind === 'ok'
        ? { text: this.t()('assemblyLateFitted'), tone: 'success' }
        : {
            text: this.t()(
              result.kind === 'denied'
                ? 'assemblyWriteDenied'
                : 'assemblyWriteUnknown',
            ),
            tone: 'error',
          },
    );
  }

  /** The typed serial numbers, none for "automatic", or null if they do
   * not fit the pieces. */
  private serialNumbers(count: number): string[] | null {
    const value = this.serials.value.trim();
    if (
      !value ||
      ['automatisch', 'automatic'].includes(value.toLocaleLowerCase())
    )
      return [];
    const numbers = value
      .split(',')
      .map((serial) => serial.trim())
      .filter(Boolean);
    return numbers.length === count &&
      new Set(numbers).size === count &&
      numbers.every((serial) => serial.length <= 64)
      ? numbers
      : null;
  }

  protected async finish() {
    const order = this.order();
    if (!order || this.busy()) return;
    const value = this.quantity.value.trim();
    const count = /^[1-9][0-9]{0,6}$/.test(value) ? Number(value) : 0;
    if (!count || count > order.open) {
      this.dialogNotice.set(
        this.t()('assemblyFinishInvalid').replace('{open}', String(order.open)),
      );
      return;
    }
    const serialNumbers = this.serialNumbers(count);
    if (!serialNumbers) {
      this.dialogNotice.set(this.t()('assemblySerialsCount'));
      return;
    }
    const key = JSON.stringify([order.id, count, serialNumbers]);
    if (this.command?.key !== key)
      this.command = { key, id: crypto.randomUUID() };
    this.busy.set(true);
    this.dialogNotice.set(null);
    const headers = this.api.requestHeaders();
    const result = await completeAssemblyOrder(
      order.id,
      {
        commandId: this.command.id,
        quantity: count,
        serialNumbers,
        partsLater: this.short() === key,
      },
      headers,
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    if (result.kind === 'ok') {
      this.busy.set(false);
      this.command = null;
      this.read.set({ kind: 'ok', value: result.value });
      this.dialog()?.close();
      this.notice.set({
        text: this.t()('assemblyFinished').replace('{count}', String(count)),
        tone: 'success',
      });
      this.stock.set(
        await readAssemblyStock(order.id, headers, this.abort.signal),
      );
      return;
    }
    if (result.kind !== 'unknown') this.command = null;
    // Inventory books nothing when components are missing; it says which
    // and how many, or how many pieces are left (manufacturing 1.8).
    if ('missing' in result) {
      this.busy.set(false);
      if (result.piecesLeft !== null) {
        this.dialogNotice.set(
          this.t()('assemblyOverCompletion').replace(
            '{open}',
            String(result.piecesLeft),
          ),
        );
        this.reload();
        return;
      }
      if (result.missing.length) {
        this.short.set(key);
        this.dialogNotice.set(
          this.t()('assemblyShort').replace(
            '{list}',
            result.missing
              .map((item) =>
                this.format().partOf(item.value, item.unit, item.sku),
              )
              .join(', '),
          ),
        );
        // The reserved figures in the table changed with the refusal.
        this.stock.set(
          await readAssemblyStock(order.id, headers, this.abort.signal),
        );
        return;
      }
    }
    this.busy.set(false);
    this.dialogNotice.set(this.refused(result));
  }
}
