import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marked } from 'marked';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '../..');
const docsDir = path.join(root, 'docs');
const exportDir = path.join(docsDir, 'export');
const assetsDir = path.join(exportDir, 'assets');
const puppeteerConfig = path.join(scriptDir, 'puppeteer-config.json');
const npmCache = path.join(scriptDir, '.npm-cache');
const chromium = '/snap/bin/chromium';

const DOCS = [
  { name: '01-architecture-and-data', title: 'Задание 1. Архитектура и структура данных' },
  { name: '02-prototype-specification', title: 'Задание 2. Спецификация прототипа управленческой аналитики' },
  { name: '03-evolution-and-operations', title: 'Задание 3. Развитие системы и эксплуатация' },
];

function run(command, args, { cwd = root, label = command, env = process.env } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`${label}: не удалось запустить команду ${command}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const details = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    throw new Error(
      `${label}: команда завершилась с кодом ${result.status}: ${command} ${args.join(' ')}\n${details}`,
    );
  }
  return result;
}

function assertFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label}: файл не создан: ${path.relative(root, filePath)}`);
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`${label}: файл пустой: ${path.relative(root, filePath)}`);
  }
}

function embedDocxImages(docxPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-export-docx-'));
  try {
    const originalEntries = run('unzip', ['-Z1', docxPath], {
      label: `unzip -Z1 (${path.basename(docxPath)})`,
    })
      .stdout.split(/\r?\n/)
      .filter(Boolean);
    run('unzip', ['-q', docxPath, '-d', tmpDir], { label: `unzip (${path.basename(docxPath)})` });
    const relsPath = path.join(tmpDir, 'word', '_rels', 'document.xml.rels');
    const documentPath = path.join(tmpDir, 'word', 'document.xml');
    const contentTypesPath = path.join(tmpDir, '[Content_Types].xml');
    if (!fs.existsSync(relsPath) || !fs.existsSync(documentPath)) return 0;

    let rels = fs.readFileSync(relsPath, 'utf8');
    let documentXml = fs.readFileSync(documentPath, 'utf8');
    let contentTypes = fs.existsSync(contentTypesPath)
      ? fs.readFileSync(contentTypesPath, 'utf8')
      : '';
    const mediaDir = path.join(tmpDir, 'word', 'media');
    fs.mkdirSync(mediaDir, { recursive: true });

    const embeddedExtensions = new Set();
    let imageIndex = 0;
    const embeddedIds = [];
    const newMediaFiles = [];
    rels = rels.replace(/<Relationship\b[^>]*\/>/g, (tag) => {
      if (!/Type="[^"]*\/image"/.test(tag) || !/TargetMode="External"/.test(tag)) return tag;
      const idMatch = tag.match(/\bId="([^"]+)"/);
      const targetMatch = tag.match(/\bTarget="([^"]+)"/);
      if (!idMatch || !targetMatch) return tag;
      const target = targetMatch[1];
      if (!target.startsWith('file://')) return tag;
      const sourcePath = fileURLToPath(target);
      if (!fs.existsSync(sourcePath)) {
        throw new Error(
          `DOCX (${path.basename(docxPath)}): не найден внешний файл изображения ${sourcePath}`,
        );
      }
      const ext = path.extname(sourcePath).toLowerCase() || '.png';
      imageIndex += 1;
      const mediaName = `image${imageIndex}${ext}`;
      fs.copyFileSync(sourcePath, path.join(mediaDir, mediaName));
      newMediaFiles.push(`word/media/${mediaName}`);
      embeddedExtensions.add(ext);
      embeddedIds.push(idMatch[1]);
      return tag
        .replace(/\bTarget="[^"]+"/, `Target="media/${mediaName}"`)
        .replace(/\s+TargetMode="External"/, '');
    });

    if (imageIndex === 0) return 0;

    for (const id of embeddedIds) {
      documentXml = documentXml.replaceAll(`r:link="${id}"`, `r:embed="${id}"`);
    }

    // Ограничиваем размеры изображений шириной/высотой страницы A4.
    const maxCx = 6_000_000; // ~16,5 см
    const maxCy = 7_800_000; // ~21,6 см
    documentXml = documentXml.replace(/<w:drawing>[\s\S]*?<\/w:drawing>/g, (drawing) => {
      const extentMatch = drawing.match(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/);
      if (!extentMatch) return drawing;
      const cx = Number(extentMatch[1]);
      const cy = Number(extentMatch[2]);
      const scale = Math.min(1, maxCx / cx, maxCy / cy);
      if (scale === 1) return drawing;
      const newCx = Math.round(cx * scale);
      const newCy = Math.round(cy * scale);
      return drawing
        .replace(`<wp:extent cx="${cx}" cy="${cy}"/>`, `<wp:extent cx="${newCx}" cy="${newCy}"/>`)
        .replace(`<a:ext cx="${cx}" cy="${cy}"/>`, `<a:ext cx="${newCx}" cy="${newCy}"/>`);
    });

    const mimeByExtension = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
    };
    for (const ext of embeddedExtensions) {
      const extension = ext.slice(1);
      if (!new RegExp(`<Default\\b[^>]*Extension="${extension}"`, 'i').test(contentTypes)) {
        const mime = mimeByExtension[ext] || 'application/octet-stream';
        const defaultTag = `<Default Extension="${extension}" ContentType="${mime}"/>`;
        contentTypes = contentTypes.includes('</Types>')
          ? contentTypes.replace('</Types>', `${defaultTag}</Types>`)
          : contentTypes;
      }
    }

    fs.writeFileSync(relsPath, rels, 'utf8');
    fs.writeFileSync(documentPath, documentXml, 'utf8');
    if (contentTypes) fs.writeFileSync(contentTypesPath, contentTypes, 'utf8');

    fs.rmSync(docxPath, { force: true });
    const entries = [...originalEntries, ...newMediaFiles];
    run('zip', ['-q', '-X', docxPath, ...entries], {
      cwd: tmpDir,
      label: `zip (${path.basename(docxPath)})`,
    });
    return imageIndex;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function verifyDocxImages(docxPath, expectedImages) {
  const docxLabel = path.basename(docxPath);
  if (expectedImages > 0) {
    const entries = run('unzip', ['-Z1', docxPath], { label: `unzip -Z1 (${docxLabel})` })
      .stdout.split(/\r?\n/)
      .filter(Boolean);
    const mediaEntries = entries.filter(
      (entry) => entry.startsWith('word/media/') && !entry.endsWith('/'),
    );
    if (mediaEntries.length < expectedImages) {
      throw new Error(
        `DOCX (${docxLabel}): в архиве найдено ${mediaEntries.length} файлов word/media/, ожидалось не менее ${expectedImages}`,
      );
    }
  }

  const rels = run('unzip', ['-p', docxPath, 'word/_rels/document.xml.rels'], {
    label: `unzip -p (${docxLabel})`,
  }).stdout;
  const externalImages = (rels.match(/<Relationship\b[^>]*\/>/g) || []).filter(
    (tag) => /Type="[^"]*\/image"/.test(tag) && /TargetMode="External"/.test(tag),
  );
  if (externalImages.length > 0) {
    throw new Error(
      `DOCX (${docxLabel}): осталось ${externalImages.length} внешних image-ссылок (TargetMode="External")`,
    );
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildHtml(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  @page {
    size: A4;
    margin: 18mm 15mm 18mm 15mm;
  }
  html {
    font-family: "DejaVu Sans", "Liberation Sans", Arial, sans-serif;
    font-size: 11pt;
    line-height: 1.45;
    color: #1f2328;
  }
  body {
    max-width: 980px;
    margin: 0 auto;
    padding: 24px;
  }
  h1, h2, h3, h4 {
    line-height: 1.25;
    color: #111827;
    page-break-after: avoid;
  }
  h1 { font-size: 21pt; border-bottom: 2px solid #d0d7de; padding-bottom: 6px; }
  h2 { font-size: 16pt; margin-top: 1.6em; border-bottom: 1px solid #d8dee4; padding-bottom: 4px; }
  h3 { font-size: 13pt; margin-top: 1.3em; }
  h4 { font-size: 11.5pt; margin-top: 1.1em; }
  p { margin: 0.55em 0; }
  ul, ol { margin: 0.5em 0; padding-left: 1.5em; }
  li { margin: 0.2em 0; }
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 0.9em 0;
    font-size: 9.5pt;
  }
  th, td {
    border: 1px solid #9aa4ae;
    padding: 5px 7px;
    text-align: left;
    vertical-align: top;
  }
  th { background: #eef2f6; font-weight: 600; }
  tr { page-break-inside: avoid; }
  code {
    font-family: "DejaVu Sans Mono", "Liberation Mono", Consolas, monospace;
    font-size: 0.88em;
    background: #f3f4f6;
    padding: 1px 3px;
    border-radius: 3px;
    overflow-wrap: anywhere;
  }
  pre {
    background: #f6f8fa;
    border: 1px solid #d0d7de;
    border-radius: 4px;
    padding: 10px 12px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    page-break-inside: avoid;
    font-size: 8.5pt;
    line-height: 1.4;
  }
  pre code {
    background: transparent;
    padding: 0;
    font-size: inherit;
    overflow-wrap: anywhere;
  }
  figure {
    margin: 1.1em 0;
    text-align: center;
    page-break-inside: avoid;
  }
  figure img {
    max-width: 100%;
    max-height: 220mm;
    width: auto;
    height: auto;
    border: 1px solid #e5e7eb;
  }
  figcaption {
    margin-top: 0.4em;
    font-size: 9.5pt;
    color: #4b5563;
  }
  blockquote {
    margin: 0.8em 0;
    padding: 0.4em 0.9em;
    border-left: 4px solid #9ca3af;
    color: #374151;
    background: #f9fafb;
  }
  hr { border: 0; border-top: 1px solid #d0d7de; margin: 1.5em 0; }
  @media print {
    body { max-width: none; padding: 0; }
    a { color: inherit; text-decoration: none; }
  }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

function exportDoc(doc) {
  const mdPath = path.join(docsDir, `${doc.name}.md`);
  if (!fs.existsSync(mdPath)) {
    throw new Error(`Не найден исходный документ: ${path.relative(root, mdPath)}`);
  }
  const markdown = fs.readFileSync(mdPath, 'utf8');

  // Удаляем устаревшие ассеты этого документа.
  const assetPrefix = `${doc.name}-diagram-`;
  for (const entry of fs.readdirSync(assetsDir)) {
    if (
      entry.startsWith(assetPrefix) &&
      (entry.endsWith('.mmd') || entry.endsWith('.png'))
    ) {
      fs.rmSync(path.join(assetsDir, entry), { force: true });
    }
  }

  let diagramIndex = 0;
  const mermaidPattern = /^```mermaid[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;
  const preparedMarkdown = markdown.replace(mermaidPattern, (_block, source) => {
    diagramIndex += 1;
    const baseName = `${doc.name}-diagram-${diagramIndex}`;
    const mmdPath = path.join(assetsDir, `${baseName}.mmd`);
    const pngPath = path.join(assetsDir, `${baseName}.png`);
    fs.writeFileSync(mmdPath, source.endsWith('\n') ? source : `${source}\n`, 'utf8');

    console.log(`[${doc.name}] рендер диаграммы ${diagramIndex}: ${path.relative(root, mmdPath)}`);
    run(
      'npx',
      [
        '-y',
        '@mermaid-js/mermaid-cli',
        '-i',
        mmdPath,
        '-o',
        pngPath,
        '-p',
        puppeteerConfig,
        '--size',
        '1400',
        '-b',
        'white',
      ],
      {
        label: `Mermaid CLI (${baseName})`,
        // Snap Chromium не читает скрытый ~/.npm, поэтому кэш npx держим в workspace.
        env: { ...process.env, NPM_CONFIG_CACHE: npmCache },
      },
    );
    assertFile(pngPath, `Mermaid CLI (${baseName})`);

    return `\n\n<figure><img src="assets/${baseName}.png" alt="Диаграмма ${diagramIndex}"><figcaption>Рисунок ${diagramIndex}. Диаграмма к документу «${escapeHtml(doc.title)}»</figcaption></figure>\n\n`;
  });

  const bodyHtml = marked.parse(preparedMarkdown, { gfm: true, async: false });
  if (bodyHtml.includes('```mermaid')) {
    throw new Error(`[${doc.name}] в HTML остался необработанный блок \`\`\`mermaid`);
  }
  const html = buildHtml(doc.title, bodyHtml);
  const htmlPath = path.join(exportDir, `${doc.name}.html`);
  fs.writeFileSync(htmlPath, html, 'utf8');

  const pdfPath = path.join(exportDir, `${doc.name}.pdf`);
  fs.rmSync(pdfPath, { force: true });
  console.log(`[${doc.name}] PDF: ${path.relative(root, pdfPath)}`);
  run(
    chromium,
    [
      '--headless',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { label: `Chromium PDF (${doc.name})` },
  );
  assertFile(pdfPath, `Chromium PDF (${doc.name})`);

  const docxPath = path.join(exportDir, `${doc.name}.docx`);
  fs.rmSync(docxPath, { force: true });
  console.log(`[${doc.name}] DOCX: ${path.relative(root, docxPath)}`);
  const loProfile = pathToFileURL(path.join('/tmp', `docs-export-lo-profile-${process.pid}`)).href;
  run(
    'soffice',
    [
      `-env:UserInstallation=${loProfile}`,
      '--headless',
      '--infilter=HTML (StarWriter)',
      '--convert-to',
      'docx:MS Word 2007 XML',
      '--outdir',
      exportDir,
      htmlPath,
    ],
    { label: `LibreOffice DOCX (${doc.name})` },
  );

  if (!fs.existsSync(docxPath)) {
    const candidates = fs
      .readdirSync(exportDir)
      .filter(
        (entry) =>
          entry.toLowerCase().endsWith('.docx') &&
          entry.toLowerCase().startsWith(doc.name.toLowerCase()),
      );
    if (candidates.length === 1) {
      fs.renameSync(path.join(exportDir, candidates[0]), docxPath);
    }
  }
  assertFile(docxPath, `LibreOffice DOCX (${doc.name})`);
  const embeddedImages = embedDocxImages(docxPath);
  console.log(`[${doc.name}] встроено изображений в DOCX: ${embeddedImages}`);
  if (diagramIndex > 0 && embeddedImages !== diagramIndex) {
    throw new Error(
      `[${doc.name}] DOCX: встроено изображений ${embeddedImages}, ожидалось ${diagramIndex} (проверьте импорт <img> LibreOffice)`,
    );
  }
  verifyDocxImages(docxPath, diagramIndex);
  assertFile(docxPath, `LibreOffice DOCX (${doc.name})`);

  return {
    source: mdPath,
    html: htmlPath,
    pdf: pdfPath,
    docx: docxPath,
    diagrams: diagramIndex,
  };
}

fs.mkdirSync(assetsDir, { recursive: true });

const results = [];
for (const doc of DOCS) {
  results.push(exportDoc(doc));
}

const created = [];
for (const result of results) {
  const diagramFiles = fs
    .readdirSync(assetsDir)
    .filter((entry) => entry.startsWith(`${path.basename(result.source, '.md')}-diagram-`))
    .sort();
  for (const entry of diagramFiles) created.push(path.join(assetsDir, entry));
  created.push(result.html, result.pdf, result.docx);
}

console.log('\nСозданные файлы:');
for (const file of created) {
  console.log(` - ${path.relative(root, file)}`);
}
