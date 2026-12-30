import { Component, inject, input } from '@angular/core';
import { Preferences } from './preferences';

/**
 * The first lines of a record's main card: its state, the figure it is about
 * and the one next command. The page projects `[state]` (status label and
 * badges), `[action]` (one main command, others beside it or in the menu) and,
 * as plain content, what decides the next step, e.g. the date it is due.
 */
@Component({
  selector: 'nabs-record-head',
  host: {
    class: 'mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3',
  },
  template: `
    <div class="grid min-w-0 gap-1">
      <h2
        class="m-0 flex flex-wrap items-center gap-2 text-base font-semibold"
        [id]="headingId()"
      >
        {{ t()('salesOrderStatus') }}:
        <ng-content select="[state]" />
      </h2>
      @if (figure(); as figure) {
        <p class="m-0">
          <span class="block text-sm text-muted-foreground">{{
            caption()
          }}</span>
          <span
            class="text-2xl font-semibold whitespace-nowrap text-foreground tabular-nums"
            >{{ figure }}</span
          >
        </p>
      }
      <ng-content />
    </div>
    <ng-content select="[action]" />
  `,
})
export class RecordHead {
  protected readonly t = inject(Preferences).t;
  readonly headingId = input.required<string>();
  readonly caption = input('');
  readonly figure = input<string | null>(null);
}
