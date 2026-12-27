import { Component, computed, inject, input } from '@angular/core';
import { LucideBoxes, LucidePackage } from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { versionName } from './bom-pin';
import { Preferences } from './preferences';

/** The version of an article or its bill of materials beside its number;
 * nothing where none is known. */
@Component({
  selector: 'nabs-article-version',
  imports: [HlmBadge],
  // The space also parts number and version when read aloud or copied.
  template: `@if (text(); as label) {
    {{ ' '
    }}<span
      hlmBadge
      variant="outline"
      class="align-middle font-sans tabular-nums [a_&]:border-primary/40 [a_&]:text-primary"
      [title]="t()('unitVersionLabel') + ' ' + label"
      >{{ label }}</span
    >
  }`,
})
export class ArticleVersionBadge {
  readonly label = input.required<string | null | undefined>();
  protected readonly t = inject(Preferences).t;
  protected readonly text = computed(() => {
    const label = this.label();
    return label ? versionName(this.t(), label) : null;
  });
}

/** Tells an assembly from a single part, as the bill of materials does. */
@Component({
  selector: 'nabs-part-icon',
  imports: [LucideBoxes, LucidePackage],
  host: {
    class: 'me-1.5 inline-flex align-middle text-muted-foreground',
    '[title]': 'label()',
  },
  template: `@if (assembly()) {
      <svg lucideBoxes class="size-4" aria-hidden="true"></svg>
    } @else {
      <svg lucidePackage class="size-4" aria-hidden="true"></svg>
    }
    <span class="sr-only">{{ label() }}</span>`,
})
export class PartIcon {
  readonly assembly = input.required<boolean>();
  private readonly t = inject(Preferences).t;
  protected readonly label = computed(() =>
    this.t()(this.assembly() ? 'bomTreeAssembly' : 'bomTreePart'),
  );
}
