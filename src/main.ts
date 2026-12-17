import './style.css';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { tools, getTool } from './registry';
import type { Tool, Category } from './types';
import { clear, formatBytes, h, setPendingFiles } from './ui';
import { initPrivacyMeter, type Meter } from './privacy';
import { icon, toolIcon } from './icons';
import {
  LANGUAGES,
  formatNumber,
  getCoverage,
  getLang,
  getLanguageMeta,
  isSupportedLang,
  setLang,
  t,
  tCategory,
  tTool,
  type LangCode,
} from './i18n';
import {
  GITHUB_SPONSORS_URL,
  buildFooter,
  cupBox,
  homeSponsorStrip,
  isValidHttpUrl,
  matchaButton,
  renderSupportPage,
} from './support';

const APP_NAME = 'Pocketkit';
const FAV_KEY = 'pk:favorites';
const RECENT_KEY = 'pk:recent';
const SUPPORT_DISMISSED_KEY = 'pk:support-dismissed';
const THEME_KEY = 'pk:theme';
const LANG_KEY = 'pk:lang';

// Browser storage can be blocked or throw (private windows, previews), so never rely on it.
function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

const favorites = new Set<string>(load<string[]>(FAV_KEY, []));
let recent: string[] = load<string[]>(RECENT_KEY, []);
type Theme = 'light' | 'dark';
const storedTheme = load<Theme | null>(THEME_KEY, null);
let theme: Theme = storedTheme === 'light' || storedTheme === 'dark'
  ? storedTheme
  : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const storedLangRaw = load<string>(LANG_KEY, 'en');
const initialLang: LangCode = isSupportedLang(storedLangRaw) ? storedLangRaw : 'en';

let supportDismissed: boolean = load<boolean>(SUPPORT_DISMISSED_KEY, false);
let downloadNudgeShown = false;
let activeCategory: DisplayCategory | 'All' = 'All';
let cleanup: (() => void) | void;
let meter: Meter = { calls: 0, bytes: 0 };
let speedInsights: ReturnType<typeof injectSpeedInsights> = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let installEvent: any = null;

type DisplayCategory = 'PDF' | 'Images & Media' | 'Developer' | 'Data' | 'Text' | 'Business' | 'Security';

const CATEGORY_ORDER: DisplayCategory[] = ['PDF', 'Images & Media', 'Developer', 'Data', 'Text', 'Business', 'Security'];
const AI_TOOLS = new Set(['image-caption', 'speech-to-text', 'summarizer']);
const CURATED_QUICK_NAMES = [
  'Merge PDF',
  'Password Generator',
  'JSON Studio',
  'QR Code Generator',
  'Image Resizer',
  'Split PDF',
  'JSON ↔ CSV',
  'Word Counter',
];
const POPULAR_TOOL_IDS = [
  'pdf-merge',
  'pdf-split',
  'image-compress',
  'image-convert',
  'json-studio',
  'qr-generator',
  'password-generator',
  'word-counter',
];
const SIDEBAR_CATEGORIES: { cat: DisplayCategory; slug: string; color: string }[] = [
  { cat: 'PDF', slug: 'pdf', color: '#ef4444' },
  { cat: 'Images & Media', slug: 'images-media', color: '#3b82f6' },
  { cat: 'Developer', slug: 'developer', color: '#8b5cf6' },
  { cat: 'Data', slug: 'data', color: '#22c55e' },
  { cat: 'Text', slug: 'text', color: '#eab308' },
  { cat: 'Business', slug: 'business', color: '#ec4899' },
  { cat: 'Security', slug: 'security', color: '#06b6d4' },
];
const CATEGORY_SLUG_MAP: Record<string, DisplayCategory> = Object.fromEntries(
  SIDEBAR_CATEGORIES.map((c) => [c.slug, c.cat]),
) as Record<string, DisplayCategory>;

const PIPELINES: { title: string; steps: string[] }[] = [
  { title: 'Scan & Optimize PDF', steps: ['images-to-pdf', 'pdf-optimize'] },
  { title: 'Strip Metadata & Compress Photos', steps: ['metadata-remover', 'image-compress', 'image-resize'] },
  { title: 'Combine & Stamp PDF', steps: ['pdf-merge', 'pdf-watermark', 'pdf-page-numbers'] },
];

function displayCategory(cat: Category): DisplayCategory {
  return cat === 'Images' || cat === 'Media' ? 'Images & Media' : cat;
}

const TINT: Record<DisplayCategory, string> = {
  PDF: 'tint-red',
  'Images & Media': 'tint-blue',
  Developer: 'tint-purple',
  Data: 'tint-green',
  Text: 'tint-amber',
  Business: 'tint-pink',
  Security: 'tint-teal',
};

const app = h('div', { class: 'app' });
const mainCol = h('div', { class: 'main-col' });
const topbar = h('header', { class: 'topbar' });
const screen = h('div', { class: 'screen', id: 'screen' });
const pageWrap = h('div', { class: 'page' });
const nav = h('nav', { class: 'sidebar', 'aria-label': 'Main' });
const navBackdrop = h('div', { class: 'nav-backdrop', hidden: true });
let mobileNav: HTMLElement | null = null;
let mobileMoreBackdrop: HTMLElement | null = null;
let mobileMoreOpen = false;
let mobileMoreReturnFocus: HTMLElement | null = null;
let navOpen = false;
let activeNavKey = 'home';

function refreshSidebarCounts() {
  const favEl = nav.querySelector<HTMLElement>('[data-nav-count="saved"]');
  if (favEl) favEl.textContent = formatNumber(favorites.size);
  const recEl = nav.querySelector<HTMLElement>('[data-nav-count="recent"]');
  if (recEl) recEl.textContent = formatNumber(recent.length);
}

function toggleFav(id: string) {
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  save(FAV_KEY, [...favorites]);
  refreshSidebarCounts();
}

function pushRecent(id: string) {
  recent = [id, ...recent.filter((r) => r !== id)].slice(0, 12);
  save(RECENT_KEY, recent);
  refreshSidebarCounts();
}

function matches(tool: Tool, q: string): boolean {
  if (!q) return true;
  const loc = tTool(tool);
  const dc = displayCategory(tool.category);
  const hay = `${loc.name} ${loc.description} ${tool.name} ${tool.description} ${dc} ${tCategory(dc)} ${loc.keywords.join(' ')}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

function meterText(): string {
  return meter.calls === 0
    ? t('privacy.zeroBytes')
    : t('privacy.meterWarn', { count: meter.calls, bytes: formatBytes(meter.bytes) });
}

function refreshMeter() {
  document.querySelectorAll<HTMLElement>('.meter-text').forEach((el) => (el.textContent = meterText()));
  document.querySelectorAll<HTMLElement>('.meter-pill, .privacy-card').forEach((el) => el.classList.toggle('warn', meter.calls > 0));
}

function meterPill(): HTMLElement {
  const pill = h('a', { class: `meter-pill${meter.calls > 0 ? ' warn' : ''}`, href: '#/privacy', title: t('privacy.meterTooltip') },
    h('span', { class: 'dot' }),
    h('span', { class: 'meter-text' }, meterText()),
  );
  return pill;
}

function categoryCount(cat: DisplayCategory | 'All'): number {
  return cat === 'All' ? tools.length : tools.filter((t) => displayCategory(t.category) === cat).length;
}

function curateQuickTools(): Tool[] {
  const savedList = tools.filter((t) => favorites.has(t.id));
  const recentList = recent.map((id) => getTool(id)).filter((t): t is Tool => !!t);
  const curatedList = CURATED_QUICK_NAMES
    .map((name) => tools.find((t) => t.name === name))
    .filter((t): t is Tool => !!t);

  const picked: Tool[] = [];
  const seenIds = new Set<string>();

  const add = (t: Tool) => {
    if (seenIds.has(t.id) || picked.length >= 8) return;
    seenIds.add(t.id);
    picked.push(t);
  };

  savedList.forEach(add);
  recentList.forEach(add);
  curatedList.forEach(add);
  tools.forEach(add);

  return picked;
}

function sectionHead(title: string, linkText?: string, href?: string): HTMLElement {
  return h('div', { class: 'sec-head' }, h('h2', {}, title), linkText && href ? h('a', { href }, linkText) : null);
}

function toolRow(tool: Tool, rerender: () => void): HTMLElement {
  const starred = favorites.has(tool.id);
  const dc = displayCategory(tool.category);
  const loc = tTool(tool);
  return h(
    'div',
    { class: 'trow' },
    h(
      'a',
      { class: 'trow-link', href: `#/tool/${tool.id}` },
      h('div', { class: `tile ${TINT[dc]}`, 'aria-hidden': 'true' }, toolIcon(tool.id)),
      h(
        'div',
        { class: 'trow-text' },
        h('div', { class: 'trow-name' }, loc.name, AI_TOOLS.has(tool.id) ? h('span', { class: 'ai-badge inline' }, t('tool.aiBadge')) : null),
        h('div', { class: 'trow-desc' }, loc.description),
      ),
    ),
    h(
      'button',
      {
        class: `star${starred ? ' on' : ''}`,
        type: 'button',
        'aria-label': starred ? t('tool.unsave', { name: loc.name }) : t('tool.save', { name: loc.name }),
        'aria-pressed': String(starred),
        onClick: () => {
          toggleFav(tool.id);
          rerender();
        },
      },
      starred ? '★' : '☆',
    ),
  );
}

