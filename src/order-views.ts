import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideClipboardList, LucideFolderOpen } from '@lucide/angular';
import { ArticleApi } from './article-api';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { salesOrdersRoute } from './sales-api';
import { salesOrderFileSegment } from './sales-order-flow';

/** The two pages of one order, at the same place on both: working on it, and
 * its file with everything that happened and what it costs. */
@Component({
  selector: 'nabs-order-views',
  imports: [LucideClipboardList, LucideFolderOpen, RouterLink],
  host: { class: 'mb-(--section-gap) block' },
  template: `
    <nav
      class="inline-flex max-w-full gap-1 rounded-lg border bg-muted p-1"
      [attr.aria-label]="t()('orderViews')"
    >
      <a
        [class]="look"
        [routerLink]="[orders, orderId()]"
        [queryParams]="scope()"
        [attr.aria-current]="current() === 'order' ? 'page' : null"
      >
        <svg lucideClipboardList class="size-5" aria-hidden="true"></svg>
        {{ t()('salesOrderFileOrder') }}
      </a>
      <a
        [class]="look"
        [routerLink]="[orders, orderId(), segment]"
        [queryParams]="scope()"
        [attr.aria-current]="current() === 'file' ? 'page' : null"
      >
        <svg lucideFolderOpen class="size-5" aria-hidden="true"></svg>
        {{ t()('salesOrderFileOpen') }}
      </a>
    </nav>
  `,
})
export class OrderViews {
  readonly orderId = input.required<string>();
  readonly current = input.required<'order' | 'file'>();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly orders = salesOrdersRoute;
  protected readonly segment = salesOrderFileSegment;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  protected readonly look =
    'inline-flex min-h-10 items-center gap-2 rounded-md px-4 text-base font-semibold text-muted-foreground no-underline hover:text-foreground aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground';
}
