import { DateField } from './date-field';
import { HlmRadioGroupImports } from '@spartan-ng/helm/radio-group';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RequiredFields } from './required-fields';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import {
  LucideCalendarRange,
  LucideChevronRight,
  LucideHash,
  LucideListChecks,
} from '@lucide/angular';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmStepperImports } from '@spartan-ng/helm/stepper';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import {
  overlaps,
  previewExport,
  startExport,
  type AccountCase,
  type Direction,
  type ExportFile,
  type ExportRun,
  type ExportSettings,
} from './open-items-api';
import { Preferences } from './preferences';
import { isTaxFree, taxCase, taxCaseLabels } from './tax-case';
import { Feedback } from './ui';
import { Values } from './values';

export const presets = [
  'lastMonth',
  'thisMonth',
  'lastQuarter',
  'custom',
] as const;
export type Preset = (typeof presets)[number];
const presetLabels = {
  lastMonth: 'taxExportPresetLastMonth',
  thisMonth: 'taxExportPresetThisMonth',
  lastQuarter: 'taxExportPresetLastQuarter',
  custom: 'taxExportPresetCustom',
} as const satisfies Record<Preset, Message>;
export const kindLabels = {
  receivable: 'taxExportReceivable',
  payable: 'taxExportPayable',
} as const satisfies Record<Direction, Message>;
const kindHelp = {
  receivable: 'taxExportReceivableHelp',
  payable: 'taxExportPayableHelp',
} as const satisfies Record<Direction, Message>;

type Translate = (key: Message) => string;
type Format = { date: (date: string) => string };
export const exportPeriod = (
  format: Format,
  run: { from: string; to: string },
) => `${format.date(run.from)} – ${format.date(run.to)}`;
/** The accessible name of a download button: file, kind and period. */
export const exportFileLabel = (
  t: Translate,
  format: Format,
  run: ExportRun,
  file: ExportFile,
) =>
  t(file === 'archive' ? 'taxExportZipLabel' : 'taxExportCsvLabel')
    .replace('{kind}', t(kindLabels[run.side]))
    .replace('{period}', exportPeriod(format, run));

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day));

/** The period of a preset, as of `today` (UTC, as the owners check it). */
export function presetPeriod(preset: Preset, today: string) {
  const [year, month] = today.split('-').map(Number);
  const index = month - 1;
  if (preset === 'thisMonth')
    return { from: iso(utc(year, index, 1)), to: today };
  if (preset === 'lastQuarter') {
    const start = Math.floor(index / 3) * 3 - 3;
    return {
      from: iso(utc(year, start, 1)),
      to: iso(utc(year, start + 3, 0)),
    };
  }
  return { from: iso(utc(year, index - 1, 1)), to: iso(utc(year, index, 0)) };
}

