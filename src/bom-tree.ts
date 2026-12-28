import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injectable,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { RouterLink, type Params } from '@angular/router';
import {
  LucideBoxes,
  LucideChevronRight,
  LucidePackage,
  LucidePencilRuler,
} from '@lucide/angular';
import type { PositionFacts } from './article-bom-api';
import type { GrossNode } from './bom-analysis-api';
import type { NetStatus } from './material-needs-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Values } from './values';
import { StatusLabel } from './ui';
import { UnitPipe } from './unit-pipe';

export interface BomNodeSelection {
  node: GrossNode;
  trigger: HTMLElement;
}

export interface BomTreeLink {
  route: readonly string[];
  queryParams?: Params;
  fragment?: string;
  state?: Record<string, unknown>;
}

interface Saved {
  open: ReadonlySet<string>;
  focus: string;
  /** The position whose link was followed: scrolled to on the way back. */
  left?: string;
}

/** What was open in each tree, so that going back shows it unchanged. */
@Injectable({ providedIn: 'root' })
class BomTreeMemory {
  readonly trees = new Map<string, Saved>();
}

interface Row {
  node: GrossNode;
  level: number;
  parent: string | null;
  position: number;
  size: number;
  open: boolean;
  // Per ancestor level: whether its line continues below this row.
  guides: boolean[];
  last: boolean;
}

const statusTone = {
  inStock: 'success',
  onOrder: 'warning',
  drafted: 'warning',
  short: 'error',
  build: 'warning',
  covered: 'neutral',
} as const satisfies Record<NetStatus, string>;
const statusLabel = {
  inStock: 'bomTreeInStock',
  onOrder: 'bomTreeOnOrder',
  drafted: 'bomTreeDrafted',
  short: 'bomTreeShort',
  build: 'bomTreeBuild',
  covered: 'bomTreeCovered',
} as const satisfies Record<NetStatus, Message>;

function assemblies(nodes: readonly GrossNode[], depth: number): string[] {
  return nodes.flatMap((node) =>
    node.children.length && node.kind === 'assembly' && depth > 0
      ? [node.path, ...assemblies(node.children, depth - 1)]
      : [],
  );
}

