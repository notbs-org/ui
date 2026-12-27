import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTableImports } from '@spartan-ng/helm/table';
import {
  changeAccessRole,
  readAccessPermissions,
  readAccessRoles,
  readAccessUsers,
  usersManageGrant,
  type AccessArea,
  type AccessCall,
  type AccessFailure,
  type AccessRole,
  type AccessUser,
} from './access-api';
import { ADMINISTRATION_DETAILS_STYLE } from './administration-format';
import { rolesRoute, usersRoute } from './administration-routes';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { PageSearch, type PageSearchContext } from './page-search';
import { Preferences } from './preferences';
import { RecordList, RecordCell } from './record-list';
import { TableScroll } from './table-scroll';
import { SortHeading, TableSort } from './table-sort';
import { Feedback, ListPanel, StatusLabel } from './ui';
import { Values } from './values';
import { readAbsences } from './workspace-tasks-api';
import { AbsenceDialog } from './workspace-tasks';

type Notice = { tone: 'success' | 'error' | 'neutral'; text: string };

export const failureText = {
  denied: 'accessDenied',
  missing: 'accessMissing',
  conflict: 'accessConflict',
  invalid: 'accessInvalid',
  unavailable: 'accessUnavailable',
  unknown: 'accessUnknown',
} as const satisfies Record<Exclude<AccessFailure['kind'], 'lockout'>, Message>;

/** The selected company's right to manage users and roles. It changes with the
 * person or company only: a renewed token must not reset an open form. */
export function accessContext() {
  const api = inject(ArticleApi);
  return computed(
    () => ({
      granted: api.grant()?.permissions.includes(usersManageGrant) ?? false,
      scope: [
        api.credentialGeneration(),
        api.grant()?.tenant_id,
        api.grant()?.organization_id,
      ].join(),
    }),
    { equal: (a, b) => a.granted === b.granted && a.scope === b.scope },
  );
}

/** Reads the session again once a change of one's own access applies. */
export function reloadLater(api: ArticleApi, seconds: number | null) {
  setTimeout(() => void api.reloadSession(), (seconds ?? 1) * 1000);
}

export function roleKind(role: AccessRole): Message {
  if (!role.predefined) return 'accessRoleOwn';
  return role.modified ? 'accessRoleChanged' : 'accessRolePredefined';
}

export function signInTime(value: string | null, locale: string) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time)
    ? null
    : new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(time);
}

/** The last sign-in, or how far the invitation of a newcomer is. */
export function signInState(
  user: AccessUser | null,
  t: (key: Message) => string,
  locale: string,
) {
  const last = signInTime(user?.lastSignIn ?? null, locale);
  if (last) return last;
  const until = Date.parse(user?.invitedUntil ?? '');
  if (Number.isNaN(until)) return t('accessNever');
  return until < Date.now()
    ? t('accessInviteOver')
    : t('accessInvited').replace(
        '{date}',
        new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(until),
      );
}

export function userName(user: AccessUser) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ');
  return name || user.email || user.username;
}

