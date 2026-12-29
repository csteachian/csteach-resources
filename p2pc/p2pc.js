// Pseudocode to Python practice. Questions come from questions.json, and engine.js runs the code.
//
// Each level has three stages, as on the PHP page: choose the code, fill in the blanks, then write it.
// Finishing a stage opens the next one. Each question must be right before the next. The first and second
// wrong answers give a hint and the third gives a worked solution, which the student then enters.
// The score for a stage is the number of questions right first time.

(async function () {
  const WORKED_AFTER = 3; // as in assets/js/bit-practice.js
  const INDENT = '    ';
  const byId = id => document.getElementById(id);
  const { run, fillBlanks, markCode, joined, alignLines } = window.pythonEngine;

  let data;
  try { data = await loadJSON('questions.json'); } catch (err) { showLoadError(byId('page'), 'p2pc/questions.json', err); return; }
  const { stages, levels } = data;

  /* ── Progress, kept in this browser for each student ── */
  const user = signedInUser();
  const STORAGE_KEY = `csteach-p2pc:${user ? user.email : ''}`;
  const isTeacher = Boolean(user) && user.email === (localStorage.getItem('csteach-admin') || '').toLowerCase();
  const fresh = () => ({ at: 0, score: 0, misses: 0, draft: '' });
  let progress = { level: levels[0].id, levels: {} };
  try { progress = Object.assign(progress, JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')); } catch (err) { /* start again */ }
  const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (err) { /* private mode */ } };

  // A link can open the page at a level: p2pc/?level=higher
  const asked = new URLSearchParams(location.search).get('level');
  if (levels.some(l => l.id === asked)) progress.level = asked;
  if (!levels.some(l => l.id === progress.level)) progress.level = levels[0].id;

  const level = () => levels.find(l => l.id === progress.level);
  /** Progress in this level: { stage, done, places }. */
  function mine() {
    if (!progress.levels[progress.level]) progress.levels[progress.level] = { stage: 0, done: [], places: {} };
    return progress.levels[progress.level];
  }
  const stage = () => stages[mine().stage];
  const questions = () => level()[stage().id];
  const isOpen = i => isTeacher || i === 0 || mine().done.includes(stages[i - 1].id);
  function place() {
    const { places } = mine();
    const saved = places[stage().id];
    if (!saved || !(saved.at < questions().length)) places[stage().id] = fresh();
    return places[stage().id];
  }

  let q = null;        // the question on the page
  let answer = null;   // { get(), empty(), check(value), reset(), lock(), focus() } for this kind of question
  let lastWrong = '';  // the last wrong answer, so checking it again isn't another try
  let solved = false;
  let result = null;   // the last run, for "step through"
  let stepLines = null; // which pseudocode line goes with each line of the code that ran
  let step = 0;

  /* ── Small helpers ── */
  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  /** Text with `code` in the monospaced font. */
  function withCode(el, text) {
    el.textContent = '';
    text.split('`').forEach((piece, i) => { if (piece) el.append(i % 2 ? make('code', '', piece) : piece); });
    return el;
  }

  const PYTHON = /^(and|as|break|class|continue|def|elif|else|except|for|from|global|if|import|in|is|lambda|not|or|pass|raise|return|try|while|True|False|None)$/;
  const PSEUDOCODE = /^(?:[A-Z]{2,}|TO|IF|OR)$/;
  /** One line of code in colour. gap(i) gives what to put where each ____ is. */
  function codeText(text, words, gap) {
    const el = make('span', 'text');
    (text.match(/#.*|f?"(?:[^"\\]|\\.)*"|f?'(?:[^'\\]|\\.)*'|____|\w+|\s+|./g) || []).forEach(piece => {
      if (piece === '____' && gap) { el.append(gap()); return; }
      const kind = piece[0] === '#' ? 'comment' : /["']$/.test(piece) && piece.length > 1 ? 'string' : words.test(piece) ? 'word' : '';
      el.append(kind ? make('span', `tok-${kind}`, piece) : piece);
    });
    return el;
  }

  function fillListing(box, code, gap, words = PYTHON) {
    box.textContent = '';
    code.split('\n').forEach((text, i) => {
      const line = make('div', 'code-line');
      const number = make('span', 'number', i + 1);
      number.setAttribute('aria-hidden', 'true');
      line.append(number, codeText(text || ' ', words, gap));
      box.append(line);
    });
    return box;
  }

  /** Marks one line of the pseudocode, or none for -1. */
  function markPseudocode(at) {
    const box = byId('pseudocode');
    Array.from(box.children).forEach((line, i) => {
      line.classList.toggle('now', i === at);
      if (i === at) line.setAttribute('aria-current', 'true'); else line.removeAttribute('aria-current');
    });
    // Keep it in view in a long listing, without moving the page.
    const line = box.children[at];
    const aside = box.closest('aside');
    if (line && aside.scrollHeight > aside.clientHeight) {
      const [a, b] = [line.getBoundingClientRect(), aside.getBoundingClientRect()];
      if (a.top < b.top || a.bottom > b.bottom) aside.scrollTop += a.top - b.top - b.height / 2;
    }
  }
  /** The pseudocode line for the nth ____ in this question's code, or -1. */
  function lineOfBlank(n) {
    const code = joined(q.code);
    const map = alignLines(q.pseudocode, code);
    let at = -1;
    for (let i = 0; i <= n; i++) at = code.indexOf('____', at + 1);
    return map ? map[code.slice(0, at).split('\n').length - 1] : -1;
  }

  /** Shows what a program displayed, with what the user typed in another colour. */
  function showScreen(box, pieces) {
    box.textContent = '';
    pieces.forEach(piece => box.append(piece.kind === 'typed' ? make('span', 'typed', piece.text) : piece.text));
    if (!box.textContent.trim()) { box.textContent = ''; box.append(make('span', 'nothing', '(nothing is displayed)')); }
  }

  /* ── Results ── */
  const firstTest = () => (q.tests || [{}])[0];
  const typing = test => (test && test.inputs && test.inputs.length ? test.inputs.join(', then ') : '');

  function showGoal(test) {
    byId('goalPanel').hidden = !answer.goal;
    if (!answer.goal) return;
    const other = test && test !== firstTest();
    byId('goalTitle').textContent = other ? `What it should show when the user types ${typing(test)}` : 'What it should show';
    showScreen(byId('goalScreen'), run(answer.goal, test || firstTest()).screen);
  }

  function showResult(newResult, title) {
    result = newResult;
    byId('screenPanel').hidden = false;
    byId('screenTitle').textContent = title;
    showScreen(byId('screen'), result.screen);
    byId('codeError').hidden = !result.error;
    if (result.error) byId('codeError').textContent = `${result.error.line ? `Line ${result.error.line}: ` : ''}${result.error.message}`;
    step = 0;
    stepLines = alignLines(q.pseudocode, answer.ran);
    byId('btnSteps').classList.toggle('show', result.trace.length > 0);
    if (!result.trace.length) openStepper(false);
    else if (!byId('stepper').hidden) drawStep();
  }

  function openStepper(open) {
    const wasOpen = !byId('stepper').hidden;
    byId('stepper').hidden = !open;
    byId('btnSteps').setAttribute('aria-expanded', String(open));
    byId('btnSteps').textContent = open ? 'Hide the steps' : 'Step through the code';
    if (open) { step = 0; drawStep(); }
    else if (wasOpen) { markPseudocode(-1); if (result) showScreen(byId('screen'), result.screen); }
  }

  function drawStep() {
    const { trace } = result;
    const now = trace[step];
    if (!now) return;
    if (byId('stepCode').dataset.code !== answer.ran) {
      fillListing(byId('stepCode'), answer.ran);
      byId('stepCode').dataset.code = answer.ran;
    }
    Array.from(byId('stepCode').children).forEach((line, i) => line.classList.toggle('now', i === now.line - 1));
    markPseudocode(stepLines ? stepLines[now.line - 1] : -1);
    const last = step === trace.length - 1;
    byId('stepCount').textContent = `Step ${step + 1} of ${trace.length}: after line ${now.line}${last && result.cut ? ' (the program goes on, but the steps stop here)' : ''}`;
    byId('btnBack').disabled = step === 0;
    byId('btnStep').disabled = last;
    byId('varsTitle').textContent = now.where ? `Variables in ${now.where}( )` : 'Variables';
    const box = byId('stepVars');
    box.textContent = '';
    now.vars.forEach(v => box.append(make('dt', '', v.name), make('dd', '', v.value)));
    if (!now.vars.length) box.append(make('dd', '', 'None yet'));
    showScreen(byId('screen'), result.screen.slice(0, now.screen));
  }

  function feedback(text, kind) {
    withCode(byId('feedbackMsg'), text);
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
        if (h.label) p.append(make('strong', '', h.label), ' ');
        p.append(withCode(make('span'), h.text));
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
    const code = joined(q.code);
    const listing = fillListing(make('div', 'listing'), code, () => {
      const gap = make('span', 'gap');
      gap.setAttribute('role', 'img');
      gap.setAttribute('aria-label', 'missing code');
      return gap;
    });
    const set = make('fieldset', 'options');
    set.append(make('legend', '', 'What goes in the gap?'));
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
    markPseudocode(lineOfBlank(0));
    const right = q.options[0];
    const mark = (input, kind, text) => {
      const label = input.closest('.option');
      label.classList.add(kind);
      label.append(make('span', 'mark', text));
    };
    return {
      model: fillBlanks(code, [right]),
      yourTurn: 'choose the right answer to finish this question.',
      get: () => (inputs.find(input => input.checked) || {}).value || '',
      empty: value => !value && 'Choose an answer first. This doesn\'t count as a try.',
      check(value) {
        const input = inputs.find(i => i.value === value);
        const ok = value === right;
        mark(input, ok ? 'correct' : 'incorrect', ok ? '✓ Right' : '✗ Not this one');
        if (!ok) { input.disabled = true; input.checked = false; }
        this.ran = fillBlanks(code, [value]);
        const marked = markCode(Object.assign({}, q, { solution: this.model }), this.ran);
        // A choice is marked by which one it is. Running it shows the student what it does.
        return Object.assign(marked, { right: ok, title: ok ? 'What it displays' : `The screen with that choice${marked.test !== firstTest() && typing(marked.test) ? `, when the user types ${typing(marked.test)}` : ''}`,
          reason: marked.result.error ? marked.reason : 'The program runs, but it doesn\'t do what the pseudocode says.' });
      },
      reset() { },
      lock() { inputs.forEach(input => { input.disabled = true; }); },
      focus() { const open = inputs.find(input => !input.disabled); if (open) open.focus(); }
    };
  }

  function blanksQuestion(area) {
    const code = joined(q.code);
    const models = q.blanks.map(b => b.answers[0]);
    const inputs = [];
    const fit = input => { input.style.width = `${Math.max(9, input.value.length + 2)}ch`; };
    const { blanks } = q;
    area.append(fillListing(make('div', 'listing'), code, () => {
      const i = inputs.length;
      const input = make('input', 'blank');
      input.type = 'text';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('aria-label', `Blank ${i + 1} of ${blanks.length}`);
      input.addEventListener('focus', () => { if (byId('stepper').hidden) markPseudocode(lineOfBlank(i)); });
      input.addEventListener('input', () => { fit(input); input.className = 'blank'; input.removeAttribute('aria-invalid'); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.repeat && !e.isComposing) { e.preventDefault(); check(); } });
      fit(input);
      inputs.push(input);
      return input;
    }));
    const whole = Object.assign({}, q, { solution: fillBlanks(code, models) });
    const colour = (input, ok) => {
      input.className = `blank ${ok ? 'correct' : 'incorrect'}`;
      input.readOnly = ok;
      input.setAttribute('aria-invalid', String(!ok));
    };
    let wrong = [];
    return {
      model: whole.solution,
      yourTurn: 'now fill in the empty blanks yourself to finish this question.',
      goal: whole.solution,
      get: () => inputs.map(input => input.value.trim()),
      empty: values => values.includes('') && 'Fill in every blank first. This doesn\'t count as a try.',
      check(values) {
        this.ran = fillBlanks(code, values);
        const marked = markCode(whole, this.ran);
        // Each blank is tried with the others right, so any answer that works counts, not only the listed ones.
        const ok = values.map((value, i) => marked.right || q.blanks[i].answers.includes(value) ||
          markCode(whole, fillBlanks(code, models.map((m, j) => (j === i ? value : m)))).right);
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
    const editor = make('div', `editor${q.solution.length < 11 ? ' short' : ''}`);
    const numbers = make('div', 'numbers', '1');
    numbers.setAttribute('aria-hidden', 'true');
    const box = make('textarea');
    box.spellcheck = false;
    box.setAttribute('autocapitalize', 'off');
    box.setAttribute('autocomplete', 'off');
    box.setAttribute('aria-label', 'Your Python code');
    box.value = place().draft || '';
    const count = () => { numbers.textContent = box.value.split('\n').map((_, i) => i + 1).join('\n'); numbers.scrollTop = box.scrollTop; };
    box.addEventListener('input', () => { count(); place().draft = box.value; save(); });
    box.addEventListener('scroll', () => { numbers.scrollTop = box.scrollTop; });
    box.addEventListener('keydown', codeKeys);
    count();
    editor.append(numbers, box);
    area.append(editor, make('p', 'editor-tip', 'You can use your own variable names and messages in input( ). Tab indents, and Shift+Tab leaves the box. Running the code doesn\'t use up a try.'));
    return {
      model: joined(q.solution),
      yourTurn: 'now write the code in the box yourself to finish this question.',
      goal: joined(q.solution),
      get: () => box.value.replace(/\s+$/, ''),
      empty: value => !value.trim() && 'Write some code first. This doesn\'t count as a try.',
      check(value) { this.ran = value; return markCode(q, value); },
      run(value) { this.ran = value; return run(value, firstTest()); },
      reset() { },
      lock() { box.readOnly = true; },
      focus() { box.focus(); }
    };
  }

  /** The indentation for a new line that follows `line`. */
  function nextIndent(line) {
    const indent = line.match(/^\s*/)[0];
    // Blank out strings and drop comments, so a ':' or '#' inside them doesn't count.
    const code = line.replace(/"[^"]*"|'[^']*'/g, '""').replace(/#.*/, '').trim();
    if (code.endsWith(':')) return indent + INDENT;
    const bracketsClosed = code.split(/[([{]/).length <= code.split(/[)\]}]/).length;
    // Nothing can follow these in the same block, so step back out of it.
    if (bracketsClosed && /^(return|break|continue|pass)\b/.test(code)) return indent.slice(0, -INDENT.length);
    return indent;
  }

  /** Tab, Enter and Backspace in the code box, keeping Ctrl+Z working. */
  function codeKeys(e) {
    if (e.isComposing || e.altKey) return;
    const box = e.target;
    if (box.readOnly) return;
    const { selectionStart: start, selectionEnd: end, value } = box;
    const before = value.slice(value.lastIndexOf('\n', start - 1) + 1, start);
    const replace = (from, to, text) => {
      e.preventDefault();
      box.setSelectionRange(from, to);
      if (!document.execCommand(text ? 'insertText' : 'delete', false, text)) {
        box.setRangeText(text, from, to, 'end');
        box.dispatchEvent(new Event('input'));
      }
    };
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runOnly(); return; }
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'Tab' && !e.shiftKey) replace(start, end, INDENT);
    else if (e.key === 'Enter') {
      // Splitting a line: its spaces at the split would add to the new indentation.
      const spaces = before.trim() ? value.slice(end).match(/^ */)[0].length : 0;
      replace(start, end + spaces, '\n' + nextIndent(before));
      // Browsers only scroll to the cursor for their own Enter key.
      if (!value.slice(end).trim()) box.scrollTop = box.scrollHeight;
    } else if (e.key === 'Backspace' && start === end && /^ +$/.test(before)) {
      // In the indentation, remove a whole level at a time.
      replace(start - ((before.length - 1) % INDENT.length + 1), start, '');
    }
  }

  /* ── Moving through the questions ── */

  function drawLevels() {
    const box = byId('levels');
    box.textContent = '';
    levels.forEach(l => {
      const done = ((progress.levels[l.id] || {}).done || []).length === stages.length;
      const button = make('button', 'level', `${l.label}${done ? ' ✓' : ''}`);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(l.id === progress.level));
      button.addEventListener('click', () => {
        if (l.id === progress.level) return;
        progress.level = l.id;
        openStage(mine().stage, false);
        byId('levels').querySelector('[aria-pressed="true"]').focus();
      });
      box.append(button);
    });
  }

  function drawStages() {
    drawLevels();
    const box = byId('stages');
    box.textContent = '';
    stages.forEach((s, i) => {
      const button = make('button', 'stage');
      button.type = 'button';
      button.disabled = !isOpen(i);
      const done = mine().done.includes(s.id);
      button.append(make('strong', '', `${i + 1}. ${s.title}${done ? ' ✓' : ''}`),
        make('span', '', button.disabled ? `🔒 Finish stage ${i} to open this` : s.about));
      if (i === mine().stage) button.setAttribute('aria-current', 'step');
      button.addEventListener('click', () => { if (i !== mine().stage || byId('questionCard').hidden) openStage(i); });
      box.append(button);
    });
  }

  function openStage(i, focus = true) {
    finished = null;
    mine().stage = stages[i] && isOpen(i) ? i : 0;
    save();
    drawStages();
    showQuestion(focus);
  }

  function showQuestion(focus) {
    const { at, score } = place();
    q = questions()[at];
    solved = false;
    lastWrong = '';
    result = null;
    openStepper(false);
    byId('questionCard').hidden = false;
    byId('pseudoPanel').hidden = false;
    byId('finalScreen').className = 'final';
    byId('scoreDisplay').textContent = score;
    byId('qCounter').textContent = `${at + 1} / ${questions().length}`;
    byId('skill').textContent = q.skill;
    withCode(byId('task'), q.task);
    const typed = typing(firstTest());
    byId('given').hidden = !typed;
    byId('given').textContent = `When the program runs here, the user types ${typed}.`;
    fillListing(byId('pseudocode'), joined(q.pseudocode), null, PSEUDOCODE);
    byId('pseudocode').closest('aside').scrollTop = 0;
    byId('pseudoNote').textContent = {
      choose: 'The marked line is the one to turn into Python.',
      blanks: 'When you click in a blank, its line is marked here.',
      write: 'When you step through your code, the matching line is marked here if your program follows the pseudocode line by line.'
    }[stage().id];

    const area = byId('answerArea');
    area.textContent = '';
    answer = { choose: chooseQuestion, blanks: blanksQuestion, write: writeQuestion }[stage().id](area);

    byId('feedbackMsg').className = 'feedback-msg';
    showHelp();
    byId('btnCheck').style.display = 'block';
    byId('btnNext').style.display = 'none';
    byId('btnRun').classList.toggle('show', Boolean(answer.run));
    byId('btnSteps').classList.remove('show');
    byId('screenPanel').hidden = true;
    showGoal();
    if (focus) byId('skill').focus();
  }

  function check() {
    if (solved) return;
    const value = answer.get();
    const empty = answer.empty(value);
    if (empty) { feedback(empty, 'bad'); answer.focus(); return; }
    if (JSON.stringify(value) === lastWrong) { feedback('That is the same answer as last time. Change it, then check again.', 'bad'); return; }

    const marked = answer.check(value);
    const other = marked.test !== firstTest() && typing(marked.test);
    showResult(marked.result, marked.title || (other ? `Your screen when the user types ${other}` : 'Your screen'));
    showGoal(marked.test);
    const now = place();
    if (marked.right) {
      solved = true;
      // Move on now, so closing the page here doesn't lose the question.
      const firstTime = now.misses === 0;
      if (firstTime) now.score++;
      const last = now.at === questions().length - 1;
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
    showResult(answer.run(value), 'Your screen');
    showGoal();
    if (result.error) feedback(`${byId('codeError').textContent}${/[.!?]$/.test(result.error.message) ? '' : '.'} ${result.error.tip}`.trim(), 'bad');
    else feedback('Your code ran. Look at your screen, then check your answer when you are ready.', 'ok');
  }

  let finished = null; // the result of the stage just finished, for the final screen

  function finishStage(now) {
    const max = questions().length;
    const { done, places, stage: at } = mine();
    finished = { score: now.score, max };
    if (!done.includes(stage().id)) done.push(stage().id);
    places[stage().id] = fresh();
    drawStages();
    reportScore({
      resource: 'p2pc',
      score: finished.score,
      max,
      detail: `${level().label} · Stage ${at + 1}: ${stage().title} · ${finished.score} of ${max} questions right first time`
    });
  }

  function showFinal() {
    const { score, max } = finished;
    finished = null;
    openStepper(false);
    ['questionCard', 'pseudoPanel', 'screenPanel', 'goalPanel'].forEach(id => { byId(id).hidden = true; });
    byId('finalScore').textContent = `${score} / ${max}`;
    byId('finalLabel').textContent = `${level().label}, stage ${mine().stage + 1} complete: questions right first time`;
    byId('finalCongrats').textContent = congratsFor(score, max);
    const next = stages[mine().stage + 1];
    byId('btnNextStage').hidden = !next;
    if (next) byId('btnNextStage').textContent = `Go to stage ${mine().stage + 2}: ${next.title}`;
    byId('finalScreen').className = 'final show';
    byId('finalScreen').focus();
  }

  byId('btnCheck').addEventListener('click', check);
  byId('btnRun').addEventListener('click', runOnly);
  byId('btnNext').addEventListener('click', () => (finished ? showFinal() : showQuestion(true)));
  byId('btnRestart').addEventListener('click', () => showQuestion(true));
  byId('btnNextStage').addEventListener('click', () => openStage(mine().stage + 1));
  byId('btnSteps').addEventListener('click', () => openStepper(byId('stepper').hidden));
  byId('btnBack').addEventListener('click', () => { step--; drawStep(); });
  byId('btnStep').addEventListener('click', () => { step++; drawStep(); });

  byId('work').hidden = false;
  openStage(mine().stage, false);
})();
