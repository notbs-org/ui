import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink, type Params } from '@angular/router';
import {
  LucideArrowUpDown,
  LucideBoxes,
  LucideCalendarX,
  LucideChevronRight,
  LucideChevronsDownUp,
  LucideChevronsUpDown,
  LucideCircleMinus,
  LucideCirclePlus,
  LucideClock,
  LucideFilePen,
  LucideEqual,
  LucideGitCompareArrows,
  LucideHammer,
  LucideInfo,
  LucideMoveRight,
  LucideNetwork,
  LucideOctagonAlert,
  LucidePackage,
  LucidePackageCheck,
  LucidePackageX,
  LucideSparkles,
  LucideStar,
  LucideTagX,
  LucideTriangleAlert,
  LucideTruck,
  LucideSigma,
  LucideWarehouse,
} from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmTabsImports } from '@spartan-ng/helm/tabs';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  readPositionFacts,
  readUsedIn,
  withNetStatus,
  type PositionFacts,
  type UsedIn,
} from './article-bom-api';
import {
  bomExport,
  readExplosion,
  type GrossNode,
  type GrossStructure,
  type Money,
} from './bom-analysis-api';
import { BomDraftCreate } from './bom-draft-create';
import {
  bomExplorerRoute,
  type BomDetailRecord,
  type BomOwner,
  type BomSummary,
} from './bom-explorer-api';
import {
  checkPlausibility,
  compareParts,
  flatten,
  markReference,
  moneyDelta,
  unmarkReference,
  type Change,
  type Difference,
  type Finding,
  type Plausibility,
  type Severity,
} from './bom-workbench-api';
import { BuildReadiness, materialNeedsReader } from './material-needs';
import type { NetStatus } from './material-needs-api';
import { pinName, versionName, type RevisionPin } from './bom-pin';
import type { Message } from './messages';
import { PageSearch, type PageSearchContext } from './page-search';
import { offerExport } from './table-export';
import { Preferences } from './preferences';
import { Feedback, StatusLabel } from './ui';
import { Values } from './values';
import { askWorkspaceAssistant } from './workspace-assistant-api';
import { UnitPipe } from './unit-pipe';

type View = 'structure' | 'compare' | 'analysis';
type Problem = 'supplier' | 'price' | 'stock' | 'validity' | 'finding';
type Sort = 'position' | 'sku' | 'cost';

interface Row {
  node: GrossNode;
  level: number;
  parent: string | null;
  position: number;
  size: number;
  open: boolean;
  problems: Problem[];
  // A collapsed assembly with a problem somewhere below it.
  below: boolean;
}

type Load<T> =
  | { state: 'idle' }
  | { state: 'busy' }
  | { state: 'done'; value: T }
  | { state: 'failed'; message: Message };

const severityRank: Record<Severity, number> = {
  error: 0,
  warning: 1,
  info: 2,
};
const stockMessage: Record<NetStatus, Message> = {
  inStock: 'bwInStock',
  onOrder: 'bwOnOrder',
  drafted: 'bomTreeDrafted',
  short: 'bwShortStock',
  build: 'bomTreeBuild',
  covered: 'bomTreeCovered',
};
const changeMessage: Record<Change, Message> = {
  added: 'bwChangeAdded',
  removed: 'bwChangeRemoved',
  changed: 'bwChangeChanged',
  same: 'bwChangeSame',
};

function today() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function amount(value: Money | undefined) {
  return value ? Number(value.amount) : -1;
}

