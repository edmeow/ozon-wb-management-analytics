# Задание 1. Архитектура и структура данных

## 1. Цели и границы

**Цели**

- Единый учёт товаров, поступлений, продаж, возвратов, расходов и финансовых операций.
- Себестоимость продаж по FIFO, включая возвраты и операции, пришедшие задним числом.
- Прослеживаемая цепочка от ответа API площадки до отчётного показателя.
- Возможность подключать новые площадки и модули без переделки ядра.

**Границы**

| В документе | Вне документа |
|---|---|
| Архитектура, доменная модель, схема БД (PostgreSQL) | Код приложения и прототип (документ 2) |
| FIFO, возвраты, пересчёт задним числом | Эксплуатация и развитие (документ 3) |
| Интеграция с Ozon и Wildberries, расширяемость | Реальные подключения к кабинетам площадок |

**Допущения**

- Один товар закупается несколькими партиями по разным ценам и продаётся на Ozon и Wildberries под разными внешними идентификаторами.
- Суммы хранятся в целых копейках (`_kop`), в интерфейсе показываются в рублях; маржинальность округляется до двух знаков.
- Даты в примерах — декабрь 2025 года.

**Термины**

| Термин | Что значит |
|---|---|
| Партия (`stock_lot`) | Товар из одной поставки по одной закупочной цене. Себестоимость партии не меняется. |
| FIFO | Сначала в себестоимость списывается самая ранняя партия с остатком. |
| Сырой ответ (`raw_payload`) | Ответ API площадки в исходном виде. Хранится без изменений в `integration.raw_payloads`: по нему можно пересчитать данные и разобрать расхождение. |
| Карантин | Записи, которые не прошли проверку и ждут разбора. В отчёты они не попадают. |
| Защита от дублей (идемпотентность) | Повторная загрузка той же операции не создаёт вторую запись: её узнают по уникальному ключу. |
| Витрина (`reporting`) | Готовая таблица с показателями для отчётов; пересобирается из учётных таблиц. |

## 2. Архитектура системы

**Стиль:** модульный монолит с отдельным слоем интеграций. Все модули работают с одной транзакционной БД; в таблицы друг друга они обращаются только через функции своего модуля. В прототипе используется SQLite с тем же логическим ядром.

```mermaid
flowchart LR
    subgraph EXT["Внешние системы"]
        OZON["Ozon Seller API"]
        WB["Wildberries API"]
    end

    subgraph INT["Слой интеграций: schema integration"]
        QUEUE["Очередь и планировщик: sync_runs (кабинет, тип данных, период)"]
        CONN["Коннекторы-адаптеры Ozon и WB"]
        RAW["Сырые ответы API: raw_payloads (хэш, карантин)"]
        NORM["Разбор ответов и защита от дублей"]
    end

    subgraph CORE["Доменное ядро"]
        CAT["catalog: products, marketplace_listings"]
        INV["inventory: receipts, stock_lots, stock_movements"]
        SALES["sales: sales, sale_lines, returns, return_lines"]
        FIN["finance: expenses, fifo_allocations, financial_operations"]
    end

    subgraph REP["Слой отчётности: schema reporting"]
        MART["Витрины и представления: KPI, товары, площадки, остатки"]
    end

    APP["API и UI руководителя, будущие модули"]

    OZON --> CONN
    WB --> CONN
    QUEUE --> CONN
    CONN --> RAW
    RAW --> NORM
    NORM --> CAT
    NORM --> INV
    NORM --> SALES
    NORM --> FIN
    CAT --> MART
    INV --> MART
    SALES --> MART
    FIN --> MART
    MART --> APP
```

| Модуль | Что делает | Основные таблицы |
|---|---|---|
| `integration` | Сохраняет ответы API как есть, ведёт очередь загрузки и карантин | `raw_payloads`, `sync_runs` |
| `catalog` | Ведёт справочник товаров и привязку товара к площадкам | `products`, `marketplace_listings` |
| `inventory` | Учитывает поступления, партии, движения и остатки | `receipts`, `receipt_lines`, `stock_lots`, `stock_movements` |
| `sales` | Учитывает продажи и возвраты | `sales`, `sale_lines`, `returns`, `return_lines` |
| `finance` | Считает FIFO-списания, расходы и финансовые операции | `fifo_allocations`, `expenses`, `financial_operations` |
| `reporting` | Строит витрины и представления для отчётов | представления поверх учётных таблиц |

Коннектор площадки сохраняет ответы API в `raw_payloads` и отмечает запуск в `sync_runs`. В учётные таблицы данные попадают только после разбора ответа. Отчётный слой не хранит первичные данные — его можно пересобрать из учётных таблиц.

## 3. Доменная модель и сущности

### 3.1. Карта сущностей

