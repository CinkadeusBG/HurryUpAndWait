import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map, merge, scan, switchMap } from 'rxjs';
import {
  APP_NAME,
  PARKS,
  ParkConfig,
  RESORT_THEMES,
  RESORT_WEATHER_LOCATIONS,
} from '../../core/constants/park.constants';
import { ResortForecastState } from '../../core/models/weather.models';
import {
  AllParksDashboardState,
  AttractionViewModel,
} from '../../core/models/theme-parks.models';
import { ClockService } from '../../core/services/clock.service';
import {
  HistoricalDataService,
  ParkCapacityHistoryRow,
} from '../../core/services/historical-data.service';
import {
  ParkCapacityService,
  ResortParkCapacityState,
} from '../../core/services/park-capacity.service';
import { ThemeParksService } from '../../core/services/theme-parks.service';
import { WeatherService } from '../../core/services/weather.service';
import { WaitTimeSnapshot } from '../../core/models/historical.models';
import {
  formatDownDuration,
  formatDownSinceTime,
  formatParkClockTime,
  formatRelativeUpdated,
  isLocalDateToday,
  isTrackableEntity,
  toAttractionViewModel,
} from '../../core/utils/attraction.utils';
import {
  buildLightningLanePurchaseMap,
  getParkLightningLanePricing,
  hasLightningLanePricePair,
} from '../../core/utils/lightning-lane.utils';
import { mergeParkLightningLanePricingWithSeenToday } from '../../core/utils/park-ll-pricing-cache.utils';
import { capacityLevelShortLabel } from '../../core/utils/park-capacity.utils';
import { ParkIconComponent } from '../dashboard/components/park-icon/park-icon.component';
import {
  BOARD_MAX_ROTATION_MS,
  BOARD_MIN_ROTATION_MS,
  BOARD_ROTATION_STEP_MS,
  UP_NEXT_SHOWS_LIMIT,
  WAIT_BAND_META,
  WaitBandId,
} from './board.constants';
import { BoardAvgWaitChartComponent } from './components/board-avg-wait-chart/board-avg-wait-chart.component';
import { BoardBandMixChartComponent } from './components/board-band-mix-chart/board-band-mix-chart.component';
import {
  BoardNetworkChartComponent,
  NetworkParkAvg,
} from './components/board-network-chart/board-network-chart.component';
import { BoardWaitsChartComponent } from './components/board-waits-chart/board-waits-chart.component';
import { BoardWeatherChartComponent } from './components/board-weather-chart/board-weather-chart.component';
import { BoardSettingsService } from './services/board-settings.service';
import {
  BoardInsights,
  averageLiveWaitForRides,
  bandRides,
  buildParkAverageWaitSeries,
  computeBoardInsights,
  ridesToAvoid,
  todayParkHours,
  topWaitsForChart,
  upNextShows,
} from './utils/board-data.utils';
import {
  INITIAL_WAIT_TREND_STATE,
  WaitTrend,
  WaitTrendEvent,
  reduceWaitTrends,
} from './utils/wait-trends.utils';

type AvoidRide = AttractionViewModel & { reason: string };

const ROTATION_TICK_MS = 50;
const PARK_FADE_OUT_MS = 280;
const PARK_FADE_IN_MS = 720;

const FORECAST_LOADING: ResortForecastState = {
  loading: true,
  error: null,
  weather: null,
  hourly: [],
};
const NO_CAPACITY: ResortParkCapacityState = { scores: {}, openByPark: {} };

