import {
  Component,
  DestroyRef,
  OnChanges,
  SimpleChanges,
  inject,
  ChangeDetectionStrategy,
  input
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ResortId } from '../../../../core/constants/park.constants';
import { ParkLlDailySnapshot } from '../../../../core/models/historical.models';
import { HistoricalDataService } from '../../../../core/services/historical-data.service';
import {
  formatIllLocalDate,
  formatOptionalIllPriceCents,
} from '../../../../core/utils/ill-display.utils';
import {
  ParkLightningLanePricing,
  hasLightningLanePricePair,
} from '../../../../core/utils/lightning-lane.utils';

interface ParkLlHistoryRow {
  localDate: string;
  dateLabel: string;
  multiPass: string | null;
  multiPassSoldOut: boolean;
  premierPass: string | null;
  premierPassSoldOut: boolean;
}

@Component({
  selector: 'app-park-ll-stats-panel',
  templateUrl: './park-ll-stats-panel.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './park-ll-stats-panel.component.scss',
})
export class ParkLlStatsPanelComponent implements OnChanges {
  private readonly historicalData = inject(HistoricalDataService);
  private readonly destroyRef = inject(DestroyRef);

  readonly parkId = input.required<string>();
  readonly resort = input.required<ResortId>();
  readonly parkLightningLanePricing = input<Record<string, ParkLightningLanePricing>>({});

  historyLoading = false;
  historyRows: ParkLlHistoryRow[] = [];

  get showPanel(): boolean {
    return this.resort() === 'wdw';
  }

  get pricing(): ParkLightningLanePricing | null {
    const entry = this.parkLightningLanePricing()[this.parkId()];
    if (!entry || !hasLightningLanePricePair(entry.multiPass, entry.premierPass)) {
      return null;
    }

    return entry;
  }

  get hasHistory(): boolean {
    return this.historyRows.length > 0;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['parkId'] || changes['resort']) {
      this.loadHistory();
    }
  }

  private loadHistory(): void {
    const parkId = this.parkId();
    if (this.resort() !== 'wdw' || !parkId) {
      this.historyRows = [];
      return;
    }

    this.historyLoading = true;
    this.historicalData
      .getParkLlHistory(parkId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((entries) => {
        this.historyRows = this.buildHistoryRows(entries);
        this.historyLoading = false;
      });
  }

  private buildHistoryRows(entries: ParkLlDailySnapshot[]): ParkLlHistoryRow[] {
    return entries.map((entry) => ({
      localDate: entry.localDate,
      dateLabel: formatIllLocalDate(entry.localDate),
      multiPass: formatOptionalIllPriceCents(entry.multiPassCents),
      multiPassSoldOut: entry.multiPassSoldOut,
      premierPass: formatOptionalIllPriceCents(entry.premierPassCents),
      premierPassSoldOut: entry.premierPassSoldOut,
    }));
  }
}