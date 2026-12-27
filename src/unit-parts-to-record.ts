import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  recordServiceEntry,
  type PartToRecord,
  type UnitPart,
} from './delivered-unit-api';
import type { Message } from './messages';
import { isSerialNumber } from './order-shipping-api';
import { Preferences } from './preferences';
import { refusalText } from './refusal';
import { Feedback } from './ui';

/** Further pieces of the same part are asked for after these. */
const mostFields = 6;
const mostHints = 6;

type Row = FormGroup<{
  serials: FormArray<FormControl<string>>;
  lot: FormControl<string>;
  pieces: FormControl<string>;
}>;
const text = (value = '') => new FormControl(value, { nonNullable: true });

/** What the bill of materials says about a product and its file does not know
 * yet: the serial numbers and lots of the parts that go in. Everything can
 * stay empty and be added later. */
@Component({
  selector: 'nabs-unit-parts-to-record',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmInput,
    HlmLabel,
    ReactiveFormsModule,
  ],
  host: { '[hidden]': '!open().length' },
  template: `
    @if (open().length) {
      <section
        class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
        aria-labelledby="unit-to-record"
      >
        <h2 id="unit-to-record" class="mt-0 mb-1 text-base font-semibold">
          {{ t()('unitToRecord') }}
        </h2>
        <p class="mt-0 mb-3 text-sm text-muted-foreground">
          {{ t()('unitToRecordHelp') }}
        </p>
        <form
          class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] items-start gap-4"
          (submit)="$event.preventDefault(); save()"
        >
          @for (part of open(); track part.articleId; let i = $index) {
            @let row = rows.at(i);
            @if (row) {
              <fieldset class="m-0 grid min-w-0 gap-1.5 border-0 p-0">
                <legend class="mb-1 p-0 text-sm font-medium">
                  {{ part.name }}
                  <span class="block text-xs font-normal text-muted-foreground">
                    <bdi class="font-mono">{{ part.sku }}</bdi> ·
                    {{
                      t()('unitToRecordCount')
                        .replace('{done}', String(part.recorded))
                        .replace('{total}', String(part.quantity))
                    }}
                  </span>
                </legend>
                @if (part.serialNumbered) {
                  @for (serial of row.controls.serials.controls; track serial) {
                    <input
                      hlmInput
                      autocomplete="off"
                      maxlength="64"
                      [id]="'unit-record-' + i + '-' + $index"
                      [attr.aria-label]="
                        part.name + ': ' + t()('unitServiceSerial')
                      "
                      [placeholder]="t()('unitServiceSerial')"
                      [formControl]="serial"
                    />
                  }
                  @if (part.units.length) {
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-xs text-muted-foreground">{{
                        t()('unitAtHand')
                      }}</span>
                      @for (
                        unit of part.units.slice(0, mostHints);
                        track unit.id
                      ) {
                        <button
                          hlmBtn
                          type="button"
                          variant="secondary"
                          size="sm"
                          [disabled]="busy() || taken(row, unit.serial)"
                          (click)="take(row, unit.serial)"
                        >
                          <nabs-action-icon action="create" />
                          {{ unit.serial }}
                        </button>
                      }
                    </div>
                  }
                }
                @if (part.lotTracked) {
                  <div class="flex items-end gap-2">
                    <div class="grid min-w-0 flex-1 gap-1">
                      <label
                        hlmLabel
                        class="text-xs font-normal"
                        [for]="'unit-record-lot-' + i"
                        >{{ t()('unitLot') }}</label
                      >
                      <input
                        hlmInput
                        autocomplete="off"
                        maxlength="64"
                        [id]="'unit-record-lot-' + i"
                        [formControl]="row.controls.lot"
                      />
                    </div>
                    @if (!part.serialNumbered && left(part) > 1) {
                      <div class="grid w-20 gap-1">
                        <label
                          hlmLabel
                          class="text-xs font-normal"
                          [for]="'unit-record-pieces-' + i"
                          >{{ t()('unitQuantity') }}</label
                        >
                        <input
                          hlmInput
                          inputmode="numeric"
                          autocomplete="off"
                          [id]="'unit-record-pieces-' + i"
                          [formControl]="row.controls.pieces"
                        />
                      </div>
                    }
                  </div>
                  @if (part.lots.length) {
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-xs text-muted-foreground">{{
                        t()('unitLotsLast')
                      }}</span>
                      @for (lot of part.lots.slice(0, 4); track lot) {
                        <button
                          hlmBtn
                          type="button"
                          variant="secondary"
                          size="sm"
                          [disabled]="busy()"
                          (click)="row.controls.lot.setValue(lot)"
                        >
                          <nabs-action-icon action="create" />
                          {{ lot }}
                        </button>
                      }
                    </div>
                  }
                }
              </fieldset>
            }
          }
          @if (problem(); as words) {
            <nabs-feedback
              class="col-span-full"
              tone="error"
              [message]="words"
            />
          }
          <button
            hlmBtn
            type="submit"
            class="col-span-full justify-self-start"
            [disabled]="busy()"
          >
            <nabs-action-icon action="save" />
            {{ t()('unitToRecordSave') }}
          </button>
        </form>
      </section>
    }
  `,
})
export class UnitPartsToRecord {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  readonly unitId = input.required<string>();
  readonly revision = input.required<number>();
  readonly parts = input.required<readonly PartToRecord[]>();
  /** It was written down, or the product changed meanwhile: read it again. */
  readonly changed = output<'recorded' | 'stale'>();
  protected readonly String = String;
  protected readonly mostHints = mostHints;
  protected readonly left = (part: PartToRecord) =>
    Math.max(0, part.quantity - part.recorded);
  protected readonly open = computed(() =>
    this.parts().filter((part) => this.left(part) > 0),
  );
  protected readonly rows = new FormArray<Row>([]);
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  private commandId = crypto.randomUUID();

