import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { map, of, startWith, switchMap } from 'rxjs';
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

interface ParkLlHistoryState {
  loading: boolean;
  rows: ParkLlHistoryRow[];
}

@Component({
  selector: 'app-park-ll-stats-panel',
  templateUrl: './park-ll-stats-panel.component.html',
  styleUrl: './park-ll-stats-panel.component.scss',
})
export class ParkLlStatsPanelComponent {
  private readonly historicalData = inject(HistoricalDataService);

  readonly parkId = input.required<string>();
  readonly resort = input.required<ResortId>();
  readonly parkLightningLanePricing = input<Record<string, ParkLightningLanePricing>>({});

  private readonly history = toSignal(
    toObservable(computed(() => ({ parkId: this.parkId(), resort: this.resort() }))).pipe(
      switchMap(({ parkId, resort }) => {
        if (resort !== 'wdw' || !parkId) {
          return of<ParkLlHistoryState>({ loading: false, rows: [] });
        }
        return this.historicalData.getParkLlHistory(parkId).pipe(
          map((entries): ParkLlHistoryState => ({
            loading: false,
            rows: this.buildHistoryRows(entries),
          })),
          startWith<ParkLlHistoryState>({ loading: true, rows: [] })
        );
      })
    ),
    { initialValue: { loading: false, rows: [] } }
  );

  readonly historyLoading = computed(() => this.history().loading);
  readonly historyRows = computed(() => this.history().rows);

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
    return this.historyRows().length > 0;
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