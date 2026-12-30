import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ActionIcon } from './action-icon';
import { missingField, RequiredFields } from './required-fields';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import {
  attributeLocales,
  classificationAttributesRoute,
  createClassificationAttribute,
  decodeAttributeConstraint,
  maxClassificationWriteBytes,
  nominalFromInput,
  validClassificationName,
  validClassificationTranslation,
  verifyAttributeProposal,
  type AttributeProposal,
  type ClassificationCandidate,
  type ClassificationLocale,
} from './article-classification-api';
import { classificationAuthoringAccess } from './classification-authoring-access';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { Feedback, PageHeading } from './ui';
import { UnitCatalog } from './units-api';

type SavedState =
  'checking' | 'matching' | 'different' | 'unknown' | 'readDenied';

interface Saved {
  proposal: AttributeProposal;
  state: SavedState;
  acknowledged: boolean;
}

const field = () => new FormControl('', { nonNullable: true });
const translationFields = () =>
  new FormGroup({ label: field(), synonyms: field() });

/** Creates a reusable attribute: a page of its own, or in a dialog over the
 * class that needs it. */
@Component({
  selector: 'nabs-create-article-attribute',
  imports: [
    NgTemplateOutlet,
    HlmButton,
    HlmCardImports,
    HlmCollapsibleImports,
    HlmInput,
    LucideChevronRight,
    HlmLabel,
    HlmTextarea,
    HlmNativeSelectImports,
    RequiredFields,
    ActionIcon,
    ReactiveFormsModule,
    RouterLink,
    Feedback,
    PageHeading,
  ],
  templateUrl: './create-article-attribute.html',
  styleUrl: './record-new.css',
  styles: `
    fieldset {
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-block-end: var(--space-2);
      font-size: 0.875rem;
      font-weight: 600;
    }
    .group {
      display: grid;
      gap: var(--space-3);
    }
    .in-class {
      grid-template-columns: minmax(0, 1fr);
    }
    .in-class .fields {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .in-class .action-bar {
      position: static;
      margin-inline: 0;
      padding: var(--space-3) 0 0;
      background: none;
    }
  `,
})
export class CreateArticleAttribute {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  /** Shown over a class: only the form, and the class takes the result. */
  readonly inClass = input(false);
  /** The name looked for in vain. */
  readonly startName = input('');
  readonly created = output<ClassificationCandidate>();
  readonly cancelled = output<void>();
  protected readonly attributesRoute = classificationAttributesRoute;
  protected readonly locales = attributeLocales;
  protected readonly units = inject(UnitCatalog);
  private readonly german = this.preferences.german;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly access = classificationAuthoringAccess(
    'attributeCreateSignIn',
  );
  protected readonly accessError = this.access.accessError;
  protected readonly linkedScopeLabel = this.access.linkedScopeLabel;
  private readonly context = computed(() => ({
    scope: this.api.scopedContext(),
    linkedScope: this.access.linkedScope(),
    error: this.accessError(),
  }));
  private lifetime: AbortController | null = null;
  protected readonly saved = linkedSignal({
    source: this.context,
    computation: (): Saved | null => null,
  });
  protected readonly saving = linkedSignal({
    source: this.context,
    computation: () => false,
  });
  protected readonly error = signal<{ field: string; message: Message } | null>(
    null,
  );
  protected readonly form = new FormGroup({
    name: field(),
    type: new FormControl('text', { nonNullable: true }),
    unit: field(),
    min: field(),
    max: field(),
    choices: field(),
    maxSelections: field(),
    de: translationFields(),
    en: translationFields(),
  });
  protected readonly typeLabel = {
    text: 'classificationText',
    integer: 'classificationInteger',
    decimal: 'classificationDecimal',
    enum: 'classificationEnum',
    boolean: 'classificationBoolean',
    multi_select: 'classificationMultiSelect',
  } as const;
  protected readonly types = Object.entries(this.typeLabel);
  protected readonly endpoints = [
    { field: 'min', label: 'attributeRangeMin' },
    { field: 'max', label: 'attributeRangeMax' },
  ] as const;
  protected readonly feedback: Record<SavedState, Message> = {
    checking: 'busy',
    matching: 'attributeMatching',
    different: 'attributeDifferent',
    unknown: 'attributeUnknown',
    readDenied: 'attributeReadDenied',
  };
  private readonly savedHeading =
    viewChild<ElementRef<HTMLElement>>('savedHeading');
  private readonly nameInput =
    viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly focusTarget = signal<'form' | 'saved' | null>(null);

  constructor() {
    effect((onCleanup) => {
      this.context();
      this.form.reset({ name: untracked(this.startName) });
      this.error.set(null);
      this.focusTarget.set(null);
      const controller = new AbortController();
      this.lifetime = controller;
      onCleanup(() => controller.abort());
    });
    effect(() => {
      const target = this.focusTarget();
      const element =
        target === 'saved' ? this.savedHeading() : this.nameInput();
      if (target && element) {
        element.nativeElement.focus();
        this.focusTarget.set(null);
      }
    });
  }

  protected another() {
    this.saved.set(null);
    this.form.reset();
    this.focusTarget.set('form');
  }

