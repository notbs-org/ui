import {
  decodeCashDiscount,
  sameCashDiscount,
  type CashDiscount,
} from './cash-discount';
import { isArticleId } from './article-api';
import { readBoundedJson } from './bounded-json';
import { decodeTags, tagQuery } from './tag-values';
import type { Message } from './messages';

export const partnersRoute = '/partners';
export const partnerRead = 'master-data.partner.read';
export const partnerRegister = 'master-data.partner.register';
export const partnerDetailsWrite = 'master-data.partner.details.write';
export const partnerAddressesWrite = 'master-data.partner.addresses.write';
export const partnerRolesAssign = 'master-data.partner.roles.assign';
export type PartnerRole = 'customer' | 'supplier';
export interface PartnerReference {
  id: string;
  code: string;
  name: string;
  roles: PartnerRole[];
  tags?: string[];
}

const searchLimit = 10;
const partnerCode = /^[A-Z0-9-]{1,32}(?![\s\S])/;
type ReadFailure = { kind: 'denied' } | { kind: 'failed' };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function decodeReference(
  value: unknown,
  scope?: Record<string, string>,
): PartnerReference | null {
  if (!record(value)) return null;
  const { id, code, name, roles } = value;
  if (
    (scope
      ? value['tenant_id'] !== scope['X-Nabs-Tenant'] ||
        value['organization_id'] !== scope['X-Nabs-Organization']
      : 'tenant_id' in value || 'organization_id' in value) ||
    typeof id !== 'string' ||
    !isArticleId(id) ||
    typeof code !== 'string' ||
    !partnerCode.test(code) ||
    !label(name) ||
    !Array.isArray(roles) ||
    roles.length === 0 ||
    roles.length > 2
  )
    return null;
  const decodedRoles: PartnerRole[] = [];
  for (const role of roles) {
    if (
      (role !== 'customer' && role !== 'supplier') ||
      decodedRoles.includes(role)
    )
      return null;
    decodedRoles.push(role);
  }
  const tags = decodeTags(value['tags']);
  return {
    id: id.toLowerCase(),
    code,
    name,
    roles: decodedRoles,
    ...(tags.length ? { tags } : {}),
  };
}

export function partnerSearchQuery(value: string): string | null {
  const query = value.trim();
  return label(query) && !/\p{Cc}/u.test(value) ? query : null;
}

export type PartnerSearchResult =
  | { kind: 'ready'; items: PartnerReference[]; truncated: boolean }
  | ReadFailure;

export async function searchPartners(
  headers: Record<string, string>,
  signal: AbortSignal,
  /** Without a role customers and suppliers alike. */
  role: PartnerRole | null,
  text: string,
): Promise<PartnerSearchResult> {
  const query = partnerSearchQuery(text);
  if (!query) return { kind: 'failed' };
  try {
    const response = await fetch('/v1/partners:search', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        ...(role ? { role } : {}),
        limit: searchLimit,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      cache: 'no-store',
      redirect: 'error',
    });
    if (response.status !== 200) return readFailure(response);
    const result = await readBoundedJson(response);
    if (
      !record(result) ||
      typeof result['truncated'] !== 'boolean' ||
      !Array.isArray(result['matches']) ||
      result['matches'].length > searchLimit
    )
      return { kind: 'failed' };
    const items: PartnerReference[] = [];
    for (const raw of result['matches']) {
      const partner = decodeReference(raw);
      if (
        !partner ||
        (role && !partner.roles.includes(role)) ||
        items.some(({ id, code }) => id === partner.id || code === partner.code)
      )
        return { kind: 'failed' };
      items.push(partner);
    }
    return { kind: 'ready', items, truncated: result['truncated'] };
  } catch {
    return { kind: 'failed' };
  }
}

function readPartnerResponse(
  path: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return fetch(path, {
    headers,
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    cache: 'no-store',
    redirect: 'error',
  });
}

function readFailure(response: Response): ReadFailure {
  return response.status === 401 || response.status === 403
    ? { kind: 'denied' }
    : { kind: 'failed' };
}

