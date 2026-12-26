import {
  computed,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { ArticleApi } from './article-api';
import {
  assemblyGrants,
  readAssemblySettings,
  writeAssemblySettings,
  type AssemblySettings,
} from './assembly-order-api';
import type { Message } from './messages';

/** The company's assembly setting (manufacturing 1.9), read once per company.
 * Assembly shows only while it is on and a BOM is released; a trading
 * company sees nothing of it. */
@Injectable({ providedIn: 'root' })
export class AssemblySetting {
  private readonly api = inject(ArticleApi);
  readonly settings = signal<AssemblySettings | null>(null);
  /** Own assembly is on and something can be assembled. */
  readonly active = computed(() => {
    const settings = this.settings();
    return !!settings?.assembly && settings.releasedBoms;
  });
  /** Somebody switched own assembly off and no bill of materials is released:
   * nothing of manufacturing concerns the company. One that never chose
   * (revision 0) keeps the module, or it could not release its first BOM. */
  readonly tradesOnly = computed(() => {
    const settings = this.settings();
    return (
      !!settings &&
      settings.revision > 0 &&
      !settings.assembly &&
      !settings.releasedBoms
    );
  });
  private readonly permissions = computed(
    () => this.api.grant()?.permissions ?? [],
  );
  readonly canRead = computed(() =>
    [assemblyGrants.read, assemblyGrants.settings].some((grant) =>
      this.permissions().includes(grant),
    ),
  );
  readonly canWrite = computed(() =>
    this.permissions().includes(assemblyGrants.settings),
  );
  private controller?: AbortController;

  constructor() {
    effect(() => {
      this.api.scopedContext();
      const canRead = this.canRead();
      untracked(() => {
        this.controller?.abort();
        this.settings.set(null);
        if (!canRead || !this.api.credentialStillCurrent()) return;
        const controller = new AbortController();
        this.controller = controller;
        void readAssemblySettings(
          this.api.requestHeaders(),
          controller.signal,
        ).then((read) => {
          if (!controller.signal.aborted && read.kind === 'ok')
            this.settings.set(read.value);
        });
      });
    });
  }

  /** Switches assembly on or off; the result the person sees. */
  async switch(on: boolean): Promise<Message> {
    const current = this.settings();
    const controller = new AbortController();
    const written = await writeAssemblySettings(
      { expectedRevision: current?.revision ?? 0, assembly: on },
      this.api.requestHeaders(),
      controller.signal,
    );
    if (written.kind === 'ok') {
      this.settings.set(written.value);
      return 'functionsSaved';
    }
    if (written.kind === 'conflict') {
      const read = await readAssemblySettings(
        this.api.requestHeaders(),
        controller.signal,
      );
      if (read.kind === 'ok') this.settings.set(read.value);
      return 'assemblySettingChanged';
    }
    return written.kind === 'denied' ? 'functionsDenied' : 'functionsFailed';
  }
}
