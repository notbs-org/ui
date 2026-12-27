import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  LucideChevronRight,
  LucideCircleUserRound,
  LucideChevronsUpDown,
  LucideLogIn,
  LucideLogOut,
  LucideX,
} from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmSidebarImports, HlmSidebarService } from '@spartan-ng/helm/sidebar';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { BrowserIdentity } from './browser-identity';
import { simulatedWorkspace } from './loopback-profile';
import type { Message } from './messages';
import { SHELL_REGISTRATION, type ModuleManifest } from './navigation';
import { aiProgramsRoute } from './mcp-api';
import { Preferences } from './preferences';
import { recordReturnTarget } from './record-links';
import { SearchRanking } from './search-ranking';
import { AbsenceEntry } from './workspace-tasks';

/**
 * The content of the one sidebar (spartan Sidebar, inset variant): the
 * company switcher on top, the modules with their sub-areas as collapsible
 * sub-menus, Administration at the bottom and the account menu below it.
 * Collapsed, it is an icon rail whose modules open their sub-areas in a
 * dropdown menu (click, touch or keyboard). On a phone the same content opens
 * in a Sheet from the Menu button.
 */
@Component({
  selector: 'nabs-shell-sidebar',
  imports: [
    AbsenceEntry,
    ActionIcon,
    HlmButton,
    HlmCollapsibleImports,
    HlmDropdownMenuImports,
    HlmSidebarImports,
    LucideChevronRight,
    LucideCircleUserRound,
    LucideChevronsUpDown,
    LucideLogIn,
    LucideLogOut,
    LucideX,
    NgComponentOutlet,
    NgTemplateOutlet,
    RouterLink,
  ],
  host: { class: 'contents' },
  template: `
    <div hlmSidebarHeader>
      @if (sidebar.isMobile()) {
        <div class="flex items-center justify-between gap-2 ps-2">
          <span class="font-semibold" aria-hidden="true">{{
            t()('shellMenu')
          }}</span>
          <button
            hlmBtn
            variant="ghost"
            type="button"
            (click)="sidebar.setOpenMobile(false)"
          >
            <svg lucideX aria-hidden="true"></svg>{{ t()('shellClose') }}
          </button>
        </div>
      }
      <ul hlmSidebarMenu>
        <li hlmSidebarMenuItem>
          @let grant = api.grant();
          @let names = grant ? scopeNames(api.scopeLabel(grant)) : null;
          <!-- A short code tells several companies apart; one keeps the logo. -->
          @let coded = names && api.grants().length > 1;
          <button
            hlmSidebarMenuButton
            size="lg"
            type="button"
            class="data-open:bg-sidebar-accent"
            [tooltip]="
              names
                ? t()('selectScope') + ': ' + api.scopeLabel(grant!)
                : t()('selectScope')
            "
            [attr.aria-labelledby]="
              api.grants().length
                ? coded
                  ? 'scope-label scope-code scope-company scope-organization'
                  : 'scope-label scope-company scope-organization'
                : null
            "
            [disabled]="!api.grants().length"
            [hlmDropdownMenuTrigger]="scopeMenu"
            [side]="sidebar.isMobile() ? 'bottom' : 'right'"
            align="start"
          >
            <span
              class="bg-sidebar flex aspect-square size-8 items-center justify-center rounded-lg"
              [class]="
                coded
                  ? 'bg-sidebar-primary text-sidebar-primary-foreground text-xs font-semibold tracking-tight'
                  : ''
              "
              id="scope-code"
              [attr.aria-hidden]="coded ? null : 'true'"
            >
              @if (coded) {
                {{ scopeCodes()[api.selectedIndex()] }}
              } @else {
                <img
                  class="on-light size-7"
                  src="/brand/symbol.svg"
                  alt=""
                  width="28"
                  height="28"
                />
                <img
                  class="on-dark size-7"
                  src="/brand/symbol-dark.svg"
                  alt=""
                  width="28"
                  height="28"
                />
              }
            </span>
            <span class="grid flex-1 text-start leading-tight">
              @if (api.grants().length) {
                <span id="scope-label" class="sr-only"
                  >{{ t()('selectScope') }}:</span
                >
                {{ ' ' }}
              }
              <bdi id="scope-company" class="truncate font-semibold">{{
                names ? names[0] : 'Not Another Business System'
              }}</bdi>
              {{ ' ' }}
              <bdi
                id="scope-organization"
                class="text-muted-foreground truncate text-xs"
                >{{
                  names
                    ? names[1]
                    : t()(
                        api.diagnosticsPermissions().length
                          ? 'platformContext'
                          : 'scope'
                      )
                }}</bdi
              >
            </span>
            @if (api.grants().length) {
              <svg
                lucideChevronsUpDown
                class="ms-auto"
                aria-hidden="true"
              ></svg>
            }
          </button>
        </li>
      </ul>
    </div>
    <ng-template #scopeMenu>
      <div hlmDropdownMenu class="w-72 max-w-[calc(100vw-1rem)]">
        <div hlmDropdownMenuLabel class="text-muted-foreground text-xs">
          {{ t()('selectScope') }}
        </div>
        @for (option of api.grants(); track $index) {
          <button
            hlmDropdownMenuRadio
            type="button"
            [checked]="$index === api.selectedIndex()"
            [keepOpen]="false"
            [attr.data-tenant]="option.tenant_id"
            [attr.data-organization]="option.organization_id"
            (triggered)="api.selectGrant($index)"
          >
            @if (api.grants().length > 1) {
              <span
                class="bg-muted flex h-6 min-w-8 items-center justify-center rounded px-1 text-xs font-semibold"
                aria-hidden="true"
                >{{ scopeCodes()[$index] }}</span
              >
            }
            <bdi class="truncate" [title]="api.scopeLabel(option)">{{
              api.scopeLabel(option)
            }}</bdi>
            <hlm-dropdown-menu-radio-indicator />
          </button>
        }
      </div>
    </ng-template>

    <nav hlmSidebarContent class="gap-0" [attr.aria-label]="t()('modules')">
      @for (section of sections(); track section[0].section) {
        <div hlmSidebarGroup>
          <ul hlmSidebarMenu>
            @for (module of section; track module.id) {
              <ng-container
                *ngTemplateOutlet="item; context: { $implicit: module }"
              />
            }
          </ul>
        </div>
      }
      @if (support().length) {
        <div hlmSidebarGroup class="mt-auto">
          <ul hlmSidebarMenu>
            @for (module of support(); track module.id) {
              <ng-container
                *ngTemplateOutlet="item; context: { $implicit: module }"
              />
            }
          </ul>
        </div>
      }
    </nav>

    <div hlmSidebarFooter>
      <ul hlmSidebarMenu>
        <li hlmSidebarMenuItem>
          @let name = accountName();
          <button
            hlmSidebarMenuButton
            size="lg"
            type="button"
            class="data-open:bg-sidebar-accent"
            [tooltip]="t()('shellSettings')"
            [hlmDropdownMenuTrigger]="accountMenu"
            [side]="sidebar.isMobile() ? 'top' : 'right'"
            align="end"
          >
            <ng-container *ngTemplateOutlet="avatar" />
            <span class="grid flex-1 text-start leading-tight">
              <!-- Read as "Personal settings · name", shown name first. -->
              <span
                class="truncate"
                [class]="
                  name
                    ? 'text-muted-foreground order-last text-xs'
                    : 'font-semibold'
                "
                >{{ t()('shellSettings') }}</span
              >
              @if (name) {
                <span class="sr-only"> · </span>
                <bdi class="truncate font-semibold">{{ name }}</bdi>
              }
            </span>
            <svg lucideChevronsUpDown class="ms-auto" aria-hidden="true"></svg>
          </button>
        </li>
      </ul>
    </div>
    @if (accountName()) {
      <!-- Only a verified person has an absence to mark. -->
      <nabs-absence-entry />
    }

    <ng-template #avatar>
      @if (initials(); as letters) {
        <span
          class="bg-primary text-primary-foreground grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold"
          aria-hidden="true"
          >{{ letters }}</span
        >
      } @else {
        <span
          class="bg-sidebar-accent text-sidebar-accent-foreground grid size-8 shrink-0 place-items-center rounded-lg"
          aria-hidden="true"
          ><svg lucideCircleUserRound aria-hidden="true"></svg
        ></span>
      }
    </ng-template>

    <ng-template #accountMenu>
      <div hlmDropdownMenu class="w-72 max-w-[calc(100vw-1rem)]">
        @let name = accountName();
        @if (name) {
          <div hlmDropdownMenuLabel class="flex items-center gap-2 font-normal">
            <ng-container *ngTemplateOutlet="avatar" />
            <span class="grid min-w-0 flex-1 leading-tight">
              <bdi class="truncate font-semibold">{{ name }}</bdi>
              @if (api.grant(); as grant) {
                <bdi class="text-muted-foreground truncate text-xs">{{
                  api.scopeLabel(grant)
                }}</bdi>
              }
            </span>
          </div>
          @if (accessSummary().length) {
            <hlm-dropdown-menu-separator />
            <div hlmDropdownMenuLabel class="text-muted-foreground text-xs">
              {{ t()('accountAccess') }}
            </div>
            @for (entry of accessSummary(); track entry.area) {
              <div
                hlmDropdownMenuLabel
                class="flex justify-between gap-3 py-0.5 font-normal"
              >
                <span>{{ t()(entry.label) }}</span>
                <span class="text-muted-foreground">{{
                  t()(
                    entry.change ? 'accountAccessChange' : 'accountAccessView'
                  )
                }}</span>
              </div>
            }
          }
          <hlm-dropdown-menu-separator />
        }
        <div hlmDropdownMenuGroup>
          @let absence = absenceEntry();
          @if (absence && absence.available()) {
            <button
              hlmDropdownMenuItem
              type="button"
              class="justify-start"
              (triggered)="absence.open()"
            >
              <nabs-action-icon action="absent" />{{ absence.label() }}
            </button>
          }
          @if (api.grant()) {
            <a
              hlmDropdownMenuItem
              class="justify-start"
              [routerLink]="aiProgramsRoute"
            >
              <nabs-action-icon action="connect" />{{ t()('mcpPrograms') }}
            </a>
          }
          @for (setting of settings(); track setting.label) {
            <button
              hlmDropdownMenuItem
              type="button"
              [hlmDropdownMenuSubTrigger]="choices"
            >
              <span class="flex-1 text-start">{{ t()(setting.label) }}</span>
              <span class="text-muted-foreground text-xs">{{
                optionLabel(setting.options, setting.value)
              }}</span>
              <hlm-dropdown-menu-item-sub-indicator />
            </button>
            <ng-template #choices>
              <div hlmDropdownMenuSub [attr.aria-label]="t()(setting.label)">
                @for (option of setting.options; track option.value) {
                  <button
                    hlmDropdownMenuRadio
                    type="button"
                    [checked]="option.value === setting.value"
                    [keepOpen]="false"
                    [attr.lang]="option.lang"
                    (triggered)="setting.choose(option.value)"
                  >
                    {{ option.text ?? t()(option.label!) }}
                    <hlm-dropdown-menu-radio-indicator />
                  </button>
                }
              </div>
            </ng-template>
          }
        </div>
        @if (loopback || identity.available()) {
          <hlm-dropdown-menu-separator />
          @if (!api.signedIn() || api.usingManualCredential()) {
            <a
              hlmDropdownMenuItem
              routerLink="/local-access"
              [queryParams]="accessQuery()"
            >
              <svg lucideLogIn aria-hidden="true"></svg
              >{{ t()('workspaceAccess') }}
            </a>
          }
          @if (identity.available() && api.hasCredential()) {
            <button
              hlmDropdownMenuItem
              type="button"
              (triggered)="identity.signOut()"
            >
              <svg lucideLogOut aria-hidden="true"></svg>{{ t()('signOut') }}
            </button>
          }
        }
      </div>
    </ng-template>

    <ng-template #item let-module>
      @let active = current()?.id === module.id;
      @let name = t()(module.label);
      @let here =
        active && (!activeEntry() || repeatsModule(module, activeEntry()))
          ? 'page'
          : null;
      @if (!hasEntries(module)) {
        <li hlmSidebarMenuItem>
          <a
            hlmSidebarMenuButton
            [routerLink]="module.route"
            [isActive]="active"
            [tooltip]="name"
            [attr.aria-current]="here"
          >
            <ng-container *ngComponentOutlet="module.icon" />
            <span>{{ name }}</span>
          </a>
        </li>
      } @else if (rail()) {
        <!-- Icon rail: the module opens its sub-areas in a menu. -->
        <li hlmSidebarMenuItem>
          <button
            hlmSidebarMenuButton
            type="button"
            class="data-open:bg-sidebar-accent"
            [isActive]="active"
            [tooltip]="flyout() === module.id ? '' : name"
            [attr.aria-label]="name"
            [hlmDropdownMenuTrigger]="menu"
            side="right"
            align="start"
            (hlmDropdownMenuOpened)="flyout.set(module.id)"
            (hlmDropdownMenuClosed)="flyout.set(null)"
          >
            <ng-container *ngComponentOutlet="module.icon" />
            <span>{{ name }}</span>
          </button>
          <ng-template #menu>
            <div hlmDropdownMenu class="min-w-52" [attr.aria-label]="name">
              <a
                hlmDropdownMenuItem
                class="font-semibold"
                [routerLink]="module.route"
                [attr.aria-current]="here"
                >{{ name }}</a
              >
              @for (group of module.groups; track group.id) {
                @if (module.groups.length > 1) {
                  <div
                    hlmDropdownMenuLabel
                    class="text-muted-foreground text-xs"
                  >
                    {{ t()(group.label) }}
                  </div>
                } @else {
                  <hlm-dropdown-menu-separator />
                }
                @for (
                  line of flatten(subEntries(module, group.entries));
                  track line.entry.id
                ) {
                  @let selected = line.entry.id === activeEntry();
                  <a
                    hlmDropdownMenuItem
                    [routerLink]="line.entry.route"
                    [style.padding-inline-start.rem]="0.5 + line.depth * 0.75"
                    [class.font-semibold]="selected"
                    [attr.aria-current]="selected ? 'page' : null"
                    >{{ t()(line.entry.label) }}</a
                  >
                }
              }
            </div>
          </ng-template>
        </li>
      } @else {
        <li
          hlmSidebarMenuItem
          hlmCollapsible
          [expanded]="opened().has(module.id)"
          (expandedChange)="toggle(module.id, $event)"
        >
          <!-- Where the person already is, the name folds like the arrow. -->
          @if (active) {
            <button
              hlmSidebarMenuButton
              hlmCollapsibleTrigger
              type="button"
              class="font-semibold"
              [isActive]="here !== null"
              [attr.aria-current]="here"
            >
              <ng-container *ngComponentOutlet="module.icon" />
              <span>{{ name }}</span>
            </button>
          } @else {
            <a hlmSidebarMenuButton [routerLink]="module.route">
              <ng-container *ngComponentOutlet="module.icon" />
              <span>{{ name }}</span>
            </a>
          }
          <button
            hlmSidebarMenuAction
            hlmCollapsibleTrigger
            class="top-1 w-6 data-[state=open]:[&>svg]:rotate-90 [&>svg]:transition-transform"
            [attr.aria-label]="
              t()('shellModuleEntries').replace('{module}', name)
            "
          >
            <svg lucideChevronRight aria-hidden="true"></svg>
          </button>
          <hlm-collapsible-content>
            @for (group of module.groups; track group.id) {
              @if (module.groups.length > 1) {
                <p
                  class="text-muted-foreground mx-3.5 mt-2 mb-0.5 px-2.5 text-xs font-medium"
                >
                  {{ t()(group.label) }}
                </p>
              }
              <ng-container
                *ngTemplateOutlet="
                  entries;
                  context: { $implicit: subEntries(module, group.entries) }
                "
              />
            }
          </hlm-collapsible-content>
        </li>
      }
    </ng-template>

    <ng-template #entries let-entries>
      <ul hlmSidebarMenuSub>
        @for (entry of entries; track entry.id) {
          @let selected = entry.id === activeEntry();
          <li hlmSidebarMenuSubItem>
            <a
              hlmSidebarMenuSubButton
              class="h-auto min-h-7 py-1 [&>span:last-child]:whitespace-normal"
              [routerLink]="entry.route"
              [isActive]="selected"
              [class.font-semibold]="selected"
              [attr.aria-current]="selected ? 'page' : null"
              ><span>{{ t()(entry.label) }}</span></a
            >
            @if (entry.children?.length) {
              <ng-container
                *ngTemplateOutlet="
                  entries;
                  context: { $implicit: entry.children }
                "
              />
            }
          </li>
        }
      </ul>
    </ng-template>
  `,
})
export class ShellSidebar {
  readonly modules = input.required<readonly ModuleManifest[]>();
  readonly current = input<ModuleManifest>();
  readonly activeEntry = input<string>();
  protected readonly sidebar = inject(HlmSidebarService);
  protected readonly prefs = inject(Preferences);
  protected readonly t = this.prefs.t;
  protected readonly api = inject(ArticleApi);
  protected readonly identity = inject(BrowserIdentity);
  protected readonly loopback = inject(SHELL_REGISTRATION).localSetup;
  private readonly router = inject(Router);
  private readonly search = inject(SearchRanking).session;
  protected readonly ranking = computed(() =>
    simulatedWorkspace && this.api.actorId() && this.api.grant()
      ? this.search()
      : undefined,
  );

