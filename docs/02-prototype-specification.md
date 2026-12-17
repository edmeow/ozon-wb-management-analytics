# Задание 2. Спецификация прототипа управленческой аналитики

Документ задаёт implementation-ready спецификацию прототипа управленческой аналитики для компании, продающей товары на Ozon и Wildberries: стек, структуру проекта, упрощённую модель данных SQLite с соответствием канонической модели документа 1, бизнес-правила FIFO и расчёта прибыли, тестовые данные и ожидаемые результаты, интерфейс руководителя, контракты API, эталонный SQL-запрос, автотесты, критерии приёмки, запуск и деплой. По этому документу прототип можно реализовать без дополнительных архитектурных решений.

## 1. Цель и границы

### 1.1. Цель

Спроектировать и специфицировать работающий локальный прототип (веб-приложение с одной ссылкой) для руководителя компании, который:

- видит ключевые показатели за выбранный период: выручку, себестоимость, расходы, прибыль, маржинальность и стоимость остатков;
- видит разбивку показателей по товарам и маркетплейсам и переходит к детализации;
- видит операции (поступления и продажи), FIFO-списания по партиям и расходы по конкретной продаже;
- добавляет поступление или продажу через интерфейс и сразу видит пересчитанные показатели;
- получает понятную ошибку, если продажа не покрывается остатком на её дату;
- может одной кнопкой вернуть демонстрационные данные из ТЗ.

### 1.2. Что входит в границы

- Технологический стек и требования к деплою на Render Free web service.
- Структура проекта Next.js и назначение модулей.
- Упрощённая модель данных SQLite (7 таблиц) и явная таблица соответствия каноническим сущностям и таблицам документа 1.
- Бизнес-правила FIFO, полного пересчёта, расчёта метрик, периода и остатков.
- Тестовые данные из ТЗ, их представление в `data/seed.json` и ожидаемые результаты в рублях и копейках.
- Состав экранов интерфейса руководителя на Ant Design.
- Контракты HTTP API: параметры, DTO, примеры ответов, коды ошибок 400/404/422.
- Эталонный исполняемый SQL-запрос SQLite для отчётности (с маркером `-- sqlite-report`).
- План автотестов на Vitest (6 сценариев, минимум по ТЗ — 3).
- Критерии приёмки, инструкции локального запуска и деплоя, ограничения и направления развития.

### 1.3. Что не входит в границы

- Код прототипа, `seed.json`, тесты и README создаются на этапе реализации; в этом документе они описаны как требования и образцы.
- Реальные интеграции с API Ozon и Wildberries, синхронизация, сырые ответы API, идемпотентность внешних событий.
- Возвраты и отмены (`return`, `return_line`), обратный FIFO и `return_reversal` — модель и документ 1 предусматривают их расширение, прототип их не реализует.
- Аутентификация, роли, многопользовательская работа, аудит, редактирование и удаление операций (в прототипе операции только добавляются, данные сбрасываются в seed).
- Многострочные поступления и продажи, несколько складов и аккаунтов площадок, налоги и общехозяйственные расходы.
- Production-эксплуатация: PostgreSQL, очереди, фоновые воркеры, резервное копирование.

### 1.4. Термины и общие соглашения

- **Канонические имена сущностей** (документ 1): `product`, `marketplace_listing`, `receipt`, `receipt_line`, `stock_lot`, `sale`, `sale_line`, `return`, `return_line`, `expense`, `fifo_allocation`, `stock_movement`, `financial_operation`, `raw_payload`, `sync_run`. В прототипе используются таблицы `products`, `receipts`, `stock_lots`, `sales`, `sale_lines`, `expenses`, `fifo_allocations`; маркетплейс хранится полем `marketplace` у продажи. Соответствие зафиксировано в разделе 4.4.
- **Деньги.** В БД и API все суммы — целые неотрицательные числа в копейках с суффиксом `_kop` (`revenue_kop`, `cost_kop`, `unit_price_kop` и т. д.). В интерфейсе суммы показываются в рублях с двумя знаками после запятой; ввод в формах — в рублях с пересчётом в копейки (`Math.round(рубли * 100)`). Плавающие числа для денег не используются.
- **Количество** — целые положительные единицы товара (шт).
- **Даты.** В БД и API — строки ISO `YYYY-MM-DD`; в интерфейсе — `DD.MM.YYYY` через `dayjs`. Все примеры датированы декабрём 2025 года.
- **Маржинальность** — процент с округлением до двух знаков; в API число (например, `23.33`) или `null` при выручке 0; в интерфейсе — с запятой и знаком процента (`23,33%`), при `null` — «—».
- **Период отчёта** — включительный интервал дат продаж `[from; to]`.
- **Язык** — интерфейс, сообщения об ошибках и документация на русском; идентификаторы, имена таблиц/полей, коды и код — на английском.

## 2. Технологический стек и деплой

### 2.1. Стек

| Слой | Технология | Назначение и требования |
|---|---|---|
| Runtime | Node.js 24 LTS | Зафиксировать в `.node-version` (`24`) и `package.json` (`engines.node: ">=24"`). |
| Язык | TypeScript (strict) | Строгая типизация DTO, доменных функций и ответов API. |
| Фреймворк | Next.js, App Router (актуальная стабильная версия) | Один проект: серверные компоненты для первичной отрисовки, клиентские компоненты для фильтров/форм/деталей, Route Handlers под `app/api/**/route.ts`. Одна ссылка, без CORS и отдельного backend. |
| БД | SQLite через `better-sqlite3` | Явные SQL-запросы, синхронный API, транзакции через `db.transaction(...)`, включённые внешние ключи. |
| UI | Ant Design (`antd`), `@ant-design/nextjs-registry`, `ConfigProvider` с локалью `ruRU`, `dayjs` | `AntdRegistry` в корневом `app/layout.tsx`, `ConfigProvider locale={ruRU}`, `dayjs.locale('ru')`. Компоненты: `Layout`, `Header`, `Card`, `Statistic`, `DatePicker.RangePicker`, `Tabs`, `Table`, `Form`, `InputNumber`, `Select`, `Modal`, `Drawer`, `Tag`, `Alert`, `Button`, `message`, `Descriptions`. |
| Валидация | Zod | Схемы query-параметров и тел запросов; ошибки преобразуются в 400 с деталями по полям. |
| Графики | `@ant-design/charts` / `@ant-design/plots` или inline SVG | Простые столбчатые/круговые диаграммы на вкладке «Обзор»; допустима собственная SVG-реализация без тяжёлых зависимостей. |
| Тесты | Vitest + React Testing Library | Unit-тесты FIFO и метрик, интеграционные тесты Route Handlers и доменных функций на тестовой БД, при необходимости компонентные тесты (jsdom). |
| Форматирование | `Intl.NumberFormat('ru-RU')` | Рубли с двумя знаками (`6 900,00 ₽`), проценты с запятой (`23,33%`), даты `DD.MM.YYYY`. |

Перечень зависимостей: runtime — `next`, `react`, `react-dom`, `antd`, `@ant-design/nextjs-registry`, `dayjs`, `better-sqlite3`, `zod`, при необходимости `@ant-design/charts` или `@ant-design/plots`; dev — `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `@types/better-sqlite3`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`. Версии фиксируются в `package-lock.json`; `better-sqlite3` должен быть совместим с Node.js 24 (нативный модуль собирается/устанавливается при `npm ci`).

### 2.2. Требования к Next.js и работе с БД

- `next build` не должен открывать БД и читать `data/seed.json` из БД-зависимых модулей на этапе сборки: подключение к SQLite создаётся лениво при первом запросе/вызове `getDb()`, а не на верхнем уровне модулей.
- Страница `app/page.tsx` и все Route Handlers, обращающиеся к БД, экспортируют `export const dynamic = 'force-dynamic';` (и не используют статическую генерацию). Это гарантирует, что при `next build` не выполняется статический рендер с запросом к БД, а при каждом запросе читаются актуальные данные.
- `getDb()` возвращает singleton-подключение (кэшируется в `globalThis`, чтобы переживать hot reload в dev), при первом вызове:
  1. создаёт каталог для файла БД (`fs.mkdirSync(path.dirname(dbPath), { recursive: true })`);
  2. открывает БД `new Database(dbPath)` (путь: `process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'app.db')`; для тестов допустим `:memory:`);
  3. выполняет `PRAGMA foreign_keys = ON;` и `PRAGMA journal_mode = WAL;` (для файловой БД), `PRAGMA busy_timeout = 5000;`;
  4. применяет `lib/schema.sql` (идемпотентные `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`);
  5. если таблица `products` пуста, загружает `data/seed.json` и выполняет полный пересчёт FIFO в одной транзакции.
- Инициализация схемы и seed при старте/первом запросе идемпотентна: повторный вызов не дублирует данные. При пустом эфемерном диске после перезапуска Render БД автоматически создаётся и наполняется seed.
- `POST /api/reset` очищает все таблицы, сбрасывает `sqlite_sequence`, заново загружает `data/seed.json` и пересчитывает FIFO в одной транзакции.

### 2.3. Деплой на Render Free

| Параметр | Значение |
|---|---|
| Тип сервиса | Render Web Service, план Free, runtime Node.js |
| Build Command | `npm ci && npm run build` |
| Start Command | `npm start`, где `start` = `next start -H 0.0.0.0 -p $PORT` |
| Переменные окружения | `NODE_VERSION=24`; `PORT` Render задаёт автоматически и передаёт в процесс; `HOST=0.0.0.0` (значение по умолчанию для привязки); опционально `DB_PATH=data/app.db` |
| Файл БД | `data/app.db` создаётся в runtime каталоге приложения, в репозиторий не коммитится (`.gitignore`) |
| Health check | `GET /` или `GET /api/dashboard` (после прогрева) |
| Сброс демо-данных | `POST /api/reset` и кнопка «Сбросить данные» в интерфейсе |

Ограничения Render Free, которые обязательно учесть и отразить в README:

- **Сон через 15 минут бездействия.** Первый запрос после сна «разбудит» сервис; пробуждение занимает около 1 минуты. Интерфейс в это время может показывать загрузку, повторный запрос после прогрева должен открывать приложение.
- **Эфемерный диск.** Файл `data/app.db` существует только в пределах жизни инстанса; при перезапуске, передеплое или переносе инстанса изменения теряются. Это приемлемо для демо: при первом запросе схема и seed создаются заново. Для сохранения данных нужен платный persistent disk или внешняя СУБД.
- **Один инстанс.** SQLite-файл не предназначен для горизонтального масштабирования и общей файловой системы между инстансами; сервис запускается в одном экземпляре.
- **Сборка без БД.** На этапе `next build` файла БД может не быть; сборка обязана проходить без обращений к БД благодаря ленивой инициализации и `force-dynamic`.
- **Бесплатный тариф не для production.** Лимиты и условия Render могут меняться; прототип демонстрирует функциональность, а не обслуживает реальные финансовые данные.

## 3. Структура проекта

### 3.1. Дерево каталогов (ориентир)

