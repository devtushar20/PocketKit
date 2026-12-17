import { PDFDocument } from 'pdf-lib';
import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { openPdfJsDoc, renderPdfJsPage } from '../pdf-tools-helper';
import { t, formatNumber } from '../i18n';

export const pdfDeletePages: Tool = {
  id: 'pdf-delete-pages',
  name: 'Delete PDF Pages',
  description: 'Select pages visually from thumbnails and remove unwanted pages from a PDF.',
  category: 'PDF',
  keywords: ['delete', 'remove', 'pages', 'trim', 'pdf', 'thumbnails'],
  icon: '🗑️',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let totalPages = 0;
    const marked = new Set<number>();

    const info = h('div', { class: 'muted' });
    const progress = h('div', { class: 'meter', hidden: true }, h('i', { style: 'width:0%' }));
    const barFill = progress.firstElementChild as HTMLElement;
    const grid = h('div', { class: 'pdf-thumb-grid' });
    const status = h('div', { class: 'status', role: 'status' });
    const saveBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => void exportPdf() }, t('t.pdfDel.btn'));

    const controls = h(
      'div',
      { class: 'toolbar', hidden: true, style: 'margin-top:.75rem' },
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => selectPattern(true) }, t('t.pdfDel.odd')),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => selectPattern(false) }, t('t.pdfDel.even')),
      h('button', { class: 'btn small ghost', type: 'button', onClick: () => { marked.clear(); paintSelection(); } }, t('c.clear')),
      h('span', { class: 'spacer' }),
      saveBtn,
    );

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfDel.dropTitle'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, progress, controls, grid, status);

    function selectPattern(odd: boolean) {
      marked.clear();
      for (let i = 0; i < totalPages; i++) {
        if ((i + 1) % 2 === (odd ? 1 : 0)) marked.add(i);
      }
      paintSelection();
    }

    function paintSelection() {
      grid.querySelectorAll<HTMLElement>('.pdf-thumb').forEach((card) => {
        const idx = Number(card.dataset.idx);
        const del = marked.has(idx);
        card.classList.toggle('is-deleted', del);
        card.setAttribute('aria-pressed', String(del));
      });
      const keep = totalPages - marked.size;
      saveBtn.disabled = marked.size === 0 || keep <= 0;
      if (totalPages > 0) {
        status.className = keep <= 0 ? 'status bad' : 'status';
        status.textContent = keep <= 0
          ? t('t.pdfDel.keepOne')
          : t('t.pdfDel.summary', { del: formatNumber(marked.size), keep: formatNumber(keep) });
      }
    }

    async function load(f: File) {
      clear(grid);
      marked.clear();
      status.className = 'status';
      status.textContent = t('c.reading');
      progress.hidden = false;
      barFill.style.width = '5%';

      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const srcDoc = await PDFDocument.load(bytes);
        totalPages = srcDoc.getPageCount();
        rawBytes = bytes;
        file = f;
        info.textContent = t('t.pdfRot.info', { name: f.name, pages: totalPages, size: formatBytes(f.size) });
        controls.hidden = false;
        paintSelection();

        const pdfJs = await openPdfJsDoc(bytes);
        for (let p = 1; p <= totalPages; p++) {
          const idx = p - 1;
          const cv = document.createElement('canvas');
          await renderPdfJsPage(pdfJs, p, cv, 220, true);
          barFill.style.width = `${Math.round((p / totalPages) * 100)}%`;

          const card = h(
            'button',
            {
              class: 'pdf-thumb',
              type: 'button',
              'data-idx': String(idx),
              'aria-pressed': 'false',
              onClick: () => {
                if (marked.has(idx)) marked.delete(idx);
                else marked.add(idx);
                paintSelection();
              },
            },
            h('div', { class: 'pdf-thumb-canvas' }, cv, h('span', { class: 'pdf-del-badge' }, t('c.remove'))),
            h('span', { class: 'pdf-thumb-num' }, t('t.pdfDel.pageNum', { n: p })),
          );
          grid.append(card);
        }
        await pdfJs.destroy();
        progress.hidden = true;
      } catch {
        rawBytes = undefined;
        controls.hidden = true;
        progress.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      }
    }

    async function exportPdf() {
      if (!rawBytes || !file || marked.size === 0) return;
      const keepIdx = Array.from({ length: totalPages }, (_, i) => i).filter((i) => !marked.has(i));
      if (!keepIdx.length) return;
      saveBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const src = await PDFDocument.load(rawBytes);
        const out = await PDFDocument.create();
        (await out.copyPages(src, keepIdx)).forEach((p) => out.addPage(p));
        const bytes = await out.save();
        download(toBlob(bytes, 'application/pdf'), `${baseName(file.name)}-edited.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.imgPdf.done', { size: formatBytes(bytes.length) });
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      } finally {
        paintSelection();
      }
    }
  },
};