```mermaid
erDiagram
    PRODUCT ||--o{ MARKETPLACE_LISTING : "привязка к площадке"
    PRODUCT ||--o{ RECEIPT_LINE : "поступает"
    PRODUCT ||--o{ STOCK_LOT : "хранится в партиях"
    PRODUCT ||--o{ STOCK_MOVEMENT : "учитывается в движениях"
    PRODUCT ||--o{ SALE_LINE : "продаётся"
    PRODUCT ||--o{ RETURN_LINE : "возвращается"
    PRODUCT |o--o{ EXPENSE : "расходы товара"

    RECEIPT ||--|{ RECEIPT_LINE : "содержит"
    RECEIPT_LINE ||--|| STOCK_LOT : "создаёт партию"
    STOCK_LOT ||--o{ STOCK_MOVEMENT : "движения партии"

    MARKETPLACE_LISTING |o--o{ SALE_LINE : "внешний ID продажи"
    SALE ||--|{ SALE_LINE : "содержит"
    SALE |o--o{ RETURN : "возврат по продаже"
    RETURN ||--|{ RETURN_LINE : "содержит"
    SALE_LINE |o--o{ RETURN_LINE : "возвращается"

    SALE_LINE ||--o{ FIFO_ALLOCATION : "списывает партии"
    RETURN_LINE |o--o{ FIFO_ALLOCATION : "восстанавливает партии"
    STOCK_LOT ||--o{ FIFO_ALLOCATION : "источник себестоимости"

    SALE |o--o{ EXPENSE : "расходы продажи"
    SALE |o--o{ FINANCIAL_OPERATION : "начисления по продаже"
    RETURN |o--o{ FINANCIAL_OPERATION : "начисления по возврату"
    EXPENSE |o--o{ FINANCIAL_OPERATION : "связанная операция"

    SYNC_RUN |o--o{ RAW_PAYLOAD : "получено в запуске"
    RAW_PAYLOAD |o--o{ RECEIPT : "источник данных"
    RAW_PAYLOAD |o--o{ SALE : "источник данных"
    RAW_PAYLOAD |o--o{ RETURN : "источник данных"
    RAW_PAYLOAD |o--o{ EXPENSE : "источник данных"
    RAW_PAYLOAD |o--o{ FINANCIAL_OPERATION : "источник данных"
```

### 3.2. Основные сущности

В документе сущности названы в единственном числе (`product`), таблицы PostgreSQL — во множественном (`products`).

| Сущность | Назначение | Ключевая связь |
|---|---|---|
| `product` | Внутренний товар с единым ID и артикулом | продаётся на всех площадках |
| `marketplace_listing` | Товар на площадке: внешние ID Ozon/WB | уникален по площадке, кабинету и внешнему ID |
| `receipt` | Документ поступления | содержит строки `receipt_line` |
| `receipt_line` | Строка поступления: товар, количество, цена закупки | создаёт ровно одну партию `stock_lot` |
| `stock_lot` | Партия товара с датой и себестоимостью единицы | источник FIFO и движений |
| `stock_movement` | Движение по партии: приход, списание, возврат, корректировка | ссылается на операцию-источник |
| `sale` | Продажа на площадке | содержит строки `sale_line` |
| `sale_line` | Строка продажи: товар, количество, цена | списывается по FIFO |
| `return` | Возврат покупателя | может быть связан с продажей |
| `return_line` | Строка возврата | ссылается на строку продажи |
| `expense` | Управленческий расход: комиссия, логистика, реклама, прочее | привязан к продаже, товару, площадке или периоду |
| `fifo_allocation` | Какая партия и в каком количестве ушла в себестоимость продажи или вернулась при возврате | продажа или возврат ↔ партия |
| `financial_operation` | Начисление или удержание площадки для сверки; в прибыль повторно не входит | продажа, возврат или расход |
| `raw_payload` | Ответ API площадки в исходном виде: не меняется, хранит хэш и статус разбора | относится к запуску `sync_run` |
| `sync_run` | Один запуск синхронизации: кабинет, тип данных, период | содержит полученные `raw_payload` |

### 3.3. Ключевые правила

- Внутренний товар один; внешние идентификаторы хранятся только в `marketplace_listings`.
- Строка поступления создаёт ровно одну партию. Себестоимость партии не меняется, новая закупочная цена оформляется новой партией.
- Сумма FIFO-списаний по строке продажи с учётом возвратов равна проданному количеству; по партии списаний не больше её остатка.
- Остаток партии равен сумме движений `stock_movements`; отрицательный остаток запрещён.
- Управленческая прибыль считается по `expenses`. `financial_operations` нужны для сверки с площадками и повторно в прибыли не суммируются.
- Суммы — в целых копейках, количество — в целых единицах товара.

## 4. Структура базы данных

### 4.1. Схемы

15 таблиц в 6 схемах. В PostgreSQL схема — это именованная группа таблиц; у каждого модуля она своя. Полный DDL (SQL-команды создания всех таблиц) — в приложении А.

| Схема | Таблицы | Назначение |
|---|---|---|
| `integration` | `sync_runs`, `raw_payloads` | Сырые ответы API и запуски синхронизации |
| `catalog` | `products`, `marketplace_listings` | Товары и привязка к площадкам |
| `inventory` | `receipts`, `receipt_lines`, `stock_lots`, `stock_movements` | Поступления, партии, движения и остатки |
| `sales` | `sales`, `sale_lines`, `returns`, `return_lines` | Продажи и возвраты |
| `finance` | `expenses`, `fifo_allocations`, `financial_operations` | Расходы, FIFO-списания, финансовые операции |
| `reporting` | представления и витрины | Отчётные показатели поверх учётных таблиц |

### 4.2. Соответствие сущностей и таблиц

