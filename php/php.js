// PHP and databases practice. Questions come from questions.json, and engine.js runs the code.
//
// There are three stages: choose the code, fill in the blanks, then write it. Finishing a stage
// opens the next one. Each question must be right before the next. The first and second wrong
// answers give a hint and the third gives a worked solution, which the student then enters.
// The score for a stage is the number of questions right first time.

(async function () {
  const WORKED_AFTER = 3; // as in assets/js/bit-practice.js
  const byId = id => document.getElementById(id);
  const { run, fillBlanks, markCode, wholeCode, joined } = window.phpEngine;

  let data;
  try { data = await loadJSON('questions.json'); } catch (err) { showLoadError(byId('page'), 'php/questions.json', err); return; }
  const db = data.database;
  const { stages } = data;

  /* ── Progress, kept in this browser for each student ── */
  const user = signedInUser();
  const STORAGE_KEY = `csteach-php:${user ? user.email : ''}`;
  const isTeacher = Boolean(user) && user.email === (localStorage.getItem('csteach-admin') || '').toLowerCase();
  const fresh = () => ({ at: 0, score: 0, misses: 0, draft: '' });
  let progress = { stage: 0, done: [], places: {} };
  try { progress = Object.assign(progress, JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')); } catch (err) { /* start again */ }
  const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (err) { /* private mode */ } };

  if (!stages[progress.stage]) progress.stage = 0;
  const stage = () => stages[progress.stage];
  const isOpen = i => isTeacher || i === 0 || progress.done.includes(stages[i - 1].id);
  function place() {
    const id = stage().id;
    const saved = progress.places[id];
    if (!saved || !(saved.at < stage().questions.length)) progress.places[id] = fresh();
    return progress.places[id];
  }

  let q = null;        // the question on the page
  let answer = null;   // { get(), empty(), check(value), reset(), lock(), focus() } for this kind of question
  let lastWrong = '';  // the last wrong answer, so checking it again isn't another try
  let solved = false;
  let trace = [];
  let step = 0;

  /* ── Small helpers ── */
  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  /** Text with any code in it (tags, $variables, functions) in the monospaced font. */
  function withCode(el, text) {
    el.textContent = '';
    text.split(/(<[^>]+>|\$\w+(?:->\w+(?:\( ?\))?|\["\w+"\])?|\b\w+="\w+"|\b\w+\( \))/).forEach((piece, i) => {
      if (piece) el.append(i % 2 ? make('code', '', piece) : piece);
    });
    return el;
  }

  const WORDS = /^(echo|if|else|elseif|while|for|foreach|as|new|die|exit|print|true|false|null)$/i;
  /** One line of code in colour. gap(i) gives what to put where each ____ is. */
  function codeText(text, gap) {
    const el = make('span', 'text');
    (text.match(/\/\/.*|#.*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\$\w+|____|\w+|\s+|./g) || []).forEach(piece => {
      const kind = /^(\/\/|#)/.test(piece) ? 'comment' : /^["']./.test(piece) ? 'string' : piece[0] === '$' ? 'var' : WORDS.test(piece) ? 'word' : '';
      piece.split('____').forEach((part, i) => {
        if (i && gap) el.append(gap());
        else if (i) part = '____' + part;
        if (part) el.append(kind ? make('span', `tok-${kind}`, part) : part);
      });
    });
    return el;
  }

  function fillListing(box, code, gap, given = 0) {
    box.textContent = '';
    code.split('\n').forEach((text, i) => {
      const line = make('div', 'code-line');
      const number = make('span', 'number', i < given ? '' : i + 1 - given);
      number.setAttribute('aria-hidden', 'true');
      line.append(number, codeText(text || ' ', gap));
      box.append(line);
    });
    return box;
  }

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

  /* ── Results ── */
  /** In the last stage, line 1 is the first line of the student's own code, not the code given above it. */
  const givenLines = () => (stage().id === 'write' && q.before ? joined(q.before).split('\n').length : 0);

  function showResult(result, title) {
    byId('pagePanel').hidden = false;
    byId('pageTitle').textContent = title;
    showPage(byId('webPage'), result.output);
    byId('sentHtml').textContent = result.output || '(nothing)';
    byId('phpError').hidden = !result.error;
    if (result.error) {
      const line = result.error.line - givenLines();
      byId('phpError').textContent = `${line > 0 ? `Line ${line}: ` : ''}${result.error.message}`;
    }
    trace = result.trace;
    step = 0;
    byId('btnSteps').classList.toggle('show', trace.length > 0);
    if (!byId('stepper').hidden) drawStep();
  }

  function openStepper(open) {
    byId('stepper').hidden = !open;
    byId('btnSteps').setAttribute('aria-expanded', String(open));
    byId('btnSteps').textContent = open ? 'Hide the steps' : 'Step through the code';
    if (open) { step = 0; drawStep(); } else markRow(null);
  }

  function drawStep() {
    const now = trace[step];
    if (!now) return;
    if (byId('stepCode').dataset.code !== answer.ran) {
      fillListing(byId('stepCode'), answer.ran, null, givenLines());
      byId('stepCode').dataset.code = answer.ran;
    }
    const lines = byId('stepCode').children;
    Array.from(lines).forEach((line, i) => line.classList.toggle('now', i === now.line - 1));
    byId('stepCount').textContent = `Step ${step + 1} of ${trace.length}: ${now.line > givenLines() ? `after line ${now.line - givenLines()}` : 'after the code you were given'}`;
    byId('btnBack').disabled = step === 0;
    byId('btnStep').disabled = step === trace.length - 1;
    const box = byId('stepVars');
    box.textContent = '';
    now.vars.forEach(v => box.append(make('dt', '', v.name), make('dd', '', v.value)));
    markRow(now.row);
    showPage(byId('webPage'), now.output);
    byId('sentHtml').textContent = now.output || '(nothing)';
  }

  function feedback(text, kind) {
    byId('feedbackMsg').textContent = text;
    byId('feedbackMsg').className = `feedback-msg show ${kind}`;
  }

  function showHelp(wrongBlanks) {
    const { misses } = place();
    const box = byId('helpBox');
    box.textContent = '';
    box.hidden = misses === 0;
    if (!misses) return;
    const worked = misses >= WORKED_AFTER;
    box.classList.toggle('worked', worked);
    if (!worked) {
      const hints = q.blanks
        ? q.blanks.map((b, i) => ({ text: b.hint, label: `Blank ${i + 1}:`, i })).filter(h => !wrongBlanks || wrongBlanks.includes(h.i))
        : [{ text: q.hints[Math.min(misses, q.hints.length) - 1] }];
      box.append(make('strong', '', '💡 Hint'));
      hints.forEach(h => {
        const p = document.createElement('p');
        const words = withCode(make('span'), h.text);
        if (h.label) p.append(make('strong', '', h.label), ' ');
        p.append(words);
        box.append(p);
      });
      return;
    }
    box.append(make('strong', '', 'Worked solution'));
    const list = make('ol');
    q.steps.forEach(text => list.append(withCode(make('li'), text)));
    box.append(list, make('pre', '', answer.model));
    const p = make('p');
    p.append(make('strong', '', 'Your turn: '), answer.yourTurn);
    box.append(p);
  }

  /* ── The three kinds of question ── */

  function chooseQuestion(area) {
    const code = wholeCode(q, joined(q.code));
    const listing = fillListing(make('div', 'listing'), code, () => {
      const gap = make('span', 'gap');
      gap.setAttribute('role', 'img');
      gap.setAttribute('aria-label', 'missing code');
      return gap;
    });
    const set = make('fieldset', 'options');
    set.append(make('legend', '', q.predict ? 'What will it display?' : 'What goes in the gap?'));
    const inputs = shuffled(q.options).map(option => {
      const label = make('label', 'option');
      const input = make('input');
      input.type = 'radio';
      input.name = 'option';
      input.value = option;
      label.append(input, make('code', '', option));
      set.append(label);
      return input;
    });
    area.append(listing, set);
    const right = q.options[0];
    const test = Object.assign({ db }, (q.tests || [{}])[0]);
    const mark = (input, kind, text) => {
      const label = input.closest('.option');
      label.classList.add(kind);
      label.append(make('span', 'mark', text));
    };
    return {
      model: q.predict ? right : fillBlanks(joined(q.code), [right]),
      yourTurn: 'choose the right answer to finish this question.',
      get: () => (inputs.find(input => input.checked) || {}).value || '',
      empty: value => !value && 'Choose an answer first. This doesn\'t count as a try.',
      check(value) {
        const input = inputs.find(i => i.value === value);
        const ok = value === right;
        mark(input, ok ? 'correct' : 'incorrect', ok ? '✓ Right' : '✗ Not this one');
        if (!ok) { input.disabled = true; input.checked = false; }
        // For "what will it display?", running the code would give the answer away.
        if (q.predict && !ok) return { right: false, reason: 'That isn\'t what it displays.' };
        this.ran = q.predict ? code : fillBlanks(code, [value]);
        const result = run(this.ran, test);
        return { right: ok, result, title: ok ? 'The page it makes' : 'The page with that choice', reason: result.error ? result.error.message + '.' : 'That doesn\'t do the job.' };
      },
      reset() { },
      lock() { inputs.forEach(input => { input.disabled = true; }); },
      focus() { const open = inputs.find(input => !input.disabled); if (open) open.focus(); }
    };
  }

  function blanksQuestion(area) {
    const code = wholeCode(q, joined(q.code));
    const models = q.blanks.map(b => b.answers[0]);
    const inputs = [];
    const fit = input => { input.style.width = `${Math.max(9, input.value.length + 2)}ch`; };
    area.append(fillListing(make('div', 'listing'), code, () => {
      const input = make('input', 'blank');
      input.type = 'text';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('aria-label', `Blank ${inputs.length + 1} of ${q.blanks.length}`);
      input.addEventListener('input', () => { fit(input); input.className = 'blank'; input.removeAttribute('aria-invalid'); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.repeat && !e.isComposing) { e.preventDefault(); check(); } });
      fit(input);
      inputs.push(input);
      return input;
    }));
    // The code above the question is part of the listing, so line numbers count from its first line.
    const whole = Object.assign({}, q, { before: null, solution: fillBlanks(code, models) });
    const colour = (input, ok) => {
      input.className = `blank ${ok ? 'correct' : 'incorrect'}`;
      input.readOnly = ok;
      input.setAttribute('aria-invalid', String(!ok));
    };
    let wrong = [];
    return {
      model: fillBlanks(joined(q.code), models),
      yourTurn: 'now fill in the empty blanks yourself to finish this question.',
      goal: whole.solution,
      get: () => inputs.map(input => input.value.trim()),
      empty: values => values.includes('') && 'Fill in every blank first. This doesn\'t count as a try.',
      check(values) {
        this.ran = fillBlanks(code, values);
        const marked = markCode(whole, this.ran, db, data.otherRows);
        // Each blank is tried with the others right, so any answer that works counts, not only the listed ones.
        const ok = values.map((value, i) => marked.right || q.blanks[i].answers.includes(value) ||
          markCode(whole, fillBlanks(code, models.map((m, j) => (j === i ? value : m))), db, data.otherRows).right);
        inputs.forEach((input, i) => colour(input, ok[i]));
        wrong = ok.map((right, i) => (right ? -1 : i)).filter(i => i >= 0);
        const names = wrong.map(i => i + 1).join(' and ').replace(/ and (?=.* and )/g, ', ');
        return Object.assign(marked, { wrong, reason: wrong.length ? `Look again at blank${wrong.length > 1 ? 's' : ''} ${names}.` : marked.reason });
      },
      reset() { wrong.forEach(i => { inputs[i].value = ''; inputs[i].className = 'blank'; fit(inputs[i]); }); },
      lock() { inputs.forEach(input => { input.readOnly = true; }); },
      focus() { const open = inputs.find(input => !input.readOnly); if (open) open.focus(); }
    };
  }

  function writeQuestion(area) {
    if (q.before) {
      area.append(make('p', 'editor-tip', 'This code has already run:'), fillListing(make('div', 'listing'), joined(q.before)));
    }
    const editor = make('div', 'editor');
    const numbers = make('div', 'numbers', '1');
    numbers.setAttribute('aria-hidden', 'true');
    const box = make('textarea');
    box.spellcheck = false;
    box.setAttribute('autocapitalize', 'off');
    box.setAttribute('autocomplete', 'off');
    box.setAttribute('aria-label', 'Your PHP code');
    box.value = place().draft || '';
    const count = () => { numbers.textContent = box.value.split('\n').map((_, i) => i + 1).join('\n'); numbers.scrollTop = box.scrollTop; };
    box.addEventListener('input', () => { count(); place().draft = box.value; save(); });
    box.addEventListener('scroll', () => { numbers.scrollTop = box.scrollTop; });
    box.addEventListener('keydown', codeKeys);
    count();
    editor.append(numbers, box);
    area.append(make('div', 'php-tag', '<?php'), editor, make('div', 'php-tag', '?>'),
      make('p', 'editor-tip', 'Tab indents, and Shift+Tab leaves the box. Running the code doesn\'t use up a try.'));
    return {
      model: joined(q.solution),
      yourTurn: 'now write the code in the box yourself to finish this question.',
      goal: wholeCode(q, joined(q.solution)),
      get: () => box.value.replace(/\s+$/, ''),
      empty: value => !value.trim() && 'Write some code first. This doesn\'t count as a try.',
      check(value) { this.ran = wholeCode(q, value); return markCode(q, value, db, data.otherRows); },
      run(value) { this.ran = wholeCode(q, value); return run(this.ran, Object.assign({ db }, (q.tests || [{}])[0])); },
      reset() { },
      lock() { box.readOnly = true; },
      focus() { box.focus(); }
    };
  }

  /** Tab, Enter and } in the code box, keeping Ctrl+Z working. */
  function codeKeys(e) {
    if (e.isComposing || e.altKey) return;
    const box = e.target;
    const { selectionStart: start, selectionEnd: end, value } = box;
    if (box.readOnly) return;
    const before = value.slice(value.lastIndexOf('\n', start - 1) + 1, start);
    const type = (from, text) => {
      e.preventDefault();
      box.setSelectionRange(from, end);
      if (!document.execCommand('insertText', false, text)) {
        box.setRangeText(text, from, end, 'end');
        box.dispatchEvent(new Event('input'));
      }
    };
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runOnly(); return; }
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'Tab' && !e.shiftKey) type(start, '  ');
    else if (e.key === 'Enter') type(start, `\n${before.match(/^\s*/)[0]}${/[{:]\s*$/.test(before) ? '  ' : ''}`);
    else if (e.key === '}' && /^ {2,}$/.test(before)) type(start - 2, '}');
  }

  /* ── Moving through the questions ── */

  function describeTest(test) {
    if (!test) return '';
    if (test.connectionFails && !test.when) return 'For this question, the database server is switched off.';
    const form = test.get || test.post;
    if (!form) return '';
    return `The form sent ${Object.entries(form).map(([k, v]) => `${k} = ${v}`).join(', ')}, using ${test.get ? 'get' : 'post'}.`;
  }

  function drawStages() {
    const box = byId('stages');
    box.textContent = '';
    stages.forEach((s, i) => {
      const button = make('button', 'stage');
      button.type = 'button';
      button.disabled = !isOpen(i);
      const done = progress.done.includes(s.id);
      button.append(make('strong', '', `${i + 1}. ${s.title}${done ? ' ✓' : ''}`),
        make('span', '', button.disabled ? `🔒 Finish stage ${i} to open this` : s.about));
      if (i === progress.stage) button.setAttribute('aria-current', 'step');
      button.addEventListener('click', () => { if (i !== progress.stage || byId('questionCard').hidden) openStage(i); });
      box.append(button);
    });
  }

  function openStage(i, focus = true) {
    progress.stage = i;
    save();
    drawStages();
    showQuestion(focus);
  }

  function showQuestion(focus) {
    const { at, score, misses } = place();
    q = stage().questions[at];
    solved = false;
    lastWrong = '';
    trace = [];
    openStepper(false);
    byId('questionCard').hidden = false;
    byId('finalScreen').className = 'final';
    byId('scoreDisplay').textContent = score;
    byId('qCounter').textContent = `${at + 1} / ${stage().questions.length}`;
    byId('skill').textContent = q.skill;
    withCode(byId('task'), q.task);
    const given = describeTest((q.tests || [])[0]);
    byId('given').hidden = !given;
    byId('given').textContent = given;

    const area = byId('answerArea');
    area.textContent = '';
    answer = { choose: chooseQuestion, blanks: blanksQuestion, write: writeQuestion }[stage().id](area);

    byId('feedbackMsg').className = 'feedback-msg';
    showHelp();
    byId('btnCheck').style.display = 'block';
    byId('btnNext').style.display = 'none';
    byId('btnRun').classList.toggle('show', Boolean(answer.run));
    byId('btnSteps').classList.remove('show');
    byId('pagePanel').hidden = true;
    byId('goalPanel').hidden = !answer.goal;
    if (answer.goal) showPage(byId('goalPage'), run(answer.goal, Object.assign({ db }, (q.tests || [{}])[0])).output);
    if (focus) byId('skill').focus();
  }

  function check() {
    if (solved) return;
    const value = answer.get();
    const empty = answer.empty(value);
    if (empty) { feedback(empty, 'bad'); answer.focus(); return; }
    if (JSON.stringify(value) === lastWrong) { feedback('That is the same answer as last time. Change it, then check again.', 'bad'); return; }

    const marked = answer.check(value);
    if (marked.result) {
      const when = marked.test && marked.test.when;
      showResult(marked.result, marked.title || (when ? `Your page when ${when}` : 'Your page'));
    }
    const now = place();
    if (marked.right) {
      solved = true;
      if (now.misses === 0) now.score++;
      // Move on now, so closing the page here doesn't lose the question.
      const firstTime = now.misses === 0;
      const last = now.at === stage().questions.length - 1;
      if (now.misses < WORKED_AFTER) byId('helpBox').hidden = true;
      byId('scoreDisplay').textContent = now.score;
      feedback(firstTime ? '✓ Right first time!' : '✓ That\'s it, it works now!', 'ok');
      answer.lock();
      byId('btnCheck').style.display = 'none';
      byId('btnRun').classList.remove('show');
      byId('btnNext').style.display = 'block';
      byId('btnNext').textContent = last ? 'Finish this stage →' : 'Next question →';
      byId('btnNext').focus();
      if (last) finishStage(now);
      else Object.assign(now, { at: now.at + 1, misses: 0, draft: '' });
      save();
      return;
    }
    now.misses++;
    save();
    lastWrong = JSON.stringify(value);
    const next = now.misses >= WORKED_AFTER ? 'Read the worked solution below.' : 'Read the hint below and try again.';
    feedback(`✗ Not quite. ${marked.reason} ${next}`, 'bad');
    showHelp(marked.wrong);
    if (now.misses >= WORKED_AFTER) { answer.reset(); lastWrong = ''; }
  }

  function runOnly() {
    if (solved || !answer.run) return;
    const value = answer.get();
    if (!value.trim()) { feedback('Write some code first.', 'bad'); answer.focus(); return; }
    const result = answer.run(value);
    showResult(result, 'Your page');
    byId('feedbackMsg').className = 'feedback-msg';
    if (result.error) feedback(`${byId('phpError').textContent}. ${result.error.tip}`.trim(), 'bad');
    else feedback('Your code ran. Look at your page, then check your answer when you are ready.', 'ok');
  }

  let finished = null; // the result of the stage just finished, for the final screen

  function finishStage(now) {
    const max = stage().questions.length;
    finished = { score: now.score, max };
    if (!progress.done.includes(stage().id)) progress.done.push(stage().id);
    progress.places[stage().id] = fresh();
    drawStages();
    reportScore({
      resource: 'php',
      score: finished.score,
      max,
      detail: `Stage ${progress.stage + 1}: ${stage().title} · ${finished.score} of ${max} questions right first time`
    });
  }

  function showFinal() {
    const { score, max } = finished;
    finished = null;
    openStepper(false);
    byId('questionCard').hidden = true;
    byId('pagePanel').hidden = true;
    byId('goalPanel').hidden = true;
    byId('finalScore').textContent = `${score} / ${max}`;
    byId('finalLabel').textContent = `Stage ${progress.stage + 1} complete: questions right first time`;
    byId('finalCongrats').textContent = congratsFor(score, max);
    const next = stages[progress.stage + 1];
    byId('btnNextStage').hidden = !next;
    if (next) byId('btnNextStage').textContent = `Go to stage ${progress.stage + 2}: ${next.title}`;
    byId('finalScreen').className = 'final show';
    byId('finalScreen').focus();
  }

  byId('btnCheck').addEventListener('click', check);
  byId('btnRun').addEventListener('click', runOnly);
  byId('btnNext').addEventListener('click', () => (finished ? showFinal() : showQuestion(true)));
  byId('btnRestart').addEventListener('click', () => showQuestion(true));
  byId('btnNextStage').addEventListener('click', () => openStage(progress.stage + 1));
  byId('btnSteps').addEventListener('click', () => openStepper(byId('stepper').hidden));
  byId('btnBack').addEventListener('click', () => { step--; drawStep(); });
  byId('btnStep').addEventListener('click', () => { step++; drawStep(); });

  buildTable();
  byId('dbNote').textContent = 'This table never changes. When you step through some code, the current row is marked here.';
  byId('work').hidden = false;
  if (!isOpen(progress.stage)) progress.stage = 0;
  openStage(progress.stage, false);
})();
