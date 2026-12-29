import type { ExportSource } from './table-export';
import { decodeArticle, isArticleId, type Article } from './article-api';
import type {
  ClassificationFilter,
  ClassificationReference,
} from './article-classification-api';
import {
  lifecycles,
  type Lifecycle,
  standardKinds,
  type StandardKind,
} from './article-pim';
import { decodeArticleKind, type ArticleKind } from './article-commercial-api';
import { readBoundedJson } from './bounded-json';
import { tagQuery } from './tag-values';

export type PimFilters = { lifecycle?: Lifecycle; preferred?: boolean };
export type CatalogFilter = PimFilters & {
  query: string;
  /** Only the assemblies Manufacturing names, or everything but them. */
  assemblies?: AssemblyFilter;
};
export interface AssemblyFilter {
  only: boolean;
  skus: readonly string[];
}
type CatalogClassification = {
  reference: ClassificationReference;
  filters: readonly ClassificationFilter[];
};
export type CatalogArticle = Article & {
  /** What it is; missing while its commercial facts are not set. */
  kind?: ArticleKind;
  /** The primary image, when the catalog read names one. */
  picture?: { id: string; alt: string };
  management?: {
    lifecycle: Lifecycle;
    preferred: boolean;
    standardKind?: StandardKind;
    images?: number;
  };
};

export type ArticleSort = 'relevance' | 'sku' | 'name';
export type ArticlePosition = Pick<Article, 'sku' | 'name'>;

export type CatalogPage = {
  items: CatalogArticle[];
  next: ArticlePosition | null;
  truncated: boolean;
};

type CatalogResult =
  { page: CatalogPage } | { error: 'invalid' | 'denied' | 'unavailable' };

/** What the catalog is asked for, the same for its pages and its export. */
function catalogQuery(
  { query, lifecycle, preferred, assemblies }: CatalogFilter,
  classification?: CatalogClassification,
) {
  const criteria = classification?.filters.map(
    ({ attributeId, ...criterion }) => ({
      attribute_id: attributeId,
      ...criterion,
    }),
  );
  // "#Ersatzteil" asks for the articles with that tag.
  const tag = tagQuery(query);
  return {
    headers: criteria?.some(({ type }) => type === 'boolean')
      ? { 'X-Nabs-Classification-Types': 'boolean' }
      : ({} as Record<string, string>),
    body: {
      query: (!tag && query) || undefined,
      filters: {
        lifecycle: lifecycle ? [lifecycle] : undefined,
        preferred,
        tag: tag ?? undefined,
        [assemblies?.only ? 'skus' : 'without_skus']: assemblies?.skus,
      },
      classification: classification && {
        class_id: classification.reference.id,
        class_revision: classification.reference.revision,
        criteria,
      },
    },
  };
}

/** The export of what this filter finds. */
export function catalogExport(
  filter: CatalogFilter,
  sort: ArticleSort,
  classification?: CatalogClassification,
): ExportSource {
  const { body, headers } = catalogQuery(filter, classification);
  return { path: '/v1/articles:catalog', headers, body: { ...body, sort } };
}

export async function readArticleCatalog(
  filter: CatalogFilter,
  after: ArticlePosition | null,
  sort: ArticleSort,
  headers: Record<string, string>,
  signal: AbortSignal,
  pageSize = 20,
  classification?: CatalogClassification,
): Promise<CatalogResult> {
  const asked = catalogQuery(filter, classification);
  try {
    const response = await fetch('/v1/articles:catalog', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        ...asked.headers,
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      cache: 'no-store',
      redirect: 'error',
      body: JSON.stringify({ ...asked.body, after, sort, limit: pageSize }),
    });
    switch (response.status) {
      case 401:
      case 403:
        return { error: 'denied' };
      case 400:
      case 422:
        return { error: 'invalid' };
      case 200:
        break;
      default:
        return { error: 'unavailable' };
    }
    const value = await readBoundedJson(response);
    const page = decodeArticleSearchPage(
      value,
      pageSize,
      after,
      (raw): CatalogArticle | null => {
        const article = scopedArticle(raw, headers);
        if (
          !article ||
          !raw ||
          typeof raw !== 'object' ||
          !('management' in raw) ||
          !raw.management ||
          typeof raw.management !== 'object'
        )
          return null;
        const { management } = raw;
        const lifecycle = lifecycles.find(
          (value) =>
            'lifecycle' in management && management.lifecycle === value,
        );
        if (
          !lifecycle ||
          !('preferred' in management) ||
          typeof management.preferred !== 'boolean' ||
          (filter.lifecycle && filter.lifecycle !== lifecycle) ||
          (filter.preferred !== undefined &&
            filter.preferred !== management.preferred)
        )
          return null;
        const standardKind = standardKinds.find(
          (value) =>
            'standard_kind' in management && management.standard_kind === value,
        );
        const images =
          'image_count' in management &&
          typeof management.image_count === 'number' &&
          Number.isSafeInteger(management.image_count) &&
          management.image_count >= 0
            ? management.image_count
            : undefined;
        const primary =
          'primary_image' in raw ? (raw.primary_image as unknown) : null;
        const picture =
          primary &&
          typeof primary === 'object' &&
          'id' in primary &&
          typeof primary.id === 'string' &&
          isArticleId(primary.id) &&
          'alt_text' in primary &&
          typeof primary.alt_text === 'string'
            ? { id: primary.id, alt: primary.alt_text }
            : undefined;
        const kind = decodeArticleKind('kind' in raw ? raw.kind : null);
        return {
          ...article,
          ...(kind ? { kind } : {}),
          ...(picture ? { picture } : {}),
          management: {
            lifecycle,
            preferred: management.preferred,
            standardKind,
            images,
          },
        };
      },
      true,
    );
    return page ? { page } : { error: 'unavailable' };
  } catch {
    return { error: 'unavailable' };
  }
}

function scopedArticle(
  value: unknown,
  headers: Record<string, string>,
): Article | null {
  const article = decodeArticle(value);
  if (!article || !value || typeof value !== 'object') return null;
  if (
    ('tenant_id' in value && value.tenant_id !== headers['X-Nabs-Tenant']) ||
    ('organization_id' in value &&
      value.organization_id !== headers['X-Nabs-Organization'])
  )
    return null;
  return article;
}

export function decodeArticleSearchPage<T extends Article>(
  value: unknown,
  limit: number,
  after: ArticlePosition | null,
  decode: (candidate: unknown) => T | null,
  allowTruncated: boolean,
): { items: T[]; next: ArticlePosition | null; truncated: boolean } | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !('items' in value) ||
    !Array.isArray(value.items) ||
    value.items.length > limit ||
    !('truncated' in value) ||
    typeof value.truncated !== 'boolean' ||
    (value.truncated && !allowTruncated) ||
    !('next_after' in value)
  )
    return null;
  const items: T[] = [];
  for (const raw of value.items) {
    const article = decode(raw);
    if (
      !article ||
      items.some(
        ({ id, sku }) =>
          id.toLowerCase() === article.id.toLowerCase() || sku === article.sku,
      )
    )
      return null;
    items.push(article);
  }
  const { next_after: position, truncated } = value;
  if (position === null) return { items, next: null, truncated };
  const last = items.at(-1);
  if (
    !position ||
    typeof position !== 'object' ||
    !('sku' in position) ||
    !('name' in position) ||
    !last ||
    items.length !== limit ||
    position.sku !== last.sku ||
    position.name !== last.name ||
    (after?.sku === last.sku && after.name === last.name)
  )
    return null;
  return { items, next: { sku: last.sku, name: last.name }, truncated };
}
