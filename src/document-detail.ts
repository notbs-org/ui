import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { RecordTags } from './record-tags';
import { ActionIcon } from './action-icon';
import { blank, RequiredFields } from './required-fields';
import { ActionGroup } from './action-group';
import { BrowserIdentity } from './browser-identity';
import { SearchCenter } from './search-center';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import { DocumentView } from './document-view';
import {
  DocumentTargetField,
  documentTargetName,
  type DocumentTarget,
} from './document-target';
import type { LookupHit } from './lookup';
import { documentFormat, subjectLabel, subjectType } from './document-types';
import { DocumentUpload, type PublishedDocument } from './document-upload';
import {
  addDocumentLink,
  documentDescriptionLimit,
  documentGrants,
  documentHistoryLimit,
  documentReferenceLimit,
  documentTitleLimit,
  listDocumentAudit,
  readDocument,
  readDocumentVersion,
  readDocumentVersions,
  removeDocumentLink,
  sameSubject,
  updateDocumentMetadata,
  validDocumentText,
  type DocumentAuditPage,
  type DocumentRecord,
  type DocumentReference,
  type DocumentSubject,
  type DocumentVersion,
  type MetadataChange,
} from './documents-api';
import { documentFailure, DocumentsContext } from './documents-context';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { Feedback, StatusLabel } from './ui';

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: Message }
  | { kind: 'ready'; document: DocumentRecord; versions: DocumentVersion[] };
type Linked = DocumentReference & {
  name: string | null;
  route?: readonly string[];
};
type Activity =
  | { kind: 'closed' | 'loading' | 'unavailable' }
  | { kind: 'ready'; page: DocumentAuditPage };
const auditActions: Record<string, Message> = {
  'version.release': 'documentsAuditRelease',
  'document.update': 'documentsAuditUpdate',
  'link.add': 'documentsAuditLinkAdd',
  'link.remove': 'documentsAuditLinkRemove',
  'upload.stage': 'documentsAuditUploadStage',
  'upload.content': 'documentsAuditUploadContent',
  'upload.finalize': 'documentsAuditUploadFinalize',
  'download.grant': 'documentsAuditDownloadGrant',
  'download.redeem': 'documentsAuditDownload',
};
const auditOutcomes: Record<string, Message> = {
  released: 'documentsOutcomeReleased',
  updated: 'documentsOutcomeUpdated',
  added: 'documentsOutcomeAdded',
  removed: 'documentsOutcomeRemoved',
  granted: 'documentsOutcomeGranted',
  denied: 'documentsOutcomeDenied',
};

// One document: metadata, safe preview, immutable versions, linked records
// and activity. Writes go to Documents with the read revision; a conflict
// always rereads before anything else can change.
@Component({
  selector: 'nabs-document-detail',
  imports: [
    HlmLabel,
    HlmTextarea,
    HlmInput,
    HlmButton,
    HlmCardImports,
    HlmNativeSelectImports,
    RecordTags,
    RequiredFields,
    ActionIcon,
    ActionGroup,
    DocumentView,
    DocumentTargetField,
    DocumentUpload,
    Feedback,
    ReactiveFormsModule,
    RouterLink,
    StatusLabel,
  ],
  templateUrl: './document-detail.html',
  styles: `
    :host {
      display: block;
      overflow-wrap: anywhere;
    }

    h3 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }

    .layout,
    .facts {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--content-gap);
      align-content: start;
    }

    .layout {
      margin-block-start: var(--content-gap);
    }

    .facts dl {
      margin: 0;
    }

    /* The document beside what is known about it. */
    @container (min-width: 60rem) {
      .with-view {
        grid-template-columns: minmax(0, 3fr) minmax(20rem, 2fr);
        align-items: start;
      }
    }

    .rows {
      padding: 0;
      margin: 0;
      list-style: none;
    }

    .rows > li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      padding-block: var(--table-cell-block);
      border-block-end: var(--border-width) solid var(--edge);
    }

    .rows small {
      display: block;
      color: var(--muted);
    }

    textarea {
      min-block-size: 4.5rem;
    }
  `,
})
export class DocumentDetail {
  readonly documentId = input.required<string>();
  // Within a record's tab the document must stay linked to that record.
  readonly subject = input<DocumentSubject>();
  // Standalone pages show the title in their page heading instead.
  readonly embedded = input(true);
  readonly loaded = output<DocumentRecord | null>();
  readonly detached = output<void>();
  protected readonly documents = inject(DocumentsContext);
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  private readonly injector = inject(Injector);
  protected readonly t = this.preferences.t;
  private readonly searchCenter = inject(SearchCenter);
  private readonly identity = inject(BrowserIdentity);
  // The assistant reads the file's text with the person's rights and
  // prepares a new article or supplier; the person confirms it there.
  protected readonly canPrepare = computed(
    () => this.identity.available()?.workspaceAssistant === true,
  );

