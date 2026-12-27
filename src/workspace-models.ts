import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { ActionIcon } from './action-icon';
import { ApplicationHealth } from './application-health';
import { ModelCapabilityStatus } from './model-capability-status';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ArticleApi } from './article-api';
import { HlmButton } from '@spartan-ng/helm/button';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { Feedback, PageHeading, StatusLabel, type Crumb } from './ui';
import { WorkspaceModelPolicy } from './workspace-model-policy';
import {
  documentSearchGrant,
  readDocumentSearchStatus,
  readModelStatus,
  testModelConnection,
  workspaceModelsGrant,
  type DocumentSearchResult,
  type ModelProfile,
  type ModelRole,
  type ModelStatusResult,
  type ModelTestResult,
} from './workspace-models-api';
import type { Tone } from './values';
import { formatDecimal, formatInstant } from './values';

const profileReasons = {
  disabled: 'modelReasonDisabled',
  unrouted: 'modelReasonUnrouted',
  policy: 'modelReasonPolicy',
  missing_profile: 'modelReasonMissingProfile',
  unsupported_capability: 'modelReasonUnsupportedCapability',
  invalid_provider: 'modelReasonInvalidProvider',
  invalid_secret: 'modelReasonInvalidSecret',
  invalid_trust_anchor: 'modelReasonInvalidTrustAnchor',
  invalid_limits: 'aiModelsInvalidLimits',
  invalid_budget: 'aiModelsInvalidBudget',
  missing_ledger: 'aiModelsLedgerUnavailable',
  ledger_locked: 'aiModelsLedgerUnavailable',
  ledger_unsettled: 'aiModelsLedgerUnsettled',
  public_demo_paid_disabled: 'aiModelsDemoPaidDisabled',
  unknown_cost: 'aiModelsUnknownCost',
  invalid_price: 'aiModelsInvalidPrice',
} as const satisfies Record<NonNullable<ModelProfile['reason']>, Message>;

const budgetReasons = {
  invalid_budget: 'aiModelsInvalidBudget',
  not_persistent: 'aiModelsLedgerNotPersistent',
  ledger_missing: 'aiModelsLedgerUnavailable',
  ledger_locked: 'aiModelsLedgerUnavailable',
  ledger_unavailable: 'aiModelsLedgerUnavailable',
  ledger_unsettled: 'aiModelsLedgerUnsettled',
  ledger_uncertain: 'aiModelsLedgerUnsettled',
  month_rollover_pending: 'aiModelsMonthPending',
} as const satisfies Record<string, Message>;

const testNotices = {
  denied: 'aiModelsProbeDenied',
  unavailable: 'aiModelsProbeUnavailable',
  ineligible: 'aiModelsProbeIneligible',
  busy: 'aiModelsProbeBusy',
  loading: 'aiModelsProbeLoading',
  responded: 'aiModelsProbeResponded',
  timed_out: 'aiModelsProbeTimeout',
  rejected: 'aiModelsProbeRejected',
} as const satisfies Record<string, Message>;

type Status = ModelStatusResult | { kind: 'loading' };
type SearchStatus = DocumentSearchResult | { kind: 'loading' };
type RowState = 'unusable' | 'failing' | 'ready' | 'off';
type SearchState =
  | 'meaning'
  | 'preparing'
  | 'not_configured'
  | 'invalid_configuration'
  | 'unreachable';

const rowOrder: readonly RowState[] = ['unusable', 'failing', 'ready', 'off'];

/** A route that answered before but whose latest call failed still works on paper. */
function rowState(profile: ModelProfile): RowState {
  if (!profile.configured) return 'off';
  if (!profile.usable) return 'unusable';
  const error = profile.lastError;
  if (
    error &&
    (!profile.lastSuccessAt ||
      Date.parse(error.at) > Date.parse(profile.lastSuccessAt))
  )
    return 'failing';
  return 'ready';
}
type Probe = { role: ModelRole; result: ModelTestResult | { kind: 'loading' } };

