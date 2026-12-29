import {
  Component,
  computed,
  DestroyRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { copyCalculation } from './calculation-list-api';
import type { PartnerReference } from './partner-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { refusalText } from './refusal';
import { SalesCustomerSearch } from './sales-customer-search';
import type { Quotation } from './sales-quotation-api';
import { Feedback } from './ui';
import { Values } from './values';

/** What a copy starts from. */
export interface CopySource {
  quotationId: string;
  version: number;
  subject: string | null;
  /** The source is a template: a calculation starts from it. */
  template?: boolean;
}

/** What the copy becomes, and what the dialog says about it. */
const words = {
  copy: { title: 'calcCopy', help: 'calcCopyHelp', confirm: 'calcCopyConfirm' },
  start: {
    title: 'calculationStart',
    help: 'calculationStartHelp',
    confirm: 'calculationStart',
  },
  template: {
    title: 'calculationSaveTemplate',
    help: 'calculationSaveTemplateHelp',
    confirm: 'calculationSaveTemplate',
  },
} satisfies Record<string, Record<'title' | 'help' | 'confirm', Message>>;

/** Copies a calculation into a new one; its customer may wait. */
@Component({
  selector: 'nabs-calculation-copy-dialog',
  imports: [
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    ReactiveFormsModule,
    SalesCustomerSearch,
  ],
  template: `
    <hlm-dialog>
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-md"
        [closeLabel]="t()('shellClose')"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ t()(words().title) }}</h2>
          <p hlmDialogDescription>{{ t()(words().help) }}</p>
        </hlm-dialog-header>
        @if (!asTemplate()) {
          <nabs-sales-customer-search
            fieldId="calculation-copy-customer"
            [label]="t()('calcCopyCustomer')"
            [initial]="customer()"
            [creatable]="true"
            (selected)="customer.set($event)"
            (cleared)="customer.set(null)"
          />
        }
        <div class="grid gap-2">
          <label hlmLabel for="calculation-copy-subject">{{
            t()(asTemplate() ? 'calculationTemplateName' : 'quotationSubject')
          }}</label>
          <input
            hlmInput
            id="calculation-copy-subject"
            [formControl]="subject"
            maxlength="80"
            [placeholder]="customer() || asTemplate() ? '' : fallback()"
            autocomplete="off"
          />
        </div>
        <nabs-feedback tone="error" [message]="notice() ?? ''" />
        <hlm-dialog-footer>
          <button hlmBtn type="button" variant="outline" (click)="ctx.close()">
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
          <button hlmBtn type="button" [disabled]="busy()" (click)="copy()">
            <nabs-action-icon [action]="asTemplate() ? 'save' : 'copy'" />
            {{ t()(words().confirm) }}
          </button>
        </hlm-dialog-footer>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class CalculationCopyDialog {
  readonly copied = output<Quotation>();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  private readonly dialog = viewChild(HlmDialog);
  private readonly lifetime = new AbortController();
  protected readonly customer = signal<PartnerReference | null>(null);
  protected readonly subject = new FormControl('', { nonNullable: true });
  protected readonly notice = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly asTemplate = signal(false);
  private readonly fromTemplate = signal(false);
  protected readonly words = computed(
    () =>
      words[
        this.asTemplate() ? 'template' : this.fromTemplate() ? 'start' : 'copy'
      ],
  );
  private source?: CopySource;
  private target = '';
  /** Without a customer the subject is what tells the copy apart. */
  protected readonly fallback = computed(() =>
    this.t()('quotationDefaultSubject').replace(
      '{date}',
      this.format().date(new Date().toLocaleDateString('sv')),
    ),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  open(source: CopySource, asTemplate = false) {
    this.source = source;
    this.asTemplate.set(asTemplate);
    this.fromTemplate.set(!!source.template);
    // One ID per opened dialog: a repeated click makes one copy.
    this.target = crypto.randomUUID();
    this.customer.set(null);
    this.subject.setValue(source.subject ?? '');
    this.notice.set(null);
    this.dialog()?.open();
  }

  protected async copy() {
    if (!this.source || this.busy()) return;
    const template = this.asTemplate();
    const typed = this.subject.value.trim();
    if (template && !typed) {
      this.notice.set(this.t()('calculationTemplateNameMissing'));
      return;
    }
    this.busy.set(true);
    this.notice.set(null);
    const customer = this.customer()?.id;
    const { signal } = this.lifetime;
    const result = await copyCalculation(
      this.source,
      {
        quotation: this.target,
        customer,
        subject: typed || (customer ? undefined : this.fallback()),
        template,
      },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.dialog()?.close();
      this.copied.emit(result.value);
      return;
    }
    this.notice.set(
      refusalText(this.t(), result.refusal) ??
        this.t()(
          result.kind === 'denied' ? 'calcWriteDenied' : 'calcWriteUnknown',
        ),
    );
  }
}
