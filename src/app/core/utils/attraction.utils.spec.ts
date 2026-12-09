import { AttractionViewModel, LiveDataItem, Showtime } from '../models/theme-parks.models';
import {
  filterAttractions,
  formatRelativeUpdated,
  formatWaitTime,
  getRelevantShowTimes,
  getStandbyWait,
  getWaitTimeClass,
  mapDisplayStatus,
  sortAttractions,
} from './attraction.utils';

function attraction(overrides: Partial<AttractionViewModel>): AttractionViewModel {
  return {
    id: overrides.name ?? 'id',
    name: 'Unnamed',
    entityType: 'ATTRACTION',
    status: 'OPERATING',
    waitTime: null,
    displayStatus: 'Open',
    area: null,
    attractionType: null,
    lastUpdated: '2026-07-10T16:00:00Z',
    showtimes: [],
    operatingHours: [],
    isFavorite: false,
    ...overrides,
  };
}

const spaceMountain = attraction({ name: 'Space Mountain', waitTime: 45, area: 'Tomorrowland' });
const astroOrbiter = attraction({ name: 'Astro Orbiter', waitTime: 10, area: 'Tomorrowland' });
const bigThunder = attraction({
  name: 'Big Thunder',
  status: 'DOWN',
  displayStatus: 'Down',
  area: 'Frontierland',
});
const hauntedMansion = attraction({ name: 'Haunted Mansion', area: 'Liberty Square' });
const countryBears = attraction({
  name: 'Country Bears',
  entityType: 'SHOW',
  area: 'Frontierland',
  showtimes: [
    { type: 'Performance Time', startTime: '2026-07-10T17:00:00Z', endTime: '2026-07-10T17:20:00Z' },
  ],
});
const meetMickey = attraction({
  name: 'Meet Mickey',
  entityType: 'SHOW',
  waitTime: 25,
  area: 'Main Street',
  operatingHours: [
    { type: 'Operating', startTime: '2026-07-10T13:00:00Z', endTime: '2026-07-10T23:00:00Z' },
  ],
});

const park = [countryBears, spaceMountain, bigThunder, astroOrbiter, hauntedMansion];
const names = (items: AttractionViewModel[]) => items.map((item) => item.name);

describe('wait display', () => {
  it('colors waits by the 15/30/60 thresholds, with walk-on and closed cases', () => {
    expect(getWaitTimeClass(null, false)).toBe('wait-muted');
    expect(getWaitTimeClass(null, true)).toBe('wait-walkon');
    expect([15, 16, 30, 31, 60, 61].map((wait) => getWaitTimeClass(wait, true))).toEqual([
      'wait-low',
      'wait-medium',
      'wait-medium',
      'wait-high',
      'wait-high',
      'wait-extreme',
    ]);
  });

  it('formats waits as minutes, Walk-on, or a dash when closed', () => {
    expect(formatWaitTime(45, false)).toBe('—');
    expect(formatWaitTime(null, true)).toBe('Walk-on');
    expect(formatWaitTime(45, true)).toBe('45');
  });

  it('maps live statuses to display statuses', () => {
    expect(mapDisplayStatus('OPERATING')).toBe('Open');
    expect(mapDisplayStatus('DOWN')).toBe('Down');
    expect(mapDisplayStatus('REFURBISHMENT')).toBe('Refurbishment');
    expect(mapDisplayStatus('CLOSED')).toBe('Closed');
    expect(mapDisplayStatus('SOMETHING_NEW')).toBe('Closed');
  });

  it('reads the standby wait, treating a missing queue as no wait', () => {
    expect(getStandbyWait({ queue: { STANDBY: { waitTime: null } } } as LiveDataItem)).toBeNull();
    expect(getStandbyWait({} as LiveDataItem)).toBeNull();
    expect(getStandbyWait({ queue: { STANDBY: { waitTime: 0 } } } as LiveDataItem)).toBe(0);
  });
});

