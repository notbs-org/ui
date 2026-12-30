import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { ArticleApi } from './article-api';
import { CompanyFunctionsSetting } from './company-functions';
import { isoDay } from './date-field';
import type { Message } from './messages';
import type { OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import {
  addWork,
  clock,
  correctWork,
  markWork,
  readWork,
  startWork,
  stopWork,
  workingTimeGrants,
  workKey,
  workName,
  type RunningWork,
  type WorkEntry,
  type WorkLeft,
  type WorkNamed,
  type WorkSubject,
  sameWork,
} from './working-time-api';

const RECENT = 5;
/** How far back "lately" goes: longer than a holiday. */
const RECENT_DAYS = 60;

/** What the signed-in person works on right now, for the header, the records
 * and the page of their times. */
@Injectable({ providedIn: 'root' })
export class WorkingTime {
  private readonly api = inject(ArticleApi);
  private readonly functions = inject(CompanyFunctionsSetting);
  private readonly t = inject(Preferences).t;
  private readonly granted = (permission: string) =>
    !!this.api.grant()?.permissions.includes(permission);
  /** The company records working time and the person may record theirs. */
  readonly available = computed(
    () =>
      this.functions.workingTime() && this.granted(workingTimeGrants.record),
  );
  readonly everybody = computed(() =>
    this.granted(workingTimeGrants.everybody),
  );
  readonly running = signal<RunningWork | null>(null);
  private readonly entries = signal<readonly WorkEntry[]>([]);
  /** What the person marked, to record it with a click. */
  readonly favourites = signal<readonly WorkSubject[]>([]);
  /** The times were read at least once. */
  readonly read = signal(false);
  /** What the person worked on lately, the newest first. */
  readonly known = computed((): WorkSubject[] => {
    const running = this.running();
    const seen = new Set<string>();
    return [
      ...(running ? [running.subject] : []),
      ...this.entries().map(({ subject }) => subject),
    ].filter((subject) => {
      if (!sameWork(subject)) return false;
      const key = workKey(subject);
      return !seen.has(key) && !!seen.add(key);
    });
  });
  /** What to go on with instead of what runs now. */
  readonly recent = computed(() =>
    this.known()
      .slice(this.running() ? 1 : 0)
      .slice(0, RECENT),
  );
  /** Counts up with every change, so lists and sums read again. */
  readonly changed = signal(0);
  private readonly now = signal(Date.now());
  readonly minutes = computed(() => {
    const running = this.running();
    return running
      ? Math.max(
          0,
          Math.round((this.now() - Date.parse(running.startedAt)) / 60_000),
        )
      : 0;
  });
  private controller = new AbortController();
  /** A second click shares the answer of the first. */
  private pending: Promise<Message | null> | null = null;

  constructor() {
    const tick = setInterval(() => this.now.set(Date.now()), 15_000);
    // Another tab or the phone may have started something else.
    const back = () => {
      if (document.visibilityState === 'visible' && this.available())
        void this.load();
    };
    document.addEventListener('visibilitychange', back);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', back);
    });
    effect(() => {
      this.api.scopedContext();
      const available = this.available();
      untracked(() => {
        this.controller.abort();
        this.controller = new AbortController();
        this.pending = null;
        this.running.set(null);
        this.entries.set([]);
        this.favourites.set([]);
        this.read.set(false);
        if (available) void this.load();
      });
    });
  }

  private call() {
    return {
      headers: this.api.requestHeaders(),
      signal: this.controller.signal,
    };
  }

  private async load() {
    if (!this.api.credentialStillCurrent()) return;
    const call = this.call();
    const since = new Date();
    since.setDate(since.getDate() - RECENT_DAYS);
    const found = await readWork({ from: isoDay(since) }, call);
    if (call.signal.aborted || found.kind !== 'ok') return;
    this.now.set(Date.now());
    this.running.set(found.value.running);
    this.entries.set(found.value.items);
    this.favourites.set(found.value.favourites.filter(sameWork));
    this.read.set(true);
  }

  /** Something changed elsewhere, e.g. through the assistant. */
  async refresh() {
    if (!this.available()) return;
    await this.load();
    this.changed.update((value) => value + 1);
  }

  /** Null when it worked, else what to tell the person. */
  start(work: WorkNamed) {
    const subject = sameWork(work);
    if (!subject) return Promise.resolve('workingTimeUnknown' as const);
    return this.once(
      () =>
        startWork(
          { id: crypto.randomUUID(), subject, day: isoDay(new Date()) },
          this.call(),
        ),
      'workingTimeFailed',
      true,
    );
  }

  /** Ends what is shown here, not what another tab began since. */
  stop() {
    const id = this.running()?.id;
    return id
      ? this.once(() => stopWork(id, this.call()), 'workingTimeOtherRuns', true)
      : Promise.resolve(null);
  }

  /** With the same id, sending it again leaves one entry. */
  add({
    subject,
    ...rest
  }: Omit<Parameters<typeof addWork>[0], 'subject'> & {
    subject: WorkSubject;
  }) {
    const on = sameWork(subject);
    if (!on) return Promise.resolve('workingTimeUnknown' as const);
    const work = { ...rest, subject: on };
    return this.once(
      () => addWork(work, this.call()),
      'workingTimeAlreadyRecorded',
    );
  }

  correct(
    item: Parameters<typeof correctWork>[0],
    change: Parameters<typeof correctWork>[1],
  ) {
    return this.once(
      () => correctWork(item, change, this.call()),
      'workingTimeChanged',
    );
  }

  /** Keeps work among the favourites, or no longer. */
  async mark(subject: WorkSubject, favourite: boolean) {
    const call = this.call();
    const on = sameWork(subject);
    if (!on) return null;
    const result = await markWork(on, favourite, call);
    if (call.signal.aborted) return null;
    if (result.kind === 'ok') {
      this.favourites.set(result.value);
      return null;
    }
    return result.kind === 'missing'
      ? ('workingTimeUnknown' as const)
      : ('workingTimeFailed' as const);
  }

  private once(
    write: () => Promise<OwnerWrite<WorkLeft>>,
    conflict: Message,
    ends = false,
  ) {
    if (this.pending) return this.pending;
    const pending: Promise<Message | null> = this.done(
      write(),
      conflict,
      ends,
    ).finally(() => {
      if (this.pending === pending) this.pending = null;
    });
    this.pending = pending;
    return pending;
  }

  private async done(
    write: Promise<OwnerWrite<WorkLeft>>,
    conflict: Message,
    ends: boolean,
  ): Promise<Message | null> {
    const { signal } = this.controller;
    const result = await write;
    if (signal.aborted) return null;
    if (result.kind === 'ok') {
      const { running, entry } = result.value;
      this.now.set(Date.now());
      this.running.set(running);
      if (ends && entry?.minutes)
        toast.success(
          this.t()('workingTimeEnded')
            .replace('{name}', workName(entry.subject))
            .replace('{time}', clock(entry.minutes)),
        );
      await this.refresh();
      return null;
    }
    // It may be recorded all the same, or something else runs by now.
    if (result.kind === 'unknown' || result.kind === 'conflict')
      await this.refresh();
    return {
      missing: 'workingTimeUnknown',
      denied: 'workingTimeDenied',
      invalid: 'workingTimeInvalid',
      conflict,
      unknown: 'workingTimeNoAnswer',
    }[result.kind] as Message;
  }
}
