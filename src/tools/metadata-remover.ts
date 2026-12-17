import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, baseName } from '../ui';
import { t } from '../i18n';

export const metadataRemover: Tool = {
  id: 'metadata-remover', name: 'Photo Metadata Remover', description: 'Strip location, camera and other hidden data from photos before sharing.', category: 'Images',
  keywords: ['exif', 'metadata', 'gps', 'location', 'privacy', 'strip', 'clean', 'photo', 'remove'], icon: '🧼',
  mount(root) {
    const list = h('div', { class: 'results' });
    root.append(dropzone({ accept: 'image/jpeg,image/png,image/webp', title: t('t.meta.dropTitle'), hint: t('t.meta.dropHint'), onFiles: (f) => void run(f) }), list,
      h('p', { class: 'fine' }, t('t.meta.note')));
    async function run(files: File[]) {
      for (const f of files) {
        const row = h('div', { class: 'item' }, h('div', { class: 'item-name' }, f.name), h('div', { class: 'muted' }, t('t.meta.cleaning'))); list.append(row);
        try {
          const bmp = await createImageBitmap(f), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close();
          const type = f.type === 'image/png' ? 'image/png' : f.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
          const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.95)); if (!blob) throw new Error(t('c.cannotSaveImage'));
          const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'; clear(row);
          row.append(h('div', { class: 'item-name' }, f.name), h('div', { class: 'item-meta' }, t('t.meta.removed', { before: formatBytes(f.size), after: formatBytes(blob.size) })), h('button', { class: 'btn small', onClick: () => download(blob, `${baseName(f.name)}-clean.${ext}`) }, t('c.download')));
        } catch (e) { clear(row); row.append(h('div', { class: 'item-name' }, f.name), h('div', { class: 'err' }, e instanceof Error ? e.message : t('c.cannotReadImageAlt'))); }
      }
    }
  },
};