export type PartnerPage =
  | { kind: 'ready'; items: PartnerReference[]; next: PartnerPosition | null }
  | { kind: 'unsupported' }
  | ReadFailure;

export type PartnerPosition = Pick<PartnerReference, 'code' | 'name'>;
export type PartnerSort = 'code' | 'name';
export interface PartnerSelection {
  role: PartnerRole | '';
  text: string;
  sort: PartnerSort;
}

export async function listPartners(
  headers: Record<string, string>,
  signal: AbortSignal,
  { role, text, sort }: PartnerSelection,
  after: PartnerPosition | null,
  pageSize = 25,
): Promise<PartnerPage> {
  const query = new URLSearchParams({ limit: String(pageSize) });
  if (role) query.set('role', role);
  const tag = tagQuery(text);
  if (tag) query.set('tag', tag);
  else if (text) query.set('query', text);
  if (sort === 'name') query.set('sort', sort);
  if (after) {
    query.set('after', after.code);
    if (sort === 'name') query.set('after_name', after.name);
  }
  try {
    const response = await readPartnerResponse(
      `/v1/partners?${query}`,
      headers,
      signal,
    );
    if (response.status === 400 && (text || sort === 'name'))
      return { kind: 'unsupported' };
    if (response.status !== 200) return readFailure(response);
    const page = await readBoundedJson(response);
    if (
      !record(page) ||
      !Array.isArray(page['items']) ||
      page['items'].length > pageSize
    )
      return { kind: 'failed' };
    const items: PartnerReference[] = [];
    for (const raw of page['items']) {
      const partner = decodeReference(raw, headers);
      if (
        !partner ||
        (sort === 'code' &&
          partner.code <= (items.at(-1)?.code ?? after?.code ?? '')) ||
        (partner.code === after?.code && partner.name === after.name) ||
        (role && !partner.roles.includes(role)) ||
        items.some(
          (item) => item.id === partner.id || item.code === partner.code,
        )
      )
        return { kind: 'failed' };
      items.push(partner);
    }
    const next = page['next_after'];
    if (
      next !== null &&
      (typeof next !== 'string' || next !== items.at(-1)?.code)
    )
      return { kind: 'failed' };
    const last = items.at(-1);
    return {
      kind: 'ready',
      items,
      next: next !== null && last ? { code: last.code, name: last.name } : null,
    };
  } catch {
    return { kind: 'failed' };
  }
}

export interface Address {
  street: string;
  postalCode: string;
  city: string;
  country: string;
}

export interface PartnerProfile {
  contact: string | null;
  currency: string;
  language: string;
  paymentDays: number;
  /** For deliveries without VAT to businesses in other EU countries. */
  vatId: string | null;
  /** What a customer may deduct for paying early. */
  cashDiscount: CashDiscount | null;
}

/** Somebody to talk to at the customer or supplier. */
export interface PartnerContact {
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
}

export interface Addresses {
  billing: Address;
  delivery: Address;
}

/** The partner a merged duplicate goes on as. */
export interface MergedInto {
  id: string;
  code: string;
  name: string;
  at: string;
}

/** A duplicate that was merged into this partner. */
export type MergedPartner = Omit<MergedInto, 'at'>;

function decodeMergedPartner(value: unknown): MergedPartner | null {
  if (!record(value)) return null;
  const { id, code, name } = value;
  return typeof id === 'string' &&
    isArticleId(id) &&
    typeof code === 'string' &&
    partnerCode.test(code) &&
    label(name)
    ? { id: id.toLowerCase(), code, name }
    : null;
}

function decodeMerged(value: unknown): MergedInto | null {
  const partner = decodeMergedPartner(value);
  const at = record(value) ? value['at'] : null;
  return partner && typeof at === 'string' && !Number.isNaN(Date.parse(at))
    ? { ...partner, at }
    : null;
}

export interface PartnerRecord extends PartnerReference {
  mergedInto?: MergedInto;
  merged: MergedPartner[];
  revision: number;
  profile: PartnerProfile | null;
  addresses: Addresses | null;
  /** The first is the main contact, who is also in the profile. */
  contacts: PartnerContact[];
}

