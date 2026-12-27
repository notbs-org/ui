import {
  missingArticleQueryField,
  parseArticleQuery,
  type ArticleQuery,
} from './article-query';
import {
  boundedManualPurchaseText,
  shortPurchaseInput,
} from './manual-purchase-input';
import { partnerSearchQuery, type PartnerRole } from './partner-api';
import { isPurchaseOrderNumber } from './purchase-directory-api';
import { validSalesFilter } from './sales-api';
import { isQuotationNumber } from './sales-quotation-api';
import { warehouseCode } from './warehouse-api';

export type WorkspaceGoal =
  | { kind: 'article'; filter: ArticleQuery }
  | { kind: 'article-classes' }
  | { kind: 'classified-articles' }
  | { kind: 'compose-class' }
  | { kind: 'partners'; role: PartnerRole | ''; query?: never }
  | { kind: 'partners'; role: PartnerRole; query: string }
  | { kind: 'sales-orders'; number?: string }
  | { kind: 'purchase-orders'; number?: string }
  | { kind: 'sales-quotations'; number?: string }
  | { kind: 'purchase'; text: string }
  | { kind: 'kanban' }
  | { kind: 'warehouses'; prefix?: string }
  | { kind: 'bom-explorer'; query?: string }
  | { kind: 'documents'; query?: string };

export type MissingWorkspaceField =
  'article-sku' | 'article-name' | 'partner-query';

const customerLookup = /^(?:Find customer|Finde Kunde)(?: +(.+))?$/iu;
const supplierLookup = /^(?:Find supplier|Finde Lieferant)(?: +(.+))?$/iu;

// Guidance only: recognize whole incomplete phrases after the exact parser
// declines them. Never extract a read goal from part of a longer request.
export function missingWorkspaceField(
  input: string,
): MissingWorkspaceField | null {
  if (!boundedManualPurchaseText(input)) return null;
  const text = input.trim();
  const articleField = missingArticleQueryField(input);
  if (articleField) return `article-${articleField}`;
  if (customerLookup.test(text) || supplierLookup.test(text))
    return 'partner-query';
  return null;
}

export function parseWorkspaceGoal(
  input: string,
  { allowBareSku = false } = {},
): WorkspaceGoal | null {
  if (!boundedManualPurchaseText(input)) return null;
  const text = input.trim();
  if (/^(?:Open Kanban replenishment|Kanban-Nachschub öffnen)$/iu.test(text))
    return { kind: 'kanban' };
  const warehouse = /^(?:Find warehouses|Lager finden)(?: +(\S+))?$/iu.exec(
    text,
  );
  if (warehouse) {
    const prefix = warehouse[1]?.toUpperCase();
    return !prefix || warehouseCode.test(prefix)
      ? { kind: 'warehouses', prefix }
      : null;
  }
  const bom =
    /^(?:Find BOMs|Stücklisten finden)(?: +([^\p{Cc}]{1,64}))?$/iu.exec(text);
  if (bom) return { kind: 'bom-explorer', query: bom[1] };
  const documents =
    /^(?:Find documents|Dokumente finden)(?: +([^\p{Cc}]{1,200}))?$/iu.exec(
      text,
    );
  if (documents) {
    const query = documents[1]?.trim();
    return !query || /[\p{L}\p{N}]/u.test(query)
      ? { kind: 'documents', query }
      : null;
  }
  if (validSalesFilter({ field: 'order_number', value: text }))
    return { kind: 'sales-orders', number: text };
  const sales =
    /^(?:Find sales orders|Kundenaufträge finden)(?: +(\S+))?$/iu.exec(text);
  if (sales) {
    const number = sales[1];
    return !number || validSalesFilter({ field: 'order_number', value: number })
      ? { kind: 'sales-orders', number }
      : null;
  }
  if (isQuotationNumber(text))
    return { kind: 'sales-quotations', number: text };
  const quotations =
    /^(?:Find (?:sales )?quotations|Angebote finden)(?: +(\S+))?$/iu.exec(text);
  if (quotations) {
    const number = quotations[1]?.toUpperCase();
    return !number || isQuotationNumber(number)
      ? { kind: 'sales-quotations', number }
      : null;
  }
  if (isPurchaseOrderNumber(text))
    return { kind: 'purchase-orders', number: text };
  const purchases =
    /^(?:Find purchase orders|Bestellungen finden)(?: +(\S+))?$/iu.exec(text);
  if (purchases) {
    const number = purchases[1]?.toUpperCase();
    return !number || isPurchaseOrderNumber(number)
      ? { kind: 'purchase-orders', number }
      : null;
  }
  if (
    /^(?:find articles by classification|artikel nach klass(?:e|ifikation) finden)\.?$/iu.test(
      text,
    )
  )
    return { kind: 'classified-articles' };
  if (
    /^(?:compose an article class|artikelklasse zusammenstellen)\.?$/iu.test(
      text,
    )
  )
    return { kind: 'compose-class' };
  const filter = parseArticleQuery(text, { allowBareSku });
  if (filter) return { kind: 'article', filter };
  if (/^(?:browse article classes|artikelklassen durchsuchen)\.?$/iu.test(text))
    return { kind: 'article-classes' };
  if (
    /^(?:browse business partners|geschäftspartner durchsuchen)\.?$/iu.test(
      text,
    )
  )
    return { kind: 'partners', role: '' };
  if (/^(?:browse customers|kunden durchsuchen)\.?$/iu.test(text))
    return { kind: 'partners', role: 'customer' };
  if (/^(?:browse suppliers|lieferanten durchsuchen)\.?$/iu.test(text))
    return { kind: 'partners', role: 'supplier' };
  const customer = customerLookup.exec(text);
  const supplier = supplierLookup.exec(text);
  if (customer || supplier) {
    const query = partnerSearchQuery(customer?.[1] ?? supplier?.[1] ?? '');
    return query
      ? { kind: 'partners', role: customer ? 'customer' : 'supplier', query }
      : null;
  }
  // Recognize the documented long forms by their envelope. Procurement still
  // parses the text and validates quantity, article and scope at preview time.
  const purchaseName =
    /^Order (?:twenty|[1-9][0-9]{0,5}) new (.+) for the machine\.?$/u.exec(
      text,
    )?.[1] ??
    /^Bestell(?:e| mir bitte) (?:zwanzig|[1-9][0-9]{0,5}) neue (.+) für die Maschine\.?$/u.exec(
      text,
    )?.[1];
  if (
    (purchaseName?.trim() && Array.from(purchaseName).length <= 120) ||
    shortPurchaseInput(text)
  )
    return { kind: 'purchase', text };
  return null;
}
