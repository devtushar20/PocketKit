import type { Tool } from '../types';
import { h, download } from '../ui';
import { encodeQr, maxBytes, type Ecl } from '../qr';
import { t } from '../i18n';

const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');

export const qrGenerator: Tool = {
  id: 'qr-generator', name: 'QR Code Generator', description: 'Make QR codes for links, text, Wi-Fi and email. Download as PNG or SVG.', category: 'Business',
  keywords: ['qr', 'qr code', 'barcode', 'link', 'wifi', 'url', 'scan', 'generate', 'email'], icon: '📱',
  mount(root) {
    let kind = 'text', ecl: Ecl = 'M', px = 512, fg = '#202020', bg = '#ffffff', sec = 'WPA';
    const f = (ph: string, type = 'text') => h('input', { class: 'field', type, placeholder: ph, spellcheck: 'false', autocapitalize: 'off', onInput: draw });
    const text = h('textarea', { class: 'code', style: 'min-height:14vh', placeholder: t('t.qr.textPh'), spellcheck: 'false', onInput: draw });
    const ssid = f(t('t.qr.ssid')), pass = f(t('t.qr.pass')), to = f(t('t.qr.email'), 'email'), subj = f(t('t.qr.subj')), body = f(t('t.qr.body'));
    const secSel = h('select', { onChange: (e: Event) => { sec = (e.target as HTMLSelectElement).value; draw(); } }, h('option', { value: 'WPA' }, t('t.qr.wpa')), h('option', { value: 'WEP' }, t('t.qr.wep')), h('option', { value: 'nopass' }, t('t.qr.nopass')));
    const panes: Record<string, HTMLElement> = { text, wifi: h('div', { class: 'controls' }, ssid, pass, h('label', {}, t('t.qr.security'), secSel)), email: h('div', { class: 'controls' }, to, subj, body) };
    const tab = (k: string, label: string) => h('button', { class: `chip${k === kind ? ' on' : ''}`, onClick: (e: Event) => { kind = k; Object.entries(panes).forEach(([n, el]) => (el.hidden = n !== k)); (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target)); draw(); } }, label);
    Object.entries(panes).forEach(([n, el]) => (el.hidden = n !== kind));
    const canvas = h('canvas', { style: 'max-width:100%;height:auto;border:2px solid var(--line);border-radius:14px;image-rendering:pixelated;background:#fff', 'aria-label': t('t.qr.aria') }) as HTMLCanvasElement;
    const status = h('div', { class: 'status', role: 'status' }), png = h('button', { class: 'btn primary', disabled: true, onClick: () => canvas.toBlob((b) => b && download(b, 'qr-code.png')) }, t('t.qr.dlPng'));
    const svg = h('button', { class: 'btn', disabled: true, onClick: () => cur && download(new Blob([toSvg(cur)], { type: 'image/svg+xml' }), 'qr-code.svg') }, t('t.qr.dlSvg'));
    const color = (label: string, v: string, set: (c: string) => void) => h('label', {}, label, h('input', { type: 'color', value: v, style: 'width:100%;height:2.5rem', onInput: (e: Event) => { set((e.target as HTMLInputElement).value); draw(); } }));
    root.append(h('div', { class: 'seg' }, tab('text', t('t.qr.tabText')), tab('wifi', t('t.qr.tabWifi')), tab('email', t('t.qr.tabEmail'))), ...Object.values(panes),
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.qr.ecl'), h('select', { onChange: (e: Event) => { ecl = (e.target as HTMLSelectElement).value as Ecl; draw(); } }, h('option', { value: 'L' }, t('t.qr.eclL')), h('option', { value: 'M', selected: true }, t('t.qr.eclM')), h('option', { value: 'Q' }, t('t.qr.eclQ')), h('option', { value: 'H' }, t('t.qr.eclH')))),
        h('label', {}, t('t.qr.size'), h('select', { onChange: (e: Event) => { px = Number((e.target as HTMLSelectElement).value); draw(); } }, h('option', { value: '256' }, '256 px'), h('option', { value: '512', selected: true }, '512 px'), h('option', { value: '1024' }, '1024 px'))),
        color(t('t.qr.dark'), fg, (c) => (fg = c)), color(t('t.qr.light'), bg, (c) => (bg = c))),
      h('div', { style: 'text-align:center;margin:1rem 0' }, canvas), status, h('div', { class: 'row' }, png, svg),
      h('p', { class: 'fine' }, t('t.qr.note')));

    let cur: { size: number; modules: boolean[][] } | undefined;
    function payload(): string {
      if (kind === 'wifi') return ssid.value ? `WIFI:T:${sec};S:${esc(ssid.value)};${sec === 'nopass' ? '' : `P:${esc(pass.value)};`};` : '';
      if (kind === 'email') { if (!to.value) return ''; const q = [subj.value && `subject=${encodeURIComponent(subj.value)}`, body.value && `body=${encodeURIComponent(body.value)}`].filter(Boolean).join('&'); return `mailto:${to.value}${q ? `?${q}` : ''}`; }
      return text.value;
    }
    function toSvg(q: { size: number; modules: boolean[][] }): string {
      const n = q.size + 8; let d = ''; q.modules.forEach((r, y) => r.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
    }
    function draw() {
      const data = payload(); cur = undefined; png.disabled = svg.disabled = true;
      if (!data) { canvas.hidden = true; status.className = 'status'; status.textContent = t('t.qr.empty'); return; }
      try {
        const q = encodeQr(data, ecl); cur = q; const n = q.size + 8, s = Math.max(1, Math.floor(px / n)); canvas.hidden = false; canvas.width = canvas.height = n * s;
        const c = canvas.getContext('2d')!; c.fillStyle = bg; c.fillRect(0, 0, n * s, n * s); c.fillStyle = fg;
        q.modules.forEach((r, y) => r.forEach((on, x) => { if (on) c.fillRect((x + 4) * s, (y + 4) * s, s, s); }));
        canvas.style.width = `${Math.min(px, 320)}px`; png.disabled = svg.disabled = false; status.className = 'status ok'; status.textContent = t('t.qr.meta', { bytes: new TextEncoder().encode(data).length, ver: q.version, max: maxBytes(ecl) });
      } catch (e) { canvas.hidden = true; status.className = 'status bad'; status.textContent = e instanceof Error ? e.message : t('t.qr.err'); }
    }
    draw();
  },
};
