import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t } from '../i18n';

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
function parse(s: string): [number, number, number] | null {
  s = s.trim().toLowerCase(); let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (m) { const x = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as [number, number, number]; }
  m = /^rgb\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)\s*\)$/.exec(s); if (m) return [+m[1], +m[2], +m[3]].map((v) => clamp(v, 0, 255)) as [number, number, number];
  m = /^hsl\(\s*(\d+)[,\s]+(\d+)%[,\s]+(\d+)%\s*\)$/.exec(s);
  if (m) { const hh = +m[1] % 360, ss = +m[2] / 100, l = +m[3] / 100, a = ss * Math.min(l, 1 - l), f = (n: number) => { const k = (n + hh / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
  return null;
}
function toHsl([r, g, b]: number[]): string {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)); let hu = 0;
  if (d) hu = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `hsl(${Math.round((hu * 60 + 360) % 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

export const colorConverter: Tool = {
  id: 'color-converter', name: 'Color Converter', description: 'Convert colors between HEX, RGB and HSL, with a picker and contrast check.', category: 'Developer',
  keywords: ['color', 'colour', 'hex', 'rgb', 'hsl', 'picker', 'contrast', 'css'], icon: '🎨',
  mount(root) {
    const inp = h('input', { class: 'field', value: '#4c6ef5', spellcheck: 'false', onInput: () => update(inp.value) });
    const pick = h('input', { type: 'color', value: '#4c6ef5', style: 'width:100%;height:3rem', onInput: () => { inp.value = pick.value; update(pick.value); } });
    const sw = h('div', { style: 'height:5rem;border:2px solid var(--line);border-radius:14px;margin:.75rem 0' }), res = h('div', { class: 'results' }), status = h('div', { class: 'status', role: 'status' });
    root.append(pick, inp, sw, res, status, h('p', { class: 'fine' }, t('t.color.note'))); update(inp.value);
    function update(v: string) {
      res.replaceChildren(); const c = parse(v);
      if (!c) { status.className = 'status bad'; status.textContent = t('t.color.invalid'); return; }
      status.textContent = ''; sw.style.background = `rgb(${c})`;
      const lum = (x: number[]) => x.map((k) => { k /= 255; return k <= 0.03928 ? k / 12.92 : ((k + 0.055) / 1.055) ** 2.4; }).reduce((a, k, i) => a + k * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), L = lum(c);
      const rows: [string, string][] = [['HEX', '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('')], ['RGB', `rgb(${c.join(', ')})`], ['HSL', toHsl(c)],
        [t('t.color.onWhite'), `${ratio(L, 1).toFixed(2)}:1 ${ratio(L, 1) >= 4.5 ? t('t.color.pass') : t('t.color.fail')}`], [t('t.color.onBlack'), `${ratio(L, 0).toFixed(2)}:1 ${ratio(L, 0) >= 4.5 ? t('t.color.pass') : t('t.color.fail')}`]];
      rows.forEach(([k, val], i) => res.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, val), i < 3 ? h('button', { class: 'btn small', onClick: () => void copyText(val, status) }, t('c.copy')) : null)));
    }
  },
};
