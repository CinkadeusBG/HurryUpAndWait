import { classifyWaitBand } from './board-data.utils';

describe('classifyWaitBand', () => {
  it('puts 30 minutes and under in light, 31-60 in moderate, over 60 in major', () => {
    expect([null, 30, 31, 60, 61].map(classifyWaitBand)).toEqual([
      'light',
      'light',
      'moderate',
      'moderate',
      'major',
    ]);
  });
});
