import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationStart, Router } from '@angular/router';
import { ArticleApi, type Article } from './article-api';
import { parseArticleContinuation, type ArticleQuery } from './article-query';
import {
  articleSearchEvidence,
  articleSearchPath,
  decodeArticleMatches,
} from './article-search-api';
import { ArticleSearchEvidence } from './article-search-evidence';
import { readBoundedJson } from './bounded-json';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback, PageHeading } from './ui';
import { WorkspaceGoalNavigation } from './workspace-goal-navigation';

const continuationLifetime = 120_000;

interface Continuation {
  candidates: readonly Article[];
  expiresAt: number;
  elapsedDeadline: number;
  scope: ReturnType<ArticleApi['scopedContext']>;
}

@Component({
  imports: [
    HlmLabel,
    HlmInput,
    HlmButton,
    HlmNativeSelectImports,
    RequiredFields,
    ActionIcon,
    Feedback,
    PageHeading,
    ReactiveFormsModule,
    ArticleSearchEvidence,
  ],
  template: `
    <nabs-page-heading [title]="t()(searchLabel)" />
    @if (allowed()) {
      <section class="card form-width">
        <h2 #resultHeading tabindex="-1">{{ t()('articleSearchResults') }}</h2>
        <nabs-feedback [message]="t()(notice())" />
        <nabs-article-search-evidence
          [matches]="matches()"
          [hasMore]="hasMore()"
          [filter]="interpreted()"
          [scopeLabel]="scopeLabel()"
        />
        @if (continuation(); as origin) {
          <section
            #continuationPanel
            aria-labelledby="article-continuation-heading"
            (keydown.escape)="clearContinuation()"
          >
            <h2 id="article-continuation-heading">
              {{ t()('articleContinuationOrigin') }}: {{ interpreted()?.value }}
            </h2>
            <form (submit)="$event.preventDefault(); continueWithPhrase()">
              <label
                hlmLabel
                class="mt-3 mb-1 first:mt-0"
                for="article-follow-up"
                >{{ t()('articleFollowUp') }}</label
              >
              <input
                hlmInput
                id="article-follow-up"
                [formControl]="followUp"
                maxlength="64"
                autocomplete="off"
                aria-describedby="article-follow-up-hint"
              />
              <small id="article-follow-up-hint">{{
                t()('articleFollowUpHint')
              }}</small>
              <div class="actions">
                <button hlmBtn type="submit">
                  <nabs-action-icon action="confirm" />
                  {{ t()('articleFollowUpSubmit') }}
                </button>
              </div>
            </form>
            <form (submit)="$event.preventDefault(); narrow(selection.value)">
              <label
                hlmLabel
                class="mt-3 mb-1 first:mt-0"
                for="article-sku-selection"
                >{{ t()('articleSelectSku') }}</label
              >
              <hlm-native-select
                selectId="article-sku-selection"
                [formControl]="selection"
              >
                <option hlmNativeSelectOption value="">
                  {{ t()('articleSelectPlaceholder') }}
                </option>
                @for (article of origin.candidates; track article.id) {
                  <option hlmNativeSelectOption [value]="article.sku">
                    {{ article.sku }}
                  </option>
                }
              </hlm-native-select>
              <div class="actions">
                <button hlmBtn type="submit" [disabled]="!selection.value">
                  <nabs-action-icon action="choose" />
                  {{ t()('articleSelectionSubmit') }}
                </button>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  (click)="clearContinuation()"
                >
                  <nabs-action-icon action="reset" />
                  {{ t()('articleContinuationClear') }}
                </button>
              </div>
            </form>
            @if (confirmed(); as article) {
              <p>{{ t()('revision') }}: {{ article.revision }}</p>
            }
          </section>
        }
      </section>
    } @else {
      <p role="status">{{ t()('articleSearchDenied') }}</p>
    }
  `,
})
export class ArticleSearch {
  private readonly api = inject(ArticleApi);
  private readonly data = inject(ActivatedRoute).snapshot.data;
  readonly searchLabel =
    this.data['exactName'] === true ? 'articleNameSearch' : 'articleSearch';
  readonly t = inject(Preferences).t;
  readonly followUp = new FormControl('', { nonNullable: true });
  readonly selection = new FormControl('', { nonNullable: true });
  readonly allowed = this.api.canSearchArticles;
  readonly scopeLabel = computed(() => {
    const grant = this.api.grant();
    return grant ? this.api.scopeLabel(grant) : '';
  });
  readonly interpreted = signal<ArticleQuery | null>(null);
  readonly matches = signal<Article[]>([]);
  readonly hasMore = signal(false);
  private readonly readyNotice = 'articleSearchUseWorkspace';
  readonly notice = signal<Message>(this.readyNotice);
  readonly continuation = signal<Continuation | null>(null);
  readonly confirmed = computed(() =>
    this.notice() === 'articleContinuationConfirmed' ? this.matches()[0] : null,
  );
  private readonly resultHeading =
    viewChild<ElementRef<HTMLHeadingElement>>('resultHeading');
  private readonly continuationPanel =
    viewChild<ElementRef<HTMLElement>>('continuationPanel');
  private scope = this.api.scopedContext();
  private access = this.allowed();
  private expiryTimer?: ReturnType<typeof setTimeout>;
  private pending?: AbortController;

