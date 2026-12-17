# EXPIM UI/UX Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Redesign the prototype into a persistent EXPIM-branded app shell with left sidebar navigation, separate section pages (Overview `/` as index), brand design system/logos, and close the residual numeric-input/UX defects before the redesign.

**Architecture:** Next.js App Router with root providers + `app/(dashboard)/layout.tsx` (server layout loads one atomic snapshot) → `DashboardProvider` (client context with existing data/actions/races/staleness) → `AppShell` (static Sidebar/Header/Footer + persistent modals/drawers + page content). Each section is a separate route/page rendering a client view. Ant Design controls remain, wrapped in a brand theme and custom shell styling.

**Tech Stack:** existing Next 16.5.3 / React 19.3.1 / TypeScript strict / antd 6.7.4 / dayjs / Vitest 5.1.2 + RTL.

**Spec:** `docs/superpowers/specs/2026-12-17-expim-ui-redesign-design.md`; product spec `docs/02-prototype-specification.md`.

## Global Constraints

- Preserve all API/domain/accounting behavior: 198 existing tests must stay green (adapt component tests to new shell/provider), API DTOs/counts/statuses unchanged, `/api/snapshot` atomic refresh, stale-view gating, FIFO/stock/report logic untouched except no changes needed.
- UI Russian, English identifiers; dates DD.MM.YYYY, money via `formatRub`, percent via `formatPercent`; Antd `App.useApp().message`, Drawer `size`, no deprecated props, no antd warnings in test output.
- Brand tokens: orange `#F15A24` (hover `#D94A16`, soft `#FFF1EA`), black `#0B0B0F`, graphite `#17171C`, canvas `#F4F2EE`, surface `#FFFFFF`, border `#E8E3DC`, ink `#1F1D1A`, muted `#736D65`, success `#1E9E62`, danger `#D14343`. Logo asset `public/expim-logo.jpg` (EXPIM channel avatar), favicon `app/icon.jpg`, optional vector `public/expim-mark.svg`.
- Persistent shell: Sidebar fixed left desktop 264px with 5 rows (Обзор `/`, Товары `/products`, Маркетплейсы `/marketplaces`, Операции `/operations`, Остатки `/stock`), active state, Telegram link `https://t.me/expiminfo`; Header sticky top with dynamic title/subtitle, RangePicker and action buttons; Footer static; modals/drawers persistent. Only main content changes on navigation; sidebar/header/footer do not remount.
- Pages: `/` Overview index (hero with brand mark/logo + quick links to sections + KPI + charts), separate `/products`, `/marketplaces`, `/operations`, `/stock`; thin server pages `force-dynamic` rendering client views consuming provider.
- Numeric forms: validate exact raw input before normalization; reject `1,5` quantity, `-0,001`, `10000000,001`, `1,0000000000000001` after blur+submit without clamping/rounding; accept `12,34` as 1234 kopecks; no silent save.
- `next build` must not open DB / create `data/app.db`; no new heavy dependencies; keep README accurate (routes, shell, brand, snapshot API, SQL, numbers).
- Work on current local `main`; do not push; stage only task files; do not touch unrelated dirty docs/export/tools. Code model: deepseek/deepseek-flash#low; review model: openai/gpt-6.2-sol#max.

## Review Focus
1. Raw numeric edge inputs through form validation → POST payload never silently coerced; blur+submit rejected with field errors.
2. Shell persistence and routing: navigating `/` ↔ `/products` ↔ `/operations` changes only content; sidebar active row/title update; no shell remount; layout does not duplicate providers/state resets.
3. Provider regressions during extraction from DashboardClient: snapshot refresh, period changes, stock date, mutation success/reset, stale gating, retry, forms/drawers still work and tests pass.
4. Overview index with zero-revenue sales/losses and normal seed data; quick links route correctly; no regressions to formatting/empty states.
5. Responsive/brand quality: desktop sidebar, mobile drawer, no horizontal overflow, readable contrast on black/orange/white, logo/favicon present, footer/header static, no deprecated antd props or console warnings.

---

### Task 1: Residual final-review fixes (exact numeric input + minor UX/tests)

**Files:** `components/ReceiptFormModal.tsx`, `components/SaleFormModal.tsx`, `lib/form-validation.ts`, `components/DashboardClient.tsx`, `tests/components.test.tsx`, possibly new `components/NumericInput.tsx`.

**Steps:**
- [ ] Replace numeric form controls/validation so the exact raw string is validated before conversion: either controlled Antd `Input` (inputMode decimal, numeric string state) or InputNumber `stringMode` proven via tests not to round/clamp on blur. Use exact string validation: quantity integer digits only `1..1_000_000`; money `0..10_000_000` with optionally `,`/`.` and at most 2 decimals; optional expenses empty→0, reject negatives/too many decimals/overflow. Convert to kopecks via exact string parsing (no float rounding before validation). Remove min/max/precision/step props that normalize on blur.
- [ ] Tests (blur then submit synchronously): receipt/sale quantity `1,5`, `1,0000000000000001`, `0`, `1000001` → no fetch/POST, field error; money `-0,001`, `-5`, `10000000,001` on price/cost/expense → no fetch, field error; `12,34` → 1234 kopecks. Add form→mock API payload + persisted-shape assertions where practical.
- [ ] Single loading indicator per view: remove `loading` spinner from Retry buttons (keep disabled) or avoid table spinner + retry loading simultaneously; only one active indicator. Strengthen reset test starting from changed period/data and assert rows/totals return to seed; assert required-field error text within its Form.Item field.
- [ ] Run typecheck/tests/components, commit only changed files.