  /** Icon rail: collapsed on a wide screen. */
  protected readonly rail = computed(
    () => this.sidebar.state() === 'collapsed' && !this.sidebar.isMobile(),
  );
  /** The module sections in order; Administration sits at the bottom. */
  protected readonly sections = computed(() => {
    const sections: ModuleManifest[][] = [];
    for (const module of this.modules()) {
      if (module.id === 'administration') continue;
      const last = sections.at(-1);
      if (last?.[0].section === module.section) last.push(module);
      else sections.push([module]);
    }
    return sections;
  });
  protected readonly support = computed(() =>
    this.modules().filter((module) => module.id === 'administration'),
  );
  /** The rail module whose menu is open; its tooltip gives way. */
  protected readonly flyout = signal<string | null>(null);
  /** Expanded modules: the active one and every one opened before, until folded. */
  protected readonly opened = linkedSignal<
    string | undefined,
    ReadonlySet<string>
  >({
    source: () => this.current()?.id,
    computation: (id, before) =>
      new Set([...(before?.value ?? []), ...(id ? [id] : [])]),
  });

  protected readonly absenceEntry = viewChild(AbsenceEntry);
  protected readonly accountName = computed(() =>
    this.api.signedIn()
      ? (this.api.displayName() ?? this.t()('shellSignedIn'))
      : null,
  );
  protected readonly initials = computed(() => {
    const name = this.api.signedIn() ? this.api.displayName() : null;
    const words = name?.trim().split(/\s+/u).filter(Boolean) ?? [];
    const [first, ...rest] = words;
    return first
      ? (first[0] + (rest.at(-1)?.[0] ?? '')).toLocaleUpperCase()
      : null;
  });
  // Summarizes the verified grant per business area; no role names are inferred.
  protected readonly accessSummary = computed(() => {
    const areas: Record<string, Message> = {
      'master-data': 'masterData',
      inventory: 'warehouseWorkspace',
      manufacturing: 'manufacturing',
      procurement: 'purchaseDirectory',
      sales: 'salesModule',
      platform: 'administration',
    };
    const summary = new Map<string, boolean>();
    const permissions = [
      ...(this.api.grant()?.permissions ?? []),
      ...this.api.diagnosticsPermissions(),
    ];
    for (const permission of permissions) {
      const area = permission.split('.')[0];
      if (!(area in areas)) continue;
      const change = !/\.(read|list|search|preview)$/u.test(permission);
      summary.set(area, (summary.get(area) ?? false) || change);
    }
    return [...summary].map(([area, change]) => ({
      area,
      label: areas[area],
      change,
    }));
  });
  protected readonly accessQuery = computed(() => ({
    returnTo: recordReturnTarget(
      this.router.lastSuccessfulNavigation()?.finalUrl?.toString(),
    ),
  }));