function toolCard(tool: Tool, rerender: () => void): HTMLElement {
  const starred = favorites.has(tool.id);
  const dc = displayCategory(tool.category);
  const loc = tTool(tool);
  return h(
    'article',
    { class: 'tcard' },
    h(
      'div',
      { class: 'tcard-top' },
      h('div', { class: `tcard-tile ${TINT[dc]}`, 'aria-hidden': 'true' }, toolIcon(tool.id)),
      AI_TOOLS.has(tool.id) ? h('span', { class: 'ai-badge' }, t('tool.aiBadge')) : null,
    ),
    h('h3', { class: 'tcard-title' }, h('a', { class: 'tcard-link', href: `#/tool/${tool.id}` }, loc.name)),
    h('p', { class: 'tcard-desc' }, loc.description),
    h(
      'div',
      { class: 'tcard-foot' },
      h('span', { class: 'tcard-dot', 'aria-hidden': 'true', style: `background:${SIDEBAR_CATEGORIES.find((c) => c.cat === dc)?.color ?? 'var(--ink)'}` }),
      h('span', { class: 'tcard-cat' }, tCategory(dc)),
    ),
    h(
      'button',
      {
        class: `star${starred ? ' on' : ''}`,
        type: 'button',
        'aria-label': starred ? t('tool.unsave', { name: loc.name }) : t('tool.save', { name: loc.name }),
        'aria-pressed': String(starred),
        onClick: () => {
          toggleFav(tool.id);
          rerender();
        },
      },
      starred ? '★' : '☆',
    ),
  );
}

function buildCategoryChips(onFilter: () => void): HTMLElement {
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': t('nav.tools') });
  const paintChips = () => {
    clear(chips);
    (['All', ...CATEGORY_ORDER] as (DisplayCategory | 'All')[]).forEach((c) =>
      chips.append(
        h(
          'button',
          {
            class: `chip${c === activeCategory ? ' on' : ''}`,
            type: 'button',
            'aria-pressed': String(c === activeCategory),
            onClick: () => {
              activeCategory = c;
              paintChips();
              onFilter();
            },
          },
          `${tCategory(c)} `,
          h('span', { class: 'chip-count' }, formatNumber(categoryCount(c))),
        ),
      ),
    );
  };
  paintChips();
  return chips;
}

/* ---------- Screens ---------- */

function renderHome() {
  document.title = t('home.title', { app: APP_NAME });
  const last = recent.map((id) => getTool(id)).find((t): t is Tool => !!t);
  const resumeTool = last ?? tools[0];
  const resumeLoc = tTool(resumeTool);
  const featuredTool = getTool('image-compress');
  const featuredLoc = featuredTool ? tTool(featuredTool) : null;

  const mainArea = h('div', {});
  const privacyCard = h(
    'div',
    { class: `privacy-card${meter.calls > 0 ? ' warn' : ''}` },
    h('div', { class: 'privacy-kicker' }, h('span', { class: 'dot' }), t('privacy.kicker')),
    h('div', { class: 'privacy-stat meter-text' }, meterText()),
    h('p', { class: 'privacy-note' }, t('privacy.cardNote')),
    h(
      'ul',
      { class: 'privacy-checks' },
      h('li', {}, icon('check'), t('privacy.mobileOffline')),
      h('li', {}, icon('check'), t('privacy.noTracking')),
    ),
    h('span', { class: 'privacy-mobile-note' }, t('privacy.mobileOffline')),
    h('a', { class: 'privacy-link', href: '#/privacy', 'aria-label': t('privacy.cardLink') }, h('span', { class: 'privacy-link-label' }, t('privacy.cardLink')), icon('chevron')),
  );
  const homeSearch = h(
    'button',
    {
      class: 'home-search',
      type: 'button',
      'aria-label': t('header.search'),
      onClick: () => openSearchModal(homeSearch),
    },
    icon('search'),
    h('span', { class: 'home-search-placeholder' }, t('search.placeholder', { n: formatNumber(tools.length) })),
    h('span', { class: 'home-search-mobile-placeholder' }, `${t('header.search')}…`),
    h('kbd', {}, 'Ctrl K'),
  );
  const shortcutIds = ['image-compress', 'pdf-merge', 'json-studio', 'password-generator'];
  const homeShortcuts = h(
    'div',
    { class: 'home-shortcuts' },
    h('span', { class: 'home-shortcuts-label' }, t('home.popular')),
    ...shortcutIds
      .map((id) => getTool(id))
      .filter((tool): tool is Tool => !!tool)
      .map((tool) => h('a', { class: 'home-shortcut', href: `#/tool/${tool.id}` }, tTool(tool).name)),
  );
  const popularSection = h('section', { class: 'popular-sec', 'aria-labelledby': 'popular-heading' });
  const popularTools = POPULAR_TOOL_IDS.map((id) => getTool(id)).filter((item): item is Tool => !!item);

  const paintPopular = () => {
    clear(popularSection);
    popularSection.append(
      h(
        'div',
        { class: 'sec-head' },
        h('h2', { id: 'popular-heading' }, t('home.popular')),
        h('a', { href: '#/tools' }, t('home.viewAllTools')),
      ),
      h('div', { class: 'tgrid popular-grid' }, ...popularTools.map((item) => toolCard(item, paintAll))),
    );
  };

  const paintHome = () => {
    clear(mainArea);
    if (activeCategory === 'All') {
      const quick = curateQuickTools();
      const resumeCard = h(
        'a',
        { class: 'resume card', id: 'resume', href: `#/tool/${resumeTool.id}`, hidden: !supportDismissed },
        h(
          'div',
          { class: 'resume-main' },
          h('div', { class: `tcard-tile ${TINT[displayCategory(resumeTool.category)]}`, 'aria-hidden': 'true' }, toolIcon(resumeTool.id)),
          h(
            'div',
            { class: 'resume-body' },
            h('div', { class: 'resume-label' }, last ? t('home.resumeLabel') : t('home.startLabel')),
            h('div', { class: 'resume-name' }, resumeLoc.name),
            h('div', { class: 'resume-desc' }, resumeLoc.description),
          ),
        ),
        h('span', { class: 'resume-go' }, t('home.openTool')),
      );

      const supportCard = h(
        'article',
        { class: 'card support hoverable', id: 'support', hidden: supportDismissed },
        h(
          'button',
          {
            class: 'close',
            type: 'button',
            'aria-label': t('support.hideCard'),
            onClick: () => {
              supportDismissed = true;
              save(SUPPORT_DISMISSED_KEY, true);
              supportCard.hidden = true;
              resumeCard.hidden = false;
            },
          },
          '×',
        ),
        h(
          'div',
          { class: 'card-inner' },
          h('div', { class: 'support-tile', 'aria-hidden': 'true' }, cupBox()),
          h(
            'div',
            {},
            h('div', { class: 'eyebrow' }, t('support.eyebrow')),
            h('h3', {}, t('support.buyMatcha')),
            h('p', { class: 'desc' }, t('support.homeDesc')),
            h(
              'div',
              { class: 'actions' },
              isValidHttpUrl(GITHUB_SPONSORS_URL)
                ? h('a', { class: 'btn', href: GITHUB_SPONSORS_URL, target: '_blank', rel: 'noopener noreferrer' }, t('support.sponsorGithub'))
                : null,
              h('a', { class: 'btn secondary', href: '#/support/upi' }, t('support.payUpi')),
              h('a', { class: 'btn ghost', href: '#/support/upi' }, t('support.upiScanner')),
            ),
          ),
        ),
      );

      if (featuredTool && featuredLoc) {
        mainArea.append(
          h(
            'a',
            { class: 'featured-tool', href: `#/tool/${featuredTool.id}` },
            h('div', { class: `tcard-tile ${TINT[displayCategory(featuredTool.category)]}`, 'aria-hidden': 'true' }, toolIcon(featuredTool.id)),
            h(
              'div',
              { class: 'featured-copy' },
              h('div', { class: 'featured-kicker' }, t('home.startLabel')),
              h('h2', {}, featuredLoc.name),
              h('p', {}, featuredLoc.description),
            ),
            h('span', { class: 'featured-go' }, t('home.openTool'), icon('chevron')),
          ),
        );
      }

      mainArea.append(
        sectionHead(t('home.quick'), t('home.seeAll'), '#/tools'),
        h('div', { class: 'tgrid home-grid' }, ...quick.map((item) => toolCard(item, paintAll))),
        h('div', { class: 'home-promos' }, supportCard, resumeCard),
        homeSponsorStrip(),
      );
      return;
    }

    const list = tools.filter((item) => displayCategory(item.category) === activeCategory);
    mainArea.append(
      sectionHead(`${tCategory(activeCategory)} · ${formatNumber(list.length)}`, t('home.seeAll'), '#/tools'),
      h('div', { class: 'tgrid home-grid' }, ...list.map((item) => toolCard(item, paintAll))),
    );
  };

  function paintAll() {
    paintHome();
    paintPopular();
  }

  const chips = buildCategoryChips(paintHome);
  paintAll();

  pageWrap.append(
    h(
      'section',
      { class: 'home-hero', 'aria-label': t('home.title', { app: APP_NAME }) },
      h(
        'div',
        { class: 'home-hero-main' },
        h(
          'div',
          { class: 'greet' },
          h(
            'div',
            { class: 'greet-copy' },
            h('h1', {}, t('welcome.headingBefore'), h('mark', {}, t('welcome.headingMark')), t('welcome.headingAfter')),
            h('p', { class: 'muted' }, t('welcome.copy')),
            h('p', { class: 'home-mobile-sub' }, `${t('tools.sub', { n: formatNumber(tools.length) })}. ${t('privacy.cardNote')}.`),
          ),
        ),
        homeSearch,
        homeShortcuts,
      ),
      privacyCard,
    ),
    chips,
    mainArea,
    popularSection,
    buildAboutSection(),
  );
}