```text
expim-prototype/
├── app/
│   ├── layout.tsx                    # AntdRegistry, ConfigProvider (ruRU), dayjs.locale('ru'), metadata
│   ├── page.tsx                      # серверная страница: force-dynamic, загрузка initial data, рендер DashboardClient
│   ├── globals.css
│   └── api/
│       ├── dashboard/route.ts        # GET /api/dashboard
│       ├── products/route.ts         # GET /api/products
│       ├── marketplaces/route.ts     # GET /api/marketplaces
│       ├── receipts/route.ts         # GET/POST /api/receipts
│       ├── sales/route.ts            # GET/POST /api/sales
│       ├── sales/[id]/details/route.ts  # GET /api/sales/:id/details
│       ├── stock/route.ts            # GET /api/stock
│       └── reset/route.ts            # POST /api/reset
├── components/
│   ├── DashboardClient.tsx           # клиентский контейнер: состояние периода, вкладки, загрузка данных
│   ├── AppHeader.tsx                 # Header, DatePicker.RangePicker, кнопки действий, Popconfirm сброса
│   ├── KpiCards.tsx                  # Card + Statistic: 6 KPI
│   ├── OverviewTab.tsx               # графики по товарам и площадкам
│   ├── ProductsTable.tsx             # Table по товарам, раскрытие/переход к детализации
│   ├── MarketplacesTable.tsx         # Table по маркетплейсам
│   ├── SalesTable.tsx                # Table продаж с expandable (FIFO, расходы)
│   ├── ReceiptsTable.tsx             # Table поступлений
│   ├── StockTable.tsx                # Table остатков на дату
│   ├── ReceiptFormModal.tsx          # Modal + Form добавления поступления
│   ├── SaleFormModal.tsx             # Modal + Form добавления продажи и расходов
│   └── SaleDetailsDrawer.tsx         # Drawer детализации продажи
├── lib/
│   ├── db.ts                         # подключение SQLite, initDb, seedDb, resetDb, getDb
│   ├── schema.sql                    # DDL SQLite (раздел 4.3)
│   ├── accounting.ts                 # FIFO, полный пересчёт, метрики, отчёты, остатки, детализация
│   ├── validation.ts                 # Zod-схемы query и DTO, InsufficientStockError, ProductNotFoundError
│   ├── format.ts                     # форматирование рублей/процентов/дат для UI
│   ├── report.sql                    # эталонный SQL-запрос отчётности (раздел 10)
│   └── types.ts                      # общие типы DTO и ответов
├── data/
│   ├── seed.json                     # тестовые данные ТЗ (раздел 6)
│   └── app.db                        # runtime SQLite, в .gitignore
├── tests/
│   ├── helpers.ts                    # createTestDb(), загрузка seed, фикстуры
│   ├── accounting.test.ts            # FIFO, backdated-пересчёт, метрики, агрегации
│   ├── api.test.ts                   # Route Handlers: 201/400/404/422, reset
│   └── components.test.tsx           # React Testing Library: отображение KPI/«—» (jsdom)
├── package.json
├── package-lock.json
├── next.config.ts
├── tsconfig.json
├── vitest.config.ts
├── .gitignore                        # node_modules, .next, data/app.db*, .env*.local, coverage
├── .node-version                     # 24
└── README.md                         # запуск, деплой, ограничения, API, SQL, тестовые данные
```

### 3.2. Назначение модулей и правила зависимостей

| Модуль | Ответственность | Не должен делать |
|---|---|---|
| `lib/db.ts` | Открыть БД, применить `schema.sql`, загрузить seed при пустой БД, предоставить `resetDb`, `seedDb`, `getDb`; транзакции. | Содержать бизнес-правила FIFO и расчёта метрик. |
| `lib/schema.sql` | DDL SQLite всех 7 таблиц и индексов. | Содержать данные или запросы. |
| `lib/accounting.ts` | `recalculateFifo(db)`, `getDashboard(db, from, to)`, `getProductsReport`, `getMarketplacesReport`, `getStock(db, date)`, `getSaleDetails(db, saleId)`, создание поступления/продажи с пересчётом. Чистые функции расчёта маржи и агрегации. | Отвечать на HTTP-запросы и форматировать рубли. |
| `lib/validation.ts` | Zod-схемы query-параметров и DTO; типы ошибок валидации и бизнес-правил. | Обращаться к SQLite. |
| `app/api/**/route.ts` | Парсинг запроса, Zod-валидация, вызов функций из `lib/accounting.ts`, преобразование ошибок в HTTP-статусы и JSON, `dynamic = 'force-dynamic'`. | Содержать SQL и бизнес-логику. |
| `app/page.tsx`, `components/**` | Серверная первичная отрисовка и клиентские компоненты Ant Design; загрузка данных через `/api/*` при смене периода, добавлении операций и сбросе. | Напрямую обращаться к SQLite из браузера. |
| `tests/**` | Vitest: тестовая БД `:memory:`, seed, сценарии раздела 11. | Зависеть от файла `data/app.db`. |

Поток данных: UI → Route Handler → Zod → `lib/accounting.ts` → `lib/db.ts` → SQLite. После успешного `POST /api/receipts` или `POST /api/sales` сервер уже пересчитал FIFO и метрики в той же транзакции; клиент повторно запрашивает `GET /api/dashboard`, `/api/products`, `/api/marketplaces`, `/api/receipts`, `/api/sales`, `/api/stock` для текущего периода без полной перезагрузки страницы.

### 3.3. Скрипты `package.json`

| Скрипт | Команда | Назначение |
|---|---|---|
| `dev` | `next dev` | Локальная разработка, http://localhost:3000. |
| `build` | `next build` | Production-сборка без доступа к БД. |
| `start` | `next start -H 0.0.0.0 -p ${PORT:-3000}` | Production-запуск; на Render `$PORT` задан средой. Допустима запись `next start -H 0.0.0.0 -p $PORT` при запуске через shell Render. |
| `test` | `vitest` | Тесты в watch-режиме локально. |
| `test:run` | `vitest run` | Однократный прогон тестов для CI и приёмки. |

## 4. Модель данных

### 4.1. Соглашения и осознанные упрощения

- СУБД прототипа — SQLite (файл `data/app.db`); включены внешние ключи (`PRAGMA foreign_keys = ON`).
- Первичные ключи — `INTEGER PRIMARY KEY AUTOINCREMENT`; внешние ключи — `INTEGER`.
- Даты — `TEXT` в формате `YYYY-MM-DD` с `CHECK`-проверкой формата; сравнение и сортировка строк корректны лексикографически.
- Суммы — `INTEGER` в копейках, суффикс `_kop`; количества — `INTEGER > 0`.
- `marketplace` — поле продажи со значениями `'ozon'`, `'wb'`; отдельной таблицы `marketplace_listings` в прототипе нет.
- **Одна строка на документ:** поступление создаёт ровно одну партию (`stock_lots.receipt_id UNIQUE`, строка поступления объединена с партией), продажа содержит ровно одну строку (`sale_lines.sale_id UNIQUE`). Таблица `sale_lines` сохранена для соответствия канонической модели и ссылок `fifo_allocations.sale_line_id`.
- **Расходы продажи:** одна строка `expenses` на продажу (`sale_id UNIQUE`) с разбивкой `commission_kop`, `logistics_kop`, `advertising_kop`; итог расхода продажи — сумма трёх полей.
- **Остатки без `stock_movements`:** остаток партии вычисляется как `quantity_received - SUM(fifo_allocations.quantity)`, так как возвратов и прочих движений в прототипе нет.
- **Возвратов нет:** в `fifo_allocations` только списания продаж; нет `return_line_id` и `allocation_type`.
- **Только добавление:** API не изменяет и не удаляет отдельные поступления/продажи; сброс выполняется через `POST /api/reset`.

### 4.2. ER-диаграмма

```mermaid
erDiagram
    PRODUCTS ||--o{ STOCK_LOTS : "партии товара"
    PRODUCTS ||--o{ SALE_LINES : "строки продаж"
    RECEIPTS ||--|| STOCK_LOTS : "создаёт партию"
    SALES ||--|| SALE_LINES : "содержит строку"
    SALES ||--|| EXPENSES : "расходы продажи"
    SALE_LINES ||--o{ FIFO_ALLOCATIONS : "FIFO-списания"
    STOCK_LOTS ||--o{ FIFO_ALLOCATIONS : "источник себестоимости"

    PRODUCTS {
        INTEGER id PK
        TEXT internal_sku UK
        TEXT name
        TEXT unit
    }
    RECEIPTS {
        INTEGER id PK
        TEXT receipt_number
        TEXT supplier
        TEXT occurred_at
    }
    STOCK_LOTS {
        INTEGER id PK
        INTEGER receipt_id FK
        INTEGER product_id FK
        TEXT lot_date
        INTEGER quantity_received
        INTEGER unit_cost_kop
    }
    SALES {
        INTEGER id PK
        TEXT marketplace
        TEXT sale_number
        TEXT occurred_at
    }
    SALE_LINES {
        INTEGER id PK
        INTEGER sale_id FK
        INTEGER product_id FK
        INTEGER quantity
        INTEGER unit_price_kop
    }
    EXPENSES {
        INTEGER id PK
        INTEGER sale_id FK
        INTEGER commission_kop
        INTEGER logistics_kop
        INTEGER advertising_kop
    }
    FIFO_ALLOCATIONS {
        INTEGER id PK
        INTEGER sale_line_id FK
        INTEGER stock_lot_id FK
        INTEGER quantity
        INTEGER unit_cost_kop
        INTEGER cost_kop
    }
```

### 4.3. SQLite DDL (`lib/schema.sql`)

```sql
-- Схема прототипа управленческой аналитики (SQLite).
-- Денежные суммы хранятся в целых копейках (суффикс _kop); даты — TEXT 'YYYY-MM-DD'.

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    internal_sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'шт' CHECK (length(unit) > 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_number TEXT,
    supplier TEXT,
    occurred_at TEXT NOT NULL
        CHECK (occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS receipts_occurred_idx ON receipts (occurred_at);

-- Партия одновременно является строкой поступления: в прототипе одно поступление — одна партия.
CREATE TABLE IF NOT EXISTS stock_lots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_id INTEGER NOT NULL UNIQUE REFERENCES receipts(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    lot_date TEXT NOT NULL
        CHECK (lot_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    quantity_received INTEGER NOT NULL CHECK (quantity_received > 0),
    unit_cost_kop INTEGER NOT NULL CHECK (unit_cost_kop >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS stock_lots_fifo_idx
    ON stock_lots (product_id, lot_date, id);

CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    marketplace TEXT NOT NULL CHECK (marketplace IN ('ozon', 'wb')),
    sale_number TEXT,
    occurred_at TEXT NOT NULL
        CHECK (occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS sales_occurred_idx ON sales (occurred_at);
CREATE INDEX IF NOT EXISTS sales_marketplace_occurred_idx ON sales (marketplace, occurred_at);

-- В прототипе у продажи ровно одна строка (sale_id UNIQUE).
CREATE TABLE IF NOT EXISTS sale_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL UNIQUE REFERENCES sales(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_kop INTEGER NOT NULL CHECK (unit_price_kop >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS sale_lines_product_idx ON sale_lines (product_id);

-- Одна строка расходов на продажу с разбивкой по категориям.
CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL UNIQUE REFERENCES sales(id) ON DELETE CASCADE,
    commission_kop INTEGER NOT NULL DEFAULT 0 CHECK (commission_kop >= 0),
    logistics_kop INTEGER NOT NULL DEFAULT 0 CHECK (logistics_kop >= 0),
    advertising_kop INTEGER NOT NULL DEFAULT 0 CHECK (advertising_kop >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fifo_allocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_line_id INTEGER NOT NULL REFERENCES sale_lines(id) ON DELETE CASCADE,
    stock_lot_id INTEGER NOT NULL REFERENCES stock_lots(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost_kop INTEGER NOT NULL CHECK (unit_cost_kop >= 0),
    cost_kop INTEGER GENERATED ALWAYS AS (quantity * unit_cost_kop) STORED,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (sale_line_id, stock_lot_id)
);

CREATE INDEX IF NOT EXISTS fifo_allocations_stock_lot_idx
    ON fifo_allocations (stock_lot_id);
```

### 4.4. Соответствие сущностям и таблицам документа 1

| Таблица/поле прототипа | Сущность документа 1 | Таблица документа 1 (PostgreSQL) | Что упрощено и как переносится |
|---|---|---|---|
| `products` | `product` | `catalog.products` | Оставлены `internal_sku`, `name`, `unit`; необязательные `category`, `is_active` не входят в прототип. |
| `receipts` | `receipt` | `inventory.receipts` | Только шапка документа (`receipt_number`, `supplier`, `occurred_at`); `source`, `external_id`, `idempotency_key`, `raw_payload_id` отсутствуют — все операции ручные. |
| `stock_lots` | `receipt_line` + `stock_lot` | `inventory.receipt_lines`, `inventory.stock_lots` | Строка поступления объединена с партией: `receipt_id UNIQUE`, `product_id`, `lot_date` (= `receipts.occurred_at`), `quantity_received`, `unit_cost_kop`. При развитии разделяется на `receipt_lines` и `stock_lots` (1:1). |
| Остаток партии (вычисляемый) | `stock_movement` | `inventory.stock_movements` | Отдельная таблица движений не ведётся: остаток = `quantity_received − SUM(fifo_allocations.quantity)`; эквивалент суммы `quantity_delta` движений прихода `+quantity_received` и списаний `−quantity`. |
| `sales` | `sale` | `sales.sales` | Площадка хранится полем `marketplace` (`'ozon'`/`'wb'`); `account_id`, `external_id`, `status`, `source` отсутствуют; `sale_number` — человекочитаемый номер для UI. |
| `sale_lines` | `sale_line` | `sales.sale_lines` | Одна строка на продажу (`sale_id UNIQUE`); нет `listing_id` (привязки к `marketplace_listing`); `revenue_kop = quantity * unit_price_kop` вычисляется в запросах. |
| `expenses` | `expense` | `finance.expenses` | Вместо строк по категориям — одна строка на продажу с колонками `commission_kop`, `logistics_kop`, `advertising_kop`, что эквивалентно трём `expense` с категориями `commission`, `logistics`, `advertising` и `sale_id`. Расходы вне продаж (аренда, зарплаты, реклама периода) не поддерживаются. |
| `fifo_allocations` | `fifo_allocation` | `finance.fifo_allocations` | Только `allocation_type = 'sale'`: нет `return_line_id` и обратных записей `return_reversal`; остальные поля совпадают (`sale_line_id`, `stock_lot_id`, `quantity`, `unit_cost_kop`, `cost_kop`). |
| Поле `sales.marketplace` | `marketplace_listing.marketplace` + `sale.marketplace` | `catalog.marketplace_listings`, `sales.sales` | Отдельные листинги с внешними ID Ozon/WB не ведутся; товар продажи определяется через `sale_lines.product_id`. |
| Не входят в прототип | `marketplace_listing`, `return`, `return_line`, `stock_movement`, `financial_operation`, `raw_payload`, `sync_run` | `catalog.marketplace_listings`, `sales.returns`, `sales.return_lines`, `inventory.stock_movements`, `finance.financial_operations`, `integration.raw_payloads`, `integration.sync_runs` | Зарезервированы для развития по документу 1: возвраты и обратный FIFO, интеграции и идемпотентность, сверка с отчётами площадок. |

