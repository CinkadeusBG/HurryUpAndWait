# Angular 22 Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Hurry Up and Wait from Angular 17 + PrimeNG 17 to Angular 22.3 with no PrimeNG, signals-based zoneless components, Vitest tests, and lint, with the app on screen unchanged.

**Architecture:** Remove PrimeNG first while still on Angular 17, so the version climb is pure `ng update`. Climb one major at a time to 22. Add characterization tests for the framework-free logic before touching component state. Then run Angular's own modernization migrations, convert remaining component state to signals by hand, and switch to zoneless last, once nothing depends on zone.js.

**Tech Stack:** Angular 22.3 (`@angular/build`), Angular CDK 22 (overlay only), TypeScript 6.0, RxJS 7.8 (polling services), Chart.js 4, primeicons 7.0.0, Vitest via `@angular/build:unit-test`, angular-eslint.

**Spec:** `docs/superpowers/specs/2026-12-09-angular-22-upgrade-design.md`

## Global Constraints

- Target `@angular/*` **22.3.x**, `@angular/cdk` **22.3.x**, `typescript` **~6.0** (compiler-cli 22 requires `>=6.0 <6.1`), Node **≥ 22.22.3** locally, Node **24** in CI.
- **No `primeng`, `@primeng/*`, `@primeuix/*`, or `@primeicons/*` packages.** `primeicons` pinned to exactly **7.0.0**.
- No `zone.js`, no `@angular/animations` at the end.
- Every `localStorage` key and value format is unchanged (keys listed in the spec's Constraints).
- `ng build` output stays at `dist/orlando-park-pulse/browser` so `deploy-pages.yml` keeps working.
- Upgrade one Angular major per `ng update` run; commit after each major.
- Comments explain *why*, never *what*.
- Branch: `chore/angular-22-upgrade`. Do not merge or port anything from `origin/mobile-wait-board`.

## Review Focus

1. **Saved data from the current app** — a returning user's favorites, hidden rides, resort/park choice, favorites mode, show-hidden flag, and board rotation load exactly as before. Pinned by the storage tests in Task 3 and re-run after Task 5.
2. **Views that must update with no user input (zoneless)** — refresh countdown ring, park clock in the header, "Updated N min ago" labels, show-time filtering, and Live Board auto-rotation keep moving while nobody touches the page. Pinned by the idle checks in Task 6, Step 7.
3. **Upstream failures** — ThemeParks.wiki, Open-Meteo, or Turso down/offline shows the error banner or empty-state text, never a blank or frozen screen. Pinned by the offline check in Task 6, Step 8.
4. **Deep links on GitHub Pages** — `/HurryUpAndWait/dashboard` and `/HurryUpAndWait/ride/{parkId}/{attractionId}` open directly and on refresh after routes become lazy. Pinned by the base-href serve check in Task 8, Step 3.
5. **Phone interactions** — at 390px width, swipe-to-favorite/hide on ride rows, the collapsing header, and the "+N more" show-times popup near the screen edge still work. Pinned by the phone checks in Task 1, Step 9 and Task 8, Step 4.

---

### Task 0: Baseline

**Files:** none committed. Screenshots go in the session scratchpad under `baseline/`.

- [ ] **Step 1: Start the dev server**

Run (background): `npx ng serve --port 4201`
Expected: `Local: http://localhost:4201/`

- [ ] **Step 2: Pick a ride-detail URL**

Run: `curl -s https://api.themeparks.wiki/v1/entity/75ea578a-adc8-4116-a54d-dccb60765ef9/live` and take the first `entityType: "ATTRACTION"` with `status: "OPERATING"`. Record `RIDE_URL=/ride/75ea578a-adc8-4116-a54d-dccb60765ef9/{id}` for every later screenshot step.

- [ ] **Step 3: Capture screenshots**

For each route in `/`, `/dashboard`, `$RIDE_URL` and each size in `1440,900` and `390,844`:

```bash
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu \
  --hide-scrollbars --window-size=<size> --virtual-time-budget=20000 \
  --screenshot="<scratchpad>/baseline/<route-name>-<width>.png" "http://localhost:4201<route>"
```

Expected: six PNGs that show loaded data (not skeletons). If one shows skeletons, re-run with `--virtual-time-budget=40000`.

- [ ] **Step 4: Record bundle size**

Baseline already measured on `main` (Angular 17): **Initial total 1017.02 kB raw / 237.85 kB transfer**, styles 187.64 kB, lazy `info-channel` 123.89 kB.

---

### Task 1: Replace PrimeNG with native HTML and the Angular CDK (still on Angular 17)

**Files:**
- Modify: `package.json`, `package-lock.json`, `src/styles.scss`, `src/app/app.config.ts`
- Modify: `src/app/features/dashboard/components/attraction-card/attraction-card.component.{ts,html,scss}`
- Modify: `src/app/features/dashboard/components/filter-toolbar/filter-toolbar.component.{ts,html,scss}`
- Modify: `src/app/features/dashboard/components/park-header/park-header.component.{ts,html,scss}`
- Modify: `src/app/features/dashboard/dashboard.component.{ts,html}`
- Modify: `src/app/features/info-channel/info-channel.component.{ts,html,scss}`
- Modify: `src/app/features/ride-detail/ride-detail.component.{ts,html,scss}`

**Interfaces:**
- Produces global classes in `src/styles.scss`: `.skeleton` (shimmer block; size via inline `width`/`height`/`border-radius`), `.banner`, `.banner--error`, `.banner--warn`, `.segmented`, `.segmented__btn` (`[aria-pressed="true"]` is the selected style).
- `AttractionCardComponent` gains `showTimesOpen: boolean` and `toggleShowTimes(): void`, `closeShowTimes(): void`.
- `InfoChannelComponent`: `settingsOpen` stays the source of truth; a `@ViewChild('settingsDialog') settingsDialog: ElementRef<HTMLDialogElement>` is opened with `showModal()` and closed with `close()`.

- [ ] **Step 1: Swap dependencies**

```bash
npm uninstall primeng @angular/animations
npm install --save-exact primeicons@7.0.0
npm install @angular/cdk@17
```

- [ ] **Step 2: Global styles**

In `src/styles.scss` delete the two `primeng/resources/...` imports (keep `primeicons/primeicons.css`), add `@import '@angular/cdk/overlay-prebuilt.css';`, delete every `.p-*` selector block (dropdown, accordion, overlaypanel, inputtext, highlight, focus, disabled, card, connected-overlay), and add the global classes listed under Interfaces. Move any declarations from the deleted `.p-card*` blocks that still apply onto `.glass-card`.

- [ ] **Step 3: Cards**

Replace each `<p-card styleClass="X">` with `<div class="X">`. In `ride-detail.component.html`, `pTemplate="title"`/`"subtitle"` become `<h2 class="card-title">` / `<p class="card-subtitle">` as the first children. Re-point the component SCSS from `.p-card`, `.p-card-body`, `.p-card-content`, `.p-card-title`, `.p-card-subtitle` to the plain classes. Remove `CardModule` imports.

- [ ] **Step 4: Skeletons and banners**

`<p-skeleton height="10rem" borderRadius="18px">` → `<div class="skeleton" [style.height]="'10rem'" [style.border-radius]="'18px'" aria-hidden="true"></div>` (carry each instance's width/height/radius). `<p-message severity="error" [text]="error" styleClass="error-banner">` → `<div class="banner banner--error error-banner" role="alert"><i class="pi pi-times-circle" aria-hidden="true"></i><span>{{ error }}</span></div>`; the ride-detail one uses `banner--warn`, `pi-exclamation-triangle`, `detail-banner`. Remove `SkeletonModule`, `MessageModule`.

- [ ] **Step 5: Search field**

`filter-toolbar.component.html`: `p-iconField`/`p-inputIcon` → `<span class="search-field"><i class="pi pi-search" aria-hidden="true"></i><input type="search" ...existing bindings...></span>`; drop the `pInputText` attribute. Re-point `.p-input-icon` styles to `.search-field .pi`. Remove the three PrimeNG modules.

- [ ] **Step 6: Resort toggle**

Replace both `p-selectButton`s in `park-header.component.html` with one group:

```html
<div class="segmented resort-toggle" role="group" aria-label="Resort">
  @for (option of resortOptions; track option.value) {
    <button type="button" class="segmented__btn"
      [attr.aria-pressed]="selectedResort === option.value"
      [disabled]="favoritesMode"
      (click)="onResortSelect(option.value)">
      <span class="label-full">{{ option.label }}</span>
      <span class="label-short">{{ shortLabel(option.value) }}</span>
    </button>
  }
</div>
```

`shortLabel(resort: ResortId): string` reads from the existing `resortOptionsShort`. Move the `.resort-full`/`.resort-short` breakpoint rule onto `.label-full`/`.label-short`. Re-point `.p-selectbutton`, `.p-button`, `.p-highlight` styles to `.segmented`, `.segmented__btn`, `[aria-pressed="true"]`. Remove `SelectButtonModule` (keep `FormsModule` only if `ngModel` is still used in the file).

- [ ] **Step 7: Board settings dialog and slider**

In `info-channel.component.html` replace `p-dialog` with:

```html
<dialog #settingsDialog class="board-settings-dialog" aria-labelledby="board-settings-title"
  (cancel)="cancelSettings()" (click)="onDialogBackdropClick($event)">
  <header class="dialog-header">
    <h2 id="board-settings-title">Board settings</h2>
    <button type="button" class="dialog-close" aria-label="Close" (click)="cancelSettings()">
      <i class="pi pi-times" aria-hidden="true"></i>
    </button>
  </header>
  <!-- existing settings-body, with p-slider replaced by: -->
  <input type="range" id="rotation-slider" class="rotation-slider"
    [min]="minRotationMs / 1000" [max]="maxRotationMs / 1000" [step]="rotationStepMs / 1000"
    [(ngModel)]="draftRotationSec" />
  <!-- existing footer buttons -->
</dialog>
```

Wherever the component sets `settingsOpen = true` call `settingsDialog.nativeElement.showModal()`; `cancelSettings()` and `saveSettings()` call `close()`. `onDialogBackdropClick(event: MouseEvent): void` closes only when `event.target === event.currentTarget`. Style `::backdrop` and the range thumb/track (`::-webkit-slider-thumb`, `::-moz-range-thumb`) in `info-channel.component.scss`. Remove `DialogModule`, `SliderModule`, `SharedModule`.

- [ ] **Step 8: Show-times popup**

In `attraction-card.component.html`: the "+N more" button gets `cdkOverlayOrigin #showTimesTrigger="cdkOverlayOrigin"`, `(click)="toggleShowTimes()"`, `[attr.aria-expanded]="showTimesOpen"`. Replace `p-overlayPanel` with:

```html
<ng-template cdkConnectedOverlay
  [cdkConnectedOverlayOrigin]="showTimesTrigger"
  [cdkConnectedOverlayOpen]="showTimesOpen"
  [cdkConnectedOverlayPositions]="showTimesPositions"
  (overlayOutsideClick)="closeShowTimes()"
  (overlayKeydown)="$event.key === 'Escape' && closeShowTimes()"
  (detach)="closeShowTimes()">
  <div class="show-times-overlay" role="dialog" aria-label="All show times"> ...existing content... </div>
</ng-template>
```

`showTimesPositions: ConnectedPosition[]` = below-start, then above-start (flip), each with 6px offset. Import `OverlayModule` from `@angular/cdk/overlay`. Re-point `.p-overlaypanel*` styles to `.show-times-overlay`.

- [ ] **Step 9: Remove animations provider and verify**

Delete `provideAnimations()` from `app.config.ts`.

Run: `npm run build` → exit 0.
Run: `grep -rn "primeng\|p-card\|p-skeleton\|p-message\|p-dialog\|p-slider\|p-selectButton\|p-overlayPanel\|pTemplate\|pInputText" src` → no output.
Screenshots (Task 0 Step 3 commands, folder `after-task1/`) → compare each against `baseline/`; differences only where PrimeNG's own chrome was (focus rings, dialog frame).
Manual in the browser pane, desktop and 390px: open/close "+N more" by click, outside click, and Escape, including on a card at the right screen edge; switch resort WDW↔Universal; search filters rides; on `/dashboard` open settings, Escape cancels, Save at 60s persists across reload (`localStorage['orlando-park-pulse-board-rotation-ms'] === '60000'`); swipe a phone row to favorite and to hide.

- [ ] **Step 10: Commit**

```bash
git add -A && git commit -m "Replace PrimeNG with native elements and the CDK overlay so no licensed UI library is needed."
```

---

### Task 2: Climb Angular 17 → 22

**Files:** `package.json`, `package-lock.json`, `angular.json`, `tsconfig*.json`, `src/**` (migration edits), `.github/workflows/deploy-pages.yml`

**Interfaces:** Produces an app on `@angular/core@22.3.x` built by `@angular/build:application`, still on zone.js (with `provideZoneChangeDetection` if the v21 migration adds it) and `ChangeDetectionStrategy.Eager` on every component (added by the v22 migration). Task 6 removes both.

For N in 18, 19, 20, 21, 22:

- [ ] **Step N.1: Update**

Run: `npx ng update @angular/core@N @angular/cli@N @angular/cdk@N`
Accept every optional migration offered (application builder, standalone default, `change-detection-eager`, `safe-optional-chaining`, `migrate-karma-to-vitest`).
If npm reports a TypeScript peer conflict, install the range `@angular/compiler-cli@N` requires (18: `<5.6`, 19: `<5.9`, 20: `<6.0`, 21: `<6.1`, 22: `~6.0`).

- [ ] **Step N.2: Build**

Run: `npm run build` → exit 0, output under `dist/orlando-park-pulse/browser`.

- [ ] **Step N.3: Commit**

`git add -A && git commit -m "Update to Angular N."`

After N = 22:

- [ ] **Step 6: CI Node**

`.github/workflows/deploy-pages.yml`: `node-version: 24`.

- [ ] **Step 7: Verify**

Run: `npm ls @angular/core @angular/cli @angular/cdk typescript` → 22.3.x / 22.3.x / 22.3.x / 6.0.x.
Dev server: `/`, `/dashboard`, `$RIDE_URL` load with no console errors.
Commit: `git commit -am "Build on Node 24 in CI for Angular 22."`

---

### Task 3: Vitest and characterization tests for core logic

**Files:**
- Modify: `angular.json` (`test` target → `@angular/build:unit-test`, `runner: "vitest"`; already done if the v22 migration ran), `package.json` (`"test": "ng test"`, remove all `karma*`, `jasmine*`, `@types/jasmine`; add `vitest`, `jsdom`), `tsconfig.spec.json` (`types: ["vitest/globals"]`)
- Create: `src/app/core/utils/attraction.utils.spec.ts`, `ill-display.utils.spec.ts`, `weather.utils.spec.ts`, `lightning-lane.utils.spec.ts`, `park-capacity.utils.spec.ts`, `chart.utils.spec.ts`
- Create: `src/app/features/info-channel/utils/board-data.utils.spec.ts`
- Create: `src/app/core/services/favorites.service.spec.ts`, `hidden-attractions.service.spec.ts`, `src/app/features/info-channel/services/board-settings.service.spec.ts`

**Interfaces:** Consumes the existing exports unchanged. These tests describe today's behavior, so they pass on first run; a failure means the test is wrong, not the code.

- [ ] **Step 1: Pure-function tests with pinned values**

```ts
// ill-display.utils.spec.ts
expect(formatIllPriceCents(1201)).toBe('$13');            // rounds up
expect(formatOptionalIllPriceCents(null)).toBeNull();
expect(formatOptionalIllPriceCents(NaN)).toBeNull();
expect(averageIllPriceCents([])).toBeNull();
expect(illSoldOutRate([{ soldOut: true }, { soldOut: false }] as IllDailySnapshot[])).toBe(0.5);

// attraction.utils.spec.ts
expect(getWaitTimeClass(null, false)).toBe('wait-muted');
expect(getWaitTimeClass(null, true)).toBe('wait-walkon');
expect([15, 16, 30, 31, 60, 61].map((w) => getWaitTimeClass(w, true)))
  .toEqual(['wait-low', 'wait-medium', 'wait-medium', 'wait-high', 'wait-high', 'wait-extreme']);
expect(formatWaitTime(45, false)).toBe('—');
expect(formatWaitTime(null, true)).toBe('Walk-on');
expect(mapDisplayStatus('DOWN')).toBe('Down');
expect(mapDisplayStatus('CLOSED')).toBe('Closed');
expect(getStandbyWait({ queue: { STANDBY: { waitTime: null } } } as LiveDataItem)).toBeNull();

// weather.utils.spec.ts
expect(mapWeatherCode(0, false)).toEqual({ label: 'Clear', iconVariant: 'clear-night' });
expect(mapWeatherCode(2, true)).toEqual({ label: 'Partly cloudy', iconVariant: 'partly-cloudy-day' });
expect(mapWeatherCode(96, true).iconVariant).toBe('thunder');
expect(mapWeatherCode(42, true)).toEqual({ label: 'Current conditions', iconVariant: 'cloudy' });

// board-data.utils.spec.ts
expect([null, 30, 31, 60, 61].map(classifyWaitBand))
  .toEqual(['light', 'light', 'moderate', 'moderate', 'major']);

// board-settings.service.spec.ts
expect(clampRotationMs(NaN)).toBe(40_000);
expect(clampRotationMs(1_000)).toBe(15_000);
expect(clampRotationMs(999_999)).toBe(120_000);
```

- [ ] **Step 2: Larger-module tests**

For `sortAttractions`, `filterAttractions`, `getRelevantShowTimes`, `formatRelativeUpdated` (attraction.utils); `getParkLightningLanePricing`, `isIndividualLightningLaneRide` (lightning-lane.utils); `computeParkCapacityScore`, `isParkOpenNow` (park-capacity.utils); `computeHourlyAverages`, `computeDayOfWeekAverages`, `computeWaitAxisMax` (chart.utils): build a small fixture (3–5 attractions or snapshots) inline in the spec, call the function, and assert the exact output it returns today. Time-dependent functions use `vi.useFakeTimers()` + `vi.setSystemTime(new Date('2026-07-10T16:00:00Z'))`.

- [ ] **Step 3: Storage tests (Review Focus 1)**

```ts
// favorites.service.spec.ts — same shape for hidden-attractions with 'orlando-park-pulse-hidden'
localStorage.setItem('orlando-park-pulse-favorites', JSON.stringify(['a', 'b']));
const service = TestBed.inject(FavoritesService);
expect(service.isFavorite('a')).toBe(true);
service.toggleFavorite('a');
expect(JSON.parse(localStorage.getItem('orlando-park-pulse-favorites')!)).toEqual(['b']);
localStorage.setItem('orlando-park-pulse-favorites', '{not json');   // corrupt value
expect(TestBed.inject(FavoritesService) /* fresh TestBed */.isFavorite('a')).toBe(false);
```

`board-settings.service.spec.ts`: stored `'60000'` loads as 60000; `setRotationMs(5000)` stores `'15000'`.

- [ ] **Step 4: Run**

Run: `npm test -- --watch=false` → all pass.

- [ ] **Step 5: Commit**

`git add -A && git commit -m "Pin current wait, pricing, and storage behavior with Vitest before refactoring state."`

---

### Task 4: Angular's automated modernization

**Files:** `src/app/**` (migration edits), `src/app/app.routes.ts`

**Interfaces:** Produces signal inputs (`input()`, `input.required()`), `output()`, signal queries (`viewChild()`), `inject()` everywhere, `@Service` on eligible services, lazy `loadComponent` routes, no `CommonModule`, no `ngClass`/`ngStyle`, self-closing tags.

- [ ] **Step 1: Run each migration, building between them**

```bash
npx ng g @angular/core:signals --path src/app
npx ng g @angular/core:inject-migration --path src/app
npx ng g @angular/core:service-migration --path src/app
npx ng g @angular/core:route-lazy-loading-migration --path src/app
npx ng g @angular/core:common-to-standalone-migration --path src/app
npx ng g @angular/core:ngclass-to-class-migration --path src/app
npx ng g @angular/core:ngstyle-to-style-migration --path src/app
npx ng g @angular/core:self-closing-tags-migration --path src/app
npx ng g @angular/core:cleanup-unused-imports --path src/app
```

After each: `npm run build` → exit 0. If the signals migration skips an input (it leaves a `TODO: Skipped for migration` comment), convert that input by hand.

- [ ] **Step 2: Verify**

Run: `grep -rnE "@Input|@Output|@ViewChild|CommonModule|ngClass|ngStyle|constructor\(private" src/app` → no output.
Run: `npm test -- --watch=false` → pass. Dev server: all three routes render.

- [ ] **Step 3: Commit**

`git add -A && git commit -m "Apply Angular 22 migrations for signal inputs, outputs, queries, lazy routes, and standalone imports."`

---

### Task 5: Signal state in shared services and the park page

**Files:**
- Modify: `src/app/core/services/favorites.service.ts`, `hidden-attractions.service.ts`, `clock.service.ts`, `src/app/features/info-channel/services/board-settings.service.ts`
- Modify: `src/app/features/dashboard/dashboard.component.ts` and every component under `src/app/features/dashboard/components/`
- Test: the three service specs from Task 3

**Interfaces:**
- `FavoritesService`: `readonly favorites: Signal<ReadonlySet<string>>`, `isFavorite(id: string): boolean`, `toggleFavorite(id: string): void`. `favorites$` and `getSnapshot()` are removed.
- `HiddenAttractionsService`: `readonly hidden: Signal<ReadonlySet<string>>`, `isHidden(id)`, `toggleHidden(id)`. `hidden$` and `getSnapshot()` removed.
- `BoardSettingsService`: `readonly rotationMs: Signal<number>`, `setRotationMs(valueMs: number): void`. `rotationMs$` removed.
- `ClockService`: `readonly tick: Signal<number>` (from the existing `tick$` via `toSignal`); `tick$` stays for RxJS consumers.
- Polling services (`ThemeParksService`, `WeatherService`, `ParkCapacityService`, `HistoricalDataService`) keep their Observable APIs.

- [ ] **Step 1: Extend service tests**

Add to each service spec: after `toggleFavorite('x')`, `service.favorites().has('x')` is `true` (likewise `hidden()`, `rotationMs()`).

- [ ] **Step 2: Run** → FAIL (`favorites is not a function`).

- [ ] **Step 3: Convert the four services** to a private `signal()` with `asReadonly()`; storage read/write and keys unchanged.

- [ ] **Step 4: Run** → PASS.

- [ ] **Step 5: Convert the park page**

In `dashboard.component.ts` and its child components: replace every `.subscribe(...)` that assigns fields with `toSignal(...)` (initial values as today) or `computed(...)`; mutable fields read by templates become `signal()`; `getSnapshot()` callers read `favorites()` / `hidden()`; timers (`setTimeout`/`setInterval` in attraction-card and park-header) write signals; template reads become calls (`favoriteCount()`); remove `ChangeDetectionStrategy.Eager` from these components; replace `$safeNavigationMigration(x?.y)` with `x?.y` where the template does not distinguish `null` from `undefined`.

- [ ] **Step 6: Verify**

Run: `grep -rn "subscribe(\|ChangeDetectionStrategy.Eager\|safeNavigationMigration" src/app/features/dashboard src/app/core/services/{favorites,hidden-attractions,clock}.service.ts` → no output.
Run: `npm test -- --watch=false` → pass. `npm run build` → exit 0.
Browser pane: favorite and hide a ride (desktop click and phone swipe), toggle favorites mode and show-hidden, switch park and resort, manual refresh; reload and confirm all four persisted.

- [ ] **Step 7: Commit**

`git add -A && git commit -m "Hold park-page and preference state in signals."`

---

### Task 6: Signal state on the Live Board and ride detail, then go zoneless

**Files:**
- Modify: `src/app/features/info-channel/info-channel.component.ts` and `components/board-*-chart/*.ts`
- Modify: `src/app/features/ride-detail/ride-detail.component.ts`, `src/app/shared/components/wait-trend-chart/wait-trend-chart.component.ts`
- Modify: `src/app/app.config.ts`, `angular.json` (polyfills), `package.json` (remove `zone.js`)

**Interfaces:**
- Chart components draw from `afterRenderEffect(() => ...)` reading their signal inputs and `viewChild.required<ElementRef<HTMLCanvasElement>>('canvas')`, destroying the previous `Chart` with the existing `destroyChart` util; `ChangeDetectorRef` is removed.
- `InfoChannelComponent` keyboard handling moves from `@HostListener` to `host: { '(document:keydown)': 'onKeydown($event)' }`.

- [ ] **Step 1: Convert** each listed component the same way as Task 5 Step 5 (subscriptions → `toSignal`/`computed`, timers write signals, remove `Eager` and `$safeNavigationMigration`).

- [ ] **Step 2: Go zoneless**

`app.config.ts`: remove `provideZoneChangeDetection(...)` (zoneless is Angular 22's default without it). Remove `"zone.js"` from the build polyfills and `"zone.js/testing"` from any test config. `npm uninstall zone.js`.

- [ ] **Step 3: Verify code**

Run: `grep -rn "zone\|subscribe(\|ChangeDetectorRef\|HostListener\|ChangeDetectionStrategy\|safeNavigationMigration" src angular.json package.json` → no output (lines in `*.spec.ts` that subscribe on purpose are fine).

- [ ] **Step 4: Run tests** → `npm test -- --watch=false` PASS.

- [ ] **Step 5: Build** → `npm run build` exit 0.

- [ ] **Step 6: Interaction check** — Live Board: arrows and ←/→ advance parks; settings save/cancel. Ride detail: all charts draw; crosshair hover works; back link works.

- [ ] **Step 7: Idle check (Review Focus 2)** — leave `/` open, untouched, for 4 minutes: the header clock advances each minute, the refresh ring counts down and data refreshes at 3 minutes. Leave `/dashboard` untouched for 90 seconds at the default 40s: it rotates twice.

- [ ] **Step 8: Offline check (Review Focus 3)** — in the browser pane, block `api.themeparks.wiki` (or go offline) and reload `/` and `$RIDE_URL`: the error banner renders, no blank page, no uncaught console errors. Restore and confirm recovery on manual refresh.

- [ ] **Step 9: Commit**

`git add -A && git commit -m "Run zoneless with signal state on the Live Board and ride detail."`

---

### Task 7: Lint, budgets, and docs

**Files:**
- Create: `eslint.config.js` (via `ng add angular-eslint@22`)
- Modify: `angular.json` (budgets, lint target), `package.json` (`"lint": "ng lint"`), `README.md`, `SETUP.md`, `.vscode/tasks.json` if it references Karma

- [ ] **Step 1: Lint** — `npx ng add angular-eslint@22`; run `npm run lint`; fix every error (no rule disables except with a why-comment).

- [ ] **Step 2: Budgets** — set the `initial` budget to warn at the new initial total + 10% and error at + 25%; keep `anyComponentStyle` at 24 kB / 32 kB unless a component now exceeds it.

- [ ] **Step 3: Docs** — README and SETUP: Angular 22, no PrimeNG (drop the "PrimeNG components used" section and the PrimeNG install/theme steps; note primeicons 7.0.0 is pinned because later versions are not MIT), Node ≥ 22.22.3, `npm test` runs Vitest, `npm run lint`, frontend Turso token is read-only on purpose.

- [ ] **Step 4: Verify** — `npm run lint` → 0 errors; `npm test -- --watch=false` → pass; `npm run build` → no budget errors.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "Add angular-eslint, tighten bundle budgets, and update docs for Angular 22."`

---

### Task 8: Final verification

**Files:** none (fixes go back to the owning task's files)

- [ ] **Step 1:** `npm ci && npm run lint && npm test -- --watch=false && npm run build` → all exit 0. Record the new initial bundle size against the 1017.02 kB baseline.

- [ ] **Step 2:** Screenshots into `final/` (Task 0 Step 3) and compare all six with `baseline/`.

- [ ] **Step 3 (Review Focus 4):** `npm run build -- --base-href /HurryUpAndWait/`, copy `index.html` → `404.html`, serve `dist/orlando-park-pulse/browser` under a `/HurryUpAndWait/` prefix with 404 → `404.html` fallback (e.g. `npx http-server` from a temp parent folder holding a `HurryUpAndWait` link/copy). Open `/HurryUpAndWait/dashboard` and `/HurryUpAndWait$RIDE_URL` directly and refresh each → app boots on the right screen.

- [ ] **Step 4 (Review Focus 5):** 390×844 in the browser pane: swipe to favorite and to hide, header collapses on scroll, "+N more" popup on a card at the right edge stays on screen.

- [ ] **Step 5:** `npm ls primeng zone.js @angular/animations` → empty. `npm ls primeicons` → 7.0.0.

- [ ] **Step 6:** Whole-branch review by a fresh reviewer against the spec; fix findings, then re-run Step 1.
