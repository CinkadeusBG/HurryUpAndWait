import { AsyncPipe } from '@angular/common';
import { Component, inject, ChangeDetectionStrategy, input, output } from '@angular/core';
import { AttractionViewModel } from '../../../../core/models/theme-parks.models';
import { ClockService } from '../../../../core/services/clock.service';
import {
  getRelevantShowTimes,
  isPerformanceShow,
} from '../../../../core/utils/attraction.utils';

@Component({
    selector: 'app-show-times-panel',
    imports: [AsyncPipe],
    templateUrl: './show-times-panel.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './show-times-panel.component.scss'
})
export class ShowTimesPanelComponent {
  private readonly clock = inject(ClockService);

  readonly tick$ = this.clock.tick$;

  readonly shows = input.required<AttractionViewModel[]>();
  readonly hiddenIds = input<ReadonlySet<string>>(new Set());
  readonly concealedCount = input(0);
  readonly hideToggle = output<string>();

  showsWithTimes(tick: number): AttractionViewModel[] {
    void tick;
    return this.shows()
      .filter(
        (show) =>
          isPerformanceShow(show) &&
          getRelevantShowTimes(show.showtimes).length > 0
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  isHidden(id: string): boolean {
    return this.hiddenIds().has(id);
  }

  upcomingShowTimes(show: AttractionViewModel, tick: number): string[] {
    void tick;
    return getRelevantShowTimes(show.showtimes);
  }
}