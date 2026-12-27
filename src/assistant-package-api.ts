import {
  ownerRead,
  ownerRequest,
  ownerWrite,
  writeOutcome,
  type OwnerCall,
  type OwnerWrite,
} from './owner-client';

/** A command whose owner answers 204 without a body. */
async function ownerDone(
  path: string,
  body: unknown,
  call: OwnerCall,
): Promise<OwnerWrite<true>> {
  try {
    const response = await ownerRequest(path, call, body);
    if (response.status === 204) return { kind: 'ok', value: true };
    return await writeOutcome<true>(response, () => null);
  } catch {
    return { kind: 'unknown' };
  }
}

// Master Data's likely duplicates and Documents' assistant mailbox (core#881).
export const duplicatesRoute = '/master-data/duplicates';
export const assistantMailRoute = '/administration/assistant-mail';
export const storageRoute = '/administration/documents-storage';
export const assistantRequestRoute = '/assistant/requests';
export const assistantMailGrant = 'documents.mail.configure';
export const storageGrant = 'documents.search.admin';
export const duplicateGrants = {
  articles: 'master-data.article.read',
  partners: 'master-data.partner.read',
  dismissArticles: 'master-data.article.register',
  dismissPartners: 'master-data.partner.register',
  mergeArticles: 'master-data.article.merge',
  mergePartners: 'master-data.partner.merge',
} as const;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, limit = 400): string | null {
  return typeof value === 'string' && value.length <= limit ? value : null;
}