function label(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    Array.from(value).length <= 120 &&
    !/\p{Cc}/u.test(value)
  );
}

function decodeContact(value: unknown): PartnerContact | null {
  if (!record(value) || !label(value['name'])) return null;
  const known = (key: string) => (label(value[key]) ? value[key] : null);
  return {
    name: value['name'],
    role: known('role'),
    email: known('email'),
    phone: known('phone'),
  };
}

function decodeAddress(value: unknown): Address | null {
  if (!record(value)) return null;
  const { street, postal_code: postalCode, city, country } = value;
  return label(street) &&
    label(postalCode) &&
    label(city) &&
    typeof country === 'string' &&
    /^[A-Z]{2}(?![\s\S])/.test(country)
    ? { street, postalCode, city, country }
    : null;
}

function decodeAddresses(
  billingValue: unknown,
  deliveryValue: unknown,
): Addresses | null {
  const billing = decodeAddress(billingValue);
  const delivery = decodeAddress(deliveryValue);
  return billing && delivery ? { billing, delivery } : null;
}

const isVatId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z]{2}[A-Z0-9]{2,13}$/.test(value);
/** A typed VAT ID without its spaces, dots and dashes. */
export const plainVatId = (value: string) =>
  value.replace(/[\s.-]/g, '').toUpperCase() || null;

function decodeProfile(
  value: unknown,
): (PartnerProfile & { addresses: Addresses }) | null {
  if (!record(value)) return null;
  const {
    contact,
    currency,
    language,
    payment_days: paymentDays,
    vat_id: vatId,
  } = value;
  const addresses = decodeAddresses(
    value['address'],
    value['delivery_address'],
  );
  return (contact === undefined || label(contact)) &&
    typeof currency === 'string' &&
    /^[A-Z]{3}(?![\s\S])/.test(currency) &&
    typeof language === 'string' &&
    /^[a-z]{2}(?![\s\S])/.test(language) &&
    typeof paymentDays === 'number' &&
    Number.isInteger(paymentDays) &&
    paymentDays >= 0 &&
    paymentDays <= 365 &&
    (vatId === undefined || isVatId(vatId)) &&
    addresses
    ? {
        contact: contact ?? null,
        currency,
        language,
        paymentDays,
        vatId: vatId ?? null,
        cashDiscount: decodeCashDiscount(value['cash_discount']),
        addresses,
      }
    : null;
}

export type PartnerDetailResult =
  { kind: 'ready'; partner: PartnerRecord } | { kind: 'missing' } | ReadFailure;

