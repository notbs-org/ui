import {
  Component,
  computed,
  DestroyRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { DateField } from './date-field';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { shownDecimal, typedDecimal } from './typed-number';
import { Feedback } from './ui';
import {
  saveSteps,
  workProblem,
  type Job,
  type StepInput,
  type Workload,
} from './workload-api';

const outside = 'outside';
const text = (value = '') => new FormControl(value, { nonNullable: true });
const row = (
  id: string,
  title: string,
  where: string,
  amount: string,
  start = '',
) =>
  new FormGroup({
    id: text(id),
    title: text(title),
    where: text(where),
    /** Hours, or working days for work outside. */
    amount: text(amount),
    start: text(start),
  });

/** All work steps of an order on one page: name, place, hours, order. */
@Component({
  selector: 'nabs-work-steps-dialog',
  imports: [
    ActionIcon,
    DateField,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    HlmNativeSelectImports,
    ReactiveFormsModule,
  ],
  template: `
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()('workSteps') }}</h2>
          <p hlmDialogDescription>{{ t()('workStepsHint') }}</p>
        </hlm-dialog-header>
        <form
          id="work-steps-form"
          class="grid gap-3"
          (submit)="$event.preventDefault(); save()"
        >
          @for (step of steps.controls; track step) {
            <div
              role="group"
              [attr.aria-label]="t()('workStep') + ' ' + ($index + 1)"
              class="grid min-w-0 gap-x-3 gap-y-2 rounded-lg border p-3 sm:grid-cols-2 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_6.5rem_11rem_auto]"
              [formGroup]="step"
            >
              <div class="grid content-start gap-1.5">
                <label hlmLabel [for]="'work-step-title-' + $index">{{
                  t()('workStep')
                }}</label>
                <input
                  hlmInput
                  [id]="'work-step-title-' + $index"
                  formControlName="title"
                  maxlength="120"
                  autocomplete="off"
                />
              </div>
              <div class="grid content-start gap-1.5">
                <label hlmLabel [for]="'work-step-where-' + $index">{{
                  t()('workStepWhere')
                }}</label>
                <hlm-native-select
                  [selectId]="'work-step-where-' + $index"
                  formControlName="where"
                >
                  <option hlmNativeSelectOption value="">
                    {{ t()('workStepOpen') }}
                  </option>
                  @for (group of groups(); track group.id) {
                    <option hlmNativeSelectOption [value]="group.id">
                      {{ group.name }}
                    </option>
                  }
                  <option hlmNativeSelectOption [value]="outside">
                    {{ t()('workStepOutside') }}
                  </option>
                </hlm-native-select>
              </div>
              <div class="grid content-start gap-1.5">
                <label hlmLabel [for]="'work-step-amount-' + $index">{{
                  t()(
                    step.controls.where.value === outside
                      ? 'workStepDays'
                      : 'workStepHours'
                  )
                }}</label>
                <input
                  hlmInput
                  [id]="'work-step-amount-' + $index"
                  formControlName="amount"
                  inputmode="decimal"
                  autocomplete="off"
                />
              </div>
              <div class="grid content-start gap-1.5">
                <label hlmLabel [for]="'work-step-start-' + $index">{{
                  t()('workStepStart')
                }}</label>
                <nabs-date-field
                  [inputId]="'work-step-start-' + $index"
                  [aria-describedby]="'work-step-start-hint-' + $index"
                  formControlName="start"
                />
                <small
                  class="text-muted-foreground"
                  [id]="'work-step-start-hint-' + $index"
                  >{{ t()('workStepStartHint') }}</small
                >
              </div>
              <div class="flex items-start md:pt-6">
                <button
                  hlmBtn
                  type="button"
                  variant="ghost"
                  size="icon"
                  [disabled]="$first"
                  [attr.aria-label]="t()('workStepUp')"
                  [title]="t()('workStepUp')"
                  (click)="move($index, -1)"
                >
                  <nabs-action-icon action="moveUp" />
                </button>
                <button
                  hlmBtn
                  type="button"
                  variant="ghost"
                  size="icon"
                  [disabled]="$last"
                  [attr.aria-label]="t()('workStepDown')"
                  [title]="t()('workStepDown')"
                  (click)="move($index, 1)"
                >
                  <nabs-action-icon action="moveDown" />
                </button>
                <button
                  hlmBtn
                  type="button"
                  variant="ghost"
                  size="icon"
                  [attr.aria-label]="t()('workStepRemove')"
                  [title]="t()('workStepRemove')"
                  (click)="steps.removeAt($index)"
                >
                  <nabs-action-icon action="delete" />
                </button>
              </div>
            </div>
          }
          <button
            hlmBtn
            type="button"
            variant="outline"
            class="justify-self-start"
            (click)="add()"
          >
            <nabs-action-icon action="create" />
            {{ t()('workStepNew') }}
          </button>
        </form>
        <nabs-feedback
          tone="error"
          [message]="problem() ? t()(problem()!) : ''"
        />
        <hlm-dialog-footer>
          <button hlmBtn type="button" variant="outline" (click)="ctx.close()">
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
          <button
            hlmBtn
            type="submit"
            form="work-steps-form"
            [disabled]="busy()"
          >
            <nabs-action-icon action="save" />
            {{ t()('workStepsSave') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class WorkStepsDialog {
  /** What to say about it: somebody else was faster, or nothing. */
  readonly saved = output<Message | null>();
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly german = computed(() =>
    this.preferences.locale().startsWith('de'),
  );
  private readonly dialog = viewChild.required(HlmDialog);
  protected readonly outside = outside;
  protected readonly steps = new FormArray<ReturnType<typeof row>>([]);
  protected readonly groups = signal<Workload['groups']>([]);
  protected readonly busy = signal(false);
  protected readonly problem = signal<Message | null>(null);
  private job?: Job;
  private readonly closed = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.closed.abort());
  }

  open(job: Job, groups: Workload['groups']) {
    this.job = job;
    this.groups.set(groups);
    this.problem.set(null);
    this.steps.clear();
    for (const step of job.steps)
      this.steps.push(
        row(
          step.id,
          step.title,
          step.external_days ? outside : (step.group_id ?? ''),
          step.external_days
            ? String(step.external_days)
            : shownDecimal(step.hours, this.german()),
          step.start,
        ),
      );
    if (!job.steps.length) this.add();
    this.dialog().open();
  }

  protected add() {
    this.steps.push(row(crypto.randomUUID(), '', '', ''));
  }

  protected move(from: number, by: number) {
    const step = this.steps.at(from);
    this.steps.removeAt(from);
    this.steps.insert(from + by, step);
  }

  /** Null while a step is not complete. */
  private typed(): StepInput[] | null {
    const steps: StepInput[] = [];
    for (const { value, invalid } of this.steps.controls) {
      const { id = '', where = '', start = '' } = value;
      const title = (value.title ?? '').trim();
      const away = where === outside;
      const amount = typedDecimal(
        value.amount ?? '',
        this.german(),
        away ? 0 : 2,
      );
      if (!title || invalid || !amount || !Number(amount)) return null;
      steps.push({
        id,
        title,
        ...(away
          ? { external_days: Number(amount) }
          : { hours: amount, ...(where ? { group_id: where } : {}) }),
        ...(start ? { start } : {}),
      });
    }
    return steps;
  }

  protected async save() {
    const steps = this.typed();
    if (!this.job || this.busy()) return;
    if (!steps) return this.problem.set('workStepMissing');
    this.busy.set(true);
    this.problem.set(null);
    const written = await saveSteps(this.job, steps, {
      headers: this.api.requestHeaders(),
      signal: this.closed.signal,
    });
    if (this.closed.signal.aborted) return;
    this.busy.set(false);
    if (written.kind === 'invalid') return this.problem.set('workStepMissing');
    if (written.kind !== 'ok' && written.kind !== 'conflict')
      return this.problem.set(workProblem(written.kind));
    this.dialog().close();
    this.saved.emit(written.kind === 'ok' ? null : 'workChanged');
  }
}