function buildAboutSection(): HTMLElement {
  const aboutFeatures: [string, string, string, string][] = [
    ['laptop', 'tint-sky', 'about.card1Title', 'about.card1Desc'],
    ['cloudOff', 'tint-mint', 'about.card2Title', 'about.card2Desc'],
    ['privacy', 'tint-sand', 'about.card3Title', 'about.card3Desc'],
    ['heart', 'tint-rose', 'about.card4Title', 'about.card4Desc'],
  ];
  return h(
    'section',
    { class: 'about-sec panel', 'aria-labelledby': 'about-heading' },
    h(
      'div',
      { class: 'about-head' },
      h('h2', { id: 'about-heading' }, t('about.heading')),
      h('p', { class: 'about-intro muted' }, t('about.intro', { n: formatNumber(tools.length) })),
    ),
    h(
      'div',
      { class: 'about-grid' },
      ...aboutFeatures.map(([icoName, tint, titleKey, descKey]) =>
        h(
          'article',
          { class: 'about-card' },
          h('div', { class: `about-ico ${tint}`, 'aria-hidden': 'true' }, icon(icoName)),
          h('h3', { class: 'about-card-title' }, t(titleKey)),
          h('p', { class: 'about-card-desc' }, t(descKey)),
        ),
      ),
    ),
  );
}

function renderToolsTab() {
  document.title = `${t('tools.title')} · ${APP_NAME}`;
  const results = h('div', {});

  function paint() {
    clear(results);
    const list = tools.filter((item) => activeCategory === 'All' || displayCategory(item.category) === activeCategory);
    if (activeCategory === 'All') {
      CATEGORY_ORDER.forEach((cat) => {
        const group = list.filter((item) => displayCategory(item.category) === cat);
        if (!group.length) return;
        results.append(
          h(
            'section',
            { class: 'cat-group' },
            h(
              'div',
              { class: 'cat-head' },
              h('span', { class: `cat-dot ${TINT[cat]}`, 'aria-hidden': 'true' }),
              h('h2', {}, `${tCategory(cat)} · ${formatNumber(group.length)}`),
            ),
            h('div', { class: 'tgrid' }, ...group.map((item) => toolCard(item, paint))),
          ),
        );
      });
      return;
    }
    results.append(h('div', { class: 'tgrid' }, ...list.map((item) => toolCard(item, paint))));
  }

  const chips = buildCategoryChips(paint);

  pageWrap.append(
    h('div', { class: 'page-head' }, h('h1', {}, t('tools.title')), h('p', { class: 'muted' }, t('tools.sub', { n: formatNumber(tools.length) }))),
    chips,
    results,
  );
  paint();
}

function renderSaved() {
  document.title = `${t('saved.title')} · ${APP_NAME}`;
  const favs = tools.filter((item) => favorites.has(item.id));
  pageWrap.append(h('div', { class: 'page-head' }, h('h1', {}, t('saved.title')), h('p', { class: 'muted' }, t('saved.sub'))));
  if (!favs.length) {
    pageWrap.append(
      h(
        'div',
        { class: 'empty-card' },
        h('div', { class: 'big', 'aria-hidden': 'true' }, '☆'),
        h('p', {}, t('saved.empty')),
        h('a', { class: 'btn primary', href: '#/tools' }, t('saved.browse')),
      ),
    );
    return;
  }
  pageWrap.append(h('div', { class: 'row-grid' }, ...favs.map((item) => toolRow(item, () => route(true)))));
}

function renderPrivacy() {
  document.title = `${t('privacy.title')} · ${APP_NAME}`;
  const installBtn = h('button', { class: 'btn', onClick: async () => {
    if (!installEvent) return;
    installEvent.prompt();
    installEvent = null;
    installBtn.remove();
  } }, t('welcome.install'));
  if (!installEvent) installBtn.hidden = true;

  pageWrap.append(
    h('div', { class: 'page-head' }, h('h1', {}, t('privacy.title')), h('p', { class: 'muted' }, t('privacy.sub'))),
    h(
      'div',
      { class: 'stat' },
      h('div', { class: 'stat-label' }, t('privacy.sentLabel')),
      h('div', { class: 'stat-num meter-text' }, meterText()),
      h('div', { class: 'stat-note' }, t('privacy.sentNote')),
    ),
    h('div', { class: 'panel-grid' },
      h('div', { class: 'panel' },
        h('h2', {}, t('privacy.howTitle')),
        h('p', { class: 'muted' }, t('privacy.howBody')),
      ),
      h('div', { class: 'panel' },
        h('h2', {}, t('privacy.checkTitle')),
        h('p', { class: 'muted' }, t('privacy.checkBody')),
      ),
    ),
    h('div', { class: 'row' }, installBtn),
  );
}

function renderPipelines() {
  document.title = `${t('pipelines.title')} · ${APP_NAME}`;
  pageWrap.append(
    h('div', { class: 'page-head' }, h('h1', {}, t('pipelines.title')), h('p', { class: 'muted' }, t('pipelines.sub'))),
    h(
      'div',
      { class: 'row-grid' },
      ...PIPELINES.map((pipe) => {
        const pipeTools = pipe.steps.map((id) => getTool(id)).filter((item): item is Tool => !!item);
        return h(
          'div',
          { class: 'panel pipe-card' },
          h('h2', {}, pipe.title),
          h(
            'div',
            { class: 'pipe-steps' },
            ...pipeTools.map((pt, idx) =>
              h(
                'a',
                { class: 'btn small secondary', href: `#/tool/${pt.id}` },
                `${idx + 1}. ${tTool(pt).name}`,
              ),
            ),
          ),
        );
      }),
    ),
  );
}

function renderRecent() {
  document.title = `${t('recent.title')} · ${APP_NAME}`;
  const list = recent.map((id) => getTool(id)).filter((item): item is Tool => !!item);
  pageWrap.append(h('div', { class: 'page-head' }, h('h1', {}, t('recent.title')), h('p', { class: 'muted' }, t('recent.sub'))));
  if (!list.length) {
    pageWrap.append(
      h(
        'div',
        { class: 'empty-card' },
        h('div', { class: 'big', 'aria-hidden': 'true' }, '🕒'),
        h('p', {}, t('recent.empty')),
        h('a', { class: 'btn primary', href: '#/tools' }, t('saved.browse')),
      ),
    );
    return;
  }
  pageWrap.append(h('div', { class: 'row-grid' }, ...list.map((item) => toolRow(item, () => route(true)))));
}

function renderAboutPage() {
  document.title = `${t('nav.about')} · ${APP_NAME}`;
  pageWrap.append(
    buildAboutSection(),
    h(
      'div',
      { class: 'row' },
      h('a', { class: 'btn primary', href: '#/tools' }, t('saved.browse')),
      h('a', { class: 'btn secondary', href: '#/privacy' }, t('nav.privacyCenter')),
    ),
  );
}