// A bill of materials as a tree, one row per position: symbol for assembly or
// bought part, level, quantity per parent and in total, unit, stock status and
// a drawing mark. Keyboard use follows a file tree: arrows move and open,
// Home and End jump, Enter opens the article.
@Component({
  selector: 'nabs-bom-tree',
  imports: [
    HlmButton,
    UnitPipe,
    ActionIcon,
    RouterLink,
    StatusLabel,
    LucideBoxes,
    LucideChevronRight,
    LucidePackage,
    LucidePencilRuler,
  ],
  template: `
    @if (nested()) {
      <div class="tools">
        <button hlmBtn variant="outline" type="button" (click)="expandAll()">
          <nabs-action-icon action="expand" />
          {{ t()('bomTreeExpandAll') }}
        </button>
        <button hlmBtn variant="outline" type="button" (click)="collapseAll()">
          <nabs-action-icon action="collapse" />
          {{ t()('bomTreeCollapseAll') }}
        </button>
      </div>
    }
    <div class="head" aria-hidden="true">
      <span>{{ t()('bomTreeArticle') }}</span>
      <span class="num">{{ t()('bomTreePerParent') }}</span>
      <span class="num">{{ totalLabel() }}</span>
      <span>{{ t()('bomTreeUnit') }}</span>
      <span>{{ t()('bomTreeStock') }}</span>
      <span
        ><span class="sr-only">{{ t()('bomTreeDrawing') }}</span></span
      >
    </div>
    <div
      role="tree"
      class="tree"
      [attr.aria-label]="label()"
      (keydown)="key($event)"
    >
      @for (row of rows(); track row.node.path) {
        @let node = row.node;
        @let fact = facts().get(node.sku);
        <div
          role="treeitem"
          class="row"
          [class.focused]="row.node.path === focus()"
          [attr.data-path]="node.path"
          [attr.aria-level]="row.level"
          [attr.aria-setsize]="row.size"
          [attr.aria-posinset]="row.position"
          [attr.aria-expanded]="node.children.length ? row.open : null"
          [attr.tabindex]="node.path === focus() ? 0 : -1"
          [style.--indent]="indent(row)"
          (focus)="focus.set(node.path)"
        >
          <span class="main">
            @for (line of row.guides; track $index) {
              <span class="guide" [class.line]="line"></span>
            }
            @if (row.level > 1) {
              <span class="guide elbow" [class.last]="row.last"></span>
            }
            @if (node.children.length) {
              <span
                class="toggle"
                [class.open]="row.open"
                aria-hidden="true"
                (click)="toggle(row)"
                ><svg lucideChevronRight></svg
              ></span>
            } @else {
              <span class="toggle"></span>
            }
            <span
              class="symbol"
              [class.assembly]="node.kind === 'assembly'"
              [attr.title]="
                t()(
                  node.kind === 'assembly' ? 'bomTreeAssembly' : 'bomTreePart'
                )
              "
            >
              @if (node.kind === 'assembly') {
                <svg lucideBoxes aria-hidden="true"></svg>
              } @else {
                <svg lucidePackage aria-hidden="true"></svg>
              }
            </span>
            <span class="sr-only"
              >{{
                t()(
                  node.kind === 'assembly' ? 'bomTreeAssembly' : 'bomTreePart'
                )
              }}, {{ t()('bomTreeLevel').replace('{level}', '' + row.level) }}:
            </span>
            <span class="level" aria-hidden="true">{{ row.level }}</span>
            <span class="name">
              @if (inspectable()) {
                <a
                  href=""
                  tabindex="-1"
                  class="sku"
                  (click)="
                    $event.preventDefault();
                    selected.emit({ node, trigger: row$(node.path) })
                  "
                  >{{ node.sku }}</a
                >
              } @else {
                @let target = link()(node, fact);
                <a
                  tabindex="-1"
                  class="sku"
                  [routerLink]="target.route"
                  [queryParams]="target.queryParams"
                  [fragment]="target.fragment"
                  [state]="target.state"
                  (click)="leave(node.path)"
                  >{{ node.sku }}</a
                >
              }
              <span class="title">{{ node.name }}</span>
            </span>
          </span>
          <span class="num cell first">
            {{ number(node.per_parent) }}
            <span class="cell-label">{{ t()('bomPerParent') }}</span>
          </span>
          <span class="num cell">
            {{ number(node.quantity) }}
            <span class="cell-label">{{ t()('bomTreeInTotal') }}</span>
          </span>
          <span class="cell unit">{{ node.unit | nabsUnit }}</span>
          <span class="cell">
            @if (fact?.status; as status) {
              <nabs-status-label [tone]="tone[status]">{{
                t()(labels[status])
              }}</nabs-status-label>
            }
          </span>
          <span class="cell drawing">
            @if (fact?.drawing && fact?.articleId) {
              @let files = link()(node, fact, 'documents');
              <a
                tabindex="-1"
                [routerLink]="files.route"
                [queryParams]="files.queryParams"
                [fragment]="files.fragment"
                [attr.title]="t()('bomTreeDrawingAvailable')"
                [attr.aria-label]="
                  t()('bomTreeOpenDrawing').replace('{sku}', node.sku)
                "
                ><svg lucidePencilRuler aria-hidden="true"></svg
              ></a>
            }
          </span>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      container: bom-tree / inline-size;
      --guide: 1.25rem;
      --columns: minmax(0, 1fr) 6rem 7rem 3.5rem 7rem 2rem;
    }
    .tools {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin-block-end: var(--space-3);
    }
    .head,
    .row {
      display: grid;
      grid-template-columns: var(--columns);
      align-items: center;
      column-gap: var(--space-3);
      padding-inline: var(--space-2);
    }
    .head {
      font-size: 0.8125rem;
      color: var(--muted);
      padding-block: var(--space-1);
      border-block-end: var(--border-width) solid var(--edge);
    }
    .num {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
    .row {
      min-block-size: 2.5rem;
      border-block-end: var(--border-width) solid var(--edge);
      outline: none;
    }
    .row:hover {
      background: var(--nav);
    }
    .row:focus-visible {
      box-shadow: inset 0 0 0 2px var(--focus);
    }
    .main {
      display: flex;
      align-items: stretch;
      min-inline-size: 0;
      align-self: stretch;
    }
    .guide {
      position: relative;
      flex: 0 0 var(--guide);
    }
    .guide.line::before,
    .elbow::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: calc(var(--guide) / 2);
      border-inline-start: var(--border-width) solid var(--edge-strong);
    }
    .elbow.last::before {
      inset-block-end: 50%;
    }
    .elbow::after {
      content: '';
      position: absolute;
      inset-block-start: 50%;
      inset-inline: calc(var(--guide) / 2) 0;
      border-block-start: var(--border-width) solid var(--edge-strong);
    }
    .toggle {
      flex: 0 0 1.5rem;
      display: grid;
      place-items: center;
      cursor: pointer;
      color: var(--muted);
    }
    .toggle svg {
      inline-size: 1rem;
      block-size: 1rem;
      transition: transform 120ms ease;
    }
    .toggle.open svg {
      transform: rotate(90deg);
    }
    .symbol {
      flex: 0 0 1.5rem;
      display: grid;
      place-items: center;
      color: var(--muted);
    }
    .symbol.assembly {
      color: var(--accent);
    }
    .symbol svg {
      inline-size: 1.05rem;
      block-size: 1.05rem;
    }
    .level {
      align-self: center;
      flex: 0 0 auto;
      margin-inline: var(--space-1) var(--space-2);
      min-inline-size: 1.25rem;
      padding-inline: 0.3rem;
      border-radius: 999px;
      background: var(--nav);
      color: var(--muted);
      font-size: 0.6875rem;
      line-height: 1.1rem;
      text-align: center;
    }
    .name {
      align-self: center;
      display: flex;
      flex-wrap: wrap;
      column-gap: var(--space-2);
      min-inline-size: 0;
      padding-block: var(--space-1);
      overflow-wrap: anywhere;
    }
    .sku {
      font-weight: 600;
    }
    .title {
      color: var(--muted);
    }
    .drawing a {
      display: inline-grid;
      place-items: center;
      color: var(--accent);
    }
    .drawing svg {
      inline-size: 1rem;
      block-size: 1rem;
    }
    /* Read out on wide screens, shown on a phone. */
    .cell-label {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    /* Phone: the position on one line, its figures on a second line
       below the name. */
    @container bom-tree (inline-size < 40rem) {
      .head {
        display: none;
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        column-gap: var(--space-3);
        row-gap: 0;
        padding-block: var(--space-1);
      }
      .main {
        flex-basis: 100%;
      }
      .cell {
        font-size: 0.8125rem;
        color: var(--muted);
        text-align: start;
      }
      .cell.first {
        padding-inline-start: var(--indent);
      }
      .cell:empty {
        display: none;
      }
      .cell-label {
        position: static;
        inline-size: auto;
        block-size: auto;
        clip-path: none;
      }
      .unit {
        display: none;
      }
    }
  `,
})
export class BomTree {
  readonly nodes = input.required<readonly GrossNode[]>();
  readonly label = input.required<string>();
  readonly pieces = input('1');
  readonly facts = input<ReadonlyMap<string, PositionFacts>>(new Map());
  // Where the article of a position opens; `section` selects a tab there.
  readonly link = input<
    (node: GrossNode, facts?: PositionFacts, section?: string) => BomTreeLink
  >(() => ({ route: [] }));
  /** Keeps what is open under this name while the software is open. */
  readonly memory = input<string>();
  // In BOM Explorer a position opens its details beside the tree instead.
  readonly inspectable = input(false);
  readonly selected = output<BomNodeSelection>();
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly tone = statusTone;
  protected readonly labels = statusLabel;
  private readonly saved = inject(BomTreeMemory).trees;
  private readonly injector = inject(Injector);
  private readonly remembered = () => {
    const memory = this.memory();
    return memory ? this.saved.get(memory) : undefined;
  };
  // Assemblies of the first level start open.
  protected readonly open = linkedSignal<
    readonly GrossNode[],
    ReadonlySet<string>
  >({
    source: this.nodes,
    computation: (nodes) =>
      this.remembered()?.open ?? new Set(assemblies(nodes, 1)),
  });
  protected readonly focus = linkedSignal({
    source: this.nodes,
    computation: (nodes) => this.remembered()?.focus || (nodes[0]?.path ?? ''),
  });
  protected readonly nested = computed(
    () => assemblies(this.nodes(), 1).length > 0,
  );
  protected readonly rows = computed(() => {
    const open = this.open();
    const rows: Row[] = [];
    const walk = (
      list: readonly GrossNode[],
      level: number,
      parent: string | null,
      guides: boolean[],
    ) =>
      list.forEach((node, index) => {
        const last = index === list.length - 1;
        const expanded = open.has(node.path);
        rows.push({
          node,
          level,
          parent,
          position: index + 1,
          size: list.length,
          open: expanded,
          guides,
          last,
        });
        if (expanded && node.children.length)
          walk(
            node.children,
            level + 1,
            node.path,
            level > 1 ? [...guides, !last] : guides,
          );
      });
    walk(this.nodes(), 1, null, []);
    return rows;
  });
  protected readonly totalLabel = computed(() =>
    this.t()('bomTreeTotal').replace('{pieces}', this.number(this.pieces())),
  );
  private readonly pending = signal<string | null>(null);

