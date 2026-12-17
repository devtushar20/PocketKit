import { PDFDocument, degrees } from 'pdf-lib';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { t } from '../i18n';

export const pdfRotate: Tool = {
  id: 'pdf-rotate', name: 'Rotate PDF', description: 'Rotate all pages or chosen pages of a PDF by 90°, 180° or 270°.', category: 'PDF',
  keywords: ['rotate', 'pdf', 'turn', 'sideways', 'orientation', 'flip', 'pages'], icon: '🔃',
  mount(root) {
    let file: File | undefined, doc: PDFDocument | undefined, angle = 90;
    const info = h('div', { class: 'muted' }), status = h('div', { class: 'status', role: 'status' });
    const pages = h('input', { class: 'field', placeholder: t('t.pdfRot.allPh') });
    const panel = h('div', { class: 'panel', hidden: true }, h('label', {}, t('t.pdfRot.rotateBy'), h('select', { onChange: (e: Event) => (angle = Number((e.target as HTMLSelectElement).value)) }, h('option', { value: '90' }, t('t.pdfRot.cw90')), h('option', { value: '180' }, t('t.pdfRot.d180')), h('option', { value: '270' }, t('t.pdfRot.ccw90')))),
      h('label', { style: 'margin-top:.6rem' }, t('t.pdfRot.pages'), pages), h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => void save() }, t('t.pdfRot.btn'))));
    root.append(dropzone({ accept: '.pdf,application/pdf', multiple: false, title: t('t.pdfRot.dropTitle'), onFiles: (f) => void load(f[0]) }), info, panel, status);
    async function load(f: File) {
      try { doc = await PDFDocument.load(await f.arrayBuffer()); file = f; info.textContent = t('t.pdfRot.info', { name: f.name, pages: doc.getPageCount(), size: formatBytes(f.size) }); panel.hidden = false; status.textContent = ''; }
      catch { doc = undefined; panel.hidden = true; status.className = 'status bad'; status.textContent = t('c.cannotReadPdf'); }
    }
    async function save() {
      if (!doc || !file) return; const total = doc.getPageCount(), set = new Set<number>();
      try {
        const txt = pages.value.trim();
        if (!txt) for (let i = 0; i < total; i++) set.add(i);
        else for (const part of txt.split(',').map((s) => s.trim()).filter(Boolean)) {
          const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part); if (!m) throw new Error(t('t.pdfRot.badRange', { part }));
          const a = +m[1], b = m[2] ? +m[2] : a; if (a < 1 || b > total || a > b) throw new Error(t('t.pdfRot.outOfRange', { part, total })); for (let p = a; p <= b; p++) set.add(p - 1);
        }
        set.forEach((i) => { const pg = doc!.getPage(i); pg.setRotation(degrees((pg.getRotation().angle + angle) % 360)); });
        download(toBlob(await doc.save(), 'application/pdf'), `${baseName(file.name)}-rotated.pdf`); status.className = 'status ok'; status.textContent = t('t.pdfRot.done', { count: set.size });
        doc = await PDFDocument.load(await file.arrayBuffer());
      } catch (e) { status.className = 'status bad'; status.textContent = e instanceof Error ? e.message : t('c.failed'); }
    }
  },
};
