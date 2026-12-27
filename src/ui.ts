import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  type OnInit,
  type TemplateRef,
  type Type,
} from '@angular/core';
import type { Params } from '@angular/router';
import { NgComponentOutlet } from '@angular/common';
import {
  LucideBan,
  LucideCalendarX,
  LucideCircleCheck,
  LucideCircleDashed,
  LucideClock,
  LucideFilePen,
  LucideTriangleAlert,
  LucideTruck,
} from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { ArticleVersionBadge } from './article-version';
import { PageCrumbs, type Crumb } from './breadcrumb-bar';
import { DocumentTitle } from './document-title';
import type { Message } from './messages';
import { Preferences } from './preferences';
import type { StatusIcon, Tone } from './values';

export type { Crumb } from './breadcrumb-bar';

@Component({
  selector: 'nabs-page-heading',
  imports: [ArticleVersionBadge],
  template: `
    <div
      class="flex flex-wrap items-center justify-between gap-(--section-gap) has-[a,button]:mb-(--section-gap)"
      [class]="
        visibleTitle() || visibleSubtitle() || phoneTitle()
          ? 'mb-(--section-gap) min-h-(--control)'
          : ''
      "
    >
      <div
        class="min-w-0"
        [class.sr-only]="!visibleTitle() && !visibleSubtitle() && !phoneTitle()"
        [class.sm:sr-only]="
          !visibleTitle() && !visibleSubtitle() && phoneTitle()
        "
      >
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1
            [class.sr-only]="!visibleTitle() && !phoneTitle()"
            [class.sm:sr-only]="!visibleTitle() && phoneTitle()"
            [class.text-2xl]="forceTitle()"
            class="m-0 text-xl font-semibold tracking-tight text-foreground"
          >
            {{ title() }}
          </h1>
          <!-- A record's state next to its name, e.g. a status badge. -->
          <ng-content select="[headingStatus]" />
        </div>
        @if (visibleSubtitle()) {
          <p class="mt-1 max-w-[65ch] text-sm text-muted-foreground">
            {{ visibleSubtitle() }}
            <nabs-article-version [label]="version()" />
          </p>
        }
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <ng-content />
      </div>
    </div>
  `,
})
/**
 * The page header shows record facts and actions. Its description belongs
 * in the existing help panel, where the route provides one.
 * Its parents (`crumbs`, below the module) go to the breadcrumb bar fixed
 * below the shell header, which adds the module and its nav entries.
 */
export class PageHeading implements OnInit {
  readonly showTitle = input(true);
  /** Prints the title even where the breadcrumb ends with it (record files). */
  readonly forceTitle = input(false);
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** The article version, shown after the subtitle. */
  readonly version = input<string>();
  readonly description = input<string>();
  readonly settings = input<TemplateRef<unknown>>();
  readonly settingsLabel = input<Message>('pageSettings');
  /** Key figures about this page; read only once the side panel opens. */
  readonly figures = input<TemplateRef<unknown>>();
  readonly crumbs = input<readonly Crumb[]>([]);
  readonly t = inject(Preferences).t;

  private readonly documentTitle = inject(DocumentTitle);
  private readonly pageCrumbs = inject(PageCrumbs);
  // Keep the semantic heading, but only print information the path lacks: "LAGER" says "Lager".
  private readonly inPath = (text: string) =>
    text.toLowerCase() === this.pageCrumbs.currentLabel()?.toLowerCase();
  protected readonly visibleTitle = computed(
    () => this.showTitle() && (this.forceTitle() || !this.inPath(this.title())),
  );
  protected readonly visibleSubtitle = computed(() => {
    const subtitle = this.subtitle();
    return subtitle &&
      (this.forceTitle() || this.version() || !this.inPath(subtitle))
      ? subtitle
      : undefined;
  });
  /** On a phone the path has no room for the record's name, so the page
   * prints it. */
  protected readonly phoneTitle = computed(
    () => this.showTitle() && this.pageCrumbs.folded(),
  );
  private readonly destroyRef = inject(DestroyRef);

  // The browser tab and the breadcrumb bar follow this header: its title,
  // and on record pages the list page named by the last breadcrumb.
  // Registered once inputs are set.
  ngOnInit(): void {
    this.pageCrumbs.register(
      {
        title: this.title,
        crumbs: this.crumbs,
        description: this.description,
        settings: this.settings,
        settingsLabel: this.settingsLabel,
        figures: this.figures,
      },
      this.destroyRef,
    );
    this.documentTitle.page(
      {
        title: this.title,
        parent: computed(() => {
          const crumb = this.crumbs().at(-1);
          return (
            crumb?.text ?? (crumb?.label ? this.t()(crumb.label) : undefined)
          );
        }),
      },
      this.destroyRef,
    );
  }
}

@Component({
  selector: 'nabs-section',
  template: `<section
    class="min-w-0"
    [class]="
      divided()
        ? 'border-t py-(--content-gap)'
        : 'rounded-lg border bg-card px-4 py-(--section-gap) text-card-foreground'
    "
  >
    <h2 class="mt-0 mb-(--section-gap) text-base font-semibold">
      {{ title() }}
    </h2>
    <ng-content />
  </section>`,
})
export class Section {
  readonly title = input.required<string>();
  readonly divided = input(false);
}