describe('sortAttractions', () => {
  it('shortest wait: open rides by wait (walk-ons last), then down rides, then shows', () => {
    expect(names(sortAttractions(park, 'shortest-wait'))).toEqual([
      'Astro Orbiter',
      'Space Mountain',
      'Haunted Mansion',
      'Big Thunder',
      'Country Bears',
    ]);
  });

  it('longest wait: open rides by wait descending, then down rides, then shows', () => {
    expect(names(sortAttractions(park, 'longest-wait'))).toEqual([
      'Space Mountain',
      'Astro Orbiter',
      'Haunted Mansion',
      'Big Thunder',
      'Country Bears',
    ]);
  });

  it('alphabetical: open rides A-Z, then down rides, then shows', () => {
    expect(names(sortAttractions(park, 'alphabetical'))).toEqual([
      'Astro Orbiter',
      'Haunted Mansion',
      'Space Mountain',
      'Big Thunder',
      'Country Bears',
    ]);
  });

  it('sorts a character meet with a posted wait among the rides', () => {
    expect(names(sortAttractions([countryBears, meetMickey, spaceMountain], 'shortest-wait'))).toEqual([
      'Meet Mickey',
      'Space Mountain',
      'Country Bears',
    ]);
  });

  it('does not reorder the input array', () => {
    const input = [...park];
    sortAttractions(input, 'alphabetical');
    expect(names(input)).toEqual(names(park));
  });
});

describe('filterAttractions', () => {
  it('matches the search against name or area, ignoring case and spaces', () => {
    expect(names(filterAttractions(park, ' MOUNT ', 'all', 'all'))).toEqual(['Space Mountain']);
    expect(names(filterAttractions(park, 'frontier', 'all', 'all'))).toEqual([
      'Country Bears',
      'Big Thunder',
    ]);
  });

  it('rides keeps rides and character meets with a wait; shows keeps performances', () => {
    expect(names(filterAttractions([...park, meetMickey], '', 'rides', 'all'))).toEqual([
      'Space Mountain',
      'Big Thunder',
      'Astro Orbiter',
      'Haunted Mansion',
      'Meet Mickey',
    ]);
    expect(names(filterAttractions([...park, meetMickey], '', 'shows', 'all'))).toEqual([
      'Country Bears',
    ]);
  });

  it('wait ranges apply only to open rides, counting a walk-on as 0', () => {
    expect(names(filterAttractions(park, '', 'all', 'under-15'))).toEqual([
      'Country Bears',
      'Big Thunder',
      'Astro Orbiter',
      'Haunted Mansion',
    ]);
    expect(names(filterAttractions(park, '', 'all', '30-60'))).toEqual([
      'Country Bears',
      'Space Mountain',
      'Big Thunder',
    ]);
  });
});

describe('time labels', () => {
  const now = new Date('2026-07-10T16:00:00Z').getTime();

  it('lists show times from now on, soonest first, in park time', () => {
    const showtimes: Showtime[] = [
      { type: 'Performance Time', startTime: '2026-07-10T15:00:00Z', endTime: '' },
      { type: 'Performance Time', startTime: '2026-07-10T22:15:00Z', endTime: '' },
      { type: 'Performance Time', startTime: '2026-07-10T16:00:00Z', endTime: '' },
      { type: 'Performance Time', startTime: '2026-07-10T17:30:00Z', endTime: '' },
    ];
    expect(getRelevantShowTimes(showtimes, now)).toEqual(['12:00p', '1:30p', '6:15p']);
  });

  it('describes how long ago data was updated', () => {
    const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    expect(formatRelativeUpdated(ago(4), now)).toBe('just now');
    expect(formatRelativeUpdated(ago(-10), now)).toBe('just now');
    expect(formatRelativeUpdated(ago(5), now)).toBe('5 minutes ago');
    expect(formatRelativeUpdated(ago(60), now)).toBe('1 hour ago');
    expect(formatRelativeUpdated(ago(150), now)).toBe('2 hours ago');
    expect(formatRelativeUpdated(ago(24 * 60), now)).toBe('1 day ago');
    expect(formatRelativeUpdated(ago(3 * 24 * 60), now)).toBe('3 days ago');
  });
});
