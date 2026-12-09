import { WaitTimeSnapshot } from '../../../core/models/historical.models';
import {
  AllParksDashboardState,
  ParkLiveBundle,
} from '../../../core/models/theme-parks.models';
import { getStandbyWait } from '../../../core/utils/attraction.utils';

export type WaitTrend = 'up' | 'down';

/**
 * Live Wait Times carets. Each dated live poll is compared against the waits
 * from the poll before it; Turso last-known waits stand in for "the poll before"
 * until the board has seen one of its own.
 */
export interface WaitTrendState {
  readonly baseline: ReadonlyMap<string, number | null>;
  readonly lastRefreshMs: number | null;
  readonly seeded: boolean;
  readonly parks: readonly ParkLiveBundle[];
  readonly trends: Readonly<Record<string, WaitTrend>>;
}

export type WaitTrendEvent =
  | { kind: 'live'; state: AllParksDashboardState }
  | { kind: 'lastKnown'; waits: Record<string, WaitTimeSnapshot> };

export const INITIAL_WAIT_TREND_STATE: WaitTrendState = {
  baseline: new Map(),
  lastRefreshMs: null,
  seeded: false,
  parks: [],
  trends: {},
};

export function reduceWaitTrends(
  state: WaitTrendState,
  event: WaitTrendEvent
): WaitTrendState {
  return event.kind === 'live'
    ? applyLivePoll(state, event.state)
    : applyLastKnown(state, event.waits);
}

function applyLivePoll(
  state: WaitTrendState,
  live: AllParksDashboardState
): WaitTrendState {
  const parks = live.parks;
  const refreshMs = live.lastRefreshed?.getTime() ?? null;
  if (refreshMs === null || refreshMs === state.lastRefreshMs) {
    return { ...state, parks };
  }

  const baseline = new Map(state.baseline);
  for (const item of operatingAttractions(parks)) {
    baseline.set(item.id, getStandbyWait(item));
  }

  return {
    ...state,
    parks,
    baseline,
    lastRefreshMs: refreshMs,
    trends: compareAgainst(state.baseline, parks),
  };
}

function applyLastKnown(
  state: WaitTrendState,
  waits: Record<string, WaitTimeSnapshot>
): WaitTrendState {
  if (state.seeded) {
    return state;
  }

  const history = new Map<string, number>();
  for (const [attractionId, snapshot] of Object.entries(waits)) {
    if (snapshot.waitTime !== null && Number.isFinite(snapshot.waitTime)) {
      history.set(attractionId, snapshot.waitTime);
    }
  }

  // A poll the board already compared keeps its own baseline; last-known waits
  // only colour the carets until the next poll.
  if (history.size && state.parks.length && state.lastRefreshMs !== null) {
    return { ...state, seeded: true, trends: compareAgainst(history, state.parks) };
  }

  const baseline = new Map(state.baseline);
  for (const [id, wait] of history) {
    baseline.set(id, wait);
  }

  return {
    ...state,
    seeded: true,
    baseline,
    trends:
      history.size && state.parks.length
        ? compareAgainst(baseline, state.parks)
        : state.trends,
  };
}

function compareAgainst(
  baseline: ReadonlyMap<string, number | null>,
  parks: readonly ParkLiveBundle[]
): Record<string, WaitTrend> {
  const trends: Record<string, WaitTrend> = {};
  if (!baseline.size) {
    return trends;
  }

  for (const item of operatingAttractions(parks)) {
    const wait = getStandbyWait(item);
    const previous = baseline.get(item.id);
    if (wait === null || previous === undefined || previous === null) {
      continue;
    }
    if (wait > previous) {
      trends[item.id] = 'up';
    } else if (wait < previous) {
      trends[item.id] = 'down';
    }
  }

  return trends;
}

function* operatingAttractions(parks: readonly ParkLiveBundle[]) {
  for (const park of parks) {
    for (const item of park.liveData) {
      if (item.entityType === 'ATTRACTION' && item.status === 'OPERATING') {
        yield item;
      }
    }
  }
}
