import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { RecordList, RecordCell } from './record-list';
import { Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { previewKind } from './document-preview-content';
import type { DocumentLink } from './document-table';
import { documentFormat } from './document-types';
import type { DocumentRecord } from './documents-api';
import { DocumentsContext } from './documents-context';
import { Preferences } from './preferences';

// The files of one record as a list: name, kind, version, date and who
// uploaded the current version. The name previews PDFs and images and
// downloads everything else; older versions stay on the document's page.
@Component({
  selector: 'nabs-document-file-list',
  imports: [HlmButton, ActionIcon, RecordList, RecordCell, RouterLink],
  template: `
    <nabs-record-list
      key="document_id"
      listId="documents.files"
      [caption]="t()('articleDocuments')"
      [hideCaption]="true"
      [rows]="rows()"
    >
      <ng-template
        [nabsCellOf]="rows()"
        [sortValue]="(document) => document.title"
        nabsCell="fileName"
        [label]="t()('fileName')"
        let-document
      >
        @if (previewable(document) || canDownload()) {
          <button
            hlmBtn
            variant="link"
            type="button"
            class="file-name h-auto p-0 text-start whitespace-normal"
            [attr.aria-haspopup]="previewable(document) ? 'dialog' : null"
            [attr.title]="
              t()(previewable(document) ? 'filePreview' : 'fileDownload')
            "
            (click)="
              previewable(document)
                ? opened.emit(document)
                : download.emit(document)
            "
          >
            {{ document.title }}
          </button>
        } @else {
          <span class="file-name">{{ document.title }}</span>
        }
        <small
          >{{ document.current.file_name }} ·
          {{ t()(formatOf(document).label) }}</small
        >
      </ng-template>
      <ng-template
        [nabsCellOf]="rows()"
        [sortValue]="(document) => documents.categoryName(document.category)"
        nabsCell="fileKind"
        [label]="t()('fileKind')"
        let-document
      >
        {{ documents.categoryName(document.category) || t()('fileKindOther') }}
      </ng-template>
      <ng-template
        [nabsCellOf]="rows()"
        [sortValue]="(document) => document.current.version"
        nabsCell="fileVersion"
        [label]="t()('fileVersion')"
        let-document
        numeric
      >
        {{ document.current.version }}
      </ng-template>
      <ng-template
        [nabsCellOf]="rows()"
        [sortValue]="(document) => releasedAt(document)"
        nabsCell="fileDate"
        [label]="t()('fileDate')"
        let-document
      >
        <time [attr.datetime]="releasedAt(document)">{{
          documents.date(releasedAt(document))
        }}</time>
      </ng-template>
      <ng-template
        [nabsCellOf]="rows()"
        [sortValue]="(document) => uploader(document)"
        nabsCell="fileUploadedBy"
        [label]="t()('fileUploadedBy')"
        let-document
      >
        {{ uploader(document) }}
      </ng-template>
      <ng-template
        [nabsCellOf]="rows()"
        nabsCell="documentsActions"
        [label]="t()('documentsActions')"
        let-document
        hiddenLabel
      >
        @let target = link()(document);
        <div class="action">
          @if (canUpload()) {
            <button
              hlmBtn
              variant="outline"
              type="button"
              [attr.aria-label]="t()('fileNewVersion') + ' · ' + document.title"
              (click)="newVersion.emit(document)"
            >
              <nabs-action-icon action="upload" />
              {{ t()('fileNewVersion') }}
            </button>
          }
          <a
            [routerLink]="target.route"
            [queryParams]="target.queryParams"
            [fragment]="target.fragment"
            [attr.aria-label]="t()('fileVersions') + ' · ' + document.title"
            >{{ t()('fileVersions') }}</a
          >
        </div>
      </ng-template>
    </nabs-record-list>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .file-name {
      font-weight: 600;
      color: var(--accent);
      overflow-wrap: anywhere;
    }
    small {
      display: block;
      font-weight: normal;
      color: var(--muted);
      overflow-wrap: anywhere;
    }
    .action {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }
  `,
})
export class DocumentFileList {
  readonly rows = input.required<readonly DocumentRecord[]>();
  readonly link = input.required<(document: DocumentRecord) => DocumentLink>();
  readonly canUpload = input(false);
  readonly canDownload = input(false);
  readonly opened = output<DocumentRecord>();
  readonly download = output<DocumentRecord>();
  readonly newVersion = output<DocumentRecord>();
  protected readonly documents = inject(DocumentsContext);
  protected readonly t = inject(Preferences).t;

  protected formatOf(document: DocumentRecord) {
    return documentFormat(document.current.media_type);
  }

  // PDFs, images and plain text open in the preview; other files download.
  protected previewable(document: DocumentRecord) {
    return previewKind(document.current.media_type) !== null;
  }

  protected releasedAt(document: DocumentRecord) {
    return document.released?.at ?? document.updated_at;
  }

  protected uploader(document: DocumentRecord) {
    const released = document.released;
    if (released?.byName) return released.byName;
    if (!released?.by) return '–';
    return released.by === this.documents.actorId()?.toLowerCase()
      ? this.t()('fileByYou')
      : this.t()('fileByOther');
  }
}
