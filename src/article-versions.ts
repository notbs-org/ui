import { HlmRadioGroupImports } from '@spartan-ng/helm/radio-group';
import { RecordIcon } from './record-icon';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { RequiredFields } from './required-fields';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { ArticleApi } from './article-api';
import {
  draftVersion,
  purchaseLinesRead,
  readOtherVersionLines,
  readVersions,
  releaseVersion,
  setVersionFiles,
  versionWrite,
  type ArticleVersion,
  type OtherVersionLine,
  type VersionFile,
} from './article-versions-api';
import { documentReadGrant, listDocuments } from './documents-api';
import type { Message } from './messages';
import { goodsReceiptRoute } from './goods-receipt-route';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordList, RecordCell } from './record-list';
import { Feedback, StatusLabel } from './ui';
import { Values } from './values';

interface Drawing {
  id: string;
  title: string;
  version: number;
}

/** `v1.1` → the label a release gives with each answer. */
function nextLabels(current: string | null) {
  const match = /^v(\d+)\.(\d+)$/.exec(current ?? '');
  if (!match) return { yes: 'v1.0', no: 'v1.0' };
  const line = Number(match[1]);
  const order = Number(match[2]);
  return { yes: `v${line}.${order + 1}`, no: `v${line + 1}.0` };
}

