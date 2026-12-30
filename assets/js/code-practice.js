// The parts shared by the practice pages where students write code: php/, sql/, p2pc/ and htmlcss/.
//
// There are three stages: choose the code, fill in the blanks, then write it. Finishing a stage
// opens the next one. Each question must be right before the next. The first and second wrong
// answers give a hint and the third gives a worked solution, which the student then enters.
// The score for a stage is the number of questions right first time.
// If questions.json has levels, each has its own questions and its own progress through the stages.
//
// A page calls codePractice(data, page). data is its questions.json, and page has what is different:
//   resource            the name scores and counts are saved under, and progress in this browser
//   inline              a RegExp with one group, for the code to pick out in tasks and hints
//   tokens, kindOf      a RegExp that splits a line of code, and what kind each piece is ('' for none)
//   wording             { label, legendGap, legendPredict, around: [above, below the code box] }
//   fillBlanks, wholeCode, joined   from the page's engine
//   run(code, q)        runs code: { error: null or { line, message, tip }, ... }
//   mark(q, answer)     marks it: { right, reason, result, test }
//   showResult(result, title, given)   shows a run. given is how many lines come before the student's own
//   showGoal(result)    shows what the answer should give, or hides it if there is no result
//   showQuestion(q)     optional: anything else to change for a new question
//   stepsIn(result)     how many steps "step through" has
//   drawStep(result, n, ran, given)   draws step n and gives its label
//   hideSteps()         optional: when the steps are closed
//   markChoice(q, value, model)   optional: marks a choice as mark does, for its result, reason and test
//   testGoal            optional: true to call showGoal again with the test that was marked
//   onBlank(n)          optional: when the student goes to blank n
//   firstLevel          optional: the level the page had before it had others. Progress saved then is kept
//                       there, and a lesson's link with no level still opens it
//   finish()            optional: when the final screen shows
//   indent, nextIndent(line)      optional: one level of indentation, and the indentation after a line

/** Makes an element, with a class and text if given. */
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Code with line numbers and colours. gap(i) gives what to put where each ____ is, and given is how many lines to leave unnumbered. */
function fillListing(box, code, page, gap, given = 0) {
  const codeText = text => {
    const el = make('span', 'text');
    (text.match(page.tokens) || []).forEach(piece => {
      const kind = page.kindOf(piece);
      piece.split('____').forEach((part, i) => {
        if (i && gap) el.append(gap());
        else if (i) part = '____' + part;
        if (part) el.append(kind ? make('span', `tok-${kind}`, part) : part);
      });
    });
    return el;
  };
  box.textContent = '';
  code.split('\n').forEach((text, i) => {
    const line = make('div', 'code-line');
    const number = make('span', 'number', i < given ? '' : i + 1 - given);
    number.setAttribute('aria-hidden', 'true');
    line.append(number, codeText(text || ' '));
    box.append(line);
  });
  return box;
}