  protected readonly languages: readonly Choice[] = [
    { value: 'en', text: 'English', lang: 'en' },
    { value: 'de', text: 'Deutsch', lang: 'de' },
  ];
  protected readonly themes: readonly Choice[] = [
    { value: 'system', label: 'systemTheme' },
    { value: 'light', label: 'lightTheme' },
    { value: 'dark', label: 'darkTheme' },
  ];
  protected readonly densities: readonly Choice[] = [
    { value: 'comfortable', label: 'comfortable' },
    { value: 'compact', label: 'compact' },
  ];
  protected readonly cadences: readonly Choice[] = [
    { value: 'off', label: 'rankingOff' },
    { value: 'daily', label: 'rankingDaily' },
    { value: 'weekly', label: 'rankingWeekly' },
  ];
  protected readonly aiProgramsRoute = aiProgramsRoute;
  /** The preferences in the account menu, each a sub-menu of choices. */
  protected readonly settings = computed<readonly Setting[]>(() => {
    const prefs = this.prefs;
    const settings: Setting[] = [
      {
        label: 'language',
        value: prefs.locale(),
        options: this.languages,
        choose: (value) => prefs.locale.set(value === 'de' ? 'de' : 'en'),
      },
      {
        label: 'theme',
        value: prefs.theme(),
        options: this.themes,
        choose: (value) =>
          prefs.theme.set(
            value === 'light' ? 'light' : value === 'dark' ? 'dark' : 'system',
          ),
      },
      {
        label: 'density',
        value: prefs.density(),
        options: this.densities,
        choose: (value) =>
          prefs.density.set(value === 'compact' ? 'compact' : 'comfortable'),
      },
    ];
    const ranking = this.ranking();
    const cadence = ranking?.value()?.cadence;
    if (ranking && cadence)
      settings.push({
        label: 'rankingCadence',
        value: cadence,
        options: this.cadences,
        choose: (value) => {
          ranking.choose(value);
          void ranking.load(ranking.choice());
        },
      });
    return settings;
  });

