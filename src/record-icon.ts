import { NgComponentOutlet } from '@angular/common';
import { Component, computed, input, type Type } from '@angular/core';
import {
  LucideBuilding2,
  LucideClipboardList,
  LucideFile,
  LucideFileText,
  LucideFiles,
  LucideHammer,
  LucideMail,
  LucidePackage,
  LucideReceiptText,
  LucideShoppingCart,
  LucideStickyNote,
  LucideTruck,
  LucideWrench,
} from '@lucide/angular';
import { assemblyOrdersRoute } from './assembly-order-api';
import { calculationsRoute } from './calculation-list-api';
import { deliveredUnitsRoute } from './delivered-unit-api';
import { documentsRoute } from './documents-api';
import { inboundMailRoute } from './mail-api';
import { partnersRoute } from './partner-api';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { salesOrdersRoute } from './sales-api';
import { recurringInvoicesRoute } from './service-invoice-api';
import { salesInvoicesRoute } from './sales-invoice-api';
import { salesQuotationsRoute } from './sales-quotation-api';
import { serviceCasesRoute } from './service-case-api';
import { supplierInvoicesRoute } from './supplier-invoice-api';

export type RecordKind =
  | 'sales-order'
  | 'quotation'
  | 'purchase-order'
  | 'invoice'
  | 'assembly-order'
  | 'shipment'
  | 'article'
  | 'partner'
  | 'delivered-unit'
  | 'mail'
  | 'note'
  | 'document';

/** One symbol per record type, the same as in the process bar. */
const icons: Record<RecordKind, Type<unknown>> = {
  'sales-order': LucideClipboardList,
  quotation: LucideFileText,
  'purchase-order': LucideShoppingCart,
  invoice: LucideReceiptText,
  'assembly-order': LucideHammer,
  shipment: LucideTruck,
  article: LucidePackage,
  partner: LucideBuilding2,
  'delivered-unit': LucideWrench,
  mail: LucideMail,
  note: LucideStickyNote,
  document: LucideFiles,
};

// The owners name the same record type in several ways.
const aliases: Readonly<Record<string, RecordKind>> = {
  'sales-quotation': 'quotation',
  'order-purchase-order': 'purchase-order',
  'sales-invoice': 'invoice',
  'supplier-invoice': 'invoice',
  'recurring-invoice': 'invoice',
  assembly: 'assembly-order',
  'service-case': 'delivered-unit',
  'partner-note': 'note',
  'sales-order-availability': 'sales-order',
  'delivery-date-proposal': 'sales-order',
  'article-stock': 'article',
  customer: 'partner',
  supplier: 'partner',
};

// Longer paths first: supplier invoices sit below purchasing.
const routes: readonly (readonly [string, RecordKind])[] = [
  [salesOrdersRoute, 'sales-order'],
  [calculationsRoute, 'quotation'],
  [salesQuotationsRoute, 'quotation'],
  [salesInvoicesRoute, 'invoice'],
  [recurringInvoicesRoute, 'invoice'],
  [supplierInvoicesRoute, 'invoice'],
  [purchaseDirectoryRoute, 'purchase-order'],
  [assemblyOrdersRoute, 'assembly-order'],
  [deliveredUnitsRoute, 'delivered-unit'],
  [serviceCasesRoute, 'delivered-unit'],
  [inboundMailRoute, 'mail'],
  [documentsRoute, 'document'],
  [partnersRoute, 'partner'],
  ['/products', 'article'],
];

/** The record type of an owner's kind (`sales_order`, `supplier-invoice`) or
 * of a record route (`/sales/orders/…`), or null when it is none of ours. */
export function recordKind(
  value: string | null | undefined,
): RecordKind | null {
  if (!value) return null;
  if (value.startsWith('/'))
    return (
      routes.find(
        ([route]) => value === route || value.startsWith(`${route}/`),
      )?.[1] ?? null
    );
  const kind = value.toLowerCase().replaceAll('_', '-');
  if (Object.hasOwn(icons, kind)) return kind as RecordKind;
  return aliases[kind] ?? null;
}

/** The record type's symbol beside its text. Decorative: the text names the
 * type or the record. An unknown type shows a plain page. */
@Component({
  selector: 'nabs-record-icon',
  host: { 'aria-hidden': 'true' },
  imports: [NgComponentOutlet],
  template: `<ng-container *ngComponentOutlet="icon()" />`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      flex: none;
    }
    :host ::ng-deep svg {
      inline-size: var(--action-icon-size, 1rem);
      block-size: var(--action-icon-size, 1rem);
    }
  `,
})
export class RecordIcon {
  readonly kind = input.required<string | null | undefined>();
  protected readonly icon = computed(() => {
    const kind = recordKind(this.kind());
    return kind ? icons[kind] : LucideFile;
  });
}
