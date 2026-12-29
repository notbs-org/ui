import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  linkedSignal,
  signal,
  viewChild,
  type Signal,
  type TemplateRef,
} from '@angular/core';
import { RouterLink, type Params } from '@angular/router';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmBreadcrumbImports } from '@spartan-ng/helm/breadcrumb';
import { DocumentTitle } from './document-title';
import type { Message } from './messages';
import { CurrentModule } from './navigation';
import { Preferences } from './preferences';

/** One breadcrumb: a translated label, or a record's own text. */
export interface Crumb {
  readonly label?: Message;
  readonly text?: string;
  readonly route: string | readonly string[];
  readonly queryParams?: Params;
  readonly fragment?: string;
}

/** The current page's heading and contextual help in the shell. */
export interface PageCrumbSource {
  readonly title: Signal<string>;
  readonly crumbs: Signal<readonly Crumb[]>;
  readonly description: Signal<string | undefined>;
  readonly settings: Signal<TemplateRef<unknown> | undefined>;
  readonly settingsLabel: Signal<Message>;
  readonly figures: Signal<TemplateRef<unknown> | undefined>;
}

/** The page headers on screen; the newest one feeds the breadcrumb bar. */
@Injectable({ providedIn: 'root' })
export class PageCrumbs {
  private readonly pages = signal<readonly PageCrumbSource[]>([]);
  readonly current = computed(() => this.pages().at(-1));
  private readonly documentTitle = inject(DocumentTitle);
  readonly currentLabel = computed(
    () =>
      this.documentTitle.recordLabel() ??
      this.current()?.title() ??
      this.documentTitle.routeTitle(),
  );

  /** Counts the page's own requests to open its key figures. */
  readonly figuresAsked = signal(0);
  showFigures() {
    this.figuresAsked.update((count) => count + 1);
  }

  /** The path did not fit beside the tools, as on a phone. */
  readonly folded = signal(false);

  /** Registers a page header until `destroyRef` ends. */
  register(source: PageCrumbSource, destroyRef = inject(DestroyRef)): void {
    this.pages.update((pages) => [...pages, source]);
    destroyRef.onDestroy(() =>
      this.pages.update((pages) => pages.filter((item) => item !== source)),
    );
  }
}

/**
 * The path to this page in the inset header, e.g.
 * `Sales › Quotations › SQ-00000002` (spartan Breadcrumb). It starts with
 * the module and its nav entries down to the active one; the page header's
 * own parents replace a same-named entry (they may carry the record scope) or
 * follow it. The record's label, else the page title, closes the trail
 * unlinked.
 */
