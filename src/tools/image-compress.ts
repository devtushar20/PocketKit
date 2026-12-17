import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, baseName } from '../ui';
import { makeZip } from '../zip';
import { t } from '../i18n';

type Format = 'image/webp' | 'image/jpeg' | 'image/png';
const EXT: Record<Format, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

interface Item {
  file: File;
  out?: Blob;
  outName?: string;
  error?: string;
}

async function compress(file: File, format: Format, quality: number, maxWidth: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  let w = bmp.width;
  let hgt = bmp.height;
  if (maxWidth > 0 && w > maxWidth) {
    hgt = Math.round((hgt * maxWidth) / w);
    w = maxWidth;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = hgt;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t('c.canvasUnavailable'));
  if (format === 'image/jpeg') {
    ctx.fillStyle = '#fff'; // JPEG has no transparency
    ctx.fillRect(0, 0, w, hgt);
  }
  ctx.drawImage(bmp, 0, 0, w, hgt);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, format, quality));
  if (!blob) throw new Error(t('t.imgCmp.cannotEncode'));
  return blob;
}

export const imageCompress: Tool = {
  id: 'image-compress',
  name: 'Image Compressor',
  description: 'Shrink JPG, PNG and WebP images with a live size preview. Batch supported.',
  category: 'Images',
  keywords: ['compress', 'optimize', 'reduce size', 'jpg', 'jpeg', 'png', 'webp', 'resize', 'batch'],
  icon: '🖼️',
  mount(root) {
    let items: Item[] = [];
    let format: Format = 'image/webp';
    let quality = 0.8;
    let maxWidth = 0;
    let runId = 0;
    let timer: number | undefined;

    const list = h('div', { class: 'results' });
    const summary = h('div', { class: 'muted' });
    const zipBtn = h('button', { class: 'btn', disabled: true, onClick: onZip }, t('c.downloadAllZip'));
    const clearBtn = h('button', { class: 'btn ghost', disabled: true, onClick: onClear }, t('c.clear'));

    const qLabel = h('span', { class: 'val' }, '80');
    const qInput = h('input', {
      type: 'range',
      min: '30',
      max: '100',
      value: '80',
      onInput: (e: Event) => {
        quality = Number((e.target as HTMLInputElement).value) / 100;
        qLabel.textContent = String(Math.round(quality * 100));
        schedule();
      },
    });
    const fmtSel = h(
      'select',
      {
        onChange: (e: Event) => {
          format = (e.target as HTMLSelectElement).value as Format;
          qInput.disabled = format === 'image/png';
          schedule();
        },
      },
      h('option', { value: 'image/webp' }, t('t.imgCmp.webp')),
      h('option', { value: 'image/jpeg' }, t('t.imgCmp.jpeg')),
      h('option', { value: 'image/png' }, t('t.imgCmp.png')),
    );
    const wInput = h('input', {
      type: 'number',
      min: '0',
      placeholder: t('t.imgCmp.original'),
      inputmode: 'numeric',
      onInput: (e: Event) => {
        maxWidth = Math.max(0, Number((e.target as HTMLInputElement).value) || 0);
        schedule();
      },
    });

    const drop = dropzone({
      accept: 'image/*',
      title: t('t.imgCmp.dropTitle'),
      hint: t('t.imgCmp.dropHint'),
      onFiles: (files) => {
        items = items.concat(files.map((file) => ({ file })));
        void run();
      },
    });

    root.append(
      drop,
      h(
        'div',
        { class: 'panel controls' },
        h('label', {}, t('c.format'), fmtSel),
        h('label', {}, h('span', {}, t('c.quality'), qLabel), qInput),
        h('label', {}, t('t.imgCmp.maxWidth'), wInput),
      ),
      h('div', { class: 'row' }, summary, h('span', { class: 'spacer' }), clearBtn, zipBtn),
      list,
    );

    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), 250);
    }

    async function run() {
      const id = ++runId;
      for (const it of items) {
        if (id !== runId) return; // a newer run replaced this one
        try {
          it.error = undefined;
          it.out = await compress(it.file, format, quality, maxWidth);
          it.outName = `${baseName(it.file.name)}-compressed.${EXT[format]}`;
        } catch (err) {
          it.out = undefined;
          it.error = err instanceof Error ? err.message : t('c.cannotReadImageAlt');
        }
        render();
      }
      render();
    }

    function render() {
      clear(list);
      const done = items.filter((i) => i.out);
      const before = done.reduce((a, i) => a + i.file.size, 0);
      const after = done.reduce((a, i) => a + (i.out?.size ?? 0), 0);
      summary.textContent = done.length
        ? t('t.imgCmp.summary', { count: done.length, before: formatBytes(before), after: formatBytes(after) }) +
          (before > 0 ? t('t.imgCmp.smaller', { pct: Math.round((1 - after / before) * 100) }) : '')
        : items.length
          ? t('c.working')
          : '';
      zipBtn.disabled = done.length < 2;
      clearBtn.disabled = items.length === 0;

      items.forEach((it, idx) => {
        const row = h('div', { class: 'item' }, h('div', { class: 'item-name' }, it.file.name));
        if (it.error) {
          row.append(h('div', { class: 'err' }, it.error));
        } else if (it.out) {
          const out = it.out;
          const pct = it.file.size > 0 ? Math.round((1 - out.size / it.file.size) * 100) : 0;
          row.append(
            h(
              'div',
              { class: 'item-meta' },
              `${formatBytes(it.file.size)} → ${formatBytes(out.size)} `,
              h('span', { class: pct >= 0 ? 'good' : 'bad' }, pct >= 0 ? `-${pct}%` : `+${-pct}%`),
            ),
            h('button', { class: 'btn small', onClick: () => download(out, it.outName ?? 'image') }, t('c.download')),
          );
        } else {
          row.append(h('div', { class: 'muted' }, t('c.working')));
        }
        row.append(
          h('button', { class: 'icon-btn', 'aria-label': t('c.remove'), onClick: () => remove(idx) }, '✕'),
        );
        list.append(row);
      });
    }

    function remove(i: number) {
      items.splice(i, 1);
      render();
    }

    function onClear() {
      runId++;
      items = [];
      render();
    }

    async function onZip() {
      const seen = new Map<string, number>();
      const files: { name: string; data: Uint8Array }[] = [];
      for (const it of items) {
        if (!it.out || !it.outName) continue;
        const n = seen.get(it.outName) ?? 0;
        seen.set(it.outName, n + 1);
        const name = n === 0 ? it.outName : it.outName.replace(/(\.[^.]+)$/, `-${n + 1}$1`);
        files.push({ name, data: new Uint8Array(await it.out.arrayBuffer()) });
      }
      download(makeZip(files), 'compressed-images.zip');
    }

    return () => {
      runId++;
      window.clearTimeout(timer);
    };
  },
};
