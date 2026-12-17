import { brandLogo, h, copyText } from './ui';
import { t, tCategory } from './i18n';

export const GITHUB_SPONSORS_URL = '<GITHUB_SPONSORS_URL>';
export const UPI_ID = '<UPI_ID>';
export const CONTACT_EMAIL = '<CONTACT_EMAIL>';
export const REPO_URL = '<REPO_URL>';

export function isConfiguredValue(v: string): boolean {
  const s = v.trim();
  return s.length > 0 && !(s.startsWith('<') && s.endsWith('>'));
}

export function isValidHttpUrl(v: string): boolean {
  return isConfiguredValue(v) && /^https?:\/\//i.test(v.trim());
}

export interface Sponsor {
  name: string;
  pitch: string;
  logo: string;
  url: string;
}

// Add real sponsors here with local repo logo paths (never hotlinked).
// Leave empty until a real sponsor exists; never show placeholder or fake sponsors.
export const SPONSORS: Sponsor[] = [];

const CUP_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <g class="steam"><path d="M25 21c-3-3 3-5 0-9"/><path d="M32 20c-3-3 3-5 0-9"/><path d="M39 21c-3-3 3-5 0-9"/></g>
  <path class="saucer" d="M9 56h46"/>
  <path class="handle" d="M51 32h3a5 5 0 0 1 0 11h-4.5"/>
  <path class="bowl" d="M13 28h38v7c0 11-8 19-19 19s-19-8-19-19z"/>
  <ellipse class="tea" cx="32" cy="28" rx="19" ry="4.5"/>
  <path class="foam" d="M24 28.5q4 2 8 0"/>
  <path class="heart" d="M32 47c-5-3-7-5.5-7-8a3.6 3.6 0 0 1 7-1.3a3.6 3.6 0 0 1 7 1.3c0 2.5-2 5-7 8z"/>