Упрощение намеренное и не противоречит документу 1: логическое ядро (товар — партия — продажа — FIFO-списание — расход) сохранено, а правила и формулы переносимы на PostgreSQL-схему без изменения смысла.

### 4.5. Инварианты прототипа

- `stock_lots.receipt_id` уникален; `stock_lots.lot_date` равна `receipts.occurred_at` соответствующего поступления; `stock_lots.product_id` совпадает с товаром поступления.
- `sale_lines.sale_id` уникален; `expenses.sale_id` уникален; каждая продажа имеет строку и строку расходов (нулевые значения допустимы).
- `fifo_allocations.cost_kop` — генерируемый столбец `quantity * unit_cost_kop`; `unit_cost_kop` совпадает с `stock_lots.unit_cost_kop`.
- Для каждой строки продажи сумма `fifo_allocations.quantity` равна `sale_lines.quantity`; для каждой партии сумма списанных количеств не превышает `quantity_received`. Отрицательный остаток невозможен.
- `fifo_allocations` — производные данные: после любого добавления поступления или продажи таблица полностью очищается и пересобирается в той же транзакции.
- Итоговые показатели по товарам, по площадкам и общий итог согласованы: сумма выручки/себестоимости/расходов/прибыли по товарам равна сумме по площадкам и общему итогу.

## 5. Бизнес-правила и расчёты

### 5.1. FIFO-списание

Правила:

1. Продажи обрабатываются в хронологическом порядке по дате продажи `sales.occurred_at`, при равной дате — по возрастанию `sales.id` (затем `sale_lines.id`, но в прототипе у продажи одна строка).
2. Для продажи на дату `D` доступны партии того же товара с `stock_lots.lot_date <= D` (поступление в тот же день уже доступно продаже этого дня: при равной дате поступление идёт раньше продажи).
3. Партии перебираются в порядке `(stock_lots.lot_date ASC, stock_lots.id ASC)` (детерминированный tie-break по `id`).
4. Из партии списывается `min(остаток партии, непокрытое количество строки продажи)`; создаётся строка `fifo_allocations` с `quantity`, `unit_cost_kop = stock_lots.unit_cost_kop` и вычисляемым `cost_kop`.
5. Если после перебора всех доступных партий количество строки продажи не покрыто, продажа отклоняется целиком: ошибка `INSUFFICIENT_STOCK`, HTTP 422, транзакция откатывается, частичных записей нет.
6. Остаток партии после всех списаний: `remaining = quantity_received − COALESCE(SUM(fifo_allocations.quantity), 0)`. Остаток товара — сумма остатков его партий; стоимость остатка — сумма `remaining * unit_cost_kop` по партиям.

Псевдокод полного пересчёта:

```ts
function recalculateFifo(db: Database): void {
  db.exec('DELETE FROM fifo_allocations');
  const lines = db.prepare(`
    SELECT sl.id AS sale_line_id, sl.product_id, sl.quantity, s.occurred_at
    FROM sale_lines sl
    JOIN sales s ON s.id = sl.sale_id
    ORDER BY s.occurred_at ASC, s.id ASC, sl.id ASC
  `).all();

  for (const line of lines) {
    let need = line.quantity;
    const lots = db.prepare(`
      SELECT l.id, l.lot_date, l.quantity_received, l.unit_cost_kop
      FROM stock_lots l
      WHERE l.product_id = ? AND l.lot_date <= ?
      ORDER BY l.lot_date ASC, l.id ASC
    `).all(line.product_id, line.occurred_at);

    for (const lot of lots) {
      if (need === 0) break;
      const used = db.prepare(`
        SELECT COALESCE(SUM(quantity), 0) AS used
        FROM fifo_allocations WHERE stock_lot_id = ?
      `).get(lot.id).used;
      const available = lot.quantity_received - used;
      if (available <= 0) continue;
      const take = Math.min(available, need);
      db.prepare(`
        INSERT INTO fifo_allocations (sale_line_id, stock_lot_id, quantity, unit_cost_kop)
        VALUES (?, ?, ?, ?)
      `).run(line.sale_line_id, lot.id, take, lot.unit_cost_kop);
      need -= take;
    }
    if (need > 0) {
      throw new InsufficientStockError(line.product_id, line.occurred_at, line.quantity, line.quantity - need);
    }
  }
}
```

Примечания к реализации:

- Так как `DELETE FROM fifo_allocations` выполняется в начале, при обходе партий суммировать использование можно и по уже пересчитанным строкам; запрос `SUM(quantity)` по `stock_lot_id` корректен. Эквивалентная оптимизация — вести массив остатков в памяти; результат детерминированно совпадает.
- Сортировка продаж `(occurred_at, sale id)` и партий `(lot_date, id)` полностью задаёт результат; при равной дате поступление всегда доступно продаже (условие `lot_date <= occurred_at`).
- В прототипе полный пересчёт истории допустим и обязателен после каждого изменения (см. документ 1, раздел 5.4): объём данных мал, а результат совпадает с инкрементальным пересчётом от минимальной затронутой даты.

### 5.2. Транзакции, пересчёт и ошибка 422

- `POST /api/receipts`: в одной транзакции `db.transaction(...)` вставляются `receipts` и `stock_lots`, затем вызывается `recalculateFifo(db)`. Ошибка на любом шаге откатывает всё.
- `POST /api/sales`: в одной транзакции вставляются `sales`, `sale_lines`, `expenses`, затем вызывается `recalculateFifo(db)`. Если новой продаже (или любой другой продаже при пересчёте) не хватает остатка, выбрасывается `InsufficientStockError`, транзакция откатывается: не сохраняются ни продажа, ни строка, ни расходы, ни изменения `fifo_allocations`.
- `POST /api/reset` и первичная загрузка seed также выполняют полный пересчёт в одной транзакции.
- `InsufficientStockError` содержит `product_id`, `date`, `required`, `available`; Route Handler преобразует его в HTTP 422 с кодом `INSUFFICIENT_STOCK` и понятным сообщением на русском.
- Ошибка «товар не найден» при создании поступления/продажи (`product_id` отсутствует в `products`) — HTTP 422 с кодом `PRODUCT_NOT_FOUND` (формат запроса корректен, но ссылка на сущность невалидна по смыслу).
- Валидационные ошибки Zod (формат даты, нецелые/отрицательные копейки, `from > to`, неизвестная площадка, лишние поля) — HTTP 400 с кодом `VALIDATION_ERROR` и списком полей.

### 5.3. Формулы показателей

| Показатель | Формула (в копейках) | Пояснение |
|---|---|---|
| Выручка строки продажи | `revenue_kop = quantity * unit_price_kop` | Цена за единицу в копейках. |
| Себестоимость строки продажи | `cost_kop = SUM(fifo_allocations.cost_kop)` по `sale_line_id` | Сумма FIFO-списаний; при отсутствии списаний (невозможно для валидной продажи) — 0. |
| Расходы продажи | `expenses_kop = commission_kop + logistics_kop + advertising_kop` | Разбивка хранится в `expenses`; отсутствующая строка расходов трактуется как нули. |
| Прибыль | `profit_kop = revenue_kop − cost_kop − expenses_kop` | Может быть отрицательной. |
| Маржинальность | `margin_pct = revenue_kop > 0 ? round(profit_kop * 10000 / revenue_kop) / 100 : null` | Округление до 2 знаков; при выручке 0 API возвращает `null`, UI показывает «—». Целочисленное `Math.round` исключает ошибки плавающей точки. |
| Стоимость остатка | `value_kop = SUM(remaining * stock_lots.unit_cost_kop)` | `remaining = quantity_received − использовано в FIFO на дату`. |

Правила агрегации:

- Выручка, себестоимость, расходы и прибыль аддитивны: показатели за период суммируются по строкам продаж (и расходам этих продаж).
- Маржинальность не суммируется: она всегда пересчитывается как `прибыль / выручка` на уровне агрегата (общий итог, товар, площадка).
- Округление маржинальности выполняется только в конце, после суммирования прибыли и выручки.
- Денежные поля API возвращают целые копейки; в UI перевод в рубли выполняется только при отображении (`kop / 100`).

### 5.4. Период отчёта и остатки на дату

- Параметры `from` и `to` задают включительный интервал по дате продажи `sales.occurred_at`: `from <= occurred_at <= to`. Фильтр периода применяется к выручке, себестоимости, расходам, прибыли, маржинальности и списку продаж.
- Расходы продажи попадают в период по дате продажи (отдельной даты у `expenses` нет).
- Остатки и стоимость остатков на конец периода считаются на дату `to`: учитываются партии с `lot_date <= to` и все FIFO-списания продаж с `sales.occurred_at <= to` (в том числе продаж, не попавших в отчётный период, если они были раньше/в пределах `to`).
- Для `GET /api/stock?date=` используется переданная дата `date`; если параметр не передан — последняя дата операций в БД (максимум из `receipts.occurred_at` и `sales.occurred_at`; для seed — `2025-12-07`).
- Если `from` и `to` не переданы, период по умолчанию — полный диапазон данных: `from = MIN(дата операций)`, `to = MAX(дата операций)` по `receipts` и `sales` (для seed — `2025-12-01` … `2025-12-07`). Если передана только одна граница — 400 `VALIDATION_ERROR`. Если БД пуста — `period.from = null`, `period.to = null`, метрики нулевые, `margin_pct = null`.
- В интерфейсе при загрузке RangePicker заполняется датами периода по умолчанию; изменение периода перезапрашивает KPI, товары, площадки, операции и остатки на дату `to`.

### 5.5. Возвраты

Возвраты в прототипе не реализуются: в тестовых данных и функциональных требованиях их нет. Модель прототипа не содержит `return`/`return_line`, а `fifo_allocations` — только списания продаж. Расширение возвратов (обратные записи `return_reversal`, восстановление партий, пересчёт от минимальной затронутой даты) описано в документе 1 (разделы 5.3, 5.4) и разделе 13.

### 5.6. Валидация входных данных

| Поле / параметр | Правило |
|---|---|
| `from`, `to`, `date`, `occurred_at` | Строка `YYYY-MM-DD`, существующая календарная дата; для периода `from <= to`; обе границы передаются вместе или не передаются. |
| `marketplace` | Одно из `'ozon'`, `'wb'`. |
| `product_id` | Целое положительное число; товар должен существовать (иначе 422). |
| `quantity` | Целое число `>= 1`. |
| `unit_price_kop`, `unit_cost_kop` | Целое число `>= 0` (копейки). |
| `commission_kop`, `logistics_kop`, `advertising_kop` | Целые числа `>= 0`, по умолчанию 0. |
| `receipt_number`, `sale_number`, `supplier` | Необязательные строки, обрезанные от пробелов, разумная длина (до 200 символов). |
| Лишние поля | Запрещены (`z.object(...).strict()`), ошибка 400. |

## 6. Тестовые данные

Тестовые данные из ТЗ хранятся в `data/seed.json` и загружаются идемпотентно: при первом запуске пустой БД и при `POST /api/reset`. Числа в БД — копейки; в таблицах ниже указаны рубли и копейки.

