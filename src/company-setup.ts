import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideCircle, LucideCircleCheck } from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmItemImports } from '@spartan-ng/helm/item';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { readAccessUsers, usersManageGrant } from './access-api';
import { ActionIcon } from './action-icon';
import { usersRoute } from './administration-routes';
import { ArticleApi } from './article-api';
import { readArticleCatalog } from './article-catalog-api';
import {
  CompanyFunctionsSetting,
  functionsManageGrant,
  readFunctions,
} from './company-functions';
import {
  companyProfileRoute,
  companyProfileWrite,
  readCompanyProfile,
} from './company-profile-api';
import { mailGrants, mailRoute } from './mail-api';
import { readMailboxes } from './mail-work-api';
import { importGrants, importRoute } from './master-data-import-api';
import type { Message } from './messages';
import { listPartners } from './partner-api';
import { Preferences } from './preferences';
import {
  listQuotations,
  quotationGrants,
  salesQuotationsRoute,
} from './sales-quotation-api';
import { Feedback } from './ui';
import {
  decodeWarehousePage,
  warehouseGrants,
  warehouseRequest,
  warehouseRoute,
  warehousesPath,
} from './warehouse-api';
import { PageHeading } from './ui';

type Headers = Record<string, string>;
/** Done or not, or done with a hint; `null` when the owner did not answer. */
type Check = (
  headers: Headers,
  signal: AbortSignal,
) => Promise<boolean | Message | null>;

interface SetupStep {
  readonly id: string;
  readonly title: Message;
  readonly text: Message;
  readonly route: string;
  readonly permissions: readonly string[];
  readonly check: Check;
}

const steps: readonly SetupStep[] = [
  {
    id: 'company',
    title: 'setupCompany',
    text: 'setupCompanyText',
    route: companyProfileRoute,
    permissions: [companyProfileWrite],
    check: async (headers, signal) => {
      const read = await readCompanyProfile(headers, signal);
      if (read.kind === 'ok')
        return read.value.vat_id || read.value.tax_number ? true : 'setupTaxId';
      return read.kind === 'missing' ? false : null;
    },
  },
  {
    id: 'users',
    title: 'setupUsers',
    text: 'setupUsersText',
    route: usersRoute,
    permissions: [usersManageGrant],
    check: async (headers, signal) => {
      const [read, functions] = await Promise.all([
        readAccessUsers({ headers, signal }),
        readFunctions(headers, signal),
      ]);
      if (read.kind === 'ok' && read.value.users.length > 1) return true;
      if (functions.kind === 'ok' && functions.value.worksAlone)
        return 'setupAloneSet';
      return read.kind === 'ok' ? false : null;
    },
  },
  {
    id: 'data',
    title: 'setupData',
    text: 'setupDataText',
    route: importRoute,
    permissions: Object.values(importGrants),
    check: async (headers, signal) => {
      const [articles, customers] = await Promise.all([
        readArticleCatalog({ query: '' }, null, 'sku', headers, signal, 1),
        listPartners(
          headers,
          signal,
          { role: 'customer', text: '', sort: 'code' },
          null,
          1,
        ),
      ]);
      return 'error' in articles || customers.kind !== 'ready'
        ? null
        : articles.page.items.length > 0 && customers.items.length > 0;
    },
  },
  {
    id: 'warehouse',
    title: 'setupWarehouse',
    text: 'setupWarehouseText',
    route: warehouseRoute,
    permissions: [warehouseGrants.layout, warehouseGrants.edit],
    check: async (headers, signal) => {
      const read = await warehouseRequest(
        `${warehousesPath}?limit=1`,
        headers,
        signal,
        decodeWarehousePage,
      );
      return read.kind === 'ok' ? read.value.rows.length > 0 : null;
    },
  },
  {
    id: 'mail',
    title: 'setupMail',
    text: 'setupMailText',
    route: mailRoute,
    permissions: [mailGrants.configure],
    check: async (headers, signal) => {
      const read = await readMailboxes(headers, signal);
      // Quotations leave from the sales mailbox, else from the general one.
      return read.kind === 'ok'
        ? read.value.items.some(
            ({ enabled, purposes }) =>
              enabled &&
              (purposes.includes('sales') || purposes.includes('general')),
          )
        : null;
    },
  },
  {
    id: 'quotation',
    title: 'setupQuotation',
    text: 'setupQuotationText',
    route: `${salesQuotationsRoute}/new`,
    permissions: [quotationGrants.read, quotationGrants.draft],
    check: async (headers, signal) => {
      const read = await listQuotations(headers, signal);
      return read.kind === 'ready' ? read.items.length > 0 : null;
    },
  },
];