function codePractice(data, page) {
  const WORKED_AFTER = 3; // as in assets/js/bit-practice.js
  const byId = id => document.getElementById(id);
  const { fillBlanks, wholeCode, joined } = page;
  const { stages, levels } = data;

  /* ── Progress, kept in this browser for each student ── */
  const user = signedInUser();
  const STORAGE_KEY = `csteach-${page.resource}:${user ? user.email : ''}`;
  const isTeacher = Boolean(user) && user.email === (localStorage.getItem('csteach-admin') || '').toLowerCase();
  const fresh = () => ({ at: 0, score: 0, misses: 0, draft: '' });
  const start = () => ({ stage: 0, done: [], places: {} });
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (err) { /* start again */ }
  if (levels && page.firstLevel && saved.places && !saved.levels) {
    saved = { level: page.firstLevel, levels: { [page.firstLevel]: { stage: saved.stage, done: saved.done, places: saved.places } } };
  }
  const store = Object.assign(levels ? { level: levels[0].id, levels: {} } : start(), saved);
  const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (err) { /* private mode */ } };

  let level = null;     // the level the student is on, if there are levels
  let progress = store; // { stage, done, places }, for this level
  function setLevel(id) {
    level = levels.find(l => l.id === id) || levels[0];
    store.level = level.id;
    progress = store.levels[level.id] = Object.assign(start(), store.levels[level.id]);
  }
  // A link can open the page at a level: ?level=higher
  const asked = new URLSearchParams(location.search).get('level');
  const inLesson = window.parent !== window;
  if (levels) setLevel(levels.some(l => l.id === asked) ? asked : (inLesson && page.firstLevel) || store.level);

  if (!stages[progress.stage]) progress.stage = 0;
  const stage = () => stages[progress.stage];
  const countPlace = () => ({ level: level ? level.id : '', stage: stage().id }); // for counts.js
  const questions = () => (level ? level[stage().id] : stage().questions);
  const isOpen = i => isTeacher || i === 0 || progress.done.includes(stages[i - 1].id);
  function place() {
    const id = stage().id;
    const old = progress.places[id];
    if (!old || !(old.at < questions().length)) progress.places[id] = fresh();
    return progress.places[id];
  }

  let q = null;        // the question on the page
  let answer = null;   // { get(), empty(), check(value), reset(), lock(), focus() } for this kind of question
  let lastWrong = '';  // the last wrong answer, so checking it again isn't another try
  let solved = false;
  let shown = null; // the last run
  let step = 0;
  const stepsLabel = byId('btnSteps').textContent;

  /* ── Small helpers ── */
  /** Text with any code in it in the monospaced font. */
  function withCode(el, text) {
    el.textContent = '';
    text.split(page.inline).forEach((piece, i) => {
      if (piece) el.append(i % 2 ? make('code', '', piece) : piece);
    });
    return el;
  }

  const listing = (code, gap, given) => fillListing(make('div', 'listing'), code, page, gap, given);

  /* ── Results ── */
  /** In the last stage, line 1 is the first line of the student's own code, not the code given above it. */
  const givenLines = () => (stage().id === 'write' && q.before ? joined(q.before).split('\n').length : 0);

  function showResult(result, title) {
    shown = result;
    step = 0;
    page.showResult(result, title, givenLines());
    byId('btnSteps').classList.toggle('show', page.stepsIn(result) > 0);
    if (!byId('stepper').hidden) drawStep();
  }

  function openStepper(open) {
    byId('stepper').hidden = !open;
    byId('btnSteps').setAttribute('aria-expanded', String(open));
    byId('btnSteps').textContent = open ? 'Hide the steps' : stepsLabel;
    if (open) { step = 0; drawStep(); } else if (page.hideSteps) page.hideSteps();
  }

  function drawStep() {
    const count = shown ? page.stepsIn(shown) : 0;
    if (!count) { openStepper(false); return; }
    byId('stepCount').textContent = `Step ${step + 1} of ${count}: ${page.drawStep(shown, step, answer.ran, givenLines())}`;
    byId('btnBack').disabled = step === 0;
    byId('btnStep').disabled = step === count - 1;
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
    const codeBox = listing(code, () => {
      const gap = make('span', 'gap');
      gap.setAttribute('role', 'img');
      gap.setAttribute('aria-label', 'missing code');
      return gap;
    });
    const set = make('fieldset', 'options');
    set.append(make('legend', '', q.predict ? page.wording.predict : page.wording.gap));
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
    area.append(codeBox, set);
    const right = q.options[0];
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
        if (q.predict && !ok) return { right: false, reason: page.wording.notThat };
        this.ran = q.predict ? code : fillBlanks(code, [value]);
        if (page.markChoice) {
          const marked = page.markChoice(q, this.ran, this.model);
          const when = marked.test && marked.test.when;
          return Object.assign(marked, { right: ok, title: `${ok ? page.wording.right : page.wording.wrong}${when ? `, when ${when}` : ''}` });
        }
        const result = page.run(this.ran, q);
        return { right: ok, result, title: ok ? page.wording.right : page.wording.wrong, reason: result.error ? `${result.error.message.replace(/\.$/, '')}.` : 'That doesn\'t do the job.' };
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
    area.append(listing(code, () => {
      const n = inputs.length;
      const input = make('input', 'blank');
      input.type = 'text';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('aria-label', `Blank ${inputs.length + 1} of ${q.blanks.length}`);
      if (page.onBlank) input.addEventListener('focus', () => page.onBlank(n));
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
        const marked = page.mark(whole, this.ran);
        // Each blank is tried with the others right, so any answer that works counts, not only the listed ones.
        const ok = values.map((value, i) => marked.right || q.blanks[i].answers.includes(value) ||
          page.mark(whole, fillBlanks(code, models.map((m, j) => (j === i ? value : m)))).right);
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
      area.append(make('p', 'editor-tip', 'This code has already run:'), listing(joined(q.before)));
    }
    const editor = make('div', 'editor');
    const numbers = make('div', 'numbers', '1');
    numbers.setAttribute('aria-hidden', 'true');
    const box = make('textarea');
    box.spellcheck = false;
    box.setAttribute('autocapitalize', 'off');
    box.setAttribute('autocomplete', 'off');
    box.setAttribute('aria-label', page.wording.label);
    box.value = place().draft || '';
    const count = () => { numbers.textContent = box.value.split('\n').map((_, i) => i + 1).join('\n'); numbers.scrollTop = box.scrollTop; };
    box.addEventListener('input', () => { count(); place().draft = box.value; save(); });
    box.addEventListener('scroll', () => { numbers.scrollTop = box.scrollTop; });
    box.addEventListener('keydown', codeKeys);
    count();
    editor.append(numbers, box);
    const [above, below] = (page.wording.around || []).map(tag => make('div', 'php-tag', tag));
    area.append(...[above, editor, below].filter(Boolean),
      make('p', 'editor-tip', `${page.wording.tip || ''} Tab indents, and Shift+Tab leaves the box. Running the code doesn't use up a try.`.trim()));
    return {
      model: joined(q.solution),
      yourTurn: 'now write the code in the box yourself to finish this question.',
      goal: wholeCode(q, joined(q.solution)),
      get: () => box.value.replace(/\s+$/, ''),
      empty: value => !value.trim() && 'Write some code first. This doesn\'t count as a try.',
      check(value) { this.ran = wholeCode(q, value); return page.mark(q, value); },
      run(value) { this.ran = wholeCode(q, value); return page.run(this.ran, q); },
      reset() { },
      lock() { box.readOnly = true; },
      focus() { box.focus(); }
    };
  }

  /** Tab, Enter, Backspace and } in the code box, keeping Ctrl+Z working. */
  function codeKeys(e) {
    if (e.isComposing || e.altKey) return;
    const box = e.target;
    const { selectionStart: start, selectionEnd: end, value } = box;
    if (box.readOnly) return;
    const before = value.slice(value.lastIndexOf('\n', start - 1) + 1, start);
    const indent = page.indent || '  ';
    const type = (from, text, to = end) => {
      e.preventDefault();
      box.setSelectionRange(from, to);
      if (!document.execCommand(text ? 'insertText' : 'delete', false, text)) {
        box.setRangeText(text, from, to, 'end');
        box.dispatchEvent(new Event('input'));
      }
    };
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runOnly(); return; }
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'Tab' && !e.shiftKey) type(start, indent);
    else if (e.key === 'Enter' && page.nextIndent) {
      // Splitting a line: its spaces at the split would add to the new indentation.
      const spaces = before.trim() ? value.slice(end).match(/^ */)[0].length : 0;
      type(start, `\n${page.nextIndent(before)}`, end + spaces);
      // Browsers only scroll to the cursor for their own Enter key.
      if (!value.slice(end).trim()) box.scrollTop = box.scrollHeight;
    } else if (e.key === 'Enter') type(start, `\n${before.match(/^\s*/)[0]}${page.indentAfter.test(before) ? indent : ''}`);
    else if (e.key === 'Backspace' && page.indent && start === end && /^ +$/.test(before)) {
      // In the indentation, remove a whole level at a time.
      type(start - ((before.length - 1) % indent.length + 1), '');
    } else if (e.key === '}' && /^ {2,}$/.test(before)) type(start - 2, '}');
  }

  /* ── Moving through the questions ── */

  function drawLevels() {
    const box = byId('levels');
    box.textContent = '';
    levels.forEach(l => {
      const { done = [] } = store.levels[l.id] || {};
      const button = make('button', 'level', `${l.label}${done.length === stages.length ? ' ✓' : ''}`);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(l === level));
      button.addEventListener('click', () => {
        if (l === level) return;
        setLevel(l.id);
        openStage(isOpen(progress.stage) ? progress.stage : 0, false);
        byId('levels').querySelector('[aria-pressed="true"]').focus();
      });
      box.append(button);
    });
  }

  function drawStages() {
    if (levels) drawLevels();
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
    finished = null;
    progress.stage = i;
    save();
    drawStages();
    showQuestion(focus);
  }

  function showQuestion(focus) {
    const { at, score, misses } = place();
    q = questions()[at];
    solved = false;
    lastWrong = '';
    shown = null;
    openStepper(false);
    byId('questionCard').hidden = false;
    byId('finalScreen').className = 'final';
    byId('scoreDisplay').textContent = score;
    byId('qCounter').textContent = `${at + 1} / ${questions().length}`;
    byId('skill').textContent = q.skill;
    withCode(byId('task'), q.task);
    const given = page.given ? page.given(q) : '';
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
    page.showGoal(answer.goal ? page.run(answer.goal, q) : null, q);
    if (page.showQuestion) page.showQuestion(q);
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
      showResult(marked.result, marked.title || (when ? `${page.wording.yours} when ${when}` : page.wording.yours));
      if (page.testGoal && answer.goal) page.showGoal(page.run(answer.goal, q, marked.test), q, marked.test);
    }
    const now = place();
    if (now.misses === 0) {
      if (now.at === 0) countPractice(page.resource, 'starts', countPlace());
      countAnswer(page.resource, { ...countPlace(), question: now.at + 1 }, marked.right);
    }
    if (marked.right) {
      solved = true;
      if (now.misses === 0) now.score++;
      // Move on now, so closing the page here doesn't lose the question.
      const firstTime = now.misses === 0;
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
    const result = answer.run(value);
    showResult(result, page.wording.yours);
    if (page.testGoal) page.showGoal(page.run(answer.goal, q), q);
    byId('feedbackMsg').className = 'feedback-msg';
    if (result.error) feedback(`${byId('codeError').textContent.replace(/\.$/, '')}. ${result.error.tip}`.trim(), 'bad');
    else feedback(page.wording.ran, 'ok');
  }

  const helped = make('div'); // "Did this help?", from counts.js
  byId('finalScreen').append(helped);
  countPractice(page.resource, 'opens');

  let finished = null; // the result of the stage just finished, for the final screen

  function finishStage(now) {
    const max = questions().length;
    finished = { score: now.score, max };
    countPractice(page.resource, 'finishes', countPlace());
    if (!progress.done.includes(stage().id)) progress.done.push(stage().id);
    progress.places[stage().id] = fresh();
    drawStages();
    reportScore({
      resource: page.resource,
      score: finished.score,
      max,
      detail: `${level ? `${level.label} · ` : ''}Stage ${progress.stage + 1}: ${stage().title} · ${finished.score} of ${max} questions right first time`
    });
  }

  function showFinal() {
    const { score, max } = finished;
    finished = null;
    openStepper(false);
    byId('questionCard').hidden = true;
    byId('pagePanel').hidden = true;
    page.showGoal(null);
    if (page.finish) page.finish();
    byId('finalScore').textContent = `${score} / ${max}`;
    byId('finalLabel').textContent = `${level ? `${level.label}, stage` : 'Stage'} ${progress.stage + 1} complete: questions right first time`;
    byId('finalCongrats').textContent = congratsFor(score, max);
    const next = stages[progress.stage + 1];
    byId('btnNextStage').hidden = !next;
    if (next) byId('btnNextStage').textContent = `Go to stage ${progress.stage + 2}: ${next.title}`;
    byId('finalScreen').className = 'final show';
    askIfHelped(helped, page.resource, countPlace());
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

  byId('work').hidden = false;
  if (!isOpen(progress.stage)) progress.stage = 0;
  openStage(progress.stage, false);
}
