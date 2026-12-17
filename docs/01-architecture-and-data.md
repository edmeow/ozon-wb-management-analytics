# Задание 1. Архитектура и структура данных

Документ описывает архитектуру и модель данных внутренней системы управленческого учёта компании, продающей товары через Ozon и Wildberries. Целевой ориентир — production-система на PostgreSQL; прототип из задания 2 использует упрощённое подмножество этой модели на SQLite (соответствие таблиц зафиксировано в документе 2).

## 1. Цели и границы

### 1.1. Цели

- Спроектировать единое ядро товарного и финансового учёта, в котором один внутренний товар может закупаться несколько раз по разным ценам и одновременно продаваться на Ozon и Wildberries под разными внешними идентификаторами.
- Обеспечить расчёт себестоимости проданных товаров методом FIFO по дате операции, включая корректную обработку возвратов и данных, поступающих задним числом.
- Связать поступления, товары, продажи, возвраты, расходы и финансовые начисления в прослеживаемую цепочку от сырого ответа API маркетплейса до отчётного показателя.
- Заложить основу для поэтапного подключения новых модулей (закупки, склад, финансы, ИИ-ассистенты) без переработки ядра.

### 1.2. Границы документа

В документ входят:

- схема архитектуры и назначение компонентов;
- доменная модель, канонические сущности и их связи;
- структура базы данных: PostgreSQL DDL для ключевых таблиц, ограничения, ключи идемпотентности, индексы;
- правила связи поступлений, продаж, возвратов и финансов, алгоритм FIFO и пересчёт при операциях задним числом;
- организация интеграции с API Ozon и Wildberries (проверенные методы, авторизация, лимиты, синхронизация, идемпотентность, сверка);
- механизмы расширения системы и обоснование технических решений.

В документ не входят: реализация прототипа, код приложения, реальные подключения к кабинетам маркетплейсов, полный набор миграций и интерфейс. Прототип и его упрощённая схема описаны в документе 2, эксплуатационные вопросы — в документе 3.

### 1.3. Исходные условия и допущения

- Один товар закупается несколькими партиями по разным ценам; себестоимость реализации считается методом FIFO.
- Один товар продаётся одновременно на Ozon и Wildberries; на каждой площадке у него свои внешние идентификаторы.
- В систему поступают поступления, продажи, возвраты и расходы; данные маркетплейсов могут обновляться задним числом.
- Канонические имена сущностей используются в единственном числе (`product`, `marketplace_listing`, `receipt`, `receipt_line`, `stock_lot`, `stock_movement`, `sale`, `sale_line`, `return`, `return_line`, `expense`, `fifo_allocation`, `financial_operation`, `raw_payload`, `sync_run`); физические таблицы PostgreSQL именуются во множественном числе (`products`, `marketplace_listings` и т. д.).
- Денежные суммы в БД хранятся в целых копейках (`bigint`, суффикс `_kop`), в примерах и интерфейсе отображаются в рублях. Это исключает ошибки округления с плавающей точкой; маржинальность округляется до двух знаков.
- Даты в примерах — декабрь 2025 года; все суммы в примерах — в рублях.

## 2. Архитектура системы

### 2.1. Стиль архитектуры

Выбран **модульный монолит с явными границами доменов и отдельным слоем интеграций**. Все домены работают в одной транзакционной базе данных PostgreSQL, но обращаются к таблицам других доменов только через контракты сервисов своего домена. Для прототипа используется SQLite с тем же логическим ядром (подмножество таблиц), что позволяет переносить бизнес-правила и запросы без смены архитектуры.

Слои системы:

| Слой / схема | Назначение | Основные объекты |
|---|---|---|
| `integration` | Приём сырых данных API, журнал запусков синхронизации, карантин | `raw_payloads`, `sync_runs` |
| `catalog` | Внутренний справочник товаров и привязка к площадкам | `products`, `marketplace_listings` |
| `inventory` | Поступления, партии, движения и остатки | `receipts`, `receipt_lines`, `stock_lots`, `stock_movements` |
| `sales` | Продажи и возвраты | `sales`, `sale_lines`, `returns`, `return_lines` |
| `finance` | FIFO-списания, расходы, финансовые операции | `fifo_allocations`, `expenses`, `financial_operations` |
| `reporting` | Производные витрины и представления для отчётности | представления и материализованные витрины поверх доменных таблиц |

### 2.2. Компонентная схема

