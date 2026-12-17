# Прототип управленческой аналитики

Работающий веб-прототип управленческой аналитики продаж на маркетплейсах Ozon и Wildberries: учитывает поступления товара партиями, списывает себестоимость проданных единиц методом FIFO, считает выручку, себестоимость, расходы, прибыль, маржинальность и стоимость остатков на дату, показывает KPI, отчёты по товарам и площадкам, список операций с детализацией продаж и позволяет добавлять поступления и продажи с немедленным пересчётом всех показателей.

Один Next.js-проект (App Router): серверная страница и Route Handlers `/api/*`, встроенная SQLite, интерфейс на Ant Design. Демо-данные загружаются автоматически при первом запуске.

## Возможности

- **KPI за период**: выручка, себестоимость, расходы (общей суммой), прибыль, маржинальность, стоимость остатков на дату `to`. Разбивка расходов на комиссию, логистику и рекламу есть в ответе `GET /api/dashboard` (`expenses_breakdown`), но не выводится в KPI-карточках.
- **Пять разделов постоянного shell**: «Обзор» (`/`, диаграммы по товарам и площадкам), «Товары» (`/products`), «Маркетплейсы» (`/marketplaces`), «Операции» (`/operations`: продажи с раскрытием FIFO-списаний и расходов, поступления), «Остатки» (`/stock` на произвольную дату). Навигация слева, шапка и подвал не перемонтируются при переходах.
- **Единый снимок данных**: начальные данные загружает серверный layout той же серверной функцией `getDashboardSnapshot`, что отдаёт `GET /api/snapshot`; обновление периода и сброс перезапрашивают согласованный снимок без полной перезагрузки страницы.
- **Точный ввод чисел в формах**: количество — целое от 1 до 1 000 000; деньги — от 0 до 10 000 000 ₽ с необязательной дробной частью через запятую или точку (не более двух знаков). Ввод проверяется как исходная строка до преобразования: `12,34` превращается в 1234 копейки, а `1,5` в количестве, `-0,001`, `10000000,001`, `12,345` отклоняются с ошибкой поля без округления и молчаливого сохранения; пустые расходы считаются нулём.
- **FIFO через несколько партий**: продажи списываются в хронологическом порядке по датам продаж и партий (`lot_date <= occurred_at`); при равной дате поступление доступно продаже; tie-break по `id`. После каждого поступления или продажи (включая операции задним числом) все списания пересчитываются в той же транзакции.
- **Защита от отрицательных остатков**: продажа, не покрытая остатком на свою дату, отклоняется с HTTP 422 и понятным сообщением; частичных записей не остаётся.
- **Формы добавления** поступления и продажи (с тремя категориями расходов), детализация продажи в drawer.
- **Сброс данных** к исходным демо-данным одной кнопкой.
- **REST API** из 11 операций с единым форматом ошибок.

## Стек

| Слой | Технология |
|---|---|
| Runtime | Node.js 24 LTS (`.node-version` = `24`, `engines.node: ">=24"`) |
| Язык | TypeScript 7 (`strict: true`) |
| Фреймворк | Next.js 16.5.3, App Router, Route Handlers |
| БД | SQLite через `better-sqlite3` 13.2.0 (7 таблиц, `PRAGMA foreign_keys = ON`, WAL, `busy_timeout = 5000`) |
| UI | React 19.3.1, ReactDOM 19.3.1, Ant Design 6.7.4, `@ant-design/nextjs-registry`, `dayjs`, локаль `ruRU` |
| Валидация | Zod 4.6.7 (strict-схемы query и тел запросов) |
| Тесты | Vitest 5.1.2, React Testing Library, jsdom |

Все денежные поля в БД и API — целые копейки (`*_kop`), в интерфейсе — рубли (`6 900,00 ₽`). Входные суммы (`unit_cost_kop`, `unit_price_kop`, поля расходов) — неотрицательные целые; расчётные суммы `revenue_kop`, `cost_kop`, `expenses_kop` и стоимость остатков неотрицательны, а `profit_kop` (и прибыль в отчётах) может быть отрицательной, если расходы и себестоимость превысили выручку. Даты в БД и API — `YYYY-MM-DD`, в интерфейсе — `DD.MM.YYYY`; маржинальность — число с двумя знаками (`23.33`) или `null` при нулевой выручке (в интерфейсе «—»).

## Интерфейс и бренд

- **Постоянный shell**: тёмная боковая навигация слева (264 px на десктопе, Drawer на ширине <1024 px), белая полупрозрачная липкая шапка с выбором периода и действиями, статический подвал. Маршруты `/`, `/products`, `/marketplaces`, `/operations`, `/stock` рендерят только содержимое страницы; состояние периода, данных и открытых форм хранится в `DashboardProvider` и сохраняется при переходах. Сортировка таблиц и раскрытые строки продаж также переживают переход между разделами.
- **Бренд и доступность**: палитра — оранжевый `#F15A24` (hover `#D94A16`, мягкий `#FFF1EA`), графит `#17171C`, чёрный `#0B0B0F`, фон `#F4F2EE`, поверхность `#FFFFFF`, граница `#E8E3DC`, текст `#1F1D1A`, приглушённый `#736D65`, успех `#1E9E62`, опасность `#D14343`. Основные текстовые и интерактивные сочетания используют доступные контрастные варианты (тёмный текст на оранжевых кнопках/активных пунктах, тёмно-оранжевый `#B83A0C` для ссылок и выбранных вкладок). Тема Ant Design собрана в `lib/theme.ts`.
- **Графика**: `public/expim-logo.jpg` — аватар канала EXPIM, `public/expim-mark.svg` — упрощённая векторная марка с галочкой и столбцами, `app/icon.svg` — favicon с галочкой на прозрачном фоне. Логотипы также основаны на предоставленных материалах бренда.
- **Адаптивность**: на узких экранах действия шапки переносятся, таблицы прокручиваются по горизонтали внутри карточек, боковая навигация открывается в Drawer и закрывается по выбору раздела, Escape, клику по маске или при переходе к десктопной ширине; подвал складывается в колонку.

## Локальный запуск

Требования: Node.js 24 LTS и npm. Версии зависимостей зафиксированы в `package-lock.json`.

```bash
npm ci                 # установка зависимостей (или npm install)
npm run dev            # режим разработки: http://localhost:3000

# production-сборка и запуск
npm run build
PORT=3000 npm start                   # http://localhost:3000
PORT=3001 DB_PATH=data/demo.db npm start  # другой порт и отдельный файл БД
```

Скрипт `start` — `next start -H 0.0.0.0 -p ${PORT:-3000}`: слушает все интерфейсы на порту из `PORT` (по умолчанию 3000).

Проверка качества:

```bash
npm run typecheck      # tsc --noEmit
npm run test:run       # однократный прогон тестов (248 тестов, 17 файлов)
npm run build          # production-сборка, не требует файла БД
```

После запуска откройте http://localhost:3000. Страница `/` динамическая (`force-dynamic`), поэтому при каждом запросе читаются актуальные данные из БД.

