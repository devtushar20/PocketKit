import type * as PdfJsLib from 'pdfjs-dist';
import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, baseName } from '../ui';
import { openPdfJsDoc, renderPdfJsPage } from '../pdf-tools-helper';
import { makeZip } from '../zip';
import { t, formatNumber } from '../i18n';

export const pdfToJpg: Tool = {
  id: 'pdf-to-jpg',
  name: 'PDF to JPG',
  description: 'Export selected or all PDF pages as high-resolution JPG images.',
  category: 'PDF',
  keywords: ['pdf to jpg', 'pdf to image', 'jpeg', 'export', 'render', 'convert', 'pages'],
  icon: '🖼️',
  mount(root) {
    let pdfJsDoc: PdfJsLib.PDFDocumentProxy | undefined;
    let file: File | undefined;
    let totalPages = 0;
    const selected = new Set<number>();

    const info = h('div', { class: 'muted' });
    const progress = h('div', { class: 'meter', hidden: true }, h('i', { style: 'width:0%' }));
    const barFill = progress.firstElementChild as HTMLElement;
    const qualInp = h('input', { type: 'range', min: '50', max: '100', value: '90' });
    const qualLbl = h('span', { class: 'muted' }, '90%');
    qualInp.addEventListener('input', () => { qualLbl.textContent = `${qualInp.value}%`; });

    const scaleSel = h(
      'select',
      { class: 'field', style: 'width:auto' },
      h('option', { value: '1.5' }, '1.5×'),
      h('option', { value: '2', selected: true }, '2× (HD)'),
      h('option', { value: '3' }, '3× (Print)'),
    );

    const grid = h('div', { class: 'pdf-thumb-grid' });
    const status = h('div', { class: 'status', role: 'status' });
    const exportBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => void exportSelected() }, t('t.pdfJpg.btn'));

    const controls = h(
      'div',
      { class: 'panel', hidden: true },
      h(
        'div',
        { class: 'controls' },
        h('label', {}, t('c.quality'), h('div', { style: 'display:flex;align-items:center;gap:8px' }, qualInp, qualLbl)),
        h('label', {}, t('t.pdfJpg.scale'), scaleSel),
      ),
      h(
        'div',
        { class: 'toolbar', style: 'margin-top:.85rem' },
        h('button', { class: 'btn small secondary', type: 'button', onClick: () => selectAll(true) }, t('t.pdfJpg.selectAll')),
        h('button', { class: 'btn small ghost', type: 'button', onClick: () => selectAll(false) }, t('c.clear')),
        h('span', { class: 'spacer' }),
        exportBtn,
      ),
    );

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfJpg.dropTitle'),
      hint: t('t.pdfJpg.dropHint'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, progress, controls, grid, status);

    function selectAll(on: boolean) {
      selected.clear();
      if (on) for (let p = 1; p <= totalPages; p++) selected.add(p);
      paintSelection();
    }

    function paintSelection() {
      grid.querySelectorAll<HTMLElement>('.pdf-thumb').forEach((card) => {
        const p = Number(card.dataset.page);
        const on = selected.has(p);
        card.classList.toggle('is-selected', on);
        card.setAttribute('aria-pressed', String(on));
      });
      exportBtn.disabled = selected.size === 0;
      if (totalPages > 0) {
        status.className = 'status';
        status.textContent = t('t.pdfJpg.selected', { count: formatNumber(selected.size), total: formatNumber(totalPages) });
      }
    }

    async function load(f: File) {
      clear(grid);
      selected.clear();
      status.className = 'status';
      status.textContent = t('c.reading');
      progress.hidden = false;
      barFill.style.width = '5%';

      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        await pdfJsDoc?.destroy();
        pdfJsDoc = await openPdfJsDoc(bytes);
        file = f;
        totalPages = pdfJsDoc.numPages;
        info.textContent = t('t.pdfRot.info', { name: f.name, pages: totalPages, size: formatBytes(f.size) });
        controls.hidden = false;

        for (let p = 1; p <= totalPages; p++) {
          selected.add(p);
          const cv = document.createElement('canvas');
          await renderPdfJsPage(pdfJsDoc, p, cv, 200, true);
          barFill.style.width = `${Math.round((p / totalPages) * 100)}%`;

          const card = h(
            'button',
            {
              class: 'pdf-thumb is-selected',
              type: 'button',
              'data-page': String(p),
              'aria-pressed': 'true',
              onClick: () => {
                if (selected.has(p)) selected.delete(p);
                else selected.add(p);
                paintSelection();
              },
            },
            h('div', { class: 'pdf-thumb-canvas' }, cv, h('span', { class: 'pdf-sel-badge' }, '✓')),
            h('span', { class: 'pdf-thumb-num' }, t('t.pdfDel.pageNum', { n: p })),
          );
          grid.append(card);
        }
        progress.hidden = true;
        paintSelection();
      } catch {
        controls.hidden = true;
        progress.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      }
    }

    async function exportSelected() {
      if (!pdfJsDoc || !file || selected.size === 0) return;
      exportBtn.disabled = true;
      progress.hidden = false;
      barFill.style.width = '0%';
      const pages = Array.from(selected).sort((a, b) => a - b);
      const q = Number(qualInp.value) / 100;
      const sc = Number(scaleSel.value) || 2;
      const base = baseName(file.name);
      const cv = document.createElement('canvas');

      try {
        if (pages.length === 1) {
          status.textContent = t('c.working');
          await renderPdfJsPage(pdfJsDoc, pages[0], cv, sc);
          const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', q));
          if (!blob) throw new Error(t('c.cannotSaveImage'));
          download(blob, `${base}-p${pages[0]}.jpg`);
          barFill.style.width = '100%';
          status.className = 'status ok';
          status.textContent = t('t.imgPdf.done', { size: formatBytes(blob.size) });
        } else {
          const entries: { name: string; data: Uint8Array }[] = [];
          for (let i = 0; i < pages.length; i++) {
            const p = pages[i];
            status.textContent = t('t.pdfUnl.pageProgress', { cur: i + 1, total: pages.length });
            barFill.style.width = `${Math.round(((i + 1) / pages.length) * 100)}%`;
            await renderPdfJsPage(pdfJsDoc, p, cv, sc);
            const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', q));
            if (!blob) throw new Error(t('c.cannotSaveImage'));
            entries.push({ name: `${base}-p${String(p).padStart(3, '0')}.jpg`, data: new Uint8Array(await blob.arrayBuffer()) });
          }
          const zip = makeZip(entries);
          download(zip, `${base}-jpg.zip`);
          status.className = 'status ok';
          status.textContent = t('t.pdfSpl.doneFiles', { count: entries.length });
        }
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      } finally {
        exportBtn.disabled = false;
      }
    }

    return () => { void pdfJsDoc?.destroy(); };
  },
};
