// This week's questions on My courses (my.html): a few mixed questions on steps the student has
// already finished, so topics come back after a gap. The course sheet picks and marks them
// (recallView / recallAnswer in vle-rules.js); this file only shows them.
const Recall = (function () {
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /**
   * Draws this week's questions into box. opts.send(body) marks an answer, opts.lesson(from) is the
   * address of the lesson a question came from, and opts.demoTools adds "pretend it's next week".
   */
  function render(box, recall, opts) {
    box.innerHTML = '';
    box.hidden = !recall && !opts.demoTools;
    if (box.hidden) return;
    const left = recall ? recall.total - recall.done : 0;
    const bar = el('div', 'recall-bar');
    const icon = el('span', 'recall-icon', left ? '🧠' : '✅');
    icon.setAttribute('aria-hidden', 'true');
    const words = el('div', 'recall-words');
    if (!recall) words.append(el('b', null, 'No questions this week'), el('span', null, 'Finished steps come back from the Monday after you finish them.'));
    else if (left) words.append(el('b', null, 'Do you still remember?'), el('span', null, `${plural(left, 'question')} ${recall.done ? 'left ' : ''}this week on topics you have finished.`));
    else words.append(el('b', null, `This week's questions are done: ${recall.right} out of ${recall.total} right`), el('span', null, 'Topics you got wrong come back next week. New questions start on Monday.'));
    bar.append(icon, words);
    if (left) {
      const start = el('button', 'btn btn-primary', recall.done ? 'Carry on' : 'Start');
      start.type = 'button';
      start.addEventListener('click', () => open(box, recall, opts));
      bar.appendChild(start);
    }
    box.appendChild(bar);
    if (opts.demoTools) {
      const tools = el('div', 'streak-demo');
      const next = el('button', 'btn btn-secondary', "Pretend it's next week");
      next.type = 'button';
      next.addEventListener('click', opts.demoTools);
      tools.append(el('span', null, 'Demo:'), next);
      box.appendChild(tools);
    }
  }

  /**
   * Opens the questions in the viewer (courses.js). They can be closed part way through: each answer is
   * already saved, so the bar is drawn again with what is left.
   */
  function open(box, recall, opts) {
    const now = { recall, checking: false, closed: false };
    const redraw = () => {
      render(box, now.recall, opts);
      const start = box.querySelector('.recall-bar .btn');
      if (start && now.checking) { start.disabled = true; start.textContent = 'Checking…'; } // closed before the answer was marked
      return start;
    };
    openViewer("This week's questions", el('div'), '');
    document.addEventListener('viewerclosed', () => {
      now.closed = true;
      const start = redraw();
      if (start && !start.disabled) start.focus();
      else { box.tabIndex = -1; box.focus(); }
    }, { once: true });
    now.marked = () => { if (now.closed && box.querySelector('.recall-bar .btn:disabled')) redraw(); };
    ask(recall, opts, now);
  }

  function ask(recall, opts, now) {
    const card = el('form', 'recall-card');
    card.noValidate = true;
    card.setAttribute('autocomplete', 'off');
    const q = quizQuestionBox(recall.next, recall.done, recall.total);
    const status = el('p', 'quiz-status');
    status.setAttribute('role', 'status');
    const button = el('button', 'btn btn-primary', 'Check my answer');
    button.type = 'submit';
    const line = el('div', 'recall-line');
    line.append(status, button);
    card.append(q.node, line);
    document.getElementById('viewerFrame').replaceChildren(card);
    q.focus();

    let after = null; // what to show next, once this question has been marked
    card.addEventListener('submit', async e => {
      e.preventDefault();
      if (after) {
        if (after.next) ask(after, opts, now);
        else closeViewer();
        return;
      }
      if (!q.answered()) { status.textContent = 'Answer the question first. If you are not sure, have a guess.'; status.className = 'quiz-status bad'; q.focus(); return; }
      button.disabled = true;
      now.checking = true;
      q.lock(true);
      status.textContent = 'Checking…';
      status.className = 'quiz-status';
      try {
        const result = await opts.send({ action: 'recall', question: recall.next.question, answer: q.value() });
        after = result.recall || { done: recall.done + 1, total: recall.done + 1, right: recall.right + (result.correct ? 1 : 0), next: null };
        now.recall = after;
        q.show({ correct: result.correct, feedback: `The answer is: ${result.accepted}` + (result.feedback ? `\n${result.feedback}` : '') });
        status.textContent = '';
        const from = result.from;
        const link = el('a', null, `${opts.courseTitle(from.course)}: ${from.focus || 'step ' + from.step}`);
        link.href = opts.lesson(from);
        status.append(result.correct ? 'From ' : 'Look back at ', link);
        button.textContent = after.next ? 'Next question' : 'Finish';
        button.disabled = false;
        button.focus();
      } catch (err) {
        status.textContent = err.message;
        status.className = 'quiz-status bad';
        q.lock(false);
        button.disabled = false;
      } finally {
        now.checking = false;
        now.marked();
      }
    });
  }

  /* ── Demo: answers and a pretend date kept in this browser ── */

  const DEMO_KEY = 'csteach-demo-recall';
  const demoRead = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || {}; } catch (err) { return {}; } };

  /** The demo's version of the sheet: marks an answer if body.action is 'recall', and returns this week's questions. */
  async function demo(email, data, body, base) {
    const saved = demoRead();
    const now = Date.now() + (saved.weeks || 0) * 7 * 86400000;
    const mine = Object.assign({}, data, { challenges: (await loadJSON(base + 'data/demo-challenges.json')).challenges, activity: saved.activity || [] });
    // A new demo student hasn't finished anything: pretend they finished some steps two weeks ago.
    if (!mine.progress.length) {
      const completed = new Date(Date.now() - 14 * 86400000).toISOString();
      mine.progress = [['cs', 1], ['cs', 2], ['cs', 3], ['cs', 4], ['sdd', 1], ['sdd', 2], ['dbdd', 2], ['wdd', 3]].map(([unit, step]) => ({ email, course: 'higher', unit, step, completed }));
    }
    if (body.action !== 'recall') return recallView(email, mine, now);
    const marked = recallAnswer(email, body, mine, now);
    if (!marked.ok) throw new Error(marked.error);
    mine.activity = mine.activity.concat(Object.assign(marked.row, { time: new Date(now).toISOString() }));
    localStorage.setItem(DEMO_KEY, JSON.stringify({ weeks: saved.weeks || 0, activity: mine.activity }));
    return { ok: true, correct: marked.correct, accepted: marked.accepted, feedback: marked.feedback, from: marked.from, recall: recallView(email, mine, now) };
  }

  function demoNextWeek() {
    const saved = demoRead();
    localStorage.setItem(DEMO_KEY, JSON.stringify(Object.assign(saved, { weeks: (saved.weeks || 0) + 1 })));
  }

  return { render, demo, demoNextWeek, demoReset: () => localStorage.removeItem(DEMO_KEY) };
})();
