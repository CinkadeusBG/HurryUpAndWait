import { TestBed } from '@angular/core/testing';
import { FavoritesService } from './favorites.service';

const KEY = 'orlando-park-pulse-favorites';

describe('FavoritesService storage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('loads saved favorites and writes the toggled list back as a JSON array', () => {
    localStorage.setItem(KEY, JSON.stringify(['a', 'b']));
    const service = TestBed.inject(FavoritesService);

    expect(service.isFavorite('a')).toBe(true);
    service.toggleFavorite('a');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['b']);
    service.toggleFavorite('c');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['b', 'c']);
  });

  it('exposes the current favorites as a signal that follows toggles', () => {
    localStorage.setItem(KEY, JSON.stringify(['a']));
    const service = TestBed.inject(FavoritesService);

    expect([...service.favorites()]).toEqual(['a']);
    service.toggleFavorite('x');
    expect(service.favorites().has('x')).toBe(true);
    service.toggleFavorite('a');
    expect(service.favorites().has('a')).toBe(false);
  });

  it('starts empty when nothing is saved', () => {
    expect(TestBed.inject(FavoritesService).isFavorite('a')).toBe(false);
  });

  it('starts empty instead of failing when the saved value is corrupt', () => {
    localStorage.setItem(KEY, '{not json');
    expect(TestBed.inject(FavoritesService).isFavorite('a')).toBe(false);
  });
});
