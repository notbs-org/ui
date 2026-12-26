// The company mailbox (core#727) in the NovaMotion simulation: status,
// connection test, stored mail and sending a printable record. Nothing
// leaves the machine. Synthetic only.
import { unitTimelinePath } from './delivered-units.mjs';
import { createMailWork, mailWorkPermission } from './mail-work.mjs';

export const mailPermissions = [
  'documents.mail.read',
  'documents.mail.send',
  'documents.mailbox.manage',
  'documents.mail.configure',
  'documents.mail.process',
];

export function mailPermission(method, path) {
  const work = mailWorkPermission(method, path);
  if (work) return work;
  if (path === '/v1/documents/mailbox/test')
    return ['documents.mailbox.manage'];
  if (path === '/v1/documents/mailbox/settings')
    return ['documents.mail.configure'];
  if (path === '/v1/documents/mail/outbound') return ['documents.mail.send'];
  if (
    path === '/v1/documents/mailbox' ||
    path.startsWith('/v1/documents/mail') ||
    unitTimelinePath.test(path)
  )
    return method === 'GET' ? ['documents.mail.read'] : null;
  return null;
}

const mailId = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const inbound = (number, from, subject, time, extra) => ({
  id: mailId(number),
  direction: 'inbound',
  state: 'received',
  message_id: `<m${number}@${from.split('@')[1]}>`,
  from,
  to: ['purchasing@novamotion.example'],
  subject,
  attachments: [],
  about: null,
  command_id: null,
  size_bytes: 18240,
  attempts: 0,
  error: null,
  created_at: time,
  sent_at: null,
  ...extra,
});
const kept = (file_name, kind, media_type, size_bytes) => ({
  file_name,
  media_type,
  size_bytes,
  document_id: null,
  version: null,
  status: 'accepted',
  kind,
  sha256: file_name.length.toString(16).padStart(64, '0'),
});
const skipped = (file_name, media_type, size_bytes, reason) => ({
  file_name,
  media_type,
  size_bytes,
  document_id: null,
  version: null,
  status: 'skipped',
  reason,
});

