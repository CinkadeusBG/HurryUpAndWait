import { IllDailySnapshot } from '../models/historical.models';
import {
  averageIllPriceCents,
  formatIllPriceCents,
  formatOptionalIllPriceCents,
  illSoldOutRate,
} from './ill-display.utils';

describe('ill-display utils', () => {
  it('rounds a cent price up to whole dollars', () => {
    expect(formatIllPriceCents(1201)).toBe('$13');
    expect(formatIllPriceCents(1200)).toBe('$12');
  });

  it('returns null for a missing or non-numeric optional price', () => {
    expect(formatOptionalIllPriceCents(null)).toBeNull();
    expect(formatOptionalIllPriceCents(undefined)).toBeNull();
    expect(formatOptionalIllPriceCents(NaN)).toBeNull();
    expect(formatOptionalIllPriceCents(1999)).toBe('$20');
  });

  it('averages prices to the nearest cent and has no average for no days', () => {
    expect(averageIllPriceCents([])).toBeNull();
    expect(
      averageIllPriceCents([{ priceCents: 1000 }, { priceCents: 1501 }] as IllDailySnapshot[])
    ).toBe(1251);
  });

  it('reports the share of sold-out days', () => {
    expect(illSoldOutRate([])).toBe(0);
    expect(
      illSoldOutRate([{ soldOut: true }, { soldOut: false }] as IllDailySnapshot[])
    ).toBe(0.5);
  });
});
