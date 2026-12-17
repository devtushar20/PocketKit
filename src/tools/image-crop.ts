import type { Tool } from '../types';
import { h, dropzone, download, baseName } from '../ui';
import { t } from '../i18n';

type Fmt = 'image/png' | 'image/jpeg' | 'image/webp';
const EXT: Record<Fmt, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export const imageCrop: Tool = {
  id: 'image-crop', name: 'Image Crop', description: 'Drag to crop a photo, with free or fixed aspect ratios.', category: 'Images',
  keywords: ['crop', 'cut', 'trim', 'aspect', 'ratio', 'square', 'photo', 'image'], icon: '✂️',
  mount(root) {
    let bmp: ImageBitmap | undefined, name = 'image', ratio = 0, sel = { x: 0, y: 0, w: 0, h: 0 }, fmt: Fmt = 'image/png', start: { x: number; y: number } | null = null;
    const cv = h('canvas', { style: 'width:100%;touch-action:none;border:2px solid var(--line);border-radius:12px;background:#ddd;cursor:crosshair', hidden: true }) as HTMLCanvasElement, info = h('div', { class: 'muted' }), status = h('div', { class: 'status', role: 'status' });
    const chips = h('div', { class: 'seg', hidden: true }, ...[['t.crop.free', 0], ['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9], ['3:4', 3 / 4]].map(([l, r], i) => h('button', { class: `chip${i === 0 ? ' on' : ''}`, onClick: (e: Event) => { ratio = r as number; (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target)); if (bmp) { sel = ratio ? fit(0, 0, bmp.width, bmp.height) : { x: 0, y: 0, w: bmp.width, h: bmp.height }; paint(); } } }, l === 't.crop.free' ? t(l) : (l as string))));
    const fmtSel = h('select', { onChange: (e: Event) => (fmt = (e.target as HTMLSelectElement).value as Fmt) }, h('option', { value: 'image/png' }, 'PNG'), h('option', { value: 'image/jpeg' }, 'JPEG'), h('option', { value: 'image/webp' }, 'WebP'));
    const bar = h('div', { class: 'row', hidden: true }, h('label', {}, t('t.crop.saveAs'), fmtSel), h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onClick: () => void save() }, t('t.crop.btn')));
    root.append(dropzone({ accept: 'image/*', multiple: false, title: t('t.crop.dropTitle'), onFiles: (f) => void load(f[0]) }), chips, cv, info, bar, status);
    function fit(x: number, y: number, maxW: number, maxH: number) { let w = maxW, hh = w / ratio; if (hh > maxH) { hh = maxH; w = hh * ratio; } return { x, y, w, h: hh }; }
    async function load(f: File) { try { bmp?.close(); bmp = await createImageBitmap(f); name = baseName(f.name); cv.width = bmp.width; cv.height = bmp.height; sel = { x: 0, y: 0, w: bmp.width, h: bmp.height }; if (ratio) sel = fit(0, 0, bmp.width, bmp.height); cv.hidden = chips.hidden = bar.hidden = false; status.textContent = ''; paint(); } catch { status.className = 'status bad'; status.textContent = t('c.cannotReadImage'); } }
    function paint() {
      if (!bmp) return; const c = cv.getContext('2d')!, lw = Math.max(2, bmp.width / 200); c.drawImage(bmp, 0, 0);
      c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, 0, cv.width, sel.y); c.fillRect(0, sel.y + sel.h, cv.width, cv.height - sel.y - sel.h); c.fillRect(0, sel.y, sel.x, sel.h); c.fillRect(sel.x + sel.w, sel.y, cv.width - sel.x - sel.w, sel.h);
      c.strokeStyle = '#ffe39a'; c.lineWidth = lw; c.strokeRect(sel.x, sel.y, sel.w, sel.h); info.textContent = t('t.crop.sel', { w: Math.round(sel.w), h: Math.round(sel.h), bw: bmp.width, bh: bmp.height });
    }
    const pt = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: Math.min(cv.width, Math.max(0, ((e.clientX - r.left) / r.width) * cv.width)), y: Math.min(cv.height, Math.max(0, ((e.clientY - r.top) / r.height) * cv.height)) }; };
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); start = pt(e); });
    cv.addEventListener('pointermove', (e) => {
      if (!start || !bmp) return; const p = pt(e); let dx = p.x - start.x, dy = p.y - start.y;
      if (ratio) { const w = Math.max(Math.abs(dx), Math.abs(dy) * ratio); dx = Math.sign(dx || 1) * w; dy = Math.sign(dy || 1) * (w / ratio); const mx = dx > 0 ? bmp.width - start.x : start.x, my = dy > 0 ? bmp.height - start.y : start.y, k = Math.min(1, mx / Math.abs(dx), my / Math.abs(dy)); dx *= k; dy *= k; }
      sel = { x: Math.min(start.x, start.x + dx), y: Math.min(start.y, start.y + dy), w: Math.abs(dx), h: Math.abs(dy) }; paint();
    });
    cv.addEventListener('pointerup', () => { start = null; });
    async function save() {
      if (!bmp || sel.w < 1 || sel.h < 1) { status.className = 'status bad'; status.textContent = t('t.crop.dragFirst'); return; }
      const o = document.createElement('canvas'); o.width = Math.round(sel.w); o.height = Math.round(sel.h); const c = o.getContext('2d')!;
      if (fmt === 'image/jpeg') { c.fillStyle = '#fff'; c.fillRect(0, 0, o.width, o.height); } c.drawImage(bmp, sel.x, sel.y, sel.w, sel.h, 0, 0, o.width, o.height);
      const blob = await new Promise<Blob | null>((r) => o.toBlob(r, fmt, 0.92)); if (!blob || blob.type !== fmt) { status.className = 'status bad'; status.textContent = t('t.crop.cannotSave', { fmt: EXT[fmt].toUpperCase() }); return; }
      download(blob, `${name}-cropped.${EXT[fmt]}`); status.className = 'status ok'; status.textContent = t('t.crop.saved', { w: o.width, h: o.height });
    }
  },
};
