import { LiveDataItem, ScheduleEntry, SchedulePurchase } from '../models/theme-parks.models';
import { getParkLightningLanePricing, isIndividualLightningLaneRide } from './lightning-lane.utils';

const TZ = 'America/New_York';

function purchase(id: string, amount: number, available: boolean): SchedulePurchase {
  return {
    id,
    name: id,
    type: 'PACKAGE',
    price: { amount, currency: 'USD', formatted: `$${(amount / 100).toFixed(2)}` },
    available,
  };
}

describe('getParkLightningLanePricing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-10T16:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads today's Multi Pass and Premier Pass prices, rounded up, with sold-out flags", () => {
    const schedule: ScheduleEntry[] = [
      { date: '2026-07-09', type: 'OPERATING', purchases: [purchase('lightninglanemultipass_mk', 1500, true)] },
      {
        date: '2026-07-10',
        type: 'OPERATING',
        purchases: [
          purchase('lightninglanemultipass_mk', 2901, true),
          purchase('premierpass_mk', 43900, false),
        ],
      },
    ];

    expect(getParkLightningLanePricing(schedule, TZ)).toEqual({
      multiPass: '$30',
      premierPass: '$439',
      multiPassSoldOut: false,
      premierPassSoldOut: true,
    });
  });

  it("has no prices when today's operating row is missing", () => {
    const schedule: ScheduleEntry[] = [
      { date: '2026-07-11', type: 'OPERATING', purchases: [purchase('premierpass_mk', 43900, true)] },
    ];

    expect(getParkLightningLanePricing(schedule, TZ)).toEqual({
      multiPass: null,
      premierPass: null,
      multiPassSoldOut: false,
      premierPassSoldOut: false,
    });
  });
});

describe('isIndividualLightningLaneRide', () => {
  it('is true when the live queue sells a paid return time', () => {
    const item = { queue: { PAID_RETURN_TIME: { state: 'AVAILABLE' } } } as LiveDataItem;
    expect(isIndividualLightningLaneRide(item)).toBe(true);
  });

  it("is true when the ride's Disney id has a schedule purchase", () => {
    const item = { externalId: '80010208;entityType=Attraction' } as LiveDataItem;
    const purchases = new Map([['80010208', purchase('lightninglane_80010208', 1800, true)]]);
    expect(isIndividualLightningLaneRide(item, purchases)).toBe(true);
  });

  it('is false with neither signal', () => {
    expect(isIndividualLightningLaneRide({ externalId: '80010208' } as LiveDataItem)).toBe(false);
    expect(isIndividualLightningLaneRide({} as LiveDataItem)).toBe(false);
  });
});
