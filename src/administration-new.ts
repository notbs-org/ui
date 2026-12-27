import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Component,
  DestroyRef,
  effect,
  type ElementRef,
  HostListener,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import {
  addAccessUser,
  createAccessRole,
  createApiAccess,
  readAccessPermissions,
  readAccessRoles,
  type AccessArea,
  type AccessCall,
  type AccessFailure,
  type AccessRole,
  type ApiSecret,
  type Invitation,
} from './access-api';
import { ActionIcon } from './action-icon';
import { accessContext, failureText, userName } from './administration-access';
import { ApiSecretView } from './administration-api-access';
import {
  PermissionChoices,
  PermissionSummary,
  RoleChoices,
  type Picked,
} from './administration-choices';
import {
  administrationRoute,
  apiAccessRoute,
  rolesRoute,
  usersRoute,
} from './administration-routes';
import { ArticleApi } from './article-api';
import { Preferences } from './preferences';
import { InvitationLink } from './invitation-link';
import { NewRecordActions } from './record-new-actions';
import { onlyMissing, RequiredFields } from './required-fields';
import { Feedback, PageHeading, type Crumb } from './ui';

const administration: Crumb = {
  label: 'administration',
  route: administrationRoute,
};

/** Adds a person to the company and shows the link for their password. */
@Component({
  imports: [
    ActionIcon,
    Feedback,
    InvitationLink,
    HlmButton,
    HlmCardImports,
    HlmInput,
    HlmLabel,
    NewRecordActions,
    PageHeading,
    ReactiveFormsModule,
    RequiredFields,
    RoleChoices,
    RouterLink,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('accessAddUser')"
      [description]="t()('userNewIntro')"
      [crumbs]="crumbs"
    />
    @if (!context().granted) {
      <nabs-feedback [message]="t()('accessNoGrant')" />
    } @else if (loadError(); as error) {
      <nabs-feedback tone="error" [message]="error" />
    } @else if (created(); as result) {
      <section hlmCard aria-labelledby="user-new-created">
        <div hlmCardHeader>
          <h2 #createdHeading hlmCardTitle id="user-new-created" tabindex="-1">
            {{ result.name }}
          </h2>
        </div>
        <div hlmCardContent class="stack">
          <nabs-feedback tone="success" [message]="result.text" />
          <nabs-invitation-link
            [invitation]="result.invitation"
            [email]="result.email"
            [label]="t()('invitationFor') + ' ' + result.name"
          />
          <div class="flex flex-wrap items-center gap-2">
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="created.set(null)"
            >
              <nabs-action-icon action="create" />
              {{ t()('userNewAnother') }}
            </button>
            <a hlmBtn variant="outline" [routerLink]="usersRoute">
              <nabs-action-icon action="back" />
              {{ t()('userNewDone') }}
            </a>
          </div>
        </div>
      </section>
    } @else {
      <form
        class="new-record"
        [formGroup]="form"
        novalidate
        [attr.aria-busy]="busy()"
        (ngSubmit)="save()"
      >
        <div class="main-column">
          <section hlmCard aria-labelledby="user-new-person">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="user-new-person">
                {{ t()('userNewPerson') }}
              </h2>
            </div>
            <div hlmCardContent class="fields">
              <div class="field wide">
                <label hlmLabel for="access-email">{{
                  t()('accessEmail')
                }}</label>
                <input
                  hlmInput
                  id="access-email"
                  type="email"
                  formControlName="email"
                  autocomplete="off"
                  maxlength="254"
                  required
                  [attr.aria-invalid]="duplicate() || null"
                />
              </div>
              <div class="field">
                <label hlmLabel for="access-first-name">{{
                  t()('accessFirstName')
                }}</label>
                <input
                  hlmInput
                  id="access-first-name"
                  formControlName="first_name"
                  autocomplete="off"
                  maxlength="100"
                />
              </div>
              <div class="field">
                <label hlmLabel for="access-last-name">{{
                  t()('accessLastName')
                }}</label>
                <input
                  hlmInput
                  id="access-last-name"
                  formControlName="last_name"
                  autocomplete="off"
                  maxlength="100"
                />
              </div>
            </div>
          </section>
        </div>
        <div class="side-column">
          <nabs-role-choices
            [roles]="roles()"
            [hint]="t()('userNewRolesHint')"
            [busy]="busy()"
            [(picked)]="picked"
          />
        </div>
        <nabs-new-actions
          class="action-bar"
          [label]="t()('accessAdd')"
          [busy]="busy()"
          [message]="busy() ? t()('busy') : message()"
          [cancelRoute]="usersRoute"
        />
      </form>
    }
  `,
  styleUrl: './record-new.css',
})
export class UserNew {
  private readonly api = inject(ArticleApi);
  readonly t = inject(Preferences).t;
  protected readonly usersRoute = usersRoute;
  protected readonly crumbs: readonly Crumb[] = [
    administration,
    { label: 'adminUsers', route: usersRoute },
  ];
  protected readonly context = accessContext();
  protected readonly roles = signal<AccessRole[]>([]);
  protected readonly picked = signal<Picked>(new Set());
  protected readonly loadError = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly duplicate = signal(false);
  readonly busy = signal(false);
  protected readonly created = signal<{
    name: string;
    invitation: Invitation;
    email: string | null;
    text: string;
  } | null>(null);
  private readonly createdHeading =
    viewChild<ElementRef<HTMLElement>>('createdHeading');
  private lifetime = new AbortController();
  protected readonly form = new FormGroup({
    first_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(100)],
    }),
    last_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(100)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
  });

  constructor() {
    effect((onCleanup) => {
      const { granted } = this.context();
      const controller = new AbortController();
      this.lifetime = controller;
      onCleanup(() => controller.abort());
      untracked(() => {
        this.clear();
        this.busy.set(false);
        this.created.set(null);
        this.loadError.set(null);
        if (granted) void this.load();
      });
    });
    effect(() => this.createdHeading()?.nativeElement.focus());
    // What the last attempt said is about the text it had.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.message.set('');
      this.duplicate.set(false);
    });
  }

  private request(): AccessCall {
    return {
      headers: this.api.requestHeaders(),
      signal: this.lifetime.signal,
    };
  }

  private async load() {
    const request = this.request();
    const roles = await readAccessRoles(request);
    if (request.signal.aborted) return;
    if (roles.kind === 'ok') this.roles.set(roles.value);
    else this.loadError.set(this.failure(roles));
  }

  private failure(result: AccessFailure) {
    return result.kind === 'lockout'
      ? result.detail
      : this.t()(failureText[result.kind]);
  }

  private clear() {
    this.form.reset();
    this.picked.set(new Set());
    this.message.set('');
    this.duplicate.set(false);
  }

  dirty() {
    return !this.created() && (this.form.dirty || !!this.picked().size);
  }

  protected async save() {
    if (this.busy()) return;
    this.message.set('');
    this.duplicate.set(false);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // Empty fields are marked and counted by the form already.
      if (!onlyMissing(this.form)) this.message.set(this.t()('accessFixForm'));
      return;
    }
    const value = this.form.getRawValue();
    // Names are optional; without them the lists show the e-mail address.
    const person = {
      ...(value.first_name.trim() && { first_name: value.first_name.trim() }),
      ...(value.last_name.trim() && { last_name: value.last_name.trim() }),
      email: value.email.trim(),
      roles: this.roles()
        .map((role) => role.id)
        .filter((id) => this.picked().has(id)),
    };
    const request = this.request();
    this.busy.set(true);
    const result = await addAccessUser(person, request);
    if (request.signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'ok') {
      this.duplicate.set(result.kind === 'conflict');
      this.message.set(
        result.kind === 'conflict'
          ? this.t()('accessDuplicateEmail')
          : this.failure(result),
      );
      return;
    }
    const { user, invitation, seconds } = result.value;
    this.clear();
    this.created.set({
      name: userName(user),
      invitation,
      email: user.email,
      text: [
        this.t()('accessAdded'),
        seconds
          ? this.t()('accessTakesEffect').replace('{seconds}', String(seconds))
          : '',
      ]
        .join(' ')
        .trim(),
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.busy()) event.preventDefault();
  }
}

/** A new role with its name and permissions in one step. */
@Component({
  imports: [
    Feedback,
    HlmCardImports,
    HlmInput,
    HlmLabel,
    HlmNativeSelectImports,
    NewRecordActions,
    PageHeading,
    PermissionChoices,
    PermissionSummary,
    ReactiveFormsModule,
    RequiredFields,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('accessNewRole')"
      [description]="t()('roleNewIntro')"
      [crumbs]="crumbs"
    />
    @if (!context().granted) {
      <nabs-feedback [message]="t()('accessNoGrant')" />
    } @else if (loadError(); as error) {
      <nabs-feedback tone="error" [message]="error" />
    } @else if (!areas()) {
      <nabs-feedback [message]="t()('busy')" />
    } @else {
      <form
        class="new-record"
        [formGroup]="form"
        novalidate
        [attr.aria-busy]="busy()"
        (ngSubmit)="save()"
      >
        <div class="main-column">
          <section hlmCard aria-labelledby="role-new-basics">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="role-new-basics">
                {{ t()('roleNewBasics') }}
              </h2>
            </div>
            <div hlmCardContent class="fields">
              <div class="field">
                <label hlmLabel for="access-role-name">{{
                  t()('accessRoleName')
                }}</label>
                <input
                  #name
                  hlmInput
                  id="access-role-name"
                  formControlName="name"
                  maxlength="60"
                  required
                  autocomplete="off"
                  aria-describedby="role-new-name-hint"
                />
                <small id="role-new-name-hint">{{
                  t()('roleNewNameHint')
                }}</small>
              </div>
              <div class="field">
                <label hlmLabel for="access-role-copy">{{
                  t()('accessCopyFrom')
                }}</label>
                <hlm-native-select
                  selectId="access-role-copy"
                  class="block w-full"
                  formControlName="from"
                  (valueChange)="copy($event ?? '')"
                >
                  <option hlmNativeSelectOption value="">
                    {{ t()('accessCopyNone') }}
                  </option>
                  @for (role of roles(); track role.id) {
                    <option hlmNativeSelectOption [value]="role.id">
                      {{ role.name }}
                    </option>
                  }
                </hlm-native-select>
              </div>
            </div>
          </section>
          <nabs-permission-choices
            [areas]="areas() ?? []"
            [busy]="busy()"
            [(picked)]="picked"
          />
        </div>
        <div class="side-column">
          <section hlmCard aria-labelledby="role-new-summary">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="role-new-summary">
                {{ t()('roleNewPermissions') }}
              </h2>
            </div>
            <div hlmCardContent>
              <nabs-permission-summary
                [areas]="areas() ?? []"
                [picked]="picked()"
              />
            </div>
          </section>
        </div>
        <nabs-new-actions
          class="action-bar"
          [label]="t()('accessCreateRole')"
          [busy]="busy()"
          [message]="busy() ? t()('busy') : message()"
          [withNext]="true"
          [(andNext)]="andNext"
          [cancelRoute]="rolesRoute"
        />
      </form>
    }
  `,
  styleUrl: './record-new.css',
})
export class RoleNew {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  readonly t = inject(Preferences).t;
  protected readonly rolesRoute = rolesRoute;
  protected readonly crumbs: readonly Crumb[] = [
    administration,
    { label: 'adminRoles', route: rolesRoute },
  ];
  protected readonly context = accessContext();
  protected readonly areas = signal<AccessArea[] | null>(null);
  protected readonly roles = signal<AccessRole[]>([]);
  protected readonly picked = signal<Picked>(new Set());
  protected readonly loadError = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly andNext = signal(false);
  readonly busy = signal(false);
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('name');
  private lifetime = new AbortController();
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    from: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    effect((onCleanup) => {
      const { granted } = this.context();
      const controller = new AbortController();
      this.lifetime = controller;
      onCleanup(() => controller.abort());
      untracked(() => {
        this.clear();
        this.busy.set(false);
        this.areas.set(null);
        this.loadError.set(null);
        if (granted) void this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  private request(): AccessCall {
    return {
      headers: this.api.requestHeaders(),
      signal: this.lifetime.signal,
    };
  }

  private async load() {
    const request = this.request();
    const [areas, roles] = await Promise.all([
      readAccessPermissions(request),
      readAccessRoles(request),
    ]);
    if (request.signal.aborted) return;
    if (areas.kind !== 'ok') this.loadError.set(this.failure(areas));
    else if (roles.kind !== 'ok') this.loadError.set(this.failure(roles));
    else {
      this.roles.set(roles.value);
      this.areas.set(areas.value.areas);
    }
  }

  private failure(result: AccessFailure) {
    return result.kind === 'lockout'
      ? result.detail
      : this.t()(failureText[result.kind]);
  }

  private clear() {
    this.form.reset();
    this.picked.set(new Set());
    this.message.set('');
  }

  dirty() {
    return this.form.dirty || !!this.picked().size;
  }

  /** Starts with another role's saved permissions; the person changes them. */
  protected copy(id: string) {
    const role = this.roles().find((entry) => entry.id === id);
    this.picked.set(new Set(role?.permissions ?? []));
  }

  protected async save() {
    if (this.busy()) return;
    this.message.set('');
    const name = this.form.controls.name.value.trim();
    if (!name || name.length > 60) {
      // An empty name is marked and counted by the form already.
      if (name) this.message.set(this.t()('accessInvalid'));
      this.nameField()?.nativeElement.focus();
      return;
    }
    const request = this.request();
    this.busy.set(true);
    const result = await createAccessRole(
      { name, permissions: [...this.picked()] },
      request,
    );
    if (request.signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'ok') {
      this.message.set(
        result.kind === 'conflict'
          ? this.t()('accessRoleNameTaken')
          : this.failure(result),
      );
      return;
    }
    const role = result.value;
    this.roles.update((roles) => [...roles, role]);
    this.clear();
    toast.success(this.t()('accessRoleCreated').replace('{name}', role.name));
    if (this.andNext()) this.nameField()?.nativeElement.focus();
    else void this.router.navigate([rolesRoute]);
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.busy()) event.preventDefault();
  }
}

/** A new API access; its secret is shown once, right here. */
@Component({
  imports: [
    ActionIcon,
    ApiSecretView,
    Feedback,
    HlmButton,
    HlmCardImports,
    HlmInput,
    HlmLabel,
    NewRecordActions,
    PageHeading,
    ReactiveFormsModule,
    RequiredFields,
    RoleChoices,
    RouterLink,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('apiAccessAdd')"
      [description]="t()('apiAccessNewIntro')"
      [crumbs]="crumbs"
    />
    @if (!context().granted) {
      <nabs-feedback [message]="t()('accessNoGrant')" />
    } @else if (loadError(); as error) {
      <nabs-feedback tone="error" [message]="error" />
    } @else if (created(); as result) {
      <section hlmCard aria-labelledby="api-access-created">
        <div hlmCardHeader>
          <h2
            #createdHeading
            hlmCardTitle
            id="api-access-created"
            tabindex="-1"
          >
            {{
              t()('apiAccessSecretTitle').replace('{name}', result.access.name)
            }}
          </h2>
          <p hlmCardDescription>{{ t()('apiAccessSecretHelp') }}</p>
        </div>
        <div hlmCardContent class="stack">
          <nabs-api-secret [secret]="result" />
          <div class="flex flex-wrap items-center gap-2">
            <a hlmBtn [routerLink]="listRoute">
              <nabs-action-icon action="back" />
              {{ t()('apiAccessBack') }}
            </a>
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="created.set(null)"
            >
              <nabs-action-icon action="create" />
              {{ t()('apiAccessAnother') }}
            </button>
          </div>
        </div>
      </section>
    } @else {
      <form
        class="new-record"
        [formGroup]="form"
        novalidate
        [attr.aria-busy]="busy()"
        (ngSubmit)="save()"
      >
        <div class="main-column">
          <section hlmCard aria-labelledby="api-access-basics">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="api-access-basics">
                {{ t()('apiAccessBasics') }}
              </h2>
            </div>
            <div hlmCardContent class="stack">
              <div class="field">
                <label hlmLabel for="api-access-name">{{
                  t()('apiAccessName')
                }}</label>
                <input
                  hlmInput
                  id="api-access-name"
                  formControlName="name"
                  autocomplete="off"
                  maxlength="60"
                  required
                  aria-describedby="api-access-name-hint"
                  [attr.aria-invalid]="duplicate() || null"
                />
                <small id="api-access-name-hint">{{
                  t()('apiAccessNameHint')
                }}</small>
              </div>
            </div>
          </section>
        </div>
        <div class="side-column">
          <nabs-role-choices
            [roles]="roles()"
            [hint]="t()('apiAccessRolesHint')"
            [busy]="busy()"
            [(picked)]="picked"
          />
        </div>
        <nabs-new-actions
          class="action-bar"
          [label]="t()('apiAccessAdd')"
          [busy]="busy()"
          [message]="busy() ? t()('busy') : message()"
          [cancelRoute]="listRoute"
        />
      </form>
    }
  `,
  styleUrl: './record-new.css',
})
export class ApiAccessNew {
  private readonly api = inject(ArticleApi);
  readonly t = inject(Preferences).t;
  protected readonly listRoute = apiAccessRoute;
  protected readonly crumbs: readonly Crumb[] = [
    administration,
    { label: 'outsideAccess', route: apiAccessRoute },
  ];
  protected readonly context = accessContext();
  protected readonly roles = signal<AccessRole[]>([]);
  protected readonly picked = signal<Picked>(new Set());
  protected readonly loadError = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly duplicate = signal(false);
  readonly busy = signal(false);
  /** Kept only while this page shows it. */
  protected readonly created = signal<ApiSecret | null>(null);
  private readonly createdHeading =
    viewChild<ElementRef<HTMLElement>>('createdHeading');
  private lifetime = new AbortController();
  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(60)],
    }),
  });

  constructor() {
    effect((onCleanup) => {
      const { granted } = this.context();
      const controller = new AbortController();
      this.lifetime = controller;
      onCleanup(() => controller.abort());
      untracked(() => {
        this.clear();
        this.busy.set(false);
        this.created.set(null);
        this.loadError.set(null);
        if (granted) void this.load();
      });
    });
    effect(() => this.createdHeading()?.nativeElement.focus());
  }

  private request(): AccessCall {
    return {
      headers: this.api.requestHeaders(),
      signal: this.lifetime.signal,
    };
  }

  private async load() {
    const request = this.request();
    const roles = await readAccessRoles(request);
    if (request.signal.aborted) return;
    if (roles.kind === 'ok') this.roles.set(roles.value);
    else this.loadError.set(this.failure(roles));
  }

  private failure(result: AccessFailure) {
    return result.kind === 'lockout'
      ? result.detail
      : this.t()(failureText[result.kind]);
  }

  private clear() {
    this.form.reset();
    this.picked.set(new Set());
    this.message.set('');
    this.duplicate.set(false);
  }

  dirty() {
    return !this.created() && (this.form.dirty || !!this.picked().size);
  }

  protected async save() {
    if (this.busy()) return;
    this.message.set('');
    this.duplicate.set(false);
    const name = this.form.controls.name.value.trim();
    // An empty name is marked and counted by the form already.
    if (this.form.invalid || !name) return this.form.markAllAsTouched();
    const roles = this.roles()
      .map((role) => role.id)
      .filter((id) => this.picked().has(id));
    if (!roles.length) return this.message.set(this.t()('apiAccessNeedsRole'));
    const request = this.request();
    this.busy.set(true);
    const result = await createApiAccess({ name, roles }, request);
    if (request.signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'ok') {
      this.duplicate.set(result.kind === 'conflict');
      this.message.set(
        result.kind === 'conflict'
          ? this.t()('apiAccessDuplicate')
          : this.failure(result),
      );
      return;
    }
    this.clear();
    this.created.set(result.value);
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.busy()) event.preventDefault();
  }
}
