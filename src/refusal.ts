import { readBoundedJson } from './bounded-json';
import type { Message } from './messages';

// Sales, Procurement and Inventory explain a refused command in
// application/problem+json whose type ends in a stable code (core#855).
const problems = 'https://notbs.org/problems/';

export interface Refusal {
  readonly code: string;
  /** The owner's English explanation, shown only for a code not known here. */
  readonly detail: string | null;
  /** Records the problem names, e.g. the customer and its currency. */
  readonly values?: Readonly<Record<string, string>>;
}

// Problem members a known refusal puts into its translated text.
const facts = ['customer', 'currency', 'sku'] as const;

const known: Readonly<Record<string, Message>> = {
  forbidden: 'refusalForbidden',
  'sales-quotation-id-in-use': 'refusalSalesQuotationIdInUse',
  'sales-quotation-lines': 'refusalSalesQuotationLines',
  'sales-quotation-unnamed': 'refusalSalesQuotationUnnamed',
  'sales-quotation-customer-missing': 'quotationCustomerMissing',
  'sales-customer-address-missing': 'refusalSalesCustomerAddress',
  'sales-calculation-not-discardable': 'refusalSalesCalculationKept',
  'sales-quotation-customer-kept': 'refusalSalesQuotationCustomerKept',
  'sales-line-price-missing': 'refusalSalesLinePriceMissing',
  'sales-line-price-basis': 'refusalSalesLinePriceBasis',
  'sales-calculation-gross-prices': 'refusalSalesCalculationGross',
  'sales-line-unit': 'refusalSalesLineUnit',
  'sales-line-measured': 'refusalSalesLineMeasured',
  'sales-line-article-unknown': 'refusalSalesLineArticleUnknown',
  'sales-customer-currency-unsupported': 'refusalSalesCustomerCurrency',
  'sales-quotation-not-editable': 'refusalSalesQuotationNotEditable',
  'sales-quotation-not-issuable': 'refusalSalesQuotationNotIssuable',
  'sales-quotation-valid-until': 'refusalSalesQuotationValidUntil',
  'sales-quotation-not-open': 'refusalSalesQuotationNotOpen',
  'sales-quotation-expired': 'refusalSalesQuotationExpired',
  'sales-quotation-version-not-startable': 'refusalSalesVersionNotStartable',
  'sales-quotation-no-draft-version': 'refusalSalesNoDraftVersion',
  'sales-calculation-changed': 'refusalSalesCalculationChanged',
  'sales-calculation-invalid': 'refusalSalesCalculationInvalid',
  'sales-calculation-incomplete': 'refusalSalesCalculationIncomplete',
  'sales-calculation-source-unknown': 'refusalSalesCalculationSourceUnknown',
  'sales-calculation-source-forbidden':
    'refusalSalesCalculationSourceForbidden',
  'sales-quotation-not-convertible': 'refusalSalesQuotationNotConvertible',
  'sales-delivery-date-past': 'refusalSalesDeliveryDatePast',
  'sales-order-not-confirmable': 'refusalSalesOrderNotConfirmable',
  'sales-order-changed': 'refusalSalesOrderChanged',
  'sales-order-not-changeable': 'refusalSalesOrderNotChangeable',
  'sales-order-details-invalid': 'refusalSalesOrderDetails',
  'sales-order-not-cancellable': 'refusalSalesOrderNotCancellable',
  'sales-order-no-open-rest': 'refusalSalesOrderNoOpenRest',
  'sales-invoice-not-issuable': 'refusalSalesInvoiceNotIssuable',
  'sales-invoice-invalid': 'refusalSalesInvoiceInvalid',
  'sales-invoice-total-changed': 'invoiceTotalChanged',
  'sales-invoice-customer-vat-id-missing': 'refusalSalesCustomerVatId',
  'sales-invoice-seller-incomplete': 'refusalSalesSellerIncomplete',
  'sales-invoice-numbers-started': 'refusalSalesNumbersStarted',
  'sales-invoice-numbers-invalid': 'refusalSalesNumbersInvalid',
  'sales-direct-invoice-goods': 'invoiceDirectGoods',
  'sales-invoice-command-in-use': 'invoiceDirectCommandInUse',
  'sales-recurring-invoice-id-in-use': 'recurringIdInUse',
  'sales-recurring-invoice-invalid': 'recurringInvalid',
  'sales-recurring-invoice-changed': 'recurringConflict',
  'sales-recurring-invoice-schedule-fixed': 'recurringFixed',
  'sales-recurring-invoice-period-billed': 'recurringPeriodBilled',
  'sales-recurring-invoice-not-due': 'recurringNotDueYet',
  'sales-invoice-paid': 'refusalSalesInvoicePaid',
  'sales-cash-discount-late': 'refusalSalesCashDiscountLate',
  'sales-invoice-deducted': 'refusalSalesInvoiceDeducted',
  'sales-progress-left': 'refusalSalesProgressLeft',
  'sales-invoice-credited': 'refusalSalesInvoiceCredited',
  'sales-invoice-credit-conflict': 'refusalSalesCreditConflict',
  'sales-invoice-credit-invalid': 'refusalSalesCreditInvalid',
  'sales-invoice-cancelled': 'refusalSalesInvoiceCancelled',
  'sales-invoice-cancellation-invalid': 'invoiceCancelInvalid',
  'sales-payment-exceeds-balance': 'refusalSalesPaymentExceedsBalance',
  'sales-payment-invalid': 'refusalSalesPaymentInvalid',
  'sales-payment-changed': 'invoicePaymentPending',
  'sales-payment-reversal-invalid': 'invoiceCancelInvalid',
  'sales-payment-repeated': 'refusalSalesPaymentRepeated',
  'sales-bank-statement-unreadable': 'refusalSalesBankStatement',
  'procurement-purchase-drafts-changed':
    'refusalProcurementPurchaseDraftsChanged',
  'procurement-purchase-order-lines': 'refusalProcurementPurchaseOrderLines',
  'procurement-purchase-order-article-unknown':
    'refusalSalesLineArticleUnknown',
  'procurement-purchase-order-article-discontinued':
    'refusalSalesLineArticleUnknown',
  'procurement-purchase-order-article-unit': 'refusalProcurementArticleUnit',
  'procurement-purchase-order-price-missing': 'refusalProcurementPriceMissing',
  'procurement-purchase-order-currencies': 'refusalProcurementCurrencies',
  'procurement-purchase-order-supplier': 'refusalProcurementSupplier',
  'procurement-purchase-order-not-issuable':
    'refusalProcurementPurchaseOrderNotIssuable',
  'procurement-purchase-order-not-cancellable':
    'refusalProcurementPurchaseOrderNotCancellable',
  'procurement-confirmation-refused': 'refusalProcurementConfirmationRefused',
  'procurement-reorder-changed': 'refusalProcurementReorderChanged',
  'inventory-receipt-refused': 'refusalInventoryReceiptRefused',
  'inventory-over-receipt': 'refusalInventoryOverReceipt',
  'inventory-shipment-refused': 'refusalInventoryShipmentRefused',
  'inventory-over-shipment': 'refusalInventoryOverShipment',
  'inventory-unknown-shelf': 'refusalInventoryUnknownShelf',
  'inventory-shelf-short': 'refusalInventoryShelfShort',
  'inventory-version-does-not-fit': 'refusalInventoryVersion',
  'inventory-unit-installed-elsewhere': 'refusalInventoryElsewhere',
  'inventory-unit-inside-itself': 'refusalInventoryInside',
  'inventory-tool-without-serial-number': 'toolNoSerialNumbers',
  'inventory-tool-not-in-house': 'toolNotInHouse',
  'working-time-already-recorded': 'refusalTimeRecorded',
  'working-time-invalid-working-time': 'refusalTimeInvalid',
  'working-time-is-switched-off': 'refusalTimeOff',
  'working-time-name-a-record': 'refusalTimeRecord',
  'working-time-unknown-record': 'refusalTimeUnknown',
  'working-time-something-else-is-running': 'refusalTimeOther',
  'working-time-too-many-favourites': 'refusalTimeFavourites',
};