export function createMailScenario(today, documentVersion = () => null) {
  const day = (days, time) =>
    `${new Date(Date.parse(`${today}T00:00:00Z`) + days * 864e5)
      .toISOString()
      .slice(0, 10)}T${time}Z`;
  // Received mail (core#812): e-invoices, a skipped archive and a mail
  // over the size limit. The text is the sender's, shown as plain text.
  const mail = [
    inbound(
      7003,
      'rechnung@vectordrive.example',
      'Invoice VD-RE-24903',
      day(0, '08:41:00'),
      {
        attachments: [
          kept('VD-RE-24903.xml', 'e_invoice', 'application/xml', 9420),
          kept('Delivery-note-LS-55187.pdf', 'pdf', 'application/pdf', 61204),
        ],
        text: 'Hello,\n\nplease find attached our invoice VD-RE-24903 for purchase order PO-00000801 (end plates, second delivery) and the delivery note.\n\nKind regards\nVectorDrive Components GmbH\nAccounts receivable',
      },
    ),
    inbound(
      7004,
      'j.weber@vectordrive.example',
      'Drawings for the new end plate',
      day(0, '08:12:00'),
      {
        size_bytes: 2412880,
        attachments: [
          skipped(
            'drawings-endplate-rev-C.zip',
            'application/zip',
            2380112,
            'archives are not processed',
          ),
          kept('endplate-photo.png', 'png', 'image/png', 30120),
        ],
        text: 'Hi,\n\nthe drawings for revision C are in the archive. A photo of the first sample is attached as well.\n\nBest regards\nJonas Weber',
      },
    ),
    inbound(
      7002,
      'rechnung@vectordrive.example',
      'Invoice VD-RE-24877',
      day(0, '07:55:00'),
      {
        attachments: [
          kept('VD-RE-24877.xml', 'e_invoice', 'application/xml', 9184),
        ],
        text: 'Hello,\n\nplease find attached our invoice VD-RE-24877.\n\nKind regards\nVectorDrive Components GmbH',
      },
    ),
    inbound(
      7001,
      'einkauf@vectordrive.example',
      'Order confirmation AB-2291',
      day(0, '07:42:00'),
      {
        size_bytes: 4120,
        text: 'Hello,\n\nwe confirm your order. Delivery as requested.\n\nKind regards',
      },
    ),
    inbound(
      7005,
      'scans@print-shop.example',
      'Scanned catalogue (all pages)',
      day(-1, '16:03:00'),
      {
        state: 'skipped',
        size_bytes: 41943040,
        reason: 'the mail is larger than the 25 MB limit',
      },
    ),
    inbound(
      7007,
      'rechnung@vectordrive.example',
      'Invoice VD-RE-24811 (copy)',
      day(-1, '10:20:00'),
      {
        attachments: [
          kept('VD-RE-24811-copy.xml', 'e_invoice', 'application/xml', 9188),
        ],
        text: 'Hello,\n\nas requested, a copy of invoice VD-RE-24811.\n\nKind regards',
      },
    ),
    inbound(
      7006,
      'buchhaltung@kessler-industrie.example',
      'Rechnung KI-2026-0417',
      day(-8, '09:02:00'),
      {
        attachments: [
          kept('KI-2026-0417.xml', 'e_invoice', 'application/xml', 7730),
          skipped(
            'AGB-2026.docx',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            48211,
            'Word documents are not processed',
          ),
        ],
        text: 'Guten Tag,\n\nanbei unsere Rechnung KI-2026-0417.\n\nMit freundlichen Grüßen\nKessler Industriebedarf GmbH',
      },
    ),
    // The customer's order for SO-00000009 (ui#515), tied to the
    // order by its number: part of the conversation at the order.
    inbound(
      7008,
      'mara.lind@atlas.example',
      'Bestellung 2 Antriebsmotoren',
      day(-4, '09:15:00'),
      {
        to: ['sales@novamotion.example'],
        attachments: [
          kept('Bestellung-ATL-4471.pdf', 'pdf', 'application/pdf', 48211),
        ],
        references: [
          {
            kind: 'sales-order',
            id: '00000000-0000-4000-8000-000000027601',
            number: 'SO-00000009',
            source: 'person',
            confidence: 'high',
          },
        ],
        text: 'Guten Tag,\n\nwir bestellen 2 Antriebsmotoren 24 V (NM-MOTOR-24) zur Lieferung bis 17.12.\n\nMit freundlichen Grüßen\nMara Lind\nAtlas Handling Technologies GmbH',
      },
    ),
  ];
  const mailbox = {
    configured: true,
    imap: {
      host: 'imap.novamotion.example',
      port: 993,
      tls: 'tls',
      user: 'purchasing@novamotion.example',
      folder: 'INBOX',
    },
    smtp: {
      host: 'smtp.novamotion.example',
      port: 587,
      tls: 'starttls',
      user: 'purchasing@novamotion.example',
      from: 'purchasing@novamotion.example',
    },
    last_poll_at: `${today}T08:00:00Z`,
    last_success_at: `${today}T08:00:00Z`,
    last_error: null,
  };
  // Set in Administration; a password "wrong" fails that side's login.
  let settings = {
    source: 'panel',
    editable: true,
    imap: { ...mailbox.imap, password_set: true },
    smtp: { ...mailbox.smtp, password_set: true },
    updated_at: `${today}T07:30:00Z`,
  };
  const refused = (side, value) =>
    value.password === 'wrong'
      ? { ok: false, error: 'The server rejected the user name or password' }
      : { ok: true, error: null };
  const saveSettings = (body) => {
    const imap = body?.imap;
    const smtp = body?.smtp;
    if (
      !imap?.host ||
      !smtp?.host ||
      !imap.user ||
      !smtp.user ||
      !/^[^@\s]+@[^@\s]+$/.test(smtp.from ?? '')
    )
      return {
        status: 422,
        json: {
          type: 'about:blank',
          title: 'Unprocessable Entity',
          status: 422,
          detail:
            'Enter the sender as an email address such as office@example.com',
        },
      };
    if (
      (!imap.password && !settings.imap?.password_set) ||
      (!smtp.password && !settings.smtp?.password_set)
    )
      return {
        status: 422,
        json: {
          type: 'about:blank',
          title: 'Unprocessable Entity',
          status: 422,
          detail: `Enter the ${imap.password || settings.imap?.password_set ? 'SMTP' : 'IMAP'} password`,
        },
      };
    const checks = { imap: refused('imap', imap), smtp: refused('smtp', smtp) };
    if (!checks.imap.ok || !checks.smtp.ok)
      return {
        status: 422,
        json: {
          type: 'about:blank',
          title: 'Unprocessable Entity',
          status: 422,
          detail: 'The settings were not saved.',
          ...checks,
        },
      };
    const { password: _imapPassword, ...imapView } = imap;
    const { password: _smtpPassword, ...smtpView } = smtp;
    settings = {
      source: 'panel',
      editable: true,
      imap: { ...imapView, folder: imap.folder || 'INBOX', password_set: true },
      smtp: { ...smtpView, password_set: true },
      updated_at: new Date().toISOString(),
    };
    mailbox.configured = true;
    mailbox.imap = { ...imapView, folder: settings.imap.folder };
    mailbox.smtp = smtpView;
    mailbox.last_error = null;
    return { status: 200, json: settings };
  };
  // Mailboxes with purposes, conversations and mail as work (core#820).
  const mailWork = createMailWork(mail, today);
  return (method, path, query, body) => {
    const handled = mailWork(method, path, query, body);
    if (handled) return handled;
    if (path === '/v1/documents/mailbox/settings') {
      if (method === 'GET') return { status: 200, json: settings };
      if (method === 'PUT') return saveSettings(body);
      if (method === 'DELETE') {
        settings = {
          source: 'none',
          editable: true,
          imap: null,
          smtp: null,
          updated_at: null,
        };
        Object.assign(mailbox, { configured: false, imap: null, smtp: null });
        return { status: 204 };
      }
    }
    if (path === '/v1/documents/mailbox') return { status: 200, json: mailbox };
    const unit = unitTimelinePath.exec(path)?.[1];
    if (unit) {
      const record = { kind: 'delivered-unit', id: unit };
      return {
        status: 200,
        json: {
          record,
          entries: mail
            .filter((entry) =>
              (entry.references ?? []).some(
                (item) => item.kind === record.kind && item.id === unit,
              ),
            )
            .map((entry) => ({
              id: `mail:${entry.id}:received`,
              at: entry.created_at,
              record: { kind: 'mail', id: entry.id },
              source: 'mail',
              title: {
                key: 'mail.received',
                params: {
                  from: entry.from,
                  to: entry.to.join(', '),
                  subject: entry.subject,
                },
                text: `Mail from ${entry.from}: ${entry.subject}`,
              },
              refs: [record],
              attachments: (entry.attachments ?? []).map((file) => ({
                name: file.file_name,
                media_type: file.media_type,
              })),
              severity: 'info',
            })),
          links: [],
          incomplete: [],
        },
      };
    }
    if (path === '/v1/documents/mailbox/test')
      return {
        status: 200,
        json: {
          imap: { ok: true, error: null },
          smtp: {
            ok: false,
            error: 'The SMTP server refused the user name or password.',
          },
        },
      };
    if (method === 'GET' && path === '/v1/documents/mail') {
      const address = query.get('address')?.toLowerCase();
      const about = query.get('about');
      // Up to five records read as one conversation (documents-v1 1.13).
      const reference = query.get('reference');
      const records = reference?.split(',') ?? [];
      const belongs = (entry) =>
        (entry.about &&
          records.includes(`${entry.about.kind}:${entry.about.id}`)) ||
        (entry.references ?? []).some(({ kind, id }) =>
          records.includes(`${kind}:${id}`),
        );
      const direction = query.get('direction');
      const before = query.get('before');
      return {
        status: 200,
        json: {
          items: mail
            .filter(
              (entry) =>
                (!direction || entry.direction === direction) &&
                (!before || entry.created_at < before) &&
                (!address ||
                  entry.from === address ||
                  entry.to.includes(address)) &&
                (!about ||
                  (entry.about &&
                    `${entry.about.kind}:${entry.about.id}` === about)) &&
                (!reference || belongs(entry)),
            )
            .map(({ text: _text, ...entry }) => entry),
        },
      };
    }
    const one =
      /^\/v1\/documents\/mail\/([^/]+)(?:\/attachments\/(\d+))?$/.exec(path);
    if (method === 'GET' && one) {
      const found = mail.find((entry) => entry.id === one[1]);
      if (!found) return { status: 404, json: { error: 'not_found' } };
      if (one[2] === undefined) return { status: 200, json: found };
      const attachment = found.attachments[Number(one[2])];
      if (attachment?.status !== 'accepted' || found.direction !== 'inbound')
        return { status: 404, json: { error: 'not_found' } };
      return {
        status: 200,
        file: {
          name: attachment.file_name,
          type: attachment.media_type,
          body:
            attachment.kind === 'e_invoice'
              ? `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Synthetic e-invoice ${attachment.file_name} -->\n`
              : `Synthetic attachment ${attachment.file_name}\n`,
        },
      };
    }
    if (method === 'POST' && path === '/v1/documents/mail/outbound') {
      const repeated = mail.find(
        (entry) => entry.command_id === body?.command_id,
      );
      if (repeated) return { status: 200, json: repeated };
      if (
        !Array.isArray(body?.to) ||
        !body.to.length ||
        !body.subject ||
        !body.text
      )
        return { status: 422, json: { error: 'invalid_mail' } };
      // documents-v1 1.10: the XML only of an invoice, a delivery note only
      // of an order's shipment.
      const misprinted = (body.attachments ?? []).some(
        (item) =>
          !item.document_id &&
          ((item.print === 'xml' && item.kind !== 'sales-invoice') ||
            (item.print === 'delivery-note') !==
              (item.kind === 'sales-order' && !!item.shipment_id) ||
            (!!item.shipment_id && item.print !== 'delivery-note') ||
            ['credit', 'credit-xml'].includes(item.print) !==
              (item.kind === 'sales-invoice' && !!item.credit_id)),
      );
      if (misprinted) return { status: 400, json: { error: 'invalid_print' } };
      const sent = {
        id: `00000000-0000-4000-8000-${String(7100 + mail.length).padStart(12, '0')}`,
        direction: 'outbound',
        state: 'sent',
        message_id: `<${body.command_id}@novamotion.example>`,
        from: mailbox.smtp.from,
        to: body.to.map((entry) => entry.toLowerCase()),
        subject: body.subject,
        // Stored versions keep their file name; printed files are named by
        // the owner, here by the subject's number (an invoice, its XML or a
        // delivery note).
        attachments: (body.attachments ?? []).map((item) => {
          const stored = item.document_id
            ? documentVersion(item.document_id, item.version)
            : null;
          const xml = /(?:^|-)xml$/.test(item.print ?? '');
          return {
            file_name:
              stored?.file_name ??
              `${/[A-Z]{2,3}-\d{8}/.exec(body.subject)?.[0] ?? 'document'}.${xml ? 'xml' : 'pdf'}`,
            media_type: xml ? 'application/xml' : 'application/pdf',
            size_bytes: stored?.size_bytes ?? 24576,
            document_id: item.document_id ?? null,
            version: item.version ?? null,
          };
        }),
        about: body.about ?? null,
        ...(body.purpose ? { purpose: body.purpose } : {}),
        references: [
          ...(body.about ? [body.about] : []),
          ...(body.references ?? []),
        ].map((item) => ({ ...item, source: 'sent', confidence: 'high' })),
        command_id: body.command_id,
        size_bytes: 2048,
        attempts: 1,
        error: null,
        created_at: new Date().toISOString(),
        sent_at: new Date().toISOString(),
      };
      mail.unshift(sent);
      return { status: 201, json: sent };
    }
    return { status: 404, json: { error: 'simulation_record_missing' } };
  };
}
