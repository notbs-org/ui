import { HlmButton } from '@spartan-ng/helm/button';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ActionIcon } from './action-icon';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { systemRoute } from './administration-routes';
import { InstalledRelease } from './installed-release';
import { readMetadata } from './read-metadata';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { SortHeading, TableSort } from './table-sort';
import { uiBuild, type Build } from './release-overview';
import { ServiceReleases } from './service-releases-api';

const NAMES: Record<string, Message> = {
  ui: 'versionWorkspaceUi',
  diagnostics: 'versionDiagnostics',
  'master-data': 'masterData',
  registry: 'versionRegistry',
  documents: 'versionDocuments',
  sales: 'versionSales',
  procurement: 'versionProcurement',
  inventory: 'versionInventory',
  manufacturing: 'manufacturing',
  backend: 'versionBackend',
};

const COMPONENTS: Record<string, string> = {
  keycloak: 'Keycloak',
  mongodb: 'MongoDB',
  nats: 'NATS',
};

// The footer names the running release and opens the brand and release dialog;
// administrators also see its builds and news.
@Component({
  selector: 'nabs-build-details',
  imports: [
    ActionIcon,
    HlmBadge,
    HlmButton,
    HlmDialogImports,
    HlmTableImports,
    RouterLink,
    SortHeading,
  ],
  template: `
    <button
      type="button"
      hlmBtn
      variant="link"
      class="version-trigger"
      aria-haspopup="dialog"
      [title]="t()('buildDetails')"
      (click)="open()"
    >
      <nabs-action-icon action="info" />
      @if (release(); as name) {
        {{ t()('versionRelease') }} <b>{{ name }}</b>
      } @else {
        {{ t()('buildDetails') }}
      }
    </button>
    @if (outdated()) {
      <button
        type="button"
        hlmBtn
        variant="link"
        class="version-trigger"
        [title]="t()('versionReloadHint')"
        (click)="reload()"
      >
        <nabs-action-icon action="retry" />{{ t()('versionReload') }}
      </button>
    }
    <hlm-dialog #dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="block max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-[34rem]"
        [closeLabel]="t()('shellClose')"
      >
        <div class="dialog-brand">
          <img
            class="on-light"
            src="/brand/lockup-light.svg"
            alt="Not Another Business System"
            width="293"
            height="60"
          />
          <img
            class="on-dark"
            src="/brand/lockup-dark.svg"
            alt="Not Another Business System"
            width="293"
            height="60"
          />
        </div>
        <div class="dialog-head">
          <h2 hlmDialogTitle>
            @if (release(); as name) {
              {{ t()('versionRelease') }} {{ name }}
            } @else {
              {{ t()('buildDetails') }}
            }
          </h2>
        </div>
        @if (administrator()) {
          @if (overview()?.availableRelease; as newer) {
            <p class="update">
              {{ t()('versionUpdateAvailable') }} <b>{{ newer }}</b> ·
              <a [routerLink]="systemRoute" (click)="ctx.close()">{{
                t()('versionOpenSystem')
              }}</a>
            </p>
          }
          <table hlmTable>
            <thead hlmTHead>
              <tr hlmTr>
                <th
                  hlmTh
                  scope="col"
                  [attr.aria-sort]="order.direction('name')"
                >
                  <nabs-sort-heading [order]="order" column="name">{{
                    t()('versionComponent')
                  }}</nabs-sort-heading>
                </th>
                <th
                  hlmTh
                  scope="col"
                  [attr.aria-sort]="order.direction('commit')"
                >
                  <nabs-sort-heading [order]="order" column="commit">{{
                    t()('buildCommit')
                  }}</nabs-sort-heading>
                </th>
                <th
                  hlmTh
                  scope="col"
                  [attr.aria-sort]="order.direction('time')"
                >
                  <nabs-sort-heading [order]="order" column="time">{{
                    t()('buildTime')
                  }}</nabs-sort-heading>
                </th>
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (build of orderedBuilds(); track build.service) {
                <tr hlmTr>
                  <th hlmTh scope="row">
                    {{ name(build.service) }}
                    @if (differs().has(build.service)) {
                      <span
                        hlmBadge
                        variant="outline"
                        class="ms-1 border-warning"
                        >{{ t()('versionDiffers') }}</span
                      >
                    }
                  </th>
                  <td hlmTd>
                    @if (build.commit; as sha) {
                      <code [title]="sha">{{ sha.slice(0, 7) }}</code>
                    } @else {
                      <span class="muted">{{ t()('buildUnknown') }}</span>
                    }
                  </td>
                  <td hlmTd [class.muted]="!build.builtAt">
                    {{
                      build.builtAt ? date(build.builtAt) : t()('buildUnknown')
                    }}
                  </td>
                </tr>
              }
              @for (component of orderedComponents(); track component.id) {
                <tr hlmTr>
                  <th hlmTh scope="row">{{ componentName(component.id) }}</th>
                  <td hlmTd colspan="2">{{ component.version }}</td>
                </tr>
              }
            </tbody>
          </table>
          @if (notice(); as text) {
            <p class="muted note">{{ t()(text) }}</p>
          }
          @if (overview()?.whatsNew?.length) {
            <h3>{{ t()('versionWhatsNew') }}</h3>
            @for (notes of overview()!.whatsNew; track notes.release) {
              <h4>{{ t()('versionRelease') }} {{ notes.release }}</h4>
              @if (notes.changes.length) {
                <ul>
                  @for (change of notes.changes; track $index) {
                    <li>
                      <span class="group">{{ name(change.group) }}</span>
                      {{ change.text }}
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted">{{ t()('versionNoChanges') }}</p>
              }
            }
          }
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
  styles: `
    .version-trigger {
      block-size: auto;
      padding: 0;
      color: inherit;
      font: inherit;
      font-weight: 400;
      text-decoration: underline dotted;
      text-underline-offset: 0.2em;
    }

    .dialog-brand {
      margin-block-end: 1rem;
    }
    .dialog-brand img {
      max-inline-size: 100%;
      block-size: auto;
    }
    .dialog-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-block-end: var(--space-3);
    }

    h2 {
      margin: 0;
      font-size: 1.1rem;
    }

    h3 {
      margin: var(--space-5) 0 var(--space-2);
      font-size: 1rem;
    }

    h4 {
      margin: var(--space-3) 0 var(--space-1);
      font-size: 0.9rem;
    }

    .update {
      margin: 0 0 var(--space-3);
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-md);
      background: var(--accent-soft);
    }

    :is(th, td) {
      white-space: normal;
      overflow-wrap: anywhere;
      vertical-align: top;
    }

    code {
      font-family: var(--font-mono);
    }

    ul {
      margin: 0;
      padding-inline-start: var(--space-4);
    }

    .group {
      color: var(--muted);
    }

    .group::after {
      content: ':';
    }

    .muted {
      color: var(--muted);
    }

    .note {
      margin-block: var(--space-3) 0;
      font-size: 0.85rem;
    }
  `,
})
export class BuildDetails {
  protected readonly systemRoute = systemRoute;
  protected readonly t = inject(Preferences).t;
  private readonly preferences = inject(Preferences);
  // The same observation System shows: one request, one permission, one
  // answer for the whole workspace.
  private readonly releases = inject(ServiceReleases);
  protected readonly administrator = this.releases.allowed;
  protected readonly order = new TableSort();
  protected readonly orderedBuilds = computed(() =>
    this.order.rows(this.builds(), (build, key) =>
      key === 'name'
        ? this.name(build.service)
        : key === 'commit'
          ? build.commit
          : build.builtAt,
    ),
  );
  protected readonly orderedComponents = computed(() =>
    this.order.rows(this.overview()?.components ?? [], (item, key) =>
      key === 'name'
        ? this.componentName(item.id)
        : key === 'commit'
          ? item.version
          : null,
    ),
  );
  protected readonly overview = computed(() => {
    const state = this.releases.state();
    return state.kind === 'observed' ? state.overview : null;
  });
  /** Why no service builds are listed; nothing while they are. */
  protected readonly notice = computed<Message | null>(() => {
    const kind = this.releases.state().kind;
    return kind === 'loading'
      ? 'busy'
      : kind === 'host_unavailable'
        ? 'versionBuildsHostAgent'
        : kind === 'observed' && this.overview()
          ? null
          : 'versionBuildsNotReported';
  });
  private readonly ui = signal<Build | null>(null);
  protected readonly release = inject(InstalledRelease).name;
  protected readonly outdated = inject(InstalledRelease).outdated;
  protected readonly builds = computed(() => [
    this.ui() ?? { service: 'ui', commit: null, builtAt: null },
    ...(this.overview()?.builds ?? []),
  ]);
  protected readonly differs = computed(
    () => new Set(this.overview()?.differs ?? []),
  );
  private readonly dialog = viewChild.required(HlmDialog);

  protected reload() {
    location.reload();
  }

  protected open() {
    this.dialog().open();
    // A missed answer is asked again now rather than at the next poll.
    if (!this.administrator()) return;
    if (!['loading', 'observed'].includes(this.releases.state().kind))
      this.releases.refresh();
    void readMetadata('/build-info.json', 4096).then((build) =>
      this.ui.set(uiBuild(build)),
    );
  }

  protected name(id: string) {
    const key = NAMES[id];
    return key ? this.t()(key) : id;
  }

  protected componentName(id: string) {
    return COMPONENTS[id] ?? id;
  }

  protected date(value: string) {
    return new Intl.DateTimeFormat(this.preferences.locale(), {
      dateStyle: 'medium',
    }).format(new Date(value));
  }
}