/** The owners accept a period within one calendar year that has ended. */
export const validPeriod = (from: string, to: string, today: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(from) &&
  /^\d{4}-\d{2}-\d{2}$/.test(to) &&
  from <= to &&
  to <= today &&
  from.slice(0, 4) === to.slice(0, 4);

type SideState =
  | { kind: 'done'; run: ExportRun }
  | { kind: 'overlap' }
  | { kind: 'failed'; message: Message };
type Overlap = 'skip_exported' | 'repeat';
/** The account of the customers or suppliers, beside those per tax case. */
const partner = 'partner';
type Accounts = Readonly<Record<string, string>>;
const listedInvoices = 3;

// Create one export run per chosen kind of invoices (core#805). Each
// owner logs its run; a period exported before needs the person's choice
// between only new invoices and all again.
@Component({
  selector: 'nabs-tax-advisor-export-dialog',
  imports: [
    DateField,
    HlmRadioGroupImports,
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmCheckbox,
    HlmCollapsibleImports,
    LucideChevronRight,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmStepperImports,
    ReactiveFormsModule,
  ],
  template: `
    <hlm-dialog #dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()('taxExportCreate') }}</h2>
          <p hlmDialogDescription>{{ t()('taxExportDialogHelp') }}</p>
        </hlm-dialog-header>
        <form
          id="tax-export-form"
          class="grid min-w-0 gap-4"
          [formGroup]="form"
          (submit)="$event.preventDefault(); next()"
        >
          <hlm-stepper
            [label]="t()('taxExportSteps')"
            [step]="step()"
            (selectedIndexChange)="step.set($event)"
          >
            <hlm-step
              [label]="t()('taxExportStepPeriod')"
              [icon]="icons.period"
              [completed]="step() > 0"
              [editable]="!busy() && !finished()"
            >
              <div class="grid gap-3 sm:grid-cols-3">
                <div class="grid gap-1.5">
                  <label hlmLabel for="tax-export-preset">{{
                    t()('taxExportPreset')
                  }}</label>
                  <hlm-native-select
                    selectId="tax-export-preset"
                    formControlName="preset"
                  >
                    @for (preset of presets; track preset) {
                      <option hlmNativeSelectOption [value]="preset">
                        {{ t()(presetLabels[preset]) }}
                      </option>
                    }
                  </hlm-native-select>
                </div>
                <div class="grid gap-1.5">
                  <label hlmLabel for="tax-export-from">{{
                    t()('taxExportFrom')
                  }}</label>
                  <nabs-date-field
                    inputId="tax-export-from"
                    [max]="today()"
                    formControlName="from"
                  />
                </div>
                <div class="grid gap-1.5">
                  <label hlmLabel for="tax-export-to">{{
                    t()('taxExportTo')
                  }}</label>
                  <nabs-date-field
                    inputId="tax-export-to"
                    [max]="today()"
                    formControlName="to"
                  />
                </div>
              </div>
              <fieldset class="m-0 grid gap-2 border-0 p-0">
                <legend class="mb-1 text-sm font-medium">
                  {{ t()('taxExportContents') }}
                </legend>
                @for (side of sides(); track side) {
                  <label hlmLabel class="items-start font-normal">
                    <hlm-checkbox
                      [checked]="chosen().includes(side)"
                      [disabled]="busy() || states().get(side)?.kind === 'done'"
                      (checkedChange)="toggle(side, $event)"
                    />
                    <span class="grid gap-0.5">
                      <span>{{ t()(kindLabels[side]) }}</span>
                      <span class="text-xs text-muted-foreground">{{
                        t()(kindHelp[side])
                      }}</span>
                    </span>
                  </label>
                }
              </fieldset>
            </hlm-step>
            <hlm-step
              [label]="t()('taxExportStepAccounts')"
              [icon]="icons.accounts"
              [completed]="step() > 1"
              [editable]="!busy() && !finished()"
            >
              @if (overlapping().length) {
                <fieldset
                  class="m-0 grid gap-2 rounded-md border border-solid border-border p-3"
                >
                  <legend class="px-1 text-sm font-medium">
                    {{ t()('taxExportOverlapChoice') }}
                  </legend>
                  @for (side of overlapping(); track side) {
                    <p class="m-0 text-sm text-muted-foreground">
                      {{ overlapText(side) }}
                    </p>
                  }
                  <hlm-radio-group
                    class="grid gap-2"
                    [value]="overlap()"
                    [disabled]="busy()"
                    (valueChange)="overlap.set($any($event))"
                  >
                    @for (choice of overlapChoices; track choice.value) {
                      <label
                        hlmLabel
                        class="m-0 flex items-center gap-2 text-sm font-normal leading-normal"
                      >
                        <hlm-radio [value]="choice.value">
                          <hlm-radio-indicator indicator />
                        </hlm-radio>
                        {{ t()(choice.label) }}
                      </label>
                    }
                  </hlm-radio-group>
                </fieldset>
              }
              <fieldset class="m-0 grid gap-2 border-0 p-0">
                <legend class="mb-1 text-sm font-medium">
                  {{ t()('taxExportNumbers') }}
                </legend>
                <div class="grid gap-3 sm:grid-cols-2">
                  <div class="grid gap-1.5">
                    <label hlmLabel for="tax-export-advisor">{{
                      t()('taxExportAdvisor')
                    }}</label>
                    <input
                      hlmInput
                      id="tax-export-advisor"
                      inputmode="numeric"
                      autocomplete="off"
                      maxlength="7"
                      formControlName="advisor"
                    />
                  </div>
                  <div class="grid gap-1.5">
                    <label hlmLabel for="tax-export-client">{{
                      t()('taxExportClient')
                    }}</label>
                    <input
                      hlmInput
                      id="tax-export-client"
                      inputmode="numeric"
                      autocomplete="off"
                      maxlength="5"
                      formControlName="client"
                    />
                  </div>
                </div>
                <p class="m-0 text-xs text-muted-foreground">
                  {{ t()('taxExportNumbersHelp') }}
                  @if (takenOver()) {
                    {{ t()('taxExportNumbersTaken') }}
                  }
                </p>
              </fieldset>
              @if (accountSides().length) {
                <div hlmCollapsible class="grid gap-1.5">
                  <button
                    hlmCollapsibleTrigger
                    type="button"
                    class="fold-trigger w-fit cursor-pointer"
                  >
                    <svg lucideChevronRight aria-hidden="true"></svg>
                    {{ t()('taxExportAccounts') }}
                  </button>
                  @for (gap of gaps(); track gap) {
                    <p class="m-0 text-sm" data-testid="tax-export-gap">
                      {{ gap }}
                    </p>
                  }
                  @if (gaps().length) {
                    <p class="m-0 text-xs text-muted-foreground">
                      {{ t()('taxExportNoAccountHelp') }}
                    </p>
                  }
                  <hlm-collapsible-content>
                    <div class="mt-2 grid gap-4">
                      @for (side of accountSides(); track side) {
                        <fieldset class="m-0 grid gap-2 border-0 p-0">
                          <legend class="mb-1 text-sm font-medium">
                            {{ t()(kindLabels[side]) }}
                          </legend>
                          <div class="grid gap-3 sm:grid-cols-2">
                            @for (field of fields(side); track field.key) {
                              @let id = 'tax-export-' + side + '-' + field.key;
                              <div class="grid gap-1.5">
                                <label hlmLabel [for]="id">{{
                                  field.label
                                }}</label>
                                <input
                                  hlmInput
                                  #account
                                  [id]="id"
                                  inputmode="numeric"
                                  autocomplete="off"
                                  maxlength="9"
                                  [disabled]="
                                    busy() ||
                                    states().get(side)?.kind === 'done'
                                  "
                                  [value]="accounts()[side][field.key] ?? ''"
                                  (input)="
                                    setAccount(side, field.key, account.value)
                                  "
                                />
                              </div>
                            }
                          </div>
                        </fieldset>
                      }
                      <p class="m-0 text-xs text-muted-foreground">
                        {{ t()('taxExportAccountsHelp') }}
                      </p>
                    </div>
                  </hlm-collapsible-content>
                </div>
              }
            </hlm-step>
            <hlm-step
              [label]="t()('taxExportStepCheck')"
              [icon]="icons.check"
              [completed]="false"
            >
              <dl class="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt class="text-muted-foreground">
                  {{ t()('taxExportPeriod') }}
                </dt>
                <dd class="m-0">{{ period() }}</dd>
                <dt class="text-muted-foreground">
                  {{ t()('taxExportKind') }}
                </dt>
                <dd class="m-0">
                  @for (side of chosen(); track side) {
                    <span class="block">{{ t()(kindLabels[side]) }}</span>
                  }
                </dd>
                @if (overlapping().length) {
                  <dt class="text-muted-foreground">
                    {{ t()('taxExportEarlier') }}
                  </dt>
                  <dd class="m-0">
                    @for (choice of overlapChoices; track choice.value) {
                      @if (choice.value === overlap()) {
                        {{ t()(choice.label) }}
                      }
                    }
                  </dd>
                }
              </dl>
              @for (gap of gaps(); track gap) {
                <p class="m-0 text-sm">{{ gap }}</p>
              }
              @for (side of sides(); track side) {
                @if (doneRun(side); as run) {
                  <div
                    class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-solid border-border p-3"
                  >
                    <p
                      class="m-0 min-w-0 flex-1 text-sm text-(--success)"
                      role="status"
                    >
                      {{ doneText(run) }}
                    </p>
                    <span class="flex gap-2">
                      <button
                        hlmBtn
                        type="button"
                        size="sm"
                        [attr.aria-label]="fileLabel(run, 'archive')"
                        (click)="downloaded.emit({ run, file: 'archive' })"
                      >
                        <nabs-action-icon action="download" />
                        {{ t()('taxExportZip') }}
                      </button>
                      <button
                        hlmBtn
                        type="button"
                        size="sm"
                        variant="outline"
                        [attr.aria-label]="fileLabel(run, 'booking-batch')"
                        (click)="
                          downloaded.emit({ run, file: 'booking-batch' })
                        "
                      >
                        <nabs-action-icon action="download" />
                        {{ t()('taxExportCsv') }}
                      </button>
                    </span>
                  </div>
                } @else if (failure(side); as message) {
                  <nabs-feedback
                    tone="error"
                    [message]="sideText(message, side)"
                  />
                }
              }
            </hlm-step>
          </hlm-stepper>
          <nabs-feedback
            [tone]="invalid() ? 'error' : 'neutral'"
            [message]="
              invalid() ? t()(invalid()!) : busy() ? t()('taxExportBusy') : ''
            "
          />
        </form>
        <hlm-dialog-footer>
          @if (finished()) {
            <button hlmBtn type="button" (click)="ctx.close()">
              <nabs-action-icon action="choose" />
              {{ t()('taxExportClose') }}
            </button>
          } @else {
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="busy()"
              (click)="ctx.close()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
            @if (step() > 0) {
              <button
                hlmBtn
                type="button"
                variant="outline"
                [disabled]="busy()"
                (click)="step.set(step() - 1)"
              >
                <nabs-action-icon action="back" />
                {{ t()('taxExportBack') }}
              </button>
            }
            <button
              hlmBtn
              type="submit"
              form="tax-export-form"
              [disabled]="busy()"
            >
              <nabs-action-icon [action]="step() < 2 ? 'next' : 'create'" />
              {{ t()(step() < 2 ? 'taxExportNext' : 'taxExportStart') }}
            </button>
          }
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class TaxAdvisorExportDialog {
  protected readonly icons = {
    period: LucideCalendarRange,
    accounts: LucideHash,
    check: LucideListChecks,
  };
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  private readonly dialog = viewChild<HlmDialog>('dialog');
  /** The kinds this person may export. */
  readonly sides = input.required<readonly Direction[]>();
  /** The loaded export log: earlier runs and the last settings. */
  readonly runs = input.required<readonly ExportRun[]>();
  readonly created = output<ExportRun>();
  readonly downloaded = output<{ run: ExportRun; file: ExportFile }>();
  protected readonly presets = presets;
  protected readonly presetLabels = presetLabels;
  protected readonly kindLabels = kindLabels;
  protected readonly kindHelp = kindHelp;
  protected readonly overlapChoices = [
    { value: 'skip_exported', label: 'taxExportOverlapSkip' },
    { value: 'repeat', label: 'taxExportOverlapRepeat' },
  ] as const satisfies readonly { value: Overlap; label: Message }[];
  protected readonly today = signal(iso(new Date()));
  protected readonly form = new FormGroup({
    preset: new FormControl<Preset>('lastMonth', { nonNullable: true }),
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true }),
    advisor: new FormControl('', { nonNullable: true }),
    client: new FormControl('', { nonNullable: true }),
  });
  protected readonly chosen = signal<Direction[]>([]);
  protected readonly states = signal(new Map<Direction, SideState>());
  protected readonly overlap = signal<Overlap>('skip_exported');
  protected readonly step = signal(0);
  private readonly dates = signal({ from: '', to: '' });
  protected readonly period = computed(() =>
    exportPeriod(this.format(), this.dates()),
  );
  /** Exported before, as the loaded log or the owner says. */
  protected readonly overlapping = computed(() =>
    this.chosen().filter((side) => {
      const state = this.states().get(side)?.kind;
      return (
        state !== 'done' && (state === 'overlap' || !!this.earlier(side).length)
      );
    }),
  );
  private earlier(side: Direction) {
    const { from, to } = this.dates();
    return this.runs().filter(
      (run) => run.side === side && overlaps(run, from, to),
    );
  }
  protected readonly invalid = signal<Message | null>(null);
  protected readonly busy = signal(false);
  protected readonly takenOver = signal(false);
  // One command per kind; a changed request gets a new one, a retry after
  // an unclear answer repeats it.
  private commands = new Map<Direction, string>();
  private lifetime = new AbortController();
  /** What the period needs an account for, per kind; empty until known. */
  private readonly cases = signal<
    Partial<Record<Direction, readonly AccountCase[]>>
  >({});
  private previewed = '';
  private previews = new AbortController();
  protected readonly accounts = signal<Record<Direction, Accounts>>({
    receivable: {},
    payable: {},
  });
  protected readonly accountSides = computed(() =>
    this.chosen().filter((side) => this.cases()[side]?.length),
  );
  /** The invoices whose account is still missing, one line per kind. */
  protected readonly gaps = computed(() =>
    this.accountSides().flatMap((side) => {
      const entered = this.accounts()[side];
      const numbers = new Set(
        (this.cases()[side] ?? [])
          .filter(({ key }) => !entered[key])
          .flatMap((entry) => entry.numbers),
      );
      if (!numbers.size) return [];
      const shown = [...numbers].slice(0, listedInvoices).join(', ');
      const more = numbers.size - listedInvoices;
      const t = this.t();
      return [
        t('taxExportNoAccount').replace(
          '{invoices}',
          more > 0
            ? t('taxExportNoAccountMore')
                .replace('{invoices}', shown)
                .replace('{count}', String(more))
            : shown,
        ),
      ];
    }),
  );
  protected readonly finished = computed(() => {
    const states = this.states();
    const chosen = this.chosen();
    return (
      chosen.length > 0 &&
      chosen.every((side) => states.get(side)?.kind === 'done')
    );
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.lifetime.abort();
      this.previews.abort();
    });
    this.form.controls.preset.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((preset) => {
        if (preset !== 'custom')
          this.form.patchValue(presetPeriod(preset, this.today()), {
            emitEvent: false,
          });
      });
    for (const field of ['from', 'to'] as const)
      this.form.controls[field].valueChanges
        .pipe(takeUntilDestroyed())
        .subscribe(() =>
          this.form.controls.preset.setValue('custom', { emitEvent: false }),
        );
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.invalid.set(null);
      this.reset();
      this.readDates();
      void this.preview();
    });
  }

  private readDates() {
    const { from, to } = this.form.getRawValue();
    this.dates.set({ from, to });
  }

  /** Asks what the period needs an account for. Without an answer the
   * dialog works as before; the export itself does not need it. */
  private async preview() {
    const { from, to } = this.form.getRawValue();
    const period = `${from}/${to}`;
    if (period === this.previewed) return;
    this.previewed = period;
    this.previews.abort();
    this.cases.set({});
    if (!validPeriod(from, to, this.today())) return;
    const { signal } = (this.previews = new AbortController());
    const headers = this.api.requestHeaders();
    await Promise.all(
      this.sides().map(async (side) => {
        const read = await previewExport(side, { from, to }, headers, signal);
        if (!signal.aborted && read.kind === 'ok')
          this.cases.update((all) => ({ ...all, [side]: read.value }));
      }),
    );
  }

  protected fields(side: Direction) {
    const t = this.t();
    const receivable = side === 'receivable';
    return [
      {
        key: partner,
        label: t(
          receivable ? 'taxExportPartnerReceivable' : 'taxExportPartnerPayable',
        ),
      },
      ...(this.cases()[side] ?? []).map(({ key }) => {
        // Cash discounts and progress invoices have accounts of their own.
        const [, kind, taxed] = /^(discount_|progress_)?(.*)$/.exec(key) ?? [];
        const free = taxCase(taxed);
        return {
          key,
          label: t(
            kind === 'discount_'
              ? 'taxExportDiscount'
              : kind === 'progress_'
                ? 'taxExportProgress'
                : receivable
                  ? 'taxExportRevenue'
                  : 'taxExportExpense',
          ).replace(
            '{case}',
            free && isTaxFree(free)
              ? t(taxCaseLabels[free])
              : t('taxExportRate').replace(
                  '{percent}',
                  this.format().percent(taxed ?? key),
                ),
          ),
        };
      }),
    ];
  }

  protected setAccount(side: Direction, key: string, value: string) {
    this.accounts.update((all) => ({
      ...all,
      [side]: { ...all[side], [key]: value.trim() },
    }));
    this.invalid.set(null);
    this.reset();
  }

  /** Opens with the given period, else last month, and every allowed
   * kind chosen. */
  open(period?: { from: string; to: string }) {
    const today = iso(new Date());
    this.today.set(today);
    const last = this.runs().find((run) => run.settings.advisor_number);
    const same = (preset: Preset) => {
      const other = presetPeriod(preset, today);
      return other.from === period?.from && other.to === period.to;
    };
    this.form.reset(
      {
        preset: period ? (presets.find(same) ?? 'custom') : 'lastMonth',
        ...(period ?? presetPeriod('lastMonth', today)),
        advisor: last?.settings.advisor_number ?? '',
        client: last?.settings.client_number ?? '',
      },
      { emitEvent: false },
    );
    this.readDates();
    this.step.set(0);
    this.takenOver.set(!!last);
    const entered = (side: Direction): Accounts => {
      const settings = this.lastSettings(side);
      return {
        ...settings.accounts,
        ...(settings.partner_account
          ? { [partner]: settings.partner_account }
          : {}),
      };
    };
    this.accounts.set({
      receivable: entered('receivable'),
      payable: entered('payable'),
    });
    this.previewed = '';
    void this.preview();
    this.chosen.set([...this.sides()]);
    this.invalid.set(null);
    this.reset();
    this.dialog()?.open();
  }

  private reset() {
    this.states.set(new Map());
    this.overlap.set('skip_exported');
    this.commands = new Map();
  }

  protected toggle(side: Direction, on: boolean) {
    this.chosen.update((list) =>
      on
        ? this.sides().filter((entry) => entry === side || list.includes(entry))
        : list.filter((entry) => entry !== side),
    );
    this.invalid.set(null);
  }

  private lastSettings(side: Direction): ExportSettings {
    return this.runs().find((run) => run.side === side)?.settings ?? {};
  }

  /** Earlier settings of this kind, with the numbers and accounts entered. */
  private settings(side: Direction): ExportSettings {
    const { advisor, client } = this.form.getRawValue();
    const {
      advisor_number: _advisor,
      client_number: _client,
      partner_account: _partner,
      accounts: _accounts,
      ...earlier
    } = this.lastSettings(side);
    const { [partner]: ours, ...accounts } = Object.fromEntries(
      Object.entries(this.accounts()[side]).filter(([, account]) => account),
    );
    // The batch says how long its accounts are; customers have one digit more.
    const length = Math.max(
      earlier.account_length ?? 4,
      (ours?.length ?? 0) - 1,
      ...Object.values(accounts).map((account) => account.length),
    );
    return {
      ...earlier,
      ...(length > 4 ? { account_length: Math.min(length, 8) } : {}),
      ...(Object.keys(accounts).length ? { accounts } : {}),
      ...(ours ? { partner_account: ours } : {}),
      ...(advisor.trim() ? { advisor_number: advisor.trim() } : {}),
      ...(client.trim() ? { client_number: client.trim() } : {}),
    };
  }

  /** On to the next step, or the export itself on the last one. */
  protected next() {
    if (this.busy() || this.finished()) return;
    const problem = this.problem();
    this.invalid.set(problem);
    if (problem) return;
    if (this.step() < 2) this.step.update((step) => step + 1);
    else void this.start();
  }

  private problem(): Message | null {
    const { from, to, advisor, client } = this.form.getRawValue();
    const chosen = this.chosen();
    if (!chosen.length) return 'taxExportChooseKind';
    if (!validPeriod(from, to, this.today())) return 'taxExportInvalidPeriod';
    if (this.step() === 0) return null;
    if (advisor.trim() && !/^[0-9]{4,7}$/.test(advisor.trim()))
      return 'taxExportInvalidAdvisor';
    if (client.trim() && !/^[0-9]{1,5}$/.test(client.trim()))
      return 'taxExportInvalidClient';
    return chosen.some((side) =>
      Object.values(this.accounts()[side]).some(
        (account) => account && !/^[0-9]{1,9}$/.test(account),
      ),
    )
      ? 'taxExportInvalidAccount'
      : null;
  }

  private async start() {
    const { from, to } = this.dates();
    const repeated = this.overlapping();
    this.busy.set(true);
    const signal = this.lifetime.signal;
    const headers = this.api.requestHeaders();
    for (const side of this.chosen()) {
      const before = this.states().get(side);
      if (before?.kind === 'done') continue;
      const command = this.commands.get(side) ?? crypto.randomUUID();
      this.commands.set(side, command);
      const result = await startExport(
        side,
        {
          commandId: command,
          from,
          to,
          settings: this.settings(side),
          overlap: repeated.includes(side) ? this.overlap() : undefined,
        },
        headers,
        signal,
      );
      if (signal.aborted) return;
      const state: SideState =
        result.kind === 'ok'
          ? { kind: 'done', run: result.value }
          : result.kind === 'conflict'
            ? { kind: 'overlap' }
            : {
                kind: 'failed',
                message:
                  result.kind === 'invalid'
                    ? 'taxExportNothing'
                    : result.kind === 'denied'
                      ? 'taxExportDenied'
                      : 'taxExportUnknown',
              };
      if (result.kind !== 'unknown' && result.kind !== 'missing')
        this.commands.delete(side);
      this.states.update((map) => new Map(map).set(side, state));
      if (result.kind === 'ok') this.created.emit(result.value);
    }
    this.busy.set(false);
    // Somebody else exported the period meanwhile: that is asked first.
    if ([...this.states().values()].some(({ kind }) => kind === 'overlap'))
      this.step.set(1);
  }

  protected sideText(message: Message, side: Direction) {
    return this.t()(message).replace('{kind}', this.t()(kindLabels[side]));
  }

  protected overlapText(side: Direction) {
    const earlier = this.earlier(side);
    const format = this.format();
    const runs = earlier
      .map((run) =>
        this.t()(
          run.createdBy ? 'taxExportOverlapRun' : 'taxExportOverlapRunUnnamed',
        )
          .replace('{period}', exportPeriod(format, run))
          .replace('{date}', format.instantDay(run.createdAt))
          .replace('{person}', run.createdBy ?? ''),
      )
      .join('; ');
    const text = this.sideText('taxExportOverlap', side);
    return runs ? text.replace('{runs}', runs) : text.replace(' ({runs})', '');
  }

  protected doneRun(side: Direction) {
    const state = this.states().get(side);
    return state?.kind === 'done' ? state.run : null;
  }

  protected failure(side: Direction) {
    const state = this.states().get(side);
    return state?.kind === 'failed' ? state.message : null;
  }

  protected doneText(run: ExportRun) {
    return this.sideText(
      run.invoiceCount === 1 ? 'taxExportDoneOne' : 'taxExportDone',
      run.side,
    ).replace('{count}', String(run.invoiceCount));
  }

  protected fileLabel(run: ExportRun, file: ExportFile) {
    return exportFileLabel(this.t(), this.format(), run, file);
  }
}
