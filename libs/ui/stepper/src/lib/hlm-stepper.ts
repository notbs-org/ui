import { CdkStepper, CdkStepperModule } from '@angular/cdk/stepper';
import { NgTemplateOutlet } from '@angular/common';
import { afterRenderEffect, Component, input, untracked } from '@angular/core';
import { buttonVariants } from '@spartan-ng/helm/button';
import { LucideCheck } from '@lucide/angular';

/** The spartan stepper block on Angular's CdkStepper: headers above, the
 * selected step below. The page sets `step`; a header leads only to a step
 * that is done or current and never runs a command. */
@Component({
  selector: 'hlm-stepper',
  imports: [CdkStepperModule, LucideCheck, NgTemplateOutlet],
  providers: [{ provide: CdkStepper, useExisting: HlmStepper }],
  host: { class: 'grid min-w-0 gap-(--section-gap)' },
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
            [class]="mark(here || done)"
            class="pointer-events-none rounded-full"
          >
            @if (done) {
              <svg lucideCheck></svg>
            } @else {
              {{ index + 1 }}
            }
          </span>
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
            class="mx-3 h-px min-w-4 flex-1"
            [class]="index < selectedIndex ? 'bg-primary' : 'bg-border'"
          ></span>
        }
      }
    </div>
    <section
      class="grid min-w-0 gap-(--section-gap)"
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

  constructor() {
    super();
    this.linear = true;
    // After the steps know whether they are done, which moving on asks for.
    afterRenderEffect(() => {
      const step = this.step();
      untracked(() => (this.selectedIndex = step));
    });
  }

  protected reachable(index: number) {
    const steps = this.steps.toArray();
    return (
      index === this.selectedIndex ||
      (steps[index].editable &&
        steps.slice(0, index).every(({ completed }) => completed))
    );
  }

  protected mark(filled: boolean) {
    return buttonVariants({
      size: 'icon-sm',
      variant: filled ? 'default' : 'outline',
    });
  }
}
