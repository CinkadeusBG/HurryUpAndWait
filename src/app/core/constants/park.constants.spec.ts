import { PARKS } from './park.constants';

describe('park hero images', () => {
  it('gives each park its own hero image under assets/parks', () => {
    expect(Object.fromEntries(PARKS.map((park) => [park.shortName, park.heroImage]))).toEqual({
      'Magic Kingdom': 'assets/parks/magic-kingdom.webp',
      EPCOT: 'assets/parks/epcot.webp',
      'Hollywood Studios': 'assets/parks/hollywood-studios.webp',
      'Animal Kingdom': 'assets/parks/animal-kingdom.webp',
      Studios: 'assets/parks/universal-studios.webp',
      'Islands of Adventure': 'assets/parks/islands-of-adventure.webp',
      'Epic Universe': 'assets/parks/epic-universe.webp',
    });
  });
});
