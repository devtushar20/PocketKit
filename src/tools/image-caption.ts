import type { Tool } from '../types';
import { h, dropzone, copyText } from '../ui';
import { loadPipeline, aiNote, fail, type Runner } from '../ai';
import { t as tr } from '../i18n';

export const imageCaption: Tool = {
  id: 'image-caption', name: 'Image Captioner', description: 'AI alt text: describe what is in a photo, on your device.', category: 'Images',
  keywords: ['caption', 'alt text', 'describe', 'ai', 'accessibility', 'image to text', 'photo'], icon: '💬',
  mount(root) {
    let runner: Promise<Runner> | undefined, busy = false, url = '';
    const status = h('div', { class: 'status', role: 'status' }), preview = h('img', { alt: tr('c.selectedImage'), style: 'max-width:100%;max-height:40vh;border:2px solid var(--line);border-radius:12px;margin-top:.75rem', hidden: true });
    const out = h('div', { class: 'out' }, tr('t.cap.outInit'));
    root.append(dropzone({ accept: 'image/*', multiple: false, title: tr('t.cap.dropTitle'), hint: tr('c.nothingUploaded'), onFiles: (f) => void go(f[0]) }), preview, status, out,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(out.textContent ?? '', status) }, tr('c.copy'))), aiNote('~330 MB'));
    async function go(f: File) {
      if (busy) return; busy = true;
      try {
        URL.revokeObjectURL(url); url = URL.createObjectURL(f); preview.src = url; preview.hidden = false; out.textContent = '…';
        runner ??= loadPipeline('image-to-text', 'Xenova/vit-gpt2-image-captioning', status);
        const run = await runner; status.className = 'status'; status.textContent = tr('t.cap.looking');
        const r = (await run(url)) as { generated_text: string }[];
        const txt = r[0]?.generated_text?.trim() ?? ''; out.textContent = txt ? txt.charAt(0).toUpperCase() + txt.slice(1) + '.' : tr('t.cap.none');
        status.className = 'status ok'; status.textContent = tr('c.done');
      } catch (e) { runner = undefined; out.textContent = ''; fail(status, e); } finally { busy = false; }
    }
    return () => URL.revokeObjectURL(url);
  },
};