/**
 * A new company's way in: what to set up, read live from the services, so a
 * step is done when it is really done. On the start page it begins while there
 * is no quotation yet and stays in this browser until everything is done or it
 * is hidden; its own page in Administration always shows it.
 */
@Component({
  selector: 'nabs-company-setup',
  imports: [
    ActionIcon,
    Feedback,
    HlmButton,
    HlmCardImports,
    HlmItemImports,
    HlmProgressImports,
    LucideCircle,
    LucideCircleCheck,
    RouterLink,
  ],
  host: { class: 'empty:hidden' },
  template: `
    @if (shown(); as rows) {
      <section hlmCard aria-labelledby="company-setup">
        <div hlmCardHeader>
          <div class="flex flex-wrap items-center justify-between gap-x-3">
            <h2 hlmCardTitle id="company-setup">{{ t()('setupTitle') }}</h2>
            <span class="text-sm text-muted-foreground">{{ summary() }}</span>
          </div>
          <hlm-progress
            [value]="(done() / rows.length) * 100"
            [attr.aria-label]="t()('setupTitle')"
            ><hlm-progress-indicator
          /></hlm-progress>
        </div>
        <div hlmCardContent>
          <ul class="m-0 grid list-none p-0">
            @for (row of rows; track row.step.id) {
              @let next = row === upcoming();
              <li
                hlmItem
                size="sm"
                [variant]="next ? 'outline' : 'default'"
                class="flex-nowrap max-sm:flex-wrap"
                [class.border-primary]="next"
              >
                <div hlmItemMedia>
                  @if (row.done) {
                    <svg
                      lucideCircleCheck
                      class="text-primary"
                      aria-hidden="true"
                    ></svg>
                  } @else {
                    <svg
                      lucideCircle
                      class="text-muted-foreground"
                      aria-hidden="true"
                    ></svg>
                  }
                </div>
                <div hlmItemContent>
                  <span hlmItemTitle
                    >{{ t()(row.step.title)
                    }}<span class="sr-only">
                      · {{ t()(row.done ? 'taskComplete' : 'taskOpen') }}</span
                    ></span
                  >
                  @if (row.done === null) {
                    <span class="text-sm text-muted-foreground">{{
                      t()('setupUnchecked')
                    }}</span>
                  } @else if (row.done && row.done !== true) {
                    <span class="text-sm text-muted-foreground">{{
                      t()(row.done)
                    }}</span>
                  } @else if (!row.done) {
                    <span class="text-sm text-muted-foreground">{{
                      t()(row.step.text)
                    }}</span>
                  }
                </div>
                <div hlmItemActions>
                  @let words = row.done ? 'setupChange' : 'setupOpen';
                  @if (
                    row.step.id === 'users' && row.done === false && mayDecide()
                  ) {
                    <button
                      hlmBtn
                      size="sm"
                      type="button"
                      variant="ghost"
                      (click)="workAlone(true)"
                    >
                      <nabs-action-icon action="confirm" />{{
                        t()('setupAlone')
                      }}
                    </button>
                  }
                  @if (row.done === 'setupAloneSet' && mayDecide()) {
                    <button
                      hlmBtn
                      size="sm"
                      type="button"
                      variant="ghost"
                      (click)="workAlone(false)"
                    >
                      <nabs-action-icon action="undo" />{{
                        t()('setupAloneUndo')
                      }}
                    </button>
                  }
                  <a
                    hlmBtn
                    size="sm"
                    [variant]="
                      row.done ? 'ghost' : next ? 'default' : 'outline'
                    "
                    [routerLink]="row.step.route"
                    [attr.aria-label]="name(row.step.title, words)"
                  >
                    <nabs-action-icon [action]="row.done ? 'edit' : 'next'" />{{
                      t()(words)
                    }}
                  </a>
                </div>
              </li>
            }
          </ul>
          <nabs-feedback
            tone="error"
            [message]="failed() ? t()(failed()!) : ''"
          />
        </div>
        @if (!page()) {
          <div hlmCardFooter class="flex-wrap justify-between gap-2">
            <p class="m-0 max-w-[52ch] text-sm text-muted-foreground">
              {{ t()('setupHint') }}
            </p>
            <button
              hlmBtn
              variant="ghost"
              size="sm"
              type="button"
              (click)="hide()"
            >
              <nabs-action-icon action="cancel" />{{ t()('setupHide') }}
            </button>
          </div>
        }
      </section>
    }
  `,
})
export class CompanySetup {
  /** The page in Administration: every step, also when all is done. */
  readonly page = input(false);
  protected readonly t = inject(Preferences).t;
  private readonly api = inject(ArticleApi);
  private readonly functions = inject(CompanyFunctionsSetting);
  /** Why working alone was not saved. */
  protected readonly failed = signal<Message | null>(null);
  private readonly lifetime = new AbortController();
  private readonly hidden = signal(false);

