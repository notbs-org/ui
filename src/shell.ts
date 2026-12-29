import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HlmToaster } from '@spartan-ng/helm/sonner';
import { HlmSheetImports } from '@spartan-ng/helm/sheet';
import { AssemblySetting } from './assembly-setting';
import { CompanyFunctionsSetting } from './company-functions';
import { WorkingTimeNow } from './working-time-now';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { FocusMonitor } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationStart,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import {
  LucideChartLine,
  LucideCircleHelp,
  LucideColumns3Cog,
  LucidePanelRightClose,
  LucidePanelRightOpen,
  LucideSettings,
  LucideListTree,
  LucideShoppingCart,
} from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { map } from 'rxjs';
import {
  CurrentModule,
  type ModuleManifest,
  SHELL_REGISTRATION,
  permits,
  visibleModules,
} from './navigation';

type NavEntry = ModuleManifest['groups'][number]['entries'][number];
import { Preferences } from './preferences';
import { ArticleApi } from './article-api';
import { classificationRoute } from './article-classification-api';
import { authCallbackPath, BrowserIdentity } from './browser-identity';
import { manualDraftRoute } from './manual-purchase-api';
import { WorkspaceGoalInput } from './workspace-goal-input';
import { AssistantSheet } from './assistant-sheet';
import { WorkspaceGoalNavigation } from './workspace-goal-navigation';
import { WorkspaceStatus } from './workspace-status';
import { ActionIcon } from './action-icon';
import { flowsRoute, Flows } from './flows';
import { FlowGuide } from './flow-guide';
import { MaintenanceView } from './maintenance-view';
import { SystemBanner } from './system-banner';
import { extendedSearchRoute } from './workspace-search-state';
import { simulatedWorkspace } from './loopback-profile';
import { BreadcrumbBar, PageCrumbs } from './breadcrumb-bar';
import { DirectoryColumns } from './list-columns';
import { TableExport, TableExportButton } from './table-export';
import { ShellSidebar } from './shell-sidebar';

const narrowScreen = '(max-width: 760px)';

