import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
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
  @Input({ required: true }) closedAttractions: AttractionViewModel[] = [];
  @Input() showParkName = false;
  @Input() parkTimezone = 'America/New_York';
  @Input() sparklineTrends: Record<string, WaitTimeSnapshot[]> = {};
  @Input() sparklineLastWaits: Record<string, WaitTimeSnapshot> = {};
  @Input() hiddenIds: ReadonlySet<string> = new Set();
  @Output() favoriteToggle = new EventEmitter<string>();
  @Output() hideToggle = new EventEmitter<string>();

  sparklineTrendFor(attractionId: string): WaitTimeSnapshot[] {
    return this.sparklineTrends[attractionId] ?? [];
  }

  sparklineLastWaitFor(attractionId: string): WaitTimeSnapshot | null {
    return this.sparklineLastWaits[attractionId] ?? null;
  }

  isHidden(id: string): boolean {
    return this.hiddenIds.has(id);
  }
}