  constructor() {
    effect(() => {
      const memory = this.memory();
      const left = memory ? this.saved.get(memory)?.left : undefined;
      if (!memory || !this.nodes().length) return;
      this.saved.set(memory, { open: this.open(), focus: this.focus() });
      if (left)
        afterNextRender(
          () => this.element(left)?.scrollIntoView({ block: 'center' }),
          { injector: this.injector },
        );
    });
  }

  protected leave(path: string) {
    this.focus.set(path);
    const memory = this.memory();
    if (memory)
      this.saved.set(memory, { open: this.open(), focus: path, left: path });
  }

  protected number(value: string) {
    return this.format().decimal(value);
  }

  protected indent(row: Row) {
    const guides = row.guides.length + (row.level > 1 ? 1 : 0);
    return `calc(${guides} * var(--guide) + 3rem)`;
  }

  protected row$(path: string): HTMLElement {
    return this.element(path) ?? this.host.nativeElement;
  }

  private element(path: string) {
    return [
      ...this.host.nativeElement.querySelectorAll<HTMLElement>(
        '[role=treeitem]',
      ),
    ].find((item) => item.dataset['path'] === path);
  }

  expandAll() {
    this.open.set(new Set(assemblies(this.nodes(), 16)));
  }

  collapseAll() {
    this.open.set(new Set());
    const top = this.rows().find((row) => row.level === 1);
    const current = this.rows().find((row) => row.node.path === this.focus());
    if (current && current.level > 1 && top) this.focus.set(top.node.path);
  }

