import { randomBytes } from 'node:crypto';

export const modelAdmin = 'registry.workspace-model.admin';
export const modelPolicyWriter = 'registry.workspace-model.policy.write';
export const modelStatusPath = '/v1/admin/workspace-models';
export const searchAdmin = 'documents.search.admin';
export const searchStatusPath = '/v1/documents/admin/search-status';
const roles = ['assistant', 'reasoning'];
const availableProfiles = [
  { profile_id: 'local-assistant', capability: 'text', eligible_roles: roles },
  { profile_id: 'local-reasoning', capability: 'text', eligible_roles: roles },
];

export function newModelPolicy(mode, saved) {
  const review = mode === 'model-review';
  return {
    revision: randomBytes(32).toString('hex'),
    saved,
    active: !review && saved?.enabled ? saved.routes : {},
    state: review ? 'review_required' : saved?.enabled ? 'active' : 'disabled',
    available_profiles: availableProfiles,
  };
}

export function initialModelPolicy(mode) {
  if (mode === 'empty') return newModelPolicy(mode, null);
  return newModelPolicy(mode, {
    enabled: true,
    routes: {
      assistant: mode === 'model-review' ? 'retired-mock' : 'local-assistant',
      reasoning: 'local-reasoning',
    },
  });
}

export function replaceModelPolicy(policy, body, mode) {
  if (
    typeof body?.enabled !== 'boolean' ||
    !body.routes ||
    typeof body.routes !== 'object' ||
    Array.isArray(body.routes) ||
    Object.keys(body).some(
      (key) => !['expected_revision', 'enabled', 'routes'].includes(key),
    )
  )
    return { status: 400 };
  if (body.expected_revision !== policy.revision || mode === 'conflict')
    return { status: 409 };
  if (
    (body.enabled && !body.routes.assistant) ||
    Object.entries(body.routes).some(
      ([role, id]) =>
        !availableProfiles.some(
          (profile) =>
            profile.profile_id === id && profile.eligible_roles.includes(role),
        ),
    )
  )
    return { status: 422 };
  return {
    status: 200,
    policy: newModelPolicy('normal', {
      enabled: body.enabled,
      routes: body.routes,
    }),
  };
}

export function effectiveModelStatus(policy) {
  return {
    configuration_management: 'operator_file_restart',
    configuration_file: 'unchanged',
    effective: {
      endpoint_policy: 'loopback_no_upstream',
      profiles: [...roles, 'fast'].map((role) => {
        const id = policy.active[role] ?? null;
        const routed = id !== null;
        return {
          role,
          profile_id: id,
          configured: routed,
          usable: routed,
          reason: routed ? null : 'unrouted',
          capability: routed ? 'text' : null,
          provider: routed
            ? {
                protocol: 'openai_compatible',
                model: `novamotion-${id}`,
                max_input_tokens: 1024,
                json_mode: true,
                secret_reference: null,
              }
            : null,
          connection_test_available: routed,
          last_success_at: routed ? '2026-12-20T09:41:00Z' : null,
          // The reasoning route timed out after its last answer.
          last_error:
            role === 'reasoning' && routed
              ? { kind: 'timed_out', at: '2026-12-20T10:05:00Z' }
              : null,
        };
      }),
      budget: {
        currency: 'EUR',
        state: 'not_configured',
        limit: null,
      },
    },
  };
}

export function documentSearchStatus() {
  return {
    embedding: 'on',
    reason: null,
    keywords_only: false,
    vector_size: 1024,
    last_success_at: '2026-12-20T10:12:00Z',
    last_error: null,
    passages: { total: 148, with_embedding: 141 },
  };
}
