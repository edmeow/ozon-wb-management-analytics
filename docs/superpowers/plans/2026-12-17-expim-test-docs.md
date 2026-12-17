# Три документа тестового задания EXPIM — план реализации

> **Для агентов:** ОБЯЗАТЕЛЬНЫЙ SUB-SKILL: используй `superpowers:subagent-driven-development` или `superpowers:executing-plans`, чтобы выполнить план по задачам. Шаги отмечай чекбоксами (`- [ ]`).

**Goal:** Создать три русскоязычных Markdown-документа по тестовому заданию EXPIM (архитектура и данные, спецификация прототипа, развитие и эксплуатация) и экспортировать каждый в DOCX и PDF в `docs/export/`.

**Architecture:** Markdown — источник истины; Mermaid-диаграммы и SQL-блоки остаются текстом. Отдельный Node-скрипт рендерит Mermaid в изображения, собирает HTML, затем Chromium печатает PDF, а LibreOffice конвертирует HTML в DOCX.

**Tech Stack:** Markdown, Mermaid, SQL (PostgreSQL DDL в документе 1, SQLite DDL/запрос в документе 2), Node.js 24, `marked`, `@mermaid-js/mermaid-cli`, Chromium (`/snap/bin/chromium`), LibreOffice (`soffice`).

**Spec:** `docs/superpowers/specs/2026-12-17-expim-test-docs-design.md`

## Global Constraints

- Язык документов — русский; технические идентификаторы и код — на английском.
- В workspace создаются только три документа и их экспорт; код прототипа, `seed.json`, тесты и README прототипа сейчас не создаются — в документе 2 они описаны как требования/образцы для будущей реализации.
- Точные пути исходников: `docs/01-architecture-and-data.md`, `docs/02-prototype-specification.md`, `docs/03-evolution-and-operations.md`.
- Точные пути экспорта: `docs/export/01-architecture-and-data.docx`, `docs/export/01-architecture-and-data.pdf`, `docs/export/02-prototype-specification.docx`, `docs/export/02-prototype-specification.pdf`, `docs/export/03-evolution-and-operations.docx`, `docs/export/03-evolution-and-operations.pdf`.
- Единые имена сущностей: `product`, `marketplace_listing`, `receipt`, `receipt_line`, `stock_lot`, `sale`, `sale_line`, `return`, `return_line`, `expense`, `fifo_allocation`, `stock_movement`, `financial_operation`, `raw_payload`, `sync_run`. В прототипе — упрощённое подмножество: `products`, `receipts`, `stock_lots`, `sales`, `sale_lines`, `expenses`, `fifo_allocations` + обязательная таблица соответствия документу 1.
- В прототипе суммы в БД и API — целые копейки, в UI — рубли; маржинальность округляется до 2 знаков.
- Стек прототипа: Node.js 24 LTS, TypeScript, Next.js App Router, `better-sqlite3`, Ant Design (`antd`, `@ant-design/nextjs-registry`, `ConfigProvider` с `ruRU`, `dayjs`), Zod, Vitest; деплой — Render Free web service.
- Прототип не реализует возвраты; модель и документ 1 предусматривают их расширение.
- Рабочая папка не является git-репозиторием: шаги commit не выполняем, если пользователь отдельно не попросит `git init`.

## Review Focus

- Факты расходятся между документами: имена сущностей, формулы, сроки устаревания API или числа в примерах — проверять grep-сверкой в задаче 5.
- Ошибка в ожидаемых расчётах ТЗ: выручка 6900 ₽, себестоимость 4000 ₽, расходы 1290 ₽, прибыль 1610 ₽, маржа 23,33%, остатки 2800 ₽ — проверять по всем трём документам и в SQL-проверке.
- Устаревшие или выдуманные эндпоинты Ozon/WB: использовать только проверенные в дизайне методы и даты (`/v3/finance/transaction/list` до 06.07.2026; `/api/v5/supplier/reportDetailByPeriod` устарел; `/api/finance/v1/sales-reports/detailed` — актуальный WB) — проверять grep.
- SQL-запрос отчётности в документе 2 синтаксически неверен или даёт другие цифры — проверять исполнением на SQLite.
- Экспорт теряет диаграммы/таблицы или падает на Mermaid — проверять наличие изображений, страниц/текста и сигнатуры DOCX/PDF.

