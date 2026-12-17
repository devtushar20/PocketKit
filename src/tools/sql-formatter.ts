import type { Tool } from '../types';
import { h, copyText, download, dropzone } from '../ui';
import { t } from '../i18n';

const KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'AS', 'ON',
  'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER', 'CROSS', 'JOIN', 'GROUP', 'BY',
  'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'UNION', 'ALL', 'DISTINCT',
  'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'ALTER',
  'DROP', 'INDEX', 'VIEW', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'EXISTS', 'BETWEEN', 'LIKE',
]);

const NEWLINE_CLAUSES = new Set([
  'SELECT', 'FROM', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT', 'OFFSET',
  'UNION', 'UNION ALL', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM',
  'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL JOIN', 'CROSS JOIN', 'JOIN', 'AND', 'OR',
]);

type Tok = { type: 'ws' | 'str' | 'comment' | 'word' | 'punct'; value: string };

function tokenizeSql(sql: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < sql.length && /\s/.test(sql[j])) j++;
      toks.push({ type: 'ws', value: sql.slice(i, j) });
      i = j;
    } else if (ch === '-' && sql[i + 1] === '-') {
      const nl = sql.indexOf('\n', i);
      const end = nl < 0 ? sql.length : nl + 1;
      toks.push({ type: 'comment', value: sql.slice(i, end).trimEnd() });
      i = end;
    } else if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      const to = end < 0 ? sql.length : end + 2;
      toks.push({ type: 'comment', value: sql.slice(i, to) });
      i = to;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === '\\') { j += 2; continue; }
        if (sql[j] === q) {
          if (sql[j + 1] === q) { j += 2; continue; }
          j++;
          break;
        }
        j++;
      }
      toks.push({ type: 'str', value: sql.slice(i, j) });
      i = j;
    } else if (/[A-Za-z_][A-Za-z0-9_$]*/.test(ch)) {
      let j = i + 1;
      while (j < sql.length && /[A-Za-z0-9_$]/.test(sql[j])) j++;
      toks.push({ type: 'word', value: sql.slice(i, j) });
      i = j;
    } else if (sql.slice(i, i + 2).match(/^(<=|>=|<>|!=|\|\|)$/)) {
      toks.push({ type: 'punct', value: sql.slice(i, i + 2) });
      i += 2;
    } else {
      toks.push({ type: 'punct', value: ch });
      i++;
    }
  }
  return toks;
}

