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
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { DateField, isoDay } from './date-field';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback } from './ui';
import { Values } from './values';
import {
  reportStandstill,
  workProblem,
  workloadGrants,
  type Standstill,
  type Workload,
} from './workload-api';

/** The next day from Monday to Friday. */
function nextWorkingDay(from: Date) {
  const day = new Date(from);
  do day.setDate(day.getDate() + 1);
  while (day.getDay() % 6 === 0);
  return isoDay(day);
}

/** Says that a machine of a group stands still, until when, and that it runs
 * again. One standstill, or none to report a new one. */
@Component({
  selector: 'nabs-machine-standstill',
  imports: [
    ActionIcon,
    DateField,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    ReactiveFormsModule,
  ],
  template: `
    @if (mayWrite()) {
      <button
        hlmBtn
        type="button"
        aria-haspopup="dialog"
        [variant]="own() ? 'secondary' : 'ghost'"
        [size]="own() ? 'sm' : 'icon-sm'"
        [class]="
          own()
            ? 'h-auto min-h-6 justify-start px-2 py-0.5 text-start text-xs font-normal whitespace-normal'
            : ''
        "
        [attr.aria-label]="label() + ' · ' + group().name"
        [title]="own() ? '' : label()"
        (click)="start()"
      >
        <nabs-action-icon [action]="own() ? 'warning' : 'pause'" />
        @if (own()) {
          {{ label() }}
        }
      </button>
      <hlm-dialog>
        <hlm-dialog-content
          *hlmDialogPortal="let ctx"
          class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
          [closeLabel]="t()('shellClose')"
        >
          <hlm-dialog-header>
            <h2 hlmDialogTitle>
              {{ t()('standstillReport') }} · {{ group().name }}
            </h2>
            <p hlmDialogDescription>{{ t()('standstillHint') }}</p>
          </hlm-dialog-header>
          <form
            class="grid gap-4"
            [formGroup]="form"
            (submit)="$event.preventDefault(); save()"
          >
            @if (group().machines > 1) {
              <div class="grid gap-1.5">
                <label hlmLabel for="standstill-machines">{{
                  t()('standstillMachines').replace(
                    '{count}',
                    '' + group().machines
                  )
                }}</label>
                <input
                  hlmInput
                  id="standstill-machines"
                  inputmode="numeric"
                  autocomplete="off"
                  class="max-w-24"
                  formControlName="machines"
                />
              </div>
            }
            <div class="grid gap-1.5">
              <label hlmLabel for="standstill-since">{{
                t()('standstillSince')
              }}</label>
              <nabs-date-field
                inputId="standstill-since"
                [max]="today"
                formControlName="since"
              />
            </div>
            <div class="grid gap-1.5">
              <label hlmLabel for="standstill-until">{{
                t()('standstillUntil')
              }}</label>
              <nabs-date-field
                inputId="standstill-until"
                formControlName="until"
              />
            </div>
            <div class="grid gap-1.5">
              <label hlmLabel for="standstill-reason">{{
                t()('standstillReason')
              }}</label>
              <input
                hlmInput
                id="standstill-reason"
                maxlength="80"
                autocomplete="off"
                formControlName="reason"
              />
            </div>
            <nabs-feedback
              tone="error"
              [message]="problem() ? t()(problem()!) : ''"
            />
            <hlm-dialog-footer>
              @if (own()) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  [disabled]="busy()"
                  (click)="end()"
                >
                  <nabs-action-icon action="play" />
                  {{ t()('standstillEnd') }}
                </button>
              }
              <button hlmBtn type="submit" [disabled]="busy()">
                <nabs-action-icon action="save" />
                {{ t()('standstillSave') }}
              </button>
            </hlm-dialog-footer>
          </form>
        </hlm-dialog-content>
      </hlm-dialog>
    } @else if (own()) {
      <span class="inline-flex items-center gap-1 text-xs font-normal">
        <nabs-action-icon action="warning" />
        {{ label() }}
      </span>
    }
    @if (own()?.reason; as reason) {
      <span class="block text-xs font-normal text-muted-foreground">{{
        reason
      }}</span>
    }
  `,
})
export class MachineStandstill {
  readonly group = input.required<Workload['groups'][number]>();
  readonly own = input<Standstill>();
  /** Saved: the weeks have to be read again. */
  readonly changed = output();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  protected readonly mayWrite = computed(
    () => !!this.api.grant()?.permissions.includes(workloadGrants.write),
  );
  protected readonly today = isoDay(new Date());
  private readonly dialog = viewChild(HlmDialog);
  protected readonly busy = signal(false);
  protected readonly problem = signal<Message | null>(null);
  protected readonly form = new FormGroup({
    machines: new FormControl('1', { nonNullable: true }),
    since: new FormControl('', { nonNullable: true }),
    until: new FormControl('', { nonNullable: true }),
    reason: new FormControl('', { nonNullable: true }),
  });
  /** A report sent again stays the same one. */
  private id = '';
  private readonly closed = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.closed.abort());
  }

  /** "Stands since 29 Dec", with the number where there are several. */
  protected readonly label = computed(() => {
    const own = this.own();
    if (!own) return this.t()('standstillReport');
    return this.t()(
      this.group().machines > 1 ? 'standstillSomeSince' : 'standstillOneSince',
    )
      .replace('{count}', String(own.machines))
      .replace('{date}', this.format().date(own.since));
  });

  protected start() {
    const own = this.own();
    const next = nextWorkingDay(new Date());
    this.id = own?.id ?? crypto.randomUUID();
    this.problem.set(null);
    this.form.reset({
      machines: String(own?.machines ?? 1),
      since: own?.since ?? this.today,
      until: own && own.until > this.today ? own.until : next,
      reason: own?.reason ?? '',
    });
    this.dialog()?.open();
  }

  protected save() {
    const { machines, since, until, reason } = this.form.getRawValue();
    this.problem.set(null);
    const count = /^[1-9]\d?$/.test(machines.trim()) ? Number(machines) : 0;
    if (!count || count > this.group().machines)
      return this.problem.set('standstillMachinesInvalid');
    if (
      !since ||
      !until ||
      this.form.invalid ||
      since > this.today ||
      until <= this.today
    )
      return this.problem.set('standstillDaysInvalid');
    return this.send({
      machines: count,
      since,
      until,
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
  }

  protected end() {
    const own = this.own();
    if (!own) return;
    const { machines, since, until, reason } = own;
    void this.send({
      machines,
      since,
      until,
      ...(reason ? { reason } : {}),
      ended: this.today,
    });
  }

  private async send(report: Parameters<typeof reportStandstill>[2]) {
    if (this.busy()) return;
    this.busy.set(true);
    const saved = await reportStandstill(this.group().id, this.id, report, {
      headers: this.api.requestHeaders(),
      signal: this.closed.signal,
    });
    if (this.closed.signal.aborted) return;
    this.busy.set(false);
    if (saved.kind !== 'ok') return this.problem.set(workProblem(saved.kind));
    this.dialog()?.close();
    this.changed.emit();
  }
}
