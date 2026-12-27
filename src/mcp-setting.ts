import { HlmLabel } from '@spartan-ng/helm/label';
import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { ArticleApi } from './article-api';
import {
  mcpManageGrant,
  readMcpSwitch,
  writeMcpSwitch,
  type McpAccess,
} from './mcp-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback } from './ui';

// Administration → API & AI programs: whether people may read with their own AI
// program, and have it prepare changes. Off until an administrator switches
// it on; saved when clicked.
@Component({
  selector: 'nabs-mcp-setting',
  imports: [HlmLabel, Feedback, HlmCheckbox],
  template: `
    @if (access(); as current) {
      <section
        class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
        aria-labelledby="mcp-setting-title"
      >
        <h2 id="mcp-setting-title" class="mt-0 mb-3 text-base font-semibold">
          {{ t()('mcpSettingTitle') }}
        </h2>
        <label hlmLabel class="flex items-start gap-3 leading-normal">
          <hlm-checkbox
            class="mt-0.5"
            [checked]="current.enabled"
            [disabled]="busy()"
            (checkedChange)="save({ enabled: $event, proposals: false })"
          />
          <span class="grid gap-1">
            <span>{{ t()('mcpSettingLabel') }}</span>
            <small class="font-normal text-muted-foreground">{{
              t()('mcpSettingHint')
            }}</small>
          </span>
        </label>
        @if (current.enabled) {
          <label hlmLabel class="mt-4 flex items-start gap-3 leading-normal">
            <hlm-checkbox
              class="mt-0.5"
              [checked]="current.proposals"
              [disabled]="busy()"
              (checkedChange)="save({ enabled: true, proposals: $event })"
            />
            <span class="grid gap-1">
              <span>{{ t()('mcpProposalsLabel') }}</span>
              <small class="font-normal text-muted-foreground">{{
                t()('mcpProposalsHint')
              }}</small>
            </span>
          </label>
        }
        <nabs-feedback
          [tone]="saved() ? 'success' : 'error'"
          [message]="message() ? t()(message()!) : ''"
        />
      </section>
    }
  `,
})
export class McpSettingCard {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly access = signal<McpAccess | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  protected readonly saved = computed(() => {
    const message = this.message();
    return (
      message !== null &&
      message !== 'mcpSettingDenied' &&
      message !== 'mcpSettingFailed'
    );
  });
  private controller?: AbortController;

  constructor() {
    effect((onCleanup) => {
      this.api.scopedContext();
      const granted = !!this.api.grant()?.permissions.includes(mcpManageGrant);
      const controller = new AbortController();
      this.controller = controller;
      onCleanup(() => controller.abort());
      untracked(() => {
        this.access.set(null);
        this.message.set(null);
        if (!granted || !this.api.credentialStillCurrent()) return;
        void readMcpSwitch(this.api.requestHeaders(), controller.signal).then(
          (read) => {
            if (!controller.signal.aborted && read.kind === 'ok')
              this.access.set(read.value);
          },
        );
      });
    });
  }

  protected async save(access: McpAccess) {
    const signal = this.controller?.signal;
    if (!signal) return;
    this.busy.set(true);
    this.message.set(null);
    const before = this.access();
    this.access.set(access);
    const written = await writeMcpSwitch(
      access,
      this.api.requestHeaders(),
      signal,
    );
    this.busy.set(false);
    if (signal.aborted) return;
    if (written.kind === 'ok') {
      this.access.set(written.value);
      this.message.set(
        !written.value.enabled
          ? 'mcpSettingOff'
          : written.value.proposals
            ? 'mcpProposalsOn'
            : 'mcpSettingOn',
      );
    } else {
      this.access.set(before);
      this.message.set(
        written.kind === 'denied' ? 'mcpSettingDenied' : 'mcpSettingFailed',
      );
    }
  }
}
