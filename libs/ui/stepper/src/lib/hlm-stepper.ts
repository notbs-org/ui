import { type CdkStep, CdkStepper, CdkStepperModule } from '@angular/cdk/stepper';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  type ElementRef,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { LucideCheck } from '@lucide/angular';
import { HlmStep } from './hlm-step';

/** The spartan stepper block on Angular's CdkStepper: headers above, the
 * selected step below. The page sets `step`; a header leads only to a step
 * with nothing left to do before it and never runs a command. */
@Component({
  selector: 'hlm-stepper',
  imports: [CdkStepperModule, LucideCheck, NgComponentOutlet, NgTemplateOutlet],
  providers: [{ provide: CdkStepper, useExisting: HlmStepper }],
  host: { class: 'grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--section-gap)' },
  template: `
    <div
      class="flex w-full items-center rounded-lg border bg-card px-4 py-3"
      role="tablist"
      aria-orientation="horizontal"
      [attr.aria-label]="label()"
    >
      @for (step of steps; track step) {
        @let index = step.index();
        @let here = index === selectedIndex;
        @let done = step.completed && !here;
        <div
          cdkStepHeader
          class="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-md text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-default"
          role="tab"
          [id]="_getStepLabelId(index)"
          [tabIndex]="_getFocusIndex() === index ? 0 : -1"
          [attr.aria-posinset]="index + 1"
          [attr.aria-setsize]="steps.length"
          [attr.aria-selected]="here"
          [attr.aria-controls]="here ? _getStepContentId(index) : null"
          [attr.aria-disabled]="reachable(index) ? null : 'true'"
          (click)="reachable(index) && step.select()"
          (keydown)="_onKeydown($event)"
        >
          <span
            aria-hidden="true"
            class="grid size-8 shrink-0 place-items-center rounded-full border font-semibold tabular-nums [&>svg]:size-4"
            [class]="
              here || done
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-input bg-background text-foreground'
            "
          >
            @if (done) {
              <svg lucideCheck></svg>
            } @else {
              {{ index + 1 }}
            }
          </span>
          @if (iconOf(step); as icon) {
            <span
              class="grid shrink-0 max-sm:hidden [&>svg]:size-4"
              [class]="here ? 'text-primary' : 'text-muted-foreground'"
              aria-hidden="true"
              ><ng-container [ngComponentOutlet]="icon"
            /></span>
          }
          <!-- On a phone only the current step spells out its name. -->
          <span
            class="truncate"
            [class]="
              here ? 'font-semibold text-primary' : 'max-sm:sr-only'
            "
            >{{ step.label }}</span
          >
        </div>
        @if (!$last) {
          <span
            aria-hidden="true"
            class="mx-1.5 h-px min-w-2 flex-1 sm:mx-3 sm:min-w-4"
            [class]="index < selectedIndex ? 'bg-primary' : 'bg-border'"
          ></span>
        }
      }
    </div>
    <section
      #panel
      tabindex="-1"
      class="grid min-w-0 outline-none grid-cols-[minmax(0,1fr)] gap-(--section-gap)"
      role="tabpanel"
      [id]="_getStepContentId(selectedIndex)"
      [attr.aria-labelledby]="_getStepLabelId(selectedIndex)"
    >
      <ng-container [ngTemplateOutlet]="selected?.content ?? null" />
    </section>
  `,
})
export class HlmStepper extends CdkStepper {
  readonly label = input.required<string>();
  /** The step the work is at; the page decides, by what is recorded. */
  readonly step = input.required<number>();
  private readonly panel =
    viewChild.required<ElementRef<HTMLElement>>('panel');
  private started = false;

  constructor() {
    super();
    this.linear = true;
    // After the steps know whether they are done, which moving on asks for.
    afterRenderEffect(() => {
      const step = this.step();
      untracked(() => {
        const forward = this.started && step > this.selectedIndex;
        this.started = true;
        this.selectedIndex = step;
        // The next step is read first: a second Enter must not run its command.
        if (forward) this.panel().nativeElement.focus({ preventScroll: true });
      });
    });
  }

  protected reachable(index: number) {
    const steps = this.steps.toArray();
    return (
      index === this.selectedIndex ||
      (steps[index].editable &&
        steps
          .slice(0, index)
          .every(({ completed, optional }) => completed || optional))
    );
  }

  protected iconOf(step: CdkStep) {
    return step instanceof HlmStep ? step.icon() : undefined;
  }
}
