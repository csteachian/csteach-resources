// SQL and databases practice. Questions come from questions.json, and engine.js runs the SQL.
// The levels, stages, hints and worked solutions are in ../assets/js/code-practice.js.

(async function () {
  const byId = id => document.getElementById(id);
  const engine = window.sqlEngine;
  const { fillBlanks, wholeCode, joined } = engine;

  let data;
  try { data = await loadJSON('questions.json'); } catch (err) { showLoadError(byId('page'), 'sql/questions.json', err); return; }
  // A level can use only some of the tables. Each question keeps their names, for running and marking its SQL.
  data.levels.forEach(level => data.stages.forEach(stage => level[stage.id].forEach(q => { q.tables = level.tables; })));
  const run = (sql, q) => engine.run(sql, { setup: joined(data.setup), rows: data.rows, tables: q.tables });
  const tablesOf = result => (result.server.current ? result.server.databases[result.server.current] : {});
  let tables = {}; // the ones this question starts with

  /* ── Drawing tables ── */

  /** A table of values. kept, if given, says which rows passed a condition, and marked says which are new or changed. */
  function drawTable(name, columns, rows, { kept, verdict = 'Kept?', marked } = {}) {
    const scroll = make('div', 'table-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', name);
    const table = make('table', 'db-table');
    const head = table.createTHead().insertRow();
    [...(kept ? [verdict] : marked ? ['✓'] : []), ...columns].forEach(text => {
      const th = make('th');
      th.scope = 'col';
      text.replace(/([a-z])([A-Z])/g, '$1\n$2').split('\n').forEach((part, i) => th.append(...(i ? [make('wbr'), part] : [part]))); // long names can wrap
      head.append(th);
    });
    if (marked) head.cells[0].setAttribute('aria-label', 'New or changed');
    const body = table.createTBody();
    rows.forEach((row, i) => {
      const tr = body.insertRow();
      if (kept) { tr.className = kept[i] ? 'kept' : ''; tr.append(make('td', 'verdict', kept[i] ? '✓ Yes' : '✗ No')); }
      if (marked) { tr.className = marked[i] ? 'kept' : ''; tr.append(make('td', 'verdict', marked[i] ? '✓' : '')); }
      row.forEach(value => tr.append(make('td', value === null ? 'null' : /^\d{4}-/.test(value) ? 'date' : '', engine.show(value))));
    });
    scroll.append(table);
    return scroll;
  }

  const MOST_ROWS = 50; // in a step: joining four tables starts with thousands
  /** A step's table. A long one is cut short, with the rows that were kept first. */
  function drawStepRows(now) {
    if (now.rows.length <= MOST_ROWS) return [drawTable(now.title, now.columns, now.rows, now)];
    const order = now.rows.map((row, i) => i);
    if (now.kept) order.sort((a, b) => now.kept[b] - now.kept[a]);
    const some = order.slice(0, MOST_ROWS);
    return [
      drawTable(now.title, now.columns, some.map(i => now.rows[i]), { kept: now.kept && some.map(i => now.kept[i]), verdict: now.verdict }),
      make('p', 'panel-note', `Only ${MOST_ROWS} of the ${now.rows.length} rows are listed here${now.kept ? ', with the ones that were kept first' : ''}.`)
    ];
  }

  const and = list => list.join(', ').replace(/, ([^,]*)$/, ' and $1');

  function openTable(name) {
    const table = tables[name];
    Array.from(byId('tableTabs').children).forEach(b => b.setAttribute('aria-pressed', String(b.textContent === name)));
    byId('dbTable').replaceChildren(drawTable(`${name} table`, table.columns.map(c => c.name), table.rows));
    byId('dbKeys').textContent = `Primary key: ${and(table.primary)}.` + (table.foreign.length ? ` Foreign key${table.foreign.length > 1 ? 's' : ''}: ${and(table.foreign.map(f => `${f.columns.join(', ')} looks up ${f.table}`))}.` : '');
  }

  /** What a run gave: the rows from each SELECT, and any change to the tables. */
  function drawResult(box, result) {
    box.textContent = '';
    result.outputs.forEach(output => {
      if (output.message) box.append(make('p', 'result-note', output.message));
      else if (output.rows.length) box.append(drawTable('Answer table', output.columns, output.rows), make('p', 'panel-note', `${output.rows.length} row${output.rows.length === 1 ? '' : 's'}`));
      else box.append(make('p', 'result-note', 'The query worked, but no rows matched.'));
    });
    if (result.outputs.some(o => o.message)) drawTables(box, result);
  }
  function drawTables(box, result) {
    if (!result.server.current) { box.append(make('p', 'result-note', 'There are no tables left.')); return; }
    const now = tablesOf(result);
    // Rows that are added or changed are new arrays, so any that weren't there before are marked.
    const changed = Object.values(now).filter(t => result.before[t.name] && (t.rows.length !== result.before[t.name].length || t.rows.some((row, i) => row !== result.before[t.name][i])));
    changed.forEach(t => {
      const marked = t.rows.map(row => !result.before[t.name].includes(row));
      const table = drawTable(`${t.name} table afterwards`, t.columns.map(c => c.name), t.rows, marked.includes(true) ? { marked } : {});
      table.classList.add('afterwards');
      box.append(make('h3', 'table-name', `${t.name} afterwards`), table,
        make('p', 'panel-note', `${t.rows.length} row${t.rows.length === 1 ? '' : 's'}. There ${result.before[t.name].length === 1 ? 'was 1' : `were ${result.before[t.name].length}`} before.`));
    });
    if (changed.length) return;
    box.append(make('p', 'result-note', `Tables in the database now: ${and(Object.keys(now)) || 'none'}.`));
    Object.values(now).filter(t => !tables[t.name]).forEach(t => {
      const { columns, rows } = engine.dictionary(t);
      box.append(make('h3', 'table-name', t.name), drawTable(`${t.name} table design`, columns, rows));
    });
  }

  const KEYWORDS = new RegExp('^(select|distinct|from|where|group|by|having|order|asc|desc|limit|as|and|or|not|in|between|like|is|null|any|some|all|exists|' +
    'inner|left|join|on|using|create|drop|delete|insert|into|values|update|set|table|database|primary|foreign|key|references|check|constraint|unique|auto_increment|' +
    'int|integer|varchar|float|date|time|count|sum|avg|min|max)$', 'i');

  const page = {
    resource: 'sql',
    firstLevel: 'ah', // the page only had Advanced Higher at first
    // Words in capitals (not SQL or ID), camelCase names, and a table and column joined by a dot.
    inline: /(YYYY-MM-DD|hh:mm:ss|(?:[=<>]+ )?\b(?!SQL\b|ID\b|PK\b|FK\b)[A-Z][A-Z_]+\b(?: ?\([^()]*\))?(?: (?!SQL\b|ID\b)[A-Z][A-Z_]+\b(?: ?\([^()]*\))?)*|\b[A-Z][a-z]+\.\w+|\b[a-z]+[A-Z]\w*)/,
    tokens: /--\s.*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|____|\w+|\s+|./g,
    kindOf: piece => (/^--/.test(piece) ? 'comment' : /^["']./.test(piece) ? 'string' : KEYWORDS.test(piece) ? 'word' : ''),
    indentAfter: /\(\s*$/,
    wording: {
      label: 'Your SQL',
      gap: 'What goes in the gap?',
      predict: 'What will it show?',
      notThat: 'That isn\'t what it shows.',
      right: 'What it does',
      wrong: 'What that choice does',
      yours: 'Your result',
      ran: 'Your SQL ran. Look at your result, then check your answer when you are ready.'
    },
    fillBlanks, wholeCode, joined, run,
    mark: (q, answer) => engine.markCode(q, answer, data),

    showResult(result, title, given) {
      byId('pagePanel').hidden = false;
      byId('pageTitle').textContent = title;
      drawResult(byId('resultBox'), result);
      byId('codeError').hidden = !result.error;
      if (result.error) {
        const line = result.error.line - given;
        byId('codeError').textContent = `${line > 0 ? `Line ${line}: ` : ''}${result.error.message}`;
      }
    },
    showGoal(result, q) {
      // A new table's data dictionary is part of the question, so it goes with the task.
      const spec = Boolean(result && q.dictionary);
      if (q) drawTabs(q);
      byId('dictionary').hidden = !spec;
      byId('goalPanel').hidden = !result || spec;
      if (spec) {
        byId('dictionary').replaceChildren(...Object.entries(q.dictionary).flatMap(([name, notes]) => {
          const { columns, rows } = engine.dictionary(tablesOf(result)[name], notes);
          return [make('h3', 'table-name', `Entity: ${name}`), drawTable(`Data dictionary for ${name}`, columns, rows)];
        }));
      } else if (result) {
        const changes = result.outputs.every(o => o.message);
        byId('goalTitle').textContent = changes ? (/\bDROP\b/.test(joined(q.solution)) ? 'What should be left' : 'What it should do') : 'What it should show';
        byId('goalBox').textContent = '';
        if (changes) drawTables(byId('goalBox'), result);
        else drawResult(byId('goalBox'), result);
      }
    },
    showQuestion(q) { openTable(q.table || (tables.Hotel ? 'Hotel' : Object.keys(tables)[0])); },

    stepsIn: result => result.steps.length,
    drawStep(result, n) {
      const now = result.steps[n];
      byId('stepSql').textContent = now.sql;
      byId('stepNote').textContent = now.note;
      byId('stepNote').hidden = !now.note;
      byId('stepRows').replaceChildren(...(now.rows.length ? drawStepRows(now) : [make('p', 'result-note', 'No rows.')]));
      return now.title;
    }
  };

  function drawTabs(q) {
    tables = tablesOf(run('', q));
    byId('tableTabs').replaceChildren(...Object.keys(tables).map(name => {
      const button = make('button', '', name);
      button.type = 'button';
      button.addEventListener('click', () => openTable(name));
      return button;
    }));
  }
  codePractice(data, page);
})();
