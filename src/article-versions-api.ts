import { isArticleId, validSku } from './article-api';
import {
  ownerRead,
  ownerWrite,
  type OwnerRead,
  type OwnerWrite,
} from './owner-client';
import { amountIn, isUnit, partQuantity } from './part-quantity';

// Article versions (core#753, Master Data 0.13): every article starts at a
// released v1.0; a draft is released with one question, and the highest
// released version is the current one. Files are stored Documents versions,
// such as the drawing.
export const versionWrite = 'master-data.article-lifecycle.write';
export const purchaseLinesRead = 'procurement.purchase-order.read';

type Headers = Record<string, string>;
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const optionalText = (value: unknown, max: number) =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && value.length <= max);
const count = (value: unknown, min: number) =>
  Number.isSafeInteger(value) && (value as number) >= min;
const label = (value: unknown): value is string =>
  typeof value === 'string' && /^v\d{1,6}\.\d{1,6}$/.test(value);

export interface VersionFile {
  documentId: string;
  documentVersion: number;
}
export interface ArticleVersion {
  id: string;
  /** `v1.1`; null while draft. */
  label: string | null;
  /** A retired release stays in the list: stock and machines may name it. */
  state: 'draft' | 'released' | 'spare_parts_only' | 'discontinued';
  reason: string | null;
  files: VersionFile[];
  revision: number;
  createdAt: string;
  releasedAt: string | null;
  releasedBy: string | null;
  releasedByName: string | null;
}
export interface ArticleVersions {
  currentId: string | null;
  items: ArticleVersion[];
  /** What the article is counted in. */
  unit: string;
}

function decodeFile(value: unknown): VersionFile | null {
  return object(value) &&
    typeof value['document_id'] === 'string' &&
    isArticleId(value['document_id']) &&
    count(value['document_version'], 1)
    ? {
        documentId: value['document_id'],
        documentVersion: value['document_version'] as number,
      }
    : null;
}

export function decodeVersion(
  value: unknown,
  articleId: string,
): ArticleVersion | null {
  if (!object(value)) return null;
  const files = Array.isArray(value['files'])
    ? value['files'].slice(0, 5).map(decodeFile)
    : null;
  const state = value['state'];
  const draft = state === 'draft';
  if (
    typeof value['id'] !== 'string' ||
    !isArticleId(value['id']) ||
    value['article_id'] !== articleId ||
    (state !== 'draft' &&
      state !== 'released' &&
      state !== 'spare_parts_only' &&
      state !== 'discontinued') ||
    !(draft ? value['label'] === null : label(value['label'])) ||
    !optionalText(value['reason'], 500) ||
    !files ||
    files.some((file) => !file) ||
    !count(value['revision'], 1) ||
    typeof value['created_at'] !== 'string' ||
    !optionalText(value['released_at'], 40) ||
    !optionalText(value['released_by'], 36) ||
    !optionalText(value['released_by_name'], 200)
  )
    return null;
  return {
    id: value['id'],
    label: draft ? null : (value['label'] as string),
    state,
    reason: (value['reason'] as string | null | undefined) ?? null,
    files: files as VersionFile[],
    revision: value['revision'] as number,
    createdAt: value['created_at'],
    releasedAt: (value['released_at'] as string | null | undefined) ?? null,
    releasedBy: (value['released_by'] as string | null | undefined) ?? null,
    releasedByName:
      (value['released_by_name'] as string | null | undefined) ?? null,
  };
}

function versionsPath(articleId: string) {
  return `/v1/articles/${encodeURIComponent(articleId)}/versions`;
}

