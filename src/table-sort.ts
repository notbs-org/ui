import { HlmButton } from '@spartan-ng/helm/button';
import { Component, computed, inject, input, signal } from '@angular/core';
import {
  LucideArrowDown,
  LucideArrowUp,
  LucideArrowUpDown,
} from '@lucide/angular';
import { Preferences } from './preferences';

export type SortValue = string | number | null | undefined;
export type Sort = { key: string; direction: 'ascending' | 'descending' };

/** Shared ordering for record lists and grids with grouped headers. */
export class TableSort {
  private readonly locale = inject(Preferences).locale;
  private readonly collator = computed(
    () =>
      new Intl.Collator(this.locale(), { numeric: true, sensitivity: 'base' }),
  );
  readonly selection = signal<Sort | null>(null);
  direction(key: string) {
    const sort = this.selection();
    return sort?.key === key ? sort.direction : null;
  }
  toggle(key: string) {
    this.selection.set({
      key,
      direction:
        this.direction(key) === 'ascending' ? 'descending' : 'ascending',
    });
  }
  rows<T>(rows: readonly T[], read: (row: T, key: string) => SortValue) {
    const sort = this.selection();
    if (!sort) return rows;
    return this.entries(rows, (row) => read(row, sort.key)).map(
      (entry) => entry.row,
    );
  }
  // Keep the source index with each row so sorting never rebinds a form
  // control to another business record.
  entries<T>(rows: readonly T[], by?: (row: T, index: number) => SortValue) {
    const entries = rows.map((row, index) => {
      const value = by?.(row, index);
      return {
        row,
        index,
        value: value === '' || Number.isNaN(value) ? null : value,
      };
    });
    const sort = this.selection();
    if (!sort || !by) return entries;
    const sign = sort.direction === 'ascending' ? 1 : -1;
    const collator = this.collator();
    return entries.sort(({ value: x }, { value: y }) => {
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return (
        sign *
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : collator.compare(String(x), String(y)))
      );
    });
  }
}

@Component({
  selector: 'nabs-sort-heading',
  imports: [HlmButton, LucideArrowUp, LucideArrowDown, LucideArrowUpDown],
  template: `<button
    hlmBtn
    variant="ghost"
    size="xs"
    type="button"
    (click)="order().toggle(column())"
  >
    <ng-content />
    @switch (order().direction(column())) {
      @case ('ascending') {
        <svg lucideArrowUp aria-hidden="true"></svg>
      }
      @case ('descending') {
        <svg lucideArrowDown aria-hidden="true"></svg>
      }
      @default {
        <svg lucideArrowUpDown aria-hidden="true"></svg>
      }
    }
  </button>`,
  styles: `
    button {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: inherit;
    }
    svg {
      inline-size: 0.9rem;
      block-size: 0.9rem;
      color: var(--muted);
      flex: none;
    }
  `,
})
export class SortHeading {
  readonly column = input.required<string>();
  readonly order = input.required<TableSort>();
}
