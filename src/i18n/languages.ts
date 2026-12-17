import type { LanguageMeta, LangCode } from './types';
import en from './locales/en';

export const LANGUAGES: LanguageMeta[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr', popular: true, loader: async () => ({ default: en }) },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr', popular: true, loader: () => import('./locales/hi') },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', dir: 'ltr', loader: () => import('./locales/bn') },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', dir: 'ltr', loader: () => import('./locales/ta') },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', dir: 'ltr', loader: () => import('./locales/te') },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', dir: 'ltr', loader: () => import('./locales/mr') },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', dir: 'ltr', loader: () => import('./locales/gu') },
  { code: 'ur', nativeName: 'اردو', englishName: 'Urdu', dir: 'rtl', loader: () => import('./locales/ur') },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', dir: 'ltr', loader: () => import('./locales/kn') },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam', dir: 'ltr', loader: () => import('./locales/ml') },
  { code: 'pa', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', dir: 'ltr', loader: () => import('./locales/pa') },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr', popular: true, loader: () => import('./locales/es') },
  { code: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr', popular: true, loader: () => import('./locales/fr') },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr', popular: true, loader: () => import('./locales/de') },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', dir: 'ltr', loader: () => import('./locales/it') },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', dir: 'ltr', popular: true, loader: () => import('./locales/pt') },
  { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', dir: 'ltr', loader: () => import('./locales/nl') },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr', popular: true, loader: () => import('./locales/ru') },
  { code: 'zh-CN', nativeName: '简体中文', englishName: 'Chinese (Simplified)', dir: 'ltr', popular: true, loader: () => import('./locales/zh-CN') },
  { code: 'zh-TW', nativeName: '繁體中文', englishName: 'Chinese (Traditional)', dir: 'ltr', loader: () => import('./locales/zh-TW') },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr', popular: true, loader: () => import('./locales/ja') },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', dir: 'ltr', popular: true, loader: () => import('./locales/ko') },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl', popular: true, loader: () => import('./locales/ar') },
  { code: 'fa', nativeName: 'فارسی', englishName: 'Persian', dir: 'rtl', loader: () => import('./locales/fa') },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr', loader: () => import('./locales/tr') },
  { code: 'he', nativeName: 'עברית', englishName: 'Hebrew', dir: 'rtl', loader: () => import('./locales/he') },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', dir: 'ltr', loader: () => import('./locales/id') },
  { code: 'ms', nativeName: 'Bahasa Melayu', englishName: 'Malay', dir: 'ltr', loader: () => import('./locales/ms') },
  { code: 'th', nativeName: 'ไทย', englishName: 'Thai', dir: 'ltr', loader: () => import('./locales/th') },
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', dir: 'ltr', loader: () => import('./locales/vi') },
  { code: 'fil', nativeName: 'Filipino', englishName: 'Filipino', dir: 'ltr', loader: () => import('./locales/fil') },
  { code: 'pl', nativeName: 'Polski', englishName: 'Polish', dir: 'ltr', loader: () => import('./locales/pl') },
  { code: 'uk', nativeName: 'Українська', englishName: 'Ukrainian', dir: 'ltr', loader: () => import('./locales/uk') },
  { code: 'el', nativeName: 'Ελληνικά', englishName: 'Greek', dir: 'ltr', loader: () => import('./locales/el') },
  { code: 'sv', nativeName: 'Svenska', englishName: 'Swedish', dir: 'ltr', loader: () => import('./locales/sv') },
  { code: 'da', nativeName: 'Dansk', englishName: 'Danish', dir: 'ltr', loader: () => import('./locales/da') },
  { code: 'nb', nativeName: 'Norsk', englishName: 'Norwegian', dir: 'ltr', loader: () => import('./locales/nb') },
];

export const LANGUAGE_MAP = new Map<LangCode, LanguageMeta>(LANGUAGES.map((l) => [l.code, l]));

export function isSupportedLang(code: string): code is LangCode {
  return LANGUAGE_MAP.has(code as LangCode);
}
