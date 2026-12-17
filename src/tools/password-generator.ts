import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t } from '../i18n';

const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.?/' };
type SetName = keyof typeof SETS;

// Unbiased random int in [0, n) using rejection sampling.
function rnd(n: number): number {
  const lim = Math.floor(0x100000000 / n) * n, b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= lim);
  return b[0] % n;
}

export const passwordGenerator: Tool = {
  id: 'password-generator', name: 'Password Generator', description: 'Create strong random passwords with your browser’s secure random source.', category: 'Security',
  keywords: ['password', 'random', 'secure', 'generate', 'strong', 'passphrase'], icon: '🔑',
  mount(root) {
    const on: Record<SetName, boolean> = { lower: true, upper: true, digits: true, symbols: true };
    let len = 16, noAmbig = false;
    const out = h('div', { class: 'out', style: 'font-size:1.15rem;font-weight:700' }), status = h('div', { class: 'status', role: 'status' });
    const bar = h('i'), label = h('div', { class: 'muted' }), lenVal = h('span', { class: 'val' }, '16');
    const box = (name: SetName, text: string) => h('label', {}, h('input', { type: 'checkbox', checked: true, onChange: (e: Event) => { on[name] = (e.target as HTMLInputElement).checked; gen(); } }), ` ${text}`);
    root.append(out, h('div', { class: 'meter' }, bar), label,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => void copyText(out.textContent ?? '', status) }, t('c.copy')), h('button', { class: 'btn', onClick: gen }, t('c.regenerate'))), status,
      h('div', { class: 'panel controls' },
        h('label', {}, h('span', {}, t('t.pw.length'), lenVal), h('input', { type: 'range', min: '8', max: '64', value: '16', onInput: (e: Event) => { len = Number((e.target as HTMLInputElement).value); lenVal.textContent = String(len); gen(); } })),
        h('div', { class: 'checks' }, box('lower', 'a–z'), box('upper', 'A–Z'), box('digits', '0–9'), box('symbols', '!@#$'),
          h('label', {}, h('input', { type: 'checkbox', onChange: (e: Event) => { noAmbig = (e.target as HTMLInputElement).checked; gen(); } }), t('t.pw.noAmbig')))));
    gen();

    function gen() {
      const strip = (s: string) => (noAmbig ? s.replace(/[0OolI1]/g, '') : s);
      const sets = (Object.keys(SETS) as SetName[]).filter((k) => on[k]).map((k) => strip(SETS[k]));
      if (!sets.length) { out.textContent = t('t.pw.pickOne'); bar.style.width = '0'; label.textContent = ''; return; }
      const pool = sets.join('');
      const chars = sets.map((s) => s[rnd(s.length)]); // at least one from each chosen type
      while (chars.length < len) chars.push(pool[rnd(pool.length)]);
      for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
      out.textContent = chars.slice(0, Math.max(len, sets.length)).join('');
      const bits = Math.round(len * Math.log2(pool.length));
      const name = bits < 50 ? t('t.pw.weak') : bits < 80 ? t('t.pw.okay') : bits < 110 ? t('t.pw.strong') : t('t.pw.veryStrong');
      bar.style.width = `${Math.min(100, (bits / 128) * 100)}%`; label.textContent = t('t.pw.entropy', { level: name, bits });
      status.textContent = '';
    }
  },
};