### 6.1. Товары

| `id` | `internal_sku` | `name` | `unit` |
|---:|---|---|---|
| 1 | `A` | Товар А | шт |
| 2 | `B` | Товар Б | шт |

### 6.2. Поступления и партии

Каждое поступление создаёт шапку `receipts` и одну партию `stock_lots` с той же датой.

| Поступление `id` | Номер | Поставщик | Дата | Товар | Кол-во | Цена закупки, ₽ | `unit_cost_kop` | Партия `id` |
|---:|---|---|---|---|---:|---:|---:|---:|
| 1 | П-001 | Поставщик 1 | 01.12.2025 | Товар А (id 1) | 1 | 800,00 | 80000 | 1 |
| 2 | П-002 | Поставщик 1 | 03.12.2025 | Товар А (id 1) | 3 | 1 000,00 | 100000 | 2 |
| 3 | П-003 | Поставщик 2 | 04.12.2025 | Товар Б (id 2) | 5 | 600,00 | 60000 | 3 |

Суммы поступлений (справочно): 800,00 ₽ (80000 коп.), 3 000,00 ₽ (300000 коп.), 3 000,00 ₽ (300000 коп.).

### 6.3. Продажи

| Продажа `id` | Номер | Площадка | Дата | Товар | Кол-во | Цена продажи, ₽ | `unit_price_kop` | Выручка, ₽ | Выручка, коп. | Строка `id` |
|---:|---|---|---|---|---:|---:|---:|---:|---:|---:|
| 1 | OZ-001 | Ozon (`ozon`) | 05.12.2025 | Товар А | 2 | 1 500,00 | 150000 | 3 000,00 | 300000 | 1 |
| 2 | WB-001 | Wildberries (`wb`) | 06.12.2025 | Товар А | 1 | 1 500,00 | 150000 | 1 500,00 | 150000 | 2 |
| 3 | OZ-002 | Ozon (`ozon`) | 07.12.2025 | Товар Б | 2 | 1 200,00 | 120000 | 2 400,00 | 240000 | 3 |

### 6.4. Расходы продаж

| Продажа `id` | Комиссия, ₽ (коп.) | Логистика, ₽ (коп.) | Реклама, ₽ (коп.) | Итого, ₽ (коп.) |
|---:|---:|---:|---:|---:|
| 1 (Ozon, Товар А) | 300,00 (30000) | 100,00 (10000) | 150,00 (15000) | 550,00 (55000) |
| 2 (WB, Товар А) | 150,00 (15000) | 50,00 (5000) | 100,00 (10000) | 300,00 (30000) |
| 3 (Ozon, Товар Б) | 240,00 (24000) | 120,00 (12000) | 80,00 (8000) | 440,00 (44000) |
| **Итого** | **690,00 (69000)** | **270,00 (27000)** | **330,00 (33000)** | **1 290,00 (129000)** |

### 6.5. `data/seed.json`

```json
{
  "products": [
    { "id": 1, "internal_sku": "A", "name": "Товар А", "unit": "шт" },
    { "id": 2, "internal_sku": "B", "name": "Товар Б", "unit": "шт" }
  ],
  "receipts": [
    {
      "id": 1,
      "receipt_number": "П-001",
      "supplier": "Поставщик 1",
      "occurred_at": "2025-12-01",
      "product_id": 1,
      "quantity": 1,
      "unit_cost_kop": 80000
    },
    {
      "id": 2,
      "receipt_number": "П-002",
      "supplier": "Поставщик 1",
      "occurred_at": "2025-12-03",
      "product_id": 1,
      "quantity": 3,
      "unit_cost_kop": 100000
    },
    {
      "id": 3,
      "receipt_number": "П-003",
      "supplier": "Поставщик 2",
      "occurred_at": "2025-12-04",
      "product_id": 2,
      "quantity": 5,
      "unit_cost_kop": 60000
    }
  ],
  "sales": [
    {
      "id": 1,
      "marketplace": "ozon",
      "sale_number": "OZ-001",
      "occurred_at": "2025-12-05",
      "product_id": 1,
      "quantity": 2,
      "unit_price_kop": 150000,
      "expenses": {
        "commission_kop": 30000,
        "logistics_kop": 10000,
        "advertising_kop": 15000
      }
    },
    {
      "id": 2,
      "marketplace": "wb",
      "sale_number": "WB-001",
      "occurred_at": "2025-12-06",
      "product_id": 1,
      "quantity": 1,
      "unit_price_kop": 150000,
      "expenses": {
        "commission_kop": 15000,
        "logistics_kop": 5000,
        "advertising_kop": 10000
      }
    },
    {
      "id": 3,
      "marketplace": "ozon",
      "sale_number": "OZ-002",
      "occurred_at": "2025-12-07",
      "product_id": 2,
      "quantity": 2,
      "unit_price_kop": 120000,
      "expenses": {
        "commission_kop": 24000,
        "logistics_kop": 12000,
        "advertising_kop": 8000
      }
    }
  ]
}
```

### 6.6. Порядок загрузки seed и сброса

1. Открыть транзакцию (`db.transaction(...)`).
2. Для `resetDb`: удалить данные в порядке внешних ключей — `fifo_allocations`, `expenses`, `sale_lines`, `sales`, `stock_lots`, `receipts`, `products`; выполнить `DELETE FROM sqlite_sequence` (сброс AUTOINCREMENT). Для первичной загрузки пустой БД шаг пропускается.
3. Вставить `products` с указанными `id`.
4. Для каждого элемента `receipts`: вставить шапку `receipts` (`id`, `receipt_number`, `supplier`, `occurred_at`) и партию `stock_lots` (`receipt_id = receipt.id`, `product_id`, `lot_date = occurred_at`, `quantity_received = quantity`, `unit_cost_kop`). Партии получают `id` 1, 2, 3 в порядке массива.
5. Для каждого элемента `sales`: вставить `sales` (`id`, `marketplace`, `sale_number`, `occurred_at`), строку `sale_lines` (`sale_id`, `product_id`, `quantity`, `unit_price_kop`) и `expenses` (`sale_id`, `commission_kop`, `logistics_kop`, `advertising_kop`). Строки и расходы получают `id` 1, 2, 3 в порядке массива.
6. Вызвать `recalculateFifo(db)` — создаются 4 строки `fifo_allocations` (см. раздел 7.1).
7. Зафиксировать транзакцию. Ожидаемые количества после seed/reset: `products` — 2, `receipts` — 3, `stock_lots` — 3, `sales` — 3, `sale_lines` — 3, `expenses` — 3, `fifo_allocations` — 4.

Эталонное состояние БД после загрузки seed в виде SQL (используется в тестах и при проверке SQL-запроса):

```sql
INSERT INTO products (id, internal_sku, name, unit) VALUES
    (1, 'A', 'Товар А', 'шт'),
    (2, 'B', 'Товар Б', 'шт');

INSERT INTO receipts (id, receipt_number, supplier, occurred_at) VALUES
    (1, 'П-001', 'Поставщик 1', '2025-12-01'),
    (2, 'П-002', 'Поставщик 1', '2025-12-03'),
    (3, 'П-003', 'Поставщик 2', '2025-12-04');

INSERT INTO stock_lots (id, receipt_id, product_id, lot_date, quantity_received, unit_cost_kop) VALUES
    (1, 1, 1, '2025-12-01', 1, 80000),
    (2, 2, 1, '2025-12-03', 3, 100000),
    (3, 3, 2, '2025-12-04', 5, 60000);

INSERT INTO sales (id, marketplace, sale_number, occurred_at) VALUES
    (1, 'ozon', 'OZ-001', '2025-12-05'),
    (2, 'wb', 'WB-001', '2025-12-06'),
    (3, 'ozon', 'OZ-002', '2025-12-07');

INSERT INTO sale_lines (id, sale_id, product_id, quantity, unit_price_kop) VALUES
    (1, 1, 1, 2, 150000),
    (2, 2, 1, 1, 150000),
    (3, 3, 2, 2, 120000);

INSERT INTO expenses (id, sale_id, commission_kop, logistics_kop, advertising_kop) VALUES
    (1, 1, 30000, 10000, 15000),
    (2, 2, 15000, 5000, 10000),
    (3, 3, 24000, 12000, 8000);

INSERT INTO fifo_allocations (id, sale_line_id, stock_lot_id, quantity, unit_cost_kop) VALUES
    (1, 1, 1, 1, 80000),
    (2, 1, 2, 1, 100000),
    (3, 2, 2, 1, 100000),
    (4, 3, 3, 2, 60000);
```

## 7. Ожидаемые результаты

### 7.1. FIFO-списания

| Продажа | Товар | Кол-во | FIFO-списание | Себестоимость, ₽ | Себестоимость, коп. |
|---|---|---:|---|---:|---:|
| 05.12, Ozon, OZ-001 | Товар А | 2 | партия 1 (01.12): 1 × 800,00 ₽ + партия 2 (03.12): 1 × 1 000,00 ₽ | 1 800,00 | 180000 |
| 06.12, WB, WB-001 | Товар А | 1 | партия 2 (03.12): 1 × 1 000,00 ₽ | 1 000,00 | 100000 |
| 07.12, Ozon, OZ-002 | Товар Б | 2 | партия 3 (04.12): 2 × 600,00 ₽ | 1 200,00 | 120000 |

По товару А: продажа 05.12 Ozon 2 шт = 1 800,00 ₽ (800 + 1 000), продажа 06.12 WB 1 шт = 1 000,00 ₽, итого себестоимость 2 800,00 ₽ (280000 коп.). По товару Б: продажа 07.12 Ozon 2 шт = 1 200,00 ₽ (120000 коп.).

### 7.2. Остатки на 07.12.2025

| Товар | Партия | Дата партии | Получено | Израсходовано | Остаток, шт | Себестоимость ед., ₽ (коп.) | Стоимость остатка, ₽ (коп.) |
|---|---|---:|---:|---:|---:|---:|---:|
| Товар А | 1 | 01.12.2025 | 1 | 1 | 0 | 800,00 (80000) | 0,00 (0) |
| Товар А | 2 | 03.12.2025 | 3 | 2 | 1 | 1 000,00 (100000) | 1 000,00 (100000) |
| Товар Б | 3 | 04.12.2025 | 5 | 2 | 3 | 600,00 (60000) | 1 800,00 (180000) |
| **Итого** | | | **9** | **5** | **4** | | **2 800,00 (280000)** |

Остаток Товара А — 1 шт × 1 000,00 = 1 000,00 ₽; остаток Товара Б — 3 шт × 600,00 = 1 800,00 ₽; суммарная стоимость остатков — 2 800,00 ₽ (280000 коп.).

### 7.3. Итоговые показатели за 01.12–07.12.2025

| Показатель | Значение, ₽ | Значение, коп. |
|---|---:|---:|
| Выручка | 6 900,00 | 690000 |
| Себестоимость | 4 000,00 | 400000 |
| Расходы | 1 290,00 | 129000 |
| Прибыль | 1 610,00 | 161000 |
| Маржинальность | 23,33% | — |
| Стоимость остатков на 07.12.2025 | 2 800,00 | 280000 |

Проверка: выручка 3 000 + 1 500 + 2 400 = 6 900,00 ₽; себестоимость 1 800 + 1 000 + 1 200 = 4 000,00 ₽; расходы 550 + 300 + 440 = 1 290,00 ₽; прибыль 6 900 − 4 000 − 1 290 = 1 610,00 ₽; маржинальность 1 610 / 6 900 = 23,33%; остатки 1 000 + 1 800 = 2 800,00 ₽.

### 7.4. Показатели по товарам

| Товар | Продано, шт | Выручка, ₽ (коп.) | Себестоимость, ₽ (коп.) | Расходы, ₽ (коп.) | Прибыль, ₽ (коп.) | Маржинальность | Остаток, шт | Стоимость остатка, ₽ (коп.) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Товар А | 3 | 4 500,00 (450000) | 2 800,00 (280000) | 850,00 (85000) | 850,00 (85000) | 18,89% | 1 | 1 000,00 (100000) |
| Товар Б | 2 | 2 400,00 (240000) | 1 200,00 (120000) | 440,00 (44000) | 760,00 (76000) | 31,67% | 3 | 1 800,00 (180000) |
| **Итого** | **5** | **6 900,00 (690000)** | **4 000,00 (400000)** | **1 290,00 (129000)** | **1 610,00 (161000)** | **23,33%** | **4** | **2 800,00 (280000)** |

### 7.5. Показатели по маркетплейсам

