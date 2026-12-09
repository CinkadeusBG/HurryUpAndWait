# Angular 22 Upgrade — Design

**Date:** 2026-12-09
**Branch:** `chore/angular-22-upgrade`
**Status:** Approved in conversation ("Go ahead and update to angular 22", "Drop PrimeNG")

## Intent

Bring Hurry Up and Wait up to current code standards. The owner first asked for a React rewrite because new work is moving to React, then chose to stay on Angular once an in-place upgrade to the latest version was shown to be realistic. The goal is a codebase that reads like a 2026 Angular app, with the same app on screen.

## Goals

- Angular **22.3.x** (latest), TypeScript **6.0.x**, Node **≥ 22.22.3**.
- **No PrimeNG.** Every PrimeNG release from 18 on is under the commercial PrimeUI license and needs a license key; the app uses only ~17 PrimeNG spots, all replaceable with native HTML, the existing styles, and the MIT-licensed Angular CDK.
- Modern Angular idioms throughout: signals for component state, signal inputs/outputs/queries, `inject()`, OnPush (the Angular 22 default), zoneless change detection, no `zone.js`, no `@angular/animations`, `@Service` where Angular's migration applies it, lazy-loaded routes.
- A real test suite: Vitest (Angular's `@angular/build:unit-test` builder) covering the framework-free logic in `src/app/core/utils` and the small state services.
- Linting with `angular-eslint`.
- Read-only Turso token in the public bundle (done: commit `bc30fef`).

## Non-goals

- Any visual redesign or new feature.
- Phone-layout work. `origin/mobile-wait-board` is set aside; phone work restarts on a new branch after this lands.
- Rewriting the RxJS polling data layer (`ThemeParksService`, `WeatherService`, `ParkCapacityService`, `HistoricalDataService`). Polling streams are still idiomatic RxJS; components read them through `toSignal`.
- SSR, a backend, or changes to the Python collectors in `scripts/`.
- Renaming files to the 2025 style guide's suffix-free names (`attraction-card.ts`, class `AttractionCard`). **Builder's call:** keep the existing `*.component.ts` names; the churn buys nothing a reader needs, and the style guide asks for consistency within a project.

## Anti-goals (failure even if it builds)

- Users lose favorites, hidden rides, or saved preferences: every `localStorage` key and stored value format stays exactly as it is.
- A PrimeUI license notice, or any dependency on a non-MIT UI library.
- A view that stops updating on its own (the classic zoneless bug): refresh countdown, park clock, show-time filtering, and Live Board rotation must keep moving without user input.
- Deep links (`/dashboard`, `/ride/...`) 404 on GitHub Pages.

## Constraints

- Hosting stays GitHub Pages via `.github/workflows/deploy-pages.yml`: `--base-href /HurryUpAndWait/`, `index.html` copied to `404.html`, artifact path `dist/orlando-park-pulse/browser`.
- `localStorage` keys: `orlando-park-pulse-resort`, `-park`, `-favorites`, `-favorites-mode`, `-show-hidden`, `-hidden`, `-entity-metadata`, `-board-rotation-ms`, and the per-park LL pricing keys in `park-ll-pricing-cache.utils.ts`.
- Icons: `primeicons` pinned to **7.0.0** (last MIT release; it is plain CSS with no Angular dependency).
- Upgrade one Angular major at a time with `ng update`.
- There are no tests today, so before/after screenshots of every route at desktop (1440×900) and phone (390×844) widths are the regression check for visuals.

## Approaches considered

1. **Upgrade in place to Angular 22 (chosen).** Mostly mechanical with Angular's own migrations; low risk; UI unchanged.
2. **Rewrite in React 19 + Vite.** Matches the wider move to React but is several times the work with real risk of behavior drift. Not chosen.
3. **Next.js.** Needs a server or a limited static export; GitHub Pages can't run it and nothing here needs server rendering. Dropped.

PrimeNG sub-decision: **drop it** (chosen) vs. keep PrimeNG 22 under the free Community license with a yearly-renewed key and a theme-system migration.

## PrimeNG replacements (decided)

| Today | Replacement |
|---|---|
| `p-card` (6) | plain `div` carrying the existing `styleClass` classes |
| `p-skeleton` (4) | `div.skeleton` with a global CSS shimmer |
| `p-message` (2) | `div.banner` with `role="alert"` and a primeicon |
| `p-iconField` + `pInputText` | plain `input` with a positioned icon |
| `p-selectButton` (resort toggle, full + short label copies) | one button group with `aria-pressed`; full/short labels swapped by CSS |
| `p-dialog` (Live Board settings) | native `<dialog>` opened with `showModal()` |
| `p-slider` | native `<input type="range">` |
| `p-overlayPanel` ("+N more" show times) | Angular CDK connected overlay (`@angular/cdk/overlay`) |

## Left to the builder

- Exact CSS for the new pieces, as long as screenshots match the baseline.
- Whether a given component subscription becomes `toSignal`, `computed`, or a `linkedSignal`.
- Cleanup of migration leftovers (`$safeNavigationMigration(...)` wrappers, `ChangeDetectionStrategy.Eager`) case by case.

## Owner actions outside the code

- The old read-write Turso token stays valid until revoked. Revoking means invalidating the database's tokens, which also kills the new read-only token (same signing key). Order: invalidate → mint new read-only + read-write tokens → new read-only token into `park.constants.ts`, new read-write token into both collectors on the *arr server.