@Component({
  selector: 'app-root',
  host: {
    '(document:keydown)': 'identity.onActivity($event)',
    '(document:pointerdown)': 'identity.onActivity($event)',
    '(document:visibilitychange)': 'identity.onActivity($event)',
    // Only the plain message and its retry remain when sign-in is unreachable.
    '[class.provider-unreachable]': 'identity.unreachable()',
  },
  imports: [
    HlmButton,
    HlmTooltip,
    HlmSeparator,
    HlmSidebarImports,
    HlmSheetImports,
    HlmToaster,
    ActionIcon,
    FlowGuide,
    MaintenanceView,
    SystemBanner,
    RouterLink,
    RouterOutlet,
    NgComponentOutlet,
    NgTemplateOutlet,
    LucideChartLine,
    LucideCircleHelp,
    LucideColumns3Cog,
    LucidePanelRightClose,
    LucidePanelRightOpen,
    LucideSettings,
    LucideListTree,
    LucideShoppingCart,
    TableExportButton,
    BreadcrumbBar,
    ShellSidebar,
    WorkspaceGoalInput,
    AssistantSheet,
    WorkspaceStatus,
    WorkingTimeNow,
  ],
  templateUrl: './shell.html',
})
export class Shell {
  private readonly registration = inject(SHELL_REGISTRATION);
  readonly prefs = inject(Preferences);
  /** Toasts in the Workspace's own colours. */
  protected readonly toastLook = {
    '--normal-bg': 'var(--surface)',
    '--normal-text': 'var(--ink)',
    '--normal-border': 'var(--edge-strong)',
    '--border-radius': 'var(--radius-lg)',
    'font-family': 'var(--font-ui)',
  };
  protected readonly sidebar = inject(HlmSidebarService);
  private readonly crumbs = inject(PageCrumbs);
  protected readonly page = this.crumbs.current;
  readonly loopback = this.registration.localSetup;
  readonly simulatedWorkspace = simulatedWorkspace;
  readonly t = this.prefs.t;
  protected readonly flows = inject(Flows);
  protected readonly flowsRoute = flowsRoute;
  readonly api = inject(ArticleApi);
  private readonly assembly = inject(AssemblySetting);
  private readonly functions = inject(CompanyFunctionsSetting);
  readonly identity = inject(BrowserIdentity);
  readonly goalNavigation = inject(WorkspaceGoalNavigation);
  readonly classificationRoute = classificationRoute;
  readonly manualDraftRoute = manualDraftRoute;
  private readonly access = computed(() => ({
    ...this.registration.access,
    permissions: new Set([
      ...(this.api.grant()?.permissions ?? []).filter(
        (permission) => !permission.startsWith('platform.'),
      ),
      ...this.api.diagnosticsPermissions(),
    ]),
    features: new Set([
      ...(this.assembly.active() ? ['assembly'] : []),
      // Contract manufacturers need no own assembly for their workload.
      ...(this.assembly.tradesOnly() && !this.functions.workload()
        ? []
        : ['manufacturing']),
      ...(this.functions.workload() ? ['workload'] : []),
      ...(this.functions.warehouse() ? ['warehouse'] : []),
      ...(this.functions.bankStatement() ? ['bank-statement'] : []),
      ...(this.functions.workingTime() ? ['working-time'] : []),
    ]),
  }));
  readonly visible = computed(() =>
    visibleModules(this.registration.modules, this.access()),
  );
  readonly routeData = signal<Record<string, unknown>>({});
  private readonly routePath = signal('/');
  private readonly breakpoints = inject(BreakpointObserver);
  readonly narrow = toSignal(
    this.breakpoints.observe(narrowScreen).pipe(map((state) => state.matches)),
    { initialValue: this.breakpoints.isMatched(narrowScreen) },
  );
  readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  private readonly scroller =
    viewChild.required<ElementRef<HTMLElement>>('scroller');
  readonly panelButton =
    viewChild<ElementRef<HTMLButtonElement>>('panelButton');
  readonly settingsButton =
    viewChild<ElementRef<HTMLButtonElement>>('settingsButton');
  readonly figuresButton =
    viewChild<ElementRef<HTMLButtonElement>>('figuresButton');
  readonly panelTitle = viewChild<ElementRef<HTMLElement>>('panelTitle');
  readonly current = computed(() =>
    this.visible().find((module) => module.id === this.routeData()['module']),
  );
  // The module entry with the longest route that holds this page, so
  // Kanban (/warehouses/kanban) does not also mark Warehouses. A page that
  // shares an entry with another names its route as `entry`.
  readonly activeEntry = computed(() => {
    const entry = this.routeData()['entry'];
    const path = typeof entry === 'string' ? entry : this.routePath();
    let best: { id: string; length: number } | undefined;
    const visit = (entries: readonly NavEntry[]) => {
      for (const entry of entries) {
        const route = entry.route;
        if (
          (path === route || path.startsWith(`${route}/`)) &&
          route.length > (best?.length ?? -1)
        )
          best = { id: entry.id, length: route.length };
        if (entry.children) visit(entry.children);
      }
    };
    for (const group of this.current()?.groups ?? []) visit(group.entries);
    return best?.id;
  });
  // Module, then the nav entries down to the active one: the route part of
  // the breadcrumb bar.
  readonly entryTrail = computed(() => {
    const module = this.current();
    if (!module) return [];
    const target = this.activeEntry();
    const find = (
      entries: readonly NavEntry[],
      path: readonly NavEntry[],
    ): readonly NavEntry[] | undefined => {
      for (const entry of entries) {
        const next = [...path, entry];
        if (entry.id === target) return next;
        const found = entry.children && find(entry.children, next);
        if (found) return found;
      }
      return undefined;
    };
    const chain = target
      ? module.groups
          .map((group) => find(group.entries, []))
          .find((found) => found)
      : undefined;
    return [
      { label: module.label, route: module.route },
      ...(chain ?? [])
        .filter((entry) => entry.route !== module.route)
        .map(({ label, route }) => ({ label, route })),
    ];
  });
  readonly contextPanel = computed(() =>
    this.registration.panels.find(
      (panel) =>
        panel.id === this.routeData()['panel'] && permits(this.access(), panel),
    ),
  );
  private readonly exports = inject(TableExport);
  protected readonly directorySettings = inject(DirectoryColumns).settings;
  protected readonly pageSettings = computed(() => this.page()?.settings());
  protected readonly hasSettings = computed(
    () => !!this.pageSettings() || !!this.directorySettings().length,
  );
  protected readonly settingsLabel = computed(() =>
    !this.pageSettings() && this.directorySettings().length
      ? 'catalogColumns'
      : (this.page()?.settingsLabel() ?? 'pageSettings'),
  );
  protected readonly hasTools = computed(
    () =>
      !!this.contextPanel() ||
      !!this.pageFigures() ||
      this.hasSettings() ||
      !!this.exports.source(),
  );
  protected readonly pageFigures = computed(() => this.page()?.figures());
  /** On a phone the tools would take a second row of the header, so they show
   * only on request. */
  private readonly phoneTools = signal(false);
  protected readonly toolsVisible = computed(() =>
    this.narrow() ? this.phoneTools() : this.prefs.tools() === 'open',
  );
  protected readonly settingsOpen = linkedSignal({
    source: () => this.pageSettings() ?? this.directorySettings()[0],
    computation: () => false,
  });
  // Another record has its own figures: they open on request.
  protected readonly figuresOpen = linkedSignal({
    source: this.pageFigures,
    computation: () => false,
  });
  protected readonly helpOpen = computed(
    () => !!this.contextPanel() && this.prefs.panel() === 'open',
  );
  readonly panelOpen = computed(
    () =>
      this.toolsVisible() &&
      (this.settingsOpen() || this.figuresOpen() || this.helpOpen()),
  );
  private readonly router = inject(Router);
  private readonly focus = inject(FocusMonitor);
  private panelReturnTop?: number;

