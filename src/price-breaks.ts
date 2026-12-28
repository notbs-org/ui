// Quantity breaks on document lines (core#803), as Sales and Procurement
// report them.

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The break quantity a line's price came from, in the line's unit; null
 * when the owner reports none or a value this Workspace cannot read. */
export function priceBreakFrom(value: unknown, unit: string): string | null {
  return object(value) &&
    value['unit'] === unit &&
    typeof value['value'] === 'string' &&
    /^[1-9]\d{0,9}(?:\.\d{1,6})?$/.test(value['value'])
    ? value['value']
    : null;
}

/** Buying `from` at `unitPrice` per `pricePer`, both in the line's unit, costs
 * `net` in total. */
export interface CheaperBreak {
  from: string;
  unitPrice: string;
  pricePer: string;
  net: string;
}
