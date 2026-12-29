// Pseudocode to Python Converter. Problems come from questions.json.
// Progress (level, score, attempts, skipped) is kept in the browser's
// localStorage so it survives a page refresh, like the old server session.

(async function () {
  const DATA_PATH = 'questions.json';
  const STORAGE_KEY = 'csteach-p2pc-state';
  const MISSING_HINT = 'This line is missing from your solution';

  const $ = id => document.getElementById(id);

  let levels = [];
  let problems = [];

  try {
    const data = await loadJSON(DATA_PATH);
    levels = data.levels;
    problems = data.problems.map(p => ({
      ...p,
      pseudocode: Array.isArray(p.pseudocode) ? p.pseudocode.join('\n') : String(p.pseudocode),
      solution: Array.isArray(p.solution) ? p.solution : String(p.solution).split('\n'),
      hints: p.hints || [],
    }));
  } catch (err) {
    showLoadError($('page'), `p2pc/${DATA_PATH}`, err);
    return;
  }

  const levelById = Object.fromEntries(levels.map(l => [l.id, l]));

  // ── State ──────────────────────────────────────────────
  const defaultState = () => ({
    level: levels[0].id,
    score: 0,
    attempts: 0,
    skipped: 0,
    current: null,   // index into problems
    solved: false,   // points already awarded for the current problem
  });

  let state;
  try {
    state = { ...defaultState(), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    state = defaultState();
  }
  if (!levelById[state.level]) state.level = levels[0].id;

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
  }

  /** Pick a random problem for the current level, avoiding the one just shown. */
  function pickProblem() {
    const pool = problems
      .map((p, i) => i)
      .filter(i => problems[i].level === state.level);
    const choices = pool.length > 1 ? pool.filter(i => i !== state.current) : pool;
    state.current = choices[Math.floor(Math.random() * choices.length)];
    state.solved = false;
    save();
  }

  function currentProblem() {
    const p = problems[state.current];
    if (!p || p.level !== state.level) {
      pickProblem();
      return problems[state.current];
    }
    return p;
  }

  // ── Rendering ──────────────────────────────────────────
  function renderLevels() {
    $('pointsInfo').textContent = 'Points per difficulty: ' +
      levels.map(l => `${l.label} = ${l.points} points`).join(' | ');

    const selector = $('difficultySelector');
    selector.innerHTML = '';
    levels.forEach(level => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'difficulty-button' + (level.id === state.level ? ' active' : '');
      btn.textContent = level.label;
      btn.addEventListener('click', () => {
        state.level = level.id;
        pickProblem();
        $('userCode').value = '';
        render();
      });
      selector.appendChild(btn);
    });
  }

  function render() {
    renderLevels();
    $('scoreDisplay').textContent =
      `Score: ${state.score} | Attempts: ${state.attempts} | Skipped: ${state.skipped}`;

    const p = currentProblem();
    const level = levelById[p.level];
    $('topicText').textContent = `Topic: ${p.topic}`;
    const tag = $('difficultyTag');
    tag.className = `difficulty-tag ${level.tagClass || ''}`;
    tag.textContent = `${level.label} (${level.points} points)`;
    $('pseudocode').textContent = p.pseudocode;
  }

  // ── Checking ───────────────────────────────────────────
  const meaningful = lines => lines.map(l => l.trim()).filter(l => l !== '');

  function check(userCode, problem) {
    const user = meaningful(userCode.split('\n'));
    const expected = meaningful(problem.solution);
    const feedback = [];
    const userClasses = [];
    let allCorrect = user.length === expected.length;

    const total = Math.max(user.length, expected.length);
    for (let i = 0; i < total; i++) {
      const hint = problem.hints[i] || MISSING_HINT;
      if (i >= expected.length) {
        feedback.push({ ok: false, text: `Line ${i + 1}: Extra line not needed` });
        userClasses.push('extra');
        allCorrect = false;
      } else if (i >= user.length) {
        feedback.push({ ok: false, text: `Line ${i + 1}: Missing. Hint: ${hint}` });
        allCorrect = false;
      } else if (user[i] === expected[i]) {
        feedback.push({ ok: true, text: `Line ${i + 1}: Correct!` });
        userClasses.push('correct');
      } else {
        feedback.push({ ok: false, text: `Line ${i + 1}: Incorrect. Hint: ${hint}` });
        userClasses.push('incorrect');
        allCorrect = false;
      }
    }
    return { user, userClasses, feedback, correct: allCorrect && user.length > 0 };
  }

  function codeLine(text, cls) {
    const div = document.createElement('div');
    div.className = 'code-line' + (cls ? ` ${cls}` : '');
    div.textContent = text;
    return div;
  }

  function showFeedback(result, problem) {
    $('modalTitle').textContent = result.correct
      ? 'Congratulations! Your solution is correct!'
      : 'Let\'s review your solution';

    const userView = $('userCodeView');
    userView.querySelectorAll('.code-line').forEach(el => el.remove());
    result.user.forEach((line, i) => userView.appendChild(codeLine(line, result.userClasses[i])));

    const correctView = $('correctCodeView');
    correctView.querySelectorAll('.code-line').forEach(el => el.remove());
    problem.solution.forEach(line => correctView.appendChild(codeLine(line)));

    const list = $('feedbackList');
    list.querySelectorAll('.feedback-item').forEach(el => el.remove());
    result.feedback.forEach(item => {
      const div = document.createElement('div');
      div.className = `feedback-item ${item.ok ? 'correct' : 'incorrect'}`;
      div.textContent = item.text;
      list.appendChild(div);
    });

    $('nextBtn').style.display = result.correct ? 'inline-block' : 'none';
    $('tryAgainBtn').style.display = result.correct ? 'none' : 'inline-block';
    $('feedbackModal').classList.add('show');
  }

  function hideModal() {
    $('feedbackModal').classList.remove('show');
  }

  // ── Events ─────────────────────────────────────────────
  $('answerForm').addEventListener('submit', e => {
    e.preventDefault();
    const problem = currentProblem();
    const result = check($('userCode').value, problem);

    state.attempts++;
    if (result.correct && !state.solved) {
      state.score += levelById[problem.level].points;
      state.solved = true;
    }
    save();
    render();
    showFeedback(result, problem);

    // Each check is one attempt: score is the lines right out of the lines in the solution.
    const level = levelById[problem.level];
    reportScore({
      resource: 'p2pc',
      score: result.feedback.filter(item => item.ok).length,
      max: meaningful(problem.solution).length,
      detail: `${level.label} · ${problem.topic} · ${result.correct ? 'correct' : 'not yet correct'}`
    });
  });

  $('btnSkip').addEventListener('click', () => {
    state.skipped++;
    pickProblem();
    $('userCode').value = '';
    render();
  });

  $('nextBtn').addEventListener('click', () => {
    hideModal();
    pickProblem();
    $('userCode').value = '';
    render();
  });

  $('btnReset').addEventListener('click', () => {
    state = defaultState();
    pickProblem();
    $('userCode').value = '';
    render();
  });

  $('tryAgainBtn').addEventListener('click', hideModal);
  $('btnClose').addEventListener('click', hideModal);
  window.addEventListener('click', e => {
    if (e.target === $('feedbackModal')) hideModal();
  });

  // ── Indentation in the code box ────────────────────────
  // Typing support only: check() ignores indentation, as exam marking does.
  const INDENT = '    ';

  /** Replace part of the box's text, keeping Ctrl+Z working where the browser allows it. */
  function replaceText(box, start, end, text) {
    box.setSelectionRange(start, end);
    const done = document.execCommand(text ? 'insertText' : 'delete', false, text);
    if (!done) box.setRangeText(text, start, end, 'end');
  }

  /** The indentation for a new line that follows `line`. */
  function nextIndent(line) {
    const indent = line.match(/^\s*/)[0];
    // Blank out strings and drop comments, so a ':' or '#' inside them doesn't count.
    const code = line.replace(/"[^"]*"|'[^']*'/g, '""').replace(/#.*/, '').trim();
    if (code.endsWith(':')) return indent + INDENT;
    const bracketsClosed = code.split(/[([{]/).length <= code.split(/[)\]}]/).length;
    // Nothing can follow these in the same block, so step back out of it.
    if (bracketsClosed && /^(return|break|continue|pass)\b/.test(code)) {
      return indent.slice(0, -INDENT.length);
    }
    return indent;
  }

  $('userCode').addEventListener('keydown', e => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const box = e.target;
    const { selectionStart: start, selectionEnd: end, value } = box;
    const before = value.slice(value.lastIndexOf('\n', start - 1) + 1, start);

    if (e.key === 'Tab' && !e.shiftKey) {
      // Indent instead of leaving the box. Shift+Tab still leaves it, for keyboard users.
      e.preventDefault();
      replaceText(box, start, end, INDENT);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Splitting a line: its spaces at the split would add to the new indentation.
      const spaces = before.trim() ? value.slice(end).match(/^ */)[0].length : 0;
      replaceText(box, start, end + spaces, '\n' + nextIndent(before));
      // Browsers only scroll to the cursor for their own Enter key.
      if (!value.slice(end).trim()) box.scrollTop = box.scrollHeight;
    } else if (e.key === 'Backspace' && start === end && /^ +$/.test(before)) {
      // In the indentation, remove a whole level at a time.
      e.preventDefault();
      replaceText(box, start - ((before.length - 1) % INDENT.length + 1), start, '');
    }
  });

  render();
})();