@Component({
  selector: 'nabs-administration-users',
  imports: [
    AbsenceDialog,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmTooltip,
    ListPanel,
    RouterLink,
    StatusLabel,
    RecordList,
    RecordCell,
  ],
  template: `
    @if (!context().granted) {
      <p class="card">{{ t()('accessNoGrant') }}</p>
    } @else {
      <section
        nabsListPanel
        headingId="access-users-title"
        aria-labelledby="access-users-title"
        [title]="t()('accessPeople')"
      >
        @if (loadError(); as error) {
          <nabs-feedback tone="error" [message]="error" />
        } @else if (!users()) {
          <nabs-feedback [message]="t()('busy')" />
        } @else {
          @if (query()) {
            <p>
              {{ t()('accessSearched') }} <bdi>{{ query() }}</bdi>
            </p>
          }
          @if (shown().length) {
            <nabs-record-list
              listId="admin.users"
              [caption]="t()('accessPeople')"
              [hideCaption]="true"
              [rows]="shown()"
              key="id"
            >
              <ng-template
                [nabsCellOf]="shown()"
                [sortValue]="(user) => name(user)"
                nabsCell="accessName"
                [label]="t()('accessName')"
                let-user
              >
                <a [routerLink]="[usersRoute, user.id]"
                  ><bdi>{{ name(user) }}</bdi></a
                >
                @if (user.email; as email) {
                  <small class="text-muted-foreground"
                    ><bdi>{{ email }}</bdi></small
                  >
                }
              </ng-template>
              <ng-template
                [nabsCellOf]="shown()"
                [sortValue]="(user) => roleNames(user.roles)"
                nabsCell="accessRoles"
                [label]="t()('accessRoles')"
                let-user
              >
                {{ roleNames(user.roles) || t()('accessNoRoles') }}
              </ng-template>
              <ng-template
                [nabsCellOf]="shown()"
                [sortValue]="
                  (user) =>
                    t()(
                      user.enabled
                        ? 'adminAccountEnabled'
                        : 'adminAccountDisabled'
                    )
                "
                nabsCell="adminAccountStatus"
                [label]="t()('adminAccountStatus')"
                let-user
              >
                <nabs-status-label
                  [tone]="user.enabled ? 'success' : 'neutral'"
                  >{{
                    t()(
                      user.enabled
                        ? 'adminAccountEnabled'
                        : 'adminAccountDisabled'
                    )
                  }}</nabs-status-label
                >
                @if (absentText(user); as away) {
                  <nabs-status-label
                    tone="warning"
                    [icon]="null"
                    class="ms-1"
                    >{{ away }}</nabs-status-label
                  >
                }
              </ng-template>
              <ng-template
                [nabsCellOf]="shown()"
                [sortValue]="(user) => user.lastSignIn"
                nabsCell="accessLastSignIn"
                [label]="t()('accessLastSignIn')"
                let-user
              >
                {{ signedIn(user) }}
              </ng-template>
              <ng-template
                [nabsCellOf]="shown()"
                nabsCell="accessManage"
                [label]="t()('accessManage')"
                let-user
                hiddenLabel
              >
                @if (absenceAvailable()) {
                  @let away = t()('accessAbsence');
                  <button
                    hlmBtn
                    size="icon-sm"
                    variant="ghost"
                    type="button"
                    class="ms-1"
                    [hlmTooltip]="away"
                    [attr.aria-label]="away + ' ' + name(user)"
                    (click)="openAbsence(user)"
                  >
                    <nabs-action-icon action="absent" />
                  </button>
                }
              </ng-template>
            </nabs-record-list>
          } @else {
            <p>{{ t()('accessNoUsers') }}</p>
          }
          @if (notice(); as note) {
            <nabs-feedback [tone]="note.tone" [message]="note.text" />
          }
        }
      </section>
    }
    <nabs-absence-dialog #absence (saved)="absenceSaved($event)" />
  `,
  styles: [
    ADMINISTRATION_DETAILS_STYLE,
    `
      :host {
        display: grid;
        gap: var(--content-gap);
      }
      small {
        font-weight: normal;
      }
    `,
  ],
})
export class AdministrationUsers {
  protected readonly usersRoute = usersRoute;
  private readonly api = inject(ArticleApi);
  private readonly format = inject(Values).format;
  private readonly absenceDialog = viewChild.required<AbsenceDialog>('absence');
  /** Who is away today (Registry workspace, core#826). */
  readonly absences = signal<ReadonlyMap<string, string | null>>(new Map());
  // Away only matters where several people share the work.
  readonly absenceAvailable = computed(() => (this.users()?.length ?? 0) > 1);
  private readonly preferences = inject(Preferences);
  readonly t = this.preferences.t;
  readonly context = accessContext();
  private lifetime = new AbortController();