@Component({
  imports: [
    LucideChevronRight,
    HlmCollapsibleImports,
    ActionIcon,
    HlmButton,
    Feedback,
    ModelCapabilityStatus,
    PageHeading,
    StatusLabel,
    WorkspaceModelPolicy,
  ],
  templateUrl: './workspace-models.html',
  styles: `
    .model-settings,
    .summary {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--content-gap);
      overflow-wrap: anywhere;
    }
    .summary {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    }
    .status-cards {
      display: flex;
      flex-direction: column;
      gap: var(--content-gap);
    }
    .status-cards p {
      margin-block-start: var(--space-2);
    }
    .summary p {
      margin-block-start: var(--space-2);
    }
    .profiles {
      container-type: inline-size;
    }
    .profiles article {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr);
      align-items: center;
      gap: var(--space-1) var(--space-3);
      padding-block: var(--space-3);
      border-block-start: 1px solid var(--edge);
    }
    h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
    }
    .profile-name bdi,
    .profiles p,
    [data-slot='collapsible-trigger'] {
      font-size: 0.875rem;
      color: var(--muted);
    }
    [data-slot='collapsible'],
    .calls {
      grid-column: 1/-1;
    }
    [data-slot='collapsible-trigger'] {
      cursor: pointer;
    }
    .profile-actions {
      justify-self: end;
    }
    .entity-details:empty,
    .profile-actions:empty {
      display: none;
    }
    @container (max-width: 39rem) {
      .profiles article {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);
      }
      .profile-actions {
        justify-self: start;
      }
      [data-slot='collapsible-trigger'],
      button {
        min-block-size: 44px;
        align-content: center;
      }
    }

    .entity-details {
      grid-template-columns: fit-content(50%) minmax(0, 1fr);
      margin-block: var(--space-2) 0;
      font-variant-numeric: tabular-nums;
    }

    .entity-details :is(dt, dd) {
      overflow-wrap: anywhere;
    }
  `,
})
export class WorkspaceModels {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  private readonly lifetime = new AbortController();
  private readonly snapshot = signal<{
    scope: AbortSignal;
    result: Status;
  } | null>(null);
  private readonly search = signal<{
    scope: AbortSignal;
    result: SearchStatus;
  } | null>(null);
  private readonly test = signal<{ scope: AbortSignal; probe: Probe } | null>(
    null,
  );
  private readonly scope = this.api.diagnosticsContext;
  protected readonly diagnostics = this.scope;
  readonly health = inject(ApplicationHealth);
  readonly t = this.preferences.t;
  readonly crumbs: readonly Crumb[] = [
    { label: 'administration', route: '/administration' },
  ];
  readonly signedIn = this.api.signedIn;
  readonly grant = this.api.grant;
  readonly permitted = computed(
    () =>
      this.signedIn() &&
      this.grant()?.permissions.includes(workspaceModelsGrant),
  );
  readonly searchPermitted = computed(
    () =>
      this.signedIn() &&
      !!this.grant()?.permissions.includes(documentSearchGrant),
  );
  readonly searchStatus = computed(() => {
    const search = this.search();
    return search?.scope === this.scope() ? search.result : null;
  });
  readonly assistantRows = computed(() => {
    const status = this.status();
    if (status?.kind !== 'observed') return [];
    return (
      (status.status.effective?.profiles ?? [])
        .map((profile) => ({ profile, state: rowState(profile) }))
        // Short answers need a model of their own only where one is set up.
        .filter((row) => row.profile.role !== 'fast' || row.state !== 'off')
        .sort((a, b) => rowOrder.indexOf(a.state) - rowOrder.indexOf(b.state))
    );
  });
  readonly assistantTrouble = computed(() =>
    this.assistantRows().some(
      (row) => row.state === 'unusable' || row.state === 'failing',
    ),
  );
  readonly searchState = computed<SearchState | null>(() => {
    const search = this.searchStatus();
    if (search?.kind !== 'observed') return null;
    const { reason, keywordsOnly } = search.status;
    return reason ?? (keywordsOnly ? 'preparing' : 'meaning');
  });
  readonly searchTrouble = computed(() =>
    ['invalid_configuration', 'unreachable'].includes(this.searchState() ?? ''),
  );
  readonly rowTones = {
    unusable: 'error',
    failing: 'warning',
    ready: 'success',
    off: 'neutral',
  } as const satisfies Record<RowState, Tone>;
  readonly rowLabels = {
    unusable: 'aiStatusUnusable',
    failing: 'aiStatusFailing',
    ready: 'aiStatusReady',
    off: 'aiStatusOff',
  } as const satisfies Record<RowState, Message>;
  readonly callFailures = {
    unavailable: 'aiStatusUnreachable',
    timed_out: 'aiStatusTimedOut',
    rejected: 'aiStatusRejected',
  } as const satisfies Record<string, Message>;
  readonly searchTones = {
    meaning: 'success',
    preparing: 'neutral',
    not_configured: 'neutral',
    invalid_configuration: 'error',
    unreachable: 'warning',
  } as const satisfies Record<SearchState, Tone>;
  readonly searchNotes = {
    meaning: null,
    preparing: 'aiStatusSearchPreparing',
    not_configured: 'aiStatusSearchNotConfigured',
    invalid_configuration: 'aiStatusSearchInvalid',
    unreachable: 'aiStatusSearchUnreachable',
  } as const satisfies Record<SearchState, Message | null>;
  readonly status = computed(() => {
    const snapshot = this.snapshot();
    return snapshot?.scope === this.scope() ? snapshot.result : null;
  });
  readonly probe = computed(() => {
    const test = this.test();
    return test?.scope === this.scope() ? test.probe : null;
  });
  readonly actionPending = computed(
    () =>
      this.status()?.kind === 'loading' ||
      this.probe()?.result.kind === 'loading',
  );
  readonly probeMessage = computed(() => {
    const result = this.probe()?.result;
    if (!result) return '';
    const key = result.kind === 'observed' ? result.observation : result.kind;
    return this.t()(testNotices[key]);
  });
  readonly roleLabels = {
    fast: 'aiModelsFast',
    assistant: 'modelWorkspaceAssistant',
    reasoning: 'aiModelsReasoning',
  } as const satisfies Record<ModelRole, Message>;
  readonly fileLabels = {
    not_configured: 'aiModelsFileNotConfigured',
    unchanged: 'aiModelsFileUnchanged',
    restart_required: 'aiModelsRestartRequired',
    unavailable: 'aiModelsFileUnavailable',
  } as const;
  readonly profileReasons = profileReasons;
  readonly budgetReasons = budgetReasons;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect(() => {
      const scope = this.scope();
      const permitted = this.permitted();
      const searchPermitted = this.searchPermitted();
      untracked(() => {
        this.snapshot.set(null);
        this.search.set(null);
        this.test.set(null);
        if (permitted) void this.load(scope);
        if (searchPermitted) void this.loadSearch(scope);
      });
    });
  }

  instant(at: string) {
    return formatInstant(this.preferences.locale(), at);
  }

  // Cents are enough to read; the API keeps the exact amounts.
  euro(amount: `${number}`) {
    return `EUR\u00a0${formatDecimal(this.preferences.locale(), amount, { min: 2, max: 2 })}`;
  }

  refreshAfterPolicy() {
    if (this.permitted()) void this.load(this.scope());
  }

  private async load(scope: AbortSignal) {
    const signal = AbortSignal.any([scope, this.lifetime.signal]);
    const pending = { scope, result: { kind: 'loading' } } as const;
    this.snapshot.set(pending);
    this.test.set(null);
    const result = await readModelStatus(this.api.requestHeaders(), signal);
    if (!signal.aborted && this.snapshot() === pending)
      this.snapshot.set({ scope, result });
  }

  private async loadSearch(scope: AbortSignal) {
    const signal = AbortSignal.any([scope, this.lifetime.signal]);
    const pending = { scope, result: { kind: 'loading' } } as const;
    this.search.set(pending);
    const result = await readDocumentSearchStatus(
      this.api.requestHeaders(),
      signal,
    );
    if (!signal.aborted && this.search() === pending)
      this.search.set({ scope, result });
  }

  async runConnectionTest(role: ModelRole) {
    const status = this.status();
    if (
      !this.permitted() ||
      this.actionPending() ||
      status?.kind !== 'observed' ||
      !status.status.effective?.profiles.some(
        (profile) => profile.role === role && profile.connectionTestAvailable,
      )
    )
      return;
    const scope = this.scope();
    const signal = AbortSignal.any([scope, this.lifetime.signal]);
    const pending = {
      scope,
      probe: { role, result: { kind: 'loading' } },
    } as const;
    this.test.set(pending);
    const result = await testModelConnection(
      role,
      this.api.requestHeaders(),
      signal,
    );
    if (!signal.aborted && this.test() === pending) {
      this.test.set({ scope, probe: { role, result } });
      if (result.kind === 'denied')
        this.snapshot.set({ scope, result: { kind: 'denied' } });
    }
  }
}
