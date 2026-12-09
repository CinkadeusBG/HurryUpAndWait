import { Service, Signal, signal } from '@angular/core';

const STORAGE_KEY = 'orlando-park-pulse-favorites';

@Service()
export class FavoritesService {
  private readonly favoritesState = signal<ReadonlySet<string>>(this.loadFromStorage());

  readonly favorites: Signal<ReadonlySet<string>> = this.favoritesState.asReadonly();

  isFavorite(id: string): boolean {
    return this.favoritesState().has(id);
  }

  toggleFavorite(id: string): void {
    const next = new Set(this.favoritesState());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.persist(next);
    this.favoritesState.set(next);
  }

  private loadFromStorage(): ReadonlySet<string> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return new Set();
      }
      const parsed = JSON.parse(raw) as string[];
      return new Set(parsed);
    } catch {
      return new Set();
    }
  }

  private persist(favorites: ReadonlySet<string>): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...favorites]));
  }
}
