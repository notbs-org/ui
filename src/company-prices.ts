import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { ArticleApi } from './article-api';
import { companyProfileRead, readCompanyProfile } from './company-profile-api';

/** Whether the company's sales prices include VAT (Master Data company
 * profile), for the labels where a price is entered. Saved documents say it
 * themselves. */
@Injectable({ providedIn: 'root' })
export class CompanyPrices {
  private readonly api = inject(ArticleApi);
  private readonly reloads = signal(0);
  private readonly read = signal(false);
  readonly includeVat = this.read.asReadonly();
  private readonly small = signal(false);
  /** The company bills without VAT (section 19 UStG). */
  readonly smallBusiness = this.small.asReadonly();
  private readonly canRead = computed(
    () => this.api.grant()?.permissions.includes(companyProfileRead) ?? false,
  );

  constructor() {
    effect((onCleanup) => {
      this.api.scopedContext();
      this.reloads();
      const canRead = this.canRead();
      this.read.set(false);
      this.small.set(false);
      if (!canRead || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readCompanyProfile(
        this.api.requestHeaders(),
        controller.signal,
      ).then((found) => {
        if (controller.signal.aborted || found.kind !== 'ok') return;
        this.read.set(found.value.prices_include_vat ?? false);
        this.small.set(found.value.small_business ?? false);
      });
    });
  }

  reload() {
    this.reloads.update((count) => count + 1);
  }
}
