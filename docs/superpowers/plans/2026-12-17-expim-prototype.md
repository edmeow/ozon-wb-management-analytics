# Прототип управленческой аналитики EXPIM — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Реализовать работающий локальный веб-прототип управленческой аналитики по `docs/02-prototype-specification.md`: Next.js + SQLite + Ant Design, FIFO, KPI, отчёты, API, формы, тесты, README и готовность к Render Free.

**Architecture:** Один Next.js App Router проект: серверный `app/page.tsx` (`force-dynamic`) загружает начальные данные через доменный слой, клиентский `DashboardClient` обновляет их через `/api/*`; SQLite инициализируется лениво в `lib/db.ts`; FIFO и отчёты — в `lib/accounting.ts`; все Route Handlers валидируют вход Zod и преобразуют доменные ошибки в 400/404/422/500.

**Tech Stack:** Node.js 24 LTS, TypeScript strict, Next.js 16.5.3 (App Router), React 19.3.1, SQLite через `better-sqlite3` 13.2.0, `antd` 6.7.4 + `@ant-design/nextjs-registry` 1.3.0 + `dayjs`, Zod 4.6.7, Vitest 5.1.2 + React Testing Library + jsdom. Версии зафиксировать в `package.json` и `package-lock.json`.

**Spec:** `docs/02-prototype-specification.md`

## Global Constraints

- Node.js 24 LTS: `.node-version` = `24`, `package.json#engines.node` = `>=24`; TypeScript `strict: true`.
- Деньги в БД/API — целые неотрицательные копейки (`*_kop`), в UI — рубли; ввод рублей переводится в копейки `Math.round(рубли * 100)`. Даты в БД/API — `YYYY-MM-DD`, в UI — `DD.MM.YYYY`. Маржинальность: `revenue > 0 ? Math.round(profit * 10000 / revenue) / 100 : null`; в UI `23,33%` или `—`. Язык UI/ошибок/README — русский, идентификаторы — английские.
- SQLite-схема — ровно 7 таблиц и индексы из раздела 4.3 спецификации; `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, WAL для файловой БД. `getDb()` ленивый singleton в `globalThis`; при первом вызове создаёт каталог, применяет `lib/schema.sql`, при пустой `products` загружает `data/seed.json` и пересчитывает FIFO в одной транзакции. `resetDb` очищает таблицы в порядке внешних ключей, сбрасывает `sqlite_sequence`, заново загружает seed и пересчитывает FIFO в одной транзакции. Seed-состояние: `products 2, receipts 3, stock_lots 3, sales 3, sale_lines 3, expenses 3, fifo_allocations 4`.
- `app/page.tsx` и все Route Handlers с БД: `export const dynamic = 'force-dynamic'`; все API-ответы с `Cache-Control: no-store`; `next build` не открывает БД и не требует `data/app.db`; `next.config.ts` содержит `serverExternalPackages: ['better-sqlite3']`; `data/app.db*` в `.gitignore`.
- FIFO: продажи по `(sales.occurred_at ASC, sales.id ASC, sale_lines.id ASC)`, партии товара с `lot_date <= occurred_at` по `(lot_date ASC, id ASC)`; при равной дате поступление доступно продаже; списание `min(остаток партии, непокрытое количество)`. После каждого добавления поступления/продажи `fifo_allocations` полностью пересобирается в той же транзакции. Нехватка остатка → 422 `INSUFFICIENT_STOCK` с откатом всей транзакции; отсутствие товара → 422 `PRODUCT_NOT_FOUND`; ошибки Zod/лишние поля/неверные даты/`from > to`/неполная пара дат → 400 `VALIDATION_ERROR`; несуществующая продажа → 404 `NOT_FOUND`. Возвратов, редактирования и удаления операций нет.
- Период отчёта — включительный `[from; to]` по дате продажи; без параметров — `MIN..MAX` дат операций из `receipts` и `sales` (пустая БД → `from/to = null`, нулевые KPI, `margin_pct = null`); остатки и их стоимость на дату `to` учитывают только FIFO-списания продаж с `occurred_at <= to` и партии с `lot_date <= to`. `GET /api/stock` без `date` использует последнюю дату операций.
- Контрольные значения seed за 01.12–07.12.2025: итого `690000/400000/129000/161000/23.33`, остаток `4 шт / 280000`; Товар А `450000/280000/85000/85000/18.89`, остаток `1/100000`; Товар Б `240000/120000/44000/76000/31.67`, остаток `3/180000`; Ozon `540000/300000/99000/141000/26.11`; WB `150000/100000/30000/20000/13.33`; FIFO-списания: продажа 1 — партия 1×1@80000 + партия 2×1@100000, продажа 2 — партия 2×1@100000, продажа 3 — партия 3×2@60000.
- Все 10 API-операций раздела 9 с точными DTO, полями и кодами 200/201/400/404/422/500; единый формат ошибки `{ "error": { "code", "message", "details"? } }`; тела и query-объекты валидируются strict-схемами Zod.
- UI на Ant Design: `AntdRegistry`, `ConfigProvider` `ruRU`, `dayjs.locale('ru')`, `<App>` для контекстного `message`; `Layout/Header`, `RangePicker`, 6 KPI (`Card`+`Statistic`), 5 вкладок («Обзор», «Товары», «Маркетплейсы», «Операции», «Остатки»), таблицы с итогами, `Table` с `expandable` для продаж, `SaleDetailsDrawer`, `ReceiptFormModal`, `SaleFormModal`, `Popconfirm` сброса; пустые таблицы — «Нет данных за выбранный период», ошибки API — `Alert`/`message`.
- Автотесты: `npm run test:run`, только `:memory:`-БД, без зависимости от `data/app.db`; 6 сценариев раздела 11 + валидация API + компонентные проверки. Сборка и запуск: `npm run typecheck`, `npm run test:run`, `npm run build`, `PORT=... npm start`.
- Работать в ветке `feat/expim-prototype`; каждый исполнитель коммитит только файлы своей задачи; не менять `docs/02-prototype-specification.md`, `docs/01-*`, `docs/03-*`, `docs/export/**`, `tools/docs-export/**`; не пушить.

## Review Focus

1. Остаток на раннюю дату не должен учитывать FIFO-списания будущих продаж: продажи 07.12 не уменьшают остаток на 05.12/06.12 (тест сценария 4: 05.12 — 500000 коп., 06.12 — 400000 коп.).
2. Backdated-поступление меняет списания и все зависимые метрики; при нехватке остатка не остаётся частичных строк в `sales`/`sale_lines`/`expenses`/`fifo_allocations` (тесты сценариев 2 и 3, API-тест 422).
3. Join расходов и нескольких FIFO-списаний не должен задваивать выручку/себестоимость/расходы: продажа 1 имеет два списания и одну строку расходов; суммы API и эталонного SQL должны совпадать (тест сценария 5 и проверка `getSaleDetails` в сценарии 1).
4. Строгая валидация: несуществующая календарная дата, неполная пара `from`/`to`, `from > to`, лишние query/body-поля, нецелые/отрицательные деньги, неверный `id` → 400; неизвестный товар → 422 `PRODUCT_NOT_FOUND`; несуществующая продажа → 404 (тесты задач 3 и 4).
5. Периоды без продаж и нулевая выручка: суммы 0, `margin_pct: null`, в KPI «—», пустой список площадок, корректный остаток на дату (сценарий 4 за 01.12–02.12 и компонентный тест KPI).

---

### Task 1: Каркас проекта, схема SQLite, seed и жизненный цикл БД

**Files:**
- Create: `package.json`, `package-lock.json`, `.node-version`, `.gitignore`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `next-env.d.ts` (сгенерируется Next; закоммитить)
- Create: `lib/schema.sql`, `data/seed.json`, `lib/types.ts`, `lib/db.ts`, `tests/helpers.ts`, `tests/db.test.ts`

**Interfaces:**
- Produces `lib/types.ts`: `Marketplace = 'ozon' | 'wb'`; `Period { from: string | null; to: string | null }`; `ExpensesBreakdown { commission_kop; logistics_kop; advertising_kop }`; `StockSummary { as_of: string | null; quantity: number; value_kop: number }`; `DashboardResponse` (поля раздела 9.2); `ProductReportItem`, `ProductsResponse`, `MarketplaceReportItem`, `MarketplacesResponse`; `ReceiptItem`, `ReceiptsResponse`; `SaleItem`, `SalesResponse`; `StockItem`, `StockResponse { date: string | null; items; totals: { quantity_remaining; value_kop } }`; `SaleDetailsResponse` (раздел 9.8); `ReceiptCreateResponse`, `SaleCreateResponse`, `ResetResponse`; `SeedCounts`; `InitialDashboardData { dashboard; products; marketplaces; receipts; sales; stock }`; `ApiErrorBody { error: { code: string; message: string; details?: unknown } }`.
- Produces `lib/db.ts`: `createDb(dbPath: string): Database` (открывает, pragmas, `initDb`), `initDb(db: Database): void` (schema + seed при пустой `products`), `seedDb(db: Database): SeedCounts` (транзакционная загрузка seed в пустую БД), `resetDb(db: Database): { seeded: SeedCounts; period: Period }`, `getDb(): Database` (ленивый singleton в `globalThis`), `setDbForTests(db: Database | null): void` (устанавливает/сбрасывает singleton для тестовых Route Handlers). Путь: `process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'app.db')`. `createTestDb()` в `tests/helpers.ts` возвращает `createDb(':memory:')` с seed; `useTestDb()` создаёт такую БД, вызывает `setDbForTests(db)` и возвращает её.
- Consumes/Produces: Task 1 создаёт `lib/accounting.ts` с `export function recalculateFifo(db: Database): void` и полным алгоритмом из раздела 5.1 (чтобы seed сразу давал 4 списания); Task 2 расширяет этот модуль остальными функциями и тестами.

**Steps:**
- [ ] **Step 1: Создать конфигурацию проекта и установить зависимости.** `package.json`: `private: true`, скрипты `dev: "next dev"`, `build: "next build"`, `start: "next start -H 0.0.0.0 -p ${PORT:-3000}"`, `test: "vitest"`, `test:run: "vitest run"`, `typecheck: "tsc --noEmit"`, `engines.node: ">=24"`. Установить runtime: `next@16.5.3 react@19.3.1 react-dom@19.3.1 antd@6.7.4 @ant-design/nextjs-registry@1.3.0 dayjs better-sqlite3@13.2.0 zod@4.6.7`; dev: `typescript @types/node @types/react @types/react-dom @types/better-sqlite3 vitest@5.1.2 @testing-library/react @testing-library/jest-dom jsdom`. `tsconfig.json`: strict, `jsx: preserve`, `moduleResolution: bundler`, `noEmit`, `incremental`, `plugins: [{ name: "next" }]`, `paths: { "@/*": ["./*"] }`, include `next-env.d.ts`, `**/*.ts`, `**/*.tsx`, `.next/types/**/*.ts`. `vitest.config.ts`: `resolve.alias['@'] = root`, `test.environment = 'node'`, `test.include = ['tests/**/*.test.{ts,tsx}']`. `next.config.ts`: `serverExternalPackages: ['better-sqlite3']`. `.gitignore`: `node_modules`, `.next`, `data/app.db*`, `.env*.local`, `coverage`, `*.tsbuildinfo`. `.node-version`: `24`.
- [ ] **Step 2: Написать падающий тест БД** в `tests/db.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { initDb, resetDb } from '@/lib/db';
import { createTestDb } from './helpers';