### Переменные окружения

| Переменная | Назначение | Значение по умолчанию |
|---|---|---|
| `PORT` | Порт HTTP-сервера для `npm start`; подставляется оболочкой в `-p ${PORT:-3000}`, поэтому задаётся только в окружении оболочки перед запуском | `3000` |
| `HOST` | Адрес привязки; на Render указывают `0.0.0.0`. Скрипт `start` уже содержит `-H 0.0.0.0`, поэтому переменная носит справочный характер | `0.0.0.0` |
| `DB_PATH` | Путь к файлу SQLite; читается кодом приложения при первом обращении к БД. Каталог создаётся автоматически; для тестов используется `:memory:` | `data/app.db` |
| `NODE_VERSION` | Версия Node.js для Render (также задана в `.node-version`) | `24` |

Способ установки зависит от переменной:

- **`PORT`** (и `HOST`, если бы он использовался скриптом) нужно передать в окружении оболочки перед `npm start` — `${PORT:-3000}` разворачивается оболочкой до старта Next.js, поэтому запись `PORT=3001` в `.env.local` на порт запуска не влияет:

  ```bash
  PORT=3001 npm start
  PORT=3001 DB_PATH=data/demo.db npm start
  ```

- **`DB_PATH`** читается серверным кодом во время работы, поэтому его можно задать и в окружении оболочки (`DB_PATH=data/demo.db npm start`), и в `.env.local` (файл в `.gitignore`), который Next.js загружает для серверного кода:

  ```bash
  # .env.local
  DB_PATH=data/demo.db
  ```

- **`NODE_VERSION`** используется платформой Render при сборке и запуске; локально достаточно установленного Node.js 24.

## Первичная инициализация и сброс

**Первичная инициализация** ленивая: при первом открытии страницы или вызове `/api/*` создаётся каталог для файла БД, применяется `lib/schema.sql` (идемпотентные `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`), и если таблица `products` пуста, в одной транзакции загружается `data/seed.json` и пересчитывается FIFO. Сборка `npm run build` БД не открывает и файл `data/app.db` не создаёт. Файл `data/app.db*` в репозиторий не коммитится (`.gitignore`).

**Сброс данных к исходным демо-данным:**

- в интерфейсе — кнопка **«Сбросить данные»** в шапке (с подтверждением);
- через API — `curl -X POST http://localhost:3000/api/reset`.

Сброс очищает все таблицы в порядке внешних ключей, сбрасывает `sqlite_sequence`, заново загружает seed и пересчитывает FIFO в одной транзакции. После сброса период возвращается к `01.12.2025–07.12.2025`, а счётчики строк — к исходным: `products 2, receipts 3, stock_lots 3, sales 3, sale_lines 3, expenses 3, fifo_allocations 4`.

## API

Базовый путь — `/api`. Все ответы — JSON (`Content-Type: application/json; charset=utf-8`) с `Cache-Control: no-store`; все Route Handlers помечены `force-dynamic`. Аутентификации нет (демо).

### Соглашения

- Деньги в API — целые копейки в полях `*_kop`; количество — целые числа; даты — `YYYY-MM-DD`; `marketplace` — `ozon` или `wb`. Входные суммы (`unit_cost_kop`, `unit_price_kop`, поля расходов) неотрицательны, а расчётная прибыль `profit_kop` может быть отрицательной; `margin_pct` равен `null` при нулевой выручке.
- `from` и `to` в query необязательны, но передаются только парой; без них период = `MIN..MAX` дат операций из `receipts` и `sales` (для seed — `2025-12-01..2025-12-07`). Неверный формат, несуществующая календарная дата, `from > to`, неполная пара, повторяющиеся ключи query, лишние поля и неверные типы — 400.
- Тела запросов `POST /api/receipts` и `POST /api/sales` валидируются strict-схемами Zod: JSON обязан быть корректным, лишние поля запрещены. `POST /api/reset` тело не читает и не проверяет (подробнее в разделе 10).

Единый формат ошибки:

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

| HTTP | `error.code` | Когда возвращается |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | Ошибка Zod: query, JSON-тело `POST /api/receipts` или `POST /api/sales`, типы, формат или несуществование даты, `from > to`, неполная пара дат, лишние/повторяющиеся поля, неверный `id` в пути, превышение числовых лимитов полей; также превышение агрегатного предохранителя при записи поступления или продажи (с откатом транзакции) либо при ленивой инициализации БД на чтении, если seed превышает лимит (см. раздел «Числовые лимиты и агрегатный предохранитель») |
| 404 | `NOT_FOUND` | `GET /api/sales/:id/details` для несуществующей продажи |
| 422 | `PRODUCT_NOT_FOUND` | В `POST /api/receipts` или `POST /api/sales` передан несуществующий `product_id` |
| 422 | `INSUFFICIENT_STOCK` | В `POST /api/sales` продажа не покрывается остатком на её дату; транзакция откатывается полностью |
| 500 | `INTERNAL_ERROR` | Непредвиденная ошибка сервера (включая любую ошибку сброса в `POST /api/reset`); сообщение без stack trace |

Поле `details` присутствует не всегда: у `VALIDATION_ERROR` это массив `{ path, message }`, у `PRODUCT_NOT_FOUND` — `{ product_id }`, у `INSUFFICIENT_STOCK` — `{ product_id, date, required, available }`.

### Все 11 операций

| # | Метод и путь | Параметры / тело | Успех | Ошибки |
|---:|---|---|---:|---|
| 1 | `GET /api/dashboard` | query `from?`, `to?` | 200 | 400, 500 |
| 2 | `GET /api/products` | query `from?`, `to?` | 200 | 400, 500 |
| 3 | `GET /api/marketplaces` | query `from?`, `to?` | 200 | 400, 500 |
| 4 | `GET /api/receipts` | query `from?`, `to?` (фильтр по дате поступления) | 200 | 400, 500 |
| 5 | `GET /api/sales` | query `from?`, `to?` (фильтр по дате продажи) | 200 | 400, 500 |
| 6 | `GET /api/stock` | query `date?` (по умолчанию — последняя дата операций) | 200 | 400, 500 |
| 7 | `GET /api/sales/:id/details` | путь `id` — положительное целое; query запрещён | 200 | 400, 404, 500 |
| 8 | `POST /api/receipts` | JSON-тело (см. ниже) и пустой query | 201 | 400, 422, 500 |
| 9 | `POST /api/sales` | JSON-тело (см. ниже) и пустой query | 201 | 400, 422, 500 |
| 10 | `POST /api/reset` | тело не требуется и игнорируется | 200 | 500 |
| 11 | `GET /api/snapshot` | query `from?`, `to?` (только парой), `date?` | 200 | 400, 500 |

#### 1. `GET /api/dashboard?from=&to=`

