import { quantityInput } from './part-quantity';
import { computed, inject, Injectable } from '@angular/core';
import type { Message } from './messages';
import { Preferences } from './preferences';

/** Exact values as owners report them: decimal text, never a float. */
export type Tone = 'neutral' | 'success' | 'warning' | 'error';

const formats = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: string, min: number, max: number) {
  const key = `${locale}|${min}|${max}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    });
    formats.set(key, format);
  }
  return format;
}

/** Decimal text in the reader's locale. Intl formats a decimal string
 * exactly (no float rounding); the ES2022 typings only name numbers. */
export function formatDecimal(
  locale: string,
  value: string,
  { min = 0, max = 20 }: { min?: number; max?: number } = {},
): string {
  return numberFormat(locale, min, max).format(value as unknown as number);
}

// How a German reader writes the standard units of Master Data beside a
// figure. Registered units and English keep their code.
const germanUnits: Record<string, string> = {
  EA: 'Stück',
  SET: 'Satz',
  PAIR: 'Paar',
  PACK: 'Packung',
  BOX: 'Schachtel',
  CASE: 'Karton',
  BAG: 'Beutel',
  ROLL: 'Rolle',
  PAL: 'Palette',
  G: 'g',
  KG: 'kg',
  T: 't',
  MM: 'mm',
  CM: 'cm',
  M: 'm',
  M2: 'm²',
  M3: 'm³',
  ML: 'ml',
  L: 'l',
  MIN: 'min',
  DAY: 'Tage',
  PCT: '%',
};

// Measures that describe an article, with their usual sign in both languages.
const measures: Record<string, string> = {
  KW: 'kW',
  HZ: 'Hz',
  MM2: 'mm²',
  NM: 'Nm',
  BAR: 'bar',
  CEL: '°C',
  LMIN: 'l/min',
  M3H: 'm³/h',
};

// Packs in the plural where German has another word for it.
const germanPacks: Record<string, string> = {
  SET: 'Sätze',
  PACK: 'Packungen',
  BOX: 'Schachteln',
  CASE: 'Kartons',
  ROLL: 'Rollen',
  PAL: 'Paletten',
};

/** `2 Kartons à 12 Stück`, `2 CASE of 12 EA`, `2 Rollen à 100 m`: what a
 * supplier packs. One pack holds what the line orders, so its content is left
 * out. */
export function formatPacks(
  locale: string,
  packed: {
    quantity: string;
    unit: string;
    piecesPerUnit: string;
    stockUnit: string;
  },
) {
  if (packed.quantity === '1') return formatQuantity(locale, '1', packed.unit);
  const german = locale.startsWith('de');
  const several = german ? germanPacks[packed.unit] : undefined;
  const packs = several
    ? `${formatDecimal(locale, packed.quantity)}\u00a0${several}`
    : formatQuantity(locale, packed.quantity, packed.unit);
  const pieces = formatQuantity(locale, packed.piecesPerUnit, packed.stockUnit);
  return `${packs} ${german ? 'à' : 'of'} ${pieces}`;
}

/** `1,234 EA`, `1.234 Stück` in German. */
export function formatQuantity(locale: string, value: string, unit?: string) {
  const amount = formatDecimal(locale, value);
  // A no-break space keeps the figure and its unit on one line; hours of a
  // service read as "2.5 h", a flat rate as "1 flat rate".
  return unit ? `${amount}\u00a0${unitName(locale, unit)}` : amount;
}

export function unitName(locale: string, unit: string) {
  const german = locale.startsWith('de');
  if (unit === 'H') return 'h';
  if (unit === 'LS') return german ? 'pauschal' : 'flat rate';
  if (unit === 'RPM') return german ? 'U/min' : 'rpm';
  return measures[unit] ?? ((german && germanUnits[unit]) || unit);
}

/** `EUR 1,234.50`: at least two decimals, and every digit the owner sent. */
export function formatMoney(locale: string, amount: string, currency = 'EUR') {
  return `${currency}\u00a0${formatDecimal(locale, amount, { min: 2 })}`;
}

/** Decimal text as whole digits and their power of ten. */
const digits = (value: string) => {
  const [whole = '0', fraction = ''] = value.split('.');
  return [BigInt(whole + fraction), 10n ** BigInt(fraction.length)] as const;
};

/** What a line costs, computed exactly and rounded once, half up, as Sales
 * does: `quantity × amount / per × (1 − discount / 100)`. */
export function lineTotal(
  quantity: string,
  price: { amount: string; per: string },
  discount: string,
) {
  const [pieces, piecesBase] = digits(quantity);
  const [amount, amountBase] = digits(price.amount);
  const [per, perBase] = digits(price.per);
  const [percent, percentBase] = digits(discount);
  // In cents: the 100 of the percentage and the 100 cents cancel out.
  const cents = pieces * amount * perBase * (100n * percentBase - percent);
  const base = piecesBase * amountBase * per * percentBase;
  const text = String((2n * cents + base) / (2n * base)).padStart(3, '0');
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
}

/** For narrow places: from 1,000 on, the cents are rounded away. */
export function formatShortMoney(
  locale: string,
  amount: string,
  currency = 'EUR',
) {
  const value = Number(amount);
  return Math.abs(value) < 1000
    ? formatMoney(locale, amount, currency)
    : `${currency}\u00a0${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)}`;
}

/** `EUR 10.50 / 100 EA`: a unit price with every decimal, per a basis
 * that is shown only when it is not 1. */
export function formatUnitPrice(
  locale: string,
  amount: string,
  per = '1',
  unit = 'EA',
  currency = 'EUR',
) {
  const price = formatMoney(locale, amount, currency);
  // A service is priced per hour, "EUR 95.00 / h", or as a flat rate; cable
  // per metre.
  if (per === '1') {
    if (unit === 'LS') return `${price}\u00a0${unitName(locale, unit)}`;
    return unit === 'EA' ? price : `${price} / ${unitName(locale, unit)}`;
  }
  return `${price} / ${formatQuantity(locale, per, unit)}`;
}

/** `12.5%` (`12,5 %` in German): a percentage the owner reports as text. */
export function formatPercent(locale: string, value: string) {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 4,
  }).format(Number(value) / 100);
}

/** A calendar date (`2027-01-12`) as that day, whatever the reader's zone. */
export function formatDate(locale: string, date: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "1 day" or "5 days". */
export function dayCount(
  days: number,
  locale: string,
  t: (key: Message) => string,
) {
  return t(days === 1 ? 'daysOne' : 'daysMany').replace(
    '{days}',
    new Intl.NumberFormat(locale).format(days),
  );
}

/** Validated calendar days, independent of the browser's zone and DST. */
export function deliveryDifference(
  requested: string,
  proposed: string,
  locale: string,
  t: (key: Message) => string,
) {
  const days = (Date.parse(proposed) - Date.parse(requested)) / 86_400_000;
  if (days === 0) return t('supplierConfirmationSameDay');
  if (days === 1) return t('supplierConfirmationOneDayLater');
  if (days === -1) return t('supplierConfirmationOneDayEarlier');
  return t(
    days > 0
      ? 'supplierConfirmationDaysLater'
      : 'supplierConfirmationDaysEarlier',
  ).replace('{days}', new Intl.NumberFormat(locale).format(Math.abs(days)));
}

/** A recorded instant in the reader's zone. */
export function formatInstant(locale: string, instant: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(instant));
}

/** From one recorded instant to a later one: "28.12.2026, 11:10 – 11:16". */
export function formatPeriod(locale: string, from: string, to: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).formatRange(new Date(from), new Date(to));
}

const pause = 15 * 60_000;
/** Neighbours with no longer pause than a quarter of an hour, as a machine
 * reports its pieces. `same` keeps apart what does not belong together. */
export function inARow<T>(
  items: readonly T[],
  at: (item: T) => string,
  same: (a: T, b: T) => boolean = () => true,
): T[][] {
  const runs: T[][] = [];
  for (const item of items) {
    const last = runs.at(-1)?.at(-1);
    if (
      last &&
      Math.abs(Date.parse(at(item)) - Date.parse(at(last))) <= pause &&
      same(last, item)
    )
      runs.at(-1)?.push(item);
    else runs.push([item]);
  }
  return runs;
}

/** The day of a recorded instant in the reader's zone. */
export function formatInstantDay(locale: string, instant: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
    new Date(instant),
  );
}

/** One symbol per meaning, the same in every list: `attention` for late,
 * overdue or at risk, `done` for confirmed, paid or completed, `pending` for
 * open or awaiting, `partial` for partly done, `stopped` for cancelled,
 * blocked or declined, `draft`, `shipped` and `expired`. */
export type StatusIcon =
  | 'attention'
  | 'done'
  | 'pending'
  | 'partial'
  | 'stopped'
  | 'draft'
  | 'shipped'
  | 'expired';

type Status = { label: Message; tone: Tone; icon?: StatusIcon };

/** Status words and tones for Sales, Procurement and Inventory records. */
export const statuses = {
  salesOrder: {
    draft: { label: 'salesStatusDraft', tone: 'neutral', icon: 'draft' },
    confirmed: {
      label: 'salesStatusConfirmed',
      tone: 'success',
      icon: 'done',
    },
    cancelled: {
      label: 'salesStatusCancelled',
      tone: 'warning',
      icon: 'stopped',
    },
  },
  quotation: {
    draft: { label: 'quotationStatusDraft', tone: 'neutral', icon: 'draft' },
    issued: {
      label: 'quotationStatusIssued',
      tone: 'warning',
      icon: 'pending',
    },
    accepted: {
      label: 'quotationStatusAccepted',
      tone: 'success',
      icon: 'done',
    },
    declined: {
      label: 'quotationStatusDeclined',
      tone: 'error',
      icon: 'stopped',
    },
    expired: {
      label: 'quotationStatusExpired',
      tone: 'neutral',
      icon: 'expired',
    },
  },
  serviceCase: {
    open: { label: 'serviceCaseOpen', tone: 'warning', icon: 'attention' },
    in_work: { label: 'serviceCaseInWork', tone: 'warning', icon: 'pending' },
    done: { label: 'serviceCaseDone', tone: 'success', icon: 'done' },
  },
  unitStage: {
    building: {
      label: 'unitStageBuilding',
      tone: 'warning',
      icon: 'partial',
    },
    in_house: { label: 'unitStageInHouse', tone: 'neutral', icon: 'done' },
    installed: { label: 'unitStageInstalled', tone: 'success', icon: 'done' },
    tool: { label: 'toolStage', tone: 'neutral', icon: 'done' },
    commissioning: {
      label: 'unitStageCommissioning',
      tone: 'warning',
      icon: 'pending',
    },
    in_warranty: {
      label: 'unitStageInWarranty',
      tone: 'success',
      icon: 'done',
    },
    warranty_over: { label: 'unitStageOver', tone: 'neutral', icon: 'expired' },
  },
  calculation: {
    in_work: { label: 'calculationInWork', tone: 'neutral', icon: 'draft' },
    offered: { label: 'calculationOffered', tone: 'warning', icon: 'partial' },
    issued: {
      label: 'quotationStatusIssued',
      tone: 'warning',
      icon: 'pending',
    },
    accepted: {
      label: 'quotationStatusAccepted',
      tone: 'success',
      icon: 'done',
    },
    declined: {
      label: 'quotationStatusDeclined',
      tone: 'error',
      icon: 'stopped',
    },
    expired: {
      label: 'quotationStatusExpired',
      tone: 'neutral',
      icon: 'expired',
    },
  },
  recurringInvoice: {
    due: { label: 'recurringDue', tone: 'warning', icon: 'attention' },
    active: { label: 'recurringActive', tone: 'success', icon: 'done' },
    ended: { label: 'recurringEnded', tone: 'neutral', icon: 'stopped' },
  },
  invoice: {
    open: { label: 'invoiceStatusOpen', tone: 'neutral', icon: 'pending' },
    partly_paid: {
      label: 'invoiceStatusPartlyPaid',
      tone: 'warning',
      icon: 'partial',
    },
    overdue: {
      label: 'invoiceStatusOverdue',
      tone: 'error',
      icon: 'attention',
    },
    paid: { label: 'invoiceStatusPaid', tone: 'success', icon: 'done' },
    cancelled: {
      label: 'invoiceStatusCancelled',
      tone: 'neutral',
      icon: 'stopped',
    },
  },
  supplierInvoice: {
    matched: { label: 'siStatusMatched', tone: 'neutral', icon: 'pending' },
    exception: {
      label: 'siStatusException',
      tone: 'warning',
      icon: 'attention',
    },
    approved: { label: 'siStatusApproved', tone: 'success', icon: 'done' },
    disputed: { label: 'siStatusDisputed', tone: 'error', icon: 'stopped' },
    paid: { label: 'siStatusPaid', tone: 'success', icon: 'done' },
  },
  purchaseOrder: {
    draft: { label: 'orderPurchasingDraft', tone: 'neutral', icon: 'draft' },
    issued: {
      label: 'orderPurchasingIssued',
      tone: 'neutral',
      icon: 'pending',
    },
    partly_received: {
      label: 'orderPurchasingPartlyReceived',
      tone: 'neutral',
      icon: 'partial',
    },
    received: {
      label: 'orderPurchasingReceived',
      tone: 'success',
      icon: 'done',
    },
    cancelled: {
      label: 'orderPurchasingCancelledState',
      tone: 'warning',
      icon: 'stopped',
    },
  },
  assembly: {
    open: { label: 'assemblyStateOpen', tone: 'neutral', icon: 'pending' },
    waiting: {
      label: 'assemblyStateWaiting',
      tone: 'warning',
      icon: 'pending',
    },
    ready: { label: 'assemblyStateReady', tone: 'success', icon: 'done' },
    started: {
      label: 'assemblyStateStarted',
      tone: 'neutral',
      icon: 'partial',
    },
    completed: {
      label: 'assemblyStateCompleted',
      tone: 'success',
      icon: 'done',
    },
    cancelled: {
      label: 'assemblyStateCancelled',
      tone: 'warning',
      icon: 'stopped',
    },
  },
  shipping: {
    not_shipped: {
      label: 'orderShippingNotShipped',
      tone: 'neutral',
      icon: 'pending',
    },
    partly_shipped: {
      label: 'orderShippingPartlyShipped',
      tone: 'neutral',
      icon: 'partial',
    },
    shipped: {
      label: 'orderShippingShipped',
      tone: 'neutral',
      icon: 'shipped',
    },
  },
} as const satisfies Record<string, Record<string, Status>>;

export type StatusKind = keyof typeof statuses;

/** The status of a record, or a neutral fallback for a state this UI does
 * not know yet. */
export function status<K extends StatusKind>(kind: K, state: string): Status {
  return (
    (statuses[kind] as Record<string, Status>)[state] ?? {
      label: Object.values(statuses[kind])[0].label,
      tone: 'neutral',
    }
  );
}

/** The formatters above in the reader's locale, for templates. */
@Injectable({ providedIn: 'root' })
export class Values {
  private readonly preferences = inject(Preferences);
  private readonly locale = this.preferences.locale;
  readonly t = this.preferences.t;
  readonly format = computed(() => {
    const locale = this.locale();
    return {
      decimal: (value: string, max = 20) =>
        formatDecimal(locale, value, { max }),
      quantity: (value: string, unit?: string) =>
        formatQuantity(locale, value, unit),
      /** As typed, never grouped: `1000` or `92.95`. */
      plain: (value: string) => quantityInput(value, locale),
      /** A figure where pieces go without saying: `4`, but `2.35 m`. */
      amount: (value: string | number, unit: string) =>
        formatQuantity(locale, `${value}`, unit === 'EA' ? undefined : unit),
      /** One part of a list: `4 × SPR-2005`, `2.35 m CABLE-10`. */
      partOf: (value: string | number, unit: string, part: string) =>
        unit === 'EA'
          ? `${formatQuantity(locale, `${value}`)} × ${part}`
          : `${formatQuantity(locale, `${value}`, unit)} ${part}`,
      /** `24 EA`, or `2 CASE of 12 EA (24 EA)` for a line in purchase units. */
      ordered: (
        quantity: string,
        unit: string,
        packed?: Parameters<typeof formatPacks>[1] | null,
      ) => {
        const count = formatQuantity(locale, quantity, unit);
        return packed ? `${formatPacks(locale, packed)} (${count})` : count;
      },
      /** Before an article's name: `24 EA ×`, but `2.35 m`. */
      of: (value: string | number, unit: string) =>
        formatQuantity(locale, `${value}`, unit) + (unit === 'EA' ? ' ×' : ''),
      /** `+2.35 m` or `-3 EA`: what a count found more or less. */
      signed: (value: string, unit?: string) =>
        (value.startsWith('-') || value === '0' ? '' : '+') +
        formatQuantity(locale, value, unit),
      unit: (unit: string) => unitName(locale, unit),
      money: (amount: string, currency?: string) =>
        formatMoney(locale, amount, currency),
      shortMoney: (amount: string, currency?: string) =>
        formatShortMoney(locale, amount, currency),
      unitPrice: (
        amount: string,
        per?: string,
        unit?: string,
        currency?: string,
      ) => formatUnitPrice(locale, amount, per, unit, currency),
      /** A price label, saying when the prices include VAT. */
      priceLabel: (label: Message, gross: boolean) =>
        gross ? `${this.t()(label)} ${this.t()('inclVat')}` : this.t()(label),
      percent: (value: string) => formatPercent(locale, value),
      date: (date: string) => formatDate(locale, date),
      instant: (instant: string) => formatInstant(locale, instant),
      period: (from: string, to: string) => formatPeriod(locale, from, to),
      instantDay: (instant: string) => formatInstantDay(locale, instant),
      status: (kind: StatusKind, state: string) =>
        this.t()(status(kind, state).label),
    };
  });
}
