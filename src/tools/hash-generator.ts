import type { Tool } from '../types';
import { h, clear, dropzone, copyText, formatBytes } from '../ui';
import { t } from '../i18n';

const ALGOS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const;
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

export const hashGenerator: Tool = {
  id: 'hash-generator', name: 'Hash Generator', description: 'SHA-1, SHA-256, SHA-384 and SHA-512 hashes of text or files.', category: 'Security',
  keywords: ['hash', 'sha', 'sha256', 'checksum', 'digest', 'verify', 'integrity'], icon: '#️⃣',
  mount(root) {
    let data: Uint8Array = new Uint8Array(), upper = false, token = 0, timer: number | undefined;
    const results = h('div', { class: 'results' }), status = h('div', { class: 'status', role: 'status' });
    const text = h('textarea', { class: 'code', style: 'min-height:20vh', placeholder: t('t.hash.ph'), spellcheck: 'false', onInput: () => { data = new TextEncoder().encode(text.value); status.textContent = ''; sched(); } });
    const cmp = h('input', { class: 'field', placeholder: t('t.hash.cmpPh'), spellcheck: 'false', onInput: sched });
    root.append(text, dropzone({ accept: '*/*', multiple: false, title: t('t.hash.dropTitle'), hint: t('t.hash.dropHint'), onFiles: (f) => void useFile(f[0]) }),
      h('div', { class: 'row' }, h('label', { class: 'checks' }, h('span', {}, h('input', { type: 'checkbox', onChange: (e: Event) => { upper = (e.target as HTMLInputElement).checked; sched(); } }), t('t.hash.upper')))),
      results, h('div', { class: 'panel' }, h('h2', {}, t('t.hash.verify')), cmp), status,
      h('p', { class: 'fine' }, t('t.hash.note')));
    sched();

    async function useFile(f: File) { status.textContent = t('t.hash.reading', { name: f.name }); text.value = ''; data = new Uint8Array(await f.arrayBuffer()); status.textContent = `${f.name} · ${formatBytes(f.size)}`; sched(); }
    function sched() { window.clearTimeout(timer); timer = window.setTimeout(() => void compute(), 120); }
    async function compute() {
      const id = ++token;
      const sums = await Promise.all(ALGOS.map(async (a) => { const s = hex(await crypto.subtle.digest(a, data as unknown as BufferSource)); return [a, upper ? s.toUpperCase() : s] as const; }));
      if (id !== token) return;
      clear(results);
      const want = cmp.value.trim().toLowerCase().replace(/\s+/g, '');
      sums.forEach(([a, s]) => {
        const hit = want && s.toLowerCase() === want;
        results.append(h('div', { class: 'item' }, h('div', { class: 'item-meta' }, a, hit ? h('span', { class: 'good' }, t('t.hash.match')) : null),
          h('div', { class: 'item-name', style: 'flex-basis:100%;font:.8rem ui-monospace,Menlo,monospace' }, s), h('button', { class: 'btn small', onClick: () => void copyText(s, status) }, t('c.copy'))));
      });
    }
    return () => { window.clearTimeout(timer); token++; };
  },
};
