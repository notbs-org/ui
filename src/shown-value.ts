import type { Values } from './values';

/** "EUR 7.5", "3 KG" or "2026-12-29" as people in this language write it; other text stays. */
export function shownValue(
  format: ReturnType<Values['format']>,
  value: string,
): string {
  // "2026-12-29" or "2026-12-15 · Motor replaced".
  const day = /^(\d{4}-\d{2}-\d{2})($| · .*)/s.exec(value);
  if (day) return format.date(day[1]) + day[2];
  const money = /^([A-Z]{3}) (\d{1,18}(?:\.\d{1,18})?)$/.exec(value);
  if (money) return format.money(money[2], money[1]);
  const count = /^(\d{1,18}(?:\.\d{1,18})?) ([A-Z][A-Z0-9]{0,7})$/.exec(value);
  if (count) return format.quantity(count[1], count[2]);
  const price =
    /^([A-Z]{3}) (\d{1,18}(?:\.\d{1,18})?) \/ (\d{1,18}(?:\.\d{1,18})?) ([A-Z][A-Z0-9]{0,7})$/.exec(
      value,
    );
  return price
    ? format.unitPrice(price[2], price[3], price[4], price[1])
    : value;
}
