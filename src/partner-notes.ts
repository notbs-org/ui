import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { DateField } from './date-field';
import type { Message } from './messages';
import { partnerDetailsWrite } from './partner-api';
import {
  addNote,
  changeNote,
  finishNote,
  removeNote,
  type PartnerNote,
} from './partner-notes-api';
import { Preferences } from './preferences';
import { RequiredFields } from './required-fields';
import { Feedback } from './ui';
import { Values } from './values';

const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** A day some weeks or months from today; the end of a shorter month stays
 * in that month. */
export function dayFromToday(weeks: number, months = 0, today = new Date()) {
  const month = today.getMonth() + months;
  const last = new Date(today.getFullYear(), month + 1, 0).getDate();
  return isoDay(
    new Date(
      today.getFullYear(),
      month,
      Math.min(today.getDate(), last) + weeks * 7,
    ),
  );
}

/** Writes a note on a customer or supplier, or changes one's own. Only the
 * words are required. */
@Component({
  selector: 'nabs-partner-note-form',
  imports: [
    ActionIcon,
    DateField,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmLabel,
    HlmTextarea,
    ReactiveFormsModule,
    RequiredFields,
  ],
  template: `
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()(note() ? 'noteEdit' : 'noteNew') }}</h2>
          <p hlmDialogDescription>{{ name() }}</p>
        </hlm-dialog-header>
        <form
          id="partner-note-form"
          class="grid gap-4"
          (submit)="$event.preventDefault(); submit()"
        >
          <div class="grid gap-1.5">
            <label hlmLabel for="partner-note-text">{{
              t()('noteText')
            }}</label>
            <textarea
              hlmTextarea
              id="partner-note-text"
              class="min-h-28"
              maxlength="1000"
              required
              [formControl]="text"
            ></textarea>
          </div>
          <div class="grid gap-1.5">
            <label hlmLabel for="partner-note-remind">{{
              t()('noteRemind')
            }}</label>
            <div class="flex flex-wrap items-center gap-2">
              <nabs-date-field
                class="w-full"
                inputId="partner-note-remind"
                describedby="partner-note-remind-hint"
                [formControl]="remind"
              />
              @for (pick of picks; track pick.label) {
                <button
                  hlmBtn
                  type="button"
                  variant="outline"
                  size="sm"
                  [attr.aria-label]="t()('noteIn') + ' ' + t()(pick.label)"
                  (click)="
                    remind.setValue(dayFromToday(pick.weeks, pick.months))
                  "
                >
                  + {{ t()(pick.label) }}
                </button>
              }
            </div>
            <small
              id="partner-note-remind-hint"
              class="text-sm text-muted-foreground"
              >{{ t()('noteRemindHint') }}</small
            >
          </div>
          <nabs-feedback
            tone="error"
            [message]="notice() ? t()(notice()!) : ''"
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
          <button
            hlmBtn
            type="submit"
            form="partner-note-form"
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
export class PartnerNoteForm {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly dialog = viewChild.required(HlmDialog);
  readonly partner = input.required<string>();
  readonly name = input.required<string>();
  readonly saved = output<void>();
  protected readonly note = signal<PartnerNote | null>(null);
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly text = new FormControl('', { nonNullable: true });
  protected readonly remind = new FormControl('', { nonNullable: true });
  protected readonly dayFromToday = dayFromToday;
  protected readonly picks: readonly {
    label: Message;
    weeks: number;
    months: number;
  }[] = [
    { label: 'noteWeek', weeks: 1, months: 0 },
    { label: 'noteWeeks', weeks: 2, months: 0 },
    { label: 'noteMonth', weeks: 0, months: 1 },
  ];
  private newId = crypto.randomUUID();

  open(note: PartnerNote | null = null) {
    this.note.set(note);
    this.notice.set(null);
    this.newId = crypto.randomUUID();
    this.text.setValue(note?.text ?? '');
    this.remind.setValue(note?.remindOn ?? '');
    this.dialog().open();
  }

  protected async submit() {
    if (this.busy() || this.remind.invalid) return;
    const text = this.text.value.trim();
    const remindOn = this.remind.value || null;
    const note = this.note();
    if (!text) return this.notice.set('noteTextMissing');
    // A reminder that is due may stay while the words change.
    if (
      remindOn &&
      remindOn !== note?.remindOn &&
      remindOn < isoDay(new Date())
    )
      return this.notice.set('noteDayWrong');
    this.notice.set(null);
    this.busy.set(true);
    const call = {
      headers: this.api.requestHeaders(),
      signal: AbortSignal.timeout(15_000),
    };
    const result = note
      ? await changeNote(note.id, text, remindOn, call)
      : await addNote(this.partner(), this.newId, text, remindOn, call);
    this.busy.set(false);
    if (result.kind !== 'ok')
      return this.notice.set(
        result.kind === 'denied'
          ? 'noteDenied'
          : result.kind === 'missing'
            ? 'noteGone'
            : 'noteFailed',
      );
    this.dialog().close();
    this.saved.emit();
  }
}

/** What was noted on a customer or supplier, the newest first. Everybody
 * reads it; the words belong to who wrote them. */
@Component({
  selector: 'nabs-partner-notes',
  imports: [ActionIcon, Feedback, HlmButton],
  template: `
    <nabs-feedback tone="error" [message]="notice() ? t()(notice()!) : ''" />
    @let list = notes();
    @if (list === null) {
      <p class="m-0 text-sm text-muted-foreground">
        {{ t()('notesUnavailable') }}
      </p>
    } @else {
      <ul class="m-0 grid list-none p-0">
        @for (note of list; track note.id) {
          <li class="grid gap-1.5 border-b py-3 first:pt-0 last:border-b-0">
            <p
              class="m-0 text-sm text-muted-foreground"
              [textContent]="
                format().instant(note.at) +
                (note.person.name ? ' · ' + note.person.name : '')
              "
            ></p>
            <p
              class="m-0 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]"
              [textContent]="note.text"
            ></p>
            <div class="flex flex-wrap items-center gap-2 empty:hidden">
              @if (note.remindOn; as day) {
                <span
                  class="me-1 inline-flex items-center gap-1.5 text-sm font-medium"
                  [class.text-warning]="day <= today"
                >
                  <nabs-action-icon action="late" />
                  {{
                    t()('noteReminder').replace('{date}', format().date(day))
                  }}
                </span>
                <button
                  hlmBtn
                  size="sm"
                  variant="outline"
                  type="button"
                  [disabled]="busy()"
                  [attr.aria-label]="
                    t()('noteDoneThis').replace('{text}', short(note))
                  "
                  (click)="finish(note)"
                >
                  <nabs-action-icon action="choose" />
                  {{ t()('noteDone') }}
                </button>
              }
              @if (note.person.id === me()) {
                <button
                  hlmBtn
                  size="sm"
                  variant="ghost"
                  type="button"
                  [attr.aria-label]="
                    t()('noteEditThis').replace('{text}', short(note))
                  "
                  (click)="edit.emit(note)"
                >
                  <nabs-action-icon action="edit" />
                  {{ t()('noteChange') }}
                </button>
              }
              @if (note.person.id === me() || canRemove()) {
                <button
                  hlmBtn
                  size="sm"
                  variant="ghost"
                  type="button"
                  [disabled]="busy()"
                  [attr.aria-label]="t()('noteDelete') + ': ' + short(note)"
                  (click)="remove.emit(note)"
                >
                  <nabs-action-icon action="delete" />
                  {{ t()('noteDelete') }}
                </button>
              }
            </div>
          </li>
        } @empty {
          <li class="text-sm text-muted-foreground">{{ t()('noteNone') }}</li>
        }
      </ul>
    }
  `,
})
export class PartnerNotes {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  /** Null when they cannot be read. */
  readonly notes = input.required<readonly PartnerNote[] | null>();
  readonly edit = output<PartnerNote>();
  /** Asks first: a removed note is gone for good. */
  readonly remove = output<PartnerNote>();
  readonly changed = output<void>();
  protected readonly today = isoDay(new Date());
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly me = computed(() => this.api.actorId());
  protected readonly canRemove = computed(
    () => this.api.grant()?.permissions.includes(partnerDetailsWrite) ?? false,
  );

  protected short(note: PartnerNote) {
    return note.text.length > 60 ? `${note.text.slice(0, 60)}…` : note.text;
  }

  protected async finish(note: PartnerNote) {
    this.busy.set(true);
    this.notice.set(null);
    const done = await finishNote(note.id, this.call());
    this.busy.set(false);
    if (done.kind === 'ok') this.changed.emit();
    else this.notice.set('noteFailed');
  }

  /** The person confirmed it. */
  async delete(note: PartnerNote) {
    this.busy.set(true);
    this.notice.set(null);
    const gone = await removeNote(note.id, this.call());
    this.busy.set(false);
    if (gone) this.changed.emit();
    else this.notice.set('noteFailed');
  }

  private call() {
    return {
      headers: this.api.requestHeaders(),
      signal: AbortSignal.timeout(15_000),
    };
  }
}
