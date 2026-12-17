# EXPIM UI/UX redesign — design

## Intent

Turn the single-page analytics demo into a product-like prototype that can be developed further: a persistent EXPIM-branded application shell with left navigation, separate section pages, and an index overview page. Also close the residual final-review defect in numeric form input before the redesign touches the forms.

## Brand direction

- Source: EXPIM channel `https://t.me/s/expiminfo` and the supplied logos; downloaded channel avatar saved as `public/expim-logo.jpg`.
- Palette: orange primary `#F15A24` (hover `#D94A16`, soft `#FFF1EA`), near-black sidebar `#0B0B0F`, graphite `#17171C`, warm canvas `#F4F2EE`, surface `#FFFFFF`, border `#E8E3DC`, ink `#1F1D1A`, muted `#736D65`, success `#1E9E62`, danger `#D14343`.
- Typography: system-friendly bold display for section titles/numbers, compact UI text; Ant Design base font stack with `Manrope`/`Inter` fallbacks.
- Brand asset: `public/expim-logo.jpg` in sidebar/footer; a lightweight vector brand mark (`public/expim-mark.svg`) for the dark overview hero and favicon (`app/icon.jpg`).
- Ant Design theme: ConfigProvider tokens mapped to the palette (`colorPrimary`, `colorInfo`, `colorBgLayout`, `colorBgContainer`, `colorText`, `colorBorder`, `borderRadius`, `fontFamily`, control heights); components keep Ant Design behavior.

## Structure / routes

- Persistent shell in a route-group layout `app/(dashboard)/layout.tsx`: async server layout loads `getDashboardSnapshot(getDb())` once (`force-dynamic`), wraps `<DashboardProvider initialData>` around `<AppShell>{children}</AppShell>`.
- Static shell regions:
  - **Sidebar** (`components/Sidebar.tsx`): fixed left on desktop, 264px, dark; brand logo/name; nav rows with icons: «Обзор» (`/`), «Товары» (`/products`), «Маркетплейсы» (`/marketplaces`), «Операции» (`/operations`), «Остатки» (`/stock`); active row highlighted orange; bottom link to EXPIM Telegram channel. Mobile: hidden, opened via header menu in a Drawer.
  - **Header** (`components/AppHeader.tsx`): top bar in content area; section title/subtitle derived from pathname; period `RangePicker`; actions «Добавить поступление», «Добавить продажу», «Сбросить данные» (Popconfirm). Stays mounted across route changes; title/subtitle change only.
  - **Footer** (`components/AppFooter.tsx`): static slim footer with EXPIM brand line, channel link, prototype note.
- Separate pages (each content-only, provider state persists across navigation):
  - `/` = **index overview** (`components/pages/OverviewPage.tsx`): brand hero with logo/mark, tagline, quick section links; 6 KPI cards; two overview charts.
  - `/products` — products table.
  - `/marketplaces` — marketplaces table.
  - `/operations` — inner tabs «Продажи»/«Поступления» + add buttons.
  - `/stock` — stock date controls + table + applied-date label.
- Pages are thin server components (`force-dynamic`) rendering client view components that consume `useDashboard()`.

## State and data flow

- Extract current `DashboardClient` data/action logic into `DashboardProvider` (`components/DashboardProvider.tsx`) with context: `period`, `dashboard`, `products`, `marketplaces`, `receipts`, `sales`, `stock`, `stockDate`, loading/error/stale/resetting states, `refreshAll`, `handleRetry`, period change, stock date apply, open modals/details, mutation success/reset handlers. All previous race/stale/snapshot behavior is preserved.
- `AppShell` consumes provider for header actions/modals and renders `SaleDetailsDrawer`, forms; pages consume data slices only.
- Navigation uses Next `Link`; active path via `usePathname`; no page reload, sidebar/header/footer do not remount.

## Residual defect closure (first task)

- Numeric inputs must validate the exact raw input before any normalization: reject fractional quantities (`1,5`, `1,0000000000000001`), negative amounts (`-0,001`), values above max (`10000000,001`) after blur+submit; accept `12,34` as 1234 kopecks. Use exact string validation/conversion (controlled text input or InputNumber stringMode proven not to round on blur); no clamp-to-zero/round-to-valid.
- Single loading indicator per view; stronger reset-visible and field-level validation assertions.

## Constraints

- Preserve all API/domain/FIFO/snapshot behavior and existing 198 tests (update tests where component structure changes).
- Keep form/table/drawer functionality and accessible labels; all UI text Russian.
- `next build` must not touch `data/app.db`; no new heavy dependencies.
- Update README for new routes, brand/design system, logo source and shell behavior; keep SQL/expected numbers accurate.
