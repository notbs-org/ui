import type { Message } from './messages';
import { ownerRead, type OwnerCall } from './owner-client';

// Why a line is billed without VAT (sales-v1.yaml, TaxCase). Sales decides
// what fits a customer; a person decides what goes on the invoice.
export const taxFreeCases: readonly TaxFreeCase[] = [
  'eu_delivery',
  'reverse_charge',
  'export',
];
export type TaxFreeCase =
  | 'eu_delivery'
  | 'reverse_charge'
  | 'export'
  /** The company bills every line without VAT; nobody chooses it. */
  | 'small_business';
export type TaxCase = 'domestic' | TaxFreeCase;
export const taxCaseLabels = {
  eu_delivery: 'taxCaseEuDelivery',
  reverse_charge: 'taxCaseReverseCharge',
  export: 'taxCaseExport',
  small_business: 'taxCaseSmallBusiness',
} as const satisfies Record<TaxFreeCase, Message>;

/** Absent means domestic. */
export function taxCase(value: unknown): TaxCase | null {
  if (value === undefined || value === 'domestic') return 'domestic';
  return typeof value === 'string' && Object.hasOwn(taxCaseLabels, value)
    ? (value as TaxFreeCase)
    : null;
}
export const isTaxFree = (value: TaxCase): value is TaxFreeCase =>
  value !== 'domestic';

export type DeliveryAbroad = {
  abroad: boolean;
  country: string | null;
  withinEu: boolean;
  vatIdMissing: boolean;
  goods: TaxCase;
  services: TaxCase;
};

function decode(value: unknown): DeliveryAbroad | null {
  if (value === null || typeof value !== 'object') return null;
  const facts = value as Record<string, unknown>;
  const goods = taxCase(facts['goods']);
  const services = taxCase(facts['services']);
  const country = facts['country'];
  return typeof facts['abroad'] === 'boolean' && goods && services
    ? {
        abroad: facts['abroad'],
        country:
          typeof country === 'string' && /^[A-Z]{2}$/.test(country)
            ? country
            : null,
        withinEu: facts['within_eu'] === true,
        vatIdMissing: facts['vat_id_missing'] === true,
        goods,
        services,
      }
    : null;
}

/** Whether a customer is supplied abroad and how that will be billed. */
export const readDeliveryAbroad = (customerId: string, call: OwnerCall) =>
  ownerRead(
    `/v1/sales/customers/${encodeURIComponent(customerId)}/delivery-abroad`,
    call,
    decode,
  );