```mermaid
flowchart LR
    subgraph EXT["Внешние системы"]
        OZON["Ozon Seller API"]
        WB["Wildberries API"]
    end

    subgraph INT["Слой интеграций: schema integration"]
        QUEUE["Очередь и планировщик: sync_runs по аккаунту и методу"]
        CONN["Коннекторы-адаптеры Ozon и WB"]
        RAW["Сырые ответы: raw_payloads с хэшем и карантином"]
        NORM["Нормализация и идемпотентный маппинг"]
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

### 2.3. Назначение компонентов

- **Коннекторы-адаптеры** — отдельный модуль на каждую площадку. Отвечают за авторизацию, пагинацию, соблюдение лимитов, ретраи и приведение ответа к единому формату сырого события. Коннектор не пишет напрямую в доменные таблицы.
- **Очередь и планировщик** — задания синхронизации по паре «аккаунт + метод» (товары, остатки, продажи, возвраты, финансы). Запуски фиксируются в `sync_runs`, что даёт наблюдаемость, повторяемость и управляемый backoff.
- **Staging (`integration`)** — неизменяемые сырые ответы `raw_payloads` с ключом идемпотентности и хэшем содержимого. Здесь же фиксируются расхождения и карантин.
- **Нормализация** — идемпотентно преобразует сырые события в доменные сущности: находит товар через `marketplace_listings` (или создаёт кандидата на сопоставление), создаёт/обновляет поступления, продажи, возвраты, расходы и финансовые операции. Повторная обработка того же события не создаёт дублей.
- **Доменное ядро** — реализует бизнес-правила: создание партий из поступлений, FIFO-списания, возвраты, пересчёт при backdated-операциях, регистрацию расходов и финансовых операций.
- **Отчётный слой** — представления и витрины, которые читают доменные таблицы и пересобираются после изменения данных. Отчёты не хранят первичные данные.
- **API и UI** — единая точка для интерфейса руководителя и будущих модулей; в production-контуре за ними могут следовать отдельные сервисы, использующие те же контракты.

## 3. Доменная модель и сущности

### 3.1. Канонические сущности

| Сущность | Назначение | Связи |
|---|---|---|
| `product` | Внутренний товар с уникальным внутренним ID и артикулом | 1:N с `marketplace_listing`, `receipt_line`, `stock_lot`, `stock_movement`, `sale_line`, `return_line`, `expense` |
| `marketplace_listing` | Привязка товара к площадке и аккаунту; хранит внешние идентификаторы Ozon/WB | N:1 с `product`; 1:N с `sale_line`; уникальна по площадке, аккаунту и внешнему ID |
| `receipt` | Документ поступления товаров (номер, поставщик, дата) | 1:N с `receipt_line` |
| `receipt_line` | Строка поступления: товар, количество, цена закупки | N:1 с `receipt`, `product`; 1:1 создаёт `stock_lot` |
| `stock_lot` | Партия товара с датой, первоначальным количеством и себестоимостью единицы | N:1 с `product`, `receipt_line`; 1:N с `stock_movement`, `fifo_allocation` |
| `stock_movement` | Движение по партии: приход, списание, возврат, корректировка | N:1 с `product`, `stock_lot`; ссылается на операцию-источник |
| `sale` | Продажа на площадке (документ) с датой и статусом | 1:N с `sale_line`; 1:N с `return`, `expense`, `financial_operation` |
| `sale_line` | Строка продажи: товар, привязка к листингу, количество, цена | N:1 с `sale`, `product`, `marketplace_listing`; 1:N с `fifo_allocation`, `return_line` |
| `return` | Возврат от покупателя, связанный с продажей или внешним ID возврата | N:1 с `sale` (необязательно); 1:N с `return_line` |
| `return_line` | Строка возврата: товар, количество, ссылка на строку продажи | N:1 с `return`, `product`, `sale_line` (необязательно); 1:N с `fifo_allocation` |
| `expense` | Управленческий расход: комиссия, логистика, реклама, прочее | N:1 с `sale`, `sale_line`, `product` (частично необязательно); связан с площадкой/периодом |
| `fifo_allocation` | Результат FIFO: сколько единиц строки продажи или возврата отнесено на конкретную партию и по какой себестоимости | N:1 с `sale_line`, `stock_lot`; N:1 с `return_line` для обратных записей |
| `financial_operation` | Нормализованное финансовое начисление или списание площадки с привязкой к продаже/возврату/расходу | N:1 с `sale`, `return`, `expense`, `raw_payload` (необязательно) |
| `raw_payload` | Неизменяемый сырой ответ API с ключом идемпотентности, хэшем и статусом обработки | N:1 с `sync_run`; может быть источником доменных сущностей |
| `sync_run` | Запуск синхронизации по аккаунту и методу за период: статус, курсор, попытки, ошибки | 1:N с `raw_payload` |

### 3.2. ER-диаграмма ключевых таблиц

```mermaid
erDiagram
    PRODUCT ||--o{ MARKETPLACE_LISTING : "имеет привязки"
    PRODUCT ||--o{ RECEIPT_LINE : "поступает"
    PRODUCT ||--o{ STOCK_LOT : "хранится в партиях"
    PRODUCT ||--o{ STOCK_MOVEMENT : "учитывается в движениях"
    PRODUCT ||--o{ SALE_LINE : "продаётся"
    PRODUCT ||--o{ RETURN_LINE : "возвращается"
    PRODUCT ||--o{ EXPENSE : "расходы товара"

    RECEIPT ||--|{ RECEIPT_LINE : "содержит"
    RECEIPT_LINE ||--|| STOCK_LOT : "создаёт партию"
    STOCK_LOT ||--o{ STOCK_MOVEMENT : "движения партии"

    MARKETPLACE_LISTING ||--o{ SALE_LINE : "внешний ID продажи"
    SALE ||--|{ SALE_LINE : "содержит"
    SALE ||--o{ RETURN : "возврат по продаже"
    RETURN ||--|{ RETURN_LINE : "содержит"
    SALE_LINE ||--o{ RETURN_LINE : "возвращается"

    SALE_LINE ||--o{ FIFO_ALLOCATION : "списывает партии"
    RETURN_LINE ||--o{ FIFO_ALLOCATION : "восстанавливает партии"
    STOCK_LOT ||--o{ FIFO_ALLOCATION : "источник себестоимости"

    SALE ||--o{ EXPENSE : "расходы продажи"
    SALE ||--o{ FINANCIAL_OPERATION : "начисления по продаже"
    RETURN ||--o{ FINANCIAL_OPERATION : "начисления по возврату"
    EXPENSE ||--o{ FINANCIAL_OPERATION : "связанная операция"

    SYNC_RUN ||--o{ RAW_PAYLOAD : "получено в запуске"
    RAW_PAYLOAD ||--o{ RECEIPT : "источник данных"
    RAW_PAYLOAD ||--o{ SALE : "источник данных"
    RAW_PAYLOAD ||--o{ RETURN : "источник данных"
    RAW_PAYLOAD ||--o{ EXPENSE : "источник данных"
    RAW_PAYLOAD ||--o{ FINANCIAL_OPERATION : "источник данных"

    PRODUCT {
        bigint id PK
        text internal_sku
        text name
        text unit
        boolean is_active
    }
    MARKETPLACE_LISTING {
        bigint id PK
        bigint product_id FK
        text marketplace
        text account_id
        text external_id
        text external_sku
        text offer_id
        text vendor_code
        text barcode
        text nm_id
    }
    RECEIPT {
        bigint id PK
        text receipt_number
        date occurred_at
        text source
        text external_id
    }
    RECEIPT_LINE {
        bigint id PK
        bigint receipt_id FK
        bigint product_id FK
        int quantity
        bigint unit_cost_kop
    }
    STOCK_LOT {
        bigint id PK
        bigint product_id FK
        bigint receipt_line_id FK
        date lot_date
        int quantity_received
        bigint unit_cost_kop
    }
    STOCK_MOVEMENT {
        bigint id PK
        bigint product_id FK
        bigint stock_lot_id FK
        text movement_type
        int quantity_delta
        date occurred_at
    }
    SALE {
        bigint id PK
        text marketplace
        text account_id
        text external_id
        date occurred_at
        text status
    }
    SALE_LINE {
        bigint id PK
        bigint sale_id FK
        bigint product_id FK
        bigint listing_id FK
        int quantity
        bigint unit_price_kop
    }
    RETURN {
        bigint id PK
        bigint sale_id FK
        text marketplace
        text account_id
        date occurred_at
    }
    RETURN_LINE {
        bigint id PK
        bigint return_id FK
        bigint sale_line_id FK
        bigint product_id FK
        int quantity
        bigint refund_kop
    }
    FIFO_ALLOCATION {
        bigint id PK
        bigint sale_line_id FK
        bigint return_line_id FK
        bigint stock_lot_id FK
        text allocation_type
        int quantity
        bigint unit_cost_kop
        bigint cost_kop
    }
    EXPENSE {
        bigint id PK
        bigint sale_id FK
        bigint product_id FK
        text category
        date occurred_at
        bigint amount_kop
    }
    FINANCIAL_OPERATION {
        bigint id PK
        text marketplace
        text account_id
        date occurred_at
        text operation_type
        bigint amount_kop
        bigint sale_id FK
        bigint return_id FK
        bigint expense_id FK
    }
    RAW_PAYLOAD {
        bigint id PK
        bigint sync_run_id FK
        text marketplace
        text account_id
        text entity_type
        text external_id
        text payload_hash
        text status
    }
    SYNC_RUN {
        bigint id PK
        text marketplace
        text account_id
        text method
        text status
        date period_from
        date period_to
    }
```

### 3.3. Ключевые инварианты

- Внутренний ID товара (`products.id`) един для всех каналов продаж; внешние идентификаторы хранятся только в `marketplace_listings` и не дублируются в товаре.
- Листинг уникален в пределах площадки, аккаунта и внешнего ID; один внутренний товар может иметь несколько листингов на разных площадках и аккаунтах.
- Каждая строка поступления порождает ровно одну партию `stock_lot`; себестоимость единицы партии неизменна, изменение закупочной цены оформляется новой партией.
- Сумма FIFO-списаний по строке продажи с учётом обратных записей равна количеству проданных единиц; сумма по партиям никогда не превышает доступный остаток партии на соответствующую дату.
- Остаток партии равен сумме `quantity_delta` всех её движений в `stock_movements` (включая приходное движение на `+quantity_received`, создаваемое вместе с партией); поле `quantity_received` хранит первоначальное количество для справки. Отрицательный остаток запрещён.
- `expense` — управленческий расход для расчёта прибыли (комиссия, логистика, реклама и т. п.). `financial_operation` — нормализованный финансовый факт из отчётов площадки (начисление, удержание, выплата), используемый для сверки и финансового анализа. В управленческой прибыли расходы берутся из `expenses`; `financial_operations` не суммируются с ними повторно.
- Суммы хранятся в целых копейках; количество — в целых единицах товара.

## 4. Структура базы данных

### 4.1. Соглашения

- Целевая СУБД — PostgreSQL (версия 14+; используются частичные уникальные индексы, `jsonb`, генерируемые столбцы, схемы).
- Первичные ключи — `bigint GENERATED ALWAYS AS IDENTITY`; внешние ключи — `bigint`.
- Бизнес-даты операций — `date` (`occurred_at`), системные отметки времени — `timestamptz` (`created_at`, `updated_at`, `fetched_at`).
- Идемпотентность внешних записей обеспечивается частичными уникальными индексами по внешнему ID при `external_id IS NOT NULL`; ручные операции могут иметь `idempotency_key`.
- Для перечислений используются `text` с `CHECK`, а не `ENUM`: добавление нового значения или площадки не требует изменения типа таблицы.
- `jsonb` применяется для сырых ответов (`raw_payloads.payload`) и редких/меняющихся атрибутов листинга (`marketplace_listings.attributes`); ключевые поля нормализованы в отдельные столбцы.
- Удаление документа-владельца (поступления, продажи, возврата) каскадно удаляет строки; справочник товаров запрещено удалять при наличии ссылок (ограничение по умолчанию).
- Производные данные (FIFO-списания, движения продаж/возвратов, витрины) пересчитываются транзакционно; сырые события и первичные документы не переписываются молча.

### 4.2. Соответствие сущностей и таблиц

| Сущность | Таблица | Ключи и индексы |
|---|---|---|
| `product` | `catalog.products` | PK `id`; уникальный `internal_sku` |
| `marketplace_listing` | `catalog.marketplace_listings` | PK `id`; уникальность `(marketplace, account_id, external_id)`; индексы по `product_id`, внешним кодам |
| `receipt` | `inventory.receipts` | PK `id`; частичный уникальный `(source, external_id)`; индекс по `occurred_at` |
| `receipt_line` | `inventory.receipt_lines` | PK `id`; уникальность `(receipt_id, line_no)`; индекс по `product_id` |
| `stock_lot` | `inventory.stock_lots` | PK `id`; уникальность `receipt_line_id`; индекс FIFO `(product_id, lot_date, id)` |
| `stock_movement` | `inventory.stock_movements` | PK `id`; индекс `(product_id, occurred_at)`, `(stock_lot_id, occurred_at)`; уникальный `idempotency_key` |
| `sale` | `sales.sales` | PK `id`; частичная уникальность `(marketplace, account_id, external_id)`; индексы по датам и площадке |
| `sale_line` | `sales.sale_lines` | PK `id`; уникальность `(sale_id, line_no)`; индексы по `product_id`, `listing_id` |
| `return` | `sales.returns` | PK `id`; частичная уникальность `(marketplace, account_id, external_id)`; индексы по `sale_id`, `occurred_at` |
| `return_line` | `sales.return_lines` | PK `id`; уникальность `(return_id, line_no)`; индексы по `sale_line_id`, `product_id` |
| `expense` | `finance.expenses` | PK `id`; частичная уникальность внешнего ID; индексы по дате, продаже, площадке, товару |
| `fifo_allocation` | `finance.fifo_allocations` | PK `id`; индексы по `sale_line_id`, `return_line_id`, `stock_lot_id` |
| `financial_operation` | `finance.financial_operations` | PK `id`; частичная уникальность внешнего ID; индексы по дате, площадке, продаже, возврату |
| `raw_payload` | `integration.raw_payloads` | PK `id`; уникальность `(marketplace, account_id, entity_type, external_id, payload_hash)`; индексы по сущности, дате, статусу |
| `sync_run` | `integration.sync_runs` | PK `id`; индексы очереди и периодов |

### 4.3. PostgreSQL DDL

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

### 4.4. Отчётный слой

Схема `reporting` не хранит первичных данных: в ней размещаются представления (например, сводка по товарам и площадкам, остатки на дату, детализация FIFO) и при необходимости материализованные витрины, обновляемые после пересчёта затронутых товаров/периодов. Витрины можно полностью пересобрать из доменных таблиц, поэтому они не являются источником истины.

## 5. Связь поступлений, товаров, продаж и финансов

### 5.1. Цепочка данных

```mermaid
flowchart TD
    A["Сырое событие API в raw_payloads: неизменяемо"] --> B["Нормализованная операция: receipt, sale, return или expense"]
    B --> C{"Дата операции в прошлом?"}
    C -- "нет" --> D["Применить операцию с текущей даты"]
    C -- "да, задним числом" --> E["Определить минимальную затронутую дату"]
    D --> E
    E --> F["Транзакция: блокировка затронутых товаров и удаление производных записей с этой даты"]
    F --> G["Пересчёт FIFO: поступления, затем возвраты, затем продажи, при равной дате tie-break по id"]
    G --> H{"Остатка хватает на каждую продажу?"}
    H -- "нет" --> I["Откат транзакции, операция отклоняется"]
    H -- "да" --> J["Обновить stock_movements, остатки и витрины reporting"]
    J --> K["Зафиксировать версию и период расчёта"]
```

Связь сущностей по шагам:

1. **Товар и площадка.** Создаётся `product` с внутренним ID; для Ozon и Wildberries заводятся `marketplace_listing` с внешними ID. Продажа связывается с товаром через `sale_line.product_id`, а с внешним миром — через `sale_line.listing_id` и `sales.external_id`.
2. **Поступление.** `receipt` содержит дату и строки `receipt_line`. Каждая строка с количеством и ценой закупки создаёт партию `stock_lot` с датой поступления (`lot_date`), количеством и себестоимостью единицы (`unit_cost_kop`), а также приходное движение `stock_movement` с `quantity_delta = +quantity`.
3. **Продажа.** `sale` содержит площадку, дату и строки `sale_line` с количеством и ценой. Выручка строки — `quantity * unit_price_kop`.
4. **FIFO.** Для каждой строки продажи в хронологическом порядке подбираются партии этого товара с доступным остатком: начиная с самых ранних по `(lot_date, id)`. Результат сохраняется в `fifo_allocations` (строка продажи, партия, количество, себестоимость единицы), а по партиям создаются движения `stock_movement` с `quantity_delta = -quantity`.
5. **Возврат.** `return` и `return_line` ссылаются на исходную продажу/строку продажи; в `fifo_allocations` создаются обратные записи `return_reversal` по тем партиям, из которых было списание, а в `stock_movements` — приход `+quantity` в те же партии. Себестоимость возврата равна себестоимости исходного списания. Возврат без привязки к строке продажи хранится в карантине и не влияет на остатки и FIFO до сопоставления.
6. **Расходы.** `expense` привязывается к продаже (`sale_id`), при необходимости к строке продажи, товару, площадке и периоду; категория определяет комиссию, логистику, рекламу и прочее. Для расчёта прибыли расходы берутся из `expenses`.
7. **Финансы.** `financial_operation` фиксирует нормализованные начисления и удержания из финансовых отчётов площадок; она может ссылаться на `sale`, `return`, `expense` и `raw_payload`. Это слой сверки с отчётами площадок и анализа выплат, а не второй источник расходов в управленческой прибыли.

### 5.2. Правила FIFO

- Продажи и поступления упорядочиваются по дате операции (`occurred_at` / `lot_date`). При равной дате поступление идёт раньше возврата и продажи; внутри одного типа — детерминированный tie-break по `id`.
- Списание идёт из самых ранних партий с остатком: сортировка `(lot_date, id)`, пока не будет покрыто количество строки продажи.
- Если на дату продажи остатка не хватает, продажа отклоняется целиком (транзакция откатывается, частичной записи нет).
- Себестоимость проданной строки равна сумме `fifo_allocations.cost_kop` по записям `allocation_type = 'sale'` за вычетом обратных записей возвратов.
- Остаток партии — `SUM(quantity_delta)` по всем её движениям `stock_movements` (включая приходное движение `+quantity_received`); остаток товара — сумма остатков партий, стоимость остатка — сумма `остаток_партии * unit_cost_kop` по партиям на требуемую дату.

**Пример на данных ТЗ.** Поступления: Товар А — 01.12 1 шт × 800 ₽ (партия A1), 03.12 3 шт × 1000 ₽ (партия A2); Товар Б — 04.12 5 шт × 600 ₽ (партия B1). Продажи: 05.12 Ozon Товар А 2 шт × 1500 ₽; 06.12 WB Товар А 1 шт × 1500 ₽; 07.12 Ozon Товар Б 2 шт × 1200 ₽.

| Дата | Операция | Товар | Количество | FIFO-списание | Себестоимость | Остаток после операции |
|---|---|---|---:|---|---:|---|
| 01.12 | Поступление | Товар А | 1 | партия A1: 1 × 800 ₽ | — | A1: 1 шт × 800 ₽ |
| 03.12 | Поступление | Товар А | 3 | партия A2: 3 × 1000 ₽ | — | A1: 1 × 800 ₽; A2: 3 × 1000 ₽ |
| 04.12 | Поступление | Товар Б | 5 | партия B1: 5 × 600 ₽ | — | B1: 5 шт × 600 ₽ |
| 05.12 | Продажа Ozon | Товар А | 2 | A1: 1 × 800 ₽ + A2: 1 × 1000 ₽ | 1800 ₽ | A2: 2 шт × 1000 ₽ |
| 06.12 | Продажа WB | Товар А | 1 | A2: 1 × 1000 ₽ | 1000 ₽ | A2: 1 шт × 1000 ₽ |
| 07.12 | Продажа Ozon | Товар Б | 2 | B1: 2 × 600 ₽ | 1200 ₽ | B1: 3 шт × 600 ₽ |

Итоги по данным ТЗ: выручка 6900 ₽ (4500 + 2400), себестоимость 4000 ₽ (2800 + 1200), расходы 1290 ₽ (Ozon Товар А — 550, WB Товар А — 300, Ozon Товар Б — 440), прибыль 1610 ₽ (6900 − 4000 − 1290), маржинальность 23,33% (1610 / 6900), стоимость остатков 2800 ₽ (1000 + 1800).

### 5.3. Возвраты

- Возврат, привязанный к строке продажи (`return_line.sale_line_id`), восстанавливает себестоимость по исходному списанию: обратные записи `fifo_allocations` типа `return_reversal` ссылаются на те же партии и ту же себестоимость единицы.
- При частичном возврате обратные записи формируются в порядке, обратном порядку списания (сначала восстанавливаются партии, списанные последними), что делает результат детерминированным. Возвращённое количество возвращается в исходные партии и увеличивает их остаток.
- Если возврат не привязан к строке продажи (например, площадка не передала связь), он не проводится по FIFO и складу: документ сохраняется в карантине до сопоставления со строкой продажи. После привязки (`return_line.sale_line_id`) формируются обратные записи `fifo_allocations` типа `return_reversal` и приходные движения `stock_movements` в исходные партии; до этого момента остатки и себестоимость не изменяются.
- Возврат задним числом может повлиять на последующие продажи (восстановленный остаток более ранней партии доступен для них). Поэтому он запускает тот же пересчёт от минимальной затронутой даты, а себестоимость возврата пересчитывается по актуальным FIFO-списаниям исходной продажи.

### 5.4. Операции задним числом и пересчёт

Маркетплейсы могут присылать уточнения, отмены и корректировки за прошлые периоды. Правила:

- **Сырые события неизменяемы.** `raw_payloads` хранит каждый полученный вариант ответа с `payload_hash` и `occurred_at`/`fetched_at`. Уточнение — это новое сырое событие, а не перезапись старого.
- **Производные слои пересчитываемы.** `fifo_allocations`, движения продаж/возвратов, остатки и отчётные витрины — производные. Их можно удалить и восстановить из первичных документов, поэтому расхождение после пересчёта не считается потерей данных.
- **Минимальная затронутая дата.** При добавлении, изменении даты/количества/цены или отмене операции определяется минимальная дата среди затронутой операции и зависимых документов (например, исходной продажи для возврата). Пересчёт выполняется от неё.
- **Транзакционность.** Пересчёт затронутых товаров выполняется в одной транзакции с блокировкой этих товаров (в порядке возрастания ID, чтобы избежать взаимоблокировок): удаляются производные записи с минимальной затронутой даты, затем операции заново применяются в хронологическом порядке. Если какая-либо продажа не покрывается остатком, вся транзакция откатывается.
- **Фиксация версии.** Для финансовых отчётов и `financial_operations` сохраняются версия/период расчёта (`calculation_version`, `period_start`, `period_end`), чтобы было понятно, на каких данных построен показатель.
- **Прототип.** В прототипе из-за малого объёма данных допустим полный пересчёт истории в одной транзакции после каждого изменения; результат совпадает с инкрементальным пересчётом, так как правила детерминированы.

## 6. Интеграция с API Ozon и Wildberries

### 6.1. Общие принципы

- Для каждой площадки реализуется отдельный коннектор-адаптер, приводящий ответы API к единым сырым событиям в `raw_payloads`. Доменный код не зависит от форматов площадок.
- Взаимодействие строится на очереди заданий по паре «аккаунт + метод» (`sync_runs`): планировщик с учётом лимитов, пагинация по курсору, ретраи с экспоненциальным backoff и джиттером при `429` и `5xx`.
- Все запросы идемпотентны: повторное получение той же операции не создаёт дублей ни в сыром слое (уникальность по `payload_hash`), ни в доменном (частичные уникальные индексы по внешнему ID).
- Данные площадок носят справочный/оперативный и финансовый характер с разной степенью готовности; финансовые отчёты используются для сверки и закрытия периода.
- Ozon поддерживает webhooks; они используются как дополнение к polling для быстрой реакции на события, но периодический polling и сверка периодов остаются обязательными.

### 6.2. Ozon

| Параметр | Значение |
|---|---|
| Протокол и база | REST JSON, `POST https://api-seller.ozon.ru` |
| Авторизация | Заголовки `Client-Id` и `Api-Key` |
| Лимит | Общий лимит 50 запросов/сек; очередь и троттлинг обязательны |
| Товары | `/v3/product/list` |
| Остатки | `/v4/product/info/stocks` |
| Продажи/отправления | Отправления FBO и FBS (методы отправлений) |
| Возвраты | `/v1/returns/list` |
| Отчёт о реализации | `/v2/finance/realization` |
| Финансовые транзакции | `/v3/finance/transaction/list` устаревает 06.07.2026; замена — методы `/v1/finance/accrual/*` |
| Дополнительно | Webhooks как дополнение к polling |

Новые интеграции Ozon сразу проектируются на `/v1/finance/accrual/*`, чтобы не зависеть от выводимого из эксплуатации `/v3/finance/transaction/list`. Для исторических периодов до 06.07.2026 возможно использование прежнего метода с сохранением сырых ответов.

### 6.3. Wildberries

| Параметр | Значение |
|---|---|
| Домены | `content-api`, `marketplace-api`, `statistics-api`, `finance-api`, `seller-analytics-api` |
| Авторизация | Заголовок `Authorization` с токеном продавца |
| Товары и остатки | Домены `content-api` (карточки товаров) и `marketplace-api` (остатки) |
| Оперативные продажи и заказы | `/api/v1/supplier/sales` и `/api/v1/supplier/orders` (домен `statistics-api`); данные предварительные, лимит 1 запрос/мин |
| Финансы | Детализации к отчётам реализации `/api/finance/v1/sales-reports/detailed` (домен `finance-api`) — актуальный метод |
| Устаревший метод | `/api/v5/supplier/reportDetailByPeriod` устарел, не используется для новых интеграций |
| Лимиты | Жёсткие лимиты, на многие методы — 1 запрос/мин; обязательны очередь, ретраи с backoff и планировщик |

Оперативные продажи и заказы Wildberries предварительные и могут меняться, поэтому для управленческой прибыли и сверки используются финансовые отчёты реализации; расхождения между предварительными и финансовыми данными фиксируются и разбираются, а не перезаписываются молча.

### 6.4. Сравнение интеграций

| Аспект | Ozon | Wildberries |
|---|---|---|
| Точка входа | Единый хост `https://api-seller.ozon.ru` | Несколько доменов по назначению |
| Авторизация | `Client-Id` + `Api-Key` | `Authorization` |
| Лимиты | 50 запросов/сек | Часто 1 запрос/мин, в том числе для sales/orders |
| Каталог и остатки | `/v3/product/list`, `/v4/product/info/stocks` | `content-api`, `marketplace-api` |
| Продажи | Отправления FBO/FBS | `/api/v1/supplier/sales` (предварительные) |
| Возвраты | `/v1/returns/list` | Отдельный метод не зафиксирован в проверенных источниках; сверка по финансовым отчётам реализации |
| Финансы | `/v2/finance/realization`; транзакции `/v3/finance/transaction/list` до 06.07.2026, далее `/v1/finance/accrual/*` | `/api/finance/v1/sales-reports/detailed`; `/api/v5/supplier/reportDetailByPeriod` устарел |
| Дополнительно | Webhooks к polling | `seller-analytics-api` для аналитики |

### 6.5. Механизм синхронизации

1. **Планировщик и очередь.** Для каждого аккаунта и метода создаётся задание в `sync_runs` с периодом `period_from`/`period_to`, статусом и попытками. Воркеры берут задания из очереди с учётом лимитов площадки (token bucket для Ozon, не чаще 1 запроса/мин для лимитируемых методов WB).
2. **Получение.** Коннектор выполняет запрос, сохраняет сырой ответ в `raw_payloads` с `payload_hash`, внешним ID, датой события и ссылкой на запуск. При повторном получении идентичного ответа запись не дублируется.
3. **Backoff и ретраи.** При `429`, `5xx`, сетевых ошибках и таймаутах задание переводится в ожидание с экспоненциальной задержкой и джиттером (`attempt`, `next_retry_at`); после исчерпания попыток фиксируется ошибка и алерт. `4xx` кроме `429` не ретраятся автоматически и попадают в разбор.
4. **Идемпотентность.** Ключ сырого слоя — `(marketplace, account_id, entity_type, external_id, payload_hash)`. Ключ доменного слоя — внешний ID в разрезе площадки и аккаунта (для продаж, возвратов, финансовых операций) либо `idempotency_key` для ручных/импортируемых записей. Изменение данных площадкой приходит как новый `payload_hash` и обновляет доменную запись, запуская пересчёт при необходимости (в том числе задним числом).
5. **Сверка периодов.** Синхронизация повторно запрашивает «хвост» последних дней и закрытые периоды; результаты сравниваются по количеству операций и контрольным суммам с отчётами площадки. Для каждого периода сохраняется, какими запусками он покрыт (`sync_runs.period_from`, `period_to`, статус).
6. **Карантин расхождений.** Записи с расхождениями (неизвестный товар, сумма не сходится с отчётом, отрицательный остаток, дубликат с иным содержимым, отсутствие связанной продажи) переводятся в `raw_payloads.status = 'quarantined'` с причиной в `quarantine_reason`; по ним строятся алерты, а в отчётность они не попадают до разбора. Молчаливое отбрасывание данных запрещено.
7. **Webhooks Ozon.** Подписка на события Ozon ускоряет поступление изменений, но не заменяет polling: webhook-событие сохраняется в `raw_payloads` и обрабатывается тем же идемпотентным путём, а периодическая сверка гарантирует полноту.

## 7. Расширяемость

- **Модульный монолит с границами доменов.** `catalog`, `inventory`, `sales`, `finance`, `integration`, `reporting` владеют своими таблицами и предоставляют контракты другим модулям. Новая функциональность подключается как модуль, а не как правка чужих таблиц; при росте нагрузки отдельный домен можно вынести в сервис без изменения модели данных.
- **Коннекторы как подключаемые адаптеры.** Каждая площадка реализует единый интерфейс получения справочников, остатков, продаж, возвратов и финансов и пишет только в `raw_payloads`/`sync_runs`. Подключение нового маркетплейса или способа импорта (CSV, 1С) не затрагивает доменное ядро.
- **Единый внутренний ID товара.** Все модули ссылаются на `products.id`, а внешние идентификаторы изолированы в `marketplace_listings`. Появление нового канала продаж добавляет лишь новые листинги.
- **Outbox и события.** Доменные операции в той же транзакции записывают событие в outbox (например, `sale.created`, `receipt.created`, `fifo.recalculated`, `stock.changed`). Фоновые обработчики обновляют отчётные витрины, отправляют уведомления и запускают интеграции. Это исключает распределённые транзакции и позволяет позже заменить обработчики на отдельные сервисы.
- **Отчётность поверх общего ядра.** Витрины и представления `reporting` строятся из доменных таблиц и пересобираются при пересчёте. Новые показатели добавляются новыми представлениями без изменения первичной модели.
- **Новые модули на тех же сущностях:**
  - закупки — заказы поставщикам и план закупок ссылаются на `product` и при поступлении создают `receipt`/`receipt_line`/`stock_lot`;
  - WMS — расширяет `stock_movements` складом/зоной/ячейкой и добавляет перемещения и списания, не меняя FIFO-ядро;
  - финансы — расширяют `financial_operations` и отчётность (платежи, налоги, закрытие периода), используя уже существующие связи с продажами и возвратами;
  - ИИ-ассистенты — читают отчётные витрины и API через те же контракты и права доступа, не обращаясь напрямую к первичным таблицам.

## 8. Обоснование технических решений

- **PostgreSQL как целевая СУБД.** Нужны строгие транзакции для пересчёта FIFO, частичные уникальные индексы для идемпотентности, JSONB для сырых ответов, генерируемые столбцы и схемы для границ доменов. SQLite в прототипе сохраняет ту же логическую модель (подмножество таблиц и явное соответствие в документе 2), поэтому бизнес-логика и SQL переносимы.
- **Модульный монолит, а не микросервисы.** На текущем масштабе команды и данных важнее транзакционная целостность учёта и простоя сложность эксплуатации. Границы доменов и outbox оставляют возможность постепенного выделения сервисов.
- **Отдельная таблица `fifo_allocations`.** Связь «строка продажи — партия — количество — себестоимость» хранится явно, что даёт детализацию расчёта для руководителя, прозрачную себестоимость возвратов и возможность полного пересчёта без потери истории.
- **Иммутабельные сырые события и пересчитываемые производные слои.** Это прямое следствие требования об обновлении данных задним числом: сырьё хранит доказательство получения, а производные остатки, FIFO и витрины всегда можно восстановить и сверить.
- **Целые копейки.** Исключают ошибки округления при суммировании выручки, себестоимости и расходов; перевод в рубли выполняется только на отображении.
- **Текст с `CHECK` вместо `ENUM`.** Упрощает эволюцию схемы и добавление площадок/категорий без миграции типа.
- **`jsonb` только там, где он оправдан.** Сырые ответы API и необязательные атрибуты листингов хранятся в JSONB, а ключевые поля (идентификаторы, даты, суммы, количества) нормализованы ради индексов, ограничений целостности и быстрых отчётов.
- **Идемпотентность на уровне БД.** Уникальные ключи и частичные индексы гарантируют отсутствие дублей даже при повторной обработке, параллельных воркерах и повторном импорте, а не только на уровне кода.
- **Разделение `expense` и `financial_operation`.** Управленческая прибыль считается по явным расходам (`expenses`), а финансовые операции площадок служат для сверки и анализа выплат; это предотвращает двойной учёт и сохраняет прослеживаемость к отчётам маркетплейсов.