export async function readPartner(
  headers: Record<string, string>,
  signal: AbortSignal,
  id: string,
): Promise<PartnerDetailResult> {
  if (!isArticleId(id)) return { kind: 'failed' };
  try {
    const response = await readPartnerResponse(
      `/v1/partners/${id}`,
      headers,
      signal,
    );
    if (response.status === 404) return { kind: 'missing' };
    if (response.status !== 200) return readFailure(response);
    const value = await readBoundedJson(response);
    const partner = decodePartner(value, headers);
    return partner?.id === id.toLowerCase()
      ? { kind: 'ready', partner }
      : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}

function decodePartner(
  value: unknown,
  headers: Record<string, string>,
): PartnerRecord | null {
  const reference = decodeReference(value, headers);
  if (
    !reference ||
    !record(value) ||
    value['schema_version'] !== 1 ||
    typeof value['revision'] !== 'number' ||
    !Number.isSafeInteger(value['revision']) ||
    value['revision'] < 1
  )
    return null;
  const profile = decodeProfile(value['profile']);
  if (value['profile'] !== undefined && !profile) return null;
  const rawAddresses = value['addresses'];
  const addresses = record(rawAddresses)
    ? decodeAddresses(rawAddresses['billing'], rawAddresses['delivery'])
    : null;
  if (rawAddresses !== undefined && !addresses) return null;
  const mergedInto = decodeMerged(value['merged_into']);
  const merged = Array.isArray(value['merged']) ? value['merged'] : [];
  return {
    ...reference,
    ...(mergedInto ? { mergedInto } : {}),
    merged: merged.map(decodeMergedPartner).filter((found) => found !== null),
    revision: value['revision'],
    profile,
    addresses: addresses ?? profile?.addresses ?? null,
    contacts: (Array.isArray(value['contacts']) ? value['contacts'] : [])
      .map(decodeContact)
      .filter((contact) => contact !== null),
  };
}

type WireAddress = {
  street: string;
  postal_code: string;
  city: string;
  country: string;
};
/** Address and terms sent with a new partner (partner-profile-v1). */
export type NewPartnerProfile = {
  address: WireAddress;
  delivery_address: WireAddress;
  contact?: string;
  payment_days?: number;
  currency?: string;
  language?: string;
  vat_id?: string;
  cash_discount?: CashDiscount;
};
type NewPartner = {
  code: string;
  name: string;
  roles: PartnerRole[];
  profile?: NewPartnerProfile;
};
/** Empty terms are left out: Master Data then applies the company default. */
export type PartnerTermsEdit = {
  [Key in keyof PartnerProfile]: PartnerProfile[Key] | null;
};
type PartnerChanges = { name: string; profile: PartnerTermsEdit | null };
export type PartnerWriteFailure = {
  kind: 'denied' | 'invalid' | 'conflict' | 'unsupported' | 'uncertain';
};

function partnerWriteFailure(status: number): PartnerWriteFailure {
  if (status === 401 || status === 403) return { kind: 'denied' };
  if (status === 409) return { kind: 'conflict' };
  if (status === 404 || status === 405) return { kind: 'unsupported' };
  if ([400, 413, 415, 422].includes(status)) return { kind: 'invalid' };
  return { kind: 'uncertain' };
}

function writePartner(
  path: string,
  command: object,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return fetch(path, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    cache: 'no-store',
    redirect: 'error',
  });
}

