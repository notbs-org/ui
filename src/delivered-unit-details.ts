import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { isoDay } from './date-field';
import {
  detailText,
  recordServiceEntry,
  type UnitDetail,
  type UnitPart,
} from './delivered-unit-api';
import { replacement } from './delivered-unit-service';
import type { Message } from './messages';
import { isSerialNumber } from './order-shipping-api';
import { Preferences } from './preferences';
import { Feedback } from './ui';

const most = 20;

/** What is described: the unit itself, or one of its parts. */
export interface Described {
  title: string;
  details: readonly UnitDetail[];
  part?: { key: string; part: UnitPart };
}

/** The serial number of a part and what else is worth knowing about it or the
 * unit, such as its firmware. Written down at any time, without any work. */
@Component({
  selector: 'nabs-delivered-unit-details',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    ReactiveFormsModule,
  ],
  template: `
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()('unitDetails') }}</h2>
          <p hlmDialogDescription>{{ about()?.title }}</p>
        </hlm-dialog-header>
        <form
          id="unit-details-form"
          class="grid gap-3"
          (submit)="$event.preventDefault(); save()"
        >
          @if (numberable()) {
            <div class="grid gap-1.5">
              <label hlmLabel for="unit-details-serial">{{
                t()('unitServiceSerial')
              }}</label>
              <input
                hlmInput
                id="unit-details-serial"
                autocomplete="off"
                maxlength="64"
                [formControl]="serial"
              />
            </div>
          }
          <fieldset class="m-0 grid min-w-0 gap-2 border-0 p-0">
            <legend class="mb-1.5 p-0 text-sm font-medium">
              {{ t()('unitDetailsMore') }}
            </legend>
            @for (row of rows.controls; track row) {
              <div class="flex items-center gap-2">
                <input
                  hlmInput
                  class="min-w-0 flex-1"
                  autocomplete="off"
                  maxlength="60"
                  [id]="'unit-detail-' + $index"
                  [attr.aria-label]="t()('unitDetailName')"
                  [placeholder]="t()('unitDetailNameHint')"
                  [formControl]="row.controls.name"
                />
                <input
                  hlmInput
                  class="min-w-0 flex-1"
                  autocomplete="off"
                  maxlength="200"
                  [attr.aria-label]="t()('unitDetailValue')"
                  [placeholder]="t()('unitDetailValueHint')"
                  [formControl]="row.controls.value"
                />
                <button
                  hlmBtn
                  type="button"
                  variant="ghost"
                  size="icon"
                  [attr.aria-label]="t()('unitDetailRemove')"
                  [title]="t()('unitDetailRemove')"
                  (click)="rows.removeAt($index)"
                >
                  <nabs-action-icon action="delete" />
                </button>
              </div>
            }
            <button
              hlmBtn
              type="button"
              variant="outline"
              size="sm"
              class="justify-self-start"
              [disabled]="rows.length >= most"
              (click)="add()"
            >
              <nabs-action-icon action="create" />
              {{ t()('unitDetailAdd') }}
            </button>
          </fieldset>
        </form>
        @if (problem(); as text) {
          <nabs-feedback tone="error" [message]="t()(text)" />
        }
        <hlm-dialog-footer>
          @if (building() && about()?.part) {
            <button
              hlmBtn
              type="button"
              variant="outline"
              class="sm:me-auto"
              [disabled]="busy()"
              (click)="takeOut()"
            >
              <nabs-action-icon action="remove" />
              {{ t()('unitTakeOut') }}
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
            form="unit-details-form"
            [disabled]="busy()"
          >
            <nabs-action-icon action="save" />
            {{ t()('unitDetailsSave') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class DeliveredUnitDetails {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  readonly unitId = input.required<string>();
  readonly revision = input.required<number>();
  readonly parts = input.required<readonly UnitPart[]>();
  /** Not delivered yet: a part can be taken out again without any work. */
  readonly building = input(false);
  /** It was written down, or the unit changed meanwhile: read it again. */
  readonly changed = output<'described' | 'stale'>();
  private readonly dialog = viewChild.required(HlmDialog);
  protected readonly most = most;
  protected readonly about = signal<Described | null>(null);
  /** One piece can have its own number; what is a delivered unit has one. */
  protected readonly numberable = computed(() => {
    const part = this.about()?.part?.part;
    return !!part && !part.unitId && part.quantity.unit === 'EA';
  });
  protected readonly serial = new FormControl('', { nonNullable: true });
  protected readonly rows = new FormArray<
    FormGroup<{ name: FormControl<string>; value: FormControl<string> }>
  >([]);
  protected readonly busy = signal(false);
  protected readonly problem = signal<Message | null>(null);
  private commandId = crypto.randomUUID();

  open(about: Described) {
    this.about.set(about);
    this.problem.set(null);
    this.commandId = crypto.randomUUID();
    this.serial.setValue(about.part?.part.serial ?? '');
    this.rows.clear();
    for (const detail of about.details) this.row(detail);
    if (!about.details.length) this.row({ name: '', value: '' });
    this.dialog().open();
  }

  private row({ name, value }: UnitDetail) {
    this.rows.push(
      new FormGroup({
        name: new FormControl(name, { nonNullable: true }),
        value: new FormControl(value, { nonNullable: true }),
      }),
    );
  }

  protected add() {
    const at = this.rows.length;
    this.row({ name: '', value: '' });
    setTimeout(() => document.getElementById(`unit-detail-${at}`)?.focus());
  }

  protected async save() {
    const about = this.about();
    if (!about || this.busy()) return;
    this.problem.set(null);
    const typed = this.rows.controls.map(({ controls }) => ({
      name: controls.name.value.trim(),
      value: controls.value.value.trim(),
    }));
    // A value alone says nothing to the next person.
    if (typed.some(({ name, value }) => !name && value))
      return this.problem.set('unitDetailNeedName');
    const details = typed.filter(({ name }) => name);
    const names = details.map(({ name }) => name.toLowerCase());
    if (new Set(names).size !== names.length)
      return this.problem.set('unitDetailTwice');
    const { part } = about;
    const serial = this.numberable()
      ? this.serial.value.trim()
      : (part?.part.serial ?? '');
    if (serial && !isSerialNumber(serial))
      return this.problem.set('unitDetailSerialInvalid');
    if (!serial && part?.part.components.length)
      return this.problem.set('unitDetailSerialNeeded');
    if (
      JSON.stringify(details) === JSON.stringify(about.details) &&
      serial === (part?.part.serial ?? '')
    )
      return this.dialog().close();
    const written = {
      ...(part && serial !== part.part.serial
        ? { serial: serial || null }
        : {}),
      details,
    };
    // Only one piece of several gets the number.
    const quantity = serial ? '1' : (part?.part.quantity.value ?? '1');
    const change =
      part &&
      replacement(this.parts(), part.key, quantity, {
        ...part.part,
        ...written,
        quantity: { ...part.part.quantity, value: quantity },
      });
    const words = [
      written.serial && this.t()('unitSerial').replace('{serial}', serial),
      ...details.map(detailText),
    ]
      .filter(Boolean)
      .join(', ');
    return this.record({
      kind: 'details',
      reason: [part && about.title, words || this.t()('unitDetailsRemoved')]
        .filter(Boolean)
        .join(': ')
        .slice(0, 500),
      performedOn: isoDay(new Date()),
      removed: change?.removed ?? [],
      installed: change?.installed ?? [],
      ...(part ? {} : { details }),
    });
  }

  /** It was entered by mistake or did not stay in. */
  protected async takeOut() {
    const part = this.about()?.part;
    if (!part || this.busy()) return;
    this.problem.set(null);
    // Taking a part out of a numbered one puts that one back without it.
    const [outer, inner] = part.key.split('.');
    const holder = this.parts()[Number(outer)];
    if (!holder) return;
    const kept =
      inner === undefined
        ? []
        : [
            {
              ...holder,
              components: holder.components.filter(
                (_, at) => at !== Number(inner),
              ),
            },
          ];
    await this.record({
      kind: 'assembly',
      reason: this.t()('unitPartTakenOut'),
      removed: [{ ...holder, components: [] }],
      installed: kept,
    });
  }

  private async record(
    entry: Omit<
      Parameters<typeof recordServiceEntry>[1],
      'commandId' | 'expectedRevision'
    >,
  ) {
    this.busy.set(true);
    const result = await recordServiceEntry(
      this.unitId(),
      {
        ...entry,
        commandId: this.commandId,
        expectedRevision: this.revision(),
      },
      {
        headers: this.api.requestHeaders(),
        signal: AbortSignal.timeout(15_000),
      },
    );
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.changed.emit('described');
      return this.dialog().close();
    }
    if (result.kind === 'unknown')
      return this.problem.set('unitServiceUnknown');
    this.commandId = crypto.randomUUID();
    if (result.kind === 'conflict') {
      // The same number twice, or somebody else was faster.
      this.changed.emit('stale');
      return this.problem.set('unitDetailConflict');
    }
    this.problem.set(
      result.kind === 'denied' ? 'unitServiceDenied' : 'unitDetailInvalid',
    );
  }
}