| Площадка | Выручка, ₽ (коп.) | Себестоимость, ₽ (коп.) | Расходы, ₽ (коп.) | Прибыль, ₽ (коп.) | Маржинальность |
|---|---:|---:|---:|---:|---:|
| Ozon | 5 400,00 (540000) | 3 000,00 (300000) | 990,00 (99000) | 1 410,00 (141000) | 26,11% |
| Wildberries (WB) | 1 500,00 (150000) | 1 000,00 (100000) | 300,00 (30000) | 200,00 (20000) | 13,33% |
| **Итого** | **6 900,00 (690000)** | **4 000,00 (400000)** | **1 290,00 (129000)** | **1 610,00 (161000)** | **23,33%** |

### 7.6. Показатели по конкретным продажам

| Продажа | Выручка, ₽ (коп.) | Себестоимость, ₽ (коп.) | Расходы, ₽ (коп.) | Прибыль, ₽ (коп.) | Маржинальность |
|---|---:|---:|---:|---:|---:|
| 1 (Ozon, Товар А) | 3 000,00 (300000) | 1 800,00 (180000) | 550,00 (55000) | 650,00 (65000) | 21,67% |
| 2 (WB, Товар А) | 1 500,00 (150000) | 1 000,00 (100000) | 300,00 (30000) | 200,00 (20000) | 13,33% |
| 3 (Ozon, Товар Б) | 2 400,00 (240000) | 1 200,00 (120000) | 440,00 (44000) | 760,00 (76000) | 31,67% |

## 8. Интерфейс руководителя

Интерфейс — одна страница на Ant Design: серверный компонент `app/page.tsx` (`force-dynamic`) загружает начальные данные за период по умолчанию и передаёт их в клиентский `DashboardClient`. Все действия пользователя (смена периода, вкладки, добавление операций, детализация, сброс) выполняются в клиентских компонентах через `/api/*` без полной перезагрузки страницы. В корневом `app/layout.tsx` — `AntdRegistry` из `@ant-design/nextjs-registry`, `ConfigProvider` с локалью `ruRU` из `antd/locale/ru_RU` и `dayjs.locale('ru')`.

### 8.1. Общая компоновка

| Область | Компоненты Ant Design | Содержимое и поведение |
|---|---|---|
| Корневой каркас | `Layout`, `Layout.Header`, `Layout.Content` | Шапка с названием «Управленческая аналитика EXPIM», переключатель периода, кнопки действий; контент по центру, максимальная ширина 1440 px. |
| Шапка | `Header`, `Typography.Title`, `DatePicker.RangePicker`, `Button`, `Popconfirm`, `Space` | `RangePicker` с форматом `DD.MM.YYYY`, пресетами «Весь период» (01.12–07.12.2025) и «Декабрь 2025»; при смене периода запрашиваются KPI, товары, площадки, операции и остатки на дату `to`. Кнопки «Добавить поступление», «Добавить продажу», «Сбросить данные» (в `Popconfirm`). |
| Панель KPI | `Card`, `Statistic`, `Row`, `Col`, `Tooltip` | Шесть карточек: Выручка, Расходы, Себестоимость, Прибыль, Маржинальность, Стоимость остатков. Прибыль подсвечивается цветом (зелёный/красный), маржинальность при `null` — «—». Под расходами/остатками — вспомогательная подпись (период / дата остатков). |
| Вкладки | `Tabs` | Пять вкладок: «Обзор», «Товары», «Маркетплейсы», «Операции», «Остатки». Активная вкладка и выбранный период сохраняются в состоянии клиента. |
| Уведомления | `message`, `Alert` | Успешные операции — `message.success`; ошибки API (400/422/500) — `message.error` и/или `Alert type="error"` с текстом сообщения сервера; ошибка загрузки данных — `Alert` с кнопкой «Повторить». |
| Состояния загрузки | `Spin`, `Skeleton`, `Empty` | Индикатор при первичной загрузке и смене периода/добавлении; пустые таблицы — `Empty` с текстом «Нет данных за выбранный период». |

### 8.2. Вкладки и состав экранов

#### «Обзор»

- Панель KPI (общая для всех вкладок) и две диаграммы:
  - столбчатая диаграмма по товарам: выручка и прибыль (inline SVG или `@ant-design/charts`/`@ant-design/plots`);
  - круговая или столбчатая диаграмма по маркетплейсам: доля выручки и прибыль.
- Если продаж за период нет, показывается `Empty` и нулевые KPI, маржинальность «—».

#### «Товары»

- `Table` с колонками: Товар (название + `internal_sku`), Продано (шт), Выручка, Себестоимость, Расходы, Прибыль, Маржинальность, Остаток (шт), Стоимость остатка.
- Значения — рубли с форматом `6 900,00 ₽`, маржинальность `18,89%` или «—»; сортировка по умолчанию — по прибыли по убыванию; в подвале (`Table.Summary`) — итоговая строка.
- Клик по строке товара открывает `Drawer` с продажами этого товара за период (дата, площадка, количество, цена, выручка, себестоимость, расходы, прибыль) и кнопкой перехода к деталям конкретной продажи.
- Данные: `GET /api/products?from=&to=`.

#### «Маркетплейсы»

- `Table` с колонками: Площадка (`Tag`: Ozon — синий, WB — фиолетовый), Выручка, Себестоимость, Расходы, Прибыль, Маржинальность; в подвале — итог.
- Строки: Ozon, Wildberries (только площадки, по которым есть продажи за период; при отсутствии — пустая таблица).
- Данные: `GET /api/marketplaces?from=&to=`.

#### «Операции»

- Две секции (внутренние `Tabs` или два блока): «Продажи» и «Поступления».
- **Продажи:** `Table` с колонками Дата, Площадка (`Tag`), Номер, Товар, Кол-во, Цена, Выручка, Себестоимость, Расходы, Прибыль, Маржинальность, действия «Детали». `Table` с `expandable`: раскрытие строки показывает вложенную таблицу FIFO-списаний (партия, дата партии, количество, себестоимость ед., себестоимость) и разбивку расходов (комиссия, логистика, реклама). Кнопка «Детали» открывает `Drawer` детализации (`GET /api/sales/:id/details`).
- **Поступления:** `Table` с колонками Дата, Номер, Поставщик, Товар, Кол-во, Цена закупки, Сумма, Партия (id и дата). Сортировка по дате и id по убыванию.
- Кнопки «Добавить продажу» и «Добавить поступление» в шапке вкладки (дублируют кнопки в `Header`).
- Данные: `GET /api/receipts`, `GET /api/sales`.

#### «Остатки»

- `DatePicker` (формат `DD.MM.YYYY`, значение по умолчанию — дата `to` выбранного периода / последняя дата операций) и кнопка «На дату».
- `Table` с колонками: Товар, Партия (id), Дата партии, Получено, Израсходовано, Остаток, Себестоимость ед., Стоимость остатка. Партии с нулевым остатком помечаются `Tag` «израсходована». В подвале — итог по количеству и стоимости.
- Данные: `GET /api/stock?date=`.

### 8.3. Формы добавления и детализация

- **Форма поступления (`ReceiptFormModal`):** `Modal` + `Form` с полями: дата поступления (`DatePicker`, обязательное), товар (`Select` из `GET /api/products`, обязательное), количество (`InputNumber`, целое ≥ 1), цена закупки за единицу в рублях (`InputNumber`, ≥ 0, шаг 0.01, два знака), номер поступления и поставщик (`Input`, необязательные). При отправке рубли переводятся в копейки (`Math.round(value * 100)`), дата — в `YYYY-MM-DD`; `POST /api/receipts`. Успех — `message.success("Поступление добавлено, показатели пересчитаны")`, закрытие модального окна и обновление данных за текущий период. Ошибка — `Alert` внутри формы или `message.error`.
- **Форма продажи (`SaleFormModal`):** `Modal` + `Form` с полями: дата продажи (`DatePicker`, обязательное), площадка (`Select`: Ozon/WB, обязательное), товар (`Select`, обязательное), количество (`InputNumber`, целое ≥ 1), цена продажи за единицу в рублях (`InputNumber`, ≥ 0, шаг 0.01), номер продажи (`Input`, необязательное), расходы: комиссия, логистика, реклама (`InputNumber` в рублях, ≥ 0, по умолчанию 0). `POST /api/sales`. При 422 `INSUFFICIENT_STOCK` показывается `Alert type="error"` с текстом «Недостаточно остатка товара … на дату …: требуется N шт, доступно M шт»; форма остаётся открытой, данные не меняются. При успехе — `message.success`, закрытие формы и обновление всех показателей.
- **Детализация продажи (`SaleDetailsDrawer`):** `Drawer` (ширина 640 px) с `Descriptions` (дата, площадка, номер, товар, количество, цена, выручка), `Table` FIFO-списаний по партиям, `Descriptions` расходов (комиссия, логистика, реклама, итого) и итоговыми `Statistic` (себестоимость, прибыль, маржинальность). Данные: `GET /api/sales/:id/details`; при 404 — `Alert` «Продажа не найдена».
- **Сброс данных:** кнопка «Сбросить данные» → `Popconfirm` «Сбросить данные к тестовым из ТЗ?» → `POST /api/reset` → `message.success` и обновление всех вкладок; период сбрасывается на 01.12–07.12.2025.

### 8.4. Что видит руководитель (сценарий работы)

1. Открывает ссылку (на Render первый запрос после сна — до ~1 минуты) и видит за 01.12–07.12.2025: выручку 6 900,00 ₽, расходы 1 290,00 ₽, себестоимость 4 000,00 ₽, прибыль 1 610,00 ₽, маржинальность 23,33%, стоимость остатков 2 800,00 ₽.
2. На вкладке «Обзор» сравнивает товары и площадки; на «Товарах» видит, что Товар Б маржинальнее (31,67% против 18,89%), а Товар А даёт большую абсолютную прибыль (850,00 ₽).
3. На вкладке «Маркетплейсы» видит, что Ozon приносит 5 400,00 ₽ выручки и 1 410,00 ₽ прибыли (26,11%), WB — 1 500,00 ₽ и 200,00 ₽ (13,33%).
4. На вкладке «Операции» раскрывает продажу Ozon от 05.12 и видит списание: 1 шт из партии от 01.12 по 800,00 ₽ и 1 шт из партии от 03.12 по 1 000,00 ₽; расходы 550,00 ₽ (300 + 100 + 150).
5. На вкладке «Остатки» на 07.12 видит 1 шт Товара А (1 000,00 ₽) и 3 шт Товара Б (1 800,00 ₽).
6. Добавляет поступление или продажу — показатели и остатки пересчитываются сразу; при попытке продать больше остатка получает понятное сообщение об ошибке без изменения данных. Кнопкой «Сбросить данные» возвращает демо-состояние.

## 9. API

### 9.1. Общие соглашения

