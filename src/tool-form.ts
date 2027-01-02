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
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { ArticleNumberField } from './article-number-field';
import {
  addTool,
  deliveredUnitChange,
  handTool,
  removeTool,
  type DeliveredUnit,
} from './delivered-unit-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { refusalText } from './refusal';
import { RequiredFields } from './required-fields';
import { Feedback } from './ui';

/** Hands a tool out, takes it back or adds one to the list. */
@Component({
  selector: 'nabs-tool-form',
  imports: [
    ActionIcon,
    ArticleNumberField,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    ReactiveFormsModule,
    RequiredFields,
  ],
  template: `
    <nabs-feedback tone="error" [message]="outside()" />
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>
            @if (unit(); as tool) {
              {{ t()('toolHandOut') }} · {{ tool.serial }}
            } @else {
              {{ t()('toolAdd') }}
            }
          </h2>
          <p hlmDialogDescription>
            {{ t()(unit() ? 'toolHandOutHint' : 'toolAddHint') }}
          </p>
        </hlm-dialog-header>
        <form
          id="tool-form"
          class="grid gap-3"
          (submit)="$event.preventDefault(); submit()"
        >
          @if (unit()) {
            <div class="grid gap-1.5">
              <label hlmLabel for="tool-holder">{{ t()('toolHolder') }}</label>
              <input
                hlmInput
                id="tool-holder"
                list="tool-holders"
                maxlength="80"
                autocomplete="off"
                required
                [formControl]="holder"
              />
              <datalist id="tool-holders">
                @for (name of people(); track name) {
                  <option [value]="name"></option>
                }
              </datalist>
            </div>
          } @else {
            <div class="grid gap-1.5">
              <label hlmLabel for="tool-article">{{
                t()('unitArticle')
              }}</label>
              <nabs-article-number-field
                inputId="tool-article"
                [control]="sku"
              />
            </div>
            <div class="grid gap-1.5">
              <label hlmLabel for="tool-serial">{{
                t()('unitServiceSerial')
              }}</label>
              <input
                hlmInput
                id="tool-serial"
                maxlength="64"
                autocomplete="off"
                required
                [formControl]="serial"
              />
            </div>
          }
          <nabs-feedback tone="error" [message]="notice()" />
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
          <button hlmBtn type="submit" form="tool-form" [disabled]="busy()">
            @if (unit()) {
              <nabs-action-icon action="takeOver" />
              {{ t()('toolHandOut') }}
            } @else {
              <nabs-action-icon action="create" />
              {{ t()('toolAdd') }}
            }
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ToolForm {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly dialog = viewChild.required(HlmDialog);
  /** Who has a tool already, to choose from. */
  readonly holders = input<readonly string[]>([]);
  /** The tool as Inventory keeps it now. */
  readonly saved = output<DeliveredUnit>();
  protected readonly people = computed(() =>
    [...new Set([this.api.displayName() ?? '', ...this.holders()])]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b)),
  );
  readonly canChange = computed(
    () => !!this.api.grant()?.permissions.includes(deliveredUnitChange),
  );
  readonly busy = signal(false);
  /** The tool to hand out; null adds one. */
  protected readonly unit = signal<DeliveredUnit | null>(null);
  protected readonly notice = signal('');
  /** Taking back needs no dialog, so its problem shows on the page. */
  protected readonly outside = signal('');
  protected readonly holder = new FormControl('', { nonNullable: true });
  protected readonly sku = new FormControl('', { nonNullable: true });
  protected readonly serial = new FormControl('', { nonNullable: true });

  open(unit: DeliveredUnit | null) {
    this.unit.set(unit);
    this.notice.set('');
    this.outside.set('');
    // Mostly people take a tool themselves.
    this.holder.setValue(this.api.displayName() ?? '');
    this.sku.setValue('');
    this.serial.setValue('');
    this.dialog().open();
  }

  protected async submit() {
    const unit = this.unit();
    const holder = this.holder.value.trim();
    const [sku, serial] = [this.sku.value.trim(), this.serial.value.trim()];
    if (!(unit ? holder : sku && serial)) return;
    const done = await this.save(
      (call) =>
        unit ? handTool(unit.id, holder, call) : addTool(sku, serial, call),
      this.notice,
    );
    if (done) this.dialog().close();
  }

  takeBack(unit: DeliveredUnit) {
    return this.save((call) => handTool(unit.id, null, call), this.outside);
  }

  remove(unit: DeliveredUnit) {
    return this.save((call) => removeTool(unit.id, call), this.outside);
  }

  private async save(
    write: (
      call: Parameters<typeof handTool>[2],
    ) => ReturnType<typeof handTool>,
    notice: typeof this.notice,
  ) {
    if (this.busy()) return false;
    notice.set('');
    this.busy.set(true);
    const result = await write({
      headers: this.api.requestHeaders(),
      signal: AbortSignal.timeout(15_000),
    });
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.saved.emit(result.value);
      return true;
    }
    const message: Message =
      result.kind === 'denied' ? 'toolDenied' : 'toolSaveFailed';
    notice.set(refusalText(this.t(), result.refusal) ?? this.t()(message));
    return false;
  }
}
