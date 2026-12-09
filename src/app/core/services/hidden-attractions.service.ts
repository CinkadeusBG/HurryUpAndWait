import { Service, Signal, signal } from '@angular/core';

const STORAGE_KEY = 'orlando-park-pulse-hidden';

@Service()
export class HiddenAttractionsService {
  private readonly hiddenState = signal<ReadonlySet<string>>(this.loadFromStorage());

  readonly hidden: Signal<ReadonlySet<string>> = this.hiddenState.asReadonly();

  isHidden(id: string): boolean {
    return this.hiddenState().has(id);
  }

  toggleHidden(id: string): void {
    const next = new Set(this.hiddenState());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.persist(next);
    this.hiddenState.set(next);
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

  private persist(hidden: ReadonlySet<string>): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...hidden]));
  }
}
