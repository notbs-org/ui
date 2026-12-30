import {
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleApi } from './article-api';
import { CompanyFunctionsSetting } from './company-functions';
import { Preferences } from './preferences';
import type { WorkStep, WorkSubject } from './working-time-api';
import { readOrderSteps, workloadGrants } from './workload-api';

/** On which work step of the order? Nobody has to say it, and an order
 * without steps does not ask. */
@Component({
  selector: 'nabs-work-step-select',
  imports: [HlmLabel, HlmNativeSelectImports],
  host: { class: 'grid gap-1.5 empty:hidden' },
  template: `
    @if (offered().length) {
      <label hlmLabel [for]="inputId()">{{ t()('workingTimeStep') }}</label>
      <hlm-native-select
        class="w-full"
        [selectId]="inputId()"
        [value]="step()?.id ?? ''"
        (valueChange)="choose($event)"
      >
        <option hlmNativeSelectOption value="">
          {{ t()('workingTimeStepNone') }}
        </option>
        @for (own of offered(); track own.id) {
          <option hlmNativeSelectOption [value]="own.id">
            {{ own.title }}
          </option>
        }
      </hlm-native-select>
    }
  `,
})
export class WorkStepSelect {
  readonly inputId = input.required<string>();
  readonly order = input.required<WorkSubject>();
  readonly step = model<WorkStep>();
  private readonly api = inject(ArticleApi);
  private readonly functions = inject(CompanyFunctionsSetting);
  protected readonly t = inject(Preferences).t;
  private readonly steps = signal<readonly WorkStep[]>([]);
  /** With the chosen one, also when the plan no longer has it. */
  protected readonly offered = computed(() => {
    const [steps, own] = [this.steps(), this.step()];
    return own && !steps.some(({ id }) => id === own.id)
      ? [own, ...steps]
      : steps;
  });
  private readonly id = computed(() => {
    const { kind, id } = this.order();
    return kind === 'sales_order' &&
      this.functions.workload() &&
      this.api.grant()?.permissions.includes(workloadGrants.read)
      ? id
      : null;
  });

  constructor() {
    effect((cleanup) => {
      const id = this.id();
      this.steps.set([]);
      if (!id) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void readOrderSteps(id, {
        headers: this.api.requestHeaders(),
        signal: controller.signal,
      }).then((read) => {
        if (controller.signal.aborted || read.kind !== 'ok') return;
        // What a supplier does takes nobody's time here.
        this.steps.set(read.value.filter((step) => !step.external_days));
      });
    });
  }

  protected choose(id: string | null | undefined) {
    this.step.set(this.offered().find((step) => step.id === id));
  }
}