  protected toggle(row: Row) {
    this.setOpen(row.node.path, !row.open);
    this.focus.set(row.node.path);
  }

  private setOpen(path: string, value: boolean) {
    this.open.update((open) => {
      const next = new Set(open);
      if (value) next.add(path);
      else next.delete(path);
      return next;
    });
  }

  private move(path: string | undefined) {
    if (!path) return;
    this.focus.set(path);
    this.pending.set(path);
    requestAnimationFrame(() => {
      if (this.pending() !== path) return;
      this.element(path)?.focus();
    });
  }

  protected key(event: KeyboardEvent) {
    const rows = this.rows();
    const index = rows.findIndex((row) => row.node.path === this.focus());
    const row = rows[index];
    if (!row) return;
    switch (event.key) {
      case 'ArrowDown':
        this.move(rows[index + 1]?.node.path);
        break;
      case 'ArrowUp':
        this.move(rows[index - 1]?.node.path);
        break;
      case 'Home':
        this.move(rows[0]?.node.path);
        break;
      case 'End':
        this.move(rows.at(-1)?.node.path);
        break;
      case 'ArrowRight':
        if (!row.node.children.length) return;
        if (!row.open) this.setOpen(row.node.path, true);
        else this.move(row.node.children[0]?.path);
        break;
      case 'ArrowLeft':
        if (row.open) this.setOpen(row.node.path, false);
        else this.move(row.parent ?? undefined);
        break;
      case 'Enter':
        this.element(row.node.path)
          ?.querySelector<HTMLAnchorElement>('a.sku')
          ?.click();
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