KPI за период, разбивка расходов и стоимость остатков на дату `to`.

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
  "stock": { "as_of": "2025-12-07", "quantity": 4, "value_kop": 280000 }
}
```

Если продаж за период нет: суммы 0, `margin_pct: null`; остаток считается на `to`. Если в БД нет ни одной операции (`receipts` и `sales` пусты) и `from`/`to` не переданы, возвращается `period: { "from": null, "to": null }`, `margin_pct: null`, а `stock`: `{ "as_of": null, "quantity": 0, "value_kop": 0 }`. `profit_kop` может быть отрицательным.

#### 2. `GET /api/products?from=&to=`

Сводка по всем товарам (`product_id ASC`) и остаток каждого товара на `to`. При отсутствии продаж за период — нулевые показатели и `margin_pct: null`; если в БД нет ни одной операции и даты не переданы, `period: { "from": null, "to": null }` (а при пустом каталоге товаров `items: []`). `profit_kop` может быть отрицательным.

```json
{
  "period": { "from": "2025-12-01", "to": "2025-12-07" },
  "items": [
    {
      "product_id": 1, "internal_sku": "A", "name": "Товар А", "quantity_sold": 3,
      "revenue_kop": 450000, "cost_kop": 280000, "expenses_kop": 85000,
      "profit_kop": 85000, "margin_pct": 18.89,
      "stock_quantity": 1, "stock_value_kop": 100000
    },
    {
      "product_id": 2, "internal_sku": "B", "name": "Товар Б", "quantity_sold": 2,
      "revenue_kop": 240000, "cost_kop": 120000, "expenses_kop": 44000,
      "profit_kop": 76000, "margin_pct": 31.67,
      "stock_quantity": 3, "stock_value_kop": 180000
    }
  ]
}
```

#### 3. `GET /api/marketplaces?from=&to=`

Сводка по площадкам, у которых есть продажи за период (`marketplace ASC`); иначе `items: []`. Если в БД нет ни одной операции и даты не переданы, `period: { "from": null, "to": null }`, `items: []`. `profit_kop` может быть отрицательным.

```json
{
  "period": { "from": "2025-12-01", "to": "2025-12-07" },
  "items": [
    { "marketplace": "ozon", "revenue_kop": 540000, "cost_kop": 300000, "expenses_kop": 99000, "profit_kop": 141000, "margin_pct": 26.11 },
    { "marketplace": "wb", "revenue_kop": 150000, "cost_kop": 100000, "expenses_kop": 30000, "profit_kop": 20000, "margin_pct": 13.33 }
  ]
}
```

#### 4. `GET /api/receipts?from=&to=`

Список поступлений (шапка + партия), порядок `occurred_at DESC, id DESC`. Ответ — объект с единственным полем `items` (без `period`); при пустой БД или отсутствии подходящих записей — `{ "items": [] }`. Если `from`/`to` не переданы, возвращаются все поступления. Поля элемента: `id, receipt_number, supplier, occurred_at, product_id, product_name, lot_id, lot_date, quantity, unit_cost_kop, total_cost_kop`; `receipt_number` и `supplier` могут быть `null`.

```json
{
  "items": [
    {
      "id": 3, "receipt_number": "П-003", "supplier": "Поставщик 2", "occurred_at": "2025-12-04",
      "product_id": 2, "product_name": "Товар Б", "lot_id": 3, "lot_date": "2025-12-04",
      "quantity": 5, "unit_cost_kop": 60000, "total_cost_kop": 300000
    },
    {
      "id": 2, "receipt_number": "П-002", "supplier": "Поставщик 1", "occurred_at": "2025-12-03",
      "product_id": 1, "product_name": "Товар А", "lot_id": 2, "lot_date": "2025-12-03",
      "quantity": 3, "unit_cost_kop": 100000, "total_cost_kop": 300000
    },
    {
      "id": 1, "receipt_number": "П-001", "supplier": "Поставщик 1", "occurred_at": "2025-12-01",
      "product_id": 1, "product_name": "Товар А", "lot_id": 1, "lot_date": "2025-12-01",
      "quantity": 1, "unit_cost_kop": 80000, "total_cost_kop": 80000
    }
  ]
}
```

#### 5. `GET /api/sales?from=&to=`

Список продаж со строкой и показателями, порядок `occurred_at DESC, id DESC`. Ответ — объект с единственным полем `items` (без `period`); при пустой БД или отсутствии подходящих записей — `{ "items": [] }`. Если `from`/`to` не переданы, возвращаются все продажи. Поля элемента: `id, marketplace, sale_number, occurred_at, sale_line_id, product_id, product_name, quantity, unit_price_kop, revenue_kop, cost_kop, expenses_kop, profit_kop, margin_pct`; `sale_number` может быть `null`, `profit_kop` может быть отрицательным, `margin_pct` равен `null` при нулевой выручке.

```json
{
  "items": [
    {
      "id": 3, "marketplace": "ozon", "sale_number": "OZ-002", "occurred_at": "2025-12-07",
      "sale_line_id": 3, "product_id": 2, "product_name": "Товар Б", "quantity": 2,
      "unit_price_kop": 120000, "revenue_kop": 240000, "cost_kop": 120000,
      "expenses_kop": 44000, "profit_kop": 76000, "margin_pct": 31.67
    },
    {
      "id": 2, "marketplace": "wb", "sale_number": "WB-001", "occurred_at": "2025-12-06",
      "sale_line_id": 2, "product_id": 1, "product_name": "Товар А", "quantity": 1,
      "unit_price_kop": 150000, "revenue_kop": 150000, "cost_kop": 100000,
      "expenses_kop": 30000, "profit_kop": 20000, "margin_pct": 13.33
    },
    {
      "id": 1, "marketplace": "ozon", "sale_number": "OZ-001", "occurred_at": "2025-12-05",
      "sale_line_id": 1, "product_id": 1, "product_name": "Товар А", "quantity": 2,
      "unit_price_kop": 150000, "revenue_kop": 300000, "cost_kop": 180000,
      "expenses_kop": 55000, "profit_kop": 65000, "margin_pct": 21.67
    }
  ]
}
```

#### 6. `GET /api/stock?date=`

Остатки по партиям на дату `date` (по умолчанию — последняя дата операций; для seed `2025-12-07`). В `items` входят все партии с `lot_date <= date`, включая полностью израсходованные, порядок `product_id ASC, lot_date ASC, lot_id ASC`. Учитываются только FIFO-списания продаж с `occurred_at <= date`.

```json
{
  "date": "2025-12-07",
  "items": [
    { "product_id": 1, "internal_sku": "A", "product_name": "Товар А", "lot_id": 1, "lot_date": "2025-12-01", "quantity_received": 1, "quantity_used": 1, "quantity_remaining": 0, "unit_cost_kop": 80000, "value_kop": 0 },
    { "product_id": 1, "internal_sku": "A", "product_name": "Товар А", "lot_id": 2, "lot_date": "2025-12-03", "quantity_received": 3, "quantity_used": 2, "quantity_remaining": 1, "unit_cost_kop": 100000, "value_kop": 100000 },
    { "product_id": 2, "internal_sku": "B", "product_name": "Товар Б", "lot_id": 3, "lot_date": "2025-12-04", "quantity_received": 5, "quantity_used": 2, "quantity_remaining": 3, "unit_cost_kop": 60000, "value_kop": 180000 }
  ],
  "totals": { "quantity_remaining": 4, "value_kop": 280000 }
}
```

Если `date` раньше всех партий — `items: []`, `totals` нулевые. Если `date` не передан, а в БД нет ни одной операции, возвращается `date: null`, `items: []` и нулевые `totals`.

#### 7. `GET /api/sales/:id/details`

Детализация продажи: шапка `sale`, строка `line`, FIFO-списания `allocations` (`id, stock_lot_id, lot_date, quantity, unit_cost_kop, cost_kop`), расходы `expenses` (`commission_kop, logistics_kop, advertising_kop, total_kop`) и итоги `totals` (`cost_kop, profit_kop, margin_pct`).

```json
{
  "sale": { "id": 1, "marketplace": "ozon", "sale_number": "OZ-001", "occurred_at": "2025-12-05" },
  "line": { "id": 1, "product_id": 1, "product_name": "Товар А", "quantity": 2, "unit_price_kop": 150000, "revenue_kop": 300000 },
  "allocations": [
    { "id": 1, "stock_lot_id": 1, "lot_date": "2025-12-01", "quantity": 1, "unit_cost_kop": 80000, "cost_kop": 80000 },
    { "id": 2, "stock_lot_id": 2, "lot_date": "2025-12-03", "quantity": 1, "unit_cost_kop": 100000, "cost_kop": 100000 }
  ],
  "expenses": { "commission_kop": 30000, "logistics_kop": 10000, "advertising_kop": 15000, "total_kop": 55000 },
  "totals": { "cost_kop": 180000, "profit_kop": 65000, "margin_pct": 21.67 }
}
```

Несуществующая продажа — 404 `NOT_FOUND`; `id` не положительное целое (в т.ч. `0`, `01`, `abc`) — 400; любой query-параметр — 400. `fifo_allocations.id` — производный суррогатный ключ: после полного пересчёта идентификаторы переназначаются, клиент не должен на них полагаться.

#### 8. `POST /api/receipts`

Добавляет поступление (шапку и партию) и пересчитывает FIFO и показатели в одной транзакции. Дата может быть задним числом.

| Поле | Тип | Обязательность | Правила |
|---|---|---|---|
| `receipt_number` | string | нет | до 200 символов (обрезаются пробелы по краям) |
| `supplier` | string | нет | до 200 символов |
| `occurred_at` | string | да | `YYYY-MM-DD`, существующая дата |
| `product_id` | integer | да | > 0; товар должен существовать, иначе 422 `PRODUCT_NOT_FOUND` |
| `quantity` | integer | да | целое 1..1 000 000 |
| `unit_cost_kop` | integer | да | целое 0..1 000 000 000 |

Ответ 201:

```json
{
  "receipt": { "id": 4, "receipt_number": "П-004", "supplier": "Поставщик 2", "occurred_at": "2025-12-08" },
  "lot": { "id": 4, "receipt_id": 4, "product_id": 1, "lot_date": "2025-12-08", "quantity_received": 2, "unit_cost_kop": 110000 },
  "recalculated": true
}
```

#### 9. `POST /api/sales`

Добавляет продажу со строкой и расходами, проверяет достаточность остатка на дату продажи и полностью пересчитывает FIFO в одной транзакции.

| Поле | Тип | Обязательность | Правила |
|---|---|---|---|
| `marketplace` | `'ozon' \| 'wb'` | да | только эти два значения |
| `sale_number` | string | нет | до 200 символов |
| `occurred_at` | string | да | `YYYY-MM-DD`, существующая дата |
| `product_id` | integer | да | > 0; товар должен существовать, иначе 422 `PRODUCT_NOT_FOUND` |
| `quantity` | integer | да | целое 1..1 000 000 |
| `unit_price_kop` | integer | да | целое 0..1 000 000 000 |
| `expenses` | object | нет | если отсутствует, все три поля = 0; лишние поля запрещены |
| `expenses.commission_kop` | integer | нет | 0..1 000 000 000, по умолчанию 0 |
| `expenses.logistics_kop` | integer | нет | 0..1 000 000 000, по умолчанию 0 |
| `expenses.advertising_kop` | integer | нет | 0..1 000 000 000, по умолчанию 0 |

Ответ 201:

```json
{
  "sale": { "id": 4, "marketplace": "wb", "sale_number": "WB-002", "occurred_at": "2025-12-08" },
  "line": { "id": 4, "product_id": 2, "quantity": 1, "unit_price_kop": 120000 },
  "expenses": { "commission_kop": 12000, "logistics_kop": 5000, "advertising_kop": 3000, "total_kop": 20000 },
  "allocations": [
    { "id": 9, "stock_lot_id": 3, "lot_date": "2025-12-04", "quantity": 1, "unit_cost_kop": 60000, "cost_kop": 60000 }
  ],
  "totals": { "revenue_kop": 120000, "cost_kop": 60000, "expenses_kop": 20000, "profit_kop": 40000, "margin_pct": 33.33 },
  "recalculated": true
}
```

Пример ответа 422 при недостатке остатка:

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Недостаточно остатка товара «Товар Б» на 2025-12-08: требуется 4 шт, доступно 3 шт",
    "details": { "product_id": 2, "date": "2025-12-08", "required": 4, "available": 3 }
  }
}
```

