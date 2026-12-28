import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { quantityInput, typedQuantity } from './part-quantity';
import { Preferences } from './preferences';
import { refusalText, type Refusal } from './refusal';
import { failed, onlyMissing, RequiredFields } from './required-fields';
import {
  moveOnShelves,
  readAllShelves,
  readArticleShelves,
  shelfCode,
  shelfGrants,
  type ArticleShelves,
  type Shelf,
} from './shelf-api';
import { Feedback, Section } from './ui';
import { Values } from './values';

type Moving = {
  warehouse: ArticleShelves;
  /** null: the pieces on no shelf. */
  from: Shelf | null;
  /** What lies there. */
  pieces: number;
};

/**
 * The article's physical, reserved and available stock and where the pieces
 * lie, shelf by shelf, from Inventory. A permitted person moves pieces
 * between shelves here; Inventory checks and books the move.
 */
@Component({
  selector: 'nabs-article-shelves',
  imports: [
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmTableImports,
    ReactiveFormsModule,
    RequiredFields,
    Section,
  ],
  template: `
    @if (allowed()) {
      <nabs-section id="article-shelves" [title]="t()('shelfStock')">
        @switch (state()) {
          @case ('loading') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('none') {
            <p class="m-0 text-muted-foreground">{{ t()('shelfNoStock') }}</p>
          }
          @case ('unavailable') {
            <nabs-feedback tone="error" [message]="t()('shelfUnavailable')" />
            <button hlmBtn variant="outline" type="button" (click)="reload()">
              <nabs-action-icon action="retry" />{{ t()('shelfRetry') }}
            </button>
          }
        }
        @for (warehouse of warehouses(); track warehouse.warehouseId) {
          <p class="m-0 mb-2 font-medium">{{ figures(warehouse) }}</p>
          <table hlmTable class="w-auto">
            <thead hlmTHead>
              <tr hlmTr>
                <th hlmTh scope="col">{{ t()('shelfColumn') }}</th>
                <th hlmTh scope="col" class="text-right">
                  {{
                    warehouse.unit === 'EA'
                      ? t()('shelfPieces')
                      : format().unit(warehouse.unit)
                  }}
                </th>
                @if (canMove()) {
                  <th hlmTh scope="col">
                    <span class="sr-only">{{ t()('shelfMove') }}</span>
                  </th>
                }
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (row of warehouse.shelves; track row.id) {
                <tr hlmTr>
                  <td hlmTd class="whitespace-normal">
                    <bdi class="font-mono">{{ codeOf(row) }}</bdi>
                    <span class="text-muted-foreground"> · {{ row.name }}</span>
                  </td>
                  <td hlmTd class="text-right tabular-nums">
                    {{ count(row.pieces) }}
                  </td>
                  @if (canMove()) {
                    <td hlmTd>
                      @if (row.pieces > 0) {
                        <button
                          hlmBtn
                          variant="outline"
                          size="sm"
                          type="button"
                          [attr.aria-label]="
                            t()('shelfMoveFrom')
                              .replace(
                                '{pieces}',
                                format().quantity(
                                  '' + row.pieces,
                                  warehouse.unit
                                )
                              )
                              .replace('{shelf}', row.code)
                          "
                          (click)="start(warehouse, row, row.pieces)"
                        >
                          <nabs-action-icon action="move" />{{
                            t()('shelfMove')
                          }}
                        </button>
                      }
                    </td>
                  }
                </tr>
              }
              @if (warehouse.unshelved > 0) {
                <tr hlmTr>
                  <td hlmTd class="whitespace-normal text-muted-foreground">
                    {{ t()('shelfNone') }}
                  </td>
                  <td hlmTd class="text-right tabular-nums">
                    {{ count(warehouse.unshelved) }}
                  </td>
                  @if (canMove()) {
                    <td hlmTd>
                      <button
                        hlmBtn
                        variant="outline"
                        size="sm"
                        type="button"
                        [attr.aria-label]="
                          t()('shelfMoveFrom')
                            .replace(
                              '{pieces}',
                              format().quantity(
                                '' + warehouse.unshelved,
                                warehouse.unit
                              )
                            )
                            .replace('{shelf}', t()('shelfNone'))
                        "
                        (click)="start(warehouse, null, warehouse.unshelved)"
                      >
                        <nabs-action-icon action="move" />{{ t()('shelfMove') }}
                      </button>
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        }
        @if (moving(); as move) {
          <form
            class="form-width mt-4 grid gap-3 rounded-md border p-3"
            (submit)="$event.preventDefault(); save(move)"
          >
            <p class="m-0 font-medium">
              {{
                t()('shelfMoveFrom')
                  .replace(
                    '{pieces}',
                    format().quantity('' + move.pieces, move.warehouse.unit)
                  )
                  .replace('{shelf}', move.from?.code ?? t()('shelfNone'))
              }}
            </p>
            <div class="field">
              <label hlmLabel for="article-shelves-to">{{
                t()('shelfMoveTo')
              }}</label>
              <hlm-native-select
                selectId="article-shelves-to"
                class="min-w-0 max-w-full"
                [formControl]="to"
              >
                @for (shelf of targets(); track shelf.id) {
                  <option hlmNativeSelectOption [value]="shelf.id">
                    {{ shelfCode(shelf) }} · {{ shelf.name }}
                  </option>
                }
              </hlm-native-select>
            </div>
            <div class="field">
              <label hlmLabel for="article-shelves-quantity">{{
                t()('shelfMoveQuantity').replace(
                  '{unit}',
                  format().unit(move.warehouse.unit)
                )
              }}</label>
              <input
                hlmInput
                id="article-shelves-quantity"
                [attr.inputmode]="
                  move.warehouse.unit === 'EA' ? 'numeric' : 'decimal'
                "
                required
                autocomplete="off"
                [formControl]="quantity"
              />
            </div>
            <div class="flex flex-wrap gap-2">
              <button hlmBtn type="submit" [disabled]="busy()">
                <nabs-action-icon action="move" />{{ t()('shelfMoveSave') }}
              </button>
              <button
                hlmBtn
                variant="outline"
                type="button"
                [disabled]="busy()"
                (click)="moving.set(null)"
              >
                <nabs-action-icon action="cancel" />{{ t()('cancel') }}
              </button>
            </div>
          </form>
        }
        @if (notice(); as message) {
          <nabs-feedback
            [tone]="message.tone"
            [message]="refusal() ?? message.text"
          />
        }
      </nabs-section>
    }
  `,
})
export class ArticleShelfStock {
  readonly sku = input.required<string>();
  /** The product revision Inventory keeps the stock under; null for none. */
  readonly revision = input<string | null>(null);
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly locale = inject(Preferences).locale;
  protected readonly format = inject(Values).format;
  private readonly held = computed(
    () => this.api.grant()?.permissions ?? ([] as readonly string[]),
  );
  protected readonly allowed = computed(() =>
    this.held().includes(shelfGrants.articleStock),
  );
  protected readonly canMove = computed(
    () =>
      this.held().includes(shelfGrants.move) &&
      this.held().includes(shelfGrants.shelves),
  );
  protected readonly state = signal<
    'loading' | 'ready' | 'none' | 'unavailable'
  >('loading');
  protected readonly warehouses = signal<ArticleShelves[]>([]);
  private readonly shelves = signal<(Shelf & { warehouseId: string })[]>([]);
  protected readonly shelfCode = shelfCode;
  /** With its warehouse in front, once the shelves of all are read. */
  protected codeOf(row: Shelf) {
    return shelfCode(this.shelves().find(({ id }) => id === row.id) ?? row);
  }
  protected readonly moving = signal<Moving | null>(null);
  protected readonly to = new FormControl('', { nonNullable: true });
  protected readonly quantity = new FormControl('', { nonNullable: true });
  protected readonly busy = signal(false);
  protected readonly notice = signal<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  private readonly refused = signal<Refusal | null>(null);
  protected readonly refusal = computed(() =>
    refusalText(this.t(), this.refused()),
  );
  protected readonly targets = computed(() => {
    const move = this.moving();
    return this.shelves().filter(
      (shelf) =>
        shelf.warehouseId === move?.warehouse.warehouseId &&
        shelf.id !== move.from?.id,
    );
  });
  private readonly attempt = signal(0);
  private lifetime = new AbortController();
  // Reused only to repeat the same move after a lost answer.
  private retry: { key: string; id: string } | null = null;

