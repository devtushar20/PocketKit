import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, baseName } from '../ui';
import { makeZip } from '../zip';
import { t } from '../i18n';

type Fmt = 'image/png' | 'image/jpeg' | 'image/webp';
const EXT: Record<Fmt, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
interface Item { file: File; out?: Blob; name?: string; dims?: string; error?: string }

async function decode(file: File): Promise<ImageBitmap> {
  try { return await createImageBitmap(file); } catch {
    const url = URL.createObjectURL(file); // fallback (e.g. SVG)
    try {
      const img = new Image(); img.src = url; await img.decode();
      return await createImageBitmap(img);
    } finally { URL.revokeObjectURL(url); }
  }
}

function make(opts: { id: string; name: string; description: string; keywords: string[]; icon: string; resize: boolean }): Tool {
  return {
    id: opts.id, name: opts.name, description: opts.description, category: 'Images', keywords: opts.keywords, icon: opts.icon,
    mount(root) {
      let items: Item[] = [], run = 0, timer: number | undefined;
      let fmt: Fmt | 'same' = opts.resize ? 'same' : 'image/png', q = 0.9, mode = 'px', w = 0, hh = 0, pct = 50, keep = true;
      const num = (set: (n: number) => void) => (e: Event) => { set(Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0))); sched(); };
      const qv = h('span', { class: 'val' }, '90');
      const list = h('div', { class: 'results' }), summary = h('div', { class: 'muted' });
      const zipBtn = h('button', { class: 'btn', disabled: true, onClick: onZip }, t('c.downloadAllZip'));
      const clearBtn = h('button', { class: 'btn ghost', disabled: true, onClick: () => { run++; items = []; paint(); } }, t('c.clear'));
      const fmtSel = h('select', { onChange: (e: Event) => { fmt = (e.target as HTMLSelectElement).value as Fmt; sched(); } },
        ...(opts.resize ? [h('option', { value: 'same' }, t('t.imgs.same'))] : []),
        h('option', { value: 'image/png' }, 'PNG'), h('option', { value: 'image/jpeg' }, 'JPEG'), h('option', { value: 'image/webp' }, 'WebP'));
      fmtSel.value = fmt;
      const pxBox = h('div', { class: 'controls' },
        h('label', {}, t('t.imgs.width'), h('input', { type: 'number', min: '0', placeholder: t('t.imgs.auto'), onInput: num((n) => (w = n)) })),
        h('label', {}, t('t.imgs.height'), h('input', { type: 'number', min: '0', placeholder: t('t.imgs.auto'), onInput: num((n) => (hh = n)) })),
        h('label', { class: 'checks' }, h('span', {}, h('input', { type: 'checkbox', checked: true, onChange: (e: Event) => { keep = (e.target as HTMLInputElement).checked; sched(); } }), t('t.imgs.keepRatio'))));
      const pctVal = h('span', { class: 'val' }, '50%');
      const pctBox = h('div', { class: 'controls', hidden: true }, h('label', {}, h('span', {}, t('t.imgs.scale'), pctVal),
        h('input', { type: 'range', min: '5', max: '200', value: '50', onInput: (e: Event) => { pct = Number((e.target as HTMLInputElement).value); pctVal.textContent = `${pct}%`; sched(); } })));
      const modeSel = h('select', { onChange: (e: Event) => { mode = (e.target as HTMLSelectElement).value; pxBox.hidden = mode !== 'px'; pctBox.hidden = mode === 'px'; sched(); } },
        h('option', { value: 'px' }, t('t.imgs.byPx')), h('option', { value: 'pct' }, t('t.imgs.byPct')));
      root.append(
        dropzone({ accept: 'image/*', title: t(opts.resize ? 't.imgs.dropResize' : 't.imgs.dropConvert'), hint: t('t.imgs.dropHint'), onFiles: (f) => { items = items.concat(f.map((file) => ({ file }))); void go(); } }),
        h('div', { class: 'panel controls' },
          h('label', {}, t(opts.resize ? 't.imgs.outFmt' : 't.imgs.convertTo'), fmtSel),
          h('label', {}, h('span', {}, t('c.quality'), qv), h('input', { type: 'range', min: '40', max: '100', value: '90', onInput: (e: Event) => { q = Number((e.target as HTMLInputElement).value) / 100; qv.textContent = String(Math.round(q * 100)); sched(); } })),
          ...(opts.resize ? [h('label', {}, t('t.imgs.resize'), modeSel)] : [])),
        ...(opts.resize ? [h('div', { class: 'panel' }, pxBox, pctBox)] : []),
        h('p', { class: 'fine' }, t('t.imgs.note')),
        h('div', { class: 'row' }, summary, h('span', { class: 'spacer' }), clearBtn, zipBtn), list);

      function sched() { window.clearTimeout(timer); timer = window.setTimeout(() => void go(), 250); }
      function target(bw: number, bh: number): [number, number] {
        if (!opts.resize) return [bw, bh];
        if (mode === 'pct') return [Math.max(1, Math.round((bw * pct) / 100)), Math.max(1, Math.round((bh * pct) / 100))];
        if (w && hh) { if (!keep) return [w, hh]; const s = Math.min(w / bw, hh / bh); return [Math.max(1, Math.round(bw * s)), Math.max(1, Math.round(bh * s))]; }
        if (w) return [w, Math.max(1, Math.round((bh * w) / bw))];
        if (hh) return [Math.max(1, Math.round((bw * hh) / bh)), hh];
        return [bw, bh];
      }
      async function go() {
        const id = ++run;
        for (const it of items) {
          if (id !== run) return;
          try {
            it.error = undefined;
            const bmp = await decode(it.file);
            const type: Fmt = fmt === 'same' ? (['image/png', 'image/jpeg', 'image/webp'].includes(it.file.type) ? (it.file.type as Fmt) : 'image/png') : fmt;
            const [tw, th] = target(bmp.width, bmp.height);
            const c = document.createElement('canvas'); c.width = tw; c.height = th;
            const ctx = c.getContext('2d'); if (!ctx) throw new Error(t('c.canvasUnavailable'));
            if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tw, th); }
            ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, 0, 0, tw, th);
            const dims = `${bmp.width}×${bmp.height} → ${tw}×${th}`; bmp.close();
            const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, q));
            if (!blob || blob.type !== type) throw new Error(t('t.imgs.cannotSave', { fmt: EXT[type].toUpperCase() }));
            it.out = blob; it.dims = dims; it.name = `${baseName(it.file.name)}-${opts.resize ? 'resized' : 'converted'}.${EXT[type]}`;
          } catch (err) { it.out = undefined; it.error = err instanceof Error ? err.message : t('c.cannotReadImageAlt'); }
          paint();
        }
        paint();
      }
      function paint() {
        clear(list);
        const done = items.filter((i) => i.out);
        summary.textContent = done.length ? t('t.imgs.ready', { count: done.length }) : items.length ? t('c.working') : '';
        zipBtn.disabled = done.length < 2; clearBtn.disabled = !items.length;
        items.forEach((it, i) => {
          const row = h('div', { class: 'item' }, h('div', { class: 'item-name' }, it.file.name));
          if (it.error) row.append(h('div', { class: 'err' }, it.error));
          else if (it.out) { const o = it.out; row.append(h('div', { class: 'item-meta' }, `${it.dims} · ${formatBytes(it.file.size)} → ${formatBytes(o.size)}`), h('button', { class: 'btn small', onClick: () => download(o, it.name ?? 'image') }, t('c.download'))); }
          else row.append(h('div', { class: 'muted' }, t('c.working')));
          row.append(h('button', { class: 'icon-btn', 'aria-label': t('c.remove'), onClick: () => { items.splice(i, 1); paint(); } }, '✕'));
          list.append(row);
        });
      }
      async function onZip() {
        const used = new Set<string>(); const files: { name: string; data: Uint8Array }[] = [];
        for (const it of items) {
          if (!it.out || !it.name) continue;
          let n = it.name, k = 2; while (used.has(n)) n = it.name.replace(/(\.[^.]+)$/, `-${k++}$1`);
          used.add(n); files.push({ name: n, data: new Uint8Array(await it.out.arrayBuffer()) });
        }
        download(makeZip(files), `${opts.id}.zip`);
      }
      return () => { run++; window.clearTimeout(timer); };
    },
  };
}

export const imageConvert = make({ id: 'image-convert', name: 'Image Converter', description: 'Convert images between PNG, JPEG and WebP. Batch supported.', keywords: ['convert', 'png', 'jpg', 'jpeg', 'webp', 'format'], icon: '🔄', resize: false });
export const imageResize = make({ id: 'image-resize', name: 'Image Resizer', description: 'Resize images by pixels or percentage, keeping the aspect ratio.', keywords: ['resize', 'scale', 'dimensions', 'width', 'height', 'shrink'], icon: '📐', resize: true });
