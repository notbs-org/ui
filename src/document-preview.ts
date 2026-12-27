import { ActionIcon } from './action-icon';
import {
  Component,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import type { DocumentLink } from './document-table';
import { documentFormat } from './document-types';
import { type DocumentRecord, type DocumentSubject } from './documents-api';
import { DocumentView } from './document-view';
import { DocumentsContext } from './documents-context';
import { Preferences } from './preferences';

// Looks into one document of a list without leaving it.
@Component({
  selector: 'nabs-document-preview',
  imports: [
    ActionIcon,
    DocumentView,
    HlmButtonImports,
    HlmDialogImports,
    RouterLink,
  ],
  template: `
    <hlm-dialog #dialog (closed)="closed()">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="flex max-h-[min(56rem,calc(100dvh-2rem))] flex-col max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-none max-sm:rounded-none sm:max-w-[min(60rem,calc(100vw-2rem))]"
        [closeLabel]="t()('documentsClosePreview')"
      >
        @if (document(); as shown) {
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2
                hlmDialogTitle
                class="m-0 pe-8 text-base font-semibold [overflow-wrap:anywhere]"
              >
                {{ shown.title }}
              </h2>
              <p
                hlmDialogDescription
                class="m-0 text-sm text-muted-foreground [overflow-wrap:anywhere]"
              >
                {{ shown.current.file_name }} ·
                {{ t()(formatOf(shown).label) }} ·
                {{ documents.size(shown.current.size_bytes) }}
              </p>
            </div>
          </div>
          <div class="min-h-0 flex-1 overflow-auto">
            <nabs-document-view
              [document]="shown"
              [subject]="subject()"
              [canDownload]="canDownload()"
            />
          </div>
          <div class="flex flex-wrap items-center gap-2">
            @if (canDownload()) {
              <button hlmBtn type="button" (click)="download.emit(shown)">
                <nabs-action-icon action="download" />
                {{ t()('documentsDownload') }}
              </button>
            }
            @if (link()?.(shown); as target) {
              <a
                hlmBtn
                variant="outline"
                class="no-underline"
                [routerLink]="target.route"
                [queryParams]="target.queryParams"
                [fragment]="target.fragment"
                (click)="close()"
                ><nabs-action-icon action="open" />
                {{ t()('documentsOpenDocument') }}
              </a>
            }
          </div>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class DocumentPreview {
  // Absent on the document's own page.
  readonly link = input<((document: DocumentRecord) => DocumentLink) | null>(
    null,
  );
  readonly subject = input<DocumentSubject | null>(null);
  readonly canDownload = input(false);
  readonly download = output<DocumentRecord>();
  protected readonly documents = inject(DocumentsContext);
  protected readonly t = inject(Preferences).t;
  private readonly dialog = viewChild.required(HlmDialog);
  protected readonly document = signal<DocumentRecord | null>(null);

  open(document: DocumentRecord) {
    this.document.set(document);
    this.dialog().open();
  }

  close() {
    this.dialog().close();
  }

  // Nothing of a closed preview stays in the page.
  protected closed() {
    this.document.set(null);
  }

  protected formatOf(document: DocumentRecord) {
    return documentFormat(document.current.media_type);
  }
}
