import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  Observable,
  combineLatest,
  distinctUntilChanged,
  forkJoin,
  interval,
  map,
  of,
  scan,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';
import {
  DEFAULT_PARK_ID,
  REFRESH_INTERVAL_MS,
  RESORT_THEMES,
  RESORT_WEATHER_LOCATIONS,
  ResortId,
  getParkById,
  getParksForResort,
} from '../../core/constants/park.constants';
import { WaitTimeSnapshot } from '../../core/models/historical.models';
import { HistoricalDataService } from '../../core/services/historical-data.service';
import {
  AllParksDashboardState,
  AttractionViewModel,
  ParkDashboardState,
  ParkLiveBundle,
  ScheduleEntry,
  SortOption,
} from '../../core/models/theme-parks.models';
import { FavoritesService } from '../../core/services/favorites.service';
import { HiddenAttractionsService } from '../../core/services/hidden-attractions.service';
import {
  ParkCapacityService,
  ResortParkCapacityState,
} from '../../core/services/park-capacity.service';
import { ThemeParksService } from '../../core/services/theme-parks.service';
import {
  filterAttractions,
  isClosedSectionAttraction,
  isMainListAttraction,
  isPerformanceShow,
  isTrackableEntity,
  sortAttractions,
  toAttractionViewModel,
} from '../../core/utils/attraction.utils';
import { mergeParkLightningLanePricingWithSeenToday } from '../../core/utils/park-ll-pricing-cache.utils';
import {
  buildLightningLanePurchaseMap,
  getParkLightningLanePricing,
  type ParkLightningLanePricing,
} from '../../core/utils/lightning-lane.utils';
import { AttractionCardComponent } from './components/attraction-card/attraction-card.component';
import { ClosedRidesPanelComponent } from './components/closed-rides-panel/closed-rides-panel.component';
import { FilterToolbarComponent } from './components/filter-toolbar/filter-toolbar.component';
import { ParkHeaderComponent } from './components/park-header/park-header.component';
import { ParkHoursPanelComponent } from './components/park-hours-panel/park-hours-panel.component';
import { ParkLlStatsPanelComponent } from './components/park-ll-stats-panel/park-ll-stats-panel.component';
import { QuickStatsPanelComponent } from './components/quick-stats-panel/quick-stats-panel.component';
import { ShowTimesPanelComponent } from './components/show-times-panel/show-times-panel.component';

type DashboardTab = 'waits' | 'hours' | 'shows' | 'stats';
type BottomNavTab = DashboardTab;

const PREF_KEYS = {
  resort: 'orlando-park-pulse-resort',
  park: 'orlando-park-pulse-park',
  favoritesMode: 'orlando-park-pulse-favorites-mode',
  showHidden: 'orlando-park-pulse-show-hidden',
} as const;

interface FeedSource {
  favoritesMode: boolean;
  parkId: string;
  resort: ResortId;
}

/** Live park data for one source (a park, or all parks in favorites mode). */
interface ParkFeedState {
  loading: boolean;
  error: string | null;
  lastRefreshed: Date | null;
  schedule: ScheduleEntry[];
  timezone: string;
  /** Kept through refresh errors so the list does not blank out. */
  attractions: AttractionViewModel[];
  /** Replaced only when attractions are rebuilt, so sparklines refetch with each successful poll. */
  sparklineParkIds: string[];
  /** All-parks pricing from favorites mode; null for a single park. */
  pricing: Record<string, ParkLightningLanePricing> | null;
}

interface SparklineData {
  trends: Record<string, WaitTimeSnapshot[]>;
  lastWaits: Record<string, WaitTimeSnapshot>;
}

const EMPTY_SPARKLINES: SparklineData = { trends: {}, lastWaits: {} };
const EMPTY_CAPACITY: ResortParkCapacityState = { scores: {}, openByPark: {} };

@Component({
    selector: 'app-dashboard',
    imports: [
        FormsModule,
        ParkHeaderComponent,
        FilterToolbarComponent,
        AttractionCardComponent,
        ClosedRidesPanelComponent,
        ParkHoursPanelComponent,
        ShowTimesPanelComponent,
        QuickStatsPanelComponent,
        ParkLlStatsPanelComponent,
    ],
    templateUrl: './dashboard.component.html',
    styleUrl: './dashboard.component.scss',
    host: {
        '[style.--accent-primary]': 'activeTheme().accent',
        '[style.--accent-gold]': 'activeTheme().accentMuted',
        '[style.--accent-glow]': 'activeTheme().accentGlow',
        '[style.--resort-gradient]': 'activeTheme().gradient',
        '[style.--resort-mesh]': 'activeTheme().mesh',
    }
})
export class DashboardComponent {
  private readonly themeParksService = inject(ThemeParksService);
  private readonly historicalData = inject(HistoricalDataService);
  private readonly parkCapacityService = inject(ParkCapacityService);
  private readonly favoritesService = inject(FavoritesService);
  private readonly hiddenAttractions = inject(HiddenAttractionsService);

