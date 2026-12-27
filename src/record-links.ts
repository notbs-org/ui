import { deliveredUnitsRoute } from './delivered-unit-api';
import { serviceCasesRoute } from './service-case-api';
import { isArticleId } from './article-api';
import { bomExplorerRoute } from './bom-explorer-api';
import { buildPieces, validRevision, validSku } from './bom-pin';
import { documentCriteria, documentsRoute } from './documents-api';
import { workspaceModelsRoute } from './workspace-models-api';
import {
  assignmentRevision,
  classificationAttributesRoute,
  classificationReference,
  classificationRoute,
  classificationSuccessorSource,
  createAttributeRoute,
  createClassRoute,
} from './article-classification-api';
import { isManualDraftId, manualDraftRoute } from './manual-purchase-api';
import type { Message } from './messages';
import { partnersRoute, type PartnerRole } from './partner-api';
import {
  purchaseDirectoryRoute,
  purchaseOrderReference,
} from './purchase-directory-api';
import { receiptId } from './purchase-receipt-api';
import {
  isOrderNumber,
  salesOrderKindParam,
  salesOrdersRoute,
} from './sales-api';
import { recurringInvoicesRoute } from './service-invoice-api';
import { salesInvoicesRoute } from './sales-invoice-api';
import { supplierInvoicesRoute } from './supplier-invoice-api';
import { warehousePrefixParam, warehouseRoute } from './warehouse-api';
import { kanbanRoute } from './kanban-api';
import { stockRunsRoute } from './stock-run-api';
import { assemblyOrdersRoute } from './assembly-order-api';
import { measuredMaterialsRoute } from './measured-definition-api';
import {
  extendedSearchRoute,
  parseSearchOptions,
  searchOptionParams,
} from './workspace-search-state';

// Owner records with a page here, by their owner API path. Assistant
// sources cite invoices by this path only (core#847).
const ownerRecordPages: readonly (readonly [string, string])[] = [
  ['/v1/sales/invoices/', salesInvoicesRoute],
  ['/v1/sales/recurring-invoices/', recurringInvoicesRoute],
  ['/v1/procurement/supplier-invoices/', supplierInvoicesRoute],
  ['/v1/manufacturing/assembly-orders/', assemblyOrdersRoute],
  ['/v1/inventory/instances/', deliveredUnitsRoute],
  ['/v1/inventory/service-cases/', serviceCasesRoute],
];

/** The page of an owner record named by its API path, as route segments. */
export function ownerRecordRoute(
  api: string,
): readonly [string, string] | null {
  for (const [prefix, route] of ownerRecordPages) {
    const id = api.startsWith(prefix) ? api.slice(prefix.length) : '';
    if (isArticleId(id)) return [route, id.toLowerCase()];
  }
  return null;
}

interface RecordScope {
  tenant_id: string;
  organization_id: string;
}
type RecordGrant = RecordScope & { permissions: readonly string[] };

export function articleDocumentFragment(fragment: string | null) {
  const prefix = 'document-';
  const id = fragment?.startsWith(prefix) ? fragment.slice(prefix.length) : '';
  return isArticleId(id) ? id.toLowerCase() : null;
}

export function recordScopeQuery(scope: RecordScope | undefined) {
  return scope
    ? { tenant: scope.tenant_id, organization: scope.organization_id }
    : undefined;
}

interface ScopeParameters {
  has(name: string): boolean;
  getAll(name: string): string[];
}

export function partnerRoleParam(params: ScopeParameters): PartnerRole | null {
  const [role, ...duplicates] = params.getAll('role');
  return !duplicates.length && (role === 'customer' || role === 'supplier')
    ? role
    : null;
}

export function purchaseViewParam(params: ScopeParameters) {
  const [view, ...duplicates] = params.getAll('view');
  return !duplicates.length && (view === 'overdue' || view === 'unconfirmed')
    ? view
    : null;
}

export function partnerCatalogQuery(
  scope: RecordScope | undefined,
  role: PartnerRole | null,
) {
  return { ...recordScopeQuery(scope), ...(role ? { role } : {}) };
}

