/** Sorts version labels such as v1.10 before v1.9. */
export const newestVersionFirst = (a: string, b: string) =>
  b.localeCompare(a, 'en', { numeric: true });
