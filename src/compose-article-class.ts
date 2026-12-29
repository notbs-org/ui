import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { NgTemplateOutlet } from '@angular/common';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { Lookup, type LookupSearch } from './lookup';
import { NewRecordActions } from './record-new-actions';
import { CreateArticleAttribute } from './create-article-attribute';
import { ActionIcon } from './action-icon';
import { RequiredFields } from './required-fields';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import {
  attributeLocales,
  classificationRoute,
  classificationSuccessorSource,
  listClassification,
  maxClassificationWriteBytes,
  maxClassSlots,
  publishClassRevision,
  readClassificationAttribute,
  readClassificationRevision,
  resolveClassification,
  validClassificationName,
  validClassificationTranslation,
  verifyClassProposal,
  type AttributeDefinition,
  type ClassificationCandidate,
  type ClassificationPage,
  type ClassificationRead,
  type ClassProposal,
} from './article-classification-api';
import { classificationAuthoringAccess } from './classification-authoring-access';
import type { Message } from './messages';
import { PageSearch, type PageSearchContext } from './page-search';
import { localDecimal } from './classification-values';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { Feedback, PageHeading } from './ui';
import { UnitPipe } from './unit-pipe';

type Slot = {
  id: string;
  label: string;
  definition: AttributeDefinition;
  required: boolean;
};

interface Saved {
  proposal: ClassProposal;
  state: 'busy' | 'matching' | 'different' | 'unknown' | 'readDenied';
  acknowledged: boolean;
}

const field = () => new FormControl('', { nonNullable: true });
const translationFields = () =>
  new FormGroup({ label: field(), synonyms: field() });

