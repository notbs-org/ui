import { RecordIcon } from './record-icon';
import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideCog,
  LucideHammer,
  LucideTriangleAlert,
  LucideTruck,
  LucideUserCheck,
  LucideWrench,
} from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { ArticleVersionBadge, PartIcon } from './article-version';
import { ActionIcon, type ActionName } from './action-icon';
import { ArticleApi, isArticleId, type Article } from './article-api';
import {
  assemblyGrants,
  assemblyOrdersRoute,
  readAssemblyOrder,
} from './assembly-order-api';
import { BusinessDocuments } from './business-documents';
import { readVersions } from './article-versions-api';
import {
  deliveredUnitChange,
  deliveredUnitRead,
  deliveredUnitsRoute,
  detailText,
  listDeliveredUnits,
  partsMoved,
  readDeliveredUnit,
  readDeliveredUnits,
  readPartsToRecord,
  readWholeUnitHistory,
  type DeliveredUnit,
  type PartToRecord,
  type UnitChange,
  type UnitHistory,
  type UnitPart,
} from './delivered-unit-api';
import { DeliveredUnitDetails } from './delivered-unit-details';
import { DeliveredUnitService, unitKindLabel } from './delivered-unit-service';
import { documentGrants, documentsRoute } from './documents-api';
import { FigureTiles, type FigureTile } from './figure-tiles';
import { inboundMailRoute } from './mail-api';
import {
  assignMail,
  mailWorkGrants,
  readWorkMail,
  type WorkMail,
} from './mail-work-api';
import type { Message } from './messages';
import { orderShippingGrants, readOrderShipments } from './order-shipping-api';
import { partnersRoute, readPartner } from './partner-api';
import { Preferences } from './preferences';
import { WorkingTimeButton } from './working-time-button';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import type { OwnerCall } from './owner-client';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { readTimeline, type Timeline } from './record-file-api';
import { recordTitle } from './record-texts';
import {
  readSalesOrderDetail,
  salesOrdersRoute,
  type SalesOrder,
} from './sales-api';
import { invoiceGrants } from './sales-invoice-api';
import { readSalesDirectory } from './sales-directory-api';
import {
  listServiceCases,
  type ServiceCase,
  type ServiceCaseState,
} from './service-case-api';
import { ServiceCaseForm } from './service-case-form';
import {
  canBillServices,
  covers,
  readContractsFor,
  recurringInvoicesRoute,
  type RecurringInvoice,
} from './service-invoice-api';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { ToolForm } from './tool-form';
import { UnitMaintenance } from './unit-maintenance';
import { UnitPartsToRecord } from './unit-parts-to-record';
import { WarrantyForm } from './warranty-form';
import { statuses, Values } from './values';

type Load =
  | { kind: 'busy' | 'missing' | 'denied' | 'failed' }
  | { kind: 'choose'; units: DeliveredUnit[] }
  | { kind: 'unit'; unit: DeliveredUnit };

interface PartRow {
  key: string;
  articleId: string;
  sku: string;
  name: string;
  version: string | null;
  /** Built from parts of its own. */
  assembly: boolean;
  serial: string;
  lot: string;
  quantity: string;
  details: string;
  part: UnitPart;
  /** Where the part is: `2`, or `2.0` inside a numbered part. */
  place: string;
  /** A part inside the numbered part above it. */
  inner: boolean;
  /** Where the row's own product is, when it has a file of its own. */
  unit: { id: string; serial: string } | null;
  /** Part of a product with its own file: it is changed there. */
  foreign: boolean;
  depth: number;
  /** Inner parts sort with their numbered part and stay below it. */
  top: PartRow | null;
}

/** One line of the life story. */
interface LifeEntry {
  id: string;
  /** Orders the entries; `day` is what the line shows. */
  at: string;
  day: string;
  icon: ActionName;
  title: string;
  route?: string[];
  context?: string;
  state?: ServiceCaseState;
  /** A case that is not done: it can be changed and finished here. */
  serviceCase?: ServiceCase;
  /** The case this entry opened or closed, for links to it. */
  caseId?: string;
  parts: { label: Message; text: string; articleId: string }[];
  links: { text: string; route: string[]; query?: Record<string, string> }[];
}

/** "Jo Example" from `Jo Example <jo@example.test>`, else the address. */
/** What a mail says between its greeting and its closing, without the quoted mail. */
const mailCore = (text: string) =>
  text
    .replace(/\r/g, '')
    .replace(
      /^\s*(?:hallo|hi|hello|dear|guten (?:tag|morgen|abend)|moin|servus|sehr geehrte)[^\n]*\n/i,
      '',
    )
    .split(
      /\n\s*(?:>|--|(?:(?:mit )?(?:freundliche|viele|beste|liebe|herzliche)n? )?gr(?:ü|ue)(?:ß|ss)|(?:kind|best) regards|regards|mfg\b|lg\b)/i,
    )[0]
    .replace(/\n{2,}/g, '\n')
    .trim();

const senderName = (from: string) =>
  /^\s*"?([^"<]+?)"?\s*</.exec(from)?.[1] ?? from;

