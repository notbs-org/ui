import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { ActionIcon } from './action-icon';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback } from './ui';
import { WorkingTime } from './working-time';
import {
  clock,
  workAbout,
  workKey,
  workLink,
  workName,
  type WorkSubject,
} from './working-time-api';
import { workFound } from './working-time-orders';

/** What runs now, and what else to work on: a number, a customer's order with
 * a click, or something from before. */
@Component({
  selector: 'nabs-working-time-switch',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmInput,
    HlmLabel,
    HlmSeparator,
    ReactiveFormsModule,
    RouterLink,
  ],
  host: { class: 'grid gap-3' },
  template: `
    @if (work.running(); as now) {
      <div class="grid gap-2">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 [overflow-wrap:anywhere]">
            @if (link(now.subject); as route) {
              <a
                class="font-semibold"
                [routerLink]="route"
                (click)="done.emit()"
                >{{ name(now.subject) }}</a
              >
            } @else {
              <span class="font-semibold">{{ name(now.subject) }}</span>
            }
            @if (about(now.subject); as text) {
              <span class="block text-sm">{{ text }}</span>
            }
            <span class="block text-sm text-muted-foreground">{{
              since()
            }}</span>
          </div>
          <strong class="text-xl tabular-nums">{{
            clock(work.minutes())
          }}</strong>
        </div>
        <button
          hlmBtn
          type="button"
          class="justify-self-start"
          [disabled]="busy()"
          [title]="t()('workingTimeStopHint')"
          (click)="stop()"
        >
          <nabs-action-icon action="pause" />
          {{ t()('workingTimeStop') }}
        </button>
      </div>
      <div hlmSeparator></div>
    }
    <form class="grid gap-1.5" (submit)="$event.preventDefault(); begin()">
      <label hlmLabel [for]="inputId()">{{ t()('workingTimeWhat') }}</label>
      <div class="flex gap-2">
        <input
          hlmInput
          [id]="inputId()"
          class="min-w-0 flex-1"
          autocomplete="off"
          maxlength="200"
          [placeholder]="t()('workingTimeWhatHint')"
          [formControl]="what"
        />
        <button hlmBtn type="submit" variant="outline" [disabled]="busy()">
          <nabs-action-icon action="play" />
          {{ t()('workingTimeStart') }}
        </button>
      </div>
    </form>
    @if (meant()?.length) {
      @if (choose()) {
        <nabs-feedback [message]="t()('workingTimeChoose')" />
      }
      <div
        class="grid gap-1"
        role="group"
        [attr.aria-label]="t()('workingTimeFound')"
      >
        @for (subject of meant(); track key(subject)) {
          <button
            hlmBtn
            type="button"
            variant="ghost"
            class="h-auto min-h-(--control) justify-start gap-2 px-2 text-start whitespace-normal"
            [disabled]="busy()"
            (click)="again(subject)"
          >
            <nabs-action-icon action="play" />
            <span class="min-w-0 [overflow-wrap:anywhere]"
              >{{ name(subject) }}
              <span class="font-normal text-muted-foreground">{{
                subject.label
              }}</span>
            </span>
          </button>
        }
      </div>
    } @else if (meant()) {
      <nabs-feedback [message]="t()('workingTimeNothing')" />
    }
    @if (problem(); as text) {
      <nabs-feedback tone="error" [message]="t()(text)" />
    }
    @if (work.recent().length && !meant()) {
      <div class="grid gap-1">
        <h3 class="m-0 text-sm font-medium text-muted-foreground">
          {{ t()('workingTimeRecent') }}
        </h3>
        @for (subject of work.recent(); track key(subject)) {
          <button
            hlmBtn
            type="button"
            variant="ghost"
            class="h-auto min-h-(--control) justify-start gap-2 px-2 text-start whitespace-normal"
            [disabled]="busy()"
            (click)="again(subject)"
          >
            <nabs-action-icon action="play" />
            <span class="min-w-0 [overflow-wrap:anywhere]"
              >{{ name(subject) }}
              @if (about(subject); as text) {
                <span class="font-normal text-muted-foreground">{{
                  text
                }}</span>
              }
            </span>
          </button>
        }
      </div>
    }
  `,
})
export class WorkingTimeSwitch {
  readonly inputId = input.required<string>();
  /** Something was begun or ended, or a record is opened. */
  readonly done = output<void>();
  protected readonly work = inject(WorkingTime);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly clock = clock;
  protected readonly name = workName;
  protected readonly about = workAbout;
  protected readonly key = workKey;
  protected readonly link = workLink;
  protected readonly busy = signal(false);
  protected readonly problem = signal<Message | null>(null);
  protected readonly what = new FormControl('', { nonNullable: true });
  protected readonly said = toSignal(this.what.valueChanges, {
    initialValue: '',
  });
  private readonly finder = workFound(this.said);
  protected readonly meant = this.finder.found;
  /** Enter was pressed although several orders fit. */
  protected readonly choose = signal(false);
  protected readonly since = computed(() => {
    const running = this.work.running();
    if (!running) return '';
    const started = new Date(running.startedAt);
    const today = started.toDateString() === new Date().toDateString();
    return this.t()('workingTimeRunning').replace(
      '{time}',
      new Intl.DateTimeFormat(this.preferences.locale(), {
        ...(today ? {} : { weekday: 'short' }),
        hour: '2-digit',
        minute: '2-digit',
      }).format(started),
    );
  });

  constructor() {
    effect(() => {
      this.said();
      this.choose.set(false);
    });
  }

  /** Enter takes the only record found, also when typed fast. */
  protected async begin() {
    const text = this.what.value.trim();
    if (!text || this.busy()) return;
    this.busy.set(true);
    const [only, ...others] = await this.finder.now();
    this.busy.set(false);
    if (this.what.value.trim() !== text) return;
    if (others.length) this.choose.set(true);
    else if (only) this.again(only);
  }

  protected again(subject: WorkSubject) {
    void this.send(this.work.start(subject));
  }

  protected stop() {
    void this.send(this.work.stop());
  }

  private async send(write: Promise<Message | null>) {
    this.busy.set(true);
    const problem = await write;
    this.busy.set(false);
    this.problem.set(problem);
    if (problem) return;
    this.what.reset();
    this.done.emit();
  }
}
