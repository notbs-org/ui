import { signal as counter } from '@angular/core';
import { ownerRead, ownerRequest, ownerWrite } from './owner-client';
import { readBoundedJson } from './bounded-json';

// Stored mail in Documents and sending a printable record as mail (core#727,
// core#728 quotation, core#734 purchase order).
export const mailGrants = {
  read: 'documents.mail.read',
  send: 'documents.mail.send',
  manage: 'documents.mailbox.manage',
  configure: 'documents.mail.configure',
} as const;
export const mailRoute = '/administration/mail';
/** Counts the mails sent here, so that a record's conversation reads again. */
export const mailsSent = counter(0);

const root = '/v1/documents';
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 1000): value is string =>
  typeof value === 'string' && value.length <= max;
const instant = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 40 &&
  !Number.isNaN(Date.parse(value));
const optional = <T>(value: unknown, check: (v: unknown) => v is T) =>
  value === null || check(value);

/** Who gets mail at a customer or supplier, the main contact first. */
export function mailRecipients(partner: {
  profile: { contact: string | null } | null;
  contacts: readonly {
    name: string;
    role: string | null;
    email: string | null;
  }[];
}): { address: string; label: string }[] {
  const people = new Map<string, string>();
  const main = mailAddress(partner.profile?.contact ?? null);
  if (main) people.set(main, main);
  for (const { name, role, email } of partner.contacts)
    if (email)
      people.set(
        email,
        `${name === email ? '' : `${name}${role ? `, ${role}` : ''} · `}${email}`,
      );
  return [...people].map(([address, label]) => ({ address, label }));
}

/** The first plain mail address in a free-text contact such as
 * "Erika Muster, einkauf@kunde.example", as Registry finds it. */