---

## Структура файлов

- Create: `docs/01-architecture-and-data.md` — документ задания 1.
- Create: `docs/02-prototype-specification.md` — спецификация прототипа (задание 2).
- Create: `docs/03-evolution-and-operations.md` — ответы задания 3.
- Create: `tools/docs-export/package.json` — зависимости экспорта (`marked`).
- Create: `tools/docs-export/puppeteer-config.json` — конфиг Chromium для mermaid-cli.
- Create: `tools/docs-export/export-docs.mjs` — рендер Mermaid, HTML, PDF, DOCX.
- Create: `tools/docs-export/check-docs.mjs` — проверка обязательных разделов/фактов и SQL-запроса.
- Create: `docs/export/assets/*` — отрендеренные диаграммы (генерируются).
- Create: `docs/export/*.html`, `docs/export/*.docx`, `docs/export/*.pdf` — результаты экспорта (генерируются).

---

### Task 1: Документ 1 — архитектура и структура данных

**Files:**
- Create: `docs/01-architecture-and-data.md`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-12-17-expim-test-docs-design.md`
- Produces: канонические имена сущностей, правила FIFO/пересчёта, факты интеграций Ozon/WB для задач 2–3.

- [ ] **Step 1: Написать документ с обязательными разделами**

Создать `docs/01-architecture-and-data.md` с заголовками:
`# Задание 1. Архитектура и структура данных`, `## 1. Цели и границы`, `## 2. Архитектура системы`, `## 3. Доменная модель и сущности`, `## 4. Структура базы данных`, `## 5. Связь поступлений, товаров, продаж и финансов`, `## 6. Интеграция с API Ozon и Wildberries`, `## 7. Расширяемость`, `## 8. Обоснование технических решений`.

Содержание:
- Контекстная/компонентная Mermaid-схема: коннекторы Ozon/WB → staging `raw_payload`/`sync_run` → нормализация в доменные схемы `catalog`, `inventory`, `sales`, `finance`, `reporting`.
- Таблица сущностей с назначением и связями; Mermaid ER-диаграмма ключевых таблиц.
- PostgreSQL DDL для `products`, `marketplace_listings`, `receipts`, `receipt_lines`, `stock_lots`, `stock_movements`, `sales`, `sale_lines`, `returns`, `return_lines`, `expenses`, `fifo_allocations`, `financial_operations`, `raw_payloads`, `sync_runs`; PK/FK, уникальные ключи идемпотентности, индексы по датам/товарам/площадкам.
- `marketplace_listings` хранит `marketplace`, `account_id`, `external_id`, `external_sku`, `offer_id/vendor_code/barcode/nm_id` в JSONB или отдельных полях с уникальностью по площадке/аккаунту/внешнему ID.
- FIFO: списание по дате продажи из самых ранних партий; пример на данных ТЗ (Товар А: 800 + 1000 = 1800 ₽, затем 1000 ₽; возврат восстанавливает себестоимость по исходному списанию); при backdated-операциях пересчёт от минимальной затронутой даты в транзакции, сырые события неизменяемы, производные слои пересчитываемы.
- Таблица интеграций Ozon vs WB с проверенными фактами:
  - Ozon: `POST https://api-seller.ozon.ru`, заголовки `Client-Id` + `Api-Key`, лимит 50 запросов/сек; `/v3/product/list`, `/v4/product/info/stocks`, отправления FBO/FBS, `/v1/returns/list`, `/v2/finance/realization`; `/v3/finance/transaction/list` устаревает 06.07.2026, замена — `/v1/finance/accrual/*`.
  - WB: домены `content-api`, `marketplace-api`, `statistics-api`, `finance-api`, `seller-analytics-api`; заголовок `Authorization`; `/api/v1/supplier/sales` и `/api/v1/supplier/orders` предварительные, лимит 1 запрос/мин; `/api/finance/v1/sales-reports/detailed` — детализации к отчётам реализации; `/api/v5/supplier/reportDetailByPeriod` устарел; лимиты 1 запрос/мин на многие методы.