| Сущность | Таблица | Ключи и защита от дублей |
|---|---|---|
| `product` | `catalog.products` | первичный ключ `id`; уникальный `internal_sku` |
| `marketplace_listing` | `catalog.marketplace_listings` | первичный ключ `id`; уникальность `(marketplace, account_id, external_id)` |
| `receipt` | `inventory.receipts` | первичный ключ `id`; уникальность `(source, external_id)`; индекс по дате |
| `receipt_line` | `inventory.receipt_lines` | первичный ключ `id`; уникальность `(receipt_id, line_no)` |
| `stock_lot` | `inventory.stock_lots` | первичный ключ `id`; уникальность `receipt_line_id`; индекс FIFO `(product_id, lot_date, id)` |
| `stock_movement` | `inventory.stock_movements` | первичный ключ `id`; уникальный `idempotency_key`; индексы по товару/партии и дате |
| `sale` | `sales.sales` | первичный ключ `id`; уникальность `(marketplace, account_id, external_id)`; индексы по датам |
| `sale_line` | `sales.sale_lines` | первичный ключ `id`; уникальность `(sale_id, line_no)`; индексы по товару и листингу |
| `return` | `sales.returns` | первичный ключ `id`; уникальность `(marketplace, account_id, external_id)`; индексы по продаже и дате |
| `return_line` | `sales.return_lines` | первичный ключ `id`; уникальность `(return_id, line_no)`; индексы по строке продажи и товару |
| `expense` | `finance.expenses` | первичный ключ `id`; уникальность `(source, external_id)`; индексы по дате, продаже, площадке, товару |
| `fifo_allocation` | `finance.fifo_allocations` | первичный ключ `id`; индексы по строке продажи, строке возврата, партии |
| `financial_operation` | `finance.financial_operations` | первичный ключ `id`; уникальность `(marketplace, account_id, source, external_id, operation_type)` |
| `raw_payload` | `integration.raw_payloads` | первичный ключ `id`; уникальность `(marketplace, account_id, entity_type, external_id, payload_hash)` |
| `sync_run` | `integration.sync_runs` | первичный ключ `id`; индексы очереди и периодов |

Для внешних записей уникальность действует только при заполненном внешнем ID (`external_id IS NOT NULL`), чтобы ручные операции без внешнего ID не конфликтовали друг с другом.

### 4.3. Соглашения

- PostgreSQL 14+: первичные ключи — `bigint GENERATED ALWAYS AS IDENTITY`, внешние ключи — `bigint`; даты операций — `date`, время изменения — `timestamptz`.
- Защита от дублей: для внешних записей — уникальный индекс по внешнему ID (только при `external_id IS NOT NULL`); для ручных операций — уникальный `idempotency_key`.
- Списки значений (площадки, статусы, типы операций) хранятся как `text` с проверкой `CHECK`, а не как тип `ENUM`: новое значение добавляется без изменения типа. `jsonb` используется только для сырых ответов и атрибутов листинга.
- Рассчитанные данные (FIFO-списания, движения, остатки, витрины) пересчитываются в транзакции. Сырые ответы и первичные документы не переписываются молча.
- Удаление документа удаляет его строки. Если на товар или документ ссылаются партии, возвраты или списания, удалить его нельзя, пока зависимости не удалены или не пересчитаны.

### 4.4. Отчётный слой

Схема `reporting` не хранит первичные данные: здесь только представления и готовые витрины (KPI по товарам и площадкам, остатки на дату, детализация FIFO). Витрины пересобираются из учётных таблиц после изменений и не являются источником истины.

## 5. Связь поступлений, товаров, продаж и финансов

### 5.1. Цепочка данных

**Часть 1. Разбор операции и пересчёт с нужной даты**

```mermaid
flowchart LR
    A["Ответ API сохранён в raw_payloads без изменений"] --> B["Разобранная операция: поступление, продажа, возврат или расход"]
    B --> C{"Дата операции в прошлом?"}
    C -- "нет" --> D["Применить операцию с текущей даты"]
    C -- "да, задним числом" --> E["Определить минимальную затронутую дату"]
    D --> E
    E --> F["Транзакция: блокировка товаров и удаление рассчитанных записей с этой даты"]
```

**Часть 2. Пересчёт FIFO и фиксация результата**

```mermaid
flowchart LR
    G["Пересчёт FIFO: сначала поступления, затем возвраты, затем продажи; при равной дате — по возрастанию id"] --> H{"Остатка хватает на каждую продажу?"}
    H -- "нет" --> I["Откат транзакции, операция отклоняется"]
    H -- "да" --> J["Обновить движения, остатки и витрины reporting"]
    J --> K["Зафиксировать версию и период расчёта"]
```

| Шаг | Что происходит |
|---|---|
| 1. Товар и площадка | Создаётся `product` с внутренним ID; для Ozon и WB заводятся `marketplace_listing` с внешними ID. |
| 2. Поступление | `receipt` содержит строки `receipt_line`; каждая строка создаёт партию `stock_lot` с датой, количеством и себестоимостью, а также приходное движение `+quantity`. |
| 3. Продажа | `sale` содержит площадку, дату и строки `sale_line`; выручка строки = `quantity * unit_price_kop`. |
| 4. FIFO | Для каждой строки продажи берутся самые ранние партии с остатком (по дате партии, затем по `id`); результат пишется в `fifo_allocations`, по партиям создаются движения `-quantity`. |
| 5. Возврат | `return` и `return_line` ссылаются на продажу и строку продажи; в `fifo_allocations` появляются обратные записи `return_reversal` по тем же партиям и себестоимости, в `stock_movements` — приход `+quantity`. |
| 6. Расходы | `expense` привязывается к продаже, строке, товару, площадке или периоду; для прибыли расходы берутся отсюда. |
| 7. Финансы | `financial_operation` фиксирует начисления и удержания из отчётов площадок для сверки и анализа выплат; в прибыли повторно не учитывается. |

### 5.2. Правила FIFO