export function mailAddress(contact: string | null): string | null {
  if (contact === null) return null;
  for (const raw of contact.split(/[\s,;<>()]+/)) {
    const word = raw.replace(/^[.:"']+|[.:"']+$/g, '');
    const at = word.indexOf('@');
    if (at < 1) continue;
    const domain = word.slice(at + 1);
    if (
      domain.includes('.') &&
      !domain.includes('@') &&
      !domain.startsWith('.') &&
      !domain.endsWith('.') &&
      word.length <= 254 &&
      /^[A-Za-z0-9@._+-]+$/.test(word)
    )
      return word;
  }
  return null;
}

function decodeEndpoint(value: unknown) {
  if (value === null) return null;
  if (
    !object(value) ||
    !text(value['host'], 255) ||
    !Number.isInteger(value['port']) ||
    !['tls', 'starttls', 'none'].includes(value['tls'] as string) ||
    !text(value['user'], 320) ||
    (value['folder'] !== undefined && !text(value['folder'], 255)) ||
    (value['from'] !== undefined && !text(value['from'], 320))
  )
    return undefined;
  return {
    host: value['host'],
    port: value['port'] as number,
    tls: value['tls'] as 'tls' | 'starttls' | 'none',
    user: value['user'],
    folder: (value['folder'] as string | undefined) ?? null,
    from: (value['from'] as string | undefined) ?? null,
  };
}

function decodeSettingsEndpoint(value: unknown) {
  const endpoint = decodeEndpoint(value);
  if (endpoint === null) return null;
  if (
    endpoint === undefined ||
    !object(value) ||
    typeof value['password_set'] !== 'boolean'
  )
    return undefined;
  return { ...endpoint, passwordSet: value['password_set'] };
}

function decodeSettings(value: unknown) {
  if (
    !object(value) ||
    !['file', 'panel', 'none'].includes(value['source'] as string) ||
    typeof value['editable'] !== 'boolean' ||
    !optional(value['updated_at'], instant)
  )
    return null;
  const imap = decodeSettingsEndpoint(value['imap']);
  const smtp = decodeSettingsEndpoint(value['smtp']);
  if (imap === undefined || smtp === undefined) return null;
  return {
    source: value['source'] as 'file' | 'panel' | 'none',
    editable: value['editable'],
    imap,
    smtp,
    updatedAt: value['updated_at'] as string | null,
  };
}

export function readMailSettings(
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${root}/mailbox/settings`,
    { headers, signal },
    decodeSettings,
  );
}

export type MailAttachment = NonNullable<ReturnType<typeof decodeAttachment>>;
function decodeAttachment(value: unknown) {
  if (
    !object(value) ||
    !text(value['file_name'], 1000) ||
    !text(value['media_type'], 255) ||
    typeof value['size_bytes'] !== 'number' ||
    !Number.isSafeInteger(value['size_bytes']) ||
    value['size_bytes'] < 0 ||
    (value['status'] !== undefined &&
      !['accepted', 'skipped'].includes(value['status'] as string)) ||
    (value['kind'] !== undefined && !text(value['kind'], 40)) ||
    (value['reason'] !== undefined && !text(value['reason']))
  )
    return null;
  return {
    fileName: value['file_name'],
    mediaType: value['media_type'],
    size: value['size_bytes'] as number,
    status: (value['status'] as 'accepted' | 'skipped' | undefined) ?? null,
    kind: (value['kind'] as string | undefined) ?? null,
    reason: (value['reason'] as string | undefined) ?? null,
  };
}

export type MailState = 'received' | 'skipped' | 'sending' | 'sent' | 'failed';
export type Mail = NonNullable<ReturnType<typeof decodeMail>>;
function decodeMail(value: unknown) {
  if (
    !object(value) ||
    !text(value['id'], 64) ||
    !['inbound', 'outbound'].includes(value['direction'] as string) ||
    !['received', 'skipped', 'sending', 'sent', 'failed'].includes(
      value['state'] as string,
    ) ||
    !text(value['from'], 320) ||
    !Array.isArray(value['to']) ||
    !value['to'].every((entry) => text(entry, 320)) ||
    !text(value['subject'], 1000) ||
    !optional(value['error'], text) ||
    !instant(value['created_at']) ||
    !optional(value['sent_at'], instant) ||
    (value['reason'] !== undefined && !text(value['reason'])) ||
    // At most 16 KiB of text; characters may take several bytes.
    (value['text'] !== undefined && !text(value['text'], 16384))
  )
    return null;
  const attachments = Array.isArray(value['attachments'])
    ? value['attachments'].slice(0, 100).map(decodeAttachment)
    : [];
  if (!attachments.every(Boolean)) return null;
  return {
    id: value['id'],
    direction: value['direction'] as 'inbound' | 'outbound',
    state: value['state'] as MailState,
    from: value['from'],
    to: value['to'] as string[],
    subject: value['subject'],
    error: value['error'] as string | null,
    createdAt: value['created_at'],
    sentAt: value['sent_at'] as string | null,
    size: typeof value['size_bytes'] === 'number' ? value['size_bytes'] : null,
    attachments: attachments as MailAttachment[],
    reason: (value['reason'] as string | undefined) ?? null,
    text: (value['text'] as string | undefined) ?? null,
    /** Documents read it as a customer's request for a quotation. */
    customerRequest:
      object(value['analysis']) &&
      value['analysis']['type'] === 'customer_request',
  };
}

/** A received mail whose text or attachments name every word searched. */
export type MailHit = {
  id: string;
  subject: string;
  from: string;
  receivedAt: string;
};

/** Received mail found by the document search, newest first. */
export async function searchMails(
  query: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<MailHit[]> {
  const response = await ownerRequest(
    `${root}/search`,
    { headers, signal, timeout: 8000, method: 'POST' },
    { query, limit: 5 },
  );
  if (!response.ok) {
    await response.body?.cancel();
    return [];
  }
  const body = await readBoundedJson(response);
  const mails =
    object(body) && Array.isArray(body['mails']) ? body['mails'] : [];
  return mails.flatMap((hit: unknown) =>
    object(hit) &&
    text(hit['mail_id'], 64) &&
    text(hit['subject']) &&
    text(hit['from'], 320) &&
    instant(hit['received_at'])
      ? [
          {
            id: hit['mail_id'],
            subject: hit['subject'],
            from: hit['from'],
            receivedAt: hit['received_at'],
          },
        ]
      : [],
  );
}

export function listMail(
  filter: {
    address?: string;
    about?: { kind: string; id: string };
    // Both directions: the conversation at one record (documents-v1 1.9).
    reference?: { kind: string; id: string };
  },
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ limit: '10' });
  if (filter.address) query.set('address', filter.address);
  if (filter.about)
    query.set('about', `${filter.about.kind}:${filter.about.id}`);
  if (filter.reference)
    query.set('reference', `${filter.reference.kind}:${filter.reference.id}`);
  return ownerRead(`${root}/mail?${query}`, { headers, signal }, (body) => {
    if (!object(body) || !Array.isArray(body['items'])) return null;
    const items = body['items'].slice(0, 100).map(decodeMail);
    return items.every(Boolean) ? (items as Mail[]) : null;
  });
}

export const inboundMailRoute = '/documents/mail';
/** One stored message with its plain text. */
export function readMail(
  id: string,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(
    `${root}/mail/${encodeURIComponent(id)}`,
    { headers, signal },
    decodeMail,
  );
}

export const mailAttachmentPath = (id: string, index: number) =>
  `${root}/mail/${encodeURIComponent(id)}/attachments/${index}`;

/** A printable record that can be mailed with its owner's PDF. */
export type MailRecord = {
  kind:
    | 'sales-quotation'
    | 'sales-invoice'
    | 'sales-order'
    | 'order-purchase-order';
  id: string;
};
/** The letter a mail carries: a record's own PDF, or a delivery note. */
export type MailLetter =
  | MailRecord['kind']
  | 'delivery-note'
  | 'invoice-cancellation'
  | 'invoice-credit';
/** What a mailbox is for; Documents picks the sending mailbox by it. */
export type MailPurpose =
  | 'sales'
  | 'purchasing'
  | 'invoices_in'
  | 'invoices_out'
  | 'service'
  | 'general';
/** Another record the mail is about, such as the customer. */
export type MailReference = { kind: string; id: string; number?: string };
/** A file the record's owner prints for the mail (documents-v1 1.10):
 * the PDF, a sales invoice's EN 16931 XML, the document that cancels it or
 * credits a part, or the delivery note of an order's shipment. */
export type MailPrint =
  | (MailRecord & { print?: 'pdf' })
  | {
      kind: 'sales-invoice';
      id: string;
      print: 'xml' | 'cancellation' | 'cancellation-xml';
    }
  | {
      kind: 'sales-invoice';
      id: string;
      print: 'credit' | 'credit-xml';
      credit_id: string;
    }
  | {
      kind: 'sales-order';
      id: string;
      print: 'delivery-note';
      shipment_id: string;
    };

/** Sends a plain-text mail with the record's PDF from the company account. */
export function sendRecordMail(
  commandId: string,
  record: MailRecord,
  mail: { to: string; subject: string; text: string },
  headers: Record<string, string>,
  signal: AbortSignal,
  // Stored Documents versions sent along, such as the drawings of the
  // ordered article versions (core#753).
  files: { document_id: string; version: number }[] = [],
  // Since documents-v1 1.9 (core#822): the mailbox purpose and the
  // records the mail belongs to. The printed files, the record's PDF by
  // default.
  thread: {
    purpose?: MailPurpose | null;
    references?: MailReference[];
    prints?: MailPrint[];
  } = {},
) {
  return ownerWrite(
    `${root}/mail/outbound`,
    {
      command_id: commandId,
      to: [mail.to],
      subject: mail.subject,
      text: mail.text,
      attachments: [...(thread.prints ?? [record]), ...files],
      about: record,
      ...(thread.purpose ? { purpose: thread.purpose } : {}),
      ...(thread.references?.length
        ? { references: thread.references.slice(0, 10) }
        : {}),
    },
    { headers, signal, timeout: 45000 },
    decodeMail,
  );
}

/** The short fixed text Registry also proposes, in the partner's language. */
export function mailTemplate(
  kind: MailLetter,
  language: string,
  number: string,
  name: string,
) {
  const de = language === 'de';
  if (kind === 'sales-order')
    return de
      ? {
          subject: `Auftragsbestätigung ${number}`,
          text: `Guten Tag,\n\nvielen Dank für Ihren Auftrag. Anbei erhalten Sie unsere Auftragsbestätigung ${number} für ${name}.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen\n`,
        }
      : {
          subject: `Order confirmation ${number}`,
          text: `Hello,\n\nthank you for your order. Please find attached our order confirmation ${number} for ${name}.\n\nDo not hesitate to contact us with any questions.\n\nKind regards\n`,
        };
  if (kind === 'delivery-note')
    return de
      ? {
          subject: `Lieferschein ${number}`,
          text: `Guten Tag,\n\nanbei erhalten Sie den Lieferschein ${number} für ${name}.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen\n`,
        }
      : {
          subject: `Delivery note ${number}`,
          text: `Hello,\n\nplease find attached delivery note ${number} for ${name}.\n\nDo not hesitate to contact us with any questions.\n\nKind regards\n`,
        };
  if (kind === 'invoice-cancellation')
    return de
      ? {
          subject: `Stornorechnung ${number}`,
          text: `Guten Tag,\n\nanbei erhalten Sie die Stornorechnung ${number} für ${name}. Die stornierte Rechnung ist nicht mehr zu bezahlen.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen\n`,
        }
      : {
          subject: `Invoice cancellation ${number}`,
          text: `Hello,\n\nplease find attached the invoice cancellation ${number} for ${name}. Nothing is left to pay on the cancelled invoice.\n\nDo not hesitate to contact us with any questions.\n\nKind regards\n`,
        };
  if (kind === 'invoice-credit')
    return de
      ? {
          subject: `Rechnungskorrektur ${number}`,
          text: `Guten Tag,\n\nanbei erhalten Sie die Rechnungskorrektur ${number} für ${name}. Der Betrag Ihrer Rechnung verringert sich entsprechend.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen\n`,
        }
      : {
          subject: `Credit note ${number}`,
          text: `Hello,\n\nplease find attached credit note ${number} for ${name}. It reduces the amount of your invoice accordingly.\n\nDo not hesitate to contact us with any questions.\n\nKind regards\n`,
        };
  if (kind === 'sales-invoice')
    return de
      ? {
          subject: `Rechnung ${number}`,
          text: `Guten Tag,\n\nanbei erhalten Sie unsere Rechnung ${number} für ${name}.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen\n`,
        }
      : {
          subject: `Invoice ${number}`,
          text: `Hello,\n\nplease find attached our invoice ${number} for ${name}.\n\nDo not hesitate to contact us with any questions.\n\nKind regards\n`,
        };
  if (kind === 'sales-quotation')
    return de
      ? {
          subject: `Angebot ${number}`,
          text: `Guten Tag,\n\nanbei erhalten Sie unser Angebot ${number} für ${name}.\n\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen\n`,
        }
      : {
          subject: `Quotation ${number}`,
          text: `Hello,\n\nplease find attached our quotation ${number} for ${name}.\n\nDo not hesitate to contact us with any questions.\n\nKind regards\n`,
        };
  return de
    ? {
        subject: `Bestellung ${number}`,
        text: `Guten Tag,\n\nanbei erhalten Sie unsere Bestellung ${number} an ${name}. Bitte bestätigen Sie die Bestellung mit Ihrem Liefertermin.\n\nMit freundlichen Grüßen\n`,
      }
    : {
        subject: `Purchase order ${number}`,
        text: `Hello,\n\nplease find attached our purchase order ${number} to ${name}. Please confirm it with your delivery date.\n\nKind regards\n`,
      };
}
