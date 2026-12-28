import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import {
  createReorderDrafts,
  orderPurchasingGrants as grants,
  readReorderProposal,
  type OrderPurchaseOrder,
  type ReorderArticle,
  type ReorderProposal,
} from './order-purchasing-api';
import { Preferences } from './preferences';
import { ProposedOrders } from './proposed-orders';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { articleBySkuRoute } from './record-link';
import { recordScopeQuery } from './record-links';
import { RecordList, type RecordColumn } from './record-list';
import { StockPurchaseOrders } from './stock-purchase-orders';
import { Feedback, ListPanel, PageHeading } from './ui';
import { UnresolvedParts } from './unresolved-parts';
import { Values } from './values';

// Reorder to the minimum stock (core#717/#720): the articles below their
// minimum, Procurement's proposal per preferred supplier and, on an explicit
// command, the drafts for stock. Every figure is Procurement's answer.
@Component({
  imports: [
    ActionIcon,
    HlmButtonImports,
    Feedback,
    ListPanel,
    PageHeading,
    ProposedOrders,
    RecordList,
    RouterLink,
    StockPurchaseOrders,
    UnresolvedParts,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('reorder')"
      [description]="t()('reorderIntro')"
    />
    @let notice = readMessage();
    @if (notice && notice !== 'busy') {
      <nabs-feedback tone="error" [message]="t()(notice)" />
      @if (notice === 'reorderUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="load()">
          <nabs-action-icon action="retry" />
          {{ t()('reorderRetry') }}
        </button>
      }
    }
    @if (notice === 'busy' || proposal()) {
      <section
        nabsListPanel
        headingId="reorder-articles"
        aria-labelledby="reorder-articles"
        [title]="t()('reorderArticles')"
      >
        @if (proposal(); as current) {
          @if (!current.complete) {
            <p class="m-0">{{ t()('reorderIncomplete') }}</p>
          }
          @if (!current.articles.length) {
            <p class="m-0">{{ t()('reorderNothing') }}</p>
            <p class="m-0 text-sm text-muted-foreground">
              {{ t()('reorderSetMinimum') }}
            </p>
          }
        }
        @if (notice === 'busy' || proposal()?.articles?.length) {
          <nabs-record-list
            listId="reorder"
            [caption]="t()('reorderArticles')"
            [hideCaption]="true"
            [columns]="columns()"
            [rows]="proposal()?.articles ?? null"
            [key]="articleKey"
          />
        }
      </section>
    }
    @if (proposal(); as current) {
      @if (current.purchaseOrders.length || current.unresolved.length) {
        <section
          nabsListPanel
          class="mt-4"
          headingId="reorder-proposal"
          aria-labelledby="reorder-proposal"
          [title]="t()('reorderProposal')"
        >
          <nabs-proposed-orders [orders]="current.purchaseOrders" />
          @if (current.unresolved.length) {
            <h3 class="m-0 text-sm font-semibold">
              {{ t()('orderPurchasingUnresolved') }}
            </h3>
            <nabs-unresolved-parts [parts]="current.unresolved" />
          }
          @if (current.purchaseOrders.length) {
            <p id="reorder-create-help" class="m-0">
              {{ t()(canDraft() ? 'reorderCreateHelp' : 'reorderCreateRole') }}
            </p>
            @if (canDraft()) {
              <div>
                <button
                  hlmBtn
                  type="button"
                  aria-describedby="reorder-create-help"
                  [disabled]="busy()"
                  (click)="create()"
                >
                  <nabs-action-icon action="create" />
                  {{ t()('reorderCreate') }}
                </button>
              </div>
            }
          }
        </section>
      }
    }
    <nabs-feedback
      [tone]="writeMessage() === 'busy' ? 'neutral' : 'error'"
      [message]="writeMessage() ? t()(writeMessage()!) : ''"
    />
    @if (created().length) {
      <section
        nabsListPanel
        class="mt-4"
        headingId="reorder-created"
        aria-labelledby="reorder-created"
        [title]="t()('stockOrdersCreated')"
      >
        <nabs-stock-purchase-orders [(orders)]="created" />
        <p class="m-0">
          <a
            [routerLink]="purchaseDirectoryRoute"
            [queryParams]="createdListQuery()"
            >{{ t()('reorderCreatedList') }}</a
          >
        </p>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class Reorder {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly proposal = signal<ReorderProposal | null>(null);
  protected readonly readMessage = signal<Message | null>('busy');
  protected readonly writeMessage = signal<Message | null>(null);
  protected readonly busy = signal(false);
  protected readonly created = signal<OrderPurchaseOrder[]>([]);
  private readonly permissions = computed(
    () => this.api.grant()?.permissions ?? [],
  );
  private readonly canRead = computed(() =>
    [grants.read, grants.reservation, grants.article, grants.partner].every(
      (name) => this.permissions().includes(name),
    ),
  );
  protected readonly canDraft = computed(
    () => this.canRead() && this.permissions().includes(grants.draft),
  );
  protected readonly purchaseDirectoryRoute = purchaseDirectoryRoute;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant() ?? undefined),
  );
  // The purchase orders for Sales orders and stock, where the drafts are kept.
  protected readonly createdListQuery = computed(() => this.scopeQuery());
  protected readonly articleKey = (article: ReorderArticle) =>
    `${article.sku}/${article.revision ?? ''}`;
  protected readonly columns = computed((): RecordColumn<ReorderArticle>[] => {
    const t = this.t();
    const { amount } = this.format();
    const figure = (
      key: keyof ReorderArticle & string,
      label: Message,
      summary?: 'title' | 'figure',
    ): RecordColumn<ReorderArticle> => ({
      key,
      summary,
      label: t(label),
      numeric: true,
      sort: (article) => Number(article[key]),
      value: (article) => amount(article[key] as string, article.unit),
    });
    return [
      {
        key: 'article',
        label: t('reorderArticle'),
        header: true,
        wrap: true,
        summary: 'reference',
        link: (article) => ({
          route: [articleBySkuRoute, article.sku],
          queryParams: this.scopeQuery(),
        }),
        value: (article) => `${article.sku} · ${article.name}`,
        version: (article) => article.revision,
      },
      figure('minimum', 'reorderMinimum'),
      figure('available', 'orderPurchasingAvailable', 'title'),
      figure('onOrder', 'reorderOnOrder'),
      figure('drafted', 'orderPurchasingDrafted'),
      figure('waiting', 'reorderWaiting'),
      figure('reorder', 'reorderQuantity', 'figure'),
    ];
  });
  private lifetime = new AbortController();
  // Reused only to repeat the same command after an unconfirmed answer.
  private commandId: string | null = null;

  constructor() {
    effect(() => {
      this.api.scopedContext();
      this.canRead();
      untracked(() => {
        this.created.set([]);
        this.writeMessage.set(null);
        void this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected async load() {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.busy.set(false);
    const signal = this.lifetime.signal;
    this.proposal.set(null);
    if (!this.canRead()) {
      this.readMessage.set('reorderDenied');
      return;
    }
    this.readMessage.set('busy');
    const result = await readReorderProposal(this.api.requestHeaders(), signal);
    if (signal.aborted) return;
    if (result.kind === 'ok') {
      this.proposal.set(result.value);
      this.readMessage.set(null);
    } else
      this.readMessage.set(
        result.kind === 'denied' ? 'reorderDenied' : 'reorderUnavailable',
      );
  }

  protected async create() {
    if (this.busy()) return;
    this.commandId ??= crypto.randomUUID();
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.writeMessage.set('busy');
    const result = await createReorderDrafts(
      this.commandId,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.writeMessage.set('orderPurchasingUnknown');
      return;
    }
    this.commandId = null;
    if (result.kind === 'ok') {
      const drafts = result.value.purchaseOrders;
      this.writeMessage.set(null);
      await this.load();
      this.created.set(drafts);
      return;
    }
    if (result.kind === 'conflict') await this.load();
    this.writeMessage.set(
      result.kind === 'conflict'
        ? 'reorderChanged'
        : result.kind === 'denied'
          ? 'orderPurchasingWriteDenied'
          : 'orderPurchasingInvalid',
    );
  }
}