#### 10. `POST /api/reset`

Сбрасывает БД к `data/seed.json` и пересчитывает FIFO в одной транзакции. Тело запроса не требуется, не читается и не валидируется: strict-правила JSON к нему не применяются, даже невалидный JSON не приводит к ошибке. Аутентификации нет. При любой ошибке сброса (включая ошибку загрузки seed, пересчёта FIFO или срабатывание агрегатного предохранителя при воспроизведении seed) транзакция откатывается, предыдущие данные сохраняются, и всегда возвращается 500 `INTERNAL_ERROR` («Внутренняя ошибка сервера»), без деталей; 400 `VALIDATION_ERROR` этот Route Handler не возвращает никогда.

```json
{
  "status": "ok",
  "seeded": { "products": 2, "receipts": 3, "stock_lots": 3, "sales": 3, "sale_lines": 3, "expenses": 3, "fifo_allocations": 4 },
  "period": { "from": "2025-12-01", "to": "2025-12-07" }
}
```

#### 11. `GET /api/snapshot?from=&to=&date=`

Возвращает единый согласованный набор начальных данных страницы (`InitialDashboardData`): `{ dashboard, products, marketplaces, receipts, sales, stock }`. Все шесть частей читаются в одной read-транзакции SQLite, поэтому один ответ не может смешивать показатели из разных состояний БД. Query строгий: `from` и `to` необязательны, но передаются только парой (`from <= to`); `date` необязателен и задаёт дату остатков (по умолчанию — `to` или последняя дата операций). Формат дат — `YYYY-MM-DD`, лишние и повторяющиеся ключи запрещены. Ошибки: 400 `VALIDATION_ERROR` на неверный query, 500 `INTERNAL_ERROR` при внутренней ошибке.

