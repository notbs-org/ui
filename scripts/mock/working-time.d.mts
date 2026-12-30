export interface WorkRecord {
  kind: string;
  id?: string;
  number?: string;
  label: string;
  step?: { id: string; title: string };
}
export function workingTime(
  records?: WorkRecord[],
  person?: { id: string; name: string } | null,
  jobs?: () => { id: string; steps: { id: string; title: string }[] }[],
): {
  begin(subject: WorkRecord, minutes?: number): void;
  book(
    subject: WorkRecord,
    offset: number,
    minutes: number | null,
    note?: string,
  ): void;
  entries(): { id: string; minutes: number | null }[];
  functions: {
    revision: number;
    working_time: boolean;
    bank_statement: boolean;
    workload: boolean;
  };
  handle(
    method: string,
    path: string,
    query: URLSearchParams,
    body: unknown,
    grant: { permissions: readonly string[] },
  ): { status: number; json?: unknown } | null;
};
