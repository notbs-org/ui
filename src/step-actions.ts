import { Component, computed, input, output } from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionGroup } from './action-group';
import { ActionIcon } from './action-icon';
import type { StepAction } from './task-navigator';

/** The commands of one step: the main one, and the others next to it or, on a
 * phone, in the menu. */
@Component({
  selector: 'nabs-step-actions',
  imports: [ActionGroup, ActionIcon, HlmButton],
  template: `
    <nabs-action-group>
      @if (main(); as action) {
        <button
          hlmBtn
          type="button"
          [variant]="action.primary ? 'default' : 'outline'"
          [disabled]="action.disabled"
          [attr.data-step]="action.id"
          (click)="act.emit(action.id)"
        >
          <nabs-action-icon [action]="action.symbol" />{{ action.label }}
        </button>
      }
      @if (others().length) {
        <ng-template #secondary>
          @for (action of others(); track action.id) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="action.disabled"
              [attr.data-step]="action.id"
              (click)="act.emit(action.id)"
            >
              <nabs-action-icon [action]="action.symbol" />{{ action.label }}
            </button>
          }
        </ng-template>
      }
    </nabs-action-group>
  `,
})
export class StepActions {
  readonly actions = input.required<readonly StepAction[]>();
  readonly act = output<string>();
  protected readonly main = computed(
    () => this.actions().find(({ primary }) => primary) ?? this.actions().at(0),
  );
  protected readonly others = computed(() =>
    this.actions().filter((action) => action !== this.main()),
  );
}
