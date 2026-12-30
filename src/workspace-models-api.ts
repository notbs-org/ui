import { readBoundedJson } from './bounded-json';

export const workspaceModelsRoute = '/administration/ai-models';
export const workspaceModelsGrant = 'registry.workspace-model.admin';
export const workspaceModelPolicyWriteGrant =
  'registry.workspace-model.policy.write';
const statusPath = '/v1/admin/workspace-models';
const policyPath = `${statusPath}/policy`;
const roles = ['assistant', 'reasoning', 'fast'] as const;
export const editableModelRoles = ['assistant', 'reasoning'] as const;
const policyStates = ['disabled', 'active', 'review_required'] as const;
const fileStates = [
  'not_configured',
  'unchanged',
  'restart_required',
  'unavailable',
] as const;
const policies = ['loopback_no_upstream', 'trusted_https'] as const;
const capabilities = ['text', 'structured_proposal'] as const;
const observations = [
  'responded',
  'unavailable',
  'timed_out',
  'rejected',
] as const;
const profileReasons = [
  'disabled',
  'unrouted',
  'policy',
  'missing_profile',
  'unsupported_capability',
  'invalid_provider',
  'invalid_secret',
  'invalid_trust_anchor',
  'invalid_limits',
  'invalid_budget',
  'missing_ledger',
  'ledger_locked',
  'ledger_unsettled',
  'public_demo_paid_disabled',
  'unknown_cost',
  'invalid_price',
] as const;
const budgetReasons = [
  'invalid_budget',
  'not_persistent',
  'ledger_missing',
  'ledger_locked',
  'ledger_unavailable',
  'ledger_unsettled',
  'ledger_uncertain',
  'month_rollover_pending',
] as const;

export type ModelRole = (typeof roles)[number];
const callFailures = ['unavailable', 'timed_out', 'rejected'] as const;
type CallFailure = (typeof callFailures)[number];
export type EditableModelRole = (typeof editableModelRoles)[number];
type PolicyRoutes = Partial<Record<EditableModelRole, string>>;
export interface ModelPolicySelection {
  enabled: boolean;
  routes: PolicyRoutes;
}
export interface ModelPolicyProfile {
  profileId: string;
  capability: (typeof capabilities)[number];
  eligibleRoles: EditableModelRole[];
}
export interface ModelPolicy {
  revision: string;
  saved: ModelPolicySelection | null;
  active: PolicyRoutes;
  state: (typeof policyStates)[number];
  availableProfiles: ModelPolicyProfile[];
}
export type ModelPolicyResult =
  | { kind: 'observed'; policy: ModelPolicy }
  | { kind: Failure | 'host_managed' };
export type ModelPolicyWriteResult =
  | { kind: 'observed'; policy: ModelPolicy }
  | { kind: 'denied' | 'stale' | 'rejected' | 'uncertain' };

type ExactAmount = `${number}`;
type Budget = {
  limit: ExactAmount | null;
} & (
  | {
      state: 'known';
      month: string;
      spent: ExactAmount;
      reserved: ExactAmount;
      available: ExactAmount;
      warning: boolean;
    }
  | { state: 'unknown'; reason: (typeof budgetReasons)[number] }
  | { state: 'not_configured' }
);
export interface ModelProfile {
  role: ModelRole;
  profileId: string | null;
  configured: boolean;
  usable: boolean;
  reason: (typeof profileReasons)[number] | null;
  capability: (typeof capabilities)[number] | null;
  provider: {
    model: string;
    maxInputTokens: number;
    usesOperatorSecretFile: boolean;
  } | null;
  connectionTestAvailable: boolean;
  lastSuccessAt: string | null;
  lastError: { kind: CallFailure; at: string } | null;
}
interface ModelStatus {
  configurationFile: (typeof fileStates)[number];
  effective: {
    endpointPolicy: (typeof policies)[number];
    profiles: ModelProfile[];
    budget: Budget;
  } | null;
}
type Failure = 'denied' | 'unavailable';
export type ModelStatusResult =
  { kind: 'observed'; status: ModelStatus } | { kind: Failure };
export type ModelTestResult =
  | { kind: 'observed'; observation: (typeof observations)[number] }
  | { kind: Failure | 'ineligible' | 'busy' };

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return allowed.some((entry) => entry === value);
}

