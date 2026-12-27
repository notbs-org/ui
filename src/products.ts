import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmButton } from '@spartan-ng/helm/button';
import { AssistantPanel } from './assistant-panel';
import { RecordTags } from './record-tags';
import { readWhereUsed } from './bom-analysis-api';
import { ActionIcon } from './action-icon';
import { blank, RequiredFields } from './required-fields';
import { ActionGroup } from './action-group';
import { WorkspaceRecords } from './workspace-records';
import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  ArticleApi,
  type Article,
  isArticleId,
  isLoopback,
  purchaseOrderRead,
  type Result,
} from './article-api';
import { AssemblySetting } from './assembly-setting';
import { ArticleCommercialFacts } from './article-commercial';
import { ArticleSalesText } from './article-sales-text';
import { type ArticleKind } from './article-commercial-api';
import { ArticleCatalog } from './article-catalog';
import { ArticleBom } from './article-bom';
import {
  BomArticles,
  bomView,
  fragmentRevision,
  type ArticleRevision,
} from './bom-articles';
import { bomExplorerAccess } from './bom-explorer-access';
import { bomExplorerRoute } from './bom-explorer-api';
import { validSku } from './bom-pin';
import { ArticleManagement } from './article-management';
import { BusinessDocuments, documentFragment } from './business-documents';
import { ArticleShelfStock } from './article-shelves';
import { ArticleGallery } from './article-gallery';
import { ArticlePicture } from './article-picture';
import { ArticleFacts } from './article-facts';
import { PriceDevelopment } from './price-development';
import { ArticleHistory } from './article-history';
import { PageTabs } from './page-tabs';
import {
  canFindDeliveredUnits,
  DeliveredUnitWhereUsed,
} from './delivered-unit-where-used';
import { ArticleVersions } from './article-versions';
import { documentReadGrant } from './documents-api';
import { Preferences } from './preferences';
import { ArticleUnitRolesApi } from './article-unit-roles-api';
import { BrowserIdentity } from './browser-identity';
import { ArticleUnitRolesSection } from './article-unit-roles';
import { ArticleAssignmentSection } from './article-assignment';
import {
  classificationGlossary,
  MasterDataGlossary,
  Term,
} from './master-data-glossary';
import { Feedback, PageHeading, Section, type Crumb } from './ui';
import type { Message } from './messages';
import {
  recordLinkScope,
  recordReturnTarget,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { DocumentTitle } from './document-title';

// Former tabs that are now sections of the overview, kept for bookmarks.
const overviewAnchors = ['classification', 'units', 'management', 'images'];

export interface RegistrationNotice {
  registered: Article;
  context: ReturnType<ArticleApi['scopedContext']>;
}

const productsCrumb = [
  { label: 'products', route: '/products' },
] as const satisfies readonly Crumb[];

const productGlossary = ['sku', 'stockUnit', 'purchaseUnit'] as const;
const classifiedProductGlossary = [
  ...productGlossary,
  ...classificationGlossary,
];

@Component({
  selector: 'nabs-product-guide',
  imports: [MasterDataGlossary],
  template: `<p>{{ t()('scopeMeaning') }}</p>
    @if (assignment()) {
      <h3>{{ t()('attributesTitle') }}</h3>
      <p>{{ t()('classificationAssignmentHelp') }}</p>
      <h3>{{ t()('articleVersionsTab') }}</h3>
      <p>{{ t()('articleVersionsHelp') }}</p>
    }
    <p>{{ t()('guideLookup') }}</p>
    <p>{{ t()('guideCatalogColumns') }}</p>
    <p>
      {{ t()('guideArticleSearchLimit') }}
    </p>
    <p>{{ t()('guideRegister') }}</p>
    <nabs-master-data-glossary [entries]="entries()" />
    @if (unitRoles.allowed('read')) {
      <h3>{{ t()('unitRoles') }}</h3>
      <p>{{ t()('unitRolesHelp') }}</p>
      <p>{{ t()('unitRolesExamples') }}</p>
    }`,
})
export class ProductGuide {
  readonly assignment = input(false);
  protected readonly entries = computed(() =>
    this.assignment() ? classifiedProductGlossary : productGlossary,
  );
  readonly t = inject(Preferences).t;
  protected readonly unitRoles = inject(ArticleUnitRolesApi);
}

@Component({
  selector: 'nabs-classified-product-guide',
  imports: [ProductGuide],
  template: `<nabs-product-guide [assignment]="true" />`,
})
export class ClassifiedProductGuide {}

@Component({
  imports: [HlmButton, ActionIcon, PageHeading, RouterLink, ArticleCatalog],
  template: `
    <nabs-page-heading
      [title]="t()('products')"
      [showTitle]="false"
      [settings]="catalog.columnSettings()"
      settingsLabel="catalogColumns"
      [description]="t()('productIntro')"
    >
      @if (api.canReadClassification()) {
        <a
          hlmBtn
          variant="outline"
          routerLink="/products"
          [queryParams]="{ view: catalog.catalogue() ? null : 'catalogue' }"
          queryParamsHandling="merge"
          ><nabs-action-icon
            [action]="catalog.catalogue() ? 'list' : 'catalogue'"
          />{{ t()(catalog.catalogue() ? 'catalogueLeave' : 'catalogue') }}</a
        >
      }
      @if (api.canRegisterArticles()) {
        <a hlmBtn routerLink="/products/new"
          ><nabs-action-icon action="create" />{{ t()('register') }}</a
        >
      }
    </nabs-page-heading>
    <nabs-article-catalog #catalog />
  `,
})
export class Products {
  readonly api = inject(ArticleApi);
  readonly t = inject(Preferences).t;
}

@Component({
  imports: [
    HlmLabel,
    HlmInput,
    HlmButton,
    RecordTags,
    RequiredFields,
    ActionIcon,
    ActionGroup,
    NgTemplateOutlet,
    ArticleCommercialFacts,
    ArticleSalesText,
    ArticleShelfStock,
    ArticleGallery,
    ArticlePicture,
    Term,
    Feedback,
    PageHeading,
    Section,
    RouterLink,
    ReactiveFormsModule,
    ArticleUnitRolesSection,
    ArticleAssignmentSection,
    ArticleManagement,
    BusinessDocuments,
    ArticleBom,
    ArticleFacts,
    PriceDevelopment,
    ArticleHistory,
    PageTabs,
    ArticleVersions,
    DeliveredUnitWhereUsed,
  ],
  template: `
    <nabs-page-heading
      [title]="resultArticle()?.name ?? t()('details')"
      [subtitle]="headingSku()"
      [crumbs]="crumbs"
      [figures]="showPrices() ? figures : undefined"
    >
      <ng-template #figures>
        @if (resultArticle(); as record) {
          <nabs-price-development [sku]="record.sku" />
        }
      </ng-template>
      @if (resultArticle(); as record) {
        <nabs-action-group>
          @if (canRename() && !editing()) {
            <button hlmBtn type="button" (click)="startRename(record)">
              <nabs-action-icon action="edit" />
              {{ t()('articleEdit') }}
            </button>
          }
          @if (bomScope(record.sku); as scope) {
            <ng-template #directory>
              <a
                hlmBtn
                [variant]="!canRename() ? 'default' : 'outline'"
                [routerLink]="bomExplorer"
                [queryParams]="{
                  tenant: scope.tenant,
                  organization: scope.organization,
                  sku: record.sku,
                }"
                ><nabs-action-icon action="open" />{{ t()('bomDirectory') }}</a
              >
            </ng-template>
            @if (canRename()) {
              <ng-template #secondary
                ><ng-container [ngTemplateOutlet]="directory"
              /></ng-template>
            } @else {
              <ng-container [ngTemplateOutlet]="directory" />
            }
          }
          <ng-template #more>
            @if (bomScope(record.sku); as scope) {
              <a
                hlmBtn
                variant="outline"
                [routerLink]="[bomExplorer, 'where-used', record.sku]"
                [queryParams]="scope"
                ><nabs-action-icon action="search" />{{
                  t()('bomWhereUsed')
                }}</a
              >
            }
          </ng-template>
        </nabs-action-group>
      }
    </nabs-page-heading>
    <div #statusArea id="article-status" tabindex="-1">
      <nabs-feedback
        [tone]="tone()"
        [message]="status() === 'loaded' ? '' : t()(status())"
      />
      @if (status() === 'recordScopeSelect' && selectionLabel(); as label) {
        <p>{{ label }}</p>
      }
    </div>
    @if (resultArticle(); as record) {
      @let same = record.id.toLowerCase() === id().toLowerCase();
      @if (same) {
        <!-- The picture and the key figures head every view of the article. -->
        <div class="article-head">
          @if (headPicture(); as picture) {
            @if (picture.article === record.id) {
              <a
                class="article-head-picture"
                routerLink="."
                fragment="images"
                [queryParams]="tabQuery()"
                [attr.aria-label]="t()('pimGallery')"
                ><nabs-article-picture
                  size="header"
                  [articleId]="record.id"
                  [imageId]="picture.id"
                  [label]="record.name"
              /></a>
            }
          }
          <nabs-article-facts
            [articleId]="record.id"
            [sku]="record.sku"
            [revision]="record.revision"
            [salesPrice]="salesPrice()"
            [usedIn]="usedIn()"
          />
        </div>
      }
      <nabs-page-tabs
        id="article-tasks"
        [label]="t()('articleSections')"
        [route]="['/products', id()]"
        [queryParams]="tabQuery()"
        [sections]="sections()"
        [current]="section()"
      />
      <!-- Keep the strip in place even while a section is only a loading message. -->
      <div
        class="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start max-[761px]:min-h-[calc(var(--shell-scroll-height)-var(--control)-2*var(--section-gap))]"
      >
        <!-- Overview: what a person needs to know and change about the
             article, as sections on one page. -->
        <div
          [id]="'article-' + 'overview'"
          class="article-overview"
          [hidden]="section() !== 'overview'"
        >
          <div class="article-main">
            <nabs-section [title]="t()('general')">
              <dl class="entity-details">
                <dt><nabs-term term="sku" /></dt>
                <dd>{{ record.sku }}</dd>
                <dt>{{ t()('name') }}</dt>
                <dd>{{ record.name }}</dd>
                <dt>{{ t()('tags') }}</dt>
                <dd>
                  <nabs-record-tags
                    kind="article"
                    [id]="record.id"
                    [tags]="record.tags ?? []"
                  />
                </dd>
                <!-- The version (v1.0) in the heading names the article; the
                     record's change counter is not shown. -->
              </dl>
              @if (canRename() && editing()) {
                <form
                  class="form-width"
                  (submit)="$event.preventDefault(); saveName(record)"
                >
                  <label
                    hlmLabel
                    class="mt-3 mb-1 first:mt-0"
                    for="article-rename"
                    >{{ t()('name') }}</label
                  >
                  <input
                    hlmInput
                    id="article-rename"
                    #renameInput
                    [formControl]="name"
                    [readOnly]="renameBusy() || renameRequiresRead()"
                    required
                  />
                  <div class="actions">
                    @if (renameRequiresRead()) {
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        (click)="reloadRecord()"
                      >
                        <nabs-action-icon action="retry" />
                        {{ t()('retryArticle') }}
                      </button>
                    } @else {
                      <button hlmBtn type="submit" [disabled]="renameBusy()">
                        <nabs-action-icon action="save" />
                        {{ t()('save') }}
                      </button>
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        [disabled]="renameBusy()"
                        (click)="editing.set(false)"
                      >
                        <nabs-action-icon action="cancel" />
                        {{ t()('cancel') }}
                      </button>
                    }
                  </div>
                  @if (renameStatus(); as message) {
                    <nabs-feedback [message]="t()(message)" />
                  }
                </form>
              }
            </nabs-section>
            @if (canReadClassification() && same) {
              @for (article of [record]; track article.id) {
                <div [id]="'article-' + 'classification'">
                  <nabs-article-assignment [articleId]="article.id" />
                </div>
              }
            }
            @if (same) {
              <nabs-article-commercial
                [article]="record"
                (refreshedArticle)="acceptManagementReadback($event)"
                (kind)="articleKind.set({ article: record.id, kind: $event })"
                (priced)="
                  articlePrice.set({ article: record.id, price: $event })
                "
              />
              <nabs-article-sales-text
                [article]="record"
                (refreshedArticle)="acceptManagementReadback($event)"
              />
            }
            @if (unitRoles.allowed('read')) {
              @for (article of [record]; track article.id) {
                <div [id]="'article-' + 'units'">
                  <nabs-article-unit-roles [articleId]="article.id" />
                </div>
              }
            }
            @if (canReadManagement() && same) {
              <div [id]="'article-' + 'management'">
                <nabs-article-management
                  [article]="record"
                  [open]="anchor() === 'management'"
                  (reloadArticle)="reloadRecord()"
                  (refreshedArticle)="acceptManagementReadback($event)"
                />
              </div>
            }
          </div>
          <div class="article-side">
            @if (canReadManagement() && same) {
              <div [id]="'article-' + 'images'">
                <nabs-article-gallery
                  class="block rounded-lg border bg-card px-4 py-(--section-gap) text-card-foreground"
                  [article]="record"
                  (primary)="
                    headPicture.set(
                      $event ? { article: record.id, id: $event } : null
                    )
                  "
                />
              </div>
            }
            @if (same) {
              <nabs-article-shelves [sku]="record.sku" />
            }
          </div>
        </div>
        @if (section() === 'bom' && same && !deciding()) {
          <div [id]="'article-' + 'bom'" class="grid gap-(--content-gap)">
            @if (bomScope(record.sku)) {
              <nabs-article-bom
                [articleId]="record.id"
                [sku]="record.sku"
                [name]="record.name"
                [revisions]="revisions()?.found ?? null"
                [revision]="bomRevision()"
              />
            }
            @if (showUnits()) {
              <div [id]="'article-' + 'delivered'">
                <nabs-delivered-unit-where-used [articleId]="record.id" />
              </div>
            }
          </div>
        }
        @if (canReadDocuments() && same) {
          @for (article of [record]; track article.id) {
            <div
              [id]="'article-' + 'documents'"
              [hidden]="section() !== 'documents'"
            >
              <nabs-business-documents
                kind="article"
                [active]="section() === 'documents'"
                [entityId]="article.id"
                [scope]="api.grant()"
                [files]="true"
              />
            </div>
          }
        }
        @if (
          canReadManagement() &&
          (section() === 'history' || versionEditor()?.hasOpenEdit()) &&
          same
        ) {
          <div
            [id]="'article-' + 'history'"
            class="article-history"
            [hidden]="section() !== 'history'"
          >
            <nabs-article-versions
              [articleId]="record.id"
              [active]="section() === 'history'"
              [sku]="record.sku"
              (released)="acceptVersion($event)"
            />
            @if (section() === 'history') {
              <nabs-article-history [articleId]="record.id" />
            }
          </div>
        }
      </div>
    } @else if (tone() === 'error') {
      <div class="actions">
        @if (
          status() === 'unavailable' || status() === 'articleContextChanged'
        ) {
          <button hlmBtn variant="outline" type="button" (click)="retry()">
            <nabs-action-icon action="retry" />
            {{ t()('retryArticle') }}
          </button>
        }
        @if (
          (loopback || identity.available()) &&
          (status() === 'tokenMissing' || (loopback && status() === 'denied'))
        ) {
          <a
            hlmBtn
            variant="outline"
            routerLink="/local-access"
            [queryParams]="accessQuery()"
            ><nabs-action-icon action="login" />{{
              t()(loopback ? 'access' : 'workspaceAccess')
            }}</a
          >
        } @else {
          <a hlmBtn variant="outline" routerLink="/products"
            ><nabs-action-icon action="back" />{{ t()('backToProducts') }}</a
          >
        }
      </div>
    }
  `,
  styles: `
    .article-head {
      display: flex;
      align-items: stretch;
      gap: var(--content-gap);
      min-inline-size: 0;
    }
    .article-head > nabs-article-facts {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .article-head-picture {
      display: flex;
      flex: none;
      border-radius: var(--radius-md, 6px);
    }
    .article-head-picture:has(> [hidden]) {
      display: none;
    }
    .article-overview:not([hidden]) {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--content-gap);
      align-items: start;
    }
    .article-main,
    .article-side {
      display: grid;
      gap: var(--content-gap);
      min-inline-size: 0;
    }
    .article-history:not([hidden]) {
      display: grid;
      gap: var(--content-gap);
    }
    @media (min-width: 1180px) {
      .article-overview:not([hidden]) {
        grid-template-columns: minmax(0, 1fr) minmax(18rem, 22rem);
      }
    }
    @media (max-width: 640px) {
      .article-head {
        flex-direction: column;
      }
    }
  `,
})
export class ProductDetail {
  protected readonly bomExplorer = bomExplorerRoute;
  /** The gallery's primary image, kept while other tabs are open. */
  protected readonly headPicture = signal<{
    article: string;
    id: string;
  } | null>(null);
  readonly loopback = isLoopback();
  readonly identity = inject(BrowserIdentity);
  private readonly prefs = inject(Preferences);
  private readonly assembly = inject(AssemblySetting);
  readonly t = this.prefs.t;
  readonly crumbs = productsCrumb;
  readonly status = signal<Message>('busy');
  readonly resultArticle = signal<Article | null>(null);
  readonly tone = signal<'neutral' | 'success' | 'error'>('neutral');
  readonly statusArea =
    viewChild.required<ElementRef<HTMLDivElement>>('statusArea');
  protected readonly api = inject(ArticleApi);
  protected bomScope(sku: string) {
    return validSku(sku) &&
      this.api.canPlan() &&
      !this.assembly.tradesOnly() &&
      this.api.freshCredential() &&
      !this.accessError()
      ? recordScopeQuery(this.api.grant())
      : undefined;
  }
  protected readonly showPrices = computed(
    () =>
      !!this.resultArticle() &&
      !this.accessError() &&
      this.api.canSeePurchasePrices() &&
      !!this.api.grant()?.permissions.includes(purchaseOrderRead),
  );
  protected readonly canRename = this.api.canRenameArticles;
  protected readonly editing = signal(false);
  protected readonly name = new FormControl('', { nonNullable: true });
  protected readonly renameBusy = signal(false);
  protected readonly renameRequiresRead = signal(false);
  protected readonly renameStatus = signal<Message | null>(null);
  private readonly renameInput =
    viewChild<ElementRef<HTMLInputElement>>('renameInput');
  private destroyed = false;
  protected readonly canReadClassification = this.api.canReadClassification;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  protected readonly id = computed(() => this.params().get('id') ?? '');
  private readonly scope = computed(() => recordLinkScope(this.query()), {
    // Selecting another view within the same scoped Article is not a scope change.
    equal: (previous, next) =>
      previous === next ||
      (!!previous &&
        !!next &&
        previous !== 'invalid' &&
        next !== 'invalid' &&
        previous.tenant_id === next.tenant_id &&
        previous.organization_id === next.organization_id),
  });
  protected readonly selectionLabel = computed(() => {
    const scope = this.scope();
    return scope && scope !== 'invalid' ? this.api.scopeLabel(scope) : null;
  });
  readonly accessQuery = computed(() => ({
    returnTo: recordReturnTarget(
      this.router.lastSuccessfulNavigation()?.finalUrl?.toString(),
    ),
  }));
  private readonly accessError = computed((): Message | null => {
    if (!isArticleId(this.id())) return 'invalidId';
    if (!this.api.freshCredential()) return 'tokenMissing';
    const scope = this.scope();
    const selected = this.api.grant();
    if (scope)
      return recordScopeStatus(
        scope,
        selected,
        this.api.grants(),
        'master-data.article.read',
      );
    return this.api.canSearchArticles() ||
      (!selected && this.api.usingManualCredential())
      ? null
      : 'denied';
  });
  // `NM-PLATE-12 · v1.1`: the article number with its current version.
  protected readonly headingSku = computed(() => {
    const record = this.resultArticle();
    if (!record) return undefined;
    const version = record.currentVersion?.label;
    return version ? `${record.sku} · ${version}` : record.sku;
  });
  protected readonly versionEditor = viewChild(ArticleVersions);
  protected readonly canReadManagement = computed(
    () => this.api.canSearchArticles() && !this.accessError(),
  );
  protected readonly canReadDocuments = computed(
    () =>
      this.canReadManagement() &&
      !!this.api.grant()?.permissions.includes(documentReadGrant),
  );
  protected readonly unitRoles = inject(ArticleUnitRolesApi);
  protected readonly canFindUnits = computed(() =>
    canFindDeliveredUnits(this.api.grant()?.permissions),
  );
  protected readonly articleKind = signal<{
    article: string;
    kind: ArticleKind | null;
  } | null>(null);
  // Trading goods and services are never built into delivered machines.
  protected readonly showUnits = computed(() => {
    const known = this.articleKind();
    const trade =
      known?.article === this.resultArticle()?.id &&
      (known?.kind === 'goods' || known?.kind === 'service');
    return this.canFindUnits() && !trade;
  });
  protected readonly articlePrice = signal<{
    article: string;
    price: string | null;
  } | null>(null);
  protected readonly salesPrice = computed(() => {
    const known = this.articlePrice();
    return known?.article === this.resultArticle()?.id
      ? (known?.price ?? null)
      : null;
  });
  private readonly fragment = toSignal(this.route.fragment, {
    requireSync: true,
  });
  // The article's bills of materials: an assembly opens on its tree, below
  // the picture, stock and prices that head every view.
  private readonly bomArticles = inject(BomArticles);
  private readonly bomAccess = bomExplorerAccess(signal(null));
  protected readonly revisions = signal<{
    sku: string;
    found: readonly ArticleRevision[] | null;
  } | null>(null);
  /** Whether the article is an assembly is still being read. */
  protected readonly deciding = computed(() => {
    const sku = this.resultArticle()?.sku;
    return !!sku && !!this.bomScope(sku) && this.revisions()?.sku !== sku;
  });
  protected readonly bomRevision = computed(() =>
    fragmentRevision(this.fragment()),
  );
  protected readonly usedIn = signal<{ count: number; more: boolean } | null>(
    null,
  );
  private readonly readUsedIn = effect((onCleanup) => {
    const sku = this.resultArticle()?.sku;
    this.usedIn.set(null);
    if (!sku || !this.bomScope(sku)) return;
    const active = new AbortController();
    onCleanup(() => active.abort());
    const owner = untracked(() => this.bomAccess.owner(active.signal));
    void readWhereUsed(owner, { sku }, 'direct', '', null, false, 50).then(
      (result) => {
        if (!owner.current() || !('value' in result)) return;
        const { items, next } = result.value;
        const parents = new Set(
          items.flatMap((row) =>
            row.kind === 'direct' ? [row.parent.sku] : [],
          ),
        );
        this.usedIn.set({ count: parents.size, more: !!next });
      },
    );
  });
  private readonly readRevisions = effect((onCleanup) => {
    const sku = this.resultArticle()?.sku;
    if (!sku || !this.bomScope(sku)) return;
    const active = new AbortController();
    onCleanup(() => active.abort());
    const owner = untracked(() =>
      this.bomAccess.owner(
        AbortSignal.any([active.signal, AbortSignal.timeout(5000)]),
      ),
    );
    void this.bomArticles.read(owner, [sku]).then((found) => {
      if (!active.signal.aborted)
        this.revisions.set({ sku, found: found && (found.get(sku) ?? []) });
    });
  });
  // Four views at most (one record's tabs): the overview with every fact
  // and edit, the structure, the files and the past.
  protected readonly sections = computed(() => {
    const t = this.t();
    const bom = !!this.bomScope(this.resultArticle()?.sku ?? '');
    const all: {
      fragment: string;
      label: string;
      shown: boolean;
    }[] = [
      { fragment: 'overview', label: t('articleOverview'), shown: true },
      {
        fragment: 'bom',
        label: t(bom ? 'articleBomTab' : 'unitWhereUsedTab'),
        shown: bom || this.showUnits(),
      },
      {
        fragment: 'documents',
        label: t('articleFilesTab'),
        shown: this.canReadDocuments(),
      },
      {
        fragment: 'history',
        label: t('articleVersionsHistoryTab'),
        shown: this.canReadManagement(),
      },
    ];
    return all.filter((section) => section.shown);
  });
  // Sections stay bookmarkable by fragment, as text tabs of one record.
  protected readonly tabQuery = computed(() => {
    const query = this.query();
    return Object.fromEntries(query.keys.map((key) => [key, query.get(key)]));
  });
  /** The anchor within the overview that an older link or the picture names. */
  protected readonly anchor = computed(() => {
    const fragment =
      this.fragment() ??
      (this.query().has('assignment') ? 'classification' : null);
    return fragment && overviewAnchors.includes(fragment) ? fragment : null;
  });
  protected readonly section = computed(() => {
    // Document bookmarks (#document-<id>) open inside the documents tab;
    // links to the former views open the view that holds them now.
    const raw = documentFragment(this.fragment())
      ? 'documents'
      : this.fragment();
    const shown = (fragment: string | null) =>
      this.sections().some((section) => section.fragment === fragment);
    const fragment =
      raw === 'delivered' || raw?.startsWith(`${bomView}/`)
        ? bomView
        : raw === 'versions'
          ? 'history'
          : raw;
    if (shown(fragment)) return fragment as string;
    // Without a named view an assembly opens on its tree.
    if (this.anchor() || !shown(bomView)) return 'overview';
    if (this.deciding()) return '';
    return this.revisions()?.found?.length ? bomView : 'overview';
  });
  private active?: AbortController;

  constructor() {
    // A link to a former tab (#classification, #units, #management) or the
    // picture (#images) scrolls to its section of the overview.
    afterRenderEffect(() => {
      const anchor = this.anchor();
      if (!anchor || !this.resultArticle()) return;
      document
        .getElementById(`article-${anchor}`)
        ?.scrollIntoView({ block: 'start' });
    });
    inject(AssistantPanel).about(() => {
      const article = this.resultArticle();
      return article
        ? { kind: 'article', code: article.sku, name: article.name }
        : null;
    });
    inject(DocumentTitle).record(() => this.resultArticle()?.sku);
    inject(WorkspaceRecords).watch(() => {
      const article = this.resultArticle();
      return article &&
        !this.accessError() &&
        article.id.toLowerCase() === this.id().toLowerCase()
        ? {
            area: 'articleCatalog',
            route: ['/products', article.id],
            label: `${article.sku} · ${article.name}`,
          }
        : null;
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.active?.abort();
    });
    let registration = this.router.currentNavigation()?.extras.info as
      RegistrationNotice | undefined;
    let previous:
      | { id: string; context: ReturnType<ArticleApi['scopedContext']> }
      | undefined;
    effect(() => {
      const id = this.id();
      const scope = this.scope();
      const context = this.api.scopedContext();
      const error = this.accessError();
      const changed = previous?.id === id && previous.context !== context;
      previous = { id, context };
      this.active?.abort();
      this.editing.set(false);
      this.renameRequiresRead.set(false);
      this.renameStatus.set(null);
      this.name.reset();
      this.resultArticle.set(null);
      const saved = registration;
      registration = undefined;
      if (
        saved?.registered?.id === id &&
        saved.context === context &&
        this.api.freshCredential()
      )
        this.show({ article: saved.registered }, 'saved');
      else if (error || (!scope && changed))
        this.show({ error: error ?? 'articleContextChanged' }, 'loaded');
      else untracked(() => void this.fetch(id));
    });
  }

  protected startRename(record: Article) {
    if (!this.canRename() || this.accessError() || this.renameBusy()) return;
    this.name.setValue(record.name);
    this.renameStatus.set(null);
    this.editing.set(true);
    requestAnimationFrame(() => this.renameInput()?.nativeElement.focus());
  }

  protected reloadRecord() {
    this.editing.set(false);
    this.renameRequiresRead.set(false);
    this.statusArea().nativeElement.focus();
    void this.fetch(this.id());
  }

  // A release changes only the current version, not the article revision.
  protected acceptVersion(version: { id: string; label: string }) {
    this.resultArticle.update(
      (article) => article && { ...article, currentVersion: version },
    );
  }

  protected acceptManagementReadback(article: Article) {
    const current = this.resultArticle();
    if (this.accessError() || current?.id !== article.id) return;
    this.editing.set(false);
    this.renameRequiresRead.set(false);
    this.renameStatus.set(null);
    this.show({ article }, 'loaded');
  }

  protected async saveName(record: Article) {
    if (
      !this.editing() ||
      this.renameBusy() ||
      this.renameRequiresRead() ||
      !this.canRename() ||
      this.accessError() ||
      this.resultArticle() !== record
    )
      return;
    const name = this.name.value;
    if (name === record.name) {
      this.editing.set(false);
      return;
    }
    if (!name.trim() || Array.from(name).length > 120 || /\p{Cc}/u.test(name)) {
      this.renameStatus.set(blank(name) ? null : 'articleRenameInvalid');
      this.renameInput()?.nativeElement.focus();
      return;
    }
    const context = this.api.scopedContext();
    const current = () =>
      !this.destroyed &&
      context === this.api.scopedContext() &&
      this.api.credentialStillCurrent() &&
      !this.accessError() &&
      this.resultArticle() === record;
    this.renameBusy.set(true);
    this.renameStatus.set('busy');
    try {
      const saved = await this.api.rename(record, name);
      if (!current()) return;
      if ('error' in saved && saved.error !== 'unavailable') {
        this.renameStatus.set(saved.error);
        this.renameRequiresRead.set(saved.error !== 'invalid');
        return;
      }
      const readback = await this.api.get(record.id);
      if (!current()) return;
      if (
        'article' in readback &&
        readback.article.sku === record.sku &&
        readback.article.revision === record.revision + 1 &&
        readback.article.name === name
      ) {
        this.editing.set(false);
        this.statusArea().nativeElement.focus();
        this.show(readback, 'articleRenamed');
      } else {
        this.renameStatus.set('articleRenameUnverified');
        this.renameRequiresRead.set(true);
      }
    } finally {
      this.renameBusy.set(false);
    }
  }

  retry() {
    if (
      this.status() !== 'unavailable' &&
      this.status() !== 'articleContextChanged'
    )
      return;
    this.statusArea().nativeElement.focus();
    void this.fetch(this.id());
  }

  private async fetch(id: string) {
    const error = this.accessError();
    if (error) {
      this.show({ error }, 'loaded');
      return;
    }
    const context = this.api.scopedContext();
    const controller = new AbortController();
    this.active = controller;
    this.resultArticle.set(null);
    this.tone.set('neutral');
    this.status.set('busy');
    const result = await this.api.get(id, controller.signal);
    if (
      !controller.signal.aborted &&
      this.api.scopedContext() === context &&
      this.api.credentialStillCurrent() &&
      this.id() === id &&
      !this.accessError()
    )
      this.show(result, 'loaded');
  }

  private show(result: Result, success: 'saved' | 'loaded' | 'articleRenamed') {
    if ('error' in result) {
      this.tone.set('error');
      this.status.set(result.error);
    } else {
      this.resultArticle.set(result.article);
      this.tone.set('success');
      this.status.set(success);
    }
  }
}
