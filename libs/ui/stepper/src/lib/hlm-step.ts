import { CdkStep } from '@angular/cdk/stepper';
import { Component, input, type Type } from '@angular/core';

/** One step of a guided entry. Its content shows only while it is selected. */
@Component({
  selector: 'hlm-step',
  exportAs: 'hlmStep',
  providers: [{ provide: CdkStep, useExisting: HlmStep }],
  host: { hidden: '' },
  template: `<ng-template><ng-content /></ng-template>`,
})
export class HlmStep extends CdkStep {
  /** What the step is about, beside its number and name. */
  readonly icon = input<Type<unknown>>();
}
