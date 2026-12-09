import { WaitTimeSnapshot } from '../../../core/models/historical.models';
import {
  AllParksDashboardState,
  LiveDataItem,
  ParkLiveBundle,
} from '../../../core/models/theme-parks.models';
import {
  INITIAL_WAIT_TREND_STATE,
  WaitTrendEvent,
  WaitTrendState,
  reduceWaitTrends,
} from './wait-trends.utils';

const ride = (
  id: string,
  wait: number | null,
  overrides: Partial<LiveDataItem> = {}
): LiveDataItem => ({
  id,
  name: id,
  entityType: 'ATTRACTION',
  parkId: 'mk',
  status: 'OPERATING',
  queue: { STANDBY: { waitTime: wait } },
  lastUpdated: '2026-12-09T15:00:00Z',
  ...overrides,
}) as LiveDataItem;

const park = (liveData: LiveDataItem[]): ParkLiveBundle => ({
  parkId: 'mk',
  parkName: 'Magic Kingdom',
  parkShortName: 'Magic Kingdom',
  resort: 'wdw',
  timezone: 'America/New_York',
  liveData,
  schedule: [],
  areaMap: {},
  entityMetadata: {},
});

const live = (refreshedAt: string | null, liveData: LiveDataItem[]): WaitTrendEvent => ({
  kind: 'live',
  state: {
    loading: false,
    error: null,
    lastRefreshed: refreshedAt ? new Date(refreshedAt) : null,
    parks: [park(liveData)],
  } satisfies AllParksDashboardState,
});

const lastKnown = (waits: Record<string, number | null>): WaitTrendEvent => ({
  kind: 'lastKnown',
  waits: Object.fromEntries(
    Object.entries(waits).map(([id, waitTime]) => [
      id,
      { timestamp: '2026-12-09T14:00:00Z', attractionId: id, name: id, status: 'OPERATING', waitTime, entityType: 'ATTRACTION' } satisfies WaitTimeSnapshot,
    ])
  ),
});

const run = (...events: WaitTrendEvent[]): WaitTrendState =>
  events.reduce(reduceWaitTrends, INITIAL_WAIT_TREND_STATE);

describe('reduceWaitTrends', () => {
  it('marks rides up or down against the previous live poll and skips unchanged waits', () => {
    const state = run(
      live('2026-12-09T15:00:00Z', [ride('a', 30), ride('b', 40), ride('c', 20)]),
      live('2026-12-09T15:05:00Z', [ride('a', 35), ride('b', 30), ride('c', 20)])
    );
    expect(state.trends).toEqual({ a: 'up', b: 'down' });
  });

  it('has no carets after the first poll when nothing came before it', () => {
    expect(run(live('2026-12-09T15:00:00Z', [ride('a', 30)])).trends).toEqual({});
  });

  it('keeps the carets when the same poll is seen again, and ignores polls without a refresh time', () => {
    const settled = run(
      live('2026-12-09T15:00:00Z', [ride('a', 30)]),
      live('2026-12-09T15:05:00Z', [ride('a', 45)])
    );
    const repeated = reduceWaitTrends(settled, live('2026-12-09T15:05:00Z', [ride('a', 10)]));
    const undated = reduceWaitTrends(repeated, live(null, [ride('a', 5)]));

    expect(repeated.trends).toEqual({ a: 'up' });
    expect(undated.trends).toEqual({ a: 'up' });
  });

  it('only compares operating attractions that post a standby wait', () => {
    const state = run(
      live('2026-12-09T15:00:00Z', [
        ride('show', 10, { entityType: 'SHOW' }),
        ride('down', 10, { status: 'DOWN' }),
        ride('nowait', 10),
      ]),
      live('2026-12-09T15:05:00Z', [
        ride('show', 20, { entityType: 'SHOW' }),
        ride('down', 20, { status: 'DOWN' }),
        ride('nowait', null),
      ])
    );
    expect(state.trends).toEqual({});
  });

  it('compares the first live poll against last-known waits that arrive before it', () => {
    const state = run(
      lastKnown({ a: 20, b: 50, gone: null }),
      live('2026-12-09T15:00:00Z', [ride('a', 30), ride('b', 40)])
    );
    expect(state.trends).toEqual({ a: 'up', b: 'down' });
  });

  it('shows carets against last-known waits that arrive after a poll, then goes back to poll-to-poll', () => {
    const afterSeed = run(
      live('2026-12-09T15:00:00Z', [ride('a', 30), ride('b', 40)]),
      lastKnown({ a: 20, b: 50 })
    );
    expect(afterSeed.trends).toEqual({ a: 'up', b: 'down' });

    const nextPoll = reduceWaitTrends(
      afterSeed,
      live('2026-12-09T15:05:00Z', [ride('a', 25), ride('b', 40)])
    );
    expect(nextPoll.trends).toEqual({ a: 'down' });
  });

  it('seeds from last-known waits only once', () => {
    const state = run(
      live('2026-12-09T15:00:00Z', [ride('a', 30)]),
      lastKnown({ a: 20 }),
      lastKnown({ a: 90 })
    );
    expect(state.trends).toEqual({ a: 'up' });
  });

  it('seeds the baseline when live parks are present but no dated poll has been compared yet', () => {
    const state = run(
      live(null, [ride('a', 30)]),
      lastKnown({ a: 45 })
    );
    expect(state.trends).toEqual({ a: 'down' });
  });
});