```json
{
  "dashboard": { "period": { "from": "2025-12-01", "to": "2025-12-07" }, "revenue_kop": 690000, "cost_kop": 400000, "expenses_kop": 129000, "expenses_breakdown": { "commission_kop": 69000, "logistics_kop": 27000, "advertising_kop": 33000 }, "profit_kop": 161000, "margin_pct": 23.33, "stock": { "as_of": "2025-12-07", "quantity": 4, "value_kop": 280000 } },
  "products": { "period": { "from": "2025-12-01", "to": "2025-12-07" }, "items": [] },
  "marketplaces": { "period": { "from": "2025-12-01", "to": "2025-12-07" }, "items": [] },
  "receipts": { "items": [] },
  "sales": { "items": [] },
  "stock": { "date": "2025-12-07", "items": [], "totals": { "quantity_remaining": 4, "value_kop": 280000 } }
}
```

Массивы `items` в сокращённом примере выше опущены; полные форматы частей совпадают с отдельными `GET /api/products`, `/api/marketplaces`, `/api/receipts`, `/api/sales`, `/api/stock`.

### Числовые лимиты и агрегатный предохранитель

Лимиты полей относятся к телам `POST /api/receipts` и `POST /api/sales`:

- `quantity` — целое от 1 до 1 000 000.
- Каждое входное поле `*_kop` (`unit_cost_kop`, `unit_price_kop`, `commission_kop`, `logistics_kop`, `advertising_kop`) — целое от 0 до 1 000 000 000 копеек (10 000 000 ₽).
- Превышение лимитов полей или любое другое нарушение strict-схемы отклоняется на этапе Zod с 400 `VALIDATION_ERROR` и `details` по полям.

Агрегатный предохранитель встроен в `recalculateFifo` и вызывается в конце успешного пересчёта FIFO, то есть после распределения списаний по партиям: при записи поступления или продажи (`POST /api/receipts`, `POST /api/sales`), при первичной загрузке seed в `initDb()` (первое обращение к `getDb()`) и при воспроизведении seed в `resetDb()`. Если FIFO-распределение не удалось из-за нехватки остатка, `InsufficientStockError` возникает раньше предохранителя: продажа отклоняется с 422 `INSUFFICIENT_STOCK`, транзакция откатывается, и предохранитель не проверяется. Проверяется сумма по всей БД: выручка (по строкам продаж) + себестоимость FIFO-списаний + все расходы + верхняя оценка стоимости полученных партий (`quantity_received * unit_cost_kop`) + суммарное количество (проданное и полученное). Если сумма превышает `900 719 925 474`, поведение зависит от операции:

**Запись поступления или продажи** (`POST /api/receipts`, `POST /api/sales`): запрос отклоняется с 400 `VALIDATION_ERROR`, транзакция откатывается (ни поступление, ни продажа не сохраняются), а тело ответа содержит:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные параметры запроса",
    "details": [
      { "path": "body", "message": "Суммы и количества операций превышают поддерживаемый диапазон" }
    ]
  }
}
```

**Сброс** (`POST /api/reset`): если предохранитель срабатывает при воспроизведении seed, `resetDb()` откатывает транзакцию (предыдущие данные сохраняются), а Route Handler сброса преобразует любую ошибку в 500 `INTERNAL_ERROR` без деталей.

**Чтение** (`GET`), которое первым обращением к `getDb()` запускает ленивую инициализацию (`initDb()` → загрузка seed → `recalculateFifo`): это исключительный случай, когда seed превышает лимит; возникшая `ValidationError` пробрасывается в общий обработчик `handleRouteError` и возвращается как 400 `VALIDATION_ERROR` с тем же `details[].path: "body"`. В обычном случае seed укладывается в лимит, и чтение возвращает 200.

Предохранитель гарантирует, что агрегаты и маржинальность не выходят за пределы точной целочисленной арифметики в JS и SQLite. Обычные чтения уже инициализированной БД пересчёт FIFO не запускают и предохранитель не вызывают.

### Примеры `curl`

```bash
# KPI за период
curl -s 'http://localhost:3000/api/dashboard?from=2025-12-01&to=2025-12-07'

# Отчёты и остатки
curl -s 'http://localhost:3000/api/products?from=2025-12-01&to=2025-12-07'
curl -s 'http://localhost:3000/api/marketplaces?from=2025-12-01&to=2025-12-07'
curl -s 'http://localhost:3000/api/stock?date=2025-12-07'
curl -s 'http://localhost:3000/api/receipts'
curl -s 'http://localhost:3000/api/sales?from=2025-12-01&to=2025-12-07'

# Детализация продажи 1 (FIFO и расходы)
curl -s 'http://localhost:3000/api/sales/1/details'

# Добавить поступление (201)
curl -s -X POST http://localhost:3000/api/receipts \
  -H 'Content-Type: application/json' \
  -d '{"receipt_number":"П-004","supplier":"Поставщик 2","occurred_at":"2025-12-08","product_id":1,"quantity":2,"unit_cost_kop":110000}'

# Добавить продажу (201); для проверки 422 увеличьте quantity до 4
curl -s -X POST http://localhost:3000/api/sales \
  -H 'Content-Type: application/json' \
  -d '{"marketplace":"wb","sale_number":"WB-002","occurred_at":"2025-12-08","product_id":2,"quantity":1,"unit_price_kop":120000,"expenses":{"commission_kop":12000,"logistics_kop":5000,"advertising_kop":3000}}'