@Component({
  selector: 'app-info-channel',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    ParkIconComponent,
    BoardWaitsChartComponent,
    BoardAvgWaitChartComponent,
    BoardBandMixChartComponent,
    BoardNetworkChartComponent,
    BoardWeatherChartComponent,
  ],
  templateUrl: './info-channel.component.html',
  styleUrl: './info-channel.component.scss',
  host: {
    '[style.--accent-primary]': 'theme().accent',
    '[style.--accent-gold]': 'theme().accentMuted',
    '[style.--accent-glow]': 'theme().accentGlow',
    '[style.--resort-gradient]': 'theme().gradient',
    '[style.--resort-mesh]': 'theme().mesh',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class InfoChannelComponent {
  private readonly themeParks = inject(ThemeParksService);
  private readonly weather = inject(WeatherService);
  private readonly capacity = inject(ParkCapacityService);
  private readonly historicalData = inject(HistoricalDataService);
  private readonly clock = inject(ClockService);
  private readonly settings = inject(BoardSettingsService);

  private readonly settingsDialog = viewChild.required<ElementRef<HTMLDialogElement>>('settingsDialog');

  readonly appName = APP_NAME;
  readonly parks: readonly ParkConfig[] = PARKS;
  readonly waitBandMeta = WAIT_BAND_META;
  readonly waitBandOrder: WaitBandId[] = ['major', 'moderate', 'light'];
  readonly minRotationMs = BOARD_MIN_ROTATION_MS;
  readonly maxRotationMs = BOARD_MAX_ROTATION_MS;
  readonly rotationStepMs = BOARD_ROTATION_STEP_MS;

  readonly parkIndex = signal(0);
  readonly slideDirection = signal<'next' | 'prev' | 'none'>('none');
  readonly contentKey = signal(0);
  /** Soft park crossfade: idle → out → in → idle */
  readonly transitionPhase = signal<'idle' | 'out' | 'in'>('idle');
  readonly settingsOpen = signal(false);
  readonly draftRotationSec = signal(this.settings.rotationMs() / 1000);
  readonly rotationMs = this.settings.rotationMs;
  readonly rotationProgress = signal(0);
  private readonly rotationReset = signal(0);
  private transitionTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly allParks$ = this.themeParks.watchAllParks();
  private readonly lastKnownWaits$ = this.historicalData.getLastKnownWaitsForParks(
    this.parks.map((park) => park.id)
  );

  private readonly allParksState = toSignal<AllParksDashboardState | null>(this.allParks$, {
    initialValue: null,
  });
  /** Last Turso standby snapshot per attraction — used for down “since / duration”. */
  private readonly lastKnownWaitsById = toSignal(this.lastKnownWaits$, {
    initialValue: {} as Record<string, WaitTimeSnapshot>,
  });
  private readonly waitTrends = toSignal(
    merge(
      this.allParks$.pipe(map((state): WaitTrendEvent => ({ kind: 'live', state }))),
      this.lastKnownWaits$.pipe(map((waits): WaitTrendEvent => ({ kind: 'lastKnown', waits })))
    ).pipe(
      scan(reduceWaitTrends, INITIAL_WAIT_TREND_STATE),
      map((state) => state.trends)
    ),
    { initialValue: INITIAL_WAIT_TREND_STATE.trends }
  );

  readonly loading = computed(() => {
    const state = this.allParksState();
    return !state || (state.loading && !state.parks.length);
  });
  readonly error = computed(() => this.allParksState()?.error ?? null);
  private readonly lastRefreshed = computed(() => this.allParksState()?.lastRefreshed ?? null);

  readonly selectedPark = computed(() => this.parks[this.parkIndex()] ?? this.parks[0]);
  readonly resort = computed(() => this.selectedPark().resort);
  readonly theme = computed(() => RESORT_THEMES[this.resort()]);
  protected readonly heroImageCss = computed(() => `url('${this.selectedPark().heroImage}')`);
  private readonly currentBundle = computed(() => {
    const parkId = this.selectedPark().id;
    return this.allParksState()?.parks.find((park) => park.parkId === parkId) ?? null;
  });
  readonly timezone = computed(
    () => this.currentBundle()?.timezone ?? RESORT_WEATHER_LOCATIONS[this.resort()].timezone
  );

  readonly clockNow = computed(() => new Date(this.clock.now()));
  readonly parkLocalTime = computed(() =>
    formatParkClockTime(this.timezone(), this.clock.now())
  );
  readonly liveStamp = computed(() => {
    const lastRefreshed = this.lastRefreshed();
    return lastRefreshed
      ? formatRelativeUpdated(lastRefreshed.toISOString(), this.clock.now())
      : 'Connecting…';
  });

  private readonly attractions = computed(() => {
    const bundle = this.currentBundle();
    if (!bundle) {
      return [];
    }
    const resort = this.resort();
    const llMap =
      resort === 'wdw'
        ? buildLightningLanePurchaseMap(bundle.schedule, bundle.timezone)
        : new Map();

    return bundle.liveData
      .filter((item) => isTrackableEntity(item, bundle.parkId, bundle.entityMetadata))
      .map((item) =>
        toAttractionViewModel(
          item,
          bundle.areaMap,
          new Set(),
          bundle.entityMetadata,
          { parkId: bundle.parkId, parkName: bundle.parkShortName, resort },
          llMap
        )
      );
  });

  readonly scheduleHours = computed(() => {
    const bundle = this.currentBundle();
    return bundle ? todayParkHours(bundle.schedule, this.resort(), bundle.timezone) : [];
  });
  readonly insights = computed(() =>
    this.currentBundle() ? computeBoardInsights(this.attractions()) : emptyInsights()
  );
  readonly avoidList = computed<AvoidRide[]>(() => ridesToAvoid(this.attractions()));
  readonly chartRides = computed(() => topWaitsForChart(this.attractions()));
  private readonly bandLists = computed<Record<WaitBandId, AttractionViewModel[]>>(() => {
    const attractions = this.attractions();
    return {
      major: bandRides(attractions, 'major'),
      moderate: bandRides(attractions, 'moderate'),
      light: bandRides(attractions, 'light'),
    };
  });
  readonly nextShows = computed(() =>
    upNextShows(this.attractions(), UP_NEXT_SHOWS_LIMIT, this.clock.now(), this.timezone())
  );
  readonly lightningLane = computed(() => {
    const bundle = this.currentBundle();
    if (!bundle || this.resort() !== 'wdw') {
      return null;
    }
    return mergeParkLightningLanePricingWithSeenToday(
      getParkLightningLanePricing(bundle.schedule, bundle.timezone),
      bundle.parkId,
      bundle.timezone,
      bundle.schedule
    );
  });
  readonly showLightningLane = computed(() => {
    const lightningLane = this.lightningLane();
    return (
      !!lightningLane &&
      hasLightningLanePricePair(lightningLane.multiPass, lightningLane.premierPass)
    );
  });
  readonly networkParkAvgs = computed(() =>
    this.currentBundle() ? this.buildNetworkAverages() : []
  );
  readonly networkOpenRides = computed(() =>
    (this.allParksState()?.parks ?? []).reduce(
      (sum, park) =>
        sum +
        park.liveData.filter(
          (item) => item.entityType === 'ATTRACTION' && item.status === 'OPERATING'
        ).length,
      0
    )
  );

  readonly forecast = toSignal(
    toObservable(this.resort).pipe(
      switchMap((resort) => this.weather.watchResortForecast(resort))
    ),
    { initialValue: FORECAST_LOADING }
  );

  private readonly capacityState = toSignal(
    toObservable(this.resort).pipe(
      switchMap((resort) => this.capacity.watchResortParkCapacity(resort))
    ),
    { initialValue: NO_CAPACITY }
  );
  private readonly parkOpen = computed(
    () => !!this.capacityState().openByPark[this.selectedPark().id]
  );
  private readonly capacityScore = computed(() =>
    this.parkOpen() ? (this.capacityState().scores[this.selectedPark().id] ?? null) : null
  );
  readonly capacityLabel = computed(() => {
    const score = this.capacityScore();
    if (!this.parkOpen()) {
      return 'Closed';
    }
    return score ? capacityLevelShortLabel(score.level) : '—';
  });
  /** Text color class for Park Pulse crowd word (matches main-app capacity palette). */
  readonly capacityWordClass = computed(() => {
    if (!this.parkOpen()) {
      return 'crowd-closed';
    }
    switch (this.capacityScore()?.level) {
      case 'low':
        return 'crowd-low';
      case 'moderate':
        return 'crowd-moderate';
      case 'high':
        return 'crowd-high';
      default:
        return 'crowd-unknown';
    }
  });

  // Rows are tagged with the park they belong to, so the previous park's trend
  // stays on screen until the next park's rows arrive.
  private readonly avgWaitHistory = toSignal(
    toObservable(computed(() => this.selectedPark().id)).pipe(
      switchMap((parkId) =>
        this.historicalData
          .getParkCapacityHistoryRows([parkId], this.timezone())
          .pipe(map((rows) => ({ parkId, rows })))
      )
    ),
    { initialValue: { parkId: '', rows: [] as ParkCapacityHistoryRow[] } }
  );
  readonly avgWaitSeries = computed(() => {
    const { parkId, rows } = this.avgWaitHistory();
    return buildParkAverageWaitSeries(rows, parkId, this.timezone(), 6);
  });

  constructor() {
    effect((onCleanup) => {
      const ms = this.rotationMs();
      this.rotationReset();
      this.rotationProgress.set(0);

      let elapsed = 0;
      const ticker = setInterval(() => {
        elapsed += ROTATION_TICK_MS;
        this.rotationProgress.set(Math.min(1, elapsed / ms));
        if (elapsed >= ms) {
          clearInterval(ticker);
          this.goNext('auto');
          this.resetRotationTimer();
        }
      }, ROTATION_TICK_MS);
      onCleanup(() => clearInterval(ticker));
    });
  }

  bandList(band: WaitBandId): AttractionViewModel[] {
    return this.bandLists()[band];
  }

  waitTrend(attractionId: string): WaitTrend | null {
    return this.waitTrends()[attractionId] ?? null;
  }

  /**
   * Down-ride detail for Rides to Avoid (same rules as attraction cards):
   * last known standby today → “Since 2:15p” + “45 min”.
   */
  downDetailFor(ride: AvoidRide): { since: string; duration: string } | null {
    if (ride.reason !== 'Down' && ride.displayStatus !== 'Down') {
      return null;
    }

    const last = this.lastKnownWaitsById()[ride.id];
    const timezone = this.timezone();
    if (!last || !isLocalDateToday(last.timestamp, timezone)) {
      return null;
    }

    return {
      since: formatDownSinceTime(last.timestamp, timezone),
      duration: formatDownDuration(last.timestamp, this.clock.now()),
    };
  }

  /** Down but last standby wasn’t today (same as main app “Not opened yet”). */
  isDownNotOpenedYet(ride: AvoidRide): boolean {
    if (ride.reason !== 'Down' && ride.displayStatus !== 'Down') {
      return false;
    }
    const last = this.lastKnownWaitsById()[ride.id];
    return !!last && !isLocalDateToday(last.timestamp, this.timezone());
  }

  selectPark(index: number): void {
    const current = this.parkIndex();
    if (index === current || index < 0 || index >= this.parks.length) {
      return;
    }
    this.changePark(index, index > current ? 'next' : 'prev', true);
  }

  goNext(source: 'auto' | 'manual' = 'manual'): void {
    const next = (this.parkIndex() + 1) % this.parks.length;
    this.changePark(next, 'next', source === 'manual');
  }

  goPrev(): void {
    const prev = (this.parkIndex() - 1 + this.parks.length) % this.parks.length;
    this.changePark(prev, 'prev', true);
  }

  onKeydown(event: KeyboardEvent): void {
    if (this.settingsOpen()) {
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.goNext('manual');
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.goPrev();
    }
  }

  openSettings(): void {
    this.draftRotationSec.set(this.rotationMs() / 1000);
    this.settingsOpen.set(true);
    this.settingsDialog().nativeElement.showModal();
  }

  saveSettings(): void {
    this.settings.setRotationMs(this.draftRotationSec() * 1000);
    this.settingsOpen.set(false);
    this.settingsDialog().nativeElement.close();
  }

  cancelSettings(): void {
    this.draftRotationSec.set(this.rotationMs() / 1000);
    this.settingsOpen.set(false);
    this.settingsDialog().nativeElement.close();
  }

  /** Colorful emoji icons (not outline line icons). */
  weatherEmoji(variant: string): string {
    switch (variant) {
      case 'clear-day':
        return '☀️';
      case 'clear-night':
        return '🌙';
      case 'partly-cloudy-day':
        return '⛅';
      case 'partly-cloudy-night':
        return '☁️';
      case 'cloudy':
        return '☁️';
      case 'fog':
        return '🌫️';
      case 'rain':
        return '🌧️';
      case 'snow':
        return '❄️';
      case 'thunder':
        return '⛈️';
      default:
        return '🌤️';
    }
  }

  illTitle(ride: AttractionViewModel): string {
    if (ride.lightningLaneAvailable === false) {
      return 'Individual Lightning Lane sold out';
    }
    if (ride.lightningLanePrice) {
      return `Individual Lightning Lane ${ride.lightningLanePrice}`;
    }
    return 'Lightning Lane';
  }

  private changePark(index: number, direction: 'next' | 'prev', resetTimer: boolean): void {
    if (index === this.parkIndex() || this.transitionPhase() !== 'idle') {
      return;
    }

    this.slideDirection.set(direction);
    if (this.transitionTimer) {
      clearTimeout(this.transitionTimer);
    }

    // Gentle crossfade: ease out current park, swap content, ease in next.
    this.transitionPhase.set('out');
    this.transitionTimer = setTimeout(() => {
      this.parkIndex.set(index);
      this.contentKey.update((key) => key + 1);
      if (resetTimer) {
        this.resetRotationTimer();
      } else {
        this.rotationProgress.set(0);
      }

      this.transitionPhase.set('in');
      this.transitionTimer = setTimeout(() => {
        this.transitionPhase.set('idle');
        this.transitionTimer = null;
      }, PARK_FADE_IN_MS);
    }, PARK_FADE_OUT_MS);
  }

  private resetRotationTimer(): void {
    this.rotationProgress.set(0);
    this.rotationReset.update((count) => count + 1);
  }

  private buildNetworkAverages(): NetworkParkAvg[] {
    const parks = this.allParksState()?.parks ?? [];
    if (!parks.length) {
      return [];
    }

    const selectedId = this.selectedPark().id;
    return this.parks.map((park) => {
      const bundle = parks.find((row) => row.parkId === park.id);
      const theme = RESORT_THEMES[park.resort];
      if (!bundle) {
        return {
          label: park.shortName.replace('Islands of Adventure', 'IoA'),
          averageWait: null,
          accent: theme.accent,
          active: park.id === selectedId,
        };
      }

      const attractions = bundle.liveData
        .filter((item) => isTrackableEntity(item, bundle.parkId, bundle.entityMetadata))
        .map((item) =>
          toAttractionViewModel(item, bundle.areaMap, new Set(), bundle.entityMetadata, {
            parkId: bundle.parkId,
            parkName: bundle.parkShortName,
            resort: park.resort,
          })
        );

      return {
        label: park.shortName
          .replace('Islands of Adventure', 'IoA')
          .replace('Hollywood Studios', 'DHS')
          .replace('Magic Kingdom', 'MK')
          .replace('Animal Kingdom', 'AK')
          .replace('Epic Universe', 'Epic')
          .replace('Studios', 'USF'),
        averageWait: averageLiveWaitForRides(attractions),
        accent: theme.accent,
        active: park.id === selectedId,
      };
    });
  }
}

function emptyInsights(): BoardInsights {
  return {
    openRideCount: 0,
    downRideCount: 0,
    closedRideCount: 0,
    averageWait: null,
    medianWait: null,
    busiestRide: null,
    shortestRide: null,
    under15Count: 0,
    majorCount: 0,
    moderateCount: 0,
    lightCount: 0,
  };
}
