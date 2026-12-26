import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { ReleaseUpdate } from './release-update';
import { MaintenanceControl } from './maintenance';
import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { CompanyFunctionsCard } from './company-functions';
import { McpSettingCard } from './mcp-setting';
import { AdminDatabases, AdminNats } from './admin-data';
import { AdminServices } from './admin-services';
import { ADMINISTRATION_DETAILS_STYLE } from './administration-format';
import {
  accessContext,
  AdministrationRoles,
  AdministrationUsers,
} from './administration-access';
import { AdministrationApiAccess } from './administration-api-access';
import { AdministrationOrganizations } from './administration-identity';
import { AdministrationMessaging } from './administration-messaging';
import {
  AdministrationOverview,
  ApplicationChecks,
} from './administration-overview';
import { ArticleApi } from './article-api';
import { DiagnosticLogsV2 } from './diagnostic-logs-v2';
import { Preferences } from './preferences';
import {
  administrationRoute,
  apiAccessRoute,
  rolesRoute,
  usersRoute,
} from './administration-routes';
import { type Crumb, PageHeading } from './ui';

const crumbs: readonly Crumb[] = [
  { label: 'administration', route: administrationRoute },
];

@Component({
  imports: [
    ActionIcon,
    AdministrationUsers,
    HlmButton,
    PageHeading,
    RouterLink,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('adminUsers')"
      [description]="t()('adminUsersIntro')"
      [crumbs]="crumbs"
    >
      @if (context().granted) {
        <a hlmBtn [routerLink]="[route, 'new']">
          <nabs-action-icon action="create" />
          {{ t()('accessAddUser') }}
        </a>
      }
    </nabs-page-heading>
    <nabs-administration-users />
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--content-gap);
    }
  `,
})
export class AdministrationUsersPage {
  readonly context = accessContext();
  readonly route = usersRoute;
  readonly t = inject(Preferences).t;
  readonly crumbs = crumbs;
}

@Component({
  imports: [
    ActionIcon,
    AdministrationRoles,
    HlmButton,
    PageHeading,
    RouterLink,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('adminRoles')"
      [description]="t()('adminRolesIntro')"
      [crumbs]="crumbs"
    >
      @if (context().granted) {
        <a hlmBtn [routerLink]="[route, 'new']">
          <nabs-action-icon action="create" />
          {{ t()('accessNewRole') }}
        </a>
      }
    </nabs-page-heading>
    <nabs-administration-roles />
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--content-gap);
    }
  `,
})
export class AdministrationRolesPage {
  readonly context = accessContext();
  readonly route = rolesRoute;
  readonly t = inject(Preferences).t;
  readonly crumbs = crumbs;
}

@Component({
  imports: [
    ActionIcon,
    AdministrationApiAccess,
    HlmButton,
    PageHeading,
    RouterLink,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('apiAccesses')"
      [description]="t()('apiAccessesIntro')"
      [crumbs]="crumbs"
    >
      @if (context().granted) {
        <a hlmBtn [routerLink]="[route, 'new']">
          <nabs-action-icon action="create" />
          {{ t()('apiAccessAdd') }}
        </a>
      }
    </nabs-page-heading>
    <nabs-administration-api-access />
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--content-gap);
    }
  `,
})
export class AdministrationApiAccessPage {
  readonly context = accessContext();
  readonly route = apiAccessRoute;
  readonly t = inject(Preferences).t;
  readonly crumbs = crumbs;
}

// Companies: the selected company's settings first, then the directory.
@Component({
  imports: [
    AdministrationOrganizations,
    CompanyFunctionsCard,
    McpSettingCard,
    PageHeading,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('adminOrganizations')"
      [description]="t()('adminCompaniesIntro')"
      [crumbs]="crumbs"
    />
    <nabs-company-functions class="block empty:hidden" />
    <nabs-mcp-setting class="block empty:hidden" />
    <nabs-administration-organizations />
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--content-gap);
    }
  `,
})
export class AdministrationCompaniesPage {
  readonly t = inject(Preferences).t;
  readonly crumbs = crumbs;
}

/** System: a short summary (checks, updates, the release update) for the
 * administrator; services, logs, database and messaging stay behind one
 * Technical details disclosure at the bottom. */
