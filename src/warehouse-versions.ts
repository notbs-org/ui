import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { readArticleStock, type StockRelease } from './article-stock-api';
import type { Message } from './messages';
import { orderShippingGrants } from './order-shipping-api';
import { Preferences } from './preferences';
import { RecordCell, RecordList } from './record-list';
import { Feedback } from './ui';
import type { Stock } from './warehouse-api';
import { UnitPipe } from './unit-pipe';

@Component({
  selector: 'nabs-warehouse-versions',
  styles: `
    :host:not(:empty) {
      display: grid;
      gap: var(--space-2);
      margin-block: var(--space-3);
    }
    button {
      justify-self: start;
    }
  `,
  imports: [UnitPipe, ActionIcon, Feedback, HlmButton, RecordCell, RecordList],
  template: `
    @if (allowed()) {
      <button
        hlmBtn
        type="button"
        variant="outline"
        size="sm"
        [attr.aria-expanded]="expanded()"
        (click)="toggle()"
      >
        <nabs-action-icon [action]="expanded() ? 'collapse' : 'expand'" />
        {{ t()('warehouseVersionStock') }}
      </button>
      @if (expanded()) {
        @if (response(); as result) {
          @if (result.kind === 'ok') {
            <nabs-record-list
              [caption]="
                t()('warehouseVersionPool') + ' · ' + (stock().unit | nabsUnit)
              "
              [rows]="result.rows"
              [phoneSort]="false"
              key="id"
            >
              <ng-template
                [nabsCellOf]="result.rows"
                nabsCell="version"
                [label]="t()('articleVersionColumn')"
                [sortValue]="(row) => row.label"
                let-row
                >{{ row.label }}</ng-template
              >
              <ng-template
                [nabsCellOf]="result.rows"
                nabsCell="physical"
                [label]="t()('stockPhysical')"
                [sortValue]="(row) => row.physical"
                numeric
                let-row
              >
                {{
                  row.physical?.toLocaleString(locale()) ??
                    t()('stockNotEvidenced')
                }}
              </ng-template>
              <ng-template
                [nabsCellOf]="result.rows"
                nabsCell="available"
                [label]="t()('warehouseFree')"
                [sortValue]="(row) => row.available"
                numeric
                let-row
              >
                {{ row.available.toLocaleString(locale()) }}
              </ng-template>
            </nabs-record-list>
          } @else {
            <nabs-feedback [message]="t()(result.message)" />
            @if (result.message === 'warehouseVersionsFailed') {
              <button
                hlmBtn
                type="button"
                variant="outline"
                size="sm"
                (click)="retry()"
              >
                <nabs-action-icon action="retry" />{{
                  t()('warehouseVersionRetry')
                }}
              </button>
            }
          }
        } @else {
          <nabs-feedback [message]="t()('busy')" />
        }
      }
    }
  `,
})
export class WarehouseVersions {
  readonly warehouse = input.required<string>();
  readonly stock = input.required<Stock>();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly locale = inject(Preferences).locale;
  protected readonly allowed = computed(() =>
    this.api.grant()?.permissions.includes(orderShippingGrants.read),
  );
  private readonly selection = computed(() => ({
    warehouse: this.warehouse(),
    stock: this.stock(),
    scope: this.api.scopedContext(),
  }));
  protected readonly expanded = linkedSignal(() => {
    this.selection();
    return false;
  });
  private readonly attempt = signal(0);
  private readonly request = computed(() =>
    this.allowed() && this.expanded()
      ? { ...this.selection(), attempt: this.attempt() }
      : null,
  );
  protected readonly response = linkedSignal({
    source: this.request,
    computation: ():
      | { kind: 'ok'; rows: StockRelease[] }
      | { kind: 'notice'; message: Message }
      | null => null,
  });
  protected toggle() {
    this.expanded.update((open) => !open);
  }
  protected retry() {
    this.attempt.update((value) => value + 1);
  }

  constructor() {
    effect((cleanup) => {
      const request = this.request();
      if (!request || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      const { stock, warehouse } = request;
      void readArticleStock(stock.sku, stock.revision, {
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((result) => {
        if (
          controller.signal.aborted ||
          this.request() !== request ||
          !this.api.credentialStillCurrent()
        )
          return;
        const pool = result.kind === 'ok' ? result.value.get(warehouse) : null;
        if (pool?.rows.length)
          this.response.set({ kind: 'ok', rows: pool.rows });
        else
          this.response.set({
            kind: 'notice',
            message:
              result.kind === 'denied'
                ? 'warehouseVersionsDenied'
                : result.kind === 'unavailable'
                  ? 'warehouseVersionsFailed'
                  : pool
                    ? 'warehouseVersionsLegacy'
                    : 'warehouseVersionsMissing',
          });
      });
    });
  }
}
