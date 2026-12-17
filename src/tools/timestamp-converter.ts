import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t, formatDate, getLang } from '../i18n';

export const timestampConverter: Tool = {
  id: 'timestamp-converter', name: 'Timestamp Converter', description: 'Convert Unix timestamps to readable dates and back.', category: 'Developer',
  keywords: ['unix', 'epoch', 'timestamp', 'date', 'time', 'iso', 'utc', 'convert'], icon: '🕒',
  mount(root) {
    const inp = h('input', { class: 'field', value: String(Math.floor(Date.now() / 1000)), spellcheck: 'false', onInput: update }), res = h('div', { class: 'results' }), status = h('div', { class: 'status', role: 'status' });
    root.append(h('p', { class: 'muted' }, t('t.ts.hint')), inp,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => { inp.value = String(Math.floor(Date.now() / 1000)); update(); } }, t('t.ts.now'))), res, status); update();
    function update() {
      res.replaceChildren(); const v = inp.value.trim(); let d: Date;
      if (/^-?\d+$/.test(v)) { const n = Number(v); d = new Date(Math.abs(n) < 1e11 ? n * 1000 : n); } else d = new Date(v);
      if (!v || isNaN(d.getTime())) { status.className = 'status bad'; status.textContent = v ? t('t.ts.bad') : ''; return; }
      status.textContent = '';
      const rows: [string, string][] = [[t('t.ts.unixS'), String(Math.floor(d.getTime() / 1000))], [t('t.ts.unixMs'), String(d.getTime())], [t('t.ts.iso'), d.toISOString()], [t('t.ts.utc'), d.toUTCString()],
        [t('t.ts.local'), formatDate(d, { dateStyle: 'full', timeStyle: 'long' })], [t('t.ts.rel'), new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto' }).format(Math.round((d.getTime() - Date.now()) / 86400000), 'day')]];
      rows.forEach(([k, val]) => res.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, val), h('button', { class: 'btn small', onClick: () => void copyText(val, status) }, t('c.copy')))));
    }
  },
};
