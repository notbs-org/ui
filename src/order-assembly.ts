import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RecordIcon } from './record-icon';
import { RecordLink } from './record-link';
import { RequiredFields } from './required-fields';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  assemblyGrants,
  assemblyOrdersRoute,
  assemblableArticles,
  createAssemblyOrder,
  orderAssemblies,
  type AssemblyOrder,
} from './assembly-order-api';
import type { Message } from './messages';
import { readOrderShipments } from './order-shipping-api';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { Feedback, StatusLabel } from './ui';
import { status } from './values';

/** One order line that is assembled: its assembly orders and what is still
 * to assemble. */
export type AssemblyLine = {
  lineId: string;
  sku: string;
  name: string | null;
  assemblies: AssemblyOrder[];
  /** Pieces not yet in an assembly order or in stock. */
  toBuild: number;
  /** Pieces the line orders, and those in assembly orders beyond them. */
  ordered: number;
  surplus: number;
  /** The person may create an assembly order for this line. */
  canCreate: boolean;
};
export type AssemblyNotice = {
  text: string;
  tone: 'neutral' | 'success' | 'error';
};
export type OrderAssemblyInfo =
  { kind: 'ok'; lines: AssemblyLine[] } | { kind: 'failed' };

type OrderLine = {
  id?: string;
  sku: string;
  name: string | null;
  unit: string;
  pieces: string;
};

/** What assembly applies to an order: lines whose article has a released
 * BOM or that already have an assembly order. Null when assembly does not
 * apply or the person may not see assembly orders. */