  private readonly key = computed(() => {
    const grant = this.api.grant();
    return `nabs.setup.${grant?.tenant_id}.${grant?.organization_id}`;
  });
  protected readonly mayDecide = computed(
    () => !!this.api.grant()?.permissions.includes(functionsManageGrant),
  );
  // Who sets up the company also writes its letterhead.
  private readonly allowed = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    return this.api.freshCredential() &&
      permissions.includes(companyProfileWrite)
      ? steps.filter(
          (step) =>
            step.permissions.every((needed) => permissions.includes(needed)) &&
            (step.id !== 'warehouse' || this.functions.warehouse()),
        )
      : [];
  });
  private readonly state = resource({
    params: () => {
      const wanted = this.allowed();
      const page = this.page();
      return page || (wanted.length > 1 && this.stored() !== 'hidden')
        ? { wanted, page, key: this.key() }
        : undefined;
    },
    loader: async ({ params: { wanted, page, key }, abortSignal }) => {
      const headers = this.api.requestHeaders();
      const check = async (step: SetupStep) => ({
        step,
        done: await step.check(headers, abortSignal),
      });
      // A company at work is asked nothing more than this one question.
      const first = wanted.find((step) => step.id === 'quotation');
      const started = first && (await check(first));
      if (!page && this.stored() !== 'open' && started?.done !== false)
        return null;
      const rows = await Promise.all(
        wanted.map((step) =>
          step === first && started ? started : check(step),
        ),
      );
      if (page) return rows;
      const open = rows.some((row) => !row.done);
      this.store(open ? 'open' : 'hidden', key);
      return open ? rows : null;
    },
  });
  protected readonly shown = computed(() =>
    !this.hidden() && this.state.hasValue() ? this.state.value() : null,
  );
  protected readonly done = computed(
    () => this.shown()?.filter((row) => row.done).length ?? 0,
  );
  protected readonly upcoming = computed(() =>
    this.shown()?.find((row) => row.done === false),
  );
  protected readonly summary = computed(() =>
    this.t()('setupDone')
      .replace('{done}', String(this.done()))
      .replace('{count}', String(this.shown()?.length ?? 0)),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected name(title: Message, action: Message) {
    return `${this.t()(action)} · ${this.t()(title)}`;
  }

  /** Whether there is nobody to invite: remembered for the company. */
  protected async workAlone(worksAlone: boolean) {
    // Read just now, so that nothing else is switched along with it.
    const read = await readFunctions(
      this.api.requestHeaders(),
      this.lifetime.signal,
    );
    const done =
      read.kind === 'ok'
        ? await this.functions.change({ ...read.value, worksAlone })
        : 'functionsFailed';
    this.failed.set(done === 'functionsSaved' ? null : done);
    this.state.reload();
  }

  protected hide() {
    this.store('hidden', this.key());
    this.hidden.set(true);
  }

  private stored(key = this.key()) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private store(value: 'open' | 'hidden', key: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Without storage the list shows until the first quotation. */
    }
  }
}

/** The setup list on its own page, so it is found again after it was hidden. */
@Component({
  selector: 'nabs-company-setup-page',
  imports: [CompanySetup, PageHeading],
  template: `
    <nabs-page-heading
      [title]="t()('setupTitle')"
      [description]="t()('setupIntro')"
    />
    <nabs-company-setup [page]="true" />
  `,
})
export class CompanySetupPage {
  protected readonly t = inject(Preferences).t;
}
