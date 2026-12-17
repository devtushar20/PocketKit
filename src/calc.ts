import { h } from './ui';
import { formatNumber } from './i18n';
/** Labelled input; returns [label element, input element]. */
export function field(label: string, value: string, on: () => void, type = 'number', extra: Record<string, string> = {}): [HTMLElement, HTMLInputElement] {
  const i = h('input', { type, value, class: 'field', onInput: on, ...extra }) as HTMLInputElement; return [h('label', {}, label, i), i];
}
export const line = (k: string, v: string): HTMLElement => h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, v));
export const money = (n: number) => formatNumber(n, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export function beep() { try { const c = new AudioContext(); [0, 0.25, 0.5].forEach((t) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(c.destination); o.start(c.currentTime + t); o.stop(c.currentTime + t + 0.15); }); } catch { /* no audio */ } }