  protected prepare(kind: 'article' | 'supplier', title: string) {
    const ask =
      kind === 'article'
        ? 'assistantFromDocumentArticleAsk'
        : 'assistantFromDocumentSupplierAsk';
    this.searchCenter.ask(this.t()(ask), `${this.t()(ask)}: ${title}`, {
      document_id: this.documentId(),
    });
  }
  private readonly selection = computed(() => ({
    documentId: this.documentId(),
    subject: this.subject(),
    context: this.documents.context(),
  }));
  protected readonly view = linkedSignal({
    source: this.selection,
    computation: (): View => ({ kind: 'loading' }),
  });
  protected readonly notice = linkedSignal({
    source: this.selection,
    computation: (): {
      message: Message;
      tone: 'neutral' | 'success' | 'error';
    } | null => null,
  });
  protected readonly mode = linkedSignal({
    source: this.selection,
    computation: (): 'view' | 'edit' | 'version' | 'link' => 'view',
  });
  protected readonly working = linkedSignal({
    source: this.selection,
    computation: () => false,
  });
  protected readonly downloading = linkedSignal({
    source: this.selection,
    computation: (): number | null => null,
  });
  protected readonly linked = linkedSignal({
    source: this.view,
    computation: (view): Linked[] =>
      view.kind === 'ready'
        ? view.document.references.map((entry) => ({
            ...entry,
            name: null,
            route: subjectType(entry.kind)?.route?.(entry.id),
          }))
        : [],
  });
  protected readonly linkCandidate = linkedSignal({
    source: this.mode,
    computation: (): LookupHit<DocumentTarget> | null => null,
  });
  protected readonly confirmUnlink = linkedSignal({
    source: this.view,
    computation: (): DocumentReference | null => null,
  });
  protected readonly activity = linkedSignal({
    source: this.selection,
    computation: (): Activity => ({ kind: 'closed' }),
  });
  protected readonly historyLimit = documentHistoryLimit;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.documents.scope()),
  );
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
    category: new FormControl('', { nonNullable: true }),
  });
  protected readonly canDownload = computed(() =>
    this.documents.can(documentGrants.download),
  );
  protected readonly canEdit = computed(() =>
    this.documents.can(documentGrants.metadata),
  );
  protected readonly canAudit = computed(() =>
    this.documents.can(documentGrants.audit),
  );
  // Owner attach decisions are checked by Documents; these grants only hide
  // actions a user could not complete.
  private readonly canAttach = (kind: string) => this.documents.canAttach(kind);
  protected readonly canAddVersion = computed(() => {
    const view = this.view();
    return (
      view.kind === 'ready' &&
      this.documents.can(documentGrants.upload) &&
      view.document.references.every((entry) => this.canAttach(entry.kind))
    );
  });
  protected readonly canLink = computed(() => {
    const view = this.view();
    return (
      view.kind === 'ready' &&
      this.documents.can(documentGrants.link) &&
      view.document.references.every((entry) => this.canAttach(entry.kind))
    );
  });
  protected readonly canLinkMore = computed(
    () => this.canLink() && this.linked().length < documentReferenceLimit,
  );
  private readonly status =
    viewChild.required<ElementRef<HTMLElement>>('status');
  private readonly heading =
    viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private controller?: AbortController;

  constructor() {
    effect((onCleanup) => {
      const selection = this.selection();
      const controller = new AbortController();
      this.controller = controller;
      onCleanup(() => controller.abort());
      untracked(() => void this.load(selection, controller.signal, true));
    });
    effect(() => {
      // Category names are read once per scope.
      this.selection();
      untracked(() => this.documents.loadCategories());
    });
  }

  protected formatOf(document: DocumentRecord) {
    return documentFormat(document.current.media_type);
  }

  protected kindLabel(kind: string) {
    return this.t()(subjectLabel(kind));
  }

  protected actor(id: string | null) {
    if (!id) return this.t()('documentsActorUnknown');
    return id === this.documents.actorId()?.toLowerCase()
      ? this.t()('documentsActorYou')
      : this.t()('documentsActorOther');
  }

  // Unknown owner codes are shown as they are rather than guessed.
  protected auditLabel(code: string, outcome = false) {
    const labels = outcome ? auditOutcomes : auditActions;
    const message = Object.hasOwn(labels, code) ? labels[code] : undefined;
    return message ? this.t()(message) : code;
  }

  private current(
    selection: ReturnType<DocumentDetail['selection']>,
    signal: AbortSignal,
  ) {
    return (
      this.selection() === selection &&
      this.documents.current(selection.context, signal)
    );
  }

  protected refresh() {
    const signal = this.controller?.signal;
    if (!signal || this.working() || this.downloading() !== null) return;
    this.mode.set('view');
    this.status().nativeElement.focus();
    void this.load(this.selection(), signal);
  }

  private async load(
    selection: ReturnType<DocumentDetail['selection']>,
    signal: AbortSignal,
    focus = false,
  ) {
    if (!this.current(selection, signal)) return;
    // After a change the document stays in view until its new state is read.
    if (this.view().kind !== 'ready') this.view.set({ kind: 'loading' });
    const { documentId, subject } = selection;
    const headers = this.documents.headers();
    const result = await readDocument(documentId, headers, signal, subject);
    if (!this.current(selection, signal)) return;
    if (!result.ok) return this.fail(documentFailure(result.status));
    const document = result.value;
    const versions = await readDocumentVersions(documentId, headers, signal);
    if (!this.current(selection, signal)) return;
    if (!versions.ok) return this.fail(documentFailure(versions.status));
    if (
      versions.value.length !==
      Math.min(document.current.version, documentHistoryLimit)
    )
      return this.fail('documentsHistoryChanged');
    if (document.current.version > documentHistoryLimit) {
      const latest = await readDocumentVersion(
        documentId,
        document.current.version,
        headers,
        signal,
      );
      if (!this.current(selection, signal)) return;
      if (!latest.ok) return this.fail(documentFailure(latest.status));
      versions.value.push(latest.value);
    }
    this.view.set({
      kind: 'ready',
      document,
      versions: versions.value.reverse(),
    });
    this.loaded.emit(document);
    void this.resolveLinks(selection, signal, document);
    if (focus)
      afterNextRender(
        () => {
          if (this.current(selection, signal))
            this.heading()?.nativeElement.focus();
        },
        { injector: this.injector },
      );
  }

  private fail(message: Message) {
    this.view.set({ kind: 'error', message });
    this.loaded.emit(null);
  }

  // Names come from the owning record; the reference itself stays technical.
  private async resolveLinks(
    selection: ReturnType<DocumentDetail['selection']>,
    signal: AbortSignal,
    document: DocumentRecord,
  ) {
    const names = await Promise.all(
      document.references.map((entry) =>
        this.documents.can(...(subjectType(entry.kind)?.read ?? []))
          ? documentTargetName(
              entry,
              { headers: this.documents.headers(), signal },
              this.api,
            ).catch(() => null)
          : null,
      ),
    );
    if (!this.current(selection, signal)) return;
    this.linked.update((entries) =>
      entries.map((entry, index) => ({ ...entry, name: names[index] ?? null })),
    );
  }

  protected async download(version: DocumentVersion) {
    const selection = this.selection();
    const signal = this.controller?.signal;
    if (
      !signal ||
      !this.current(selection, signal) ||
      !this.canDownload() ||
      this.downloading() !== null ||
      version.document_id !== selection.documentId
    )
      return;
    this.downloading.set(version.version);
    this.notice.set({ message: 'documentsDownloading', tone: 'neutral' });
    const failure = await this.documents.save(
      version,
      signal,
      selection.subject,
    );
    if (!this.current(selection, signal)) return;
    this.downloading.set(null);
    this.notice.set(failure ? { message: failure, tone: 'error' } : null);
  }

  protected previewable(document: DocumentRecord) {
    return this.canDownload() && DocumentView.previewable(document);
  }

  protected startEdit(document: DocumentRecord) {
    this.form.reset({
      title: document.title,
      description: document.description ?? '',
      category: document.category ?? '',
    });
    this.mode.set('edit');
    this.notice.set(null);
  }

  protected async saveEdit(document: DocumentRecord) {
    const { title, description, category } = this.form.getRawValue();
    const change: MetadataChange = {};
    if (title.trim() !== document.title) change.title = title.trim();
    if (description.trim() !== (document.description ?? ''))
      change.description = description.trim();
    if (category !== (document.category ?? '')) change.category = category;
    // An empty required field is marked and counted by the form.
    if (blank(title)) return;
    if (!validDocumentText(title, documentTitleLimit)) {
      this.notice.set({ message: 'documentsTitleInvalid', tone: 'error' });
      return;
    }
    if (
      change.description &&
      !validDocumentText(change.description, documentDescriptionLimit, true)
    ) {
      this.notice.set({
        message: 'documentsDescriptionInvalid',
        tone: 'error',
      });
      return;
    }
    if (!Object.keys(change).length) {
      this.mode.set('view');
      return;
    }
    await this.write(
      (headers, signal) =>
        updateDocumentMetadata(
          document,
          change,
          headers,
          signal,
          this.subject(),
        ),
      'documentsSaved',
    );
  }

  protected async link(
    document: DocumentRecord,
    { subject: target }: DocumentTarget,
  ) {
    if (document.references.some((entry) => sameSubject(entry, target))) {
      this.notice.set({ message: 'documentsAlreadyLinked', tone: 'neutral' });
      return;
    }
    await this.write(
      (headers, signal) => addDocumentLink(document, target, headers, signal),
      'documentsLinked',
    );
  }

  protected async unlink(document: DocumentRecord, entry: DocumentReference) {
    const subject = this.subject();
    const leavesSubject = !!subject && sameSubject(entry, subject);
    const result = await this.write(
      (headers, signal) => removeDocumentLink(document, entry, headers, signal),
      'documentsUnlinked',
      leavesSubject,
    );
    if (result && leavesSubject) this.detached.emit();
  }

  // Applies one owner write. 409 means someone else changed the document:
  // reread it before offering another change.
  private async write(
    send: (
      headers: Record<string, string>,
      signal: AbortSignal,
    ) => Promise<
      { ok: true; value: DocumentRecord } | { ok: false; status: number }
    >,
    success: Message,
    leaving = false,
  ): Promise<boolean> {
    const selection = this.selection();
    const signal = this.controller?.signal;
    if (!signal || this.working() || !this.current(selection, signal))
      return false;
    this.working.set(true);
    this.notice.set({ message: 'documentsSaving', tone: 'neutral' });
    const result = await send(this.documents.headers(), signal);
    if (!this.current(selection, signal)) return false;
    this.working.set(false);
    this.status().nativeElement.focus();
    if (result.ok) {
      this.notice.set({ message: success, tone: 'success' });
      this.mode.set('view');
      if (!leaving) void this.load(selection, signal);
      return true;
    }
    if (result.status === 409) {
      this.notice.set({ message: 'documentsChangedElsewhere', tone: 'error' });
      this.mode.set('view');
      void this.load(selection, signal);
    } else
      this.notice.set({
        message:
          result.status === 422
            ? 'documentsChangeRejected'
            : result.status === 0 || result.status >= 500
              ? 'documentsChangeUnknown'
              : documentFailure(result.status),
        tone: 'error',
      });
    return false;
  }

  protected versionPublished(published: readonly PublishedDocument[]) {
    this.mode.set('view');
    const release = published[0];
    if (release)
      this.notice.set({
        message: 'documentsVersionPublished',
        tone: 'success',
      });
    this.refresh();
  }

  protected closeVersion() {
    this.mode.set('view');
    this.refresh();
  }

  protected async openActivity(cursor?: string) {
    const selection = this.selection();
    const signal = this.controller?.signal;
    if (!signal || !this.canAudit() || this.activity().kind === 'loading')
      return;
    this.activity.set({ kind: 'loading' });
    const result = await listDocumentAudit(
      selection.documentId,
      this.documents.headers(),
      signal,
      cursor,
    );
    if (!this.current(selection, signal)) return;
    this.activity.set(
      result.ok
        ? { kind: 'ready', page: result.value }
        : { kind: 'unavailable' },
    );
  }
}
