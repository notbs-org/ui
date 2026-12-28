import { ActionIcon } from './action-icon';
import { RequiredFields } from './required-fields';
import {
  Component,
  computed,
  effect,
  inject,
  Injectable,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmBreadcrumbImports } from '@spartan-ng/helm/breadcrumb';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import {
  readPositionFacts,
  withNetStatus,
  type PositionFacts,
} from './article-bom-api';
import { ArticleApi } from './article-api';
import {
  bomExport,
  readExplosion,
  readWhereUsed,
  validBomPieces,
  type GrossNode,
} from './bom-analysis-api';
import { bomFragment, type ArticleRevision } from './bom-articles';
import { bomExplorerAccess } from './bom-explorer-access';
import { bomExplorerRoute } from './bom-explorer-api';
import { bomTrail, bomTrailState, type BomStep } from './bom-trail';
import { BomTree, type BomTreeLink } from './bom-tree';
import { BuildReadiness, materialNeedsReader } from './material-needs';
import { buildPieces, versionName } from './bom-pin';
import type { Message } from './messages';
import { offerExport } from './table-export';
import { Preferences } from './preferences';
import type { PartQuantity } from './part-quantity';
import { Values } from './values';
import { Feedback, Section, StatusLabel } from './ui';

type Structure =
  | { kind: 'loading' }
  | { kind: 'error'; message: Message }
  | { kind: 'none' }
  | {
      kind: 'tree';
      value: Extract<
        Awaited<ReturnType<typeof readExplosion>>,
        { value: unknown }
      >['value'];
    };

/** One way from a finished product down to this article. */
interface Way {
  id: string;
  steps: BomStep[];
  /** How much of this article the last step takes. */
  used?: PartQuantity;
  draft?: boolean;
}

/** The assemblies of a way, whatever their revisions. */
const route = (steps: readonly BomStep[]) =>
  steps.map(({ sku }) => sku).join('>');
/** The pieces asked for per assembly, so that a look at a part and the way
 * back keep the calculation. */
@Injectable({ providedIn: 'root' })
class PiecesMemory {
  readonly asked = new Map<string, string>();
}

/** Ways shown before "All uses" leads to the rest. */
const maxWays = 4;

