// Study: courses/study.html
// A student writes a goal, studies with a timer (or stops when they choose), and says how it went. That goes in
// their learning journal, in the Journal tab of the course sheet (journalRow / journalView in vle-rules.js).
// The session going on now is kept in this browser (readStudy and studyClock in courses.js).
(async function () {
  const page = document.getElementById('page');
  const DEMO_JOURNAL_KEY = 'csteach-demo-journal';
  const QUIET_KEY = 'csteach-study-quiet';
  const SHOWN = 10; // journal entries before "Show all"
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  let config, hub;
  try {
    config = await loadJSON('data/vle-config.json');
    hub = await loadHub('');
  } catch (err) { showLoadError(page, 'courses/data', err); return; }
  const hubCourses = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []);
  const info = id => hubCourses.find(c => c.id === id) || { id, title: id.charAt(0).toUpperCase() + id.slice(1), emoji: '📘' };

  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');

  const byId = id => document.getElementById(id);
  const signInBox = byId('signIn'), mineBox = byId('mine'), loadingBox = byId('loading'), box = byId('study');

  /* ── Talking to the sheet (or the demo) ── */

  async function api(body) {
    if (demo) return demoApi(body);
    if (!currentToken()) throw new Error('Your sign-in has expired. Please sign in again.');
    try {
      return await askSheet(config, body);
    } catch (err) {
      if (/unknown action/i.test(err.message)) throw new Error("The learning journal hasn't been switched on yet. Your teacher needs to update the course sheet's script.");
      throw err;
    }
  }

  function demoApi(body) {
    const courses = JSON.parse(localStorage.getItem('csteach-demo-codes') || '{}').used ? ['higher', 'ah'] : ['higher'];
    const access = courses.map(course => ({ email: DEMO_STUDENT, course }));
    let rows = JSON.parse(localStorage.getItem(DEMO_JOURNAL_KEY) || 'null') || demoRows();
    if (body.action === 'journal-add') {
      const made = journalRow(DEMO_STUDENT, body.course, body, access, rows);
      if (!made.ok) throw new Error(made.error);
      if (!made.already) rows = rows.concat(made.row);
      localStorage.setItem(DEMO_JOURNAL_KEY, JSON.stringify(rows));
    }
    return { ok: true, email: DEMO_STUDENT, courses, journal: journalView(DEMO_STUDENT, rows, Date.now()) };
  }

  function demoRows() {
    const row = (days, goal, minutes, met, learned, next) => ({ email: DEMO_STUDENT, course: 'higher', goal, minutes, planned: minutes, met, learned, next, started: new Date(Date.now() - days * 86400000).toISOString() });
    return [
      row(6, "Convert negative numbers to 8-bit two's complement", 25, 'yes', 'Flip the bits, then add 1. The first bit tells you it is negative.', 'Try some 16-bit ones.'),
      row(1, 'Floating point: work out the mantissa and exponent', 25, 'partly', 'The exponent is how many places the point moves.', 'Practise moving the point left for numbers smaller than 1.')
    ];
  }

  /* ── Sign in ── */

  function showSignIn(message) {
    mineBox.hidden = true;
    loadingBox.hidden = true;
    signInBox.hidden = false;
    byId('signInMsg').textContent = message || '';
    byId('notSetUp').hidden = configured;
    byId('googleButton').hidden = !configured;
    if (configured) startGoogle();
  }

  let googleReady = false;
  function startGoogle() {
    if (googleReady) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      googleReady = true;
      window.google.accounts.id.initialize({
        client_id: config.clientId,
        callback: response => {
          newGoogleSignIn(response.credential);
          demo = false;
          load();
        },
        auto_select: true
      });
      window.google.accounts.id.renderButton(byId('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }

  byId('demoButton').addEventListener('click', () => { demo = true; load(); });
  byId('signOut').addEventListener('click', () => {
    forgetSignIn();
    if (window.google && googleReady) window.google.accounts.id.disableAutoSelect();
    demo = false;
    showSignIn('You have signed out.');
  });

  /* ── The page ── */

  let me = '', courses = [], journal = null;

  async function load() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    signInBox.hidden = true;
    mineBox.hidden = true;
    loadingBox.hidden = false;
    try {
      const result = await api({ action: 'journal' });
      me = result.email;
      courses = result.courses;
      journal = result.journal;
      mineBox.hidden = false;
      byId('who').textContent = demo ? 'Demo student (saved in this browser only)' : `Signed in as ${me}`;
      byId('demoBanner').hidden = !demo;
      draw();
      showJournal();
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(err.message);
    } finally {
      loadingBox.hidden = true;
    }
  }

  /* ── The session ── */

  let after = null; // { minutes }: a session has just been saved, so a break is offered
  let drawn = '';   // what the box shows now, so it is only drawn again when that changes

  const session = () => readStudy(me);
  function keep(s) {
    if (s) localStorage.setItem(STUDY_KEY, JSON.stringify(s));
    else localStorage.removeItem(STUDY_KEY);
    window.dispatchEvent(new Event('csteach-study-change'));
  }
  const stateOf = s => (s ? [s.phase, s.started, s.planned, s.since].join('|') : 'new');

  function draw(focus) {
    const s = session();
    drawn = stateOf(s);
    box.innerHTML = '';
    if (!s) { if (after) breakOffer(); else setup(); }
    else if (s.phase === 'work') running(s);
    else if (s.phase === 'review') review(s);
    else resting(s);
    byId('skip').hidden = !s || s.phase === 'review';
    tick();
    const heading = box.querySelector('h2');
    if (focus && heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' }); }
  }

  function button(text, kind, click) {
    const b = el('button', 'btn btn-' + kind, text);
    b.type = click ? 'button' : 'submit';
    if (click) b.addEventListener('click', click);
    return b;
  }
  function buttons(...list) {
    const row = el('div', 'study-buttons');
    row.append(...list);
    return row;
  }
  function field(text, about, input) {
    const label = el('label', 'study-label', text);
    if (about) label.append(' ', el('small', null, about));
    label.appendChild(input);
    return label;
  }
  function choices(name, legend, list, chosen) {
    const set = el('fieldset'), row = el('div', 'study-choices');
    set.appendChild(el('legend', 'study-label', legend));
    list.forEach(([value, text]) => {
      const label = el('label'), input = el('input');
      Object.assign(input, { type: 'radio', name, value: String(value), checked: String(value) === String(chosen) });
      label.append(input, text);
      row.appendChild(label);
    });
    set.appendChild(row);
    return set;
  }

  function setup() {
    box.appendChild(el('h2', null, 'Start a study session'));
    if (!courses.length) { box.appendChild(el('p', 'no-items', "Study sessions are for students on a course. You haven't been given one yet.")); return; }
    const form = el('form');
    form.setAttribute('autocomplete', 'off');
    const goal = el('input', 'check-input');
    goal.maxLength = STUDY_GOAL_MAX;
    goal.placeholder = "e.g. Do 5 floating point questions without looking at my notes";

    const last = journal.entries[0];
    if (last && last.next) {
      const note = el('div', 'study-last');
      note.append(el('p', null, `Last time, you planned to do this next: “${last.next}”`),
        button('Use this as my goal', 'secondary', () => { goal.value = last.next.replace(/\s+/g, ' ').slice(0, STUDY_GOAL_MAX); goal.focus(); }));
      form.appendChild(note);
    }
    form.appendChild(field('What will you work on?', 'Pick something small enough to check.', goal));

    const course = el('select', 'check-input');
    courses.forEach(id => { const o = el('option', null, info(id).title); o.value = id; course.appendChild(o); });
    if (last && courses.includes(last.course)) course.value = last.course;
    if (courses.length > 1) form.appendChild(field('Course', '', course));

    form.appendChild(choices('length', 'How long for?', STUDY_LENGTHS.map(n => [n, `${n} minutes`]).concat([[0, "No timer: I'll stop when I'm ready"]]), STUDY_USUAL));
    form.appendChild(el('p', 'study-help', `Timed or not, choose what suits you: research hasn't found that one way works best. You can pause or stop at any time, and take a break afterwards. The longest session is ${STUDY_LIMIT} minutes.`));

    const sound = el('input');
    sound.type = 'checkbox';
    sound.checked = !localStorage.getItem(QUIET_KEY);
    sound.addEventListener('change', () => { if (sound.checked) localStorage.removeItem(QUIET_KEY); else localStorage.setItem(QUIET_KEY, 'yes'); });
    const soundLabel = el('label', 'study-sound');
    soundLabel.append(sound, 'Play a sound when the time is up');
    const bad = el('p', 'study-bad');
    bad.setAttribute('role', 'alert');
    form.append(soundLabel, bad, buttons(button('Start studying', 'primary')));

    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!goal.value.trim()) { bad.textContent = 'Write what you will work on first.'; goal.focus(); return; }
      readySound();
      const now = Date.now();
      keep({ email: me.toLowerCase(), phase: 'work', goal: goal.value.trim(), course: course.value, planned: Number(new FormData(form).get('length')), limit: STUDY_LIMIT, started: new Date(now).toISOString(), ran: 0, since: now });
      draw(true);
    });
    box.appendChild(form);
  }

  const RING = 2 * Math.PI * 46;
  function clockFace(under, paused) {
    const ring = el('div', 'study-ring' + (paused ? ' paused' : ''));
    ring.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle class="study-left" cx="50" cy="50" r="46" stroke-dasharray="${RING}"/></svg>`;
    const clock = el('div', 'study-clock');
    clock.setAttribute('role', 'timer');
    clock.append(el('span', 'study-time'), el('small', null, under));
    ring.appendChild(clock);
    return ring;
  }

  function running(s) {
    const now = el('div', 'study-now');
    const paused = !s.since;
    now.append(el('h2', null, paused ? 'Paused' : 'Studying'), el('p', 'study-goal', s.goal),
      clockFace(paused ? 'paused' : s.planned ? 'left' : 'so far', paused));
    const lessons = el('a', 'btn btn-secondary', `Open my ${info(s.course).title} lessons`);
    lessons.href = `learn.html?c=${encodeURIComponent(s.course)}${demo ? '&demo' : ''}`;
    now.append(buttons(
      button(paused ? 'Carry on' : 'Pause', paused ? 'primary' : 'secondary', () => {
        const t = session();
        if (!t || t.phase !== 'work') { draw(); return; }
        const clock = studyClock(t, Date.now());
        keep(Object.assign(t, { ran: clock.ran, since: t.since ? null : Date.now() }));
        draw(true);
      }),
      button("I'm finished", paused ? 'secondary' : 'primary', finish), lessons),
      el('p', 'study-help', 'The timer carries on in the menu while you use other pages.'));
    box.appendChild(now);
  }

  /** Stops the clock and asks how it went. Less than half a minute isn't kept. */
  function finish() {
    const s = session();
    if (!s || s.phase !== 'work') { draw(); return; }
    const clock = studyClock(s, Date.now());
    if (clock.ran < 30000) {
      keep(null);
      draw(true);
      box.querySelector('h2').after(el('p', 'study-help', 'That was under half a minute, so it is not in your journal.'));
      return;
    }
    keep(Object.assign(s, { phase: 'review', ran: clock.ran, since: null, timeUp: clock.up }));
    draw(true);
  }

  const minutesOf = s => Math.min(STUDY_LIMIT, Math.max(1, Math.round(s.ran / 60000)));

  function review(s) {
    const minutes = minutesOf(s);
    box.append(el('h2', null, s.timeUp ? "Time's up. How did it go?" : 'How did it go?'), el('p', 'study-help', `${plural(minutes, 'minute')} on:`), el('p', 'study-goal', s.goal));
    const form = el('form');
    form.style.marginTop = '1rem';
    form.appendChild(choices('met', 'Did you do what you set out to do?', STUDY_MET.map(m => [m.id, `${m.emoji} ${m.label}`]), s.met));
    const area = name => { const t = el('textarea', 'check-input'); t.name = name; t.maxLength = STUDY_TEXT_MAX; t.value = s[name] || ''; return t; };
    form.append(field('What did you learn?', 'Try to say it from memory, without your notes.', area('learned')),
      field("What is still tricky, or what will you do next?", "You'll see this when you next study.", area('next')));
    const answers = () => { const d = new FormData(form); return { met: d.get('met') || '', learned: d.get('learned'), next: d.get('next') }; };
    // What they are writing is kept, so leaving the page or signing in again doesn't lose it.
    form.addEventListener('input', () => { const t = session(); if (t && t.phase === 'review') localStorage.setItem(STUDY_KEY, JSON.stringify(Object.assign(t, answers()))); });

    const bad = el('p', 'study-bad');
    bad.setAttribute('role', 'alert');
    const save = button('Save in my journal', 'primary');
    const row = buttons(save);
    const more = Math.min(STUDY_LIMIT, (s.planned || 0) + STUDY_EXTRA);
    if (s.timeUp && s.planned && more > s.planned) {
      row.appendChild(button(`Keep going for ${plural(more - s.planned, 'minute')}`, 'secondary', () => {
        readySound();
        keep(Object.assign(session() || s, answers(), { phase: 'work', planned: more, since: Date.now(), timeUp: false }));
        draw(true);
      }));
    }
    let sure = false;
    const drop = button("Don't save", 'secondary', () => {
      if (!sure) { sure = true; drop.textContent = 'Delete this session?'; return; }
      keep(null);
      draw(true);
    });
    row.appendChild(drop);
    form.addEventListener('change', () => { bad.textContent = ''; });
    form.append(bad, row, el('p', 'study-help', demo ? 'On the real site, your teacher can read your journal in the course sheet.' : 'Your teacher can read your journal in the course sheet.'));

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const a = answers();
      if (!a.met) { bad.textContent = 'Say whether you did what you set out to do.'; form.querySelector('[name="met"]').focus(); return; }
      bad.textContent = '';
      row.querySelectorAll('button').forEach(b => { b.disabled = true; });
      save.textContent = 'Saving…';
      try {
        const result = await api(Object.assign({ action: 'journal-add', course: s.course, goal: s.goal, minutes, planned: s.planned, started: s.started }, a));
        const now = session();
        if (now && now.started === s.started) keep(null);
        journal = result.journal;
        after = { minutes };
        showJournal();
        draw(true);
        say('Saved in your learning journal.');
      } catch (err) {
        if (!demo && /sign in/i.test(err.message)) { showSignIn(`${err.message} Your session is kept on this computer.`); return; }
        bad.textContent = err.message;
        row.querySelectorAll('button').forEach(b => { b.disabled = false; });
        save.textContent = 'Save in my journal';
      }
    });
    box.appendChild(form);
  }

  function breakOffer() {
    const minutes = studyBreak(after.minutes);
    const now = el('div', 'study-now');
    now.append(el('h2', null, 'Saved in your journal'), el('p', 'study-goal', 'Take a break before you do any more: stand up, move about or get a drink.'), buttons(
      button(`Take a ${minutes}-minute break`, 'primary', () => {
        after = null;
        readySound();
        const t = Date.now();
        keep({ email: me.toLowerCase(), phase: 'break', started: new Date(t).toISOString(), breakEnd: t + minutes * 60000, planned: minutes });
        draw(true);
      }),
      button('Study again now', 'secondary', () => { after = null; draw(true); })));
    box.appendChild(now);
  }

  function resting(s) {
    const over = studyClock(s, Date.now()).up;
    const now = el('div', 'study-now');
    now.appendChild(el('h2', null, over ? 'Your break is over' : 'Break'));
    if (!over) now.appendChild(clockFace('left'));
    now.append(buttons(button(over ? 'Study again' : "I'm ready to study", 'primary', () => { keep(null); draw(true); })));
    box.appendChild(now);
  }

  /* ── The clock ── */

  const title = document.title;
  let restedOut = '';
  function tick() {
    if (mineBox.hidden) return;
    const s = session();
    if (stateOf(s) !== drawn) { after = null; draw(); return; } // changed in another tab
    if (!s || s.phase === 'review') { document.title = title; return; }
    const clock = studyClock(s, Date.now());
    if (s.phase === 'work' && clock.up) {
      finish();
      chime();
      say("Time's up. How did it go?");
      return;
    }
    if (s.phase === 'break' && clock.up) {
      document.title = 'Break over · CSTeach';
      if (restedOut !== s.started) { restedOut = s.started; draw(true); chime(); say('Your break is over.'); }
      return;
    }
    document.title = `${clock.text} · ${s.phase === 'break' ? 'Break' : 'Study'}`;
    const time = box.querySelector('.study-time');
    if (time) time.textContent = clock.text;
    const left = box.querySelector('.study-left');
    if (left) left.style.strokeDashoffset = RING * (1 - clock.ms / ((s.planned || STUDY_LIMIT) * 60000));
  }
  setInterval(tick, 500);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || mineBox.hidden) return;
    if (!demo && !currentToken()) showSignIn('Your sign-in has run out. Please sign in again. Your session is kept on this computer.');
    else tick();
  });

  function say(text) { byId('studySay').textContent = text; }

  // Browsers only allow sound after a click, so it is made ready when they press Start.
  let audio = null;
  function readySound() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
    } catch (err) { audio = null; }
  }
  function chime() {
    if (!audio || localStorage.getItem(QUIET_KEY)) return;
    [523, 659, 784].forEach((pitch, i) => {
      const note = audio.createOscillator(), volume = audio.createGain(), at = audio.currentTime + i * 0.25;
      note.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.2, at + 0.03);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.8);
      note.connect(volume).connect(audio.destination);
      note.start(at);
      note.stop(at + 0.85);
    });
  }

  // Demo only: nobody wants to wait 25 minutes to see what happens.
  byId('skip').addEventListener('click', () => {
    const s = session();
    if (!s) return;
    readySound();
    if (s.phase === 'break') s.breakEnd = Date.now() + 5000;
    else Object.assign(s, { ran: (s.planned || STUDY_LIMIT) * 60000 - 5000, since: Date.now() });
    keep(s);
    draw();
  });

  /* ── The journal ── */

  let all = false;
  function showJournal() {
    const { entries, week } = journal, list = byId('journalList');
    const hours = Math.floor(week.minutes / 60), rest = week.minutes % 60;
    const time = [hours ? plural(hours, 'hour') : '', rest || !hours ? plural(rest, 'minute') : ''].filter(Boolean).join(' ');
    byId('journalTotal').textContent = !entries.length ? 'Your study sessions will be listed here, with what you learned in each one.'
      : week.sessions ? `This week: ${plural(week.sessions, 'session')}, ${time}.` : 'No study sessions yet this week.';
    list.innerHTML = '';
    entries.slice(0, all ? entries.length : SHOWN).forEach(e => {
      const card = el('article', 'card journal-entry'), top = el('div', 'journal-top');
      const day = e.started ? new Date(e.started).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
      const met = STUDY_MET.find(m => m.id === e.met);
      [day, plural(e.minutes, 'minute'), e.course && `${info(e.course).emoji || ''} ${info(e.course).title}`.trim(), met && `Goal met: ${met.emoji} ${met.label}`]
        .filter(Boolean).forEach(text => top.appendChild(el('span', null, text)));
      card.append(top, el('h3', null, e.goal));
      [['Learned', e.learned], ['Next', e.next]].forEach(([name, text]) => {
        if (!text) return;
        const p = el('p');
        p.append(el('b', null, name + ': '), text);
        card.appendChild(p);
      });
      list.appendChild(card);
    });
    if (!all && entries.length > SHOWN) list.appendChild(Object.assign(button(`Show all ${entries.length} sessions`, 'secondary', () => { all = true; showJournal(); }), { className: 'btn btn-secondary journal-more' }));
  }

  load();
})();
