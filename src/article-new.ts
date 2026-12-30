import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import {
  Component,
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { type CanDeactivateFn, Router, RouterLink } from '@angular/router';
import {
  LucideBanknote,
  LucideImage,
  LucideListChecks,
  LucidePackage,
  LucideSparkles,
} from '@lucide/angular';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmStepperImports } from '@spartan-ng/helm/stepper';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { debounceTime, map } from 'rxjs';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { ArticleApi, isLoopback, type Article } from './article-api';
import { ArticleNewUnits } from './article-new-units';
import { readArticleCatalog, type CatalogArticle } from './article-catalog-api';
import {
  listClassification,
  readClassificationRevision,
  saveAssignment,
  type ClassificationReference,
} from './article-classification-api';
import {
  articleKindLabels,
  articleCommercialWrite,
  articleKinds,
  eurPerEach,
  vatLabels,
  vatPercents,
  type VatPercent,
  isSupplierArticleNumber,
  setArticleCommercial,
  type ArticleKind,
  type CommercialInput,
} from './article-commercial-api';
import {
  articleImageWrite,
  imageTypes,
  readArticleImages,
} from './article-management-api';
import {
  AssignmentFields,
  assignmentFields,
  assignmentValues,
  type Field,
} from './assignment-fields';
import { BrowserIdentity } from './browser-identity';
import { UploadTask } from './document-upload-task';
import { DocumentTextEditor } from './document-text-editor';
import { saveSalesText } from './document-text-api';
import { textProblem } from './document-text';
import { formatForFile, uploadAccept } from './document-types';
import { documentGrants } from './documents-api';
import { inboxTitle, uploadToInbox } from './documents-inbox-upload';
import type { Message } from './messages';
import type { PartnerReference } from './partner-api';
import type { ProposalDraft } from './workspace-proposal-api';
import { CompanyPrices } from './company-prices';
import { entryProblem, focusField } from './entry-problem';
import { Preferences } from './preferences';
import { Values } from './values';
import { recordScopeQuery } from './record-links';
import { RecordTags } from './record-tags';
import { blank, onlyMissing, RequiredFields } from './required-fields';
import { SalesCustomerSearch } from './sales-customer-search';
import { SearchCenter } from './search-center';
import { changeTags, sameTag, TagVocabulary } from './tags-api';
import { Feedback, PageHeading, type Crumb } from './ui';
import { shownAmount } from './typed-number';

/** Why an article number cannot be used, said at the field. */
/** A book's number: 978 or 979 and ten more digits, however it is written. */
function isIsbn(value: string) {
  return /^97[89]\d{10}$/.test(value.replace(/[\s-]/g, ''));
}

function skuProblem(value: string): Message | null {
  if (!value || /^[A-Z0-9-]{1,32}$/.test(value)) return null;
  if (/\s/.test(value)) return 'skuNoSpaces';
  return 'skuHint';
}

/** An article number from the name: "Magnetventil 24 V DC" gives
 * "MAGNETVENTIL-24-V-DC". The person changes it freely. */
export function suggestedSku(name: string): string {
  const words = name
    .toUpperCase()
    .replace(/Ä/g, 'AE')
    .replace(/Ö/g, 'OE')
    .replace(/Ü/g, 'UE')
    .replace(/ß/g, 'SS')
    .normalize('NFD')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 4)
    .map((word) => word.slice(0, 12));
  let sku = '';
  for (const word of words) {
    const next = sku ? `${sku}-${word}` : word;
    if (next.length > 32) break;
    sku = next;
  }
  return sku;
}

const crumbs = [
  { label: 'products', route: '/products' },
] as const satisfies readonly Crumb[];

type Picture = { file: File; url: string };
type ClassChoice = { id: string; revision: number; name: string };

/** Creating an article in steps: article no. and name are enough to create it
 * from any step; prices, attributes, tags, images and files are optional and
 * follow in the same save. */
