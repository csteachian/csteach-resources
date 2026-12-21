// Daily streak box for the lessons page (learn.html) and My courses (my.html).
// The course sheet works the streak out (streakCheckin / streakAnswer in vle-rules.js);
// this file only shows it and sends answers to revive it. The demo keeps a pretend
// streak in this browser and uses courses/data/demo-challenges.json for questions.
const Streak = (function () {
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function message(s) {
    switch (s.event) {
      case 'new': return 'Your streak has started! Come back tomorrow (from 8am) to make it 2.';
      case 'up': return `Day ${s.count}! Come back tomorrow from 8am to keep it going.`;
      case 'forgiven': return "You missed a day, but you haven't finished any lessons to be quizzed on yet, so your streak is safe.";
      case 'reset': return `You missed two days, so your ${s.lost || 0}-day streak ended. Today is day 1 of a new one.`;
      case 'revived': return `Streak saved! 🔥 ${plural(s.count, 'day')} and counting.`;
      case 'lost': return `Not this time: your ${s.lost || 0}-day streak ended. Today is day 1 of a new one.`;
      default: return "You've kept your streak today. A new day starts at 8am.";
    }
  }

  /**
   * Draws the streak into box. opts.send(body) talks to the sheet (or the demo) and
   * returns { correct, accepted, event, streak }. opts.demoTools adds "pretend I missed" buttons.
   */
  function render(box, streak, opts) {
    box.innerHTML = '';
    box.hidden = !streak;
    if (!streak) return;

    const bar = el('div', 'streak-bar' + (streak.status === 'revive' ? ' at-risk' : ''));
    const flame = el('span', 'streak-flame', '🔥');
    flame.setAttribute('aria-hidden', 'true');
    const count = el('span', 'streak-count');
    count.append(el('b', null, String(streak.count)), document.createTextNode(` day${streak.count === 1 ? '' : 's'}`));
    const words = el('span', 'streak-words', streak.status === 'revive' ? 'Your streak is at risk!' : message(streak));
    const best = el('span', 'streak-best', `Best: ${streak.best}`);
    bar.append(flame, count, words, best);
    bar.setAttribute('aria-label', `Daily streak: ${plural(streak.count, 'day')}. Best ${streak.best}.`);
    box.appendChild(bar);

    if (streak.status === 'revive' && streak.challenge) box.appendChild(challengeCard(box, streak, opts));

    if (opts.demoTools) {
      const tools = el('div', 'streak-demo');
      tools.append(el('span', null, 'Demo:'));
      [['Pretend I missed a day', 2], ['Pretend I missed two days', 3]].forEach(([text, gap]) => {
        const b = el('button', 'btn btn-secondary', text);
        b.type = 'button';
        b.addEventListener('click', () => opts.demoTools(gap));
        tools.appendChild(b);
      });
      box.appendChild(tools);
    }
  }

  function challengeCard(box, streak, opts) {
    const c = streak.challenge;
    const card = el('form', 'card streak-challenge');
    card.setAttribute('autocomplete', 'off');
    card.append(
      el('h2', null, `🔥 Save your ${streak.count}-day streak`),
      el('p', 'subtitle', `You missed a day. Answer ${c.need} question${c.need === 1 ? '' : 's'} about lessons you have already finished to keep it. ` +
        `${plural(c.maxWrong - c.wrong, 'wrong answer')} left before it ends.`)
    );
    const dots = el('div', 'streak-dots');
    dots.setAttribute('aria-label', `${c.right} of ${c.need} right`);
    for (let i = 0; i < c.need; i++) dots.appendChild(el('span', 'streak-dot' + (i < c.right ? ' done' : '')));
    card.appendChild(dots);

    const label = el('label', 'check-q', c.question);
    label.htmlFor = 'streakAnswer';
    const input = el('input', 'check-input');
    input.id = 'streakAnswer';
    input.spellcheck = false;
    const button = el('button', 'btn btn-primary', 'Answer');
    button.type = 'submit';
    const line = el('div', 'check-line');
    line.append(input, button);
    const feedback = el('p', 'streak-feedback');
    feedback.setAttribute('aria-live', 'polite');
    if (opts.lastFeedback) { feedback.textContent = opts.lastFeedback.text; feedback.className = 'streak-feedback ' + opts.lastFeedback.kind; }
    card.append(label, line, feedback);

    card.addEventListener('submit', async e => {
      e.preventDefault();
      if (!input.value.trim()) { input.focus(); return; }
      button.disabled = true;
      button.textContent = 'Checking…';
      try {
        const result = await opts.send({ action: 'streak-answer', answer: input.value });
        let note = null;
        if (result.event === 'next') {
          note = result.correct ? { kind: 'good', text: '✓ Right! Next question.' }
            : { kind: 'bad', text: `✗ Not quite. The answer was ${result.accepted}. Here is another question.` };
        }
        render(box, result.streak, Object.assign({}, opts, { lastFeedback: note }));
        if (result.event === 'revived' || result.event === 'lost') {
          const done = box.querySelector('.streak-words');
          if (done) done.textContent = message(result.streak) + (result.event === 'lost' && result.accepted ? ` (The answer was ${result.accepted}.)` : '');
        }
        const next = box.querySelector('#streakAnswer');
        if (next) next.focus();
      } catch (err) {
        feedback.textContent = err.message;
        feedback.className = 'streak-feedback bad';
        button.disabled = false;
        button.textContent = 'Answer';
      }
    });
    return card;
  }

  /* ── Demo: a pretend streak kept in this browser ── */

  const DEMO_KEY = 'csteach-demo-streak';
  let demoQuestions = null;

  async function demoPool(email, progress, base) {
    if (!demoQuestions) demoQuestions = (await loadJSON(base + 'data/demo-challenges.json')).challenges;
    const data = { access: [{ email, course: 'higher', units: 'all' }], checks: [], challenges: demoQuestions, progress };
    let pool = challengePool(email, data);
    // The demo student may not have finished anything yet: use the first lessons so there is something to show.
    if (!pool.length) pool = challengePool(email, Object.assign({}, data, { progress: [1, 2, 3, 4, 5].map(step => ({ email, course: 'higher', unit: 'cs', step })) }));
    return pool;
  }

  function demoRead() {
    try { return JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch (err) { return null; }
  }

  /** The demo's version of the sheet's streak: action is 'checkin' or 'streak-answer'. */
  async function demo(email, progress, body, base) {
    const today = streakDay(new Date());
    const pool = await demoPool(email, progress, base);
    const row = demoRead();
    if (body.action === 'streak-answer') {
      const result = streakAnswer(row || {}, today, pool, body.answer);
      if (!result.ok) throw new Error(result.error);
      localStorage.setItem(DEMO_KEY, JSON.stringify(result.row));
      return { ok: true, correct: result.correct, accepted: result.accepted, event: result.event, streak: streakView(result.row, today, pool, result.event, result.lost ? { lost: result.lost } : null) };
    }
    const result = streakCheckin(row, today, pool);
    localStorage.setItem(DEMO_KEY, JSON.stringify(result.row));
    return streakView(result.row, today, pool, result.event, result.lost ? { lost: result.lost } : null);
  }

  /** Demo only: move the last streak day back, as if the student had stayed away. */
  function demoMiss(gap) {
    const row = demoRead() || { streak: 5, best: 5 };
    if (!row.streak || row.streak < 2) { row.streak = 5; row.best = Math.max(Number(row.best) || 0, 5); }
    const d = new Date(streakDay(new Date()) + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - gap);
    row.last_day = d.toISOString().slice(0, 10);
    row.state = '';
    row.challenge = '';
    localStorage.setItem(DEMO_KEY, JSON.stringify(row));
  }

  return { render, demo, demoMiss };
})();
