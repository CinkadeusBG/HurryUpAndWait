import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Chart } from 'chart.js/auto';
import { Observable, catchError, forkJoin, map, of, shareReplay, startWith, switchMap, tap } from 'rxjs';
import { ResortId, getParkById, RESORT_THEMES } from '../../core/constants/park.constants';
import {
  AttractionHistoryBundle,
  IllDailySnapshot,
} from '../../core/models/historical.models';
import { HiddenAttractionsService } from '../../core/services/hidden-attractions.service';
import { HistoricalDataService } from '../../core/services/historical-data.service';
import { ThemeParksService } from '../../core/services/theme-parks.service';
import {
  WaitChartPalette,
  buildBarChartConfig,
  buildIllDailyBarChartConfig,
  computeDayOfWeekAverages,
  computeFifteenMinuteAverages,
  destroyChart,
  ensureWeekendChartPlugins,
  getRecentEntries,
  getTodayEntries,
  WEEKEND_DAY_INDICES,
} from '../../core/utils/chart.utils';
import {
  averageIllPriceCents,
  formatIllLocalDate,
  formatIllPriceCents,
} from '../../core/utils/ill-display.utils';
import {
  LightningLanePriceInfo,
  buildLightningLanePurchaseMap,
  getLightningLanePrice,
} from '../../core/utils/lightning-lane.utils';
import { WaitTrendChartComponent } from '../../shared/components/wait-trend-chart/wait-trend-chart.component';

interface RideRoute {
  parkId: string;
  attractionId: string;
  resort: ResortId;
}

interface HistoryState {
  loading: boolean;
  error: string | null;
  history: AttractionHistoryBundle | null;
}

interface IllHistoryState {
  loading: boolean;
  rows: IllDailySnapshot[];
}

const HISTORY_LOADING: HistoryState = { loading: true, error: null, history: null };
const ILL_LOADING: IllHistoryState = { loading: true, rows: [] };