  constructor() {
    const navigation = inject(WorkspaceGoalNavigation);
    effect(() => this.syncAccess());
    navigation.articleQueryEdited.pipe(takeUntilDestroyed()).subscribe(() => {
      this.resetAnswer();
    });
    this.followUp.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.cancelNarrowing();
    });
    this.selection.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.cancelNarrowing();
    });
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationStart) this.resetAnswer();
      });
    navigation.incoming.pipe(takeUntilDestroyed()).subscribe((goal) => {
      if (goal?.kind !== 'article') return;
      this.syncAccess();
      void this.searchFilter(goal.filter);
    });
    inject(DestroyRef).onDestroy(() => {
      this.pending?.abort();
      clearTimeout(this.expiryTimer);
    });
  }

  private syncAccess() {
    const scope = this.api.scopedContext();
    const access = this.allowed();
    if (this.scope === scope && this.access === access) return;
    this.scope = scope;
    this.access = access;
    untracked(() => this.resetAnswer());
  }

  private resetAnswer(notice: Message = this.readyNotice) {
    this.pending?.abort();
    this.pending = undefined;
    clearTimeout(this.expiryTimer);
    this.continuation.set(null);
    this.followUp.reset('', { emitEvent: false });
    this.selection.reset('', { emitEvent: false });
    this.matches.set([]);
    this.hasMore.set(false);
    this.interpreted.set(null);
    this.notice.set(notice);
  }

  clearContinuation() {
    this.closeContinuation(this.readyNotice);
  }

  private closeContinuation(notice: Message) {
    const restoreFocus = this.continuationPanel()?.nativeElement.contains(
      document.activeElement,
    );
    this.resetAnswer(notice);
    if (restoreFocus) this.resultHeading()?.nativeElement.focus();
  }

  private cancelNarrowing() {
    if (!this.continuation()) return;
    this.pending?.abort();
    this.pending = undefined;
    if (this.confirmed()) this.matches.set([]);
    this.notice.set('articleContinuationChoose');
  }

  continueWithPhrase() {
    return this.narrow(parseArticleContinuation(this.followUp.value));
  }

  async narrow(sku: string | null) {
    this.syncAccess();
    const origin = this.continuation();
    if (!origin || !this.api.credentialStillCurrent()) return;
    const expired = () =>
      Date.now() >= origin.expiresAt ||
      performance.now() >= origin.elapsedDeadline;
    if (expired()) {
      this.closeContinuation('articleContinuationExpired');
      return;
    }
    this.cancelNarrowing();
    const candidate = origin.candidates.find((article) => article.sku === sku);
    if (!candidate) {
      this.notice.set(
        sku ? 'articleContinuationUnshown' : 'articleContinuationUnsupported',
      );
      return;
    }
    const controller = new AbortController();
    this.pending = controller;
    this.matches.set([]);
    this.hasMore.set(false);
    this.notice.set('articleContinuationPending');

    const result = await this.api.get(candidate.id, controller.signal);
    if (
      !this.isCurrent(controller, origin.scope) ||
      this.continuation() !== origin
    )
      return;
    if (expired()) {
      this.closeContinuation('articleContinuationExpired');
      return;
    }
    this.pending = undefined;
    if ('error' in result) {
      if (result.error === 'denied')
        this.closeContinuation('articleSearchDenied');
      else if (
        result.error === 'missing' ||
        result.error === 'articleIdentityMismatch'
      )
        this.closeContinuation('articleContinuationStale');
      else this.notice.set('articleSearchUnavailable');
      return;
    }
    const { article } = result;
    if (
      article.id !== candidate.id ||
      article.sku !== candidate.sku ||
      article.name !== candidate.name ||
      article.revision !== candidate.revision
    ) {
      this.closeContinuation('articleContinuationStale');
      return;
    }
    this.matches.set([article]);
    this.notice.set('articleContinuationConfirmed');
  }

  private isCurrent(controller: AbortController, scope: Continuation['scope']) {
    return (
      this.pending === controller &&
      !controller.signal.aborted &&
      this.allowed() &&
      this.api.credentialStillCurrent() &&
      this.api.scopedContext() === scope
    );
  }

  private async searchFilter(filter: ArticleQuery) {
    this.resetAnswer();
    if (!this.allowed() || !this.api.credentialStillCurrent()) return;
    const controller = new AbortController();
    this.pending = controller;
    const context = this.api.scopedContext();
    const headers = this.api.requestHeaders();
    const current = () => this.isCurrent(controller, context);
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(15000),
    ]);
    const options = {
      headers,
      cache: 'no-store',
      redirect: 'error',
      signal,
    } as const;
    this.interpreted.set(filter);
    this.notice.set('articleSearchPending');
    try {
      const probe = await fetch(articleSearchPath(filter.kind), {
        ...options,
        method: 'HEAD',
      });
      if (!current()) return;
      if (probe.status !== 204) {
        this.fail(probe.status);
        return;
      }
      const response = await fetch(articleSearchEvidence(filter), options);
      if (!current()) return;
      if (response.status === 404 && filter.kind === 'sku') {
        this.notice.set('articleSearchEmpty');
        return;
      }
      if (response.status !== 200) {
        this.fail(response.status);
        return;
      }
      const value = await readBoundedJson(response);
      if (!current()) return;
      const result = decodeArticleMatches(value, filter);
      if (!result) throw new Error('Invalid Article search response');
      this.matches.set(result.matches);
      this.hasMore.set(result.hasMore);
      if (result.matches.length > 1) {
        this.continuation.set({
          candidates: result.matches,
          expiresAt: Date.now() + continuationLifetime,
          elapsedDeadline: performance.now() + continuationLifetime,
          scope: context,
        });
        this.expiryTimer = setTimeout(
          () => this.closeContinuation('articleContinuationExpired'),
          continuationLifetime,
        );
      }
      this.notice.set(
        this.continuation()
          ? 'articleContinuationChoose'
          : this.matches().length
            ? 'articleSearchFound'
            : 'articleSearchEmpty',
      );
    } catch {
      if (current()) this.notice.set('articleSearchUnavailable');
    } finally {
      if (this.pending === controller) this.pending = undefined;
    }
  }

  private fail(status: number) {
    if (status === 401 || status === 403) {
      this.interpreted.set(null);
      this.notice.set('articleSearchDenied');
    } else {
      this.notice.set('articleSearchUnavailable');
    }
  }
}
