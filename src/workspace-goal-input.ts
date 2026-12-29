import { orderPurchasingGrants } from './order-purchasing-api';
import { bomReadGrant } from './bom-explorer-api';
import { documentReadGrant } from './documents-api';
import { tagQuery } from './tag-values';
import { readTaggedHits, type TaggedHit } from './tag-search';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  TemplateRef,
  afterRenderEffect,
} from '@angular/core';
import { RequiredFields } from './required-fields';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmKbdImports } from '@spartan-ng/helm/kbd';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmCommandImports } from '@spartan-ng/helm/command';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { BrnCommand } from '@spartan-ng/brain/command';
import type { BrnDialogState } from '@spartan-ng/brain/dialog';
import { Overlay } from '@angular/cdk/overlay';
import {
  NavigationEnd,
  NavigationStart,
  Router,
  RouterLink,
} from '@angular/router';
import {
  LucideArrowLeft,
  LucideChevronRight,
  LucideCornerDownLeft,
  LucideFilter,
  LucideListChecks,
  LucidePaperclip,
  LucideRotateCcw,
  LucideSearch,
  LucideShieldCheck,
  LucideSparkles,
  LucideX,
} from '@lucide/angular';
import { filter, map, startWith } from 'rxjs';
import { ArticleApi } from './article-api';
import { type CatalogArticle, readArticleCatalog } from './article-catalog-api';
import { lifecycleLabels } from './article-pim';
import { bomExplorerRoute } from './bom-explorer-api';
import {
  listPartners,
  partnerSearchQuery,
  partnersRoute,
  type PartnerReference,
} from './partner-api';
import { SearchCenter } from './search-center';
import { AssistantPanel } from './assistant-panel';
import { exactArticleName } from './article-query';
import { BrowserIdentity } from './browser-identity';
import type { Message } from './messages';
import {
  classificationRoute,
  listClassification,
  resolveClassification,
  validClassificationName,
  type ClassificationCandidate,
} from './article-classification-api';
import { PageSearch } from './page-search';
import type { ModuleManifest } from './navigation';
import { flowsRoute } from './flows';
import { menuPages, SearchHabits, searchDestinations } from './search-habits';
import { SearchRanking } from './search-ranking';
import { Values } from './values';
import { Preferences } from './preferences';
import { recordLinkScope, recordScopeQuery } from './record-links';
import {
  inboundMailRoute,
  mailGrants,
  searchMails,
  type MailHit,
} from './mail-api';
import {
  readRecordHits,
  recordNumberQuery,
  recordNumberTitles,
  type RecordHit,
} from './record-number-search';
import { quotationGrants } from './sales-quotation-api';
import { ArticleKindIcon } from './article-kind';
import { RecordIcon } from './record-icon';
import { WorkspaceAttentionFeed } from './workspace-attention';
import { invoiceGrants } from './sales-invoice-api';
import { assemblyGrants } from './assembly-order-api';
import { WorkspaceRecords } from './workspace-records';
import {
  deliveredUnitRead,
  deliveredUnitsRoute,
  listDeliveredUnits,
  serialSearchTerm,
} from './delivered-unit-api';
import { listServiceCases, serviceCaseNumber } from './service-case-api';
import { validAssistantQuestion } from './workspace-assistant-api';
import {
  missingWorkspaceField,
  parseWorkspaceGoal,
  type WorkspaceGoal,
} from './workspace-goal';
import type { MissingWorkspaceField } from './workspace-goal';
import { CompanyFunctionsSetting } from './company-functions';
import { WorkspaceGoalNavigation } from './workspace-goal-navigation';
import {
  bookmarkSearchTerm,
  catalogSearchTerm,
  extendedSearchRoute,
  parseSearchOptions,
} from './workspace-search-state';

// Only complete a typed command. Business identifiers and quantities must
// come from the user or a scoped owner read, never from a translated example.
const commands = [
  ['article-classes', 'browseArticleClasses'],
  ['compose-class', 'classCompose'],
  ['classified-articles', 'findArticlesByClassification'],
  ['partners', 'partnerGoal'],
  ['sales-orders', 'salesWorkspaceGoal'],
  ['sales-quotations', 'quotationWorkspaceGoal'],
  ['bom-explorer', 'bomFindGoal'],
  ['documents', 'documentsGoal'],
  ['kanban', 'kanbanGoal'],
  ['warehouses', 'warehouseGoalExample'],
] as const satisfies readonly (readonly [WorkspaceGoal['kind'], Message])[];

const clarifications = {
  'article-sku': { kind: 'article', message: 'workspaceGoalMissingSku' },
  'article-name': { kind: 'article', message: 'workspaceGoalMissingName' },
  'partner-query': { kind: 'partners', message: 'partnerSearchInvalid' },
} as const satisfies Record<
  MissingWorkspaceField,
  {
    kind: WorkspaceGoal['kind'];
    message: Message;
  }
>;
type Clarification = (typeof clarifications)[MissingWorkspaceField];
// A business reference: one word of letters, digits and hyphens with a digit.
const mailReference = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9][A-Za-z0-9-]{3,63}$/u;

interface SearchItem {
  index: number;
  kind:
    | 'page'
    | 'article'
    | 'partner'
    | 'record'
    | 'action'
    | 'ask'
    | 'task'
    | 'keyword'
    | 'all';
  title: string;
  /** The list that shows every hit of the group. */
  list?: 'articles' | 'partners';
  detail?: string;
  article?: CatalogArticle;
  partner?: PartnerReference;
  route?: unknown[];
  query?: Record<string, string>;
  fragment?: string;
}
interface SearchGroup {
  key: string;
  title: string;
  more: boolean;
  /** Its last entry leads to all hits. */
  whole: boolean;
  items: SearchItem[];
}
interface PreviewLink {
  label: Message;
  route: unknown[];
  query: Record<string, string>;
}
// Verb-first goals in English and German, plus the German noun-first goals
// ("Lager finden …"), so an invalid goal never becomes a page search.
const goalPrefix =
  /^(?:find|show|browse|compose|assign|record|explain|open|(?:re)?order|which|check supplier confirmation for|prüfe die auftragsbestätigung für|finde|zeige|durchsuche|erfasse|erkläre|bestell(?:e)?|welche|(?:kundenaufträge|angebote|bestellungen|lager|stücklisten|dokumente) finden|kanban-nachschub öffnen)(?:\s|$)/iu;
// A sentence about one Sales order ("The customer no longer wants the rest of
// order SO-00000043") is for the assistant, not a catalog search.
const orderSentence = /^(?=.*\bSO-\d{8}\b)(?:\S+\s+){3,}\S+$/iu;
// The assistant's commands name a record by its bare number ("Ship order 42",
// "Montage 7 fertigmelden", core#854) or give the lines of a quotation
// ("Angebot Kunde K-10001: 2x NM-1000"). The record alone is a search.
const numberedRecord =
  /(?<!\p{L})(?:(?:sales|purchase|assembly) )?(?:auftrag|order|angebot|quotation|bestellung|wareneingang|rechnung|invoice|montage(?:auftrag)?|assembly) (?:nr\. ?)?(?:[a-z]{2,3}-)?\d+(?![\p{L}\d-])/iu;
const quotationLines =
  /(?<!\p{L})(?:quotation|quote|angebot)(?!\p{L}).*\d ?[x×] ?\S/iu;
const assistantCommand = (text: string) =>
  (numberedRecord.test(text) &&
    /\p{L}{2}/u.test(text.replace(numberedRecord, ''))) ||
  quotationLines.test(text);
// "Exportiere alle offenen Aufträge", "Give me the missing parts for X as CSV".
const exportSentence =
  /^(?:(?:bitte |please )?export(?:iere)?\s+\S|\S.*\s(?:als|as|nach|to)\s(?:an? )?(?:excel|xlsx|csv)\b)/iu;
