import { PDFDocument } from 'pdf-lib';
import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, toBlob } from '../ui';
import { t } from '../i18n';

interface Item {
  id: number;
  file: File;
  pages?: number;
  error?: string;
}

let nextId = 1;

export const pdfMerge: Tool = {
  id: 'pdf-merge',
  name: 'Merge PDF',
  description: 'Combine several PDFs into one. Reorder files before merging.',
  category: 'PDF',
  keywords: ['combine', 'join', 'pdf', 'merge', 'append'],
  icon: '📑',
  mount(root) {
    let items: Item[] = [];
    let busy = false;

    const list = h('div', { class: 'results' });
    const summary = h('div', { class: 'muted' });
    const status = h('div', { class: 'muted', role: 'status' });
    const mergeBtn = h('button', { class: 'btn primary', disabled: true, onClick: () => void merge() }, t('t.pdfMrg.btn'));
    const clearBtn = h('button', { class: 'btn ghost', disabled: true, onClick: onClear }, t('c.clear'));

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      title: t('t.pdfMrg.dropTitle'),
      hint: t('t.pdfMrg.dropHint'),
      onFiles: (files) => void add(files),
    });

    root.append(
      drop,
      h('div', { class: 'row' }, summary, h('span', { class: 'spacer' }), clearBtn, mergeBtn),
      status,
      list,
    );

    async function add(files: File[]) {
      const fresh: Item[] = files.map((file) => ({ id: nextId++, file }));
      items = items.concat(fresh);
      render();
      for (const it of fresh) {
        try {
          const doc = await PDFDocument.load(await it.file.arrayBuffer());
          it.pages = doc.getPageCount();
        } catch {
          it.error = t('c.cannotReadPdf');
        }
        render();
      }
    }

    function valid(): Item[] {
      return items.filter((i) => i.pages != null && !i.error);
    }

    function render() {
      clear(list);
      const ok = valid();
      const totalPages = ok.reduce((a, i) => a + (i.pages ?? 0), 0);
      summary.textContent = items.length
        ? t('t.pdfMrg.summary', {
            files: ok.length,
            fileWord: t('t.pdfMrg.file', { count: ok.length }),
            pages: totalPages,
            pageWord: t('t.pdfMrg.page', { count: totalPages }),
          })
        : '';
      mergeBtn.disabled = busy || ok.length < 2;
      clearBtn.disabled = items.length === 0;

      items.forEach((it, idx) => {
        const row = h('div', { class: 'item' }, h('div', { class: 'item-name' }, `${idx + 1}. ${it.file.name}`));
        if (it.error) row.append(h('div', { class: 'err' }, it.error));
        else if (it.pages != null)
          row.append(h('div', { class: 'item-meta' }, `${it.pages} ${t('t.pdfMrg.page', { count: it.pages })} · ${formatBytes(it.file.size)}`));
        else row.append(h('div', { class: 'muted' }, t('c.reading')));

        row.append(
          h('button', { class: 'icon-btn', 'aria-label': t('c.moveUp'), disabled: idx === 0, onClick: () => move(idx, -1) }, '↑'),
          h(
            'button',
            { class: 'icon-btn', 'aria-label': t('c.moveDown'), disabled: idx === items.length - 1, onClick: () => move(idx, 1) },
            '↓',
          ),
          h('button', { class: 'icon-btn', 'aria-label': t('c.remove'), onClick: () => remove(idx) }, '✕'),
        );
        list.append(row);
      });
    }

    function move(i: number, d: number) {
      const j = i + d;
      if (j < 0 || j >= items.length) return;
      [items[i], items[j]] = [items[j], items[i]];
      render();
    }

    function remove(i: number) {
      items.splice(i, 1);
      render();
    }

    function onClear() {
      items = [];
      status.textContent = '';
      render();
    }

    async function merge() {
      const ok = valid();
      if (ok.length < 2 || busy) return;
      busy = true;
      mergeBtn.disabled = true;
      status.textContent = t('t.pdfMrg.merging');
      try {
        const out = await PDFDocument.create();
        for (const it of ok) {
          const src = await PDFDocument.load(await it.file.arrayBuffer());
          const pages = await out.copyPages(src, src.getPageIndices());
          pages.forEach((p) => out.addPage(p));
        }
        const bytes = await out.save();
        download(toBlob(bytes, 'application/pdf'), 'merged.pdf');
        status.textContent = t('t.pdfMrg.done', { size: formatBytes(bytes.length) });
      } catch (err) {
        status.textContent = t('t.pdfMrg.failed', { msg: err instanceof Error ? err.message : t('t.pdfMrg.unknown') });
      } finally {
        busy = false;
        render();
      }
    }
  },
};
