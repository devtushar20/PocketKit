import type { Tool } from '../types';
import { h, clear } from '../ui';
import { field, line, money } from '../calc';
import { t, formatNumber } from '../i18n';

const n = (i: HTMLInputElement) => (i.value === '' ? NaN : Number(i.value));
const pct = (x: number) => (isFinite(x) ? `${formatNumber(Number(x.toPrecision(8)), { maximumFractionDigits: 6 })}` : '—');

export const percentageCalculator: Tool = {
  id: 'percentage-calculator', name: 'Percentage Calculator', description: 'Percent of a number, what percent, and percent change.', category: 'Data',
  keywords: ['percentage', 'percent', 'discount', 'increase', 'decrease', 'change', 'calculator', 'math'], icon: '％',
  mount(root) {
    const [l1, a1] = field(t('t.pct.whatIs'), '20', u), [l2, b1] = field(t('t.pct.of'), '150', u), [l3, a2] = field('', '30', u), [l4, b2] = field(t('t.pct.isWhatOf'), '120', u), [l5, a3] = field(t('t.pct.from'), '80', u), [l6, b3] = field(t('t.pct.to'), '100', u);
    const r1 = h('div', { class: 'out' }), r2 = h('div', { class: 'out' }), r3 = h('div', { class: 'out' });
    root.append(h('div', { class: 'panel' }, h('div', { class: 'controls' }, l1, l2), r1), h('div', { class: 'panel' }, h('div', { class: 'controls' }, l3, l4), r2), h('div', { class: 'panel' }, h('div', { class: 'controls' }, l5, l6), r3)); u();
    function u() { r1.textContent = `${pct((n(a1) / 100) * n(b1))}`; r2.textContent = `${pct((n(a2) / n(b2)) * 100)}%`; const c = ((n(b3) - n(a3)) / Math.abs(n(a3))) * 100; r3.textContent = isFinite(c) ? `${c >= 0 ? '+' : ''}${pct(c)}% (${c >= 0 ? t('t.pct.inc') : t('t.pct.dec')})` : '—'; }
  },
};

export const tipCalculator: Tool = {
  id: 'tip-calculator', name: 'Tip & Split', description: 'Work out the tip and split the bill between people.', category: 'Business',
  keywords: ['tip', 'split', 'bill', 'restaurant', 'gratuity', 'share', 'dinner', 'calculator'], icon: '🍽️',
  mount(root) {
    let tip = 15; const [bL, bI] = field(t('t.tip.bill'), '100', u), [pL, pI] = field(t('t.tip.people'), '2', u), [cL, cI] = field(t('t.tip.custom'), '', () => { if (cI.value !== '') tip = Number(cI.value); u(); }), res = h('div', { class: 'results' });
    const chips = h('div', { class: 'seg' }, ...[10, 15, 18, 20].map((v) => h('button', { class: `chip${v === 15 ? ' on' : ''}`, onClick: (e: Event) => { tip = v; cI.value = ''; (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target)); u(); } }, `${v}%`)));
    root.append(h('div', { class: 'panel controls' }, bL, pL), h('div', { class: 'panel' }, h('h2', {}, t('t.tip.tip')), chips, cL), res); u();
    function u() { clear(res); const b = n(bI), p = Math.max(1, Math.floor(n(pI)) || 1), tp = (b * tip) / 100; res.append(line(t('t.tip.tip'), money(tp)), line(t('t.tip.total'), money(b + tp)), line(t('t.tip.perPerson', { p }), money((b + tp) / p)), line(t('t.tip.tipPerPerson'), money(tp / p))); }
  },
};

export const emiCalculator: Tool = {
  id: 'emi-calculator', name: 'EMI / Loan Calculator', description: 'Monthly payment, total interest and total cost for any loan.', category: 'Business',
  keywords: ['emi', 'loan', 'mortgage', 'interest', 'installment', 'payment', 'finance', 'calculator'], icon: '🏦',
  mount(root) {
    const [aL, aI] = field(t('t.emi.amount'), '1000000', u), [rL, rI] = field(t('t.emi.rate'), '10', u), [yL, yI] = field(t('t.emi.tenure'), '5', u), res = h('div', { class: 'results' }), bar = h('div', { class: 'meter' }, h('i'));
    root.append(h('div', { class: 'panel controls' }, aL, rL, yL), res, bar, h('p', { class: 'fine' }, t('t.emi.note'))); u();
    function u() {
      clear(res); const P = n(aI), r = n(rI) / 1200, N = Math.round(n(yI) * 12); if (!(P > 0) || !(N > 0) || !(r >= 0)) { res.append(line(t('t.emi.prompt'), '')); return; }
      const emi = r === 0 ? P / N : (P * r * (1 + r) ** N) / ((1 + r) ** N - 1), total = emi * N;
      res.append(line(t('t.emi.monthly'), money(emi)), line(t('t.emi.interest'), money(total - P)), line(t('t.emi.total'), money(total)), line(t('t.emi.count'), formatNumber(N))); (bar.firstChild as HTMLElement).style.width = `${(P / total) * 100}%`;
    }
  },
};

export const dateDiff: Tool = {
  id: 'date-diff', name: 'Date Difference', description: 'Days, weeks, months and weekdays between two dates, or your exact age.', category: 'Data',
  keywords: ['date', 'difference', 'days between', 'age', 'calendar', 'weeks', 'duration', 'birthday'], icon: '📅',
  mount(root) {
    const today = new Date().toISOString().slice(0, 10), [aL, aI] = field(t('t.date.from'), today, u, 'date'), [bL, bI] = field(t('t.date.to'), today, u, 'date'), res = h('div', { class: 'results' });
    root.append(h('div', { class: 'panel controls' }, aL, bL), res, h('p', { class: 'fine' }, t('t.date.note'))); u();
    function u() {
      clear(res); if (!aI.value || !bI.value) return; let a = new Date(aI.value + 'T00:00'), b = new Date(bI.value + 'T00:00'); if (a > b) [a, b] = [b, a];
      let y = b.getFullYear() - a.getFullYear(), m = b.getMonth() - a.getMonth(), d = b.getDate() - a.getDate(); if (d < 0) { m--; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); } if (m < 0) { y--; m += 12; }
      const days = Math.round((b.getTime() - a.getTime()) / 864e5); let wd = 0; for (let i = 0; i < days && i < 40000; i++) { const g = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i).getDay(); if (g !== 0 && g !== 6) wd++; }
      res.append(line(t('t.date.ymd'), t('t.date.ymdVal', { y, m, d })), line(t('t.date.totalDays'), formatNumber(days)), line(t('t.date.weeks'), t('t.date.weeksVal', { w: Math.floor(days / 7), d: days % 7 })), line(t('t.date.weekdays'), formatNumber(wd)), line(t('t.date.hours'), formatNumber(days * 24)));
    }
  },
};
