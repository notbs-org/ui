import {
  CdkDrag,
  CdkDragPlaceholder,
  CdkDropList,
  CdkDropListGroup,
  type CdkDragDrop,
} from '@angular/cdk/drag-drop';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { LucideGripVertical, LucideStar } from '@lucide/angular';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { isoDay } from './date-field';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { WorkingTime } from './working-time';
import {
  clock,
  workAbout,
  workKey,
  workName,
  workNameShort,
  type RunningWork,
  type WorkEntry,
  type WorkSubject,
} from './working-time-api';
import { WorkBadge, workColor } from './working-time-badge';
import { WorkingTimeBook } from './working-time-book';
import { WorkFacts } from './working-time-facts';
import type { WorkToCorrect } from './working-time-form';
import { workFound, WorkFinder } from './working-time-orders';

const recentCards = 6;

interface Group {
  title: Message;
  icon: 'star' | 'history' | 'search' | 'list';
  cards: readonly WorkSubject[];
}

/** A week with a column for each day, and beside it what the person works on:
 * dragged onto a day, or tapped for the chosen day, it asks how long. */
@Component({
  selector: 'nabs-working-time-week',
  imports: [
    ActionIcon,
    CdkDrag,
    CdkDragPlaceholder,
    CdkDropList,
    CdkDropListGroup,
    HlmButton,
    HlmInput,
    HlmLabel,
    LucideGripVertical,
    LucideStar,
    ReactiveFormsModule,
    WorkBadge,
    WorkFacts,
    WorkingTimeBook,
  ],
  templateUrl: './working-time-week.html',
  styleUrl: './working-time-week.css',
})
export class WorkingTimeWeek {
  /** The first day, `YYYY-MM-DD`. */
  readonly from = input.required<string>();
  readonly entries = input.required<readonly WorkEntry[]>();
  readonly correct = output<WorkToCorrect>();
  protected readonly work = inject(WorkingTime);
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly clock = clock;
  protected readonly name = workNameShort;
  protected readonly about = workAbout;
  protected readonly key = workKey;
  protected readonly color = workColor;
  private readonly book = viewChild.required(WorkingTimeBook);
  /** Days beside each other, wide enough to drag onto. */
  protected readonly wide = signal(true);
  protected readonly dragDelay = { touch: 200, mouse: 0 };

