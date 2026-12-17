import { PDFDocument } from 'pdf-lib';
import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, toBlob } from '../ui';
import { t } from '../i18n';

async function embedBytes(f: File): Promise<{ bytes: Uint8Array; jpg: boolean }> {
  if (f.type === 'image/jpeg' || f.type === 'image/png') return { bytes: new Uint8Array(await f.arrayBuffer()), jpg: f.type === 'image/jpeg' };
  const bmp = await createImageBitmap(f), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close();
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')); if (!b) throw new Error(t('c.cannotReadImage'));
  return { bytes: new Uint8Array(await b.arrayBuffer()), jpg: false };
}

export const imagesToPdf: Tool = {
  id: 'images-to-pdf', name: 'Images to PDF', description: 'Turn photos and images into one PDF, one image per page.', category: 'PDF',
  keywords: ['image', 'photo', 'jpg', 'png', 'pdf', 'convert', 'scan', 'combine'], icon: '🖼️',
  mount(root) {
    let files: File[] = [], size = 'a4', busy = false;
    const list = h('div', { class: 'results' }), status = h('div', { class: 'status', role: 'status' });
    const btn = h('button', { class: 'btn primary', disabled: true, onClick: () => void make() }, t('t.imgPdf.create'));
    const sel = h('select', { onChange: (e: Event) => (size = (e.target as HTMLSelectElement).value) }, h('option', { value: 'a4' }, t('t.imgPdf.a4')), h('option', { value: 'fit' }, t('t.imgPdf.fit')));
    root.append(dropzone({ accept: 'image/*', title: t('t.imgPdf.dropTitle'), hint: t('t.imgPdf.dropHint'), onFiles: (f) => { files = files.concat(f); paint(); } }),
      h('div', { class: 'row' }, h('label', {}, t('t.imgPdf.pageSize'), sel), h('span', { class: 'spacer' }), btn), status, list);
    function paint() {
      clear(list); btn.disabled = busy || !files.length;
      files.forEach((f, i) => list.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, `${i + 1}. ${f.name}`), h('div', { class: 'item-meta' }, formatBytes(f.size)),
        h('button', { class: 'icon-btn', 'aria-label': t('c.moveUp'), disabled: i === 0, onClick: () => { [files[i - 1], files[i]] = [files[i], files[i - 1]]; paint(); } }, '↑'),
        h('button', { class: 'icon-btn', 'aria-label': t('c.remove'), onClick: () => { files.splice(i, 1); paint(); } }, '✕'))));
    }
    async function make() {
      busy = true; paint(); status.className = 'status'; status.textContent = t('t.imgPdf.creating');
      try {
        const doc = await PDFDocument.create();
        for (const f of files) {
          const { bytes, jpg } = await embedBytes(f), img = jpg ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
          const [pw, ph] = size === 'a4' ? [595.28, 841.89] : [img.width, img.height], m = size === 'a4' ? 24 : 0;
          const s = Math.min((pw - 2 * m) / img.width, (ph - 2 * m) / img.height, size === 'a4' ? 1e9 : 1), w = img.width * s, hh = img.height * s;
          doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - hh) / 2, width: w, height: hh });
        }
        const out = await doc.save(); download(toBlob(out, 'application/pdf'), 'images.pdf'); status.className = 'status ok'; status.textContent = t('t.imgPdf.done', { size: formatBytes(out.length) });
      } catch (e) { status.className = 'status bad'; status.textContent = e instanceof Error ? e.message : t('c.failed'); } finally { busy = false; paint(); }
    }
  },
};
