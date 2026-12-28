import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { FilterBar } from './filter-bar';
import type { Message } from './messages';
import { forgetClearedSearch, PageSearch } from './page-search';
import { exact } from './part-quantity';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import {
  readAllShelves,
  shelfGrants,
  type WarehouseShelves,
} from './shelf-api';
import { Feedback, PageHeading } from './ui';
import { UnitPipe } from './unit-pipe';
import { Values } from './values';
import { bookmarkSearchTerm } from './workspace-search-state';

// Every shelf (layout location) of the company's warehouses with what lies
// on it: the one stock-per-location view, as Inventory counts it.
@Component({
  imports: [
    RecordLink,
    UnitPipe,
    ActionIcon,
    Feedback,
    FilterBar,
    HlmButtonImports,
    HlmTableImports,
    PageHeading,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('shelfOverview')"
      [description]="t()('shelfOverviewIntro')"
    />
    <nabs-feedback [message]="message() ? t()(message()!) : ''" />
    @if (message() === 'shelfUnavailable') {
      <button hlmBtn variant="outline" type="button" (click)="load()">
        <nabs-action-icon action="retry" />
        {{ t()('shelfRetry') }}
      </button>
    }
    @if (query()) {
      <nabs-filter-bar
        [chipsOnly]="true"
        [active]="[{ key: 'q', label: '“' + query() + '”' }]"
        (cleared)="query.set('')"
        (removed)="query.set('')"
      />
    }
    @for (warehouse of shown(); track warehouse.warehouseId) {
      <section
        class="grid gap-2 rounded-lg border bg-card px-4 py-(--section-gap)"
        [attr.aria-label]="warehouse.name"
      >
        @if (warehouses().length > 1) {
          <h2 class="m-0 text-base font-semibold">{{ warehouse.name }}</h2>
        }
        <div class="overflow-x-auto">
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh scope="col">{{ t()('shelfColumn') }}</th>
                <th hlmTh scope="col" class="text-right">
                  {{ t()('shelfArticles') }}
                </th>
                <th hlmTh scope="col" class="text-right">
                  {{ t()('shelfPieces') }}
                </th>
                <th hlmTh scope="col">{{ t()('shelfContents') }}</th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (shelf of warehouse.shelves; track shelf.id) {
                <tr hlmTr>
                  <th hlmTh scope="row" class="font-normal">
                    <span class="font-mono">{{ shelf.code }}</span>
                    <span class="block text-muted-foreground">{{
                      shelf.name
                    }}</span>
                  </th>
                  <td hlmTd class="text-right tabular-nums">
                    {{ number(shelf.articles.length) }}
                  </td>
                  <td hlmTd class="text-right tabular-nums">
                    {{ total(shelf.articles) }}
                  </td>
                  <td hlmTd class="whitespace-normal">
                    @for (article of shelf.articles; track article.sku) {
                      <span class="mr-3 inline-block"
                        ><span class="font-mono"
                          ><nabs-record-link
                            kind="article"
                            [ref]="article.sku"
                            >{{ article.sku }}</nabs-record-link
                          ></span
                        >
                        {{ number(article.pieces) }}
                        {{ article.unit | nabsUnit }}</span
                      >
                    } @empty {
                      <span class="text-muted-foreground">{{
                        t()('shelfEmpty')
                      }}</span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @empty {
      @if (warehouses().length) {
        <nabs-feedback [message]="t()('shelfNoMatches')" />
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--section-gap, var(--space-4));
      min-inline-size: 0;
    }
  `,
})
export class ShelfOverview {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly format = inject(Values).format;
  protected readonly warehouses = signal<WarehouseShelves[]>([]);
  protected readonly message = signal<Message | null>(null);
  protected readonly query = signal('');
  protected readonly shown = computed(() => {
    const query = this.query().toLowerCase();
    return this.warehouses()
      .map((warehouse) => ({
        ...warehouse,
        shelves: warehouse.shelves.filter((shelf) =>
          [
            shelf.code,
            shelf.name,
            ...shelf.articles.map(({ sku }) => sku),
          ].some((text) => text.toLowerCase().includes(query)),
        ),
      }))
      .filter(({ shelves }) => shelves.length);
  });
  private readonly allowed = computed(() =>
    (this.api.grant()?.permissions ?? []).includes(shelfGrants.shelves),
  );
  private lifetime = new AbortController();

  constructor() {
    inject(PageSearch).register({
      label: 'shelfOverview',
      placeholder: 'searchPlaceholderShelves',
      url: 'shared',
      available: this.allowed,
      query: this.query.asReadonly(),
      search: (text) => this.query.set(text.trim()),
      clear: () => this.query.set(''),
    });
    forgetClearedSearch(this.query);
    const link = toSignal(inject(ActivatedRoute).queryParamMap, {
      requireSync: true,
    });
    effect(() => {
      const q = link().get('q');
      if (q && bookmarkSearchTerm(q)) this.query.set(q);
    });
    effect(() => {
      this.api.scopedContext();
      this.allowed();
      untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected async load() {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    const signal = this.lifetime.signal;
    this.warehouses.set([]);
    if (!this.allowed()) {
      this.message.set('shelfOverviewDenied');
      return;
    }
    this.message.set('busy');
    const read = await readAllShelves({
      headers: this.api.requestHeaders(),
      signal,
    });
    if (signal.aborted) return;
    if (read.kind !== 'ok') {
      this.message.set(
        read.kind === 'denied' ? 'shelfOverviewDenied' : 'shelfUnavailable',
      );
      return;
    }
    const withShelves = read.value.filter((item) => item.shelves.length);
    this.warehouses.set(withShelves);
    this.message.set(withShelves.length ? null : 'shelfOverviewEmpty');
  }

  /** Metres are not added to pieces: "12 · 40 m". */
  protected total(articles: readonly { pieces: number; unit: string }[]) {
    const sums = new Map<string, number>();
    for (const { pieces, unit } of articles)
      sums.set(unit, exact((sums.get(unit) ?? 0) + pieces));
    return (
      [...sums]
        .map(([unit, sum]) => this.format().amount(sum, unit))
        .join(' · ') || '0'
    );
  }

  protected number(value: number) {
    return new Intl.NumberFormat(this.preferences.locale()).format(value);
  }
}
