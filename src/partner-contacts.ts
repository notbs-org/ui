import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { mailAddress } from './mail-api';
import type { Message } from './messages';
import {
  partnerDetailsWrite,
  readPartner,
  setPartnerContacts,
  type PartnerContact,
  type PartnerRecord,
} from './partner-api';
import { Preferences } from './preferences';
import { RequiredFields } from './required-fields';
import { Feedback } from './ui';

/** Who to talk to at a customer or supplier; the first one is the main
 * contact. Calls and mails start with one click. */
@Component({
  selector: 'nabs-partner-contacts',
  imports: [
    ActionIcon,
    Feedback,
    HlmBadge,
    HlmButton,
    HlmCheckbox,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    ReactiveFormsModule,
    RequiredFields,
  ],
  template: `
    <section
      class="rounded-lg border bg-card p-4 text-card-foreground"
      aria-labelledby="partner-contacts-heading"
    >
      <div class="mb-2 flex items-center justify-between gap-2">
        <h2 id="partner-contacts-heading" class="m-0 text-base font-semibold">
          {{ t()('contacts') }}
        </h2>
        @if (canEdit()) {
          <button
            hlmBtn
            size="icon-sm"
            variant="outline"
            type="button"
            [title]="t()('contactAdd')"
            [attr.aria-label]="t()('contactAdd')"
            (click)="open(null)"
          >
            <nabs-action-icon action="create" />
          </button>
        }
      </div>
      <ul class="m-0 grid list-none p-0">
        @for (person of partner().contacts; track $index) {
          <li
            class="flex items-start justify-between gap-2 border-b py-2.5 last:border-b-0 last:pb-0"
          >
            <div class="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
              <p class="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                <bdi class="font-semibold">{{ person.name }}</bdi>
                @if ($first && $count > 1) {
                  <span hlmBadge variant="secondary">{{
                    t()('contactMain')
                  }}</span>
                }
              </p>
              @if (person.role) {
                <p class="m-0 text-sm text-muted-foreground">
                  {{ person.role }}
                </p>
              }
              @if (person.phone; as phone) {
                <a
                  class="inline-flex items-center gap-1.5 justify-self-start text-sm"
                  [href]="'tel:' + phone.replaceAll(notDialled, '')"
                  ><nabs-action-icon action="phone" />{{ phone }}</a
                >
              }
              @if (person.email && person.email !== person.name) {
                <a
                  class="inline-flex items-center gap-1.5 justify-self-start text-sm"
                  [href]="'mailto:' + person.email"
                  ><nabs-action-icon action="mail" />{{ person.email }}</a
                >
              }
            </div>
            @if (canEdit()) {
              <button
                hlmBtn
                size="icon-sm"
                variant="ghost"
                type="button"
                [title]="t()('contactEdit').replace('{name}', person.name)"
                [attr.aria-label]="
                  t()('contactEdit').replace('{name}', person.name)
                "
                (click)="open($index)"
              >
                <nabs-action-icon action="edit" />
              </button>
            }
          </li>
        } @empty {
          <li class="text-sm text-muted-foreground">
            {{ t()('contactNone') }}
          </li>
        }
      </ul>
    </section>
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>
            {{ current()?.name ?? t()('contactNew') }}
          </h2>
          <p hlmDialogDescription>{{ partner().name }}</p>
        </hlm-dialog-header>
        <form
          id="partner-contact-form"
          class="grid gap-3"
          [formGroup]="form"
          (submit)="$event.preventDefault(); submit()"
        >
          <div class="grid gap-1.5">
            <label hlmLabel for="partner-contact-name">{{
              t()('contactName')
            }}</label>
            <input
              hlmInput
              id="partner-contact-name"
              formControlName="name"
              autocomplete="off"
              maxlength="120"
              required
            />
          </div>
          <div class="grid gap-1.5">
            <label hlmLabel for="partner-contact-role">{{
              t()('contactRole')
            }}</label>
            <input
              hlmInput
              id="partner-contact-role"
              formControlName="role"
              autocomplete="off"
              maxlength="120"
              aria-describedby="partner-contact-role-hint"
            />
            <small
              id="partner-contact-role-hint"
              class="text-sm text-muted-foreground"
              >{{ t()('contactRoleHint') }}</small
            >
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="grid content-start gap-1.5">
              <label hlmLabel for="partner-contact-phone">{{
                t()('contactPhone')
              }}</label>
              <input
                hlmInput
                id="partner-contact-phone"
                type="tel"
                formControlName="phone"
                autocomplete="off"
                maxlength="40"
              />
            </div>
            <div class="grid content-start gap-1.5">
              <label hlmLabel for="partner-contact-email">{{
                t()('contactMail')
              }}</label>
              <input
                hlmInput
                id="partner-contact-email"
                type="email"
                formControlName="email"
                autocomplete="off"
                maxlength="120"
              />
            </div>
          </div>
          @if (at() !== 0 && partner().contacts.length) {
            <div class="grid gap-1">
              <label hlmLabel class="font-normal">
                <hlm-checkbox formControlName="main" />
                {{ t()('contactMakeMain') }}
              </label>
              <small class="text-sm text-muted-foreground">{{
                t()('contactMainHint')
              }}</small>
            </div>
          }
          <nabs-feedback
            tone="error"
            [message]="notice() ? t()(notice()!) : ''"
          />
        </form>
        <hlm-dialog-footer>
          @if (current()) {
            <button
              hlmBtn
              type="button"
              variant="destructive"
              class="sm:me-auto"
              [disabled]="busy()"
              (click)="remove()"
            >
              <nabs-action-icon action="delete" />
              {{ t()('contactRemove') }}
            </button>
          }
          <button
            hlmBtn
            type="button"
            variant="outline"
            [disabled]="busy()"
            (click)="ctx.close()"
          >
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
          <button
            hlmBtn
            type="submit"
            form="partner-contact-form"
            [disabled]="busy()"
          >
            <nabs-action-icon action="save" />
            {{ t()('save') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class PartnerContacts {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly dialog = viewChild.required(HlmDialog);
  readonly partner = input.required<PartnerRecord>();
  /** The partner as it is after the change, or after somebody else's. */
  readonly saved = output<PartnerRecord>();
  protected readonly notDialled = /[^\d+]/g;
  protected readonly canEdit = computed(
    () =>
      !this.partner().mergedInto &&
      (this.api.grant()?.permissions.includes(partnerDetailsWrite) ?? false),
  );
  /** The place of the person in the list; null for a new one. */
  protected readonly at = signal<number | null>(null);
  protected readonly current = computed((): PartnerContact | null => {
    const at = this.at();
    return at === null ? null : (this.partner().contacts[at] ?? null);
  });
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    role: new FormControl('', { nonNullable: true }),
    phone: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true }),
    main: new FormControl(false, { nonNullable: true }),
  });

  protected open(at: number | null) {
    this.at.set(at);
    const person = this.current();
    this.form.reset({
      name: person?.name ?? '',
      role: person?.role ?? '',
      phone: person?.phone ?? '',
      email: person?.email ?? '',
      main: false,
    });
    this.notice.set(null);
    this.dialog().open();
  }

  protected submit() {
    const { main, ...typed } = this.form.getRawValue();
    const person: PartnerContact = {
      name: typed.name.trim(),
      role: typed.role.trim() || null,
      phone: typed.phone.trim() || null,
      email: typed.email.trim() || null,
    };
    // An empty name is marked and counted by the form.
    if (this.busy() || !person.name) return;
    if (person.email && mailAddress(person.email) !== person.email)
      return this.notice.set('contactMailWrong');
    const people = [...this.partner().contacts];
    const at = this.at() ?? people.length;
    people.splice(at, 1);
    people.splice(main ? 0 : at, 0, person);
    void this.save(people);
  }

  protected remove() {
    const at = this.at();
    if (this.busy() || at === null) return;
    void this.save(this.partner().contacts.filter((_, index) => index !== at));
  }

  private async save(people: PartnerContact[]) {
    const partner = this.partner();
    this.notice.set(null);
    this.busy.set(true);
    const headers = this.api.requestHeaders();
    const signal = AbortSignal.timeout(15_000);
    const result = await setPartnerContacts(partner, people, headers, signal);
    const read =
      result.kind === 'acknowledged' || result.kind === 'conflict'
        ? await readPartner(headers, signal, partner.id)
        : null;
    this.busy.set(false);
    if (result.kind === 'acknowledged') this.dialog().close();
    else
      this.notice.set(
        result.kind === 'conflict'
          ? 'partnerEditStale'
          : result.kind === 'denied'
            ? 'partnerWriteDenied'
            : result.kind === 'invalid'
              ? 'contactInvalid'
              : 'partnerEditUnverified',
      );
    if (read?.kind === 'ready') this.saved.emit(read.partner);
  }
}
