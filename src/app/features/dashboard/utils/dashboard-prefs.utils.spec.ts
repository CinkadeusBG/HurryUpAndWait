import { loadDashboardPrefs, saveDashboardPref } from './dashboard-prefs.utils';

const MAGIC_KINGDOM = '75ea578a-adc8-4116-a54d-dccb60765ef9';
const UNIVERSAL_STUDIOS = 'eb3f4560-2383-4a36-9152-6b3e5ed6bc57';
const ISLANDS_OF_ADVENTURE = '267615cc-8943-4c2a-ae2c-5da728ca591f';

describe('dashboard preferences storage', () => {
  beforeEach(() => localStorage.clear());

  it('reads the four saved dashboard preferences from their keys', () => {
    localStorage.setItem('orlando-park-pulse-resort', 'universal');
    localStorage.setItem('orlando-park-pulse-park', ISLANDS_OF_ADVENTURE);
    localStorage.setItem('orlando-park-pulse-favorites-mode', 'true');
    localStorage.setItem('orlando-park-pulse-show-hidden', 'true');

    expect(loadDashboardPrefs(localStorage)).toEqual({
      resort: 'universal',
      parkId: ISLANDS_OF_ADVENTURE,
      favoritesMode: true,
      showHidden: true,
    });
  });

  it('defaults to Walt Disney World, Magic Kingdom, and both flags off when nothing is saved', () => {
    expect(loadDashboardPrefs(localStorage)).toEqual({
      resort: 'wdw',
      parkId: MAGIC_KINGDOM,
      favoritesMode: false,
      showHidden: false,
    });
  });

  it('treats any resort value other than "universal" as Walt Disney World', () => {
    for (const stored of ['UNIVERSAL', 'disney', '']) {
      localStorage.setItem('orlando-park-pulse-resort', stored);
      expect(loadDashboardPrefs(localStorage).resort).toBe('wdw');
    }
  });

  it("falls back to the saved resort's first park when the saved park id is unknown", () => {
    localStorage.setItem('orlando-park-pulse-resort', 'universal');
    localStorage.setItem('orlando-park-pulse-park', 'not-a-park');

    expect(loadDashboardPrefs(localStorage).parkId).toBe(UNIVERSAL_STUDIOS);
  });

  it('treats only the exact string "true" as on for both flags', () => {
    for (const stored of ['TRUE', '1', 'yes']) {
      localStorage.setItem('orlando-park-pulse-favorites-mode', stored);
      localStorage.setItem('orlando-park-pulse-show-hidden', stored);
      const prefs = loadDashboardPrefs(localStorage);
      expect(prefs.favoritesMode).toBe(false);
      expect(prefs.showHidden).toBe(false);
    }
  });

  it('writes each preference under its key in the existing string format', () => {
    saveDashboardPref('resort', 'universal', localStorage);
    saveDashboardPref('parkId', UNIVERSAL_STUDIOS, localStorage);
    saveDashboardPref('favoritesMode', true, localStorage);
    saveDashboardPref('showHidden', false, localStorage);

    expect(localStorage.getItem('orlando-park-pulse-resort')).toBe('universal');
    expect(localStorage.getItem('orlando-park-pulse-park')).toBe(UNIVERSAL_STUDIOS);
    expect(localStorage.getItem('orlando-park-pulse-favorites-mode')).toBe('true');
    expect(localStorage.getItem('orlando-park-pulse-show-hidden')).toBe('false');
  });
});