function renderChangelog() {
  document.title = `${t('changelog.title')} · ${APP_NAME}`;
  pageWrap.append(
    h('div', { class: 'page-head' }, h('h1', {}, t('changelog.title')), h('p', { class: 'muted' }, t('changelog.sub'))),
    h(
      'div',
      { class: 'panel-grid' },
      h('div', { class: 'panel' }, h('h2', {}, `${APP_NAME} · ${formatNumber(tools.length)} Tools`), h('p', { class: 'muted' }, t('tools.sub', { n: formatNumber(tools.length) }))),
      h('div', { class: 'panel' }, h('h2', {}, `${t('header.language')} · ${formatNumber(LANGUAGES.length)}`), h('p', { class: 'muted' }, t('about.card2Desc'))),
    ),
  );
}

function renderSettings() {
  document.title = `${t('settings.title')} · ${APP_NAME}`;
  const meta = getLanguageMeta();
  const clearRecBtn = h(
    'button',
    {
      class: 'btn secondary',
      type: 'button',
      onClick: () => {
        recent = [];
        save(RECENT_KEY, []);
        refreshSidebarCounts();
        route(true);
      },
    },
    `${t('settings.clearRecent')} (${formatNumber(recent.length)})`,
  );
  const clearFavBtn = h(
    'button',
    {
      class: 'btn secondary',
      type: 'button',
      onClick: () => {
        favorites.clear();
        save(FAV_KEY, []);
        refreshSidebarCounts();
        route(true);
      },
    },
    `${t('settings.clearSaved')} (${formatNumber(favorites.size)})`,
  );
  pageWrap.append(
    h('div', { class: 'page-head' }, h('h1', {}, t('settings.title')), h('p', { class: 'muted' }, t('settings.sub'))),
    h(
      'div',
      { class: 'panel-grid' },
      h(
        'div',
        { class: 'panel' },
        h('h2', {}, t('settings.languageLabel')),
        h('p', { class: 'muted' }, `${meta.nativeName} (${meta.englishName})`),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => openLangModal() }, t('lang.modalTitle'))),
      ),
      h(
        'div',
        { class: 'panel' },
        h('h2', {}, t('settings.appearance')),
        h('p', { class: 'muted' }, t(theme === 'dark' ? 'header.toLight' : 'header.toDark')),
        h('div', { class: 'row' }, h('button', { class: 'btn secondary', type: 'button', onClick: () => { applyTheme(theme === 'dark' ? 'light' : 'dark'); route(true); } }, t('header.theme'))),
      ),
    ),
    h(
      'div',
      { class: 'panel' },
      h('h2', {}, t('settings.localData')),
      h('div', { class: 'row' }, clearRecBtn, clearFavBtn),
    ),
  );
}

function renderTerms() {
  document.title = `${t('terms.title')} · ${APP_NAME}`;
  pageWrap.append(
    h('div', { class: 'page-head' }, h('h1', {}, t('terms.title')), h('p', { class: 'muted' }, t('terms.sub'))),
    h(
      'div',
      { class: 'panel-grid' },
      h('div', { class: 'panel' }, h('h2', {}, t('terms.localTitle')), h('p', { class: 'muted' }, t('terms.localBody'))),
      h('div', { class: 'panel' }, h('h2', {}, t('terms.warrantyTitle')), h('p', { class: 'muted' }, t('terms.warrantyBody'))),
    ),
    h('div', { class: 'panel' }, h('h2', {}, t('terms.privacyTitle')), h('p', { class: 'muted' }, t('terms.privacyBody'))),
    h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/privacy' }, t('footer.guidePrivacy')), h('a', { class: 'btn ghost', href: '#/' }, t('nav.home'))),
  );
}

function renderTool(id: string) {
  const tool = getTool(id);
  if (!tool) {
    pageWrap.append(h('p', { class: 'muted' }, t('tool.notFound')), h('a', { class: 'btn', href: '#/tools' }, t('tool.backToTools')));
    return;
  }
  const loc = tTool(tool);
  document.title = `${loc.name} · ${APP_NAME}`;
  pushRecent(tool.id);

  const star = h('button', { class: 'star inline', onClick: update }, '');
  function update(ev?: Event) {
    if (ev) toggleFav(tool!.id);
    const on = favorites.has(tool!.id);
    star.textContent = on ? '★' : '☆';
    star.classList.toggle('on', on);
    star.setAttribute('aria-pressed', String(on));
    star.setAttribute('aria-label', on ? t('tool.unsave', { name: loc.name }) : t('tool.save', { name: loc.name }));
  }
  update();

  const body = h('div', { class: 'tool-body' });
  const nudge = h(
    'div',
    { class: 'nudge', hidden: true },
    t('support.nudge'),
    matchaButton({ variant: 'link', href: '#/support' }),
  );
  const onDl = () => {
    if (downloadNudgeShown || supportDismissed) return;
    downloadNudgeShown = true;
    nudge.hidden = true;
    void nudge.offsetWidth;
    nudge.hidden = false;
  };
  window.addEventListener('pk:download', onDl);

  pageWrap.append(
    h('div', { class: 'tool-top' }, h('a', { class: 'back', href: '#/tools', 'aria-label': t('tool.backToTools') }, icon('back'), t('nav.tools')), meterPill(), star),
    h('div', { class: 'tool-head' }, h('div', { class: `tile big ${TINT[displayCategory(tool.category)]}`, 'aria-hidden': 'true' }, toolIcon(tool.id)), h('div', {}, h('h1', {}, loc.name, AI_TOOLS.has(tool.id) ? h('span', { class: 'ai-badge inline' }, t('tool.aiBadge')) : null), h('p', { class: 'muted' }, loc.description))),
    body,
    nudge,
    h('p', { class: 'fine' }, t('tool.processedLocally')),
  );
  const toolCleanup = tool.mount(body);
  cleanup = () => {
    window.removeEventListener('pk:download', onDl);
    if (typeof toolCleanup === 'function') toolCleanup();
  };
}

/* ---------- Header, Theme, Language & Search Modal ---------- */

let modalQuery = '';
let modalOpen = false;
let modalActiveIdx = 0;
let modalMatches: Tool[] = [];
let modalReturnFocus: HTMLElement | null = null;

let langQuery = '';
let langModalOpen = false;
let langActiveIdx = 0;
let langFiltered: LangCode[] = [];
let langReturnFocus: HTMLElement | null = null;

let uploadModalOpen = false;
let uploadedFiles: File[] = [];
let uploadMatches: Tool[] = [];
let uploadActiveIdx = 0;
let uploadReturnFocus: HTMLElement | null = null;

const uploadBackdrop = h('div', { class: 'search-backdrop upload-backdrop', hidden: true });
const uploadModalHeader = h('div', { class: 'upload-modal-head' });
const uploadFileBadge = h('span', { class: 'upload-file-badge' });
const uploadModalList = h('div', { class: 'search-results', role: 'listbox' });

const searchBackdrop = h('div', { class: 'search-backdrop', hidden: true });
const searchModalInput = h('input', {
  class: 'search-modal-input',
  type: 'search',
  autocomplete: 'off',
  spellcheck: 'false',
});
const searchModalList = h('div', { class: 'search-results', role: 'listbox' });

const langBackdrop = h('div', { class: 'search-backdrop', hidden: true });
const langModalInput = h('input', {
  class: 'search-modal-input',
  type: 'search',
  autocomplete: 'off',
  spellcheck: 'false',
});
const langModalList = h('div', { class: 'search-results lang-results', role: 'listbox' });

function applyTheme(next: Theme, persist = true) {
  theme = next;
  document.documentElement.dataset.theme = next;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#1c1b19' : '#f3f0ea');
  if (persist) save(THEME_KEY, next);
  const btn = topbar.querySelector<HTMLButtonElement>('.theme-btn');
  if (btn) {
    clear(btn);
    btn.append(icon(next === 'dark' ? 'sun' : 'moon'), h('span', { class: 'hdr-label' }, t('header.theme')));
    const tip = t(next === 'dark' ? 'header.toLight' : 'header.toDark');
    btn.setAttribute('aria-label', tip);
    btn.title = tip;
  }
  const moreTheme = mobileMoreBackdrop?.querySelector<HTMLElement>('.mobile-theme-value');
  if (moreTheme) {
    clear(moreTheme);
    moreTheme.append(theme === 'dark' ? 'Dark' : 'Light', icon('chevron'));
  }
}

