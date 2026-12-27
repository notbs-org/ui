export const assemblyOrderId: string;
export const assemblyLineId: string;
export const assemblyOrderNumber: string;
export const lateAssemblyId: string;
export const assemblyPermissions: string[];
export function assemblyPermission(
  method: string,
  path: string,
  query?: URLSearchParams,
): string[] | null;
export function createAssemblyScenario(
  actor: string,
  actorName?: string,
  options?: { late?: boolean; assembly?: boolean },
): {
  entry: {
    order_number: string;
    order: { id: string } & Record<string, unknown>;
  };
  handle(
    method: string,
    path: string,
    query: URLSearchParams,
    body: unknown,
  ): { status: number; json: unknown; problem?: boolean } | null;
  receive(sku: string, count: number): void;
  permission(
    method: string,
    path: string,
    query?: URLSearchParams,
  ): string[] | null;
  lateCard(): Record<string, unknown>[];
  lateDates: {
    expected: string;
    confirmed: string;
    ready: string;
    lead: number;
    purchase: { kind: string; id: string; number: string };
  } | null;
};
