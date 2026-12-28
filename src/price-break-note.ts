import { Component, computed, inject, input } from '@angular/core';
import { ActionIcon } from './action-icon';
import { Preferences } from './preferences';
import type { CheaperBreak } from './price-breaks';
import { Values } from './values';

// Notes on a document line (core#803): which quantity break a catalog
// price came from, a price entered for the line, and on a purchase line the
// owner's hint that a higher break costs less overall. The owner priced the
// line; these only explain it.

@Component({
  selector: 'nabs-price-break-note',
  imports: [ActionIcon],
  template: `
    @if (from(); as quantity) {
      <span class="note">{{
        t()('linePriceFrom').replace(
          '{quantity}',
          format().quantity(quantity, unit())
        )
      }}</span>
    }
    @if (manual()) {
      <span class="note">{{ t()('linePriceManual') }}</span>
    }
    @if (hint(); as text) {
      <span class="note hint"
        ><nabs-action-icon action="info" /><span>{{ text }}</span></span
      >
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .note {
      display: block;
      font-size: 0.8125rem;
      color: var(--muted);
    }
    .hint {
      display: flex;
      align-items: flex-start;
      gap: var(--space-1);
      color: var(--ink);
    }
    .hint nabs-action-icon {
      margin-block-start: 0.1rem;
    }
  `,
})
export class PriceBreakNote {
  readonly from = input<string | null>(null);
  readonly unit = input('EA');
  readonly manual = input(false);
  /** A purchase line's quantity, net and currency with a cheaper break. */
  readonly cheaper = input<CheaperBreak | null>(null);
  readonly quantity = input('');
  readonly net = input('');
  readonly currency = input('EUR');
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly hint = computed(() => {
    const cheaper = this.cheaper();
    if (!cheaper) return null;
    const format = this.format();
    return this.t()('purchaseCheaperBreak')
      .replace('{from}', format.quantity(cheaper.from, this.unit()))
      .replace('{quantity}', format.quantity(this.quantity(), this.unit()))
      .replace('{cheaper}', format.money(cheaper.net, this.currency()))
      .replace('{net}', format.money(this.net(), this.currency()));
  });
}
