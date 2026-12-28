import {
  Component,
  computed,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ArticleApi } from './article-api';
import { AssemblySetting } from './assembly-setting';
import type { Message } from './messages';
import { ownerRead, ownerWrite } from './owner-client';
import { Preferences } from './preferences';
import { Feedback } from './ui';

export const functionsManageGrant = 'registry.functions.manage';
const functionsPath = '/v1/registry/functions';

export interface CompanyFunctions {
  readonly revision: number;
  /** On unless the company switched it off. */
  readonly warehouse: boolean;
  readonly workingTime: boolean;
  readonly bankStatement: boolean;
  readonly workload: boolean;
  /** Nobody is to be invited; the first setup does not ask for it. */
  readonly worksAlone: boolean;
}
const none: CompanyFunctions = {
  revision: 0,
  warehouse: true,
  workingTime: false,
  bankStatement: false,
  workload: false,
  worksAlone: false,
};

export function readFunctions(
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  return ownerRead(functionsPath, { headers, signal }, decodeFunctions);
}

function decodeFunctions(value: unknown): CompanyFunctions | null {
  if (value === null || typeof value !== 'object') return null;
  const body = value as Record<string, unknown>;
  return typeof body['revision'] === 'number'
    ? {
        revision: body['revision'],
        warehouse: body['warehouse'] !== false,
        workingTime: body['working_time'] === true,
        bankStatement: body['bank_statement'] === true,
        workload: body['workload'] === true,
        worksAlone: body['works_alone'] === true,
      }
    : null;
}

/** What the company has switched on, read once per company. Without an answer
 * nothing is on. */
@Injectable({ providedIn: 'root' })
export class CompanyFunctionsSetting {
  private readonly api = inject(ArticleApi);
  /** Null until the answer is there. */
  readonly settings = signal<CompanyFunctions | null>(null);
  /** Also while the answer is not there: hardly anybody is without it. */
  readonly warehouse = computed(() => this.settings()?.warehouse ?? true);
  readonly workingTime = computed(() => !!this.settings()?.workingTime);
  readonly bankStatement = computed(() => !!this.settings()?.bankStatement);
  readonly workload = computed(() => !!this.settings()?.workload);
  private controller?: AbortController;
  private readonly attempt = signal(0);

  constructor() {
    effect(() => {
      this.api.scopedContext();
      this.attempt();
      const signedIn = !!this.api.grant() && this.api.freshCredential();
      untracked(() => {
        this.controller?.abort();
        this.settings.set(null);
        if (!signedIn) return;
        const { signal } = (this.controller = new AbortController());
        void readFunctions(this.api.requestHeaders(), signal).then((read) => {
          if (!signal.aborted)
            this.settings.set(read.kind === 'ok' ? read.value : none);
        });
      });
    });
  }

  /** Saves the choice; what the person is told. */
  async change(next: CompanyFunctions): Promise<Message> {
    const signal = this.controller?.signal;
    if (!signal) return 'functionsFailed';
    const written = await ownerWrite(
      functionsPath,
      {
        expected_revision: next.revision,
        warehouse: next.warehouse,
        working_time: next.workingTime,
        bank_statement: next.bankStatement,
        workload: next.workload,
        works_alone: next.worksAlone,
      },
      { headers: this.api.requestHeaders(), signal, method: 'PUT' },
      decodeFunctions,
    );
    if (written.kind === 'ok') {
      this.settings.set(written.value);
      return 'functionsSaved';
    }
    // Somebody else switched something meanwhile: show that first.
    if (written.kind === 'conflict') this.attempt.update((value) => value + 1);
    return written.kind === 'denied' ? 'functionsDenied' : 'functionsFailed';
  }
}

type Choice = {
  key:
    | 'warehouse'
    | 'manufacturing'
    | 'workload'
    | 'workingTime'
    | 'bankStatement';
  label: Message;
  hint: Message;
  /** What else to know in the current state. */
  note?: Message | null;
  on: boolean;
  fixed?: boolean;
};

