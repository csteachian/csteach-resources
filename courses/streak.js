// Weekly streak box for the lessons page (learn.html) and My courses (my.html), and the activity map on My courses.
// The course sheet works the streak out (streakCheckin / streakAnswer in vle-rules.js);
// this file only shows it and sends answers to save it. The demo makes up some past work, adds what
// has been done in this browser, and uses courses/data/demo-challenges.json for questions.
const Streak = (function () {
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const date = (day, options) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', Object.assign({ timeZone: 'UTC' }, options));
  const longDay = day => date(day, { weekday: 'long', day: 'numeric', month: 'long' });
  const shortDay = day => date(day, { day: 'numeric', month: 'long' });

  function message(s) {
    const start = s.event === 'revived' ? 'Streak saved! ' : s.event === 'lost' ? `Not this time: your ${s.lost || 0}-week streak has ended. `
      : s.event === 'forgiven' ? "You missed a week, but you don't have any finished lessons to be asked about yet, so your streak is safe. " : '';
    if (s.holiday) {
      return start + (s.doneThisWeek ? `You've worked in the holidays, and it counts! There's nothing more to do until the week of ${shortDay(s.resumes)}.`
        : `Your streak is frozen for the holidays, so you can't lose it. It starts again in the week of ${shortDay(s.resumes)}.`);
    }
    if (s.doneThisWeek) return start + `This week counts! Finish something next week to make it ${s.count + 1}.`;
    if (!s.count) return start + 'Finish a step or do some practice this week to start a streak.';
    return start + `Finish a step or do some practice by Sunday to make it ${s.count + 1}.`;
  }

  /**
   * Draws the streak into box. opts.send(body) talks to the sheet (or the demo) and
   * returns { correct, accepted, event, streak }. opts.activity is where the activity map goes, if the
   * page has one. opts.demoTools adds "pretend I missed" buttons.
   */
  function render(box, streak, opts) {
    box.innerHTML = '';
    // A sheet whose script is older sends a daily streak, without a week. Its numbers would be wrong here.
    if (streak && !streak.week) streak = null;
    box.hidden = !streak;
    if (opts.activity) activityMap(opts.activity, streak);
    if (!streak) return;

    const atRisk = streak.status === 'revive', frozen = streak.holiday && !atRisk;
    const bar = el('div', 'streak-bar' + (atRisk ? ' at-risk' : frozen ? ' frozen' : ''));
    const flame = el('span', 'streak-flame', frozen ? '❄️' : '🔥');
    flame.setAttribute('aria-hidden', 'true');
    const count = el('span', 'streak-count');
    count.append(el('b', null, String(streak.count)), document.createTextNode(` week${streak.count === 1 ? '' : 's'}`));
    const words = el('span', 'streak-words', atRisk ? 'You missed a week, but you can still save your streak.' : message(streak));
    bar.append(el('span', 'sr-only', 'Weekly streak:'), flame, count, words, el('span', 'streak-best', `Best: ${streak.best}`));
    box.appendChild(bar);

    if (atRisk && streak.challenge) box.appendChild(challengeCard(box, streak, opts));

    if (opts.demoTools) {
      const tools = el('div', 'streak-demo');
      tools.append(el('span', null, 'Demo:'));
      [['Pretend I missed a week', { missed: 1 }], ['Pretend I missed two weeks', { missed: 2 }], ["Pretend it's the holidays", { holiday: true }]].forEach(([text, change]) => {
        const b = el('button', 'btn btn-secondary', text);
        b.type = 'button';
        b.addEventListener('click', () => opts.demoTools(change));
        tools.appendChild(b);
      });
      box.appendChild(tools);
    }
  }

  /** Whether the student is part way through an answer, so the box shouldn't be redrawn under them. */
  function typing(box) {
    const input = box.querySelector('#streakAnswer');
    return Boolean(input && input.value);
  }

  /* ── Activity map: one square for each day, one column for each week ── */

  const time = minutes => { const h = Math.floor(minutes / 60), m = minutes % 60; return [h ? plural(h, 'hour') : '', m ? plural(m, 'minute') : ''].filter(Boolean).join(' '); };
  const doneText = (n, minutes) => [n ? plural(n, 'thing') + ' finished' : '', minutes ? `${time(minutes)} of study` : ''].filter(Boolean).join(', ');
  const level = n => (n >= 5 ? 4 : n >= 3 ? 3 : n || 0);

  function activityMap(box, streak) {
    box.innerHTML = '';
    box.hidden = !streak;
    if (!streak) return;
    const { from, days, frozen } = streak.activity;
    const study = streak.activity.study || {}; // a sheet whose script is older sends none
    const studied = Object.values(study).reduce((n, s) => n + s.minutes, 0);
    const weeks = daysBetween(from, streak.week) / 7 + 1;
    const heading = el('h2', null, 'My activity');
    heading.id = 'activityTitle';
    const worked = Object.keys(days).length;
    box.append(heading, el('p', 'subtitle', worked
      ? `You finished steps or practice on ${plural(worked, 'day')} in the last ${weeks} weeks. Only you see this map.`
      : 'Each day you finish a step or do some practice will be coloured in here. Only you see this map.'));
    if (studied) box.appendChild(el('p', 'activity-study', `⏱️ You studied with the timer for ${time(studied)} on ${plural(Object.keys(study).length, 'day')}.`));

    const grid = el('div', 'activity-grid');
    grid.style.setProperty('--weeks', weeks);
    grid.setAttribute('aria-hidden', 'true'); // screen readers get the list below instead
    const place = (node, column, row) => { node.style.gridColumn = column; node.style.gridRow = row; grid.appendChild(node); };
    ['Mon', '', 'Wed', '', 'Fri', '', ''].forEach((name, i) => { if (name) place(el('span', 'activity-label', name), 1, i + 2); });
    const hint = 'Point at or tap a square to see that day.';
    const readout = el('p', 'activity-readout', hint);
    const list = el('ul');
    let month = '', labelled = -9;
    for (let w = 0; w < weeks; w++) {
      const week = addDays(from, w * 7);
      const name = date(week, { month: 'short' });
      if (name !== month && w - labelled > 2 && w < weeks - 1) { place(el('span', 'activity-label', name), `${w + 2} / span 2`, 1); labelled = w; }
      month = name;
      let total = 0, minutes = 0;
      for (let d = 0; d < 7; d++) {
        const day = addDays(week, d), n = days[day] || 0;
        if (day > streak.today) break;
        total += n;
        const s = study[day];
        if (s) minutes += s.minutes;
        const cell = el('span', `activity-day level-${level(n)}` + (frozen[week] ? ' frozen' : '') + (s ? ' studied' : ''));
        cell.dataset.about = `${longDay(day)}: ${n || s ? doneText(n, s && s.minutes) + (s && s.items.length ? ` (${s.items.join(', ')})` : '') : frozen[week] ? 'streak frozen' : 'nothing finished'}${frozen[week] ? ` (${frozen[week]})` : ''}`;
        place(cell, w + 2, d + 2);
      }
      if (total || minutes || frozen[week]) list.prepend(el('li', null, `Week of ${shortDay(week)}: ${total || minutes ? doneText(total, minutes) : 'streak frozen'}${frozen[week] ? ` (${frozen[week]})` : ''}`));
    }
    const show = e => { if (e.target.dataset.about) readout.textContent = e.target.dataset.about; };
    grid.addEventListener('pointerover', show);
    grid.addEventListener('click', show);
    grid.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') readout.textContent = hint; });

    const key = el('div', 'activity-key');
    key.setAttribute('aria-hidden', 'true');
    key.append('Less', ...[0, 1, 2, 3, 4].map(n => el('span', `activity-day level-${n}`)), 'More');
    if (studied) key.append(el('span', 'activity-day level-0 studied'), 'Studied');
    if (Object.keys(frozen).length) key.append(el('span', 'activity-day level-0 frozen'), 'Holidays');
    readout.setAttribute('aria-hidden', 'true');
    box.append(grid, readout, key);
    if (list.children.length) {
      const words = el('div', 'sr-only'); // the map in words, for screen readers only
      words.appendChild(list);
      box.appendChild(words);
    }
  }

  function challengeCard(box, streak, opts) {
    const c = streak.challenge;
    const card = el('form', 'card streak-challenge');
    card.setAttribute('autocomplete', 'off');
    card.append(
      el('h2', null, `🔥 Save your ${streak.count}-week streak`),
      el('p', 'subtitle', `You missed a week. Answer ${plural(c.need, 'question')} about lessons you have already finished to keep it. ` +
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
        if (result.event === 'lost' && result.accepted) box.querySelector('.streak-words').append(` (The answer was ${result.accepted}.)`);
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

  /* ── Demo: made-up past work, kept in step with today's date ── */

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

  /** { missed: weeks just missed, holiday: whether it is the holidays now, row: the Streaks row } */
  function demoRead() {
    try { return JSON.parse(localStorage.getItem(DEMO_KEY) || '{}') || {}; } catch (err) { return {}; }
  }

  /** The demo's version of the sheet's streak: action 'streak-answer' answers a question; any other gives the streak. */
  async function demo(email, body, base) {
    const today = streakDay(new Date()), now = weekOf(today);
    const saved = demoRead();
    const missed = saved.missed || 0;
    const holidays = [{ start: addDays(now, -63), end: addDays(now, -50), name: 'School holidays' }];
    if (saved.holiday) holidays.push({ start: now, end: addDays(now, 13), name: 'School holidays' });

    const mine = ['higher', 'ah', 'n5'].map(demoSaved);
    const progress = mine.flatMap(m => m.progress);
    const work = workDays(progress, mine.flatMap(m => m.scores));
    for (let w = missed + 1; w <= 20; w++) {
      if (w === 8 || w === 9 || w === 14 || w === 15) continue; // the holiday, and two weeks off that ended an older streak
      [[0, w % 3], [2, (w * 2) % 5], [3, w % 2], [5, w % 4 === 0 ? 2 : 0]].forEach(([d, n]) => {
        const day = addDays(now, d - 7 * w);
        if (n || d === 2) work[day] = (work[day] || 0) + (n || 1);
      });
    }

    const pool = await demoPool(email, progress, base);
    const keep = row => localStorage.setItem(DEMO_KEY, JSON.stringify(Object.assign(saved, { row })));
    if (body.action === 'streak-answer') {
      const result = streakAnswer(saved.row, today, work, holidays, pool, body.answer);
      if (!result.ok) throw new Error(result.error);
      keep(result.row);
      return { ok: true, correct: result.correct, accepted: result.accepted, event: result.event, streak: withStudy(streakView(result.row, today, work, holidays, pool, result.event, result.lost ? { lost: result.lost } : null), demoStudy()) };
    }
    const result = streakCheckin(saved.row, today, work, holidays, pool);
    keep(result.row);
    return withStudy(streakView(result.row, today, work, holidays, pool, result.event), demoStudy());
  }

  /** Demo only: pretend some weeks were missed, or that it is the holidays. */
  function demoChange(change) { localStorage.setItem(DEMO_KEY, JSON.stringify(change)); }
  function demoReset() { localStorage.removeItem(DEMO_KEY); localStorage.removeItem(DEMO_STUDY_KEY); }

  return { render, typing, demo, demoChange, demoReset };
})();
