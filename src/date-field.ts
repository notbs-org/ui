import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  forwardRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  type ControlValueAccessor,
  type ValidationErrors,
  type Validator,
} from '@angular/forms';
import { BrnCalendarI18nService } from '@spartan-ng/brain/calendar';
import {
  HlmDatePickerImports,
  provideHlmDatePickerConfig,
} from '@spartan-ng/helm/date-picker';
import { Preferences } from './preferences';

/** `YYYY-MM-DD` for a local calendar day. */
export function isoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `24`, `2412`, `241226` or `24122026` in the order of the language, day or
 * year first. What is left out is the current month and year. */
function digitParts(digits: string, dayFirst: boolean) {
  const now = new Date();
  const century = digits.length === 6 ? 2000 : 0;
  const yearDigits = digits.length - 4;
  const [year, rest] = dayFirst
    ? [digits.slice(4), digits.slice(0, 4)]
    : [digits.slice(0, yearDigits), digits.slice(yearDigits)];
  if (digits.length <= 2)
    return [now.getFullYear(), now.getMonth() + 1, +digits];
  if (digits.length === 4)
    return dayFirst
      ? [now.getFullYear(), +digits.slice(2), +digits.slice(0, 2)]
      : [now.getFullYear(), +digits.slice(0, 2), +digits.slice(2)];
  return dayFirst
    ? [century + +year, +rest.slice(2), +rest.slice(0, 2)]
    : [century + +year, +rest.slice(0, 2), +rest.slice(2)];
}

/** A calendar day from `2027-01-31`, `31.01.2027`, `31.1.27` or `01/31/2027`,
 * or null; digits alone also do, so a day is typed on the number pad. `03/04/2027` is March to some and April to others, so it is not
 * read but asked for again. */
export function parseDay(text: string): Date | null {
  const value = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(value);
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  let [year, month, day] = [NaN, NaN, NaN];
  if (/^(\d{1,2}|\d{4}|\d{6}|\d{8})$/.test(value))
    [year, month, day] = digitParts(value, format === germanDay);
  else if (iso) [year, month, day] = [+iso[1], +iso[2], +iso[3]];
  else if (dotted)
    [year, month, day] = [
      +dotted[3] + (dotted[3].length === 2 ? 2000 : 0),
      +dotted[2],
      +dotted[1],
    ];
  else if (slashed) {
    const [first, second] = [+slashed[1], +slashed[2]];
    if (first === second || second > 12)
      [year, month, day] = [+slashed[3], first, second];
    else if (first > 12) [year, month, day] = [+slashed[3], second, first];
  }
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null;
}

const germanDay = (date: Date) =>
  `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`;

/**
 * A date as the forms keep it (`YYYY-MM-DD`), entered with the spartan Date
 * Picker: type it in or pick it in the calendar. What cannot be read is said
 * and makes the control invalid, never dropped in silence.
 */
