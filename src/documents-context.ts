import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { ArticleApi } from './article-api';
import {
  documentGrants,
  listDocumentCategories,
  readDocument,
  readDocumentBytes,
  type DocumentCategory,
  type DocumentSubject,
  type DocumentVersion,
  downloadName,
} from './documents-api';
import { builtInFileKind, documentFormat, subjectType } from './document-types';
import type { Message } from './messages';
import { Preferences } from './preferences';

export interface DocumentScope {
  readonly tenant_id: string;
  readonly organization_id: string;
}
type CategoryState =
  | { kind: 'idle' | 'loading' | 'unavailable' }
  | { kind: 'ready'; items: DocumentCategory[] };

export function documentFailure(status: number): Message {
  switch (status) {
    case 401:
    case 403:
      return 'documentsDenied';
    case 404:
      return 'documentsMissing';
    default:
      return 'documentsUnavailable';
  }
}

// Shared scope, permission hints and formatting for every Documents view.
// Permission hints only hide actions; Documents and the record owners decide.
@Injectable({ providedIn: 'root' })
export class DocumentsContext {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  readonly context = this.api.scopedContext;
  readonly scope = computed<DocumentScope | undefined>(() => {
    const grant = this.api.grant();
    return grant && this.api.freshCredential()
      ? {
          tenant_id: grant.tenant_id.toLowerCase(),
          organization_id: grant.organization_id.toLowerCase(),
        }
      : undefined;
  });
  private readonly permissions = computed(
    () => new Set(this.api.grant()?.permissions ?? []),
  );
  readonly actorId = this.api.actorId;
  readonly categories = linkedSignal<unknown, CategoryState>({
    source: () => this.context(),
    computation: () => ({ kind: 'idle' }),
  });
  private readonly sizeFormat = computed(
    () =>
      new Intl.NumberFormat(this.preferences.locale(), {
        maximumFractionDigits: 1,
      }),
  );
  private readonly dateFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.preferences.locale(), {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
  );

  can(...grants: readonly string[]): boolean {
    const permissions = this.permissions();
    return grants.every((grant) => permissions.has(grant));
  }

  /** Hint only: the owner of the record decides. */
  canAttach(kind: string): boolean {
    const type = subjectType(kind);
    return (
      !!type &&
      (this.can(...type.attach) ||
        (!!type.attachOr && this.can(...type.attachOr)))
    );
  }

  // The component's verified scope must be the one selected in the header.
  matches(scope: DocumentScope | undefined): boolean {
    const current = this.scope();
    return (
      !!scope &&
      !!current &&
      scope.tenant_id.toLowerCase() === current.tenant_id &&
      scope.organization_id.toLowerCase() === current.organization_id
    );
  }

  headers() {
    return this.api.requestHeaders();
  }

  current(context: unknown, signal?: AbortSignal): boolean {
    return (
      !signal?.aborted &&
      context === this.context() &&
      this.api.credentialStillCurrent() &&
      this.can(documentGrants.read)
    );
  }

  loadCategories(retry = false) {
    const state = this.categories();
    if (
      (state.kind !== 'idle' && !(retry && state.kind === 'unavailable')) ||
      !this.can(documentGrants.read) ||
      !this.api.credentialStillCurrent()
    )
      return;
    const context = this.context();
    this.categories.set({ kind: 'loading' });
    void listDocumentCategories(
      this.headers(),
      AbortSignal.timeout(10000),
    ).then((result) => {
      if (context === this.context())
        this.categories.set(
          result.ok
            ? { kind: 'ready', items: result.value }
            : { kind: 'unavailable' },
        );
    });
  }

  categoryName(code: string | null): string {
    if (!code) return '';
    const builtIn = builtInFileKind(code);
    if (builtIn) return this.preferences.t()(builtIn);
    const state = this.categories();
    return (
      (state.kind === 'ready' &&
        state.items.find((category) => category.code === code)?.name) ||
      code
    );
  }

  size(bytes: number): string {
    const t = this.preferences.t();
    const units = [
      [1024 * 1024, 'documentsSizeMiB'],
      [1024, 'documentsSizeKiB'],
    ] as const;
    for (const [factor, unit] of units)
      if (bytes >= factor)
        return `${this.sizeFormat().format(bytes / factor)} ${t(unit)}`;
    return `${this.sizeFormat().format(bytes)} ${t('documentsSizeBytes')}`;
  }

  date(timestamp: string): string {
    return this.dateFormat().format(new Date(timestamp));
  }

  // Rechecks the record link, then reads and verifies the bytes. `null`
  // means the scope changed meanwhile and the answer no longer applies.
  async read(
    version: DocumentVersion,
    signal: AbortSignal,
    subject?: DocumentSubject,
  ): Promise<{ bytes: Uint8Array<ArrayBuffer> } | Message | null> {
    const context = this.context();
    const headers = this.headers();
    const document = await readDocument(
      version.document_id,
      headers,
      signal,
      subject,
    );
    if (!this.current(context, signal)) return null;
    const result = document.ok
      ? await readDocumentBytes(version, headers, signal)
      : document;
    if (!this.current(context, signal)) return null;
    if (!result.ok)
      return result.status === 401 || result.status === 403
        ? 'documentsDenied'
        : 'documentsDownloadFailed';
    return { bytes: result.value };
  }

  // The file is saved, never opened here: its content stays untrusted.
  async save(
    version: DocumentVersion,
    signal: AbortSignal,
    subject?: DocumentSubject,
  ): Promise<Message | null> {
    const result = await this.read(version, signal, subject);
    if (result === null || typeof result === 'string') return result;
    const url = URL.createObjectURL(
      new Blob([result.bytes], { type: 'application/octet-stream' }),
    );
    const link = window.document.createElement('a');
    link.href = url;
    link.download = downloadName(
      version,
      documentFormat(version.media_type).extensions[0],
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return null;
  }
}
