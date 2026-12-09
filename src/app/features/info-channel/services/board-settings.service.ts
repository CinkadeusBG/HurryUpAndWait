import { Service, Signal, signal } from '@angular/core';
import {
  BOARD_DEFAULT_ROTATION_MS,
  BOARD_MAX_ROTATION_MS,
  BOARD_MIN_ROTATION_MS,
  BOARD_SETTINGS_STORAGE_KEY,
} from '../board.constants';

/**
 * Board-only preferences (localStorage).
 * Interval-only for now; structure allows future options without migration churn.
 */
@Service()
export class BoardSettingsService {
  private readonly rotationMsState = signal(this.loadRotationMs());

  readonly rotationMs: Signal<number> = this.rotationMsState.asReadonly();

  setRotationMs(valueMs: number): void {
    const clamped = clampRotationMs(valueMs);
    localStorage.setItem(BOARD_SETTINGS_STORAGE_KEY, String(clamped));
    this.rotationMsState.set(clamped);
  }

  private loadRotationMs(): number {
    const raw = localStorage.getItem(BOARD_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return BOARD_DEFAULT_ROTATION_MS;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      return BOARD_DEFAULT_ROTATION_MS;
    }

    return clampRotationMs(parsed);
  }
}

export function clampRotationMs(valueMs: number): number {
  if (!Number.isFinite(valueMs)) {
    return BOARD_DEFAULT_ROTATION_MS;
  }

  return Math.min(
    BOARD_MAX_ROTATION_MS,
    Math.max(BOARD_MIN_ROTATION_MS, Math.round(valueMs))
  );
}