function amount(value: unknown): value is ExactAmount {
  // Match the exact six-place decimal from Registry; never coerce to a Number.
  return typeof value === 'string' && /^(0|[1-9][0-9]*)\.[0-9]{6}$/.test(value);
}

function instant(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function decodeCallError(
  value: unknown,
): ModelProfile['lastError'] | undefined {
  if (value === null) return null;
  if (!object(value)) return;
  const { kind, at } = value;
  if (!oneOf(kind, callFailures) || !instant(at)) return;
  return { kind, at };
}

function unsigned32(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 0xffffffff
  );
}

function decodeBudget(value: unknown): Budget | undefined {
  if (!object(value)) return;
  const {
    currency,
    limit,
    state,
    month,
    spent,
    reserved,
    available,
    warning,
    reason,
  } = value;
  if (currency !== 'EUR' || (limit !== null && !amount(limit))) return;
  if (state === 'known') {
    if (
      'reason' in value ||
      typeof month !== 'string' ||
      !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month) ||
      !amount(spent) ||
      !amount(reserved) ||
      !amount(available) ||
      typeof warning !== 'boolean'
    )
      return;
    return {
      limit,
      state,
      month,
      spent,
      reserved,
      available,
      warning,
    };
  }
  if (
    ['month', 'spent', 'reserved', 'available', 'warning'].some((key) =>
      Object.hasOwn(value, key),
    )
  )
    return;
  if (state === 'unknown' && oneOf(reason, budgetReasons))
    return { limit, state, reason };
  if (state === 'not_configured' && !('reason' in value))
    return { limit, state };
  return;
}

function decodeProvider(value: unknown): ModelProfile['provider'] | undefined {
  if (value === null) return null;
  if (!object(value)) return;
  const {
    protocol,
    model,
    max_input_tokens: maxInputTokens,
    json_mode: jsonMode,
    secret_reference: secretReference,
  } = value;
  if (
    protocol !== 'openai_compatible' ||
    typeof model !== 'string' ||
    !unsigned32(maxInputTokens) ||
    maxInputTokens === 0 ||
    typeof jsonMode !== 'boolean' ||
    (secretReference !== null && secretReference !== 'operator_file')
  )
    return;
  return {
    model,
    maxInputTokens,
    usesOperatorSecretFile: secretReference === 'operator_file',
  };
}

function decodeProfile(
  value: unknown,
  role: ModelRole,
  allowMock: boolean,
): ModelProfile | undefined {
  if (!object(value)) return;
  const {
    role: actualRole,
    profile_id: profileId,
    configured,
    usable,
    reason,
    capability,
    connection_test_available: connectionTestAvailable,
    last_success_at: lastSuccessAt,
  } = value;
  const provider = decodeProvider(value['provider']);
  const lastError = decodeCallError(value['last_error']);
  if (
    actualRole !== role ||
    (profileId !== null && typeof profileId !== 'string') ||
    typeof configured !== 'boolean' ||
    configured !== (profileId !== null) ||
    typeof usable !== 'boolean' ||
    (reason !== null && !oneOf(reason, profileReasons)) ||
    usable !== (reason === null) ||
    (usable && !configured) ||
    (capability !== null && !oneOf(capability, capabilities)) ||
    (lastSuccessAt !== null && !instant(lastSuccessAt)) ||
    lastError === undefined ||
    provider === undefined ||
    typeof connectionTestAvailable !== 'boolean' ||
    (connectionTestAvailable &&
      (!allowMock || !usable || !provider || provider.usesOperatorSecretFile))
  )
    return;
  return {
    role,
    profileId,
    configured,
    usable,
    reason,
    capability,
    provider,
    connectionTestAvailable,
    lastSuccessAt,
    lastError,
  };
}

function decodeStatus(value: unknown): ModelStatus | undefined {
  if (!object(value)) return;
  const {
    configuration_management: management,
    configuration_file: configurationFile,
    effective,
  } = value;
  if (
    management !== 'operator_file_restart' ||
    !oneOf(configurationFile, fileStates)
  )
    return;
  if (effective === null) return { configurationFile, effective };
  if (!object(effective)) return;
  const { endpoint_policy: endpointPolicy, profiles: rows } = effective;
  const budget = decodeBudget(effective['budget']);
  if (
    !oneOf(endpointPolicy, policies) ||
    !Array.isArray(rows) ||
    rows.length !== roles.length ||
    !budget
  )
    return;
  const profiles: ModelProfile[] = [];
  for (const [index, role] of roles.entries()) {
    const profile = decodeProfile(
      rows[index],
      role,
      endpointPolicy === 'loopback_no_upstream',
    );
    if (!profile) return;
    profiles.push(profile);
  }
  return { configurationFile, effective: { endpointPolicy, profiles, budget } };
}

