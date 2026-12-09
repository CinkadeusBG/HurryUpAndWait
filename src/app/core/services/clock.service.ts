import { Service, Signal, computed } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, interval, map, shareReplay, startWith } from 'rxjs';
import { UI_TICK_INTERVAL_MS } from '../constants/park.constants';

/** Emits an incrementing tick so time-sensitive UI can refresh without reloading. */
@Service()
export class ClockService {
  readonly tick$: Observable<number> = interval(UI_TICK_INTERVAL_MS).pipe(
    map((tick) => tick + 1),
    startWith(1),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  readonly tick: Signal<number> = toSignal(this.tick$, { requireSync: true });

  /** Wall-clock time as of the latest tick, for labels relative to now. */
  readonly now: Signal<number> = computed(() => {
    this.tick();
    return Date.now();
  });
}