export function recordLinkScope(params: ScopeParameters) {
  if (!params.has('tenant') && !params.has('organization')) return null;
  const [tenant, ...otherTenants] = params.getAll('tenant');
  const [organization, ...otherOrganizations] = params.getAll('organization');
  return tenant &&
    organization &&
    !otherTenants.length &&
    !otherOrganizations.length &&
    isArticleId(tenant) &&
    isArticleId(organization)
    ? {
        tenant_id: tenant.toLowerCase(),
        organization_id: organization.toLowerCase(),
      }
    : 'invalid';
}

export function recordScopeStatus(
  scope: ReturnType<typeof recordLinkScope>,
  selected: RecordGrant | undefined,
  grants: readonly RecordGrant[],
  permission: string,
): Message | null {
  if (!scope) return null;
  if (scope === 'invalid') return 'recordScopeDenied';
  const allowsRecord = (grant: RecordGrant) =>
    grant.tenant_id.toLowerCase() === scope.tenant_id &&
    grant.organization_id.toLowerCase() === scope.organization_id &&
    grant.permissions.includes(permission);
  if (selected && allowsRecord(selected)) return null;
  return grants.some(allowsRecord) ? 'recordScopeSelect' : 'recordScopeDenied';
}

// The Documents overview keeps only its verified scope and supported filters;
// a document page keeps only its scope.
function documentReturnTarget(
  path: string,
  query: string | undefined,
  fragment: string | undefined,
) {
  if (fragment !== undefined) return null;
  if (query === undefined) return path === documentsRoute ? path : null;
  const params = new URLSearchParams(query);
  const scope = recordLinkScope(params);
  if (!scope || scope === 'invalid') return null;
  const verified = new URLSearchParams(recordScopeQuery(scope));
  if (path !== documentsRoute)
    return params.size === 2 ? `${path}?${verified}` : null;
  const filters = documentCriteria({
    keys: [...new Set(params.keys())],
    getAll: (key) => params.getAll(key),
  });
  if (!filters) return null;
  if (filters.q) verified.set('q', filters.q);
  if (filters.category) verified.set('category', filters.category);
  if (filters.mediaType) verified.set('type', filters.mediaType);
  if (filters.sort) verified.set('sort', filters.sort);
  return `${path}?${verified}`;
}

/** The start page with a proposal to check, as an own AI program links it. */
export function proposalLink(params: ScopeParameters) {
  const [id, ...others] = params.getAll('proposal');
  const scope = recordLinkScope(params);
  return id && !others.length && isArticleId(id) && scope && scope !== 'invalid'
    ? { id: id.toLowerCase(), scope }
    : null;
}

