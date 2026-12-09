import { LiveDataItem, ScheduleEntry } from '../models/theme-parks.models';
import { computeParkCapacityScore, isParkOpenNow } from './park-capacity.utils';

const TZ = 'America/New_York';

function ride(name: string, waitTime: number | null, status = 'OPERATING'): LiveDataItem {
  return {
    id: name,
    parkId: 'mk',
    name,
    entityType: 'ATTRACTION',
    status,
    queue: { STANDBY: { waitTime } },
    lastUpdated: '2026-07-10T16:00:00Z',
  };
}

describe('computeParkCapacityScore', () => {
  it('reports unknown when fewer than four operating rides post a wait', () => {
    const liveData = [ride('A', 30), ride('B', 40), ride('C', 50), ride('D', 60, 'DOWN'), ride('E', null)];

    expect(computeParkCapacityScore({ parkId: 'mk', liveData })).toEqual({
      parkId: 'mk',
      level: 'unknown',
      score: 50,
      confidence: 'low',
      summary: 'Not enough live standby data to estimate crowd level',
    });
  });

  it('scores a busy park from live waits alone', () => {
    const liveData = [ride('A', 20), ride('B', 45), ride('C', 60), ride('D', 75), ride('E', 90), ride('F', 35)];

    expect(computeParkCapacityScore({ parkId: 'mk', liveData })).toEqual({
      parkId: 'mk',
      level: 'high',
      score: 66,
      confidence: 'low',
      summary: 'heavy crowds right now; median posted wait about 53 minutes',
    });
  });

  it('scores a quiet park from live waits alone', () => {
    const liveData = [ride('A', 5), ride('B', 10), ride('C', 5), ride('D', 15), ride('E', null)];

    expect(computeParkCapacityScore({ parkId: 'mk', liveData })).toEqual({
      parkId: 'mk',
      level: 'low',
      score: 30,
      confidence: 'low',
      summary: 'lighter crowds right now; median posted wait about 8 minutes',
    });
  });
});

describe('isParkOpenNow', () => {
  const schedule: ScheduleEntry[] = [
    {
      date: '2026-07-10',
      type: 'OPERATING',
      openingTime: '2026-07-10T09:00:00-04:00',
      closingTime: '2026-07-10T22:00:00-04:00',
    },
  ];
  const at = (iso: string) => new Date(iso).getTime();

  it("is open between today's opening and closing time", () => {
    expect(isParkOpenNow(schedule, TZ, at('2026-07-10T16:00:00Z'))).toBe(true);
    expect(isParkOpenNow(schedule, TZ, at('2026-07-10T13:00:00Z'))).toBe(true);
  });

  it('is closed before opening and from closing time on', () => {
    expect(isParkOpenNow(schedule, TZ, at('2026-07-10T12:59:00Z'))).toBe(false);
    expect(isParkOpenNow(schedule, TZ, at('2026-07-11T02:00:00Z'))).toBe(false);
  });

  it('is closed when today has no operating row or no closing time', () => {
    expect(isParkOpenNow(schedule, TZ, at('2026-07-11T16:00:00Z'))).toBe(false);
    expect(
      isParkOpenNow([{ ...schedule[0], closingTime: undefined }], TZ, at('2026-07-10T16:00:00Z'))
    ).toBe(false);
  });
});