- Механизм синхронизации: очередь по аккаунту/методу, backoff на 429/5xx, идемпотентность по внешнему ID/хэшу, сверка периодов, карантин расхождений, webhooks Ozon как дополнение к polling.
- Расширяемость: модульный монолит, границы доменов, outbox/события, коннекторы-адаптеры, единый внутренний ID товара; новые модули (закупки, WMS, финансы, ИИ) используют те же сущности.

- [ ] **Step 2: Проверить структуру и ключевые факты**

Run:
```bash
grep -E '^## ' docs/01-architecture-and-data.md
grep -c '```mermaid' docs/01-architecture-and-data.md
grep -E 'v3/finance/transaction/list|v1/finance/accrual|sales-reports/detailed|reportDetailByPeriod|50 запросов' docs/01-architecture-and-data.md
```
Expected: все 8 разделов присутствуют; Mermaid-блоков ≥ 2; grep находит все перечисленные методы/лимиты.

---

### Task 2: Документ 2 — спецификация прототипа

**Files:**
- Create: `docs/02-prototype-specification.md`

**Interfaces:**
- Consumes: канонические имена и правила из задачи 1, дизайн-документ.
- Produces: точные таблицы/поля/эндпоинты/расчёты для реализации, эталонный SQL-запрос для проверки в задаче 4.

- [ ] **Step 1: Написать документ с обязательными разделами**

Создать `docs/02-prototype-specification.md` с заголовками:
`# Задание 2. Спецификация прототипа управленческой аналитики`, `## 1. Цель и границы`, `## 2. Технологический стек и деплой`, `## 3. Структура проекта`, `## 4. Модель данных`, `## 5. Бизнес-правила и расчёты`, `## 6. Тестовые данные`, `## 7. Ожидаемые результаты`, `## 8. Интерфейс руководителя`, `## 9. API`, `## 10. SQL-запрос для отчётности`, `## 11. Автотесты`, `## 12. Критерии приёмки и запуск`, `## 13. Ограничения и развитие`.

Содержание:
- Стек: Node.js 24 LTS, TypeScript, Next.js App Router, `better-sqlite3`, Ant Design (`antd`, `@ant-design/nextjs-registry`, `ConfigProvider` + `ruRU`, `dayjs`), Zod, Vitest + React Testing Library; графики `@ant-design/charts`/inline SVG.
- Деплой: Render Free web service, build `npm ci && npm run build`, start `npm start` (`next start -H 0.0.0.0 -p $PORT`), переменные `PORT`/`HOST`; `next build` не зависит от БД, страницы/Route Handlers с БД — `force-dynamic`; при старте/первом запросе создаётся схема и seed при пустой БД; `POST /api/reset`; ограничения Render: сон 15 минут, пробуждение ~1 минута, эфемерный диск.
- Структура проекта: `app/`, `app/api/**/route.ts`, `components/`, `lib/db.ts`, `lib/accounting.ts`, `lib/schema.sql`, `data/seed.json`, `data/app.db` в `.gitignore`, тесты, `README.md`.
- SQLite DDL для `products`, `receipts`, `stock_lots`, `sales`, `sale_lines`, `expenses`, `fifo_allocations`; Mermaid ER; таблица соответствия сущностям документа 1; суммы в целых копейках.
- Правила: FIFO по дате, при равной дате поступление раньше продажи, tie-break по `id`; недостаток остатка → 422 без частичной записи; полный пересчёт в одной транзакции после добавления поступления/продажи; формулы выручки/себестоимости/расходов/прибыли/маржи (при выручке 0 — «—»); фильтр периода по дате продажи, остатки на конец периода; возвраты не реализуются.
- Тестовые данные из ТЗ (даты 01.12–07.12, товары А/Б, Ozon/WB, суммы в рублях) и ожидаемые результаты в рублях и копейках:
  - FIFO А: Ozon 2 шт = 1800 ₽ (800 + 1000), WB 1 шт = 1000 ₽, остаток 1000 ₽; Б: 2 шт = 1200 ₽, остаток 1800 ₽.
  - Итого: выручка 6900 ₽ (690000 коп.), себестоимость 4000 ₽ (400000), расходы 1290 ₽ (129000), прибыль 1610 ₽ (161000), маржа 23,33%, остатки 2800 ₽ (280000).
  - По товарам: А — 4500/2800/850/850/18,89%; Б — 2400/1200/440/760/31,67%.
  - По площадкам: Ozon — 5400/3000/990/1410/26,11%; WB — 1500/1000/300/200/13,33%.
