export const machineGroupIds: Readonly<
  Record<'milling' | 'turning' | 'assembly', string>
>;
export function workloadScenario(
  orders?: { id: string; number: string; customer: string }[],
  now?: number,
): {
  jobs(): {
    id: string;
    number?: string;
    revision: number;
    steps: ({ id: string; title: string } & Record<string, unknown>)[];
  }[];
  plant(): { revision: number; groups: Record<string, unknown>[] };
  handle(
    method: string,
    path: string,
    body: unknown,
    grant: { permissions: readonly string[] },
    name?: string,
  ): { status: number; json?: unknown } | null;
};