# Сбросить данные к seed (200)
curl -s -X POST http://localhost:3000/api/reset
```

## Демо-данные

`data/seed.json` содержит демо-данные:

**Товары:** Товар А (`id 1`, SKU `A`), Товар Б (`id 2`, SKU `B`).

**Поступления (партии):**

| Поступление | Дата | Номер | Поставщик | Товар | Кол-во | Цена закупки, ₽ | Партия |
|---|---|---|---|---:|---:|---|---:|
| 1 | 01.12.2025 | П-001 | Поставщик 1 | Товар А | 1 | 800,00 (80000 коп.) | 1 (01.12) |
| 2 | 03.12.2025 | П-002 | Поставщик 1 | Товар А | 3 | 1 000,00 (100000 коп.) | 2 (03.12) |
| 3 | 04.12.2025 | П-003 | Поставщик 2 | Товар Б | 5 | 600,00 (60000 коп.) | 3 (04.12) |

**Продажи:**

| Продажа | Дата | Площадка | Номер | Товар | Кол-во | Цена, ₽ (коп.) | Комиссия | Логистика | Реклама |
|---|---|---|---|---:|---:|---:|---:|---:|---:|
| 1 | 05.12.2025 | Ozon (`ozon`) | OZ-001 | Товар А | 2 | 1 500,00 (150000) | 300,00 (30000) | 100,00 (10000) | 150,00 (15000) |
| 2 | 06.12.2025 | WB (`wb`) | WB-001 | Товар А | 1 | 1 500,00 (150000) | 150,00 (15000) | 50,00 (5000) | 100,00 (10000) |
| 3 | 07.12.2025 | Ozon (`ozon`) | OZ-002 | Товар Б | 2 | 1 200,00 (120000) | 240,00 (24000) | 120,00 (12000) | 80,00 (8000) |

## Ожидаемые результаты (seed, 01.12–07.12.2025)

### FIFO-списания

| Продажа | Товар | Кол-во | FIFO-списание | Себестоимость, ₽ (коп.) |
|---|---|---:|---|---:|
| 1 (05.12, Ozon) | Товар А | 2 | партия 1 (01.12): 1 × 800,00 + партия 2 (03.12): 1 × 1 000,00 | 1 800,00 (180000) |
| 2 (06.12, WB) | Товар А | 1 | партия 2 (03.12): 1 × 1 000,00 | 1 000,00 (100000) |
| 3 (07.12, Ozon) | Товар Б | 2 | партия 3 (04.12): 2 × 600,00 | 1 200,00 (120000) |

### Итоговые KPI

| Показатель | ₽ | копейки |
|---|---:|---:|
| Выручка | 6 900,00 | 690000 |
| Себестоимость | 4 000,00 | 400000 |
| Расходы (комиссия 690 + логистика 270 + реклама 330) | 1 290,00 | 129000 |
| Прибыль | 1 610,00 | 161000 |
| Маржинальность | 23,33% | — |
| Стоимость остатков на 07.12.2025 | 2 800,00 | 280000 |

### По товарам

| Товар | Продано, шт | Выручка, коп. | Себестоимость, коп. | Расходы, коп. | Прибыль, коп. | Маржа | Остаток, шт | Стоимость остатка, коп. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Товар А | 3 | 450000 | 280000 | 85000 | 85000 | 18.89 | 1 | 100000 |
| Товар Б | 2 | 240000 | 120000 | 44000 | 76000 | 31.67 | 3 | 180000 |
| **Итого** | **5** | **690000** | **400000** | **129000** | **161000** | **23.33** | **4** | **280000** |

### По маркетплейсам

| Площадка | Выручка, коп. | Себестоимость, коп. | Расходы, коп. | Прибыль, коп. | Маржа |
|---|---:|---:|---:|---:|---:|
| Ozon (`ozon`) | 540000 | 300000 | 99000 | 141000 | 26.11 |
| Wildberries (`wb`) | 150000 | 100000 | 30000 | 20000 | 13.33 |
| **Итого** | **690000** | **400000** | **129000** | **161000** | **23.33** |

### По продажам

| Продажа | Выручка, коп. | Себестоимость, коп. | Расходы, коп. | Прибыль, коп. | Маржа |
|---|---:|---:|---:|---:|---:|
| 1 (Ozon, Товар А) | 300000 | 180000 | 55000 | 65000 | 21.67 |
| 2 (WB, Товар А) | 150000 | 100000 | 30000 | 20000 | 13.33 |
| 3 (Ozon, Товар Б) | 240000 | 120000 | 44000 | 76000 | 31.67 |

### Остатки на 07.12.2025

| Товар | Партия | Дата | Получено | Израсходовано | Остаток, шт | Цена ед., коп. | Стоимость, коп. |
|---|---:|---|---:|---:|---:|---:|---:|
| Товар А | 1 | 01.12.2025 | 1 | 1 | 0 | 80000 | 0 |
| Товар А | 2 | 03.12.2025 | 3 | 2 | 1 | 100000 | 100000 |
| Товар Б | 3 | 04.12.2025 | 5 | 2 | 3 | 60000 | 180000 |
| **Итого** | | | **9** | **5** | **4** | | **280000** |

**Остатки на более ранние даты** (будущие продажи не уменьшают остаток):

| Дата | Остаток, шт | Стоимость, коп. | Пояснение |
|---|---:|---:|---|
| 02.12.2025 | 1 | 80000 | только партия 1 Товара А |
| 05.12.2025 | 7 | 500000 | 2 × 100000 (Товар А) + 5 × 60000 (Товар Б) |
| 06.12.2025 | 6 | 400000 | 1 × 100000 (Товар А) + 5 × 60000 (Товар Б) |
| 07.12.2025 | 4 | 280000 | 1 × 100000 + 3 × 60000 |

**Контрольные срезы периода** (`GET /api/dashboard`, копейки / маржа):

| Период | Выручка | Себестоимость | Расходы | Прибыль | Маржа | Остаток на `to` |
|---|---:|---:|---:|---:|---:|---|
| 01.12–07.12 | 690000 | 400000 | 129000 | 161000 | 23.33 | 4 шт / 280000 |
| 05.12–06.12 | 450000 | 280000 | 85000 | 85000 | 18.89 | 6 шт / 400000 |
| 05.12–05.12 | 300000 | 180000 | 55000 | 65000 | 21.67 | 7 шт / 500000 |
| 01.12–02.12 | 0 | 0 | 0 | 0 | `null` | 1 шт / 80000 |

## Эталонный SQL-запрос

Файл `lib/report.sql` — эталонный SQL-запрос отчётности. Он формирует сводку за период `[date_from; date_to]` в двух разрезах: `dimension = 'product'` (по товарам) и `dimension = 'marketplace'` (по площадкам), без задвоения выручки, себестоимости и расходов при нескольких FIFO-списаниях и одной строке расходов на продажу. В рантайме приложение этот файл не исполняет: отчёты считаются в `lib/accounting.ts`. Запрос из `lib/report.sql` выполняется в интеграционных тестах с датами, привязанными как `?`-параметры (`WITH params(date_from, date_to) AS (VALUES (?, ?))`), и результаты сверяются с ответами API.

Ниже приведён текст `lib/report.sql` с подставленным периодом 01.12–07.12.2025 — его можно скопировать в `sqlite3 data/app.db`:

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
        WHEN revenue_kop <= 0 THEN NULL
        WHEN revenue_kop <= 900719925474 AND profit_kop BETWEEN -900719925474 AND 900719925474 THEN (
            CASE
                WHEN 2 * profit_kop * 10000 + revenue_kop >= 0
                    THEN (2 * profit_kop * 10000 + revenue_kop) / (2 * revenue_kop)
                ELSE - ((-(2 * profit_kop * 10000 + revenue_kop) + 2 * revenue_kop - 1) / (2 * revenue_kop))
            END
        ) / 100.0
        ELSE ROUND(profit_kop * 100.0 / revenue_kop, 2)
    END AS margin_pct
FROM grouped
ORDER BY
    CASE dimension WHEN 'product' THEN 0 ELSE 1 END,
    CASE WHEN dimension = 'product' THEN product_id END,
    name;
```

Маржинальность в запросе считается по той же формуле, что и в API. Для поддерживаемого диапазона (`revenue_kop <= 900 719 925 474` и `|profit_kop| <= 900 719 925 474`) используется точная целочисленная ветка, которая округляет половину вверх, к +∞ (round half toward +∞): масштабированное значение `1.5` округляется до `2`, а `−1.5` — до `−1`. Запасная ветка нужна для гипотетических legacy-строк вне этого диапазона: в API это JS `Number((profit * 100.0 / revenue).toFixed(2))`, в SQLite — `ROUND(profit_kop * 100.0 / revenue_kop, 2)`. Точечные тесты на legacy-значениях подтверждают, что обе запасные реализации дают одинаковый результат.

