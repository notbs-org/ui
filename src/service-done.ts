import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import type { SalesOrder } from './sales-api';
import {
  amendSalesOrder,
  markServiceDone,
  salesOrderChangeGrant,
} from './sales-order-command-api';
import { shownDecimal, typedDecimal } from './typed-number';
import { Feedback } from './ui';
import { Values } from './values';
import { WorkingTime } from './working-time';
import { readWorkOnRecord } from './working-time-api';

const failures: Record<
  'denied' | 'missing' | 'refused' | 'unavailable',
  Message
> = {
  denied: 'serviceDoneDenied',
  missing: 'salesOrderMissing',
  refused: 'serviceDoneRefused',
  unavailable: 'serviceDoneFailed',
};

export interface OpenService {
  lineId: string;
  name: string;
  quantity: string;
  unit: string;
}

/** Marks one service done. Sold by the hour, it asks first how many hours go
 * on the invoice, starting with the ones recorded on the order. */
@Component({
  selector: 'nabs-service-done',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmInput,
    HlmLabel,
    HlmPopoverImports,
    ReactiveFormsModule,
  ],
  template: `
    @if (asksHours()) {
      <hlm-popover align="end" sideOffset="6">
        <button
          hlmBtn
          hlmPopoverTrigger
          size="sm"
          variant="outline"
          type="button"
          [disabled]="busy()"
          [attr.aria-label]="t()('serviceMarkDone') + ': ' + line().name"
          (click)="start()"
        >
          <nabs-action-icon action="confirm" />
          {{ t()('serviceMarkDone') }}
        </button>
        <form
          hlmPopoverContent
          *hlmPopoverPortal="let ctx"
          class="grid w-72 gap-3"
          [attr.aria-label]="t()('serviceMarkDone')"
          (submit)="$event.preventDefault(); finish()"
        >
          <div class="grid gap-1.5">
            <label hlmLabel [for]="'service-hours-' + line().lineId">{{
              t()('serviceHoursToBill')
            }}</label>
            <input
              hlmInput
              [id]="'service-hours-' + line().lineId"
              [attr.aria-describedby]="
                'service-hours-' + line().lineId + '-hint'
              "
              inputmode="decimal"
              autocomplete="off"
              maxlength="9"
              [formControl]="hours"
            />
            <small
              class="text-muted-foreground"
              [id]="'service-hours-' + line().lineId + '-hint'"
              >{{ hint() }}</small
            >
          </div>
          <button hlmBtn size="sm" type="submit" [disabled]="busy()">
            <nabs-action-icon action="confirm" />
            {{ t()('serviceMarkDone') }}
          </button>
          @if (failure(); as message) {
            <nabs-feedback tone="error" [message]="t()(message)" />
          }
        </form>
      </hlm-popover>
    } @else {
      <button
        hlmBtn
        size="sm"
        variant="outline"
        type="button"
        [disabled]="busy()"
        [attr.aria-label]="t()('serviceMarkDone') + ': ' + line().name"
        (click)="finish()"
      >
        <nabs-action-icon action="confirm" />
        {{ t()('serviceMarkDone') }}
      </button>
      @if (failure(); as message) {
        <nabs-feedback tone="error" [message]="t()(message)" />
      }
    }
  `,
})
export class ServiceDone {
  private readonly api = inject(ArticleApi);
  private readonly work = inject(WorkingTime);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly format = inject(Values).format;
  readonly order = input.required<{
    id: string;
    status: SalesOrder['status'];
    revision?: number;
    orderNumber?: string | null;
  }>();
  readonly line = input.required<OpenService>();
  /** The order's only work by the hour: the hours recorded belong to it. */
  readonly alone = input(false);
  readonly changed = output<SalesOrder>();
  protected readonly busy = signal(false);
  protected readonly failure = signal<Message | null>(null);
  protected readonly hours = new FormControl('', { nonNullable: true });
  private readonly recorded = signal<string | null>(null);
  private controller = new AbortController();

  protected readonly asksHours = computed(
    () =>
      this.line().unit === 'H' &&
      this.order().revision !== undefined &&
      !!this.api.grant()?.permissions.includes(salesOrderChangeGrant),
  );
  protected readonly hint = computed(() => {
    const said = (key: Message, hours: string) =>
      this.t()(key).replace('{hours}', this.format().quantity(hours, 'H'));
    const recorded = this.recorded();
    return [
      ...(recorded
        ? [
            said(
              this.alone()
                ? 'serviceHoursRecorded'
                : 'serviceHoursRecordedOrder',
              recorded,
            ),
          ]
        : []),
      said('serviceHoursOrdered', this.line().quantity),
    ].join(' · ');
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
  }

  private german() {
    return this.preferences.locale() === 'de';
  }

  protected start() {
    this.failure.set(null);
    this.recorded.set(null);
    // Ordered is not worked: only the person knows, or the hours recorded for this alone.
    this.hours.reset();
    if (!this.work.available()) return;
    const { signal } = this.next();
    void readWorkOnRecord('sales_order', this.order().id, {
      headers: this.api.requestHeaders(),
      signal,
    }).then((read) => {
      if (signal.aborted || read.kind !== 'ok' || !read.value.minutes) return;
      const hours = String(Math.round((read.value.minutes / 60) * 100) / 100);
      this.recorded.set(hours);
      if (this.alone() && this.hours.pristine)
        this.hours.setValue(shownDecimal(hours, this.german()));
    });
  }

  private next() {
    this.controller.abort();
    return (this.controller = new AbortController());
  }

  protected async finish() {
    if (this.busy()) return;
    const { signal } = this.next();
    this.failure.set(null);
    this.busy.set(true);
    const failure = await this.save(signal);
    if (signal.aborted) return;
    this.busy.set(false);
    this.failure.set(failure);
  }

  private async save(signal: AbortSignal): Promise<Message | null> {
    const { id, status, revision, orderNumber } = this.order();
    const { lineId, quantity } = this.line();
    const headers = this.api.requestHeaders();
    if (this.asksHours() && revision !== undefined) {
      const value = typedDecimal(this.hours.value, this.german(), 2);
      if (!value || Number(value) <= 0 || Number(value) > 1000)
        return 'serviceHoursInvalid';
      if (Number(value) !== Number(quantity)) {
        const amended = await amendSalesOrder(
          { id, revision, status },
          crypto.randomUUID(),
          { hours: [{ id: lineId, quantity: { value, unit: 'H' } }] },
          headers,
          signal,
        );
        if (amended.kind !== 'saved')
          return amended.kind === 'stale'
            ? 'salesOrderCommandStale'
            : 'serviceHoursFailed';
      }
    }
    const done = await markServiceDone(
      id,
      lineId,
      orderNumber,
      headers,
      signal,
    );
    if (done.kind !== 'saved') return failures[done.kind];
    this.changed.emit(done.order);
    return null;
  }
}