### Task 2: Brand foundation, theme, assets, Sidebar/Footer/Logo

**Files:** create `public/expim-logo.jpg` (already downloaded), `public/expim-mark.svg`, `app/icon.jpg`, `components/brand/ExpimLogo.tsx`, `components/AppFooter.tsx`, `components/Sidebar.tsx`, `components/icons.tsx`; modify `app/globals.css`, `app/layout.tsx` (ConfigProvider theme tokens), maybe `lib/theme.ts`.

**Interfaces:**
- `ExpimLogo { variant?: 'light' | 'dark'; size?: number; showWordmark?: boolean }` renders actual `/expim-logo.jpg` in brand frame and orange/white EXPIM wordmark; used in Sidebar, Footer, Overview hero.
- `Sidebar { activePath: string; onNavigate?: () => void }`: dark sidebar with logo/name, 5 nav rows (`Link` with inline SVG icons from `icons.tsx`), active styling, bottom channel link `https://t.me/expiminfo` + short brand line. Accessible nav labels; close handler for mobile drawer.
- `AppFooter`: static footer with `© 2026 EXPIM`, «Управленческая аналитика», link to Telegram channel, demo note.
- `lib/theme.ts`: `EXPIM_THEME` Antd `ThemeConfig` tokens mapped to brand palette (colorPrimary `#F15A24`, colorInfo, colorLink, colorBgLayout `#F4F2EE`, colorBgContainer, colorText, colorBorder, borderRadius 12, fontFamily system/Manrope/Inter, component tokens Button/Card/Table/Tabs/Input/Modal/Drawer/Descriptions).
- `globals.css`: brand CSS variables, reset, shell classes/layout utility classes, responsive breakpoints, scrollbar/selection polish; no Tailwind.
- Tests: Sidebar renders all 5 rows with hrefs `/`, `/products`, `/marketplaces`, `/operations`, `/stock`, active row has `aria-current="page"`/active class, Telegram link; logo img alt/title. Run typecheck/tests.

### Task 3: Provider extraction, persistent shell and separate pages/routes

**Files:** create `components/DashboardProvider.tsx`, `components/AppShell.tsx`, `app/(dashboard)/layout.tsx`, `app/(dashboard)/page.tsx`, `app/(dashboard)/products/page.tsx`, `app/(dashboard)/marketplaces/page.tsx`, `app/(dashboard)/operations/page.tsx`, `app/(dashboard)/stock/page.tsx`, `components/pages/OverviewPage.tsx`, `ProductsPage.tsx`, `MarketplacesPage.tsx`, `OperationsPage.tsx`, `StockPage.tsx`; modify `components/AppHeader.tsx`, remove/replace old `components/DashboardClient.tsx` and old `app/page.tsx` (move Overview). Keep behavior.

**Interfaces:**
- `DashboardProvider { initialData: InitialDashboardData; children }`: extract all state/refs/handlers from current DashboardClient (period, data slices, loading/error/stockLoading/stockError/stale/resetting, refreshAll `/api/snapshot`, handleRetry, handlePeriodChange, handleApplyStockDate, modal/drawer states, mutation success/reset, request sequence guards). Export `useDashboard()` context hook with typed value. Children remain mounted across navigation; provider not remounted.
- `AppShell { children }`: client shell using `usePathname()` for active section/title/subtitle via route config map; renders `<Layout>`/custom CSS grid with `Sidebar` (desktop), Antd `Drawer` for mobile sidebar, `AppHeader` (sticky; menu button on mobile), `<main>` content, `AppFooter`; renders forms modals + SaleDetailsDrawer once at shell level. Header actions use provider. Static shell persists across routes.
- Route titles: `/` → «Обзор» / «Сводка по бизнесу за выбранный период»; `/products` → «Товары»; `/marketplaces` → «Маркетплейсы»; `/operations` → «Операции»; `/stock` → «Остатки». Unknown fallback «Управленческая аналитика».
- `app/(dashboard)/layout.tsx`: `export const dynamic = 'force-dynamic'`; async server component `const db=getDb(); const initialData=getDashboardSnapshot(db); return <DashboardProvider initialData={initialData}><AppShell>{children}</AppShell></DashboardProvider>`.
- Page views: `OverviewPage` = KPI + OverviewTab (index content shape refined in Task 4); `ProductsPage` = ProductsTable with sales/onOpenSale from provider; `MarketplacesPage` = MarketplacesTable; `OperationsPage` = inner Tabs Продажи/Поступления + add buttons; `StockPage` = date picker/«На дату»/applied date label/error/StockTable. Each route page server wrapper is `force-dynamic`.
- Update `tests/components.test.tsx`: replace DashboardClient renders with a helper rendering `<DashboardProvider initialData><AppShell>...page content...</AppShell></DashboardProvider>` under mocked `next/navigation` pathname (`vi.mock('next/navigation', ...)`) or render provider + page view; preserve all existing behavioral tests (form modals, stale gating, reset, stock, SalesTable retry, ProductsTable drawer). Add tests: Sidebar links/routes; AppShell renders shell + active page content, switching mocked pathname changes active nav/title/content without provider reset (e.g. rerender AppShell child); no antd warnings.
- Verify typecheck/tests/build; routes in build output include `/`, `/products`, `/marketplaces`, `/operations`, `/stock`; no DB at build. Commit.