const localDay = (at: string) => {
  const date = new Date(at);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

// The file of one delivered product: its life story from assembly to the
// latest work, what is installed now and its customer. Service cases are
// opened here; recording the work appends an entry and closes the case. The
// delivery itself never changes.
@Component({
  selector: 'nabs-delivered-unit',
  imports: [
    RecordIcon,
    ArticleVersionBadge,
    PartIcon,
    WorkingTimeButton,
    ActionIcon,
    BusinessDocuments,
    DeliveredUnitDetails,
    DeliveredUnitService,
    Feedback,
    FigureTiles,
    HlmButton,
    ListPanel,
    PageHeading,
    RecordCell,
    RecordList,
    RouterLink,
    ServiceCaseForm,
    StatusLabel,
    ToolForm,
    UnitMaintenance,
    UnitPartsToRecord,
    WarrantyForm,
  ],
  template: `
    @let state = load();
    <nabs-page-heading
      [title]="title()"
      [subtitle]="subtitle()"
      [version]="unitVersion()"
      [forceTitle]="state.kind === 'unit'"
    >
      <span headingStatus>
        @if (state.kind === 'unit' && state.unit.stage) {
          @let shown = stages[state.unit.stage];
          <nabs-status-label [tone]="shown.tone" [icon]="shown.icon">{{
            t()(shown.label)
          }}</nabs-status-label>
        }
        @if (contract()) {
          <nabs-status-label class="ms-1" icon="done">{{
            t()('contractIn')
          }}</nabs-status-label>
        }
      </span>
      @if (state.kind === 'unit') {
        @if (canRecord() && state.unit.shippedAt) {
          <button hlmBtn type="button" size="sm" (click)="openCase(state.unit)">
            <nabs-action-icon action="create" />
            {{ t()('serviceCase') }}
          </button>
        }
        @if (state.unit.stage === 'tool' && tool.canChange()) {
          @if (state.unit.holder) {
            <button
              hlmBtn
              type="button"
              size="sm"
              [disabled]="tool.busy()"
              (click)="tool.takeBack(state.unit)"
            >
              <nabs-action-icon action="undo" />
              {{ t()('toolTakeBack') }}
            </button>
          } @else {
            <button
              hlmBtn
              type="button"
              size="sm"
              [disabled]="tool.busy()"
              (click)="tool.open(state.unit)"
            >
              <nabs-action-icon action="takeOver" />
              {{ t()('toolHandOut') }}
            </button>
            <button
              hlmBtn
              type="button"
              variant="ghost"
              size="sm"
              [disabled]="tool.busy()"
              (click)="tool.remove(state.unit)"
            >
              <nabs-action-icon action="remove" />
              {{ t()('toolRemove') }}
            </button>
          }
        }
      }
    </nabs-page-heading>
    <nabs-tool-form #tool (saved)="toolChanged($event)" />
    @if (access().error; as error) {
      <nabs-feedback [message]="t()(error)" />
    } @else if (state.kind === 'choose') {
      <section
        nabsListPanel
        headingId="unit-choice"
        aria-labelledby="unit-choice"
        [title]="t()('unitSeveral')"
      >
        <nabs-record-list
          [caption]="t()('unitSeveral')"
          [hideCaption]="true"
          [rows]="state.units"
          [columns]="choiceColumns()"
          key="id"
        />
      </section>
    } @else if (state.kind === 'unit') {
      @let unit = state.unit;
      @let record = history();
      <nabs-figure-tiles
        [label]="t()('deliveredUnitFigures')"
        [tiles]="tiles()"
      />
      @if (notice(); as message) {
        <nabs-feedback [message]="t()(message)" />
      }
      <div class="file">
        <div class="grid min-w-0 content-start gap-(--section-gap)">
          @if (canRecord() && !unit.shippedAt && record?.kind === 'ok') {
            <nabs-unit-parts-to-record
              [unitId]="unit.id"
              [revision]="revision()"
              [parts]="toRecord()"
              (changed)="reload($event === 'recorded' ? 'built' : 'stale')"
            />
          }
          <section
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
            aria-labelledby="unit-life"
          >
            <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 id="unit-life" class="m-0 text-base font-semibold">
                {{ t()('unitLife') }}
              </h2>
              @if (
                canRecord() &&
                (unit.shippedAt || unit.stage === 'tool') &&
                record?.kind === 'ok'
              ) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  (click)="recordWork(null)"
                >
                  <nabs-action-icon action="service" />
                  {{ t()('unitServiceRecord') }}
                </button>
              }
            </div>
            @if (!record) {
              <nabs-feedback [message]="t()('busy')" />
            } @else if (record.kind !== 'ok') {
              <nabs-feedback [message]="t()(historyMessage(record.kind))" />
            }
            @for (hint of lifeHints(); track hint) {
              <nabs-feedback [message]="t()(hint)" />
            }
            @if (record?.kind === 'ok' && !life().length) {
              <p class="m-0 text-sm text-muted-foreground">
                {{ t()('unitLifeNone') }}
              </p>
            }
            <ol class="m-0 list-none p-0" role="list">
              @for (item of life(); track item.id) {
                <li
                  class="entry scroll-mt-28 border-b py-3 outline-none last:border-b-0"
                  [class.chosen]="!!item.caseId && item.caseId === chosenCase()"
                  [id]="item.caseId ? 'case-' + item.caseId : item.id"
                  tabindex="-1"
                >
                  <time
                    class="date text-sm text-muted-foreground"
                    [attr.datetime]="item.day"
                    >{{ format().date(item.day) }}</time
                  >
                  <span
                    class="icon bg-accent text-accent-foreground"
                    aria-hidden="true"
                    ><nabs-action-icon [action]="item.icon"
                  /></span>
                  <div class="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      @if (item.serviceCase; as open) {
                        @if (canRecord()) {
                          <button
                            hlmBtn
                            type="button"
                            variant="link"
                            class="h-auto p-0 text-start text-base font-semibold whitespace-normal"
                            (click)="caseForm()?.open(caseUnit(unit), open)"
                          >
                            {{ item.title }}
                          </button>
                        } @else {
                          <span class="font-semibold">{{ item.title }}</span>
                        }
                      } @else if (item.route; as route) {
                        <a [routerLink]="route" [queryParams]="scopeQuery()">{{
                          item.title
                        }}</a>
                      } @else {
                        <span class="font-semibold">{{ item.title }}</span>
                      }
                      @if (item.state; as state) {
                        <nabs-status-label
                          [tone]="caseStates[state].tone"
                          [icon]="caseStates[state].icon"
                          >{{ t()(caseStates[state].label) }}</nabs-status-label
                        >
                      }
                    </div>
                    @if (item.context) {
                      <p class="m-0 text-sm text-muted-foreground">
                        {{ item.context }}
                      </p>
                    }
                    @for (line of item.parts; track $index) {
                      <p class="m-0 text-sm text-muted-foreground">
                        {{ t()(line.label) }}:
                        @if (canOpenArticles()) {
                          <a
                            [routerLink]="['/products', line.articleId]"
                            [queryParams]="scopeQuery()"
                            >{{ line.text }}</a
                          >
                        } @else {
                          {{ line.text }}
                        }
                      </p>
                    }
                    @if (item.links.length) {
                      <p class="m-0 text-sm">
                        @for (link of item.links; track link.text) {
                          @if (!$first) {
                            ·
                          }
                          <a
                            [routerLink]="link.route"
                            [queryParams]="{ ...scopeQuery(), ...link.query }"
                            ><nabs-record-icon
                              class="me-1.5 align-[-0.15em]"
                              [kind]="link.route[0]"
                            />{{ link.text }}</a
                          >
                        }
                      </p>
                    }
                    @if (
                      item.serviceCase && canRecord() && record?.kind === 'ok'
                    ) {
                      <button
                        hlmBtn
                        type="button"
                        variant="outline"
                        size="sm"
                        class="mt-1 justify-self-start"
                        (click)="recordWork(item.serviceCase)"
                      >
                        <nabs-action-icon action="finish" />
                        {{
                          t()(
                            item.serviceCase.kind === 'commissioning'
                              ? 'serviceCaseCommission'
                              : 'serviceCaseFinish'
                          )
                        }}
                      </button>
                    }
                    @if (item.serviceCase; as open) {
                      <nabs-working-time-button
                        class="mt-1"
                        kind="service_case"
                        size="sm"
                        [record]="open.id"
                        [number]="open.number"
                      />
                    }
                  </div>
                </li>
              }
            </ol>
          </section>
        </div>
        <div class="grid min-w-0 content-start gap-(--section-gap)">
          @if (!unit.shippedAt && unit.stage !== 'tool') {
            <section
              class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
              aria-labelledby="unit-origin"
            >
              <h2 id="unit-origin" class="mt-0 mb-2 text-base font-semibold">
                {{ t()('unitOrigin') }}
              </h2>
              <dl
                class="m-0 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm [&_dt]:text-muted-foreground"
              >
                @if (unit.installedIn; as outer) {
                  <dt>{{ t()('unitBuiltIn') }}</dt>
                  <dd class="m-0">
                    <a
                      [routerLink]="[deliveredUnits, outer.serial]"
                      [queryParams]="unitQuery(outer.id)"
                      ><nabs-record-icon
                        class="me-1.5 align-[-0.15em]"
                        kind="delivered-unit"
                      />{{ outer.sku }} · {{ outer.serial }}</a
                    >
                  </dd>
                }
                @if (unit.assembly && assemblyNumber(); as number) {
                  <dt>{{ t()('unitAssemblyOrder') }}</dt>
                  <dd class="m-0">
                    <a
                      [routerLink]="[assemblyOrders, unit.assembly?.orderId]"
                      [queryParams]="scopeQuery()"
                      ><nabs-record-icon
                        class="me-1.5 align-[-0.15em]"
                        kind="assembly-order"
                      />{{ number }}</a
                    >
                  </dd>
                }
                @if (orderNumber(); as number) {
                  <dt>{{ t()('unitForOrder') }}</dt>
                  <dd class="m-0">
                    <a
                      [routerLink]="[salesOrders, unit.orderId]"
                      [queryParams]="scopeQuery()"
                      ><nabs-record-icon
                        class="me-1.5 align-[-0.15em]"
                        kind="sales-order"
                      />{{ number }}</a
                    >
                  </dd>
                }
              </dl>
            </section>
          }
          @if (canRecord() && unit.shippedAt && record?.kind === 'ok') {
            <nabs-unit-parts-to-record
              [unitId]="unit.id"
              [revision]="revision()"
              [parts]="toRecord()"
              (changed)="reload($event === 'recorded' ? 'built' : 'stale')"
            />
          }
          @if (record?.kind === 'ok') {
            <section
              class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
              aria-labelledby="unit-now"
            >
              <h2 id="unit-now" class="mt-0 mb-2 text-base font-semibold">
                {{ t()('unitInstalledNow') }}
              </h2>
              @if (now().length) {
                <dl
                  class="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-sm"
                >
                  @for (row of now().slice(0, shortParts); track row.key) {
                    <dt
                      class="min-w-0 [overflow-wrap:anywhere]"
                      [style.padding-inline-start.rem]="row.depth"
                    >
                      @if (canOpenArticles()) {
                        <a
                          [routerLink]="['/products', row.articleId]"
                          [queryParams]="scopeQuery()"
                          >{{ row.name }}</a
                        >
                      } @else {
                        {{ row.name }}
                      }
                      @if (row.serial) {
                        <span class="block text-muted-foreground">
                          @if (row.unit; as own) {
                            <a
                              [routerLink]="[deliveredUnits, own.serial]"
                              [queryParams]="unitQuery(own.id)"
                              ><nabs-record-icon
                                class="me-1.5 align-[-0.15em]"
                                kind="delivered-unit"
                              />{{ serialText(row.serial) }}</a
                            >
                          } @else {
                            {{ serialText(row.serial) }}
                          }
                        </span>
                      }
                      @if (row.lot) {
                        <span class="block text-muted-foreground">{{
                          lotText(row.lot)
                        }}</span>
                      }
                      @if (row.details) {
                        <span class="block text-muted-foreground">{{
                          row.details
                        }}</span>
                      }
                    </dt>
                    <dd
                      class="m-0 flex items-start justify-end gap-1 text-end tabular-nums"
                    >
                      @if (!row.serial) {
                        {{ row.quantity }}
                      }
                      @if (canOrder()) {
                        <a
                          hlmBtn
                          variant="ghost"
                          size="icon-sm"
                          class="-my-1.5"
                          [routerLink]="[salesOrders, 'new']"
                          [queryParams]="partQuery(unit.id, row.articleId)"
                          [attr.aria-label]="orderLabel(row)"
                          [title]="orderLabel(row)"
                        >
                          <nabs-action-icon action="reorder" />
                        </a>
                      }
                      @if (canRecord() && !row.foreign) {
                        <button
                          hlmBtn
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          class="-my-1.5"
                          [attr.aria-label]="describeLabel(row)"
                          [title]="t()('unitDescribe')"
                          (click)="describePart(row)"
                        >
                          <nabs-action-icon action="edit" />
                        </button>
                      }
                    </dd>
                  }
                </dl>
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  class="mt-3"
                  aria-controls="unit-parts"
                  [attr.aria-expanded]="showParts()"
                  (click)="showParts.set(!showParts())"
                >
                  <nabs-action-icon
                    [action]="showParts() ? 'collapse' : 'list'"
                  />
                  {{ partsButton() }}
                </button>
              } @else {
                <p class="m-0 text-sm text-muted-foreground">
                  {{ t()('unitNoParts') }}
                </p>
              }
            </section>
          }
          @if (record?.kind === 'ok') {
            <section
              class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
              aria-labelledby="unit-details"
            >
              <div class="flex items-center justify-between gap-2">
                <h2 id="unit-details" class="m-0 text-base font-semibold">
                  {{ t()('unitDetails') }}
                </h2>
                @if (canRecord()) {
                  <button
                    hlmBtn
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    [attr.aria-label]="t()('unitDescribeUnit')"
                    [title]="t()('unitDescribe')"
                    (click)="describeUnit()"
                  >
                    <nabs-action-icon action="edit" />
                  </button>
                }
              </div>
              @if (recorded()?.details; as details) {
                @if (details.length) {
                  <dl
                    class="m-0 mt-2 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm [overflow-wrap:anywhere]"
                  >
                    @for (detail of details; track detail.name) {
                      <dt [class.col-span-2]="!detail.value">
                        {{ detail.name }}
                      </dt>
                      @if (detail.value) {
                        <dd class="m-0">{{ detail.value }}</dd>
                      }
                    }
                  </dl>
                } @else {
                  <p class="mt-1 mb-0 text-sm text-muted-foreground">
                    {{ t()('unitDetailsNone') }}
                  </p>
                }
              }
            </section>
          }
          @if (unit.shippedAt) {
            @if (maintenance(); as known) {
              @if (known.value || canRecord() || contract()) {
                <nabs-unit-maintenance
                  [unitId]="unit.id"
                  [label]="title()"
                  [value]="known.value"
                  [canChange]="canRecord()"
                  (changed)="maintenance.set({ value: $event })"
                >
                  @if (contract(); as covering) {
                    <p class="mt-2 mb-0">
                      {{ t()('contractIn') }}:
                      <a
                        [routerLink]="[recurringRoute, covering.id]"
                        [queryParams]="scopeQuery()"
                        >{{ covering.title }}</a
                      >
                    </p>
                  } @else if (canAgree() && unit.customerId) {
                    <a
                      hlmBtn
                      variant="outline"
                      size="sm"
                      class="me-2 mt-3"
                      [routerLink]="[recurringRoute, 'new']"
                      [queryParams]="{ ...scopeQuery(), unit: unit.id }"
                    >
                      <nabs-action-icon action="create" />
                      {{ t()('contractNew') }}
                    </a>
                  }
                </nabs-unit-maintenance>
              }
            }
            <section
              class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
              aria-labelledby="unit-customer"
            >
              <h2 id="unit-customer" class="mt-0 mb-2 text-base font-semibold">
                {{ t()('unitCustomer') }}
              </h2>
              @if (unit.customerId; as customer) {
                <p class="m-0">
                  @if (customerName(); as name) {
                    <a
                      [routerLink]="[partners, customer]"
                      [queryParams]="scopeQuery()"
                      ><nabs-record-icon
                        class="me-1.5 align-[-0.15em]"
                        kind="partner"
                      />{{ name }}</a
                    >
                  } @else {
                    {{ t()('unitCustomerUnread') }}
                  }
                </p>
                @if (others() > 0) {
                  <p class="mt-1 mb-0 text-sm">
                    <a
                      [routerLink]="[deliveredUnits]"
                      [queryParams]="customerQuery(customer)"
                      >{{ othersText() }}</a
                    >
                  </p>
                }
              } @else {
                <p class="m-0">{{ t()('unitNotRecorded') }}</p>
              }
            </section>
            <section
              class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
              aria-labelledby="unit-warranty"
            >
              <h2 id="unit-warranty" class="mt-0 mb-2 text-base font-semibold">
                {{ t()('unitWarranty') }}
              </h2>
              @if (unit.warranty; as warranty) {
                <p class="m-0">
                  {{ t()('unitWarrantyUntil') }}
                  {{ format().date(warranty.until) }}
                </p>
              }
              <p class="mt-1 mb-0 text-sm text-muted-foreground">
                {{ warrantyReason(unit) }}
              </p>
              @if (canRecord()) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  class="mt-3"
                  (click)="warrantyForm()?.open(unit)"
                >
                  <nabs-action-icon action="edit" />
                  {{ t()('unitWarrantyEdit') }}
                </button>
              }
            </section>
          }
        </div>
      </div>
      @if (showParts() && record?.kind === 'ok') {
        <div id="unit-parts" class="grid gap-(--section-gap)">
          <section
            nabsListPanel
            headingId="unit-current"
            aria-labelledby="unit-current"
            [title]="t()('unitAllInstalledNow')"
          >
            <nabs-record-list
              [caption]="t()('unitAllInstalledNow')"
              [hideCaption]="true"
              [rows]="now()"
              [columns]="nowColumns()"
              [phoneSort]="false"
              key="key"
            >
              <ng-template [nabsCellOf]="now()" nabsCell="sku" let-row
                ><span
                  [class]="row.inner ? 'inline-flex gap-1' : ''"
                  [style.padding-inline-start.rem]="row.depth * 1.25"
                >
                  @if (row.inner) {
                    <span aria-hidden="true" class="text-muted-foreground"
                      >↳</span
                    >
                  }
                  <span
                    ><nabs-part-icon [assembly]="row.assembly" />{{ row.sku }}
                    <nabs-article-version [label]="row.version" /></span></span
              ></ng-template>
              <ng-template [nabsCellOf]="now()" nabsCell="describe" let-row>
                @if (canOrder()) {
                  <a
                    hlmBtn
                    variant="ghost"
                    size="icon-sm"
                    [routerLink]="[salesOrders, 'new']"
                    [queryParams]="partQuery(unit.id, row.articleId)"
                    [attr.aria-label]="orderLabel(row)"
                    [title]="orderLabel(row)"
                  >
                    <nabs-action-icon action="reorder" />
                  </a>
                }
                @if (canRecord() && !row.foreign) {
                  <button
                    hlmBtn
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    [attr.aria-label]="describeLabel(row)"
                    [title]="t()('unitDescribe')"
                    (click)="describePart(row)"
                  >
                    <nabs-action-icon action="edit" />
                  </button>
                }
              </ng-template>
            </nabs-record-list>
          </section>
          @if (unit.shippedAt) {
            <section
              nabsListPanel
              headingId="unit-delivered"
              aria-labelledby="unit-delivered"
              [title]="t()('unitAsDelivered')"
            >
              <nabs-record-list
                [caption]="t()('unitAsDelivered')"
                [hideCaption]="true"
                [rows]="delivered()"
                [columns]="partColumns()"
                [phoneSort]="false"
                [emptyText]="t()('unitNoParts')"
                key="key"
              >
                <ng-template [nabsCellOf]="delivered()" nabsCell="sku" let-row
                  ><span
                    [class]="row.inner ? 'inline-flex gap-1' : ''"
                    [style.padding-inline-start.rem]="row.depth * 1.25"
                  >
                    @if (row.inner) {
                      <span aria-hidden="true" class="text-muted-foreground"
                        >↳</span
                      >
                    }
                    <span
                      ><nabs-part-icon [assembly]="row.assembly" />{{ row.sku }}
                      <nabs-article-version
                        [label]="row.version" /></span></span
                ></ng-template>
              </nabs-record-list>
            </section>
          }
        </div>
      }
      @if (canReadDocuments()) {
        <nabs-business-documents
          kind="delivered-unit"
          [entityId]="unit.id"
          [scope]="documentScope()"
        />
      }
      @if (canRecord() && record?.kind === 'ok') {
        <nabs-delivered-unit-service
          [unitId]="unit.id"
          [serialNumber]="unit.serial"
          [revision]="revision()"
          [parts]="installed()"
          [text]="partText"
          [skuOf]="skuOf"
          (changed)="reload($event)"
        />
      }
      @if (canRecord() && record?.kind === 'ok') {
        <nabs-delivered-unit-details
          [unitId]="unit.id"
          [revision]="revision()"
          [parts]="installed()"
          [building]="!unit.shippedAt"
          (changed)="reload($event)"
        />
      }
      <nabs-warranty-form (saved)="warrantySaved($event)" />
      <nabs-service-case-form (saved)="caseSaved($event)" (stale)="reload()" />
    } @else {
      <nabs-feedback [message]="t()(loadMessage(state.kind))" />
    }
    @if (retryable()) {
      <button
        hlmBtn
        type="button"
        variant="outline"
        size="sm"
        (click)="retry()"
      >
        <nabs-action-icon action="retry" />
        {{ t()('unitRetry') }}
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
      container-type: inline-size;
    }
    :host > button {
      justify-self: start;
    }
    .file {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
      align-items: start;
    }
    .entry {
      display: grid;
      grid-template-columns: 2.25rem minmax(0, 1fr);
      gap: 0.25rem 0.75rem;
      align-items: start;
    }
    .chosen {
      margin-inline: -0.75rem;
      padding-inline: 0.75rem;
      border-radius: var(--radius);
      background: var(--accent-soft);
    }
    .date {
      grid-column: 2;
    }
    .icon {
      display: grid;
      place-items: center;
      inline-size: 2.25rem;
      block-size: 2.25rem;
      border-radius: 50%;
      grid-column: 1;
      grid-row: 1 / span 2;
    }
    @container (min-width: 40rem) {
      .entry {
        grid-template-columns: 7rem 2.25rem minmax(0, 1fr);
      }
      .date,
      .icon {
        grid-column: auto;
        grid-row: auto;
      }
      .date {
        padding-block-start: 0.4rem;
      }
      .entry > div {
        padding-block-start: 0.3rem;
      }
    }
    @container (min-width: 60rem) {
      .file {
        grid-template-columns: minmax(0, 7fr) minmax(16rem, 3fr);
      }
    }
  `,
})
export class DeliveredUnitPage {
  protected readonly api = inject(ArticleApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly partners = partnersRoute;
  protected readonly deliveredUnits = deliveredUnitsRoute;
  protected readonly salesOrders = salesOrdersRoute;
  protected readonly assemblyOrders = assemblyOrdersRoute;
  protected readonly caseStates = statuses.serviceCase;
  protected readonly stages = statuses.unitStage;
  protected readonly shortParts = 6;
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  /** A serial number, or the unit's own ID. */
  protected readonly serial = computed(() => this.params().get('serial') ?? '');
  private readonly chosen = computed(() => this.query().get('unit'));
  /** The mail a service case is opened from. */
  private readonly mailId = computed(() => this.query().get('mail'));
  protected readonly access = computed<{
    error: Message | null;
    context?: unknown;
  }>(
    () => {
      const query = this.query();
      const extra = query.keys.filter(
        (key) => !['tenant', 'organization', 'unit', 'mail'].includes(key),
      );
      const scope = extra.length ? 'invalid' : recordLinkScope(query);
      if (!this.api.freshCredential())
        return { error: 'unitSignIn' as Message };
      const status = recordScopeStatus(
        scope,
        this.api.grant(),
        this.api.grants(),
        deliveredUnitRead,
      );
      if (status) return { error: status };
      if (!this.api.grant()?.permissions.includes(deliveredUnitRead))
        return { error: 'unitDenied' as Message };
      return { error: null, context: this.api.scopedContext() };
    },
    {
      // Taking the mail out of the address does not read the product again.
      equal: (a, b) => a.error === b.error && a.context === b.context,
    },
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly has = (permission: string) =>
    !!this.api.grant()?.permissions.includes(permission);
  protected readonly canRecord = computed(() => this.has(deliveredUnitChange));
  protected readonly canReadDocuments = computed(() =>
    this.has(documentGrants.read),
  );
  protected readonly documentScope = computed(() => this.api.grant());
  protected readonly notice = signal<Message | null>(null);
  protected readonly canOpenArticles = computed(() =>
    this.api.canSearchArticles(),
  );
  private readonly attempt = signal(0);
  protected readonly load = signal<Load>({ kind: 'busy' });
  protected readonly history = signal<
    | { kind: 'ok'; value: UnitHistory }
    | { kind: 'denied' | 'missing' | 'unavailable' }
    | null
  >(null);
  private readonly articles = signal<ReadonlyMap<string, Article>>(new Map());
  private readonly labels = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly customerName = signal<string | null>(null);
  private readonly cases = signal<ServiceCase[]>([]);
  private readonly casesFailed = signal(false);
  private readonly timeline = signal<Timeline | null>(null);
  private readonly timelineFailed = signal(false);
  protected readonly orderNumber = signal<string | null>(null);
  /** Later orders for this product: spare parts and work on it. */
  private readonly orders = signal<readonly SalesOrder[]>([]);
  protected readonly assemblyNumber = signal<string | null>(null);
  /** Parts whose number or lot the file does not know yet. */
  protected readonly toRecord = signal<readonly PartToRecord[]>([]);
  private readonly assembly = signal<DeliveredUnit['assembly']>(null);
  protected readonly recurringRoute = recurringInvoicesRoute;
  /** The contract that covers the product today. */
  protected readonly contract = signal<RecurringInvoice | null>(null);
  private readonly contractRead = signal(false);
  protected readonly canAgree = computed(
    () =>
      this.contractRead() &&
      canBillServices(this.api.grant()?.permissions ?? []),
  );
  /** null until read. */
  protected readonly maintenance = signal<{
    value: DeliveredUnit['maintenance'];
  } | null>(null);
  private readonly noteNumber = signal<string | null>(null);
  /** Further products delivered to the same customer. */
  protected readonly others = signal(0);
  protected readonly showParts = signal(false);
  protected readonly caseForm = viewChild(ServiceCaseForm);
  protected readonly warrantyForm = viewChild(WarrantyForm);
  private readonly unitDocuments = viewChild(BusinessDocuments);
  private readonly workForm = viewChild(DeliveredUnitService);
  private readonly mail = signal<WorkMail | null>(null);
  protected readonly recorded = computed(() => {
    const history = this.history();
    return history?.kind === 'ok' ? history.value : null;
  });
  protected readonly revision = computed(() => this.recorded()?.revision ?? 0);
  protected readonly installed = computed(() => this.recorded()?.current ?? []);
  protected readonly now = computed(() =>
    this.partRows(this.installed(), 'current'),
  );
  protected readonly delivered = computed(() =>
    this.partRows(this.recorded()?.delivered ?? [], 'delivered'),
  );
  protected readonly partsButton = computed(() =>
    this.showParts()
      ? this.t()('unitPartsHide')
      : this.t()(
          this.now().length === 1 ? 'unitPartsOne' : 'unitPartsAll',
        ).replace('{count}', String(this.now().length)),
  );
  protected readonly othersText = computed(() =>
    this.others() === 1
      ? this.t()('unitOther')
      : this.t()('unitOthers').replace('{count}', String(this.others())),
  );
  protected readonly lifeHints = computed<Message[]>(() => [
    ...(this.casesFailed() ? ['serviceCasesFailed' as const] : []),
    ...(this.timelineFailed() || this.timeline()?.incomplete.length
      ? ['unitLifeIncomplete' as const]
      : []),
  ]);
  protected readonly tiles = computed<FigureTile[]>(() => {
    const state = this.load();
    if (state.kind !== 'unit') return [];
    const t = this.t();
    const changes = this.recorded()?.changes.filter(
      ({ kind }) => kind !== 'details' && kind !== 'assembly',
    );
    const last = (changes ?? [])
      .map((change) => change.performedOn ?? localDay(change.changedAt))
      .sort()
      .at(-1);
    const replaced = (changes ?? []).filter(
      (change) =>
        change.kind === 'part_replaced' ||
        (change.removed.length && change.installed.length),
    ).length;
    const open = this.casesFailed()
      ? state.unit.openCases
      : this.cases().filter((item) => item.state !== 'done').length;
    if (state.unit.stage === 'tool')
      return [
        {
          id: 'with',
          icon: LucideUserCheck,
          label: t('toolWith'),
          value: state.unit.holder?.name ?? t('toolInPlace'),
          notes: state.unit.holder
            ? [
                `${t('toolSince')} ${this.format().instantDay(state.unit.holder.since)}`,
              ]
            : [],
        },
        {
          id: 'last-work',
          icon: LucideWrench,
          label: t('unitLastWork'),
          value: last ? this.format().date(last) : '–',
          notes: [],
        },
      ];
    if (!state.unit.shippedAt)
      return [
        {
          id: 'built',
          icon: LucideHammer,
          label: t('unitBuiltOn'),
          value: state.unit.assembly?.builtAt
            ? this.format().instantDay(state.unit.assembly.builtAt)
            : t('unitNotBuiltYet'),
          notes: [],
        },
        {
          id: 'parts',
          icon: LucideCog,
          label: t('unitPartsCount'),
          value: String(this.installed().length),
          notes: [],
        },
        {
          id: 'to-record',
          icon: LucideTriangleAlert,
          label: t('unitToRecord'),
          value: String(
            this.toRecord().filter((part) => part.quantity > part.recorded)
              .length,
          ),
          notes: [],
        },
      ];
    return [
      {
        id: 'delivered',
        icon: LucideTruck,
        label: t('unitDeliveredOn'),
        value: this.format().instantDay(state.unit.shippedAt),
        notes: [],
      },
      {
        id: 'last-work',
        icon: LucideWrench,
        label: t('unitLastWork'),
        value: last ? this.format().date(last) : '–',
        notes: [],
      },
      {
        id: 'open-cases',
        icon: LucideTriangleAlert,
        label: t('serviceCasesOpen'),
        value: String(open),
        notes: [],
      },
      {
        id: 'replaced',
        icon: LucideCog,
        label: t('unitReplacedParts'),
        value: changes ? String(replaced) : '–',
        notes: [],
      },
    ];
  });

  protected readonly life = computed<LifeEntry[]>(() => {
    const state = this.load();
    if (state.kind !== 'unit') return [];
    const { unit } = state;
    const t = this.t();
    const entries: LifeEntry[] = [];
    const done = new Map<string, ServiceCase>();
    for (const item of this.cases()) {
      if (item.state === 'done') {
        done.set(item.id, item);
        continue;
      }
      entries.push({
        id: item.id,
        at: item.createdAt,
        day: localDay(item.createdAt),
        icon: item.kind === 'commissioning' ? 'service' : 'warning',
        title: `${item.number} · ${item.problem}`,
        context: this.caseContext(item),
        state: item.state,
        serviceCase: item,
        caseId: item.id,
        parts: [],
        links: [],
      });
    }
    const recorded = this.recorded();
    // Newest first, so work of the same day stays in that order.
    for (const change of [...(recorded?.changes ?? [])].reverse()) {
      const item = change.caseId ? done.get(change.caseId) : undefined;
      entries.push({
        id: `work-${change.revision}`,
        // Work known by day only belongs at the end of that day.
        at: change.performedOn
          ? new Date(`${change.performedOn}T23:59:59`).toISOString()
          : change.changedAt,
        day: change.performedOn ?? localDay(change.changedAt),
        icon:
          change.kind === 'details'
            ? 'edit'
            : change.kind === 'assembly'
              ? 'assemble'
              : 'service',
        title: change.reason,
        context: [
          t(change.kind ? unitKindLabel(change.kind) : 'unitKindNone'),
          item ? `${item.number} · ${item.problem}` : null,
          this.recordedBy(change.changedBy),
        ]
          .filter(Boolean)
          .join(' · '),
        ...(item ? { state: item.state, caseId: item.id } : {}),
        parts:
          recorded && change.kind !== 'details'
            ? this.partLines(change, recorded)
            : [],
        links:
          unit.shippedAt &&
          change.changedAt > unit.shippedAt &&
          change.kind !== 'details' &&
          unit.customerId &&
          this.api.canCreateSalesDraft()
            ? [
                {
                  text: t('unitWorkOrder'),
                  route: [salesOrdersRoute, 'new'],
                  query: { unit: unit.id, work: String(change.revision) },
                },
              ]
            : [],
      });
    }
    for (const entry of this.timeline()?.entries ?? []) {
      const mail = entry.record.kind === 'mail';
      const { subject, title, from, to } = entry.title.params;
      const files = entry.attachments.length;
      entries.push({
        id: entry.id,
        at: entry.at,
        day: localDay(entry.at),
        icon: mail ? 'mail' : 'file',
        title:
          (mail ? subject : title) ||
          recordTitle(this.preferences.german() ? 'de' : 'en', entry.title),
        route: [mail ? inboundMailRoute : documentsRoute, entry.record.id],
        context: mail
          ? [
              entry.title.key === 'mail.received'
                ? t('unitMailFrom').replace('{from}', senderName(from ?? ''))
                : t('unitMailTo').replace('{to}', to ?? ''),
              files === 1
                ? t('unitMailFile')
                : files
                  ? t('unitMailFiles').replace('{count}', String(files))
                  : null,
            ]
              .filter(Boolean)
              .join(' · ')
          : t('unitDocument'),
        parts: [],
        links: [],
      });
    }
    for (const order of this.orders()) {
      if (!order.createdAt) continue;
      const [first, ...more] = order.lines;
      entries.push({
        id: `order-${order.id}`,
        at: order.createdAt,
        day: localDay(order.createdAt),
        icon: 'review',
        title: order.orderNumber
          ? t('unitOrderNumber').replace('{number}', order.orderNumber)
          : t('unitOrderDraft'),
        route: [salesOrdersRoute, order.id],
        context: [
          (first.name ?? first.sku) + (more.length ? ` +${more.length}` : ''),
          this.format().money(order.total, order.currency),
          order.status === 'cancelled' ? t('salesStatusCancelled') : null,
        ]
          .filter(Boolean)
          .join(' · '),
        parts: [],
        links: [],
      });
    }
    const order = this.orderNumber();
    const note = this.noteNumber();
    if (unit.shippedAt)
      entries.push({
        id: 'delivered',
        at: unit.shippedAt,
        day: localDay(unit.shippedAt),
        icon: 'dispatch',
        title: t('unitDeliveredOn'),
        parts: [],
        links:
          this.api.canReadSales() && unit.orderId
            ? [
                ...(note
                  ? [{ text: note, route: [salesOrdersRoute, unit.orderId] }]
                  : []),
                {
                  text: order
                    ? t('unitOrderNumber').replace('{number}', order)
                    : t('unitOpenOrder'),
                  route: [salesOrdersRoute, unit.orderId],
                },
              ]
            : [],
      });
    const assembly = this.assembly();
    if (assembly?.builtAt)
      entries.push({
        id: 'built',
        at: assembly.builtAt,
        day: localDay(assembly.builtAt),
        icon: 'assemble',
        title: unit.version
          ? t('unitBuiltTo').replace('{version}', unit.version.label)
          : t('unitBuilt'),
        parts: [],
        links: this.has('manufacturing.assembly-order.read')
          ? [
              {
                text: t('unitAssemblyOrder'),
                route: [assemblyOrdersRoute, assembly.orderId],
              },
            ]
          : [],
      });
    return entries.sort((a, b) => b.at.localeCompare(a.at));
  });

  protected readonly title = computed(() => {
    const state = this.load();
    if (state.kind !== 'unit') return this.serial();
    const { articleId, sku, serial } = state.unit;
    const article = articleId ? this.articles().get(articleId) : undefined;
    return `${article?.name ?? sku} · ${serial}`;
  });
  protected readonly subtitle = computed(() => {
    const state = this.load();
    if (state.kind !== 'unit') return '';
    return [this.customerName(), state.unit.sku].filter(Boolean).join(' · ');
  });
  protected readonly unitVersion = computed(() => {
    const state = this.load();
    return state.kind === 'unit' ? state.unit.version?.label : undefined;
  });
  protected readonly retryable = computed(() => {
    const state = this.load();
    const history = this.history();
    return (
      !this.access().error &&
      (state.kind === 'failed' ||
        (state.kind === 'unit' && history?.kind === 'unavailable'))
    );
  });
  protected readonly choiceColumns = computed<
    readonly RecordColumn<DeliveredUnit>[]
  >(() => [
    {
      key: 'sku',
      label: this.t()('unitArticle'),
      header: true,
      value: (row) => this.articleText(row.articleId, row.sku),
      link: (row) => ({
        route: [deliveredUnitsRoute, row.serial],
        queryParams: { ...this.scopeQuery(), unit: row.id },
      }),
    },
    {
      key: 'version',
      label: this.t()('unitVersion'),
      value: (row) => (row.version ? '' : this.t()('unitNotRecorded')),
      version: (row) => row.version?.label,
      sort: (row) => row.version?.label ?? '',
    },
    {
      key: 'shipped',
      label: this.t()('unitDeliveredOn'),
      value: (row) =>
        row.shippedAt ? this.format().instant(row.shippedAt) : '–',
      sort: (row) => row.shippedAt ?? '',
    },
  ]);
  protected readonly partColumns = computed<readonly RecordColumn<PartRow>[]>(
    () => [
      {
        key: 'sku',
        label: this.t()('sku'),
        header: true,
        summary: 'reference',
        // Like article versions elsewhere: `NM-PLATE-12 · v1.1`.
        value: (row) => this.partReference(row),
        sort: (row) => this.partReference(row.top ?? row),
      },
      {
        key: 'name',
        label: this.t()('unitPart'),
        summary: 'title',
        value: (row) => row.name,
        sort: (row) => (row.top ?? row).name,
      },
      {
        key: 'serial',
        label: this.t()('unitServiceSerial'),
        value: (row) => row.serial,
        link: (row) =>
          row.unit
            ? {
                route: [deliveredUnitsRoute, row.unit.serial],
                queryParams: this.unitQuery(row.unit.id),
              }
            : null,
        sort: (row) => (row.top ?? row).serial,
      },
      ...([...this.now(), ...this.delivered()].some(({ lot }) => lot)
        ? [
            {
              key: 'lot',
              label: this.t()('unitLot'),
              value: (row: PartRow) => row.lot,
            },
          ]
        : []),
      {
        key: 'quantity',
        label: this.t()('unitQuantity'),
        numeric: true,
        summary: 'figure',
        value: (row) => row.quantity,
        sort: (row) => (row.top ?? row).quantity,
      },
    ],
  );

  protected readonly nowColumns = computed<readonly RecordColumn<PartRow>[]>(
    () => [
      ...this.partColumns(),
      ...(this.now().some(({ details }) => details)
        ? [
            {
              key: 'details',
              label: this.t()('unitDetails'),
              value: (row: PartRow) => row.details,
            },
          ]
        : []),
      ...(this.canRecord() || this.canOrder()
        ? [
            {
              key: 'describe',
              label: this.t()('unitDescribe'),
              value: () => '',
            },
          ]
        : []),
    ],
  );
  private readonly detailsForm = viewChild(DeliveredUnitDetails);

  private readonly fragment = toSignal(this.route.fragment);
  /** The service case a link names: shown and marked in the history. */
  protected readonly chosenCase = computed(
    () => /^case-(.+)$/.exec(this.fragment() ?? '')?.[1] ?? null,
  );
  private readonly chosenShown = computed(() => {
    const id = this.chosenCase();
    return !!id && this.life().some((entry) => entry.caseId === id) ? id : null;
  });

  constructor() {
    afterRenderEffect(() => {
      const id = this.chosenShown();
      if (!id) return;
      const entry = document.getElementById(`case-${id}`);
      entry?.focus({ preventScroll: true });
      entry?.scrollIntoView({ block: 'center' });
    });
    effect((cleanup) => {
      const access = this.access();
      const serial = this.serial();
      const chosen = this.chosen();
      this.attempt();
      this.load.set({ kind: 'busy' });
      this.history.set(null);
      this.customerName.set(null);
      this.notice.set(null);
      this.cases.set([]);
      this.casesFailed.set(false);
      this.timeline.set(null);
      this.timelineFailed.set(false);
      this.orderNumber.set(null);
      this.orders.set([]);
      this.assemblyNumber.set(null);
      this.toRecord.set([]);
      this.assembly.set(null);
      this.maintenance.set(null);
      this.contract.set(null);
      this.contractRead.set(false);
      this.noteNumber.set(null);
      this.others.set(0);
      this.showParts.set(false);
      if (access.error || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void this.read(serial, chosen, access.context, controller.signal);
    });
  }

  private current(context: unknown, signal: AbortSignal) {
    return (
      !signal.aborted &&
      context === this.access().context &&
      this.api.credentialStillCurrent()
    );
  }

  private async read(
    serial: string,
    chosen: string | null,
    context: unknown,
    signal: AbortSignal,
  ) {
    const call = { headers: this.api.requestHeaders(), signal };
    const units = await this.find(serial, call);
    if (!this.current(context, signal)) return;
    if (units.kind !== 'ok') {
      this.load.set({
        kind:
          units.kind === 'denied'
            ? 'denied'
            : units.kind === 'missing'
              ? 'missing'
              : 'failed',
      });
      return;
    }
    const picked = chosen
      ? units.value.filter((unit) => unit.id === chosen)
      : units.value;
    if (!picked.length) {
      this.load.set({ kind: 'missing' });
      return;
    }
    void this.describe(
      picked.flatMap((unit) => (unit.articleId ? [unit.articleId] : [])),
      context,
      signal,
    );
    if (picked.length > 1) {
      this.load.set({ kind: 'choose', units: picked });
      return;
    }
    const [unit] = picked;
    this.load.set({ kind: 'unit', unit });
    if (unit.customerId && this.api.canReadPartners())
      void readPartner(call.headers, signal, unit.customerId).then(
        (partner) => {
          if (partner.kind === 'ready' && this.current(context, signal))
            this.customerName.set(partner.partner.name);
        },
      );
    void this.readAround(unit, context, signal);
    void this.readCases(unit.id, context, signal);
    const history = await readWholeUnitHistory(unit.id, call);
    if (!this.current(context, signal)) return;
    this.history.set(history.kind === 'ok' ? history : { kind: history.kind });
    void this.readToRecord(unit.id, context, signal);
    if (history.kind === 'ok')
      void this.describe(
        [
          ...history.value.units.flatMap(({ components }) => components),
          ...history.value.delivered,
          ...history.value.current,
          ...history.value.changes.flatMap((change) => [
            ...change.removed,
            ...change.installed,
          ]),
        ]
          .flatMap((part) => [part, ...part.components])
          .map((part) => part.articleId),
        context,
        signal,
      );
  }

  /** Only a hint: without an answer nothing is asked for. */
  private async readToRecord(
    unitId: string,
    context: unknown,
    signal: AbortSignal,
  ) {
    if (!this.canRecord() || !this.canOpenArticles()) return;
    const read = await readPartsToRecord(unitId, {
      headers: this.api.requestHeaders(),
      signal,
    });
    if (this.current(context, signal))
      this.toRecord.set(read.kind === 'ok' ? read.value : []);
  }

  protected unitQuery(unit: string) {
    return { ...this.scopeQuery(), unit };
  }

  /** Links name a unit by its serial number or by its own ID. */
  private async find(reference: string, call: OwnerCall) {
    if (isArticleId(reference)) {
      const one = await readDeliveredUnit(reference, call);
      if (one.kind === 'ok') return { ...one, value: [one.value] };
      if (one.kind !== 'missing') return one;
    }
    return readDeliveredUnits(reference, call);
  }

  private async readCases(
    unitId: string,
    context: unknown,
    signal: AbortSignal,
  ) {
    const read = await listServiceCases(
      { unitId },
      { headers: this.api.requestHeaders(), signal },
    );
    if (!this.current(context, signal)) return;
    this.casesFailed.set(read.kind !== 'ok');
    if (read.kind === 'ok') this.cases.set(read.value.cases);
  }

  /** What other records say about the unit; each only with its own right. */
  private async readAround(
    unit: DeliveredUnit,
    context: unknown,
    signal: AbortSignal,
  ) {
    const headers = this.api.requestHeaders();
    const call = { headers, signal };
    const current = () => this.current(context, signal);
    const mailId = this.mailId();
    await Promise.all([
      this.readMail(unit.id, context, signal),
      this.readUnit(unit, context, signal),
      !!unit.shippedAt &&
        this.has(invoiceGrants.read) &&
        readContractsFor(unit.id, headers, signal).then((read) => {
          if (read.kind !== 'ok' || !current()) return;
          const today = new Date().toLocaleDateString('sv');
          this.contract.set(
            read.value.find((item) => covers(item, today)) ?? null,
          );
          this.contractRead.set(true);
        }),
      unit.orderId &&
        this.api.canReadSales() &&
        readSalesOrderDetail(unit.orderId, headers, signal).then((read) => {
          if (read.kind === 'found' && current())
            this.orderNumber.set(read.order.orderNumber ?? null);
        }),
      !!unit.shippedAt &&
        this.api.canReadSales() &&
        readSalesDirectory(
          headers,
          signal,
          { field: 'for_instance_id', value: unit.id.toLowerCase() },
          undefined,
          50,
        ).then((read) => {
          if (read.kind === 'ready' && current())
            this.orders.set(read.page.items.map(({ order }) => order));
        }),
      unit.shippedAt &&
        unit.orderId &&
        this.has(orderShippingGrants.read) &&
        readOrderShipments(unit.orderId, headers, signal).then((read) => {
          if (read.kind === 'ok' && current())
            this.noteNumber.set(
              read.value.shipments.find((item) => item.id === unit.shipmentId)
                ?.note ?? null,
            );
        }),
      unit.customerId &&
        listDeliveredUnits({ customerId: unit.customerId }, call).then(
          (read) => {
            if (read.kind === 'ok' && current())
              this.others.set(Math.max(0, read.value.total - 1));
          },
        ),
      mailId &&
        this.canRecord() &&
        readWorkMail(mailId, headers, signal).then((read) => {
          if (read.kind !== 'ok' || !current()) return;
          this.mail.set(read.value);
          this.openCase(unit);
        }),
    ]);
  }

  private async readUnit(
    unit: DeliveredUnit,
    context: unknown,
    signal: AbortSignal,
  ) {
    const headers = this.api.requestHeaders();
    const read = await readDeliveredUnit(unit.id, { headers, signal });
    if (read.kind !== 'ok' || !this.current(context, signal)) return;
    this.assembly.set(read.value.assembly);
    this.maintenance.set({ value: read.value.maintenance });
    const order = read.value.assembly?.orderId;
    if (!order || unit.shippedAt || !this.has(assemblyGrants.read)) return;
    const found = await readAssemblyOrder(order, headers, signal);
    if (found.kind === 'ok' && this.current(context, signal))
      this.assemblyNumber.set(found.value.number);
  }

  private async readMail(
    unitId: string,
    context: unknown,
    signal: AbortSignal,
  ) {
    if (!this.has(mailWorkGrants.read)) return;
    const read = await readTimeline(
      `/v1/documents/timeline/delivered-unit/${unitId}`,
      { headers: this.api.requestHeaders(), signal },
    );
    if (!this.current(context, signal)) return;
    this.timelineFailed.set(read.kind !== 'ok');
    if (read.kind === 'ok') this.timeline.set(read.value);
  }

  private caseContext(item: ServiceCase) {
    const t = this.t();
    return [
      item.assignee ?? t('serviceCaseUnassigned'),
      item.dueOn
        ? t('serviceCaseUntil').replace(
            '{date}',
            this.format().date(item.dueOn),
          )
        : null,
      item.contact
        ? t(item.mailId ? 'serviceCaseFromMail' : 'serviceCaseFrom').replace(
            '{contact}',
            item.contact,
          )
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  protected caseUnit(unit: DeliveredUnit) {
    return { id: unit.id, label: this.title(), serial: unit.serial };
  }

  protected openCase(unit: DeliveredUnit) {
    const mail = this.mail();
    this.caseForm()?.open(
      this.caseUnit(unit),
      null,
      mail
        ? {
            problem: [mail.subject, mailCore(mail.text ?? '')]
              .filter(Boolean)
              .join('\n')
              .slice(0, 500),
            contact: senderName(mail.from).slice(0, 120),
            mailId: mail.id,
            text: mail.text ?? '',
          }
        : null,
    );
  }

  protected warrantyReason(unit: DeliveredUnit) {
    const t = this.t();
    if (unit.warranty?.agreed) return t('unitWarrantyAgreed');
    if (unit.stage === 'commissioning') return t('unitWarrantyWaiting');
    if (!unit.warranty) return t('unitWarrantyUnset');
    const day = unit.acceptedOn ?? (unit.shippedAt && localDay(unit.shippedAt));
    if (!day) return '';
    return t(
      unit.acceptedOn ? 'unitWarrantyAccepted' : 'unitWarrantyDelivered',
    ).replace('{date}', this.format().date(day));
  }

  protected toolChanged(unit: DeliveredUnit) {
    this.load.set({ kind: 'unit', unit });
  }

  protected warrantySaved(unit: DeliveredUnit | null) {
    if (unit) this.load.set({ kind: 'unit', unit });
    this.notice.set('unitWarrantySaved');
  }

  /** A commissioning case changes where the product stands. */
  private async readStage(id: string) {
    const context = this.access().context;
    const { signal } = new AbortController();
    const read = await readDeliveredUnit(id, {
      headers: this.api.requestHeaders(),
      signal,
    });
    if (read.kind === 'ok' && this.current(context, signal))
      this.load.set({ kind: 'unit', unit: read.value });
  }

  protected describeLabel(row: PartRow) {
    return this.t()('unitDescribePart').replace(
      '{name}',
      row.serial ? `${row.name} ${this.serialText(row.serial)}` : row.name,
    );
  }

  protected describePart({ name, part, place }: PartRow) {
    this.detailsForm()?.open({
      title: name,
      details: part.details,
      part: { key: place, part },
    });
  }

  protected describeUnit() {
    this.detailsForm()?.open({
      title: this.title(),
      details: this.recorded()?.details ?? [],
    });
  }

  protected recordWork(item: ServiceCase | null) {
    this.workForm()?.open(item);
  }

  /** The mail joins the product's file; the case keeps where it came from. */
  protected async caseSaved(item: ServiceCase) {
    const state = this.load();
    if (state.kind !== 'unit') return;
    const context = this.access().context;
    const { signal } = new AbortController();
    this.cases.update((known) => [
      item,
      ...known.filter((other) => other.id !== item.id),
    ]);
    this.notice.set('serviceCaseSaved');
    if (item.kind === 'commissioning') void this.readStage(state.unit.id);
    const mail = this.mail();
    if (!mail || item.mailId !== mail.id) return;
    this.mail.set(null);
    if (this.has(mailWorkGrants.process)) {
      const tied = await assignMail(
        mail.id,
        {
          references: [
            { kind: 'delivered-unit', id: state.unit.id },
            { kind: 'service-case', id: item.id, number: item.number },
          ],
        },
        this.api.requestHeaders(),
        AbortSignal.timeout(15_000),
      );
      if (!this.current(context, signal)) return;
      if (tied.kind !== 'ok') this.notice.set('serviceCaseMailNotTied');
      else await this.readMail(state.unit.id, context, signal);
    }
    // Another case from the same mail would be a mistake.
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { mail: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected customerQuery(customer: string) {
    return { ...this.scopeQuery(), customer };
  }

  protected lotText(lot: string) {
    return this.t()('unitLotText').replace('{lot}', lot);
  }

  protected serialText(serial: string) {
    return this.t()('unitSerial').replace('{serial}', serial);
  }

  // Article numbers, names and version labels come from Master Data.
  private async describe(ids: string[], context: unknown, signal: AbortSignal) {
    if (!this.api.canSearchArticles()) return;
    const missing = [...new Set(ids)].filter((id) => !this.articles().has(id));
    const headers = this.api.requestHeaders();
    await Promise.all(
      missing.map(async (id) => {
        const [article, versions] = await Promise.all([
          this.api.get(id, signal),
          readVersions(id, headers, signal),
        ]);
        if (!this.current(context, signal)) return;
        if ('article' in article)
          this.articles.update((known) =>
            new Map(known).set(id, article.article),
          );
        if (versions.kind === 'ok')
          this.labels.update((known) => {
            const next = new Map(known);
            for (const version of versions.value.items)
              if (version.label) next.set(version.id, version.label);
            return next;
          });
      }),
    );
  }

  protected articleText(articleId: string | null, sku?: string) {
    const article = articleId ? this.articles().get(articleId) : undefined;
    return article
      ? `${article.sku} · ${article.name}`
      : (sku ?? this.t()('unitPartUnread'));
  }

  private partLabel(part: UnitPart) {
    const article = this.articles().get(part.articleId);
    return {
      sku: article?.sku ?? null,
      name: article?.name ?? null,
      version: this.labels().get(part.versionId) ?? null,
    };
  }

  private readonly innerUnits = computed(
    () => new Map(this.recorded()?.units.map((unit) => [unit.id, unit])),
  );

  protected partRows(parts: readonly UnitPart[], list: string): PartRow[] {
    const units = this.innerUnits();
    const row = (
      part: UnitPart,
      place: string,
      top: PartRow | null,
      depth: number,
      foreign: boolean,
    ): PartRow => {
      const { sku, name, version } = this.partLabel(part);
      const own = part.unitId ? units.get(part.unitId) : undefined;
      return {
        unit: own ? { id: own.id, serial: own.serial } : null,
        foreign,
        depth,
        lot: part.lot ?? '',
        key: `${list}-${place}`,
        place,
        part,
        details: part.details.map(detailText).join(', '),
        articleId: part.articleId,
        sku: sku ?? '–',
        name: name ?? this.t()('unitPartUnread'),
        version,
        assembly: !!(own?.components ?? part.components).length,
        serial: part.serial ?? own?.serial ?? '',
        quantity: this.format().quantity(
          part.quantity.value,
          part.quantity.unit,
        ),
        inner: !!top,
        top,
      };
    };
    // A product inside brings what is in it now, level by level.
    const below = (
      part: UnitPart,
      place: string,
      top: PartRow | null,
      depth: number,
      foreign: boolean,
    ): PartRow[] => {
      const outer = row(part, place, top, depth, foreign);
      const own = outer.unit ? units.get(outer.unit.id) : undefined;
      return [
        outer,
        ...(own?.components ?? part.components).flatMap((inner, at) =>
          depth < 10
            ? below(
                inner,
                `${place}.${at}`,
                top ?? outer,
                depth + 1,
                foreign || !!own,
              )
            : [],
        ),
      ];
    };
    return parts.flatMap((part, index) =>
      below(part, `${index}`, null, 0, false),
    );
  }

  protected partReference(row: PartRow) {
    return row.version ? `${row.sku} · ${row.version}` : row.sku;
  }

  /** `NM-DRIVE · Drive module v1.0 · S/N D-17`, inner parts in brackets. */
  protected readonly partText = (part: UnitPart): string => {
    const { sku, name, version } = this.partLabel(part);
    const numbered = !!part.serial || !!part.unitId;
    return [
      `${numbered ? '' : `${this.format().quantity(part.quantity.value, part.quantity.unit)} `}${
        sku ?? this.t()('unitPartUnread')
      }${name ? ` · ${name}` : ''}${version ? ` ${version}` : ''}`,
      part.serial ? this.serialText(part.serial) : null,
      part.components.length
        ? `(${part.components.map((inner) => this.partText(inner)).join(', ')})`
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  protected readonly skuOf = (articleId: string) =>
    this.articles().get(articleId)?.sku ?? null;

  /** Spare parts are ordered for the customer who has the product. */
  protected readonly canOrder = computed(() => {
    const state = this.load();
    return (
      state.kind === 'unit' &&
      !!state.unit.shippedAt &&
      !!state.unit.customerId &&
      this.api.canCreateSalesDraft()
    );
  });
  protected partQuery(unit: string, part: string) {
    return { ...this.scopeQuery(), unit, part };
  }
  protected orderLabel(row: PartRow) {
    return this.t()('unitSparePartOrder').replace('{part}', row.name);
  }

  private partLines(change: UnitChange, history: UnitHistory) {
    const { removed, installed } = partsMoved(change, history);
    const line = (label: Message) => (part: UnitPart) => ({
      label,
      text: this.partName(part),
      articleId: part.articleId,
    });
    return [
      ...removed.map(line('unitRemoved')),
      ...installed.map(line('unitInstalled')),
    ];
  }

  /** `Servo motor (No. SM48-21307)` or `2 pcs Limit switch`. */
  private partName(part: UnitPart) {
    const { sku, name } = this.partLabel(part);
    const text = name ?? sku ?? this.t()('unitPartUnread');
    const serial =
      part.serial ??
      (part.unitId && this.innerUnits().get(part.unitId)?.serial);
    if (serial) return `${text} (${this.serialText(serial)})`;
    const pieces = `${this.format().quantity(part.quantity.value, part.quantity.unit)} ${text}`;
    return part.lot ? `${pieces} (${this.lotText(part.lot)})` : pieces;
  }

  // Inventory records only the actor ID; the session names only the
  // current actor.
  protected recordedBy(id: string) {
    return id.toLowerCase() === this.api.actorId()?.toLowerCase()
      ? this.t()('stepByYou')
      : this.t()('stepByOther');
  }

  /** After an entry (or a refused stale one) read the unit again. */
  protected async reload(
    why: 'recorded' | 'described' | 'built' | 'stale' = 'stale',
  ) {
    const state = this.load();
    if (state.kind !== 'unit') return;
    const context = this.access().context;
    const controller = new AbortController();
    this.notice.set(
      (
        {
          recorded: 'unitServiceRecorded',
          described: 'unitDetailsSaved',
          built: 'unitDetailsSaved',
          stale: 'unitServiceStale',
        } as const
      )[why],
    );
    void this.readCases(state.unit.id, context, controller.signal);
    void this.readUnit(state.unit, context, controller.signal);
    const history = await readWholeUnitHistory(state.unit.id, {
      headers: this.api.requestHeaders(),
      signal: controller.signal,
    });
    if (!this.current(context, controller.signal) || this.load() !== state)
      return;
    this.history.set(history.kind === 'ok' ? history : { kind: history.kind });
    void this.readToRecord(state.unit.id, context, controller.signal);
    if (why === 'recorded') {
      void this.readStage(state.unit.id);
      // Photos of the work came with it.
      void this.readMail(state.unit.id, context, controller.signal);
      this.unitDocuments()?.reload();
    }
    if (history.kind === 'ok')
      void this.describe(
        history.value.changes
          .flatMap((change) => [...change.removed, ...change.installed])
          .concat(history.value.units.flatMap(({ components }) => components))
          .flatMap((part) => [part, ...part.components])
          .map((part) => part.articleId),
        context,
        controller.signal,
      );
  }

  protected loadMessage(kind: Load['kind']): Message {
    return kind === 'missing'
      ? 'unitNotFound'
      : kind === 'denied'
        ? 'unitDenied'
        : kind === 'failed'
          ? 'unitFailed'
          : 'busy';
  }

  protected historyMessage(kind: 'denied' | 'missing' | 'unavailable') {
    return kind === 'denied'
      ? ('unitDenied' as const)
      : kind === 'missing'
        ? ('unitNotFound' as const)
        : ('unitFailed' as const);
  }

  protected retry() {
    this.attempt.update((value) => value + 1);
  }
}