// The bill of materials of an assembly and the way up from it, on the article
// page. A subassembly opens its own tree here, a bought part its article.
// Changes stay in the BOM editor; this view only reads.
@Component({
  selector: 'nabs-article-bom',
  imports: [
    RequiredFields,
    ActionIcon,
    BomTree,
    BuildReadiness,
    Feedback,
    HlmBreadcrumbImports,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    ReactiveFormsModule,
    RouterLink,
    Section,
    StatusLabel,
  ],
  template: `
    @let shown = structure();
    <nabs-section [title]="t()('articleBom')">
      @if (ways().length) {
        <div class="ways">
          <span class="text-sm text-muted-foreground">{{
            t()(trail().length ? 'articleBomWayUp' : 'articleBomWaysUp')
          }}</span>
          @for (way of ways(); track way.id) {
            <nav hlmBreadcrumb [aria-label]="t()('articleBomWayUp')">
              <ol hlmBreadcrumbList>
                @for (step of way.steps; track $index) {
                  @let target = stepLink(way, $index);
                  <li hlmBreadcrumbItem>
                    <a
                      class="font-medium text-foreground"
                      [title]="step.name"
                      [routerLink]="target.route"
                      [queryParams]="target.queryParams"
                      [fragment]="target.fragment"
                      [state]="target.state"
                      >{{ step.name || step.sku }}</a
                    >
                  </li>
                  <li hlmBreadcrumbSeparator></li>
                }
                <li hlmBreadcrumbItem>
                  @if (way.draft) {
                    <nabs-status-label tone="warning">{{
                      t()('bomDraftStatus')
                    }}</nabs-status-label>
                  }
                  <span hlmBreadcrumbPage>{{ sku() }}</span>
                  @if (way.used; as used) {
                    <span>{{
                      t()('articleUsedInPieces').replace(
                        '{pieces}',
                        format().quantity(used.value, used.unit)
                      )
                    }}</span>
                  }
                </li>
              </ol>
            </nav>
          }
          @if (moreWays()) {
            <a
              class="text-sm"
              [routerLink]="[base, 'where-used', sku()]"
              [queryParams]="access.scopeQuery()"
              >{{ t()('articleBomAllUses') }}</a
            >
          }
        </div>
      }
      @switch (shown.kind) {
        @case ('loading') {
          <nabs-feedback [message]="t()('articleBomLoading')" />
        }
        @case ('error') {
          <nabs-feedback tone="error" [message]="t()(shown.message)" />
        }
        @case ('none') {
          <p class="m-0">
            {{
              t()(
                access.canDraft() ? 'articleBomNone' : 'articleBomNoneReleased'
              )
            }}
          </p>
        }
        @case ('tree') {
          <div class="summary">
            @if (choices().length > 1) {
              <span class="flex items-center gap-2">
                <label hlmLabel for="article-bom-revision">{{
                  t()('articleBomRevisionPick')
                }}</label>
                <hlm-native-select
                  selectId="article-bom-revision"
                  [value]="shown.value.root.revision"
                  (valueChange)="pick($event)"
                >
                  @for (choice of choices(); track choice.revision) {
                    <option hlmNativeSelectOption [value]="choice.revision">
                      {{ choiceLabel(choice) }}
                    </option>
                  }
                </hlm-native-select>
              </span>
            } @else {
              @if (!draft()) {
                <span>{{
                  t()('articleBomRevision').replace(
                    '{revision}',
                    shown.value.root.revision
                  )
                }}</span>
              }
            }
            @if (draft()) {
              <span class="flex flex-wrap items-center gap-2">
                <nabs-status-label tone="warning">{{
                  t()('bomDraftStatus')
                }}</nabs-status-label>
                <span class="text-sm">{{ t()('articleBomDraftNote') }}</span>
              </span>
            }
            <form
              class="pieces"
              novalidate
              (submit)="$event.preventDefault(); calculate()"
            >
              <label hlmLabel for="article-bom-pieces">{{
                t()('articleBomPieces')
              }}</label>
              <input
                hlmInput
                id="article-bom-pieces"
                inputmode="numeric"
                [formControl]="piecesInput"
                [attr.aria-invalid]="invalid()"
                [aria-describedby]="
                  invalid() ? 'article-bom-pieces-error' : null
                "
              />
              <button hlmBtn variant="outline" type="submit">
                <nabs-action-icon action="calculate" />{{
                  t()('articleBomCalculate')
                }}
              </button>
            </form>
            <!-- The revision page changes a draft, releases it and starts the
                 next one. -->
            <a
              hlmBtn
              variant="outline"
              class="no-underline"
              [routerLink]="[base, sku(), shown.value.root.revision]"
              [queryParams]="access.scopeQuery()"
              ><nabs-action-icon
                [action]="access.canDraft() ? 'edit' : 'open'"
              />{{
                t()(access.canDraft() ? 'articleBomEdit' : 'articleBomHistory')
              }}</a
            >
          </div>
          @if (invalid()) {
            <nabs-feedback
              id="article-bom-pieces-error"
              tone="error"
              [message]="t()('articleBomPiecesInvalid')"
            />
          } @else {
            <nabs-build-readiness
              class="mb-3 block"
              [reader]="needs"
              [withLink]="!draft()"
            />
            <nabs-bom-tree
              [nodes]="shown.value.tree"
              [label]="t()('articleBom') + ' · ' + sku()"
              [pieces]="pieces()"
              [facts]="netFacts()"
              [link]="link()"
              [memory]="memory(shown.value.root.identifier)"
            />
            @if (covered()) {
              <p class="note">{{ t()('bomTreeStockNote') }}</p>
            }
          }
        }
      }
    </nabs-section>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--section-gap);
      min-inline-size: 0;
    }
    .ways {
      display: grid;
      gap: var(--space-1);
      margin-block-end: var(--space-3);
      overflow-wrap: anywhere;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-4);
      align-items: center;
      margin-block-end: var(--space-3);
    }
    .summary > a {
      margin-inline-start: auto;
    }
    .pieces {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .pieces input {
      inline-size: 6rem;
    }
    .note {
      color: var(--muted);
      font-size: 0.8125rem;
    }
  `,
})
export class ArticleBom {
  readonly articleId = input.required<string>();
  readonly sku = input.required<string>();
  readonly name = input.required<string>();
  /** The revisions this person may read, the one to show first; null when
   * they could not be listed. */
  readonly revisions = input<readonly ArticleRevision[] | null>(null);
  /** The revision named by the link, such as the one an assembly pins. */
  readonly revision = input<string | null>(null);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly remembered = inject(PiecesMemory);
  protected readonly base = bomExplorerRoute;
  protected readonly access = bomExplorerAccess(signal(null));
  protected readonly piecesInput = new FormControl('1', { nonNullable: true });
  protected readonly pieces = signal('1');
  protected readonly invalid = signal(false);
  protected readonly structure = signal<Structure>({ kind: 'loading' });
  protected readonly facts = signal<ReadonlyMap<string, PositionFacts>>(
    new Map(),
  );
  private readonly readTrail = bomTrail();
  /** The assemblies the person came down through, the topmost first. */
  protected readonly trail = signal<readonly BomStep[]>([]);
  private readonly uses = signal<readonly Way[]>([]);
  protected readonly moreWays = signal(false);
  /** The way the person came first, then the other places it is used in. */
  protected readonly ways = computed((): Way[] => {
    const trail = this.trail();
    const uses = this.uses();
    if (!trail.length) return [...uses];
    const id = route(trail);
    return [
      {
        id: 'trail',
        steps: [...trail],
        used: uses.find((way) => way.id === id)?.used,
      },
      ...uses.filter((way) => way.id !== id),
    ];
  });
  protected readonly choices = computed(() => this.revisions() ?? []);
  private readonly chosen = computed(
    () => this.revision() ?? this.choices()[0]?.revision,
  );
  protected readonly draft = computed(() => {
    const shown = this.structure();
    return (
      shown.kind === 'tree' &&
      this.choices().some(
        ({ revision, status }) =>
          revision === shown.value.root.revision && status === 'draft',
      )
    );
  });
  /** What these pieces still need, net of finished subassemblies. */
  protected readonly needs = materialNeedsReader(
    computed(() => {
      const shown = this.structure();
      const quantity = this.pieces();
      return shown.kind === 'tree' && buildPieces.test(quantity)
        ? { sku: this.sku(), revision: shown.value.root.revision, quantity }
        : null;
    }),
  );
  protected readonly netFacts = computed(() => {
    const shown = this.structure();
    return shown.kind === 'tree'
      ? withNetStatus(this.facts(), shown.value.tree, this.needs.needs())
      : this.facts();
  });
  /** Whether a position shows the status that the note explains. */
  protected readonly covered = computed(() =>
    [...this.netFacts().values()].some(({ status }) => status === 'covered'),
  );

