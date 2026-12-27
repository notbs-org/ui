import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { HlmTableImports } from '@spartan-ng/helm/table';
import {
  previewContent,
  previewKind,
  type MailPreview,
} from './document-preview-content';
import {
  readDocumentVersion,
  type DocumentRecord,
  type DocumentSubject,
} from './documents-api';
import { documentFailure, DocumentsContext } from './documents-context';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { SortHeading, TableSort } from './table-sort';
import { Feedback } from './ui';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: Message }
  | { kind: 'none' }
  | { kind: 'pdf'; url: SafeResourceUrl }
  | { kind: 'image'; url: string }
  | { kind: 'text'; text: string }
  | { kind: 'csv'; rows: string[][]; more: boolean }
  | { kind: 'mail'; mail: MailPreview };

// PDFs stay larger than the inert text formats.
const limits = { pdf: 20 * 1024 * 1024, other: 2 * 1024 * 1024 };

// What a document says, without downloading it: PDF pages in the browser's
// viewer, images, mail as sender, subject and plain text, CSV as a table.
// The bytes are the owner-verified current version; markup is never rendered.
@Component({
  selector: 'nabs-document-view',
  imports: [Feedback, HlmTableImports, SortHeading],
  host: { class: 'block min-w-0' },
  template: `
    @switch (state().kind) {
      @case ('loading') {
        <nabs-feedback [message]="t()('documentsPreviewLoading')" />
      }
      @case ('error') {
        <nabs-feedback tone="error" [message]="t()(errorMessage())" />
      }
      @case ('none') {
        <p>{{ t()('documentsNoPreview') }}</p>
      }
    }
    @if (pdf(); as url) {
      <iframe
        class="block h-[70dvh] w-full rounded-md border max-sm:h-[calc(100dvh-10rem)]"
        [src]="url"
        [title]="document().title"
      ></iframe>
    }
    @if (image(); as url) {
      <img
        class="mx-auto block max-h-[70dvh] max-w-full"
        [src]="url"
        [alt]="document().title"
      />
    }
    @if (text(); as value) {
      <pre
        class="m-0 rounded-md bg-muted p-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]"
        >{{ value }}</pre>
    }
    @if (csv(); as table) {
      <table hlmTable [attr.aria-label]="document().title">
        <thead hlmTHead>
          <tr hlmTr>
            @for (key of csvColumns(); track key) {
              <th hlmTh scope="col" [attr.aria-sort]="order.direction(key)">
                <nabs-sort-heading [order]="order" [column]="key"
                  >{{ t()('csvColumn') }} {{ $index + 1 }}</nabs-sort-heading
                >
              </th>
            }
          </tr>
        </thead>
        <tbody hlmTBody>
          @for (row of csvRows(); track row) {
            <tr hlmTr>
              @for (cell of row; track $index) {
                <td hlmTd>{{ cell }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
      @if (table.more) {
        <p class="text-sm text-muted-foreground">
          {{ t()('documentsCsvMore') }}
        </p>
      }
    }
    @if (mail(); as message) {
      <dl
        class="m-0 grid grid-cols-[fit-content(30%)_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm [overflow-wrap:anywhere] [&_dt]:text-muted-foreground"
      >
        <dt>{{ t()('documentsMailFrom') }}</dt>
        <dd class="m-0">{{ message.from }}</dd>
        <dt>{{ t()('documentsMailTo') }}</dt>
        <dd class="m-0">{{ message.to }}</dd>
        <dt>{{ t()('documentsMailSubject') }}</dt>
        <dd class="m-0 font-medium">{{ message.subject }}</dd>
        @if (sent(message); as date) {
          <dt>{{ t()('documentsMailSent') }}</dt>
          <dd class="m-0">{{ date }}</dd>
        }
        @if (message.attachments.length) {
          <dt>{{ t()('documentsMailAttachments') }}</dt>
          <dd class="m-0">{{ message.attachments.join(', ') }}</dd>
        }
      </dl>
      @if (message.body !== null) {
        <pre
          class="mt-3 mb-0 rounded-md bg-muted p-3 font-sans text-sm whitespace-pre-wrap [overflow-wrap:anywhere]"
          >{{ message.body }}</pre>
      } @else {
        <p>{{ t()('documentsMailNoText') }}</p>
      }
    }
  `,
})
export class DocumentView {
  readonly document = input.required<DocumentRecord>();
  readonly subject = input<DocumentSubject | null>(null);
  readonly canDownload = input(false);
  private readonly documents = inject(DocumentsContext);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly order = new TableSort();
  // CSV does not guarantee a header. Keep every observed line as data.
  protected readonly csvColumns = computed(() => {
    const width = Math.max(
      0,
      ...(this.csv()?.rows ?? []).map((row) => row.length),
    );
    return Array.from({ length: width }, (_, index) => String(index));
  });
  protected readonly csvRows = computed(() =>
    this.order.rows(this.csv()?.rows ?? [], (row, key) => row[Number(key)]),
  );
  protected readonly state = signal<State>({ kind: 'loading' });
  private url?: string;

