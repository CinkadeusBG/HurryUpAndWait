import { TestBed } from '@angular/core/testing';
import { BoardSettingsService, clampRotationMs } from './board-settings.service';

const KEY = 'orlando-park-pulse-board-rotation-ms';

describe('clampRotationMs', () => {
  it('keeps rotation between 15 s and 120 s, defaulting to 40 s for non-numbers', () => {
    expect(clampRotationMs(NaN)).toBe(40_000);
    expect(clampRotationMs(1_000)).toBe(15_000);
    expect(clampRotationMs(999_999)).toBe(120_000);
    expect(clampRotationMs(30_400.6)).toBe(30_401);
  });
});

describe('BoardSettingsService storage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('loads a saved rotation in milliseconds', () => {
    localStorage.setItem(KEY, '60000');
    expect(TestBed.inject(BoardSettingsService).rotationMs()).toBe(60_000);
  });

  it('uses 40 s when nothing or garbage is saved, and clamps an out-of-range value', () => {
    expect(TestBed.inject(BoardSettingsService).rotationMs()).toBe(40_000);

    TestBed.resetTestingModule();
    localStorage.setItem(KEY, 'fast');
    expect(TestBed.inject(BoardSettingsService).rotationMs()).toBe(40_000);

    TestBed.resetTestingModule();
    localStorage.setItem(KEY, '500000');
    expect(TestBed.inject(BoardSettingsService).rotationMs()).toBe(120_000);
  });

  it('saves the clamped value as a plain number string', () => {
    const service = TestBed.inject(BoardSettingsService);
    service.setRotationMs(5_000);

    expect(localStorage.getItem(KEY)).toBe('15000');
    expect(service.rotationMs()).toBe(15_000);
  });
});
