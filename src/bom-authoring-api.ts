import {
  articleSearchEvidence,
  decodeArticleMatches,
} from './article-search-api';
import type { Article } from './article-api';
import {
  bomDetailPath,
  bomItems,
  bomRequest,
  bomsPath,
  decodeBomDetail,
  integer,
  object,
  structureIssue,
  type BomDetailRecord,
  type BomOwner,
  type BomResult,
  type StructureIssue,
} from './bom-explorer-api';
import { draftRevision, validRevision } from './bom-pin';
import type { PartQuantity } from './part-quantity';

export function readBomArticle(owner: BomOwner, sku: string) {
  const filter = { kind: 'sku', value: sku } as const;
  return bomRequest<Article>(
    owner,
    articleSearchEvidence(filter),
    (body) => {
      const row = object(body);
      return row?.['tenant_id'] === owner.headers['X-Nabs-Tenant'] &&
        row?.['organization_id'] === owner.headers['X-Nabs-Organization']
        ? (decodeArticleMatches(body, filter)?.matches[0] ?? null)
        : null;
    },
    undefined,
    'articleSearchEmpty',
  );
}

export function createDraft(owner: BomOwner, sku: string, basedOn?: string) {
  const pin = { sku, revision: draftRevision };
  return bomRequest(
    owner,
    bomsPath,
    (value) => {
      const detail = decodeBomDetail(value, pin);
      return detail?.status === 'draft' ? detail : null;
    },
    { method: 'POST', body: { sku, based_on: basedOn } },
  );
}

type VersionedChange =
  | { kind: 'set'; sku: string; quantity: PartQuantity; revision?: string }
  | { kind: 'remove'; sku: string }
  | {
      kind: 'properties';
      valid_from: string | null;
      valid_to: string | null;
      note: string | null;
    }
  | { kind: 'discard' }
  | { kind: 'release'; replaces_previous?: boolean };

export function changeDraft(
  owner: BomOwner,
  draft: BomDetailRecord,
  change: VersionedChange,
): Promise<BomResult<BomDetailRecord | 'discarded'>> {
  const path = bomDetailPath(draft);
  const expected_version = draft.version;
  const version = { expected_version };
  const decode = (value: unknown) => {
    const revision = object(value)?.['revision'];
    // A release gives the draft its version.
    const updated = decodeBomDetail(
      value,
      change.kind === 'release' && validRevision(revision)
        ? { sku: draft.sku, revision }
        : draft,
    );
    return updated &&
      updated.version > draft.version &&
      updated.status === (change.kind === 'release' ? 'released' : 'draft')
      ? updated
      : null;
  };
  switch (change.kind) {
    case 'discard':
      return bomRequest(
        owner,
        `${path}?${new URLSearchParams(versionQuery(draft))}`,
        (value) => (value === undefined ? 'discarded' : null),
        { method: 'DELETE' },
        'bomReadMissing',
      );
    case 'remove':
      return bomRequest(
        owner,
        `${path}/lines/${encodeURIComponent(change.sku)}?${new URLSearchParams(versionQuery(draft))}`,
        decode,
        { method: 'DELETE' },
        'bomReadMissing',
      );
    case 'set':
      return bomRequest(
        owner,
        `${path}/lines/${encodeURIComponent(change.sku)}`,
        decode,
        {
          method: 'PUT',
          body: {
            ...version,
            quantity: change.quantity,
            revision: change.revision,
          },
        },
        'bomReadMissing',
      );
    case 'properties':
      return bomRequest(
        owner,
        path,
        decode,
        {
          method: 'PATCH',
          body: {
            ...version,
            valid_from: change.valid_from,
            valid_to: change.valid_to,
            note: change.note,
          },
        },
        'bomReadMissing',
      );
    case 'release':
      return bomRequest(
        owner,
        `${path}/release`,
        decode,
        {
          method: 'POST',
          body: { ...version, replaces_previous: change.replaces_previous },
        },
        'bomReadMissing',
      );
  }
}

function versionQuery(draft: BomDetailRecord) {
  return { expected_version: String(draft.version) };
}

export interface DraftReport {
  valid: boolean;
  version: number;
  issues: StructureIssue[];
}

export function validateDraft(owner: BomOwner, draft: BomDetailRecord) {
  return bomRequest<DraftReport>(
    owner,
    `${bomDetailPath(draft)}/validate`,
    (value) => {
      const row = object(value);
      if (
        !row ||
        typeof row['valid'] !== 'boolean' ||
        !integer(row['version'], 1)
      )
        return null;
      const issues = bomItems(row['issues'], 1024, structureIssue);
      return issues &&
        row['valid'] === issues.every((issue) => issue.severity !== 'error')
        ? { valid: row['valid'], version: row['version'], issues }
        : null;
    },
    { method: 'POST', body: { expected_version: draft.version } },
    'bomReadMissing',
  );
}
