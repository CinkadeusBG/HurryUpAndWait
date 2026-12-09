import { TestBed } from '@angular/core/testing';
import { HiddenAttractionsService } from './hidden-attractions.service';

const KEY = 'orlando-park-pulse-hidden';

describe('HiddenAttractionsService storage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('loads hidden rides and writes the toggled list back as a JSON array', () => {
    localStorage.setItem(KEY, JSON.stringify(['a', 'b']));
    const service = TestBed.inject(HiddenAttractionsService);

    expect(service.isHidden('a')).toBe(true);
    service.toggleHidden('a');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['b']);
    service.toggleHidden('c');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['b', 'c']);
  });

  it('exposes the current hidden set as a signal that follows toggles', () => {
    localStorage.setItem(KEY, JSON.stringify(['a']));
    const service = TestBed.inject(HiddenAttractionsService);

    expect([...service.hidden()]).toEqual(['a']);
    service.toggleHidden('x');
    expect(service.hidden().has('x')).toBe(true);
    service.toggleHidden('a');
    expect(service.hidden().has('a')).toBe(false);
  });

  it('starts empty when nothing is saved', () => {
    expect(TestBed.inject(HiddenAttractionsService).isHidden('a')).toBe(false);
  });

  it('starts empty instead of failing when the saved value is corrupt', () => {
    localStorage.setItem(KEY, '{not json');
    expect(TestBed.inject(HiddenAttractionsService).isHidden('a')).toBe(false);
  });
});
