import {
  booleanAttribute,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

/**
 * Record page body: a slim task column beside the work when the content area
 * is wide, stacked under the record header when it is narrow (a container
 * query, so an open help panel or sidebar counts). The steps scroll with
 * the work; only the horizontal process bar stays in view.
 * `roomy` keeps the column for wider windows, for work that has its own side
 * column. The navigator starts collapsed while it is stacked.
 * Usage: `<nabs-record-layout><nabs-task-navigator aside … /> …work…</nabs-record-layout>`.
 */
@Component({
  selector: 'nabs-record-layout',
  template: `
    <div class="frame" [class.roomy]="roomy()">
      <div class="aside"><ng-content select="[aside]" /></div>
      <div class="work"><ng-content /></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .frame {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
    }
    .aside {
      min-inline-size: 0;
    }
    .work {
      display: grid;
      /* An auto track would grow to a card's widest content on phones. */
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
      min-inline-size: 0;
      align-content: start;
    }
    .aside:empty {
      display: none;
    }
    @container (min-width: 56rem) {
      .frame:not(.roomy) {
        grid-template-columns: minmax(11rem, 14rem) minmax(0, 1fr);
        align-items: start;
      }
    }
    @container (min-width: 78rem) {
      .frame {
        grid-template-columns: minmax(11rem, 14rem) minmax(0, 1fr);
        align-items: start;
      }
    }
    /* A record without steps gives the work the whole width. */
    .frame.frame:has(> .aside:empty),
    .frame.roomy:has(> .aside:empty) {
      grid-template-columns: minmax(0, 1fr);
    }
  `,
})
export class RecordLayout {
  readonly roomy = input(false, { transform: booleanAttribute });
  /** The steps stand beside the work, not above it. */
  readonly beside = signal(true);

  constructor() {
    if (typeof ResizeObserver !== 'function') return;
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const observer = new ResizeObserver(([entry]) => {
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      this.beside.set(
        entry.contentRect.width >= (this.roomy() ? 78 : 56) * rem,
      );
    });
    observer.observe(host);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}

/**
 * Labelled record facts in a responsive grid of groups: two columns when the
 * work area is wide, one when it is narrow.
 */
@Component({
  selector: 'nabs-fact-grid',
  template: `<div class="grid"><ng-content /></div>`,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .grid {
      display: grid;
      gap: var(--section-gap);
      align-items: start;
    }
    @container (min-width: 44rem) {
      .grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `,
})
export class FactGrid {}
