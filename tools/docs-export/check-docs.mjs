import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const docsDir = path.join(root, 'docs');

const DOCS = [
  {
    file: '01-architecture-and-data.md',
    title: '# Задание 1. Архитектура и структура данных',
    headings: [
      '## 1. Цели и границы',
      '## 2. Архитектура системы',
      '## 3. Доменная модель и сущности',
      '## 4. Структура базы данных',
      '## 5. Связь поступлений, товаров, продаж и финансов',
      '## 6. Интеграция с API Ozon и Wildberries',
      '## 7. Расширяемость',
      '## 8. Обоснование технических решений',
    ],
    facts: [
      '/v3/finance/transaction/list',
      '06.07.2026',
      '/v1/finance/accrual',
      '/api/v5/supplier/reportDetailByPeriod',
      '/api/finance/v1/sales-reports/detailed',
      '/v3/product/list',
      '/v4/product/info/stocks',
      '/v1/returns/list',
      '/v2/finance/realization',
      '/api/v1/supplier/sales',
      '/api/v1/supplier/orders',
      '50 запросов',
    ],
    minMermaid: 2,
  },
  {
    file: '02-prototype-specification.md',
    title: '# Задание 2. Спецификация прототипа управленческой аналитики',
    headings: [
      '## 1. Цель и границы',
      '## 2. Технологический стек и деплой',
      '## 3. Структура проекта',
      '## 4. Модель данных',
      '## 5. Бизнес-правила и расчёты',
      '## 6. Тестовые данные',
      '## 7. Ожидаемые результаты',
      '## 8. Интерфейс руководителя',
      '## 9. API',
      '## 10. SQL-запрос для отчётности',
      '## 11. Автотесты',
      '## 12. Критерии приёмки и запуск',
      '## 13. Ограничения и развитие',
    ],
    facts: [
      '/v3/finance/transaction/list',
      '06.07.2026',
      '/api/v5/supplier/reportDetailByPeriod',
      '/api/finance/v1/sales-reports/detailed',
      'Ant Design',
      'Render',
      'Next.js',
      'better-sqlite3',
      '@ant-design/nextjs-registry',
      'force-dynamic',
    ],
    minMermaid: 1,
  },
  {
    file: '03-evolution-and-operations.md',
    title: '# Задание 3. Развитие системы и эксплуатация',
    headings: [
      '## 1. Интеграции',
      '## 2. Производительность',
      '## 3. Стабильность',
      '## 4. Работа с ИИ',
      '## 5. Самостоятельная постановка задач',
    ],
    facts: [
      '/v3/product/list',
      '/v4/product/info/stocks',
      '/v1/returns/list',
      '/v2/finance/realization',
      '/api/v1/supplier/sales',
      '/api/v1/supplier/orders',
      '/v1/finance/accrual',
      '/api/finance/v1/sales-reports/detailed',
      '50 запросов',
      'OpenCode',
      'brainstorming',
      'writing-plans',
      'Superpowers',
    ],
    keyNumbers: [],
    minMermaid: 0,
  },
];

const KEY_NUMBERS = ['6900', '4000', '1290', '1610', '23,33', '2800'];

const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

function extractCodeBlocks(markdown, fileName = 'документ') {
  const lines = markdown.split(/\r?\n/);
  const blocks = [];
  let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!current) {
      const match = line.match(/^[ \t]{0,3}```[ \t]*([\w-]*)[ \t]*$/);
      if (match) {
        current = { lang: match[1].toLowerCase(), startLine: i + 1, lines: [] };
      }
    } else if (/^[ \t]{0,3}```[ \t]*$/.test(line)) {
      blocks.push({
        lang: current.lang,
        startLine: current.startLine,
        content: current.lines.join('\n'),
      });
      current = null;
    } else {
      current.lines.push(line);
    }
  }
  if (current) {
    errors.push(
      `docs/${fileName}: незакрытый блок кода, начатый на строке ${current.startLine}`,
    );
  }
  return blocks;
}

const docTexts = new Map();

