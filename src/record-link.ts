import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArticleApi, purchaseOrderRead, salesOrderRead } from './article-api';
import { assemblyGrants, assemblyOrdersRoute } from './assembly-order-api';
import { partnersRoute } from './partner-api';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { RecordIcon } from './record-icon';
import { recordScopeQuery } from './record-links';
import { salesOrdersRoute } from './sales-api';
import { invoiceGrants, salesInvoicesRoute } from './sales-invoice-api';
import { salesOrderFileSegment } from './sales-order-flow';

/** Opens an article by its number (article-by-sku.ts). */
export const articleBySkuRoute = '/products/sku';

/** How a page knows the record, what opens it and what reading it needs. */
const targets = {
  /** By article number: orders and stock know no article ID. */
  article: {
    permission: 'master-data.article.read',
    route: (sku: string) => [articleBySkuRoute, sku],
  },
  /** By ID: the customer or supplier file. */
  partner: {
    permission: 'master-data.partner.read',
    route: (id: string) => [partnersRoute, id, 'file'],
  },
  /** By order number. */
  'purchase-order': {
    permission: purchaseOrderRead,
    route: (number: string) => [purchaseDirectoryRoute, number],
  },
  /** By ID. */
  invoice: {
    permission: invoiceGrants.read,
    route: (id: string) => [salesInvoicesRoute, id],
  },
  /** By ID. */
  'assembly-order': {
    permission: assemblyGrants.read,
    route: (id: string) => [assemblyOrdersRoute, id],
  },
  /** By ID. */
  'sales-order': {
    permission: salesOrderRead,
    route: (id: string) => [salesOrdersRoute, id, salesOrderFileSegment],
  },
} as const;

/** The link of a table cell to an article, for who may read articles. */
export function articleLink(
  grant: ReturnType<ArticleApi['grant']>,
  sku: string,
) {
  const { permission, route } = targets.article;
  return grant?.permissions.includes(permission)
    ? { route: route(sku), queryParams: recordScopeQuery(grant) }
    : null;
}

/** A record mentioned on another record's page, as the link to its own page.
 * Orders, invoices and partners carry their symbol.
 * Who may not read it, or a record without a reference, gets the plain text. */
@Component({
  selector: 'nabs-record-link',
  imports: [NgTemplateOutlet, RecordIcon, RouterLink],
  template: `
    <ng-template #text>
      @if (symbol() && kind() !== 'article' && ref()) {
        <nabs-record-icon class="me-1.5 align-[-0.15em]" [kind]="kind()" />
      }
      <ng-content
    /></ng-template>
    @if (link(); as target) {
      <a
        [routerLink]="target.route"
        [queryParams]="target.scope"
        [fragment]="fragment()"
        ><ng-container [ngTemplateOutlet]="text"
      /></a>
    } @else {
      <ng-container [ngTemplateOutlet]="text" />
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class RecordLink {
  readonly kind = input.required<keyof typeof targets>();
  readonly ref = input.required<string | null | undefined>();
  /** The part of the page to open, such as a tab of an order file. */
  readonly fragment = input<string>();
  /** Off where the place already shows it. */
  readonly symbol = input(true);
  private readonly api = inject(ArticleApi);
  protected readonly link = computed(() => {
    const ref = this.ref();
    const grant = this.api.grant();
    const { permission, route } = targets[this.kind()];
    return ref && grant?.permissions.includes(permission)
      ? { route: route(ref), scope: recordScopeQuery(grant) }
      : null;
  });
}
