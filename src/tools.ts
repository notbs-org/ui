import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  deliveredUnitRead,
  deliveredUnitsPage,
  deliveredUnitsRoute,
  listDeliveredUnits,
  type DeliveredUnit,
} from './delivered-unit-api';
import type { Message } from './messages';
import { PageSearch } from './page-search';
import { PageStepper } from './page-stepper';
import { Preferences } from './preferences';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { ToolForm } from './tool-form';
import { Feedback, ListPanel, PageHeading } from './ui';
import { UnitNames } from './unit-names';
import { Values } from './values';

/** The company's own tools and test equipment: who has each, handed out and
 * taken back right in the list. */
@Component({
  selector: 'nabs-tools',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    ListPanel,
    PageHeading,
    PageStepper,
    RecordCell,
    RecordList,
    ToolForm,
  ],
  template: `
    <nabs-page-heading [title]="t()('tools')" [description]="t()('toolsHint')">
      @if (!access() && form.canChange()) {
        <button hlmBtn type="button" size="sm" (click)="form.open(null)">
          <nabs-action-icon action="create" />
          {{ t()('toolAdd') }}
        </button>
      }
    </nabs-page-heading>
    <nabs-tool-form #form [holders]="holders()" (saved)="keep($event)" />
    @if (access(); as error) {
      <nabs-feedback [message]="t()(error)" />
    } @else {
      <section
        nabsListPanel
        headingId="tools"
        aria-labelledby="tools"
        [showTitle]="false"
        [title]="t()('tools')"
      >
        @let list = loaded();
        @if (list === 'busy') {
          <nabs-feedback [message]="t()('busy')" />
        } @else if (list === 'denied') {
          <nabs-feedback tone="error" [message]="t()('unitDenied')" />
        } @else if (list === 'failed') {
          <nabs-feedback tone="error" [message]="t()('toolsFailed')" />
          <button
            hlmBtn
            variant="outline"
            type="button"
            class="justify-self-start"
            (click)="attempt.set(attempt() + 1)"
          >
            <nabs-action-icon action="retry" />
            {{ t()('unitRetry') }}
          </button>
        } @else {
          <nabs-record-list
            listId="tools"
            [caption]="t()('tools')"
            [hideCaption]="true"
            [columns]="columns()"
            [rows]="list.units"
            [pageOnly]="list.total > list.units.length"
            [emptyText]="t()(query() ? 'toolsNoMatch' : 'toolsNone')"
            key="id"
          >
            <ng-template [nabsCellOf]="list.units" nabsCell="action" let-tool>
              @if (tool.holder) {
                <button
                  hlmBtn
                  variant="outline"
                  size="sm"
                  type="button"
                  [disabled]="form.busy()"
                  [attr.aria-label]="t()('toolTakeBack') + ': ' + tool.serial"
                  (click)="form.takeBack(tool)"
                >
                  <nabs-action-icon action="undo" />
                  {{ t()('toolTakeBack') }}
                </button>
              } @else {
                <button
                  hlmBtn
                  variant="outline"
                  size="sm"
                  type="button"
                  [disabled]="form.busy()"
                  [attr.aria-label]="t()('toolHandOut') + ': ' + tool.serial"
                  (click)="form.open(tool)"
                >
                  <nabs-action-icon action="takeOver" />
                  {{ t()('toolHandOut') }}
                </button>
              }
            </ng-template>
          </nabs-record-list>
          @if (list.total > pageSize) {
            <nabs-page-stepper
              [page]="page()"
              [pageSize]="50"
              [resizable]="false"
              [complete]="true"
              [hasNext]="page() < pages()"
              [totalPages]="pages()"
              (previous)="page.set(page() - 1)"
              (next)="page.set(page() + 1)"
            />
          }
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
    }
  `,
})
export class Tools {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  private readonly names = new UnitNames();
  private readonly form = viewChild.required(ToolForm);
  protected readonly pageSize = deliveredUnitsPage;
  private readonly link = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  protected readonly access = computed<Message | null>(() => {
    if (!this.api.freshCredential()) return 'unitSignIn';
    const grant = this.api.grant();
    return (
      recordScopeStatus(
        recordLinkScope(this.link()),
        grant,
        this.api.grants(),
        deliveredUnitRead,
      ) ??
      (grant?.permissions.includes(deliveredUnitRead) ? null : 'unitDenied')
    );
  });
  protected readonly query = signal('');
  protected readonly attempt = signal(0);
  protected readonly page = linkedSignal({
    source: () => [this.query(), this.api.scopedContext()],
    computation: () => 1,
  });
  protected readonly loaded = signal<
    'busy' | 'denied' | 'failed' | { units: DeliveredUnit[]; total: number }
  >('busy');
  private readonly units = computed(() => {
    const list = this.loaded();
    return typeof list === 'string' ? [] : list.units;
  });
  protected readonly pages = computed(() => {
    const list = this.loaded();
    return typeof list === 'string'
      ? 1
      : Math.max(1, Math.ceil(list.total / this.pageSize));
  });
  protected readonly holders = computed(() =>
    this.units().flatMap(({ holder }) => (holder ? [holder.name] : [])),
  );
  protected readonly columns = computed<readonly RecordColumn<DeliveredUnit>[]>(
    () => {
      const t = this.t();
      return [
        {
          key: 'serial',
          label: t('unitServiceSerial'),
          header: true,
          summary: 'reference',
          value: (row) => row.serial,
          link: (row) => ({
            route: [deliveredUnitsRoute, row.serial],
            queryParams: {
              ...recordScopeQuery(this.api.grant()),
              unit: row.id,
            },
          }),
        },
        {
          key: 'article',
          label: t('unitArticle'),
          summary: 'title',
          value: (row) => this.names.articleText(row),
        },
        {
          key: 'holder',
          label: t('toolWith'),
          summary: 'status',
          value: (row) => row.holder?.name ?? t('toolInPlace'),
        },
        {
          key: 'since',
          label: t('toolSince'),
          value: (row) =>
            row.holder ? this.format().instantDay(row.holder.since) : '–',
          sort: (row) => row.holder?.since ?? '',
        },
        ...(this.form().canChange()
          ? [{ key: 'action', label: t('salesActions'), hiddenLabel: true }]
          : []),
      ];
    },
  );

  constructor() {
    inject(PageSearch).register({
      label: 'tools',
      placeholder: 'toolsSearch',
      url: 'shared',
      available: computed(() => !this.access()),
      query: this.query.asReadonly(),
      search: (text) => this.query.set(text.trim().slice(0, 64)),
      clear: () => this.query.set(''),
    });
    effect((cleanup) => {
      this.attempt();
      this.api.scopedContext();
      const text = this.query();
      const offset = (this.page() - 1) * this.pageSize;
      if (this.access() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      this.loaded.set('busy');
      void listDeliveredUnits(
        { text, stage: 'tool', offset },
        { headers: this.api.requestHeaders(), signal: controller.signal },
      ).then((read) => {
        if (controller.signal.aborted) return;
        if (read.kind !== 'ok')
          return this.loaded.set(read.kind === 'denied' ? 'denied' : 'failed');
        this.loaded.set(read.value);
        void this.names.read(read.value.units, controller.signal);
      });
    });
  }

  /** A changed tool stays where it is in the list; a new one is read. */
  protected keep(tool: DeliveredUnit) {
    if (!this.units().some(({ id }) => id === tool.id))
      return this.attempt.update((count) => count + 1);
    this.loaded.update((list) =>
      typeof list === 'string'
        ? list
        : {
            ...list,
            units: list.units.map((row) => (row.id === tool.id ? tool : row)),
          },
    );
  }
}
