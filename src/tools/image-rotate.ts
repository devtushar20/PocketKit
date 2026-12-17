import type { Tool } from '../types';
import { h, dropzone, download, baseName } from '../ui';
import { t } from '../i18n';

export const imageRotate: Tool = {
  id: 'image-rotate', name: 'Rotate & Flip Image', description: 'Rotate photos by 90° and flip them horizontally or vertically.', category: 'Images',
  keywords: ['rotate', 'flip', 'mirror', 'turn', 'sideways', 'photo', 'orientation'], icon: '🔄',
  mount(root) {
    let bmp: ImageBitmap | undefined, rot = 0, fh = false, fv = false, name = 'image', type = 'image/png';
    const cv = h('canvas', { style: 'max-width:100%;max-height:50vh;border:2px solid var(--line);border-radius:12px', hidden: true }) as HTMLCanvasElement, status = h('div', { class: 'status', role: 'status' });
    const btn = (l: string, fn: () => void) => h('button', { class: 'btn', onClick: () => { if (bmp) { fn(); paint(); } } }, l);
    const bar = h('div', { class: 'toolbar', hidden: true }, btn('↻ 90°', () => (rot = (rot + 1) % 4)), btn('↺ 90°', () => (rot = (rot + 3) % 4)), btn(t('t.imgRot.flipH'), () => (fh = !fh)), btn(t('t.imgRot.flipV'), () => (fv = !fv)),
      h('button', { class: 'btn primary', onClick: () => void save() }, t('c.download')));
    root.append(dropzone({ accept: 'image/*', multiple: false, title: t('t.imgRot.dropTitle'), onFiles: (f) => void load(f[0]) }), bar, h('div', { style: 'text-align:center;margin-top:.75rem' }, cv), status);
    async function load(f: File) { try { bmp?.close(); bmp = await createImageBitmap(f); name = baseName(f.name); type = ['image/jpeg', 'image/webp'].includes(f.type) ? f.type : 'image/png'; rot = 0; fh = fv = false; cv.hidden = bar.hidden = false; paint(); } catch { status.className = 'status bad'; status.textContent = t('c.cannotReadImage'); } }
    function paint() {
      if (!bmp) return; const odd = rot % 2 === 1; cv.width = odd ? bmp.height : bmp.width; cv.height = odd ? bmp.width : bmp.height;
      const c = cv.getContext('2d')!; c.save(); c.translate(cv.width / 2, cv.height / 2); c.rotate((rot * Math.PI) / 2); c.scale(fh ? -1 : 1, fv ? -1 : 1); c.drawImage(bmp, -bmp.width / 2, -bmp.height / 2); c.restore();
    }
    async function save() { const b = await new Promise<Blob | null>((r) => cv.toBlob(r, type, 0.95)); if (b) download(b, `${name}-edited.${type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png'}`); }
  },
};
