import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { Tool } from '../types';
import { h, clear, download, toBlob } from '../ui';
import { t, formatNumber } from '../i18n';

function sanitizePdfText(s: string): string {
  // Helvetica WinAnsi encoding maps ASCII cleanly; replace exotic symbols gracefully
  return s
    .replace(/₹/g, 'INR ')
    .replace(/€/g, 'EUR ')
    .replace(/£/g, 'GBP ')
    .replace(/¥/g, 'JPY ')
    .replace(/[^\x20-\x7E\n]/g, '?');
}

export const invoiceGenerator: Tool = {
  id: 'invoice-generator',
  name: 'Invoice Generator',
  description: 'Build itemized invoices with tax and discount calculations and download a crisp PDF invoice.',
  category: 'Business',
  keywords: ['invoice', 'billing', 'receipt', 'pdf', 'line items', 'tax', 'client'],
  icon: '🧾',
  mount(root) {
    interface RowItem { desc: string; qty: number; rate: number }
    const items: RowItem[] = [
      { desc: 'Design & Development', qty: 10, rate: 85 },
      { desc: 'Hosting & Deployment Setup', qty: 1, rate: 150 },
    ];

    const fromIn = h('input', { type: 'text', class: 'field', value: 'Studio Acme LLC\n120 Market St, San Francisco', onInput: updateSummary });
    const toIn = h('input', { type: 'text', class: 'field', value: 'Northwind Traders', onInput: updateSummary });
    const invNoIn = h('input', { type: 'text', class: 'field', value: `INV-${new Date().getFullYear()}-001` });
    const dateIn = h('input', { type: 'date', class: 'field', value: new Date().toISOString().slice(0, 10) });
    const curSel = h('select', { onChange: updateSummary },
      h('option', { value: '$' }, 'USD ($)'),
      h('option', { value: 'EUR ' }, 'EUR (€)'),
      h('option', { value: 'INR ' }, 'INR (₹)'),
      h('option', { value: 'GBP ' }, 'GBP (£)'),
    );
    const taxIn = h('input', { type: 'number', class: 'field', min: '0', max: '100', value: '10', onInput: updateSummary });
    const discIn = h('input', { type: 'number', class: 'field', min: '0', max: '100', value: '0', onInput: updateSummary });
    const notesIn = h('input', { type: 'text', class: 'field', value: 'Payment due within 14 days.' });
    const rowsBox = h('div', { class: 'results' });
    const totalsBox = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.inv.from'), fromIn),
        h('label', {}, t('t.inv.billTo'), toIn),
        h('label', {}, t('t.inv.number'), invNoIn),
        h('label', {}, t('t.inv.date'), dateIn),
        h('label', {}, t('t.inv.currency'), curSel),
        h('label', {}, t('t.inv.taxPct'), taxIn),
        h('label', {}, t('t.inv.discountPct'), discIn),
        h('label', {}, t('t.inv.notes'), notesIn),
      ),
      h('h2', {}, t('t.inv.items')),
      rowsBox,
      h('div', { class: 'row', style: 'margin:.6rem 0' },
        h('button', { class: 'btn', onClick: () => { items.push({ desc: 'Service Item', qty: 1, rate: 50 }); paintRows(); updateSummary(); } }, t('t.inv.addItem')),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', onClick: () => void exportPdf() }, t('t.inv.downloadPdf')),
      ),
      totalsBox,
      status,
    );

    function paintRows() {
      clear(rowsBox);
      items.forEach((it, idx) => {
        const dIn = h('input', { type: 'text', class: 'field', value: it.desc, onInput: () => { it.desc = dIn.value; } });
        const qIn = h('input', { type: 'number', class: 'field', style: 'width:80px', min: '0', value: String(it.qty), onInput: () => { it.qty = Number(qIn.value) || 0; updateSummary(); } });
        const rIn = h('input', { type: 'number', class: 'field', style: 'width:100px', min: '0', value: String(it.rate), onInput: () => { it.rate = Number(rIn.value) || 0; updateSummary(); } });
        const rm = h('button', { class: 'icon-btn', 'aria-label': t('c.remove'), disabled: items.length <= 1, onClick: () => { items.splice(idx, 1); paintRows(); updateSummary(); } }, '✕');
        rowsBox.append(h('div', { class: 'item' }, dIn, qIn, rIn, rm));
      });
    }

    function calcTotals() {
      const sub = items.reduce((s, it) => s + it.qty * it.rate, 0);
      const disc = sub * ((Number(discIn.value) || 0) / 100);
      const afterDisc = sub - disc;
      const tax = afterDisc * ((Number(taxIn.value) || 0) / 100);
      const total = afterDisc + tax;
      return { sub, disc, tax, total };
    }

    function updateSummary() {
      clear(totalsBox);
      const c = curSel.value;
      const { sub, disc, tax, total } = calcTotals();
      const fmt = (n: number) => `${c}${formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      totalsBox.append(
        h('div', { class: 'item' }, h('div', { class: 'item-name' }, t('t.disc.subtotal')), h('div', { class: 'item-meta' }, fmt(sub))),
        h('div', { class: 'item' }, h('div', { class: 'item-name' }, t('t.inv.discountPct')), h('div', { class: 'item-meta' }, `-${fmt(disc)}`)),
        h('div', { class: 'item' }, h('div', { class: 'item-name' }, t('t.disc.tax')), h('div', { class: 'item-meta' }, fmt(tax))),
        h('div', { class: 'item' }, h('div', { class: 'item-name' }, t('t.disc.final')), h('strong', { class: 'item-meta' }, fmt(total))),
      );
    }

    async function exportPdf() {
      try {
        const doc = await PDFDocument.create();
        const page = doc.addPage([595, 842]);
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const bold = await doc.embedFont(StandardFonts.HelveticaBold);
        const c = curSel.value;
        const fmt = (n: number) => `${c}${n.toFixed(2)}`;
        let y = 790;

        page.drawText('INVOICE', { x: 48, y, size: 24, font: bold, color: rgb(0.1, 0.1, 0.1) });
        page.drawText(sanitizePdfText(invNoIn.value), { x: 420, y: y + 4, size: 12, font: bold });
        page.drawText(`Date: ${sanitizePdfText(dateIn.value)}`, { x: 420, y: y - 14, size: 10, font });
        y -= 44;

        page.drawText(`From: ${sanitizePdfText(fromIn.value)}`, { x: 48, y, size: 11, font: bold });
        y -= 18;
        page.drawText(`Bill To: ${sanitizePdfText(toIn.value)}`, { x: 48, y, size: 11, font });
        y -= 34;

        page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: rgb(0.75, 0.75, 0.75) });
        y -= 18;
        page.drawText('Description', { x: 48, y, size: 10, font: bold });
        page.drawText('Qty', { x: 340, y, size: 10, font: bold });
        page.drawText('Rate', { x: 400, y, size: 10, font: bold });
        page.drawText('Amount', { x: 480, y, size: 10, font: bold });
        y -= 10;
        page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 0.8, color: rgb(0.85, 0.85, 0.85) });
        y -= 20;

        for (const it of items) {
          page.drawText(sanitizePdfText(it.desc).slice(0, 48), { x: 48, y, size: 10, font });
          page.drawText(String(it.qty), { x: 340, y, size: 10, font });
          page.drawText(fmt(it.rate), { x: 400, y, size: 10, font });
          page.drawText(fmt(it.qty * it.rate), { x: 480, y, size: 10, font });
          y -= 20;
        }

        const { sub, disc, tax, total } = calcTotals();
        y -= 12;
        page.drawLine({ start: { x: 320, y }, end: { x: 547, y }, thickness: 1, color: rgb(0.75, 0.75, 0.75) });
        y -= 20;
        page.drawText(`Subtotal: ${fmt(sub)}`, { x: 360, y, size: 10, font }); y -= 16;
        page.drawText(`Discount: -${fmt(disc)}`, { x: 360, y, size: 10, font }); y -= 16;
        page.drawText(`Tax: ${fmt(tax)}`, { x: 360, y, size: 10, font }); y -= 20;
        page.drawText(`TOTAL: ${fmt(total)}`, { x: 360, y, size: 13, font: bold });
        y -= 40;
        if (notesIn.value.trim()) {
          page.drawText(`Notes: ${sanitizePdfText(notesIn.value)}`, { x: 48, y, size: 10, font, color: rgb(0.35, 0.35, 0.35) });
        }

        const bytes = await doc.save();
        download(toBlob(bytes, 'application/pdf'), `${invNoIn.value || 'invoice'}.pdf`);
        status.className = 'status ok';
        status.textContent = t('c.done');
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }

    paintRows();
    updateSummary();
  },
};

export const payslipGenerator: Tool = {
  id: 'payslip-generator',
  name: 'Payslip Generator',
  description: 'Calculate earnings, allowances, and deductions for any pay period and download a PDF payslip.',
  category: 'Business',
  keywords: ['payslip', 'salary slip', 'payroll', 'pdf', 'earnings', 'deductions', 'employee'],
  icon: '💵',
  mount(root) {
    const companyIn = h('input', { type: 'text', class: 'field', value: 'PocketKit Labs Inc.' });
    const empNameIn = h('input', { type: 'text', class: 'field', value: 'Alex Rivera' });
    const empIdIn = h('input', { type: 'text', class: 'field', value: 'EMP-1042' });
    const periodIn = h('input', { type: 'month', class: 'field', value: new Date().toISOString().slice(0, 7) });
    const curSel = h('select', { onChange: update },
      h('option', { value: '$' }, 'USD ($)'),
      h('option', { value: 'INR ' }, 'INR (₹)'),
      h('option', { value: 'EUR ' }, 'EUR (€)'),
      h('option', { value: 'GBP ' }, 'GBP (£)'),
    );
    const basicIn = h('input', { type: 'number', class: 'field', value: '4000', onInput: update });
    const allowanceIn = h('input', { type: 'number', class: 'field', value: '1000', onInput: update });
    const bonusIn = h('input', { type: 'number', class: 'field', value: '250', onInput: update });
    const taxIn = h('input', { type: 'number', class: 'field', value: '650', onInput: update });
    const otherDedIn = h('input', { type: 'number', class: 'field', value: '150', onInput: update });
    const summaryBox = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.pay.company'), companyIn),
        h('label', {}, t('t.pay.employee'), empNameIn),
        h('label', {}, t('t.pay.empId'), empIdIn),
        h('label', {}, t('t.pay.period'), periodIn),
        h('label', {}, t('t.inv.currency'), curSel),
        h('label', {}, t('t.pay.basic'), basicIn),
        h('label', {}, t('t.pay.allowances'), allowanceIn),
        h('label', {}, t('t.pay.bonus'), bonusIn),
        h('label', {}, t('t.pay.taxDed'), taxIn),
        h('label', {}, t('t.pay.otherDed'), otherDedIn),
      ),
      h('div', { class: 'row', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: () => void exportPdf() }, t('t.pay.downloadPdf')),
      ),
      summaryBox,
      status,
    );

    function calc() {
      const basic = Number(basicIn.value) || 0;
      const allow = Number(allowanceIn.value) || 0;
      const bonus = Number(bonusIn.value) || 0;
      const tax = Number(taxIn.value) || 0;
      const other = Number(otherDedIn.value) || 0;
      const gross = basic + allow + bonus;
      const deductions = tax + other;
      const net = gross - deductions;
      return { basic, allow, bonus, tax, other, gross, deductions, net };
    }

    function update() {
      clear(summaryBox);
      const { gross, deductions, net } = calc();
      const fmt = (n: number) => `${curSel.value}${formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      summaryBox.append(
        h('div', { class: 'item' }, h('div', { class: 'item-name' }, t('t.pay.gross')), h('div', { class: 'item-meta' }, fmt(gross))),
        h('div', { class: 'item' }, h('div', { class: 'item-name' }, t('t.pay.totalDed')), h('div', { class: 'item-meta' }, fmt(deductions))),
        h('div', { class: 'item' }, h('div', { class: 'item-name' }, t('t.pay.netPay')), h('strong', { class: 'item-meta' }, fmt(net))),
      );
    }

    async function exportPdf() {
      try {
        const doc = await PDFDocument.create();
        const page = doc.addPage([595, 842]);
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const bold = await doc.embedFont(StandardFonts.HelveticaBold);
        const { basic, allow, bonus, tax, other, gross, deductions, net } = calc();
        const fmt = (n: number) => `${curSel.value}${n.toFixed(2)}`;
        let y = 780;

        page.drawText('PAYSLIP', { x: 48, y, size: 22, font: bold });
        page.drawText(`Pay Period: ${sanitizePdfText(periodIn.value)}`, { x: 400, y: y + 2, size: 11, font });
        y -= 32;
        page.drawText(`Employer: ${sanitizePdfText(companyIn.value)}`, { x: 48, y, size: 11, font: bold }); y -= 18;
        page.drawText(`Employee: ${sanitizePdfText(empNameIn.value)} (${sanitizePdfText(empIdIn.value)})`, { x: 48, y, size: 11, font }); y -= 28;
        page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: rgb(0.7, 0.7, 0.7) }); y -= 24;

        page.drawText('EARNINGS', { x: 48, y, size: 11, font: bold });
        page.drawText('DEDUCTIONS', { x: 320, y, size: 11, font: bold });
        y -= 20;
        page.drawText(`Basic Salary: ${fmt(basic)}`, { x: 48, y, size: 10, font });
        page.drawText(`Tax Withholding: ${fmt(tax)}`, { x: 320, y, size: 10, font });
        y -= 18;
        page.drawText(`Allowances: ${fmt(allow)}`, { x: 48, y, size: 10, font });
        page.drawText(`Other Deductions: ${fmt(other)}`, { x: 320, y, size: 10, font });
        y -= 18;
        page.drawText(`Bonus: ${fmt(bonus)}`, { x: 48, y, size: 10, font });
        y -= 28;
        page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: rgb(0.7, 0.7, 0.7) }); y -= 24;
        page.drawText(`Gross Pay: ${fmt(gross)}`, { x: 48, y, size: 11, font: bold });
        page.drawText(`Total Deductions: ${fmt(deductions)}`, { x: 250, y, size: 11, font: bold });
        y -= 28;
        page.drawText(`NET TAKE-HOME PAY: ${fmt(net)}`, { x: 48, y, size: 14, font: bold });

        const bytes = await doc.save();
        download(toBlob(bytes, 'application/pdf'), `payslip-${empIdIn.value || 'employee'}-${periodIn.value}.pdf`);
        status.className = 'status ok';
        status.textContent = t('c.done');
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }

    update();
  },
};
