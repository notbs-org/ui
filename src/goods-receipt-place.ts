import {
  Component,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { entryProblem } from './entry-problem';
import { typedQuantity } from './part-quantity';
import { Preferences } from './preferences';
import { typedDecimal } from './typed-number';
import { Feedback } from './ui';
import { UnitPipe } from './unit-pipe';
import { Values } from './values';

/** Where goods can go: a shelf, or `id` '' for no shelf. */
export interface Place {
  id: string;
  code: string;
  name: string;
}
export interface PlaceQuestion {
  name: string;
  sku: string;
  /** Still to put away, in `unit`. */
  left: number;
  unit: string;
  /** Chosen already by dropping there, else the proposal. */
  place: string;
  /** Let the place be chosen: the article was tapped, not dropped. */
  choose: boolean;
  /** The supplier's lot, for an article tracked by lot. */
  lot: FormControl<string> | null;
}
export interface Placed {
  place: string;
  quantity: number;
}
// More places than this are chosen from a list.
const tilesUpTo = 8;

/** How many arrived, and after a tap also: onto which shelf? */
@Component({
  selector: 'nabs-goods-receipt-place',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmInputGroupImports,
    HlmLabel,
    HlmNativeSelectImports,
    ReactiveFormsModule,
    UnitPipe,
  ],
  template: `
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        @if (question(); as asked) {
          <div class="pe-8">
            <h2 hlmDialogTitle class="[overflow-wrap:anywhere]">
              {{ asked.name }}
            </h2>
            <p hlmDialogDescription>
              {{ asked.sku }}
              @if (!asked.choose) {
                → {{ placeName() }}
              }
            </p>
          </div>
          @if (asked.choose && places().length > 1) {
            @if (tiles()) {
              <div
                class="grid grid-cols-2 gap-2"
                role="group"
                [attr.aria-label]="t()('goodsReceiptWhere')"
              >
                @for (entry of places(); track entry.id) {
                  <button
                    hlmBtn
                    type="button"
                    class="h-auto min-h-14 flex-col items-start gap-0 py-2 text-start whitespace-normal"
                    [variant]="entry.id === chosen() ? 'default' : 'outline'"
                    [attr.aria-pressed]="entry.id === chosen()"
                    (click)="place.setValue(entry.id)"
                  >
                    @if (entry.code) {
                      <strong class="font-mono">{{ entry.code }}</strong>
                    }
                    <span class="font-normal">{{ entry.name }}</span>
                  </button>
                }
              </div>
            } @else {
              <div class="grid gap-1.5">
                <label hlmLabel for="receipt-place">{{
                  t()('goodsReceiptWhere')
                }}</label>
                <hlm-native-select
                  class="block w-full"
                  selectId="receipt-place"
                  [formControl]="place"
                >
                  @for (entry of places(); track entry.id) {
                    <option hlmNativeSelectOption [value]="entry.id">
                      {{ entry.code ? entry.code + ' · ' : '' }}{{ entry.name }}
                    </option>
                  }
                </hlm-native-select>
              </div>
            }
          }
          @if (asked.lot; as lot) {
            <div class="grid gap-1.5">
              <label hlmLabel for="receipt-place-lot">{{
                t()('goodsReceiptLot')
              }}</label>
              <input
                hlmInput
                id="receipt-place-lot"
                maxlength="64"
                autocomplete="off"
                [formControl]="lot"
              />
            </div>
          }
          <p class="m-0 font-semibold">
            {{
              t()(
                asked.unit === 'EA'
                  ? 'goodsReceiptHowMany'
                  : 'goodsReceiptHowMuch'
              )
            }}
          </p>
          <form
            class="flex flex-wrap gap-2"
            (submit)="$event.preventDefault(); counted()"
          >
            <button
              hlmBtn
              type="button"
              class="h-12 text-lg font-bold"
              (click)="put(asked.left)"
            >
              <nabs-action-icon action="check" />
              {{
                t()(
                  asked.unit === 'EA'
                    ? 'goodsReceiptAllOf'
                    : 'goodsReceiptAllMuch'
                ).replace(
                  '{pieces}',
                  format().quantity(asked.left.toString(), asked.unit)
                )
              }}
            </button>
            @if (asked.left > 1 || asked.unit !== 'EA') {
              <div class="flex min-w-56 flex-1 gap-2">
                <hlm-input-group class="h-12 min-w-0 flex-1">
                  <input
                    hlmInputGroupInput
                    id="receipt-place-pieces"
                    [attr.inputmode]="
                      asked.unit === 'EA' ? 'numeric' : 'decimal'
                    "
                    autocomplete="off"
                    [attr.aria-label]="t()('goodsReceiptOther')"
                    [attr.aria-invalid]="!!problem()"
                    [placeholder]="t()('goodsReceiptOther')"
                    [formControl]="typed"
                  />
                  @if (asked.unit !== 'EA') {
                    <hlm-input-group-addon align="inline-end">
                      <span hlmInputGroupText>{{ asked.unit | nabsUnit }}</span>
                    </hlm-input-group-addon>
                  }
                </hlm-input-group>
                <button hlmBtn type="submit" variant="outline" class="h-12">
                  <nabs-action-icon action="choose" />
                  {{ t()('goodsReceiptPut') }}
                </button>
              </div>
            }
          </form>
          <nabs-feedback tone="error" [message]="problem()" />
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class GoodsReceiptPlace {
  readonly placed = output<Placed>();
  private readonly dialog = viewChild.required(HlmDialog);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly question = signal<PlaceQuestion | null>(null);
  protected readonly places = signal<readonly Place[]>([]);
  protected readonly tiles = computed(() => this.places().length <= tilesUpTo);
  protected readonly place = new FormControl('', { nonNullable: true });
  protected readonly chosen = toSignal(this.place.valueChanges, {
    initialValue: '',
  });
  protected readonly typed = new FormControl('', { nonNullable: true });
  protected readonly problem = signal('');
  protected readonly placeName = computed(() => {
    const place = this.places().find(({ id }) => id === this.chosen());
    return place ? `${place.code} ${place.name}`.trim() : '';
  });

  open(question: PlaceQuestion, places: readonly Place[]) {
    this.places.set(places);
    this.question.set(question);
    this.place.setValue(question.place);
    this.typed.setValue('');
    this.problem.set('');
    this.dialog().open();
  }

  protected counted() {
    const { left, unit } = this.question() ?? { left: 0, unit: 'EA' };
    const german = this.preferences.german();
    const quantity = Number(
      unit === 'EA'
        ? typedDecimal(this.typed.value, german, 0)
        : typedQuantity(this.typed.value, unit, this.preferences.locale()),
    );
    if (quantity > 0 && quantity <= left) return this.put(quantity);
    const t = this.t();
    this.problem.set(
      entryProblem(
        t,
        german,
        this.format(),
        t('goodsReceiptOther'),
        t(unit === 'EA' ? 'entryPieces' : 'entryMeasure').replace(
          '{max}',
          this.format().amount(left, unit),
        ),
        this.typed.value,
      ),
    );
  }

  protected put(quantity: number) {
    this.dialog().close();
    this.placed.emit({ place: this.place.value, quantity });
  }
}