### Task 4: Visual redesign — Index Overview, KPI, charts and table pages

**Files:** modify `components/KpiCards.tsx`, `components/OverviewTab.tsx`, `components/ProductsTable.tsx`, `components/MarketplacesTable.tsx`, `components/SalesTable.tsx`, `components/ReceiptsTable.tsx`, `components/StockTable.tsx`, `components/pages/OverviewPage.tsx` + section pages; `app/globals.css`; tests.

**Steps:**
- [ ] `KpiCards`: branded stat card design with icon/accents, strong numeric hierarchy, muted labels, orange primary card accent for revenue, profit green/red semantic, captions, responsive 1/2/3 columns; preserve exact formatted values/null `—`.
- [ ] `OverviewPage` (index): dark EXPIM brand hero strip with logo/mark, title «Центр управления продажами», subtitle about Ozon/WB and current period, quick index cards/links to `/products`, `/marketplaces`, `/operations`, `/stock` (with short descriptions/current key metric), KPI section, charts; maintain loading/error states from shell/provider.
- [ ] `OverviewTab` charts: restyle cards/headers/brand palette (orange revenue, green/red profit, neutral gridlines), keep zero-revenue/loss behavior and unavailable revenue share; signed bars geometry preserved.
- [ ] Tables: wrap pages in section header/eyebrow/description + Card; branded table styling (header background, row hover, summary, tags, tabular numerals, sticky/scroll), keep all columns/sorters/summaries/empty texts/accessibility; Ozon/WB tag colors brand-compatible.
- [ ] Products/Operations/Stock/Marketplaces pages: consistent page header (title/description), spacing, cards, responsive horizontal scroll; keep all functions (product drawer, keyboard button, sale expandable details, add buttons, stock date).
- [ ] Tests: existing tests stay green; add OverviewPage index test (hero/quick links hrefs + KPI/charts + zero-revenue behavior), ensure input/table/accessibility tests pass. Verify typecheck/tests/build; commit.

### Task 5: Visual redesign — Header, forms, drawers, responsive polish and final README

**Files:** modify `components/AppHeader.tsx`, `components/ReceiptFormModal.tsx`, `components/SaleFormModal.tsx`, `components/SaleDetailsDrawer.tsx`, `components/pages/*` as needed, `app/globals.css`, `README.md`; tests.

**Steps:**
- [ ] Header: white translucent sticky bar with border/shadow, page title/subtitle (from route config), mobile menu button, period RangePicker styled compact with presets, action buttons (primary orange add sale, default add receipt, danger/subtle reset) with icons; wrap/responsive at narrow widths; disabled states preserved.
- [ ] Forms: branded Modal headers, two-column responsive field layout where sensible, section labels (Товар/Количество/Цена; Расходы) while preserving all accessible labels/names/validation/tests; Russian comma input; error Alert; loading buttons.
- [ ] SaleDetailsDrawer + product drawer: branded descriptions/stat tiles, section headings, FIFO table, expense breakdown, responsive width; preserve 404 and stale gating.
- [ ] Mobile/responsive: sidebar Drawer on <1024; header actions wrap; tables scroll; footer stacks; verify no horizontal overflow at 375/768/1280 via CSS/manual/Playwright if available.
- [ ] README: update structure/routes (`/`, `/products`, `/marketplaces`, `/operations`, `/stock`), persistent shell, design system/brand palette, logo sources t.me/s/expiminfo and supplied logos, `/api/snapshot`, numeric input rules, tests count, Render build/deploy unchanged; keep SQL/expected values accurate. Verify typecheck/tests/build/no data/app.db and smoke all five routes 200 + API snapshot + reset; commit only task files.

## Final Verification (after Task 5)

```bash
rm -f data/app.db data/app.db-shm data/app.db-wal
npm run typecheck
npm run test:run
npm run build
test ! -e data/app.db
```
Start own server on a free high port (not 3123 if occupied), check `/`, `/products`, `/marketplaces`, `/operations`, `/stock` return 200 and contain persistent shell markers (sidebar, footer/header), `/api/snapshot` seed values 690000/161000/280000, POST extra-query 400, reset counts, then kill server and delete `data/app.db*` (or use a `/tmp` DB). Expected: all commands exit 0, tests pristine, build routes all dynamic and no DB access at build. Then dispatch final whole-plan design review on `openai/gpt-6.2-sol#max` with the plan-owned diff.