// The BOM workbench: one revision as a costed, multi-level tree with its
// problems first, a comparison with another revision and the plausibility
// check against the family's reference. Every figure comes from an owner.
@Component({
  selector: 'nabs-bom-workbench',
  imports: [
    HlmLabel,
    UnitPipe,
    HlmNativeSelectImports,
    ActionIcon,
    BomDraftCreate,
    BuildReadiness,
    Feedback,
    HlmBadge,
    HlmButtonImports,
    HlmTableImports,
    HlmTabsImports,
    LucideArrowUpDown,
    LucideBoxes,
    LucideCalendarX,
    LucideChevronRight,
    LucideChevronsDownUp,
    LucideChevronsUpDown,
    LucideCircleMinus,
    LucideCirclePlus,
    LucideClock,
    LucideFilePen,
    LucideEqual,
    LucideGitCompareArrows,
    LucideHammer,
    LucideInfo,
    LucideMoveRight,
    LucideNetwork,
    LucideOctagonAlert,
    LucidePackage,
    LucidePackageCheck,
    LucidePackageX,
    LucideSparkles,
    LucideStar,
    LucideTagX,
    LucideTriangleAlert,
    LucideTruck,
    LucideSigma,
    LucideWarehouse,
    RouterLink,
    StatusLabel,
  ],
  templateUrl: './bom-workbench.html',
  styleUrl: './bom-workbench.css',
})
export class BomWorkbench {
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);
  readonly detail = input.required<BomDetailRecord>();
  readonly connect = input.required<(signal: AbortSignal) => BomOwner>();
  readonly scope = input<Params>();
  readonly canDraft = input(false);
  readonly canPick = input(false);
  readonly canRelease = input(false);
  /** The reference mark as the owner last confirmed it. */
  protected readonly reference = linkedSignal(() => this.detail().reference);

  protected readonly t = inject(Preferences).t;
  protected readonly pinText = (pin: RevisionPin) => pinName(this.t(), pin);
  protected readonly versionText = (revision: string) =>
    versionName(this.t(), revision);
  protected readonly format = inject(Values).format;
  protected readonly api = inject(ArticleApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly base = bomExplorerRoute;

  protected readonly view = signal<View>('structure');
  protected readonly structure = signal<Load<GrossStructure>>({
    state: 'idle',
  });
  private readonly read = signal<ReadonlyMap<string, PositionFacts>>(new Map());
  /** What one piece still needs, net of finished subassemblies. */
  protected readonly needs = materialNeedsReader(
    computed(() => {
      const { sku, revision } = this.detail();
      return this.structure().state === 'done'
        ? { sku, revision, quantity: '1' }
        : null;
    }),
  );
  protected readonly facts = computed(() =>
    withNetStatus(this.read(), this.tree(), this.needs.needs()),
  );
  protected readonly check = signal<Load<Plausibility>>({ state: 'idle' });
  protected readonly explanation = signal<
    | { state: 'idle' | 'busy' }
    | { state: 'done'; text: string }
    | { state: 'failed' }
  >({ state: 'idle' });
  protected readonly notice = signal<Message | null>(null);
  protected readonly creating = signal(false);
  protected readonly busy = signal(false);

  // -- structure -----------------------------------------------------------
  protected readonly filter = signal('');
  protected readonly exceptionsOnly = signal(false);
  protected readonly sort = signal<Sort>('position');
  protected readonly selected = signal<GrossNode | null>(null);
  protected readonly usedIn = signal<Load<UsedIn>>({ state: 'idle' });
  private readonly tree = computed(() => {
    const load = this.structure();
    return load.state === 'done' ? load.value.tree : [];
  });
  protected readonly open = linkedSignal({
    source: this.tree,
    computation: (nodes) =>
      new Set(
        nodes
          .filter((node) => node.kind === 'assembly')
          .map((node) => node.path),
      ),
  });
  protected readonly focus = linkedSignal({
    source: this.tree,
    computation: (nodes) => nodes[0]?.path ?? '',
  });
  private readonly findingsBySku = computed(() => {
    const check = this.check();
    const found = new Map<string, Finding[]>();
    if (check.state !== 'done') return found;
    for (const finding of check.value.findings)
      if (finding.sku)
        found.set(finding.sku, [...(found.get(finding.sku) ?? []), finding]);
    return found;
  });
  protected problems(node: GrossNode): Problem[] {
    const problems: Problem[] = [];
    if (node.kind === 'component') {
      if (node.supplier === 'missing') problems.push('supplier');
      if (this.costed() && !node.unitPrice) problems.push('price');
      if (this.facts().get(node.sku)?.status === 'short')
        problems.push('stock');
    } else if (node.effective === false) problems.push('validity');
    if (
      this.findingsBySku()
        .get(node.sku)
        ?.some((finding) => finding.severity !== 'info')
    )
      problems.push('finding');
    return problems;
  }
  private readonly costed = computed(() => {
    const load = this.structure();
    return load.state === 'done' && load.value.cost !== undefined;
  });
  protected readonly rows = computed(() => {
    const open = this.open();
    const term = this.filter().trim().toLowerCase();
    const exceptions = this.exceptionsOnly();
    const sort = this.sort();
    const rows: Row[] = [];
    const flagged = (node: GrossNode): boolean =>
      this.problems(node).length > 0 || node.children.some(flagged);
    const matches = (node: GrossNode): boolean =>
      (!term ||
        node.sku.toLowerCase().includes(term) ||
        node.name.toLowerCase().includes(term)) &&
      (!exceptions || this.problems(node).length > 0);
    const visible = (node: GrossNode): boolean =>
      matches(node) || node.children.some(visible);
    const narrowed = Boolean(term) || exceptions;
    const order = (list: readonly GrossNode[]) => {
      const indexed = list.map((node, index) => ({ node, index }));
      if (sort === 'sku')
        indexed.sort((a, b) => a.node.sku.localeCompare(b.node.sku));
      if (sort === 'cost')
        indexed.sort((a, b) => amount(b.node.cost) - amount(a.node.cost));
      return indexed;
    };
    const walk = (
      list: readonly GrossNode[],
      level: number,
      parent: string | null,
    ) => {
      const shown = order(list).filter(({ node }) => visible(node));
      for (const { node, index } of shown) {
        // A filter opens the way to every match.
        const expanded = narrowed
          ? node.children.some(visible)
          : open.has(node.path);
        const problems = this.problems(node);
        rows.push({
          node,
          level,
          parent,
          position: index + 1,
          size: shown.length,
          open: expanded,
          problems,
          below: !expanded && node.children.some(flagged),
        });
        if (expanded) walk(node.children, level + 1, node.path);
      }
    };
    walk(this.tree(), 1, null);
    return rows;
  });

  // -- header figures ------------------------------------------------------
  protected readonly figures = computed(() => {
    const load = this.structure();
    if (load.state !== 'done') return null;
    return {
      cost: load.value.cost,
      withoutSupplier: load.value.materials.filter(
        (part) => part.supplier === 'missing',
      ).length,
      parts: load.value.materials.length,
      assemblies: load.value.assemblies.length,
      // Unknown is not zero: null until the needs are read.
      short:
        this.needs.needs()?.purchases.filter((part) => part.missing > 0)
          .length ?? null,
    };
  });
  protected readonly findingCounts = computed(() => {
    const check = this.check();
    if (check.state !== 'done') return null;
    const count = (severity: Severity) =>
      check.value.findings.filter(
        (finding) =>
          finding.severity === severity && finding.code !== 'no_reference',
      ).length;
    // A missing reference BOM is a notice of its own, not a finding.
    const reference = check.value.findings.some(
      (finding) => finding.code === 'no_reference',
    );
    return { error: count('error'), warning: count('warning'), reference };
  });

  // -- comparison ----------------------------------------------------------
  protected readonly others = computed(() =>
    (this.detail().revisions ?? []).filter(
      (revision) => revision.revision !== this.detail().revision,
    ),
  );
  protected readonly against = linkedSignal<BomSummary[], string>({
    source: this.others,
    computation: (others) => {
      const detail = untracked(this.detail);
      const preferred =
        others.find((other) => other.revision === detail.based_on_revision) ??
        others.find((other) => other.reference) ??
        others.filter((other) => other.status === 'released').at(-1) ??
        others.at(-1);
      return preferred?.revision ?? '';
    },
  });
  protected readonly onlyChanges = signal(true);
  protected readonly comparison = signal<Load<GrossStructure>>({
    state: 'idle',
  });
  protected readonly differences = computed(() => {
    const now = this.structure();
    const then = this.comparison();
    if (now.state !== 'done' || then.state !== 'done') return null;
    const rows = compareParts(then.value.materials, now.value.materials);
    return {
      rows: this.onlyChanges()
        ? rows.filter((row) => row.change !== 'same')
        : rows,
      changed: rows.filter((row) => row.change !== 'same').length,
      before: then.value.cost?.total,
      after: now.value.cost?.total,
      delta:
        then.value.cost?.total && now.value.cost?.total
          ? moneyDelta(then.value.cost.total, now.value.cost.total)
          : undefined,
    };
  });

  protected readonly sortedFindings = computed(() => {
    const check = this.check();
    return check.state === 'done'
      ? [...check.value.findings].sort(
          (a, b) => severityRank[a.severity] - severityRank[b.severity],
        )
      : [];
  });

  private readonly pageSearch: PageSearchContext = {
    label: 'bwFilterLabel',
    placeholder: 'bwFilterPlaceholder',
    query: this.filter.asReadonly(),
    search: (text) => {
      this.filter.set(text);
      this.view.set('structure');
    },
    clear: () => this.filter.set(''),
    url: 'memory',
  };

  // Costs and the check read purchase prices, which need article access.
  private readonly priced = computed(
    () =>
      this.api.grant()?.permissions.includes('master-data.article.read') ??
      false,
  );

  constructor() {
    // The assistant links to its findings: they open at once.
    effect(() => {
      const analysis = this.query()?.get('view') === 'analysis';
      if (analysis && this.detail()) untracked(() => this.show('analysis'));
    });
    offerExport(() => {
      const shown = this.structure();
      return shown.state === 'done' && this.view() === 'structure'
        ? bomExport(
            this.detail(),
            '1',
            '',
            this.priced(),
            this.needs.exportFrom(),
          )
        : null;
    });
    inject(PageSearch).register(this.pageSearch, inject(DestroyRef));
    effect((onCleanup) => {
      const detail = this.detail();
      const connect = this.connect();
      this.structure.set({ state: 'busy' });
      this.read.set(new Map());
      this.check.set({ state: 'idle' });
      this.explanation.set({ state: 'idle' });
      this.selected.set(null);
      const active = new AbortController();
      onCleanup(() => active.abort());
      const owner = connect(active.signal);
      const pin = { sku: detail.sku, revision: detail.revision };
      const priced = untracked(this.priced);
      void readExplosion(owner, pin, '1', today(), priced).then((result) => {
        if (!owner.current()) return;
        if (!('value' in result)) {
          this.structure.set({ state: 'failed', message: result.message });
          return;
        }
        this.structure.set({ state: 'done', value: result.value });
        const permissions = untracked(
          () => this.api.grant()?.permissions ?? [],
        );
        void readPositionFacts(
          { owner, permissions },
          result.value.tree,
          (sku, fact) => {
            if (!owner.current()) return;
            this.read.update((facts) => {
              const next = new Map(facts);
              next.set(sku, { ...next.get(sku), ...fact });
              return next;
            });
          },
        );
      });
      // A draft is checked right away: that is when a forgotten part matters.
      if (detail.status === 'draft' && priced) untracked(() => this.runCheck());
    });
    effect((onCleanup) => {
      const revision = this.against();
      if (this.view() !== 'compare' || !revision) return;
      const detail = untracked(this.detail);
      this.comparison.set({ state: 'busy' });
      const active = new AbortController();
      onCleanup(() => active.abort());
      const owner = untracked(this.connect)(active.signal);
      void readExplosion(
        owner,
        { sku: detail.sku, revision },
        '1',
        '',
        untracked(this.priced),
      ).then((result) => {
        if (!owner.current()) return;
        this.comparison.set(
          'value' in result
            ? { state: 'done', value: result.value }
            : { state: 'failed', message: result.message },
        );
      });
    });
    effect((onCleanup) => {
      const node = this.selected();
      this.usedIn.set({ state: 'idle' });
      if (!node) return;
      this.usedIn.set({ state: 'busy' });
      const active = new AbortController();
      onCleanup(() => active.abort());
      const owner = untracked(this.connect)(active.signal);
      void readUsedIn(owner, node.sku).then((usage) => {
        if (!owner.current()) return;
        this.usedIn.set(
          usage
            ? { state: 'done', value: usage }
            : { state: 'failed', message: 'bomOwnerUnavailable' },
        );
      });
    });
  }

  // -- actions ---------------------------------------------------------------
  protected show(view: View) {
    this.view.set(view);
    if (view === 'analysis' && this.check().state === 'idle') this.runCheck();
  }

  protected runCheck() {
    const detail = this.detail();
    this.check.set({ state: 'busy' });
    this.explanation.set({ state: 'idle' });
    const owner = this.connect()(new AbortController().signal);
    void checkPlausibility(owner, detail).then((result) => {
      if (!owner.current() || this.detail() !== detail) return;
      this.check.set(
        'value' in result
          ? { state: 'done', value: result.value }
          : { state: 'failed', message: result.message },
      );
    });
  }

  protected explain() {
    const grant = this.api.grant();
    if (!grant) return;
    const detail = this.detail();
    this.explanation.set({ state: 'busy' });
    const question = this.t()('bwExplainQuestion').replace(
      '{identifier}',
      this.pinText(detail),
    );
    const owner = this.connect()(new AbortController().signal);
    void askWorkspaceAssistant(
      question,
      grant,
      this.api.requestHeaders(),
      owner.signal,
      owner.current,
    ).then((result) => {
      if (!owner.current() || this.detail() !== detail) return;
      this.explanation.set(
        result.kind === 'answer' && result.answer
          ? { state: 'done', text: result.answer }
          : { state: 'failed' },
      );
    });
  }

  protected toggleReference() {
    const detail = this.detail();
    const marked = Boolean(this.reference());
    this.busy.set(true);
    const owner = this.connect()(new AbortController().signal);
    void (
      marked ? unmarkReference(owner, detail) : markReference(owner, detail)
    ).then((result) => {
      this.busy.set(false);
      if (!owner.current() || this.detail() !== detail) return;
      if (!('value' in result)) return this.notice.set(result.message);
      this.reference.set(
        result.value === true ? undefined : result.value.reference,
      );
      this.notice.set(marked ? 'bwReferenceRemoved' : 'bwReferenceSaved');
    });
  }

  protected expandAll() {
    this.open.set(
      new Set(
        flatten(this.tree())
          .filter((node) => node.kind === 'assembly')
          .map((node) => node.path),
      ),
    );
  }

  protected collapseAll() {
    this.open.set(new Set());
    const top = this.rows().find((row) => row.level === 1);
    if (top) this.focus.set(top.node.path);
  }

  protected toggle(row: Row) {
    this.setOpen(row.node.path, !row.open);
    this.focus.set(row.node.path);
  }

  protected choose(row: Row) {
    this.focus.set(row.node.path);
    this.selected.set(row.node);
  }

  protected sortBy(sort: Sort) {
    this.sort.set(this.sort() === sort ? 'position' : sort);
  }

  protected ariaSort(sort: Sort) {
    if (this.sort() !== sort) return 'none';
    return sort === 'cost' ? 'descending' : 'ascending';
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
    requestAnimationFrame(() =>
      [
        ...this.host.nativeElement.querySelectorAll<HTMLElement>(
          'tr[data-path]',
        ),
      ]
        .find((row) => row.dataset['path'] === path)
        ?.focus(),
    );
  }

  // Tree grid keys: arrows move and open, Home and End jump, Enter or Space
  // shows where the position is used.
  protected key(event: KeyboardEvent) {
    if ((event.target as HTMLElement).tagName !== 'TR') return;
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
      case ' ':
        this.choose(row);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  // -- presentation --------------------------------------------------------
  protected usedText(usage: UsedIn, sku: string) {
    const used = usage.used.get(sku);
    return used ? this.format().quantity(used.value, used.unit) : '';
  }

  protected number(value: string | number) {
    return this.format().decimal(String(value));
  }

  protected price(node: { unitPrice?: GrossNode['unitPrice'] }) {
    const price = node.unitPrice;
    return price
      ? this.format().unitPrice(
          price.amount,
          price.per.value,
          price.per.unit,
          price.currency,
        )
      : '';
  }

  protected money(value: Money | undefined) {
    return value ? this.format().money(value.amount, value.currency) : '';
  }

  protected signedMoney(value: Money | undefined) {
    if (!value) return '';
    const negative = value.amount.startsWith('-');
    const text = this.money({
      ...value,
      amount: value.amount.replace('-', ''),
    });
    return /^[0.]+$/.test(value.amount)
      ? text
      : `${negative ? '-' : '+'}${text}`;
  }

  protected validity(detail: BomDetailRecord) {
    const t = this.t();
    const date = this.format().date;
    const parts = [
      detail.valid_from
        ? t('bwSince').replace('{date}', date(detail.valid_from))
        : '',
      detail.valid_to
        ? t('bwUntil').replace('{date}', date(detail.valid_to))
        : '',
    ].filter(Boolean);
    if (parts.length) return parts.join(' ');
    return detail.status === 'released' ? t('bwAlways') : '';
  }

  protected delta(row: Difference) {
    // A side without a price has no cost to compare.
    if ((row.before && !row.before.cost) || (row.after && !row.after.cost))
      return undefined;
    return moneyDelta(row.before?.cost, row.after?.cost);
  }

  protected stockLabel(status: NetStatus) {
    return this.t()(stockMessage[status]);
  }

  protected changeLabel(change: Change) {
    return this.t()(changeMessage[change]);
  }

  protected severityLabel(severity: Severity) {
    return this.t()(
      severity === 'error'
        ? 'bwError'
        : severity === 'warning'
          ? 'bwWarning'
          : 'bwInfo',
    );
  }

  protected findingTitle(finding: Finding) {
    return this.t()(`bwF_${finding.code}` as Message);
  }

  protected suggestion(finding: Finding) {
    const evidence = finding.evidence;
    const amount = (value?: string, unit?: string) =>
      value ? this.format().quantity(value, unit) : '';
    return this.t()(`bwS_${finding.code}` as Message)
      .replace('{quantity}', amount(evidence.quantity, evidence.unit))
      .replace(
        '{reference}',
        amount(evidence.referenceQuantity, evidence.referenceUnit),
      )
      .replace(
        '{replaces}',
        evidence.replaces
          ? `${evidence.replaces.sku} ${evidence.replaces.name}`
          : '',
      );
  }

  protected percent(value: string | undefined) {
    return value
      ? `${value.startsWith('-') ? '' : '+'}${value.replace('+', '')} %`
      : '';
  }

  /** Stock and supplier have their own columns. */
  protected marks(problems: readonly Problem[]) {
    return problems.filter(
      (problem) => problem !== 'stock' && problem !== 'supplier',
    );
  }

  protected problemLabel(problem: Problem, node: GrossNode) {
    switch (problem) {
      case 'supplier':
        return this.t()('bwSupplierMissing');
      case 'price':
        return this.t()('bwNoPrice');
      case 'stock':
        return this.t()('bwShortStock');
      case 'validity':
        return this.t()('bwNotValidToday');
      case 'finding':
        return (this.findingsBySku().get(node.sku) ?? [])
          .map((finding) => this.findingTitle(finding))
          .join(', ');
    }
  }

  protected articleLink(sku: string) {
    const id = this.facts().get(sku)?.articleId;
    return id ? ['/products', id] : [this.base, 'article', sku];
  }

  protected marked(revision: BomSummary) {
    return revision.revision === this.detail().revision
      ? this.reference()
      : revision.reference;
  }

  protected referenceLabel(family: string) {
    return this.t()('bwReferenceOf').replace('{family}', family);
  }

  protected comparedWith(check: Plausibility) {
    return this.t()('bwComparedWith').replace(
      '{reference}',
      check.reference ? this.pinText(check.reference) : '',
    );
  }

  protected costIncomplete(count: number) {
    return this.t()(
      count === 1 ? 'bwCostIncompleteOne' : 'bwCostIncomplete',
    ).replace('{count}', String(count));
  }
}
