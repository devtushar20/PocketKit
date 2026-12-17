import { PDFDocument } from 'pdf-lib';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { t } from '../i18n';

export const pdfOptimize: Tool = {
  id: 'pdf-optimize', name: 'Optimize PDF', description: 'Lossless PDF clean-up: packs objects and removes metadata to save space.', category: 'PDF',
  keywords: ['compress', 'optimize', 'reduce', 'size', 'shrink', 'pdf', 'metadata', 'smaller'], icon: '🗜️',
  mount(root) {
    const list = h('div', { class: 'results' });
    root.append(dropzone({ accept: '.pdf,application/pdf', title: t('t.pdfOpt.dropTitle'), hint: t('t.pdfOpt.dropHint'), onFiles: (f) => void run(f) }), list,
      h('p', { class: 'fine' }, t('t.pdfOpt.note')));
    async function run(files: File[]) {
      for (const f of files) {
        const row = h('div', { class: 'item' }, h('div', { class: 'item-name' }, f.name), h('div', { class: 'muted' }, t('c.working'))); list.append(row);
        try {
          const doc = await PDFDocument.load(await f.arrayBuffer(), { updateMetadata: false });
          doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]); doc.setCreator(''); doc.setProducer('');
          const out = await doc.save({ useObjectStreams: true }); row.replaceChildren(h('div', { class: 'item-name' }, f.name));
          if (out.length < f.size) { const pct = Math.round((1 - out.length / f.size) * 100); row.append(h('div', { class: 'item-meta' }, `${formatBytes(f.size)} → ${formatBytes(out.length)} (−${pct}%)`), h('button', { class: 'btn small', onClick: () => download(toBlob(out, 'application/pdf'), `${baseName(f.name)}-optimized.pdf`) }, t('c.download')));
          } else row.append(h('div', { class: 'item-meta' }, t('t.pdfOpt.compact', { size: formatBytes(f.size) })));
        } catch { row.replaceChildren(h('div', { class: 'item-name' }, f.name), h('div', { class: 'err' }, t('c.cannotReadPdf'))); }
      }
    }
  },
};