// "Bei Atlas steht das Band der Packstation, Lars soll bis Freitag hin": the
// assistant prepares a service case (core#950).
const faultSentence =
  /^(?:(?:neuer )?servicefall|(?:new )?service case)\s\S|^(?=.*(?<!\p{L})(?:steht|stehen|stoppt|klemmt|defekt|kaputt|undicht|meldet|geht nicht|funktioniert nicht|schließt nicht|broken|stops|stopped|jams|leaks|reports|does not work|doesn['’]t work)(?!\p{L}))(?:\S+\s+){3,}\S+$/iu;
// "Ich arbeite jetzt an SO-12", "Pause", "Das waren nur 2 Stunden": the person's own
// working time, for the assistant.
const workSentence =
  /^(?:(?:ich |jetzt |ab jetzt )?arbeite (?:ich )?|(?:ich mache )?weiter mit |woran arbeite ich|(?:ich mache (?:jetzt )?)?(?:mittags)?pause$|(?:ich mache (?:jetzt )?)?feierabend$|meine stunden|my hours|(?:i['’]?m |i am )?(?:now )?working on |(?:lunch )?break$)|(?<!\p{L})(?:\d+(?:[.,:]\d+)? ?(?:h|std\.?|stunden?|min\.?|minuten?|hours?|minutes?)|halbe stunde|half an hour)(?!\p{L}).*(?:(?<!\p{L})(?:an|auf|für|on|for) \S|gearbeitet|draus|daraus)|^(?:das|es) war(?:en)? .*(?:stunden?|minuten?|h|min)$|^(?:make (?:it|that)|(?:that|it) was) .*(?:hours?|minutes?|h|min)$|^i worked /iu;
// "Neuer Kunde Muster GmbH, Weg 1, 12345 Berlin", "Lege Artikel Winkel an".
const newRecord =
  /^(?:(?:neuer (?:kunde|lieferant|artikel)|new (?:customer|supplier|article)|(?:create|add) (?:an? |the )?(?:customer|supplier|article)) \S|lege (?:einen |den )?(?:kunden?|lieferanten?|artikel) .*(?<!\p{L})an(?!\p{L}))/iu;
const accountChange =
  /^(?:add .+ as |grant .+ to |(?:set|change) roles for .+ to |füge .+ als |gib .+ die rolle |ändere die rollen von .+ auf )/iu;

function requestedArticleTerm(text: string) {
  const command = /^([\p{L}\d][\p{L}\d .-]{0,80}) suchen[.!]?$/iu.exec(
    text.trim(),
  );
  if (!command) return null;
  const term = command[1].trim();
  return catalogSearchTerm(/^motoren$/iu.test(term) ? 'motor' : term);
}

@Component({
  selector: 'nabs-workspace-goal',
  imports: [
    RequiredFields,
    HlmButton,
    ReactiveFormsModule,
    NgTemplateOutlet,
    RouterLink,
    HlmKbdImports,
    HlmBadge,
    HlmCollapsibleImports,
    HlmCommandImports,
    HlmDialogImports,
    LucideChevronRight,
    LucideShieldCheck,
    LucideArrowLeft,
    LucideCornerDownLeft,
    LucideFilter,
    LucideListChecks,
    LucidePaperclip,
    LucideRotateCcw,
    LucideSearch,
    LucideSparkles,
    LucideX,
    ArticleKindIcon,
    RecordIcon,
  ],
  template: `
    <div class="trigger-box" [hidden]="onHome()">
      <button
        type="button"
        class="search-trigger"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K"
        (click)="openCenter()"
      >
        <svg class="search-icon" lucideSearch aria-hidden="true"></svg>
        <!-- The current search text stays visible while the dialog is closed. -->
        @if (question().trim(); as term) {
          <span class="trigger-text term"
            ><span class="sr-only">{{ placeholder() }}: </span
            ><bdi>{{ term }}</bdi></span
          >
        } @else {
          <span class="trigger-text">{{ placeholder() }}</span>
        }
        <kbd hlmKbd class="shortcut" aria-hidden="true">{{
          t()('searchShortcut')
        }}</kbd>
      </button>
      @if (assistantEnabled()) {
        <!-- "or ask" opens the assistant beside the page. -->
        <button
          type="button"
          class="trigger-ask"
          aria-haspopup="dialog"
          [attr.aria-label]="t()('assistantAsk')"
          [title]="t()('assistantAsk')"
          (click)="panel.show()"
        >
          <svg lucideSparkles aria-hidden="true"></svg
          ><span class="ask-text">{{ t()('searchTriggerAsk') }}</span>
        </button>
      }
    </div>
    <hlm-dialog
      [state]="dialogState()"
      [positionStrategy]="dialogPosition()"
      [aria-label]="t()('shellWorkspaceGoal')"
      (stateChanged)="dialogState.set($event)"
      (closed)="closed()"
    >
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="search-center"
        [showCloseButton]="false"
        (keydown.escape)="$event.preventDefault(); back()"
      >
        <div hlmCommand class="palette" [filter]="keepAll">
          <div class="center-head">
            @if (canGoBack() && !picker()) {
              <button
                type="button"
                hlmBtn
                variant="ghost"
                size="icon"
                [attr.aria-label]="t()('searchBack')"
                [title]="t()('searchBack')"
                (click)="back()"
              >
                <svg lucideArrowLeft aria-hidden="true"></svg>
              </button>
            } @else {
              <svg class="lead" lucideSearch aria-hidden="true"></svg>
            }
            @if (pageScoped() && !picker()) {
              <span
                hlmBadge
                variant="secondary"
                class="scope-chip"
                [title]="pageLabel()"
              >
                <span class="scope-label">{{ pageLabel() }}</span>
                <button
                  type="button"
                  [attr.aria-label]="t()('searchLeaveScope')"
                  [title]="t()('searchLeaveScope')"
                  (click)="leaveScope()"
                >
                  <svg lucideX aria-hidden="true"></svg>
                </button>
              </span>
            }
            @if (picker(); as selection) {
              <form
                role="search"
                class="reference-picker"
                (submit)="
                  $event.preventDefault(); selection.search(goalInput.value)
                "
              >
                <input
                  #goalInput
                  type="text"
                  class="goal-input"
                  autocomplete="off"
                  required
                  [placeholder]="t()(selection.label)"
                  [attr.aria-label]="t()(selection.label)"
                  (input)="selection.reset()"
                />
                <button
                  type="submit"
                  hlmBtn
                  variant="ghost"
                  size="icon"
                  [attr.aria-label]="t()('articleSearchSubmit')"
                >
                  <svg lucideSearch aria-hidden="true"></svg>
                </button>
              </form>
            } @else {
              <form
                role="search"
                [attr.aria-label]="t()('shellWorkspaceGoal')"
                (submit)="$event.preventDefault(); void enter()"
              >
                <label class="sr-only" for="workspace-goal">{{
                  t()('workspaceGoalLabel')
                }}</label>
                <input
                  #goalInput
                  id="workspace-goal"
                  class="goal-input"
                  [formControl]="input"
                  [attr.maxlength]="assistantEnabled() ? 600 : 560"
                  autocomplete="off"
                  spellcheck="false"
                  enterkeyhint="go"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls="search-results"
                  [attr.aria-expanded]="items().length > 0"
                  [attr.aria-activedescendant]="
                    active() >= 0 ? 'search-item-' + active() : null
                  "
                  [placeholder]="
                    pageScoped()
                      ? t()('searchPagePlaceholder')
                      : t()('workspaceGoalPlaceholder')
                  "
                  [readOnly]="busy()"
                  [attr.aria-describedby]="
                    noticeMessage()
                      ? 'workspace-goal-instructions workspace-goal-notice'
                      : 'workspace-goal-instructions'
                  "
                  [attr.aria-invalid]="invalidInput() || null"
                  (keydown)="navigate($event)"
                  (input)="editQuery()"
                />
                <span class="sr-only" id="workspace-goal-instructions">{{
                  t()('catalogQuery')
                }}</span>
              </form>
              <ng-container [ngTemplateOutlet]="attachment" />
            }
            <ng-template #attachment>
              @if (canImport() || canFile()) {
                <input
                  #importFile
                  class="sr-only"
                  type="file"
                  tabindex="-1"
                  aria-hidden="true"
                  [accept]="attachAccept()"
                  (change)="attach(importFile)"
                />
                <button
                  type="button"
                  hlmBtn
                  variant="ghost"
                  size="icon"
                  [title]="t()(attachLabel())"
                  [disabled]="busy()"
                  (click)="importFile.click()"
                >
                  <svg lucidePaperclip aria-hidden="true"></svg>
                  <span class="sr-only">{{ t()(attachLabel()) }}</span>
                </button>
              }
            </ng-template>
            <button
              type="button"
              class="close-key"
              [title]="t()('shellClose')"
              (click)="closeCenter()"
            >
              <span class="sr-only">{{ t()('shellClose') }}</span><kbd
                hlmKbd
                aria-hidden="true"
                >Esc</kbd
              >
            </button>
          </div>
          <div class="center-body" [class.with-preview]="hasPreviewResults()">
            @if (!picker() && pageScoped() && pageFilters(); as filters) {
              <form
                class="page-filters"
                [attr.aria-label]="t()('searchFilterPage')"
                (submit)="$event.preventDefault(); applyPage()"
              >
                <ng-container [ngTemplateOutlet]="filters" />
                <div class="actions">
                  <button hlmBtn type="submit" [disabled]="busy()">
                    <svg lucideFilter aria-hidden="true"></svg>
                    {{ t()('applyFilters') }}
                  </button>
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [disabled]="busy()"
                    (click)="clearPage()"
                  >
                    <svg lucideRotateCcw aria-hidden="true"></svg>
                    {{ t()('catalogClear') }}
                  </button>
                </div>
              </form>
            }
            <div class="results">
              <p
                id="workspace-goal-notice"
                class="feedback"
                [class.error]="invalidInput()"
                aria-live="polite"
                aria-atomic="true"
              >
                @if (noticeMessage(); as message) {
                  {{ t()(message) }}
                }
              </p>
              @if (picker(); as selection) {
                <ng-container [ngTemplateOutlet]="selection.results" />
              } @else {
                <div
                  hlmCommandList
                  id="search-results"
                  class="max-h-none"
                  [attr.aria-label]="t()('searchSuggestions')"
                >
                  @for (group of groups(); track group.key) {
                    <div
                      hlmCommandGroup
                      class="group"
                      [attr.aria-labelledby]="'group-' + group.key"
                    >
                      <div class="group-heading">
                        <span
                          hlmCommandGroupLabel
                          class="group-title"
                          [id]="'group-' + group.key"
                        >
                          {{ group.title }}
                          @if (group.more && !group.whole) {
                            · {{ t()('searchMore') }}
                          }
                        </span>
                        @if (group.key === 'frequentSearch') {
                          <button
                            type="button"
                            hlmBtn
                            variant="ghost"
                            size="icon-xs"
                            [attr.aria-label]="t()('resetFrequentSearch')"
                            [title]="t()('resetFrequentSearch')"
                            (click)="resetFrequent()"
                          >
                            <svg lucideRotateCcw aria-hidden="true"></svg>
                          </button>
                        }
                      </div>
                      @for (item of group.items; track item.index) {
                        <button
                          hlmCommandItem
                          class="item"
                          [id]="'search-item-' + item.index"
                          [value]="'' + item.index"
                          (mousemove)="active.set(item.index)"
                          (mousedown)="$event.preventDefault()"
                          (click)="run(item)"
                        >
                          <span class="item-icon" aria-hidden="true">
                            @switch (item.kind) {
                              @case ('keyword') {
                                <svg lucideSearch></svg>
                              }
                              @case ('article') {
                                @if (item.article?.kind; as kind) {
                                  <nabs-article-kind [kind]="kind" />
                                } @else {
                                  <nabs-record-icon kind="article" />
                                }
                              }
                              @case ('partner') {
                                <nabs-record-icon kind="partner" />
                              }
                              @case ('record') {
                                <nabs-record-icon [kind]="recordRoute(item)" />
                              }
                              @case ('task') {
                                <svg lucideListChecks></svg>
                              }
                              @case ('ask') {
                                <svg lucideSparkles></svg>
                              }
                              @case ('all') {
                                <svg lucideSearch></svg>
                              }
                              @case ('page') {
                                <svg lucideFilter></svg>
                              }
                              @default {
                                <svg lucideCornerDownLeft></svg>
                              }
                            }
                          </span>
                          <span class="item-text">
                            <bdi>{{ item.title }}</bdi>
                            @if (item.detail) {
                              <small
                                ><bdi>{{ item.detail }}</bdi></small
                              >
                            }
                          </span>
                          <kbd hlmKbd class="item-hint" aria-hidden="true"
                            >↵</kbd
                          >
                        </button>
                      }
                    </div>
                  }
                </div>
                @if (!input.value.trim() && !pageScoped() && shortcuts()) {
                  <div
                    hlmCollapsible
                    class="group shortcuts"
                    [expanded]="!items().length && !attention.enabled()"
                  >
                    <button
                      hlmCollapsibleTrigger
                      type="button"
                      class="fold-trigger group-title"
                    >
                      <svg lucideChevronRight aria-hidden="true"></svg>
                      {{ t()('workspaceWorkflowLinks') }}
                    </button>
                    <hlm-collapsible-content>
                      <ng-container [ngTemplateOutlet]="shortcuts()!" />
                    </hlm-collapsible-content>
                  </div>
                }
                @if (history().length) {
                  <div hlmCollapsible class="group">
                    <button
                      hlmCollapsibleTrigger
                      type="button"
                      class="fold-trigger group-title"
                    >
                      <svg lucideChevronRight aria-hidden="true"></svg>
                      {{ t()('assistantRecentGoals') }}
                    </button>
                    <hlm-collapsible-content>
                      <ol class="history">
                        @for (entry of history(); track entry) {
                          <li>
                            <bdi>{{ entry.text }}</bdi> —
                            {{ t()(entry.message) }}
                          </li>
                        }
                      </ol>
                    </hlm-collapsible-content>
                  </div>
                }
              }
            </div>
            @if (preview(); as item) {
              <aside class="preview" aria-live="polite">
                <p class="eyebrow">
                  {{
                    t()(item.kind === 'article' ? 'searchArticle' : 'partners')
                  }}
                </p>
                <h2>
                  <bdi>{{ item.name }}</bdi>
                </h2>
                <p class="code">
                  <bdi>{{ item.code }}</bdi>
                </p>
                @if (item.facts.length) {
                  <dl>
                    @for (fact of item.facts; track fact.label) {
                      <dt>{{ t()(fact.label) }}</dt>
                      <dd>{{ fact.value }}</dd>
                    }
                  </dl>
                }
                <div class="actions">
                  @for (
                    link of item.links;
                    track link.label;
                    let first = $first
                  ) {
                    <a
                      hlmBtn
                      size="sm"
                      [variant]="first ? 'default' : 'outline'"
                      [routerLink]="link.route"
                      [queryParams]="link.query"
                      (click)="closeCenter()"
                      >{{ t()(link.label) }}</a
                    >
                  }
                </div>
              </aside>
            }
          </div>
          @if (!picker()) {
            <div class="center-foot">
              <span hlmKbdGroup
                ><kbd hlmKbd>↑</kbd><kbd hlmKbd>↓</kbd>
                {{ t()('searchKeysSelect') }}</span
              >
              <span hlmKbdGroup
                ><kbd hlmKbd>↵</kbd> {{ t()('searchKeysOpen') }}</span
              >
              @if (assistantEnabled()) {
                <span hlmKbdGroup
                  ><kbd hlmKbd>{{ t()('searchCtrl') }}</kbd
                  ><kbd hlmKbd>↵</kbd> {{ t()('searchKeysAsk') }}</span
                >
              }
              <span hlmKbdGroup
                ><kbd hlmKbd>Esc</kbd> {{ t()('searchBack') }}</span
              >
              <span class="foot-scope">
                <svg lucideShieldCheck aria-hidden="true"></svg>
                {{ t()('searchVerifiedScope') }}</span
              >
            </div>
          }
        </div>
      </hlm-dialog-content>
    </hlm-dialog>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }

    /* The search entry at the header's right, with the accent on its edge;
       Ctrl+K or a click opens the palette in the middle. */
    .trigger-box {
      display: flex;
      align-items: center;
      gap: var(--space-1);
      inline-size: 100%;
      min-block-size: 38px;
      padding-inline-end: var(--space-1);
      border: var(--border-width) solid
        color-mix(in srgb, var(--accent) 45%, var(--edge-strong));
      border-radius: var(--radius-lg);
      background: var(--surface);
      box-shadow:
        0 1px 2px rgb(16 24 40 / 6%),
        0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent);
      transition:
        border-color 0.15s ease,
        box-shadow 0.15s ease;
    }
    .trigger-box[hidden] {
      display: none;
    }
    .trigger-box:hover,
    .trigger-box:has(:focus-visible) {
      border-color: var(--accent);
      box-shadow:
        0 1px 2px rgb(16 24 40 / 6%),
        0 0 0 4px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .search-trigger {
      display: flex;
      flex: 1;
      align-items: center;
      gap: var(--space-2);
      min-inline-size: 0;
      align-self: stretch;
      padding-inline: var(--space-3) var(--space-1);
      border: 0;
      border-radius: var(--radius-lg);
      color: var(--muted);
      background: none;
      font-weight: 400;
      text-align: start;
      cursor: text;
    }
    .search-trigger:focus-visible,
    .trigger-ask:focus-visible {
      outline: var(--focus-width) solid var(--focus);
      outline-offset: 2px;
    }
    .search-icon {
      flex: none;
      inline-size: 1.15rem;
      block-size: 1.15rem;
      color: var(--accent);
    }
    .trigger-text {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .trigger-text.term {
      color: var(--ink);
    }
    .trigger-ask {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: var(--space-1);
      padding: 0.15rem var(--space-2);
      border: 0;
      border-radius: 999px;
      color: var(--accent);
      background: var(--accent-soft);
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
    }
    .trigger-ask:hover {
      background: color-mix(in srgb, var(--accent) 20%, transparent);
    }
    .trigger-ask svg {
      inline-size: 0.85rem;
      block-size: 0.85rem;
    }
    .search-trigger .shortcut {
      flex: none;
    }
    @container (max-width: 1300px) {
      .ask-text {
        display: none;
      }
    }

    /* The palette: a spartan Dialog with a spartan Command inside. */
    .search-center {
      display: flex;
      flex-direction: column;
      gap: 0;
      inline-size: min(60rem, calc(100vw - 2rem));
      max-inline-size: none;
      max-block-size: calc(100dvh - 7rem);
      padding: 0;
      overflow: hidden;
      border-radius: calc(var(--radius-lg) * 1.5);
      box-shadow:
        0 24px 64px rgb(16 24 40 / 28%),
        0 0 0 1px var(--edge);
      font-size: 0.95rem;
    }
    .palette {
      flex: 1;
      min-block-size: 0;
      padding: 0;
      border-radius: 0;
      background: transparent;
    }

    .center-head {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-block-size: 3.75rem;
      padding: var(--space-2) var(--space-3);
      border-block-end: var(--border-width) solid var(--edge);
    }
    .center-head form {
      display: flex;
      flex: 1;
      align-items: center;
      min-inline-size: 0;
    }
    .goal-input {
      flex: 1;
      min-inline-size: 0;
      inline-size: 100%;
      min-block-size: 2.5rem;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--ink);
      font: inherit;
      font-size: 1.2rem;
    }
    .goal-input::placeholder {
      color: var(--muted);
    }
    .goal-input:focus-visible {
      outline: none;
    }
    .lead {
      flex: none;
      inline-size: 1.3rem;
      block-size: 1.3rem;
      margin-inline: var(--space-2);
      color: var(--accent);
    }
    .close-key {
      flex: none;
      padding: var(--space-1);
      border: 0;
      background: none;
      cursor: pointer;
    }
    .scope-chip {
      flex: 0 1 auto;
      gap: var(--space-1);
      max-inline-size: 45%;
      min-inline-size: 0;
      padding-inline: var(--space-3) var(--space-1);
      color: var(--accent);
      background: var(--accent-soft);
      font-size: 0.85rem;
      white-space: nowrap;
    }
    .scope-label {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .scope-chip button {
      display: inline-grid;
      place-items: center;
      min-block-size: 1.5rem;
      padding: 0 var(--space-1);
      border: 0;
      color: inherit;
      background: transparent;
      cursor: pointer;
    }
    .scope-chip svg {
      inline-size: 0.9rem;
      block-size: 0.9rem;
    }

    .center-body {
      display: grid;
      flex: 1;
      grid-template-columns: minmax(0, 1fr);
      min-block-size: 0;
      overflow: hidden;
    }
    .center-body:has(.page-filters) {
      grid-template-rows: auto minmax(0, 1fr);
    }
    @media (width > 760px) {
      .center-body.with-preview {
        grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      }
      .with-preview .results {
        min-block-size: min(18rem, 40dvh);
      }
    }
    .results {
      overflow: auto;
      padding: var(--space-2);
      overflow-wrap: anywhere;
      overscroll-behavior: contain;
    }
    .results .feedback {
      margin: var(--space-2) var(--space-3);
      color: var(--muted);
    }
    .results .feedback.error {
      color: var(--error);
    }
    .results .feedback:empty {
      display: none;
    }
    .group {
      display: block;
      padding-block: var(--space-1);
    }
    .group-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-inline-end: var(--space-1);
    }
    .group-title,
    .preview .eyebrow {
      display: block;
      margin: var(--space-2) var(--space-3) var(--space-1);
      color: var(--muted);
      font-size: 0.72rem;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .fold-trigger.group-title {
      display: inline-flex;
      min-block-size: 2rem;
      margin-block: var(--space-1) 0;
    }
    .item {
      gap: var(--space-3);
      min-block-size: 2.75rem;
      padding: var(--space-1) var(--space-3);
      border: 0;
      border-radius: var(--radius);
      color: var(--ink);
      background: transparent;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .item[data-selected] {
      background: var(--accent-soft);
      box-shadow: inset 3px 0 0 var(--accent);
    }
    .item-icon {
      display: grid;
      flex: none;
      place-items: center;
      inline-size: 2rem;
      block-size: 2rem;
      border: var(--border-width) solid var(--edge);
      border-radius: var(--radius-sm);
      color: var(--accent);
      background: var(--nav);
    }
    .item-icon svg {
      inline-size: 1rem;
      block-size: 1rem;
    }
    .item-text {
      flex: 1;
      min-inline-size: 0;
    }
    .item-text small {
      display: block;
      color: var(--muted);
      font-size: 0.8rem;
    }
    .item:not([data-selected]) .item-hint {
      visibility: hidden;
    }

    .page-filters {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-4);
      border-block-end: var(--border-width) solid var(--edge);
      background: var(--nav);
      font-size: 0.9rem;
    }
    .page-filters .actions {
      display: flex;
      gap: var(--space-2);
      margin: 0;
    }
    .shortcuts:not(:has(a)) {
      display: none;
    }
    .shortcuts hlm-collapsible-content {
      padding: var(--space-1) var(--space-3);
    }
    .history {
      margin: 0;
      padding-inline-start: var(--space-6);
      color: var(--muted);
    }

    .preview {
      contain: size;
      overflow: auto;
      overflow-wrap: anywhere;
      padding: var(--space-5);
      border-inline-start: var(--border-width) solid var(--edge);
      background: var(--nav);
    }
    .preview .eyebrow {
      margin-inline: 0;
    }
    .preview h2 {
      margin: var(--space-1) 0 0;
      font-size: 1.3rem;
      line-height: 1.3;
    }
    .preview .code {
      margin: var(--space-1) 0 var(--space-4);
      color: var(--muted);
      font-family: var(--font-mono);
    }
    .preview dl {
      display: grid;
      grid-template-columns: fit-content(50%) minmax(0, 1fr);
      gap: var(--space-1) var(--space-4);
      margin: 0 0 var(--space-4);
    }
    .preview dt {
      color: var(--muted);
    }
    .preview dd {
      margin: 0;
    }
    .preview .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .center-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-4);
      padding: var(--space-2) var(--space-4);
      border-block-start: var(--border-width) solid var(--edge);
      color: var(--muted);
      background: var(--nav);
      font-size: 0.78rem;
    }
    .foot-scope {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      margin-inline-start: auto;
    }
    .foot-scope svg {
      inline-size: 0.9rem;
      block-size: 0.9rem;
      color: var(--accent);
    }

    @media (any-pointer: coarse) {
      .item,
      .fold-trigger.group-title {
        min-block-size: 44px;
      }
      .scope-chip button {
        min-inline-size: 44px;
        min-block-size: 44px;
      }
    }

    @media (max-width: 760px) {
      .trigger-box {
        min-block-size: 44px;
        gap: 0;
        padding: 0;
        border: 0;
        background: none;
        box-shadow: none;
      }
      .search-trigger,
      .trigger-ask {
        min-inline-size: 40px;
        min-block-size: 44px;
        justify-content: center;
        padding: 0;
        background: none;
      }
      .trigger-ask svg {
        inline-size: 1.15rem;
        block-size: 1.15rem;
      }
      /* The icon stands for the words. */
      .trigger-text {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        clip-path: inset(50%);
      }
      .ask-text,
      .search-trigger .shortcut,
      .center-foot,
      .preview {
        display: none;
      }
      .search-center {
        inline-size: 100vw;
        block-size: 100dvh;
        max-block-size: 100dvh;
        border-radius: 0;
      }
      .center-head:has(> .scope-chip) {
        display: grid;
        grid-template-columns: 44px minmax(0, 1fr) auto auto;
        gap: var(--space-1);
      }
      .center-head:has(> .scope-chip) .lead {
        justify-self: center;
      }
      .scope-chip {
        justify-self: start;
        max-inline-size: 100%;
      }
      .scope-chip + form {
        grid-column: 1 / -1;
        grid-row: 2;
      }
      .goal-input {
        font-size: max(1rem, 16px);
      }
      .center-body:has(.page-filters) {
        display: block;
        overflow: auto;
      }
    }

    @media (width > 760px) and (max-height: 34rem) {
      .search-center {
        max-block-size: calc(100dvh - 2 * var(--space-2));
      }
      .center-foot {
        display: none;
      }
      .page-filters {
        max-block-size: 35dvh;
        overflow: auto;
      }
    }
  `,
})
export class WorkspaceGoalInput {
  private readonly api = inject(ArticleApi);
  readonly modules = input.required<readonly ModuleManifest[]>();
  private readonly habits = inject(SearchHabits);
  private readonly ranking = inject(SearchRanking).session;
  private readonly destinations = computed(() =>
    searchDestinations(this.modules()).filter(
      ({ id }) => id !== 'products' || this.api.canSearchArticles(),
    ),
  );
  protected readonly navigation = inject(WorkspaceGoalNavigation);
  /** The record's route names its type for the symbol. */
  protected recordRoute(item: SearchItem) {
    const [route] = item.route ?? [];
    return typeof route === 'string' ? route : null;
  }
  private readonly functions = inject(CompanyFunctionsSetting);
  private readonly router = inject(Router);
  private readonly preferences = inject(Preferences);
  private readonly format = inject(Values).format;
  readonly t = this.preferences.t;
  protected readonly interacting = signal(false);
  /** The workflow links shown while nothing is typed. */
  readonly shortcuts = input<TemplateRef<unknown> | null>(null);
  protected readonly dialogState = signal<BrnDialogState>('closed');
  private readonly overlay = inject(Overlay);
  private readonly phone = signal(false);
  protected readonly dialogPosition = computed(() =>
    this.phone()
      ? this.overlay.position().global().top('0').centerHorizontally()
      : this.overlay.position().global().top('5rem').centerHorizontally(),
  );
  // Results come from the owners; the command list never filters them.
  protected readonly keepAll = () => true;
  private readonly command = viewChild(BrnCommand);
  private readonly goalInput =
    viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('goalInput');
  private readonly searchCenter = inject(SearchCenter);
  protected readonly attention = inject(WorkspaceAttentionFeed);
  private readonly records = inject(WorkspaceRecords);
  protected readonly picker = this.searchCenter.picker;
  private readonly live = signal<{
    query: string;
    articles: CatalogArticle[];
    articlesMore: boolean;
    partners: PartnerReference[];
    partnersMore: boolean;
    records: RecordHit[];
    recordsMore: boolean;
    classes: ClassificationCandidate[];
    mails: MailHit[];
    tagged?: TaggedHit[];
    /** A lookup failed: no hits then does not mean there are none. */
    failed?: boolean;
  } | null>(null);
  private readonly carried = signal<{ label: Message; text: string } | null>(
    null,
  );
  private liveTimer?: ReturnType<typeof setTimeout>;
  private liveRequest?: AbortController;
  protected readonly history = signal<
    readonly { text: string; message: Message }[]
  >([]);
  private readonly pageContext = inject(PageSearch).context;
  private readonly pageSearch = computed(() => {
    const context = this.pageContext();
    return context && (context.available?.() ?? true) ? context : null;
  });
  // The page scope can be left for one search; it returns with the next page.
  protected readonly pageScoped = linkedSignal(() => !!this.pageSearch());
  protected readonly pageLabel = computed(() => {
    const context = this.pageSearch();
    return context ? this.t()(context.label) : '';
  });
  protected readonly placeholder = computed(() => {
    const placeholder = this.pageSearch()?.placeholder;
    return this.t()(placeholder ?? 'workspaceGoalPlaceholder');
  });
  protected readonly pageFilters = computed(() =>
    this.pageSearch()?.filters?.(),
  );
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly onHome = computed(
    () => this.url().split(/[?#]/u)[0] === '/',
  );
  protected readonly canGoBack = computed(() => this.question().trim() !== '');
  private readonly showSuggestions = computed(
    () => this.interacting() && !this.picker() && !this.question().trim(),
  );
  protected readonly groups = computed(() => {
    if (this.picker()) return [];
    const t = this.t();
    const text = this.question().trim();
    const live = this.live();
    const scope = recordScopeQuery(this.api.grant()) ?? {};
    let index = 0;
    const groups: SearchGroup[] = [];
    const add = (
      key: string,
      title: string,
      items: Omit<SearchItem, 'index'>[],
      more = false,
    ) => {
      if (items.length)
        groups.push({
          key,
          title,
          more,
          whole: items.some(({ kind }) => kind === 'all'),
          items: items.map((item) => ({ ...item, index: index++ })),
        });
    };
    const all = (
      list: 'articles' | 'partners',
      title: Message,
      more: boolean,
    ): Omit<SearchItem, 'index'>[] =>
      more
        ? [{ kind: 'all', list, title: t(title).replace('{text}', text) }]
        : [];
    if (this.pageScoped() && text && this.isPageQuery(text))
      add('page', t('searchOnThisPage'), [
        {
          kind: 'page',
          title: `${t('searchPageFor')} “${text}”`,
          detail: this.pageLabel(),
        },
      ]);
    if (live && live.query === text) {
      const [record] = live.records;
      if (record)
        add(
          'records',
          t(recordNumberTitles[record.kind]),
          live.records.map((hit) => ({
            kind: 'record',
            title: hit.number,
            detail: hit.detail,
            route: hit.route,
            query: hit.query,
            fragment: hit.fragment,
          })),
          live.recordsMore,
        );
      add(
        'articles',
        t('products'),
        [
          ...live.articles.map((article) => ({
            kind: 'article' as const,
            title: article.sku,
            detail: article.name,
            article,
            route: ['/products', article.id],
            query: scope,
          })),
          ...all('articles', 'searchAllArticles', live.articlesMore),
        ],
        live.articlesMore,
      );
      add(
        'partners',
        t('partners'),
        [
          ...live.partners.map((partner) => ({
            kind: 'partner' as const,
            title: partner.name,
            detail: partner.code,
            partner,
            route: [partnersRoute, partner.id, 'file'],
            query: scope,
          })),
          ...all('partners', 'searchAllPartners', live.partnersMore),
        ],
        live.partnersMore,
      );
      // Canonical names and synonyms find their article classes.
      add(
        'classes',
        t('articleClasses'),
        live.classes.map((candidate) => ({
          kind: 'record',
          title: candidate.label,
          detail: t('catalogue'),
          route: ['/products'],
          query: { ...scope, view: 'catalogue', class: candidate.id },
        })),
      );
      const tag = tagQuery(live.query);
      if (tag)
        add(
          'tagged',
          `${t('tagSearchGroup')} #${tag}`,
          (live.tagged ?? []).map((hit) => ({
            kind: 'record',
            title: hit.title,
            detail: `${t(hit.kind)} · ${hit.detail}`,
            route: hit.route,
            query: hit.query,
          })),
        );
      add(
        'mails',
        t('searchMails'),
        live.mails.map((mail) => ({
          kind: 'record',
          title: mail.subject,
          detail: `${mail.from} · ${this.format().instant(mail.receivedAt)}`,
          route: [inboundMailRoute, mail.id],
          query: scope,
        })),
      );
    }
    if (this.showSuggestions()) {
      const today = this.pageScoped() ? [] : this.attention.today().items;
      if (today.length)
        add(
          'today',
          t('attentionToday'),
          today.map(({ count, label, route, query }) => ({
            kind: 'task',
            title: `${count.toLocaleString(this.preferences.locale())} ${t(label)}`,
            route: [route],
            query,
          })),
        );
      const path = this.url().split(/[?#]/u)[0];
      const [favorites, recent] = this.records.suggestions(
        path,
        this.pageScoped(),
      );
      const record = (
        entry: (typeof recent.items)[number],
      ): Omit<SearchItem, 'index'> => ({
        kind: 'record',
        title: entry.label,
        detail: t(entry.area),
        route: entry.route,
        query: entry.query,
      });
      const candidates = recent.items.map((entry) => ({
        count: this.habits.recordCounts().get(entry.key) ?? 0,
        item: record(entry),
      }));
      const page = this.pageScoped() ? this.pageSearch() : null;
      if (page || this.navigation.canOpenSearch()) {
        for (const { term, count } of this.habits.terms(page?.label ?? null)) {
          candidates.push({
            count,
            item: { kind: 'keyword', title: term, detail: t('reuseSearch') },
          });
        }
      }
      if (!this.pageScoped()) {
        for (const { id, label, route, area } of this.destinations()) {
          if (route === path) continue;
          candidates.push({
            count: this.habits.areaCounts().get(id) ?? 0,
            item: {
              kind: 'action',
              title: t(label),
              detail: area === label ? undefined : t(area),
              route: [route],
            },
          });
        }
      }
      const ranking = this.ranking();
      const frequent = candidates
        .filter(({ count }) => count >= 2)
        .sort(
          (a, b) =>
            b.count - a.count ||
            (ranking?.weight(b.item.route) ?? 0) -
              (ranking?.weight(a.item.route) ?? 0),
        )
        .slice(0, 2)
        .map(({ item }) => item);
      add(
        favorites.label,
        t(favorites.label),
        favorites.items.slice(0, 6 - index - frequent.length).map(record),
      );
      add('frequentSearch', t('frequentSearch'), frequent);
      add(
        recent.label,
        t(recent.label),
        candidates
          .map(({ item }) => item)
          .filter((item) => item.kind === 'record' && !frequent.includes(item))
          .slice(0, 6 - index),
      );
    } else if (text && !recordNumberQuery(text)) {
      add(
        'actions',
        t('searchActions'),
        [
          ...this.matchingPages().map(
            ({ label, area, route }): Omit<SearchItem, 'index'> => ({
              kind: 'action',
              title: t(label),
              detail: area === label ? undefined : t(area),
              route: [route],
              query: scope,
            }),
          ),
          ...this.matchingCommands().map(
            ([, message]): Omit<SearchItem, 'index'> => ({
              kind: 'action',
              title: t(message),
            }),
          ),
        ].slice(0, 5),
      );
    }
    const askable =
      this.assistantEnabled() &&
      validAssistantQuestion(text) &&
      !parseWorkspaceGoal(text);
    if (text && askable)
      add('ask', t('searchAsk'), [
        { kind: 'ask', title: t('searchAskAssistant').replace('{text}', text) },
      ]);
    return groups;
  });
  protected readonly items = computed(() =>
    this.groups().flatMap((group) => group.items),
  );
  // A late owner response must never move Enter onto a different option,
  // but one that leaves the chosen option in its place keeps it chosen.
  protected readonly active = linkedSignal<readonly SearchItem[], number>({
    source: this.items,
    computation: (items, previous) => {
      const before = previous?.source[previous.value];
      const now = previous ? items[previous.value] : undefined;
      return before &&
        now &&
        before.kind === now.kind &&
        before.title === now.title &&
        before.detail === now.detail &&
        JSON.stringify([before.route, before.query]) ===
          JSON.stringify([now.route, now.query])
        ? now.index
        : -1;
    },
  });
  protected readonly hasPreviewResults = computed(() =>
    this.items().some((item) => item.article || item.partner),
  );
  protected readonly preview = computed(() => {
    const item = this.items()[this.active()];
    const scope = recordScopeQuery(this.api.grant()) ?? {};
    if (item?.article) {
      const { article } = item;
      const facts: { label: Message; value: string }[] = [];
      if (article.management)
        facts.push({
          label: 'pimLifecycle',
          value: this.t()(lifecycleLabels[article.management.lifecycle]),
        });
      const links: PreviewLink[] = [
        { label: 'searchOpen', route: ['/products', article.id], query: scope },
      ];
      if (this.navigation.allowsGoal('bom-explorer'))
        links.push(
          {
            label: 'bomDirectory',
            route: [bomExplorerRoute],
            query: { ...scope, sku: article.sku },
          },
          {
            label: 'bomWhereUsed',
            route: [bomExplorerRoute, 'where-used', article.sku],
            query: scope,
          },
        );
      return {
        kind: 'article' as const,
        name: article.name,
        code: article.sku,
        facts,
        links,
      };
    }
    if (item?.partner) {
      const { partner } = item;
      return {
        kind: 'partner' as const,
        name: partner.name,
        code: partner.code,
        facts: partner.roles.length
          ? [
              {
                label: 'partnerRole' as Message,
                value: partner.roles.map((role) => this.t()(role)).join(', '),
              },
            ]
          : [],
        links: [
          {
            label: 'searchOpen' as Message,
            route: [partnersRoute, partner.id, 'file'],
            query: scope,
          },
        ],
      };
    }
    return null;
  });
  private readonly identity = inject(BrowserIdentity);
  protected readonly assistantEnabled = computed(
    () => this.identity.available()?.workspaceAssistant === true,
  );
  protected readonly panel = inject(AssistantPanel);
  protected readonly canImport = this.panel.canImport;
  protected readonly canFile = this.panel.canFile;
  protected readonly attachAccept = this.panel.attachAccept;
  protected readonly attachLabel = this.panel.attachLabel;
  // The assistant sheet stores the file and answers; the typed words, if
  // any, are the question about it.
  protected attach(picker: HTMLInputElement) {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file || this.busy()) return;
    const typed = this.input.value.replace(/[\r\n]+/g, ' ').trim();
    this.input.reset();
    this.closeCenter();
    this.panel.attach(file, typed);
  }
  protected readonly searchRoute = extendedSearchRoute;
  protected readonly nameSearch = this.navigation.onArticleNameSearch;
  protected readonly articleSearchAvailable = computed(() =>
    this.navigation.allowsGoal('article'),
  );
  readonly input = new FormControl('', { nonNullable: true });
  protected readonly question = toSignal(this.input.valueChanges, {
    initialValue: this.input.value,
  });
  readonly busy = signal(false);
  readonly notice = signal<Message | Clarification | null>(null);
  readonly clarification = computed(() => {
    const notice = this.notice();
    return notice &&
      typeof notice !== 'string' &&
      this.navigation.allowsGoal(notice.kind)
      ? notice
      : null;
  });
  readonly noticeMessage = computed(() => {
    const notice = this.notice();
    if (typeof notice !== 'object' || notice === null) return notice;
    return this.clarification()?.message ?? 'workspaceGoalDenied';
  });
  readonly invalidInput = computed(() => {
    const notice = this.notice();
    return (
      notice === 'workspaceGoalEmpty' ||
      notice === 'assistantInputInvalid' ||
      notice === 'workspaceGoalClarify' ||
      this.clarification() !== null
    );
  });
  // A generic verb alone must not match unrelated commands once the
  // user has also supplied a subject.
  private readonly matches = computed(() => {
    const words = this.question()
      .toLocaleLowerCase()
      .split(/[^\p{L}\d]+/u)
      .filter((word) => word.length >= 3);
    return (text: string) => {
      const label = text.toLocaleLowerCase();
      return (
        words.length > 0 &&
        words.every(
          (word) => label.includes(word) || label.includes(word.slice(0, 5)),
        )
      );
    };
  });
  private readonly matchingCommands = computed(() => {
    const t = this.t();
    return commands.filter(
      ([kind, message]) =>
        this.navigation.allowsGoal(kind) &&
        (kind !== 'article-classes' ||
          !this.navigation.allowsGoal('classified-articles')) &&
        this.matches()(t(message)),
    );
  });
  /** Pages of the menu by their name or another word for them. */
  private readonly matchingPages = computed(() => {
    const t = this.t();
    return [
      ...menuPages(this.modules()),
      {
        route: flowsRoute,
        label: 'flows',
        area: 'workspace',
        words: 'flowsWords',
      } as const,
    ].filter(({ label, words }) =>
      this.matches()(words ? `${t(label)} ${t(words)}` : t(label)),
    );
  });

  constructor() {
    // The highlighted option follows the keyboard model here: none is
    // chosen until the person moves to one, so Enter sends the text.
    afterRenderEffect(() => {
      const index = this.active();
      const command = this.command();
      this.items();
      if (command && command.keyManager.activeItemIndex !== index)
        command.keyManager.setActiveItem(index);
    });
    this.attention.watch(() => this.showSuggestions() && !this.pageScoped());
    const activeSearch = toSignal(
      this.router.events.pipe(
        filter(
          (event): event is NavigationEnd => event instanceof NavigationEnd,
        ),
        map((event) => event.urlAfterRedirects),
        startWith(this.router.url),
        map((url) => {
          const tree = this.router.parseUrl(url);
          const path = tree.root.children['primary']?.segments
            .map(({ path }) => path)
            .join('/');
          return path === extendedSearchRoute.slice(1)
            ? tree.queryParamMap
            : null;
        }),
      ),
    );
    const bookmark = computed(() => {
      const params = activeSearch();
      const selected = recordScopeQuery(this.api.grant());
      if (!params || !selected || !this.navigation.canOpenSearch()) return null;
      const scope = recordLinkScope(params);
      return scope &&
        scope !== 'invalid' &&
        scope.tenant_id === selected.tenant.toLowerCase() &&
        scope.organization_id === selected.organization.toLowerCase()
        ? (parseSearchOptions(params)?.query ?? null)
        : null;
    });
    effect(() => {
      this.api.scopedContext();
      this.stopLive();
      this.live.set(null);
      this.input.reset();
      this.notice.set(null);
      this.history.set([]);
      this.interacting.set(false);
    });
    // A page can change its search itself (chips, Clear filters); show its
    // current text whenever the dialog is closed.
    effect(() => {
      const query = this.pageSearch()?.query();
      untracked(() => {
        if (query !== undefined && this.dialogState() === 'closed')
          this.input.setValue(query);
      });
    });
    effect(() => {
      const context = this.pageSearch();
      untracked(() => {
        // Words typed while the page was still loading stay.
        if (this.dialogState() === 'closed' || !this.input.value)
          this.input.setValue(context?.query() ?? '');
        const q = this.router.parseUrl(this.router.url).queryParams['q'];
        // Reopening a shared link replays its keyword once the page has rendered.
        if (
          context?.url === 'shared' &&
          typeof q === 'string' &&
          bookmarkSearchTerm(q) &&
          context.query() !== q
        )
          setTimeout(() => {
            if (this.pageSearch() === context) context.search(q);
          });
      });
    });
    // The list opened for all hits takes over the words once it is there.
    effect(() => {
      const [page, carried] = [this.pageSearch(), this.carried()];
      if (!page || page.label !== carried?.label) return;
      untracked(() => this.carried.set(null));
      setTimeout(() => {
        if (this.pageSearch() === page) page.search(carried.text);
      });
    });
    effect(() => {
      const term = bookmark();
      if (term !== null) this.input.setValue(term);
    });
    let from = this.router.url;
    let context = this.api.scopedContext();
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        from = this.router.url.split(/[?#]/u)[0];
        context = this.api.scopedContext();
        this.notice.set(null);
        this.interacting.set(false);
        this.closeCenter();
      } else if (
        event instanceof NavigationEnd &&
        context === this.api.scopedContext()
      ) {
        // The new page took the focus; whoever already searches keeps it.
        if (this.dialogState() === 'open') this.focusInput();
        // Only a move to a known directory counts, never filters, anchors or record URLs.
        const area = this.destinations().find(
          ({ route }) => route === event.urlAfterRedirects,
        );
        if (area && area.route !== from) this.habits.visit(area.id);
      }
    });
    effect(() => {
      const request = this.searchCenter.openRequest();
      if (!request) return;
      untracked(() => this.openCenter(request.text || undefined));
    });
    effect((onCleanup) => {
      if (!this.picker()) return;
      untracked(() => this.openCenter());
      onCleanup(() => this.closeCenter());
    });
    inject(DestroyRef).onDestroy(() => {
      this.liveRequest?.abort();
      clearTimeout(this.liveTimer);
    });
  }

  @HostListener('document:keydown', ['$event'])
  protected shortcut(event: KeyboardEvent) {
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
    if (
      ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') ||
      (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey)
    ) {
      event.preventDefault();
      this.openCenter();
    }
  }

  openCenter(text?: string) {
    const open = this.dialogState() === 'open';
    const ranking = this.ranking();
    if (
      !open &&
      !this.picker() &&
      ranking?.value() &&
      ranking.value()?.cadence !== 'off'
    )
      void ranking.load();
    if (text !== undefined) {
      this.input.setValue(text);
      this.editQuery();
    }
    if (!open) {
      this.phone.set(matchMedia('(max-width: 760px)').matches);
      this.dialogState.set('open');
    }
    this.interacting.set(true);
    this.focusInput();
  }

  closeCenter() {
    this.dialogState.set('closed');
  }

  protected closed() {
    this.dialogState.set('closed');
    const picker = this.picker();
    if (picker) this.searchCenter.finish(picker);
    this.interacting.set(false);
    this.active.set(-1);
    this.notice.set(null);
    this.pageScoped.set(!!this.pageSearch());
    const page = this.pageSearch();
    this.input.setValue(page?.query() ?? '');
  }

  // Back clears the text, then closes.
  protected back() {
    if (this.picker()) return this.closeCenter();
    if (this.input.value.trim()) {
      this.input.reset();
      this.editQuery();
      this.focusInput();
    } else this.closeCenter();
  }

  protected focusInput() {
    // The dialog renders its content on open; wait for it.
    setTimeout(() => this.goalInput()?.nativeElement.focus());
  }

  protected leaveScope() {
    this.pageScoped.set(false);
    this.editQuery();
    this.focusInput();
  }

  protected navigate(event: KeyboardEvent) {
    if (
      event.key === 'Enter' &&
      (event.ctrlKey || event.metaKey) &&
      !event.isComposing &&
      this.assistantEnabled()
    ) {
      // Ctrl/Cmd+Enter asks the assistant directly instead of searching.
      event.preventDefault();
      this.sendFollowUp();
      return;
    }
    const count = this.items().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!count) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.update((index) => (index + step + count + 1) % (count + 1));
      if (this.active() === count) this.active.set(-1);
      document
        .getElementById(`search-item-${this.active()}`)
        ?.scrollIntoView({ block: 'nearest' });
    } else if (
      event.key === 'Backspace' &&
      !this.input.value &&
      this.pageScoped()
    ) {
      event.preventDefault();
      this.leaveScope();
    }
  }

  protected async enter() {
    const item = this.items()[this.active()];
    if (item) {
      void this.run(item);
      return;
    }
    // A scanner sends Enter right after the number: look it up first.
    // On a list page Enter filters the list.
    const text = this.input.value.trim();
    if (
      !this.busy() &&
      !(this.pageSearch() && this.pageScoped()) &&
      (recordNumberQuery(text) || this.serialTerm(text)) &&
      this.live()?.query !== text
    ) {
      this.stopLive();
      await this.readLive(text);
      if (this.live()?.query !== text || this.input.value.trim() !== text)
        return;
    }
    // A record or serial number opens its record; among several the first is marked.
    if (this.namesRecord() && !this.busy()) {
      const records = this.items().filter(({ kind }) => kind === 'record');
      if (records.length === 1) void this.run(records[0]);
      else if (records.length) this.active.set(records[0].index);
      else void this.submit();
    } else if (await this.findsNothing()) this.sendFollowUp();
    else void this.submit();
  }

  // Several words that name no record ("Overdue invoices"): asking the
  // assistant is then the only option in the list, and Enter takes it.
  private async findsNothing() {
    const text = this.input.value.trim();
    if (
      !this.assistantEnabled() ||
      !/\s/u.test(text) ||
      !this.isCatalogTerm(text)
    )
      return false;
    if (this.live()?.query !== text) {
      this.stopLive();
      await this.readLive(text);
    }
    const items = this.items();
    return (
      this.input.value.trim() === text &&
      this.live()?.query === text &&
      !this.live()?.failed &&
      items.length === 1 &&
      items[0].kind === 'ask'
    );
  }

  private serialTerm(text: string) {
    return this.api.grant()?.permissions.includes(deliveredUnitRead)
      ? serialSearchTerm(text)
      : null;
  }

  private namesRecord() {
    const text = this.input.value.trim();
    return (
      !!recordNumberQuery(text) ||
      (!!serialSearchTerm(text) &&
        this.live()?.query === text &&
        !!this.live()?.records.length)
    );
  }

  protected resetFrequent() {
    this.habits.reset();
    this.focusInput();
  }

  protected async run(item: SearchItem) {
    if (
      this.busy() ||
      !this.api.credentialStillCurrent() ||
      this.items()[item.index] !== item
    )
      return;
    if (item.route) {
      const text = this.input.value;
      const context = this.api.scopedContext();
      this.searchCenter.remember(text);
      this.closeCenter();
      if (
        (await this.router.navigate(item.route, {
          queryParams: item.query,
          fragment: item.fragment,
        })) &&
        context === this.api.scopedContext()
      ) {
        if (item.article || item.partner) this.habits.searched(text);
        void this.ranking()?.selected(item.route);
      }
      return;
    }
    if (item.kind === 'keyword') {
      this.input.setValue(item.title);
      this.editQuery();
      this.focusInput();
      return;
    }
    if (item.list) {
      await this.showAll(item.list);
      return;
    }
    if (item.kind === 'page') {
      this.applyPage();
      return;
    }
    if (item.kind === 'ask') {
      this.sendFollowUp();
      return;
    }
    this.input.setValue(item.title);
    this.active.set(-1);
    await this.submit();
  }

  /** Every hit in the list of its kind, with the typed words as its search. */
  private async showAll(list: 'articles' | 'partners') {
    const text = this.input.value.trim();
    if (list === 'articles' && !tagQuery(text)) {
      await this.openSearch(text);
      return;
    }
    const label = list === 'articles' ? 'products' : 'partners';
    this.searchCenter.remember(text);
    this.closeCenter();
    this.carried.set({ label, text });
    await this.router.navigate(
      [list === 'articles' ? '/products' : partnersRoute],
      {
        queryParams: recordScopeQuery(this.api.grant()) ?? {},
      },
    );
  }

  protected applyPage() {
    const page = this.pageSearch();
    if (!page) return;
    const text = this.input.value.trim();
    this.habits.searched(text, page.label);
    page.search(text);
    this.searchCenter.remember(text);
    // Compact keywords become part of the link; phrases stay in memory.
    const term = text ? bookmarkSearchTerm(text) : null;
    if (
      page.url === 'shared' &&
      (this.router.parseUrl(this.router.url).queryParams['q'] ?? null) !== term
    )
      void this.router.navigate([], {
        queryParams: { q: term },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    this.notice.set(null);
    this.closeCenter();
  }

  editQuery() {
    this.interacting.set(true);
    this.active.set(-1);
    this.notice.set(null);
    this.navigation.editArticleQuery();
    this.scheduleLive();
  }

  private stopLive() {
    clearTimeout(this.liveTimer);
    this.liveRequest?.abort();
  }

  // Goals and questions get no live lookups; only plain search terms do.
  private scheduleLive() {
    this.stopLive();
    const text = this.input.value.trim();
    // Business numbers find their records even when they also name a goal;
    // "#Ersatzteil" finds everything with that tag.
    if (recordNumberQuery(text) || tagQuery(text)) {
      this.liveTimer = setTimeout(() => void this.readLive(text), 220);
      return;
    }
    const query =
      parseWorkspaceGoal(text) ||
      missingWorkspaceField(text) ||
      !this.isCatalogTerm(text)
        ? null
        : catalogSearchTerm(text);
    if (!query || query.length < 2) {
      this.live.set(null);
      return;
    }
    this.liveTimer = setTimeout(() => void this.readLive(query), 220);
  }

  // Quick, read-only lookups in the modules this session may read.
  private async readLive(query: string) {
    const request = new AbortController();
    this.liveRequest = request;
    const context = this.api.scopedContext();
    const headers = this.api.requestHeaders();
    const tag = tagQuery(query);
    if (tag) {
      const scope = recordScopeQuery(this.api.grant()) ?? {};
      const permissions = this.api.grant()?.permissions ?? [];
      const [articles, partners, tagged] = await Promise.all([
        this.api.canSearchArticles()
          ? readArticleCatalog(
              { query: `#${tag}` },
              null,
              'relevance',
              headers,
              request.signal,
            ).catch(() => null)
          : null,
        this.api.canReadPartners()
          ? listPartners(
              headers,
              request.signal,
              { role: '', text: `#${tag}`, sort: 'code' },
              null,
            ).catch(() => null)
          : null,
        readTaggedHits(
          tag,
          {
            quotations: permissions.includes(quotationGrants.read),
            orders: this.api.canReadSales(),
            purchaseOrders: permissions.includes(orderPurchasingGrants.read),
            boms: permissions.includes(bomReadGrant),
            documents: permissions.includes(documentReadGrant),
          },
          scope,
          headers,
          request.signal,
        ).catch(() => []),
      ]);
      if (
        request.signal.aborted ||
        context !== this.api.scopedContext() ||
        !this.api.credentialStillCurrent()
      )
        return;
      const articleItems =
        articles && 'page' in articles ? articles.page.items : [];
      const partnerItems = partners?.kind === 'ready' ? partners.items : [];
      this.live.set({
        query,
        articles: articleItems.slice(0, 4),
        articlesMore: articleItems.length > 4,
        partners: partnerItems.slice(0, 4),
        partnersMore: partnerItems.length > 4,
        records: [],
        recordsMore: false,
        classes: [],
        mails: [],
        tagged,
      });
      return;
    }
    const number = recordNumberQuery(query);
    if (number) {
      const records = await readRecordHits(
        number,
        {
          quotation:
            this.api.grant()?.permissions.includes(quotationGrants.read) ??
            false,
          'sales-order': this.api.canReadSales(),
          'delivery-note': this.api.canReadSales(),
          'purchase-order': this.api.canReadPurchaseOrders(),
          'sales-invoice':
            this.api.grant()?.permissions.includes(invoiceGrants.read) ?? false,
          'assembly-order':
            this.api.grant()?.permissions.includes(assemblyGrants.read) ??
            false,
        },
        recordScopeQuery(this.api.grant()) ?? {},
        headers,
        request.signal,
      ).catch(() => ({ items: [], more: false }));
      if (
        request.signal.aborted ||
        context !== this.api.scopedContext() ||
        !this.api.credentialStillCurrent()
      )
        return;
      this.live.set({
        query,
        articles: [],
        articlesMore: false,
        partners: [],
        partnersMore: false,
        records: records.items,
        recordsMore: records.more,
        classes: [],
        mails: [],
      });
      return;
    }
    const caseNumber = serviceCaseNumber(query);
    const serial = this.serialTerm(query);
    const [articles, partners, classes, listed, units, cases, mails] =
      await Promise.all([
        this.api.canSearchArticles()
          ? readArticleCatalog(
              { query },
              null,
              'relevance',
              headers,
              request.signal,
            ).catch(() => null)
          : null,
        this.api.canReadPartners() && partnerSearchQuery(query)
          ? listPartners(
              headers,
              request.signal,
              { role: '', text: query, sort: 'code' },
              null,
            ).catch(() => null)
          : null,
        // On the classes page the page search answers the same question.
        this.api.canReadClassification() &&
        validClassificationName(query) &&
        !(this.pageScoped() && this.pageSearch()?.label === 'articleClasses')
          ? resolveClassification(
              headers,
              request.signal,
              'classes',
              this.preferences.locale(),
              query,
            ).catch(() => null)
          : null,
        // "motor" finds the class "Motoren"; the exact read knows synonyms.
        this.api.canReadClassification() && query.length > 2
          ? listClassification(
              headers,
              request.signal,
              'classes',
              '',
              null,
              50,
            ).catch(() => null)
          : null,
        // A serial number opens its delivered unit, also that of a part in it.
        serial
          ? listDeliveredUnits(
              { text: serial },
              { headers, signal: request.signal },
            )
          : null,
        // SF-00000012 opens the file of the product the case is about.
        serial && caseNumber
          ? listServiceCases(
              { number: caseNumber },
              { headers, signal: request.signal },
            )
          : null,
        // A reference such as SIM-663AD5F5 finds the received mail naming it.
        this.canSearchMail() && mailReference.test(query)
          ? searchMails(query, headers, request.signal).catch(() => [])
          : [],
      ]);
    if (
      request.signal.aborted ||
      context !== this.api.scopedContext() ||
      !this.api.credentialStillCurrent()
    )
      return;
    const unitScope = recordScopeQuery(this.api.grant()) ?? {};
    // An article number finds the article; its delivered units have a page.
    const found =
      units?.kind === 'ok'
        ? units.value.units.filter(
            ({ serial: number, foundBy }) =>
              foundBy || number.toLowerCase().startsWith(query.toLowerCase()),
          )
        : [];
    const unitHits: RecordHit[] =
      units?.kind === 'ok'
        ? found.slice(0, 4).map((unit) => ({
            kind: 'delivered-unit',
            number: this.t()('unitSerial').replace('{serial}', unit.serial),
            detail: [unit.sku, unit.version?.label, unit.foundBy]
              .filter(Boolean)
              .join(' · '),
            route: [deliveredUnitsRoute, unit.serial],
            query:
              found.length > 1 ? { ...unitScope, unit: unit.id } : unitScope,
          }))
        : [];
    if (cases?.kind === 'ok')
      for (const item of cases.value.cases)
        unitHits.unshift({
          kind: 'delivered-unit',
          number: item.number,
          detail: `${item.problem} · ${item.serial}`,
          route: [deliveredUnitsRoute, item.serial],
          query: { ...unitScope, unit: item.unitId },
          fragment: `case-${item.id}`,
        });
    const articleItems =
      articles && 'page' in articles ? articles.page.items : [];
    const partnerItems = partners?.kind === 'ready' ? partners.items : [];
    const exactClasses = classes?.kind === 'ready' ? classes.value.matches : [];
    const namedClasses =
      listed?.kind === 'ready'
        ? listed.value.items.flatMap((item) =>
            item.kind === 'class' &&
            item.articles > 0 &&
            item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())
              ? [{ id: item.id, revision: item.revision, label: item.name }]
              : [],
          )
        : [];
    this.live.set({
      query,
      articles: articleItems.slice(0, 4),
      articlesMore: articleItems.length > 4,
      partners: partnerItems.slice(0, 4),
      partnersMore: partnerItems.length > 4,
      records: unitHits,
      recordsMore: found.length > 4,
      classes: [
        ...exactClasses,
        ...namedClasses.filter(
          ({ id }) => !exactClasses.some((found) => found.id === id),
        ),
      ].slice(0, 4),
      mails,
      failed:
        (!!articles && 'error' in articles) ||
        (!!partners && partners.kind !== 'ready'),
    });
  }

  private canSearchMail() {
    const permissions = this.api.grant()?.permissions ?? [];
    return (
      permissions.includes(mailGrants.read) &&
      permissions.includes('documents.version.read')
    );
  }

  protected startAssistance() {
    this.notice.set(null);
  }

  // The question goes to the assistant sheet; the search closes.
  protected sendFollowUp() {
    if (this.busy()) return;
    // The assistant contract accepts one line; keep pasted paragraphs readable.
    const text = this.input.value.replace(/[\r\n]+/g, ' ').trim();
    if (!text) return;
    if (!validAssistantQuestion(text)) {
      this.notice.set('assistantInputInvalid');
      this.focusInput();
      return;
    }
    this.stopLive();
    this.startAssistance();
    this.active.set(-1);
    this.live.set(null);
    this.searchCenter.remember(text);
    this.input.reset();
    this.closeCenter();
    this.panel.ask(text);
  }

  protected remember(entry: { text: string; message: Message }) {
    if (!this.api.credentialStillCurrent()) return;
    this.history.update((history) => [entry, ...history].slice(0, 10));
    this.searchCenter.remember(entry.text);
  }

  async submit() {
    if (this.busy()) return;
    this.stopLive();
    const text = this.input.value;
    if (this.pageSearch() && this.pageScoped() && this.isPageQuery(text)) {
      this.applyPage();
      return;
    }
    if (!text.trim()) {
      this.notice.set('workspaceGoalEmpty');
      return;
    }
    const nameSearch = this.nameSearch();
    let goal = parseWorkspaceGoal(text, {
      allowBareSku:
        !nameSearch && /^(?=.*\d)[a-z\d]+-[a-z\d-]+$/i.test(text.trim()),
    });
    const missing = goal ? null : missingWorkspaceField(text);
    const term =
      goal || missing
        ? null
        : (requestedArticleTerm(text) ??
          (this.isCatalogTerm(text) ? text : null));
    if (!goal && !missing && nameSearch) {
      const filter = exactArticleName(text);
      if (filter) goal = { kind: 'article', filter };
    }
    if (!goal && term) {
      const query = catalogSearchTerm(term);
      if (query) {
        await this.openSearch(query);
        return;
      }
    }
    if (!goal) {
      if (!missing && this.assistantEnabled() && validAssistantQuestion(text)) {
        this.sendFollowUp();
        return;
      }
      this.notice.set(
        missing ? clarifications[missing] : 'workspaceGoalClarify',
      );
      return;
    }
    await this.openGoal(goal, text);
  }

  // Plain words search the open page; goals and questions keep the Workspace flow.
  private isPageQuery(text: string) {
    const trimmed = text.trim();
    return (
      !trimmed ||
      (!parseWorkspaceGoal(trimmed) &&
        !missingWorkspaceField(trimmed) &&
        !goalPrefix.test(trimmed) &&
        !accountChange.test(trimmed) &&
        !newRecord.test(trimmed) &&
        !assistantCommand(trimmed) &&
        !this.isWork(trimmed) &&
        !trimmed.endsWith('?') &&
        trimmed.split(/\s+/u).length <= 4)
    );
  }

  protected clearPage() {
    const page = this.pageSearch();
    this.input.reset();
    if (page?.clear) page.clear();
    else page?.search('');
    this.closeCenter();
  }

  private isWork(text: string) {
    return this.functions.workingTime() && workSentence.test(text);
  }

  private isCatalogTerm(text: string) {
    return (
      !goalPrefix.test(text.trim()) &&
      !orderSentence.test(text.trim()) &&
      !assistantCommand(text.trim()) &&
      !this.isWork(text.trim()) &&
      !exportSentence.test(text.trim()) &&
      !newRecord.test(text.trim()) &&
      !faultSentence.test(text.trim()) &&
      !accountChange.test(text.trim()) &&
      !text.trimEnd().endsWith('?')
    );
  }

  private async openSearch(query: string) {
    if (
      !this.navigation.canOpenSearch() ||
      !this.api.credentialStillCurrent()
    ) {
      this.notice.set('workspaceGoalDenied');
      return;
    }
    const scope = this.api.scopedContext();
    this.busy.set(true);
    try {
      if (await this.navigation.openSearch(query)) {
        if (scope === this.api.scopedContext()) {
          this.habits.searched(query);
          this.remember({ text: query, message: 'workspaceHistoryOpened' });
        }
        return;
      }
    } catch {
      // Route failures must not expose the request.
    } finally {
      this.busy.set(false);
    }
    if (scope === this.api.scopedContext())
      this.notice.set('workspaceGoalNotOpened');
  }

  protected async openGoal(goal: WorkspaceGoal, text: string) {
    if (this.busy()) return;
    if (!this.navigation.allowsGoal(goal.kind)) {
      this.notice.set('workspaceGoalDenied');
      return;
    }
    const scope = this.api.scopedContext();
    this.notice.set(null);
    this.busy.set(true);
    let opened = false;
    try {
      opened = await this.navigation.open(goal);
    } catch {
      // Route failures must not expose the request.
    } finally {
      this.busy.set(false);
    }
    if (scope !== this.api.scopedContext()) return;
    if (!opened) this.notice.set('workspaceGoalNotOpened');
    else {
      this.remember({ text, message: 'workspaceHistoryOpened' });
      if (goal.kind !== 'article') this.input.reset();
      // A goal for the page already open does not navigate, so the modal
      // search would stay open over the page it just prepared.
      this.closeCenter();
    }
  }
}