// The versions of one article (core#753): the list with state, reason,
// release and drawing, a draft for the next version and its release with the
// one question. After a release, the open purchase orders still on an older
// version are listed here so the buyer can tell the suppliers.
@Component({
  selector: 'nabs-article-versions',
  imports: [
    RecordIcon,
    ArticleVersionBadge,
    HlmRadioGroupImports,
    RequiredFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmDialogImports,
    HlmLabel,
    HlmNativeSelectImports,
    HlmTextarea,
    ReactiveFormsModule,
    RouterLink,
    StatusLabel,
    RecordList,
    RecordCell,
  ],
  template: `
    <section class="card" aria-labelledby="article-versions-title">
      <h2 id="article-versions-title" class="mt-0 text-base font-semibold">
        {{ t()('articleVersionsTab') }}
      </h2>
      @switch (state()) {
        @case ('loading') {
          <nabs-feedback [message]="t()('busy')" />
        }
        @case ('denied') {
          <nabs-feedback [message]="t()('articleVersionsDenied')" />
        }
        @case ('unavailable') {
          <nabs-feedback
            tone="error"
            [message]="t()('articleVersionsUnavailable')"
          />
          <div>
            <button hlmBtn variant="outline" type="button" (click)="reload()">
              <nabs-action-icon action="retry" />
              {{ t()('retryArticle') }}
            </button>
          </div>
        }
      }
      @if (active() && versions().length) {
        <nabs-record-list
          listId="article-versions"
          [caption]="t()('articleVersionsTab')"
          [hideCaption]="true"
          [rows]="versions()"
          key="id"
        >
          <ng-template
            [nabsCellOf]="versions()"
            [sortValue]="(version) => version.label"
            nabsCell="articleVersionColumn"
            [label]="t()('articleVersionColumn')"
            let-version
          >
            <nabs-article-version
              [label]="version.label ?? t()('articleVersionDraft')"
            />
          </ng-template>
          <ng-template
            [nabsCellOf]="versions()"
            [sortValue]="(version) => version.state"
            nabsCell="articleVersionStateColumn"
            [label]="t()('articleVersionStateColumn')"
            let-version
          >
            <nabs-status-label
              [tone]="
                version.id === currentId()
                  ? 'success'
                  : version.state === 'draft'
                    ? 'warning'
                    : 'neutral'
              "
              >{{
                version.id === currentId()
                  ? t()('articleVersionCurrent')
                  : t()(stateLabel[version.state])
              }}</nabs-status-label
            >
          </ng-template>
          <ng-template
            [nabsCellOf]="versions()"
            [sortValue]="(version) => version.reason"
            nabsCell="articleVersionReasonColumn"
            [label]="t()('articleVersionReasonColumn')"
            let-version
          >
            <span [class.muted]="!version.reason">
              {{
                version.reason ??
                  (version.label === 'v1.0' ? t()('articleVersionFirst') : '—')
              }}
            </span>
          </ng-template>
          <ng-template
            [nabsCellOf]="versions()"
            [sortValue]="(version) => version.releasedAt"
            nabsCell="articleVersionReleasedColumn"
            [label]="t()('articleVersionReleasedColumn')"
            let-version
          >
            @if (version.releasedAt; as at) {
              <time [attr.datetime]="at">{{ format().instant(at) }}</time>
              @if (version.releasedByName; as name) {
                · <bdi>{{ name }}</bdi>
              }
            } @else {
              —
            }
          </ng-template>
          <ng-template
            [nabsCellOf]="versions()"
            [sortValue]="(version) => version.files.length"
            nabsCell="articleVersionDrawingColumn"
            [label]="t()('articleVersionDrawingColumn')"
            let-version
          >
            @for (file of version.files; track file.documentId) {
              <a
                [routerLink]="[]"
                queryParamsHandling="preserve"
                [fragment]="'document-' + file.documentId"
                >{{ drawingTitle(file) }}</a
              >
            } @empty {
              @if (canWrite() && drawings().length) {
                @if (linking() === version.id) {
                  <span class="flex min-w-0 flex-wrap items-center gap-2">
                    <label hlmLabel class="sr-only" for="version-link-drawing">
                      {{ t()('articleVersionDrawingLabel') }}
                    </label>
                    <hlm-native-select
                      selectId="version-link-drawing"
                      class="min-w-0 max-w-full"
                      selectClass="max-[761px]:min-h-[44px]"
                      [formControl]="linkDrawing"
                    >
                      @for (drawing of drawings(); track drawing.id) {
                        <option hlmNativeSelectOption [value]="drawing.id">
                          {{ drawing.title }}
                        </option>
                      }
                    </hlm-native-select>
                    <button
                      hlmBtn
                      size="sm"
                      type="button"
                      [disabled]="busy()"
                      (click)="saveLink(version)"
                    >
                      <nabs-action-icon action="save" />
                      {{ t()('articleVersionSaveDrawing') }}
                    </button>
                    <button
                      hlmBtn
                      variant="outline"
                      size="sm"
                      type="button"
                      [disabled]="busy()"
                      (click)="linking.set(null)"
                    >
                      <nabs-action-icon action="cancel" />
                      {{ t()('articleVersionCancel') }}
                    </button>
                  </span>
                } @else {
                  <button
                    hlmBtn
                    variant="ghost"
                    size="sm"
                    type="button"
                    [disabled]="busy() || !!linking()"
                    (click)="startLink(version)"
                  >
                    <nabs-action-icon action="link" />
                    {{ t()('articleVersionLinkDrawing') }}
                  </button>
                }
              } @else {
                <span class="muted">{{ t()('articleVersionNoDrawing') }}</span>
              }
            }
          </ng-template>
          @if (canWrite() && draft()) {
            <ng-template
              [nabsCellOf]="versions()"
              nabsCell="actions"
              [label]="t()('articleVersionReleaseConfirm')"
              hiddenLabel
              let-version
            >
              @if (version.state === 'draft') {
                <button
                  hlmBtn
                  size="sm"
                  type="button"
                  [disabled]="busy()"
                  (click)="openRelease(version)"
                >
                  <nabs-action-icon action="publish" />
                  {{ t()('articleVersionRelease') }}
                </button>
              }
            </ng-template>
          }
        </nabs-record-list>
      }
      <nabs-feedback
        [tone]="notice()?.tone ?? 'neutral'"
        [message]="message()"
      />

      @if (affected(); as list) {
        <section
          class="affected"
          aria-labelledby="article-versions-affected"
          tabindex="-1"
          #affectedSection
        >
          <h3 id="article-versions-affected">
            {{ t()('articleVersionAffected') }}
          </h3>
          @switch (list.kind) {
            @case ('loading') {
              <nabs-feedback [message]="t()('busy')" />
            }
            @case ('unavailable') {
              <nabs-feedback
                tone="error"
                [message]="t()('articleVersionAffectedUnavailable')"
              />
            }
            @case ('ok') {
              @if (list.items.length) {
                <p class="m-0">
                  {{
                    t()('articleVersionAffectedHelp').replace(
                      '{label}',
                      list.label
                    )
                  }}
                </p>
                <ul class="m-0 ps-4">
                  @for (line of list.items; track $index) {
                    <li>
                      <a
                        [routerLink]="[goodsReceiptRoute, line.purchaseOrderId]"
                        [queryParams]="scopeQuery()"
                        ><nabs-record-icon
                          class="me-1.5 align-[-0.15em]"
                          kind="purchase-order"
                        />{{
                          line.number ?? t()('articleVersionPurchaseDraft')
                        }}</a
                      >
                      · <bdi>{{ line.supplier }}</bdi> ·
                      <span class="font-mono">{{
                        line.label ?? t()('articleVersionBeforeVersions')
                      }}</span>
                      ·
                      {{
                        t()('articleVersionAffectedReceived')
                          .replace(
                            '{received}',
                            format().quantity(line.received)
                          )
                          .replace(
                            '{quantity}',
                            format().quantity(line.quantity, line.unit)
                          )
                      }}
                    </li>
                  }
                </ul>
                @if (list.truncated) {
                  <p class="m-0 muted">
                    {{ t()('articleVersionAffectedTruncated') }}
                  </p>
                }
              } @else {
                <p class="m-0">{{ t()('articleVersionAffectedNone') }}</p>
              }
            }
          }
        </section>
      }

      @if (canWrite() && state() === 'ready' && !draft()) {
        @if (composing()) {
          <form
            class="grid min-w-0 max-w-2xl grid-cols-1 gap-2"
            (submit)="$event.preventDefault(); saveDraft()"
          >
            <h3 class="m-0">{{ t()('articleVersionNew') }}</h3>
            <label hlmLabel for="article-version-reason">
              {{ t()('articleVersionReasonLabel') }}
            </label>
            <textarea
              hlmTextarea
              id="article-version-reason"
              class="min-h-20 font-normal"
              [formControl]="reason"
              maxlength="500"
              aria-describedby="article-version-reason-hint"
            ></textarea>
            <p id="article-version-reason-hint" class="m-0 muted">
              {{ t()('articleVersionReasonHint') }}
            </p>
            <label hlmLabel for="article-version-drawing">
              {{ t()('articleVersionDrawingLabel') }}
            </label>
            <hlm-native-select
              selectId="article-version-drawing"
              class="min-w-0 max-w-full"
              selectClass="max-[761px]:min-h-[44px]"
              [formControl]="drawing"
            >
              <option hlmNativeSelectOption value="">
                {{ t()('articleVersionNoDrawingOption') }}
              </option>
              @for (item of drawings(); track item.id) {
                <option hlmNativeSelectOption [value]="item.id">
                  {{ item.title }}
                </option>
              }
            </hlm-native-select>
            @if (!drawings().length) {
              <p class="m-0 muted">{{ t()('articleVersionNoDrawings') }}</p>
            }
            <div class="flex flex-wrap gap-2">
              <button hlmBtn type="submit" [disabled]="busy()">
                <nabs-action-icon action="save" />
                {{ t()('articleVersionSaveDraft') }}
              </button>
              <button
                hlmBtn
                variant="outline"
                type="button"
                [disabled]="busy()"
                (click)="composing.set(false)"
              >
                <nabs-action-icon action="cancel" />
                {{ t()('articleVersionCancel') }}
              </button>
            </div>
          </form>
        } @else {
          <div>
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="startDraft()"
            >
              <nabs-action-icon action="create" />
              {{ t()('articleVersionNew') }}
            </button>
          </div>
        }
      }
    </section>

    <hlm-dialog #releaseDialog (closed)="releasing.set(null)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="sm:max-w-xl"
        [closeLabel]="t()('shellClose')"
      >
        @if (releasing(); as version) {
          <form
            class="grid gap-3"
            (submit)="$event.preventDefault(); release(version)"
          >
            <h2 hlmDialogTitle>
              {{ t()('articleVersionReleaseTitle').replace('{sku}', sku()) }}
            </h2>
            @if (version.reason; as why) {
              <p class="m-0 muted">{{ why }}</p>
            }
            <fieldset class="grid gap-2">
              <legend class="font-medium">
                {{ t()('articleVersionQuestion') }}
              </legend>
              <hlm-radio-group class="grid gap-2" [formControl]="answer">
                <label hlmLabel class="flex items-start gap-2 leading-normal">
                  <hlm-radio value="yes" class="mt-0.5">
                    <hlm-radio-indicator indicator />
                  </hlm-radio>
                  <span>
                    {{ t()('articleVersionYes') }}
                    <span class="block muted">{{
                      t()('articleVersionYesResult').replace(
                        '{label}',
                        next().yes
                      )
                    }}</span>
                  </span>
                </label>
                <label hlmLabel class="flex items-start gap-2 leading-normal">
                  <hlm-radio value="no" class="mt-0.5">
                    <hlm-radio-indicator indicator />
                  </hlm-radio>
                  <span>
                    {{ t()('articleVersionNo') }}
                    <span class="block muted">{{
                      t()('articleVersionNoResult').replace(
                        '{label}',
                        next().no
                      )
                    }}</span>
                  </span>
                </label>
              </hlm-radio-group>
            </fieldset>
            <div class="flex flex-wrap gap-2">
              <button hlmBtn type="submit" [disabled]="busy() || !answer.value">
                <nabs-action-icon action="publish" />
                {{ t()('articleVersionReleaseConfirm') }}
              </button>
              <button
                hlmBtn
                variant="outline"
                type="button"
                (click)="ctx.close()"
              >
                <nabs-action-icon action="cancel" />
                {{ t()('articleVersionCancel') }}
              </button>
            </div>
          </form>
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
  styles: `
    .card,
    .affected {
      display: grid;
      gap: var(--space-3);
    }
    h2,
    h3 {
      margin: 0;
    }
    .muted {
      color: var(--muted);
    }
    fieldset {
      border: 0;
      margin: 0;
      padding: 0;
    }
    fieldset input {
      inline-size: auto;
      flex: none;
      margin-block-start: 0.2rem;
    }
  `,
})
export class ArticleVersions {
  readonly articleId = input.required<string>();
  readonly active = input.required<boolean>();
  readonly sku = input.required<string>();
  /** A release made this the article's current version. */
  readonly released = output<{ id: string; label: string }>();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly goodsReceiptRoute = goodsReceiptRoute;
  protected readonly state = signal<
    'loading' | 'ready' | 'denied' | 'unavailable'
  >('loading');
  protected readonly versions = signal<ArticleVersion[]>([]);
  protected readonly currentId = signal<string | null>(null);
  protected readonly drawings = signal<Drawing[]>([]);
  protected readonly busy = signal(false);
  protected readonly composing = signal(false);
  protected readonly linking = signal<string | null>(null);
  // Keep the draft in this record while visiting another tab, but do not
  // register a hidden table in the other tab's column chooser.
  readonly hasOpenEdit = computed(() => this.composing() || !!this.linking());
  protected readonly releasing = signal<ArticleVersion | null>(null);
  protected readonly notice = signal<{
    key: Message;
    tone: 'neutral' | 'success' | 'error';
    label?: string;
  } | null>(null);
  protected readonly affected = signal<
    | { kind: 'loading' | 'unavailable' }
    | {
        kind: 'ok';
        label: string;
        items: OtherVersionLine[];
        truncated: boolean;
      }
    | null
  >(null);
  protected readonly reason = new FormControl('', { nonNullable: true });
  protected readonly drawing = new FormControl('', { nonNullable: true });
  protected readonly linkDrawing = new FormControl('', { nonNullable: true });
  protected readonly answer = new FormControl<'yes' | 'no' | null>(null);
  private readonly dialog = viewChild.required(HlmDialog);
  private readonly affectedSection =
    viewChild<ElementRef<HTMLElement>>('affectedSection');
  private readonly permissions = computed(
    () => this.api.grant()?.permissions ?? [],
  );
  protected readonly canWrite = computed(() =>
    this.permissions().includes(versionWrite),
  );
  protected readonly stateLabel = {
    draft: 'articleVersionStateDraft',
    released: 'articleVersionStateReleased',
    spare_parts_only: 'articleVersionStateSpare',
    discontinued: 'articleVersionStateDiscontinued',
  } as const;
  protected readonly draft = computed(() =>
    this.versions().find((version) => version.state === 'draft'),
  );
  protected readonly next = computed(() =>
    nextLabels(
      this.versions().find((version) => version.id === this.currentId())
        ?.label ?? null,
    ),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly message = computed(() => {
    const notice = this.notice();
    return notice
      ? this.t()(notice.key).replaceAll('{label}', notice.label ?? '')
      : '';
  });
  private lifetime = new AbortController();

  constructor() {
    effect((onCleanup) => {
      this.articleId();
      this.api.scopedContext();
      untracked(() => {
        this.lifetime = new AbortController();
        this.composing.set(false);
        this.linking.set(null);
        if (this.releasing()) {
          this.dialog().close();
          this.releasing.set(null);
          this.answer.reset();
        }
        this.reason.reset();
        this.drawing.reset();
        this.linkDrawing.reset();
        this.drawings.set([]);
        this.versions.set([]);
        this.currentId.set(null);
        this.busy.set(false);
        this.notice.set(null);
        this.affected.set(null);
        void this.load();
        void this.loadDrawings();
      });
      onCleanup(() => this.lifetime.abort());
    });
  }

  protected drawingTitle(file: VersionFile) {
    const title =
      this.drawings().find((drawing) => drawing.id === file.documentId)
        ?.title ?? this.t()('articleVersionDrawingColumn');
    return `${title}, ${this.t()('articleVersionDocumentVersion').replace(
      '{version}',
      String(file.documentVersion),
    )}`;
  }

  protected reload() {
    void this.load();
  }

  private async load() {
    const signal = this.lifetime.signal;
    this.state.set('loading');
    const result = await readVersions(
      this.articleId(),
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    if (result.kind === 'ok') {
      this.versions.set(result.value.items);
      this.currentId.set(result.value.currentId);
      this.state.set('ready');
    } else this.state.set(result.kind === 'denied' ? 'denied' : 'unavailable');
  }

  // The article's files of kind Drawing, each at its current version.
  private async loadDrawings() {
    const signal = this.lifetime.signal;
    if (!this.permissions().includes(documentReadGrant)) return;
    const result = await listDocuments(
      {
        subject: { kind: 'article', id: this.articleId() },
        category: 'drawing',
      },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted || !result.ok) return;
    this.drawings.set(
      result.value.items.map((item) => ({
        id: item.document_id,
        title: item.title,
        version: item.current.version,
      })),
    );
  }

  private files(documentId: string): VersionFile[] {
    const drawing = this.drawings().find((item) => item.id === documentId);
    return drawing
      ? [{ documentId: drawing.id, documentVersion: drawing.version }]
      : [];
  }

  private fail(kind: string) {
    this.notice.set({
      key:
        kind === 'denied'
          ? 'articleVersionWriteDenied'
          : kind === 'conflict'
            ? 'articleVersionConflict'
            : kind === 'invalid'
              ? 'articleVersionInvalid'
              : 'articleVersionWriteFailed',
      tone: 'error',
    });
    if (kind === 'conflict') void this.load();
  }

  protected startDraft() {
    this.reason.reset();
    this.drawing.setValue(this.drawings()[0]?.id ?? '');
    this.notice.set(null);
    this.composing.set(true);
  }

  protected async saveDraft() {
    const reason = this.reason.value.trim();
    if (!reason || reason.length > 500) {
      this.notice.set({ key: 'articleVersionInvalid', tone: 'error' });
      return;
    }
    const signal = this.lifetime.signal;
    this.busy.set(true);
    const result = await draftVersion(
      this.articleId(),
      { reason, files: this.files(this.drawing.value) },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'ok') {
      if (result.kind === 'conflict') {
        this.notice.set({ key: 'articleVersionDraftExists', tone: 'error' });
        void this.load();
      } else this.fail(result.kind);
      return;
    }
    this.composing.set(false);
    this.versions.update((list) => [result.value, ...list]);
    this.notice.set({ key: 'articleVersionDraftSaved', tone: 'success' });
  }

  protected startLink(version: ArticleVersion) {
    this.linkDrawing.setValue(this.drawings()[0]?.id ?? '');
    this.linking.set(version.id);
  }

  protected async saveLink(version: ArticleVersion) {
    if (this.busy() || this.linking() !== version.id) return;
    const files = this.files(this.linkDrawing.value);
    if (!files.length) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    const result = await setVersionFiles(
      this.articleId(),
      version,
      files,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') return this.fail(result.kind);
    this.linking.set(null);
    if (result.kind !== 'ok') return this.fail(result.kind);
    this.notice.set(null);
    this.versions.update((list) =>
      list.map((item) => (item.id === result.value.id ? result.value : item)),
    );
  }

  protected openRelease(version: ArticleVersion) {
    this.answer.reset();
    this.notice.set(null);
    this.releasing.set(version);
    this.dialog().open();
  }

  protected async release(version: ArticleVersion) {
    const answer = this.answer.value;
    if (!answer) return;
    const signal = this.lifetime.signal;
    this.busy.set(true);
    const result = await releaseVersion(
      this.articleId(),
      version,
      answer === 'yes',
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    this.dialog().close();
    if (result.kind !== 'ok') return this.fail(result.kind);
    const released = result.value;
    const label = released.label ?? '';
    this.notice.set({
      key: 'articleVersionReleasedAs',
      tone: 'success',
      label,
    });
    if (label) this.released.emit({ id: released.id, label });
    await this.load();
    if (signal.aborted) return;
    void this.loadAffected(released.id, label);
  }

  private async loadAffected(versionId: string, label: string) {
    if (!this.permissions().includes(purchaseLinesRead)) return;
    const signal = this.lifetime.signal;
    this.affected.set({ kind: 'loading' });
    const result = await readOtherVersionLines(
      this.sku(),
      versionId,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.affected.set(
      result.kind === 'ok'
        ? { kind: 'ok', label, ...result.value }
        : { kind: 'unavailable' },
    );
    queueMicrotask(() => this.affectedSection()?.nativeElement.focus());
  }
}
