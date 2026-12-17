import type { Tool } from '../types';
import { h } from '../ui';
import { t } from '../i18n';

const rnd = (k: number) => { const lim = Math.floor(0x100000000 / k) * k, b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0] >= lim); return b[0] % k; };

export const randomPicker: Tool = {
  id: 'random-picker', name: 'Random Picker', description: 'Pick a name from a list, flip a coin or roll dice, fairly.', category: 'Business',
  keywords: ['random', 'picker', 'draw', 'raffle', 'coin', 'dice', 'choose', 'decision', 'shuffle'], icon: '🎲',
  mount(root) {
    const list = h('textarea', { class: 'code', style: 'min-height:16vh', placeholder: t('t.rand.ph') }), out = h('div', { class: 'out', style: 'font-size:1.4rem;font-weight:800;text-align:center;min-height:4rem;display:flex;align-items:center;justify-content:center' }, t('t.rand.init'));
    const cnt = h('input', { type: 'number', min: '1', value: '1', 'aria-label': t('t.rand.howMany') }) as HTMLInputElement, dice = h('input', { type: 'number', min: '1', max: '10', value: '2', 'aria-label': t('t.rand.diceAria') }) as HTMLInputElement;
    const items = () => list.value.split('\n').map((s) => s.trim()).filter(Boolean);
    root.append(list, h('div', { class: 'row' }, h('label', {}, t('t.rand.pickLabel'), cnt), h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onClick: () => {
      const a = items(); if (!a.length) { out.textContent = t('t.rand.addFirst'); return; } const k = Math.min(a.length, Math.max(1, Math.floor(Number(cnt.value) || 1)));
      for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } out.textContent = a.slice(0, k).join(' · '); } }, t('t.rand.pickBtn'))),
      h('div', { class: 'toolbar' }, h('button', { class: 'btn', onClick: () => (out.textContent = rnd(2) ? t('t.rand.heads') : t('t.rand.tails')) }, t('t.rand.flip')), h('label', {}, t('t.rand.diceLabel'), dice), h('button', { class: 'btn', onClick: () => { const k = Math.min(10, Math.max(1, Math.floor(Number(dice.value) || 1))), r = Array.from({ length: k }, () => rnd(6) + 1); out.textContent = `${r.join(' + ')}${k > 1 ? ` = ${r.reduce((a, b) => a + b, 0)}` : ''}`; } }, t('t.rand.roll'))), out);
  },
};