- Операции упорядочиваются по дате. При равной дате поступление идёт раньше возврата и продажи; внутри одного типа — по возрастанию `id`.
- Списание идёт из самых ранних партий с остатком, пока не покрыто количество строки продажи.
- Если на дату продажи остатка не хватает, продажа отклоняется целиком — частичной записи нет.
- Себестоимость строки продажи = сумма `fifo_allocations.cost_kop` по записям `allocation_type = 'sale'` минус обратные записи возвратов.
- Остаток партии = сумма движений `stock_movements`; остаток товара — сумма остатков партий, стоимость остатка — `остаток * unit_cost_kop` на нужную дату.

### 5.3. Пример на данных ТЗ

Поступления: Товар А — 01.12 1 шт × 800 ₽ (партия A1), 03.12 3 шт × 1000 ₽ (партия A2); Товар Б — 04.12 5 шт × 600 ₽ (партия B1). Продажи: 05.12 Ozon Товар А 2 шт × 1500 ₽; 06.12 WB Товар А 1 шт × 1500 ₽; 07.12 Ozon Товар Б 2 шт × 1200 ₽.

| Дата | Операция | Товар | Количество | FIFO-списание | Себестоимость | Остаток после операции |
|---|---|---|---:|---|---:|---:|
| 01.12 | Поступление | Товар А | 1 | партия A1: 1 × 800 ₽ | — | A1: 1 шт × 800 ₽ |
| 03.12 | Поступление | Товар А | 3 | партия A2: 3 × 1000 ₽ | — | A1: 1 × 800 ₽; A2: 3 × 1000 ₽ |
| 04.12 | Поступление | Товар Б | 5 | партия B1: 5 × 600 ₽ | — | B1: 5 шт × 600 ₽ |
| 05.12 | Продажа Ozon | Товар А | 2 | A1: 1 × 800 ₽ + A2: 1 × 1000 ₽ | 1800 ₽ | A2: 2 шт × 1000 ₽ |
| 06.12 | Продажа WB | Товар А | 1 | A2: 1 × 1000 ₽ | 1000 ₽ | A2: 1 шт × 1000 ₽ |
| 07.12 | Продажа Ozon | Товар Б | 2 | B1: 2 × 600 ₽ | 1200 ₽ | B1: 3 шт × 600 ₽ |

Итоги по данным ТЗ: выручка 6900 ₽ (4500 + 2400), себестоимость 4000 ₽ (2800 + 1200), расходы 1290 ₽ (Ozon Товар А — 550, WB Товар А — 300, Ozon Товар Б — 440), прибыль 1610 ₽ (6900 − 4000 − 1290), маржинальность 23,33% (1610 / 6900), стоимость остатков 2800 ₽ (1000 + 1800).

### 5.4. Возвраты и операции задним числом

- Возврат по строке продажи восстанавливает те же партии и ту же себестоимость (`allocation_type = 'return_reversal'`, движения `+quantity`).
- Частичный возврат восстанавливает партии в порядке, обратном списанию.
- Возврат без привязки к строке продажи попадает в карантин и не меняет остатки и FIFO до сопоставления.
- Исправление не перезаписывает старый ответ: уточнение, отмена или корректировка сохраняются новой записью `raw_payload`.
- Если изменилась прошлая операция, пересчёт идёт от минимальной затронутой даты: в одной транзакции с блокировкой товаров по возрастанию ID удаляются рассчитанные записи (FIFO-списания, движения, остатки) и операции применяются заново. Не хватило остатка на продажу — откат всей транзакции.
- Для финансовых отчётов сохраняются `calculation_version`, `period_start`, `period_end`. В прототипе для упрощения допустим полный пересчёт истории — результат совпадает с пересчётом от затронутой даты.

## 6. Интеграция с API Ozon и Wildberries

### 6.1. Как идёт синхронизация

```mermaid
flowchart LR
    P["Планировщик: sync_runs"] --> C["Коннектор площадки"]
    C -->|"запрос с учётом лимита"| API["API Ozon / Wildberries"]
    API -->|"ответ"| RAW["raw_payloads: ответ как есть и его хэш"]
    RAW --> N["Разбор ответа и сохранение без дублей"]
    N --> D["Учётные таблицы: поступления, продажи, расходы, финансы"]
    C -.->|"429 / 5xx / таймаут"| R["Повтор с нарастающей паузой: attempt, next_retry_at"]
    R --> P
    RAW -.->|"расхождение"| Q["Карантин: quarantined и причина"]
```

- Отдельный коннектор на площадку; коннектор пишет только в `raw_payloads` и `sync_runs`.
- Одна задача — один кабинет, тип данных и период. Постраничная загрузка по курсору позволяет продолжить прерванный запуск с места остановки.
- Повторная загрузка не создаёт дублей: ответ API узнаётся по ключу (площадка, кабинет, тип данных, внешний ID, хэш ответа), а учётная запись — по внешнему ID или `idempotency_key`.
- При `429`, `5xx`, сетевых ошибках и таймаутах — повтор с нарастающей паузой и случайной добавкой; остальные `4xx` не повторяются и попадают в разбор.
- Вебхуки Ozon ускоряют получение изменений, но не заменяют опрос: опрос догоняет пропущенные события и регулярно сверяет последние дни и закрытые периоды.
- Сомнительные данные (неизвестный товар, отрицательный остаток, несходящаяся сумма, дубль с другим содержимым) попадают в карантин с причиной и алертом и не участвуют в отчётах до разбора.

### 6.2. Проверенные методы

