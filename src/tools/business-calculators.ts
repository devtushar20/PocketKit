import type { Tool } from '../types';
import { h, clear } from '../ui';
import { field, line, money } from '../calc';
import { t, formatNumber } from '../i18n';

const num = (i: HTMLInputElement) => (i.value === '' ? NaN : Number(i.value));
const pctFmt = (n: number) => `${formatNumber(n, { maximumFractionDigits: 2 })}%`;

export const profitMargin: Tool = {
  id: 'profit-margin',
  name: 'Profit Margin Calculator',
  description: 'Calculate gross profit, profit margin %, markup %, and target selling price.',
  category: 'Business',
  keywords: ['profit', 'margin', 'markup', 'revenue', 'cost', 'business', 'pricing'],
  icon: '💹',
  mount(root) {
    const [cL, cI] = field(t('t.pm.cost'), '60', calc);
    const [rL, rI] = field(t('t.pm.revenue'), '100', calc);
    const res = h('div', { class: 'results' });
    root.append(h('div', { class: 'panel controls' }, cL, rL), res);

    function calc() {
      clear(res);
      const c = num(cI), r = num(rI);
      if (!(c >= 0) || !(r > 0)) { res.append(line(t('t.emi.prompt'), '')); return; }
      const profit = r - c;
      const margin = (profit / r) * 100;
      const markup = c > 0 ? (profit / c) * 100 : Infinity;
      res.append(
        line(t('t.pm.profit'), money(profit)),
        line(t('t.pm.margin'), pctFmt(margin)),
        line(t('t.pm.markup'), Number.isFinite(markup) ? pctFmt(markup) : '—'),
      );
    }
    calc();
  },
};

export const gstCalculator: Tool = {
  id: 'gst-calculator',
  name: 'GST Calculator',
  description: 'Compute exclusive or inclusive GST with CGST/SGST and IGST breakdown.',
  category: 'Business',
  keywords: ['gst', 'tax', 'cgst', 'sgst', 'igst', 'inclusive', 'exclusive', 'invoice'],
  icon: '🧾',
  mount(root) {
    let mode: 'add' | 'extract' = 'add';
    const [aL, aI] = field(t('t.gst.amount'), '1000', calc);
    const [rL, rI] = field(t('t.gst.rate'), '18', calc);
    const modeChips = h('div', { class: 'seg' },
      h('button', { class: 'chip on', onClick: (e: Event) => setMode('add', e) }, t('t.gst.exclusive')),
      h('button', { class: 'chip', onClick: (e: Event) => setMode('extract', e) }, t('t.gst.inclusive')),
    );
    const slabChips = h('div', { class: 'seg' },
      ...[0, 3, 5, 12, 18, 28].map((v) =>
        h('button', { class: `chip${v === 18 ? ' on' : ''}`, onClick: () => { rI.value = String(v); calc(); } }, `${v}%`),
      ),
    );
    const res = h('div', { class: 'results' });
    root.append(h('div', { class: 'panel' }, modeChips, h('div', { style: 'margin-top:.5rem' }, slabChips)), h('div', { class: 'panel controls' }, aL, rL), res);

    function setMode(m: 'add' | 'extract', e: Event) {
      mode = m;
      (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target));
      calc();
    }
    function calc() {
      clear(res);
      const a = num(aI), r = num(rI);
      if (!(a >= 0) || !(r >= 0)) return;
      const base = mode === 'add' ? a : a / (1 + r / 100);
      const tax = mode === 'add' ? (a * r) / 100 : a - base;
      const gross = base + tax;
      res.append(
        line(t('t.gst.net'), money(base)),
        line(t('t.gst.totalTax'), money(tax)),
        line('CGST + SGST (50/50)', `${money(tax / 2)} + ${money(tax / 2)}`),
        line(t('t.gst.gross'), money(gross)),
      );
    }
    calc();
  },
};