  protected async save(formElement: HTMLFormElement) {
    if (this.accessError() || this.saving() || this.saved()) return;
    const context = this.context();
    const signal = this.lifetime?.signal;
    if (!signal || !this.isCurrent(context, signal)) return;
    const { name, type, unit, choices, maxSelections, min, max, de, en } =
      this.form.getRawValue();
    const reject = (field: string, message: Message) => {
      const input = formElement.querySelector<HTMLElement>(`#${field}`);
      // An empty required field is marked and counted by the form.
      this.error.set(input && missingField(input) ? null : { field, message });
      input?.focus();
    };
    if (!validClassificationName(name))
      return reject('attribute-name', 'classificationInvalidName');

    const allowedIds =
      type === 'multi_select' ? choices.split('\n').sort() : [];
    if (
      type === 'multi_select' &&
      !decodeAttributeConstraint({
        type,
        allowed_ids: allowedIds,
        max_selections: 1,
      })
    )
      return reject('attribute-choices', 'attributeChoiceIdsHint');

    const wireConstraint =
      type === 'decimal'
        ? { type, unit }
        : type === 'enum'
          ? { type, allowed_values: choices.split('\n') }
          : type === 'multi_select'
            ? {
                type,
                allowed_ids: allowedIds,
                max_selections: /^[1-8]$/u.test(maxSelections)
                  ? Number(maxSelections)
                  : 0,
              }
            : { type };
    let constraint = decodeAttributeConstraint(wireConstraint);
    if (!constraint && type === 'multi_select')
      return reject('attribute-max-selections', 'attributeMaxSelectionsHint');
    if (!constraint)
      return type === 'decimal'
        ? reject('attribute-unit', 'unitChoose')
        : reject('attribute-choices', 'attributeInvalidChoices');

    if (
      (constraint.type === 'integer' || constraint.type === 'decimal') &&
      (min !== '' || max !== '')
    ) {
      // Check input syntax here; Master Data checks their order.
      const lower = nominalFromInput(constraint, min, this.german());
      const upper = nominalFromInput(constraint, max, this.german());
      const hint =
        constraint.type === 'integer'
          ? 'attributeIntegerBoundsHint'
          : 'attributeDecimalBoundsHint';
      if (!lower)
        return reject('attribute-min', min ? hint : 'attributeBothBounds');
      if (!upper)
        return reject('attribute-max', max ? hint : 'attributeBothBounds');
      if (
        constraint.type === 'integer' &&
        lower.type === 'integer' &&
        upper.type === 'integer'
      )
        constraint = {
          ...constraint,
          range: { min: lower.value, max: upper.value },
        };
      if (
        constraint.type === 'decimal' &&
        lower.type === 'decimal' &&
        upper.type === 'decimal'
      )
        constraint = {
          ...constraint,
          range: { min: lower.value, max: upper.value },
        };
    }

    const inputs = { de, en };
    const localizations: AttributeProposal['localizations'] = {};
    for (const locale of this.locales) {
      const { label, synonyms } = inputs[locale];
      if (label === '' && synonyms === '') continue;
      if (!validClassificationName(label))
        return reject(`attribute-label-${locale}`, 'attributeInvalidLabel');
      const translation = validClassificationTranslation(
        label,
        synonyms === '' ? [] : synonyms.split('\n'),
      );
      if (!translation)
        return reject(
          `attribute-synonyms-${locale}`,
          'attributeInvalidSynonyms',
        );
      localizations[locale] = translation;
    }
    const body = JSON.stringify({
      name,
      constraint: constraint.type === 'enum' ? wireConstraint : constraint,
      ...(Object.keys(localizations).length ? { localizations } : {}),
    });
    if (new TextEncoder().encode(body).length > maxClassificationWriteBytes)
      return reject('attribute-save', 'assignmentTooLarge');

    this.error.set(null);
    this.saving.set(true);
    const proposal = {
      id: crypto.randomUUID(),
      body,
      definition: { name, constraint },
      localizations,
    };
    const result = await createClassificationAttribute(
      this.api.requestHeaders(),
      signal,
      proposal,
    );
    if (!this.isCurrent(context, signal)) return;
    this.saving.set(false);
    switch (result) {
      case 'denied':
        return reject('attribute-save', 'classificationDenied');
      case 'invalid':
        return reject('attribute-save', 'attributeRejected');
      case 'invertedRange':
        return reject('attribute-max', 'attributeInvertedRange');
      case 'unregisteredUnit':
        return reject('attribute-unit', 'attributeUnregisteredUnit');
      default:
        await this.check({
          proposal,
          state: 'checking',
          acknowledged: result === 'accepted',
        });
    }
  }

  protected localeLabel(locale: ClassificationLocale): Message {
    return locale === 'de' ? 'attributeGerman' : 'attributeEnglish';
  }

  /** Reads the attribute back; a save without an answer may still have worked. */
  protected async check({ proposal, acknowledged }: Saved) {
    const context = this.context();
    const signal = this.lifetime?.signal;
    if (!signal || !this.isCurrent(context, signal)) return;
    const update = (state: SavedState) => {
      this.saved.set({ proposal, state, acknowledged });
      this.focusTarget.set('saved');
    };
    update('checking');
    const result = await verifyAttributeProposal(
      this.api.requestHeaders(),
      signal,
      proposal,
      acknowledged,
    );
    if (!this.isCurrent(context, signal)) return;
    if (this.inClass() && result === 'matching') {
      const { id, definition, localizations } = proposal;
      const label = localizations[this.preferences.locale()]?.label;
      this.created.emit({ id, revision: 1, label: label ?? definition.name });
      return;
    }
    update(result === 'denied' ? 'readDenied' : result);
  }

  private isCurrent(
    context: ReturnType<CreateArticleAttribute['context']>,
    signal: AbortSignal,
  ) {
    return (
      !signal.aborted &&
      context === this.context() &&
      this.api.credentialStillCurrent()
    );
  }
}