export function readVersions(
  articleId: string,
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerRead<ArticleVersions>> {
  return ownerRead(versionsPath(articleId), { headers, signal }, (body) => {
    if (
      !object(body) ||
      body['article_id'] !== articleId ||
      !Array.isArray(body['items']) ||
      body['items'].length > 200
    )
      return null;
    const items = body['items'].map((item) => decodeVersion(item, articleId));
    const current = body['current_version_id'];
    const stock = body['stock'];
    return items.every(Boolean) &&
      (current === null ||
        items.some((item) => item?.id === current && item?.state !== 'draft'))
      ? {
          currentId: current as string | null,
          items: items as ArticleVersion[],
          unit: object(stock) && isUnit(stock['unit']) ? stock['unit'] : 'EA',
        }
      : null;
  });
}

const fileBody = (files: VersionFile[]) =>
  files.map((file) => ({
    document_id: file.documentId,
    document_version: file.documentVersion,
  }));

export function draftVersion(
  articleId: string,
  draft: { reason: string; files: VersionFile[] },
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<ArticleVersion>> {
  return ownerWrite(
    versionsPath(articleId),
    { reason: draft.reason, files: fileBody(draft.files) },
    { headers, signal },
    (body) => decodeVersion(body, articleId),
  );
}

export function setVersionFiles(
  articleId: string,
  version: ArticleVersion,
  files: VersionFile[],
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<ArticleVersion>> {
  return ownerWrite(
    `${versionsPath(articleId)}/${version.id}/files`,
    { expected_revision: version.revision, files: fileBody(files) },
    { headers, signal },
    (body) => decodeVersion(body, articleId),
  );
}

/** `replacesPrevious`: can the new part replace the old one everywhere? */
export function releaseVersion(
  articleId: string,
  version: ArticleVersion,
  replacesPrevious: boolean,
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerWrite<ArticleVersion>> {
  return ownerWrite(
    `${versionsPath(articleId)}/${version.id}/release`,
    {
      expected_revision: version.revision,
      replaces_previous: replacesPrevious,
    },
    { headers, signal },
    (body) => {
      const released = decodeVersion(body, articleId);
      return released?.state === 'released' ? released : null;
    },
  );
}

/** An open purchase order line that still orders another version. */
export interface OtherVersionLine {
  purchaseOrderId: string;
  number: string | null;
  state: 'draft' | 'issued' | 'partly_received';
  supplier: string;
  quantity: string;
  received: string;
  unit: string;
  label: string | null;
}

function decodeOtherLine(value: unknown): OtherVersionLine | null {
  if (!object(value) || !object(value['supplier'])) return null;
  const state = value['state'];
  const number = value['purchase_order_number'];
  const version = value['article_version'];
  const quantity = partQuantity(value['quantity']);
  const received = amountIn(value['received'], quantity?.unit ?? 'EA');
  const supplier = value['supplier']['name'];
  if (
    typeof value['purchase_order_id'] !== 'string' ||
    !isArticleId(value['purchase_order_id']) ||
    (state !== 'draft' && state !== 'issued' && state !== 'partly_received') ||
    (number !== null &&
      !(typeof number === 'string' && /^PO-\d{8,19}$/.test(number))) ||
    typeof supplier !== 'string' ||
    !supplier ||
    supplier.length > 120 ||
    !quantity ||
    received === null ||
    (version !== null && !(object(version) && label(version['label'])))
  )
    return null;
  return {
    purchaseOrderId: value['purchase_order_id'],
    number,
    state,
    supplier,
    quantity: quantity.value,
    received,
    unit: quantity.unit,
    label: version === null ? null : (version['label'] as string),
  };
}

/** After a release: the open purchase order lines still on another version. */
export function readOtherVersionLines(
  sku: string,
  versionId: string,
  headers: Headers,
  signal: AbortSignal,
): Promise<OwnerRead<{ items: OtherVersionLine[]; truncated: boolean }>> {
  const query = new URLSearchParams({ sku, version_id: versionId });
  return ownerRead(
    `/v1/procurement/order-purchase-orders:other-version-lines?${query}`,
    { headers, signal },
    (body) => {
      if (
        !validSku(sku) ||
        !object(body) ||
        typeof body['truncated'] !== 'boolean' ||
        !Array.isArray(body['items'])
      )
        return null;
      const items = body['items'].map(decodeOtherLine);
      return items.every(Boolean)
        ? { items: items as OtherVersionLine[], truncated: body['truncated'] }
        : null;
    },
  );
}

/** The drawings of the versions purchase order lines order, as Documents
 * attachments; one read per article, each version once. */
export async function versionAttachments(
  lines: { articleId: string; versionId: string }[],
  headers: Headers,
  signal: AbortSignal,
  max: number,
): Promise<{ document_id: string; version: number }[]> {
  const byArticle = new Map<string, Set<string>>();
  for (const line of lines)
    byArticle.set(
      line.articleId,
      (byArticle.get(line.articleId) ?? new Set()).add(line.versionId),
    );
  const attachments: { document_id: string; version: number }[] = [];
  for (const [articleId, wanted] of byArticle) {
    const result = await readVersions(articleId, headers, signal);
    if (result.kind !== 'ok') continue;
    for (const version of result.value.items)
      if (wanted.has(version.id))
        for (const file of version.files)
          if (
            !attachments.some(
              (entry) =>
                entry.document_id === file.documentId &&
                entry.version === file.documentVersion,
            )
          )
            attachments.push({
              document_id: file.documentId,
              version: file.documentVersion,
            });
  }
  return attachments.slice(0, max);
}
