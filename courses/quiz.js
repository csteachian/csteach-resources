// Quizzes done on the site (the Quizzes tab): the tile in a step, and the quiz in the pop-up.
// The questions come with the lessons; answers are marked by the course sheet, which says which
// questions were right but not what the right answers are, so students can try again.
// Every try starts from nothing, with the choices in a new order, so a good score has to be known, not
// reached by keeping the right answers and working through the rest.

/** A tile that opens a quiz. row is a lesson item with a quiz (withQuiz in vle-rules.js). */
function quizTile(row, onOpen) {
  const tile = el('button', 'item item-quiz');
  tile.type = 'button';
  const text = el('span', 'item-text');
  text.append(el('span', 'item-title', row.title), el('span', 'item-type t-quiz', `Quiz · ${row.quiz.length} question${row.quiz.length === 1 ? '' : 's'}`));
  tile.append(el('span', 'item-icon t-quiz', TYPES.quiz.icon), text);
  tile.addEventListener('click', onOpen);
  return tile;
}

/** "Best 7 / 10 · 2 tries", or '' if they haven't tried it. */
function quizResult(tries) {
  if (!tries) return '';
  return `✓ Best ${tries.best} / ${tries.max} · ${tries.count} ${tries.count === 1 ? 'try' : 'tries'}`;
}

/**
 * Opens a quiz in the viewer. submit(answers) sends [{ question, answer }] to be marked and
 * resolves to { score, max, results: [{ correct, feedback }] }, or { error } if it couldn't be.
 * In a unit with a pass mark it can also have mark (the percentage needed), passed, and support: titles
 * to open before another try. onSupport is then called when they press the button to go to them.
 */
function openQuiz(title, questions, submit, onSupport) {
  const form = el('form', 'quiz');
  form.noValidate = true;
  const boxes = questions.map((q, i) => quizQuestionBox(q, i, questions.length));
  const status = el('p', 'quiz-status');
  status.setAttribute('role', 'status');
  const button = el('button', 'btn btn-primary', 'Check my answers');
  button.type = 'submit';
  const bar = el('div', 'quiz-bar');
  bar.append(status, button);
  form.append(...boxes.map(b => b.node), bar);

  let marked = false, support = false;
  const say = (text, cls) => { status.textContent = text; status.className = 'quiz-status' + (cls ? ' ' + cls : ''); };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (support) { closeViewer(); onSupport(); return; }
    if (marked) { // Try again: every answer is cleared
      marked = false;
      boxes.forEach(b => b.retry());
      button.textContent = 'Check my answers';
      say('');
      boxes[0].focus();
      return;
    }
    const missing = boxes.filter(b => !b.answered());
    if (missing.length) {
      say(`Answer every question first: ${missing.length} still to do.`, 'bad');
      missing[0].focus();
      return;
    }
    button.disabled = true;
    boxes.forEach(b => b.lock(true));
    say('Marking your quiz…');
    const result = await submit(questions.map((q, i) => ({ question: q.question, answer: boxes[i].value() })));
    button.disabled = false;
    if (!result || !result.results) {
      boxes.forEach(b => b.lock(false));
      say((result && result.error) || 'Your quiz could not be marked. Check your internet connection and try again.', 'bad');
      return;
    }
    marked = true;
    boxes.forEach((b, i) => b.show(result.results[i]));
    const all = result.score === result.max;
    say(`${all ? '🎉 ' : ''}You scored ${result.score} out of ${result.max}.` + (all ? ' Every answer is right.' : ' Read the notes on the ones marked ✗, then try the whole quiz again.'), all ? 'ok' : '');
    button.textContent = all ? 'Do it again' : 'Try again';
    if (result.mark && !all) {
      const got = `You scored ${result.score} out of ${result.max}. `;
      support = Boolean(!result.passed && onSupport && result.support && result.support.length);
      if (result.passed) say(got + (result.score * 100 >= result.mark * result.max ? `That reaches the ${result.mark}% you need.` : `Your best score already reaches the ${result.mark}% you need.`) + ' Read the notes on the ones marked ✗.', 'ok');
      else say(got + `You need ${result.mark}% to finish this step. Read the notes on the ones marked ✗` + (support ? ', then get some support before you try again.' : ', then try the whole quiz again.'));
      if (support) button.textContent = 'Get support';
    }
    const firstWrong = boxes[result.results.findIndex(r => !r.correct)];
    if (firstWrong) firstWrong.node.scrollIntoView({ block: 'nearest' });
  });

  openViewer(title, form, '');
}

function quizQuestionBox(q, index, total) {
  const box = el('fieldset', 'quiz-q');
  const legend = el('legend');
  legend.append(el('span', 'quiz-no', `Question ${index + 1} of ${total}`), el('span', 'quiz-text', q.question));
  box.appendChild(legend);
  if (q.many) box.appendChild(el('p', 'quiz-hint', 'Tick every answer that applies.'));
  const inputs = [], labels = [];
  if (q.options.length) {
    q.options.forEach(option => {
      const label = el('label', 'quiz-option');
      const input = el('input');
      input.type = q.many ? 'checkbox' : 'radio';
      input.name = 'quiz-' + index;
      input.value = option;
      inputs.push(input);
      label.append(input, el('span', null, option));
      labels.push(label);
      box.appendChild(label);
    });
  } else {
    const input = el('input', 'check-input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', `Your answer to question ${index + 1}`);
    input.placeholder = 'Your answer';
    inputs.push(input);
    box.appendChild(input);
  }
  const mark = el('p', 'quiz-mark');
  box.appendChild(mark);

  const chosen = () => inputs.filter(i => i.checked).map(i => i.value);
  return {
    node: box,
    focus: () => inputs[0].focus(),
    answered: () => (q.options.length ? chosen().length > 0 : Boolean(inputs[0].value.trim())),
    value: () => (!q.options.length ? inputs[0].value : q.many ? chosen() : chosen()[0]),
    lock: on => { inputs.forEach(i => { i.disabled = on; }); },
    show: result => {
      const right = result.correct;
      box.classList.add(right ? 'right' : 'wrong');
      mark.textContent = (right ? '✓ Right.' : '✗ Not quite.') + (!right && result.feedback ? ' ' + result.feedback : '');
    },
    retry: () => {
      box.classList.remove('right', 'wrong');
      mark.textContent = '';
      inputs.forEach(i => {
        i.disabled = false;
        i.checked = false;
        if (i.type === 'text') i.value = '';
      });
      for (let i = labels.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [labels[i], labels[j]] = [labels[j], labels[i]];
      }
      labels.forEach(label => box.insertBefore(label, mark));
      inputs.sort((a, b) => labels.indexOf(a.parentNode) - labels.indexOf(b.parentNode));
    }
  };
}
