import { Component, computed, inject, input, output } from '@angular/core';
import { AttractionViewModel } from '../../../../core/models/theme-parks.models';
import { ClockService } from '../../../../core/services/clock.service';
import {
  getRelevantShowTimes,
  isPerformanceShow,
} from '../../../../core/utils/attraction.utils';

@Component({
    selector: 'app-show-times-panel',
    templateUrl: './show-times-panel.component.html',
    styleUrl: './show-times-panel.component.scss'
})
export class ShowTimesPanelComponent {
  private readonly clock = inject(ClockService);

  readonly shows = input.required<AttractionViewModel[]>();
  readonly hiddenIds = input<ReadonlySet<string>>(new Set());
  readonly concealedCount = input(0);
  readonly hideToggle = output<string>();

  readonly showsWithTimes = computed(() => {
    const now = this.clock.now();
    return this.shows()
      .filter(
        (show) =>
          isPerformanceShow(show) &&
          getRelevantShowTimes(show.showtimes, now).length > 0
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  isHidden(id: string): boolean {
    return this.hiddenIds().has(id);
  }

  upcomingShowTimes(show: AttractionViewModel): string[] {
    return getRelevantShowTimes(show.showtimes, this.clock.now());
  }
}
