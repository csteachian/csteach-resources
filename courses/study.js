// Study: courses/study.html
// A study timer. The session going on now is kept in this browser, and the menu saves it as part of the student's
// activity when it ends, on whatever page they are (readStudy to saveStudy in courses.js, showStudy in sidebar.js).
// This page starts, pauses and stops it, and offers a break.
(async function () {
  const page = document.getElementById('page');
  const QUIET_KEY = 'csteach-study-quiet';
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

  let me = '', courses = [];

  // The timer needs only the student's courses, which the menu usually knows already.
  async function load() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    signInBox.hidden = true;
    mineBox.hidden = true;
    try {
      if (demo) {
        // The menu runs the timer, and it goes by the address.
        if (!params.has('demo')) { location.replace('study.html?demo'); return; }
        me = DEMO_STUDENT;
        courses = JSON.parse(localStorage.getItem('csteach-demo-codes') || '{}').used ? ['higher', 'ah'] : ['higher'];
      } else {
        me = signedInUser().email;
        const saved = savedMyCourses(me);
        if (saved && saved.ids.length) courses = saved.ids;
        else {
          loadingBox.hidden = false;
          const mine = await askSheet(config, { action: 'mycourses' });
          rememberMyCourses(mine);
          courses = mine.courses.map(c => c.course);
        }
      }
      mineBox.hidden = false;
      byId('who').textContent = demo ? 'Demo student (saved in this browser only)' : `Signed in as ${me}`;
      byId('demoBanner').hidden = !demo;
      draw();
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(err.message);
    } finally {
      loadingBox.hidden = true;
    }
  }

  /* ── The session ── */

  let drawn = null; // what the box shows now, so it is only drawn again when that changes
  const session = () => readStudy(me);
  const stateOf = s => (s ? [s.phase, s.started, s.since, s.error, s.phase === 'break' && studyClock(s).up].join('|') : 'new');

  function draw(focus) {
    const s = session();
    drawn = stateOf(s);
    box.innerHTML = '';
    ({ work: running, save: saving, saved, break: resting }[s ? s.phase : ''] || setup)(s);
    byId('skip').hidden = !s || !/work|break/.test(s.phase);
    tick();
    const heading = box.querySelector('h2');
    if (focus && heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' }); }
  }

  /** Changes the session, then shows it. */
  function change(s) { writeStudy(s); draw(true); }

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

  function setup() {
    box.appendChild(el('h2', null, 'Start a study session'));
    if (!courses.length) { box.appendChild(el('p', 'no-items', "Study sessions are for students on a course. You haven't been given one yet.")); return; }
    const form = el('form');
    form.setAttribute('autocomplete', 'off');

    const lengths = el('fieldset'), choices = el('div', 'study-choices');
    lengths.appendChild(el('legend', 'study-label', 'How long for?'));
    STUDY_LENGTHS.forEach(n => {
      const label = el('label'), input = el('input');
      Object.assign(input, { type: 'radio', name: 'length', value: String(n), checked: n === STUDY_USUAL });
      label.append(input, `${n} minutes`);
      choices.appendChild(label);
    });
    lengths.appendChild(choices);

    const item = el('input', 'check-input');
    item.maxLength = 100;
    item.placeholder = 'e.g. Floating point questions';
    const course = el('select', 'check-input');
    courses.forEach(id => { const o = el('option', null, info(id).title); o.value = id; course.appendChild(o); });

    const sound = el('input');
    sound.type = 'checkbox';
    sound.checked = !localStorage.getItem(QUIET_KEY);
    sound.addEventListener('change', () => { if (sound.checked) localStorage.removeItem(QUIET_KEY); else localStorage.setItem(QUIET_KEY, 'yes'); });
    const soundLabel = el('label', 'study-sound');
    soundLabel.append(sound, 'Play a sound when the time is up, if this page is open');

    form.append(lengths, field('What are you studying?', '(optional)', item));
    if (courses.length > 1) form.appendChild(field('Course', '', course));
    form.append(soundLabel, buttons(button('Start studying', 'primary')),
      el('p', 'study-help', 'You can pause or stop early. Afterwards you can take a short break, then study again. Your teacher can see your study sessions in the course sheet.'));
    form.addEventListener('submit', e => {
      e.preventDefault();
      readySound();
      const now = Date.now();
      change({ email: me.toLowerCase(), phase: 'work', item: item.value.trim(), course: course.value, planned: Number(new FormData(form).get('length')), started: new Date(now).toISOString(), ran: 0, since: now });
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

  /** Everything after the form is centred: a heading, then whatever is given. */
  function panel(heading, ...parts) {
    const now = el('div', 'study-now');
    now.append(el('h2', null, heading), ...parts.filter(Boolean));
    box.appendChild(now);
  }

  function running(s) {
    const paused = !s.since;
    const lessons = el('a', 'btn btn-secondary', `Open my ${info(s.course).title} lessons`);
    lessons.href = `learn.html?c=${encodeURIComponent(s.course)}${demo ? '&demo' : ''}`;
    // Each button looks at the session again first, as another tab may have changed it.
    const ifWorking = act => () => { const t = session(); if (t && t.phase === 'work') act(t); draw(true); };
    panel(paused ? 'Paused' : 'Studying', s.item && el('p', 'study-goal', s.item), clockFace(paused ? 'paused' : 'left', paused),
      buttons(
        button(paused ? 'Carry on' : 'Pause', paused ? 'primary' : 'secondary', ifWorking(t => writeStudy(Object.assign(t, { ran: studyClock(t).ran, since: t.since ? null : Date.now() })))),
        button("I'm finished", paused ? 'secondary' : 'primary', ifWorking(t => {
          stopStudy(t);
          if (!session()) say('That was under half a minute, so it is not in your activity.');
        })), lessons),
      el('p', 'study-help', 'The timer carries on in the menu while you use other pages.'));
  }

  function saving(s) {
    if (!s.error) { panel(s.timeUp ? "Time's up" : 'Well done', el('p', 'study-goal', 'Adding this to your activity…')); return; }
    panel('This session is not saved yet', el('p', 'study-goal', s.error), buttons(
      button('Try again', 'primary', () => change(Object.assign(session() || s, { tried: 0, error: '' }))),
      button("Don't save it", 'secondary', () => change(null))),
      el('p', 'study-help', `Your ${plural(s.minutes, 'minute')} of study are kept on this computer until then.`));
  }

  function saved(s) {
    const minutes = studyBreak(s.minutes);
    const map = el('a', 'btn btn-secondary', 'See my activity');
    map.href = `my.html${demo ? '?demo' : ''}#activity`;
    panel(s.timeUp ? "Time's up" : 'Well done', el('p', 'study-goal', `${plural(s.minutes, 'minute')} of study added to your activity.`), buttons(
      button(`Take a ${minutes}-minute break`, 'primary', () => {
        readySound();
        const now = Date.now();
        change({ email: me.toLowerCase(), phase: 'break', started: new Date(now).toISOString(), breakEnd: now + minutes * 60000, planned: minutes });
      }),
      button('Study again now', 'secondary', () => change(null)), map));
  }

  function resting(s) {
    const over = studyClock(s).up;
    panel(over ? 'Your break is over' : 'Break', over ? null : clockFace('left'),
      buttons(button(over ? 'Study again' : "I'm ready to study", 'primary', () => change(null))));
  }

  /* ── The clock ── */

  const title = document.title;
  let rung = ''; // the session or break whose end has been announced
  function tick() {
    if (mineBox.hidden) return;
    const s = session();
    if (stateOf(s) !== drawn) { draw(true); return; } // it ended, was saved, or changed in another tab
    const up = s && (s.phase === 'break' ? studyClock(s).up : s.phase !== 'work' && s.timeUp);
    if (up && rung !== s.started) { rung = s.started; chime(); say(s.phase === 'break' ? 'Your break is over.' : "Time's up."); }
    if (!s || !/work|break/.test(s.phase) || up) { document.title = up ? `${s.phase === 'break' ? 'Break over' : "Time's up"} · CSTeach` : title; return; }
    const clock = studyClock(s);
    document.title = `${clock.text} · ${s.phase === 'break' ? 'Break' : 'Study'}`;
    box.querySelector('.study-time').textContent = clock.text;
    box.querySelector('.study-left').style.strokeDashoffset = RING * (1 - clock.ms / (s.planned * 60000));
  }
  setInterval(tick, 500);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || mineBox.hidden) return;
    if (!demo && !currentToken()) showSignIn('Your sign-in has run out. Please sign in again. Your study session is kept on this computer.');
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
    else Object.assign(s, { ran: s.planned * 60000 - 5000, since: Date.now() });
    change(s);
  });

  load();
})();
