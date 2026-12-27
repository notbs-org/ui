import { Component, inject, input, model } from '@angular/core';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ArticleApi } from './article-api';
import {
  listDeliveredUnits,
  readDeliveredUnit,
  type DeliveredUnit,
} from './delivered-unit-api';
import { subjectLabel, subjectType } from './document-types';
import type { DocumentSubject } from './documents-api';
import { DocumentsContext } from './documents-context';
import {
  Lookup,
  lookupMinimum,
  type LookupHit,
  type LookupSearch,
} from './lookup';
import {
  listOrderPurchaseOrders,
  readOrderPurchaseOrder,
} from './order-purchasing-api';
import { listPartners, readPartner } from './partner-api';
import { Preferences } from './preferences';
import { readRecordHits, recordNumberQuery } from './record-number-search';
import { readSalesOrderDetail } from './sales-api';
import { readSalesDirectory } from './sales-directory-api';
import {
  quotationParty,
  readQuotation,
  suggestArticles,
} from './sales-quotation-api';

/** A record a document can belong to. */
export interface DocumentTarget {
  subject: DocumentSubject;
  /** Its number or name, with what tells it from others. */
  name: string;
}

interface Call {
  headers: Record<string, string>;
  signal: AbortSignal;
}

const joined = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' · ');

const unitName = ({ serial, sku }: DeliveredUnit) => joined(serial, sku);

/** What a linked record is called; null where nobody may or can tell. */
export async function documentTargetName(
  { kind, id }: DocumentSubject,
  { headers, signal }: Call,
  api: ArticleApi,
): Promise<string | null> {
  switch (kind) {
    case 'article': {
      const read = await api.get(id, signal);
      return 'article' in read
        ? joined(read.article.sku, read.article.name)
        : null;
    }
    case 'partner': {
      const read = await readPartner(headers, signal, id);
      return read.kind === 'ready' ? read.partner.name : null;
    }
    case 'sales-order': {
      const read = await readSalesOrderDetail(id, headers, signal);
      return read.kind === 'found'
        ? joined(read.order.orderNumber, read.order.customer.name)
        : null;
    }
    case 'sales-quotation': {
      const read = await readQuotation(id, headers, signal);
      return read.kind === 'found'
        ? joined(
            read.quotation.issuance?.number,
            quotationParty(read.quotation.offer),
          )
        : null;
    }
    case 'order-purchase-order': {
      const read = await readOrderPurchaseOrder(id, headers, signal);
      return read.kind === 'ok'
        ? joined(read.value.number, read.value.supplier.name)
        : null;
    }
    case 'delivered-unit': {
      const read = await readDeliveredUnit(id, { headers, signal });
      return read.kind === 'ok' ? unitName(read.value) : null;
    }
    default:
      return null;
  }
}

const numbered = {
  quotation: 'sales-quotation',
  'sales-order': 'sales-order',
  'purchase-order': 'order-purchase-order',
} as const;

/** One field for whatever a document belongs to: an article, a customer or
 * supplier, their orders, a quotation or a delivered product. */
@Component({
  selector: 'nabs-document-target',
  imports: [HlmLabel, Lookup],
  template: `
    <label hlmLabel class="mb-1.5 block" [for]="fieldId()">{{
      t()('documentsLinkFind')
    }}</label>
    <nabs-lookup
      [inputId]="fieldId()"
      [placeholder]="t()('documentsLinkFindHint')"
      [search]="search"
      [minimum]="1"
      [empty]="t()('documentsLinkNone')"
      [disabled]="disabled()"
      [(value)]="hit"
    />
  `,
})
export class DocumentTargetField {
  readonly fieldId = input.required<string>();
  readonly disabled = input(false);
  readonly hit = model<LookupHit<DocumentTarget> | null>(null);
  private readonly documents = inject(DocumentsContext);
  protected readonly t = inject(Preferences).t;

  private readonly may = (kind: string) => this.documents.canAttach(kind);

  private found(
    kind: string,
    id: string,
    label: string,
    more?: string | null,
  ): LookupHit<DocumentTarget> {
    const subject = { kind, id: id.toLowerCase() };
    return {
      key: `${kind}:${subject.id}`,
      label,
      detail: joined(this.t()(subjectLabel(kind)), more),
      value: { subject, name: joined(label, more) },
    };
  }

