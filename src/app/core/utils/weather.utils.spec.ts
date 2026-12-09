import { mapWeatherCode } from './weather.utils';

describe('mapWeatherCode', () => {
  it('picks day or night icons for clear and partly cloudy skies', () => {
    expect(mapWeatherCode(0, false)).toEqual({ label: 'Clear', iconVariant: 'clear-night' });
    expect(mapWeatherCode(0, true)).toEqual({ label: 'Clear', iconVariant: 'clear-day' });
    expect(mapWeatherCode(2, true)).toEqual({
      label: 'Partly cloudy',
      iconVariant: 'partly-cloudy-day',
    });
  });

  it('maps WMO code ranges to one icon each', () => {
    expect(mapWeatherCode(48, true)).toEqual({ label: 'Foggy', iconVariant: 'fog' });
    expect(mapWeatherCode(63, true)).toEqual({ label: 'Rain', iconVariant: 'rain' });
    expect(mapWeatherCode(81, false)).toEqual({ label: 'Showers', iconVariant: 'rain' });
    expect(mapWeatherCode(96, true).iconVariant).toBe('thunder');
  });

  it('falls back to a generic label for unknown codes', () => {
    expect(mapWeatherCode(42, true)).toEqual({
      label: 'Current conditions',
      iconVariant: 'cloudy',
    });
  });
});
