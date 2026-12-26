import { isArticleId } from './article-api';
import {
  ownerRead,
  ownerWrite,
  type OwnerRead,
  type OwnerWrite,
} from './owner-client';

// Client for the Master Data company profile (core#692): the letterhead
// that quotations, order confirmations and delivery notes print.
export const companyProfileRoute = '/administration/company';
export const companyProfileRead = 'master-data.company-profile.read';
export const companyProfileWrite = 'master-data.company-profile.write';
const path = '/v1/company-profile';

export interface CompanyAddress {
  street: string;
  postal_code: string;
  city: string;
  country: string;
}

export interface CompanyBank {
  bank_name: string;
  iban: string;
  bic?: string;
}

export interface CompanyDetails {
  legal_name: string;
  address: CompanyAddress;
  contact_lines?: string[];
  vat_id?: string;
  /** An invoice needs it or the VAT ID. */
  tax_number?: string;
  register_entry?: string;
  bank?: CompanyBank;
  footer_text?: string;
  accent_color?: string;
  /** The company's sales prices include VAT; absent means net. */
  prices_include_vat?: boolean;
  /** Bills without VAT under section 19 UStG. */
  small_business?: boolean;
}

export interface CompanyLogo {
  document_id: string;
  version: number;
  width: number;
  height: number;
}

export interface CompanyProfile extends CompanyDetails {
  id: string;
  revision: number;
  logo: CompanyLogo | null;
  updated_at: string;
  updated_by: string;
}

export type ProfileRead = OwnerRead<CompanyProfile>;
export type ProfileSave = OwnerWrite<CompanyProfile>;

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const optional = (value: unknown) =>
  value === undefined || typeof value === 'string';

// Single printable line: 1-max characters, no control characters.
export function line(value: string, max = 120) {
  return (
    value.trim() === value &&
    value.length > 0 &&
    [...value].length <= max &&
    !/[\u0000-\u001f\u007f-\u009f]/u.test(value)
  );
}

export const vatId = /^[A-Z]{2}[A-Z0-9]{2,13}$/u;
export const bic = /^[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$/u;
export const accent = /^#[0-9A-Fa-f]{6}$/u;
export const country = /^[A-Z]{2}$/u;

/** ISO 7064 mod 97 on the IBAN without spaces. */
export function validIban(value: string) {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/u.test(value)) return false;
  let remainder = 0;
  for (const char of value.slice(4) + value.slice(0, 4)) {
    const digit = Number.parseInt(char, 36);
    remainder = (remainder * (digit < 10 ? 10 : 100) + digit) % 97;
  }
  return remainder === 1;
}

function decodeProfile(value: unknown): CompanyProfile | null {
  if (!record(value) || !record(value['address'])) return null;
  const { id, revision, legal_name, logo, updated_at, updated_by } = value;
  const address = value['address'];
  const contact = value['contact_lines'];
  const bank = value['bank'];
  if (
    typeof id !== 'string' ||
    !isArticleId(id) ||
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    typeof legal_name !== 'string' ||
    !['street', 'postal_code', 'city', 'country'].every(
      (key) => typeof address[key] === 'string',
    ) ||
    (contact !== undefined &&
      (!Array.isArray(contact) ||
        contact.length > 4 ||
        !contact.every((entry) => typeof entry === 'string'))) ||
    !optional(value['vat_id']) ||
    !optional(value['tax_number']) ||
    !optional(value['register_entry']) ||
    !optional(value['footer_text']) ||
    !optional(value['accent_color']) ||
    (value['prices_include_vat'] !== undefined &&
      typeof value['prices_include_vat'] !== 'boolean') ||
    (value['small_business'] !== undefined &&
      typeof value['small_business'] !== 'boolean') ||
    (bank !== undefined &&
      (!record(bank) ||
        typeof bank['bank_name'] !== 'string' ||
        typeof bank['iban'] !== 'string' ||
        !optional(bank['bic']))) ||
    typeof updated_at !== 'string' ||
    Number.isNaN(Date.parse(updated_at)) ||
    typeof updated_by !== 'string'
  )
    return null;
  let decodedLogo: CompanyLogo | null = null;
  if (logo !== null) {
    if (
      !record(logo) ||
      typeof logo['document_id'] !== 'string' ||
      !isArticleId(logo['document_id']) ||
      !Number.isSafeInteger(logo['version']) ||
      !Number.isSafeInteger(logo['width']) ||
      !Number.isSafeInteger(logo['height'])
    )
      return null;
    decodedLogo = {
      document_id: logo['document_id'].toLowerCase(),
      version: logo['version'] as number,
      width: logo['width'] as number,
      height: logo['height'] as number,
    };
  }
  return {
    id: id.toLowerCase(),
    revision,
    legal_name,
    address: {
      street: address['street'] as string,
      postal_code: address['postal_code'] as string,
      city: address['city'] as string,
      country: address['country'] as string,
    },
    ...(contact ? { contact_lines: contact as string[] } : {}),
    ...(typeof value['vat_id'] === 'string' ? { vat_id: value['vat_id'] } : {}),
    ...(typeof value['tax_number'] === 'string'
      ? { tax_number: value['tax_number'] }
      : {}),
    ...(typeof value['register_entry'] === 'string'
      ? { register_entry: value['register_entry'] }
      : {}),
    ...(record(bank)
      ? {
          bank: {
            bank_name: bank['bank_name'] as string,
            iban: bank['iban'] as string,
            ...(typeof bank['bic'] === 'string' ? { bic: bank['bic'] } : {}),
          },
        }
      : {}),
    ...(typeof value['footer_text'] === 'string'
      ? { footer_text: value['footer_text'] }
      : {}),
    ...(typeof value['accent_color'] === 'string'
      ? { accent_color: value['accent_color'] }
      : {}),
    ...(value['prices_include_vat'] === true
      ? { prices_include_vat: true }
      : {}),
    ...(value['small_business'] === true ? { small_business: true } : {}),
    logo: decodedLogo,
    updated_at,
    updated_by,
  };
}

const call = (headers: Record<string, string>, signal: AbortSignal) => ({
  headers,
  signal,
});

/** `missing` means no letterhead is set up yet. */
export function readCompanyProfile(
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ProfileRead> {
  return ownerRead(path, call(headers, signal), decodeProfile);
}

export function saveCompanyProfile(
  details: CompanyDetails,
  expectedRevision: number,
  logo: { document_id: string; version: number } | null,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ProfileSave> {
  return ownerWrite(
    path,
    { ...details, expected_revision: expectedRevision, logo },
    { ...call(headers, signal), method: 'PUT', timeout: 20000 },
    decodeProfile,
  );
}

/** The normalized PNG of one profile revision, or null. */
export async function readCompanyLogo(
  revision: number,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<Blob | null> {
  try {
    const response = await fetch(`${path}/logo?revision=${revision}`, {
      headers: { ...headers, Accept: 'image/png' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      cache: 'no-store',
      redirect: 'error',
    });
    const type = response.headers.get('Content-Type')?.split(';')[0]?.trim();
    if (!response.ok || type !== 'image/png') {
      void response.body?.cancel().catch(() => undefined);
      return null;
    }
    const blob = await response.blob();
    return blob.size > 0 && blob.size <= 4 * 1024 * 1024
      ? new Blob([blob], { type: 'image/png' })
      : null;
  } catch {
    return null;
  }
}
