import { Component, inject, input, model } from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { DocumentDropZone } from './document-drop-zone';
import { formatForFile } from './document-types';
import { UploadTask } from './document-upload-task';
import type { DocumentSubject } from './documents-api';
import type { Message } from './messages';
import { Preferences } from './preferences';

/** Files chosen in a form that are filed only once the form is saved:
 * leaving it files nothing. The form calls `file` after saving. */
@Component({
  selector: 'nabs-waiting-files',
  imports: [ActionIcon, DocumentDropZone, HlmButton],
  template: `
    <nabs-document-drop-zone
      [fieldId]="fieldId()"
      [hint]="hint()"
      [action]="action()"
      [disabled]="disabled()"
      (files)="add($event)"
    />
    @if (files().length) {
      <ul class="mt-2 mb-0 grid list-none gap-1 p-0">
        @for (file of files(); track file) {
          <li class="flex min-w-0 items-center gap-2 text-sm">
            <span class="min-w-0 [overflow-wrap:anywhere]"
              ><bdi>{{ file.name }}</bdi
              >&ngsp;<span class="text-muted-foreground">{{
                t()(waits())
              }}</span></span
            >
            <button
              hlmBtn
              variant="ghost"
              size="icon"
              type="button"
              [disabled]="disabled()"
              [attr.aria-label]="
                t()('goodsReceiptNoteDrop').replace('{name}', file.name)
              "
              (click)="drop(file)"
            >
              <nabs-action-icon action="cancel" />
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class WaitingFiles {
  readonly fieldId = input.required<string>();
  readonly hint = input.required<Message>();
  readonly action = input.required<Message>();
  /** What happens to a chosen file, after its name. */
  readonly waits = input.required<Message>();
  readonly disabled = input(false);
  readonly files = model<readonly File[]>([]);
  protected readonly t = inject(Preferences).t;

  protected add(files: readonly File[]) {
    if (!this.disabled()) this.files.update((known) => [...known, ...files]);
  }

  protected drop(file: File) {
    this.files.update((known) => known.filter((kept) => kept !== file));
  }
}

/** Files each of them at the record; answers with the names that failed. */
export async function fileAt(
  subject: DocumentSubject,
  files: readonly File[],
  title: (file: File) => string,
  api: ArticleApi,
  signal: AbortSignal,
) {
  const filed = files.map(async (file) => {
    const task = new UploadTask(
      {
        headers: () => api.requestHeaders(),
        current: () => !signal.aborted,
        signal,
      },
      file,
      formatForFile(file.name)?.mediaType ?? '',
    );
    await task.start({
      document: { title: title(file), references: [subject] },
    });
    return task.state().kind === 'done' ? [] : [file.name];
  });
  return (await Promise.all(filed)).flat();
}
