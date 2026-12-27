import {
  Component,
  computed,
  DestroyRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { blank, RequiredFields } from './required-fields';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  mailboxPurposes,
  mailPurposes,
  saveMailbox,
  type MailboxEntry,
  type MailCheck,
  type MailboxPurpose,
  type MailSecurity,
} from './mail-work-api';
import { mailErrorText } from './mail-errors';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RouterLink } from '@angular/router';
import { assistantMailRoute } from './assistant-package-api';
import { Feedback } from './ui';

const endpoint = (port: number, tls: MailSecurity) =>
  new FormGroup({
    host: new FormControl('', { nonNullable: true }),
    port: new FormControl(port, { nonNullable: true }),
    tls: new FormControl<MailSecurity>(tls, { nonNullable: true }),
    user: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
  });

// Add or edit one mailbox (core#820): IMAP and SMTP, the inbox and trash
// folders and the purposes. Passwords are write-only: empty keeps the
// stored one. Documents logs in to both servers before it saves.
@Component({
  selector: 'nabs-mailbox-dialog',
  imports: [
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmCheckbox,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    ReactiveFormsModule,
    RouterLink,
  ],
  template: `
    <hlm-dialog #dialog (closed)="notice.set(null)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>
            {{
              editing()
                ? t()('mbDialogEdit').replace(
                    '{name}',
                    editing()?.name ?? editing()?.id ?? ''
                  )
                : t()('mbDialogAdd')
            }}
          </h2>
          <p hlmDialogDescription>{{ t()('mbDialogHelp') }}</p>
        </hlm-dialog-header>
        <form
          id="mailbox-form"
          class="grid gap-4"
          [formGroup]="form"
          (submit)="$event.preventDefault(); save()"
        >
          <div class="grid gap-1.5 sm:max-w-sm">
            <label hlmLabel for="mailbox-name">{{ t()('mbName') }}</label>
            <input
              hlmInput
              id="mailbox-name"
              maxlength="80"
              formControlName="name"
            />
          </div>
          <fieldset class="m-0 grid gap-2 border-0 p-0">
            <legend class="mb-1 text-sm font-medium">
              {{ t()('mbPurposes') }}
            </legend>
            <div class="grid gap-2 sm:grid-cols-3">
              @for (purpose of purposes; track purpose) {
                <label hlmLabel class="font-normal">
                  <hlm-checkbox
                    [checked]="chosen().includes(purpose)"
                    [disabled]="busy()"
                    (checkedChange)="toggle(purpose, $event)"
                  />
                  {{ t()(purposeLabel(purpose)) }}
                </label>
              }
            </div>
            <p class="m-0 text-xs text-muted-foreground">
              {{ t()(sendsOnly() ? 'mbSystemHelp' : 'mbPurposesHelp') }}
            </p>
            @if (chosen().includes('assistant')) {
              <p class="m-0 text-xs text-muted-foreground">
                {{ t()('mbAssistantHelp') }}
                <a
                  class="text-primary underline"
                  [routerLink]="assistantMail"
                  queryParamsHandling="preserve"
                  (click)="ctx.close()"
                  >{{ t()('assistantSenders') }}</a
                >
              </p>
            }
          </fieldset>
          <div class="grid gap-4" [class.sm:grid-cols-2]="!sendsOnly()">
            @for (side of sides(); track side.key) {
              <fieldset
                class="m-0 grid content-start gap-2 rounded-md border border-solid border-border p-3"
                [formGroupName]="side.key"
              >
                <legend class="px-1 text-sm font-semibold">
                  {{ t()(side.label) }}
                </legend>
                <div class="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
                  <div class="grid gap-1.5">
                    <label hlmLabel [for]="side.key + '-host'">{{
                      t()('mbHost')
                    }}</label>
                    <input
                      hlmInput
                      [id]="side.key + '-host'"
                      required
                      autocomplete="off"
                      formControlName="host"
                    />
                  </div>
                  <div class="grid gap-1.5">
                    <label hlmLabel [for]="side.key + '-port'">{{
                      t()('mbPort')
                    }}</label>
                    <input
                      hlmInput
                      [id]="side.key + '-port'"
                      type="number"
                      min="1"
                      max="65535"
                      required
                      formControlName="port"
                    />
                  </div>
                </div>
                <div class="grid gap-1.5">
                  <label hlmLabel [for]="side.key + '-tls'">{{
                    t()('mbSecurity')
                  }}</label>
                  <hlm-native-select
                    [selectId]="side.key + '-tls'"
                    formControlName="tls"
                  >
                    @for (tls of securities; track tls) {
                      <option hlmNativeSelectOption [value]="tls">
                        {{ t()(securityLabel(tls)) }}
                      </option>
                    }
                  </hlm-native-select>
                </div>
                <div class="grid gap-1.5">
                  <label hlmLabel [for]="side.key + '-user'">{{
                    t()('mbUser')
                  }}</label>
                  <input
                    hlmInput
                    [id]="side.key + '-user'"
                    required
                    autocomplete="off"
                    formControlName="user"
                  />
                </div>
                <div class="grid gap-1.5">
                  <label hlmLabel [for]="side.key + '-password'">{{
                    t()('mbPassword')
                  }}</label>
                  <input
                    hlmInput
                    [id]="side.key + '-password'"
                    [required]="!stored()[side.key]"
                    type="password"
                    autocomplete="new-password"
                    formControlName="password"
                    [aria-describedby]="
                      stored()[side.key] ? side.key + '-password-help' : null
                    "
                  />
                  @if (stored()[side.key]) {
                    <span
                      class="text-xs text-muted-foreground"
                      [id]="side.key + '-password-help'"
                      >{{ t()('mbPasswordKeep') }}</span
                    >
                  }
                </div>
                @if (side.key === 'imap') {
                  <div class="grid grid-cols-2 gap-2">
                    <div class="grid gap-1.5">
                      <label hlmLabel for="imap-folder">{{
                        t()('mbFolder')
                      }}</label>
                      <input hlmInput id="imap-folder" [formControl]="folder" />
                    </div>
                    <div class="grid gap-1.5">
                      <label hlmLabel for="imap-trash">{{
                        t()('mbTrashFolder')
                      }}</label>
                      <input
                        hlmInput
                        id="imap-trash"
                        aria-describedby="imap-trash-help"
                        [formControl]="trash"
                      />
                    </div>
                  </div>
                  <span
                    id="imap-trash-help"
                    class="text-xs text-muted-foreground"
                    >{{ t()('mbTrashFolderHelp') }}</span
                  >
                } @else {
                  <div class="grid gap-1.5">
                    <label hlmLabel for="smtp-from">{{ t()('mbFrom') }}</label>
                    <input
                      hlmInput
                      id="smtp-from"
                      required
                      type="email"
                      autocomplete="off"
                      [formControl]="from"
                    />
                  </div>
                }
              </fieldset>
            }
          </div>
          <nabs-feedback
            [tone]="notice()?.tone === 'error' ? 'error' : 'neutral'"
            [message]="noticeText()"
          />
        </form>
        <hlm-dialog-footer>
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
          <button hlmBtn type="submit" form="mailbox-form" [disabled]="busy()">
            <nabs-action-icon action="save" />
            {{ t()('mbSave') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class MailboxDialog {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly dialog = viewChild<HlmDialog>('dialog');
  readonly saved = output<MailboxEntry>();
  protected readonly purposes = mailboxPurposes;
  protected readonly assistantMail = assistantMailRoute;
  protected readonly securities: MailSecurity[] = ['tls', 'starttls', 'none'];
  private readonly inbox = { key: 'imap', label: 'mbInbox' } as const;
  private readonly outbox = { key: 'smtp', label: 'mbOutbox' } as const;
  protected readonly sides = computed(() =>
    this.sendsOnly() ? [this.outbox] : [this.inbox, this.outbox],
  );
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    imap: endpoint(993, 'tls'),
    smtp: endpoint(587, 'starttls'),
  });
  protected readonly folder = new FormControl('INBOX', { nonNullable: true });
  protected readonly trash = new FormControl('Trash', { nonNullable: true });
  protected readonly from = new FormControl('', { nonNullable: true });
  protected readonly chosen = signal<MailboxPurpose[]>([]);
  protected readonly sendsOnly = computed(() =>
    this.chosen().includes('system'),
  );
  protected readonly editing = signal<MailboxEntry | null>(null);
  protected readonly stored = signal({ imap: false, smtp: false });
  protected readonly busy = signal(false);
  protected readonly notice = signal<{
    key: Message;
    tone: 'neutral' | 'error';
    values?: Record<string, string>;
  } | null>(null);
  private lifetime = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected purposeLabel(purpose: MailboxPurpose) {
    return `mwPurpose_${purpose}` as Message;
  }
  protected securityLabel(tls: MailSecurity) {
    return `mailSecurity_${tls}` as Message;
  }

  protected noticeText() {
    const notice = this.notice();
    if (!notice) return '';
    let text = this.t()(notice.key);
    for (const [key, value] of Object.entries(notice.values ?? {}))
      text = text.replace(`{${key}}`, value);
    return text;
  }

  /** `entry` edits a mailbox; without it a new one is added. A first
   * mailbox starts with every purpose. */
  open(entry: MailboxEntry | null, first = false) {
    this.editing.set(entry);
    this.notice.set(null);
    this.form.reset();
    this.form.setValue({
      name: entry?.name ?? '',
      imap: {
        host: entry?.imap?.host ?? '',
        port: entry?.imap?.port ?? 993,
        tls: entry?.imap?.tls ?? 'tls',
        user: entry?.imap?.user ?? '',
        password: '',
      },
      smtp: {
        host: entry?.smtp.host ?? '',
        port: entry?.smtp.port ?? 587,
        tls: entry?.smtp.tls ?? 'starttls',
        user: entry?.smtp.user ?? '',
        password: '',
      },
    });
    this.folder.setValue(entry?.imap?.folder ?? 'INBOX');
    this.trash.setValue(entry?.imap?.trashFolder ?? 'Trash');
    this.from.setValue(entry?.smtp.from ?? '');
    this.chosen.set(
      entry ? [...entry.purposes] : first ? [...mailPurposes] : [],
    );
    this.stored.set({
      imap: entry?.imap?.passwordSet ?? false,
      smtp: entry?.smtp.passwordSet ?? false,
    });
    this.dialog()?.open();
  }

  // The assistant's mailbox and the system account take no other purpose.
  protected toggle(purpose: MailboxPurpose, on: boolean) {
    this.chosen.update((list) =>
      !on
        ? list.filter((p) => p !== purpose)
        : purpose === 'assistant' || purpose === 'system'
          ? [purpose]
          : mailPurposes.filter((p) => p === purpose || list.includes(p)),
    );
  }

  protected async save() {
    if (this.busy()) return;
    const value = this.form.getRawValue();
    const purposes = this.chosen();
    const from = this.from.value.trim();
    const stored = this.stored();
    this.notice.set(null);
    // Empty required fields are marked and counted by the form.
    const sides = this.sides();
    if (
      blank(from) ||
      sides.some(
        ({ key }) =>
          blank(value[key].host) ||
          blank(value[key].port) ||
          blank(value[key].user) ||
          (!value[key].password && !stored[key]),
      )
    )
      return;
    const validPort = (port: number) =>
      Number.isInteger(+port) && +port >= 1 && +port <= 65535;
    const wrong: Message | null = !purposes.length
      ? 'mbPurposeMissing'
      : !sides.every(({ key }) => validPort(value[key].port))
        ? 'mbErrorPort'
        : !/^[^@\s]+@[^@\s]+$/.test(from)
          ? 'mbErrorSender'
          : null;
    if (wrong) {
      this.notice.set({ key: wrong, tone: 'error' });
      return;
    }
    const password = (text: string) => (text ? { password: text } : {});
    const entry = this.editing();
    this.lifetime.abort();
    this.lifetime = new AbortController();
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.notice.set({ key: 'busy', tone: 'neutral' });
    const result = await saveMailbox(
      entry?.id ?? null,
      {
        ...(value.name.trim() ? { name: value.name.trim() } : {}),
        purposes,
        ...(entry ? { enabled: entry.enabled } : {}),
        ...(!this.sendsOnly() && {
          imap: {
            host: value.imap.host.trim(),
            port: +value.imap.port,
            tls: value.imap.tls,
            user: value.imap.user.trim(),
            ...password(value.imap.password),
            folder: this.folder.value.trim() || 'INBOX',
            trash_folder: this.trash.value.trim() || 'Trash',
          },
        }),
        smtp: {
          host: value.smtp.host.trim(),
          port: +value.smtp.port,
          tls: value.smtp.tls,
          user: value.smtp.user.trim(),
          ...password(value.smtp.password),
          from,
        },
      },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.saved.emit(result.value);
      this.dialog()?.close();
      return;
    }
    if (result.kind === 'refused') {
      const side = (label: Message, check: MailCheck | null) =>
        check && !check.ok
          ? this.t()('mbRefusedSide')
              .replace('{side}', this.t()(label))
              .replace('{error}', mailErrorText(check.error ?? '', this.t()))
          : null;
      const detail = [
        side('mbInbox', result.imap),
        side('mbOutbox', result.smtp),
      ].filter(Boolean);
      this.notice.set({
        key: 'mbRefused',
        tone: 'error',
        values: {
          detail: detail.length
            ? detail.join(' ')
            : mailErrorText(result.detail ?? '', this.t()),
        },
      });
      return;
    }
    this.notice.set(
      result.kind === 'conflict'
        ? {
            key: 'mbConflict',
            tone: 'error',
            values: { detail: mailErrorText(result.detail ?? '', this.t()) },
          }
        : {
            key: result.kind === 'denied' ? 'mwDenied' : 'mbUnavailable',
            tone: 'error',
          },
    );
  }
}