  /** A module's entries without the one that repeats the module itself
   * (same name, same page): the module's own link already leads there. */
  protected subEntries(
    module: ModuleManifest,
    entries: readonly NavEntry[],
  ): readonly NavEntry[] {
    return entries.filter(
      (entry) => entry.route !== module.route || entry.label !== module.label,
    );
  }

  /** Whether the active entry is the one hidden as the module's repeat. */
  protected repeatsModule(module: ModuleManifest, id: string | undefined) {
    return module.groups.some((group) =>
      group.entries.some(
        (entry) =>
          entry.id === id &&
          entry.route === module.route &&
          entry.label === module.label,
      ),
    );
  }

  /** Entries with their nesting depth, for the rail's flat menu. */
  protected flatten(
    entries: readonly NavEntry[],
    depth = 0,
  ): readonly { entry: NavEntry; depth: number }[] {
    return entries.flatMap((entry) => [
      { entry, depth },
      ...this.flatten(entry.children ?? [], depth + 1),
    ]);
  }

  protected optionLabel(options: readonly Choice[], value: string): string {
    const option = options.find((item) => item.value === value);
    return option?.text ?? (option?.label ? this.t()(option.label) : '');
  }

  /** A short code per company, e.g. "MW" for Musterwerk GmbH, so two
   * companies whose names start the same stay apart in the rail. */
  protected readonly scopeCodes = computed(() =>
    scopeCodes(this.api.grants().map((grant) => this.api.scopeLabel(grant))),
  );

