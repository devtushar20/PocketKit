import type { Tool } from '../types';
import type { CoverageInfo, LangCode, LanguageMeta, PartialLocaleDictionary } from './types';
import { LANGUAGE_MAP, LANGUAGES, isSupportedLang } from './languages';
import en from './locales/en';
import coverageData from './coverage.json';

export { LANGUAGES, isSupportedLang };
export type { LangCode, LanguageMeta, CoverageInfo };

const cache = new Map<LangCode, PartialLocaleDictionary>([['en', en]]);
const missingWarnings = new Set<string>();
let currentLang: LangCode = 'en';
let currentDict: PartialLocaleDictionary = en;

export function getLang(): LangCode {
  return currentLang;
}

export function getLanguageMeta(code: LangCode = currentLang): LanguageMeta {
  return LANGUAGE_MAP.get(code) ?? LANGUAGES[0];
}

export function isRtl(code: LangCode = currentLang): boolean {
  return getLanguageMeta(code).dir === 'rtl';
}

export function getCoverage(code: LangCode): CoverageInfo {
  const map = coverageData as Record<string, CoverageInfo>;
  return map[code] ?? { translated: 0, total: 1, percent: 0, complete: false };
}

export async function setLang(code: LangCode): Promise<void> {
  const meta = getLanguageMeta(code);
  let dict = cache.get(meta.code);
  if (!dict) {
    try {
      const mod = await meta.loader();
      dict = mod.default;
      cache.set(meta.code, dict);
    } catch {
      dict = en;
    }
  }
  currentLang = meta.code;
  currentDict = dict;
  document.documentElement.lang = meta.code;
  document.documentElement.dir = meta.dir;
}

function resolvePluralKey(baseKey: string, count: number): string {
  try {
    const rule = new Intl.PluralRules(currentLang).select(count);
    const candidate = `${baseKey}_${rule}`;
    if (currentDict.ui?.[candidate] !== undefined || en.ui[candidate] !== undefined) return candidate;
  } catch {
    /* ignore */
  }
  const fallback = count === 1 ? `${baseKey}_one` : `${baseKey}_other`;
  if (currentDict.ui?.[fallback] !== undefined || en.ui[fallback] !== undefined) return fallback;
  return baseKey;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const resolvedKey = typeof vars?.count === 'number' ? resolvePluralKey(key, vars.count) : key;
  let str = currentDict.ui?.[resolvedKey];
  if (str === undefined) {
    if (import.meta.env.DEV && currentLang !== 'en') {
      const sig = `${currentLang}:${resolvedKey}`;
      if (!missingWarnings.has(sig)) {
        missingWarnings.add(sig);
        // eslint-disable-next-line no-console
        console.debug(`[i18n] Missing key "${resolvedKey}" in "${currentLang}", using English fallback`);
      }
    }
    str = en.ui[resolvedKey] ?? en.ui[key] ?? key;
  }
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function tTool(tool: Tool): { name: string; description: string; keywords: string[] } {
  const loc = currentDict.tools?.[tool.id];
  const base = en.tools[tool.id];
  const name = loc?.name ?? base?.name ?? tool.name;
  const description = loc?.description ?? base?.description ?? tool.description;
  const kwSet = new Set<string>([
    ...(loc?.keywords ?? []),
    ...(base?.keywords ?? tool.keywords),
  ]);
  return { name, description, keywords: [...kwSet] };
}

export function tCategory(cat: string): string {
  const map: Record<string, string> = {
    All: 'cat.all',
    PDF: 'cat.pdf',
    'Images & Media': 'cat.imagesMedia',
    Images: 'cat.imagesMedia',
    Media: 'cat.imagesMedia',
    Developer: 'cat.developer',
    Data: 'cat.data',
    Text: 'cat.text',
    Business: 'cat.business',
    Security: 'cat.security',
  };
  return map[cat] ? t(map[cat]) : cat;
}

export function formatNumber(n: number, opts?: Intl.NumberFormatOptions): string {
  if (!Number.isFinite(n)) return '—';
  try {
    return n.toLocaleString(currentLang, opts);
  } catch {
    return n.toLocaleString(undefined, opts);
  }
}

export function formatDate(d: Date | number, opts?: Intl.DateTimeFormatOptions): string {
  const date = typeof d === 'number' ? new Date(d) : d;
  try {
    return date.toLocaleString(currentLang, opts);
  } catch {
    return date.toLocaleString(undefined, opts);
  }
}
