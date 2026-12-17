import { t } from './i18n';

let pendingFiles: File[] = [];

export function setPendingFiles(files: File[]): void {
  pendingFiles = files.slice();
}

export function clearPendingFiles(): void {
  pendingFiles = [];
}

export function brandLogo(className = 'logo'): HTMLElement {
  return h('img', {
    class: className,
    src: `${import.meta.env.BASE_URL}logo.png`,
    alt: '',
    'aria-hidden': 'true',
    width: '32',
    height: '32',
  });
}

type Child = Node | string | null | undefined | false;

/** Tiny hyperscript helper: h('button', { class: 'btn', onClick: fn }, 'Label') */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    } else if (k === 'value' || k === 'checked' || k === 'disabled') {
      (el as unknown as Record<string, unknown>)[k] = v;
    } else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c == null || c === false) continue;
    el.append(c);
  }
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

export function toBlob(bytes: Uint8Array, type: string): Blob {
  return new Blob([bytes as unknown as BlobPart], { type });
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  window.dispatchEvent(new CustomEvent('pk:download'));
}

export function baseName(filename: string): string {
  const i = filename.lastIndexOf('.');
  return i > 0 ? filename.slice(0, i) : filename;
}

function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((t) => {
    if (t.startsWith('.')) return name.endsWith(t);
    if (t.endsWith('/*')) return type.startsWith(t.slice(0, -1));
    return type === t;
  });
}

export function dropzone(opts: {
  accept: string;
  multiple?: boolean;
  title: string;
  hint?: string;
  onFiles: (files: File[]) => void;
}): HTMLElement {
  const input = h('input', {
    type: 'file',
    accept: opts.accept,
    multiple: opts.multiple ?? true,
    class: 'sr-only',
    tabindex: '-1',
  });
  const zone = h(
    'div',
    { class: 'drop', role: 'button', tabindex: '0', 'aria-label': opts.title },
    h('div', { class: 'drop-title' }, opts.title),
    h('div', { class: 'drop-hint' }, opts.hint ?? t('ui.dropDefaultHint')),
    input,
  );

  const take = (list: FileList | null | undefined) => {
    const files = Array.from(list ?? []).filter((f) => matchesAccept(f, opts.accept));
    if (files.length) opts.onFiles(opts.multiple === false ? files.slice(0, 1) : files);
  };

  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      input.click();
    }
  });
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('change', () => {
    take(input.files);
    input.value = '';
  });
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    take(e.dataTransfer?.files);
  });
  if (pendingFiles.length > 0) {
    queueMicrotask(() => {
      if (pendingFiles.length === 0) return;
      const matched = pendingFiles.filter((f) => matchesAccept(f, opts.accept));
      if (matched.length > 0) {
        pendingFiles = [];
        opts.onFiles(opts.multiple === false ? matched.slice(0, 1) : matched);
      }
    });
  }
  return zone;
}

export async function copyText(text: string, status?: HTMLElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    if (status) { status.className = 'status ok'; status.textContent = t('ui.copied'); }
  } catch {
    if (status) { status.className = 'status'; status.textContent = t('ui.copyBlocked'); }
  }
}
