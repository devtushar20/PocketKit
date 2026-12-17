import type { Tool } from '../types';
import { h, dropzone, download, copyText, toBlob } from '../ui';
import { t } from '../i18n';

function enc(bytes: Uint8Array, url: boolean): string {
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b = btoa(s); return url ? b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b;
}
function dec(input: string): Uint8Array {
  const clean = input.replace(/^data:[^,]*,/, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, '='));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export const base64: Tool = {
  id: 'base64', name: 'Base64', description: 'Encode and decode Base64 for text and files, including URL-safe.', category: 'Developer',
  keywords: ['base64', 'encode', 'decode', 'data uri', 'btoa', 'atob', 'url-safe'], icon: '🔤',
  mount(root) {
    let urlSafe = false, mode: 'text' | 'file' = 'text';
    const status = h('div', { class: 'status', role: 'status' });
    const input = h('textarea', { class: 'code', style: 'min-height:18vh', placeholder: t('t.base64.ph'), spellcheck: 'false' });
    const output = h('textarea', { class: 'code', style: 'min-height:18vh', placeholder: t('c.result'), readonly: true, spellcheck: 'false' });
    const bad = (m: string) => { status.className = 'status bad'; status.textContent = m; };
    const ok = (m: string) => { status.className = 'status ok'; status.textContent = m; };
    const textPane = h('div', {}, input,
      h('div', { class: 'toolbar', style: 'margin-top:.6rem' },
        h('button', { class: 'btn primary', onClick: () => { output.value = enc(new TextEncoder().encode(input.value), urlSafe); ok(t('t.base64.encoded')); } }, t('t.base64.encode')),
        h('button', { class: 'btn', onClick: () => { try { output.value = new TextDecoder('utf-8', { fatal: true }).decode(dec(input.value)); ok(t('t.base64.decoded')); } catch (e) { bad(e instanceof TypeError ? t('t.base64.notText') : t('t.base64.bad')); } } }, t('t.base64.decode')),
        h('button', { class: 'btn ghost', onClick: () => { input.value = output.value; output.value = ''; } }, t('t.base64.useResult')),
        h('label', { class: 'checks' }, h('span', {}, h('input', { type: 'checkbox', onChange: (e: Event) => (urlSafe = (e.target as HTMLInputElement).checked) }), t('t.base64.urlSafe')))),
      output,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(output.value, status) }, t('c.copyResult')),
        h('button', { class: 'btn ghost', onClick: () => { try { download(toBlob(dec(input.value), 'application/octet-stream'), 'decoded.bin'); ok(t('t.base64.savedBin')); } catch { bad(t('t.base64.bad')); } } }, t('t.base64.decodeFile'))));
    const filePane = h('div', { hidden: true }, dropzone({ accept: '*/*', multiple: false, title: t('t.base64.dropTitle'), hint: t('t.base64.dropHint'), onFiles: (f) => {
      const r = new FileReader(); r.onload = () => { fileOut.value = String(r.result); ok(t('t.base64.fileEncoded', { name: f[0].name })); }; r.onerror = () => bad(t('t.base64.readErr')); r.readAsDataURL(f[0]);
    } }));
    const fileOut = h('textarea', { class: 'code', style: 'min-height:18vh;margin-top:.75rem', readonly: true, placeholder: 'data:…;base64,…' });
    filePane.append(fileOut, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(fileOut.value, status) }, t('c.copy'))));
    const tab = (m: 'text' | 'file', label: string) => h('button', { class: `chip${m === mode ? ' on' : ''}`, onClick: (e: Event) => {
      mode = m; textPane.hidden = m !== 'text'; filePane.hidden = m !== 'file';
      (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target)); status.textContent = '';
    } }, label);
    root.append(h('div', { class: 'seg' }, tab('text', t('c.text')), tab('file', t('t.base64.fileTab'))), textPane, filePane, status);
  },
};
