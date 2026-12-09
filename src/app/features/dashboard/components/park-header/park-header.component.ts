import {
  Component,
  DestroyRef,
  NgZone,
  OnChanges,
  OnInit,
  SimpleChanges,
  inject,
  ChangeDetectionStrategy,
  input,
  output
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ParkIconComponent } from '../park-icon/park-icon.component';
import { BehaviorSubject, filter, interval, switchMap } from 'rxjs';
import {
  APP_NAME,
  ParkConfig,
  REFRESH_INTERVAL_MS,
  RESORT_THEMES,
  ResortId,
} from '../../../../core/constants/park.constants';
import {
  ParkLightningLanePricing,
  hasLightningLanePricePair,
} from '../../../../core/utils/lightning-lane.utils';
import {
  ParkCapacityScore,
  capacityLevelLabel,
} from '../../../../core/utils/park-capacity.utils';
import { ResortWeatherState } from '../../../../core/models/weather.models';
import { WeatherService } from '../../../../core/services/weather.service';
import {
  formatParkClockTime,
  formatParkTimezoneAbbr,
  formatRelativeUpdated,
} from '../../../../core/utils/attraction.utils';

@Component({
    selector: 'app-park-header',
    imports: [RouterLink, ParkIconComponent],
    templateUrl: './park-header.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './park-header.component.scss'
})
export class ParkHeaderComponent implements OnInit, OnChanges {
  private readonly weatherService = inject(WeatherService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ngZone = inject(NgZone);
  private lastScrollY = 0;
  private scrollDelta = 0;
  private scrollLockUntil = 0;
  private compactQuery?: MediaQueryList;
  private readonly resort$ = new BehaviorSubject<ResortId | null>(null);
  private readonly refreshRingRadius = 9;
  isPhone =
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 720px)').matches;
  trayCollapsed = this.isPhone;
  parkLocalTime = '';
  refreshRingOffset = 2 * Math.PI * 9;
  refreshAriaLabelText = 'Waiting for first data refresh';

  weatherState: ResortWeatherState = {
    loading: true,
    error: null,
    weather: null,
  };

  readonly selectedResort = input.required<ResortId>();
  readonly selectedParkId = input.required<string>();
  readonly parks = input.required<ParkConfig[]>();
  readonly parkLightningLanePricing = input<Record<string, ParkLightningLanePricing>>({});
  readonly parkCapacityScores = input<Record<string, ParkCapacityScore>>({});
  readonly parkOpenByPark = input<Record<string, boolean>>({});
  readonly lastRefreshed = input<Date | null>(null);
  readonly parkTimezone = input('America/New_York');
  readonly favoritesMode = input(false);
  readonly favoriteCount = input(0);
  readonly showHidden = input(false);
  readonly hiddenCount = input(0);

  readonly resortChange = output<ResortId>();
  readonly parkChange = output<string>();
  readonly favoritesModeChange = output<boolean>();
  readonly showHiddenChange = output<boolean>();

  readonly appName = APP_NAME;
  readonly refreshRingCircumference = 2 * Math.PI * this.refreshRingRadius;

  readonly resortOptions = [
    { label: 'Walt Disney World', shortLabel: 'Disney', value: 'wdw' as ResortId },
    { label: 'Universal Orlando', shortLabel: 'Universal', value: 'universal' as ResortId },
  ];

  constructor() {
    interval(1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.syncTimeBoundValues();
      });