- Интерфейс на Ant Design: `Layout`/`Header`, `DatePicker.RangePicker`, `Card`+`Statistic` для KPI, `Tabs` («Обзор», «Товары», «Маркетплейсы», «Операции», «Остатки»), `Table` с `expandable`, формы в `Modal`/`Drawer`, `message`/`Alert`; описать состав экранов и что видит руководитель.
- API: `GET /api/dashboard?from=&to=`, `GET /api/products?from=&to=`, `GET /api/marketplaces?from=&to=`, `GET /api/receipts`, `GET /api/sales`, `GET /api/stock?date=`, `GET /api/sales/:id/details`, `POST /api/receipts`, `POST /api/sales`, `POST /api/reset`; для каждого — назначение, параметры/DTO, пример ответа, коды ошибок 400/404/422.
- SQL-запрос для отчётности: один исполняемый запрос SQLite (сводка по товарам/площадкам с периодом, join `sales`/`sale_lines`/`fifo_allocations`/`expenses`) в блоке ```sql с пометкой `-- sqlite-report`, плюс пояснение, что он используется в отчётности.
- Автотесты (минимум 3, описать 5–6 сценариев): FIFO через несколько партий; пересчёт при backdated-поступлении; 422 при недостатке остатка; метрики и фильтр периода; агрегация по товару/площадке; API-сценарий добавления продажи и пересчёта.
- Критерии приёмки и инструкция запуска/деплоя, ограничения и направление развития.

- [ ] **Step 2: Проверить структуру, числа и наличие SQL**

Run:
```bash
grep -E '^## ' docs/02-prototype-specification.md
grep -E '6900|690000|1290|1610|23,33|18,89|31,67|26,11|13,33' docs/02-prototype-specification.md
grep -c '^-- sqlite-report' docs/02-prototype-specification.md
grep -E 'Next.js|better-sqlite3|Ant Design|@ant-design/nextjs-registry|Render|force-dynamic' docs/02-prototype-specification.md
```
Expected: все 13 разделов; все ожидаемые числа встречаются; `-- sqlite-report` найден; стек/деплой упомянуты.

---

### Task 3: Документ 3 — развитие системы и эксплуатация

**Files:**
- Create: `docs/03-evolution-and-operations.md`

**Interfaces:**
- Consumes: факты интеграций из задачи 1, решения по стеку/деплою из задачи 2 и дизайн-документ.
- Produces: ответы по 5 блокам ТЗ для сдачи.

- [ ] **Step 1: Написать документ с пятью обязательными разделами**

Создать `docs/03-evolution-and-operations.md` с заголовками:
`# Задание 3. Развитие системы и эксплуатация`, `## 1. Интеграции`, `## 2. Производительность`, `## 3. Стабильность`, `## 4. Работа с ИИ`, `## 5. Самостоятельная постановка задач`.