Ожидаемый результат — 4 строки:

| dimension | product_id | name | revenue_kop | cost_kop | expense_kop | profit_kop | margin_pct |
|---|---:|---|---:|---:|---:|---:|---:|
| product | 1 | Товар А | 450000 | 280000 | 85000 | 85000 | 18.89 |
| product | 2 | Товар Б | 240000 | 120000 | 44000 | 76000 | 31.67 |
| marketplace | NULL | ozon | 540000 | 300000 | 99000 | 141000 | 26.11 |
| marketplace | NULL | wb | 150000 | 100000 | 30000 | 20000 | 13.33 |

## Автотесты

```bash
npm run test:run     # 248 тестов в 17 файлах (в локальном прогоне на Node 24 вывод чистый)
npm run typecheck    # проверка типов
npm run build        # production-сборка
```

Тесты работают только с `:memory:`-БД, которую создаёт `createTestDb()` (`tests/helpers.ts`): применяет `lib/schema.sql`, загружает seed и пересчитывает FIFO. Файл `data/app.db` тестам не нужен и ими не создаётся.

| Файл | Что покрывает |
|---|---|
| `tests/accounting/fifo.test.ts` | FIFO через несколько партий; пересчёт при backdated-поступлении; отклонение продажи при недостатке остатка без частичных записей; snapshot seed-данных; DTO создания продажи |
| `tests/accounting/reports.test.ts` | Метрики и фильтр периода; агрегация по товарам и площадкам; паритет с эталонным `report.sql`; DTO поступлений и продаж; граничные случаи маржинальности (tie, крупные значения, legacy-строки) |
| `tests/accounting/limits.test.ts` | Несуществующий товар без частичной записи; числовые лимиты и агрегатный предохранитель; переполнение generated-колонки |
| `tests/validation/validation.test.ts` | Zod-схемы дат, периода, продажи, поступления и классы ошибок с сообщениями |
| `tests/db/db.test.ts` | Инициализация схемы и seed, идемпотентность, детерминированные `id`, `resetDb` |
| `tests/api/read.test.ts` | `force-dynamic`, `no-store` и эталонные ответы `GET /api/dashboard`, `products`, `marketplaces`, `receipts`, `sales`, `stock`, `snapshot`, `sales/:id/details`; фильтры и даты по умолчанию |
| `tests/api/validation.test.ts` | 400 на неверные/несуществующие даты, `from > to`, неполную пару, лишние и повторяющиеся query-ключи для всех read-эндпоинтов |
| `tests/api/http.test.ts` | Хелперы `lib/http`: JSON-ответы, `parseJsonBody`, маппинг ошибок в 400/404/422/500 |
| `tests/api/write.test.ts` | `POST /api/sales` и `POST /api/receipts`: пересчёт FIFO и KPI, 404/422, валидация тел, лишние query-ключи, отсутствие частичных записей |
| `tests/api/reset.test.ts` | `POST /api/reset`: восстановление seed, игнорирование тела, 500 с откатом при сбое seed |
| `tests/components/overview.test.tsx` | Форматирование рублей/процентов/дат; KPI-карточки с эталонными значениями и «—» при `margin_pct = null`; обзорная страница и графики |
| `tests/components/shell.test.tsx` | Брендовая основа (логотип, Sidebar, Footer, тема и контраст); AppHeader и русская локаль; shell, маршруты и сохранение состояния провайдера |
| `tests/components/products.test.tsx` | ProductsTable: drawer продаж товара, блокировка при сбросе и stale-состоянии |
| `tests/components/sales.test.tsx` | SalesTable и SaleDetailsDrawer: ленивая загрузка FIFO/расходов, кэш ошибок и stale-запросы |
| `tests/components/stock.test.tsx` | StockTable и запросы остатков DatePicker/снимка: устаревшие ответы, ошибки, единый refresh |
| `tests/components/dashboard.test.tsx` | DashboardClient: сброс данных, единый индикатор загрузки, fencing сброса и stale-представление после продажи |
| `tests/components/forms.test.tsx` | SaleFormModal и ReceiptFormModal: валидация полей, повторное открытие, двойная отправка, русский десятичный разделитель, черновики при обновлении props |

Ключевые сценарии: (1) FIFO через несколько партий, (2) пересчёт при backdated-поступлении, (3) отказ при недостатке остатка без частичной записи, (4) метрики и фильтр периода, (5) агрегация по товару/площадке и паритет с эталонным SQL, (6) API-сценарий добавления продажи, пересчёта, ошибки 422 и сброса.

## Деплой на Render Free

README описывает подготовку к деплою; публичный сервис по этой инструкции не разворачивался.

1. Убедитесь, что `data/app.db` отсутствует в репозитории (он в `.gitignore`) и `package-lock.json` закоммичен — `npm ci` требует lock-файл.
2. В Render создайте **Web Service**, план **Free**, подключите репозиторий, runtime — **Node.js**.
3. **Build Command:** `npm ci && npm run build`.
4. **Start Command:** `npm start` (скрипт запускает `next start -H 0.0.0.0 -p $PORT`, `PORT` передаёт Render).
5. **Environment Variables:** `NODE_VERSION=24`, `HOST=0.0.0.0`, при желании `DB_PATH=data/app.db`. `PORT` Render задаёт автоматически, вручную его указывать не нужно.
6. **Health check:** `GET /` или `GET /api/dashboard` (после прогрева).
7. Нажмите Deploy. После сборки откройте публичную HTTPS-ссылку Render: первый запрос после сна может занять около минуты. Проверьте KPI за 01.12–07.12.2025 (6 900,00 ₽ выручки, 23,33% маржинальности, остаток 2 800,00 ₽), разделы `/`, `/products`, `/marketplaces`, `/operations`, `/stock`, добавление поступления и продажи, сообщение при нехватке остатка и сброс данных.

### Ограничения Render Free

- **Сон через 15 минут бездействия.** Первый запрос «будит» сервис и может ждать около минуты; в это время интерфейс показывает загрузку, после прогрева достаточно повторить запрос или обновить страницу.
- **Эфемерный диск.** `data/app.db` живёт только в пределах инстанса: при засыпании (idle spin-down), перезапуске, передеплое или переносе инстанса все добавленные операции теряются, а при первом запросе схема и seed создаются заново. Для сохранения данных нужен платный persistent disk или внешняя СУБД.
- **Один инстанс.** SQLite-файл не рассчитан на горизонтальное масштабирование и общую файловую систему между инстансами; сервис должен работать в одном экземпляре.
- **Сборка без БД.** На этапе `next build` файла БД может не быть: сборка не обращается к SQLite благодаря ленивой инициализации `getDb()` и `force-dynamic` на странице и всех Route Handlers.
- **Бесплатный тариф не для production.** Лимиты и условия Render могут меняться; прототип демонстрирует функциональность на демо-данных и не предназначен для реальных финансовых данных и постоянной работы.

