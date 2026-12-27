import { Component, effect, inject, input, signal } from '@angular/core';
import { ArticleApi } from './article-api';
import { ArticleBrief } from './article-brief';
import { assemblyGrants, readAssemblyOrder } from './assembly-order-api';
import { TagChips } from './record-tags';
import { readSalesOrderDetail } from './sales-api';
import { readServiceCase } from './service-case-api';
import type { WorkSubject } from './working-time-api';

interface Made {
  sku: string;
  name: string | null;
  text: string | null;
}
interface Facts {
  articles: readonly Made[];
  tags: readonly string[];
}

/** What the work is about: the articles of the order, assembly order or
 * service case. Shows nothing when that may not be read. */
@Component({
  selector: 'nabs-work-facts',
  imports: [ArticleBrief, TagChips],
  host: { class: 'block min-w-0 empty:hidden' },
  template: `
    @if (facts(); as found) {
      <div class="grid gap-3">
        @for (
          article of full() ? found.articles.slice(0, 2) : unnamed(found);
          track $index
        ) {
          <nabs-article-brief
            [sku]="article.sku"
            [name]="article.name"
            [text]="article.text"
            [full]="full()"
          />
        }
        @if (full() && found.articles.length > 2) {
          <span class="text-xs text-muted-foreground">{{ rest() }}</span>
        }
        @if (full() && found.tags.length) {
          <nabs-tag-chips [tags]="found.tags" />
        }
      </div>
    }
  `,
})
export class WorkFacts {
  readonly subject = input.required<WorkSubject>();
  readonly full = input(false);
  private readonly api = inject(ArticleApi);
  protected readonly facts = signal<Facts | null>(null);

  constructor() {
    effect((cleanup) => {
      const subject = this.subject();
      this.api.scopedContext();
      this.facts.set(null);
      if (!this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void this.read(subject, controller.signal).then((facts) => {
        if (!controller.signal.aborted) this.facts.set(facts);
      });
    });
  }

  /** The first article, unless the work's own words name it already. */
  protected unnamed({ articles }: Facts) {
    return articles
      .slice(0, 1)
      .filter(({ name }) => !name || !this.subject().label.includes(name));
  }

  protected rest() {
    return this.facts()
      ?.articles.slice(2)
      .map(({ name, sku }) => name ?? sku)
      .join(', ');
  }

  private async read(
    { kind, id, number, label }: WorkSubject,
    signal: AbortSignal,
  ): Promise<Facts | null> {
    if (!id) return null;
    if (kind === 'assembly' && number)
      return { articles: [{ sku: number, name: label, text: null }], tags: [] };
    const headers = this.api.requestHeaders();
    const may = (permission: string) =>
      this.api.grant()?.permissions.includes(permission);
    if (kind === 'sales_order' && this.api.canReadSales()) {
      const read = await readSalesOrderDetail(id, headers, signal);
      if (read.kind !== 'found') return null;
      return {
        // A free line is no article.
        articles: read.order.lines.filter(({ sku }) => sku),
        tags: read.order.tags,
      };
    }
    if (kind === 'assembly_order' && may(assemblyGrants.read)) {
      const read = await readAssemblyOrder(id, headers, signal);
      return read.kind === 'ok'
        ? {
            articles: [
              { sku: read.value.sku, name: read.value.articleName, text: null },
            ],
            tags: [],
          }
        : null;
    }
    if (kind === 'service_case' && may('inventory.instance.read')) {
      const read = await readServiceCase(id, { headers, signal });
      return read.kind === 'ok'
        ? {
            articles: [{ sku: read.value.sku, name: null, text: null }],
            tags: [],
          }
        : null;
    }
    return null;
  }
}
