import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import type { UnresolvedPart } from './order-purchasing-api';
import { Preferences } from './preferences';
import { articleBySkuRoute, RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { stockRunsRoute } from './stock-run-api';
import { Values } from './values';

/** What the person can do so a part comes in: assemble it, or complete the
 * article's purchasing data so the proposal can order it. */
const remedies: Partial<Record<UnresolvedPart['reason'], Message>> = {
  no_preferred_supplier: 'orderPurchasingSetSupplier',
  supplier_unavailable: 'orderPurchasingSetSupplier',
  no_purchase_price: 'orderPurchasingSetPrice',
  price_unit_mismatch: 'orderPurchasingSetPrice',
};

// The parts Procurement's proposal cannot buy, each with the next step that
// is possible: "Create assembly" for an order line with a released
// bill of materials, else the article's purchasing data.
@Component({
  selector: 'nabs-unresolved-parts',
  imports: [RecordLink, ActionIcon, HlmButtonImports, RouterLink],
  template: `
    <ul class="m-0 grid list-none gap-2 p-0">
      @for (part of parts(); track $index) {
        <li class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            ><nabs-record-link kind="article" [ref]="part.sku">{{
              part.sku
            }}</nabs-record-link>
            @if (part.name) {
              · {{ part.name }}
            }
            · {{ format().quantity(part.missing, part.unit) }}:
            {{ t()(reasonLabel(part.reason)) }}</span
          >
          @if (assemblable().includes(part.sku)) {
            <button
              hlmBtn
              size="sm"
              type="button"
              aria-haspopup="dialog"
              (click)="assemble.emit(part.sku)"
            >
              <nabs-action-icon action="assemble" />
              {{ t()('assemblyCreate') }}
            </button>
          } @else if (part.reason === 'assembled' && part.revision) {
            <a
              hlmBtn
              size="sm"
              variant="outline"
              class="no-underline"
              [routerLink]="buildRoute"
              [queryParams]="buildQuery(part)"
            >
              <nabs-action-icon action="assemble" />
              {{ t()('needsOpen') }}
            </a>
          } @else if (remedy(part); as label) {
            @if (canOpenArticle()) {
              <a
                hlmBtn
                size="sm"
                variant="outline"
                class="no-underline"
                [routerLink]="[articleBySkuRoute, part.sku]"
                [queryParams]="scopeQuery()"
              >
                <nabs-action-icon action="edit" />
                {{ t()(label) }}
              </a>
            }
          }
        </li>
      }
    </ul>
  `,
})
export class UnresolvedParts {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  readonly parts = input.required<readonly UnresolvedPart[]>();
  /** SKUs of order lines the person can create an assembly order for. */
  readonly assemblable = input<readonly string[]>([]);
  readonly assemble = output<string>();
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly canOpenArticle = computed(
    () =>
      this.api.grant()?.permissions.includes('master-data.article.read') ??
      false,
  );
  protected readonly articleBySkuRoute = articleBySkuRoute;
  protected readonly buildRoute = stockRunsRoute;
  /** The build page with this part: what it needs, and reporting it. */
  protected buildQuery(part: UnresolvedPart) {
    return {
      ...this.scopeQuery(),
      sku: part.sku,
      revision: part.revision,
      quantity: part.missing,
    };
  }

  protected remedy(part: UnresolvedPart): Message | null {
    return remedies[part.reason] ?? null;
  }

  protected reasonLabel(reason: UnresolvedPart['reason']): Message {
    return `orderPurchasingReason_${reason}`;
  }
}
