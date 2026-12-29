/** Sorts version labels such as v1.10 before v1.9. */
export const newestVersionFirst = (a: string, b: string) =>
  b.localeCompare(a, 'en', { numeric: true });

/** Keeps the order of the articles, each with its newest version first. */
export const newestFirst = <T extends { sku: string; revision: string }>(
  items: readonly T[],
) => {
  const place = new Map<string, number>();
  items.forEach(({ sku }, index) => {
    if (!place.has(sku)) place.set(sku, index);
  });
  return [...items].sort(
    (a, b) =>
      (place.get(a.sku) ?? 0) - (place.get(b.sku) ?? 0) ||
      newestVersionFirst(a.revision, b.revision),
  );
};
