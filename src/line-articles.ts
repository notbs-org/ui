import { Component, computed, inject, input } from '@angular/core';
import { ArticleVersionBadge } from './article-version';
import { Preferences } from './preferences';
import { Values } from './values';

interface ArticleLine {
  readonly sku: string;
  readonly name?: string | null;
  readonly product_revision: string | null;
  readonly offeredVersion?: string | null;
  readonly pieces: string;
  readonly unit: string;
}

/** What a quotation or an order is about, in a list: two lines name both
 * articles with their version and quantity, more are counted. */
@Component({
  selector: 'nabs-line-articles',
  imports: [ArticleVersionBadge],
  template: `@for (line of named(); track $index) {
      @if ($index) {
        +
      }
      {{ line.sku || line.name
      }}<nabs-article-version
        [label]="line.offeredVersion ?? line.product_revision"
      />
      · {{ quantity(line) }}
    } @empty {
      –
    }
    @if (lines().length > 2) {
      + {{ lines().length - 1 }} {{ t()('quotationMoreLines') }}
    }`,
})
export class LineArticles {
  readonly lines = input.required<readonly ArticleLine[]>();
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  protected readonly named = computed(() => {
    const lines = this.lines();
    return lines.length > 2 ? lines.slice(0, 1) : lines;
  });
  protected quantity(line: ArticleLine) {
    return this.format().quantity(line.pieces, line.unit);
  }
}
