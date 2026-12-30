import {
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { DateField, isoDay } from './date-field';
import { focusField } from './entry-problem';
import { Lookup, type LookupHit } from './lookup';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback } from './ui';
import { WorkingTime } from './working-time';
import {
  clock,
  lasting,
  parseMinutes,
  sameWork,
  workKey,
  workName,
  type WorkSubject,
} from './working-time-api';
import { WorkFinder } from './working-time-orders';
import { WorkStepSelect } from './working-time-step';

const hit = (value: WorkSubject): LookupHit<WorkSubject> => ({
  key: workKey(value),
  label: workName(value),
  detail: value.number ? value.label : '',
  value,
});

/** What is corrected: an entry, or the work that runs now. */
export interface WorkToCorrect {
  id: string;
  subject: WorkSubject;
  day: string;
  minutes: number | null;
  note: string | null;
  revision: number;
}

/** Corrects what was recorded, or the work that runs now. */
@Component({
  selector: 'nabs-working-time-form',
  imports: [
    ActionIcon,
    DateField,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    Lookup,
    ReactiveFormsModule,
    WorkStepSelect,
  ],
  template: `
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>
            {{ t()('workingTimeEdit') }}
          </h2>
          @if (item() && item()?.minutes === null) {
            <p hlmDialogDescription>{{ t()('workingTimeOpenHint') }}</p>
          }
        </hlm-dialog-header>
        <form
          id="working-time-form"
          class="grid gap-3"
          (submit)="$event.preventDefault(); save()"
        >
          <div class="grid gap-1.5">
            <label hlmLabel for="working-time-what">{{
              t()('workingTimeOn')
            }}</label>
            <nabs-lookup
              inputId="working-time-what"
              [placeholder]="t()('workingTimeWhatHint')"
              [required]="true"
              [search]="search"
              [empty]="t()('workingTimeNothing')"
              [(value)]="what"
            />
          </div>
          @if (what()?.value; as order) {
            <nabs-work-step-select
              inputId="working-time-step"
              [order]="order"
              [(step)]="step"
            />
          }
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="grid content-start gap-1.5">
              <label hlmLabel for="working-time-duration">{{
                t()('workingTimeDuration')
              }}</label>
              <input
                hlmInput
                id="working-time-duration"
                autocomplete="off"
                maxlength="16"
                required
                aria-describedby="working-time-duration-hint"
                [attr.aria-invalid]="!!said() && read() === null"
                [formControl]="duration"
              />
              <small
                id="working-time-duration-hint"
                class="text-muted-foreground"
                >{{
                  read() ? lasting(read()!) : t()('workingTimeDurationHint')
                }}</small
              >
            </div>
            <div class="grid content-start gap-1.5">
              <label hlmLabel for="working-time-day">{{
                t()('workingTimeDay')
              }}</label>
              <nabs-date-field
                inputId="working-time-day"
                [max]="today()"
                [formControl]="day"
              />
            </div>
          </div>
          <div class="grid gap-1.5">
            <label hlmLabel for="working-time-note">{{
              t()('workingTimeNote')
            }}</label>
            <input
              hlmInput
              id="working-time-note"
              autocomplete="off"
              maxlength="200"
              [formControl]="note"
            />
          </div>
        </form>
        @if (problem(); as text) {
          <nabs-feedback tone="error" [message]="t()(text)" />
        }
        <hlm-dialog-footer>
          <button
            hlmBtn
            type="button"
            variant="outline"
            class="sm:me-auto"
            [disabled]="busy()"
            (click)="remove()"
          >
            <nabs-action-icon action="delete" />
            {{ t()('workingTimeRemove') }}
          </button>
          <button
            hlmBtn
            type="submit"
            form="working-time-form"
            [disabled]="busy()"
          >
            <nabs-action-icon action="save" />
            {{ t()('workingTimeSave') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class WorkingTimeForm {
  private readonly work = inject(WorkingTime);
  private readonly dialog = viewChild.required(HlmDialog);
  protected readonly t = inject(Preferences).t;
  protected readonly lasting = lasting;
  protected readonly item = signal<WorkToCorrect | null>(null);
  protected readonly busy = signal(false);
  protected readonly problem = signal<Message | null>(null);
  protected readonly what = signal<LookupHit<WorkSubject> | null>(null);
  /** Another order has other steps. */
  protected readonly step = linkedSignal(() => this.what()?.value.step);
  private readonly finder = inject(WorkFinder);
  protected readonly search = async (text: string, signal: AbortSignal) =>
    (await this.finder.find(text, signal)).map(hit);
  protected readonly duration = new FormControl('', { nonNullable: true });
  protected readonly day = new FormControl('', { nonNullable: true });
  /** The last day to record, in the person's own time zone. */
  protected readonly today = signal('');
  protected readonly note = new FormControl('', { nonNullable: true });
  protected readonly said = toSignal(this.duration.valueChanges, {
    initialValue: '',
  });
  protected readonly read = computed(() => parseMinutes(this.said()));

  open(item: WorkToCorrect) {
    this.item.set(item);
    this.today.set(isoDay(new Date()));
    this.problem.set(null);
    this.what.set(hit(item.subject));
    this.duration.setValue(item.minutes ? clock(item.minutes) : '');
    this.day.setValue(item.day);
    this.note.setValue(item.note ?? '');
    this.dialog().open();
  }

  protected save() {
    if (this.busy()) return;
    const item = this.item();
    const minutes = this.read();
    const what = this.what()?.value;
    const day = this.day.value;
    const note = this.note.value.trim();
    if (!item) return;
    if (!what) return this.wrong('what', 'workingTimeWhatMissing');
    if (!minutes) return this.wrong('duration', 'workingTimeInvalid');
    if (!day || this.day.invalid)
      return this.wrong('day', 'workingTimeInvalid');
    if (day !== item.day && day > isoDay(new Date()))
      return this.wrong('day', 'workingTimeFuture');
    const now = { ...what, step: this.step() };
    const subject =
      workKey(now) === workKey(item.subject) ? null : sameWork(now);
    const change = {
      ...(subject ? { subject } : {}),
      ...(day === item.day ? {} : { day }),
      ...(minutes === item.minutes ? {} : { minutes }),
      ...(note === (item.note ?? '') ? {} : { note }),
    };
    if (!Object.keys(change).length) return this.dialog().close();
    return void this.send(this.work.correct(item, change));
  }

  private wrong(field: string, why: Message) {
    this.problem.set(why);
    focusField(`working-time-${field}`);
  }

  protected remove() {
    const item = this.item();
    if (item) void this.send(this.work.correct(item, { minutes: 0 }));
  }

  private async send(write: Promise<Message | null>) {
    this.busy.set(true);
    this.problem.set(null);
    const problem = await write;
    this.busy.set(false);
    this.problem.set(problem);
    if (!problem) this.dialog().close();
  }
}