  constructor() {
    effect(() => {
      this.rows.clear();
      for (const part of this.open())
        this.rows.push(
          new FormGroup({
            serials: new FormArray(
              Array.from(
                { length: Math.min(mostFields, this.left(part)) },
                () => text(),
              ),
            ),
            lot: text(),
            pieces: text(String(this.left(part))),
          }),
        );
    });
  }

  protected taken(row: Row, serial: string) {
    return row.controls.serials.value.includes(serial);
  }

  /** A product at hand goes into the next empty field. */
  protected take(row: Row, serial: string) {
    const { controls } = row.controls.serials;
    (
      controls.find(({ value }) => !value.trim()) ??
      controls[controls.length - 1]
    ).setValue(serial);
  }

  /** What was entered as parts, or what is wrong with it. */
  private entered(): UnitPart[] | Message {
    const parts: UnitPart[] = [];
    for (const [index, part] of this.open().entries()) {
      const value = this.rows.at(index).getRawValue();
      const lot = value.lot.trim();
      if (lot && !isSerialNumber(lot)) return 'unitDetailSerialInvalid';
      const base = {
        articleId: part.articleId,
        versionId: part.versionId,
        unitId: null,
        serial: null,
        lot: part.lotTracked && lot ? lot : null,
        components: [],
        details: [],
      };
      if (part.serialNumbered) {
        const serials = value.serials.map((s) => s.trim()).filter(Boolean);
        if (!serials.every(isSerialNumber)) return 'unitDetailSerialInvalid';
        if (new Set(serials).size !== serials.length)
          return 'unitToRecordTwice';
        for (const serial of serials) {
          // One of ours brings its own file along.
          const own = part.units.find((unit) => unit.serial === serial);
          parts.push({
            ...base,
            quantity: { value: '1', unit: 'EA' },
            ...(own
              ? { unitId: own.id, versionId: own.versionId, lot: null }
              : { serial }),
          });
        }
      } else if (lot) {
        const pieces = value.pieces.trim();
        if (!/^[1-9]\d{0,6}$/.test(pieces) || Number(pieces) > this.left(part))
          return 'unitToRecordPieces';
        parts.push({ ...base, quantity: { value: pieces, unit: 'EA' } });
      }
    }
    return parts.slice(0, 50);
  }

  protected async save() {
    if (this.busy()) return;
    this.problem.set('');
    const installed = this.entered();
    if (typeof installed === 'string')
      return this.problem.set(this.t()(installed));
    if (!installed.length)
      return this.problem.set(this.t()('unitToRecordEmpty'));
    this.busy.set(true);
    const result = await recordServiceEntry(
      this.unitId(),
      {
        commandId: this.commandId,
        expectedRevision: this.revision(),
        kind: 'assembly',
        reason: this.t()('unitPartsBuiltIn'),
        removed: [],
        installed,
      },
      {
        headers: this.api.requestHeaders(),
        signal: AbortSignal.timeout(15_000),
      },
    );
    this.busy.set(false);
    if (result.kind === 'unknown')
      return this.problem.set(this.t()('unitServiceUnknown'));
    this.commandId = crypto.randomUUID();
    if (result.kind === 'ok') return this.changed.emit('recorded');
    const why = refusalText(this.t(), result.refusal);
    if (why) return this.problem.set(why);
    if (result.kind === 'conflict') this.changed.emit('stale');
    this.problem.set(
      this.t()(
        result.kind === 'denied'
          ? 'unitServiceDenied'
          : result.kind === 'conflict'
            ? 'unitDetailConflict'
            : 'unitServiceInvalid',
      ),
    );
  }
}
