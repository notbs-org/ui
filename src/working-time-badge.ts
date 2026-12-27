import { Component, input } from '@angular/core';
import {
  LucideBoxes,
  LucideHammer,
  LucidePencil,
  LucideShoppingCart,
  LucideWrench,
} from '@lucide/angular';
import type { WorkSubject } from './working-time-api';

/** The colour of each kind of work, for its symbol and its blocks. */
export const workColor: Record<WorkSubject['kind'], string> = {
  sales_order: 'var(--info)',
  assembly_order: 'var(--warning)',
  assembly: 'var(--warning)',
  service_case: 'var(--success)',
  other: 'var(--muted)',
};

/** The symbol of an order, an assembly order, an assembly, a service case or other work. */
@Component({
  selector: 'nabs-work-badge',
  imports: [
    LucideBoxes,
    LucideHammer,
    LucidePencil,
    LucideShoppingCart,
    LucideWrench,
  ],
  host: {
    class: 'grid size-8 flex-none place-items-center rounded-lg',
    'aria-hidden': 'true',
    '[style.color]': 'color[kind()]',
    '[style.background]':
      "'color-mix(in srgb, ' + color[kind()] + ' 14%, transparent)'",
  },
  template: `
    @switch (kind()) {
      @case ('sales_order') {
        <svg lucideShoppingCart size="18"></svg>
      }
      @case ('assembly_order') {
        <svg lucideHammer size="18"></svg>
      }
      @case ('assembly') {
        <svg lucideBoxes size="18"></svg>
      }
      @case ('service_case') {
        <svg lucideWrench size="18"></svg>
      }
      @default {
        <svg lucidePencil size="18"></svg>
      }
    }
  `,
})
export class WorkBadge {
  readonly kind = input.required<WorkSubject['kind']>();
  protected readonly color = workColor;
}