| Параметр | Ozon | Wildberries |
|---|---|---|
| Протокол и вход | REST JSON, `POST https://api-seller.ozon.ru` | Несколько доменов: `content-api`, `marketplace-api`, `statistics-api`, `finance-api`, `seller-analytics-api` |
| Авторизация | Заголовки `Client-Id` и `Api-Key` | Заголовок `Authorization` |
| Лимиты | 50 запросов/сек | Часто 1 запрос/мин, в том числе для sales/orders |
| Товары и остатки | `/v3/product/list`, `/v4/product/info/stocks` | `content-api` (карточки), `marketplace-api` (остатки) |
| Продажи | Отправления FBO и FBS | `/api/v1/supplier/sales`, `/api/v1/supplier/orders` — предварительные данные |
| Возвраты | `/v1/returns/list` | Отдельный метод не зафиксирован; сверка по финансовым отчётам |
| Финансы | `/v2/finance/realization`; `/v1/finance/accrual/*` (старый `/v3/finance/transaction/list` работает до 06.07.2026) | `/api/finance/v1/sales-reports/detailed` (вместо устаревшего `/api/v5/supplier/reportDetailByPeriod`) |
| Дополнительно | Вебхуки дополняют опрос (polling) | `seller-analytics-api` для аналитики |

- **Ozon:** новые интеграции сразу используют `/v1/finance/accrual/*`; старый `/v3/finance/transaction/list` нужен только для периодов до 06.07.2026.
- **Wildberries:** оперативные продажи предварительные, поэтому для прибыли и сверки используются финансовые отчёты реализации; расхождения фиксируются, а не перезаписываются.
- **Сверка:** количество операций и контрольные суммы из `financial_operations` сравниваются с отчётами площадок; расхождения сохраняются для разбора.

## 7. Расширяемость

| Что добавляем | Как встраивается |
|---|---|
| Новая площадка или импорт (CSV, 1С) | Новый коннектор сохраняет ответы в `raw_payloads`; доменное ядро не меняется |
| Закупки | Заказы поставщикам ссылаются на `product` и при поступлении создают `receipt`, `receipt_line`, `stock_lot` |
| Склад (WMS) | `stock_movements` получает склад, зону и ячейку; добавляются перемещения и списания, FIFO не меняется |
| Финансы | Расширяются `financial_operations` и отчётность: платежи, налоги, закрытие периода |
| ИИ-ассистенты | Читают витрины и API через права доступа, без прямого доступа к первичным таблицам |

Модули обмениваются событиями (`sale.created`, `receipt.created`, `fifo.recalculated`, `stock.changed`). Это позволяет позже вынести отдельный модуль в сервис без изменения модели данных.

## 8. Обоснование технических решений

| Решение | Почему |
|---|---|
| PostgreSQL как целевая СУБД | Нужны строгие транзакции для FIFO, уникальные индексы, хранение JSON и схемы; SQLite в прототипе повторяет ту же логическую модель |
| Модульный монолит, а не микросервисы | На текущем масштабе важнее целостность учёта и простота эксплуатации; обмен событиями оставляет путь к выделению сервисов |
| Отдельная таблица `fifo_allocations` | Явная связь «строка продажи — партия — количество — себестоимость»: детализация для руководителя, прозрачные возвраты, полный пересчёт |
| Неизменяемые `raw_payloads` и пересчитываемые производные слои | Сохранённый ответ площадки — доказательство получения; остатки, FIFO и витрины всегда можно пересчитать и сверить |
| Целые копейки | Исключают ошибки округления; перевод в рубли — только при отображении |
| `text` с `CHECK` вместо `ENUM` | Добавление площадок и категорий не требует миграции типа |
| `jsonb` только для сырых ответов и атрибутов листинга | Ключевые поля вынесены в обычные колонки — так работают индексы, ограничения целостности и быстрые отчёты |
| Защита от дублей на уровне БД | Уникальные ключи и частичные индексы защищают от дублей при повторной обработке и параллельных загрузках |
| Разделение `expense` и `financial_operation` | Прибыль считается по явным расходам, финансовые операции — для сверки и выплат; двойного учёта нет |

## Приложение А. PostgreSQL DDL