function count(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function list<T>(
  value: unknown,
  decode: (item: unknown) => T | null,
): T[] | null {
  if (!Array.isArray(value)) return null;
  const items: T[] = [];
  for (const entry of value) {
    const item = decode(entry);
    if (item === null) return null;
    items.push(item);
  }
  return items;
}

// --- duplicates ------------------------------------------------------------

export type DuplicateKind = 'articles' | 'partners';
export type DuplicateRecord = {
  id: string;
  code: string;
  name: string;
  facts: { key: string; value: string }[];
};
export type DuplicateCandidate = {
  id: string;
  reasons: string[];
  records: [DuplicateRecord, DuplicateRecord];
};
export type Duplicates = {
  items: DuplicateCandidate[];
  checked: number;
  complete: boolean;
};

function duplicateRecord(value: unknown): DuplicateRecord | null {
  if (!object(value)) return null;
  const id = text(value['id']);
  const code = text(value['code']);
  const name = text(value['name']);
  // Facts are optional; a record without them has none to show.
  const facts = list(value['facts'] ?? [], (fact) => {
    if (!object(fact)) return null;
    const key = text(fact['key'], 64);
    const shown = text(fact['value']);
    return key && shown !== null ? { key, value: shown } : null;
  });
  return id && uuid.test(id) && code && name && facts
    ? { id, code, name, facts }
    : null;
}

function decodeDuplicates(value: unknown): Duplicates | null {
  if (!object(value) || !count(value['checked'])) return null;
  if (typeof value['complete'] !== 'boolean') return null;
  const items = list(value['items'], (item): DuplicateCandidate | null => {
    if (!object(item)) return null;
    const id = text(item['id'], 64);
    const reasons = list(item['reasons'], (reason) => text(reason, 64));
    const [left, right, ...more] = list(item['records'], duplicateRecord) ?? [];
    return id && reasons && left && right && !more.length
      ? { id, reasons, records: [left, right] }
      : null;
  });
  return items
    ? { items, checked: value['checked'], complete: value['complete'] }
    : null;
}

export const articleGaps = ['class', 'sales_price', 'supplier'] as const;
/** Active articles that miss something their kind needs. */
export interface ArticleGap {
  missing: (typeof articleGaps)[number];
  count: number;
  /** The first ones by SKU. */
  articles: { id: string; sku: string; name: string }[];
}

export function readArticleGaps(call: OwnerCall) {
  return ownerRead('/v1/articles:gaps', call, (value) =>
    object(value)
      ? list(value['items'], (item): ArticleGap | null => {
          if (!object(item) || !count(item['count'])) return null;
          const missing = articleGaps.find((gap) => gap === item['missing']);
          const articles = list(item['articles'], (article) => {
            if (!object(article)) return null;
            const id = text(article['id'], 64);
            const sku = text(article['sku'], 64);
            const name = text(article['name']);
            return id && uuid.test(id) && sku && name
              ? { id, sku, name }
              : null;
          });
          return missing && articles
            ? { missing, count: item['count'], articles }
            : null;
        })
      : null,
  );
}

export function readDuplicates(kind: DuplicateKind, call: OwnerCall) {
  return ownerRead(`/v1/${kind}:duplicates`, call, decodeDuplicates);
}

/** Remembers for the company that two records are not the same. */
export function dismissDuplicate(
  kind: DuplicateKind,
  candidate: DuplicateCandidate,
  call: OwnerCall,
) {
  return ownerDone(
    `/v1/${kind}:dismiss-duplicate`,
    {
      left_id: candidate.records[0].id,
      right_id: candidate.records[1].id,
    },
    call,
  );
}

export type DuplicateMerged = {
  kept: { id: string; code: string; name: string };
  merged: { id: string; code: string; name: string };
  moved_tags: number;
  moved_images: number;
  replayed: boolean;
};

function mergedSide(value: unknown) {
  if (!object(value)) return null;
  const id = text(value['id']);
  const code = text(value['code']);
  const name = text(value['name']);
  return id && uuid.test(id) && code && name ? { id, code, name } : null;
}

function decodeMerged(value: unknown): DuplicateMerged | null {
  if (!object(value)) return null;
  const kept = mergedSide(value['kept']);
  const merged = mergedSide(value['merged']);
  const tags = value['moved_tags'];
  const images = value['moved_images'];
  return kept &&
    merged &&
    count(tags) &&
    count(images) &&
    typeof value['replayed'] === 'boolean'
    ? {
        kept,
        merged,
        moved_tags: tags,
        moved_images: images,
        replayed: value['replayed'],
      }
    : null;
}

/** Merges the duplicate into the kept record. Master Data keeps the duplicate
 * for history: an article becomes obsolete with the kept one as its
 * successor, a partner is marked as merged. */
export function mergeDuplicate(
  kind: DuplicateKind,
  duplicate: DuplicateRecord,
  kept: DuplicateRecord,
  call: OwnerCall,
) {
  return ownerWrite(
    `/v1/${kind}:merge`,
    { duplicate_id: duplicate.id, kept_id: kept.id },
    call,
    decodeMerged,
  );
}

// --- assistant mailbox -----------------------------------------------------

export type AssistantSender = {
  address: string;
  user_id: string;
  name?: string;
};
export type RequestState = 'accepted' | 'ignored' | 'rejected';
export type AssistantRequest = {
  id: string;
  receivedAt: string;
  from: string;
  subject: string;
  state: RequestState;
  reason: string | null;
  userId: string | null;
  userName: string | null;
  reply: 'sent' | 'failed' | null;
  attachments: string[];
  doneAt: string | null;
};
export type AssistantRequestDetail = AssistantRequest & {
  text: string;
  attachmentTexts: { fileName: string; text: string | null }[];
};

function decodeSenders(value: unknown): AssistantSender[] | null {
  if (!object(value)) return null;
  return list(value['items'], (item) => {
    if (!object(item)) return null;
    const address = text(item['address'], 254);
    const user = text(item['user_id'], 64);
    const name =
      item['name'] === undefined ? undefined : text(item['name'], 120);
    return address && user && uuid.test(user) && name !== null
      ? { address, user_id: user, ...(name ? { name } : {}) }
      : null;
  });
}

function decodeRequest(value: unknown): AssistantRequest | null {
  if (!object(value)) return null;
  const { id, received_at, from, subject, state, reply, done_at } = value;
  const attachments = list(value['attachments'], (name) => text(name, 255));
  const optional = (field: unknown) =>
    field === null ? null : (text(field) ?? undefined);
  const reason = optional(value['reason']);
  const userId = optional(value['user_id']);
  const userName = optional(value['user_name']);
  const doneAt = optional(done_at);
  if (
    typeof id !== 'string' ||
    !uuid.test(id) ||
    typeof received_at !== 'string' ||
    typeof from !== 'string' ||
    typeof subject !== 'string' ||
    (state !== 'accepted' && state !== 'ignored' && state !== 'rejected') ||
    (reply !== null && reply !== 'sent' && reply !== 'failed') ||
    !attachments ||
    reason === undefined ||
    userId === undefined ||
    userName === undefined ||
    doneAt === undefined
  )
    return null;
  return {
    id,
    receivedAt: received_at,
    from,
    subject,
    state,
    reason,
    userId,
    userName,
    reply,
    attachments,
    doneAt,
  };
}

function decodeRequestDetail(value: unknown): AssistantRequestDetail | null {
  const request = decodeRequest(value);
  if (!request || !object(value) || typeof value['text'] !== 'string')
    return null;
  const attachmentTexts = list(value['attachments_text'], (item) => {
    if (!object(item)) return null;
    const fileName = text(item['file_name'], 255);
    const content = item['text'] === null ? null : text(item['text'], 70000);
    return fileName && content !== undefined
      ? { fileName, text: content }
      : null;
  });
  return attachmentTexts
    ? { ...request, text: value['text'], attachmentTexts }
    : null;
}

const assistantRoot = '/v1/documents/assistant';

export function readAssistantSenders(call: OwnerCall) {
  return ownerRead(`${assistantRoot}/senders`, call, decodeSenders);
}

export function saveAssistantSenders(
  items: AssistantSender[],
  call: OwnerCall,
) {
  return ownerWrite(
    `${assistantRoot}/senders`,
    { items },
    { ...call, method: 'PUT' },
    decodeSenders,
  );
}

export function listAssistantRequests(call: OwnerCall, open = false) {
  return ownerRead(
    `${assistantRoot}/requests?limit=50${open ? '&open=true' : ''}`,
    call,
    (value) => (object(value) ? list(value['items'], decodeRequest) : null),
  );
}

export function readAssistantRequest(id: string, call: OwnerCall) {
  return ownerRead(
    `${assistantRoot}/requests/${encodeURIComponent(id)}`,
    call,
    decodeRequestDetail,
  );
}

export function deleteAssistantRequest(id: string, call: OwnerCall) {
  return ownerDone(
    `${assistantRoot}/requests/${encodeURIComponent(id)}`,
    undefined,
    { ...call, method: 'DELETE' },
  );
}

export function finishAssistantRequest(id: string, call: OwnerCall) {
  return ownerDone(
    `${assistantRoot}/requests/${encodeURIComponent(id)}/done`,
    {},
    call,
  );
}

// --- documents & storage ---------------------------------------------------

export type StorageStatus = {
  documents: { category: string | null; count: number }[];
  indexing: {
    pending: number;
    failed: number;
    errors: { documentId: string; version: number; at: string }[];
  };
  storage: { reachable: boolean; objects: number; bytes: number };
};

function decodeStorage(value: unknown): StorageStatus | null {
  if (!object(value)) return null;
  const { indexing, storage } = value;
  const documents = list(value['documents'], (item) =>
    object(item) &&
    count(item['count']) &&
    (item['category'] === null || text(item['category'], 64))
      ? { category: item['category'] as string | null, count: item['count'] }
      : null,
  );
  if (
    !documents ||
    !object(indexing) ||
    !count(indexing['pending']) ||
    !count(indexing['failed']) ||
    !object(storage) ||
    typeof storage['reachable'] !== 'boolean' ||
    !count(storage['objects']) ||
    !count(storage['bytes'])
  )
    return null;
  const errors = list(indexing['errors'], (item) => {
    if (!object(item)) return null;
    const documentId = text(item['document_id'], 64);
    const at = text(item['at'], 64);
    return documentId && at && count(item['version'])
      ? { documentId, version: item['version'], at }
      : null;
  });
  return errors
    ? {
        documents,
        indexing: {
          pending: indexing['pending'],
          failed: indexing['failed'],
          errors,
        },
        storage: {
          reachable: storage['reachable'],
          objects: storage['objects'],
          bytes: storage['bytes'],
        },
      }
    : null;
}

export function readStorageStatus(call: OwnerCall) {
  return ownerRead('/v1/documents/admin/search-status', call, decodeStorage);
}
