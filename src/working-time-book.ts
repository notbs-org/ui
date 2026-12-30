import {
  Component,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { ActionIcon } from './action-icon';
import { isoDay } from './date-field';
import { focusField } from './entry-problem';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback } from './ui';
import { WorkingTime } from './working-time';
import {
  lasting,
  parseMinutes,
  workName,
  type WorkStep,
  type WorkSubject,
} from './working-time-api';
import { WorkBadge } from './working-time-badge';
import { WorkFacts } from './working-time-facts';
import { WorkStepSelect } from './working-time-step';

/** How long on this day? One click records it. */
@Component({
  selector: 'nabs-working-time-book',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmSeparator,
    ReactiveFormsModule,
    WorkBadge,
    WorkFacts,
    WorkStepSelect,
  ],
  template: `
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        @if (subject(); as work) {
          <div class="flex items-center gap-3 pe-8">
            <nabs-work-badge class="size-10" [kind]="work.kind" />
            <div class="min-w-0">
              <h2 hlmDialogTitle class="[overflow-wrap:anywhere]">
                {{ name(work) }}
                @if (work.number && work.label) {
                  <span class="font-normal">· {{ work.label }}</span>
                }
              </h2>
              <p hlmDialogDescription>{{ dayName() }}</p>
            </div>
          </div>
          <nabs-work-step-select
            inputId="working-time-book-step"
            [order]="work"
            [(step)]="step"
          />
          <div class="grid grid-cols-3 gap-2">
            @for (hours of offered; track hours) {
              <button
                hlmBtn
                type="button"
                variant="secondary"
                class="h-14 text-lg font-bold"
                [disabled]="busy()"
                (click)="save(hours * 60)"
              >
                {{ hours }} h
              </button>
            }
          </div>
          <form
            class="grid gap-1.5"
            (submit)="$event.preventDefault(); save(read())"
          >
            <div class="flex gap-2">
              <input
                hlmInput
                id="working-time-other"
                class="min-w-0 flex-1"
                autocomplete="off"
                maxlength="16"
                [attr.aria-label]="t()('workingTimeOther')"
                [attr.aria-invalid]="!!said() && read() === null"
                [placeholder]="t()('workingTimeOther')"
                [formControl]="duration"
              />
              <button hlmBtn type="submit" [disabled]="busy()">
                <nabs-action-icon action="choose" />
                {{ read() ? lasting(read()!) : t()('workingTimeSave') }}
              </button>
            </div>
          </form>
          @if (today()) {
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="busy()"
              (click)="start()"
            >
              <nabs-action-icon action="play" />
              {{ t()('workingTimeFromNow') }}
            </button>
          }
          @if (problem(); as text) {
            <nabs-feedback tone="error" [message]="t()(text)" />
          }
          @if (work.id && work.kind !== 'other') {
            <div hlmSeparator></div>
            <nabs-work-facts [subject]="work" [full]="true" />
          }
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class WorkingTimeBook {
  readonly done = output<void>();
  private readonly work = inject(WorkingTime);
  private readonly dialog = viewChild.required(HlmDialog);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly lasting = lasting;
  protected readonly name = workName;
  protected readonly offered = [2, 4, 8];
  protected readonly subject = signal<WorkSubject | null>(null);
  protected readonly step = signal<WorkStep | undefined>(undefined);
  private readonly day = signal('');
  protected readonly today = computed(() => this.day() === isoDay(new Date()));
  protected readonly dayName = computed(() =>
    this.day()
      ? new Intl.DateTimeFormat(this.preferences.locale(), {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        }).format(new Date(`${this.day()}T12:00:00`))
      : '',
  );
  protected readonly busy = signal(false);
  protected readonly problem = signal<Message | null>(null);
  protected readonly duration = new FormControl('', { nonNullable: true });
  protected readonly said = toSignal(this.duration.valueChanges, {
    initialValue: '',
  });
  protected readonly read = computed(() => parseMinutes(this.said()));
  /** Of the entry, kept while its outcome is open. */
  private id = '';

  open(subject: WorkSubject, day: string) {
    this.id = crypto.randomUUID();
    this.subject.set(subject);
    this.step.set(subject.step);
    this.day.set(day);
    this.duration.setValue('');
    this.problem.set(null);
    this.dialog().open();
  }

  protected save(minutes: number | null) {
    const subject = this.subject();
    if (!subject || this.busy()) return;
    if (!minutes) {
      this.problem.set('workingTimeInvalid');
      return focusField('working-time-other');
    }
    void this.send(
      this.work.add({
        id: this.id,
        subject: { ...subject, step: this.step() },
        day: this.day(),
        minutes,
      }),
    );
  }

  protected start() {
    const subject = this.subject();
    if (subject && !this.busy())
      void this.send(this.work.start({ ...subject, step: this.step() }));
  }

  private async send(write: Promise<Message | null>) {
    this.busy.set(true);
    this.problem.set(null);
    const problem = await write;
    this.busy.set(false);
    this.problem.set(problem);
    if (problem) return;
    this.dialog().close();
    this.done.emit();
  }
}