    this.resort$
      .pipe(
        filter((resort): resort is ResortId => resort !== null),
        switchMap((resort) => this.weatherService.watchResortWeather(resort)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((state) => {
        this.weatherState = state;
      });
  }

  ngOnInit(): void {
    this.resort$.next(this.selectedResort());
    this.syncTimeBoundValues();
    this.compactQuery = window.matchMedia('(max-width: 720px)');
    this.isPhone = this.compactQuery.matches;
    this.compactQuery.addEventListener('change', this.onCompactChange);
    this.lastScrollY = window.scrollY;
    window.addEventListener('scroll', this.onWindowScroll, { passive: true });
    this.destroyRef.onDestroy(() => {
      this.compactQuery?.removeEventListener('change', this.onCompactChange);
      window.removeEventListener('scroll', this.onWindowScroll);
    });
  }

  get compactTitle(): string {
    if (this.favoritesMode()) {
      return 'Favorites';
    }

    return (
      this.parks().find((park) => park.id === this.selectedParkId())?.shortName ??
      'Wait times'
    );
  }

  get compactTitleLabel(): string | null {
    if (!this.isPhone) {
      return null;
    }

    return this.trayCollapsed
      ? `${this.compactTitle}. Show park controls`
      : `${this.compactTitle}. Hide park controls`;
  }

  onCompactTitleClick(): void {
    if (!this.isPhone) {
      return;
    }

    this.setTrayCollapsed(!this.trayCollapsed);
  }

  private readonly onCompactChange = (event: MediaQueryListEvent): void => {
    this.ngZone.run(() => {
      this.isPhone = event.matches;
      this.trayCollapsed = this.isPhone;
    });
  };

  private readonly onWindowScroll = (): void => {
    if (!this.isPhone) {
      return;
    }

    const y = Math.max(0, window.scrollY);
    const delta = y - this.lastScrollY;
    this.lastScrollY = y;

    if (performance.now() < this.scrollLockUntil) {
      return;
    }

    if (y < 16) {
      this.scrollDelta = 0;
      return;
    }

    if (Math.abs(delta) < 2) {
      return;
    }

    this.scrollDelta += delta;
    if (this.scrollDelta > 28) {
      this.scrollDelta = 0;
      this.setTrayCollapsed(true);
    } else if (this.scrollDelta < -28) {
      this.scrollDelta = 0;
      this.setTrayCollapsed(false);
    }
  };

  private setTrayCollapsed(collapsed: boolean): void {
    if (collapsed === this.trayCollapsed) {
      return;
    }

    this.scrollLockUntil = performance.now() + 360;
    this.ngZone.run(() => {
      this.trayCollapsed = collapsed;
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['selectedResort']) {
      this.resort$.next(this.selectedResort());
    }

    if (changes['lastRefreshed'] || changes['parkTimezone']) {
      // Defer so parent async updates don't trip dev-mode change detection.
      setTimeout(() => this.syncTimeBoundValues());
    }
  }

  get theme() {
    return RESORT_THEMES[this.selectedResort()];
  }

  get showParkLightningLanePricing(): boolean {
    return this.selectedResort() === 'wdw' && !this.favoritesMode();
  }

  parkLightningLanePrices(parkId: string): ParkLightningLanePricing | null {
    const pricing = this.parkLightningLanePricing()[parkId];
    if (!pricing || !hasLightningLanePricePair(pricing.multiPass, pricing.premierPass)) {
      return null;
    }
    return pricing;
  }

  parkCapacityScore(parkId: string): ParkCapacityScore | null {
    if (!this.parkOpenByPark()[parkId]) {
      return null;
    }

    return this.parkCapacityScores()[parkId] ?? null;
  }

  parkCapacityAriaLabel(park: ParkConfig): string | null {
    const score = this.parkCapacityScore(park.id);
    if (!score || this.favoritesMode()) {
      return null;
    }

    return `${park.shortName} crowd level: ${capacityLevelLabel(score.level)}. ${score.summary}`;
  }

  parkLightningLaneAriaLabel(park: ParkConfig): string | null {
    const pricing = this.parkLightningLanePrices(park.id);
    if (!pricing) {
      return null;
    }

    const parts: string[] = [];
    if (pricing.multiPass) {
      const status = pricing.multiPassSoldOut ? ', sold out' : '';
      parts.push(`Multi Pass ${pricing.multiPass}${status}`);
    }
    if (pricing.premierPass) {
      const status = pricing.premierPassSoldOut ? ', sold out' : '';
      parts.push(`Premier Pass ${pricing.premierPass}${status}`);
    }

    return `Lightning Lane at ${park.shortName} today: ${parts.join(', ')}`;
  }

  parkTimeAriaLabel(): string {
    return `Local park time ${this.parkLocalTime} ${formatParkTimezoneAbbr(this.parkTimezone())}`;
  }

  weatherAriaLabel(): string {
    const weather = this.weatherState.weather;
    if (!weather) {
      return 'Weather unavailable';
    }

    return `${weather.temperatureF} degrees Fahrenheit, ${weather.label} at ${RESORT_THEMES[weather.resort].label}`;
  }

  private syncTimeBoundValues(): void {
    this.parkLocalTime = formatParkClockTime(this.parkTimezone());
    this.refreshRingOffset = this.computeRefreshRingOffset();
    this.refreshAriaLabelText = this.buildRefreshAriaLabel();
  }

  private computeRefreshRingOffset(): number {
    const lastRefreshed = this.lastRefreshed();
    if (!lastRefreshed) {
      return this.refreshRingCircumference;
    }

    const elapsed = Date.now() - lastRefreshed.getTime();
    const progress = Math.min(1, Math.max(0, elapsed / REFRESH_INTERVAL_MS));
    return this.refreshRingCircumference * (1 - progress);
  }

  private buildRefreshAriaLabel(): string {
    const lastRefreshed = this.lastRefreshed();
    if (!lastRefreshed) {
      return 'Waiting for first data refresh';
    }

    const elapsed = Date.now() - lastRefreshed.getTime();
    const remainingMs = Math.max(0, REFRESH_INTERVAL_MS - elapsed);
    const remainingMin = Math.ceil(remainingMs / 60000);
    const updated = formatRelativeUpdated(lastRefreshed.toISOString());

    if (remainingMs <= 0) {
      return `Updated ${updated}. Refreshing soon`;
    }

    return `Updated ${updated}. Next refresh in about ${remainingMin} minute${
      remainingMin === 1 ? '' : 's'
    }`;
  }

  onResortSelect(resort: ResortId): void {
    if (this.favoritesMode()) {
      this.favoritesModeChange.emit(false);
    }
    if (resort !== this.selectedResort()) {
      this.resortChange.emit(resort);
    }
  }

  onParkSelect(parkId: string): void {
    if (this.favoritesMode()) {
      this.favoritesModeChange.emit(false);
    }
    if (parkId !== this.selectedParkId()) {
      this.parkChange.emit(parkId);
    }
  }

  onFavoritesToggle(): void {
    this.favoritesModeChange.emit(!this.favoritesMode());
  }

  get showHiddenLabel(): string {
    if (this.showHidden()) {
      return 'Showing hidden attractions. Tap to hide them again.';
    }

    if (this.hiddenCount() > 0) {
      return `Show ${this.hiddenCount()} hidden attraction${this.hiddenCount() === 1 ? '' : 's'}`;
    }

    return 'Show hidden attractions';
  }

  onShowHiddenToggle(): void {
    this.showHiddenChange.emit(!this.showHidden());
  }
}