for (const doc of DOCS) {
  const filePath = path.join(docsDir, doc.file);
  if (!fs.existsSync(filePath)) {
    errors.push(`Отсутствует обязательный документ: docs/${doc.file}`);
    continue;
  }
  const text = fs.readFileSync(filePath, 'utf8');
  docTexts.set(doc.file, text);
  const lines = text.split(/\r?\n/).map((line) => line.trim());

  check(lines.includes(doc.title.trim()), `docs/${doc.file}: нет заголовка "${doc.title}"`);
  for (const heading of doc.headings) {
    check(lines.includes(heading), `docs/${doc.file}: нет обязательного раздела "${heading}"`);
  }

  for (const number of doc.keyNumbers ?? KEY_NUMBERS) {
    check(text.includes(number), `docs/${doc.file}: не найдено ключевое число "${number}"`);
  }
  for (const fact of doc.facts) {
    check(text.includes(fact), `docs/${doc.file}: не найден обязательный факт "${fact}"`);
  }

  const mermaidBlocks = extractCodeBlocks(text, doc.file).filter((block) => block.lang === 'mermaid');
  check(
    mermaidBlocks.length >= doc.minMermaid,
    `docs/${doc.file}: Mermaid-блоков ${mermaidBlocks.length}, ожидалось не менее ${doc.minMermaid}`,
  );
}

