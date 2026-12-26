import {
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import type { OwnerFailure, OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { refusalText, type Refusal } from './refusal';
import {
  createInternalOrder,
  salesOrdersRoute,
  type SalesOrder,
} from './sales-api';
import { Feedback } from './ui';

const failures = {
  denied: 'salesWriteDenied',
  missing: 'internalOrderFailed',
  conflict: 'internalOrderFailed',
  invalid: 'internalOrderInvalid',
  unknown: 'internalOrderFailed',
} as const satisfies Record<OwnerFailure<OwnerWrite<unknown>>, Message>;

/** An order of the company for itself, such as a development project: a name,
 * and it collects hours and purchases. */
@Component({
  selector: 'nabs-internal-order-new',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmDialogImports,
    HlmInput,
    HlmLabel,
    ReactiveFormsModule,
  ],
  host: { class: 'contents' },
  template: `
    <hlm-dialog>
      <button hlmDialogTrigger hlmBtn variant="outline" type="button">
        <nabs-action-icon action="create" />
        {{ t()('orderInternal') }}
      </button>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()('internalOrderNew') }}</h2>
          <p hlmDialogDescription>{{ t()('internalOrderHelp') }}</p>
        </hlm-dialog-header>
        <form
          id="internal-order-form"
          class="grid gap-1.5"
          (submit)="$event.preventDefault(); create()"
        >
          <label hlmLabel for="internal-order-title">{{
            t()('internalOrderTitle')
          }}</label>
          <input
            hlmInput
            id="internal-order-title"
            autocomplete="off"
            maxlength="120"
            [formControl]="title"
          />
        </form>
        <nabs-feedback tone="error" [message]="message()" />
        <hlm-dialog-footer>
          <button
            hlmBtn
            type="submit"
            form="internal-order-form"
            [disabled]="busy()"
          >
            <nabs-action-icon action="create" />
            {{ t()('internalOrderCreate') }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class InternalOrderNew {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  private readonly dialog = viewChild.required(HlmDialog);
  protected readonly title = new FormControl('', { nonNullable: true });
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  private readonly controller = new AbortController();
  /** The same name is the same command, also after a lost answer. */
  private command: { title: string; id: string } | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
  }

  protected async create() {
    const title = this.title.value.trim();
    if (this.busy()) return;
    if (!title) {
      this.message.set(this.t()('internalOrderInvalid'));
      return;
    }
    if (this.command?.title !== title)
      this.command = { title, id: crypto.randomUUID() };
    this.busy.set(true);
    this.message.set('');
    const { signal } = this.controller;
    const made = await createInternalOrder(
      this.command.id,
      title,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (made.kind === 'ok') return this.open(made.value);
    this.message.set(this.failure(failures[made.kind], made.refusal));
  }

  private failure(key: Message, refusal: Refusal | null | undefined) {
    return refusalText(this.t(), refusal) || this.t()(key);
  }

  private open(order: SalesOrder) {
    this.dialog().close();
    void this.router.navigate([salesOrdersRoute, order.id], {
      queryParams: recordScopeQuery(this.api.grant()),
    });
  }
}