## Структура проекта

```text
.
├── app/
│   ├── layout.tsx                  # AntdRegistry, ConfigProvider (ruRU, EXPIM_THEME), dayjs.locale('ru'), metadata
│   ├── icon.svg                    # favicon (оранжевая марка с галочкой, прозрачный фон)
│   ├── globals.css                 # бренд-переменные, shell, адаптивность, таблицы, формы, drawer
│   ├── (dashboard)/
│   │   ├── layout.tsx              # force-dynamic: getDb → getDashboardSnapshot → DashboardProvider → AppShell
│   │   ├── page.tsx                # / — обзорный индекс
│   │   ├── products/page.tsx       # /products — товары
│   │   ├── marketplaces/page.tsx   # /marketplaces — площадки
│   │   ├── operations/page.tsx     # /operations — продажи и поступления
│   │   └── stock/page.tsx          # /stock — остатки на дату
│   └── api/
│       ├── dashboard/route.ts      # GET /api/dashboard
│       ├── products/route.ts       # GET /api/products
│       ├── marketplaces/route.ts   # GET /api/marketplaces
│       ├── receipts/route.ts       # GET, POST /api/receipts
│       ├── sales/route.ts          # GET, POST /api/sales
│       ├── sales/[id]/details/route.ts  # GET /api/sales/:id/details
│       ├── stock/route.ts          # GET /api/stock
│       ├── snapshot/route.ts       # GET /api/snapshot (единый снимок в одной read-транзакции)
│       └── reset/route.ts          # POST /api/reset
├── components/
│   ├── DashboardProvider.tsx       # состояние страницы, действия, SaleDetailsStore и UI-состояние таблиц
│   ├── AppShell.tsx                # постоянный shell: Sidebar/Drawer, AppHeader, main, AppFooter, модалки
│   ├── AppHeader.tsx               # липкая шапка: период, действия, сброс, мобильное меню
│   ├── Sidebar.tsx, AppFooter.tsx, icons.tsx, brand/ExpimLogo.tsx
│   ├── KpiCards.tsx, OverviewTab.tsx
│   ├── ProductsTable.tsx, MarketplacesTable.tsx, SalesTable.tsx, ReceiptsTable.tsx, StockTable.tsx
│   ├── ReceiptFormModal.tsx, SaleFormModal.tsx, SaleDetailsDrawer.tsx
│   └── pages/                      # OverviewPage, ProductsPage, MarketplacesPage, OperationsPage, StockPage
├── lib/
│   ├── db.ts                       # getDb (ленивый singleton), initDb, seedDb, resetDb
│   ├── schema.sql                  # DDL: 7 таблиц и индексы
│   ├── accounting.ts               # FIFO, пересчёт, метрики, отчёты, остатки, детализация, добавление операций
│   ├── validation.ts               # Zod-схемы, ошибки валидации и бизнес-правил, числовые лимиты
│   ├── form-validation.ts          # точная проверка строкового ввода количеств и сумм
│   ├── report.sql                  # эталонный SQL-запрос отчётности
│   ├── http.ts                     # единый JSON-ответ, ошибки, разбор query/body
│   ├── client-api.ts               # клиентские запросы к /api для форм и обновления данных
│   ├── sale-details-store.ts       # дедупликация in-flight запросов детализации продажи
│   ├── dashboard-ui-store.tsx      # сохранение сортировок и раскрытых строк между разделами
│   ├── use-table-sort.ts           # контролируемая сортировка таблиц
│   ├── theme.ts                    # EXPIM_THEME и брендовая палитра
│   ├── format.ts                   # форматирование рублей, процентов, дат
│   └── types.ts                    # DTO и типы
├── public/                         # expim-logo.jpg (аватар канала), expim-mark.svg (векторная марка)
├── data/seed.json                  # демо-данные (data/app.db создаётся в runtime и не коммитится)
├── tests/                          # домены: accounting/, api/, components/, db/, validation/ + helpers
├── next.config.ts                  # serverExternalPackages: ['better-sqlite3']
├── vitest.config.ts, tsconfig.json
├── package.json, package-lock.json, .node-version, .gitignore
└── README.md
```

Поток данных: UI → Route Handler → Zod → `lib/accounting.ts` → `lib/db.ts` → SQLite. После успешного `POST /api/receipts` или `POST /api/sales` сервер уже пересчитал FIFO и метрики в той же транзакции; клиент перезапрашивает согласованный снимок `GET /api/snapshot` за текущий период без полной перезагрузки страницы.

## Ограничения прототипа

- **Нет возвратов и отмен** — модель упрощена; возвраты не показываются и не учитываются.
- **Одна строка на поступление и продажу** — несколько товаров в одном документе вводятся отдельными операциями.
- **Только добавление операций** — редактирования и удаления нет; ошибочные данные исправляются сбросом к seed.
- **Маркетплейс — поле продажи** — без листингов, внешних ID и интеграций с Ozon/WB; данные вводятся вручную или берутся из seed.
- **Расходы только в разрезе продажи** — три категории (комиссия, логистика, реклама); общехозяйственные расходы, налоги и реклама периода не учитываются.
- **Полный пересчёт FIFO после каждой операции** — для демо-объёма быстро и детерминированно.
- **SQLite, один инстанс, эфемерный диск на Render Free** — без горизонтального масштабирования и постоянного хранения.
- **Нет аутентификации и ролей** — любой посетитель может добавлять операции и вызывать `POST /api/reset`.
- **Нет пагинации и экспорта** — объём данных прототипа мал.
- **Маржинальность при нулевой выручке** — API возвращает `null`, интерфейс показывает «—».
- **Числовые лимиты** — см. раздел «Числовые лимиты и агрегатный предохранитель»; они защищают от переполнения точной арифметики.

### Направления развития

1. **Возвраты и обратный FIFO**: таблицы возвратов, восстановление партий в обратном порядке списания, пересчёт от минимальной затронутой даты, отражение в выручке, себестоимости, остатках и UI.
2. **Интеграции с Ozon и Wildberries**: листинги и маппинг внешних ID, сырые ответы API, синхронизация с идемпотентностью и повторами, финансовые операции площадок и сверка.
3. **Многострочные документы и партии**: несколько строк в поступлении и продаже, распределение расходов по строкам или продаже.
4. **Расширение финансового контура**: расходы периода и дополнительные категории, распределение общехозяйственных расходов, закрытие периода, сверка с отчётами площадок.
5. **Масштабирование**: переход на PostgreSQL, инкрементальный пересчёт FIFO, витрины, пагинация и экспорт отчётов (CSV/XLSX).
6. **Эксплуатация и безопасность**: аутентификация и роли, аудит изменений, резервное копирование, CI (типы, тесты, smoke), мониторинг ошибок, защита `POST /api/reset`, миграции схемы.
7. **Аналитика и ИИ-ассистент**: прогноз маржинальности и остатков, алерты по аномалиям, ответы на вопросы руководителя поверх отчётных витрин и API.