  protected readonly search: LookupSearch<DocumentTarget> = async (
    text,
    signal,
  ) => {
    const call = { headers: this.documents.headers(), signal };
    if (recordNumberQuery(text)) return this.byNumber(text, call);
    // Bare digits may be the end of any order number.
    const digits = /^[0-9]{1,8}$/.test(text);
    if (text.length < lookupMinimum && !digits) return { note: '' };
    if (text.length < lookupMinimum) return this.anyNumber(text, call);
    const found = await Promise.all([
      digits ? this.anyNumber(text, call) : [],
      this.articles(text, call),
      this.partners(text, call),
      this.units(text, call),
    ]);
    return found.flat();
  };

  private async anyNumber(digits: string, call: Call) {
    const found = await Promise.all(
      ['SO', 'SQ', 'PO'].map((code) =>
        this.byNumber(`${code}-${digits}`, call),
      ),
    );
    return found.flat();
  }

  private async byNumber(text: string, { headers, signal }: Call) {
    const query = recordNumberQuery(text);
    if (!query) return [];
    const read = await readRecordHits(
      query,
      {
        quotation: this.may(numbered.quotation),
        'sales-order': this.may(numbered['sales-order']),
        'purchase-order': this.may(numbered['purchase-order']),
      },
      {},
      headers,
      signal,
    );
    return read.items.flatMap(({ kind, id, number, detail }) =>
      id && kind in numbered
        ? [
            this.found(
              numbered[kind as keyof typeof numbered],
              id,
              number,
              detail,
            ),
          ]
        : [],
    );
  }

  private async articles(text: string, { headers, signal }: Call) {
    if (!this.may('article')) return [];
    const read = await suggestArticles(text, headers, signal);
    return read.kind === 'found'
      ? read.articles
          .slice(0, 5)
          .flatMap(({ id, sku, name }) =>
            id ? [this.found('article', id, sku, name)] : [],
          )
      : [];
  }

  /** Customers and suppliers, each followed by the latest orders. */
  private async partners(text: string, { headers, signal }: Call) {
    if (!this.documents.can('master-data.partner.read')) return [];
    const read = await listPartners(
      headers,
      signal,
      { role: '', sort: 'name', text },
      null,
      3,
    );
    if (read.kind !== 'ready') return [];
    const found = await Promise.all(
      read.items.map(async ({ id, code, name, roles }) => {
        const [sales, purchases] = await Promise.all([
          roles.includes('customer') && this.may('sales-order')
            ? readSalesDirectory(headers, signal, {
                field: 'customer_id',
                value: id,
              })
            : null,
          roles.includes('supplier') && this.may('order-purchase-order')
            ? listOrderPurchaseOrders(
                { supplierId: id, limit: 3 },
                headers,
                signal,
              )
            : null,
        ]);
        return [
          ...(this.may('partner')
            ? [this.found('partner', id, name, code)]
            : []),
          ...(sales?.kind === 'ready' ? sales.page.items : [])
            .slice(0, 3)
            .flatMap(({ order }) =>
              order.orderNumber
                ? [
                    this.found(
                      'sales-order',
                      order.id,
                      order.orderNumber,
                      joined(name, order.lines[0]?.name),
                    ),
                  ]
                : [],
            ),
          ...(purchases?.kind === 'ok' ? purchases.value.items : []).flatMap(
            (order) =>
              order.number
                ? [
                    this.found(
                      'order-purchase-order',
                      order.id,
                      order.number,
                      name,
                    ),
                  ]
                : [],
          ),
        ];
      }),
    );
    return found.flat();
  }

  private async units(text: string, call: Call) {
    if (!this.may('delivered-unit') || text.length > 64) return [];
    const read = await listDeliveredUnits({ text }, call);
    return read.kind === 'ok'
      ? read.value.units
          .slice(0, 3)
          .map((unit) =>
            this.found('delivered-unit', unit.id, unit.serial, unit.sku),
          )
      : [];
  }
}
