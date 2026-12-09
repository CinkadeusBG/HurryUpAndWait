import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { WaitTimeSnapshot } from '../../../../core/models/historical.models';
import { AttractionViewModel } from '../../../../core/models/theme-parks.models';
import { AttractionCardComponent } from '../attraction-card/attraction-card.component';

@Component({
    selector: 'app-closed-rides-panel',
    imports: [AttractionCardComponent],
    templateUrl: './closed-rides-panel.component.html',
    styleUrl: './closed-rides-panel.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    host: {
        style: 'display: block; min-width: 0',
    }
})
export class ClosedRidesPanelComponent {
  readonly closedAttractions = input.required<AttractionViewModel[]>();
  readonly showParkName = input(false);
  readonly parkTimezone = input('America/New_York');
  readonly sparklineTrends = input<Record<string, WaitTimeSnapshot[]>>({});
  readonly sparklineLastWaits = input<Record<string, WaitTimeSnapshot>>({});
  readonly hiddenIds = input<ReadonlySet<string>>(new Set());
  readonly favoriteToggle = output<string>();
  readonly hideToggle = output<string>();

  sparklineTrendFor(attractionId: string): WaitTimeSnapshot[] {
    return this.sparklineTrends()[attractionId] ?? [];
  }

  sparklineLastWaitFor(attractionId: string): WaitTimeSnapshot | null {
    return this.sparklineLastWaits()[attractionId] ?? null;
  }

  isHidden(id: string): boolean {
    return this.hiddenIds().has(id);
  }
}