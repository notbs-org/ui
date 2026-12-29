import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmButton } from '@spartan-ng/helm/button';
import { ArticleVersionBadge, PartIcon } from './article-version';
import { DateField } from './date-field';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { blank, RequiredFields } from './required-fields';
import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  bomExport,
  readExplosion,
  readWhereUsed,
  validBomPieces,
  type UsageMode,
} from './bom-analysis-api';
import { bomExplorerAccess } from './bom-explorer-access';
import { bomExplorerRoute } from './bom-explorer-api';
import { BomTree, type BomNodeSelection } from './bom-tree';
import { BomProcess } from './bom-process';
import { pinName, validRevision, validSku, type RevisionPin } from './bom-pin';
import { offerExport } from './table-export';
import { Preferences } from './preferences';
import { Values } from './values';
import { recordLinkScope } from './record-links';
import {
  ContextPanel,
  type Crumb,
  Feedback,
  ListPanel,
  PageHeading,
  Section,
} from './ui';
import { UnitPipe } from './unit-pipe';

type AnalysisResult =
  | { kind: 'gross'; result: Awaited<ReturnType<typeof readExplosion>> }
  | { kind: 'usage'; result: Awaited<ReturnType<typeof readWhereUsed>> };

@Component({
  imports: [
    ArticleVersionBadge,
    PartIcon,
    HlmLabel,
    HlmInput,
    HlmButton,
    UnitPipe,
    DateField,
    HlmNativeSelectImports,
    RequiredFields,
    ActionIcon,
    BomTree,
    BomProcess,
    ContextPanel,
    Feedback,
    ListPanel,
    PageHeading,
    Section,
    RouterLink,
    ReactiveFormsModule,
  ],
  templateUrl: './bom-analysis.html',
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .facts {
      display: grid;
      gap: var(--section-gap);
    }
    .structure-review {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      gap: var(--section-gap);
      align-items: start;
    }
    .structure-review:not(:has(aside)) {
      grid-template-columns: minmax(0, 1fr);
    }
    .usage-path li {
      margin-block: var(--space-2);
    }
    @media (max-width: 48rem) {
      .structure-review {
        grid-template-columns: minmax(0, 1fr);
      }
      aside {
        grid-row: 1;
      }
    }
  `,
})
export class BomAnalysis {
  private readonly route = inject(ActivatedRoute);
  protected readonly t = inject(Preferences).t;
  protected readonly pinText = (pin: RevisionPin) => pinName(this.t(), pin);
  protected readonly base = bomExplorerRoute;
  protected readonly usageMode =
    this.route.snapshot.data['analysis'] === 'usage';
  private readonly path = toSignal(this.route.paramMap, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  protected readonly subject = computed(() => {
    const sku = this.path().get('sku');
    const revision = this.path().get('revision');
    return validSku(sku) && (revision === null || validRevision(revision))
      ? { sku, revision: revision ?? undefined }
      : null;
  });
  private readonly scope = computed(() => {
    const params = this.query();
    return this.subject() && (params.keys.length === 2 || !params.keys.length)
      ? recordLinkScope(params)
      : 'invalid';
  });
  protected readonly access = bomExplorerAccess(this.scope);
  protected readonly crumbs = computed<readonly Crumb[]>(() => {
    const queryParams = this.access.scopeQuery();
    const part = this.subject();
    return [
      { label: 'bomExplorer', route: this.base, queryParams },
      ...(part?.revision
        ? [
            {
              text: this.pinText({ sku: part.sku, revision: part.revision }),
              route: [this.base, part.sku, part.revision],
              queryParams,
            },
          ]
        : []),
    ];
  });
  protected readonly date = new FormControl('', { nonNullable: true });
  protected readonly quantity = new FormControl('1', { nonNullable: true });
  protected readonly mode = new FormControl<UsageMode>('paths', {
    nonNullable: true,
  });
  private readonly queryContext = computed(() => ({
    access: this.access.context(),
    subject: this.subject(),
  }));
  private readonly applied = linkedSignal({
    source: this.queryContext,
    computation: () => ({
      quantity: '1',
      mode: 'paths' as UsageMode,
      date: '',
    }),
  });
  protected readonly cursors = linkedSignal({
    source: this.applied,
    computation: (): (string | null)[] => [null],
  });
  private readonly result = signal<AnalysisResult | null>(null);
  /** Uses in released assemblies first, uses in drafts on their own. */
  protected readonly format = inject(Values).format;
  protected readonly usageGroups = computed(() => {
    const items = this.usage()?.items ?? [];
    return [false, true]
      .map((draft) => ({
        draft,
        rows: items.filter((row) => row.draft === draft),
      }))
      .filter(({ rows }) => rows.length);
  });
  protected readonly gross = computed(() => {
    // Figures of an earlier quantity never stay beside a wrong one.
    if (this.unanswered()) return null;
    const data = this.result();
    return data?.kind === 'gross' && 'value' in data.result
      ? data.result.value
      : null;
  });
  protected readonly usage = computed(() => {
    const data = this.result();
    return data?.kind === 'usage' && 'value' in data.result
      ? data.result.value
      : null;
  });
  protected readonly failure = computed(() => {
    if (this.unanswered()) return null;
    const data = this.result();
    return data && 'message' in data.result ? data.result : null;
  });
  protected readonly pending = computed(
    () => !this.access.error() && !this.unanswered() && !this.result(),
  );
  protected readonly invalidQuantity = signal(false);
  /** The quantity asked for is empty or wrong: there is no answer to show. */
  private readonly unanswered = signal(false);
  protected readonly selected = signal<BomNodeSelection | null>(null);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('nodePanel');

  constructor() {
    offerExport(() => {
      const shown = this.gross();
      return shown
        ? bomExport(shown.root, shown.quantity, this.applied().date)
        : null;
    });
    effect(() => {
      this.queryContext();
      this.mode.reset();
      this.quantity.reset();
      this.date.reset();
      this.invalidQuantity.set(false);
      this.unanswered.set(false);
    });
    effect((onCleanup) => {
      const { access, subject } = this.queryContext();
      const { quantity, mode, date } = this.applied();
      const after = this.cursors().at(-1) ?? null;
      this.result.set(null);
      this.selected.set(null);
      if (!access || !subject) return;
      const active = new AbortController();
      onCleanup(() => active.abort());
      const owner = this.access.owner(active.signal);
      if (!owner.current()) return;
      if (this.usageMode) {
        void readWhereUsed(
          owner,
          subject,
          mode,
          date,
          after,
          this.access.canDraft(),
        ).then((result) => {
          if (owner.current()) this.result.set({ kind: 'usage', result });
        });
      } else {
        void readExplosion(owner, subject, quantity, date).then((result) => {
          if (owner.current()) this.result.set({ kind: 'gross', result });
        });
      }
    });
  }

  protected apply() {
    // An empty required field is marked and counted by the form.
    if (!this.usageMode && blank(this.quantity.value)) {
      this.invalidQuantity.set(false);
      this.unanswered.set(true);
      return;
    }
    const invalid = !this.usageMode && !validBomPieces(this.quantity.value);
    this.invalidQuantity.set(invalid);
    this.unanswered.set(invalid);
    if (!invalid) {
      this.applied.set({
        quantity: this.quantity.value,
        mode: this.mode.value,
        date: this.date.value,
      });
    }
  }

  protected move(next: string | null) {
    this.cursors.update((pages) =>
      next ? [...pages, next] : pages.slice(0, -1),
    );
  }

  protected inspect(selection: BomNodeSelection) {
    this.selected.set(selection);
    requestAnimationFrame(() => this.panel()?.nativeElement.focus());
  }

  protected dismiss() {
    const previous = this.selected();
    if (!previous) return;
    this.selected.set(null);
    previous.trigger.focus();
  }
}
