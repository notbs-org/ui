import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DocumentDetail } from './document-detail';
import { DocumentDropZone } from './document-drop-zone';
import { DocumentCards } from './document-cards';
import { DocumentFileList } from './document-file-list';
import { DocumentPreview } from './document-preview';
import type { DocumentLink } from './document-table';
import { subjectType } from './document-types';
import { DocumentUpload, type PublishedDocument } from './document-upload';
import {
  documentGrants,
  listDocuments,
  readDocumentVersion,
  validEntityKind,
  type DocumentPage,
  type DocumentRecord,
  type DocumentSubject,
} from './documents-api';
import {
  documentFailure,
  DocumentsContext,
  type DocumentScope,
} from './documents-context';
import { isArticleId } from './article-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { Feedback, Section } from './ui';

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: Message }
  | { kind: 'list'; page: DocumentPage };

export const documentFragmentPrefix = 'document-';

export function documentFragment(fragment: string | null) {
  const id = fragment?.startsWith(documentFragmentPrefix)
    ? fragment.slice(documentFragmentPrefix.length)
    : '';
  return isArticleId(id) ? id.toLowerCase() : null;
}

// Documents of one business record, for any record type whose owner
// supports document references. The host page passes the record's kind,
// its ID and the verified scope it was read in; nothing else is specific to
// the record type. A selected document opens in place via `#document-<id>`.
@Component({
  selector: 'nabs-business-documents',
  imports: [
    HlmButton,
    ActionIcon,
    DocumentCards,
    DocumentDetail,
    DocumentDropZone,
    DocumentFileList,
    DocumentPreview,
    DocumentUpload,
    Feedback,
    RouterLink,
    Section,
  ],
  templateUrl: './business-documents.html',
})
export class BusinessDocuments {
  readonly kind = input.required<string>();
  readonly entityId = input.required<string>();
  readonly scope = input.required<DocumentScope | undefined>();
  // As the files of an article: a list with kind, version and uploader, and
  // the kind asked on upload.
  readonly files = input(false);
  // Keep the upload editor mounted between tabs, but only offer columns
  // for the list the user is looking at.
  readonly active = input(true);
  protected readonly documents = inject(DocumentsContext);
  protected readonly t = inject(Preferences).t;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fragment = toSignal(this.route.fragment, {
    requireSync: true,
  });
  protected readonly selected = computed(() =>
    documentFragment(this.fragment()),
  );
  protected readonly subject = computed<DocumentSubject | null>(() => {
    const kind = this.kind();
    const id = this.entityId();
    return validEntityKind(kind) && isArticleId(id)
      ? { kind, id: id.toLowerCase() }
      : null;
  });
  private readonly type = computed(() => subjectType(this.kind()));
  // The record must be readable in the selected scope for its documents.
  protected readonly blocked = computed<Message | null>(() => {
    if (!this.subject() || !this.type()) return 'documentsKindUnavailable';
    if (!this.documents.matches(this.scope())) return 'documentsScopeChanged';
    if (
      !this.documents.can(documentGrants.read) ||
      !this.documents.can(...(this.type()?.read ?? []))
    )
      return 'documentsDenied';
    return null;
  });
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.documents.scope()),
  );
  protected readonly canUpload = computed(
    () =>
      !this.blocked() &&
      this.documents.can(documentGrants.upload) &&
      this.documents.canAttach(this.kind()),
  );
  protected readonly canDownload = computed(() =>
    this.documents.can(documentGrants.download),
  );
  private readonly selection = computed(() => ({
    subject: this.subject(),
    blocked: this.blocked(),
    selected: this.selected(),
    context: this.documents.context(),
  }));
  protected readonly view = linkedSignal({
    source: this.selection,
    computation: (): View => ({ kind: 'loading' }),
  });
  protected readonly uploading = linkedSignal({
    source: this.selection,
    computation: (): readonly File[] | null => null,
  });
  // The document a new version is being uploaded to, from the list.
  protected readonly versionOf = linkedSignal({
    source: this.selection,
    computation: (): DocumentRecord | null => null,
  });
  // The documents of the last publication; cleared on a scope change.
  private readonly published = linkedSignal({
    source: () => ({
      subject: this.subject(),
      context: this.documents.context(),
    }),
    computation: (): readonly string[] => [],
  });
  // Shown on the list, and on the detail of a single published document.
  protected readonly publishedNotice = computed((): Message | null => {
    const ids = this.published();
    const selected = this.selected();
    if (!ids.length || (selected && (ids.length > 1 || ids[0] !== selected)))
      return null;
    return ids.length === 1
      ? 'documentsPublishedOne'
      : 'documentsPublishedMany';
  });
  protected readonly notice = linkedSignal({
    source: this.selection,
    computation: (): Message | null => null,
  });
  protected readonly downloading = signal<string | null>(null);
  private readonly cursor = linkedSignal({
    source: this.selection,
    computation: (): string | undefined => undefined,
  });
  private readonly status =
    viewChild.required<ElementRef<HTMLElement>>('status');
  private controller?: AbortController;
  protected readonly link = (document: DocumentRecord): DocumentLink => ({
    route: [],
    queryParams: this.scopeQuery(),
    fragment: `${documentFragmentPrefix}${document.document_id}`,
  });

  constructor() {
    effect((onCleanup) => {
      const selection = this.selection();
      const controller = new AbortController();
      this.controller = controller;
      onCleanup(() => controller.abort());
      untracked(() => {
        if (!selection.blocked) this.documents.loadCategories();
        void this.load(selection, controller.signal);
      });
    });
  }

  private current(
    selection: ReturnType<BusinessDocuments['selection']>,
    signal: AbortSignal,
  ) {
    return (
      this.selection() === selection &&
      !selection.blocked &&
      this.documents.current(selection.context, signal)
    );
  }

  /** The page filed something here itself. */
  reload() {
    const signal = this.controller?.signal;
    if (signal) void this.load(this.selection(), signal);
  }

  protected refresh(cursor?: string) {
    const signal = this.controller?.signal;
    if (!signal || this.view().kind === 'loading') return;
    this.cursor.set(cursor);
    this.status().nativeElement.focus();
    void this.load(this.selection(), signal);
  }

  private async load(
    selection: ReturnType<BusinessDocuments['selection']>,
    signal: AbortSignal,
  ) {
    const { subject, selected } = selection;
    if (!subject || selected || !this.current(selection, signal)) return;
    this.view.set({ kind: 'loading' });
    const result = await listDocuments(
      { subject },
      this.documents.headers(),
      signal,
      this.cursor(),
    );
    if (this.current(selection, signal))
      this.view.set(
        result.ok
          ? { kind: 'list', page: result.value }
          : // The page has read the record already: Documents answering 404
            // for it means it holds no documents here (platform#375).
            result.status === 404 && !this.cursor()
            ? { kind: 'list', page: { items: [], nextCursor: null } }
            : { kind: 'error', message: documentFailure(result.status) },
      );
  }

  protected openUpload(files: readonly File[]) {
    if (!this.canUpload() || this.selected()) return;
    this.published.set([]);
    this.uploading.set(files);
  }

  protected closeUpload() {
    this.uploading.set(null);
    this.versionOf.set(null);
    this.refresh();
  }

  protected openVersion(document: DocumentRecord) {
    if (!this.canUpload() || this.selected() || this.uploading()) return;
    this.published.set([]);
    this.versionOf.set(document);
  }

  protected showPublished(published: readonly PublishedDocument[]) {
    this.uploading.set(null);
    // Files stay in the list: it reloads instead of opening one document.
    if (this.versionOf() || this.files()) {
      this.versionOf.set(null);
      this.published.set(published.map(({ documentId }) => documentId));
      this.refresh();
      return;
    }
    this.published.set(published.map(({ documentId }) => documentId));
    const [single, ...others] = published;
    if (single && !others.length)
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: this.scopeQuery(),
        queryParamsHandling: 'merge',
        fragment: `${documentFragmentPrefix}${single.documentId}`,
      });
    else this.refresh();
  }

  protected async downloadLatest(document: DocumentRecord) {
    const selection = this.selection();
    const signal = this.controller?.signal;
    const subject = selection.subject;
    if (!signal || !subject || this.downloading() || !this.canDownload())
      return;
    this.downloading.set(document.document_id);
    this.notice.set('documentsDownloading');
    const version = await readDocumentVersion(
      document.document_id,
      document.current.version,
      this.documents.headers(),
      signal,
    );
    const failure = !this.current(selection, signal)
      ? null
      : version.ok
        ? await this.documents.save(version.value, signal, subject)
        : documentFailure(version.status);
    this.downloading.set(null);
    if (this.current(selection, signal)) this.notice.set(failure);
  }

  protected detached() {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: this.scopeQuery(),
      queryParamsHandling: 'merge',
      fragment: 'documents',
    });
  }
}
