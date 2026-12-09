import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Chart } from 'chart.js/auto';
import { WaitTimeSnapshot } from '../../../core/models/historical.models';
import {
  DEFAULT_CHART_PALETTE,
  WaitChartPalette,
  buildDetailWaitTrendConfig,
  buildLineChartConfig,
  destroyChart,
  ensureWeekendChartPlugins,
  ensureWaitTrendCrosshairPlugin,
  findNearestWaitTrendIndex,
  formatTimeLabel,
  hasChartWaitValue,
  SPARKLINE_MIN_POINTS,
  waitValueForChart,
} from '../../../core/utils/chart.utils';

interface ChartHover {
  time: string;
  wait: number | null;
  x: number;
}

@Component({
  selector: 'app-wait-trend-chart',
  template: `
    <div
      class="chart-shell"
      [class.is-compact]="compact()"
      [class.is-detail]="!compact()"
      [class.is-large]="large()"
      [class.is-empty]="!hasData()"
      [class.is-hovering]="!!hover()"
      (mouseleave)="onChartLeave()"
    >
      <canvas #canvas></canvas>
      @if (hover(); as hover) {
        <div class="hover-readout" [style.left.px]="hover.x">
          <span class="hover-time">{{ hover.time }}</span>
          @if (hover.wait !== null) {
            <span class="hover-wait">{{ hover.wait }}m</span>
          }
        </div>
      }
      @if (!hasData()) {
        <span class="empty-label">No trend yet</span>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .chart-shell {
        position: relative;
        width: 100%;
        height: 5.5rem;
      }

      .chart-shell.is-compact {
        height: 3.25rem;
      }

      .chart-shell.is-large {
        height: 22rem;
      }

      @media (max-width: 640px) {
        .chart-shell.is-large {
          height: 16rem;
        }
      }

      .chart-shell.is-empty canvas {
        opacity: 0.15;
      }

      .empty-label {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        font-size: 0.68rem;
        color: var(--text-muted);
        pointer-events: none;
      }

      .hover-readout {
        position: absolute;
        top: 0.1rem;
        transform: translateX(-50%);
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        padding: 0.1rem 0.38rem;
        border-radius: var(--radius-pill);
        font-size: 0.62rem;
        font-weight: 700;
        line-height: 1.2;
        color: #e2e8f0;
        background: rgba(15, 23, 42, 0.92);
        border: 1px solid rgba(148, 163, 184, 0.35);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
        pointer-events: none;
        white-space: nowrap;
        z-index: 2;
      }

      .chart-shell.is-detail .hover-readout {
        top: 0.35rem;
        padding: 0.18rem 0.5rem;
        font-size: 0.72rem;
      }

      .hover-wait {
        color: var(--accent-primary);
      }

      .chart-shell.is-hovering canvas {
        cursor: crosshair;
      }

      canvas {
        width: 100% !important;
        height: 100% !important;
      }
    `,
  ],
})
export class WaitTrendChartComponent {
  readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  readonly entries = input.required<WaitTimeSnapshot[]>();
  readonly timeZone = input('America/New_York');
  readonly compact = input(false);
  readonly large = input(false);
  readonly palette = input<WaitChartPalette>(DEFAULT_CHART_PALETTE);

  private readonly chartEntries = computed(() =>
    this.entries()
      .filter((entry) => hasChartWaitValue(entry))
      .sort(
        (left, right) =>
          new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime()
      )
  );
  protected readonly hasData = computed(
    () => this.chartEntries().length >= (this.compact() ? SPARKLINE_MIN_POINTS : 2)
  );
  protected readonly hover = signal<ChartHover | null>(null);

  private chart: Chart<'line'> | null = null;

  constructor() {
    afterRenderEffect((onCleanup) => {
      this.hover.set(null);
      const chart = this.draw();
      this.chart = chart;
      onCleanup(() => {
        destroyChart(chart);
        this.chart = null;
      });
    });
  }

  onChartLeave(): void {
    this.hover.set(null);
    this.chart?.setActiveElements([]);
    this.chart?.draw();
  }

  private draw(): Chart<'line'> | null {
    if (!this.hasData()) {
      return null;
    }
    const entries = this.chartEntries();

    ensureWaitTrendCrosshairPlugin();
    ensureWeekendChartPlugins();

    if (!this.compact()) {
      const config = buildDetailWaitTrendConfig(
        entries,
        this.timeZone(),
        this.palette()
      );
      config.options = {
        ...config.options,
        onHover: (_event, elements, chart) => {
          this.handleChartHover(_event, elements, chart);
        },
      };
      return new Chart(this.canvasRef().nativeElement, config);
    }

    const labels = entries.map((entry) =>
      formatTimeLabel(entry.timestamp, this.timeZone())
    );
    const values = entries.map((entry) => waitValueForChart(entry.waitTime));

    return new Chart(
      this.canvasRef().nativeElement,
      buildLineChartConfig(labels, values, this.palette(), {
        interaction: {
          mode: 'nearest' as const,
          intersect: false,
          axis: 'x' as const,
        },
        onHover: (_event, elements, chart) => {
          this.handleChartHover(_event, elements, chart);
        },
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false },
        },
        scales: {
          x: { display: false },
          y: { display: false },
        },
      })
    );
  }

  private handleChartHover(
    event: { x?: number | null; y?: number | null },
    elements: { index: number }[],
    chart: Chart
  ): void {
    const lineChart = chart as Chart<'line'>;
    let index = elements[0]?.index ?? -1;

    if (index < 0 && !this.compact() && event.x != null && event.y != null) {
      const { left, right, top, bottom } = lineChart.chartArea;
      if (event.x >= left && event.x <= right && event.y >= top && event.y <= bottom) {
        index = findNearestWaitTrendIndex(lineChart, event.x);
      }
    }

    if (index < 0) {
      this.hover.set(null);
      lineChart.setActiveElements([]);
      lineChart.draw();
      return;
    }

    lineChart.setActiveElements([{ datasetIndex: 0, index }]);
    this.updateHover(index);
    lineChart.draw();
  }

  private updateHover(index: number): void {
    const entry = this.chartEntries()[index];
    const chart = this.chart;
    if (!entry || !chart) {
      this.hover.set(null);
      return;
    }

    const point = chart.getDatasetMeta(0).data[index];
    if (!point) {
      this.hover.set(null);
      return;
    }

    const canvas = this.canvasRef().nativeElement;
    const scale = canvas.getBoundingClientRect().width / chart.width;
    const displayX = point.x * scale;
    const edgePadding = this.compact() ? 34 : 42;
    this.hover.set({
      time: formatTimeLabel(entry.timestamp, this.timeZone()),
      wait: entry.waitTime,
      x: Math.max(edgePadding, Math.min(displayX, canvas.clientWidth - edgePadding)),
    });
  }
}