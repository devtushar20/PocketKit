import type { Tool } from '../types';
import { h, clear, copyText } from '../ui';
import { t } from '../i18n';

export const urlCodec: Tool = {
  id: 'url-codec', name: 'URL Encode/Decode', description: 'Percent-encode or decode text and URLs, and inspect query parameters.', category: 'Developer',
  keywords: ['url', 'encode', 'decode', 'percent', 'query', 'uri', 'parameters', 'escape'], icon: '🔗',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:16vh', spellcheck: 'false', placeholder: t('t.url.ph'), onInput: parse }), out = h('textarea', { class: 'code', style: 'min-height:16vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' }), params = h('div', { class: 'results' });
    const go = (fn: (s: string) => string) => () => { try { out.value = fn(inp.value); status.className = 'status ok'; status.textContent = t('c.done'); } catch { status.className = 'status bad'; status.textContent = t('t.url.bad'); } };
    root.append(inp, h('div', { class: 'toolbar', style: 'margin-top:.6rem' },
      h('button', { class: 'btn primary', onClick: go(encodeURIComponent) }, t('t.url.encode')), h('button', { class: 'btn', onClick: go(encodeURI) }, t('t.url.encodeFull')), h('button', { class: 'btn', onClick: go((s) => decodeURIComponent(s.replace(/\+/g, ' '))) }, t('t.url.decode')),
      h('button', { class: 'btn ghost', onClick: () => void copyText(out.value, status) }, t('c.copy'))), out, status, h('h2', { style: 'margin-top:1rem' }, t('t.url.params')), params);
    function parse() {
      clear(params); let u: URL; try { u = new URL(inp.value.trim()); } catch { params.append(h('p', { class: 'muted' }, t('t.url.pasteFull'))); return; }
      const rows: [string, string][] = [[t('t.url.host'), u.host], [t('t.url.path'), u.pathname], ...Array.from(u.searchParams, ([k, v]) => [k, v] as [string, string])];
      rows.forEach(([k, v]) => params.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, v))));
    }
    parse();
  },
};