@Component({
  imports: [
    RecordIcon,
    HlmTooltip,
    ActionIcon,
    ArticleNewUnits,
    AssignmentFields,
    DocumentTextEditor,
    Feedback,
    HlmButton,
    HlmCardImports,
    HlmInput,
    HlmInputGroupImports,
    HlmLabel,
    HlmNativeSelectImports,
    HlmStepperImports,
    HlmToggleGroupImports,
    LucideImage,
    LucideSparkles,
    PageHeading,
    ReactiveFormsModule,
    RecordTags,
    RequiredFields,
    RouterLink,
    SalesCustomerSearch,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('articleNewTitle')"
      [description]="t()('articleNewIntro')"
      [crumbs]="crumbs"
    />
    @if (prefilled()) {
      <nabs-feedback [message]="t()('articleNewFromAssistant')" />
    }
    <!-- A fresh form after each save, so nothing is marked as missing. -->
    @for (round of [round()]; track round) {
      <form
        id="article-new"
        class="new-article"
        [formGroup]="form"
        novalidate
        [attr.aria-busy]="busy()"
        (ngSubmit)="save()"
      >
        <hlm-stepper
          [label]="t()('articleNewSteps')"
          [step]="step()"
          (selectedIndexChange)="step.set($event)"
        >
          <hlm-step
            [label]="t()('articleNewBasics')"
            [icon]="icons.basics"
            [completed]="complete()"
          >
            <div class="columns">
              <div class="column">
                <section hlmCard aria-labelledby="article-new-basics">
                  <div hlmCardHeader>
                    <h2 hlmCardTitle id="article-new-basics">
                      {{ t()('articleNewBasics') }}
                    </h2>
                  </div>
                  <div hlmCardContent class="fields">
                    <div class="field wide">
                      <label hlmLabel for="name">{{ t()('name') }}</label>
                      <input
                        hlmInput
                        #name
                        id="name"
                        formControlName="name"
                        maxlength="120"
                        required
                        autocomplete="off"
                        [attr.aria-invalid]="nameInvalid()"
                        [aria-describedby]="
                          similar().length
                            ? 'product-name-hint article-new-similar'
                            : 'product-name-hint'
                        "
                      />
                      <small id="product-name-hint">{{
                        t()('articleNameHint')
                      }}</small>
                      @if (similar().length) {
                        <p
                          id="article-new-similar"
                          class="similar"
                          role="status"
                        >
                          {{ t()('articleNewSimilar') }}
                          @for (
                            match of similar();
                            track match.id;
                            let last = $last
                          ) {
                            <a
                              [routerLink]="['/products', match.id]"
                              [queryParams]="scopeQuery()"
                              ><nabs-record-icon
                                class="me-1.5 align-[-0.15em]"
                                kind="article"
                              /><bdi>{{ match.sku }} · {{ match.name }}</bdi></a
                            >{{ last ? '' : ',' }}
                          }
                          – {{ t()('articleNewSimilarHint') }}
                        </p>
                      }
                    </div>
                    <div class="field">
                      <label hlmLabel for="sku">{{ t()('sku') }}</label>
                      <hlm-input-group>
                        <input
                          hlmInputGroupInput
                          #sku
                          id="sku"
                          formControlName="sku"
                          maxlength="32"
                          required
                          spellcheck="false"
                          autocomplete="off"
                          [attr.aria-invalid]="skuInvalid() || !!skuError()"
                          [aria-describedby]="
                            skuError() ? 'sku-error sku-hint' : 'sku-hint'
                          "
                          (input)="skuTyped = true"
                        />
                        @if (canProposeSku()) {
                          <hlm-input-group-addon align="inline-end">
                            <button
                              hlmInputGroupButton
                              size="icon-xs"
                              type="button"
                              [disabled]="busy() || series() === null"
                              [hlmTooltip]="t()('articleNewNextSku')"
                              [attr.aria-label]="t()('articleNewNextSku')"
                              (click)="proposeSku()"
                            >
                              <nabs-action-icon action="nextNumber" />
                            </button>
                          </hlm-input-group-addon>
                        }
                      </hlm-input-group>
                      @if (skuError(); as error) {
                        <small id="sku-error" class="error">{{
                          t()(error)
                        }}</small>
                      }
                      <small id="sku-hint">
                        @if (!skuTyped) {
                          {{ t()('articleNewSkuSuggested') }}
                        }
                        {{ t()('skuMeaning') }} {{ t()('skuExample') }}
                        {{ t()('skuHint') }}
                      </small>
                    </div>
                    @if (canSetCommercial()) {
                      <div
                        class="field wide"
                        role="group"
                        aria-labelledby="kind-label"
                      >
                        <span hlmLabel id="kind-label">{{
                          t()('articleKind')
                        }}</span>
                        <div
                          hlmToggleGroup
                          type="single"
                          variant="outline"
                          [nullable]="false"
                          class="kinds"
                          [value]="kind()"
                          (valueChange)="setKind($any($event))"
                        >
                          @for (choice of kinds; track choice) {
                            <button
                              hlmToggleGroupItem
                              type="button"
                              class="data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                              [value]="choice"
                            >
                              {{ t()(kindLabels[choice]) }}
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                </section>
                <nabs-article-new-units [service]="service()" />
              </div>
              @if (canPrepare()) {
                <section
                  hlmCard
                  class="assist-drop"
                  aria-labelledby="article-new-assist"
                  [class.dragging]="dragging() === 'assist'"
                  (dragover)="dragOver($event, 'assist')"
                  (dragleave)="dragging.set(null)"
                  (drop)="dropAssist($event)"
                >
                  <div hlmCardHeader>
                    <h2 hlmCardTitle id="article-new-assist">
                      <svg
                        lucideSparkles
                        class="assist-icon"
                        aria-hidden="true"
                      ></svg>
                      {{ t()('articleNewDropTitle') }}
                    </h2>
                  </div>
                  <div hlmCardContent class="files">
                    <small>{{
                      filing()
                        ? t()('articleNewUploading').replace(
                            '{name}',
                            filing()!
                          )
                        : t()('articleNewDropText')
                    }}</small>
                    <input
                      #assistFile
                      class="sr-only"
                      type="file"
                      tabindex="-1"
                      aria-hidden="true"
                      [accept]="uploadAccept"
                      (change)="
                        prepareFrom(assistFile.files?.[0]);
                        assistFile.value = ''
                      "
                    />
                    <button
                      hlmBtn
                      variant="outline"
                      size="sm"
                      type="button"
                      [disabled]="!!filing()"
                      (click)="assistFile.click()"
                    >
                      <nabs-action-icon action="upload" />
                      {{ t()('articleNewChooseFile') }}
                    </button>
                    @if (assistNotice(); as notice) {
                      <nabs-feedback tone="error" [message]="t()(notice)" />
                    }
                  </div>
                </section>
              }
            </div>
          </hlm-step>
          @if (canSetCommercial()) {
            <hlm-step
              [label]="t()('articleNewPrices')"
              [icon]="icons.prices"
              [completed]="pricesEntered()"
              [optional]="true"
            >
              <section
                hlmCard
                aria-labelledby="article-new-prices"
                [formGroup]="commercial"
              >
                <div hlmCardHeader>
                  <h2 hlmCardTitle id="article-new-prices">
                    {{ t()('articleNewPrices') }}
                  </h2>
                </div>
                <div hlmCardContent class="fields">
                  <div class="field">
                    <label hlmLabel for="new-article-sales-price">{{
                      format().priceLabel(
                        'articleNewSalesPrice',
                        companyPrices.includeVat()
                      )
                    }}</label>
                    <hlm-input-group>
                      <input
                        hlmInputGroupInput
                        id="new-article-sales-price"
                        formControlName="salesPrice"
                        inputmode="decimal"
                        autocomplete="off"
                        [attr.aria-invalid]="wrongPrice()?.field === 'sales'"
                        [attr.aria-describedby]="
                          wrongPrice()?.field === 'sales'
                            ? 'new-article-sales-price-error'
                            : null
                        "
                      />
                      <hlm-input-group-addon align="inline-end">
                        <span hlmInputGroupText>{{ perUnit() }}</span>
                      </hlm-input-group-addon>
                    </hlm-input-group>
                    @if (wrongPrice(); as wrong) {
                      @if (wrong.field === 'sales') {
                        <small
                          id="new-article-sales-price-error"
                          class="error"
                          >{{ wrong.text }}</small
                        >
                      }
                    }
                  </div>
                  @if (!service() && api.canSeePurchasePrices()) {
                    <div class="field">
                      <label hlmLabel for="new-article-purchase-price">{{
                        t()('articleNewPurchasePrice')
                      }}</label>
                      <hlm-input-group>
                        <input
                          hlmInputGroupInput
                          id="new-article-purchase-price"
                          formControlName="purchasePrice"
                          inputmode="decimal"
                          autocomplete="off"
                          [attr.aria-invalid]="
                            wrongPrice()?.field === 'purchase'
                          "
                          [attr.aria-describedby]="
                            wrongPrice()?.field === 'purchase'
                              ? 'new-article-purchase-price-error'
                              : margin()
                                ? 'new-article-margin'
                                : null
                          "
                        />
                        <hlm-input-group-addon align="inline-end">
                          <span hlmInputGroupText>{{ perUnit() }}</span>
                        </hlm-input-group-addon>
                      </hlm-input-group>
                      @if (wrongPrice(); as wrong) {
                        @if (wrong.field === 'purchase') {
                          <small
                            id="new-article-purchase-price-error"
                            class="error"
                            >{{ wrong.text }}</small
                          >
                        }
                      }
                      @if (margin(); as value) {
                        <small id="new-article-margin">{{
                          t()('articleNewMargin').replace('{value}', value)
                        }}</small>
                      }
                    </div>
                  }
                  @if (!service()) {
                    <div class="field">
                      <label hlmLabel for="new-article-vat">{{
                        t()('articleVat')
                      }}</label>
                      <hlm-native-select
                        selectId="new-article-vat"
                        formControlName="vatPercent"
                        [aria-describedby]="
                          vatProposed() ? 'new-article-vat-book' : null
                        "
                        (change)="vatChosen.set(true)"
                      >
                        @for (rate of vatPercents; track rate) {
                          <option hlmNativeSelectOption [value]="rate">
                            {{ t()(vatLabels[rate]) }}
                          </option>
                        }
                      </hlm-native-select>
                      @if (vatProposed()) {
                        <small id="new-article-vat-book">{{
                          t()('articleVatBook')
                        }}</small>
                      }
                    </div>
                    <div class="supplier wide">
                      <nabs-sales-customer-search
                        fieldId="new-article-supplier"
                        [role]="'supplier'"
                        [label]="t()('articlePreferredSupplier')"
                        [disabled]="busy()"
                        [initial]="draftSupplier"
                        (selected)="supplier.set($event)"
                      />
                      @if (supplier()) {
                        <div class="field">
                          <label hlmLabel for="new-article-supplier-number">{{
                            t()('articleSupplierArticleNumberInput')
                          }}</label>
                          <input
                            hlmInput
                            id="new-article-supplier-number"
                            formControlName="supplierNumber"
                            maxlength="64"
                            autocomplete="off"
                          />
                        </div>
                        <div class="field">
                          <label hlmLabel for="new-article-lead-time">{{
                            t()('articleNewLeadTime')
                          }}</label>
                          <hlm-input-group>
                            <input
                              hlmInputGroupInput
                              id="new-article-lead-time"
                              formControlName="leadTime"
                              inputmode="numeric"
                              autocomplete="off"
                              required
                            />
                            <hlm-input-group-addon align="inline-end">
                              <span hlmInputGroupText>{{
                                t()('articleNewDays')
                              }}</span>
                            </hlm-input-group-addon>
                          </hlm-input-group>
                        </div>
                      }
                    </div>
                  }
                  <nabs-document-text-editor
                    class="wide"
                    [control]="salesText"
                    inputId="new-article-sales-text"
                    label="articleSalesText"
                    [suffix]="': ' + t()('articleSalesText')"
                  />
                </div>
              </section>
            </hlm-step>
          }
          @if (canClassify() || canTag()) {
            <hlm-step
              [label]="t()('articleNewStepAttributes')"
              [icon]="icons.attributes"
              [completed]="!!attributes() || !!tags().length"
              [optional]="true"
            >
              <div class="columns">
                @if (canClassify()) {
                  <section hlmCard aria-labelledby="article-new-attributes">
                    <div hlmCardHeader class="card-head">
                      <h2 hlmCardTitle id="article-new-attributes">
                        {{ t()('articleNewAttributes') }}
                      </h2>
                      <small>{{ t()('articleNewFromClass') }}</small>
                    </div>
                    <div hlmCardContent class="fields">
                      <div class="field wide">
                        <label hlmLabel for="article-new-class">{{
                          t()('articleNewClass')
                        }}</label>
                        <hlm-native-select
                          selectId="article-new-class"
                          [value]="classKey()"
                          (valueChange)="chooseClass($event ?? '')"
                        >
                          <option hlmNativeSelectOption value="">
                            {{ t()('articleNewNoClass') }}
                          </option>
                          @for (choice of classes(); track choice.id) {
                            <option
                              hlmNativeSelectOption
                              [value]="choice.id + '@' + choice.revision"
                            >
                              {{ choice.name }}
                            </option>
                          }
                        </hlm-native-select>
                      </div>
                      @if (classNotice(); as notice) {
                        <nabs-feedback class="wide" [message]="t()(notice)" />
                      }
                      @if (attributes(); as fields) {
                        <nabs-assignment-fields
                          class="wide"
                          [fields]="fields"
                        />
                      }
                    </div>
                  </section>
                }
                @if (canTag()) {
                  <section hlmCard aria-labelledby="article-new-tags">
                    <div hlmCardHeader>
                      <h2 hlmCardTitle id="article-new-tags">
                        {{ t()('tags') }}
                      </h2>
                    </div>
                    <div hlmCardContent>
                      <nabs-record-tags
                        kind="article"
                        [id]="''"
                        [local]="true"
                        [tags]="tags()"
                        (tagsChange)="tags.set($event)"
                      />
                    </div>
                  </section>
                }
              </div>
            </hlm-step>
          }
          @if (canAddImages() || canFile()) {
            <hlm-step
              [label]="t()('articleNewMedia')"
              [icon]="icons.media"
              [completed]="!!pictures().length || !!files().length"
              [optional]="true"
            >
              <div class="columns">
                @if (canAddImages()) {
                  <section hlmCard aria-labelledby="article-new-images">
                    <div hlmCardHeader class="card-head">
                      <h2 hlmCardTitle id="article-new-images">
                        {{ t()('articleNewImages') }}
                      </h2>
                      <small>{{ t()('articleNewImagesHow') }}</small>
                    </div>
                    <div hlmCardContent class="images">
                      <div
                        class="image-drop"
                        [class.dragging]="dragging() === 'images'"
                        (dragover)="dragOver($event, 'images')"
                        (dragleave)="dragging.set(null)"
                        (drop)="dropImages($event)"
                      >
                        <svg lucideImage aria-hidden="true"></svg>
                        <strong>{{ t()('articleNewImageDrop') }}</strong>
                        <span>{{ t()('articleNewImageOr') }}</span>
                        <input
                          #imageFiles
                          class="sr-only"
                          type="file"
                          multiple
                          tabindex="-1"
                          aria-hidden="true"
                          [accept]="imageAccept"
                          (change)="
                            addImages(imageFiles.files); imageFiles.value = ''
                          "
                        />
                        <button
                          hlmBtn
                          variant="outline"
                          size="sm"
                          type="button"
                          (click)="imageFiles.click()"
                        >
                          <nabs-action-icon action="upload" />
                          {{ t()('articleNewImageChoose') }}
                        </button>
                      </div>
                      @if (pictures().length) {
                        <ul class="thumbs">
                          @for (
                            picture of pictures();
                            track picture.url;
                            let first = $first
                          ) {
                            <li [class.main]="first">
                              <img
                                [src]="picture.url"
                                [alt]="picture.file.name"
                              />
                              @if (first) {
                                <span class="main-label">{{
                                  t()('articleNewImageMain')
                                }}</span>
                              } @else {
                                <button
                                  hlmBtn
                                  variant="secondary"
                                  size="icon-sm"
                                  type="button"
                                  class="thumb-action start"
                                  [hlmTooltip]="t()('articleNewImageMakeMain')"
                                  [attr.aria-label]="
                                    t()('articleNewImageMakeMain') +
                                    ' ' +
                                    picture.file.name
                                  "
                                  (click)="makeMain(picture)"
                                >
                                  <nabs-action-icon action="star" />
                                </button>
                              }
                              <button
                                hlmBtn
                                variant="secondary"
                                size="icon-sm"
                                type="button"
                                class="thumb-action end"
                                [hlmTooltip]="t()('articleNewImageRemove')"
                                [attr.aria-label]="
                                  t()('articleNewImageRemove') +
                                  ' ' +
                                  picture.file.name
                                "
                                (click)="removePicture(picture)"
                              >
                                <nabs-action-icon action="remove" />
                              </button>
                            </li>
                          }
                        </ul>
                      }
                      <small>{{ t()('articleNewImageFirst') }}</small>
                    </div>
                  </section>
                }
                @if (canFile()) {
                  <section hlmCard aria-labelledby="article-new-files">
                    <div hlmCardHeader>
                      <h2 hlmCardTitle id="article-new-files">
                        {{ t()('articleNewFiles') }}
                      </h2>
                    </div>
                    <div hlmCardContent class="files">
                      @if (files().length) {
                        <ul>
                          @for (file of files(); track file) {
                            <li>
                              <bdi>{{ file.name }}</bdi>
                              <button
                                hlmBtn
                                variant="ghost"
                                size="icon-sm"
                                type="button"
                                [hlmTooltip]="t()('articleNewFileRemove')"
                                [attr.aria-label]="
                                  t()('articleNewFileRemove') + ' ' + file.name
                                "
                                (click)="removeFile(file)"
                              >
                                <nabs-action-icon action="remove" />
                              </button>
                            </li>
                          }
                        </ul>
                      }
                      <small>{{ t()('articleNewFilesHint') }}</small>
                      <input
                        #documentFiles
                        class="sr-only"
                        type="file"
                        multiple
                        tabindex="-1"
                        aria-hidden="true"
                        [accept]="uploadAccept"
                        (change)="
                          addFiles(documentFiles.files);
                          documentFiles.value = ''
                        "
                      />
                      <button
                        hlmBtn
                        variant="outline"
                        size="sm"
                        type="button"
                        (click)="documentFiles.click()"
                      >
                        <nabs-action-icon action="file" />
                        {{ t()('articleNewFilesChoose') }}
                      </button>
                    </div>
                  </section>
                }
              </div>
            </hlm-step>
          }
        </hlm-stepper>

        <div class="action-bar">
          @if (step() > 0) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="step.set(step() - 1)"
            >
              <nabs-action-icon action="back" />
              {{ t()('flowBack') }}
            </button>
          }
          @if (steps().at(step() + 1); as next) {
            <button hlmBtn variant="outline" type="button" (click)="goOn()">
              <nabs-action-icon action="next" />
              {{ t()('articleNewNext').replace('{step}', t()(next)) }}
            </button>
          }
          <button
            hlmBtn
            type="submit"
            [disabled]="busy() || !!skuError()"
            (click)="createNext(false)"
          >
            <nabs-action-icon action="save" />
            {{ t()('articleNewCreate') }}
          </button>
          <button
            hlmBtn
            variant="outline"
            type="submit"
            [disabled]="busy() || !!skuError()"
            (click)="createNext(true)"
          >
            <nabs-action-icon action="create" />
            {{ t()('articleNewCreateNext') }}
          </button>
          @if (status(); as message) {
            <nabs-feedback
              id="product-feedback"
              [tone]="busy() ? 'neutral' : 'error'"
              [message]="t()(message)"
            />
            @if (
              loopback && (message === 'tokenMissing' || message === 'denied')
            ) {
              <a routerLink="/local-access">{{ t()('access') }}</a>
            }
          }
          <a hlmBtn variant="outline" class="cancel" routerLink="/products"
            ><nabs-action-icon action="cancel" />{{ t()('cancel') }}</a
          >
        </div>
      </form>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .assist-drop {
      border-style: dashed;
    }
    .assist-drop h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .image-drop span,
    small {
      color: var(--muted);
    }
    .assist-icon {
      flex: none;
      inline-size: 1.25rem;
      block-size: 1.25rem;
      color: var(--accent);
    }
    .dragging {
      background: color-mix(in srgb, var(--accent) 15%, var(--surface));
    }
    .new-article,
    .column {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
    }
    .columns {
      display: grid;
      grid-template-columns: minmax(0, 2.2fr) minmax(16rem, 1fr);
      gap: var(--section-gap);
      align-items: start;
    }
    .columns > :only-child {
      grid-column: 1 / -1;
    }
    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-2);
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
    .wide {
      grid-column: 1 / -1;
    }
    .error {
      color: var(--error);
    }
    .similar {
      margin: 0;
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-md);
      background: color-mix(in srgb, var(--warning) 14%, var(--surface));
      font-size: 0.875rem;
    }
    .similar a {
      font-weight: 600;
    }
    .kinds {
      display: flex;
      flex-wrap: wrap;
      inline-size: 100%;
    }
    .kinds > button {
      flex: 1 1 8rem;
    }
    .supplier {
      display: grid;
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 0.8fr);
      gap: var(--space-3);
      align-items: start;
    }
    .images {
      display: grid;
      gap: var(--space-2);
    }
    .image-drop {
      display: grid;
      justify-items: center;
      gap: var(--space-1);
      padding: var(--space-5) var(--space-3);
      border: 1.5px dashed var(--edge-strong);
      border-radius: var(--radius-lg);
      text-align: center;
    }
    .image-drop svg {
      inline-size: 1.75rem;
      block-size: 1.75rem;
      color: var(--muted);
    }
    .thumbs {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .thumbs li {
      position: relative;
      aspect-ratio: 4 / 3;
      border: 1px solid var(--edge);
      border-radius: var(--radius-md);
      overflow: hidden;
      background: var(--surface-muted, var(--bg));
    }
    .thumbs li.main {
      grid-column: span 2;
      border: 2px solid var(--accent);
    }
    .thumbs img {
      inline-size: 100%;
      block-size: 100%;
      object-fit: contain;
    }
    .main-label {
      position: absolute;
      inset-block-end: var(--space-1);
      inset-inline-start: var(--space-1);
      padding: 0 var(--space-1);
      border-radius: var(--radius-sm);
      background: var(--accent);
      color: var(--accent-ink, #fff);
      font-size: 0.75rem;
    }
    .thumb-action {
      position: absolute;
      inset-block-start: var(--space-1);
    }
    .thumb-action.start {
      inset-inline-start: var(--space-1);
    }
    .thumb-action.end {
      inset-inline-end: var(--space-1);
    }
    .files {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
    }
    .files ul {
      display: grid;
      gap: var(--space-1);
      margin: 0;
      padding: 0;
      list-style: none;
      inline-size: 100%;
    }
    .files li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      overflow-wrap: anywhere;
    }
    .action-bar {
      position: sticky;
      inset-block-end: 0;
      z-index: 5;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-3);
      margin-inline: calc(-1 * var(--space-2));
      padding: var(--space-3) var(--space-2);
      border-block-start: 1px solid var(--edge);
      background: color-mix(in srgb, var(--bg) 92%, transparent);
      backdrop-filter: blur(6px);
    }
    .action-bar .cancel {
      margin-inline-start: auto;
    }
    /* As wide as the page's own margin on a phone. */
    @media (max-width: 760px) {
      .action-bar {
        position: static;
        margin-inline: calc(-1 * var(--space-1));
        padding-inline: var(--space-1);
      }
    }
    @media (max-width: 960px) {
      .columns,
      .fields,
      .supplier {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class ProductRegistration {
  readonly loopback = isLoopback();
  readonly t = inject(Preferences).t;
  readonly crumbs = crumbs;
  readonly status = signal<Message | null>(null);
  readonly busy = signal(false);
  private readonly skuField = viewChild<ElementRef<HTMLInputElement>>('sku');
  private readonly nameField =
    viewChild.required<ElementRef<HTMLInputElement>>('name');
  private readonly required = viewChild(RequiredFields);
  protected readonly icons = {
    basics: LucidePackage,
    prices: LucideBanknote,
    attributes: LucideListChecks,
    media: LucideImage,
  };
  protected readonly step = signal(0);
  protected readonly api = inject(ArticleApi);
  private readonly unitsPart = viewChild(ArticleNewUnits);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly identity = inject(BrowserIdentity);
  private readonly searchCenter = inject(SearchCenter);
  private readonly vocabulary = inject(TagVocabulary);
  protected readonly kinds = articleKinds;
  protected readonly kindLabels = articleKindLabels;
  protected readonly uploadAccept = uploadAccept;
  protected readonly imageAccept = imageTypes.join(',');
  protected skuTyped = false;
  protected andNext = false;
  // A handler that returns false would cancel the submit.
  protected createNext(next: boolean) {
    this.andNext = next;
  }
  private readonly controller = new AbortController();

  private readonly has = (grant: string) =>
    this.api.grant()?.permissions.includes(grant) ?? false;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly canSetCommercial = computed(() =>
    this.has(articleCommercialWrite),
  );
  protected readonly canClassify = computed(() =>
    this.api.canAssignClassification(),
  );
  protected readonly canAddImages = computed(() => this.has(articleImageWrite));
  protected readonly canTag = computed(() =>
    this.vocabulary.canAssign('article'),
  );
  protected readonly canFile = computed(
    () => this.has(documentGrants.upload) && this.has(documentGrants.link),
  );
  // The assistant reads a dropped file from the person's inbox and proposes
  // the article in the central search.
  protected readonly canPrepare = computed(
    () =>
      this.identity.available()?.workspaceAssistant === true &&
      this.has(documentGrants.upload) &&
      this.has(documentGrants.read),
  );

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    sku: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/^[A-Z0-9-]{1,32}$/),
      ],
    }),
  });
  /** What a quotation line of the article starts with. */
  readonly salesText = new FormControl('', { nonNullable: true });
  readonly commercial = new FormGroup({
    salesPrice: new FormControl('', { nonNullable: true }),
    purchasePrice: new FormControl('', { nonNullable: true }),
    supplierNumber: new FormControl('', { nonNullable: true }),
    leadTime: new FormControl('', { nonNullable: true }),
    vatPercent: new FormControl<VatPercent>('19', { nonNullable: true }),
  });
  protected readonly kind = signal<ArticleKind>('goods');
  protected readonly service = computed(() => this.kind() === 'service');
  /** Priced in what it is counted in; a service per hour or as a flat rate. */
  private readonly priceUnit = computed(() => {
    const unit = this.unitsPart()?.stockUnit() ?? 'EA';
    return !this.service() ? unit : unit === 'LS' ? 'LS' : 'H';
  });
  protected readonly perUnit = computed(() => {
    const unit = this.priceUnit();
    return unit === 'EA'
      ? this.t()('articleNewPerEach')
      : unit === 'LS'
        ? this.t()('articleNewPerFlat')
        : unit === 'H'
          ? this.t()('articleNewPerHour')
          : `EUR / ${this.format().unit(unit)}`;
  });
  protected readonly supplier = signal<PartnerReference | null>(null);
  protected readonly tags = signal<string[]>([]);
  /** Counts saved articles; the form starts afresh with each. */
  protected readonly round = signal(0);
  protected readonly pictures = signal<Picture[]>([]);
  protected readonly files = signal<File[]>([]);
  protected readonly dragging = signal<'assist' | 'images' | null>(null);
  protected readonly filing = signal<string | null>(null);
  protected readonly assistNotice = signal<Message | null>(null);
  protected readonly prefilled = signal(false);

  private readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly prices = toSignal(this.commercial.valueChanges, {
    initialValue: this.commercial.getRawValue(),
  });
  /** Which price cannot be saved, until a price is changed. */
  protected readonly wrongPrice = linkedSignal({
    source: this.prices,
    computation: (): { field: 'sales' | 'purchase'; text: string } | null =>
      null,
  });
  protected readonly complete = computed(() => {
    this.values();
    return this.form.valid && !blank(this.form.controls.name.value);
  });
  /** A number that cannot be saved is named at the field while typing. */
  protected readonly canProposeSku = this.api.canSearchArticles;
  /** What the numbers of a series begin with: "MB-" of "MB-011", nothing for
   * numbers of digits only. */
  protected readonly series = computed(() => {
    const typed = (this.values().sku ?? '').trim().toUpperCase();
    return typed && !skuProblem(typed) ? typed.replace(/\d+$/, '') : null;
  });
  protected readonly skuError = toSignal(
    this.form.controls.sku.valueChanges.pipe(map(skuProblem)),
    { initialValue: null },
  );
  private readonly preferences = inject(Preferences);
  protected readonly format = inject(Values).format;
  protected readonly companyPrices = inject(CompanyPrices);
  protected readonly margin = computed(() => {
    const { salesPrice, purchasePrice, vatPercent } = this.prices();
    const sales = eurPerEach(salesPrice ?? '', this.preferences.german());
    const purchase = eurPerEach(purchasePrice ?? '', this.preferences.german());
    if (!sales || !purchase || !Number(sales.amount)) return null;
    // Purchase prices are net, so the VAT comes out of the sales price first.
    const net =
      Number(sales.amount) /
      (this.companyPrices.includeVat() ? 1 + Number(vatPercent) / 100 : 1);
    const value = ((net - Number(purchase.amount)) / net) * 100;
    return new Intl.NumberFormat(this.preferences.locale(), {
      maximumFractionDigits: 1,
    }).format(value);
  });

  protected readonly steps = computed(() => [
    'articleNewBasics' as const,
    ...(this.canSetCommercial() ? ['articleNewPrices' as const] : []),
    ...(this.canClassify() || this.canTag()
      ? ['articleNewStepAttributes' as const]
      : []),
    ...(this.canAddImages() || this.canFile()
      ? ['articleNewMedia' as const]
      : []),
  ]);
  protected readonly pricesEntered = computed(() => {
    const { salesPrice, purchasePrice } = this.prices();
    return !!(salesPrice || purchasePrice || this.supplier());
  });

  protected readonly vatPercents = vatPercents;
  protected readonly vatLabels = vatLabels;
  protected readonly vatChosen = signal(false);
  /** Books carry the reduced rate: an ISBN as the number, or a class that
   * asks for one, proposes it until the person chooses a rate. */
  private readonly book = computed(
    () =>
      isIsbn(this.values().sku ?? '') ||
      !!this.attributes()?.some(({ name }) => /\bISBN\b/i.test(name)),
  );
  protected readonly vatProposed = computed(
    () => this.book() && !this.vatChosen(),
  );

  /** Articles with a similar name, read while typing. */
  protected readonly similar = signal<CatalogArticle[]>([]);
  private readonly typedName = toSignal(
    this.form.controls.name.valueChanges.pipe(debounceTime(350)),
    { initialValue: '' },
  );

  protected readonly classes = signal<ClassChoice[]>([]);
  protected readonly classKey = signal('');
  protected readonly classNotice = signal<Message | null>(null);
  protected readonly attributes = signal<Field[] | null>(null);
  private chosenClass: ClassificationReference | null = null;

  /** The supplier an assistant proposal named, shown in the picker. */
  protected draftSupplier: PartnerReference | null = null;

  constructor() {
    const draft = (this.router.currentNavigation()?.extras.state ??
      history.state)?.['assistantDraft'] as ProposalDraft | undefined;
    inject(DestroyRef).onDestroy(() => {
      this.controller.abort();
      for (const picture of this.pictures()) URL.revokeObjectURL(picture.url);
    });
    // The number follows the name until the person types one.
    this.form.controls.name.valueChanges.subscribe((name) => {
      if (!this.skuTyped)
        this.form.controls.sku.setValue(suggestedSku(name), {
          emitEvent: true,
        });
    });
    effect((onCleanup) => {
      const name = this.typedName().trim();
      this.api.scopedContext();
      if (name.length < 3 || !this.api.canSearchArticles()) {
        this.similar.set([]);
        return;
      }
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readArticleCatalog(
        { query: name },
        null,
        'relevance',
        untracked(() => this.api.requestHeaders()),
        controller.signal,
        3,
      ).then((result) => {
        if (!controller.signal.aborted)
          this.similar.set('page' in result ? result.page.items : []);
      });
    });
    effect((onCleanup) => {
      this.api.scopedContext();
      if (!this.canClassify()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void listClassification(
        untracked(() => this.api.requestHeaders()),
        controller.signal,
        'classes',
        '',
        null,
      ).then((page) => {
        if (controller.signal.aborted) return;
        this.classes.set(
          page.kind === 'ready'
            ? page.value.items.flatMap((item) =>
                item.kind === 'class' ? [item] : [],
              )
            : [],
        );
      });
    });
    // After the first render, so the context check does not clear it.
    if (draft?.kind === 'article') afterNextRender(() => this.fill(draft));
    effect(() => {
      const book = this.book();
      untracked(() => {
        if (!this.vatChosen())
          this.commercial.controls.vatPercent.setValue(book ? '7' : '19');
      });
    });
    effect(() => {
      this.api.scopedContext();
      if (untracked(() => this.dirty())) {
        untracked(() => this.reset());
        this.status.set('articleContextChanged');
      }
    });
  }

  // The values of an assistant proposal; the person checks and creates it.
  private fill(draft: Extract<ProposalDraft, { kind: 'article' }>) {
    this.skuTyped = true;
    this.form.setValue({ name: draft.name, sku: draft.sku });
    const decimal = (value: string) =>
      shownAmount(value, this.preferences.german());
    this.commercial.patchValue({
      purchasePrice: draft.purchasePrice ? decimal(draft.purchasePrice) : '',
      supplierNumber: draft.supplierNumber ?? '',
      leadTime: draft.leadTime ?? '',
    });
    if (draft.supplier) {
      this.draftSupplier = { ...draft.supplier, roles: ['supplier'] };
      this.supplier.set(this.draftSupplier);
    }
    this.tags.set(draft.tags);
    this.prefilled.set(true);
  }

  /** Shows a step, then goes to what is asked for there. */
  private show(step: ReturnType<typeof this.steps>[number], then = () => {}) {
    this.step.set(Math.max(0, this.steps().indexOf(step)));
    // Only then are its fields on the page.
    afterNextRender(() => requestAnimationFrame(then), {
      injector: this.injector,
    });
  }

  /** The other steps only make sense for an article with number and name. */
  protected goOn() {
    if (this.complete()) this.step.update((step) => step + 1);
    else if (this.skuError()) this.skuField()?.nativeElement.focus();
    else this.required()?.focusFirst();
  }

  protected setKind(kind: ArticleKind | null) {
    if (kind) this.kind.set(kind);
  }

  protected async chooseClass(key: string) {
    this.classKey.set(key);
    this.attributes.set(null);
    this.classNotice.set(null);
    this.chosenClass = null;
    const chosen = this.classes().find(
      ({ id, revision }) => `${id}@${revision}` === key,
    );
    if (!chosen) return;
    this.classNotice.set('busy');
    const schema = await readClassificationRevision(
      this.api.requestHeaders(),
      this.controller.signal,
      { id: chosen.id, revision: chosen.revision },
    );
    if (this.classKey() !== key) return;
    const fields =
      schema.kind === 'ready'
        ? assignmentFields(schema.value, undefined, this.preferences.locale())
        : null;
    if (!fields) {
      this.classNotice.set(
        schema.kind === 'ready'
          ? 'classificationPartial'
          : schema.kind === 'denied'
            ? 'classificationDenied'
            : 'classificationUnavailable',
      );
      return;
    }
    this.classNotice.set(null);
    this.chosenClass = { id: chosen.id, revision: chosen.revision };
    this.attributes.set(fields);
  }

  protected dragOver(event: DragEvent, zone: 'assist' | 'images') {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    this.dragging.set(zone);
  }

  protected dropAssist(event: DragEvent) {
    event.preventDefault();
    this.dragging.set(null);
    void this.prepareFrom(event.dataTransfer?.files[0]);
  }

  /** The file goes to the person's inbox; the assistant proposes the
   * article from it in the central search. */
  protected async prepareFrom(file: File | undefined) {
    if (!file || this.filing()) return;
    this.assistNotice.set(null);
    this.filing.set(file.name);
    const signal = AbortSignal.any([
      this.controller.signal,
      AbortSignal.timeout(120_000),
    ]);
    const stored = await uploadToInbox(file, {
      headers: () => this.api.requestHeaders(),
      current: () => !signal.aborted && this.api.credentialStillCurrent(),
      signal,
    });
    this.filing.set(null);
    if (!('documentId' in stored)) {
      this.assistNotice.set(stored.message);
      return;
    }
    const ask = this.t()('assistantFromDocumentArticleAsk');
    this.searchCenter.ask(ask, `${ask}: ${file.name}`, {
      document_id: stored.documentId,
    });
  }

  protected dropImages(event: DragEvent) {
    event.preventDefault();
    this.dragging.set(null);
    this.addImages(event.dataTransfer?.files ?? null);
  }

  @HostListener('document:paste', ['$event'])
  paste(event: ClipboardEvent) {
    if (!this.canAddImages()) return;
    const files = [...(event.clipboardData?.files ?? [])].filter((file) =>
      (imageTypes as readonly string[]).includes(file.type),
    );
    if (!files.length) return;
    event.preventDefault();
    this.addImages(files);
    this.show('articleNewMedia');
  }

  protected addImages(list: FileList | File[] | null) {
    const added = [...(list ?? [])]
      .filter((file) => (imageTypes as readonly string[]).includes(file.type))
      .map((file) => ({ file, url: URL.createObjectURL(file) }));
    const all = [...this.pictures(), ...added];
    for (const extra of all.slice(12)) URL.revokeObjectURL(extra.url);
    this.pictures.set(all.slice(0, 12));
  }

  protected makeMain(picture: Picture) {
    this.pictures.update((all) => [
      picture,
      ...all.filter((other) => other !== picture),
    ]);
  }

  protected removePicture(picture: Picture) {
    URL.revokeObjectURL(picture.url);
    this.pictures.update((all) => all.filter((other) => other !== picture));
  }

  protected addFiles(list: FileList | null) {
    const added = [...(list ?? [])].filter((file) => formatForFile(file.name));
    this.files.update((files) => [...files, ...added].slice(0, 20));
  }

  protected removeFile(file: File) {
    this.files.update((files) => files.filter((other) => other !== file));
  }

  dirty() {
    return (
      this.form.dirty ||
      this.commercial.dirty ||
      !!this.salesText.value ||
      !!this.supplier() ||
      !!this.tags().length ||
      !!this.pictures().length ||
      !!this.files().length ||
      !!this.unitsPart()?.dirty() ||
      !!this.attributes()?.some(({ control }) => control.dirty)
    );
  }

  protected async proposeSku() {
    const series = this.series();
    if (series === null) return;
    const before = this.form.controls.sku.value;
    const context = this.api.scopedContext();
    const sku = await this.api.nextSku(series);
    // Typed on meanwhile, or another company: the proposal is out of date.
    if (
      context !== this.api.scopedContext() ||
      before !== this.form.controls.sku.value
    )
      return;
    if (!sku) {
      this.status.set('unavailable');
      return;
    }
    this.status.set(null);
    this.skuTyped = true;
    this.form.controls.sku.setValue(sku);
    this.skuField()?.nativeElement.focus();
  }
  protected skuInvalid() {
    return (
      this.status() === 'duplicate' ||
      (this.status() === 'invalid' && this.form.controls.sku.invalid)
    );
  }
  protected nameInvalid() {
    return (
      this.status() === 'invalid' &&
      (!this.form.controls.name.value.trim() || this.form.controls.name.invalid)
    );
  }

  /** Names a price that is no number at its field and goes there. */
  private priceRefused(field: 'sales' | 'purchase', typed: string) {
    this.wrongPrice.set({
      field,
      text: entryProblem(
        this.t(),
        this.preferences.german(),
        this.format(),
        this.t()(
          field === 'sales'
            ? 'articleNewSalesPrice'
            : 'articleNewPurchasePrice',
        ),
        this.t()('entryPrice'),
        typed,
      ),
    });
    this.show('articleNewPrices', () =>
      focusField(`new-article-${field}-price`),
    );
  }

  /** Prices and supplier to save with the article; null for none, or why
   * they cannot be saved. */
  private commercialInput(): CommercialInput | null | Message | 'price' {
    if (!this.canSetCommercial()) return null;
    const value = this.commercial.getRawValue();
    const kind = this.kind();
    const service = kind === 'service';
    const price = (text: string) =>
      text.trim()
        ? (eurPerEach(text, this.preferences.german(), this.priceUnit()) ??
          'bad')
        : null;
    const sales = price(value.salesPrice);
    const purchase =
      service || !this.api.canSeePurchasePrices()
        ? null
        : price(value.purchasePrice);
    if (sales === 'bad' || purchase === 'bad') {
      if (sales === 'bad') this.priceRefused('sales', value.salesPrice);
      else this.priceRefused('purchase', value.purchasePrice);
      return 'price';
    }
    const supplier = service ? null : this.supplier();
    const days = value.leadTime.trim();
    const number = value.supplierNumber.trim();
    if (
      supplier &&
      (!/^(?:\d|[1-9]\d|[12]\d\d|3[0-5]\d|36[0-5])$/.test(days) ||
        (number && !isSupplierArticleNumber(number)))
    )
      return 'articleCommercialInvalid';
    const vat = value.vatPercent;
    if (!sales && !purchase && !supplier && kind === 'goods' && vat === '19')
      return null;
    return {
      kind,
      ...(vat !== '19' ? { vat_percent: vat } : {}),
      ...(sales ? { sales_price: sales } : {}),
      ...(purchase ? { purchase_price: purchase } : {}),
      ...(supplier
        ? {
            preferred_supplier: {
              partner_id: supplier.id.toLowerCase(),
              lead_time_days: Number(days),
              ...(number ? { supplier_article_number: number } : {}),
            },
          }
        : {}),
    };
  }

  async save() {
    if (this.busy()) return;
    const name = this.form.controls.name.value;
    if (this.form.invalid || blank(name)) {
      // Empty fields are marked and counted by the form already.
      this.status.set(
        onlyMissing(this.form, ...(blank(name) ? [name] : []))
          ? null
          : 'invalid',
      );
      this.show('articleNewBasics', () =>
        (blank(name) || this.form.controls.name.invalid
          ? this.nameField()
          : this.skuField()
        )?.nativeElement.focus(),
      );
      return;
    }
    const commercial = this.commercialInput();
    if (commercial === 'price') {
      this.status.set(null);
      return;
    }
    if (typeof commercial === 'string') {
      this.status.set(commercial);
      this.show('articleNewPrices', () => focusField('new-article-lead-time'));
      return;
    }
    if (textProblem(this.salesText.value)) {
      this.status.set('articleSalesTextInvalid');
      this.show('articleNewPrices');
      return;
    }
    const units = this.unitsPart()?.value() ?? null;
    if (units === 'invalid') {
      this.status.set('articleNewUnitsInvalid');
      this.show('articleNewBasics');
      return;
    }
    // Wrong values stop the save; empty required attributes do not, since
    // only number and name are needed to create the article.
    const wrong = this.attributes()?.find(
      ({ control }) => control.invalid && !control.hasError('required'),
    );
    if (wrong) {
      wrong.control.markAsTouched();
      this.status.set('assignmentInvalid');
      this.show('articleNewStepAttributes');
      return;
    }
    this.status.set('busy');
    this.busy.set(true);
    const context = this.api.scopedContext();
    const result = await this.api.register({
      ...this.form.getRawValue(),
      ...(units && { units }),
    });
    if (context !== this.api.scopedContext()) {
      this.busy.set(false);
      return;
    }
    if ('error' in result) {
      this.busy.set(false);
      this.status.set(result.error);
      if (result.error === 'duplicate')
        this.show('articleNewBasics', () =>
          this.skuField()?.nativeElement.focus(),
        );
      return;
    }
    // The article exists; everything else follows in turn. What Master Data
    // or Documents refuses stays out and is named afterwards.
    const article = await this.completeArticle(result.article, commercial);
    this.busy.set(false);
    if (context !== this.api.scopedContext()) return;
    this.status.set(null);
    const missing = article.missing;
    const sku = result.article.sku;
    const open = () =>
      void this.router.navigate(['/products', result.article.id], {
        queryParams: this.scopeQuery(),
      });
    if (missing.length)
      toast.warning(
        this.t()('articleNewPartial')
          .replace('{sku}', sku)
          .replace('{parts}', missing.join(', ')),
        {
          duration: 12_000,
          action: { label: this.t()('articleNewOpen'), onClick: open },
        },
      );
    else
      toast.success(this.t()('articleNewCreated').replace('{sku}', sku), {
        action: { label: this.t()('articleNewOpen'), onClick: open },
      });
    this.reset();
    if (this.andNext) {
      this.show('articleNewBasics', () =>
        this.nameField().nativeElement.focus(),
      );
      return;
    }
    await this.router.navigate(['/products', result.article.id], {
      queryParams: this.scopeQuery(),
      info: { registered: article.article, context },
    });
  }

  private async completeArticle(
    created: Article,
    commercial: CommercialInput | null,
  ): Promise<{ article: Article; missing: string[] }> {
    const t = this.t();
    const headers = this.api.requestHeaders();
    const signal = this.controller.signal;
    const id = created.id.toLowerCase();
    const missing: string[] = [];
    let article = created;
    if (commercial) {
      const saved = await setArticleCommercial(
        article,
        commercial,
        headers,
        AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      );
      if (saved.kind === 'saved') article = saved.article;
      else missing.push(t('articleNewPartPrices'));
    }
    const text = this.salesText.value.trim();
    if (text) {
      const saved = await saveSalesText(
        { id, revision: article.revision },
        text,
        headers,
        signal,
      );
      if (saved.kind === 'ok')
        article = { ...article, revision: saved.value.revision };
      else missing.push(t('articleSalesText'));
    }
    const fields = this.attributes();
    if (fields?.some(({ control }) => control.invalid))
      missing.push(t('articleNewPartAttributes'));
    else if (fields && this.chosenClass) {
      const values = assignmentValues(fields);
      const saved = await saveAssignment(
        headers,
        signal,
        id,
        {
          revision: 1,
          assignment: {
            class_id: this.chosenClass.id,
            class_revision: this.chosenClass.revision,
            values,
          },
        },
        new Set(fields.map(({ constraint }) => constraint.type)),
      );
      if (saved !== 'saved') missing.push(t('articleNewPartAttributes'));
    }
    const tags = this.tags();
    if (tags.length) {
      const changed = await changeTags(headers, 'article', [id], {
        add: tags,
      });
      if (changed.kind !== 'changed') missing.push(t('articleNewPartTags'));
      else {
        article = { ...article, tags: changed.tags.get(id) ?? tags };
        if (this.vocabulary.canDefine())
          for (const tag of tags)
            if (
              !this.vocabulary.items().some((item) => sameTag(item.name, tag))
            )
              await this.vocabulary.define(tag);
      }
    }
    const pictures = this.pictures();
    if (pictures.length) {
      const gallery = await readArticleImages(id, headers, signal);
      let revision = gallery.kind === 'ready' ? gallery.value.revision : -1;
      for (const [index, { file }] of pictures.entries()) {
        const fits =
          gallery.kind === 'ready' &&
          gallery.value.configured &&
          index < gallery.value.maxImages &&
          file.size > 0 &&
          file.size <= gallery.value.maxBytes &&
          gallery.value.acceptedTypes.includes(file.type);
        let stored = false;
        if (fits) {
          const query = new URLSearchParams({
            expected_images_revision: String(revision),
            primary: String(index === 0),
          });
          try {
            const response = await fetch(`/v1/articles/${id}/images?${query}`, {
              method: 'POST',
              headers: { ...headers, 'Content-Type': file.type },
              body: file,
              cache: 'no-store',
              redirect: 'error',
              signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
            });
            void response.body?.cancel().catch(() => undefined);
            stored = response.status === 200 || response.status === 201;
          } catch {
            stored = false;
          }
        }
        if (stored) revision += 1;
        else
          missing.push(t('articleNewPartImage').replace('{name}', file.name));
      }
    }
    for (const file of this.files()) {
      const format = formatForFile(file.name);
      let stored = false;
      if (format?.upload) {
        const task = new UploadTask(
          {
            headers: () => this.api.requestHeaders(),
            current: () => !signal.aborted,
            signal,
          },
          file,
          format.mediaType,
        );
        await task.start({
          document: {
            title: inboxTitle(file.name),
            references: [{ kind: 'article', id }],
          },
        });
        stored = task.state().kind === 'done';
      }
      if (!stored)
        missing.push(t('articleNewPartFile').replace('{name}', file.name));
    }
    return { article, missing };
  }

  private reset() {
    this.form.reset();
    this.commercial.reset();
    this.salesText.reset();
    this.skuTyped = false;
    this.kind.set('goods');
    this.vatChosen.set(false);
    // The card starts afresh with the next round; until then it must not
    // count as unsaved.
    this.unitsPart()?.form.reset();
    this.supplier.set(null);
    this.round.update((round) => round + 1);
    this.tags.set([]);
    for (const picture of this.pictures()) URL.revokeObjectURL(picture.url);
    this.pictures.set([]);
    this.files.set([]);
    this.classKey.set('');
    this.attributes.set(null);
    this.chosenClass = null;
    this.similar.set([]);
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.busy()) event.preventDefault();
  }
}

export const confirmLeave: CanDeactivateFn<
  Pick<ProductRegistration, 'busy' | 'dirty' | 't'>
> = (page) =>
  !page.busy() && (!page.dirty() || window.confirm(page.t()('discard')));