- Базовый путь — `/api`; формат — JSON (`Content-Type: application/json; charset=utf-8`), кодировка UTF-8.
- Все Route Handlers — `export const dynamic = 'force-dynamic'`; ответы не кэшируются (`Cache-Control: no-store`). Аутентификации нет (демо).
- Деньги — целые копейки в полях `*_kop`; количество — целые числа; даты — строки `YYYY-MM-DD`; `margin_pct` — число с точностью до 2 знаков или `null`.
- Даты периода `from`/`to`: необязательны, но передаются только парой; если оба отсутствуют — используется период по умолчанию (раздел 5.4). Некорректный формат, несуществующая дата, `from > to`, лишние или неверные типы — 400.
- Единый формат ошибок:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные параметры запроса",
    "details": [
      { "path": "from", "message": "Ожидается дата в формате YYYY-MM-DD" }
    ]
  }
}
```

| HTTP-статус | Код `error.code` | Когда возвращается |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | Ошибка Zod: параметры запроса, JSON-тело, типы, форматы дат, `from > to`, лишние поля, неверный `id` в пути. |
| 404 | `NOT_FOUND` | `GET /api/sales/:id/details` для несуществующей продажи. |
| 422 | `PRODUCT_NOT_FOUND` | В `POST /api/receipts` или `POST /api/sales` передан `product_id`, которого нет в `products`. |
| 422 | `INSUFFICIENT_STOCK` | В `POST /api/sales` продажа не покрывается остатком на её дату (вся транзакция откатывается). |
| 500 | `INTERNAL_ERROR` | Непредвиденная ошибка сервера; сообщение без stack trace. |

### 9.2. `GET /api/dashboard?from=&to=`

Назначение: KPI за период, разбивка расходов и стоимость остатков на конец периода (`to`).

Параметры: `from`, `to` (необязательные, `YYYY-MM-DD`, `from <= to`).

Пример ответа 200 для 01.12–07.12.2025:

```json
{
  "period": { "from": "2025-12-01", "to": "2025-12-07" },
  "revenue_kop": 690000,
  "cost_kop": 400000,
  "expenses_kop": 129000,
  "expenses_breakdown": {
    "commission_kop": 69000,
    "logistics_kop": 27000,
    "advertising_kop": 33000
  },
  "profit_kop": 161000,
  "margin_pct": 23.33,
  "stock": {
    "as_of": "2025-12-07",
    "quantity": 4,
    "value_kop": 280000
  }
}
```

Ошибки: 400 `VALIDATION_ERROR` (неверные/неполные даты, `from > to`); 500. Если продаж за период нет: суммы 0, `margin_pct: null`.

### 9.3. `GET /api/products?from=&to=`

Назначение: сводка по товарам за период + остаток и стоимость остатка каждого товара на дату `to`.

Параметры: `from`, `to` (необязательные, как в 9.2).

Пример ответа 200:

```json
{
  "period": { "from": "2025-12-01", "to": "2025-12-07" },
  "items": [
    {
      "product_id": 1,
      "internal_sku": "A",
      "name": "Товар А",
      "quantity_sold": 3,
      "revenue_kop": 450000,
      "cost_kop": 280000,
      "expenses_kop": 85000,
      "profit_kop": 85000,
      "margin_pct": 18.89,
      "stock_quantity": 1,
      "stock_value_kop": 100000
    },
    {
      "product_id": 2,
      "internal_sku": "B",
      "name": "Товар Б",
      "quantity_sold": 2,
      "revenue_kop": 240000,
      "cost_kop": 120000,
      "expenses_kop": 44000,
      "profit_kop": 76000,
      "margin_pct": 31.67,
      "stock_quantity": 3,
      "stock_value_kop": 180000
    }
  ]
}
```

Порядок `items` — по `product_id ASC`. В `items` включаются все товары (при отсутствии продаж — нулевые показатели и `margin_pct: null`; остаток считается на `to`). Ошибки: 400, 500.

### 9.4. `GET /api/marketplaces?from=&to=`

Назначение: сводка по маркетплейсам за период.

Параметры: `from`, `to` (необязательные, как в 9.2).

Пример ответа 200:

```json
{
  "period": { "from": "2025-12-01", "to": "2025-12-07" },
  "items": [
    {
      "marketplace": "ozon",
      "revenue_kop": 540000,
      "cost_kop": 300000,
      "expenses_kop": 99000,
      "profit_kop": 141000,
      "margin_pct": 26.11
    },
    {
      "marketplace": "wb",
      "revenue_kop": 150000,
      "cost_kop": 100000,
      "expenses_kop": 30000,
      "profit_kop": 20000,
      "margin_pct": 13.33
    }
  ]
}
```

В `items` входят площадки, по которым есть продажи за период; порядок — `marketplace ASC`. Ошибки: 400, 500.

### 9.5. `GET /api/receipts`

Назначение: список поступлений (шапка + партия) для вкладки «Операции».

Параметры: необязательные `from`, `to` (передаются парой; фильтр по `receipts.occurred_at`).

Пример ответа 200:

```json
{
  "items": [
    {
      "id": 1,
      "receipt_number": "П-001",
      "supplier": "Поставщик 1",
      "occurred_at": "2025-12-01",
      "product_id": 1,
      "product_name": "Товар А",
      "lot_id": 1,
      "lot_date": "2025-12-01",
      "quantity": 1,
      "unit_cost_kop": 80000,
      "total_cost_kop": 80000
    },
    {
      "id": 2,
      "receipt_number": "П-002",
      "supplier": "Поставщик 1",
      "occurred_at": "2025-12-03",
      "product_id": 1,
      "product_name": "Товар А",
      "lot_id": 2,
      "lot_date": "2025-12-03",
      "quantity": 3,
      "unit_cost_kop": 100000,
      "total_cost_kop": 300000
    },
    {
      "id": 3,
      "receipt_number": "П-003",
      "supplier": "Поставщик 2",
      "occurred_at": "2025-12-04",
      "product_id": 2,
      "product_name": "Товар Б",
      "lot_id": 3,
      "lot_date": "2025-12-04",
      "quantity": 5,
      "unit_cost_kop": 60000,
      "total_cost_kop": 300000
    }
  ]
}
```

Порядок — `occurred_at DESC, id DESC`. Ошибки: 400 (неверные даты/неполная пара), 500.

### 9.6. `GET /api/sales`

Назначение: список продаж с показателями строки, для вкладки «Операции».

Параметры: необязательные `from`, `to` (парой; фильтр по `sales.occurred_at`).

Пример ответа 200:

```json
{
  "items": [
    {
      "id": 1,
      "marketplace": "ozon",
      "sale_number": "OZ-001",
      "occurred_at": "2025-12-05",
      "sale_line_id": 1,
      "product_id": 1,
      "product_name": "Товар А",
      "quantity": 2,
      "unit_price_kop": 150000,
      "revenue_kop": 300000,
      "cost_kop": 180000,
      "expenses_kop": 55000,
      "profit_kop": 65000,
      "margin_pct": 21.67
    },
    {
      "id": 2,
      "marketplace": "wb",
      "sale_number": "WB-001",
      "occurred_at": "2025-12-06",
      "sale_line_id": 2,
      "product_id": 1,
      "product_name": "Товар А",
      "quantity": 1,
      "unit_price_kop": 150000,
      "revenue_kop": 150000,
      "cost_kop": 100000,
      "expenses_kop": 30000,
      "profit_kop": 20000,
      "margin_pct": 13.33
    },
    {
      "id": 3,
      "marketplace": "ozon",
      "sale_number": "OZ-002",
      "occurred_at": "2025-12-07",
      "sale_line_id": 3,
      "product_id": 2,
      "product_name": "Товар Б",
      "quantity": 2,
      "unit_price_kop": 120000,
      "revenue_kop": 240000,
      "cost_kop": 120000,
      "expenses_kop": 44000,
      "profit_kop": 76000,
      "margin_pct": 31.67
    }
  ]
}
```

Порядок — `occurred_at DESC, id DESC`. Ошибки: 400, 500.

### 9.7. `GET /api/stock?date=`

Назначение: остатки по партиям на дату `date` (по умолчанию — последняя дата операций в БД; для seed — `2025-12-07`).

Параметры: `date` (необязательный, `YYYY-MM-DD`).

Пример ответа 200 для `date=2025-12-07`:

```json
{
  "date": "2025-12-07",
  "items": [
    {
      "product_id": 1,
      "internal_sku": "A",
      "product_name": "Товар А",
      "lot_id": 1,
      "lot_date": "2025-12-01",
      "quantity_received": 1,
      "quantity_used": 1,
      "quantity_remaining": 0,
      "unit_cost_kop": 80000,
      "value_kop": 0
    },
    {
      "product_id": 1,
      "internal_sku": "A",
      "product_name": "Товар А",
      "lot_id": 2,
      "lot_date": "2025-12-03",
      "quantity_received": 3,
      "quantity_used": 2,
      "quantity_remaining": 1,
      "unit_cost_kop": 100000,
      "value_kop": 100000
    },
    {
      "product_id": 2,
      "internal_sku": "B",
      "product_name": "Товар Б",
      "lot_id": 3,
      "lot_date": "2025-12-04",
      "quantity_received": 5,
      "quantity_used": 2,
      "quantity_remaining": 3,
      "unit_cost_kop": 60000,
      "value_kop": 180000
    }
  ],
  "totals": {
    "quantity_remaining": 4,
    "value_kop": 280000
  }
}
```

Порядок `items` — `product_id ASC, lot_date ASC, lot_id ASC`; включаются все партии с `lot_date <= date`, в том числе с нулевым остатком. Если `date` раньше всех партий — `items: []`, `totals` нулевые. Ошибки: 400 (неверная дата), 500.

### 9.8. `GET /api/sales/:id/details`

Назначение: детализация продажи — строка, FIFO-списания по партиям, расходы, итоги.

Параметры пути: `id` — целое положительное число.

Пример ответа 200 для `id=1`:

```json
{
  "sale": {
    "id": 1,
    "marketplace": "ozon",
    "sale_number": "OZ-001",
    "occurred_at": "2025-12-05"
  },
  "line": {
    "id": 1,
    "product_id": 1,
    "product_name": "Товар А",
    "quantity": 2,
    "unit_price_kop": 150000,
    "revenue_kop": 300000
  },
  "allocations": [
    {
      "id": 1,
      "stock_lot_id": 1,
      "lot_date": "2025-12-01",
      "quantity": 1,
      "unit_cost_kop": 80000,
      "cost_kop": 80000
    },
    {
      "id": 2,
      "stock_lot_id": 2,
      "lot_date": "2025-12-03",
      "quantity": 1,
      "unit_cost_kop": 100000,
      "cost_kop": 100000
    }
  ],
  "expenses": {
    "commission_kop": 30000,
    "logistics_kop": 10000,
    "advertising_kop": 15000,
    "total_kop": 55000
  },
  "totals": {
    "cost_kop": 180000,
    "profit_kop": 65000,
    "margin_pct": 21.67
  }
}
```

Ошибки: 400 (нецелый/неположительный `id`), 404 `NOT_FOUND` (продажа не найдена), 500.

### 9.9. `POST /api/receipts`

Назначение: добавить поступление (шапку и партию) и пересчитать FIFO и показатели в одной транзакции.

DTO (Zod, strict):

```json
{
  "receipt_number": "П-004",
  "supplier": "Поставщик 2",
  "occurred_at": "2025-12-08",
  "product_id": 1,
  "quantity": 2,
  "unit_cost_kop": 110000
}
```

| Поле | Тип | Обязательность | Правила |
|---|---|---|---|
| `receipt_number` | string | нет | До 200 символов. |
| `supplier` | string | нет | До 200 символов. |
| `occurred_at` | string | да | `YYYY-MM-DD`, существующая дата. |
| `product_id` | integer | да | > 0; товар должен существовать (иначе 422 `PRODUCT_NOT_FOUND`). |
| `quantity` | integer | да | >= 1. |
| `unit_cost_kop` | integer | да | >= 0. |

Пример ответа 201:

```json
{
  "receipt": {
    "id": 4,
    "receipt_number": "П-004",
    "supplier": "Поставщик 2",
    "occurred_at": "2025-12-08"
  },
  "lot": {
    "id": 4,
    "receipt_id": 4,
    "product_id": 1,
    "lot_date": "2025-12-08",
    "quantity_received": 2,
    "unit_cost_kop": 110000
  },
  "recalculated": true
}
```

Ошибки: 400 `VALIDATION_ERROR` (невалидное тело/поля/лишние поля), 422 `PRODUCT_NOT_FOUND`, 500. Дата может быть задним числом — полный пересчёт FIFO выполняется в той же транзакции.

### 9.10. `POST /api/sales`

Назначение: добавить продажу со строкой и расходами, проверить достаточность остатка на дату продажи и полностью пересчитать FIFO в одной транзакции.

DTO (Zod, strict):

```json
{
  "marketplace": "wb",
  "sale_number": "WB-002",
  "occurred_at": "2025-12-08",
  "product_id": 2,
  "quantity": 1,
  "unit_price_kop": 120000,
  "expenses": {
    "commission_kop": 12000,
    "logistics_kop": 5000,
    "advertising_kop": 3000
  }
}
```

| Поле | Тип | Обязательность | Правила |
|---|---|---|---|
| `marketplace` | `'ozon' \| 'wb'` | да | Только эти два значения. |
| `sale_number` | string | нет | До 200 символов. |
| `occurred_at` | string | да | `YYYY-MM-DD`, существующая дата. |
| `product_id` | integer | да | > 0; товар должен существовать (иначе 422 `PRODUCT_NOT_FOUND`). |
| `quantity` | integer | да | >= 1. |
| `unit_price_kop` | integer | да | >= 0. |
| `expenses` | object | нет | Если отсутствует — все три поля 0; лишние поля запрещены. |
| `expenses.commission_kop` | integer | нет | >= 0, по умолчанию 0. |
| `expenses.logistics_kop` | integer | нет | >= 0, по умолчанию 0. |
| `expenses.advertising_kop` | integer | нет | >= 0, по умолчанию 0. |

Пример ответа 201 (на состоянии seed, продажа Товара Б 08.12.2025):

```json
{
  "sale": {
    "id": 4,
    "marketplace": "wb",
    "sale_number": "WB-002",
    "occurred_at": "2025-12-08"
  },
  "line": {
    "id": 4,
    "product_id": 2,
    "quantity": 1,
    "unit_price_kop": 120000
  },
  "expenses": {
    "commission_kop": 12000,
    "logistics_kop": 5000,
    "advertising_kop": 3000,
    "total_kop": 20000
  },
  "allocations": [
    {
      "id": 9,
      "stock_lot_id": 3,
      "lot_date": "2025-12-04",
      "quantity": 1,
      "unit_cost_kop": 60000,
      "cost_kop": 60000
    }
  ],
  "totals": {
    "revenue_kop": 120000,
    "cost_kop": 60000,
    "expenses_kop": 20000,
    "profit_kop": 40000,
    "margin_pct": 33.33
  },
  "recalculated": true
}
```

Примечание: `fifo_allocations.id` — производный суррогатный ключ. При полном пересчёте таблица очищается и заполняется заново в хронологическом порядке FIFO, поэтому при `AUTOINCREMENT` идентификаторы переназначаются: после seed (id 1–4) пять списаний получают id 5–9, и списание последней продажи 4 имеет id 9. Клиент не должен полагаться на конкретные значения `fifo_allocations.id` между пересчётами.

Пример ответа 422 при недостатке остатка (запрос `product_id: 2`, `quantity: 4`, дата `2025-12-08`):

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт",
    "details": {
      "product_id": 2,
      "date": "2025-12-08",
      "required": 4,
      "available": 3
    }
  }
}
```