function ownerRequest(
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  headers: Record<string, string>,
  signal: AbortSignal,
  body?: string,
) {
  return fetch(path, {
    method,
    headers,
    body,
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
}

async function json(response: Response, maxBytes = 32 * 1024) {
  if (
    response.status !== 200 ||
    response.headers
      .get('Content-Type')
      ?.split(';', 1)[0]
      .trim()
      .toLowerCase() !== 'application/json'
  )
    return;
  return readBoundedJson(response, maxBytes);
}

function validProfileId(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)
  );
}

function decodeRoutes(value: unknown): PolicyRoutes | undefined {
  if (!object(value)) return;
  const routes: PolicyRoutes = {};
  for (const [role, profileId] of Object.entries(value)) {
    if (!oneOf(role, editableModelRoles) || !validProfileId(profileId)) return;
    routes[role] = profileId;
  }
  return routes;
}

function decodePolicyProfile(value: unknown): ModelPolicyProfile | undefined {
  if (!object(value)) return;
  const { profile_id: profileId, capability, eligible_roles: entries } = value;
  if (
    !validProfileId(profileId) ||
    !oneOf(capability, capabilities) ||
    !Array.isArray(entries)
  )
    return;
  const eligibleRoles: EditableModelRole[] = [];
  for (const role of entries) {
    if (!oneOf(role, editableModelRoles) || eligibleRoles.includes(role))
      return;
    eligibleRoles.push(role);
  }
  if (capability !== 'text' && eligibleRoles.length) return;
  return { profileId, capability, eligibleRoles };
}

function sameRoutes(left: PolicyRoutes, right: PolicyRoutes): boolean {
  return editableModelRoles.every((role) => left[role] === right[role]);
}

export function eligibleModelProfile(
  policy: ModelPolicy,
  role: EditableModelRole,
  profileId: string,
): boolean {
  return policy.availableProfiles.some(
    (profile) =>
      profile.profileId === profileId && profile.eligibleRoles.includes(role),
  );
}

function decodePolicy(value: unknown): ModelPolicy | undefined {
  if (!object(value)) return;
  const { revision, state, saved: selection, available_profiles: rows } = value;
  const active = decodeRoutes(value['active']);
  if (
    typeof revision !== 'string' ||
    !/^[0-9a-f]{64}$/.test(revision) ||
    !oneOf(state, policyStates) ||
    !active ||
    !Array.isArray(rows)
  )
    return;
  let saved: ModelPolicySelection | null = null;
  if (selection !== null) {
    if (!object(selection)) return;
    const { enabled } = selection;
    const routes = decodeRoutes(selection['routes']);
    if (
      typeof enabled !== 'boolean' ||
      !routes ||
      (enabled && !routes.assistant)
    )
      return;
    saved = { enabled, routes };
  }
  const availableProfiles: ModelPolicyProfile[] = [];
  const profileIds = new Set<string>();
  for (const row of rows) {
    const profile = decodePolicyProfile(row);
    if (!profile || profileIds.has(profile.profileId)) return;
    profileIds.add(profile.profileId);
    availableProfiles.push(profile);
  }
  const policy = { revision, saved, active, state, availableProfiles };
  if (state === 'active') {
    if (!saved?.enabled || !sameRoutes(saved.routes, active)) return;
  } else if (
    Object.keys(active).length ||
    (state === 'review_required' ? !saved : saved?.enabled)
  ) {
    return;
  }
  if (saved && state !== 'review_required') {
    for (const role of editableModelRoles) {
      const profileId = saved.routes[role];
      if (profileId && !eligibleModelProfile(policy, role, profileId)) return;
    }
  }
  return policy;
}

export async function readModelPolicy(
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ModelPolicyResult> {
  try {
    const response = await ownerRequest(policyPath, 'GET', headers, signal);
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 409) return { kind: 'host_managed' };
    const policy = decodePolicy(await json(response, 64 * 1024));
    if (policy) return { kind: 'observed', policy };
  } catch {
    // Transport or malformed evidence must not become an editable snapshot.
  }
  return { kind: 'unavailable' };
}