@Component({
  imports: [
    LucideChevronRight,
    HlmCollapsibleImports,
    ActionIcon,
    HlmButton,
    RouterLink,
    AdminDatabases,
    AdminNats,
    AdminServices,
    AdministrationMessaging,
    AdministrationOverview,
    ApplicationChecks,
    DiagnosticLogsV2,
    PageHeading,
    ReleaseUpdate,
    MaintenanceControl,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('adminSystem')"
      [description]="t()('adminSystemIntro')"
      [crumbs]="crumbs"
    />
    @if (!hasAccess()) {
      <p class="card">{{ t()('adminSystemDenied') }}</p>
    } @else {
      @for (context of [api.diagnosticsContext()]; track context) {
        <nabs-administration-overview />
        <div class="flex flex-wrap gap-2">
          @if (api.canReadLogs() || api.canReadHealth()) {
            <a
              hlmBtn
              variant="outline"
              routerLink="."
              fragment="logs"
              (click)="showSection('logs')"
            >
              <nabs-action-icon action="history" />{{ t()('adminLogs') }}
            </a>
          }
          @if (
            api.canReadHealth() ||
            api.canReadRuntime() ||
            api.diagnosticsPermissions().includes('platform.services.read')
          ) {
            <a
              hlmBtn
              variant="outline"
              routerLink="."
              fragment="services"
              (click)="showSection('services')"
            >
              <nabs-action-icon action="open" />{{ t()('adminServices') }}
            </a>
          }
          @if (
            api.canReadHealth() ||
            api.diagnosticsPermissions().includes('platform.database.read') ||
            api.diagnosticsPermissions().includes('platform.nats.read')
          ) {
            <a
              hlmBtn
              variant="outline"
              routerLink="."
              fragment="data"
              (click)="showSection('data')"
            >
              <nabs-action-icon action="open" />{{ t()('adminData') }}
            </a>
          }
        </div>
        <nabs-release-update />
        <nabs-maintenance />
        <!-- Services, logs, database and messaging are for the operator:
             one disclosure at the bottom, opened by a direct link. -->
        <div
          hlmCollapsible
          class="technical-details"
          [expanded]="technicalOpen()"
          (expandedChange)="technicalToggled($event)"
        >
          <button hlmCollapsibleTrigger type="button" class="fold-trigger">
            <svg lucideChevronRight aria-hidden="true"></svg
            >{{ t()('adminTechnicalDetails') }}
          </button>
          <hlm-collapsible-content>
            <section
              id="services"
              class="area"
              tabindex="-1"
              [attr.aria-label]="t()('adminServices')"
            >
              <nabs-admin-services (viewLogs)="openLogs($event)" />
            </section>
            <section
              id="logs"
              class="area"
              tabindex="-1"
              aria-labelledby="system-logs-title"
            >
              <h2 id="system-logs-title" class="area-title">
                {{ t()('adminLogs') }}
              </h2>
              @if (api.canReadLogs()) {
                <nabs-diagnostic-logs-v2 />
              }
              @if (api.canReadHealth()) {
                <nabs-application-checks />
              }
            </section>
            <section
              id="data"
              class="area"
              tabindex="-1"
              aria-labelledby="system-data-title"
            >
              <h2 id="system-data-title" class="area-title">
                {{ t()('adminData') }}
              </h2>
              <div id="database" tabindex="-1">
                <nabs-admin-databases />
              </div>
              <div id="messaging" class="area" tabindex="-1">
                <nabs-admin-nats />
                <nabs-administration-messaging />
              </div>
            </section>
          </hlm-collapsible-content>
        </div>
      }
    }
  `,
  styles: [
    ADMINISTRATION_DETAILS_STYLE,
    `
      :host,
      .area {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--content-gap);
      }
      a[hlmBtn] {
        text-decoration: none;
        color: var(--ink);
      }
      .area:focus,
      #database:focus {
        outline: none;
      }
      .area-title {
        margin: var(--space-2) 0 0;
        font-size: 1.15rem;
      }
      .technical-details {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--content-gap);
      }
      .technical-details > [data-slot='collapsible-trigger'] {
        cursor: pointer;
        font-family: inherit;
        font-size: 1rem;
        font-weight: 600;
      }
      @media (max-width: 760px) {
        a,
        [data-slot='collapsible-trigger'] {
          min-block-size: 44px;
          align-content: center;
        }
      }
      .technical-details > section {
        margin-block-start: var(--content-gap);
      }
    `,
  ],
})
export class AdministrationSystem {
  readonly api = inject(ArticleApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, {
    requireSync: true,
  });
  private readonly logs = viewChild(DiagnosticLogsV2);
  // A new request object per navigation; scope changes must not move focus.
  private readonly focusRequest = linkedSignal(() => ({
    target: this.fragment(),
  }));
  private handledFocus: object | null = null;

  readonly t = inject(Preferences).t;
  readonly crumbs = crumbs;
  // A link to a technical section (e.g. #messaging) opens the disclosure.
  // Searching drops the fragment: what is open stays open, or the hits would hide.
  readonly technicalOpen = linkedSignal<string | null, boolean>({
    source: this.fragment,
    computation: (fragment, previous) =>
      !!previous?.value ||
      [
        'services',
        'logs',
        'data',
        'database',
        'messaging',
        'relay-heartbeat',
      ].includes(fragment ?? ''),
  });
  readonly hasAccess = computed(
    () => this.api.diagnosticsPermissions().length > 0,
  );
  private readonly verified = computed(
    () =>
      this.api.grants().length > 0 || this.api.platformPermissions().length > 0,
  );

  constructor() {
    afterRenderEffect(() => {
      const request = this.focusRequest();
      if (request === this.handledFocus || !request.target) return;
      // Wait for the verified session, but never move focus later because a
      // scope change grants access.
      if (!this.verified()) return;
      this.handledFocus = request;
      if (!this.hasAccess()) return;
      const element = this.host.nativeElement.querySelector<HTMLElement>(
        `#${CSS.escape(request.target)}`,
      );
      if (!element) return;
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'start' });
    });
  }

  technicalToggled(open: boolean) {
    this.technicalOpen.set(open);
  }

  showSection(target: string) {
    // The router skips a second visit to the current fragment.
    if (this.fragment() !== target) return;
    this.technicalOpen.set(true);
    this.focusRequest.set({ target });
  }

  openLogs(source: string) {
    this.technicalOpen.set(true);
    this.logs()?.show(source);
  }
}