function formatSql(raw: string, indentUnit: string, kwCase: 'upper' | 'lower' | 'preserve', minify: boolean): string {
  const tokens = tokenizeSql(raw).filter((tk) => tk.type !== 'ws');
  if (minify) {
    const out: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (tk.type === 'comment') continue;
      let v = tk.value;
      if (tk.type === 'word' && KEYWORDS.has(v.toUpperCase())) {
        v = kwCase === 'upper' ? v.toUpperCase() : kwCase === 'lower' ? v.toLowerCase() : v;
      }
      const prev = out[out.length - 1];
      const needSpace = prev && !prev.endsWith('(') && !prev.endsWith('.') && tk.value !== ',' && tk.value !== ')' && tk.value !== ';' && tk.value !== '.';
      out.push((needSpace ? ' ' : '') + v);
    }
    return out.join('').trim();
  }

  let depth = 0;
  let line = '';
  const lines: string[] = [];
  const pushLine = () => {
    const trimmed = line.trim();
    if (trimmed) lines.push(indentUnit.repeat(Math.max(0, depth)) + trimmed);
    line = '';
  };

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    const next = tokens[i + 1];
    if (tk.type === 'comment') {
      pushLine();
      lines.push(indentUnit.repeat(Math.max(0, depth)) + tk.value);
      continue;
    }

    if (tk.type === 'word' && next?.type === 'word') {
      const pair = `${tk.value.toUpperCase()} ${next.value.toUpperCase()}`;
      if (NEWLINE_CLAUSES.has(pair)) {
        pushLine();
        const kw = kwCase === 'upper' ? pair : kwCase === 'lower' ? pair.toLowerCase() : `${tk.value} ${next.value}`;
        line = kw + ' ';
        i++;
        continue;
      }
    }

    if (tk.type === 'word' && NEWLINE_CLAUSES.has(tk.value.toUpperCase())) {
      const up = tk.value.toUpperCase();
      pushLine();
      const kw = kwCase === 'upper' ? up : kwCase === 'lower' ? up.toLowerCase() : tk.value;
      line = (up === 'AND' || up === 'OR' ? indentUnit : '') + kw + ' ';
      continue;
    }

    let v = tk.value;
    if (tk.type === 'word' && KEYWORDS.has(v.toUpperCase())) {
      v = kwCase === 'upper' ? v.toUpperCase() : kwCase === 'lower' ? v.toLowerCase() : v;
    }

    if (v === '(') {
      line += '(';
      pushLine();
      depth++;
    } else if (v === ')') {
      pushLine();
      depth = Math.max(0, depth - 1);
      line = ') ';
    } else if (v === ',') {
      line = line.trimEnd() + ',';
      pushLine();
    } else if (v === ';') {
      line = line.trimEnd() + ';';
      pushLine();
      lines.push('');
    } else if (v === '.') {
      line = line.trimEnd() + '.';
    } else {
      const noSpaceBefore = !line || line.endsWith('(') || line.endsWith('.') || line.endsWith(' ');
      line += (noSpaceBefore ? '' : ' ') + v;
    }
  }
  pushLine();
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const sqlFormatter: Tool = {
  id: 'sql-formatter',
  name: 'SQL Formatter',
  description: 'Format, indent, uppercase keywords, or minify SQL queries safely on your device.',
  category: 'Developer',
  keywords: ['sql', 'format', 'formatter', 'beautify', 'minify', 'query', 'postgres', 'mysql', 'sqlite'],
  icon: '🗄️',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:22vh', spellcheck: 'false' }, 'select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = 1 and u.created_at >= \'2025-01-01\' group by u.id, u.name order by orders desc limit 20;');
    const out = h('textarea', { class: 'code', style: 'min-height:22vh', readonly: true, spellcheck: 'false', placeholder: t('c.result') });
    const indentSel = h(
      'select',
      { class: 'field', style: 'width:auto', onChange: () => run(false) },
      h('option', { value: '2' }, t('t.sql.twoSpaces')),
      h('option', { value: '4' }, t('t.sql.fourSpaces')),
      h('option', { value: '\t' }, 'Tab'),
    );
    const caseSel = h(
      'select',
      { class: 'field', style: 'width:auto', onChange: () => run(false) },
      h('option', { value: 'upper' }, 'UPPERCASE'),
      h('option', { value: 'lower' }, 'lowercase'),
      h('option', { value: 'preserve' }, t('t.sql.preserve')),
    );
    const status = h('div', { class: 'status', role: 'status' });

    function run(minify: boolean) {
      const unit = indentSel.value === '\t' ? '\t' : ' '.repeat(Number(indentSel.value));
      out.value = formatSql(inp.value, unit, caseSel.value as 'upper' | 'lower' | 'preserve', minify);
      status.textContent = '';
    }

    const drop = dropzone({
      accept: '.sql,.txt',
      multiple: false,
      title: t('t.sql.dropTitle'),
      onFiles: async (files) => {
        inp.value = await files[0].text();
        run(false);
      },
    });

    root.append(
      drop,
      h('div', { style: 'margin-top:.75rem' }, inp),
      h(
        'div',
        { class: 'toolbar', style: 'margin-top:.6rem' },
        indentSel,
        caseSel,
        h('button', { class: 'btn primary', type: 'button', onClick: () => run(false) }, t('t.sql.format')),
        h('button', { class: 'btn secondary', type: 'button', onClick: () => run(true) }, t('t.sql.minify')),
      ),
      out,
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', type: 'button', onClick: () => void copyText(out.value, status) }, t('c.copyResult')),
        h('button', { class: 'btn ghost', type: 'button', onClick: () => out.value && download(new Blob([out.value], { type: 'text/sql' }), 'query.sql') }, t('c.download')),
      ),
      status,
    );
    run(false);
  },
};