@Component({
  selector: 'nabs-breadcrumb-bar',
  imports: [HlmBreadcrumbImports, HlmDropdownMenuImports, RouterLink],
  host: { class: 'block min-w-0', '[hidden]': '!here()' },
  template: `
    <nav
      #bar
      hlmBreadcrumb
      class="overflow-hidden"
      [aria-label]="t()('breadcrumbs')"
    >
      <ol hlmBreadcrumbList class="flex-nowrap whitespace-nowrap">
        @if (hidden().length) {
          <li hlmBreadcrumbItem class="shrink-0">
            <button
              type="button"
              class="hover:text-foreground flex items-center rounded-sm"
              [attr.aria-label]="t()('breadcrumbEarlier')"
              [title]="t()('breadcrumbEarlier')"
              [hlmDropdownMenuTrigger]="earlier"
              align="start"
            >
              <hlm-breadcrumb-ellipsis
                [srOnlyText]="t()('breadcrumbEarlier')"
              />
            </button>
            <ng-template #earlier>
              <div hlmDropdownMenu class="max-w-[min(20rem,calc(100vw-1rem))]">
                @for (item of hidden(); track $index) {
                  <a
                    hlmDropdownMenuItem
                    [routerLink]="item.route"
                    [queryParams]="item.queryParams"
                    [fragment]="item.fragment"
                    ><bdi class="truncate">{{ text(item) }}</bdi></a
                  >
                }
              </div>
            </ng-template>
          </li>
          <li hlmBreadcrumbSeparator class="max-sm:hidden"></li>
        }
        @for (item of shown(); track $index) {
          <li hlmBreadcrumbItem class="shrink-0">
            <a
              hlmBreadcrumbLink
              [link]="item.route"
              [queryParams]="item.queryParams"
              [fragment]="item.fragment"
              >{{ text(item) }}</a
            >
          </li>
          <li hlmBreadcrumbSeparator></li>
        }
        <!-- The record's number stays whole; only when nothing else is left
             may the label shorten. -->
        <li
          hlmBreadcrumbItem
          [class.max-sm:hidden]="onPage()"
          [class.shrink-0]="shown().length || !hidden().length"
          [class.min-w-0]="!shown().length && !!hidden().length"
        >
          <!-- A record is shortened at the start, so its number stays. -->
          <span
            hlmBreadcrumbPage
            class="truncate font-semibold"
            [attr.dir]="endsInNumber() ? 'rtl' : null"
            ><bdi dir="ltr">{{ here() }}</bdi></span
          >
        </li>
      </ol>
    </nav>
  `,
})
export class BreadcrumbBar {
  protected readonly t = inject(Preferences).t;
  private readonly routeTrail = inject(CurrentModule).trail;
  private readonly crumbs = inject(PageCrumbs);
  private readonly page = this.crumbs.current;

  protected text(crumb: Crumb): string {
    return crumb.text ?? (crumb.label ? this.t()(crumb.label) : '');
  }

  private readonly path = computed<readonly Crumb[]>(() => {
    const trail: Crumb[] = [...this.routeTrail()];
    for (const crumb of this.page()?.crumbs() ?? []) {
      const name = this.text(crumb);
      const at = trail.findIndex((item) => this.text(item) === name);
      if (at < 0) trail.push(crumb);
      else trail[at] = crumb;
    }
    return trail;
  });

  /** This page: its record, its header's title, else the route's title or
   * the last route entry. */
  protected readonly here = computed(() => {
    const last = this.path().at(-1);
    return this.crumbs.currentLabel() ?? (last ? this.text(last) : undefined);
  });

  /** Then the page prints its name itself. */
  protected readonly onPage = computed(
    () => !this.shown().length && !!this.hidden().length && !!this.page(),
  );

  protected readonly endsInNumber = computed(
    () =>
      !this.shown().length &&
      !!this.hidden().length &&
      /\d$/.test(this.here() ?? ''),
  );

  protected readonly trail = computed<readonly Crumb[]>(() => {
    const own = new Set([this.here(), this.page()?.title()]);
    return this.path().filter((crumb) => !own.has(this.text(crumb)));
  });

  // When the path does not fit, the earliest levels move into "…", one at a
  // time, until it does; a wider bar or another page starts over.
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');
  private readonly width = signal(0);
  private readonly collapsed = linkedSignal({
    source: () => ({ width: this.width(), trail: this.trail() }),
    computation: () => 0,
  });
  protected readonly hidden = computed(() =>
    this.trail().slice(0, this.collapsed()),
  );
  protected readonly shown = computed(() =>
    this.trail().slice(this.collapsed()),
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const observer = new ResizeObserver(([entry]) =>
      this.width.set(Math.round(entry.contentRect.width)),
    );
    observer.observe(host);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
    effect(() => this.crumbs.folded.set(this.onPage()));
    afterRenderEffect({
      read: () => {
        this.width();
        this.trail();
        this.here();
        const collapsed = this.collapsed();
        const bar = this.bar()?.nativeElement;
        const list = bar?.firstElementChild;
        if (
          bar &&
          list &&
          list.scrollWidth > bar.clientWidth + 1 &&
          collapsed < this.trail().length
        )
          this.collapsed.update((count) => count + 1);
      },
    });
  }
}