</svg>`;

export function cupBox(): HTMLElement {
  const box = h('span', { class: 'cupbox', 'aria-hidden': 'true' });
  box.innerHTML = CUP_SVG;
  return box;
}

export function matchaButton(opts: {
  variant?: 'sm' | 'regular' | 'lg' | 'link';
  href?: string;
  external?: boolean;
} = {}): HTMLElement {
  const variant = opts.variant ?? 'regular';
  const cls =
    variant === 'link'
      ? 'matcha-link hoverable'
      : variant === 'regular'
        ? 'matcha-btn hoverable'
        : `matcha-btn ${variant} hoverable`;
  const targetHref = opts.href && (opts.href.startsWith('#') || isValidHttpUrl(opts.href)) ? opts.href : '#/support';
  const props: Record<string, unknown> = {
    class: cls,
    href: targetHref,
  };
  if (opts.external && isValidHttpUrl(targetHref)) {
    props.target = '_blank';
    props.rel = 'noopener noreferrer';
  }
  return h('a', props, cupBox(), t('support.buyMatcha'));
}

export function sponsorMailHref(): string {
  return `mailto:${CONTACT_EMAIL}?subject=Sponsoring%20Pocketkit`;
}

function sponsorSlotCard(s: Sponsor): HTMLElement {
  return h(
    'a',
    { class: 'slot is-sponsored', href: s.url, target: '_blank', rel: 'noopener noreferrer' },
    h('span', { class: 'sponsored-tag' }, t('support.sponsoredTag')),
    h('img', { class: 'sponsor-logo', src: s.logo, alt: `${s.name} logo` }),
    h('strong', {}, s.name),
    h('span', { class: 'sub' }, s.pitch),
  );
}

function openSponsorSlot(): HTMLElement {
  return h(
    'a',
    { class: 'slot', href: sponsorMailHref(), target: '_blank', rel: 'noopener noreferrer' },
    h('span', { class: 'plus', 'aria-hidden': 'true' }, '+'),
    h('strong', {}, t('support.slotTitle')),
    h('span', { class: 'sub' }, t('support.slotSub')),
  );
}

export function homeSponsorStrip(): HTMLElement {
  if (SPONSORS.length > 0) {
    return h(
      'div',
      { class: 'home-sponsors' },
      ...SPONSORS.slice(0, 3).map(sponsorSlotCard),
    );
  }
  return h(
    'a',
    { class: 'sponsor-strip', href: '#/support' },
    h('span', {}, h('strong', {}, t('support.stripBold')), t('support.stripSub')),
    h('span', { class: 'strip-arrow', 'aria-hidden': 'true' }, '→'),
  );
}

export function buildFooter(appName = 'Pocketkit'): HTMLElement {
  const footerCats: [string, string][] = [
    ['PDF', '#/tools/pdf'],
    ['Images & Media', '#/tools/images-media'],
    ['Developer', '#/tools/developer'],
    ['Data', '#/tools/data'],
    ['Text', '#/tools/text'],
    ['Business', '#/tools/business'],
    ['Security', '#/tools/security'],
  ];

  const resourceLinks: HTMLElement[] = [
    h('a', { class: 'foot-nav-link', href: '#/saved' }, t('footer.saved')),
    h('a', { class: 'foot-nav-link', href: '#/support' }, t('footer.support')),
  ];
  if (isValidHttpUrl(REPO_URL)) {
    resourceLinks.push(h('a', { class: 'foot-nav-link', href: REPO_URL, target: '_blank', rel: 'noopener noreferrer' }, t('support.footerGithub')));
  }
  if (isValidHttpUrl(GITHUB_SPONSORS_URL)) {
    resourceLinks.push(h('a', { class: 'foot-nav-link', href: GITHUB_SPONSORS_URL, target: '_blank', rel: 'noopener noreferrer' }, t('support.footerSponsors')));
  }
  if (isConfiguredValue(CONTACT_EMAIL) && CONTACT_EMAIL.includes('@')) {
    resourceLinks.push(h('a', { class: 'foot-nav-link', href: `mailto:${CONTACT_EMAIL}` }, t('footer.contact')));
  }

  return h(
    'footer',
    { class: 'foot' },
    h(
      'div',
      { class: 'foot-cols' },
      h(
        'div',
        { class: 'foot-brand' },
        h('a', { class: 'foot-brand-link', href: '#/' }, brandLogo('logo'), h('strong', {}, appName)),
        h('p', { class: 'foot-desc' }, t('footer.desc')),
      ),
      h(
        'div',
        { class: 'foot-col' },
        h('h3', { class: 'foot-title' }, t('footer.categories')),
        h('ul', { class: 'foot-list' }, ...footerCats.map(([label, href]) => h('li', {}, h('a', { class: 'foot-nav-link', href }, tCategory(label))))),
      ),
      h(
        'div',
        { class: 'foot-col' },
        h('h3', { class: 'foot-title' }, t('footer.guides')),
        h(
          'ul',
          { class: 'foot-list' },
          h('li', {}, h('a', { class: 'foot-nav-link', href: '#/privacy' }, t('footer.guidePrivacy'))),
          h('li', {}, h('a', { class: 'foot-nav-link', href: '#/tools' }, t('footer.guideTools'))),
          h('li', {}, h('a', { class: 'foot-nav-link', href: '#/terms' }, t('terms.title'))),
        ),
      ),
      h(
        'div',
        { class: 'foot-col' },
        h('h3', { class: 'foot-title' }, t('footer.resources')),
        h('ul', { class: 'foot-list' }, ...resourceLinks.map((a) => h('li', {}, a))),
      ),
    ),
    h(
      'div',
      { class: 'foot-bar' },
      h('span', {}, t('support.footerText')),
      h(
        'div',
        { class: 'foot-links' },
        h('a', { class: 'foot-link', href: '#/privacy' }, t('footer.privacy')),
        h('a', { class: 'foot-link', href: '#/terms' }, t('footer.terms')),
        matchaButton({ variant: 'link', href: isValidHttpUrl(GITHUB_SPONSORS_URL) ? GITHUB_SPONSORS_URL : '#/support', external: true }),
      ),
    ),
  );
}

export function renderSupportPage(pageWrap: HTMLElement, appName: string): void {
  document.title = `${t('support.pageTitle', { app: appName })}`;

  const upiStatus = h('div', { class: 'status', role: 'status' });
  const qrFallback = h('div', { class: 'upi-missing', hidden: true }, t('support.upiMissing'));
  const qrImg = h('img', {
    class: 'upi-qr',
    src: './support/upi-qr.png',
    alt: t('support.upiQrAlt'),
  });
  qrImg.addEventListener('error', () => {
    qrImg.hidden = true;
    qrFallback.hidden = false;
  });

  const activeSponsors = SPONSORS.slice(0, 3);
  const openCount = Math.max(0, 3 - activeSponsors.length);
  const slots = [
    ...activeSponsors.map(sponsorSlotCard),
    ...Array.from({ length: openCount }, () => openSponsorSlot()),
  ];

  pageWrap.append(
    h('div', { class: 'page-head' }, h('h1', {}, t('support.pageTitle', { app: appName })), h('p', { class: 'muted' }, t('support.pageSub'))),
    h(
      'div',
      { class: 'support-grid' },
      h(
        'section',
        { class: 'card support-hero' },
        h('div', { class: 'eyebrow' }, t('support.projectKicker')),
        h('h2', {}, t('support.buyMatcha')),
        h('p', { class: 'desc' }, t('support.heroDesc')),
        h(
          'div',
          { class: 'support-actions' },
          matchaButton({ variant: 'lg', href: GITHUB_SPONSORS_URL, external: true }),
          h('a', { class: 'btn', href: GITHUB_SPONSORS_URL, target: '_blank', rel: 'noopener noreferrer' }, t('support.sponsorGithub')),
          h('a', { class: 'btn secondary', href: REPO_URL, target: '_blank', rel: 'noopener noreferrer' }, t('support.repoBtn')),
        ),
      ),
      h(
        'section',
        { class: 'card upi-card', id: 'upi' },
        h('div', { class: 'eyebrow' }, t('support.upiKicker')),
        h('div', { class: 'upi-wrap' }, qrImg, qrFallback),
        h(
          'div',
          { class: 'upi-row' },
          h('code', { class: 'upi-id' }, UPI_ID),
          h('button', { class: 'btn small', type: 'button', onClick: () => void copyText(UPI_ID, upiStatus) }, t('support.copyUpi')),
        ),
        upiStatus,
      ),
    ),
    h(
      'section',
      { class: 'sponsors' },
      h('h2', {}, t('support.sponsorsTitle')),
      h('p', { class: 'intro' }, t('support.sponsorsIntro')),
      h('div', { class: 'slots' }, ...slots),
      h(
        'div',
        { class: 'sponsor-foot' },
        h('span', {}, t('support.wantSlot')),
        h('a', { class: 'btn', href: sponsorMailHref(), target: '_blank', rel: 'noopener noreferrer' }, t('support.emailMe')),
      ),
      h(
        'div',
        { class: 'two' },
        h(
          'div',
          { class: 'panel' },
          h('h4', {}, t('support.whatGetTitle')),
          h(
            'ul',
            {},
            h('li', {}, t('support.whatGet1')),
            h('li', {}, t('support.whatGet2')),
            h('li', {}, t('support.whatGet3')),
          ),
        ),
        h(
          'div',
          { class: 'panel' },
          h('h4', {}, t('support.fundedTitle')),
          h('p', {}, t('support.fundedBody')),
          h('div', { style: 'margin-top:12px' }, matchaButton({ variant: 'sm', href: GITHUB_SPONSORS_URL, external: true })),
        ),
      ),
    ),
  );
}
