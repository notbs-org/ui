/** A BOM revision is pinned by its article number and revision. */
export interface RevisionPin {
  sku: string;
  revision: string;
}

export const validSku = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z0-9-]{1,32}(?![\s\S])/.test(value);

export const validRevision = (value: unknown): value is string =>
  typeof value === 'string' &&
  value !== '.' &&
  value !== '..' &&
  /^[A-Za-z0-9._-]{1,32}(?![\s\S])/.test(value);

/** The one draft of an article; a release gives it its version. */
export const draftRevision = 'draft';

/** "v1.1", or the word for the draft. */
export const versionName = (
  t: (key: 'bomDraftStatus') => string,
  revision: string,
) => (revision === draftRevision ? t('bomDraftStatus') : revision);
export const pinName = (
  t: (key: 'bomDraftStatus') => string,
  { sku, revision }: RevisionPin,
) => `${sku} ${versionName(t, revision)}`;

/** A number of pieces to build. */
export const buildPieces = /^(?:[1-9]\d{0,5}|1000000)$/;