  /** Company and organization from the scope label, for two lines. */
  protected scopeNames(label: string): readonly string[] {
    const at = label.lastIndexOf(' / ');
    return at < 0 ? [label] : [label.slice(0, at), label.slice(at + 3)];
  }

  protected toggle(id: string, open: boolean) {
    this.opened.update((ids) => {
      const next = new Set(ids);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected hasEntries(module: ModuleManifest): boolean {
    return module.groups.some(
      (group) => this.subEntries(module, group.entries).length > 0,
    );
  }
}

type NavEntry = ModuleManifest['groups'][number]['entries'][number];

const legalForms = new Set([
  'GMBH',
  'MBH',
  'AG',
  'KG',
  'KGAA',
  'SE',
  'OHG',
  'GBR',
  'UG',
  'CO',
  'EK',
  'EG',
  'EV',
  'INC',
  'LTD',
  'LLC',
  'PLC',
  'SA',
  'SARL',
  'BV',
  'NV',
  'UND',
  'AND',
  'THE',
  'DER',
  'DIE',
  'DAS',
]);

/** Initials of the significant words: "Example Machine Works" gives "EMW"
 * with three letters. A single word gives its first letters. */
function initials(name: string, letters: number): string {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((word) => word && !legalForms.has(word));
  if (words.length === 1) return words[0].slice(0, letters);
  return words
    .slice(0, letters)
    .map((word) => word[0])
    .join('');
}

/** Distinct codes for the scope labels ("Company / Organization"). */
export function scopeCodes(labels: readonly string[]): string[] {
  const company = (label: string) => {
    const at = label.lastIndexOf(' / ');
    return at < 0 ? label : label.slice(0, at);
  };
  const organization = (label: string) => {
    const at = label.lastIndexOf(' / ');
    return at < 0 ? '' : label.slice(at + 3);
  };
  const unique = (codes: string[], index: number) =>
    codes.filter((code) => code === codes[index]).length === 1;
  let codes = labels.map((label) => initials(company(label), 2) || '?');
  codes = codes.map((code, index) =>
    unique(codes, index) ? code : initials(company(labels[index]), 3) || code,
  );
  codes = codes.map((code, index) =>
    unique(codes, index)
      ? code
      : code + (initials(organization(labels[index]), 1) || ''),
  );
  return codes.map((code, index) =>
    unique(codes, index)
      ? code
      : code + (codes.slice(0, index).filter((c) => c === code).length + 1),
  );
}

interface Setting {
  readonly label: Message;
  readonly value: string;
  readonly options: readonly Choice[];
  readonly choose: (value: string) => void;
}

interface Choice {
  readonly value: string;
  readonly label?: Message;
  readonly text?: string;
  readonly lang?: string;
}
