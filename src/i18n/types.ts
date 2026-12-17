export type LangCode =
  | 'en'
  | 'hi'
  | 'bn'
  | 'ta'
  | 'te'
  | 'mr'
  | 'gu'
  | 'ur'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'es'
  | 'fr'
  | 'de'
  | 'it'
  | 'pt'
  | 'nl'
  | 'ru'
  | 'zh-CN'
  | 'zh-TW'
  | 'ja'
  | 'ko'
  | 'ar'
  | 'fa'
  | 'tr'
  | 'he'
  | 'id'
  | 'ms'
  | 'th'
  | 'vi'
  | 'fil'
  | 'pl'
  | 'uk'
  | 'el'
  | 'sv'
  | 'da'
  | 'nb';

export interface ToolText {
  name: string;
  description: string;
  keywords?: string[];
}

export interface LocaleDictionary {
  ui: Record<string, string>;
  tools: Record<string, ToolText>;
}

export interface PartialLocaleDictionary {
  ui?: Record<string, string>;
  tools?: Record<string, Partial<ToolText>>;
}

export interface LanguageMeta {
  code: LangCode;
  nativeName: string;
  englishName: string;
  dir: 'ltr' | 'rtl';
  popular?: boolean;
  loader: () => Promise<{ default: PartialLocaleDictionary }>;
}

export interface CoverageInfo {
  translated: number;
  total: number;
  percent: number;
  complete: boolean;
}