@Component({
  selector: 'section[nabsListPanel]',
  host: {
    class:
      'grid min-w-0 gap-(--section-gap) rounded-lg border bg-card px-4 py-(--section-gap) text-card-foreground',
  },
  template: `@if (showTitle() && title() !== currentLabel()) {
      <h2 class="m-0 text-base font-semibold" [id]="headingId()">
        {{ title() }}
      </h2>
    } @else {
      <span class="sr-only" [id]="headingId()">{{ title() }}</span>
    }
    <ng-content />`,
})
export class ListPanel {
  protected readonly currentLabel = inject(PageCrumbs).currentLabel;
  readonly showTitle = input(true);
  readonly headingId = input.required<string>();
  readonly title = input.required<string>();
}

const statusIcons: Record<StatusIcon, Type<unknown>> = {
  attention: LucideTriangleAlert,
  done: LucideCircleCheck,
  pending: LucideClock,
  partial: LucideCircleDashed,
  stopped: LucideBan,
  draft: LucideFilePen,
  shipped: LucideTruck,
  expired: LucideCalendarX,
};

// Without an explicit symbol the tone picks one: success is done, a warning
// or an error needs attention, neutral stays plain.
const toneIcons: Record<Tone, StatusIcon | null> = {
  neutral: null,
  success: 'done',
  warning: 'attention',
  error: 'attention',
};

/** A status word as a badge with its symbol. The word carries the meaning;
 * the tone colours it and the symbol (aria-hidden) repeats it at a glance.
 * The same symbol means the same in every list (see `StatusIcon`). */
@Component({
  selector: 'nabs-status-label',
  imports: [HlmBadge, NgComponentOutlet],
  host: { '[attr.data-tone]': 'tone()' },
  template: `<span hlmBadge variant="outline" class="bg-muted">
    @if (symbol(); as symbol) {
      <span class="status-icon" aria-hidden="true"
        ><ng-container *ngComponentOutlet="symbol"
      /></span>
    }
    <ng-content
  /></span>`,
  styles: `
    :host([data-tone='success']) span {
      color: var(--success);
    }
    :host([data-tone='warning']) span {
      color: var(--warning);
    }
    :host([data-tone='error']) span {
      color: var(--error);
    }
    .status-icon {
      display: inline-flex;
      flex: none;
    }
    .status-icon ::ng-deep svg {
      inline-size: 0.8rem;
      block-size: 0.8rem;
    }
  `,
})
export class StatusLabel {
  readonly tone = input<Tone>('neutral');
  /** The status's symbol; `null` shows none. Defaults to the tone's. */
  readonly icon = input<StatusIcon | null | undefined>(undefined);
  protected readonly symbol = computed(() => {
    const icon = this.icon();
    const name = icon === undefined ? toneIcons[this.tone()] : icon;
    return name ? statusIcons[name] : null;
  });
}

@Component({
  imports: [HlmButton, ActionIcon],
  selector: 'section[nabsContextPanel]',
  host: { '[attr.aria-labelledby]': 'headingId()' },
  template: `<div class="panel-heading">
      <h2 [id]="headingId()">{{ title() }}</h2>
      <button hlmBtn variant="outline" type="button" (click)="dismissed.emit()">
        <nabs-action-icon action="cancel" />
        {{ closeLabel() }}
      </button>
    </div>
    <ng-content />`,
  styles: `
    .panel-heading > button {
      flex-shrink: 0;
    }
  `,
})
export class ContextPanel {
  readonly headingId = input.required<string>();
  readonly title = input.required<string>();
  readonly closeLabel = input.required<string>();
  readonly dismissed = output<void>();
}

@Component({
  selector: 'nabs-feedback',
  // Empty, it leaves the layout flow (no gap) but stays in the a11y tree.
  host: { '[class.absolute]': '!message()' },
  template: `<div
    role="status"
    class="rounded-sm text-sm not-empty:my-3 not-empty:border-s-3 not-empty:bg-card not-empty:px-3 not-empty:py-2"
    [class]="tones[tone()]"
  >
    @if (message()) {
      {{ message() }}
    }
  </div>`,
})
export class Feedback {
  protected readonly tones = {
    // An empty status stays in the page so screen readers hear later news.
    neutral: 'border-info',
    success: 'border-success text-success',
    error: 'border-destructive text-destructive',
  } as const;
  readonly message = input('');
  readonly tone = input<'neutral' | 'success' | 'error'>('neutral');
}

/** A parent record link (as the process bar used to show it) as a crumb. */
export function parentCrumbs(
  parent:
    | {
        readonly label: string;
        readonly route: readonly string[];
        readonly queryParams?: Params;
      }
    | undefined,
): readonly Crumb[] {
  return parent
    ? [
        {
          text: parent.label,
          route: parent.route,
          queryParams: parent.queryParams,
        },
      ]
    : [];
}