Ошибки: 400 `VALIDATION_ERROR`, 422 `PRODUCT_NOT_FOUND`, 422 `INSUFFICIENT_STOCK` (транзакция откатывается полностью, частичной записи нет), 500. Дата может быть задним числом — остаток проверяется на дату продажи с учётом всех операций, а FIFO пересчитывается по всей истории.

### 9.11. `POST /api/reset`

Назначение: сбросить БД к тестовым данным из `data/seed.json` и пересчитать FIFO (демо/тесты).

Параметры/DTO: тело не требуется.

Пример ответа 200:

```json
{
  "status": "ok",
  "seeded": {
    "products": 2,
    "receipts": 3,
    "stock_lots": 3,
    "sales": 3,
    "sale_lines": 3,
    "expenses": 3,
    "fifo_allocations": 4
  },
  "period": { "from": "2025-12-01", "to": "2025-12-07" }
}
```

Ошибки: 500 `INTERNAL_ERROR` (ошибка загрузки seed; транзакция откатывается). Эндпоинт доступен без авторизации, что допустимо для демо и отражено в разделе 13.

## 10. SQL-запрос для отчётности

Один исполняемый запрос SQLite формирует сводку за период `[date_from; date_to]` в двух разрезах: `dimension = 'product'` (по товарам) и `dimension = 'marketplace'` (по площадкам). Запрос соединяет `sales`, `sale_lines`, `products`, `fifo_allocations` и `expenses`, повторяет формулы раздела 5.3 и является эталоном для отчётности: он хранится в `lib/report.sql`, используется в интеграционных тестах (в том числе внешней проверкой документа) и приводится в README. В коде приложения даты периода подставляются параметрами (`?`) из валидированных `from`/`to`; ниже зафиксирован тестовый период 01.12–07.12.2025.

```sql
-- sqlite-report
WITH params(date_from, date_to) AS (
    VALUES ('2025-12-01', '2025-12-07')
),
sale_costs AS (
    -- Выручка и себестоимость по строкам продаж за период.
    -- В прототипе у продажи ровно одна строка (sale_lines.sale_id UNIQUE),
    -- поэтому расходы продажи присоединяются один раз без двойного счёта.
    SELECT
        s.id AS sale_id,
        s.marketplace,
        sl.id AS sale_line_id,
        sl.product_id,
        sl.quantity * sl.unit_price_kop AS revenue_kop,
        COALESCE(SUM(fa.cost_kop), 0) AS cost_kop
    FROM sales s
    JOIN sale_lines sl ON sl.sale_id = s.id
    JOIN params p
      ON s.occurred_at >= p.date_from
     AND s.occurred_at <= p.date_to
    LEFT JOIN fifo_allocations fa ON fa.sale_line_id = sl.id
    GROUP BY s.id, s.marketplace, sl.id, sl.product_id, sl.quantity, sl.unit_price_kop
),
enriched AS (
    SELECT
        sc.marketplace,
        sc.product_id,
        pr.name AS product_name,
        sc.revenue_kop,
        sc.cost_kop,
        COALESCE(e.commission_kop, 0)
            + COALESCE(e.logistics_kop, 0)
            + COALESCE(e.advertising_kop, 0) AS expense_kop
    FROM sale_costs sc
    JOIN products pr ON pr.id = sc.product_id
    LEFT JOIN expenses e ON e.sale_id = sc.sale_id
),
grouped AS (
    SELECT
        'product' AS dimension,
        product_id,
        product_name AS name,
        SUM(revenue_kop) AS revenue_kop,
        SUM(cost_kop) AS cost_kop,
        SUM(expense_kop) AS expense_kop,
        SUM(revenue_kop - cost_kop - expense_kop) AS profit_kop
    FROM enriched
    GROUP BY product_id, product_name
    UNION ALL
    SELECT
        'marketplace' AS dimension,
        NULL AS product_id,
        marketplace AS name,
        SUM(revenue_kop) AS revenue_kop,
        SUM(cost_kop) AS cost_kop,
        SUM(expense_kop) AS expense_kop,
        SUM(revenue_kop - cost_kop - expense_kop) AS profit_kop
    FROM enriched
    GROUP BY marketplace
)
SELECT
    dimension,
    product_id,
    name,
    revenue_kop,
    cost_kop,
    expense_kop,
    profit_kop,
    CASE
        WHEN revenue_kop > 0 THEN ROUND(profit_kop * 100.0 / revenue_kop, 2)
        ELSE NULL
    END AS margin_pct
FROM grouped
ORDER BY
    CASE dimension WHEN 'product' THEN 0 ELSE 1 END,
    CASE WHEN dimension = 'product' THEN product_id END,
    name;
```

Ожидаемый результат на тестовых данных (4 строки):

| `dimension` | `product_id` | `name` | `revenue_kop` | `cost_kop` | `expense_kop` | `profit_kop` | `margin_pct` |
|---|---:|---|---:|---:|---:|---:|---:|
| product | 1 | Товар А | 450000 | 280000 | 85000 | 85000 | 18.89 |
| product | 2 | Товар Б | 240000 | 120000 | 44000 | 76000 | 31.67 |
| marketplace | NULL | ozon | 540000 | 300000 | 99000 | 141000 | 26.11 |
| marketplace | NULL | wb | 150000 | 100000 | 30000 | 20000 | 13.33 |

Группировка по товарам выполняется по `product_id, product_name`, поэтому товары с одинаковым названием не объединяются и порядок строк совпадает с `GET /api/products` (по `product_id`); для строк маркетплейсов `product_id` равен `NULL`.

Итог по товарам и по площадкам: выручка 690000 коп. (6 900,00 ₽), себестоимость 400000 коп. (4 000,00 ₽), расходы 129000 коп. (1 290,00 ₽), прибыль 161000 коп. (1 610,00 ₽), маржинальность 23,33%. При выручке 0 (например, период без продаж) запрос вернёт пустой набор строк, а при товаре с нулевой выручкой — `margin_pct = NULL` (в UI «—»).

Пояснение к использованию:

- Запрос — один SQL-оператор (CTE + `UNION ALL`), исполняемый в SQLite без дополнительных таблиц и расширений.
- В `lib/accounting.ts` те же агрегаты используются для `/api/dashboard`, `/api/products`, `/api/marketplaces`; расхождение между API и эталонным запросом считается дефектом и покрывается тестом.
- `fifo_allocations` уже содержит результат полного пересчёта, поэтому запрос не выполняет FIFO на лету и даёт корректные суммы после любых добавлений и сброса.
- Остаток на дату в этот запрос не входит: остатки считаются отдельным запросом `GET /api/stock?date=` по `stock_lots` и `fifo_allocations` (формула раздела 5.1); при необходимости отчёт по остаткам добавляется отдельным представлением.

## 11. Автотесты

Минимум по ТЗ — 3 автоматических теста ключевой логики; план прототипа — 6 сценариев на Vitest, покрывающих FIFO, пересчёт, ошибки, метрики, агрегации и API. Тесты запускаются командой `npm run test:run` (локально `npm test`), используют `:memory:`-БД, создаваемую `createTestDb()` (применяет `lib/schema.sql` и загружает seed), и не зависят от файла `data/app.db`.

| № | Файл | Сценарий | Вход | Ожидание |
|---:|---|---|---|---|
| 1 | `tests/accounting.test.ts` | FIFO через несколько партий | Seed | Продажа 1: списания `[партия 1 × 1 по 80000, партия 2 × 1 по 100000]`, себестоимость 180000; продажа 2: `[партия 2 × 1 по 100000]`, 100000; продажа 3: `[партия 3 × 2 по 60000]`, 120000; остатки: партия 1 — 0, партия 2 — 1 × 100000 = 100000, партия 3 — 3 × 60000 = 180000; итого остаток 280000. |
| 2 | `tests/accounting.test.ts` | Пересчёт при backdated-поступлении | Seed + поступление 02.12.2025, Товар А, 1 шт × 900,00 ₽ (90000); вызов `POST /api/receipts` или доменной функции с пересчётом | Продажа 1 (05.12, 2 шт): партия 1 (01.12) 1 × 80000 + новая партия (02.12) 1 × 90000 = 170000 (вместо 180000); продажа 2 (06.12): партия 2 (03.12) 1 × 100000 = 100000; остаток Товара А: партия 2 — 2 × 100000 = 200000; всего `fifo_allocations` — 4 строки; показатели пересчитаны (себестоимость Товара А 270000, прибыль Товара А 95000). |
| 3 | `tests/accounting.test.ts` (и `api.test.ts`) | Отклонение продажи при недостатке остатка (422, без частичной записи) | Seed + `POST /api/sales`: Товар А, 2 шт, 08.12.2025 (остаток 1 шт); и второй кейс: Товар А, 2 шт, 02.12.2025 (доступна только партия 1 — 1 шт) | Ответ 422, `error.code = "INSUFFICIENT_STOCK"`, в `details` `required`/`available`; количество строк в `sales`, `sale_lines`, `expenses`, `fifo_allocations` не изменилось (3/3/3/4); показатели dashboard совпадают с исходными. |
| 4 | `tests/accounting.test.ts` | Метрики и фильтр периода | Seed; вызовы dashboard за 01.12–07.12, 05.12–06.12, 05.12–05.12, 01.12–02.12 | Полный период: 690000/400000/129000/161000/23.33, остаток 4 шт / 280000. 05.12–06.12: выручка 450000, себестоимость 280000, расходы 85000, прибыль 85000, маржа 18.89, остаток на 06.12: 1 × 1000,00 (Товар А) + 5 × 600,00 (Товар Б) = 4000,00 ₽ (400000 коп.). 05.12–05.12: 300000/180000/55000/65000/21.67, остаток на 05.12 — 2 × 100000 + 5 × 60000 = 500000. 01.12–02.12: продаж нет, выручка 0, `margin_pct = null`, остаток на 02.12 — 1 × 80000 = 80000. |
| 5 | `tests/accounting.test.ts` | Агрегация по товару и площадке | Seed; `GET /api/products`, `GET /api/marketplaces` и эталонный SQL-запрос | Товар А: 450000/280000/85000/85000/18.89, остаток 1 шт / 100000; Товар Б: 240000/120000/44000/76000/31.67, остаток 3 шт / 180000; Ozon: 540000/300000/99000/141000/26.11; WB: 150000/100000/30000/20000/13.33; SQL-запрос из раздела 10 возвращает те же значения; суммы по товарам равны суммам по площадкам и итогу. |
| 6 | `tests/api.test.ts` | API-сценарий добавления продажи и пересчёта | Seed + `POST /api/sales`: WB, Товар Б, 1 шт × 1 200,00 ₽ (120000), 08.12.2025, расходы commission 12000, logistics 5000, advertising 3000; затем `GET /api/dashboard?from=2025-12-01&to=2025-12-08`; затем `POST /api/sales` с нехваткой остатка; затем `POST /api/reset` | POST продажи — 201, списание из партии 3: 1 × 60000 = 60000, profit 40000, margin 33.33; dashboard за 01.12–08.12: выручка 810000, себестоимость 460000, расходы 149000, прибыль 201000, маржа 24.81, остаток 3 шт / 220000; повторный POST с продажей 4 шт Товара Б на 09.12 — 422 и данные не меняются; `POST /api/reset` — 200, счётчики seed восстановлены (2/3/3/3/3/3/4), dashboard за 01.12–07.12 снова 690000/400000/129000/161000/23.33/280000. |