  /** A subassembly opens its tree in the revision this one pins, and takes
   * the way down with it; a bought part opens its article. */
  protected readonly link = computed(() => {
    const shown = this.structure();
    const query = this.access.scopeQuery();
    const above: BomStep[] =
      shown.kind === 'tree'
        ? [
            ...this.trail(),
            {
              sku: this.sku(),
              revision: shown.value.root.revision,
              name: this.name(),
              articleId: this.articleId(),
            },
          ]
        : [];
    const steps =
      shown.kind === 'tree'
        ? stepsAbove(shown.value.tree, this.facts())
        : new Map<string, BomStep[]>();
    return (
      node: GrossNode,
      facts?: PositionFacts,
      section?: string,
    ): BomTreeLink => ({
      route: facts?.articleId
        ? ['/products', facts.articleId]
        : [this.base, 'article', node.sku],
      queryParams: query,
      ...(section
        ? { fragment: section }
        : node.kind === 'assembly'
          ? {
              fragment: bomFragment(node.revision),
              state: bomTrailState([...above, ...(steps.get(node.path) ?? [])]),
            }
          : {}),
    });
  });

  protected stepLink(way: Way, index: number): BomTreeLink {
    const step = way.steps[index];
    return {
      route: step.articleId
        ? ['/products', step.articleId]
        : [this.base, 'article', step.sku],
      queryParams: this.access.scopeQuery(),
      fragment: bomFragment(step.revision),
      state: bomTrailState(way.steps.slice(0, index)),
    };
  }

  protected memory(identifier: string) {
    const scope = this.access.scopeQuery();
    return [scope?.tenant, scope?.organization, identifier].join(' ');
  }

  protected choiceLabel({ revision, status, effective }: ArticleRevision) {
    const t = this.t();
    return [
      versionName(t, revision),
      ...(status === 'draft' ? [] : [t('bomReleasedStatus')]),
      ...(effective ? [] : [t('articleBomNotEffective')]),
    ].join(' · ');
  }

  /** The revision is part of the address: it can be kept and gone back to. */
  protected pick(revision: string | null | undefined) {
    const shown = this.structure();
    if (
      !revision ||
      (shown.kind === 'tree' && shown.value.root.revision === revision)
    )
      return;
    void this.router.navigate(['/products', this.articleId()], {
      queryParams: this.access.scopeQuery(),
      fragment: bomFragment(revision),
      state: bomTrailState(this.trail()),
    });
  }