  constructor() {
    effect(() => {
      const sku = this.sku();
      const revision = this.revision();
      const allowed = this.allowed();
      const canMove = this.canMove();
      this.attempt();
      this.api.scopedContext();
      untracked(() => {
        this.lifetime.abort();
        this.lifetime = new AbortController();
        this.busy.set(false);
        if (allowed) void this.load(sku, revision, canMove);
      });
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected reload() {
    this.attempt.update((value) => value + 1);
  }

  private async load(sku: string, revision: string | null, canMove: boolean) {
    const signal = this.lifetime.signal;
    const call = { headers: this.api.requestHeaders(), signal };
    this.state.set('loading');
    this.moving.set(null);
    const [stock, shelves] = await Promise.all([
      readArticleShelves(sku, revision, call),
      canMove ? readAllShelves(call) : Promise.resolve(null),
    ]);
    if (signal.aborted) return;
    this.shelves.set(
      shelves?.kind === 'ok'
        ? shelves.value.flatMap(({ warehouseId, shelves }) =>
            shelves.map((shelf) => ({ ...shelf, warehouseId })),
          )
        : [],
    );
    if (stock.kind === 'ok' && stock.value.length) {
      this.warehouses.set(stock.value);
      this.state.set('ready');
    } else {
      this.warehouses.set([]);
      this.state.set(stock.kind === 'missing' ? 'none' : 'unavailable');
    }
  }

  protected figures(warehouse: ArticleShelves) {
    return this.t()('shelfStockFigures')
      .replace(
        '{physical}',
        this.format().quantity(`${warehouse.physical}`, warehouse.unit),
      )
      .replace('{reserved}', this.count(warehouse.reserved))
      .replace('{available}', this.count(warehouse.available));
  }

  protected count(value: number) {
    return new Intl.NumberFormat(this.locale()).format(value);
  }

  protected start(
    warehouse: ArticleShelves,
    from: Shelf | null,
    pieces: number,
  ) {
    this.notice.set(null);
    this.refused.set(null);
    this.moving.set({ warehouse, from, pieces });
    this.to.setValue(this.targets()[0]?.id ?? '');
    this.quantity.setValue(quantityInput(String(pieces), this.locale()));
  }

  protected async save(move: Moving) {
    if (this.busy()) return;
    const raw = this.quantity.value.trim();
    const to = this.shelves().find((shelf) => shelf.id === this.to.value);
    const { unit } = move.warehouse;
    const typed = typedQuantity(raw, unit, this.locale());
    const value = typed && +typed <= move.pieces ? typed : null;
    if (!value || !to) {
      // An empty quantity is marked and counted by the form.
      this.notice.set(
        onlyMissing(...failed([!to], [!value, raw]))
          ? null
          : { tone: 'error', text: this.t()('shelfMoveInvalid') },
      );
      return;
    }
    const command = {
      sku: this.sku(),
      revision: this.revision(),
      warehouseId: move.warehouse.warehouseId,
      from: move.from?.id ?? null,
      to: to.id,
      quantity: { value, unit },
    };
    const key = JSON.stringify(command);
    if (this.retry?.key !== key) this.retry = { key, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.refused.set(null);
    const result = await moveOnShelves(this.retry.id, command, {
      headers: this.api.requestHeaders(),
      signal,
    });
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.notice.set({ tone: 'error', text: this.t()('shelfMoveUnknown') });
      return;
    }
    this.retry = null;
    const failure: Message | null =
      result.kind === 'ok'
        ? null
        : result.kind === 'denied'
          ? 'shelfMoveDenied'
          : 'shelfMoveRefused';
    if (failure) {
      this.refused.set(result.kind === 'ok' ? null : (result.refusal ?? null));
      this.notice.set({ tone: 'error', text: this.t()(failure) });
      return;
    }
    this.reload();
    this.notice.set({
      tone: 'success',
      text: this.t()('shelfMoved')
        .replace('{pieces}', this.format().quantity(value, unit))
        .replace('{shelf}', to.code),
    });
  }
}
