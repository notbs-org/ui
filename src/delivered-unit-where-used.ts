import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { readVersions } from './article-versions-api';
import {
  deliveredUnitRead,
  deliveredUnitsRoute,
  findUnitsContaining,
  type DeliveredUnit,
  type UnitsContaining,
} from './delivered-unit-api';
import type { Message } from './messages';
import { readPartner } from './partner-api';
import { Preferences } from './preferences';
import { RecordList, type RecordColumn } from './record-list';
import { recordScopeQuery } from './record-links';
import { Feedback, ListPanel } from './ui';
import { Values } from './values';

type Mode = 'current' | 'delivered';
type Found =
  | { kind: 'busy' }
  | { kind: 'ok'; value: UnitsContaining }
  | { kind: 'denied' | 'missing' | 'unavailable' };

/** The delivered units this article is in: those it is installed in now (for
 * service) or those it shipped in. */
export const canFindDeliveredUnits = (permissions: readonly string[] = []) =>
  permissions.includes(deliveredUnitRead);

// Where-used for service: which delivered machines contain this article or
// one of its versions, directly or inside a numbered part. Read-only.
@Component({
  selector: 'nabs-delivered-unit-where-used',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmLabel,
    HlmNativeSelectImports,
    HlmToggleGroupImports,
    ListPanel,
    RecordList,
  ],
  template: `
    <section
      nabsListPanel
      headingId="article-delivered-units"
      aria-labelledby="article-delivered-units"
      [title]="t()('unitWhereUsed')"
    >
      <div class="flex flex-wrap items-end gap-3" recordFilters>
        <div class="grid gap-1.5">
          <label hlmLabel for="where-used-version">{{
            t()('unitWhereUsedVersion')
          }}</label>
          <hlm-native-select
            selectId="where-used-version"
            class="min-w-40"
            [value]="version()"
            (valueChange)="version.set($any($event) ?? '')"
          >
            <option hlmNativeSelectOption value="">
              {{ t()('unitWhereUsedAllVersions') }}
            </option>
            @for (item of versions(); track item.id) {
              <option hlmNativeSelectOption [value]="item.id">
                {{ item.label }}
              </option>
            }
          </hlm-native-select>
        </div>
        <div
          hlmToggleGroup
          type="single"
          variant="outline"
          role="group"
          [attr.aria-label]="t()('unitWhereUsedShow')"
          [value]="mode()"
          (valueChange)="choose($event)"
        >
          <button
            hlmToggleGroupItem
            value="current"
            type="button"
            class="data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
          >
            {{ t()('unitWhereUsedCurrent') }}
          </button>
          <button
            hlmToggleGroupItem
            value="delivered"
            type="button"
            class="data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
          >
            {{ t()('unitWhereUsedDelivered') }}
          </button>
        </div>
      </div>
      @let state = found();
      @if (state.kind === 'ok') {
        @if (state.value.total > state.value.units.length) {
          <p class="m-0 text-sm text-muted-foreground">
            {{ more(state.value) }}
          </p>
        }
        <nabs-record-list
          [caption]="t()('unitWhereUsed')"
          [hideCaption]="true"
          [rows]="state.value.units"
          [columns]="columns()"
          [emptyText]="
            t()(
              mode() === 'current'
                ? 'unitWhereUsedEmpty'
                : 'unitWhereUsedEmptyDelivered'
            )
          "
          key="id"
        />
      } @else if (state.kind === 'busy') {
        <nabs-record-list
          [caption]="t()('unitWhereUsed')"
          [hideCaption]="true"
          [rows]="null"
          [columns]="columns()"
          key="id"
        />
      } @else {
        <nabs-feedback [message]="t()(failure(state.kind))" tone="error" />
        @if (state.kind === 'unavailable') {
          <div>
            <button
              hlmBtn
              type="button"
              variant="outline"
              size="sm"
              (click)="attempt.set(attempt() + 1)"
            >
              <nabs-action-icon action="retry" />
              {{ t()('unitRetry') }}
            </button>
          </div>
        }
      }
    </section>
  `,
})
export class DeliveredUnitWhereUsed {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  readonly articleId = input.required<string>();
  /** Service asks what is installed now; the delivery record is one click away. */
  protected readonly mode = signal<Mode>('current');
  protected readonly version = signal('');
  protected readonly versions = signal<{ id: string; label: string }[]>([]);
  protected readonly found = signal<Found>({ kind: 'busy' });
  protected readonly attempt = signal(0);
  private readonly customers = signal<ReadonlyMap<string, string>>(new Map());
  private readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );

  protected readonly columns = computed<readonly RecordColumn<DeliveredUnit>[]>(
    () => [
      {
        key: 'serial',
        label: this.t()('unitServiceSerial'),
        header: true,
        summary: 'reference',
        value: (row) => row.serial,
        sort: (row) => row.serial,
        link: (row) => ({
          route: [deliveredUnitsRoute, row.serial],
          queryParams: { ...this.scopeQuery(), unit: row.id },
        }),
      },
      {
        key: 'machine',
        label: this.t()('unitArticle'),
        summary: 'title',
        value: (row) =>
          row.version ? `${row.sku} · ${row.version.label}` : row.sku,
      },
      {
        key: 'customer',
        label: this.t()('unitCustomer'),
        value: (row) =>
          (row.customerId && this.customers().get(row.customerId)) || '–',
      },
      {
        key: 'shipped',
        label: this.t()('unitDeliveredOn'),
        summary: 'figure',
        value: (row) =>
          row.shippedAt ? this.format().instant(row.shippedAt) : '–',
        sort: (row) => row.shippedAt ?? '',
      },
    ],
  );

  constructor() {
    effect((cleanup) => {
      const articleId = this.articleId();
      this.api.scopedContext();
      const controller = new AbortController();
      cleanup(() => controller.abort());
      this.versions.set([]);
      this.version.set('');
      void readVersions(
        articleId,
        this.api.requestHeaders(),
        controller.signal,
      ).then((read) => {
        if (controller.signal.aborted || read.kind !== 'ok') return;
        this.versions.set(
          read.value.items.flatMap((item) =>
            item.state === 'released' && item.label
              ? [{ id: item.id, label: item.label }]
              : [],
          ),
        );
      });
    });
    effect((cleanup) => {
      const filter = {
        articleId: this.articleId(),
        versionId: this.version() || null,
        current: this.mode() === 'current',
      };
      this.attempt();
      this.api.scopedContext();
      const controller = new AbortController();
      cleanup(() => controller.abort());
      this.found.set({ kind: 'busy' });
      const headers = this.api.requestHeaders();
      void findUnitsContaining(filter, {
        headers,
        signal: controller.signal,
      }).then((read) => {
        if (controller.signal.aborted) return;
        this.found.set(read.kind === 'ok' ? read : { kind: read.kind });
        if (read.kind === 'ok' && this.api.canReadPartners())
          void this.nameCustomers(read.value.units, headers, controller.signal);
      });
    });
  }

  private async nameCustomers(
    units: readonly DeliveredUnit[],
    headers: Record<string, string>,
    signal: AbortSignal,
  ) {
    const ids = [
      ...new Set(units.flatMap((unit) => unit.customerId ?? [])),
    ].filter((id) => !this.customers().has(id));
    await Promise.all(
      ids.map(async (id) => {
        const partner = await readPartner(headers, signal, id);
        if (!signal.aborted && partner.kind === 'ready')
          this.customers.update((known) =>
            new Map(known).set(id, partner.partner.name),
          );
      }),
    );
  }

  protected choose(value: unknown) {
    if (value === 'current' || value === 'delivered') this.mode.set(value);
  }

  protected more(found: UnitsContaining) {
    return this.t()('unitWhereUsedMore')
      .replace('{shown}', String(found.units.length))
      .replace('{total}', String(found.total));
  }

  protected failure(kind: 'denied' | 'missing' | 'unavailable'): Message {
    return kind === 'denied' ? 'unitWhereUsedDenied' : 'unitWhereUsedFailed';
  }
}
