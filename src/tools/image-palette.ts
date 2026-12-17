import type { Tool } from '../types';
import { h, clear, dropzone, copyText } from '../ui';
import { t } from '../i18n';

export const imagePalette: Tool = {
  id: 'image-palette', name: 'Palette from Image', description: 'Pull the main colors out of any photo as HEX codes.', category: 'Images',
  keywords: ['palette', 'colors', 'dominant', 'extract', 'swatch', 'hex', 'design', 'image'], icon: '🎨',
  mount(root) {
    const out = h('div', { class: 'results' }), status = h('div', { class: 'status', role: 'status' }), prev = h('img', { alt: t('c.selectedImage'), hidden: true, style: 'max-width:100%;max-height:30vh;border:2px solid var(--line);border-radius:12px;margin-top:.75rem' }) as HTMLImageElement; let url = '';
    root.append(dropzone({ accept: 'image/*', multiple: false, title: t('t.pal.dropTitle'), hint: t('c.nothingUploaded'), onFiles: (f) => void run(f[0]) }), prev, status, out);
    async function run(f: File) {
      try {
        URL.revokeObjectURL(url); url = URL.createObjectURL(f); prev.src = url; prev.hidden = false;
        const bmp = await createImageBitmap(f), s = Math.min(1, 80 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * s)), ht = Math.max(1, Math.round(bmp.height * s));
        const c = document.createElement('canvas'); c.width = w; c.height = ht; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(bmp, 0, 0, w, ht); bmp.close();
        const d = x.getImageData(0, 0, w, ht).data, bk = new Map<number, number[]>();
        for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3), e = bk.get(k) ?? [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; bk.set(k, e); }
        const pick: number[][] = [];
        for (const e of [...bk.values()].sort((a, b) => b[0] - a[0])) { const col = [e[1] / e[0], e[2] / e[0], e[3] / e[0]]; if (pick.every((p) => Math.hypot(p[0] - col[0], p[1] - col[1], p[2] - col[2]) > 55)) pick.push(col); if (pick.length === 6) break; }
        clear(out); status.textContent = pick.length ? '' : t('t.pal.none');
        pick.forEach((p) => { const hex = '#' + p.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''); out.append(h('div', { class: 'item' }, h('div', { style: `width:2.4rem;height:2.4rem;border:2px solid var(--line);border-radius:10px;background:${hex}` }), h('div', { class: 'item-name' }, hex), h('button', { class: 'btn small', onClick: () => void copyText(hex, status) }, t('c.copy')))); });
      } catch { status.className = 'status bad'; status.textContent = t('c.cannotReadImage'); }
    }
    return () => URL.revokeObjectURL(url);
  },
};
