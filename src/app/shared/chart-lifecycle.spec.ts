import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Chart } from 'chart.js/auto';
import { AttractionViewModel } from '../core/models/theme-parks.models';
import { WaitTimeSnapshot } from '../core/models/historical.models';
import { WeatherHourlyPoint } from '../core/models/weather.models';
import { BoardAvgWaitChartComponent } from '../features/info-channel/components/board-avg-wait-chart/board-avg-wait-chart.component';
import { BoardBandMixChartComponent } from '../features/info-channel/components/board-band-mix-chart/board-band-mix-chart.component';
import { BoardNetworkChartComponent } from '../features/info-channel/components/board-network-chart/board-network-chart.component';
import { BoardWaitsChartComponent } from '../features/info-channel/components/board-waits-chart/board-waits-chart.component';
import { BoardWeatherChartComponent } from '../features/info-channel/components/board-weather-chart/board-weather-chart.component';
import { WaitTrendChartComponent } from './components/wait-trend-chart/wait-trend-chart.component';

type Inputs = Record<string, unknown>;

interface ChartCase {
  name: string;
  component: Type<unknown>;
  filled: Inputs;
  changed: Inputs;
  empty: Inputs;
}

const snapshot = (timestamp: string, waitTime: number): WaitTimeSnapshot => ({
  timestamp,
  attractionId: 'ride',
  name: 'Ride',
  status: 'OPERATING',
  waitTime,
  entityType: 'ATTRACTION',
});

const hour = (time: string, temperatureF: number): WeatherHourlyPoint =>
  ({ time, temperatureF, precipProbability: 20, label: 'Clear' }) as WeatherHourlyPoint;

const ride = (name: string, waitTime: number): AttractionViewModel =>
  ({ name, waitTime }) as AttractionViewModel;

const CASES: ChartCase[] = [
  {
    name: 'board avg wait',
    component: BoardAvgWaitChartComponent,
    filled: { points: [{ label: '9a', wait: 20 }, { label: '10a', wait: 35 }] },
    changed: { points: [{ label: '9a', wait: 20 }, { label: '10a', wait: 35 }, { label: '11a', wait: 40 }] },
    empty: { points: [] },
  },
  {
    name: 'board band mix',
    component: BoardBandMixChartComponent,
    filled: { major: 2, moderate: 3, light: 1 },
    changed: { major: 4 },
    empty: { major: 0, moderate: 0, light: 0 },
  },
  {
    name: 'board network',
    component: BoardNetworkChartComponent,
    filled: { parks: [{ label: 'MK', averageWait: 40, accent: '#3b9eff', active: true }] },
    changed: { parks: [{ label: 'MK', averageWait: 45, accent: '#3b9eff', active: true }] },
    empty: { parks: [{ label: 'MK', averageWait: null, accent: '#3b9eff' }] },
  },
  {
    name: 'board waits',
    component: BoardWaitsChartComponent,
    filled: { rides: [ride('Space', 60), ride('Peter', 45)] },
    changed: { rides: [ride('Space', 70), ride('Peter', 45)] },
    empty: { rides: [] },
  },
  {
    name: 'board weather',
    component: BoardWeatherChartComponent,
    filled: { hourly: [hour('2026-12-09T14:00:00-05:00', 78), hour('2026-12-09T15:00:00-05:00', 80)] },
    changed: { timezone: 'America/Chicago' },
    empty: { hourly: [] },
  },
  {
    name: 'wait trend',
    component: WaitTrendChartComponent,
    filled: {
      entries: [snapshot('2026-12-09T14:00:00Z', 30), snapshot('2026-12-09T14:15:00Z', 40)],
    },
    changed: { palette: { line: '#ff0000', fill: '#ff000033', text: '#fff', grid: '#333' } },
    empty: { entries: [] },
  },
];

function liveCharts(): number {
  return Object.keys(Chart.instances).length;
}

async function render<T>(component: Type<T>, inputs: Inputs): Promise<ComponentFixture<T>> {
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

async function update<T>(fixture: ComponentFixture<T>, inputs: Inputs): Promise<void> {
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  await fixture.whenStable();
}

describe('chart component lifecycle', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    // jsdom has no 2D context, so Chart.js registers the chart and logs instead of drawing.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    Object.values(Chart.instances).forEach((chart) => (chart as Chart).destroy());
    vi.restoreAllMocks();
  });

  for (const testCase of CASES) {
    describe(testCase.name, () => {
      it('draws one chart once its inputs carry data', async () => {
        await render(testCase.component, testCase.filled);
        expect(liveCharts()).toBe(1);
      });

      it('replaces its chart instead of stacking a second one when an input changes', async () => {
        const fixture = await render(testCase.component, testCase.filled);
        const first = Object.values(Chart.instances)[0];

        await update(fixture, testCase.changed);

        expect(liveCharts()).toBe(1);
        expect(Object.values(Chart.instances)[0]).not.toBe(first);
      });

      it('destroys its chart with the component', async () => {
        const fixture = await render(testCase.component, testCase.filled);
        fixture.destroy();
        expect(liveCharts()).toBe(0);
      });

      it('draws nothing while its inputs are empty, and drops the chart when they empty out', async () => {
        const fixture = await render(testCase.component, testCase.empty);
        expect(liveCharts()).toBe(0);

        await update(fixture, testCase.filled);
        expect(liveCharts()).toBe(1);

        await update(fixture, testCase.empty);
        expect(liveCharts()).toBe(0);
      });
    });
  }
});