@Component({
  selector: 'nabs-date-field',
  imports: [HlmDatePickerImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DateField),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => DateField),
      multi: true,
    },
    provideHlmDatePickerConfig<Date>({
      autoCloseOnSelect: true,
      formatDate: (date) => format(date),
      formatInputDate: (date) => format(date),
      parseDate: parseDay,
    }),
  ],
  host: {
    class: 'block',
    '(input)': 'typed($event)',
    '(focusout)': 'checked()',
    '(keydown.enter)': 'checked()',
  },
  template: `
    <hlm-date-picker
      [date]="date()"
      [minDate]="minDate()"
      [maxDate]="maxDate()"
      [disabled]="disabledState()"
      (dateChange)="choose($event)"
    >
      <hlm-date-picker-input
        [inputId]="inputId()"
        [placeholder]="t()('datePlaceholder')"
        [aria-label]="ariaLabel()"
        [aria-describedby]="describedby()"
        [forceInvalid]="invalid() || unreadable()"
        [calendarAriaLabel]="t()('dateOpenCalendar')"
        [clearAriaLabel]="t()('dateClear')"
      />
    </hlm-date-picker>
    @if (unreadable()) {
      <p
        class="text-destructive m-0 mt-1 text-sm"
        role="alert"
        [id]="inputId() + '-unreadable'"
      >
        {{ t()(missingDay() ? 'dateMissing' : 'dateInvalid') }}
      </p>
    }
  `,
})
export class DateField implements ControlValueAccessor, Validator {
  protected readonly t = inject(Preferences).t;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private static next = 0;
  readonly inputId = input(`nabs-date-${DateField.next++}`);
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null, { alias: 'aria-label' });
  readonly ariaDescribedby = input<string | null>(null, {
    alias: 'aria-describedby',
  });
  readonly required = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly invalid = input(false, { transform: booleanAttribute });

  /** Something is typed that is no day. */
  protected readonly unreadable = signal(false);
  /** It reads like a day, but the calendar has none: 31.02.2027. */
  protected readonly missingDay = signal(false);
  protected readonly describedby = computed(
    () =>
      [
        this.unreadable() ? `${this.inputId()}-unreadable` : '',
        this.ariaDescribedby(),
      ]
        .filter(Boolean)
        .join(' ') || null,
  );
  private readonly value = signal('');
  private readonly disabledByForm = signal(false);
  protected readonly disabledState = computed(
    () => this.disabled() || this.disabledByForm(),
  );
  protected readonly date = computed(() => parseDay(this.value()) ?? undefined);
  protected readonly minDate = computed(() => day(this.min()));
  protected readonly maxDate = computed(() => day(this.max()));
  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private onValidity: () => void = () => undefined;

  constructor() {
    const preferences = inject(Preferences);
    const calendar = inject(BrnCalendarI18nService);
    effect(() => {
      const locale = preferences.locale() === 'de' ? 'de-DE' : 'en-GB';
      const t = preferences.t();
      untracked(() =>
        calendar.use({
          firstDayOfWeek: () => 1,
          formatWeekdayName: (index) =>
            new Date(2024, 0, 7 + index).toLocaleDateString(locale, {
              weekday: 'short',
            }),
          labelWeekday: (index) =>
            new Date(2024, 0, 7 + index).toLocaleDateString(locale, {
              weekday: 'long',
            }),
          formatHeader: (month, year) =>
            new Date(year, month).toLocaleDateString(locale, {
              month: 'long',
              year: 'numeric',
            }),
          labelPrevious: () => t('datePreviousMonth'),
          labelNext: () => t('dateNextMonth'),
        }),
      );
      format = preferences.locale() === 'de' ? germanDay : isoDay;
    });
    // Forms find required fields by the native attribute of the text input.
    afterRenderEffect(() => {
      const required = this.required();
      const field = this.host.nativeElement.querySelector('input');
      if (field) field.required = required;
    });
  }

  // A completely typed day counts at once, not only on blur or Enter.
  protected typed(event: Event) {
    this.unreadable.set(false);
    this.onValidity();
    const text = (event.target as HTMLInputElement).value.trim();
    if (!/^(\d{4}-\d{2}-\d{2}|\d{1,2}([./])\d{1,2}\2\d{4})$/.test(text)) return;
    const date = parseDay(text);
    if (!date) return;
    // Like a native date input, typing reports even an unchanged day.
    this.value.set(isoDay(date));
    this.onChange(isoDay(date));
  }

  protected checked() {
    const field = this.host.nativeElement.querySelector('input');
    const text = field?.value.trim() ?? '';
    this.unreadable.set(!!text && !parseDay(text));
    this.missingDay.set(
      /^(\d{1,2}\.\d{1,2}\.(\d{4}|\d{2})|\d{4}-\d{1,2}-\d{1,2}|\d{6}|\d{8})$/.test(
        text,
      ),
    );
    this.onValidity();
  }

  validate(): ValidationErrors | null {
    return this.unreadable() ? { dateInvalid: true } : null;
  }
  registerOnValidatorChange(fn: () => void): void {
    this.onValidity = fn;
  }

  protected choose(date: Date | null) {
    const value = date ? isoDay(date) : '';
    if (value === this.value()) return;
    this.value.set(value);
    this.onChange(value);
    this.onTouched();
  }

  writeValue(value: string | null): void {
    this.value.set(value ?? '');
    this.unreadable.set(false);
  }
  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabledByForm.set(disabled);
  }
}

let format: (date: Date) => string = isoDay;

function day(value: string | null) {
  return value ? (parseDay(value) ?? undefined) : undefined;
}