export async function readOrderAssembly(
  orderId: string,
  lines: readonly OrderLine[],
  permissions: readonly string[],
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OrderAssemblyInfo | null> {
  if (!permissions.includes(assemblyGrants.read)) return null;
  const goods = lines.filter(
    (line): line is OrderLine & { id: string } =>
      !!line.id && line.unit === 'EA',
  );
  if (!goods.length) return null;
  const read = await orderAssemblies(orderId, headers, signal);
  if (read.kind !== 'ok') return { kind: 'failed' };
  const assemblies = read.value;
  const mayCreate = [assemblyGrants.create, assemblyGrants.stock].every(
    (grant) => permissions.includes(grant),
  );
  // Only a released BOM makes a line assembled; Manufacturing answers for
  // the order's articles in one read (manufacturing 1.8).
  const answer = await assemblableArticles(
    goods.map(({ sku }) => sku),
    headers,
    signal,
  );
  const assemblable =
    answer.kind === 'ok' ? answer.value : new Map<string, readonly string[]>();
  const shipments = mayCreate
    ? await readOrderShipments(orderId.toLowerCase(), headers, signal)
    : null;
  const result: AssemblyLine[] = [];
  for (const line of goods) {
    const lineId = line.id.toLowerCase();
    const own = assemblies.filter((order) => order.lineId === lineId);
    if (!own.length && !assemblable.has(line.sku)) continue;
    const building = own.reduce((sum, order) => sum + order.open, 0);
    // Inventory's outstanding pieces still include those in assembly.
    const stock =
      shipments?.kind === 'ok'
        ? shipments.value.lines.find(
            (entry) => entry.lineId.toLowerCase() === lineId,
          )
        : undefined;
    const toBuild = stock
      ? Math.max(0, Number(stock.outstanding) - building)
      : Math.max(
          0,
          Number(line.pieces) - own.reduce((sum, o) => sum + o.quantity, 0),
        );
    result.push({
      lineId,
      sku: line.sku,
      name: line.name,
      assemblies: own,
      toBuild,
      ordered: Number(line.pieces),
      surplus: Math.max(0, assembledPieces(own) - Number(line.pieces)),
      canCreate: mayCreate && assemblable.has(line.sku) && !!stock,
    });
  }
  return result.length ? { kind: 'ok', lines: result } : null;
}

/** Pieces built or planned; a cancelled assembly order builds nothing more. */
export const assembledPieces = (orders: readonly AssemblyOrder[]) =>
  orders.reduce(
    (sum, order) =>
      sum + (order.state === 'cancelled' ? order.completed : order.quantity),
    0,
  );

/** "1 of 2 finished" for an order line, or that it was cancelled. */
export function assemblySummary(
  t: (key: Message) => string,
  order: AssemblyOrder,
) {
  return order.state === 'cancelled'
    ? t(status('assembly', order.state).label)
    : t('assemblyProgress')
        .replace('{done}', String(order.completed))
        .replace('{total}', String(order.quantity));
}

// The assembly of a Sales order: each assembled line with its assembly
// orders, and "Create assembly" for what is still to build. Manufacturing
// and Inventory decide again when the person confirms.
@Component({
  selector: 'nabs-order-assembly',
  imports: [
    RecordIcon,
    RecordLink,
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    ReactiveFormsModule,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <section
      class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
      aria-labelledby="order-assembly"
    >
      <h2 class="mt-0 mb-3 text-base font-semibold" id="order-assembly">
        {{ t()('assemblySection') }}
      </h2>
      @if (info(); as current) {
        @if (current.kind === 'failed') {
          <nabs-feedback
            tone="error"
            [message]="t()('assemblyOrdersUnavailable')"
          />
          <button
            hlmBtn
            variant="outline"
            type="button"
            (click)="changed.emit(null)"
          >
            <nabs-action-icon action="retry" />
            {{ t()('assemblyRetry') }}
          </button>
        } @else {
          <ul class="m-0 grid list-none gap-3 p-0">
            @for (line of current.lines; track line.lineId) {
              <li class="grid gap-1.5">
                <span class="font-medium"
                  >{{ line.name ?? line.sku }}
                  <bdi class="font-mono text-xs text-muted-foreground"
                    ><nabs-record-link kind="article" [ref]="line.sku">{{
                      line.sku
                    }}</nabs-record-link></bdi
                  ></span
                >
                @for (order of line.assemblies; track order.id) {
                  <span class="flex flex-wrap items-center gap-2">
                    <a
                      [routerLink]="[assemblyRoute, order.id]"
                      [queryParams]="scopeQuery()"
                      ><nabs-record-icon
                        class="me-1.5 align-[-0.15em]"
                        kind="assembly-order"
                      />{{ order.number }}</a
                    >
                    <nabs-status-label
                      [tone]="
                        order.state === 'completed' ? 'success' : 'neutral'
                      "
                      [icon]="assemblyIcon(order.state)"
                      >{{ t()(state(order)) }}</nabs-status-label
                    >
                    <span>{{ progress(order) }}</span>
                  </span>
                }
                @if (line.surplus > 0) {
                  <span class="flex flex-wrap items-center gap-2">
                    <nabs-status-label tone="warning" icon="attention">{{
                      t()('assemblyOrderChanged')
                    }}</nabs-status-label>
                    <span>{{
                      t()('assemblySurplus')
                        .replace('{ordered}', line.ordered.toString())
                        .replace('{count}', line.surplus.toString())
                    }}</span>
                  </span>
                }
                @if (line.toBuild > 0) {
                  <span class="flex flex-wrap items-center gap-2">
                    <span class="text-muted-foreground">{{
                      t()('assemblyToBuild').replace(
                        '{count}',
                        line.toBuild.toString()
                      )
                    }}</span>
                    @if (line.canCreate && orderNumber()) {
                      <button
                        hlmBtn
                        type="button"
                        [variant]="primary() ? 'default' : 'outline'"
                        aria-haspopup="dialog"
                        (click)="create(line.lineId)"
                      >
                        <nabs-action-icon action="assemble" />
                        {{ t()('assemblyCreate') }}
                      </button>
                    }
                  </span>
                }
              </li>
            }
          </ul>
        }
      }
      <nabs-feedback
        [tone]="notice()?.tone ?? 'neutral'"
        [message]="notice()?.text ?? ''"
      />
    </section>
    <hlm-dialog #dialog (closed)="closed()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()('assemblyCreate') }}</h2>
          <p hlmDialogDescription>{{ createHelp() }}</p>
        </hlm-dialog-header>
        <form
          id="order-assembly-create"
          class="grid gap-3"
          (submit)="$event.preventDefault(); submit()"
        >
          <div class="grid gap-1.5 sm:max-w-48">
            <label hlmLabel for="order-assembly-quantity">{{
              t()('assemblyCreateQuantity')
            }}</label>
            <input
              hlmInput
              id="order-assembly-quantity"
              inputmode="numeric"
              autocomplete="off"
              [formControl]="quantity"
            />
          </div>
          <nabs-feedback
            [tone]="dialogNotice() ? 'error' : 'neutral'"
            [message]="dialogNotice() ?? (busy() ? t()('busy') : '')"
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
            form="order-assembly-create"
            [disabled]="busy()"
          >
            <nabs-action-icon action="assemble" />
            {{ t()('assemblyCreate') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class OrderAssembly {
  protected readonly assemblyIcon = (state: string) =>
    status('assembly', state).icon;
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  readonly info = input.required<OrderAssemblyInfo>();
  readonly orderId = input.required<string>();
  readonly orderNumber = input<string | null>(null);
  /** "Create assembly" is the order's next step. */
  readonly primary = input(false);
  /** What the person's last command did, kept by the order page while it
   * reads the order again. */
  readonly notice = input<AssemblyNotice | null>(null);
  /** An assembly order was created or refused; read the order again. */
  readonly changed = output<AssemblyNotice | null>();
  protected readonly assemblyRoute = assemblyOrdersRoute;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly dialog = viewChild<HlmDialog>('dialog');
  protected readonly quantity = new FormControl('', { nonNullable: true });
  protected readonly busy = signal(false);
  protected readonly dialogNotice = signal<string | null>(null);
  private readonly target = signal<AssemblyLine | null>(null);
  // The same command ID while the person retries one decision.
  private command: { key: string; id: string } | null = null;
  private readonly abort = new AbortController();
  protected readonly createHelp = computed(() => {
    const line = this.target();
    return line
      ? this.t()('assemblyCreateHelp')
          .replace('{article}', line.name ?? line.sku)
          .replace('{order}', this.orderNumber() ?? '')
      : '';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.abort.abort());
  }

  protected state(order: AssemblyOrder) {
    return status('assembly', order.state).label;
  }
  protected progress(order: AssemblyOrder) {
    return this.t()('assemblyProgress')
      .replace('{done}', String(order.completed))
      .replace('{total}', String(order.quantity));
  }

  /** Opens "Create assembly" for the line, or the first line that has
   * pieces to assemble. */
  create(lineId?: string) {
    const info = this.info();
    if (info.kind !== 'ok') return;
    const line = info.lines.find(
      (entry) =>
        entry.canCreate &&
        entry.toBuild > 0 &&
        (!lineId || entry.lineId === lineId),
    );
    if (!line) return;
    this.target.set(line);
    this.quantity.setValue(String(line.toBuild));
    this.dialogNotice.set(null);
    this.dialog()?.open();
  }

  protected closed() {
    if (!this.busy()) this.target.set(null);
  }

  protected async submit() {
    const line = this.target();
    if (!line || this.busy()) return;
    const value = this.quantity.value.trim();
    const count = /^[1-9][0-9]{0,6}$/.test(value) ? Number(value) : 0;
    if (!count || count > line.toBuild) {
      this.dialogNotice.set(
        this.t()('assemblyFinishInvalid').replace(
          '{open}',
          String(line.toBuild),
        ),
      );
      return;
    }
    const key = JSON.stringify([line.lineId, count]);
    if (this.command?.key !== key)
      this.command = { key, id: crypto.randomUUID() };
    this.busy.set(true);
    this.dialogNotice.set(null);
    const result = await createAssemblyOrder(
      {
        id: this.command.id,
        salesOrderId: this.orderId(),
        lineId: line.lineId,
        quantity: count,
      },
      this.api.requestHeaders(),
      this.abort.signal,
    );
    if (this.abort.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.command = null;
      this.dialog()?.close();
      this.changed.emit({
        text: this.t()('assemblyCreated').replace(
          '{number}',
          result.value.number,
        ),
        tone: 'success',
      });
      return;
    }
    if (result.kind !== 'unknown') this.command = null;
    if (result.kind === 'conflict' && result.problem === 'assembly_off') {
      this.dialog()?.close();
      this.changed.emit({ text: this.t()('assemblyOff'), tone: 'error' });
      return;
    }
    if (
      result.kind === 'conflict' &&
      result.problem !== 'assembly_order_exists'
    ) {
      this.dialog()?.close();
      this.changed.emit({ text: this.t()('assemblyNoneLeft'), tone: 'error' });
      return;
    }
    this.dialogNotice.set(
      this.t()(
        result.kind === 'denied'
          ? 'assemblyWriteDenied'
          : result.problem === 'no_released_bom'
            ? 'assemblyNoBom'
            : result.kind === 'unknown'
              ? 'assemblyWriteUnknown'
              : 'assemblyNoneLeft',
      ),
    );
  }
}