  readonly selectedResort = signal<ResortId>(this.loadResort());
  readonly selectedParkId = signal(this.loadParkId());
  readonly favoritesMode = signal(this.loadFavoritesMode());
  readonly showHidden = signal(this.loadShowHidden());
  readonly activeTab = signal<BottomNavTab>('waits');
  readonly search = signal('');
  readonly sort = signal<SortOption>('shortest-wait');

  readonly favoriteCount = computed(() => this.favoritesService.favorites().size);
  readonly hiddenIds = this.hiddenAttractions.hidden;

  /** The selected park's resort wins, so a park deep link themes correctly. */
  protected readonly activeTheme = computed(
    () => RESORT_THEMES[getParkById(this.selectedParkId())?.resort ?? this.selectedResort()]
  );

  private readonly feed$ = toObservable(
    computed<FeedSource>(() => ({
      favoritesMode: this.favoritesMode(),
      parkId: this.selectedParkId(),
      resort: this.selectedResort(),
    }))
  ).pipe(
    switchMap((source) => this.watchFeed(source)),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  private readonly feed = toSignal(this.feed$, {
    initialValue: this.emptyFeed(this.selectedResort()),
  });

  readonly loading = computed(() => this.feed().loading);
  readonly error = computed(() => this.feed().error);
  readonly lastRefreshed = computed(() => this.feed().lastRefreshed);
  readonly schedule = computed(() => this.feed().schedule);
  readonly parkTimezone = computed(() => this.feed().timezone);

  private readonly builtAttractions = computed(() => this.feed().attractions);
  private readonly feedPricing = computed(() => this.feed().pricing);

  /** Favorite flags follow the live favorites set; favorites mode drops unfavorited rides at once. */
  private readonly allAttractions = computed(() => {
    const favoriteIds = this.favoritesService.favorites();
    const withFlags = this.builtAttractions().map((item) => ({
      ...item,
      isFavorite: favoriteIds.has(item.id),
    }));
    return this.favoritesMode()
      ? withFlags.filter((item) => favoriteIds.has(item.id))
      : withFlags;
  });

  private readonly wdwPricing = toSignal(
    this.themeParksService.watchWdwParkLightningLanePricing(),
    { initialValue: {} }
  );

  readonly parkLightningLanePricing = computed(() => ({
    ...this.wdwPricing(),
    ...(this.feedPricing() ?? {}),
  }));

  private readonly parkLightningLanePricing$ = toObservable(this.parkLightningLanePricing);

  private readonly capacity = toSignal(
    toObservable(this.selectedResort).pipe(
      switchMap((resort) =>
        this.parkCapacityService
          .watchResortParkCapacity(resort, this.parkLightningLanePricing$)
          .pipe(startWith(EMPTY_CAPACITY))
      )
    ),
    { initialValue: EMPTY_CAPACITY }
  );

  readonly parkCapacityScores = computed(() => this.capacity().scores);
  readonly parkOpenByPark = computed(() => this.capacity().openByPark);

  private readonly sparklines = toSignal(
    combineLatest([
      this.feed$.pipe(
        map((state) => state.sparklineParkIds),
        distinctUntilChanged()
      ),
      interval(REFRESH_INTERVAL_MS).pipe(startWith(0)),
    ]).pipe(
      switchMap(([parkIds]) => {
        const ids = [...new Set(parkIds.filter(Boolean))];
        if (!ids.length) {
          return of(EMPTY_SPARKLINES);
        }

        return forkJoin({
          trends: this.historicalData.getSparklineTrendsForParks(ids, 6),
          lastWaits: this.historicalData.getLastKnownWaitsForParks(ids),
        });
      })
    ),
    { initialValue: EMPTY_SPARKLINES }
  );

  readonly sparklineTrends = computed(() => this.sparklines().trends);
  readonly sparklineLastWaits = computed(() => this.sparklines().lastWaits);

  readonly parks = computed(() => getParksForResort(this.selectedResort()));

  readonly filteredAttractions = computed(() =>
    sortAttractions(
      filterAttractions(this.allAttractions(), this.search(), 'all', 'all'),
      this.sort()
    )
  );

  readonly openAttractions = computed(() =>
    this.filteredAttractions().filter(
      (item) => isMainListAttraction(item) && this.isListed(item)
    )
  );

  readonly closedAttractions = computed(() =>
    this.allAttractions().filter(
      (item) => isClosedSectionAttraction(item) && this.isListed(item)
    )
  );

  readonly hiddenInViewCount = computed(() => {
    const hiddenIds = this.hiddenIds();
    return this.allAttractions().filter((item) => hiddenIds.has(item.id)).length;
  });

  readonly concealedShowCount = computed(() => {
    if (this.showHidden()) {
      return 0;
    }

    const hiddenIds = this.hiddenIds();
    return this.allAttractions().filter(
      (item) => isPerformanceShow(item) && hiddenIds.has(item.id)
    ).length;
  });

  readonly shows = computed(() =>
    this.allAttractions().filter(
      (item) => isPerformanceShow(item) && this.isListed(item)
    )
  );

  private readonly concealedListCount = computed(() => {
    if (this.showHidden()) {
      return 0;
    }

    const hiddenIds = this.hiddenIds();
    const openConcealed = this.filteredAttractions().filter(
      (item) => isMainListAttraction(item) && hiddenIds.has(item.id)
    ).length;
    const closedConcealed = this.allAttractions().filter(
      (item) => isClosedSectionAttraction(item) && hiddenIds.has(item.id)
    ).length;
    return openConcealed + closedConcealed;
  });

  readonly emptyStateMessage = computed(() => {
    const concealed = this.concealedListCount();
    if (concealed > 0) {
      const noun = concealed === 1 ? 'attraction is' : 'attractions are';
      const pronoun = concealed === 1 ? 'it' : 'them';
      return `${concealed} matching ${noun} hidden. Use Show hidden to see ${pronoun}.`;
    }

    if (this.favoritesMode()) {
      return this.favoriteCount() === 0
        ? 'Tap the star on any attraction to build your favorites list.'
        : 'No favorites match your current filters.';
    }

    return 'No matching attractions right now.';
  });

  readonly bottomNav: { id: BottomNavTab; label: string; icon: string }[] = [
    { id: 'waits', label: 'Waits', icon: 'pi pi-stopwatch' },
    { id: 'hours', label: 'Hours', icon: 'pi pi-calendar-clock' },
    { id: 'shows', label: 'Shows', icon: 'pi pi-video' },
    { id: 'stats', label: 'Stats', icon: 'pi pi-chart-bar' },
  ];

  sparklineTrendFor(attractionId: string): WaitTimeSnapshot[] {
    return this.sparklineTrends()[attractionId] ?? [];
  }

  sparklineLastWaitFor(attractionId: string): WaitTimeSnapshot | null {
    return this.sparklineLastWaits()[attractionId] ?? null;
  }

  onResortChange(resort: ResortId): void {
    this.selectedResort.set(resort);
    localStorage.setItem(PREF_KEYS.resort, resort);

    const resortParks = getParksForResort(resort);
    if (!resortParks.some((park) => park.id === this.selectedParkId())) {
      this.onParkChange(resortParks[0].id);
    }
  }

  onParkChange(parkId: string): void {
    this.selectedParkId.set(parkId);
    localStorage.setItem(PREF_KEYS.park, parkId);
  }

  onFavoritesModeChange(enabled: boolean): void {
    this.favoritesMode.set(enabled);
    localStorage.setItem(PREF_KEYS.favoritesMode, String(enabled));

    if (enabled) {
      this.activeTab.set('waits');
    }
  }

  onFavoriteToggle(id: string): void {
    this.favoritesService.toggleFavorite(id);
  }

  onHideToggle(id: string): void {
    this.hiddenAttractions.toggleHidden(id);
  }

  onShowHiddenChange(enabled: boolean): void {
    this.showHidden.set(enabled);
    localStorage.setItem(PREF_KEYS.showHidden, String(enabled));
  }

  isAttractionHidden(id: string): boolean {
    return this.hiddenIds().has(id);
  }

  setActiveTab(tab: BottomNavTab): void {
    if (this.favoritesMode() && tab !== 'waits') {
      return;
    }
    this.activeTab.set(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** A new source starts from an empty state, so the old park's data never shows under the new one. */
  private watchFeed(source: FeedSource): Observable<ParkFeedState> {
    const initial = this.emptyFeed(source.resort);
    const updates$: Observable<(state: ParkFeedState) => ParkFeedState> = source.favoritesMode
      ? this.themeParksService
          .watchAllParks()
          .pipe(map((all) => (state) => this.applyAllParksState(state, all, source.resort)))
      : this.themeParksService
          .watchPark(source.parkId)
          .pipe(map((park) => (state) => this.applySingleParkState(state, park, source)));

    return updates$.pipe(
      scan((state, update) => update(state), initial),
      startWith(initial)
    );
  }

  private emptyFeed(resort: ResortId): ParkFeedState {
    return {
      loading: true,
      error: null,
      lastRefreshed: null,
      schedule: [],
      timezone: RESORT_WEATHER_LOCATIONS[resort].timezone,
      attractions: [],
      sparklineParkIds: [],
      pricing: null,
    };
  }

  private applySingleParkState(
    previous: ParkFeedState,
    state: ParkDashboardState,
    source: FeedSource
  ): ParkFeedState {
    const next: ParkFeedState = {
      ...previous,
      loading: state.loading && previous.attractions.length === 0,
      error: state.error,
      lastRefreshed: state.lastRefreshed,
      schedule: state.schedule,
    };

    if (state.loading || state.error) {
      return next;
    }

    const parkConfig = getParkById(source.parkId);
    return {
      ...next,
      timezone: state.timezone,
      sparklineParkIds: [source.parkId],
      attractions: this.buildAttractionsFromPark(
        {
          parkId: source.parkId,
          parkName: parkConfig?.name ?? 'Park',
          parkShortName: parkConfig?.shortName ?? 'Park',
          resort: parkConfig?.resort ?? source.resort,
          timezone: state.timezone,
          liveData: state.liveData,
          schedule: state.schedule,
          areaMap: state.areaMap,
          entityMetadata: state.entityMetadata,
        },
        false
      ),
    };
  }

  private applyAllParksState(
    previous: ParkFeedState,
    state: AllParksDashboardState,
    resort: ResortId
  ): ParkFeedState {
    const next: ParkFeedState = {
      ...previous,
      loading: state.loading && previous.attractions.length === 0,
      error: state.error,
      lastRefreshed: state.lastRefreshed,
      schedule: [],
    };

    if (state.loading || state.error) {
      return next;
    }

    return {
      ...next,
      timezone: state.parks[0]?.timezone ?? RESORT_WEATHER_LOCATIONS[resort].timezone,
      pricing: Object.fromEntries(
        state.parks.map((park) => [
          park.parkId,
          mergeParkLightningLanePricingWithSeenToday(
            getParkLightningLanePricing(park.schedule, park.timezone),
            park.parkId,
            park.timezone,
            park.schedule
          ),
        ])
      ),
      sparklineParkIds: state.parks.map((park) => park.parkId),
      attractions: state.parks.flatMap((park) => this.buildAttractionsFromPark(park, true)),
    };
  }

  private buildAttractionsFromPark(
    park: ParkLiveBundle,
    favoritesOnly: boolean
  ): AttractionViewModel[] {
    const favoriteIds = this.favoritesService.favorites();
    const resort = park.resort as ResortId;
    const lightningLanePurchases =
      resort === 'wdw'
        ? buildLightningLanePurchaseMap(park.schedule, park.timezone)
        : new Map();

    return park.liveData
      .filter(
        (item) =>
          isTrackableEntity(item, park.parkId, park.entityMetadata) &&
          (!favoritesOnly || favoriteIds.has(item.id))
      )
      .map((item) =>
        toAttractionViewModel(
          item,
          park.areaMap,
          favoriteIds,
          park.entityMetadata,
          {
            parkId: park.parkId,
            parkName: park.parkShortName,
            resort,
          },
          lightningLanePurchases
        )
      );
  }

  private loadResort(): ResortId {
    const stored = localStorage.getItem(PREF_KEYS.resort);
    return stored === 'universal' ? 'universal' : 'wdw';
  }

  private loadParkId(): string {
    const stored = localStorage.getItem(PREF_KEYS.park);
    if (stored && getParkById(stored)) {
      return stored;
    }
    const resort = this.loadResort();
    return getParksForResort(resort)[0]?.id ?? DEFAULT_PARK_ID;
  }

  private loadFavoritesMode(): boolean {
    return localStorage.getItem(PREF_KEYS.favoritesMode) === 'true';
  }

  private loadShowHidden(): boolean {
    return localStorage.getItem(PREF_KEYS.showHidden) === 'true';
  }

  private isListed(item: AttractionViewModel): boolean {
    return this.showHidden() || !this.hiddenIds().has(item.id);
  }
}