export const discountCalculator: Tool = {
  id: 'discount-calculator',
  name: 'Discount Calculator',
  description: 'Work out sale prices, total savings, stacked extra discounts, and optional tax.',
  category: 'Business',
  keywords: ['discount', 'sale', 'price', 'savings', 'percent off', 'coupon'],
  icon: '🏷️',
  mount(root) {
    const [pL, pI] = field(t('t.disc.original'), '120', calc);
    const [d1L, d1I] = field(t('t.disc.firstPct'), '25', calc);
    const [d2L, d2I] = field(t('t.disc.extraPct'), '10', calc);
    const [tL, tI] = field(t('t.disc.taxPct'), '0', calc);
    const res = h('div', { class: 'results' });
    root.append(h('div', { class: 'panel controls' }, pL, d1L, d2L, tL), res);

    function calc() {
      clear(res);
      const p = num(pI), d1 = num(d1I) || 0, d2 = num(d2I) || 0, tx = num(tI) || 0;
      if (!(p >= 0)) return;
      const after1 = p * (1 - d1 / 100);
      const after2 = after1 * (1 - d2 / 100);
      const saved = p - after2;
      const taxAmt = after2 * (tx / 100);
      const finalPrice = after2 + taxAmt;
      const effPct = p > 0 ? (saved / p) * 100 : 0;
      res.append(
        line(t('t.disc.saved'), `${money(saved)} (${pctFmt(effPct)})`),
        line(t('t.disc.subtotal'), money(after2)),
        line(t('t.disc.tax'), money(taxAmt)),
        line(t('t.disc.final'), money(finalPrice)),
      );
    }
    calc();
  },
};

export const salesTax: Tool = {
  id: 'sales-tax',
  name: 'Sales Tax Calculator',
  description: 'Calculate pre-tax price, tax amount, and total with reverse tax-inclusive extraction.',
  category: 'Business',
  keywords: ['sales tax', 'vat', 'tax', 'receipt', 'subtotal', 'total'],
  icon: '🛍️',
  mount(root) {
    let reverse = false;
    const [pL, pI] = field(t('t.stax.price'), '89.99', calc);
    const [rL, rI] = field(t('t.stax.rate'), '8.25', calc);
    const chips = h('div', { class: 'seg' },
      h('button', { class: 'chip on', onClick: (e: Event) => { reverse = false; toggleChip(e); } }, t('t.stax.beforeTax')),
      h('button', { class: 'chip', onClick: (e: Event) => { reverse = true; toggleChip(e); } }, t('t.stax.taxIncluded')),
    );
    const res = h('div', { class: 'results' });
    root.append(h('div', { class: 'panel' }, chips), h('div', { class: 'panel controls' }, pL, rL), res);

    function toggleChip(e: Event) {
      (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target));
      calc();
    }
    function calc() {
      clear(res);
      const p = num(pI), r = num(rI);
      if (!(p >= 0) || !(r >= 0)) return;
      const preTax = reverse ? p / (1 + r / 100) : p;
      const tax = reverse ? p - preTax : (p * r) / 100;
      const total = preTax + tax;
      res.append(
        line(t('t.disc.subtotal'), money(preTax)),
        line(t('t.disc.tax'), money(tax)),
        line(t('t.disc.final'), money(total)),
      );
    }
    calc();
  },
};

export const breakEven: Tool = {
  id: 'break-even',
  name: 'Break-Even Calculator',
  description: 'Find break-even unit volume, break-even revenue, contribution margin, and target-profit units.',
  category: 'Business',
  keywords: ['break even', 'fixed cost', 'variable cost', 'contribution margin', 'units', 'business'],
  icon: '⚖️',
  mount(root) {
    const [fL, fI] = field(t('t.be.fixed'), '15000', calc);
    const [vL, vI] = field(t('t.be.variable'), '18', calc);
    const [sL, sI] = field(t('t.be.price'), '45', calc);
    const [tL, tI] = field(t('t.be.targetProfit'), '5000', calc);
    const res = h('div', { class: 'results' });
    root.append(h('div', { class: 'panel controls' }, fL, vL, sL, tL), res);

    function calc() {
      clear(res);
      const fixed = num(fI), vc = num(vI), price = num(sI), target = num(tI) || 0;
      if (!(fixed >= 0) || !(vc >= 0) || !(price >= 0)) return;
      const cm = price - vc;
      if (cm <= 0) {
        res.append(line(t('t.be.noMargin'), ''));
        return;
      }
      const beUnits = Math.ceil(fixed / cm);
      const beRev = (fixed / cm) * price;
      const targetUnits = Math.ceil((fixed + target) / cm);
      const cmRatio = (cm / price) * 100;
      res.append(
        line(t('t.be.units'), formatNumber(beUnits)),
        line(t('t.be.revenue'), money(beRev)),
        line(t('t.be.cm'), `${money(cm)} (${pctFmt(cmRatio)})`),
        line(t('t.be.targetUnits'), formatNumber(targetUnits)),
      );
    }
    calc();
  },
};

