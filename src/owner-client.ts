import { readBoundedJson } from './bounded-json';
import { refusalOf, type Refusal } from './refusal';

/** A read from an owner API. `denied` covers 401 and 403; `unavailable` covers
 * 503, other failures, timeouts and answers that do not decode. */
export type OwnerRead<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'denied' | 'missing' | 'unavailable'; problem?: string };

/** A write to an owner API. A write whose answer is lost or does not decode is
 * `unknown`: the caller may repeat the same command ID, which the owner
 * replays. */
export type OwnerWrite<T> =
  | { kind: 'ok'; value: T }
  | {
      kind: 'denied' | 'missing' | 'conflict' | 'invalid' | 'unknown';
      problem?: string;
      /** The owner's stable code within `problem`, such as `already_shipped`. */
      reason?: string;
      /** Why the owner refused, when it says so (core#855). */
      refusal?: Refusal;
    };

export type OwnerFailure<R extends { kind: string }> = Exclude<R['kind'], 'ok'>;

export interface OwnerCall {
  headers: Record<string, string>;
  signal: AbortSignal;
  /** Milliseconds before the call is given up (default 10 s). */
  timeout?: number;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** `omit` where the owner must not see cookies. */
  credentials?: RequestCredentials;
}

/** One request to an owner API: same-origin path, JSON, no cache, no
 * redirects, bounded in time. */
export function ownerRequest(
  path: string,
  { headers, signal, timeout = 10000, method, credentials }: OwnerCall,
  body?: unknown,
): Promise<Response> {
  return fetch(path, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers:
      body === undefined
        ? { ...headers, Accept: 'application/json' }
        : {
            ...headers,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    cache: 'no-store',
    redirect: 'error',
    ...(credentials ? { credentials } : {}),
  });
}

export function reasonOf(problem: Record<string, unknown>): string | null {
  const { reason } = problem;
  return typeof reason === 'string' && /^[a-z_]{1,40}$/.test(reason)
    ? reason
    : null;
}

/** The machine-readable `code` (or `type`) of a problem+json answer, and
 * the refusal it explains. */
async function problemOf(
  response: Response,
): Promise<{ problem?: string; reason?: string; refusal?: Refusal }> {
  const type = response.headers.get('Content-Type')?.split(';')[0]?.trim();
  if (type !== 'application/problem+json') {
    void response.body?.cancel().catch(() => undefined);
    return {};
  }
  const body = await readBoundedJson(response, 4096).catch(() => null);
  if (body === null || typeof body !== 'object') return {};
  const fields = body as Record<string, unknown>;
  const { code, type: problemType, detail } = fields;
  const problem =
    typeof code === 'string'
      ? code
      : typeof problemType === 'string' && problemType !== 'about:blank'
        ? problemType
        : undefined;
  const refusal = refusalOf(
    typeof problemType === 'string' ? problemType : undefined,
    typeof detail === 'string' ? detail : null,
    fields,
  );
  const reason = reasonOf(fields);
  return {
    ...(problem ? { problem } : {}),
    ...(reason ? { reason } : {}),
    ...(refusal ? { refusal } : {}),
  };
}

export async function ownerRead<T>(
  path: string,
  call: OwnerCall,
  decode: (body: unknown) => T | null,
): Promise<OwnerRead<T>> {
  try {
    const response = await ownerRequest(path, call);
    if (!response.ok) {
      const kind =
        response.status === 401 || response.status === 403
          ? 'denied'
          : response.status === 404
            ? 'missing'
            : 'unavailable';
      const { problem } = await problemOf(response);
      return problem ? { kind, problem } : { kind };
    }
    const value = decode(await readBoundedJson(response));
    return value === null ? { kind: 'unavailable' } : { kind: 'ok', value };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function ownerWrite<T>(
  path: string,
  body: unknown,
  call: OwnerCall,
  decode: (body: unknown) => T | null,
): Promise<OwnerWrite<T>> {
  try {
    return await writeOutcome(await ownerRequest(path, call, body), decode);
  } catch {
    return { kind: 'unknown' };
  }
}

/** The outcome of a write from its response. */
export async function writeOutcome<T>(
  response: Response,
  decode: (body: unknown) => T | null,
): Promise<OwnerWrite<T>> {
  if (!response.ok) {
    const kind =
      response.status === 401 || response.status === 403
        ? 'denied'
        : response.status === 404
          ? 'missing'
          : response.status === 409
            ? 'conflict'
            : response.status === 400 || response.status === 422
              ? 'invalid'
              : 'unknown';
    return { kind, ...(await problemOf(response)) };
  }
  const value = decode(await readBoundedJson(response));
  return value === null ? { kind: 'unknown' } : { kind: 'ok', value };
}
