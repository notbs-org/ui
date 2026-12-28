import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleApi } from './article-api';
import { isPositiveUnitDecimal } from './article-unit-roles-api';
import { Preferences } from './preferences';
import { UnitCatalog } from './units-api';
import { typedDecimal } from './typed-number';

/** The units sent with a new article (Master Data `units`). */
export interface RegisterUnits {
  stock: { unit: string };
  purchase?: { unit: string; stock_per_unit: string };
  sales?: { unit: string; stock_per_unit: string };
}

export const unitRolesWrite = 'master-data.article-unit-roles.write';
const packRuleWrite = 'master-data.article-pack-rule.write';

/** "12" or "0,125" as Master Data's canonical decimal, else null. */
function positive(raw: string, german: boolean): string | null {
  const value = typedDecimal(raw, german, 6);
  return value !== null && isPositiveUnitDecimal(value) ? value : null;
}

const serviceUnits = ['H', 'LS'];

const field = (value = '') => new FormControl(value, { nonNullable: true });

/** The unit card of the new article page: the stock unit, and optionally a
 * purchase or sales unit with its conversion, e.g. 1 Karton = 12 Stück. */
@Component({
  selector: 'nabs-article-new-units',
  imports: [
    HlmCardImports,
    HlmCheckbox,
    HlmInputGroupImports,
    HlmLabel,
    HlmNativeSelectImports,
    ReactiveFormsModule,
  ],
  template: `
    @if (shown()) {
      <section hlmCard aria-labelledby="article-new-units" [formGroup]="form">
        <div hlmCardHeader class="card-head">
          <h2 hlmCardTitle id="article-new-units">
            {{ t()('articleNewUnits') }}
          </h2>
          <small>{{ t()('articleNewUnitsHow') }}</small>
        </div>
        <div hlmCardContent class="fields">
          <div class="field">
            <label hlmLabel for="article-new-stock-unit">{{
              t()(service() ? 'articleNewServiceUnit' : 'articleNewStockUnit')
            }}</label>
            <hlm-native-select
              selectId="article-new-stock-unit"
              formControlName="stock"
              aria-describedby="article-new-stock-unit-hint"
            >
              @for (unit of units(); track unit.code) {
                <option hlmNativeSelectOption [value]="unit.code">
                  {{ catalog.label(unit.code) }}
                </option>
              }
            </hlm-native-select>
            <small id="article-new-stock-unit-hint">{{
              t()(
                service()
                  ? 'articleNewServiceUnitHint'
                  : 'articleNewStockUnitHint'
              )
            }}</small>
          </div>
          @if (!service()) {
            <div class="choices">
              @if (canPurchase()) {
                <label hlmLabel class="choice leading-normal">
                  <hlm-checkbox
                    [checked]="values().purchaseOther"
                    (checkedChange)="
                      form.controls.purchaseOther.setValue($event)
                    "
                  />
                  {{ t()('articleNewPurchaseOther') }}
                </label>
              }
              <label hlmLabel class="choice leading-normal">
                <hlm-checkbox
                  [checked]="values().salesOther"
                  (checkedChange)="form.controls.salesOther.setValue($event)"
                />
                {{ t()('articleNewSalesOther') }}
              </label>
            </div>
          }
          @for (role of roles(); track role) {
            <div class="field">
              <label hlmLabel [for]="'article-new-' + role + '-unit'">{{
                t()(
                  role === 'purchase'
                    ? 'articleNewPurchaseUnit'
                    : 'articleNewSalesUnit'
                )
              }}</label>
              <hlm-native-select
                [selectId]="'article-new-' + role + '-unit'"
                [formControlName]="role"
              >
                <option hlmNativeSelectOption value="">
                  {{ t()('unitChoose') }}
                </option>
                @for (unit of units(); track unit.code) {
                  @if (unit.code !== values().stock) {
                    <option hlmNativeSelectOption [value]="unit.code">
                      {{ catalog.label(unit.code) }}
                    </option>
                  }
                }
              </hlm-native-select>
            </div>
            <div class="field">
              <label hlmLabel [for]="'article-new-' + role + '-factor'">{{
                t()('articleNewConversion')
              }}</label>
              <hlm-input-group>
                <hlm-input-group-addon>
                  <span hlmInputGroupText
                    >1
                    {{
                      catalog.name(values()[role]) || t()('articleNewThisUnit')
                    }}
                    =</span
                  >
                </hlm-input-group-addon>
                <input
                  hlmInputGroupInput
                  [id]="'article-new-' + role + '-factor'"
                  [formControlName]="role + 'Factor'"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="12"
                  [attr.aria-invalid]="invalid(role) || null"
                />
                <hlm-input-group-addon align="inline-end">
                  <span hlmInputGroupText>{{
                    catalog.name(values().stock)
                  }}</span>
                </hlm-input-group-addon>
              </hlm-input-group>
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-2);
    }
    small {
      color: var(--muted);
    }
    .fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-4) var(--space-3);
    }
    .field {
      display: grid;
      gap: var(--space-1);
      align-content: start;
    }
    .choices {
      display: grid;
      gap: var(--space-2);
      align-content: center;
    }
    .choice {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      font-size: 0.875rem;
    }
    @media (max-width: 960px) {
      .fields {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class ArticleNewUnits {
  /** A service is counted in hours or as a flat rate, nothing else. */
  readonly service = input(false);
  protected readonly catalog = inject(UnitCatalog);
  protected readonly t = inject(Preferences).t;
  private readonly german = inject(Preferences).german;
  private readonly api = inject(ArticleApi);
  private readonly has = (grant: string) =>
    this.api.grant()?.permissions.includes(grant) ?? false;

  readonly form = new FormGroup({
    stock: field('EA'),
    purchaseOther: new FormControl(false, { nonNullable: true }),
    purchase: field(),
    purchaseFactor: field(),
    salesOther: new FormControl(false, { nonNullable: true }),
    sales: field(),
    salesFactor: field(),
  });
  private readonly changes = toSignal(this.form.valueChanges);
  protected readonly values = computed(() => {
    this.changes();
    return this.form.getRawValue();
  });
  protected readonly units = computed(() => {
    const all = this.catalog.units() ?? [];
    return this.service()
      ? all.filter(({ code }) => serviceUnits.includes(code))
      : all.filter(({ code }) => code !== 'LS');
  });
  /** The chosen stock unit, e.g. for the price ("EUR / Pauschal"). */
  readonly stockUnit = computed(() =>
    this.shown() ? this.values().stock : null,
  );
  readonly shown = computed(
    () => this.has(unitRolesWrite) && !!this.catalog.units()?.length,
  );
  protected readonly canPurchase = computed(() => this.has(packRuleWrite));
  protected readonly roles = computed(() => {
    const { purchaseOther, salesOther } = this.values();
    if (this.service()) return [];
    return [
      ...(purchaseOther && this.canPurchase() ? (['purchase'] as const) : []),
      ...(salesOther ? (['sales'] as const) : []),
    ];
  });
  private readonly checked = signal(false);

  constructor() {
    // A service starts in hours; back to goods, the usual choice returns.
    effect(() => {
      const service = this.service();
      untracked(() => {
        const stock = this.form.controls.stock;
        if (service !== serviceUnits.includes(stock.value))
          stock.setValue(service ? 'H' : 'EA');
      });
    });
  }

  protected invalid(role: 'purchase' | 'sales') {
    const raw = this.values();
    const factor = raw[`${role}Factor`];
    return this.checked() && (!raw[role] || !positive(factor, this.german()));
  }

  dirty() {
    return this.shown() && this.form.dirty;
  }

  /** The units to send; null when the card is not shown, 'invalid' when a
   * chosen other unit lacks its unit or conversion. */
  value(): RegisterUnits | null | 'invalid' {
    if (!this.shown()) return null;
    this.checked.set(true);
    const raw = this.form.getRawValue();
    const units: RegisterUnits = { stock: { unit: raw.stock } };
    for (const role of this.roles()) {
      const unit = raw[role];
      const factor = positive(raw[`${role}Factor`], this.german());
      if (!unit || unit === raw.stock || !factor) return 'invalid';
      units[role] = { unit, stock_per_unit: factor };
    }
    return units;
  }
}