```sql
-- Схемы доменов
CREATE SCHEMA IF NOT EXISTS integration;  -- сырые ответы API и запуски синхронизации
CREATE SCHEMA IF NOT EXISTS catalog;      -- товары и привязки к маркетплейсам
CREATE SCHEMA IF NOT EXISTS inventory;    -- поступления, партии, движения
CREATE SCHEMA IF NOT EXISTS sales;        -- продажи и возвраты
CREATE SCHEMA IF NOT EXISTS finance;      -- FIFO, расходы, финансовые операции
CREATE SCHEMA IF NOT EXISTS reporting;    -- отчётные представления и витрины

-- ============================================================
-- integration: идемпотентный приём данных API
-- ============================================================

CREATE TABLE integration.sync_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    marketplace text NOT NULL CHECK (marketplace IN ('ozon', 'wb')),
    account_id text NOT NULL,
    method text NOT NULL,                 -- логический поток: products, stocks, sales, returns, finance...
    endpoint text,                        -- конкретный метод API на момент запуска
    period_from date,
    period_to date,
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'partial', 'quarantined')),
    attempt int NOT NULL DEFAULT 0 CHECK (attempt >= 0),
    cursor text,                          -- курсор/токен следующей страницы
    records_received int NOT NULL DEFAULT 0 CHECK (records_received >= 0),
    records_applied int NOT NULL DEFAULT 0 CHECK (records_applied >= 0),
    error_message text,
    started_at timestamptz,
    finished_at timestamptz,
    next_retry_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sync_runs_period_check CHECK (
        period_from IS NULL OR period_to IS NULL OR period_from <= period_to
    )
);

CREATE INDEX sync_runs_queue_idx
    ON integration.sync_runs (marketplace, account_id, method, status, next_retry_at);
CREATE INDEX sync_runs_period_idx
    ON integration.sync_runs (marketplace, account_id, method, period_from, period_to);

CREATE TABLE integration.raw_payloads (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sync_run_id bigint REFERENCES integration.sync_runs(id) ON DELETE SET NULL,
    marketplace text NOT NULL CHECK (marketplace IN ('ozon', 'wb')),
    account_id text NOT NULL,
    entity_type text NOT NULL,            -- product, stock, sale, order, return, realization, transaction...
    external_id text NOT NULL,
    payload_hash text NOT NULL,           -- SHA-256 канонизированного JSON
    payload jsonb NOT NULL,
    occurred_at timestamptz,              -- бизнес-дата события из ответа, если есть
    fetched_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'processed', 'quarantined', 'rejected')),
    quarantine_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT raw_payloads_idempotency_key
        UNIQUE (marketplace, account_id, entity_type, external_id, payload_hash)
);

CREATE INDEX raw_payloads_entity_idx
    ON integration.raw_payloads (marketplace, account_id, entity_type, external_id);
CREATE INDEX raw_payloads_occurred_idx
    ON integration.raw_payloads (marketplace, account_id, occurred_at);
CREATE INDEX raw_payloads_pending_idx
    ON integration.raw_payloads (status)
    WHERE status IN ('new', 'quarantined');

-- ============================================================
-- catalog: товары и привязки к маркетплейсам
-- ============================================================

CREATE TABLE catalog.products (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    internal_sku text NOT NULL,
    name text NOT NULL,
    category text,
    unit text NOT NULL DEFAULT 'шт',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT products_internal_sku_key UNIQUE (internal_sku)
);

CREATE TABLE catalog.marketplace_listings (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id bigint NOT NULL REFERENCES catalog.products(id),
    marketplace text NOT NULL CHECK (marketplace IN ('ozon', 'wb', 'other')),
    account_id text NOT NULL,
    external_id text NOT NULL,            -- Ozon product_id / WB nmId
    external_sku text,                    -- SKU площадки, если отличается от external_id
    offer_id text,                        -- Ozon offer_id (артикул продавца)
    vendor_code text,                     -- WB vendorCode
    barcode text,                         -- штрихкод WB
    nm_id text,                           -- WB nmId отдельным полем для поиска
    attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT marketplace_listings_external_key
        UNIQUE (marketplace, account_id, external_id)
);

CREATE INDEX marketplace_listings_product_idx
    ON catalog.marketplace_listings (product_id);
CREATE INDEX marketplace_listings_offer_idx
    ON catalog.marketplace_listings (marketplace, account_id, offer_id)
    WHERE offer_id IS NOT NULL;
CREATE INDEX marketplace_listings_vendor_code_idx
    ON catalog.marketplace_listings (marketplace, account_id, vendor_code)
    WHERE vendor_code IS NOT NULL;
CREATE INDEX marketplace_listings_barcode_idx
    ON catalog.marketplace_listings (marketplace, account_id, barcode)
    WHERE barcode IS NOT NULL;
CREATE INDEX marketplace_listings_nm_id_idx
    ON catalog.marketplace_listings (marketplace, account_id, nm_id)
    WHERE nm_id IS NOT NULL;

-- ============================================================
-- inventory: поступления, партии, движения
-- ============================================================

CREATE TABLE inventory.receipts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    receipt_number text,
    supplier text,
    occurred_at date NOT NULL,
    source text NOT NULL DEFAULT 'manual'
        CHECK (source IN ('manual', 'ozon', 'wb', 'import')),
    external_id text,
    idempotency_key text,
    raw_payload_id bigint REFERENCES integration.raw_payloads(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX receipts_external_uniq
    ON inventory.receipts (source, external_id)
    WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX receipts_idempotency_uniq
    ON inventory.receipts (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX receipts_occurred_idx
    ON inventory.receipts (occurred_at);

CREATE TABLE inventory.receipt_lines (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    receipt_id bigint NOT NULL REFERENCES inventory.receipts(id) ON DELETE CASCADE,
    line_no int NOT NULL CHECK (line_no > 0),
    product_id bigint NOT NULL REFERENCES catalog.products(id),
    quantity int NOT NULL CHECK (quantity > 0),
    unit_cost_kop bigint NOT NULL CHECK (unit_cost_kop >= 0),
    total_cost_kop bigint GENERATED ALWAYS AS (quantity * unit_cost_kop) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT receipt_lines_receipt_line_key UNIQUE (receipt_id, line_no)
);

CREATE INDEX receipt_lines_product_idx
    ON inventory.receipt_lines (product_id);

-- Каждая строка поступления создаёт ровно одну партию.
CREATE TABLE inventory.stock_lots (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id bigint NOT NULL REFERENCES catalog.products(id),
    receipt_line_id bigint NOT NULL REFERENCES inventory.receipt_lines(id),
    lot_date date NOT NULL,               -- дата поступления, определяющая порядок FIFO
    quantity_received int NOT NULL CHECK (quantity_received > 0), -- первоначальное количество для справки; остаток = SUM(quantity_delta) движений
    unit_cost_kop bigint NOT NULL CHECK (unit_cost_kop >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT stock_lots_receipt_line_key UNIQUE (receipt_line_id)
);

CREATE INDEX stock_lots_fifo_idx
    ON inventory.stock_lots (product_id, lot_date, id);

-- Журнал движений по партиям: приход, списание по продаже, возврат, корректировки.
CREATE TABLE inventory.stock_movements (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id bigint NOT NULL REFERENCES catalog.products(id),
    stock_lot_id bigint NOT NULL REFERENCES inventory.stock_lots(id),
    movement_type text NOT NULL
        CHECK (movement_type IN ('receipt', 'sale', 'return', 'writeoff', 'adjustment', 'transfer')),
    quantity_delta int NOT NULL CHECK (quantity_delta <> 0),
    occurred_at date NOT NULL,
    reference_type text,                  -- receipt_line, sale_line, return_line, adjustment
    reference_id bigint,
    idempotency_key text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX stock_movements_idempotency_uniq
    ON inventory.stock_movements (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX stock_movements_product_date_idx
    ON inventory.stock_movements (product_id, occurred_at);
CREATE INDEX stock_movements_lot_date_idx
    ON inventory.stock_movements (stock_lot_id, occurred_at);
CREATE INDEX stock_movements_reference_idx
    ON inventory.stock_movements (reference_type, reference_id);

-- ============================================================
-- sales: продажи и возвраты
-- ============================================================

CREATE TABLE sales.sales (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    marketplace text NOT NULL CHECK (marketplace IN ('ozon', 'wb', 'other')),
    account_id text NOT NULL DEFAULT 'default',
    external_id text,                     -- ID продажи/отправления на площадке
    sale_number text,
    occurred_at date NOT NULL,
    status text NOT NULL DEFAULT 'completed'
        CHECK (status IN ('completed', 'cancelled', 'pending')),
    source text NOT NULL DEFAULT 'manual'
        CHECK (source IN ('manual', 'ozon', 'wb', 'import')),
    idempotency_key text,
    raw_payload_id bigint REFERENCES integration.raw_payloads(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX sales_external_uniq
    ON sales.sales (marketplace, account_id, external_id)
    WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX sales_idempotency_uniq
    ON sales.sales (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX sales_occurred_idx
    ON sales.sales (occurred_at);
CREATE INDEX sales_marketplace_date_idx
    ON sales.sales (marketplace, account_id, occurred_at);

CREATE TABLE sales.sale_lines (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sale_id bigint NOT NULL REFERENCES sales.sales(id) ON DELETE CASCADE,
    line_no int NOT NULL CHECK (line_no > 0),
    product_id bigint NOT NULL REFERENCES catalog.products(id),
    listing_id bigint REFERENCES catalog.marketplace_listings(id),
    quantity int NOT NULL CHECK (quantity > 0),
    unit_price_kop bigint NOT NULL CHECK (unit_price_kop >= 0),
    revenue_kop bigint GENERATED ALWAYS AS (quantity * unit_price_kop) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT sale_lines_sale_line_key UNIQUE (sale_id, line_no)
);

CREATE INDEX sale_lines_product_idx
    ON sales.sale_lines (product_id);
CREATE INDEX sale_lines_listing_idx
    ON sales.sale_lines (listing_id);

CREATE TABLE sales.returns (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sale_id bigint REFERENCES sales.sales(id),
    marketplace text NOT NULL CHECK (marketplace IN ('ozon', 'wb', 'other')),
    account_id text NOT NULL DEFAULT 'default',
    external_id text,
    occurred_at date NOT NULL,
    reason text,
    source text NOT NULL DEFAULT 'manual'
        CHECK (source IN ('manual', 'ozon', 'wb', 'import')),
    idempotency_key text,
    raw_payload_id bigint REFERENCES integration.raw_payloads(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX returns_external_uniq
    ON sales.returns (marketplace, account_id, external_id)
    WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX returns_idempotency_uniq
    ON sales.returns (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX returns_sale_idx
    ON sales.returns (sale_id);
CREATE INDEX returns_occurred_idx
    ON sales.returns (occurred_at);

CREATE TABLE sales.return_lines (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    return_id bigint NOT NULL REFERENCES sales.returns(id) ON DELETE CASCADE,
    line_no int NOT NULL CHECK (line_no > 0),
    sale_line_id bigint REFERENCES sales.sale_lines(id),
    product_id bigint NOT NULL REFERENCES catalog.products(id),
    quantity int NOT NULL CHECK (quantity > 0),
    refund_kop bigint NOT NULL DEFAULT 0 CHECK (refund_kop >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT return_lines_return_line_key UNIQUE (return_id, line_no)
);

CREATE INDEX return_lines_sale_line_idx
    ON sales.return_lines (sale_line_id);
CREATE INDEX return_lines_product_idx
    ON sales.return_lines (product_id);

-- ============================================================
-- finance: расходы, FIFO-списания, финансовые операции
-- ============================================================

CREATE TABLE finance.expenses (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sale_id bigint REFERENCES sales.sales(id) ON DELETE SET NULL,
    sale_line_id bigint REFERENCES sales.sale_lines(id) ON DELETE SET NULL,
    marketplace text CHECK (marketplace IN ('ozon', 'wb', 'other')),
    account_id text,
    product_id bigint REFERENCES catalog.products(id),
    occurred_at date NOT NULL,
    category text NOT NULL
        CHECK (category IN ('commission', 'logistics', 'advertising', 'storage', 'penalty', 'other')),
    amount_kop bigint NOT NULL CHECK (amount_kop >= 0),
    description text,
    source text NOT NULL DEFAULT 'manual'
        CHECK (source IN ('manual', 'ozon', 'wb', 'import')),
    external_id text,
    idempotency_key text,
    raw_payload_id bigint REFERENCES integration.raw_payloads(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX expenses_external_uniq
    ON finance.expenses (source, external_id)
    WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX expenses_idempotency_uniq
    ON finance.expenses (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX expenses_occurred_idx
    ON finance.expenses (occurred_at);
CREATE INDEX expenses_sale_idx
    ON finance.expenses (sale_id);
CREATE INDEX expenses_marketplace_date_idx
    ON finance.expenses (marketplace, account_id, occurred_at);
CREATE INDEX expenses_product_date_idx
    ON finance.expenses (product_id, occurred_at);

-- Результат FIFO-списания строки продажи или обратной операции возврата.
CREATE TABLE finance.fifo_allocations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sale_line_id bigint NOT NULL REFERENCES sales.sale_lines(id) ON DELETE CASCADE,
    return_line_id bigint REFERENCES sales.return_lines(id) ON DELETE CASCADE,
    stock_lot_id bigint NOT NULL REFERENCES inventory.stock_lots(id),
    allocation_type text NOT NULL DEFAULT 'sale'
        CHECK (allocation_type IN ('sale', 'return_reversal')),
    quantity int NOT NULL CHECK (quantity > 0),
    unit_cost_kop bigint NOT NULL CHECK (unit_cost_kop >= 0),
    cost_kop bigint GENERATED ALWAYS AS (quantity * unit_cost_kop) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fifo_allocations_return_type_check CHECK (
        (allocation_type = 'sale' AND return_line_id IS NULL)
        OR (allocation_type = 'return_reversal' AND return_line_id IS NOT NULL)
    )
);

CREATE INDEX fifo_allocations_sale_line_idx
    ON finance.fifo_allocations (sale_line_id);
CREATE INDEX fifo_allocations_return_line_idx
    ON finance.fifo_allocations (return_line_id);
CREATE INDEX fifo_allocations_lot_idx
    ON finance.fifo_allocations (stock_lot_id);

-- Нормализованные финансовые начисления и списания площадок.
CREATE TABLE finance.financial_operations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    marketplace text NOT NULL CHECK (marketplace IN ('ozon', 'wb', 'other')),
    account_id text NOT NULL DEFAULT 'default',
    occurred_at date NOT NULL,
    operation_type text NOT NULL,         -- sale_accrual, commission, logistics, refund, payout, adjustment...
    amount_kop bigint NOT NULL,           -- > 0 начисление, < 0 удержание или списание
    currency text NOT NULL DEFAULT 'RUB',
    sale_id bigint REFERENCES sales.sales(id) ON DELETE SET NULL,
    return_id bigint REFERENCES sales.returns(id) ON DELETE SET NULL,
    expense_id bigint REFERENCES finance.expenses(id) ON DELETE SET NULL,
    external_id text,
    source text NOT NULL DEFAULT 'manual'
        CHECK (source IN ('manual', 'ozon', 'wb', 'import')),
    idempotency_key text,
    raw_payload_id bigint REFERENCES integration.raw_payloads(id) ON DELETE SET NULL,
    period_start date,
    period_end date,
    calculation_version text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT financial_operations_period_check CHECK (
        period_start IS NULL OR period_end IS NULL OR period_start <= period_end
    )
);

CREATE UNIQUE INDEX financial_operations_external_uniq
    ON finance.financial_operations (marketplace, account_id, source, external_id, operation_type)
    WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX financial_operations_idempotency_uniq
    ON finance.financial_operations (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX financial_operations_occurred_idx
    ON finance.financial_operations (occurred_at);
CREATE INDEX financial_operations_marketplace_date_idx
    ON finance.financial_operations (marketplace, account_id, occurred_at);
CREATE INDEX financial_operations_sale_idx
    ON finance.financial_operations (sale_id);
CREATE INDEX financial_operations_return_idx
    ON finance.financial_operations (return_id);

-- Комментарии к таблицам
COMMENT ON TABLE integration.sync_runs IS 'Запуски синхронизации с API площадок по аккаунту и методу';
COMMENT ON TABLE integration.raw_payloads IS 'Неизменяемые сырые ответы API с ключом идемпотентности и статусом обработки';
COMMENT ON TABLE catalog.products IS 'Внутренний справочник товаров с единым внутренним ID';
COMMENT ON TABLE catalog.marketplace_listings IS 'Привязка товара к площадке, аккаунту и внешним идентификаторам';
COMMENT ON TABLE inventory.receipts IS 'Документы поступлений товаров';
COMMENT ON TABLE inventory.receipt_lines IS 'Строки поступлений с количеством и закупочной ценой';
COMMENT ON TABLE inventory.stock_lots IS 'Партии товара с датой, количеством и себестоимостью единицы';
COMMENT ON TABLE inventory.stock_movements IS 'Журнал движений по партиям товара';
COMMENT ON TABLE sales.sales IS 'Продажи на маркетплейсах';
COMMENT ON TABLE sales.sale_lines IS 'Строки продаж с товаром, количеством и ценой';
COMMENT ON TABLE sales.returns IS 'Возвраты покупателей';
COMMENT ON TABLE sales.return_lines IS 'Строки возвратов';
COMMENT ON TABLE finance.expenses IS 'Управленческие расходы: комиссия, логистика, реклама и прочие';
COMMENT ON TABLE finance.fifo_allocations IS 'Результат FIFO-списаний и обратных восстановлений по партиям';
COMMENT ON TABLE finance.financial_operations IS 'Нормализованные финансовые начисления и списания площадок';
```