export const compoundInterest: Tool = {
  id: 'compound-interest',
  name: 'Compound Interest Calculator',
  description: 'Project investment growth with compound frequency, monthly deposits, and yearly balance summary.',
  category: 'Business',
  keywords: ['compound interest', 'investment', 'savings', 'apy', 'cagr', 'finance'],
  icon: '🌱',
  mount(root) {
    const [pL, pI] = field(t('t.ci.principal'), '5000', calc);
    const [mL, mI] = field(t('t.ci.monthly'), '200', calc);
    const [rL, rI] = field(t('t.ci.rate'), '8', calc);
    const [yL, yI] = field(t('t.ci.years'), '10', calc);
    const freqSel = h('select', { onChange: calc },
      h('option', { value: '12', selected: true }, t('t.ci.monthlyFreq')),
      h('option', { value: '4' }, t('t.ci.quarterly')),
      h('option', { value: '1' }, t('t.ci.annual')),
      h('option', { value: '365' }, t('t.ci.daily')),
    );
    const res = h('div', { class: 'results' });
    const bar = h('div', { class: 'meter' }, h('i'));
    root.append(h('div', { class: 'panel controls' }, pL, mL, rL, yL, h('label', {}, t('t.ci.frequency'), freqSel)), res, bar);

    function calc() {
      clear(res);
      const P = num(pI) || 0, pmt = num(mI) || 0, r = (num(rI) || 0) / 100, yrs = Math.max(0, num(yI) || 0), n = Number(freqSel.value) || 12;
      if (!(P >= 0) || !(yrs > 0)) return;
      const totalMonths = Math.round(yrs * 12);
      // Step accurately month-by-month with effective monthly rate matching selected compounding frequency
      const effMonthly = (1 + r / n) ** (n / 12) - 1;
      let bal = P;
      for (let m = 0; m < totalMonths; m++) {
        bal = bal * (1 + effMonthly) + pmt;
      }
      const contributed = P + pmt * totalMonths;
      const interest = bal - contributed;
      res.append(
        line(t('t.ci.finalBalance'), money(bal)),
        line(t('t.ci.contributed'), money(contributed)),
        line(t('t.ci.interestEarned'), money(interest)),
      );
      (bar.firstChild as HTMLElement).style.width = `${bal > 0 ? Math.min(100, (contributed / bal) * 100) : 100}%`;
    }
    calc();
  },
};

export const salaryCalculator: Tool = {
  id: 'salary-calculator',
  name: 'Salary Calculator',
  description: 'Convert between hourly, daily, weekly, monthly, and annual pay with estimated tax take-home.',
  category: 'Business',
  keywords: ['salary', 'hourly', 'annual', 'wage', 'paycheck', 'net pay', 'tax'],
  icon: '💼',
  mount(root) {
    const basisSel = h('select', { onChange: calc },
      h('option', { value: 'annual', selected: true }, t('t.sal.annual')),
      h('option', { value: 'monthly' }, t('t.sal.monthly')),
      h('option', { value: 'hourly' }, t('t.sal.hourly')),
      h('option', { value: 'daily' }, t('t.sal.daily')),
    );
    const [amtL, amtI] = field(t('t.sal.amount'), '72000', calc);
    const [hrsL, hrsI] = field(t('t.sal.hoursWeek'), '40', calc);
    const [wksL, wksI] = field(t('t.sal.weeksYear'), '52', calc);
    const [taxL, taxI] = field(t('t.sal.taxPct'), '20', calc);
    const res = h('div', { class: 'results' });

    root.append(
      h('div', { class: 'panel controls' }, h('label', {}, t('t.sal.basis'), basisSel), amtL, hrsL, wksL, taxL),
      res,
    );

    function calc() {
      clear(res);
      const val = num(amtI);
      const hrs = Math.max(1, num(hrsI) || 40);
      const wks = Math.max(1, num(wksI) || 52);
      const tax = Math.max(0, Math.min(99, num(taxI) || 0));
      if (!(val >= 0)) return;
      const totalHours = hrs * wks;
      let annual = val;
      if (basisSel.value === 'monthly') annual = val * 12;
      else if (basisSel.value === 'hourly') annual = val * totalHours;
      else if (basisSel.value === 'daily') annual = val * (totalHours / 8);

      const netMult = 1 - tax / 100;
      const row = (lbl: string, gross: number) => line(lbl, `${money(gross)}  (net ${money(gross * netMult)})`);
      res.append(
        row(t('t.sal.annual'), annual),
        row(t('t.sal.monthly'), annual / 12),
        row(t('t.sal.biweekly'), annual / 26),
        row(t('t.sal.weekly'), annual / wks),
        row(t('t.sal.daily'), annual / (wks * 5)),
        row(t('t.sal.hourly'), annual / totalHours),
      );
    }
    calc();
  },
};