function updateChromeStrings() {
  buildNav();
  setActiveNavItem(activeNavKey);
  if (mobileMoreBackdrop) paintMobileMoreSheet(mobileMoreBackdrop);
  if (mobileNav) {
    mobileNav.setAttribute('aria-label', t('nav.main'));
    const labels: Record<string, string> = {
      home: t('nav.home'),
      saved: t('nav.favorites'),
      upload: t('header.upload'),
      pipelines: t('nav.pipelines'),
      more: t('nav.menu'),
    };
    mobileNav.querySelectorAll<HTMLElement>('[data-mobile-nav]').forEach((item) => {
      const key = item.dataset.mobileNav ?? '';
      item.setAttribute('aria-label', labels[key] ?? '');
      const label = item.querySelector<HTMLElement>('.mobile-nav-label');
      if (label) label.textContent = labels[key] ?? '';
    });
  }

  const menuBtn = topbar.querySelector<HTMLElement>('.menu-btn');
  if (menuBtn) {
    menuBtn.setAttribute('aria-label', t('nav.menu'));
    menuBtn.title = t('nav.menu');
  }

  const meta = getLanguageMeta();
  const langNameEl = topbar.querySelector<HTMLElement>('.lang-name');
  if (langNameEl) langNameEl.textContent = meta.nativeName;
  const langBtn = topbar.querySelector<HTMLElement>('.lang-btn');
  if (langBtn) langBtn.setAttribute('aria-label', `${t('header.language')}: ${meta.nativeName}`);
  const searchBtn = topbar.querySelector<HTMLElement>('.search-btn');
  if (searchBtn) {
    searchBtn.setAttribute('aria-label', t('header.search'));
    searchBtn.title = `${t('header.search')} (Ctrl+K)`;
  }
  const uploadBtn = topbar.querySelector<HTMLElement>('.upload-btn');
  if (uploadBtn) {
    uploadBtn.setAttribute('aria-label', t('header.upload'));
    uploadBtn.title = t('header.upload');
    const uLbl = uploadBtn.querySelector<HTMLElement>('.hdr-label');
    if (uLbl) uLbl.textContent = t('header.upload');
  }

  uploadBackdrop.querySelector<HTMLElement>('.search-modal')?.setAttribute('aria-label', t('upload.modalTitle'));
  uploadBackdrop.querySelector<HTMLElement>('.upload-close')?.setAttribute('aria-label', t('nav.closeMenu'));

  searchModalInput.placeholder = t('search.placeholder', { n: formatNumber(tools.length) });
  searchModalInput.setAttribute('aria-label', t('header.search'));
  searchBackdrop.querySelector<HTMLElement>('.search-modal')?.setAttribute('aria-label', t('header.search'));
  const searchEsc = searchBackdrop.querySelector<HTMLElement>('.search-esc');
  if (searchEsc) {
    searchEsc.textContent = t('lang.esc');
    searchEsc.setAttribute('aria-label', t('search.close'));
  }

  langModalInput.placeholder = t('lang.searchPlaceholder', { n: formatNumber(LANGUAGES.length) });
  langModalInput.setAttribute('aria-label', t('lang.modalTitle'));
  langBackdrop.querySelector<HTMLElement>('.search-modal')?.setAttribute('aria-label', t('lang.modalTitle'));
  const langEsc = langBackdrop.querySelector<HTMLElement>('.search-esc');
  if (langEsc) langEsc.textContent = t('lang.esc');

  applyTheme(theme, false);
}

async function selectLanguage(next: LangCode) {
  await setLang(next);
  save(LANG_KEY, next);
  updateChromeStrings();
  route(true);
}

function paintModalResults() {
  clear(searchModalList);
  modalMatches = tools.filter((item) => matches(item, modalQuery));
  if (!modalMatches.length) {
    modalActiveIdx = -1;
    searchModalList.append(h('div', { class: 'search-empty' }, t('search.empty', { q: modalQuery.trim() })));
    return;
  }
  if (modalActiveIdx < 0 || modalActiveIdx >= modalMatches.length) modalActiveIdx = 0;

  modalMatches.forEach((item, idx) => {
    const active = idx === modalActiveIdx;
    const loc = tTool(item);
    searchModalList.append(
      h(
        'a',
        {
          class: `search-item${active ? ' is-active' : ''}`,
          href: `#/tool/${item.id}`,
          role: 'option',
          'aria-selected': String(active),
          onMouseEnter: () => setModalActive(idx, false),
          onClick: () => closeSearchModal(false),
        },
        h('div', { class: `search-item-tile ${TINT[displayCategory(item.category)]}`, 'aria-hidden': 'true' }, toolIcon(item.id)),
        h(
          'div',
          { class: 'search-item-main' },
          h('div', { class: 'search-item-name' }, loc.name),
          h('div', { class: 'search-item-desc' }, loc.description),
        ),
        icon('chevron'),
      ),
    );
  });
}

function setModalActive(idx: number, scroll = true) {
  if (!modalMatches.length) return;
  modalActiveIdx = (idx + modalMatches.length) % modalMatches.length;
  const items = searchModalList.querySelectorAll<HTMLElement>('.search-item');
  items.forEach((el, i) => {
    const on = i === modalActiveIdx;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-selected', String(on));
    if (on && scroll) el.scrollIntoView({ block: 'nearest' });
  });
}

function openSearchModal(trigger?: HTMLElement | null) {
  if (app.classList.contains('is-welcome')) return;
  closeLangModal(false);
  modalReturnFocus = trigger ?? (document.activeElement as HTMLElement | null);
  modalOpen = true;
  modalActiveIdx = 0;
  searchBackdrop.hidden = false;
  searchModalInput.value = modalQuery;
  paintModalResults();
  requestAnimationFrame(() => {
    searchModalInput.focus();
    searchModalInput.select();
  });
}

function closeSearchModal(restoreFocus = true) {
  if (!modalOpen) return;
  modalOpen = false;
  searchBackdrop.hidden = true;
  if (restoreFocus && modalReturnFocus) modalReturnFocus.focus();
  modalReturnFocus = null;
}

function buildSearchModal() {
  searchModalInput.addEventListener('input', () => {
    modalQuery = searchModalInput.value;
    modalActiveIdx = 0;
    paintModalResults();
  });

  const modal = h(
    'div',
    { class: 'search-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('header.search') },
    h(
      'div',
      { class: 'search-modal-top' },
      searchModalInput,
      h('button', { class: 'search-esc', type: 'button', 'aria-label': t('search.close'), onClick: () => closeSearchModal(true) }, t('lang.esc')),
    ),
    searchModalList,
  );

  modal.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setModalActive(modalActiveIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setModalActive(modalActiveIdx - 1);
    } else if (e.key === 'Enter' && e.target === searchModalInput) {
      const target = modalMatches[modalActiveIdx];
      if (target) {
        e.preventDefault();
        closeSearchModal(false);
        location.hash = `#/tool/${target.id}`;
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSearchModal(true);
    }
  });

  searchBackdrop.addEventListener('click', (e) => {
    if (e.target === searchBackdrop) closeSearchModal(true);
  });
  searchBackdrop.append(modal);
}

function paintLangResults() {
  clear(langModalList);
  const q = langQuery.trim().toLowerCase();
  const cur = getLang();
  const matchesLang = (l: typeof LANGUAGES[number]) =>
    !q || `${l.nativeName} ${l.englishName} ${l.code}`.toLowerCase().includes(q);

  const popular = LANGUAGES.filter((l) => l.popular && matchesLang(l));
  const rest = LANGUAGES.filter((l) => !l.popular && matchesLang(l)).sort((a, b) =>
    a.englishName.localeCompare(b.englishName, 'en'),
  );
  const ordered = [...popular, ...rest];
  langFiltered = ordered.map((l) => l.code);

  if (!ordered.length) {
    langActiveIdx = -1;
    langModalList.append(h('div', { class: 'search-empty' }, t('lang.empty', { q: langQuery.trim() })));
    return;
  }
  if (langActiveIdx < 0 || langActiveIdx >= ordered.length) langActiveIdx = 0;

  let flatIdx = 0;
  const appendSection = (heading: string, items: typeof LANGUAGES) => {
    if (!items.length) return;
    langModalList.append(h('div', { class: 'lang-sec' }, heading));
    items.forEach((item) => {
      const idx = flatIdx++;
      const selected = item.code === cur;
      const active = idx === langActiveIdx;
      const cov = getCoverage(item.code);
      const badgeText = cov.complete ? t('lang.full') : t('lang.partial', { pct: cov.percent });
      langModalList.append(
        h(
          'button',
          {
            class: `lang-item${selected ? ' is-selected' : ''}${active ? ' is-active' : ''}`,
            type: 'button',
            role: 'option',
            'aria-selected': String(selected),
            onMouseEnter: () => setLangActive(idx, false),
            onClick: () => {
              void selectLanguage(item.code).then(() => closeLangModal(true));
            },
          },
          h(
            'div',
            { class: 'lang-item-names' },
            h('span', { class: 'lang-native', dir: item.dir }, item.nativeName),
            item.englishName !== item.nativeName ? h('span', { class: 'lang-en' }, item.englishName) : null,
          ),
          h(
            'div',
            { class: 'lang-item-meta' },
            h('span', { class: `lang-cov${cov.complete ? ' is-full' : ''}` }, badgeText),
            selected ? h('span', { class: 'lang-check', 'aria-hidden': 'true' }, '✓') : null,
          ),
        ),
      );
    });
  };

  if (q) {
    appendSection(t('lang.results'), ordered);
  } else {
    appendSection(t('lang.popular'), popular);
    appendSection(t('lang.all'), rest);
  }
}