@Component({
  imports: [
    HlmTooltip,
    UnitPipe,
    HlmButton,
    HlmCardImports,
    HlmCheckbox,
    HlmDialogImports,
    CreateArticleAttribute,
    HlmInput,
    HlmLabel,
    HlmTextarea,
    Lookup,
    NewRecordActions,
    NgTemplateOutlet,
    RequiredFields,
    ActionIcon,
    ReactiveFormsModule,
    RouterLink,
    Feedback,
    PageHeading,
  ],
  templateUrl: './compose-article-class.html',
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
    .slots {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .slots li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2) var(--space-3);
      padding-block: var(--space-2);
      border-block-end: 1px solid var(--edge);
    }
    code {
      overflow-wrap: anywhere;
    }
  `,
})
export class ComposeArticleClass {
  private readonly api = inject(ArticleApi);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly classesRoute = classificationRoute;
  // Starts the lookup afresh after each added definition.
  protected readonly round = signal(0);
  protected readonly locales = attributeLocales;
  protected readonly successor = this.route.snapshot.data['successor'] === true;
  protected readonly predecessor = computed(() =>
    classificationSuccessorSource(
      this.params().get('id'),
      this.params().get('revision'),
    ),
  );
  private readonly access = classificationAuthoringAccess(
    'classificationSignIn',
  );
  protected readonly grant = this.api.grant;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.grant()),
  );
  protected readonly linkedScopeLabel = this.access.linkedScopeLabel;
  protected readonly accessError = this.access.accessError;
  private readonly context = computed(() => ({
    scope: this.api.scopedContext(),
    predecessor: this.predecessor(),
    linkedScope: this.access.linkedScope(),
    error: this.accessError(),
  }));
  private lifetime: {
    context: ReturnType<ComposeArticleClass['context']>;
    signal: AbortSignal;
  } | null = null;
  private readonly definitionSearch = new FormGroup({ term: field() });
  private readonly searchedTerm = signal('');
  protected readonly form = new FormGroup({
    name: field(),
    de: translationFields(),
    en: translationFields(),
  });
  protected readonly slots = signal<Slot[]>([]);
  protected readonly found = signal<ClassificationCandidate[]>([]);
  protected readonly discovery = signal<Message | null>(null);
  protected readonly discovering = signal(false);
  protected readonly sourceError = signal<Message | null>(
    this.successor ? 'busy' : null,
  );
  protected readonly draftCleared = signal(false);
  protected readonly saved = signal<Saved | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal<Message | null>(null);
  protected readonly typeLabel = {
    text: 'classificationText',
    integer: 'classificationInteger',
    decimal: 'classificationDecimal',
    enum: 'classificationEnum',
    boolean: 'classificationBoolean',
    multi_select: 'classificationMultiSelect',
  } as const;
  protected typeText(slot: Slot) {
    return this.typeLabel[slot.definition.constraint.type];
  }
  private readonly savedHeading =
    viewChild<ElementRef<HTMLElement>>('savedHeading');
  private readonly editorHeading =
    viewChild<ElementRef<HTMLElement>>('editorHeading');
  private readonly focusTarget = signal<'editor' | 'saved' | null>(null);

  // Reusable definitions are found through the central search.
  private readonly pageSearchContext: PageSearchContext = {
    label: 'classFindDefinitions',
    url: 'memory',
    available: computed(() => !this.saved() && !this.sourceError()),
    query: computed(() => this.searchedTerm()),
    search: (text) => {
      this.definitionSearch.controls.term.setValue(text.trim());
      void this.search();
    },
    clear: () => {
      this.definitionSearch.reset();
      this.clearSearch();
    },
  };

  constructor() {
    inject(PageSearch).register(this.pageSearchContext);
    effect((onCleanup) => {
      const context = this.context();
      this.draftCleared.set(
        untracked(
          () =>
            this.form.dirty || this.slots().length > 0 || this.saved() !== null,
        ),
      );
      this.form.reset();
      this.definitionSearch.reset();
      this.searchedTerm.set('');
      this.slots.set([]);
      this.found.set([]);
      this.discovery.set(null);
      this.discovering.set(false);
      this.formError.set(null);
      this.saved.set(null);
      this.saving.set(false);
      this.focusTarget.set(null);
      this.sourceError.set(this.successor ? 'busy' : null);
      const controller = new AbortController();
      this.lifetime = { context, signal: controller.signal };
      onCleanup(() => controller.abort());
      if (context.predecessor && !context.error)
        untracked(() => void this.loadSource());
    });
    effect(() => {
      const target = this.focusTarget();
      const heading =
        target === 'saved' ? this.savedHeading() : this.editorHeading();
      if (target && heading) {
        heading.nativeElement.focus();
        this.focusTarget.set(null);
      }
    });
  }

  private operation() {
    const context = this.context();
    const lifetime = this.lifetime;
    if (
      context.error ||
      lifetime?.context !== context ||
      lifetime.signal.aborted ||
      !this.api.credentialStillCurrent()
    )
      return null;
    const { signal } = lifetime;
    return {
      headers: this.api.requestHeaders(),
      signal,
      current: () =>
        !signal.aborted &&
        context === this.context() &&
        this.api.credentialStillCurrent(),
    };
  }

  protected async loadSource() {
    const source = this.predecessor();
    const operation = this.operation();
    if (!source || !operation) return;
    this.sourceError.set('busy');
    const { headers, signal, current } = operation;
    const result = await readClassificationRevision(headers, signal, source);
    if (!current()) return;
    if (result.kind !== 'ready') {
      this.sourceError.set(this.readError(result.kind));
      return;
    }
    const slots: Slot[] = [];
    for (const { id, required, definition } of result.value.slots) {
      if (definition.kind !== 'ready') {
        this.sourceError.set(this.readError(definition.kind));
        return;
      }
      slots.push({
        id,
        required,
        definition: definition.value,
        label: definition.value.name,
      });
    }
    this.slots.set(slots);
    this.form.controls.name.setValue(result.value.name);
    this.sourceError.set(null);
    this.focusTarget.set('editor');
  }

  protected async search() {
    const operation = this.operation();
    if (!operation || this.discovering() || this.saved()) return;
    this.found.set([]);
    const term = this.definitionSearch.controls.term.value;
    this.searchedTerm.set(term);
    if (!validClassificationName(term)) {
      this.discovery.set('classificationInvalidName');
      return;
    }
    this.discovering.set(true);
    this.discovery.set('busy');
    const { headers, signal, current } = operation;
    const result = await resolveClassification(
      headers,
      signal,
      'attributes',
      this.preferences.locale(),
      term,
    );
    if (!current()) return;
    this.discovering.set(false);
    if (result.kind !== 'ready') {
      this.discovery.set(this.readError(result.kind));
      return;
    }
    this.found.set(result.value.matches);
    this.discovery.set(
      result.value.outcome === 'none'
        ? 'classNoDefinitions'
        : 'classSelectDefinition',
    );
  }

  /** Definitions by part of their name, or by an exact label or synonym. */
  protected readonly findDefinition: LookupSearch<ClassificationCandidate> =
    async (text, signal) => {
      const operation = this.operation();
      if (!operation) return [];
      const { headers } = operation;
      const hits = new Map<string, ClassificationCandidate>();
      if (validClassificationName(text)) {
        const resolved = await resolveClassification(
          headers,
          signal,
          'attributes',
          this.preferences.locale(),
          text,
        );
        if (resolved.kind === 'ready')
          for (const match of resolved.value.matches) hits.set(match.id, match);
      }
      // The owner lists 50 definitions a page; four pages are plenty here.
      const wanted = text.toLocaleLowerCase();
      let after: string | null = null;
      for (let count = 0; count < 4 && hits.size < 8; count++) {
        const page: ClassificationRead<ClassificationPage> =
          await listClassification(
            headers,
            signal,
            'attributes',
            '',
            after,
            50,
          );
        if (page.kind !== 'ready') {
          if (hits.size) break;
          return { note: this.t()(this.readError(page.kind)) };
        }
        for (const item of page.value.items)
          if (
            item.kind === 'attribute' &&
            !hits.has(item.id) &&
            item.definition.name.toLocaleLowerCase().includes(wanted)
          )
            hits.set(item.id, {
              id: item.id,
              revision: 1,
              label: item.definition.name,
            });
        after = page.value.next;
        if (!after) break;
      }
      return [...hits.values()].slice(0, 8).map((candidate) => ({
        key: candidate.id,
        label: candidate.label,
        value: candidate,
      }));
    };

  protected async picked(candidate: ClassificationCandidate | null) {
    if (!candidate) return;
    await this.add(candidate);
    this.round.update((round) => round + 1);
    this.focusFind();
  }

  protected focusFind() {
    setTimeout(() => document.getElementById('class-find')?.focus());
  }

  private readonly dialog = viewChild.required(HlmDialog);
  protected readonly attributeName = signal('');
  /** What is missing is created right here, over the unfinished class. */
  protected readonly creates = computed(() =>
    this.slots().length < maxClassSlots
      ? {
          empty: this.t()('attributeCreate'),
          typed: this.t()('classCreateAttribute'),
        }
      : null,
  );

  protected newAttribute(name: string) {
    if (!this.creates()) return this.discovery.set('classSlotLimit');
    this.attributeName.set(name);
    this.dialog().open();
  }

  protected clearSearch() {
    this.searchedTerm.set('');
    this.found.set([]);
    this.discovery.set(null);
  }

  protected async add(candidate: ClassificationCandidate) {
    const operation = this.operation();
    if (!operation || this.discovering() || this.saved()) return;
    if (this.slots().some(({ id }) => id === candidate.id)) {
      this.discovery.set('classDuplicateSlot');
      return;
    }
    if (this.slots().length >= maxClassSlots) {
      this.discovery.set('classSlotLimit');
      return;
    }
    this.discovering.set(true);
    this.discovery.set('busy');
    const { headers, signal, current } = operation;
    const definition = await readClassificationAttribute(
      headers,
      signal,
      candidate.id,
      null,
    );
    if (!current()) return;
    this.discovering.set(false);
    if (definition.kind !== 'ready') {
      this.discovery.set(
        definition.kind === 'unknown'
          ? 'classificationUnknownAttribute'
          : this.readError(definition.kind),
      );
      return;
    }
    this.slots.update((slots) => [
      ...slots,
      {
        id: candidate.id,
        label: candidate.label,
        definition: definition.value,
        required: false,
      },
    ]);
    this.discovery.set('classSlotAdded');
    this.formError.set(null);
  }

  protected setRequired(id: string, required: boolean) {
    this.slots.update((slots) =>
      slots.map((slot) => (slot.id === id ? { ...slot, required } : slot)),
    );
  }

  /** A bound of the allowed range, "0,5" in German. */
  protected bound(value: string | number) {
    return localDecimal(this.preferences.locale(), String(value));
  }

  protected remove(id: string, focus: HTMLElement) {
    this.slots.update((slots) => slots.filter((slot) => slot.id !== id));
    focus.focus();
  }

  protected async publish(
    formElement: HTMLFormElement,
    slotsHeading: HTMLElement,
  ) {
    const operation = this.operation();
    if (
      !operation ||
      this.saved() ||
      this.saving() ||
      this.discovering() ||
      this.sourceError()
    )
      return;
    const { name, ...translations } = this.form.getRawValue();
    const reject = (message: Message, field?: string) => {
      this.formError.set(message);
      (field
        ? formElement.querySelector<HTMLElement>(`#${field}`)
        : slotsHeading
      )?.focus();
    };
    if (!validClassificationName(name))
      return reject('classificationInvalidName', 'class-name');
    const slots = this.slots().map(({ id, required }) => ({ id, required }));
    if (!slots.length) return reject('classSlotsRequired');
    const localizations: ClassProposal['localizations'] = {};
    for (const locale of this.locales) {
      const { label, synonyms } = translations[locale];
      if (label === '' && synonyms === '') continue;
      if (!validClassificationName(label))
        return reject('attributeInvalidLabel', `class-label-${locale}`);
      const translation = validClassificationTranslation(
        label,
        synonyms === '' ? [] : synonyms.split('\n'),
      );
      if (!translation)
        return reject('attributeInvalidSynonyms', `class-synonyms-${locale}`);
      localizations[locale] = translation;
    }
    const body = JSON.stringify({
      name,
      attributes: slots.map(({ id, required }) => ({
        attribute_id: id,
        required,
      })),
      ...(Object.keys(localizations).length ? { localizations } : {}),
    });
    if (new TextEncoder().encode(body).length > maxClassificationWriteBytes)
      return reject('assignmentTooLarge');
    const predecessor = this.predecessor();
    this.formError.set(null);
    this.saving.set(true);
    const proposal: ClassProposal = {
      reference: predecessor
        ? { id: predecessor.id, revision: predecessor.revision + 1 }
        : { id: crypto.randomUUID(), revision: 1 },
      body,
      published: { name, slots },
      hasMultiSelectSlot: this.slots().some(
        ({ definition }) => definition.constraint.type === 'multi_select',
      ),
      localizations,
    };
    const { headers, signal, current } = operation;
    const result = await publishClassRevision(headers, signal, proposal);
    if (!current()) return;
    this.saving.set(false);
    if (result === 'denied') return reject('classificationDenied');
    if (result === 'invalid') return reject('classRejected');
    await this.check({
      proposal,
      state: 'busy',
      acknowledged: result === 'accepted',
    });
  }

  /** Reads the class back; a save without an answer may still have worked. */
  protected async check({ proposal, acknowledged }: Saved) {
    const operation = this.operation();
    if (!operation) return;
    const { headers, signal, current } = operation;
    const update = (state: Saved['state']) => {
      this.saved.set({ proposal, state, acknowledged });
      this.focusTarget.set('saved');
    };
    update('busy');
    const result = await verifyClassProposal(
      headers,
      signal,
      proposal,
      acknowledged,
    );
    if (current()) update(result === 'denied' ? 'readDenied' : result);
  }

  protected readonly feedback: Record<Saved['state'], Message> = {
    busy: 'busy',
    matching: 'classMatching',
    different: 'classDifferent',
    unknown: 'classUnknown',
    readDenied: 'classReadDenied',
  };

  private readError(
    kind: Exclude<ClassificationRead<unknown>['kind'], 'ready'>,
  ): Message {
    switch (kind) {
      case 'denied':
        return 'classificationDenied';
      case 'unknown':
        return 'classificationUnknown';
      case 'unsupported':
        return 'classificationUnsupported';
      default:
        return 'classificationUnavailable';
    }
  }
}
