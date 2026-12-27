import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { Router, RouterLink, type Params } from '@angular/router';
import type { Article } from './article-api';
import { BomArticlePicker } from './bom-article-picker';
import { createDraft } from './bom-authoring-api';
import { bomExplorerRoute, type BomOwner } from './bom-explorer-api';
import { draftRevision, type RevisionPin } from './bom-pin';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback } from './ui';

@Component({
  selector: 'nabs-bom-draft-create',
  imports: [HlmButton, ActionIcon, BomArticlePicker, Feedback, RouterLink],
  template: `
    @if (source(); as pin) {
      <p>{{ t()('bomBasedOn') }} {{ pin.revision }}</p>
    } @else {
      <nabs-bom-article-picker
        fieldId="draft-output"
        [article]="article()"
        [connect]="connect()"
        [disabled]="busy()"
        (selected)="choose($event)"
      />
      @if (article(); as output) {
        <p>{{ output.sku }} · {{ output.name }}</p>
      }
    }
    <form class="stack" (submit)="$event.preventDefault(); save()">
      <div class="flex flex-wrap items-center gap-2">
        <button
          hlmBtn
          type="submit"
          [disabled]="busy() || !!attempt() || (!source() && !article())"
        >
          <nabs-action-icon action="create" />
          {{ t()('bomCreateDraft') }}
        </button>
      </div>
    </form>
    @if (notice(); as message) {
      <nabs-feedback [message]="t()(message)" />
    }
    @if (attempt(); as sku) {
      <a [routerLink]="[base, sku, draft]" [queryParams]="scope()">{{
        t()('bomOpenDraft').replace('{sku}', sku)
      }}</a>
    }
  `,
  styleUrl: './record-new.css',
  styles: `
    :host {
      display: grid;
      gap: var(--space-3);
      max-inline-size: 42rem;
    }
  `,
})
export class BomDraftCreate {
  readonly source = input<RevisionPin>();
  readonly connect = input.required<(signal: AbortSignal) => BomOwner>();
  readonly scope = input<Params>();
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  protected readonly base = bomExplorerRoute;
  protected readonly article = signal<Article | null>(null);
  protected readonly draft = draftRevision;
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly attempt = signal<string | null>(null);
  private readonly active = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.active.abort());
  }

  protected choose(article: Article | null) {
    this.article.set(article);
    this.attempt.set(null);
    this.notice.set(null);
  }

  protected async save() {
    if (this.busy() || this.attempt()) return;
    const source = this.source();
    const sku = source?.sku ?? this.article()?.sku;
    if (!sku) {
      this.notice.set('bomInvalidNewDraft');
      return;
    }
    const owner = this.connect()(this.active.signal);
    if (!owner.current()) return;
    this.busy.set(true);
    this.notice.set('busy');
    const result = await createDraft(owner, sku, source?.revision);
    if (!owner.current()) return;
    this.busy.set(false);
    if ('value' in result) {
      await this.router.navigate([this.base, sku, draftRevision], {
        queryParams: this.scope(),
      });
    } else {
      if (result.message === 'bomUnknown' || result.code === 'draft_exists')
        this.attempt.set(sku);
      this.notice.set(
        result.code === 'draft_exists' ? 'bomDraftExists' : result.message,
      );
    }
  }
}
