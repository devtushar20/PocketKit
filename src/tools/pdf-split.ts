import { PDFDocument } from 'pdf-lib';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { makeZip } from '../zip';
import { t } from '../i18n';

/** "1-3, 5, 8-" -> zero-based page indexes (deduped, in order). Throws on bad input. */
function parseRanges(text: string, total: number): number[] {
  const out: number[] = [];
  for (const part of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d*)\s*-\s*(\d*)$/.exec(part) ?? /^(\d+)$/.exec(part);
    if (!m) throw new Error(t('t.pdfRot.badRange', { part }));
    const a = m[2] === undefined ? Number(m[1]) : m[1] ? Number(m[1]) : 1;
    const b = m[2] === undefined ? a : m[2] ? Number(m[2]) : total;
    if (a < 1 || b > total || a > b) throw new Error(t('t.pdfRot.outOfRange', { part, total }));
    for (let p = a; p <= b; p++) if (!out.includes(p - 1)) out.push(p - 1);
  }
  if (!out.length) throw new Error(t('t.pdfSpl.enterOne'));
  return out;
}

export const pdfSplit: Tool = {
  id: 'pdf-split', name: 'Split PDF', description: 'Extract page ranges or split a PDF into single pages.', category: 'PDF',
  keywords: ['split', 'extract', 'pages', 'separate', 'range', 'pdf'], icon: '✂️',
  mount(root) {
    let file: File | undefined, src: PDFDocument | undefined, busy = false;
    const info = h('div', { class: 'muted' }), status = h('div', { class: 'status', role: 'status' });
    const range = h('input', { class: 'field', placeholder: t('t.pdfSpl.rangePh'), 'aria-label': t('t.pdfSpl.rangeAria') });
    const everyN = h('input', { type: 'number', min: '1', value: '1', 'aria-label': t('t.pdfSpl.perFileAria') });
    const panel = h('div', { class: 'panel', hidden: true },
      h('h2', {}, t('t.pdfSpl.extractTitle')), h('p', { class: 'muted' }, t('t.pdfSpl.extractDesc')), range,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => void work('extract') }, t('t.pdfSpl.extractBtn'))),
      h('h2', { style: 'margin-top:1.25rem' }, t('t.pdfSpl.splitTitle')),
      h('div', { class: 'row' }, t('t.pdfSpl.every'), everyN, t('t.pdfSpl.pageUnit'), h('span', { class: 'spacer' }), h('button', { class: 'btn', onClick: () => void work('split') }, t('t.pdfSpl.splitBtn'))));
    root.append(dropzone({ accept: '.pdf,application/pdf', multiple: false, title: t('t.pdfSpl.dropTitle'), onFiles: (f) => void load(f[0]) }), info, panel, status);

    async function load(f: File) {
      status.className = 'status'; status.textContent = t('c.reading');
      try { src = await PDFDocument.load(await f.arrayBuffer()); file = f; } catch { src = undefined; panel.hidden = true; info.textContent = ''; status.className = 'status bad'; status.textContent = t('c.cannotReadPdf'); return; }
      info.textContent = t('t.pdfRot.info', { name: f.name, pages: src.getPageCount(), size: formatBytes(f.size) }); panel.hidden = false; status.textContent = '';
    }
    async function pick(indexes: number[]): Promise<Uint8Array> {
      const out = await PDFDocument.create();
      (await out.copyPages(src!, indexes)).forEach((p) => out.addPage(p));
      return out.save();
    }
    async function work(kind: 'extract' | 'split') {
      if (!src || !file || busy) return;
      busy = true; status.className = 'status'; status.textContent = t('c.working');
      try {
        const total = src.getPageCount(), base = baseName(file.name);
        if (kind === 'extract') {
          const bytes = await pick(parseRanges(range.value, total));
          download(toBlob(bytes, 'application/pdf'), `${base}-extract.pdf`); status.textContent = t('t.imgPdf.done', { size: formatBytes(bytes.length) });
        } else {
          const n = Math.max(1, Math.floor(Number(everyN.value) || 1)), files: { name: string; data: Uint8Array }[] = [];
          for (let s = 0; s < total; s += n) {
            const idx = Array.from({ length: Math.min(n, total - s) }, (_, k) => s + k);
            files.push({ name: `${base}-${idx.length === 1 ? `p${s + 1}` : `p${s + 1}-${s + idx.length}`}.pdf`, data: await pick(idx) });
          }
          download(makeZip(files), `${base}-split.zip`); status.textContent = t('t.pdfSpl.doneFiles', { count: files.length });
        }
        status.className = 'status ok';
      } catch (e) { status.className = 'status bad'; status.textContent = e instanceof Error ? e.message : t('t.pdfSpl.failed'); } finally { busy = false; }
    }
  },
};