function setLangActive(idx: number, scroll = true) {
  if (!langFiltered.length) return;
  langActiveIdx = (idx + langFiltered.length) % langFiltered.length;
  const items = langModalList.querySelectorAll<HTMLElement>('.lang-item');
  items.forEach((el, i) => {
    const on = i === langActiveIdx;
    el.classList.toggle('is-active', on);
    if (on && scroll) el.scrollIntoView({ block: 'nearest' });
  });
}

function openLangModal(trigger?: HTMLElement | null) {
  if (app.classList.contains('is-welcome')) return;
  closeSearchModal(false);
  langReturnFocus = trigger ?? (document.activeElement as HTMLElement | null);
  langModalOpen = true;
  langQuery = '';
  langModalInput.value = '';
  langActiveIdx = 0;
  langBackdrop.hidden = false;
  topbar.querySelector('.lang-btn')?.setAttribute('aria-expanded', 'true');
  paintLangResults();
  requestAnimationFrame(() => langModalInput.focus());
}

function closeLangModal(restoreFocus = true) {
  if (!langModalOpen) return;
  langModalOpen = false;
  langBackdrop.hidden = true;
  topbar.querySelector('.lang-btn')?.setAttribute('aria-expanded', 'false');
  if (restoreFocus && langReturnFocus) langReturnFocus.focus();
  langReturnFocus = null;
}

function buildLangModal() {
  langModalInput.addEventListener('input', () => {
    langQuery = langModalInput.value;
    langActiveIdx = 0;
    paintLangResults();
  });

  const modal = h(
    'div',
    { class: 'search-modal lang-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('lang.modalTitle') },
    h(
      'div',
      { class: 'search-modal-top' },
      langModalInput,
      h('button', { class: 'search-esc', type: 'button', onClick: () => closeLangModal(true) }, t('lang.esc')),
    ),
    langModalList,
  );

  modal.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setLangActive(langActiveIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setLangActive(langActiveIdx - 1);
    } else if (e.key === 'Enter' && e.target === langModalInput) {
      const code = langFiltered[langActiveIdx];
      if (code) {
        e.preventDefault();
        void selectLanguage(code).then(() => closeLangModal(true));
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeLangModal(true);
    }
  });

  langBackdrop.addEventListener('click', (e) => {
    if (e.target === langBackdrop) closeLangModal(true);
  });
  langBackdrop.append(modal);
}