Содержание:
- Интеграции: планировщик/очередь по коннекторам, идемпотентность по внешнему ключу/хэшу, backdated-изменения (пересчёт затронутых периодов, версионирование), контроль полноты (сверка сумм/количеств/периодов, алерты, карантин), лимиты Ozon/WB и backoff, Ozon webhooks + polling.
- Производительность: диагностика 40-секундного отчёта (замер этапов, `EXPLAIN ANALYZE`, планы запросов, отсутствие индексов, N+1, пересчёт FIFO на лету, объём данных) и решения (индексы, материализованные витрины/снапшоты, инкрементальный пересчёт, кэш, пагинация, предрасчёт агрегатов, вынос тяжёлых отчётов в фоновые задания).
- Стабильность: тесты (unit для FIFO/финансов, integration для API, e2e для ключевых сценариев), CI/CD-проверки (lint, typecheck, тесты, миграции, smoke), стратегия деплоя/миграций, canary/rollback, бэкапы/восстановление, финансовые инварианты и сверка после релиза.
- Работа с ИИ: только факты сессии — OpenCode (агентный режим), skill `brainstorming`/`writing-plans`, веб-поиск и загрузка документации/OpenAPI Ozon и WB, изучение конкурентов; самостоятельные решения (модульный монолит PostgreSQL/SQLite, полный пересчёт FIFO в прототипе, отказ от возвратов в прототипе, упрощённая модель с таблицей соответствия, Next.js + Render Free + SQLite + Ant Design по выбору пользователя); найденные и исправленные ловушки (устаревающие `/v3/finance/transaction/list` и `/api/v5/supplier/reportDetailByPeriod`, разница оперативных и финансовых отчётов WB, backdated-пересчёт FIFO, неоднозначности объёма кода/схемы на проверке дизайна, платность Docker Spaces на HF).
- Самостоятельная постановка задач: минимум 4 улучшения с практической ценностью — возвраты/отмены и обратный FIFO; налоги и распределение общехозяйственных расходов; закрытие периода и сверка с отчётами площадок; многоканальный учёт партий/складов/транзита; роли/аудит; связка с закупками/поставками и ИИ-ассистентом.

- [ ] **Step 2: Проверить структуру и полноту**

Run:
```bash
grep -E '^## ' docs/03-evolution-and-operations.md
grep -E 'OpenCode|brainstorming|writing-plans|transaction/list|reportDetailByPeriod' docs/03-evolution-and-operations.md
```
Expected: 5 разделов присутствуют; ключевые факты про ИИ и API найдены.

---

### Task 4: Проверка SQL, рендер диаграмм и экспорт в DOCX/PDF

**Files:**
- Create: `tools/docs-export/package.json`
- Create: `tools/docs-export/puppeteer-config.json`
- Create: `tools/docs-export/export-docs.mjs`
- Create: `tools/docs-export/check-docs.mjs`
- Create (generated): `docs/export/assets/*`, `docs/export/*.html`, `docs/export/*.docx`, `docs/export/*.pdf`

**Interfaces:**
- Consumes: три Markdown-документа из задач 1–3.
- Produces: проверочный скрипт и готовые файлы экспорта.

- [ ] **Step 1: Создать `tools/docs-export/package.json` и конфиг Chromium**

`package.json`: `{"private":true,"type":"module","scripts":{"export":"node export-docs.mjs","check":"node check-docs.mjs"},"dependencies":{"marked":"^15.0.0"}}` (допустима актуальная совместимая версия `marked`, зафиксировать после `npm install`).
`puppeteer-config.json`: `{"executablePath":"/snap/bin/chromium","args":["--no-sandbox","--disable-setuid-sandbox"]}`.
Установить зависимость: `npm install --prefix tools/docs-export`.

- [ ] **Step 2: Написать `tools/docs-export/check-docs.mjs` и сначала убедиться, что проверки осмысленны**

