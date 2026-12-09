import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { AttractionViewModel } from '../../../../core/models/theme-parks.models';
import {
  ParkCapacityScore,
  capacityLevelShortLabel,
} from '../../../../core/utils/park-capacity.utils';

interface QuickStat {
  label: string;
  value: string;
  hint?: string;
  icon: string;
  tone: string;
}

@Component({
  selector: 'app-quick-stats-panel',
  templateUrl: './quick-stats-panel.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './quick-stats-panel.component.scss',
})
export class QuickStatsPanelComponent {
  readonly openAttractions = input.required<AttractionViewModel[]>();
  readonly closedCount = input.required<number>();
  readonly parkCapacityScore = input<ParkCapacityScore | null>(null);
  readonly parkIsOpen = input(false);

  get stats(): QuickStat[] {
    const rides = this.openAttractions().filter((item) => item.entityType === 'ATTRACTION');
    const operatingRides = rides.filter((item) => item.displayStatus === 'Open');
    const waits = operatingRides
      .map((item) => item.waitTime)
      .filter((wait): wait is number => wait !== null);

    const avgWait =
      waits.length > 0
        ? Math.round(waits.reduce((sum, wait) => sum + wait, 0) / waits.length)
        : null;

    const longest = waits.length > 0 ? Math.max(...waits) : null;
    const shortest = waits.length > 0 ? Math.min(...waits) : null;
    const under15 = waits.filter((wait) => wait < 15).length;

    return [
      this.projectedCrowdStat,
      {
        label: 'Open attractions',
        value: `${operatingRides.length}`,
        icon: 'pi pi-check-circle',
        tone: 'tone-open',
      },
      {
        label: 'Down rides',
        value: `${rides.length - operatingRides.length}`,
        icon: 'pi pi-exclamation-triangle',
        tone: 'tone-down',
      },
      {
        label: 'Closed / unavailable',
        value: `${this.closedCount()}`,
        icon: 'pi pi-lock',
        tone: 'tone-closed',
      },
      {
        label: 'Average wait',
        value: avgWait !== null ? `${avgWait} min` : '—',
        icon: 'pi pi-chart-line',
        tone: 'tone-wait',
      },
      {
        label: 'Shortest wait',
        value: shortest !== null ? `${shortest} min` : '—',
        icon: 'pi pi-arrow-down',
        tone: 'tone-short',
      },
      {
        label: 'Longest wait',
        value: longest !== null ? `${longest} min` : '—',
        icon: 'pi pi-arrow-up',
        tone: 'tone-long',
      },
      {
        label: 'Under 15 min',
        value: `${under15}`,
        hint: 'rides with posted waits',
        icon: 'pi pi-bolt',
        tone: 'tone-fast',
      },
    ];
  }

  private get projectedCrowdStat(): QuickStat {
    if (!this.parkIsOpen()) {
      return {
        label: 'Projected crowd',
        value: 'Closed',
        icon: 'pi pi-users',
        tone: 'tone-closed',
      };
    }

    const score = this.parkCapacityScore();
    if (!score) {
      return {
        label: 'Projected crowd',
        value: '—',
        icon: 'pi pi-users',
        tone: 'tone-crowd-unknown',
      };
    }

    return {
      label: 'Projected crowd',
      value: capacityLevelShortLabel(score.level),
      hint: score.summary,
      icon: 'pi pi-users',
      tone: this.crowdToneForLevel(score.level),
    };
  }

  private crowdToneForLevel(level: ParkCapacityScore['level']): string {
    switch (level) {
      case 'low':
        return 'tone-crowd-low';
      case 'moderate':
        return 'tone-crowd-moderate';
      case 'high':
        return 'tone-crowd-high';
      default:
        return 'tone-crowd-unknown';
    }
  }
}