  constructor() {
    effect(() => {
      const asked = this.remembered.asked.get(this.memory(this.sku())) ?? '1';
      this.pieces.set(asked);
      untracked(() => this.piecesInput.reset(asked));
      this.invalid.set(false);
    });
    offerExport(() => {
      const shown = this.structure();
      return shown.kind === 'tree'
        ? bomExport(
            shown.value.root,
            shown.value.quantity,
            '',
            false,
            this.needs.exportFrom(),
          )
        : null;
    });
    // Where it is used does not depend on the revision or number of pieces.
    effect((onCleanup) => {
      const sku = this.sku();
      this.uses.set([]);
      this.moreWays.set(false);
      this.trail.set(this.readTrail());
      if (!this.access.context()) return;
      const drafts = this.access.canDraft();
      const active = new AbortController();
      onCleanup(() => active.abort());
      const owner = untracked(() => this.access.owner(active.signal));
      void readWhereUsed(owner, { sku }, 'paths', '', null, drafts, 50).then(
        (result) => {
          if (!owner.current() || !('value' in result)) return;
          // One way per product, not one per revision of it: the latest
          // released one, else a draft.
          const ways = new Map<string, Way>();
          for (const row of result.value.items) {
            if (row.kind !== 'paths') continue;
            const id = route(row.steps);
            const draft = row.steps.some((step) => step.draft);
            const known = ways.get(id);
            if (known && draft && !known.draft) continue;
            ways.set(id, {
              id,
              steps: row.steps.map(({ sku, revision, name }) => ({
                sku,
                revision,
                name,
              })),
              used: row.steps.at(-1)?.used,
              draft,
            });
          }
          // A draft of a subassembly that no product pins yet is no way of its
          // own next to the product's.
          for (const id of ways.keys())
            if ([...ways.keys()].some((other) => other.endsWith(`>${id}`)))
              ways.delete(id);
          this.moreWays.set(
            !!result.value.next ||
              !result.value.complete ||
              ways.size > maxWays,
          );
          this.uses.set([...ways.values()].slice(0, maxWays));
        },
      );
    });
    effect((onCleanup) => {
      const sku = this.sku();
      const pieces = this.pieces();
      const revisions = this.revisions();
      const revision = this.chosen();
      this.structure.set({ kind: 'loading' });
      this.facts.set(new Map());
      if (this.access.error()) {
        this.structure.set({ kind: 'error', message: 'bomDenied' });
        return;
      }
      if (!this.access.context()) return;
      if (revisions && !revision) {
        this.structure.set({ kind: 'none' });
        return;
      }
      const active = new AbortController();
      onCleanup(() => active.abort());
      const owner = untracked(() => this.access.owner(active.signal));
      const subject = { sku, ...(revision ? { revision } : {}) };
      void readExplosion(owner, subject, pieces, '').then((result) => {
        if (!owner.current()) return;
        if (!('value' in result)) {
          this.structure.set(
            result.message === 'bomMissingRevision'
              ? { kind: 'none' }
              : { kind: 'error', message: result.message },
          );
          return;
        }
        this.structure.set({ kind: 'tree', value: result.value });
        const permissions = untracked(
          () => this.api.grant()?.permissions ?? [],
        );
        void readPositionFacts(
          { owner, permissions },
          result.value.tree,
          (position, fact) => {
            if (!owner.current()) return;
            this.facts.update((facts) => {
              const next = new Map(facts);
              next.set(position, { ...next.get(position), ...fact });
              return next;
            });
          },
        );
      });
    });
  }

  protected calculate() {
    const value = this.piecesInput.value.trim();
    const valid = validBomPieces(value);
    this.invalid.set(!valid);
    // No figures of an earlier number of pieces stay below a wrong one.
    if (!valid) return;
    this.pieces.set(value);
    this.remembered.asked.set(this.memory(this.sku()), value);
  }
}

/** Per subassembly of the tree, the assemblies between it and the root. */
function stepsAbove(
  tree: readonly GrossNode[],
  facts: ReadonlyMap<string, PositionFacts>,
) {
  const above = new Map<string, BomStep[]>();
  const walk = (nodes: readonly GrossNode[], steps: BomStep[]) => {
    for (const node of nodes) {
      above.set(node.path, steps);
      if (!node.revision) continue;
      const { sku, name, revision } = node;
      const articleId = facts.get(sku)?.articleId;
      walk(node.children, [
        ...steps,
        { sku, name, revision, ...(articleId ? { articleId } : {}) },
      ]);
    }
  };
  walk(tree, []);
  return above;
}
