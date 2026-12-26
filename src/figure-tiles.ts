import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  signal,
  type Type,
} from '@angular/core';
import { LucideChevronDown } from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { Preferences } from './preferences';

export interface FigureMonth {
  /** `YYYY-MM`. */
  readonly month: string;
  readonly value: string;
  /** Only for the height of the bar. */
  readonly size: number;
}

export interface FigureHistory {
  /** What the months count, e.g. "Orders per month". */
  readonly title: string;
  /** A full bar, for shares; otherwise the largest month is one. */
  readonly full?: number;
  /** One row of months per currency. */
  readonly series: readonly (readonly FigureMonth[])[];
}

export interface FigureTile {
  readonly id: string;
  readonly icon: Type<unknown>;
  readonly label: string;
  readonly value: string;
  readonly notes: readonly string[];
  /** Over its plan; a note says by how much. */
  readonly over?: boolean;
  /** Left out where the records do not say how the figure developed. */
  readonly history?: FigureHistory;
}

/**
 * Key figures of one record as tiles. A tile that knows how it developed
 * opens its months right below. Every bar has its value as text.
 */
@Component({
  selector: 'nabs-figure-tiles',
  imports: [HlmButton, LucideChevronDown, NgComponentOutlet, NgTemplateOutlet],
  host: { class: 'grid gap-(--section-gap)' },
  template: `
    <ul
      class="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-(--section-gap) p-0"
      [attr.aria-label]="label()"
      role="list"
    >
      @for (tile of tiles(); track tile.id) {
        <li class="grid">
          @if (tile.history) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              class="tile h-auto bg-card px-4 py-3 text-start dark:bg-card font-normal whitespace-normal text-card-foreground"
              [class.open]="open()?.id === tile.id"
              [class.border-primary]="open()?.id === tile.id"
              [attr.aria-expanded]="open()?.id === tile.id"
              [attr.aria-controls]="
                open()?.id === tile.id ? 'figure-history' : null
              "
              (click)="openId.set(open()?.id === tile.id ? null : tile.id)"
            >
              <ng-container
                [ngTemplateOutlet]="content"
                [ngTemplateOutletContext]="{ $implicit: tile }"
              />
            </button>
          } @else {
            <div
              class="tile rounded-lg border bg-card px-4 py-3 text-card-foreground"
            >
              <ng-container
                [ngTemplateOutlet]="content"
                [ngTemplateOutletContext]="{ $implicit: tile }"
              />
            </div>
          }
        </li>
      }
    </ul>
    @if (open(); as tile) {
      <section
        id="figure-history"
        class="rounded-lg border bg-card p-4 text-card-foreground"
        aria-labelledby="figure-history-title"
      >
        <h2 id="figure-history-title" class="m-0 text-base font-semibold">
          {{ tile.history?.title }}
        </h2>
        @for (months of tile.history?.series; track $index) {
          <ol class="months" role="list">
            @for (
              month of bars(months, tile.history?.full);
              track month.month
            ) {
              <li>
                <span class="track border-border" aria-hidden="true">
                  <span
                    class="bar bg-primary"
                    [style.--size]="month.percent + '%'"
                  ></span>
                </span>
                <span class="name text-muted-foreground">{{ month.name }}</span>
                <span class="value">{{ month.value }}</span>
              </li>
            }
          </ol>
        }
      </section>
    }
    <ng-template #content let-tile>
      <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ng-container *ngComponentOutlet="tile.icon" />
        <span class="min-w-0">{{ tile.label }}</span>
        @if (tile.history) {
          <svg lucideChevronDown class="chevron" aria-hidden="true"></svg>
        }
      </span>
      <span
        class="text-base font-semibold tabular-nums"
        [class.text-destructive]="tile.over"
        >{{ tile.value }}</span
      >
      @for (note of tile.notes; track note) {
        <span class="text-xs text-muted-foreground">{{ note }}</span>
      }
    </ng-template>
  `,
  styles: `
    :host {
      container-type: inline-size;
    }
    .tile {
      display: grid;
      align-content: start;
      justify-items: stretch;
      justify-content: stretch;
      gap: 0.25rem;
    }
    .tile ::ng-deep svg {
      inline-size: 1rem;
      block-size: 1rem;
      flex: none;
    }
    .chevron {
      margin-inline-start: auto;
    }
    .open .chevron {
      rotate: 180deg;
    }
    /* Small: one line per month. */
    .months {
      display: grid;
      gap: 0.375rem;
      margin: 0.75rem 0 0;
      padding: 0;
      list-style: none;
      font-size: 0.8125rem;
    }
    .months li {
      display: grid;
      grid-template-columns: 4.5rem 1fr auto;
      align-items: center;
      gap: 0.5rem;
    }
    .name {
      order: -1;
    }
    .value {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .bar {
      display: block;
      block-size: 0.75rem;
      inline-size: var(--size);
      border-radius: 0 4px 4px 0;
    }
    /* Wide: columns, the months side by side. */
    @container (min-width: 64rem) {
      .months {
        grid-template-columns: repeat(12, minmax(0, 1fr));
      }
      .months li {
        grid-template-columns: 1fr;
        justify-items: center;
        gap: 0.125rem;
        text-align: center;
      }
      .months {
        font-size: 0.75rem;
      }
      .name {
        order: 0;
        margin-block-start: 0.25rem;
      }
      .track {
        display: flex;
        align-items: end;
        justify-content: center;
        inline-size: 100%;
        block-size: 8rem;
        border-block-end-width: 1px;
      }
      .bar {
        inline-size: 1.5rem;
        block-size: var(--size);
        border-radius: 4px 4px 0 0;
      }
    }
  `,
})
export class FigureTiles {
  private readonly preferences = inject(Preferences);
  readonly label = input.required<string>();
  readonly tiles = input.required<readonly FigureTile[]>();
  protected readonly openId = signal<string | null>(null);
  protected readonly open = computed(() =>
    this.tiles().find((tile) => tile.id === this.openId() && tile.history),
  );

  protected bars(months: readonly FigureMonth[], full?: number) {
    const largest = full ?? Math.max(...months.map(({ size }) => size), 0);
    const name = new Intl.DateTimeFormat(this.preferences.locale(), {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    });
    return months.map((month) => ({
      ...month,
      name: name.format(new Date(`${month.month}-01T00:00:00Z`)),
      percent: largest > 0 ? Math.max(0, (month.size / largest) * 100) : 0,
    }));
  }
}