// Administration → Companies: functions a company may do without. Saved when
// clicked; switching one off hides it and deletes nothing.
@Component({
  selector: 'nabs-company-functions',
  imports: [Feedback, HlmCheckbox, HlmLabel],
  template: `
    @if (choices().length) {
      <section
        class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
        aria-labelledby="company-functions-title"
      >
        <h2
          id="company-functions-title"
          class="mt-0 mb-3 text-base font-semibold"
        >
          {{ t()('functionsTitle') }}
        </h2>
        <div class="grid gap-4">
          @for (choice of choices(); track choice.key) {
            <label hlmLabel class="flex items-start gap-3 leading-normal">
              <hlm-checkbox
                class="mt-0.5"
                [checked]="clicked()[choice.key] ?? choice.on"
                [disabled]="busy() || !!choice.fixed"
                (checkedChange)="save(choice.key, $event)"
              />
              <span class="grid gap-1">
                <span>{{ t()(choice.label) }}</span>
                <small class="font-normal text-muted-foreground"
                  >{{ t()(choice.hint) }}
                  @if (choice.note; as note) {
                    {{ t()(note) }}
                  }
                </small>
              </span>
            </label>
          }
        </div>
        <nabs-feedback
          [tone]="message() === 'functionsSaved' ? 'success' : 'error'"
          [message]="message() ? t()(message()!) : ''"
        />
      </section>
    }
  `,
})
export class CompanyFunctionsCard {
  private readonly api = inject(ArticleApi);
  private readonly setting = inject(CompanyFunctionsSetting);
  private readonly assembly = inject(AssemblySetting);
  protected readonly t = inject(Preferences).t;
  private readonly allowed = computed(
    () => !!this.api.grant()?.permissions.includes(functionsManageGrant),
  );
  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  /** What the person clicked, until the answer is there. */
  protected readonly clicked = signal<Partial<Record<Choice['key'], boolean>>>(
    {},
  );

  protected readonly choices = computed((): Choice[] => {
    const functions = this.allowed() ? this.setting.settings() : null;
    const made = this.assembly.canRead() ? this.assembly.settings() : null;
    return [
      ...(functions
        ? [
            {
              key: 'warehouse',
              label: 'functionWarehouse',
              hint: 'functionWarehouseHint',
              on: functions.warehouse,
            } as const,
          ]
        : []),
      ...(made
        ? [
            {
              key: 'manufacturing',
              label: 'functionManufacturing',
              hint: 'functionManufacturingHint',
              // It stays in the menu while a released BOM is left.
              note:
                made.assembly && !made.releasedBoms
                  ? 'assemblySettingNoBom'
                  : made.revision && !made.assembly && made.releasedBoms
                    ? 'assemblySettingBomsLeft'
                    : null,
              // Until somebody decides, Manufacturing is in the menu.
              on: made.assembly || !made.revision,
              fixed: !this.assembly.canWrite(),
            } as const,
          ]
        : []),
      ...(functions
        ? ([
            {
              key: 'workload',
              label: 'functionWorkload',
              hint: 'functionWorkloadHint',
              on: functions.workload,
            },
            {
              key: 'workingTime',
              label: 'functionWorkingTime',
              hint: 'functionWorkingTimeHint',
              on: functions.workingTime,
            },
            {
              key: 'bankStatement',
              label: 'functionBankStatement',
              hint: 'functionBankStatementHint',
              on: functions.bankStatement,
            },
          ] as const)
        : []),
    ];
  });

  protected async save(key: Choice['key'], on: boolean) {
    const current = this.setting.settings();
    if (key !== 'manufacturing' && !current) return;
    this.clicked.set({ [key]: on });
    this.busy.set(true);
    this.message.set(null);
    this.message.set(
      key === 'manufacturing' || !current
        ? await this.assembly.switch(on)
        : await this.setting.change({ ...current, [key]: on }),
    );
    this.clicked.set({});
    this.busy.set(false);
  }
}
