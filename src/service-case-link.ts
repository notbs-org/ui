import { Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ArticleApi } from './article-api';
import { deliveredUnitsRoute } from './delivered-unit-api';
import type { Message } from './messages';
import type { OwnerCall } from './owner-client';
import { Preferences } from './preferences';
import {
  listServiceCases,
  readServiceCase,
  serviceCaseNumber,
} from './service-case-api';
import { Feedback } from './ui';

/** A link to a service case, by ID or number, opens the file of its product. */
@Component({
  selector: 'nabs-service-case-link',
  imports: [Feedback],
  template: `<nabs-feedback [message]="t()(message())" />`,
})
export class ServiceCaseLink {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly t = inject(Preferences).t;
  protected readonly message = signal<Message>('busy');
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });

  constructor() {
    effect((cleanup) => {
      const id = this.params().get('id') ?? '';
      if (!this.api.freshCredential()) return this.message.set('unitSignIn');
      this.api.scopedContext();
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void this.open(id, controller.signal);
    });
  }

  /** By ID, or by the number people and the assistant name it with. */
  private async find(id: string, call: OwnerCall) {
    const number = serviceCaseNumber(id);
    if (!number) return readServiceCase(id, call);
    const found = await listServiceCases({ number }, call);
    if (found.kind !== 'ok') return found;
    const [item] = found.value.cases;
    return item
      ? { kind: 'ok' as const, value: item }
      : { kind: 'missing' as const };
  }

  private async open(id: string, signal: AbortSignal) {
    const found = await this.find(id, {
      headers: this.api.requestHeaders(),
      signal,
    });
    if (signal.aborted) return;
    if (found.kind !== 'ok')
      return this.message.set(
        found.kind === 'missing'
          ? 'serviceCaseMissing'
          : found.kind === 'denied'
            ? 'unitDenied'
            : 'unitFailed',
      );
    await this.router.navigate([deliveredUnitsRoute, found.value.serial], {
      queryParams: { unit: found.value.unitId },
      queryParamsHandling: 'merge',
      fragment: `case-${found.value.id}`,
      replaceUrl: true,
    });
  }
}