Дополнительно рекомендуется один компонентный тест (`tests/components.test.tsx`, окружение jsdom, React Testing Library): карточка маржинальности при `margin_pct = null` показывает «—», а при `23.33` — «23,33%»; при `POST /api/sales` с ошибкой в форме продажи отображается `Alert` с сообщением сервера. Тестовые проверки валидации (400 на неверную дату, `from > to`, лишнее поле, неверный `marketplace`; 404 на несуществующую продажу; 422 `PRODUCT_NOT_FOUND`) включаются в `tests/api.test.ts`.

## 12. Критерии приёмки и запуск

### 12.1. Критерии приёмки

| № | Критерий | Как проверяется |
|---:|---|---|
| 1 | Проект соответствует стеку: Node.js 24 LTS, TypeScript, Next.js App Router, `better-sqlite3`, Ant Design с `@ant-design/nextjs-registry`, `ConfigProvider` `ruRU` и `dayjs`, Zod, Vitest. | `package.json`, `app/layout.tsx`, сборка и тесты. |
| 2 | `data/seed.json` содержит тестовые данные ТЗ; после первого запуска и после `POST /api/reset` БД соответствует разделу 6 (2 товара, 3 поступления/партии, 3 продажи, 4 FIFO-списания, расходы 1 290,00 ₽). | Тесты, `GET /api/dashboard`, проверка счётчиков reset. |
| 3 | Показатели за 01.12–07.12.2025 совпадают с разделом 7: выручка 6 900,00 ₽ (690000 коп.), себестоимость 4 000,00 ₽ (400000), расходы 1 290,00 ₽ (129000), прибыль 1 610,00 ₽ (161000), маржинальность 23,33%, остатки 2 800,00 ₽ (280000); по товарам А — 4500/2800/850/850/18,89%, Б — 2400/1200/440/760/31,67%; по площадкам Ozon — 5400/3000/990/1410/26,11%, WB — 1500/1000/300/200/13,33%. | Автотесты сценариев 1, 4, 5; ручная проверка UI. |
| 4 | FIFO корректен через несколько партий, при равной дате поступление раньше продажи, tie-break по `id`; backdated-поступление пересчитывает списания и остатки. | Автотесты сценариев 1, 2. |
| 5 | Продажа при недостатке остатка на дату отклоняется с HTTP 422 и понятным сообщением; частичной записи нет. | Автотест сценария 3 (и 6); ручная проверка формы. |
| 6 | После добавления поступления или продажи все показатели и остатки пересчитываются без полной перезагрузки страницы; форма показывает ошибки 400/422 через `message`/`Alert`. | Автотест сценария 6; ручная проверка UI. |
| 7 | Интерфейс на Ant Design содержит `Layout`/`Header`, `DatePicker.RangePicker`, `Card` + `Statistic` (6 KPI), `Tabs` («Обзор», «Товары», «Маркетплейсы», «Операции», «Остатки»), `Table` с `expandable` для продажи (FIFO + расходы), формы в `Modal`/`Drawer`, кнопку сброса; суммы в рублях, маржа с запятой, при нулевой выручке «—». | Ручная проверка по разделу 8; компонентный тест. |
| 8 | Реализованы все 10 эндпоинтов раздела 9 с кодами 200/201/400/404/422 и корректными DTO; `GET /api/sales/:id/details` отдаёт FIFO и расходы. | `tests/api.test.ts`; ручные `curl`. |
| 9 | Эталонный SQL-запрос из раздела 10 исполняется в SQLite и возвращает 4 строки с ожидаемыми суммами (товары А/Б, площадки ozon/wb). | Интеграционный тест сценария 5; проверка запроса через `node:sqlite`. |
| 10 | Автотестов не меньше 3 (план — 6 сценариев), все проходят командой `npm run test:run`. | Вывод Vitest, код возврата 0. |
| 11 | `next build` проходит без файла `data/app.db` (сборка не зависит от БД); страницы и Route Handlers с БД помечены `force-dynamic`; при первом запросе пустая БД создаётся и наполняется seed. | Удалить `data/app.db`, выполнить `npm run build` и `npm start`, открыть `/`. |
| 12 | Деплой на Render Free: build `npm ci && npm run build`, start `npm start` (`next start -H 0.0.0.0 -p $PORT`), сервис отвечает по HTTPS-ссылке Render, после сна просыпается и показывает seed-данные. | Проверка по ссылке Render и инструкции README. |
| 13 | `README.md` содержит инструкции локального запуска, деплоя на Render, переменные окружения, ограничения Render Free, описание API, тестовые данные, ожидаемые цифры, эталонный SQL-запрос и кнопку/эндпоинт сброса. | Чтение README, проверка разделов. |

### 12.2. Локальный запуск

Требования: Node.js 24 LTS, npm.

```bash
npm install
npm run dev
npm run build
PORT=3000 npm start
npm run test:run
```

Локально приложение доступно по адресу http://localhost:3000 (при незаданном `PORT` скрипт `start` использует 3000). Команда `npm run dev` также слушает http://localhost:3000.

Переменные окружения (`.env.local`, необязательны для локального запуска):

```bash
PORT=3000
HOST=0.0.0.0
DB_PATH=data/app.db   # по умолчанию data/app.db; для тестов используется :memory:
```

Первичная инициализация: при первом открытии страницы или вызове `/api/*` создаётся `data/app.db`, применяется `lib/schema.sql`, при пустой таблице `products` загружается `data/seed.json` и пересчитывается FIFO. Сброс: кнопка «Сбросить данные» или `curl -X POST http://localhost:3000/api/reset`.

Быстрая проверка через `curl`:

```bash
curl -s 'http://localhost:3000/api/dashboard?from=2025-12-01&to=2025-12-07'
curl -s 'http://localhost:3000/api/products?from=2025-12-01&to=2025-12-07'
curl -s 'http://localhost:3000/api/marketplaces?from=2025-12-01&to=2025-12-07'
curl -s 'http://localhost:3000/api/stock?date=2025-12-07'
curl -s 'http://localhost:3000/api/sales/1/details'
curl -s -X POST http://localhost:3000/api/reset
```

Ожидаемые ключевые значения dashboard: `revenue_kop: 690000`, `cost_kop: 400000`, `expenses_kop: 129000`, `profit_kop: 161000`, `margin_pct: 23.33`, `stock.value_kop: 280000`.

### 12.3. Деплой на Render

1. Убедиться, что `data/app.db` отсутствует в репозитории (`.gitignore`) и `package-lock.json` закоммичен (`npm ci` требует lock-файл).
2. В Render создать **Web Service** (Free plan), подключить репозиторий, runtime — Node.js; при необходимости указать `.node-version` = `24` или переменную `NODE_VERSION=24`.
3. Build Command: `npm ci && npm run build`.
4. Start Command: `npm start` (скрипт запускает `next start -H 0.0.0.0 -p $PORT`).
5. Переменные окружения: `NODE_VERSION=24`, `HOST=0.0.0.0`; `PORT` Render выставляет автоматически; опционально `DB_PATH=data/app.db`.
6. Задеплоить; после сборки открыть публичную HTTPS-ссылку (первый запрос после сна может занять около минуты). Проверить dashboard, вкладки, добавление поступления/продажи, ошибку 422, сброс данных.
7. Помнить об ограничениях Render Free: сон через 15 минут, пробуждение ~1 минута, эфемерный диск (изменения теряются при перезапуске/передеплое, seed восстанавливается автоматически), один инстанс.

## 13. Ограничения и развитие

### 13.1. Ограничения прототипа

| Ограничение | Причина / проявление | Как обойти в демо / что дальше |
|---|---|---|
| Нет возвратов и отмен | ТЗ и тестовые данные не содержат возвратов; модель упрощена. | Возвраты не показываются; расширение — `returns`/`return_lines` и `return_reversal` по документу 1 (раздел 5.3). |
| Одна строка на поступление и продажу | Упрощение ввода и расчёта. | Несколько товаров в одном документе вводятся отдельными операциями; в модели следующий шаг — `receipt_lines` и multi-line `sale_lines`. |
| Маркетплейс — поле продажи, без `marketplace_listings` | Не нужны внешние ID Ozon/WB без интеграций. | Все товары на Ozon/WB ведутся под внутренним `products.id`; при интеграциях добавить листинги и маппинг внешних ID. |
| Нет реальных интеграций, `raw_payload`, `sync_run`, `financial_operation` | Прототип локальный, данные ручные/seed. | Синхронизация и сверка — следующий этап по документу 1 (раздел 6) и документу 3. |
| Расходы только в разрезе продажи (3 категории) | В ТЗ расходы привязаны к продажам. | Общехозяйственные расходы, реклама периода, налоги и распределение — не учитываются; расширяются до `expenses` с датой/категориями и периодами. |
| Только добавление операций; нет редактирования/удаления | Достаточно для демонстрации пересчёта; снижает риск ошибок. | Ошибочные данные сбрасываются в seed; правка/отмена — через возвраты и миграции в production-версии. |
| Полный пересчёт FIFO после каждой операции | O(N) по истории; для малого объёма быстро и детерминированно. | При росте данных — инкрементальный пересчёт от минимальной затронутой даты (документ 1, раздел 5.4). |
| SQLite, один инстанс, эфемерный диск на Render | Бесплатный деплой и простота; диск теряется при перезапуске; сон 15 минут и пробуждение ~1 минута. | Для production — PostgreSQL и постоянное хранилище; в демо данные восстанавливаются из seed. |
| Нет аутентификации и ролей; `POST /api/reset` открыт | Демо без пользователей. | Любой посетитель может менять/сбрасывать данные; в развитии — авторизация, роли, аудит. |
| Нет пагинации и экспорта | Объём данных прототипа мал. | При росте — пагинация API/таблиц, выгрузка CSV/XLSX, отчётные витрины. |
| Маржинальность при выручке 0 | Деление на ноль. | API возвращает `null`, UI показывает «—»; в тестах закреплено. |

### 13.2. Направление развития

1. **Возвраты и обратный FIFO.** Добавить `returns`, `return_lines`, `allocation_type = 'return_reversal'`, восстановление партий в обратном порядке списания, пересчёт от минимальной затронутой даты; отражение возвратов в выручке, себестоимости, остатках и UI (по документу 1, разделы 5.3–5.4).
2. **Интеграции с Ozon и Wildberries.** Ввести `marketplace_listings`, `raw_payloads`, `sync_runs`, `financial_operations`, коннекторы и планировщик с идемпотентностью и backoff; использовать проверенные методы из документа 1 (Ozon: `/v3/product/list`, `/v4/product/info/stocks`, `/v2/finance/realization`, `/v3/finance/transaction/list` до 06.07.2026 и `/v1/finance/accrual/*` как замена; WB: `content-api`/`marketplace-api`, `/api/v1/supplier/sales` как предварительные данные, `/api/finance/v1/sales-reports/detailed`, устаревший `/api/v5/supplier/reportDetailByPeriod` не использовать).
3. **Многострочные документы и партии.** Разделить `receipts`/`receipt_lines`/`stock_lots` и поддержать несколько строк в продаже; расходы распределять по строкам или продаже с явным правилом.
4. **Расширение финансового контура.** Расходы периода и категории (хранение, штрафы, зарплаты, налоги), распределение общехозяйственных расходов, закрытие периода, сверка с отчётами площадок по `financial_operation`, контрольные суммы и карантин расхождений.
5. **Масштабирование и производительность.** Переход на PostgreSQL со схемами документа 1, инкрементальный пересчёт FIFO, индексы и материализованные витрины, пагинация и экспорт отчётов.
6. **Эксплуатация и безопасность.** Аутентификация и роли (руководитель/менеджер), аудит изменений, резервное копирование, CI (типы, линтер, тесты, smoke-проверки), мониторинг ошибок, защита `POST /api/reset` и миграции схемы.
7. **Аналитика и ИИ-ассистент.** Прогноз маржинальности и остатков, алерты по аномалиям, ответы на вопросы руководителя поверх отчётных витрин и API без прямого доступа к первичным таблицам.