function suggestToolsForFiles(files: File[]): Tool[] {
  const isPdf = files.some((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
  const isImg = files.some((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name));
  const isVideo = files.some((f) => f.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|ogv)$/i.test(f.name));
  const isAudio = files.some((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|webm)$/i.test(f.name));
  const isXlsx = files.some((f) => /\.(xlsx|xlsm)$/i.test(f.name));
  const isCsv = files.some((f) => /\.(csv|tsv)$/i.test(f.name));
  const isSql = files.some((f) => /\.sql$/i.test(f.name));
  const isCert = files.some((f) => /\.(pem|crt|cer)$/i.test(f.name));

  const ids: string[] = [];
  if (isXlsx) ids.push('excel-viewer', 'excel-to-csv');
  if (isCsv) ids.push('csv-viewer', 'excel-viewer', 'csv-to-excel', 'data-deduplicator');
  if (isSql) ids.push('sql-formatter', 'sql-to-csv');
  if (isCert) ids.push('cert-decoder');
  if (isPdf) {
    if (files.length > 1) ids.push('pdf-merge');
    ids.push('pdf-optimize', 'pdf-merge', 'pdf-split', 'pdf-to-jpg');
  }
  if (isImg) {
    ids.push('image-compress', 'image-resize', 'image-convert', 'image-crop');
  }
  if (isVideo) ids.push('video-to-gif', 'video-compressor', 'speech-to-text', 'audio-converter');
  if (isAudio) ids.push('audio-converter', 'speech-to-text');
  if (ids.length === 0) {
    ids.push(
      'csv-viewer',
      'excel-viewer',
      'sql-formatter',
      'image-compress',
      'pdf-merge',
      'favicon-generator',
      'images-to-pdf',
      'metadata-remover',
      'speech-to-text',
      'json-studio',
    );
  }
  return Array.from(new Set(ids))
    .map((id) => getTool(id))
    .filter((item): item is Tool => !!item)
    .slice(0, 4);
}

function setUploadActive(idx: number, scroll = true) {
  if (!uploadMatches.length) return;
  uploadActiveIdx = (idx + uploadMatches.length) % uploadMatches.length;
  uploadModalList.querySelectorAll<HTMLElement>('.search-item').forEach((el, i) => {
    const on = i === uploadActiveIdx;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-selected', String(on));
    if (on && scroll) el.scrollIntoView({ block: 'nearest' });
  });
}

function paintUploadModal() {
  clear(uploadModalList);
  const totalBytes = uploadedFiles.reduce((sum, f) => sum + f.size, 0);
  uploadModalHeader.textContent =
    uploadedFiles.length === 1
      ? t('upload.filesSelected', { count: 1, name: uploadedFiles[0].name, size: formatBytes(totalBytes) })
      : t('upload.filesSelected', { count: uploadedFiles.length, size: formatBytes(totalBytes) });
  uploadFileBadge.textContent = uploadedFiles.length === 1
    ? uploadedFiles[0].name.split('.').pop()?.toUpperCase() ?? 'FILE'
    : formatNumber(uploadedFiles.length);

  uploadMatches = suggestToolsForFiles(uploadedFiles);
  if (!uploadMatches.length) {
    uploadActiveIdx = -1;
    uploadModalList.append(h('div', { class: 'search-empty' }, t('upload.empty')));
    return;
  }
  if (uploadActiveIdx < 0 || uploadActiveIdx >= uploadMatches.length) uploadActiveIdx = 0;

  uploadMatches.forEach((item, idx) => {
    const active = idx === uploadActiveIdx;
    const loc = tTool(item);
    uploadModalList.append(
      h(
        'a',
        {
          class: `search-item${active ? ' is-active' : ''}`,
          href: `#/tool/${item.id}`,
          role: 'option',
          'aria-selected': String(active),
          onMouseEnter: () => setUploadActive(idx, false),
          onClick: () => {
            setPendingFiles(uploadedFiles);
            closeUploadModal(false);
          },
        },
        h('div', { class: `search-item-tile ${TINT[displayCategory(item.category)]}`, 'aria-hidden': 'true' }, toolIcon(item.id)),
        h(
          'div',
          { class: 'search-item-main' },
          h('div', { class: 'search-item-name' }, loc.name),
          h('div', { class: 'search-item-desc' }, loc.description),
        ),
        icon('chevron'),
      ),
    );
  });
}

function openUploadModal(files: File[], trigger?: HTMLElement | null) {
  closeSearchModal(false);
  closeLangModal(false);
  uploadedFiles = files;
  uploadReturnFocus = trigger ?? (document.activeElement as HTMLElement | null);
  uploadModalOpen = true;
  uploadActiveIdx = 0;
  uploadBackdrop.hidden = false;
  paintUploadModal();
  requestAnimationFrame(() => uploadBackdrop.querySelector<HTMLElement>('.upload-close')?.focus());
}

function closeUploadModal(restoreFocus = true) {
  if (!uploadModalOpen) return;
  uploadModalOpen = false;
  uploadBackdrop.hidden = true;
  if (restoreFocus && uploadReturnFocus) uploadReturnFocus.focus();
  uploadReturnFocus = null;
}

function buildUploadModal() {
  const modal = h(
    'div',
    { class: 'search-modal upload-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('upload.modalTitle') },
    h('div', { class: 'upload-modal-handle', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'upload-modal-top' },
      h('h2', {}, t('upload.modalTitle')),
      h(
        'button',
        { class: 'upload-close', type: 'button', 'aria-label': t('nav.closeMenu'), onClick: () => closeUploadModal(true) },
        icon('close'),
      ),
    ),
    h(
      'div',
      { class: 'upload-file-card' },
      h('div', { class: 'upload-file-icon' }, uploadFileBadge),
      uploadModalHeader,
      h(
        'button',
        {
          class: 'upload-change',
          type: 'button',
          onClick: () => topbar.querySelector<HTMLButtonElement>('.upload-btn')?.click(),
        },
        t('header.upload'),
      ),
    ),
    h('h3', { class: 'upload-prompt' }, t('home.sub')),
    uploadModalList,
    h(
      'button',
      {
        class: 'upload-search-all',
        type: 'button',
        onClick: () => {
          closeUploadModal(false);
          openSearchModal();
        },
      },
      icon('search'),
      t('home.viewAllTools'),
    ),
    h('div', { class: 'upload-privacy-note' }, icon('privacy'), t('privacy.cardNote')),
  );
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setUploadActive(uploadActiveIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setUploadActive(uploadActiveIdx - 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeUploadModal(true);
    }
  });
  uploadBackdrop.addEventListener('click', (e) => {
    if (e.target === uploadBackdrop) closeUploadModal(true);
  });
  uploadBackdrop.append(modal);
}

function buildTopbar() {
  const uploadInput = h('input', {
    type: 'file',
    multiple: true,
    class: 'sr-only upload-input',
    tabindex: '-1',
  });
  const uploadBtn = h(
    'button',
    {
      class: 'hdr-btn upload-btn',
      type: 'button',
      onClick: () => uploadInput.click(),
    },
    icon('folder'),
    h('span', { class: 'hdr-label' }, t('header.upload')),
  );
  uploadInput.addEventListener('change', () => {
    const picked = Array.from(uploadInput.files ?? []);
    uploadInput.value = '';
    if (picked.length > 0) openUploadModal(picked, uploadBtn);
  });

  const langBtn = h(
    'button',
    {
      class: 'hdr-btn lang-btn',
      type: 'button',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      onClick: () => (langModalOpen ? closeLangModal(true) : openLangModal(langBtn)),
    },
    icon('globe'),
    h('span', { class: 'lang-name' }, getLanguageMeta().nativeName),
    icon('chevronDown'),
  );

  const searchBtn = h(
    'button',
    {
      class: 'hdr-btn hdr-icon search-btn',
      type: 'button',
      onClick: () => openSearchModal(searchBtn),
    },
    icon('search'),
  );

  const menuBtn = h(
    'button',
    {
      class: 'hdr-btn hdr-icon menu-btn',
      type: 'button',
      'aria-label': t('nav.menu'),
      'aria-expanded': 'false',
      onClick: () => setNavOpen(!navOpen),
    },
    icon('menu'),
  );

  const themeBtn = h(
    'button',
    {
      class: 'hdr-btn theme-btn',
      type: 'button',
      onClick: () => applyTheme(theme === 'dark' ? 'light' : 'dark'),
    },
  );

  topbar.append(
    h(
      'div',
      { class: 'topbar-left' },
      menuBtn,
      h('a', { class: 'topbar-brand', href: '#/' }, h('span', { class: 'brand-mark' }, 'P'), h('span', {}, APP_NAME)),
      h('span', { class: 'topbar-crumb' }, t('nav.home')),
    ),
    h('div', { class: 'topbar-actions' }, uploadInput, uploadBtn, langBtn, searchBtn, themeBtn),
  );
}

function buildMobileNav(): HTMLElement {
  const nav = h('nav', { class: 'mobile-nav', 'aria-label': t('nav.main') });
  const link = (key: string, href: string, iconName: string) =>
    h(
      'a',
      { class: 'mobile-tab', href, 'data-mobile-nav': key, 'aria-label': t(`nav.${key === 'saved' ? 'favorites' : key}`) },
      icon(iconName),
      h('span', { class: 'mobile-nav-label' }, t(`nav.${key === 'saved' ? 'favorites' : key}`)),
    );
  const upload = h(
    'button',
    {
      class: 'mobile-tab mobile-upload',
      type: 'button',
      'data-mobile-nav': 'upload',
      'aria-label': t('header.upload'),
      onClick: () => topbar.querySelector<HTMLButtonElement>('.upload-btn')?.click(),
    },
    h('span', { class: 'mobile-upload-icon', 'aria-hidden': 'true' }, '+'),
    h('span', { class: 'mobile-nav-label' }, t('header.upload')),
  );
  const more = h(
    'button',
    {
      class: 'mobile-tab',
      type: 'button',
      'data-mobile-nav': 'more',
      'aria-label': t('nav.menu'),
      onClick: () => openMobileMore(more),
    },
    icon('more'),
    h('span', { class: 'mobile-nav-label' }, t('nav.menu')),
  );
  nav.append(
    link('home', '#/', 'home'),
    link('saved', '#/saved', 'saved'),
    upload,
    link('pipelines', '#/pipelines', 'flow'),
    more,
  );
  return nav;
}

function paintMobileMoreSheet(backdrop: HTMLElement) {
  clear(backdrop);
  const categoryLinks = SIDEBAR_CATEGORIES.map((item) =>
    h(
      'a',
      { class: 'mobile-more-category', href: `#/tools/${item.slug}` },
      h('span', { class: 'sb-dot', style: `background:${item.color}`, 'aria-hidden': 'true' }),
      h('span', { class: 'mobile-more-category-name' }, tCategory(item.cat)),
      h('span', { class: 'mobile-more-count' }, formatNumber(categoryCount(item.cat))),
    ),
  );
  const sheet = h(
    'section',
    { class: 'mobile-more-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('nav.menu') },
    h('div', { class: 'mobile-more-handle', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'mobile-more-heading' },
      h('h2', {}, t('nav.menu')),
      h(
        'button',
        {
          class: 'mobile-more-close',
          type: 'button',
          'aria-label': t('nav.closeMenu'),
          onClick: () => closeMobileMore(true),
        },
        icon('close'),
      ),
    ),
    h(
      'div',
      { class: 'mobile-more-primary' },
      h('a', { class: 'mobile-more-row', href: '#/tools' }, h('span', { class: 'mobile-more-row-label' }, icon('tools'), t('nav.allTools')), h('span', { class: 'mobile-more-row-value' }, formatNumber(tools.length))),
      h('a', { class: 'mobile-more-row', href: '#/recent' }, h('span', { class: 'mobile-more-row-label' }, icon('clock'), t('nav.recent')), icon('chevron')),
    ),
    h('div', { class: 'mobile-more-section-label' }, t('nav.categories')),
    h('div', { class: 'mobile-more-categories' }, ...categoryLinks),
    h('div', { class: 'mobile-more-section-label' }, t('nav.preferences')),
    h(
      'div',
      { class: 'mobile-more-preferences' },
      h(
        'button',
        {
          class: 'mobile-more-row',
          type: 'button',
          onClick: () => {
            closeMobileMore(false);
            topbar.querySelector<HTMLButtonElement>('.lang-btn')?.click();
          },
        },
        h('span', { class: 'mobile-more-row-label' }, icon('globe'), t('settings.languageLabel')),
        h('span', { class: 'mobile-more-row-value' }, getLanguageMeta().nativeName, icon('chevron')),
      ),
      h(
        'button',
        {
          class: 'mobile-more-row',
          type: 'button',
          onClick: () => applyTheme(theme === 'dark' ? 'light' : 'dark'),
        },
        h('span', { class: 'mobile-more-row-label' }, icon(theme === 'dark' ? 'moon' : 'sun'), t('header.theme')),
        h('span', { class: 'mobile-more-row-value mobile-theme-value' }, theme === 'dark' ? 'Dark' : 'Light', icon('chevron')),
      ),
      h('a', { class: 'mobile-more-row', href: '#/privacy' }, h('span', { class: 'mobile-more-row-label' }, icon('privacy'), t('nav.privacyCenter')), icon('chevron')),
    ),
    h(
      'div',
      { class: 'mobile-more-footer' },
      h('a', { href: '#/about' }, t('nav.about')),
      h('span', {}, '·'),
      h('a', { href: '#/changelog' }, t('nav.changelog')),
      h('span', {}, '·'),
      h('a', { href: '#/support' }, t('nav.contactRequests')),
      h('span', {}, '·'),
      h('a', { href: '#/settings' }, t('nav.settings')),
    ),
  );
  backdrop.append(sheet);
}

function buildMobileMoreSheet(): HTMLElement {
  const backdrop = h('div', { class: 'mobile-more-backdrop', hidden: true });
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeMobileMore(true);
  });
  paintMobileMoreSheet(backdrop);
  return backdrop;
}

function openMobileMore(trigger: HTMLElement) {
  if (!mobileMoreBackdrop) return;
  closeSearchModal(false);
  closeLangModal(false);
  closeUploadModal(false);
  setNavOpen(false);
  mobileMoreReturnFocus = trigger;
  mobileMoreOpen = true;
  mobileMoreBackdrop.hidden = false;
  requestAnimationFrame(() => mobileMoreBackdrop?.querySelector<HTMLElement>('.mobile-more-close')?.focus());
}

function closeMobileMore(restoreFocus = true) {
  if (!mobileMoreOpen || !mobileMoreBackdrop) return;
  mobileMoreOpen = false;
  mobileMoreBackdrop.hidden = true;
  if (restoreFocus) mobileMoreReturnFocus?.focus();
  mobileMoreReturnFocus = null;
}

