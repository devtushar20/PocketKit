import { PDFDocument } from 'pdf-lib';
import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { openPdfJsDoc, renderPdfJsPage } from '../pdf-tools-helper';
import { t } from '../i18n';

interface ThumbItem {
  origIndex: number;
  canvas: HTMLCanvasElement;
}

export const pdfReorder: Tool = {
  id: 'pdf-reorder',
  name: 'Reorder PDF Pages',
  description: 'Drag and drop page thumbnails to rearrange pages inside a PDF.',
  category: 'PDF',
  keywords: ['reorder', 'rearrange', 'sort', 'pages', 'drag', 'move', 'pdf'],
  icon: '🔀',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let items: ThumbItem[] = [];
    let dragIdx = -1;

    const info = h('div', { class: 'muted' });
    const progress = h('div', { class: 'meter', hidden: true }, h('i', { style: 'width:0%' }));
    const barFill = progress.firstElementChild as HTMLElement;
    const grid = h('div', { class: 'pdf-thumb-grid' });
    const status = h('div', { class: 'status', role: 'status' });
    const saveBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => void exportPdf() }, t('t.pdfOrd.btn'));

    const controls = h(
      'div',
      { class: 'toolbar', hidden: true, style: 'margin-top:.75rem' },
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => { items.reverse(); paintGrid(); } }, t('t.pdfOrd.reverse')),
      h('button', { class: 'btn small ghost', type: 'button', onClick: () => { items.sort((a, b) => a.origIndex - b.origIndex); paintGrid(); } }, t('c.reset')),
      h('span', { class: 'spacer' }),
      saveBtn,
    );

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfOrd.dropTitle'),
      hint: t('t.pdfOrd.dropHint'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, progress, controls, grid, status);

    function move(from: number, to: number) {
      if (from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return;
      const [item] = items.splice(from, 1);
      items.splice(to, 0, item);
      paintGrid();
    }

    function paintGrid() {
      clear(grid);
      items.forEach((it, idx) => {
        const card = h(
          'div',
          {
            class: 'pdf-thumb is-draggable',
            draggable: true,
          },
          h('div', { class: 'pdf-thumb-canvas' }, it.canvas),
          h(
            'div',
            { class: 'pdf-thumb-bar' },
            h('button', { class: 'btn small ghost', type: 'button', disabled: idx === 0, 'aria-label': t('c.moveUp'), onClick: () => move(idx, idx - 1) }, '←'),
            h('span', { class: 'pdf-thumb-num' }, String(it.origIndex + 1)),
            h('button', { class: 'btn small ghost', type: 'button', disabled: idx === items.length - 1, 'aria-label': t('c.moveDown'), onClick: () => move(idx, idx + 1) }, '→'),
          ),
        );
        card.addEventListener('dragstart', () => { dragIdx = idx; card.classList.add('is-dragging'); });
        card.addEventListener('dragend', () => { dragIdx = -1; card.classList.remove('is-dragging'); });
        card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('is-over'); });
        card.addEventListener('dragleave', () => card.classList.remove('is-over'));
        card.addEventListener('drop', (e) => {
          e.preventDefault();
          card.classList.remove('is-over');
          if (dragIdx >= 0) move(dragIdx, idx);
        });
        grid.append(card);
      });
    }

    async function load(f: File) {
      items = [];
      clear(grid);
      status.className = 'status';
      status.textContent = t('c.reading');
      progress.hidden = false;
      barFill.style.width = '5%';

      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const srcDoc = await PDFDocument.load(bytes);
        const total = srcDoc.getPageCount();
        rawBytes = bytes;
        file = f;
        info.textContent = t('t.pdfRot.info', { name: f.name, pages: total, size: formatBytes(f.size) });
        controls.hidden = false;

        const pdfJs = await openPdfJsDoc(bytes);
        for (let p = 1; p <= total; p++) {
          const cv = document.createElement('canvas');
          await renderPdfJsPage(pdfJs, p, cv, 210, true);
          items.push({ origIndex: p - 1, canvas: cv });
          barFill.style.width = `${Math.round((p / total) * 100)}%`;
          paintGrid();
        }
        await pdfJs.destroy();
        progress.hidden = true;
        status.textContent = '';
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
      if (!rawBytes || !file || !items.length) return;
      saveBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const src = await PDFDocument.load(rawBytes);
        const out = await PDFDocument.create();
        const order = items.map((i) => i.origIndex);
        (await out.copyPages(src, order)).forEach((p) => out.addPage(p));
        const bytes = await out.save();
        download(toBlob(bytes, 'application/pdf'), `${baseName(file.name)}-reordered.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.imgPdf.done', { size: formatBytes(bytes.length) });
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      } finally {
        saveBtn.disabled = false;
      }
    }
  },
};