  readonly users = signal<AccessUser[] | null>(null);
  readonly roles = signal<AccessRole[]>([]);
  readonly loadError = signal<string | null>(null);
  readonly query = signal('');
  readonly shown = computed(() => {
    const text = this.query().trim().toLocaleLowerCase();
    const all = this.users() ?? [];
    if (!text) return all;
    return all.filter((user) =>
      [user.firstName, user.lastName, user.email, user.username].some((value) =>
        value?.toLocaleLowerCase().includes(text),
      ),
    );
  });

  readonly notice = signal<Notice | null>(null);

  private readonly searchContext: PageSearchContext = {
    label: 'accessPeople',
    placeholder: 'searchPlaceholderUsers',
    url: 'memory',
    available: computed(() => this.context().granted),
    query: this.query.asReadonly(),
    search: (text) => this.query.set(text.trim()),
    clear: () => this.query.set(''),
  };

  constructor() {
    inject(PageSearch).register(this.searchContext);
    effect(() => {
      const context = this.context();
      untracked(() => void this.load(context.granted));
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  private request(): AccessCall {
    return {
      headers: this.api.requestHeaders(),
      signal: this.lifetime.signal,
    };
  }

  private async load(granted: boolean) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.notice.set(null);
    this.users.set(null);
    this.loadError.set(null);
    if (!granted) return;
    const request = this.request();
    const [users, roles] = await Promise.all([
      readAccessUsers(request),
      readAccessRoles(request),
    ]);
    if (request.signal.aborted) return;
    if (users.kind !== 'ok' || roles.kind !== 'ok') {
      const failed = users.kind !== 'ok' ? users : roles;
      this.loadError.set(this.failure(failed as AccessFailure));
      return;
    }
    this.roles.set(roles.value);
    this.users.set(users.value.users);
    void this.loadAbsences(request);
  }

  private async loadAbsences(request: AccessCall) {
    this.absences.set(new Map());
    const read = await readAbsences(request);
    if (!request.signal.aborted && read.kind === 'ok')
      this.absences.set(read.value);
  }

  absentText(user: AccessUser) {
    const id = user.id.toLowerCase();
    if (!this.absences().has(id)) return null;
    const until = this.absences().get(id);
    return until
      ? this.t()('accessAbsentUntil').replace(
          '{date}',
          this.format().date(until),
        )
      : this.t()('accessAbsent');
  }

  openAbsence(user: AccessUser) {
    const id = user.id.toLowerCase();
    const away = this.absences().has(id);
    this.absenceDialog().open(
      { absent: away, until: away ? (this.absences().get(id) ?? null) : null },
      { id: user.id, name: userName(user) },
    );
  }

  absenceSaved(event: {
    userId: string | null;
    absence: { absent: boolean; until: string | null };
  }) {
    if (!event.userId) return;
    const id = event.userId.toLowerCase();
    const user = this.users()?.find((row) => row.id.toLowerCase() === id);
    this.absences.update((current) => {
      const next = new Map(current);
      if (event.absence.absent) next.set(id, event.absence.until);
      else next.delete(id);
      return next;
    });
    if (user)
      this.notice.set({
        tone: 'success',
        text: this.t()(
          event.absence.absent ? 'absenceSavedAway' : 'absenceSavedBack',
        ).replace('{name}', userName(user)),
      });
  }

  private failure(result: AccessFailure) {
    return result.kind === 'lockout'
      ? result.detail
      : this.t()(failureText[result.kind]);
  }

  name(user: AccessUser) {
    return userName(user);
  }

  roleNames(ids: readonly string[]) {
    const roles = this.roles();
    return ids
      .map((id) => roles.find((role) => role.id === id)?.name ?? id)
      .join(', ');
  }

  signedIn(user: AccessUser) {
    return signInState(user, this.t(), this.preferences.locale());
  }
}

@Component({
  selector: 'nabs-administration-roles',
  imports: [
    HlmLabel,
    ActionIcon,
    Feedback,
    HlmBadge,
    HlmButtonImports,
    HlmCheckbox,
    HlmTableImports,
    ListPanel,
    RouterLink,
    StatusLabel,
    RecordList,
    RecordCell,
    TableScroll,
    SortHeading,
  ],
  template: `
    @if (!context().granted) {
      <p class="card">{{ t()('accessNoGrant') }}</p>
    } @else if (loadError(); as error) {
      <nabs-feedback tone="error" [message]="error" />
    } @else if (!areas()) {
      <nabs-feedback [message]="t()('busy')" />
    } @else {
      <section
        nabsListPanel
        headingId="access-roles-title"
        [showTitle]="false"
        aria-labelledby="access-roles-title"
        [title]="t()('accessRoleList')"
      >
        <nabs-record-list
          listId="admin.roles"
          [caption]="t()('accessRoleList')"
          [hideCaption]="true"
          [rows]="roles()"
          key="id"
        >
          <ng-template
            [nabsCellOf]="roles()"
            [sortValue]="(role) => role.name"
            nabsCell="accessRoleName"
            [label]="t()('accessRoleName')"
            let-role
          >
            <a [routerLink]="[rolesRoute, role.id]">{{ role.name }}</a>
          </ng-template>
          <ng-template
            [nabsCellOf]="roles()"
            [sortValue]="(role) => t()(kind(role))"
            nabsCell="accessRoleKind"
            [label]="t()('accessRoleKind')"
            let-role
            ><nabs-status-label
              [tone]="role.modified ? 'warning' : 'neutral'"
              [icon]="null"
              >{{ t()(kind(role)) }}</nabs-status-label
            ></ng-template
          >
          <ng-template
            [nabsCellOf]="roles()"
            [sortValue]="
              (role) => (draft().get(role.id) ?? role.permissions).length
            "
            nabsCell="accessPermissionCount"
            [label]="t()('accessPermissionCount')"
            let-role
            numeric
            >{{
              (draft().get(role.id) ?? role.permissions).length
            }}</ng-template
          >
        </nabs-record-list>
      </section>
      <section
        nabsListPanel
        headingId="access-matrix-title"
        aria-labelledby="access-matrix-title"
        [title]="t()('accessMatrix')"
      >
        @if (anyNew()) {
          <p class="new-hint">
            <span hlmBadge variant="secondary">{{ t()('accessNew') }}</span>
            {{ t()('accessNewHint') }}
          </p>
        }
        <div
          class="save-bar"
          role="group"
          [attr.aria-label]="t()('accessMatrix')"
        >
          <span>
            @if (dirty().length) {
              {{ t()('accessUnsaved') }} {{ dirtyNames() }}
              @if (changesDefault()) {
                <small class="changed block" role="status">{{
                  t()('accessDefaultWarning')
                }}</small>
              }
            } @else {
              {{ t()('accessNoChanges') }}
            }
          </span>
          <span class="actions">
            <button
              hlmBtn
              type="button"
              [disabled]="!dirty().length || saving()"
              (click)="save()"
            >
              <nabs-action-icon action="save" />
              {{ t()('accessSaveChanges') }}
            </button>
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="!dirty().length || saving()"
              (click)="discard()"
            >
              <nabs-action-icon action="undo" />
              {{ t()('accessDiscard') }}
            </button>
          </span>
        </div>
        @if (notice(); as note) {
          <nabs-feedback [tone]="note.tone" [message]="note.text" />
        }
        <nabs-table-scroll labelledBy="access-matrix-title">
          <table hlmTable class="matrix" aria-labelledby="access-matrix-title">
            <thead hlmTHead class="bg-muted">
              <tr hlmTr>
                <th
                  hlmTh
                  scope="col"
                  [attr.aria-sort]="matrixOrder.direction('permission')"
                >
                  <nabs-sort-heading
                    [order]="matrixOrder"
                    column="permission"
                    >{{ t()('accessPermission') }}</nabs-sort-heading
                  >
                </th>
                @for (role of roles(); track role.id) {
                  <th
                    hlmTh
                    scope="col"
                    class="role"
                    [attr.aria-sort]="matrixOrder.direction(role.id)"
                  >
                    <nabs-sort-heading
                      [order]="matrixOrder"
                      [column]="role.id"
                      >{{ role.name }}</nabs-sort-heading
                    >
                    @if (dirtyIds().has(role.id)) {
                      <small class="changed">{{ t()('accessChanged') }}</small>
                    }
                  </th>
                }
              </tr>
            </thead>
            @for (area of sortedAreas(); track area.id) {
              <tbody hlmTBody>
                <tr hlmTr class="area">
                  <th
                    hlmTh
                    scope="colgroup"
                    [attr.colspan]="roles().length + 1"
                  >
                    {{ area.label }}
                  </th>
                </tr>
                @for (permission of area.permissions; track permission.id) {
                  <tr hlmTr>
                    <th hlmTh scope="row">{{ permission.label }}</th>
                    @for (role of roles(); track role.id) {
                      <td hlmTd class="cell">
                        <label hlmLabel class="leading-normal">
                          <hlm-checkbox
                            [checked]="has(role.id, permission.id)"
                            [disabled]="saving()"
                            [aria-label]="permission.label + ' – ' + role.name"
                            (checkedChange)="
                              flip(role.id, permission.id, $event)
                            "
                          />
                          @if (isNew(role, permission.id)) {
                            <span hlmBadge variant="secondary">{{
                              t()('accessNew')
                            }}</span>
                          }
                        </label>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            }
          </table>
        </nabs-table-scroll>
      </section>
    }
  `,
  styles: [
    ADMINISTRATION_DETAILS_STYLE,
    `
      :host {
        display: grid;
        gap: var(--content-gap);
      }
      .save-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        position: sticky;
        top: 0;
        z-index: 2;
        padding: var(--space-2) var(--space-3);
        border: 1px solid var(--edge);
        border-radius: var(--radius);
        background: var(--surface);
      }
      .matrix th[scope='row'] {
        position: sticky;
        inset-inline-start: 0;
        z-index: 1;
        background: var(--surface);
        font-weight: normal;
        min-inline-size: min(14rem, 40vw);
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .matrix thead th:first-child {
        position: sticky;
        inset-inline-start: 0;
        z-index: 1;
        background: var(--nav);
      }
      .matrix .role {
        text-align: center;
        white-space: nowrap;
      }
      .matrix .role small {
        display: block;
        font-weight: normal;
      }
      .changed {
        color: var(--warning);
      }
      .matrix .area th {
        background: var(--nav);
        font-weight: 600;
      }
      .cell {
        text-align: center;
      }
      .cell label {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        margin: 0;
        padding: var(--space-1);
        cursor: pointer;
      }
      .matrix :is(th, td) {
        block-size: auto;
        padding-block: var(--space-1);
      }
      .matrix tr:focus-within {
        background: var(--accent-soft);
      }
      .new-hint {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
        margin: 0;
      }
      .actions {
        align-items: center;
      }
    `,
  ],
})
export class AdministrationRoles {
  protected readonly rolesRoute = rolesRoute;
  protected readonly kind = roleKind;
  private readonly api = inject(ArticleApi);
  readonly t = inject(Preferences).t;
  readonly context = accessContext();
  private lifetime = new AbortController();

  readonly areas = signal<AccessArea[] | null>(null);
  protected readonly matrixOrder = new TableSort();
  protected readonly sortedAreas = computed(() =>
    this.areas()?.map((area) => ({
      ...area,
      permissions: this.matrixOrder.rows(area.permissions, (permission, key) =>
        key === 'permission'
          ? permission.label
          : Number(this.has(key, permission.id)),
      ),
    })),
  );
  readonly roles = signal<AccessRole[]>([]);
  readonly seconds = signal<number | null>(null);
  readonly loadError = signal<string | null>(null);
  /** Unsaved permission sets by role. */
  readonly draft = signal(new Map<string, readonly string[]>());
  readonly saving = signal(false);
  readonly notice = signal<Notice | null>(null);
  readonly dirty = computed(() =>
    this.roles().filter((role) => {
      const draft = this.draft().get(role.id);
      return draft && !same(draft, role.permissions);
    }),
  );
  readonly dirtyIds = computed(
    () => new Set(this.dirty().map((role) => role.id)),
  );
  readonly changesDefault = computed(() =>
    this.dirty().some((role) => role.predefined && !role.modified),
  );
  readonly dirtyNames = computed(() =>
    this.dirty()
      .map((role) => role.name)
      .join(', '),
  );
  readonly anyNew = computed(() =>
    this.roles().some((role) => role.newPermissions.length),
  );

  constructor() {
    effect(() => {
      const context = this.context();
      untracked(() => void this.load(context.granted));
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  private request(): AccessCall {
    return {
      headers: this.api.requestHeaders(),
      signal: this.lifetime.signal,
    };
  }

  private async load(granted: boolean) {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.areas.set(null);
    this.loadError.set(null);
    this.draft.set(new Map());
    this.notice.set(null);
    if (!granted) return;
    const request = this.request();
    const [areas, roles] = await Promise.all([
      readAccessPermissions(request),
      readAccessRoles(request),
    ]);
    if (request.signal.aborted) return;
    if (areas.kind !== 'ok' || roles.kind !== 'ok') {
      const failed = (areas.kind !== 'ok' ? areas : roles) as AccessFailure;
      this.loadError.set(this.failure(failed));
      return;
    }
    this.roles.set(roles.value);
    this.seconds.set(areas.value.seconds);
    this.areas.set(areas.value.areas);
  }

  private failure(result: AccessFailure) {
    return result.kind === 'lockout'
      ? result.detail
      : this.t()(failureText[result.kind]);
  }

  private effectText() {
    const seconds = this.seconds();
    return seconds
      ? this.t()('accessTakesEffect').replace('{seconds}', String(seconds))
      : '';
  }

  private permissions(roleId: string) {
    return (
      this.draft().get(roleId) ??
      this.roles().find((role) => role.id === roleId)?.permissions ??
      []
    );
  }

  has(roleId: string, permission: string) {
    return this.permissions(roleId).includes(permission);
  }

  isNew(role: AccessRole, permission: string) {
    return role.newPermissions.includes(permission);
  }

  flip(roleId: string, permission: string, on: boolean) {
    this.notice.set(null);
    const current = this.permissions(roleId);
    if (current.includes(permission) === on) return;
    const next = on
      ? [...current, permission]
      : current.filter((id) => id !== permission);
    this.draft.update((draft) => new Map(draft).set(roleId, next));
  }

  discard() {
    this.draft.set(new Map());
    this.notice.set(null);
  }

  private updateRole(role: AccessRole) {
    this.roles.update((roles) =>
      roles.map((row) => (row.id === role.id ? role : row)),
    );
  }

  private ownRolesChanged(roleIds: readonly string[]) {
    // The signed-in administrator may hold one of the changed roles.
    if (roleIds.length) reloadLater(this.api, this.seconds());
  }

  async save() {
    const changes = this.dirty();
    if (!changes.length) return;
    this.saving.set(true);
    this.notice.set(null);
    const saved: string[] = [];
    for (const role of changes) {
      const result = await changeAccessRole(
        role.id,
        { name: role.name, permissions: [...this.permissions(role.id)] },
        this.request(),
      );
      if (result.kind !== 'ok') {
        this.saving.set(false);
        this.notice.set({
          tone: 'error',
          text: `${role.name}: ${this.failure(result)}`,
        });
        this.ownRolesChanged(saved);
        return;
      }
      saved.push(role.id);
      this.updateRole(result.value);
      this.draft.update((draft) => {
        const next = new Map(draft);
        next.delete(role.id);
        return next;
      });
    }
    this.saving.set(false);
    this.notice.set({
      tone: 'success',
      text: `${this.t()('accessRolesSaved')} ${this.effectText()}`,
    });
    this.ownRolesChanged(saved);
  }
}

function same(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((id) => right.includes(id));
}
