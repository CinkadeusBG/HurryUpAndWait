import { WaitTimeSnapshot } from '../models/historical.models';
import {
  computeDayOfWeekAverages,
  computeHourlyAverages,
  computeWaitAxisMax,
} from './chart.utils';

const TZ = 'America/New_York';

function snapshot(timestamp: string, waitTime: number | null): WaitTimeSnapshot {
  return { timestamp, waitTime, attractionId: 'a', name: 'A', status: 'OPERATING', entityType: 'ATTRACTION' };
}

// 2026-07-10 is a Friday; 02:00Z on the 11th is still Friday 10 PM in Orlando.
const entries = [
  snapshot('2026-07-10T14:00:00Z', 20),
  snapshot('2026-07-10T14:30:00Z', 31),
  snapshot('2026-07-10T14:45:00Z', null),
  snapshot('2026-07-10T15:10:00Z', 45),
  snapshot('2026-07-11T02:00:00Z', 10),
  snapshot('2026-07-11T15:00:00Z', 60),
];

describe('computeHourlyAverages', () => {
  it('buckets by park-local hour, rounds the mean, and skips missing waits', () => {
    const hours = computeHourlyAverages(entries, TZ);

    expect(hours).toHaveLength(24);
    expect(hours[9]).toEqual({ hour: 9, label: '9 AM', averageWait: null, sampleCount: 0 });
    expect(hours[10]).toEqual({ hour: 10, label: '10 AM', averageWait: 26, sampleCount: 2 });
    expect(hours[11]).toEqual({ hour: 11, label: '11 AM', averageWait: 53, sampleCount: 2 });
    expect(hours[22]).toEqual({ hour: 22, label: '10 PM', averageWait: 10, sampleCount: 1 });
  });
});

describe('computeDayOfWeekAverages', () => {
  it('buckets by park-local weekday, Sunday first', () => {
    const days = computeDayOfWeekAverages(entries, TZ);

    expect(days.map((day) => day.label)).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    expect(days[5]).toEqual({ dayIndex: 5, label: 'Fri', averageWait: 27, sampleCount: 4 });
    expect(days[6]).toEqual({ dayIndex: 6, label: 'Sat', averageWait: 60, sampleCount: 1 });
    expect(days[0]).toEqual({ dayIndex: 0, label: 'Sun', averageWait: null, sampleCount: 0 });
  });
});

describe('computeWaitAxisMax', () => {
  it('adds 5 minutes of headroom and rounds up to a 15-minute tick, at least 15', () => {
    expect(computeWaitAxisMax([])).toBe(15);
    expect(computeWaitAxisMax([40])).toBe(45);
    expect(computeWaitAxisMax([10, 41])).toBe(60);
    expect(computeWaitAxisMax([90])).toBe(105);
  });
});
