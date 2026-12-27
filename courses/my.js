// Student dashboard: courses/my.html
// Lists every course the signed-in student has in the Access sheet, with their progress,
// and lets them type a course code (from the Codes sheet) to add another course.
(async function () {
  const page = document.getElementById('page');
  const DEMO_KEY = 'csteach-demo-codes';
  const DEMO_EMAIL = 'demo.student@example.org';

  // Same sign-in token as the lessons page, so signing in on one signs in on both.
  function getToken() { return currentToken(); } // courses.js: a session or Google token

  let config, hub;
  try {
    config = await loadJSON('data/vle-config.json');
    hub = await loadHub('');
  } catch (err) { showLoadError(page, 'courses/data', err); return; }
  const hubCourses = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []);
  const info = id => hubCourses.find(c => c.id === id) || { id, title: id.charAt(0).toUpperCase() + id.slice(1), emoji: '📘' };

  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');

  const signInBox = document.getElementById('signIn');
  const mineBox = document.getElementById('mine');
  const loadingBox = document.getElementById('loading');
  const list = document.getElementById('courseList');
  const codeMsg = document.getElementById('codeMsg');

  /* ── Talking to the sheet (or the demo) ── */

  async function api(body) {
    if (demo) return demoApi(body);
    const token = getToken();
    if (!token) throw new Error('Your sign-in has expired. Please sign in again.');
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // a "simple" request, so no CORS preflight
      body: JSON.stringify(Object.assign({ token }, body))
    });
    const result = await response.json();
    keepSession(result);
    if (!result.ok) throw new Error(result.error || 'Something went wrong.');
    return result;
  }

  // The demo student has Higher; the code AH-DEMO-2026 adds Advanced Higher.
  let demoLessons = null;
  async function demoApi(body) {
    if (!demoLessons) {
      demoLessons = [];
      for (const c of hubCourses.filter(c => c.data)) {
        demoLessons.push(...demoFocus(lessonRows(await loadJSON(c.data), new URL('../', location.href).href)));
      }
      demoLessons.push(demoReviewExtra(new URL('../', location.href).href));
    }
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}');
    const codes = [{ code: 'AH-DEMO-2026', course: 'ah', units: '', groups: '', email: DEMO_EMAIL, used_by: saved.used ? DEMO_EMAIL : '' }];
    const access = [{ email: DEMO_EMAIL, course: 'higher', units: 'all' }];
    if (saved.used) access.push({ email: DEMO_EMAIL, course: 'ah', units: 'all' });
    const data = () => ({ access, lessons: demoLessons, checks: [], progress: demoSaved('higher').progress.concat(demoSaved('ah').progress),
      activity: demoSaved('higher').activity.concat(demoSaved('ah').activity) });
    await new Promise(resolve => setTimeout(resolve, 400)); // feel like a real request
    if (body.action === 'streak-answer') return Streak.demo(DEMO_EMAIL, data().progress, body, '');
    if (body.action === 'evaluate') {
      const made = evaluationRow(DEMO_EMAIL, body.course, body, demoMyMarks(access.map(a => a.course)));
      if (!made.ok) throw new Error(made.error);
      localStorage.setItem(DEMO_EVALUATIONS_KEY, JSON.stringify(demoStudentEvaluations().concat(Object.assign(made.row, { time: new Date().toISOString() }))));
      const marks = demoMyMarks(access.map(a => a.course));
      const saved = { ok: true, email: DEMO_EMAIL, notifications: openReviewCount(DEMO_EMAIL, data()) + evaluationsToDo(marks), marks };
      keepSession(saved);
      return saved;
    }
    if (body.action === 'redeem') {
      const result = redeemCode(DEMO_EMAIL, body.code, codes);
      if (!result.ok) throw new Error(result.error);
      if (!result.already) {
        access.push(result.access);
        localStorage.setItem(DEMO_KEY, JSON.stringify({ used: true }));
      }
      return { ok: true, email: DEMO_EMAIL, course: result.course, already: result.already, courses: myCourses(DEMO_EMAIL, data()) };
    }
    const marks = demoMyMarks(access.map(a => a.course));
    const reply = { ok: true, email: DEMO_EMAIL, notifications: openReviewCount(DEMO_EMAIL, data()) + evaluationsToDo(marks), courses: myCourses(DEMO_EMAIL, data()), marks, streak: await Streak.demo(DEMO_EMAIL, data().progress, body, '') };
    keepSession(reply);
    return reply;
  }

  /* ── Sign in ── */

  function showSignIn(message) {
    mineBox.hidden = true;
    loadingBox.hidden = true;
    signInBox.hidden = false;
    document.getElementById('signInMsg').textContent = message || '';
    document.getElementById('notSetUp').hidden = configured;
    document.getElementById('googleButton').hidden = !configured;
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
      window.google.accounts.id.renderButton(document.getElementById('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }

  // A tab left open after the sign-in runs out says so, instead of looking signed in.
  function checkStillSignedIn() {
    if (demo || mineBox.hidden || getToken()) return;
    mineBox.hidden = true;
    showSignIn('Your sign-in has run out. Please sign in again.');
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkStillSignedIn(); });
  window.addEventListener('focus', checkStillSignedIn);
  setInterval(checkStillSignedIn, 60000);

  document.getElementById('demoButton').addEventListener('click', () => { demo = true; load(); });
  document.getElementById('signOut').addEventListener('click', () => {
    forgetSignIn();
    if (window.google && googleReady) window.google.accounts.id.disableAutoSelect();
    demo = false;
    showSignIn('You have signed out.');
  });
  document.getElementById('resetDemo').addEventListener('click', () => {
    localStorage.removeItem(DEMO_KEY);
    localStorage.removeItem(DEMO_EVALUATIONS_KEY);
    load();
  });

  /* ── Courses ── */

  async function load() {
    if (!demo && !getToken()) { showSignIn(); return; }
    signInBox.hidden = true;
    mineBox.hidden = true;
    loadingBox.hidden = false;
    document.getElementById('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading your courses from the course sheet…';
    try {
      show(await api({ action: 'mycourses' }));
    } catch (err) {
      forgetSignIn();
      showSignIn(err.message);
    } finally {
      loadingBox.hidden = true;
    }
  }

  function showStreak(streak) {
    Streak.render(document.getElementById('streak'), streak, {
      send: api,
      demoTools: demo ? async gap => { Streak.demoMiss(gap); showStreak((await api({ action: 'mycourses' })).streak); } : null
    });
  }

  // Marks the teacher has released, by course. Only ever this student's own.
  const marksBox = document.getElementById('marks');
  function showMarks(marks) {
    marksBox.innerHTML = '';
    marksBox.hidden = marks !== null && !marks.length;
    if (marksBox.hidden) return;
    marksBox.appendChild(el('h2', null, 'My marks'));
    if (marks === null) { marksBox.appendChild(el('p', 'no-items', "Your marks couldn't be loaded. Reload the page to try again.")); return; }
    const byCourse = new Map();
    marks.forEach(m => byCourse.set(m.course, (byCourse.get(m.course) || []).concat(m)));
    byCourse.forEach((list, id) => {
      const about = info(id);
      const card = el('div', 'card my-marks-course');
      card.appendChild(el('h3', null, `${about.emoji || '📘'} ${about.title}`));
      const rows = el('ul');
      list.forEach(m => {
        const row = el('li');
        const what = el('span', 'my-mark-task', m.task);
        const under = el('span', 'my-mark-sub');
        const when = m.date && !isNaN(new Date(m.date)) ? new Date(m.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
        const label = unit => { under.textContent = [m.source, unit, when].filter(Boolean).join(' · '); };
        label('');
        // The unit's name is in the course file, when there is one.
        if (m.unit && about.data) loadJSON(about.data).then(file => label((file.units.find(u => u.id === m.unit) || {}).title || '')).catch(() => {});
        what.appendChild(under);
        row.append(what, el('span', 'my-mark-score', `${m.mark} / ${m.max}`), el('span', 'my-mark-pct', `${m.percent}%`));
        rows.appendChild(row);
        if (m.key) rows.appendChild(evaluationRowFor(m));
      });
      card.appendChild(rows);
      marksBox.appendChild(card);
    });
  }

  // After a check test the student looks back at it and sets their own learning targets, under the mark.
  let openEvaluation = params.get('evaluate') || '';
  const drafts = {}; // half-written ones, so signing in again on this page doesn't lose them
  function evaluationRowFor(m) {
    const id = m.course + '|' + m.key;
    const row = el('li', 'my-evaluation');
    const start = () => { row.innerHTML = ''; row.appendChild(evaluationForm(m, () => { rest(); row.querySelector('button').focus(); })); row.querySelector('textarea').focus(); };
    const rest = () => {
      row.innerHTML = '';
      if (m.evaluation) row.appendChild(evaluationSummary(m.evaluation));
      else row.appendChild(el('p', 'evaluation-ask', '🎯 Look back at this test and set your own learning targets.'));
      const button = el('button', 'btn ' + (m.evaluation ? 'btn-secondary' : 'btn-primary'), m.evaluation ? 'Change my targets' : 'Set my targets');
      button.type = 'button';
      button.setAttribute('aria-label', `${button.textContent}: ${m.task}`);
      button.addEventListener('click', start);
      row.appendChild(button);
    };
    rest();
    if (drafts[id]) row.replaceChildren(evaluationForm(m, () => rest()));
    if (openEvaluation === id) { // from the notifications page
      openEvaluation = '';
      setTimeout(() => { if (!m.evaluation) start(); row.previousElementSibling.scrollIntoView({ block: 'start' }); }, 50);
    }
    return row;
  }

  function evaluationForm(m, onCancel) {
    const draftId = m.course + '|' + m.key;
    const was = drafts[draftId] || m.evaluation || { targets: [] };
    const form = el('form', 'evaluation-form');
    form.noValidate = true;
    const id = name => 'evaluation-' + name;
    const answers = EVALUATION_QUESTIONS.map(q => {
      const label = el('label', 'evaluation-q', q.label);
      label.htmlFor = id(q.id);
      const box = el('textarea', 'check-input review-input');
      box.id = id(q.id); box.rows = 2; box.maxLength = 600; box.placeholder = q.example; box.value = was[q.id] || '';
      form.append(label, box);
      return { q, box };
    });
    const group = el('fieldset', 'evaluation-set');
    group.appendChild(el('legend', 'evaluation-q', 'My learning targets'));
    group.appendChild(el('p', 'evaluation-help', 'Write one to three. Start with "I can…", so you will know when you have met it.'));
    const targets = [0, 1, 2].map(i => {
      const box = el('input', 'check-input review-input');
      box.maxLength = 200; box.value = was.targets[i] || '';
      box.placeholder = i ? 'Another target (optional)' : 'e.g. I can convert a negative number to 8-bit two\'s complement';
      box.setAttribute('aria-label', `Target ${i + 1}${i ? ' (optional)' : ''}`);
      group.appendChild(box);
      return box;
    });
    const msg = el('p', 'review-error');
    msg.setAttribute('role', 'alert');
    const save = el('button', 'btn btn-primary', 'Save my targets');
    save.type = 'submit';
    const cancel = el('button', 'btn btn-secondary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => { delete drafts[draftId]; onCancel(); });
    const buttons = el('div', 'evaluation-buttons');
    buttons.append(save, cancel);
    form.append(group, el('p', 'evaluation-help', 'Your teacher can read this.'), msg, buttons);
    const written = () => {
      const draft = { targets: targets.map(t => t.value) };
      answers.forEach(a => { draft[a.q.id] = a.box.value; });
      return draft;
    };
    form.addEventListener('input', () => { drafts[draftId] = written(); msg.textContent = ''; });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      save.disabled = cancel.disabled = true;
      save.textContent = 'Saving…';
      msg.textContent = '';
      try {
        const result = await api(Object.assign({ action: 'evaluate', course: m.course, key: m.key }, written()));
        delete drafts[draftId];
        showMarks(result.marks);
        marksBox.querySelector('h2').scrollIntoView({ block: 'start' });
      } catch (err) {
        // What was written stays in the boxes, even if the sign-in has run out.
        msg.textContent = err.message;
        save.disabled = cancel.disabled = false;
        save.textContent = 'Save my targets';
      }
    });
    return form;
  }

  function show(result, added) {
    mineBox.hidden = false;
    if ('marks' in result) showMarks(result.marks);
    if ('streak' in result) showStreak(result.streak);
    document.getElementById('who').textContent = demo ? 'Demo student (saved in this browser only)' : `Signed in as ${result.email}`;
    document.getElementById('resetDemo').hidden = !demo;
    document.getElementById('demoBanner').hidden = !demo;
    list.innerHTML = '';
    if (!result.courses.length) {
      list.appendChild(el('p', 'no-items', "You haven't been given any courses yet. Ask your teacher, or add one with a code below."));
      return;
    }
    const demoParam = demo ? '&demo' : '';
    result.courses.forEach(c => {
      const about = info(c.course);
      const card = el('a', 'card my-course' + (c.course === added ? ' just-added' : ''));
      card.href = `learn.html?c=${encodeURIComponent(c.course)}${demoParam}`;
      const top = el('div', 'my-course-top');
      top.append(el('span', 'my-course-emoji', about.emoji || '📘'), el('span', 'my-course-title', about.title));
      if (c.course === added) top.appendChild(el('span', 'my-course-new', 'Just added'));
      card.appendChild(top);
      const pct = c.total ? Math.round(100 * c.done / c.total) : 0;
      const bar = el('div', 'progress');
      const fill = el('div', 'progress-fill');
      fill.style.width = pct + '%';
      bar.appendChild(fill);
      card.appendChild(bar);
      const parts = [`${c.done} of ${c.total} steps`, `${c.units} unit${c.units === 1 ? '' : 's'}`];
      if (c.badges) parts.push(`🏅 ${c.badges} badge${c.badges === 1 ? '' : 's'}`);
      card.appendChild(el('p', 'progress-label', parts.join(' · ')));
      if (c.reviews) card.appendChild(el('p', 'my-course-review', `📝 Your teacher has asked you to review ${c.reviews === 1 ? 'a step' : c.reviews + ' steps'}`));
      card.appendChild(el('span', 'my-course-go', c.done ? 'Carry on →' : 'Start →'));
      list.appendChild(card);
    });
  }

  document.getElementById('codeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const input = document.getElementById('codeInput');
    const button = document.getElementById('codeButton');
    if (!input.value.trim()) { input.focus(); return; }
    button.disabled = true;
    button.textContent = 'Checking…';
    codeMsg.className = 'code-msg';
    codeMsg.textContent = '';
    try {
      const result = await api({ action: 'redeem', code: input.value });
      const title = info(result.course).title;
      show(result, result.course);
      codeMsg.className = 'code-msg good';
      codeMsg.textContent = result.already ? `You already have ${title}.` : `${title} has been added to your courses.`;
      input.value = '';
    } catch (err) {
      if (!demo && /sign in/i.test(err.message)) { forgetSignIn(); showSignIn(err.message); return; }
      codeMsg.className = 'code-msg bad';
      codeMsg.textContent = err.message;
    } finally {
      button.disabled = false;
      button.textContent = 'Add course';
    }
  });

  load();
})();
