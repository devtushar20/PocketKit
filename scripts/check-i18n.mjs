import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const localesDir = path.join(root, 'src', 'i18n', 'locales');
const languagesFile = path.join(root, 'src', 'i18n', 'languages.ts');
const registryFile = path.join(root, 'src', 'registry.ts');
const coverageFile = path.join(root, 'src', 'i18n', 'coverage.json');

const FULL_REQUIRED = new Set(['en', 'hi', 'es', 'fr', 'de', 'ar', 'ja', 'zh-CN']);

function loadTsModule(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'module', 'require', outputText);
  fn(mod.exports, mod, () => ({}));
  return mod.exports;
}

function getLanguageCodes() {
  const src = fs.readFileSync(languagesFile, 'utf8');
  const codes = [...src.matchAll(/\{\s*code:\s*'([^']+)'/g)].map((m) => m[1]);
  if (codes.length === 0) throw new Error('No language codes found in src/i18n/languages.ts');
  return codes;
}

function getRegistryToolIds() {
  const src = fs.readFileSync(registryFile, 'utf8');
  const clean = src.replace(/^\s*import\s+.*?;?\s*$/gm, '');
  const matches = [...clean.matchAll(/^\s{2}([A-Za-z0-9_]+),?\s*$/gm)].map((m) => m[1]);
  // Fallback: extract exported tool names from imports in registry.ts
  const imports = [...src.matchAll(/import\s*\{\s*([^}]+)\s*\}\s*from\s*'\.\/tools\/[^']+'/g)]
    .flatMap((m) => m[1].split(',').map((s) => s.trim()).filter(Boolean));
  const toolIds = new Set();
  for (const relMatch of src.matchAll(/from\s*'(\.\/tools\/[^']+)'/g)) {
    const toolPath = path.join(root, 'src', relMatch[1].replace(/^\.\//, '') + '.ts');
    const toolSrc = fs.readFileSync(toolPath, 'utf8');
    for (const idMatch of toolSrc.matchAll(/\bid:\s*'([^']+)'/g)) {
      toolIds.add(idMatch[1]);
    }
  }
  if (toolIds.size === 0 && matches.length === 0 && imports.length === 0) {
    throw new Error('Could not discover tool IDs from src/registry.ts');
  }
  return [...toolIds];
}

const en = loadTsModule(path.join(localesDir, 'en.ts')).default;
const enUiKeys = Object.keys(en.ui);
const registryToolIds = getRegistryToolIds();
const enToolIds = Object.keys(en.tools);

let hasFailure = false;

const missingInEnTools = registryToolIds.filter((id) => !en.tools[id] || !en.tools[id].name || !en.tools[id].description);
if (missingInEnTools.length > 0) {
  console.error(`ERROR: en.ts is missing ${missingInEnTools.length} registry tool(s): ${missingInEnTools.join(', ')}`);
  hasFailure = true;
}

// Count 1 per UI key + 2 per tool (name + description)
const totalUnits = enUiKeys.length + enToolIds.length * 2;
const codes = getLanguageCodes();
const coverage = {};
const rows = [];

for (const code of codes) {
  const filePath = path.join(localesDir, `${code}.ts`);
  if (!fs.existsSync(filePath)) {
    console.error(`ERROR: Missing locale file for "${code}": ${filePath}`);
    hasFailure = true;
    coverage[code] = { translated: 0, total: totalUnits, percent: 0, complete: false };
    continue;
  }

  const dict = loadTsModule(filePath).default || {};
  const ui = dict.ui || {};
  const tools = dict.tools || {};

  let translated = 0;
  const missingUi = [];
  for (const key of enUiKeys) {
    const val = ui[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      translated += 1;
    } else {
      missingUi.push(key);
    }
  }

  const missingTools = [];
  for (const id of enToolIds) {
    const t = tools[id];
    const hasName = typeof t?.name === 'string' && t.name.trim().length > 0;
    const hasDesc = typeof t?.description === 'string' && t.description.trim().length > 0;
    if (hasName) translated += 1;
    if (hasDesc) translated += 1;
    if (!hasName || !hasDesc) missingTools.push(id);
  }

  const complete = translated === totalUnits;
  const rawPct = totalUnits === 0 ? 100 : Math.round((translated / totalUnits) * 100);
  const percent = complete ? 100 : Math.min(99, rawPct);

  coverage[code] = { translated, total: totalUnits, percent, complete };
  rows.push({
    code,
    translated,
    total: totalUnits,
    percent: `${percent}%`,
    status: complete ? 'FULL' : 'PARTIAL',
    missingUi: missingUi.length,
    missingTools: missingTools.length,
  });

  if (FULL_REQUIRED.has(code) && !complete) {
    console.error(
      `ERROR: Required complete locale "${code}" is incomplete: missing ${missingUi.length} UI key(s) [${missingUi.slice(0, 5).join(', ')}], ${missingTools.length} tool(s) [${missingTools.slice(0, 5).join(', ')}].`,
    );
    hasFailure = true;
  }
}

// Keep vm reference used only if needed; ensure write succeeds cleanly
void vm;
fs.writeFileSync(coverageFile, JSON.stringify(coverage, null, 2) + '\n', 'utf8');

console.log(`\nPocketkit i18n Coverage (${codes.length} languages, ${enUiKeys.length} UI keys, ${enToolIds.length} tools, ${totalUnits} total units):`);
console.table(rows);

if (hasFailure) {
  process.exit(1);
}