function setNavOpen(open: boolean) {
  navOpen = open;
  nav.classList.toggle('is-open', open);
  navBackdrop.hidden = !open;
  topbar.querySelector('.menu-btn')?.setAttribute('aria-expanded', String(open));
}

function buildNav() {
  clear(nav);
  nav.setAttribute('aria-label', t('nav.main'));

  const closeBtn = h(
    'button',
    {
      class: 'sb-close',
      type: 'button',
      'aria-label': t('nav.closeMenu'),
      onClick: () => setNavOpen(false),
    },
    icon('close'),
  );

  const sbTop = h(
    'div',
    { class: 'sb-top' },
    h(
      'div',
      { class: 'sb-brand-row' },
      h('a', { class: 'nav-brand', href: '#/' }, h('span', { class: 'brand-mark nav-brand-mark' }, 'P'), h('span', {}, APP_NAME)),
      closeBtn,
    ),
  );

  const mainLinks: { key: string; label: string; href: string; ico: string; count?: number }[] = [
    { key: 'tools', label: t('nav.allTools'), href: '#/tools', ico: 'tools', count: tools.length },
    { key: 'pipelines', label: t('nav.pipelines'), href: '#/pipelines', ico: 'flow' },
    { key: 'recent', label: t('nav.recent'), href: '#/recent', ico: 'clock' },
    { key: 'saved', label: t('nav.favorites'), href: '#/saved', ico: 'saved' },
  ];

  const mainGroup = h(
    'div',
    { class: 'sb-main' },
    ...mainLinks.map((item) =>
      h(
        'div',
        { class: 'sb-main-entry' },
        h(
          'a',
          { class: 'sb-item', 'data-nav': item.key, href: item.href },
          icon(item.ico),
          h('span', { class: 'sb-label' }, item.label),
          item.key === 'pipelines'
            ? h('span', { class: 'sb-badge' }, 'NEW')
            : item.count !== undefined
              ? h('span', { class: 'sb-count' }, formatNumber(item.count))
              : null,
        ),
        item.key === 'pipelines' ? h('div', { class: 'sb-hint' }, t('pipelines.sub')) : null,
      ),
    ),
  );

  const catGroup = h(
    'div',
    { class: 'sb-cats' },
    ...SIDEBAR_CATEGORIES.map((c) =>
      h(
        'a',
        { class: 'sb-item sb-cat-item', 'data-nav': `cat:${c.slug}`, href: `#/tools/${c.slug}` },
        h('span', { class: 'sb-dot', style: `background:${c.color}`, 'aria-hidden': 'true' }),
        h('span', { class: 'sb-label' }, tCategory(c.cat)),
        h('span', { class: 'sb-count' }, formatNumber(categoryCount(c.cat))),
      ),
    ),
  );

  const sbScroll = h(
    'div',
    { class: 'sb-scroll' },
    mainGroup,
    h('div', { class: 'sb-sec-label' }, t('nav.categories')),
    catGroup,
  );

  const sbBottom = h(
    'div',
    { class: 'sb-bottom' },
    h('a', { class: 'sb-item sb-foot-item', 'data-nav': 'privacy', href: '#/privacy' }, icon('privacy'), h('span', { class: 'sb-label' }, t('nav.privacyCenter'))),
    h('a', { class: 'sb-item sb-foot-item', 'data-nav': 'settings', href: '#/settings' }, icon('laptop'), h('span', { class: 'sb-label' }, t('nav.settings'))),
    h(
      'div',
      { class: 'sb-mini' },
      h('a', { 'data-nav': 'about', href: '#/about' }, t('nav.about')),
      ' · ',
      h('a', { 'data-nav': 'changelog', href: '#/changelog' }, t('nav.changelog')),
      ' · ',
      h('a', { 'data-nav': 'support', href: '#/support' }, t('nav.contactRequests')),
    ),
  );

  nav.append(sbTop, sbScroll, sbBottom);
  setActiveNavItem(activeNavKey);
}

function setActiveNavItem(key: string) {
  activeNavKey = key;
  const desktopKey = key === 'home' ? 'tools' : key;
  const crumb = topbar.querySelector<HTMLElement>('.topbar-crumb');
  if (crumb) {
    const category = key.startsWith('cat:') ? CATEGORY_SLUG_MAP[key.slice(4)] : undefined;
    const currentItem = Array.from(nav.querySelectorAll<HTMLElement>('.sb-item')).find((el) => el.dataset.nav === desktopKey);
    crumb.textContent = key === 'home'
      ? t('nav.home')
      : category
        ? tCategory(category)
        : currentItem?.querySelector<HTMLElement>('.sb-label')?.textContent ?? t('nav.home');
  }
  nav.querySelectorAll<HTMLElement>('.sb-item').forEach((el) => {
    const on = el.dataset.nav === desktopKey;
    el.classList.toggle('on', on);
    if (on) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  mobileNav?.querySelectorAll<HTMLElement>('[data-mobile-nav]').forEach((el) => {
    const mobileKey = el.dataset.mobileNav;
    const on = mobileKey === key;
    el.classList.toggle('on', on);
    if (on) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
}

function route(keepScroll = false) {
  if (typeof cleanup === 'function') cleanup();
  cleanup = undefined;
  const y = screen.scrollTop;

  const hash = location.hash.replace(/^#\/?/, '');
  speedInsights?.setRoute(`/${hash}`);
  const [page, arg] = hash.split('/');

  if (page === 'welcome') {
    history.replaceState(null, '', '#/');
  }

  clear(pageWrap);
  closeMobileMore(false);
  closeLangModal(false);
  closeSearchModal(false);
  closeUploadModal(false);
  setNavOpen(false);
  nav.hidden = false;
  topbar.hidden = false;

  if (page === 'tool' && arg) {
    setActiveNavItem('tools');
    renderTool(arg);
  } else if (page === 'tools') {
    if (arg && CATEGORY_SLUG_MAP[arg]) {
      activeCategory = CATEGORY_SLUG_MAP[arg];
      setActiveNavItem(`cat:${arg}`);
    } else {
      activeCategory = 'All';
      setActiveNavItem('tools');
    }
    renderToolsTab();
  } else if (page === 'pipelines') {
    setActiveNavItem('pipelines');
    renderPipelines();
  } else if (page === 'recent') {
    setActiveNavItem('recent');
    renderRecent();
  } else if (page === 'saved') {
    setActiveNavItem('saved');
    renderSaved();
  } else if (page === 'about') {
    setActiveNavItem('about');
    renderAboutPage();
  } else if (page === 'changelog') {
    setActiveNavItem('changelog');
    renderChangelog();
  } else if (page === 'settings') {
    setActiveNavItem('settings');
    renderSettings();
  } else if (page === 'privacy') {
    setActiveNavItem('privacy');
    renderPrivacy();
  } else if (page === 'terms') {
    setActiveNavItem('');
    renderTerms();
  } else if (page === 'support') {
    setActiveNavItem('support');
    renderSupportPage(pageWrap, APP_NAME, arg === 'upi');
  } else {
    setActiveNavItem('home');
    renderHome();
  }
  pageWrap.append(buildFooter(APP_NAME));
  screen.scrollTop = keepScroll ? y : 0;
}

async function boot() {
  await setLang(initialLang);
  buildNav();
  buildTopbar();
  mobileNav = buildMobileNav();
  mobileMoreBackdrop = buildMobileMoreSheet();
  buildSearchModal();
  buildLangModal();
  buildUploadModal();
  updateChromeStrings();
  navBackdrop.addEventListener('click', () => setNavOpen(false));
  screen.append(pageWrap);
  mainCol.append(topbar, screen);
  app.append(navBackdrop, nav, mainCol, mobileNav, mobileMoreBackdrop, searchBackdrop, langBackdrop, uploadBackdrop);
  document.getElementById('app')!.append(app);

  initPrivacyMeter((m) => {
    meter = m;
    refreshMeter();
  });

  speedInsights = injectSpeedInsights({
    framework: 'vite',
    route: `/${location.hash.replace(/^#\/?/, '')}`,
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    document.querySelectorAll<HTMLElement>('button[hidden]').forEach((b) => {
      if (b.textContent === t('welcome.install')) b.hidden = false;
    });
  });

  window.addEventListener('hashchange', () => route());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (mobileMoreOpen) closeMobileMore(true);
      if (navOpen) setNavOpen(false);
      if (uploadModalOpen) closeUploadModal(true);
      if (langModalOpen) closeLangModal(true);
      if (modalOpen) closeSearchModal(true);
      return;
    }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? '');
    const wantsSearch = ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing);
    if (!wantsSearch || app.classList.contains('is-welcome')) return;
    e.preventDefault();
    if (modalOpen) closeSearchModal(true);
    else openSearchModal();
  });

  route();

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  }
}

void boot();