Скрипт должен:
1. Проверять наличие всех трёх `.md` и обязательных заголовков из задач 1–3.
2. Проверять ключевые числа/факты: `6900`, `4000`, `1290`, `1610`, `23,33`, `2800`; методы/даты API; `Ant Design`, `Render`, `Next.js`, `better-sqlite3`.
3. Извлекать из `docs/02-prototype-specification.md` блок с первой строкой `-- sqlite-report`, извлекать DDL-блок SQLite (блок ```sql с `CREATE TABLE`), выполнять их через `node:sqlite` (`DatabaseSync(':memory:')`), вставлять минимальные тестовые строки (товары, поступления/партии, продажи, расходы, FIFO-списания, соответствующие данным ТЗ) и проверять, что запрос возвращает по товарам/площадкам ожидаемые суммы (выручка/себестоимость/расходы/прибыль в копейках: A 450000/280000/85000/85000, B 240000/120000/44000/76000; итог 690000/400000/129000/161000; Ozon 540000/300000/99000/141000; WB 150000/100000/30000/20000).
4. Завершаться кодом 0 при успехе и печатать `CHECK OK`; при ошибке — перечислять несоответствия и выходить с кодом 1.

Run: `node tools/docs-export/check-docs.mjs` — до написания скрипта команда падает; после реализации скрипта и документов должна печатать `CHECK OK`.

- [ ] **Step 3: Реализовать `tools/docs-export/export-docs.mjs`**

Скрипт:
1. Для каждого из трёх документов читает Markdown, находит блоки ```mermaid, сохраняет исходники в `docs/export/assets/<doc>-diagram-<n>.mmd` и рендерит PNG в `docs/export/assets/<doc>-diagram-<n>.png` через `npx -y @mermaid-js/mermaid-cli -i ... -o ... -p tools/docs-export/puppeteer-config.json -w 1400 -b white`; при ошибке рендера — падает с понятным сообщением и ненулевым кодом.
2. Заменяет Mermaid-блоки в Markdown на HTML-вставку `<figure><img src="assets/...png"><figcaption>...</figcaption></figure>`.
3. Рендерит Markdown в HTML через `marked` (GFM-таблицы включены), оборачивает в HTML5 с `<meta charset="utf-8">`, `lang="ru"`, встроенным CSS (шрифт без засечек, таблицы с рамками, `pre` с переносом, `@page` для PDF), пишет `docs/export/<name>.html`.
4. PDF: `chromium --headless --no-sandbox --disable-gpu --print-to-pdf=docs/export/<name>.pdf file://<abs путь к html>`.
5. DOCX: `soffice --headless --convert-to docx --outdir docs/export docs/export/<name>.html` (результат переименовывается/проверяется как `<name>.docx`).
6. При необходимости повторяет для всех трёх файлов; в конце печатает список созданных файлов.

Run: `npm run export --prefix tools/docs-export`.
Expected: код 0; файлы `docs/export/01-architecture-and-data.{docx,pdf,html}`, `02-prototype-specification.{docx,pdf,html}`, `03-evolution-and-operations.{docx,pdf,html}` и PNG диаграмм существуют.

- [ ] **Step 4: Проверить экспорт**

Run:
```bash
node tools/docs-export/check-docs.mjs
ls -lh docs/export
file docs/export/*.pdf docs/export/*.docx
unzip -p docs/export/02-prototype-specification.docx word/document.xml | grep -o 'Товар А' | head -1
```
Expected: `CHECK OK`; все 6 файлов экспорта ненулевого размера; `file` подтверждает PDF и Microsoft Word 2007+; в DOCX найден текст документа; в HTML нет необработанных блоков ```mermaid.

---

### Task 5: Финальная сверка и устранение расхождений

**Files:**
- Modify: `docs/01-architecture-and-data.md`, `docs/02-prototype-specification.md`, `docs/03-evolution-and-operations.md` (только при найденных расхождениях)
- Modify: `docs/export/*` (перегенерировать после правок)

**Interfaces:**
- Consumes: все документы и результаты задачи 4.
- Produces: финальный согласованный комплект исходников и экспорта.

- [ ] **Step 1: Сверить терминологию и числа**

Run:
```bash
grep -nE 'product|marketplace_listing|stock_lot|fifo_allocation|financial_operation|raw_payload|sync_run' docs/01-architecture-and-data.md | head -20
grep -nE 'products|marketplace_listings|stock_lots|fifo_allocations' docs/02-prototype-specification.md | head -20
grep -nE '6900|4000|1290|1610|23,33|2800' docs/01-architecture-and-data.md docs/02-prototype-specification.md docs/03-evolution-and-operations.md
```
Expected: нет противоречий в именах; в документе 2 явно есть таблица соответствия упрощённых таблиц сущностям документа 1; все ожидаемые числа совпадают.

- [ ] **Step 2: Проверить отсутствие заглушек и выполнить финальную проверку**

Run:
```bash
grep -rnE 'TBD|TODO|FIXME|заглушк' docs/01-architecture-and-data.md docs/02-prototype-specification.md docs/03-evolution-and-operations.md || true
node tools/docs-export/check-docs.mjs
```
Expected: заглушек нет; `CHECK OK`.

- [ ] **Step 3: При правках перегенерировать экспорт и проверить**

Run: `npm run export --prefix tools/docs-export && node tools/docs-export/check-docs.mjs`
Expected: экспорт обновлён, `CHECK OK`.