const REF_RATES_USD: Record<string, { name: string; rate: number }> = {
  USD: { name: 'US Dollar ($)', rate: 1.0 },
  EUR: { name: 'Euro (€)', rate: 0.92 },
  GBP: { name: 'British Pound (£)', rate: 0.79 },
  INR: { name: 'Indian Rupee (₹)', rate: 84.5 },
  JPY: { name: 'Japanese Yen (¥)', rate: 153.0 },
  CAD: { name: 'Canadian Dollar (CA$)', rate: 1.40 },
  AUD: { name: 'Australian Dollar (A$)', rate: 1.54 },
  CHF: { name: 'Swiss Franc (CHF)', rate: 0.88 },
  CNY: { name: 'Chinese Yuan (¥)', rate: 7.24 },
  SGD: { name: 'Singapore Dollar (S$)', rate: 1.34 },
  AED: { name: 'UAE Dirham (AED)', rate: 3.6725 },
};

export const currencyCalculator: Tool = {
  id: 'currency-calculator',
  name: 'Currency Calculator',
  description: 'Convert currencies offline with editable exchange rates and optional FX spread fee calculation.',
  category: 'Business',
  keywords: ['currency', 'exchange', 'fx', 'rate', 'usd', 'eur', 'inr', 'converter'],
  icon: '💱',
  mount(root) {
    const [amtL, amtI] = field(t('t.gst.amount'), '100', calc);
    const fromSel = h('select', { onChange: () => { syncRefRate(); calc(); } },
      ...Object.entries(REF_RATES_USD).map(([code, meta]) => h('option', { value: code, selected: code === 'USD' }, `${code} — ${meta.name}`)),
    );
    const toSel = h('select', { onChange: () => { syncRefRate(); calc(); } },
      ...Object.entries(REF_RATES_USD).map(([code, meta]) => h('option', { value: code, selected: code === 'INR' }, `${code} — ${meta.name}`)),
    );
    const [rateL, rateI] = field(t('t.fx.customRate'), '84.5', calc);
    const [feeL, feeI] = field(t('t.fx.feePct'), '0', calc);
    const swapBtn = h('button', { class: 'btn', onClick: () => { const a = fromSel.value; fromSel.value = toSel.value; toSel.value = a; syncRefRate(); calc(); } }, '⇄');
    const res = h('div', { class: 'results' });

    root.append(
      h('div', { class: 'panel controls' },
        amtL,
        h('label', {}, t('t.fx.from'), fromSel),
        h('label', {}, t('t.fx.to'), toSel),
        rateL,
        feeL,
      ),
      h('div', { class: 'row' }, swapBtn, h('button', { class: 'btn ghost', onClick: () => { syncRefRate(); calc(); } }, t('t.fx.resetRef'))),
      res,
      h('p', { class: 'fine' }, t('t.fx.note')),
    );

    function syncRefRate() {
      const rFrom = REF_RATES_USD[fromSel.value]?.rate ?? 1;
      const rTo = REF_RATES_USD[toSel.value]?.rate ?? 1;
      rateI.value = String(Number((rTo / rFrom).toFixed(6)));
    }
    function calc() {
      clear(res);
      const amt = num(amtI) || 0;
      const rate = num(rateI) || 0;
      const fee = Math.max(0, num(feeI) || 0);
      if (!(amt >= 0) || !(rate > 0)) return;
      const gross = amt * rate;
      const afterFee = gross * (1 - fee / 100);
      const inv = 1 / rate;
      res.append(
        line(`${fromSel.value} → ${toSel.value}`, `${formatNumber(afterFee, { maximumFractionDigits: 4 })} ${toSel.value}`),
        line(t('t.fx.midRate'), `1 ${fromSel.value} = ${formatNumber(rate, { maximumFractionDigits: 6 })} ${toSel.value}`),
        line(t('t.fx.inverse'), `1 ${toSel.value} = ${formatNumber(inv, { maximumFractionDigits: 6 })} ${fromSel.value}`),
        line(t('t.fx.feeDeducted'), `${formatNumber(gross - afterFee, { maximumFractionDigits: 4 })} ${toSel.value}`),
      );
    }
    syncRefRate();
    calc();
  },
};