  constructor() {
    // A page may open its own figures, e.g. from the last price.
    let asked = this.crumbs.figuresAsked();
    effect(() => {
      const count = this.crumbs.figuresAsked();
      if (count === asked) return;
      asked = count;
      untracked(() => {
        if (!this.pageFigures() || this.figuresOpen()) return;
        if (this.narrow()) this.phoneTools.set(true);
        else this.prefs.tools.set('open');
        this.togglePanel('figures');
      });
    });
    // Help and settings open as a sheet on request, not on every page load.
    this.prefs.panel.set('closed');
    const currentModule = inject(CurrentModule);
    effect(() => {
      currentModule.trail.set(this.entryTrail());
    });
    // The rail preference opens or collapses the sidebar; the trigger
    // changes it there, so it is kept across visits.
    this.sidebar.setOpen(this.prefs.rail() === 'open');
    effect(() => this.prefs.rail.set(this.sidebar.open() ? 'open' : 'closed'));
    // The sticky sidebar may scroll on its own when it is taller than the
    // scroll area below the header and the breadcrumb bar.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const scroller = this.scroller().nativeElement;
      const observer = new ResizeObserver(() =>
        scroller.style.setProperty(
          '--shell-scroll-height',
          `${scroller.clientHeight}px`,
        ),
      );
      observer.observe(scroller);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    // Let the callback remove the authorization code before loading config.
    if (location.pathname !== authCallbackPath)
      void this.identity.restore(
        location.pathname + location.search + location.hash,
      );
    this.router.events
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((event) => {
        if (event instanceof NavigationStart) this.leave(event);
        if (!(event instanceof NavigationEnd)) return;
        let route = this.router.routerState.snapshot.root;
        let data = route.data;
        while (route.firstChild) {
          route = route.firstChild;
          data = { ...data, ...route.data };
        }
        this.routeData.set(data);
        this.routePath.set(
          this.router.url.split(/[?#]/u)[0].replace(/\/$/u, '') || '/',
        );
        // Navigation closes the phone drawer.
        this.sidebar.setOpenMobile(false);
        this.panelReturnTop = undefined;
        const navigation = this.router.lastSuccessfulNavigation();
        const previous = navigation?.previousNavigation;
        // A filter kept in the address leaves the reader where they type.
        const filtered =
          navigation?.extras.replaceUrl === true &&
          previous?.finalUrl?.toString().split(/[?#]/u)[0] ===
            event.urlAfterRedirects.split(/[?#]/u)[0];
        // A section change keeps the reader on the same record. Scope and
        // record changes still move focus to main.
        const sectionChanged =
          this.narrow() &&
          data['sectionTabs'] === true &&
          previous?.finalUrl?.toString().split('#')[0] ===
            event.urlAfterRedirects.split('#')[0];
        const searchControlsChanged =
          route.routeConfig?.path === extendedSearchRoute.slice(1) &&
          previous?.finalUrl?.root.children['primary']?.segments
            .map(({ path }) => path)
            .join('/') === extendedSearchRoute.slice(1);
        if (
          previous &&
          !filtered &&
          !sectionChanged &&
          !searchControlsChanged
        ) {
          this.focus.focusVia(this.main().nativeElement, 'program');
          this.main().nativeElement.scrollIntoView({ block: 'start' });
        }
        this.shown = { id: event.id, url: event.urlAfterRedirects };
        if (this.returning?.url === event.urlAfterRedirects)
          this.returnTo(this.returning.top);
      });
  }

  // Back and forward return to where the reader left the page.
  private shown = { id: 0, url: '' };
  private readonly left = new Map<number, { url: string; top: number }>();
  private returning?: { url: string; top: number };
  private stopReturning = () => {};

  private leave({ restoredState }: NavigationStart) {
    this.stopReturning();
    this.left.set(this.shown.id, {
      url: this.shown.url,
      top: this.scroller().nativeElement.scrollTop,
    });
    this.returning = restoredState
      ? this.left.get(restoredState.navigationId)
      : undefined;
  }

  /** The page reads its record first, so its height comes later. */
  private returnTo(top: number) {
    const scroller = this.scroller().nativeElement;
    const move = () => {
      if (scroller.scrollTop !== top) scroller.scrollTo(0, top);
    };
    const observer = new ResizeObserver(move);
    observer.observe(this.main().nativeElement);
    const own = new AbortController();
    this.stopReturning = () => {
      observer.disconnect();
      own.abort();
    };
    // The reader takes over with the first own movement.
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
      window.addEventListener(type, this.stopReturning, {
        signal: own.signal,
        passive: true,
      });
    setTimeout(this.stopReturning, 3000);
    setTimeout(move);
  }

  retrySignIn() {
    location.reload();
  }

  skipToContent(event: Event) {
    event.preventDefault();
    this.main().nativeElement.focus();
  }

  toggleTools() {
    const show = !this.toolsVisible();
    if (!show) this.closePanel(false);
    if (this.narrow()) this.phoneTools.set(show);
    else this.prefs.tools.set(show ? 'open' : 'closed');
  }

  /** The sheet closed itself (Escape, backdrop or its close button). */
  protected panelClosed() {
    if (this.panelOpen()) this.closePanel(false);
  }

  closePanel(returnFocus = true) {
    const trigger = this.settingsOpen()
      ? this.settingsButton()
      : this.figuresOpen()
        ? this.figuresButton()
        : this.panelButton();
    this.settingsOpen.set(false);
    this.figuresOpen.set(false);
    this.prefs.panel.set('closed');
    if (returnFocus) trigger?.nativeElement.focus({ preventScroll: true });
    const top = this.panelReturnTop;
    this.panelReturnTop = undefined;
    const scroller = this.scroller().nativeElement;
    if (top !== undefined && this.narrow() && scroller.scrollTop === 0) {
      requestAnimationFrame(() => scroller.scrollTo(0, top));
    }
  }

  togglePanel(tool: 'settings' | 'figures' | 'help') {
    const open = {
      settings: this.settingsOpen,
      figures: this.figuresOpen,
      help: this.helpOpen,
    }[tool];
    if (open()) this.closePanel();
    else {
      // On phones the panel is above the record. Focusing its title scrolls
      // the shared viewport away from the row that the reader was comparing.
      if (this.narrow() && !this.panelOpen())
        this.panelReturnTop = this.scroller().nativeElement.scrollTop;
      this.settingsOpen.set(tool === 'settings');
      this.figuresOpen.set(tool === 'figures');
      this.prefs.panel.set(tool === 'help' ? 'open' : 'closed');
      requestAnimationFrame(() => this.panelTitle()?.nativeElement.focus());
    }
  }
}