export async function registerPartner(
  command: NewPartner,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<{ kind: 'created'; partner: PartnerRecord } | PartnerWriteFailure> {
  if (
    !partnerCode.test(command.code) ||
    !label(command.name) ||
    !command.roles.length
  )
    return { kind: 'invalid' };
  try {
    const response = await writePartner(
      '/v1/partners:register',
      command,
      headers,
      signal,
    );
    if (response.status !== 201) return partnerWriteFailure(response.status);
    const partner = decodePartner(
      await readBoundedJson(response, 8 * 1024),
      headers,
    );
    if (
      !partner ||
      response.headers.get('Location') !== `/v1/partners/${partner.id}` ||
      partner.revision !== 1 ||
      partner.code !== command.code ||
      partner.name !== command.name ||
      partner.roles.length !== command.roles.length ||
      !command.roles.every((role) => partner.roles.includes(role))
    )
      return { kind: 'uncertain' };
    return { kind: 'created', partner };
  } catch {
    return { kind: 'uncertain' };
  }
}

export async function updatePartnerDetails(
  partner: PartnerRecord,
  { name, profile }: PartnerChanges,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<{ kind: 'acknowledged' } | PartnerWriteFailure> {
  if (
    !label(name) ||
    (profile &&
      ((profile.contact !== null && !label(profile.contact)) ||
        (profile.currency !== null &&
          !/^[A-Z]{3}(?![\s\S])/.test(profile.currency)) ||
        (profile.language !== null &&
          !/^[a-z]{2}(?![\s\S])/.test(profile.language)) ||
        (profile.paymentDays !== null &&
          (!Number.isInteger(profile.paymentDays) ||
            profile.paymentDays < 0 ||
            profile.paymentDays > 365)) ||
        (profile.vatId !== null && !isVatId(profile.vatId))))
  )
    return { kind: 'invalid' };
  try {
    const response = await writePartner(
      `/v1/partners/${partner.id}/update-details`,
      {
        expected_revision: partner.revision,
        name,
        ...(profile
          ? {
              profile_details: {
                ...Object.fromEntries(
                  Object.entries({
                    contact: profile.contact,
                    currency: profile.currency,
                    language: profile.language,
                    payment_days: profile.paymentDays,
                  }).filter(([, value]) => value !== null),
                ),
                // Left out it stays; null removes it.
                ...(profile.vatId === (partner.profile?.vatId ?? null)
                  ? {}
                  : { vat_id: profile.vatId }),
                ...(sameCashDiscount(
                  profile.cashDiscount,
                  partner.profile?.cashDiscount,
                )
                  ? {}
                  : { cash_discount: profile.cashDiscount }),
              },
            }
          : {}),
      },
      headers,
      signal,
    );
    return response.status === 204
      ? { kind: 'acknowledged' }
      : partnerWriteFailure(response.status);
  } catch {
    return { kind: 'uncertain' };
  }
}

const wireAddress = (address: Address) => ({
  street: address.street.trim(),
  postal_code: address.postalCode.trim(),
  city: address.city.trim(),
  country: address.country.trim().toUpperCase(),
});

/** Which of the typed terms is wrong; empty ones take the company default. */
export function wrongPartnerTerm(terms: {
  paymentDays: string;
  currency: string;
  language: string;
  vatId: string;
}): Message | null {
  const days = terms.paymentDays.trim();
  if (days && !(/^\d{1,3}$/.test(days) && Number(days) <= 365))
    return 'partnerPaymentDaysInvalid';
  if (!/^([a-z]{3})?$/i.test(terms.currency.trim()))
    return 'partnerCurrencyInvalid';
  if (!/^([a-z]{2})?$/i.test(terms.language.trim()))
    return 'partnerLanguageInvalid';
  const vatId = plainVatId(terms.vatId);
  if (vatId && !isVatId(vatId)) return 'partnerVatIdInvalid';
  return null;
}

export function validAddress(address: Address) {
  const wire = wireAddress(address);
  return (
    label(wire.street) &&
    label(wire.postal_code) &&
    label(wire.city) &&
    /^[A-Z]{2}(?![\s\S])/.test(wire.country)
  );
}

// Replaces billing and delivery together at the reviewed revision (#525).
export async function setPartnerAddresses(
  partner: PartnerRecord,
  addresses: Addresses,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<{ kind: 'acknowledged' } | PartnerWriteFailure> {
  if (!validAddress(addresses.billing) || !validAddress(addresses.delivery))
    return { kind: 'invalid' };
  try {
    const response = await writePartner(
      `/v1/partners/${partner.id}/set-addresses`,
      {
        expected_revision: partner.revision,
        addresses: {
          billing: wireAddress(addresses.billing),
          delivery: wireAddress(addresses.delivery),
        },
      },
      headers,
      signal,
    );
    return response.status === 204
      ? { kind: 'acknowledged' }
      : partnerWriteFailure(response.status);
  } catch {
    return { kind: 'uncertain' };
  }
}

/** Replaces the list of contacts; the first becomes the main contact. */
export async function setPartnerContacts(
  partner: PartnerRecord,
  contacts: readonly PartnerContact[],
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<{ kind: 'acknowledged' } | PartnerWriteFailure> {
  try {
    const response = await writePartner(
      `/v1/partners/${partner.id}/set-contacts`,
      {
        expected_revision: partner.revision,
        contacts: contacts.map((contact) =>
          Object.fromEntries(
            Object.entries(contact).filter(([, value]) => value !== null),
          ),
        ),
      },
      headers,
      signal,
    );
    return response.status === 204
      ? { kind: 'acknowledged' }
      : partnerWriteFailure(response.status);
  } catch {
    return { kind: 'uncertain' };
  }
}

// Adds the missing customer or supplier role at the reviewed revision (#525).
export async function assignPartnerRole(
  partner: PartnerRecord,
  role: PartnerRole,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<{ kind: 'acknowledged' } | PartnerWriteFailure> {
  if (partner.roles.includes(role)) return { kind: 'conflict' };
  try {
    const response = await writePartner(
      `/v1/partners/${partner.id}/assign-role`,
      { expected_revision: partner.revision, role },
      headers,
      signal,
    );
    return response.status === 204
      ? { kind: 'acknowledged' }
      : partnerWriteFailure(response.status);
  } catch {
    return { kind: 'uncertain' };
  }
}
