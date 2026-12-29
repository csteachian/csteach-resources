// PHP and databases practice. Questions come from questions.json, and engine.js runs the code.
// The stages, hints and worked solutions are in ../assets/js/code-practice.js.

(async function () {
  const byId = id => document.getElementById(id);
  const { run, markCode, fillBlanks, wholeCode, joined } = window.phpEngine;

  let data;
  try { data = await loadJSON('questions.json'); } catch (err) { showLoadError(byId('page'), 'php/questions.json', err); return; }
  const db = data.database;

  // The page the PHP makes is built again from these tags only, with no attributes, so nothing in it can run.
  const TAGS = ['TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'CAPTION', 'BR', 'P', 'DIV', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'B', 'STRONG', 'I', 'EM', 'HR'];
  function showPage(box, html) {
    const copy = (from, to) => from.childNodes.forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) to.append(node.textContent);
      else if (node.nodeType === Node.ELEMENT_NODE && !/^(SCRIPT|STYLE)$/i.test(node.tagName)) {
        const el = TAGS.includes(node.tagName) ? document.createElement(node.tagName) : document.createElement('span');
        copy(node, el);
        to.append(el);
      }
    });
    box.textContent = '';
    copy(new DOMParser().parseFromString(html, 'text/html').body, box);
    if (!box.textContent.trim()) { box.textContent = ''; box.append(make('span', 'nothing', '(nothing is displayed)')); }
  }

  /* ── The table ── */
  function buildTable() {
    byId('tableName').textContent = db.table;
    const table = byId('dbTable');
    const head = table.createTHead().insertRow();
    db.columns.forEach(name => { const th = make('th', '', name); th.scope = 'col'; head.append(th); });
    const body = table.createTBody();
    db.rows.forEach(row => {
      const tr = body.insertRow();
      tr.dataset.id = row[db.columns.indexOf(db.key)];
      row.forEach(value => { tr.insertCell().textContent = value === null ? 'NULL' : value; });
    });
  }
  function markRow(id) {
    byId('dbTable').querySelectorAll('tbody tr').forEach(tr => tr.classList.toggle('now', id !== null && tr.dataset.id === String(id)));
  }

  function describeTest(test) {
    if (!test) return '';
    if (test.connectionFails && !test.when) return 'For this question, the database server is switched off.';
    const form = test.get || test.post;
    if (!form) return '';
    return `The form sent ${Object.entries(form).map(([k, v]) => `${k} = ${v}`).join(', ')}, using ${test.get ? 'get' : 'post'}.`;
  }

  const WORDS = /^(echo|if|else|elseif|while|for|foreach|as|new|die|exit|print|true|false|null)$/i;

  function drawPage(output) {
    showPage(byId('webPage'), output);
    byId('sentHtml').textContent = output || '(nothing)';
  }

  const page = {
    resource: 'php',
    inline: /(<[^>]+>|\$\w+(?:->\w+(?:\( ?\))?|\["\w+"\])?|\b\w+="\w+"|\b\w+\( \))/,
    tokens: /\/\/.*|#.*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\$\w+|____|\w+|\s+|./g,
    kindOf: piece => (/^(\/\/|#)/.test(piece) ? 'comment' : /^["']./.test(piece) ? 'string' : piece[0] === '$' ? 'var' : WORDS.test(piece) ? 'word' : ''),
    indentAfter: /[{:]\s*$/,
    wording: {
      label: 'Your PHP code',
      around: ['<?php', '?>'],
      gap: 'What goes in the gap?',
      predict: 'What will it display?',
      notThat: 'That isn\'t what it displays.',
      right: 'The page it makes',
      wrong: 'The page with that choice',
      yours: 'Your page',
      ran: 'Your code ran. Look at your page, then check your answer when you are ready.'
    },
    fillBlanks, wholeCode, joined,
    run: (code, q) => run(code, Object.assign({ db }, (q.tests || [{}])[0])),
    mark: (q, answer) => markCode(q, answer, db, data.otherRows),
    given: q => describeTest((q.tests || [])[0]),

    showResult(result, title, given) {
      byId('pagePanel').hidden = false;
      byId('pageTitle').textContent = title;
      drawPage(result.output);
      byId('codeError').hidden = !result.error;
      if (result.error) {
        const line = result.error.line - given;
        byId('codeError').textContent = `${line > 0 ? `Line ${line}: ` : ''}${result.error.message}`;
      }
    },
    showGoal(result) {
      byId('goalPanel').hidden = !result;
      if (result) showPage(byId('goalPage'), result.output);
    },

    stepsIn: result => result.trace.length,
    drawStep(result, n, ran, given) {
      const now = result.trace[n];
      if (byId('stepCode').dataset.code !== ran) {
        fillListing(byId('stepCode'), ran, page, null, given);
        byId('stepCode').dataset.code = ran;
      }
      Array.from(byId('stepCode').children).forEach((line, i) => line.classList.toggle('now', i === now.line - 1));
      const box = byId('stepVars');
      box.textContent = '';
      now.vars.forEach(v => box.append(make('dt', '', v.name), make('dd', '', v.value)));
      markRow(now.row);
      drawPage(now.output);
      return now.line > given ? `after line ${now.line - given}` : 'after the code you were given';
    },
    hideSteps: () => markRow(null)
  };

  buildTable();
  byId('dbNote').textContent = 'This table never changes. When you step through some code, the current row is marked here.';
  codePractice(data, page);
})();