  protected readonly errorMessage = computed(() => {
    const state = this.state();
    return state.kind === 'error'
      ? state.message
      : 'documentsPreviewUnavailable';
  });
  protected readonly pdf = computed(() => {
    const state = this.state();
    return state.kind === 'pdf' ? state.url : null;
  });
  protected readonly image = computed(() => {
    const state = this.state();
    return state.kind === 'image' ? state.url : null;
  });
  protected readonly text = computed(() => {
    const state = this.state();
    return state.kind === 'text' ? state.text : null;
  });
  protected readonly csv = computed(() => {
    const state = this.state();
    return state.kind === 'csv' ? state : null;
  });
  protected readonly mail = computed(() => {
    const state = this.state();
    return state.kind === 'mail' ? state.mail : null;
  });

  // A changed title or link shows the same file; only another version is read.
  private readonly file = computed(() => {
    const { document_id, current } = this.document();
    return `${document_id}/${current.version}/${this.canDownload()}`;
  });

  constructor() {
    effect((onCleanup) => {
      this.file();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      untracked(() => void this.load(this.document(), controller.signal));
    });
    inject(DestroyRef).onDestroy(() => this.release());
  }

  // Whether a document can be looked into here at all.
  static previewable(document: DocumentRecord) {
    const kind = previewKind(document.current.media_type);
    return (
      !!kind &&
      document.current.size_bytes <=
        (kind === 'pdf' ? limits.pdf : limits.other)
    );
  }

  private async load(document: DocumentRecord, signal: AbortSignal) {
    this.release();
    this.state.set({ kind: 'loading' });
    if (!DocumentView.previewable(document) || !this.canDownload()) {
      this.state.set({ kind: 'none' });
      return;
    }
    const version = await readDocumentVersion(
      document.document_id,
      document.current.version,
      this.documents.headers(),
      signal,
    );
    if (signal.aborted) return;
    if (!version.ok) {
      this.state.set({
        kind: 'error',
        message: documentFailure(version.status),
      });
      return;
    }
    const read = await this.documents.read(
      version.value,
      signal,
      this.subject() ?? undefined,
    );
    if (signal.aborted || read === null) return;
    if (typeof read === 'string') {
      this.state.set({ kind: 'error', message: read });
      return;
    }
    const content = previewContent(version.value.media_type, read.bytes);
    if (content.kind === 'pdf' || content.kind === 'image') {
      this.url = URL.createObjectURL(content.blob);
      this.state.set(
        content.kind === 'pdf'
          ? {
              kind: 'pdf',
              url: this.sanitizer.bypassSecurityTrustResourceUrl(
                // Without the strip of small pages the page itself has room.
                `${this.url}#navpanes=0`,
              ),
            }
          : { kind: 'image', url: this.url },
      );
    } else if (content.kind === 'mail') this.state.set(content);
    else if (content.kind === 'csv') this.state.set(content);
    else if (content.kind === 'text') this.state.set(content);
    else this.state.set({ kind: 'none' });
  }

  private release() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
  }

  protected sent(mail: MailPreview) {
    const time = Date.parse(mail.date);
    return Number.isFinite(time)
      ? new Intl.DateTimeFormat(this.preferences.locale(), {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(time)
      : mail.date;
  }
}