export async function replaceModelPolicy(
  expectedRevision: string,
  selection: ModelPolicySelection,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ModelPolicyWriteResult> {
  try {
    const response = await ownerRequest(
      policyPath,
      'PUT',
      { ...headers, 'Content-Type': 'application/json' },
      signal,
      JSON.stringify({ expected_revision: expectedRevision, ...selection }),
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 409) return { kind: 'stale' };
    if ([400, 408, 413, 415, 422].includes(response.status))
      return { kind: 'rejected' };
    const policy = decodePolicy(await json(response, 64 * 1024));
    if (
      policy?.saved &&
      policy.revision !== expectedRevision &&
      policy.saved.enabled === selection.enabled &&
      sameRoutes(policy.saved.routes, selection.routes)
    )
      return { kind: 'observed', policy };
  } catch {
    // A write may have committed even if no valid acknowledgement arrived.
  }
  return { kind: 'uncertain' };
}

export async function readModelStatus(
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ModelStatusResult> {
  try {
    const response = await ownerRequest(statusPath, 'GET', headers, signal);
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    const status = decodeStatus(await json(response));
    if (status) return { kind: 'observed', status };
  } catch {
    // Transport failures, incompatible installations and malformed evidence
    // leave the status unavailable. Never display raw owner errors.
  }
  return { kind: 'unavailable' };
}

export async function testModelConnection(
  role: ModelRole,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<ModelTestResult> {
  try {
    const response = await ownerRequest(
      `${statusPath}/${role}/connection-test`,
      'POST',
      headers,
      signal,
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 409) return { kind: 'ineligible' };
    if (response.status === 429) return { kind: 'busy' };
    const body = await json(response);
    if (object(body) && oneOf(body['observation'], observations))
      return { kind: 'observed', observation: body['observation'] };
  } catch {
    // Do not retry a probe automatically after an unconfirmed outcome.
  }
  return { kind: 'unavailable' };
}

export const documentSearchGrant = 'documents.search.admin';
const searchStatusPath = '/v1/documents/admin/search-status';
const searchReasons = [
  'not_configured',
  'invalid_configuration',
  'unreachable',
] as const;
export interface DocumentSearchStatus {
  embedding: boolean;
  reason: (typeof searchReasons)[number] | null;
  keywordsOnly: boolean;
  vectorSize: number | null;
  lastSuccessAt: string | null;
  lastError: { kind: 'unavailable' | 'rejected'; at: string } | null;
  passages: { total: number; withEmbedding: number };
}
export type DocumentSearchResult =
  { kind: 'observed'; status: DocumentSearchStatus } | { kind: Failure };

function count(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function decodeSearchStatus(value: unknown): DocumentSearchStatus | undefined {
  if (!object(value)) return;
  const {
    embedding,
    reason,
    keywords_only: keywordsOnly,
    vector_size: vectorSize,
    last_success_at: lastSuccessAt,
    last_error: error,
    passages,
  } = value;
  if (
    (embedding !== 'on' && embedding !== 'off') ||
    (embedding === 'on') !== (reason === null) ||
    (reason !== null && !oneOf(reason, searchReasons)) ||
    typeof keywordsOnly !== 'boolean' ||
    (vectorSize !== null && (!count(vectorSize) || vectorSize === 0)) ||
    (lastSuccessAt !== null && !instant(lastSuccessAt)) ||
    !object(passages) ||
    !count(passages['total']) ||
    !count(passages['with_embedding'])
  )
    return;
  let lastError: DocumentSearchStatus['lastError'] = null;
  if (error !== null) {
    if (
      !object(error) ||
      (error['kind'] !== 'unavailable' && error['kind'] !== 'rejected') ||
      !instant(error['at'])
    )
      return;
    lastError = { kind: error['kind'], at: error['at'] };
  }
  return {
    embedding: embedding === 'on',
    reason,
    keywordsOnly,
    vectorSize,
    lastSuccessAt,
    lastError,
    passages: {
      total: passages['total'],
      withEmbedding: passages['with_embedding'],
    },
  };
}

export async function readDocumentSearchStatus(
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<DocumentSearchResult> {
  try {
    const response = await ownerRequest(
      searchStatusPath,
      'GET',
      headers,
      signal,
    );
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    const status = decodeSearchStatus(await json(response));
    if (status) return { kind: 'observed', status };
  } catch {
    // Unavailable or malformed: say so, never show raw owner errors.
  }
  return { kind: 'unavailable' };
}