/** The refusal named by a problem type and detail, if it is one. */
export function refusalOf(
  type: string | undefined,
  detail?: string | null,
  body?: Readonly<Record<string, unknown>>,
): Refusal | null {
  if (!type?.startsWith(problems)) return null;
  const code = type.slice(problems.length);
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(code)) return null;
  const text =
    typeof detail === 'string' && detail.trim() ? detail.slice(0, 500) : null;
  const values: Record<string, string> = {};
  for (const name of facts) {
    const value = body?.[name];
    if (typeof value === 'string' && /^[\p{L}\p{N} ._/-]{1,40}$/u.test(value))
      values[name] = value;
  }
  return Object.keys(values).length
    ? { code, detail: text, values }
    : { code, detail: text };
}

/** Reads the refusal from a failed response; other bodies are ignored. */
export async function readRefusal(response: Response): Promise<Refusal | null> {
  const type = response.headers.get('Content-Type')?.split(';')[0]?.trim();
  if (type !== 'application/problem+json') return null;
  const body = await readBoundedJson(response, 4096).catch(() => null);
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    return null;
  const fields = body as Record<string, unknown>;
  const { type: problem, detail } = fields;
  return refusalOf(
    typeof problem === 'string' ? problem : undefined,
    typeof detail === 'string' ? detail : null,
    fields,
  );
}

/** What to tell the person: the translated reason for a known code, else
 * the owner's own explanation, else null (the page keeps its message). */
export function refusalText(
  t: (key: Message) => string,
  refusal: Refusal | null | undefined,
): string | null {
  if (!refusal) return null;
  const key = Object.hasOwn(known, refusal.code) ? known[refusal.code] : null;
  if (!key) return refusal.detail;
  let text = t(key);
  // A text that names a record needs it from the problem; else the owner's.
  for (const name of text.match(/\{\w+\}/g) ?? []) {
    const value = refusal.values?.[name.slice(1, -1)];
    if (value === undefined) return refusal.detail;
    text = text.replace(name, value);
  }
  return text;
}
