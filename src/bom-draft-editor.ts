import { map, merge } from 'rxjs';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmRadioGroupImports } from '@spartan-ng/helm/radio-group';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HlmButton } from '@spartan-ng/helm/button';
import { DateField } from './date-field';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { blank, RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { Article } from './article-api';
import { BomArticlePicker } from './bom-article-picker';
import {
  changeDraft,
  validateDraft,
  type DraftReport,
} from './bom-authoring-api';
import { quantityInput, typedQuantity } from './part-quantity';
import { readStockUnit } from './stock-unit';
import { UnitPipe } from './unit-pipe';
import {
  bomExplorerRoute,
  type BomDetailRecord,
  type BomLine,
  type BomOwner,
  type BomResult,
  type StructureIssue,
} from './bom-explorer-api';
import { BomArticles, type ArticleRevision } from './bom-articles';
import { versionName } from './bom-pin';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { Feedback } from './ui';
import { Values } from './values';

type DraftChange = Parameters<typeof changeDraft>[2];

@Component({
  selector: 'nabs-bom-draft-editor',
  imports: [
    HlmAlertImports,
    HlmCardImports,
    HlmLabel,
    HlmNativeSelectImports,
    HlmRadioGroupImports,
    HlmTextarea,
    HlmInput,
    HlmInputGroupImports,
    UnitPipe,
    HlmButton,
    HlmTooltip,
    DateField,
    RequiredFields,
    ActionIcon,
    BomArticlePicker,
    Feedback,
    ReactiveFormsModule,
    RecordCell,
    RecordLink,
    RecordList,
    RouterLink,
  ],
  templateUrl: './bom-draft-editor.html',
  styleUrl: './record-new.css',
  styles: `
    :host {
      display: grid;
      gap: var(--section-gap);
    }
  `,
})
export class BomDraftEditor {
  readonly draft = input.required<BomDetailRecord>();
  /** Company scope for links to other BOMs. */
  readonly scope = input<Record<string, string> | undefined>(undefined);
  protected readonly base = bomExplorerRoute;
  readonly connect = input.required<(signal: AbortSignal) => BomOwner>();
  readonly canPick = input.required<boolean>();
  readonly canRelease = input.required<boolean>();
  readonly refreshed = output<BomDetailRecord>();
  readonly discarded = output<void>();
  readonly readCurrent = output<void>();
  protected readonly t = inject(Preferences).t;
  private readonly locale = inject(Preferences).locale;
  private readonly format = inject(Values).format;
  /** What the chosen article is counted in. */
  protected readonly unit = signal('EA');
  protected readonly busy = signal(false);
  protected readonly needsRead = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly issueCode = signal<string | undefined>(undefined);
  protected readonly issues = signal<StructureIssue[]>([]);
  /** Subassemblies that must be released before this draft. */
  protected readonly waiting = computed(() => [
    ...new Set(
      this.issues()
        .filter((issue) => issue.code === 'missing_assembly' && issue.sku)
        .map((issue) => issue.sku as string),
    ),
  ]);
  protected readonly report = signal<DraftReport | null>(null);
  protected readonly review = signal<DraftChange | null>(null);
  protected readonly component = signal<{ sku: string; name: string } | null>(
    null,
  );
  /** The chosen article is already a part of this draft. */
  protected readonly known = computed(() =>
    this.draft().lines.some((line) => line.sku === this.component()?.sku),
  );
  /** The versions of the chosen subassembly; empty for a bought part, null
   * while they are read. */
  protected readonly versions = signal<readonly ArticleRevision[] | null>([]);
  private readonly api = inject(ArticleApi);
  private readonly bomArticles = inject(BomArticles);
  protected readonly answer = new FormControl<'yes' | 'no' | null>(null);
  /** From the second release on, one question gives the version. */
  protected readonly asks = computed(() =>
    this.draft().revisions?.some(({ status }) => status === 'released'),
  );
  protected readonly versionText = (revision: string) =>
    versionName(this.t(), revision);
  protected readonly lineInvalid = signal(false);
  private readonly quantity =
    viewChild.required<ElementRef<HTMLInputElement>>('quantity');
  private readonly actions = viewChild<ElementRef<HTMLElement>>('draftActions');
  private readonly decision =
    viewChild<ElementRef<HTMLElement>>('draftDecision');
  protected readonly columns = computed((): RecordColumn<BomLine>[] => {
    const t = this.t();
    return [
      {
        key: 'article',
        label: t('goodsReceiptArticle'),
        header: true,
        wrap: true,
        summary: 'title',
        value: (line) =>
          `${line.name} · ${line.sku}${line.revision ? ` ${versionName(t, line.revision)}` : ''}`,
      },
      {
        key: 'quantity',
        label: t('bomPieces'),
        numeric: true,
        summary: 'figure',
        value: (line) => this.format().quantity(line.quantity, line.unit),
        sort: (line) => Number(line.quantity),
      },
      { key: 'actions', label: t('salesActions'), hiddenLabel: true },
    ];
  });
  protected readonly from = new FormControl('', { nonNullable: true });
  protected readonly to = new FormControl('', { nonNullable: true });
  protected readonly note = new FormControl('', { nonNullable: true });
  protected readonly pieces = new FormControl('1', { nonNullable: true });
  protected readonly revision = new FormControl('', { nonNullable: true });
  private readonly lifetime = new AbortController();
  /** What a save just wrote; typed values of the other form stay. */
  private written: 'line' | 'properties' | null = null;
  private shownDraft = '';
  private readonly typed = toSignal(
    merge(
      this.from.valueChanges,
      this.to.valueChanges,
      this.note.valueChanges,
      this.pieces.valueChanges,
      this.revision.valueChanges,
    ).pipe(map(() => ({}))),
  );
  /** Typed values Manufacturing does not have yet: checks and the release
   * only ever see the saved revision. */
  protected readonly pending = computed(() => {
    this.typed();
    const item = this.draft();
    const component = this.component();
    const line = item.lines.find((row) => row.sku === component?.sku);
    const pending: ('line' | 'properties')[] = [];
    if (
      component &&
      (!line ||
        (this.typedAmount(line.unit) ?? this.pieces.value.trim()) !==
          line.quantity ||
        this.revision.value !== (line.revision ?? ''))
    )
      pending.push('line');
    if (
      this.from.value !== (item.valid_from ?? '') ||
      this.to.value !== (item.valid_to ?? '') ||
      this.note.value !== (item.note ?? '')
    )
      pending.push('properties');
    return pending;
  });
  protected readonly pendingText = computed(() =>
    this.pending()
      .map((part) =>
        part === 'line'
          ? this.t()('bomUnsavedLine').replace(
              '{sku}',
              this.component()?.sku ?? '',
            )
          : this.t()('bomUnsavedProperties'),
      )
      .join(', '),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect(() => {
      const item = this.draft();
      this.resetEvidence();
      this.needsRead.set(false);
      const same = this.shownDraft === item.identifier;
      this.shownDraft = item.identifier;
      const written = same ? this.written : null;
      this.written = null;
      if (written !== 'properties') this.resetLine();
      if (written !== 'line') this.resetProperties(item);
    });
    // A check that passed says nothing about values typed after it.
    effect(() => {
      if (this.pending().length && untracked(this.report)?.valid)
        untracked(() => this.resetEvidence());
    });
  }

  private resetLine() {
    this.lineInvalid.set(false);
    this.component.set(null);
    this.versions.set([]);
    this.revision.reset();
    this.pieces.reset();
  }

  private resetProperties(item: BomDetailRecord) {
    this.from.reset(item.valid_from ?? '');
    this.to.reset(item.valid_to ?? '');
    this.note.reset(item.note ?? '');
  }

  protected resetForms() {
    this.resetLine();
    this.resetProperties(this.draft());
    this.notice.set(null);
  }

  /** The line first; the dates and the note stay typed and ask again. */
  protected savePending() {
    if (this.pending().includes('line')) this.saveLine();
    else this.saveProperties();
  }

  /** The exact draft revision a subassembly waits for. */
  protected draftRevision({ sku, revision, detail }: StructureIssue) {
    if (revision) return revision;
    const named = /(\S+)\/([A-Za-z0-9._-]+) is still a draft/.exec(detail);
    return named?.[1] === sku ? named?.[2] : undefined;
  }

  protected decide(decision: DraftChange | null) {
    this.answer.reset();
    this.review.set(decision);
    // The pressed button is gone; the keyboard goes on where it was.
    const next = decision ? this.decision : this.actions;
    requestAnimationFrame(() =>
      next()
        ?.nativeElement.querySelector<HTMLElement>('button:last-child')
        ?.focus(),
    );
  }

  protected chooseArticle(article: Article | null) {
    this.lineInvalid.set(false);
    this.component.set(article);
    this.revision.reset();
    this.pieces.reset();
    void this.readComponentVersions(article);
  }

  /** A subassembly is used in its newest released version unless the person
   * chooses another one. */
  private async readComponentVersions(article: Article | null) {
    this.unit.set('EA');
    const sku = article?.sku;
    this.versions.set(sku ? null : []);
    if (!sku) return;
    const owner = this.connect()(this.lifetime.signal);
    const [found, unit] = await Promise.all([
      this.bomArticles.read(owner, [sku]),
      readStockUnit(
        article.id,
        this.api.requestHeaders(),
        this.lifetime.signal,
      ),
    ]);
    if (!owner.current() || this.component()?.sku !== sku) return;
    // Unreadable: the owner still refuses a version that does not exist.
    const versions = found?.get(sku) ?? [];
    this.versions.set(versions);
    // An assembly is always counted in pieces, as is an article without units.
    if (!versions.length) this.unit.set(unit);
    if (versions.length)
      this.revision.setValue(
        (versions.find(({ status }) => status === 'released') ?? versions[0])
          .revision,
      );
  }

  private async readLineVersions(sku: string) {
    this.versions.set(null);
    const owner = this.connect()(this.lifetime.signal);
    const found = await this.bomArticles.read(owner, [sku]);
    if (owner.current() && this.component()?.sku === sku)
      this.versions.set(found?.get(sku) ?? []);
  }

  private typedAmount(unit: string) {
    return typedQuantity(this.pieces.value, unit, this.locale());
  }

  protected edit(line: BomLine, quantity: HTMLInputElement) {
    this.lineInvalid.set(false);
    this.component.set(line);
    this.revision.setValue(line.revision ?? '');
    this.unit.set(line.unit);
    this.pieces.setValue(quantityInput(line.quantity, this.locale()));
    void this.readLineVersions(line.sku);
    quantity.focus();
  }

  protected saveLine() {
    const component = this.component();
    const revision = this.revision.value;
    if (!component || !this.canPick() || !this.versions()) return;
    // An empty required field is marked and counted by the form.
    const empty = blank(this.pieces.value);
    const unit = this.unit();
    const quantity = this.typedAmount(unit);
    this.lineInvalid.set(!empty && !quantity);
    // "Save changes" at the top also leads here, so go to the field.
    if (this.lineInvalid()) this.quantity().nativeElement.focus();
    if (empty || !quantity) return;
    void this.change({
      kind: 'set',
      sku: component.sku,
      quantity: { value: quantity, unit },
      revision: revision || undefined,
    });
  }

  protected saveProperties() {
    void this.change({
      kind: 'properties',
      valid_from: this.from.value || null,
      valid_to: this.to.value || null,
      note: this.note.value || null,
    });
  }

  protected async validate() {
    if (
      !this.canPick() ||
      this.busy() ||
      this.needsRead() ||
      this.pending().length
    )
      return;
    const item = this.draft();
    const owner = this.connect()(this.lifetime.signal);
    if (!owner.current()) return;
    this.resetEvidence();
    this.busy.set(true);
    const result = await validateDraft(owner, item);
    if (!owner.current()) return;
    this.busy.set(false);
    if ('message' in result) {
      this.error(
        result.message === 'bomUnknown'
          ? { message: 'bomValidationUnavailable' }
          : result,
      );
    } else if (result.value.version !== item.version) {
      this.error({ message: 'bomStale' });
    } else {
      this.report.set(result.value);
      this.issues.set(result.value.issues);
      this.notice.set(
        result.value.valid ? 'bomValidationPassed' : 'bomValidationBlocked',
      );
    }
  }

  protected async change(decision: DraftChange) {
    if (this.busy() || this.needsRead()) return;
    const item = this.draft();
    if (
      decision.kind === 'release' &&
      (!this.canRelease() ||
        this.pending().length ||
        this.report()?.version !== item.version ||
        !this.report()?.valid)
    )
      return;
    if (decision.kind === 'release' && this.asks()) {
      if (!this.answer.value) return;
      decision = {
        kind: 'release',
        replaces_previous: this.answer.value === 'yes',
      };
    }
    const owner = this.connect()(this.lifetime.signal);
    if (!owner.current()) return;
    this.resetEvidence();
    this.busy.set(true);
    const result = await changeDraft(owner, item, decision);
    if (!owner.current()) return;
    this.busy.set(false);
    if ('message' in result) {
      this.error(result);
    } else if (result.value === 'discarded') {
      this.discarded.emit();
    } else {
      if (decision.kind === 'set') this.written = 'line';
      if (decision.kind === 'properties') this.written = 'properties';
      this.refreshed.emit(result.value);
    }
  }

  private resetEvidence() {
    this.notice.set(null);
    this.issueCode.set(undefined);
    this.issues.set([]);
    this.review.set(null);
    this.report.set(null);
  }

  private error(result: Extract<BomResult<unknown>, { message: Message }>) {
    this.notice.set(result.message);
    this.issueCode.set(result.code);
    this.issues.set(result.issues ?? []);
    this.needsRead.set(
      result.message === 'bomStale' ||
        result.message === 'bomUnknown' ||
        result.message === 'bomReadMissing' ||
        result.code === 'revision_released',
    );
  }
}