  /** Where an entry was dropped, until the times are read again. */
  private readonly moved = linkedSignal({
    source: this.entries,
    computation: (): ReadonlyMap<string, string> => new Map(),
  });
  protected readonly days = computed(() => {
    const today = isoDay(new Date());
    const [year, month, first] = this.from().split('-').map(Number);
    const locale = this.preferences.locale();
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    const long = new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    const short = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'numeric',
    });
    const moved = this.moved();
    const running = this.work.running();
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(year, month - 1, first + index);
      const day = isoDay(date);
      const entries = this.entries().filter(
        (entry) => (moved.get(entry.id) ?? entry.day) === day,
      );
      return {
        day,
        weekday: weekday.format(date),
        date: short.format(date),
        long: long.format(date),
        today: day === today,
        future: day > today,
        entries,
        running: running?.day === day ? running : null,
        minutes: entries.reduce((sum, { minutes }) => sum + (minutes ?? 0), 0),
      };
    });
  });
  protected readonly chosen = linkedSignal(() => {
    const days = this.days();
    return (days.find(({ today }) => today) ?? days[0]).day;
  });

  protected readonly what = new FormControl('', { nonNullable: true });
  private readonly said = toSignal(this.what.valueChanges, {
    initialValue: '',
  });
  private readonly finder = workFound(this.said);
  /** Something was typed and nothing fits. */
  protected readonly nothing = computed(
    () => this.finder.found()?.length === 0,
  );
  /** Orders to begin with, for somebody who recorded nothing yet. */
  private readonly offered = signal<readonly WorkSubject[]>([]);
  protected readonly groups = computed((): Group[] => {
    if (this.said().trim()) {
      const cards = this.finder.found() ?? [];
      return cards.length
        ? [{ title: 'workingTimeFound', icon: 'search', cards }]
        : [];
    }
    const favourites = this.work.favourites();
    const marked = new Set(favourites.map(workKey));
    const recent = this.work
      .known()
      .filter((subject) => !marked.has(workKey(subject)))
      .slice(0, recentCards);
    const groups: Group[] = [
      { title: 'workingTimeFavourites', icon: 'star', cards: favourites },
      { title: 'workingTimeLately', icon: 'history', cards: recent },
      {
        title: 'workingTimeUnderWay',
        icon: 'list',
        cards: recent.length ? [] : this.offered(),
      },
    ];
    return groups.filter(({ cards }) => cards.length);
  });

  constructor() {
    const finder = inject(WorkFinder);
    const media = matchMedia('(min-width: 1024px)');
    const fit = () => this.wide.set(media.matches);
    fit();
    media.addEventListener('change', fit);
    inject(DestroyRef).onDestroy(() =>
      media.removeEventListener('change', fit),
    );
    const empty = computed(() => this.work.read() && !this.work.known().length);
    effect((cleanup) => {
      if (!empty() || !this.api.canReadSales()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void finder.underWay(controller.signal).then((orders) => {
        if (!controller.signal.aborted) this.offered.set(orders);
      });
    });
  }

  protected marked(subject: WorkSubject) {
    const key = workKey(subject);
    return this.work.favourites().some((known) => workKey(known) === key);
  }

  protected async mark(subject: WorkSubject) {
    this.say(await this.work.mark(subject, !this.marked(subject)));
  }

  protected ask(subject: WorkSubject, day = this.chosen()) {
    this.book().open(subject, day);
  }

  /** Enter takes the only record found, also when typed fast. */
  protected async first() {
    const text = this.what.value.trim();
    const [only, ...others] = await this.finder.now();
    if (only && !others.length && this.what.value.trim() === text)
      this.ask(only);
  }

  protected readonly accepts = (
    drag: CdkDrag<WorkSubject | WorkEntry>,
    list: CdkDropList<string>,
  ) => !!drag && list.data <= isoDay(new Date());

  protected readonly never = () => false;

  protected dropped(
    event: CdkDragDrop<string, unknown, WorkSubject | WorkEntry>,
  ) {
    // Let go over a day to come: the last day passed is not what was meant.
    if (!event.isPointerOverContainer) return;
    const day = event.container.data;
    const item = event.item.data;
    if (!('subject' in item)) return this.ask(item, day);
    if (item.day === day) return;
    this.moved.update((moved) => new Map(moved).set(item.id, day));
    void this.work.correct(item, { day }).then((problem) => {
      if (problem) this.moved.set(new Map());
      this.say(problem);
    });
  }

  protected async stop() {
    this.say(await this.work.stop());
  }

  protected change(running: RunningWork) {
    this.correct.emit({
      id: running.id,
      subject: running.subject,
      day: running.day,
      minutes: this.work.minutes() || null,
      note: null,
      revision: running.revision,
    });
  }

  /** Longer work is a taller block. */
  protected height(minutes: number | null) {
    return `${Math.min(Math.max((minutes ?? 0) / 60, 1.5), 9) * 2.2}rem`;
  }

  /** What a click on a card does, for those who cannot see the chosen day. */
  protected readonly cardHint = computed(() => {
    const day = this.days().find(({ day }) => day === this.chosen());
    return this.t()('workingTimeBookLabel').replace('{day}', day?.long ?? '');
  });

  protected starLabel(subject: WorkSubject) {
    return this.t()('workingTimeFavourite').replace(
      '{name}',
      workName(subject),
    );
  }

  private say(problem: Message | null) {
    if (problem) toast.error(this.t()(problem));
  }
}