export function recordReturnTarget(value: unknown): string | null {
  if (typeof value === 'string' && value.startsWith('/?proposal=')) {
    if (value.length > 320 || value.includes('#')) return null;
    const link = proposalLink(new URLSearchParams(value.slice(2)));
    if (!link) return null;
    const verified = new URLSearchParams({
      proposal: link.id,
      ...recordScopeQuery(link.scope),
    });
    return `/?${verified}`;
  }
  if (
    typeof value === 'string' &&
    value.startsWith(`${extendedSearchRoute}?`)
  ) {
    if (value.length > 512 || value.includes('#')) return null;
    const params = new URLSearchParams(
      value.slice(extendedSearchRoute.length + 1),
    );
    const scope = recordLinkScope(params);
    const options = parseSearchOptions(params);
    if (!scope || scope === 'invalid' || !options?.query) return null;
    const verified = new URLSearchParams({
      ...recordScopeQuery(scope),
      ...searchOptionParams(options),
    });
    return `${extendedSearchRoute}?${verified}`;
  }
  if (typeof value !== 'string' || value.length > 320) return null;
  if (
    [
      '/products',
      '/products/new',
      '/products/search-by-name',
      '/search',
      salesOrdersRoute,
      purchaseDirectoryRoute,
      partnersRoute,
      classificationRoute,
      classificationAttributesRoute,
      warehouseRoute,
      kanbanRoute,
      workspaceModelsRoute,
      bomExplorerRoute,
      stockRunsRoute,
      assemblyOrdersRoute,
      measuredMaterialsRoute,
    ].includes(value)
  )
    return value;
  // Administration areas are fragments of one route (see src/administration.ts).
  if (
    /^\/administration(?:#(?:overview|users|organizations|services|models|mongodb|messaging|interfaces|logs|maintenance))?$/.test(
      value,
    )
  )
    return value;
  const [target, fragment, ...extraFragments] = value.split('#');
  const [path, query, ...extra] = target.split('?');
  if (extra.length || extraFragments.length) return null;
  const segments = path.split('/');
  if (
    path === documentsRoute ||
    (segments.length === 3 &&
      path.startsWith(`${documentsRoute}/`) &&
      isArticleId(segments[2]))
  )
    return documentReturnTarget(path, query, fragment);
  const masterRecord =
    segments.length === 3 &&
    segments[0] === '' &&
    (segments[1] === 'products' || segments[1] === 'partners') &&
    isArticleId(segments[2]);
  const articleBySku =
    segments.length === 4 &&
    path.startsWith('/products/sku/') &&
    validSku(segments[3]);
  const reservation =
    segments.length === 6 &&
    segments[0] === '' &&
    segments[1] === 'sales' &&
    segments[2] === 'orders' &&
    isArticleId(segments[3]) &&
    segments[4] === 'reservations' &&
    isArticleId(segments[5]);
  const salesOrder =
    segments.length === 4 &&
    path.startsWith(`${salesOrdersRoute}/`) &&
    (isArticleId(segments[3]) || isOrderNumber(segments[3]));
  const partnerCatalog = path === partnersRoute;
  const bomDirectory = path === bomExplorerRoute;
  const bomDetail =
    path.startsWith(`${bomExplorerRoute}/`) &&
    ((segments.length === 5 &&
      ['where-used', 'explosion', 'article'].includes(segments[3]) &&
      validSku(segments[4])) ||
      (segments.length === 5 &&
        validSku(segments[3]) &&
        validRevision(segments[4])) ||
      (segments.length === 6 &&
        ((segments[3] === 'where-used' &&
          validSku(segments[4]) &&
          validRevision(segments[5])) ||
          (validSku(segments[3]) &&
            validRevision(segments[4]) &&
            segments[5] === 'structure'))));
  const warehouseRecord =
    segments.length === 3 &&
    path.startsWith(`${warehouseRoute}/`) &&
    receiptId(segments[2]);
  const stockRun =
    path.startsWith(`${stockRunsRoute}/`) &&
    ((segments.length === 4 && receiptId(segments[3])) ||
      (segments.length === 6 &&
        segments[3] === 'new' &&
        validSku(segments[4]) &&
        validRevision(segments[5])));
  const assemblyOrder =
    segments.length === 4 &&
    path.startsWith(`${assemblyOrdersRoute}/`) &&
    isArticleId(segments[3]);
  const warehouseCatalog = path === warehouseRoute;
  const kanbanCatalog = path === kanbanRoute;
  const kanbanScoped =
    path === `${kanbanRoute}/new` ||
    (segments.length === 5 &&
      path.startsWith(`${kanbanRoute}/`) &&
      (segments[3] === 'points' || segments[3] === 'requests') &&
      receiptId(segments[4]));
  const warehouseReservation =
    segments.length === 5 &&
    path.startsWith(`${warehouseRoute}/`) &&
    receiptId(segments[2]) &&
    segments[3] === 'reservations' &&
    receiptId(segments[4]);
  const articleDocument =
    masterRecord &&
    segments[1] === 'products' &&
    articleDocumentFragment(fragment ?? null);
  if (
    fragment !== undefined &&
    !articleDocument &&
    (!warehouseRecord ||
      !['warehouse-layout', 'warehouse-stock', 'warehouse-journal'].includes(
        fragment,
      ))
  )
    return null;
  const section = fragment ? `#${fragment}` : '';
  const classificationCatalog =
    path === classificationRoute || path === classificationAttributesRoute;
  const classificationCreate =
    path === createAttributeRoute || path === createClassRoute;
  const classificationRecord =
    (segments.length === 6 &&
      path.startsWith(`${classificationRoute}/`) &&
      segments[4] === 'revisions' &&
      classificationReference(segments[3], segments[5])) ||
    (segments.length === 7 &&
      path.startsWith(`${classificationAttributesRoute}/`) &&
      segments[5] === 'revisions' &&
      segments[6] === '1' &&
      classificationReference(segments[4], segments[6]));
  const classSuccessor =
    segments.length === 7 &&
    path.startsWith(`${classificationRoute}/`) &&
    segments[4] === 'revisions' &&
    segments[6] === 'new' &&
    classificationSuccessorSource(segments[3], segments[5]);
  const manualDraft =
    segments.length === 3 &&
    path.startsWith(`${manualDraftRoute}/`) &&
    isManualDraftId(segments[2]);
  const purchaseDirectory = path === purchaseDirectoryRoute;
  const purchaseOrder =
    segments.length === 3 &&
    segments[1] === purchaseDirectoryRoute.slice(1) &&
    segments[0] === '' &&
    purchaseOrderReference(segments[2]);
  if (value.length > 240) return null;
  if (
    !masterRecord &&
    !articleBySku &&
    !reservation &&
    !salesOrder &&
    !partnerCatalog &&
    !bomDirectory &&
    !bomDetail &&
    path !== stockRunsRoute &&
    !stockRun &&
    !assemblyOrder &&
    !warehouseRecord &&
    !warehouseCatalog &&
    !kanbanCatalog &&
    !kanbanScoped &&
    !warehouseReservation &&
    !classificationCatalog &&
    !classificationCreate &&
    !classificationRecord &&
    !classSuccessor &&
    !manualDraft &&
    !purchaseDirectory &&
    !purchaseOrder
  )
    return null;
  if (query === undefined)
    return articleDocument ||
      articleBySku ||
      purchaseOrder ||
      salesOrder ||
      classificationRecord ||
      classSuccessor ||
      bomDetail ||
      stockRun ||
      assemblyOrder ||
      kanbanScoped ||
      warehouseReservation
      ? null
      : `${path}${section}`;
  const params = new URLSearchParams(query);
  const scope = recordLinkScope(params);
  const [bomSearch, ...extraBomSearch] = params.getAll('q');
  const [bomSku, ...extraBomSkus] = params.getAll('sku');
  const scopedBomSearch =
    bomDirectory &&
    !extraBomSearch.length &&
    !extraBomSkus.length &&
    ((bomSku === undefined &&
      bomSearch &&
      /^[^\p{Cc}]{1,64}$/u.test(bomSearch)) ||
      (bomSearch === undefined && validSku(bomSku)));
  // The status of the BOM list and the question of the build page.
  const kept = [...params].filter(
    ([key, value]) =>
      (bomDirectory &&
        key === 'status' &&
        /^(?:draft|released)$/.test(value)) ||
      (path === stockRunsRoute &&
        ((key === 'sku' && validSku(value)) ||
          (key === 'revision' && validRevision(value)) ||
          (key === 'quantity' && buildPieces.test(value)))),
  );
  const role =
    partnerCatalog || (masterRecord && segments[1] === 'partners')
      ? partnerRoleParam(params)
      : null;
  const [assignment, ...otherAssignments] = params.getAll('assignment');
  const exactAssignment =
    masterRecord && segments[1] === 'products' && !otherAssignments.length
      ? assignmentRevision(assignment ?? null)
      : null;
  const [view, ...otherViews] = params.getAll('view');
  const canonical =
    classificationRecord && view === 'canonical' && !otherViews.length;
  const purchaseView = purchaseDirectory ? purchaseViewParam(params) : null;
  const orderKind = salesOrder ? salesOrderKindParam(params) : null;
  const warehousePrefix = warehouseCatalog
    ? warehousePrefixParam(params)
    : null;
  if (
    !scope ||
    scope === 'invalid' ||
    orderKind === 'invalid' ||
    warehousePrefix === 'invalid' ||
    params.size !==
      (role ||
      exactAssignment ||
      canonical ||
      purchaseView ||
      scopedBomSearch ||
      orderKind ||
      warehousePrefix
        ? 3
        : 2) +
        new Set(kept.map(([key]) => key)).size
  )
    return null;
  const verified = new URLSearchParams(partnerCatalogQuery(scope, role));
  if (exactAssignment) verified.set('assignment', String(exactAssignment));
  if (canonical) verified.set('view', 'canonical');
  if (purchaseView) verified.set('view', purchaseView);
  if (orderKind) verified.set('kind', orderKind);
  if (warehousePrefix) verified.set('prefix', warehousePrefix);
  for (const [key, value] of kept) verified.set(key, value);
  if (scopedBomSearch) {
    if (bomSearch) verified.set('q', bomSearch);
    if (bomSku) verified.set('sku', bomSku);
  }
  return `${path}?${verified}${section}`;
}