// Проверка SQLite DDL, seed-данных и эталонного отчётного запроса из документа 2.
const doc2Text = docTexts.get('02-prototype-specification.md');
if (doc2Text) {
  const blocks = extractCodeBlocks(doc2Text, '02-prototype-specification.md');
  const sqlBlocks = blocks.filter((block) => block.lang === 'sql');

  const ddlBlocks = sqlBlocks.filter((block) => /\bCREATE\s+TABLE\b/i.test(block.content));
  const reportBlocks = sqlBlocks.filter((block) => {
    const firstLine = block.content.split(/\r?\n/)[0].trim();
    return firstLine.startsWith('-- sqlite-report');
  });
  const seedBlocks = sqlBlocks.filter((block) => {
    const firstLine = block.content.split(/\r?\n/)[0].trim();
    return (
      /\bINSERT\s+INTO\b/i.test(block.content) && !firstLine.startsWith('-- sqlite-report')
    );
  });

  check(ddlBlocks.length >= 1, 'docs/02-prototype-specification.md: не найден SQLite DDL-блок с CREATE TABLE');
  check(
    reportBlocks.length === 1,
    `docs/02-prototype-specification.md: ожидался ровно один блок, начинающийся с "-- sqlite-report", найдено ${reportBlocks.length}`,
  );

  if (ddlBlocks.length >= 1 && reportBlocks.length === 1) {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec('PRAGMA foreign_keys = ON;');
      for (const block of ddlBlocks) db.exec(block.content);

      if (seedBlocks.length > 0) {
        for (const block of seedBlocks) db.exec(block.content);
      } else {
        db.exec(`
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
        `);
      }

      const expenseTotalsRow = db
        .prepare(
          `SELECT
             COALESCE(SUM(commission_kop), 0) AS commission_kop,
             COALESCE(SUM(logistics_kop), 0) AS logistics_kop,
             COALESCE(SUM(advertising_kop), 0) AS advertising_kop,
             COALESCE(SUM(commission_kop + logistics_kop + advertising_kop), 0) AS total_kop
           FROM expenses`,
        )
        .get();
      const expectedExpenseTotals = {
        commission_kop: 69000,
        logistics_kop: 27000,
        advertising_kop: 33000,
        total_kop: 129000,
      };
      for (const [field, expectedValue] of Object.entries(expectedExpenseTotals)) {
        check(
          Number(expenseTotalsRow[field]) === expectedValue,
          `Расходы seed: ${field} = ${expenseTotalsRow[field]}, ожидалось ${expectedValue}`,
        );
      }

      const rows = db.prepare(reportBlocks[0].content).all();
      const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
      const requiredColumns = [
        'dimension',
        'product_id',
        'name',
        'revenue_kop',
        'cost_kop',
        'expense_kop',
        'profit_kop',
        'margin_pct',
      ];
      for (const column of requiredColumns) {
        check(columns.includes(column), `SQL-отчёт: отсутствует колонка "${column}"`);
      }
      check(rows.length === 4, `SQL-отчёт: ожидалось 4 строки, получено ${rows.length}`);

      const expected = [
        { dimension: 'product', product_id: 1, name: 'Товар А', revenue_kop: 450000, cost_kop: 280000, expense_kop: 85000, profit_kop: 85000, margin_pct: 18.89 },
        { dimension: 'product', product_id: 2, name: 'Товар Б', revenue_kop: 240000, cost_kop: 120000, expense_kop: 44000, profit_kop: 76000, margin_pct: 31.67 },
        { dimension: 'marketplace', product_id: null, name: 'ozon', revenue_kop: 540000, cost_kop: 300000, expense_kop: 99000, profit_kop: 141000, margin_pct: 26.11 },
        { dimension: 'marketplace', product_id: null, name: 'wb', revenue_kop: 150000, cost_kop: 100000, expense_kop: 30000, profit_kop: 20000, margin_pct: 13.33 },
      ];

      for (const exp of expected) {
        const row = rows.find(
          (candidate) =>
            candidate.dimension === exp.dimension &&
            candidate.name === exp.name &&
            (exp.dimension !== 'product' || candidate.product_id === exp.product_id),
        );
        const label = `${exp.dimension}/${exp.name}`;
        if (!row) {
          errors.push(
            `SQL-отчёт: нет строки ${label}; получены: ${rows
              .map((r) => `${r.dimension}/${r.name}`)
              .join(', ')}`,
          );
          continue;
        }
        if (exp.dimension === 'marketplace') {
          check(row.product_id === null, `SQL-отчёт: ${label}: product_id должен быть NULL, получен ${row.product_id}`);
        } else {
          check(row.product_id === exp.product_id, `SQL-отчёт: ${label}: product_id ${row.product_id}, ожидалось ${exp.product_id}`);
        }
        for (const field of ['revenue_kop', 'cost_kop', 'expense_kop', 'profit_kop']) {
          check(
            Number(row[field]) === exp[field],
            `SQL-отчёт: ${label}.${field} = ${row[field]}, ожидалось ${exp[field]}`,
          );
        }
        check(
          row.margin_pct !== null && Math.abs(Number(row.margin_pct) - exp.margin_pct) < 0.005,
          `SQL-отчёт: ${label}.margin_pct = ${row.margin_pct}, ожидалось ${exp.margin_pct}`,
        );
      }

      const productRows = rows.filter((row) => row.dimension === 'product');
      const marketplaceRows = rows.filter((row) => row.dimension === 'marketplace');
      for (const [label, group] of [
        ['итог по товарам', productRows],
        ['итог по площадкам', marketplaceRows],
      ]) {
        const totals = group.reduce(
          (acc, row) => ({
            revenue_kop: acc.revenue_kop + Number(row.revenue_kop),
            cost_kop: acc.cost_kop + Number(row.cost_kop),
            expense_kop: acc.expense_kop + Number(row.expense_kop),
            profit_kop: acc.profit_kop + Number(row.profit_kop),
          }),
          { revenue_kop: 0, cost_kop: 0, expense_kop: 0, profit_kop: 0 },
        );
        check(totals.revenue_kop === 690000, `SQL-отчёт: ${label} revenue_kop = ${totals.revenue_kop}, ожидалось 690000`);
        check(totals.cost_kop === 400000, `SQL-отчёт: ${label} cost_kop = ${totals.cost_kop}, ожидалось 400000`);
        check(totals.expense_kop === 129000, `SQL-отчёт: ${label} expense_kop = ${totals.expense_kop}, ожидалось 129000`);
        check(totals.profit_kop === 161000, `SQL-отчёт: ${label} profit_kop = ${totals.profit_kop}, ожидалось 161000`);
      }
    } catch (error) {
      errors.push(`SQL-проверка завершилась ошибкой: ${error.message}`);
    } finally {
      db.close();
    }
  }
}

if (errors.length > 0) {
  console.error('CHECK FAILED:');
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}

console.log('CHECK OK');