describe('База данных и seed', () => {
  it('загружает seed и пересчитывает FIFO идемпотентно', () => {
    const db = createTestDb();
    const counts = () => Object.fromEntries(
      ['products', 'receipts', 'stock_lots', 'sales', 'sale_lines', 'expenses', 'fifo_allocations'].map(
        (t) => [t, (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n],
      ),
    );
    expect(counts()).toEqual({ products: 2, receipts: 3, stock_lots: 3, sales: 3, sale_lines: 3, expenses: 3, fifo_allocations: 4 });
    initDb(db);
    expect(counts().products).toBe(2);
    expect(counts().fifo_allocations).toBe(4);
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1);
    db.close();
  });

  it('resetDb очищает изменения и возвращает seed и период', () => {
    const db = createTestDb();
    db.prepare("INSERT INTO products (internal_sku, name, unit) VALUES ('C', 'Товар В', 'шт')").run();
    const result = resetDb(db);
    expect(result.seeded).toEqual({ products: 2, receipts: 3, stock_lots: 3, sales: 3, sale_lines: 3, expenses: 3, fifo_allocations: 4 });
    expect(result.period).toEqual({ from: '2025-12-01', to: '2025-12-07' });
    expect((db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number }).n).toBe(2);
    db.close();
  });
});
```
- [ ] **Step 3: Запустить тест и убедиться, что он падает** (`npm run test:run -- tests/db.test.ts`) из-за отсутствующих модулей.
- [ ] **Step 4: Реализовать схему, seed, типы и БД.** `lib/schema.sql` — дословно DDL из раздела 4.3. `data/seed.json` — дословно JSON из раздела 6.5. `lib/db.ts` — по контракту выше; `initDb` выполняет `db.exec(schema)` (читать `lib/schema.sql` через `fs.readFileSync(path.join(process.cwd(), 'lib', 'schema.sql'), 'utf8')` в момент вызова, не на верхнем уровне модуля), проверяет `COUNT(*) FROM products`, при 0 запускает транзакцию `seedDb`; `seedDb` вставляет товары с явными `id`, поступления+партии, продажи+строки+расходы с явными `id` и вызывает `recalculateFifo(db)`; `resetDb` в одной транзакции удаляет `fifo_allocations, expenses, sale_lines, sales, stock_lots, receipts, products`, делает `DELETE FROM sqlite_sequence`, вызывает внутреннюю загрузку seed + `recalculateFifo`, возвращает counts и период `{ from: period.from, to: period.to }` (через `getPeriod`/SQL min-max из `receipts` и `sales`). `lib/accounting.ts` на этом шаге содержит только `recalculateFifo` из раздела 5.1. Тесты не должны открывать файловую БД.
- [ ] **Step 5: Запустить `npm run test:run -- tests/db.test.ts` — PASS; закоммитить** `feat: scaffold prototype with sqlite schema and seed`.

---

### Task 2: Валидация, доменное ядро FIFO/метрик и эталонный SQL

**Files:**
- Create: `lib/validation.ts`, `lib/report.sql`
- Modify: `lib/accounting.ts` (расширить до полного доменного слоя)
- Create: `tests/accounting.test.ts`

**Interfaces:**
- Produces `lib/validation.ts`: `isoDateSchema`, `periodQuerySchema` (strict, `from`/`to` только парой, `from <= to`), `dateQuerySchema` (strict, `date?`), `saleIdParamSchema` (строка `/^[1-9]\d*$/` → положительное целое), `createReceiptSchema` → `CreateReceiptInput`, `createSaleSchema` → `CreateSaleInput` (все по разделу 5.6/9.9/9.10: strict, trim строк ≤200, целые `quantity >= 1`, `_kop >= 0`, `marketplace` только `ozon|wb`, `expenses` strict с default 0, лишние поля запрещены); `ValidationError extends Error { details: Array<{ path: string; message: string }> }`.
- Produces errors в `lib/validation.ts`: `InsufficientStockError { productId; productName; date; required; available }` с сообщением `Недостаточно остатка товара «<name>» на <date>: требуется <required> шт, доступно <available> шт`; `ProductNotFoundError { productId }` с сообщением `Товар с id <id> не найден`; `NotFoundError` с сообщением `Продажа не найдена`.
- Produces `lib/accounting.ts` (без runtime-импорта Node/БД модулей, только `import type` — модуль безопасно импортировать в клиентские компоненты для `calcMarginPct`): `calcMarginPct(revenueKop: number, profitKop: number): number | null`; `recalculateFifo(db: Database): void`; `getDashboard(db, from?, to?): DashboardResponse`; `getProductsReport(db, from?, to?): ProductsResponse`; `getMarketplacesReport(db, from?, to?): MarketplacesResponse`; `getReceipts(db, from?, to?): ReceiptsResponse`; `getSales(db, from?, to?): SalesResponse`; `getStock(db, date?): StockResponse`; `getSaleDetails(db, saleId): SaleDetailsResponse | null`; `createReceipt(db, input: CreateReceiptInput): ReceiptCreateResponse`; `createSale(db, input: CreateSaleInput): SaleCreateResponse`.
- Produces `lib/report.sql`: CTE-запрос из раздела 10 с `WITH params(date_from, date_to) AS (VALUES (?, ?))` вместо литералов дат; порядок строк и колонки как в разделе 10.
- Consumes: `lib/db.ts` тестовый helper, `lib/types.ts`, `data/seed.json` через `createTestDb()`.

**Steps:**
- [ ] **Step 1: Написать падающие тесты сценариев 1–5** в `tests/accounting.test.ts` (использовать `createTestDb()`; после каждого теста `db.close()`):
  1. FIFO и остатки на 07.12: списания продажи 1 — `[{stock_lot_id:1, quantity:1, unit_cost_kop:80000, cost_kop:80000}, {stock_lot_id:2, quantity:1, unit_cost_kop:100000, cost_kop:100000}]`, продажи 2 — партия 2 ×1@100000, продажи 3 — партия 3 ×2@60000; `getStock(db, '2025-12-07')` — партии 1/2/3 с остатками 0/1/3 и стоимостью 0/100000/180000, `totals {quantity_remaining:4, value_kop:280000}`; `getSaleDetails(db, 1)` — 2 списания, расходы total 55000, totals `{cost_kop:180000, profit_kop:65000, margin_pct:21.67}`.
  2. Backdated-поступление 02.12, Товар А, 1 шт × 90000: `createReceipt`; продажа 1 = партия 1 + новая партия (170000), продажа 2 = партия 2 (100000), всего 4 списания; у Товара А себестоимость 270000, прибыль 95000; остаток Товара А 200000 (партия 2 — 2 шт).
  3. `createSale` Товар А 2 шт на 08.12 и отдельно на 02.12 → бросает `InsufficientStockError` с `available: 1`, `required: 2`; после каждой попытки counts `3/3/3/4`, dashboard совпадает с исходным.
  4. `getDashboard` за 01.12–07.12 → `690000/400000/129000/161000/23.33`, stock `{as_of:'2025-12-07', quantity:4, value_kop:280000}`; 05.12–06.12 → `450000/280000/85000/85000/18.89`, stock `{as_of:'2025-12-06', quantity:6, value_kop:400000}` (1 шт Товара А × 100000 + 5 шт Товара Б × 60000); 05.12–05.12 → `300000/180000/55000/65000/21.67`, stock на 05.12 `{quantity:7, value_kop:500000}` (2 шт Товара А × 100000 + 5 шт Товара Б × 60000); 01.12–02.12 → продаж нет, суммы 0, `margin_pct: null`, stock `{as_of:'2025-12-02', quantity:1, value_kop:80000}`. Без аргументов dashboard возвращает период `{from:'2025-12-01', to:'2025-12-07'}`.
  5. `getProductsReport` → Товар А `450000/280000/85000/85000/18.89`, stock `1/100000`; Товар Б `240000/120000/44000/76000/31.67`, stock `3/180000`; `getMarketplacesReport` → Ozon `540000/300000/99000/141000/26.11`, WB `150000/100000/30000/20000/13.33`; суммы по товарам равны суммам по площадкам и dashboard; `lib/report.sql` через `db.prepare(sql).all('2025-12-01','2025-12-07')` возвращает 4 строки с теми же числами и `margin_pct` 18.89/31.67/26.11/13.33.
- [ ] **Step 2: Запустить тесты — убедиться, что они падают** из-за отсутствующих экспортов/логики.
- [ ] **Step 3: Реализовать `lib/validation.ts`, `lib/accounting.ts`, `lib/report.sql`.** Требования к SQL/логике:
  - `periodQuerySchema`/даты: формат `^\d{4}-\d{2}-\d{2}$` + проверка календарной даты (обратное преобразование UTC-даты совпадает со строкой); `from` и `to` либо оба, либо ни одного; `from <= to`. `dateQuerySchema` допускает только `date`; лишние ключи → Zod error.
  - `getDashboard`: выручка/себестоимость/расходы за период по продажам; себестоимость строки — сумма `fifo_allocations.cost_kop` (агрегировать списания до join, чтобы не задваивать выручку/расходы); расходы — `commission+logistics+advertising` с `COALESCE(...,0)`; `expenses_breakdown` — три суммы; прибыль и маржа считаются в JS через `calcMarginPct`. Остаток на `to` — отдельный запрос по партиям `lot_date <= to`, использованное количество = сумма `fifo_allocations.quantity` только по продажам с `sales.occurred_at <= to`; при `to = null` → `{as_of:null, quantity:0, value_kop:0}`.
  - `getProductsReport` включает все товары, сортировка `product_id ASC`, нулевые метрики и `margin_pct: null` без продаж; остаток на `to` по каждому товару (0/null-период → 0). `getMarketplacesReport` включает только площадки с продажами за период, сортировка `marketplace ASC`.
  - `getReceipts`/`getSales`: без дат — все записи, с датами — включительный фильтр; сортировка `occurred_at DESC, id DESC`; поля точно как в 9.5/9.6; `margin_pct` в продажах считать через `calcMarginPct`.
  - `getStock`: если `date` не передан — максимум из `receipts.occurred_at` и `sales.occurred_at` (пусто → `{date:null, items:[], totals:{quantity_remaining:0,value_kop:0}}`); items — все партии с `lot_date <= date` (включая нулевой остаток), `quantity_used` — списания только по продажам с `occurred_at <= date`, сортировка `product_id ASC, lot_date ASC, lot_id ASC`; `value_kop = quantity_remaining * unit_cost_kop`.
  - `getSaleDetails`: вернуть `null`, если продажи нет; allocations сортировать по `fa.id ASC`; отсутствующая строка расходов трактуется как нули; `totals` считаются из line + allocations + expenses.
  - `createReceipt`: одна `db.transaction`: проверить товар (иначе `ProductNotFoundError`), вставить `receipts` и `stock_lots` (`lot_date = occurred_at`), вызвать `recalculateFifo`; вернуть DTO 9.9, `recalculated: true`.
  - `createSale`: одна `db.transaction`: проверить товар, вставить `sales`, `sale_lines`, `expenses` (отсутствующие расходы → 0), вызвать `recalculateFifo` (ошибка откатывает всё), получить allocations этой строки с `lot_date`, посчитать totals и вернуть DTO 9.10 (`recalculated: true`). Не полагаться на конкретные `fifo_allocations.id`.
  - `recalculateFifo`: `DELETE FROM fifo_allocations`, обход строк продаж и партий по правилам Global Constraints; при нехватке бросить `InsufficientStockError` с именем товара, датой, required (количество строки) и available (покрытое количество); для оптимизации можно вести остатки партий в Map, результат детерминирован.
  - `lib/report.sql`: дословная структура запроса раздела 10, только `VALUES (?, ?)`; не встраивать даты в код приложения.
- [ ] **Step 4: Запустить `npm run test:run -- tests/accounting.test.ts` — PASS; закоммитить** `feat: implement fifo accounting, reports and reference sql`.

---

### Task 3: Read API, валидация запросов и единый формат ошибок

**Files:**
- Create: `lib/http.ts`
- Create: `app/api/dashboard/route.ts`, `app/api/products/route.ts`, `app/api/marketplaces/route.ts`, `app/api/receipts/route.ts` (пока только GET), `app/api/sales/route.ts` (пока только GET), `app/api/sales/[id]/details/route.ts`, `app/api/stock/route.ts`
- Create/Modify: `tests/api.test.ts`

**Interfaces:**
- Produces `lib/http.ts`: `jsonResponse(data, status?)` (JSON + `Content-Type: application/json; charset=utf-8` + `Cache-Control: no-store`), `errorResponse(status, code, message, details?)`, `parseJsonBody(request, schema)` (невалидный JSON → `ValidationError([{path:'body', message:'Ожидается корректный JSON'}])`, затем `schema.parse`), `handleRouteError(error)` — маппинг: `ValidationError`/`ZodError` → 400 `VALIDATION_ERROR` (details — массив `{path, message}`, path через точку), `ProductNotFoundError` → 422 `PRODUCT_NOT_FOUND` (details `{product_id}`), `InsufficientStockError` → 422 `INSUFFICIENT_STOCK` (details `{product_id, date, required, available}` и message из ошибки), `NotFoundError` → 404 `NOT_FOUND`, прочее → 500 `INTERNAL_ERROR` с сообщением `Внутренняя ошибка сервера` без stack trace.
- Produces read endpoints (все `export const dynamic = 'force-dynamic'` и `export const runtime = 'nodejs'`; `GET(request: Request)`):
  - `GET /api/dashboard`, `/api/products`, `/api/marketplaces`: query `periodQuerySchema` из `Object.fromEntries(new URL(request.url).searchParams)`, вызвать соответствующую функцию без дат (default) или с `from/to`; 200 `jsonResponse`.
  - `GET /api/receipts`: тот же `periodQuerySchema` (фильтр по `from/to`, без них все записи) → `getReceipts`.
  - `GET /api/sales`: тот же `periodQuerySchema` → `getSales`.
  - `GET /api/stock`: `dateQuerySchema` → `getStock(db, date)`.
  - `GET /api/sales/[id]/details`: `saleIdParamSchema.parse(id)` (невалидный id → 400), `getSaleDetails`; `null` → бросить `NotFoundError`; 200.
- Consumes: `getDb`/`setDbForTests` (Task 1), `lib/accounting.ts` и `lib/validation.ts` (Task 2), `lib/types.ts`.

**Steps:**
- [ ] **Step 1: Написать падающие API-тесты чтения и валидации в `tests/api.test.ts`.** В `beforeEach`: `db = useTestDb()`; в `afterEach`: `setDbForTests(null); db.close()`. Хелпер `json(res) = await res.json()` и вызовы `GET(new Request('http://localhost/api/...'))`. Проверить:
  - `/api/dashboard` без параметров → 200, period 2025-12-01..2025-12-07, `revenue_kop 690000`, `cost_kop 400000`, `expenses_kop 129000`, `expenses_breakdown {69000,27000,33000}`, `profit_kop 161000`, `margin_pct 23.33`, `stock {as_of:'2025-12-07',quantity:4,value_kop:280000}`; с `?from=2025-12-05&to=2025-12-05` → 300000/180000/55000/65000/21.67; ответы имеют `Cache-Control: no-store` и JSON content-type.
  - `/api/products` и `/api/marketplaces` для 01.12–07.12 совпадают с эталоном раздела 9.3/9.4; `/api/marketplaces?from=2025-12-01&to=2025-12-02` → `items: []`.
  - `/api/receipts` без дат → 3 items в порядке id 3,2,1 с полями раздела 9.5; с `?from=2025-12-01&to=2025-12-03` → 2 items.
  - `/api/sales` без дат → 3 items, порядок 3,2,1, поля и totals раздела 9.6; с фильтром 05.12–06.12 → 2 items.
  - `/api/stock?date=2025-12-07` → 3 items и totals `4/280000`; без `date` → `date:'2025-12-07'`; `?date=2025-11-30` → `items:[]`, totals 0; `?date=2025-12-06` → остатки `1 шт А=100000` + `5 шт Б=300000` = 6 шт/400000.
  - `/api/sales/1/details` → поля раздела 9.8; `/api/sales/999/details` → 404 `NOT_FOUND`; `/api/sales/abc/details` и `/api/sales/0/details` → 400.
  - Валидация 400 `VALIDATION_ERROR` с details: `?from=2025-12-01` (без to), `?from=2025-12-07&to=2025-12-01`, `?from=2025-02-30&to=2025-03-01`, `?from=2025-12-01&to=2025-12-07&extra=1`, `/api/stock?date=2025-13-01`, `/api/stock?foo=bar`.
- [ ] **Step 2: Запустить тесты — убедиться, что падают** (нет Route Handlers/`lib/http.ts`).
- [ ] **Step 3: Реализовать `lib/http.ts` и 7 route-файлов чтения.** Не дублировать SQL в роутерах. В `handleRouteError` для `ZodError` использовать `error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message }))`; `jsonResponse` возвращает `NextResponse.json(...)` с указанными заголовками; `NextResponse` из `next/server`. Для `[id]/details` сигнатура Next 16: `GET(request: Request, context: { params: Promise<{ id: string }> })`, `const { id } = await context.params;`.
- [ ] **Step 4: `npm run test:run -- tests/api.test.ts` — PASS; закоммитить** `feat: add read api routes with validation and errors`.

---

### Task 4: Write API — добавление поступлений/продаж и сброс

**Files:**
- Modify: `app/api/receipts/route.ts` (добавить POST), `app/api/sales/route.ts` (добавить POST)
- Create: `app/api/reset/route.ts`
- Modify: `tests/api.test.ts`

**Interfaces:**
- Produces:
  - `POST /api/receipts`: `parseJsonBody(request, createReceiptSchema)` → `createReceipt(db, input)` → 201 `ReceiptCreateResponse`.
  - `POST /api/sales`: `parseJsonBody(request, createSaleSchema)` → `createSale(db, input)` → 201 `SaleCreateResponse`.
  - `POST /api/reset`: тело не читается, `resetDb(db)`, ответ 200 `{ status: 'ok', seeded, period }` (`ResetResponse`).
- Consumes: `createReceipt`, `createSale` (Task 2), `resetDb` (Task 1), `lib/http.ts` (Task 3).

**Steps:**
- [ ] **Step 1: Дописать падающие тесты в `tests/api.test.ts`** (хелпер `post(path, body)` с `method:'POST'`, `headers: {'Content-Type':'application/json'}`, `body: JSON.stringify(body)`):
  - Сценарий 6: `POST /api/sales` с WB, Товар Б, 1 шт, 120000, 08.12.2025, расходы `{commission_kop:12000, logistics_kop:5000, advertising_kop:3000}` → 201; проверить `sale` id 4, `line` id 4, `expenses.total_kop 20000`, allocations — партия 3 ×1@60000, totals `{revenue_kop:120000, cost_kop:60000, expenses_kop:20000, profit_kop:40000, margin_pct:33.33}`, `recalculated:true`; `GET /api/dashboard?from=2025-12-01&to=2025-12-08` → `810000/460000/149000/201000/24.81`, stock `{as_of:'2025-12-08', quantity:3, value_kop:220000}`; повторный POST 4 шт Товара Б на 09.12 → 422 `INSUFFICIENT_STOCK` с details `{product_id:2, date:'2025-12-09', required:4, available:3}` и сообщением по формату; counts после отказа `sales/sale_lines/expenses/fifo_allocations = 4/4/4/5`; `POST /api/reset` → 200 `{status:'ok', seeded:{...}, period:{from:'2025-12-01',to:'2025-12-07'}}`, counts `2/3/3/3/3/3/4`, dashboard снова `690000/400000/129000/161000/23.33/280000`.
  - Сценарий 3 (API): на seed `POST /api/sales` Товар А 2 шт на 08.12 и на 02.12 → 422 `INSUFFICIENT_STOCK`, `available:1`, counts не изменились, dashboard совпадает с исходным.
  - `POST /api/receipts`: пример из 9.9 (Товар А 2 шт × 110000 на 08.12, номер П-004) → 201 `receipt.id 4`, `lot.id 4`, `lot.lot_date === occurred_at`, `recalculated:true`; `POST /api/receipts` с `product_id:999` → 422 `PRODUCT_NOT_FOUND`; `POST /api/sales` с `product_id:999` → 422 `PRODUCT_NOT_FOUND`; отказ не меняет counts.
  - 400 `VALIDATION_ERROR`: лишнее поле в теле поступления/продажи, `marketplace:'other'`, дата `2025-02-30`, `quantity:0`, дробная цена `100.5`, отрицательные расходы, отсутствует обязательное поле, невалидный JSON (`body: '{'`).
- [ ] **Step 2: Запустить тесты — убедиться, что POST-тесты падают** (405/отсутствует экспорт).
- [ ] **Step 3: Реализовать POST-обработчики.** Все с `dynamic = 'force-dynamic'`, `runtime = 'nodejs'`. В каждом `try { ... } catch (error) { return handleRouteError(error); }`. `reset` возвращает `jsonResponse({ status: 'ok', ...resetDb(getDb()) })`.
- [ ] **Step 4: `npm run test:run -- tests/api.test.ts` — PASS; закоммитить** `feat: add write api endpoints and reset`.

---

### Task 5: UI-каркас, KPI, «Обзор», «Товары», «Маркетплейсы» и переключение периода

**Files:**
- Create: `app/layout.tsx`, `app/globals.css`, `app/page.tsx`
- Create: `lib/format.ts`, `lib/client-api.ts`
- Create: `components/DashboardClient.tsx`, `components/AppHeader.tsx`, `components/KpiCards.tsx`, `components/OverviewTab.tsx`, `components/ProductsTable.tsx`, `components/MarketplacesTable.tsx`
- Create: `tests/components.test.tsx`

**Interfaces:**
- Produces `lib/format.ts`: `formatRub(kop: number): string` (`Intl.NumberFormat('ru-RU', {minimumFractionDigits:2, maximumFractionDigits:2})` для `kop/100`, NBSP/узкие пробелы заменить на обычный пробел, суффикс ` ₽`; пример `690000 → '6 900,00 ₽'`), `formatPercent(pct: number | null): string` (`null → '—'`, иначе 2 знака с запятой + `%`), `formatDate(iso: string | null): string` (`DD.MM.YYYY` через dayjs, `null → '—'`).
- Produces `lib/client-api.ts`: `ClientApiError extends Error { status; code; details? }`; `apiFetch<T>(url: string, init?: RequestInit): Promise<T>` — выполняет fetch, при `!res.ok` читает `ApiErrorBody` и бросает `ClientApiError` с `error.message`, `error.code`, `error.details`; при сетевой ошибке/не-JSON — понятное сообщение `Не удалось выполнить запрос`.
- Produces components (все клиентские, кроме layout/page):
  - `AppHeader { period: Period; loading: boolean; onPeriodChange: (from: string, to: string) => void }`: `Layout.Header` с `Typography.Title` «Управленческая аналитика EXPIM», `DatePicker.RangePicker` (`format="DD.MM.YYYY"`, значение из `period` или `null`, пресеты «Весь период» = 01.12–07.12.2025 и «Декабрь 2025» = 01.12–31.12.2025, обе границы обязательны), при изменении вызывает `onPeriodChange(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'))`. Кнопки действий добавит Task 7.
  - `KpiCards { dashboard: DashboardResponse }`: 6 карточек в `Row/Col` (`Card`+`Statistic`): Выручка, Расходы (подпись «за период»), Себестоимость, Прибыль (зелёный `#3f8600` при `>=0`, красный `#cf1322` при `<0`), Маржинальность (`formatPercent`, `null → '—'`), Стоимость остатков (подпись «на <formatDate(as_of)>»). Значения — `formatRub`/`formatPercent`.
  - `OverviewTab { products: ProductReportItem[]; marketplaces: MarketplaceReportItem[] }`: две `Card` с inline SVG-диаграммами (столбцы выручки и прибыли по товарам; доли выручки/прибыль по площадкам); если суммарная выручка 0 — `Empty` «Нет данных за выбранный период».
  - `ProductsTable { items: ProductReportItem[]; loading?: boolean }`: `Table` колонок Товар (название + `internal_sku`), Продано, Выручка, Себестоимость, Расходы, Прибыль, Маржинальность, Остаток, Стоимость остатка; сортировка по умолчанию по прибыли `descend`, `sorter` для числовых колонок; `Table.Summary` с итогами (суммы, итоговая маржа через `calcMarginPct` из `lib/accounting.ts`); `locale.emptyText` = «Нет данных за выбранный период». Клик по строке и Drawer продаж товара добавит Task 6.
  - `MarketplacesTable { items: MarketplaceReportItem[]; loading?: boolean }`: колонки Площадка (`Tag`: Ozon — `blue`, Wildberries — `purple`), Выручка, Себестоимость, Расходы, Прибыль, Маржинальность; подвал с итогами; пустой текст «Нет данных за выбранный период».
  - `app/layout.tsx`: `AntdRegistry` → `ConfigProvider locale={ruRU}` → `App` → `{children}`; `import 'dayjs/locale/ru'; dayjs.locale('ru')`; `<html lang="ru">`, metadata title «Управленческая аналитика EXPIM».
  - `app/page.tsx`: `export const dynamic = 'force-dynamic'`; async server component: `getDb()`, `dashboard = getDashboard(db)`, `products = getProductsReport(db, dashboard.period.from ?? undefined, dashboard.period.to ?? undefined)`, `marketplaces = getMarketplacesReport(...)`, `receipts = getReceipts(...)`, `sales = getSales(...)`, `stock = getStock(db, dashboard.period.to ?? undefined)`; рендер `<DashboardClient initialData={{ dashboard, products, marketplaces, receipts, sales, stock }} />`.
  - `DashboardClient { initialData: InitialDashboardData }`: состояние `period`, `dashboard`, `products`, `marketplaces`, `loading`, `error`, `activeTab`; `refreshReadModels(from, to)` параллельно запрашивает `/api/dashboard`, `/api/products`, `/api/marketplaces` с query-парой (если даты есть) через `apiFetch`, обновляет состояние и `period` из dashboard; при ошибке показывает `Alert type="error"` с кнопкой «Повторить»; `Spin`/`Table loading` при загрузке; `Layout` + `AppHeader` + `KpiCards` + `Tabs` с тремя вкладками (Обзор/Товары/Маркетплейсы) и соответствующими компонентами. Позже Task 6/7 добавят вкладки «Операции»/«Остатки» и действия.
- Consumes: Task 1–4.

**Steps:**
- [ ] **Step 1: Написать падающий компонентный тест** `tests/components.test.tsx` (первая строка `// @vitest-environment jsdom`; импорт `@testing-library/jest-dom/vitest`; в `beforeAll` задать `window.matchMedia`, `ResizeObserver` и `window.getComputedStyle` при необходимости). Проверки: `formatRub(690000) === '6 900,00 ₽'`, `formatPercent(23.33) === '23,33%'`, `formatPercent(null) === '—'`, `formatDate('2025-12-01') === '01.12.2025'`, `formatDate(null) === '—'`; `render(<KpiCards dashboard={{...эталон раздела 9.2, margin_pct: 23.33}}/>)` содержит `23,33%`, `6 900,00 ₽`, `2 800,00 ₽`; при `margin_pct: null` карточка маржинальности содержит `—`.
- [ ] **Step 2: Запустить `npm run test:run -- tests/components.test.tsx` — убедиться, что падает.**
- [ ] **Step 3: Реализовать layout, страницу, format/client-api, KPI и три вкладки.** `globals.css`: `body { margin:0; background:#f5f5f5; }`, контент по центру `max-width:1440px`, отступы, адаптивная шапка. `DashboardClient` при смене периода передаёт новые даты в `refreshReadModels`; `RangePicker` заполнен периодом из initialData. Не использовать `@ant-design/charts` — только inline SVG. Не импортировать серверные модули (`better-sqlite3`, `lib/db.ts`) в клиентские компоненты. Для `calcMarginPct` импортировать из `lib/accounting.ts` (там только `import type`).
- [ ] **Step 4: `npm run typecheck` и `npm run test:run -- tests/components.test.tsx` — PASS; закоммитить** `feat: add dashboard shell, kpi and overview/product/marketplace views`.

---

### Task 6: «Операции», «Остатки», раскрытие FIFO, детализация продажи и продажи товара

**Files:**
- Create: `components/SalesTable.tsx`, `components/ReceiptsTable.tsx`, `components/StockTable.tsx`, `components/SaleDetailsDrawer.tsx`
- Modify: `components/DashboardClient.tsx`, `components/ProductsTable.tsx`, `tests/components.test.tsx`

**Interfaces:**
- Produces:
  - `SalesTable { items: SaleItem[]; loading?: boolean; onOpenDetails: (saleId: number) => void }`: колонки Дата, Площадка (`Tag`), Номер, Товар, Кол-во, Цена, Выручка, Себестоимость, Расходы, Прибыль, Маржинальность, действие «Детали»; `expandable`: при раскрытии строки лениво запрашивает `GET /api/sales/:id/details` через `apiFetch`, кэширует результат в состоянии, показывает вложенную `Table` FIFO-списаний (партия, дата партии, количество, себестоимость ед., себестоимость) и `Descriptions` расходов (комиссия, логистика, реклама, итого); при ошибке — `Alert`; кэш и `expandedRowKeys` сбрасываются при изменении `items`. Пустой текст «Нет данных за выбранный период».
  - `ReceiptsTable { items: ReceiptItem[]; loading?: boolean }`: колонки Дата, Номер, Поставщик, Товар, Кол-во, Цена закупки, Сумма, Партия (id и дата); пустой текст «Нет данных за выбранный период».
  - `StockTable { data: StockResponse; loading?: boolean }`: колонки Товар, Партия, Дата партии, Получено, Израсходовано, Остаток, Себестоимость ед., Стоимость остатка; для `quantity_remaining === 0` — `Tag` «израсходована»; `Table.Summary` с итогами `quantity_remaining`/`value_kop` из `data.totals`; пустой текст «Нет данных на выбранную дату».
  - `SaleDetailsDrawer { saleId: number | null; onClose: () => void }`: `Drawer` шириной 640, при `saleId != null` запрашивает `/api/sales/:id/details`, показывает `Spin`, при 404 — `Alert` «Продажа не найдена»; `Descriptions` продажи/строки, `Table` FIFO, `Descriptions` расходов, `Statistic` себестоимости/прибыли/маржинальности (формат через `formatRub`/`formatPercent`).
  - `ProductsTable` расширяется props `{ items; sales: SaleItem[]; loading?: boolean; onOpenSale: (saleId: number) => void }`: клик по строке открывает `Drawer` с таблицей продаж этого товара за период (дата, площадка, количество, цена, выручка, себестоимость, расходы, прибыль) и кнопкой «Детали» → `onOpenSale(sale.id)`.
  - `DashboardClient` расширяется: состояния `receipts`, `sales`, `stock`, `stockDate`, `saleDetailsId`; `refreshAll(from, to, stockDateArg?)` запрашивает все 6 read-endpoints (`/api/dashboard`, `/api/products`, `/api/marketplaces`, `/api/receipts?from&to`, `/api/sales?from&to`, `/api/stock?date=<stockDateArg ?? to>`); при смене периода `stockDate` становится новым `to`; вкладка «Операции» — внутренние `Tabs` «Продажи»/«Поступления» с `SalesTable`/`ReceiptsTable`; вкладка «Остатки» — `DatePicker` (`DD.MM.YYYY`, значение `stockDate`), кнопка «На дату» (запрос `/api/stock?date=...`, обновление `stock`/`stockDate`), `StockTable`; рендер `SaleDetailsDrawer`.
- Consumes: Task 5 `DashboardClient`, `apiFetch`, `format`, types; API Task 3.

**Steps:**
- [ ] **Step 1: Дописать падающий компонентный тест** в `tests/components.test.tsx`: `StockTable` с данными раздела 9.7 показывает тег «израсходована» у партии 1 и итог `2 800,00 ₽`; `SaleDetailsDrawer` при `fetch`, возвращающем 404 `{error:{code:'NOT_FOUND',message:'Продажа не найдена'}}`, показывает «Продажа не найдена» (мок `globalThis.fetch`, `vi.restoreAllMocks()` после теста).
- [ ] **Step 2: Запустить тесты — убедиться, что падают.**
- [ ] **Step 3: Реализовать компоненты и интеграцию в `DashboardClient`.** Не дублировать fetch-логику: использовать `apiFetch`. При ошибке загрузки stock вкладки — `Alert` с сообщением. `Table` с `scroll={{ x: 'max-content' }}` для широких таблиц, `pagination={false}` или `pageSize: 10` (объём прототипа мал). После изменения `items` в `SalesTable` очищать кэш деталей.
- [ ] **Step 4: `npm run typecheck` и `npm run test:run -- tests/components.test.tsx` — PASS; закоммитить** `feat: add operations, stock and sale details views`.

---

### Task 7: Формы добавления, сброс данных, обновление всех показателей и обработка ошибок

**Files:**
- Create: `components/ReceiptFormModal.tsx`, `components/SaleFormModal.tsx`
- Modify: `components/AppHeader.tsx`, `components/DashboardClient.tsx`, `tests/components.test.tsx`

**Interfaces:**
- Produces `ReceiptFormModal { open: boolean; products: ProductReportItem[]; defaultDate: string; onCancel: () => void; onSuccess: () => void }`: `Modal`+`Form` (у формы `name="receipt-form"`), поля с доступными подписями: Дата поступления (`DatePicker`, обязательное, начальное значение `dayjs(defaultDate)`), Товар (`Select`, обязательное, значения `product_id`, подпись `name (internal_sku)`), Количество (`InputNumber`, integer ≥1, начальное 1), Цена закупки за единицу, ₽ (`InputNumber`, ≥0, `step=0.01`, `precision=2`, обязательное), Номер поступления и Поставщик (`Input`, ≤200, необязательные). При submit: `occurred_at = date.format('YYYY-MM-DD')`, `unit_cost_kop = Math.round(unitCostRub * 100)`, POST `/api/receipts` через `apiFetch`; success `message.success('Поступление добавлено, показатели пересчитаны')`, закрыть/сбросить форму, вызвать `onSuccess()`; ошибка — `Alert type="error"` с сообщением сервера (или `message.error`), форма остаётся открытой, `onSuccess` не вызывается; loading на кнопке.
- Produces `SaleFormModal { open: boolean; products: ProductReportItem[]; defaultDate: string; onCancel: () => void; onSuccess: () => void }`: поля Дата продажи (`defaultDate`), Площадка (`Select`: Ozon `ozon`, Wildberries `wb`, обязательное), Товар (`Select`, обязательное), Количество (`InputNumber` integer ≥1, начальное 1), Цена продажи за единицу, ₽ (`InputNumber` ≥0, `step=0.01`, `precision=2`, обязательное), Номер продажи (`Input`, ≤200), Комиссия/Логистика/Реклама, ₽ (`InputNumber` ≥0, `step=0.01`, `precision=2`, по умолчанию 0). DTO как в 9.10: все суммы в копейках через `Math.round(v*100)`, `expenses` всегда объект с тремя полями; POST `/api/sales`; 422 `INSUFFICIENT_STOCK` показывает в `Alert type="error"` текст сервера (например `Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт`), форма открыта, данные не меняются; success `message.success('Продажа добавлена, показатели пересчитаны')`, закрыть/сбросить, `onSuccess()`.
- Extends `AppHeader`: кнопки «Добавить поступление», «Добавить продажу», «Сбросить данные» (`Popconfirm` с вопросом «Сбросить данные к тестовым из ТЗ?»), props `onAddReceipt`, `onAddSale`, `onReset`, `resetting`.
- Extends `DashboardClient`: состояния `receiptOpen`, `saleOpen`, `resetting`; кнопки в шапке и в шапке вкладки «Операции» открывают соответствующие модалки; `defaultDate = period.to ?? dayjs().format('YYYY-MM-DD')`; `onSuccess` закрывает модалку и вызывает `refreshAll(period.from, period.to, stockDate)`; `onReset`: POST `/api/reset`, `message.success('Демо-данные восстановлены')`, установить period из ответа, `stockDate = response.period.to`, закрыть модалки/детали, `refreshAll(response.period.from, response.period.to, response.period.to)`; ошибка reset — `message.error`; все кнопки блокируются на время запроса.
- Consumes: Task 5/6 `DashboardClient`, `AppHeader`, `apiFetch`; Task 4 write API.

**Steps:**
- [ ] **Step 1: Дописать падающий компонентный тест формы продажи** в `tests/components.test.tsx`: мок `globalThis.fetch` возвращает `new Response(JSON.stringify({error:{code:'INSUFFICIENT_STOCK', message:'Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт', details:{...}}}), { status: 422, headers: {'Content-Type':'application/json'} })`. Отрендерить `<ConfigProvider><App><SaleFormModal open products={[{product_id:2, internal_sku:'B', name:'Товар Б', ...нулевые метрики}]} defaultDate="2025-12-08" onCancel={onCancel} onSuccess={onSuccess} /></App></ConfigProvider>`. Выбрать площадку Wildberries, товар Товар Б, количество 4, цену 1200, нажать кнопку отправки; `await screen.findByText(/Недостаточно остатка товара «Товар Б»/)`; `expect(onSuccess).not.toHaveBeenCalled()`; `expect(onCancel).not.toHaveBeenCalled()`. Поля должны иметь доступные подписи (`Form.Item label`/`aria-label`), чтобы тест находил их через `getByLabelText`.
- [ ] **Step 2: Запустить тест — убедиться, что падает.**
- [ ] **Step 3: Реализовать модалки, кнопки и reset.** Использовать `App.useApp().message` (компоненты находятся внутри `<App>` из layout), `Form` с `form.resetFields()`/`setFieldsValue` при открытии. Для даты использовать `dayjs(iso)`; при отправке `date.format('YYYY-MM-DD')`. Денежные поля `InputNumber` с `min={0}`, `precision={2}`, `step={0.01}`, `style={{ width: '100%' }}`. При ошибке `apiFetch` показывать `error.message` в `Alert` (для 422) и `message.error` при необходимости; не закрывать форму. После успеха сбрасывать ошибку.
- [ ] **Step 4: `npm run typecheck` и `npm run test:run` — PASS; закоммитить** `feat: add receipt and sale forms with reset and refresh`.

---

### Task 8: README, финальная приёмка и готовность к Render Free

**Files:**
- Create: `README.md`
- Modify (только при необходимости): конфигурация запуска/`.gitignore`

**Interfaces:**
- Produces: русскоязычный README с разделами: описание и возможности; стек; локальный запуск (Node 24, `npm ci`, `npm run dev`, `npm run build`, `PORT=3000 npm start`, `npm run test:run`, `npm run typecheck`); переменные окружения (`PORT`, `HOST`, `DB_PATH`, `NODE_VERSION`); первичная инициализация и сброс; все API-эндпоинты с примерами `curl` и кодами ошибок; тестовые данные и ожидаемые цифры раздела 7; эталонный SQL-запрос (вставить SQL из раздела 10); деплой на Render Free (Web Service, build `npm ci && npm run build`, start `npm start`, `NODE_VERSION=24`, `HOST=0.0.0.0`, health check, пошагово); ограничения Render Free (сон 15 минут, пробуждение ~1 минута, эфемерный диск, один инстанс, сборка без БД, не production); структура проекта и ограничения прототипа.
- Consumes: все предыдущие задачи.

**Steps:**
- [ ] **Step 1: Написать `README.md` по контракту выше**, проверить, что в нём есть все обязательные пункты критерия приёмки 13 и SQL-запрос раздела 10.
- [ ] **Step 2: Проверить чистоту и полный прогон:** `npm run typecheck`, `npm run test:run`, `npm run build` (без `data/app.db`). Убедиться, что `data/app.db` отсутствует после сборки; если появился — исправить ленивую инициализацию и повторить.
- [ ] **Step 3: Закоммитить** `docs: add prototype readme and deployment guide`.

---

## Final Verification

После выполнения всех задач контроллер выполняет полную проверку (команды из корня проекта; сервер запускать на свободном порту, например 3123):

```bash
rm -f data/app.db data/app.db-shm data/app.db-wal
npm run typecheck
npm run test:run
npm run build
test ! -e data/app.db
PORT=3123 HOST=127.0.0.1 npm start > /tmp/opencode/expim-start.log 2>&1 &
```

Дождаться ответа `GET http://127.0.0.1:3123/api/dashboard` (curl с повтором), затем одной Node-командой (`fetch`) проверить: `/` отвечает 200 и содержит `Управленческая аналитика EXPIM`; dashboard за 01.12–07.12 возвращает `690000/400000/129000/161000/23.33/280000`; `/api/stock?date=2025-12-05` возвращает `value_kop 500000`; `POST /api/reset` возвращает counts `2/3/3/3/3/3/4`; `POST /api/sales` с продажей 4 шт Товара Б на 09.12 возвращает 422 `INSUFFICIENT_STOCK`; после проверки остановить сервер (`kill`) и удалить `data/app.db*`. Ожидается: все команды с кодом 0, тесты и сборка без ошибок, в логе старта нет обращений к БД во время `next build`.