@Component({
  selector: 'app-ride-detail',
  imports: [RouterLink, WaitTrendChartComponent],
  templateUrl: './ride-detail.component.html',
  styleUrl: './ride-detail.component.scss',
})
export class RideDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly historicalData = inject(HistoricalDataService);
  private readonly hiddenAttractions = inject(HiddenAttractionsService);
  private readonly themeParksService = inject(ThemeParksService);

  readonly timeZone = 'America/New_York';

  private readonly ride$: Observable<RideRoute | null> = this.route.paramMap.pipe(
    map((params) => {
      const parkId = params.get('parkId');
      const attractionId = params.get('attractionId');
      if (!parkId || !attractionId) {
        return null;
      }
      return { parkId, attractionId, resort: getParkById(parkId)?.resort ?? 'wdw' };
    }),
    tap((ride) => {
      if (!ride) {
        void this.router.navigate(['/']);
      }
    }),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  private readonly ride = toSignal(this.ride$, { initialValue: null });

  readonly parkName = computed(() => getParkById(this.ride()?.parkId ?? '')?.shortName ?? 'Park');
  readonly resort = computed<ResortId>(() => this.ride()?.resort ?? 'wdw');
  readonly resortLabel = computed(() => RESORT_THEMES[this.resort()].label);
  readonly palette = computed<WaitChartPalette>(() => {
    const accent = RESORT_THEMES[this.resort()].accent;
    return {
      line: accent,
      fill: `${accent}33`,
      grid: 'rgba(255, 255, 255, 0.08)',
      text: '#8fa0c4',
    };
  });
  readonly attractionHidden = computed(() => {
    const attractionId = this.ride()?.attractionId;
    return !!attractionId && this.hiddenAttractions.isHidden(attractionId);
  });

  private readonly historyState = toSignal(
    this.ride$.pipe(
      switchMap((ride) =>
        ride
          ? this.historicalData.getAttractionHistory(ride.parkId, ride.attractionId).pipe(
              map((history): HistoryState => ({ loading: false, error: null, history })),
              catchError(() =>
                of<HistoryState>({
                  loading: false,
                  error: 'Unable to load historical wait times.',
                  history: null,
                })
              ),
              startWith(HISTORY_LOADING)
            )
          : of(HISTORY_LOADING)
      )
    ),
    { initialValue: HISTORY_LOADING }
  );

  readonly loading = computed(() => this.historyState().loading);
  readonly error = computed(() => this.historyState().error);
  readonly history = computed(() => this.historyState().history);
  private readonly historyEntries = computed(() => this.history()?.entries ?? []);
  readonly hasHistory = computed(() => this.historyEntries().length > 0);
  readonly todayEntries = computed(() => getTodayEntries(this.historyEntries(), this.timeZone));
  readonly recentEntries = computed(() =>
    getRecentEntries(this.historyEntries(), 6, this.timeZone)
  );
  private readonly fifteenMinuteBuckets = computed(() =>
    computeFifteenMinuteAverages(this.historyEntries(), this.timeZone).filter(
      (bucket) => bucket.sampleCount > 0
    )
  );
  readonly hasFifteenMinuteAverages = computed(() => this.fifteenMinuteBuckets().length > 0);

  private readonly illState = toSignal(
    this.ride$.pipe(
      switchMap((ride) =>
        ride?.resort === 'wdw'
          ? this.historicalData.getAttractionIllHistory(ride.parkId, ride.attractionId).pipe(
              map((rows): IllHistoryState => ({ loading: false, rows })),
              startWith(ILL_LOADING)
            )
          : of<IllHistoryState>({ loading: false, rows: [] })
      )
    ),
    { initialValue: ILL_LOADING }
  );

  readonly liveIllPrice = toSignal(
    this.ride$.pipe(
      switchMap((ride) =>
        ride?.resort === 'wdw'
          ? this.watchLiveIllPrice(ride).pipe(startWith(null))
          : of(null)
      )
    ),
    { initialValue: null }
  );

  readonly illLoading = computed(() => this.illState().loading);
  readonly illHistory = computed(() => this.illState().rows);
  readonly hasIllHistory = computed(() => this.illHistory().length > 0);
  readonly showIllSection = computed(
    () => this.resort() === 'wdw' && (this.hasIllHistory() || !!this.liveIllPrice())
  );
  readonly liveIllPriceLabel = computed(() => this.liveIllPrice()?.formatted ?? null);
  readonly liveIllSoldOut = computed(() => this.liveIllPrice()?.available === false);
  readonly latestIllSnapshot = computed(() => this.illHistory().at(-1) ?? null);
  readonly latestIllPriceLabel = computed(() => {
    const latest = this.latestIllSnapshot();
    return latest ? formatIllPriceCents(latest.priceCents) : null;
  });
  readonly latestIllDateLabel = computed(() => {
    const latest = this.latestIllSnapshot();
    return latest ? formatIllLocalDate(latest.localDate) : null;
  });
  readonly averageIllPriceLabel = computed(() => {
    const average = averageIllPriceCents(this.illHistory());
    return average != null ? formatIllPriceCents(average) : null;
  });
  readonly illSoldOutDays = computed(
    () => this.illHistory().filter((entry) => entry.soldOut).length
  );

  private readonly fifteenMinuteCanvas = viewChild<ElementRef<HTMLCanvasElement>>('fifteenMinuteCanvas');
  private readonly dowCanvas = viewChild<ElementRef<HTMLCanvasElement>>('dowCanvas');
  private readonly illCanvas = viewChild<ElementRef<HTMLCanvasElement>>('illCanvas');

  constructor() {
    afterRenderEffect((onCleanup) => {
      const chart = this.drawIllChart();
      onCleanup(() => destroyChart(chart));
    });
    afterRenderEffect((onCleanup) => {
      const chart = this.drawFifteenMinuteChart();
      onCleanup(() => destroyChart(chart));
    });
    afterRenderEffect((onCleanup) => {
      const chart = this.drawDayOfWeekChart();
      onCleanup(() => destroyChart(chart));
    });
  }

  toggleHidden(): void {
    const attractionId = this.ride()?.attractionId;
    if (attractionId) {
      this.hiddenAttractions.toggleHidden(attractionId);
    }
  }

  private watchLiveIllPrice(ride: RideRoute): Observable<LightningLanePriceInfo | null> {
    return forkJoin({
      live: this.themeParksService.getLiveData(ride.parkId),
      schedule: this.themeParksService.getSchedule(ride.parkId),
    }).pipe(
      map(({ live, schedule }) => {
        const item = live.liveData.find((entry) => entry.id === ride.attractionId);
        if (!item) {
          return null;
        }
        const purchaseMap = buildLightningLanePurchaseMap(schedule.schedule, live.timezone);
        return getLightningLanePrice(item, undefined, purchaseMap);
      }),
      catchError(() => of(null))
    );
  }

  private drawIllChart(): Chart<'bar'> | null {
    const canvas = this.illCanvas();
    const rows = this.illHistory();
    if (!canvas || !rows.length) {
      return null;
    }

    ensureWeekendChartPlugins();
    return new Chart(
      canvas.nativeElement,
      buildIllDailyBarChartConfig(rows, this.palette(), this.timeZone)
    );
  }

  private drawFifteenMinuteChart(): Chart<'bar'> | null {
    const canvas = this.fifteenMinuteCanvas();
    const buckets = this.fifteenMinuteBuckets();
    if (!canvas || !buckets.length) {
      return null;
    }

    ensureWeekendChartPlugins();
    const narrow = window.innerWidth < 640;
    return new Chart(
      canvas.nativeElement,
      buildBarChartConfig(
        buckets.map((bucket) => bucket.label),
        buckets.map((bucket) => bucket.averageWait),
        this.palette(),
        {
          scales: {
            x: {
              ticks: {
                maxTicksLimit: narrow ? 6 : 16,
                maxRotation: narrow ? 0 : 45,
                autoSkip: true,
              },
            },
          },
        }
      )
    );
  }

  private drawDayOfWeekChart(): Chart<'bar'> | null {
    const canvas = this.dowCanvas();
    const entries = this.historyEntries();
    if (!canvas || !entries.length) {
      return null;
    }

    ensureWeekendChartPlugins();
    const dow = computeDayOfWeekAverages(entries, this.timeZone);
    return new Chart(
      canvas.nativeElement,
      buildBarChartConfig(
        dow.map((bucket) => bucket.label),
        dow.map((bucket) => bucket.averageWait),
        this.palette(),
        { weekendBarIndices: [...WEEKEND_DAY_INDICES] }
      )
    );
  }
}
