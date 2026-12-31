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
    const data = () => ({ access, lessons: demoLessons, checks: [], quizzes: DEMO_QUIZZES, marks: demoStudentMarks(),
      badges: demoSaved('higher').badges.concat(demoSaved('ah').badges), progress: demoSaved('higher').progress.concat(demoSaved('ah').progress),
      activity: demoSaved('higher').activity.concat(demoSaved('ah').activity) });
    await new Promise(resolve => setTimeout(resolve, 400)); // feel like a real request
    if (body.action === 'streak-answer') return Streak.demo(DEMO_EMAIL, body, '');
    if (body.action === 'recall') return Recall.demo(DEMO_EMAIL, data(), body, '');
    if (body.action === 'reflect') {
      const made = reflectionRow(DEMO_EMAIL, body.course, body, demoMyMarks(access.map(a => a.course)));
      if (!made.ok) throw new Error(made.error);
      const others = demoStudentReflections().filter(r => r.course !== made.row.course || taskKey(r) !== taskKey(made.row));
      localStorage.setItem(DEMO_REFLECTIONS_KEY, JSON.stringify(others.concat(Object.assign(made.row, { time: new Date().toISOString() }))));
      const marks = demoMyMarks(access.map(a => a.course));
      const saved = { ok: true, email: DEMO_EMAIL, notifications: openReviewCount(DEMO_EMAIL, data()) + reflectionsToDo(marks) + demoCodeToDo() + demoGrowthToDo(), marks };
      keepSession(saved);
      return saved;
    }
    if (body.action === 'hide-mark') {
      const ids = access.map(a => a.course);
      const made = hideMark(body.course, body, demoMyMarks(ids));
      if (!made.ok) throw new Error(made.error);
      const others = JSON.parse(localStorage.getItem(DEMO_HIDDEN_KEY) || '[]').filter(id => id !== body.id);
      localStorage.setItem(DEMO_HIDDEN_KEY, JSON.stringify(made.hidden ? others.concat(body.id) : others));
      return { ok: true, email: DEMO_EMAIL, marks: demoMyMarks(ids) };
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
    const reply = { ok: true, email: DEMO_EMAIL, notifications: openReviewCount(DEMO_EMAIL, data()) + reflectionsToDo(marks) + demoCodeToDo() + demoGrowthToDo(), courses: myCourses(DEMO_EMAIL, data()), passes: unitPassesOf(DEMO_EMAIL, DEMO_UNIT_PASSES), projects: myProjects(DEMO_EMAIL, demoProject()), marks, streak: await Streak.demo(DEMO_EMAIL, body, ''), recall: await Recall.demo(DEMO_EMAIL, data(), body, '') };
    keepSession(reply);
    return reply;
  }

  /* ── Sign in ── */

  function showSignIn(message) {
    if (document.querySelector('#viewer.show')) closeViewer();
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
  document.getElementById('resetDemo').addEventListener('click', () => {
    localStorage.removeItem(DEMO_KEY);
    Streak.demoReset();
    localStorage.removeItem(DEMO_REFLECTIONS_KEY);
    localStorage.removeItem(DEMO_HIDDEN_KEY);
    Recall.demoReset();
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
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(err.message);
    } finally {
      loadingBox.hidden = true;
    }
  }

  function showStreak(streak) {
    Streak.render(document.getElementById('streak'), streak, {
      send: api,
      activity: document.getElementById('activity'),
      demoTools: demo ? async change => { Streak.demoChange(change); showStreak((await api({ action: 'mycourses' })).streak); } : null
    });
  }

  function showRecall(recall) {
    Recall.render(document.getElementById('recall'), recall, {
      send: api,
      lesson: from => `learn.html?c=${encodeURIComponent(from.course)}${demo ? '&demo' : ''}#${encodeURIComponent(from.unit)}`,
      courseTitle: id => info(id).title,
      demoTools: demo ? async () => { Recall.demoNextWeek(); showRecall((await api({ action: 'mycourses' })).recall); } : null
    });
  }

  // My project, when the teacher has switched it on for one of their courses.
  function showProjects(projects) {
    const box = document.getElementById('projects');
    box.innerHTML = '';
    box.hidden = !projects.length;
    projects.forEach(p => {
      const bar = el('section', 'recall recall-bar');
      bar.setAttribute('aria-label', 'My project');
      const icon = el('span', 'recall-icon', '🚀');
      icon.setAttribute('aria-hidden', 'true');
      const words = el('div', 'recall-words');
      const uses = p.focus.filter(id => id !== 'project').map(id => PROJECT_FOCUS.find(f => f.id === id).title);
      words.append(el('b', null, p.title || 'My project'), el('span', null, p.unseen ? '💬 Your teacher has written to you.'
        : p.started ? [p.stage && `Stage: ${p.stage}`].concat(uses).filter(Boolean).join(' · ') : 'A few weeks that follow your plan. Choose how you’ll use them.'));
      const go = el('a', 'btn btn-primary', p.started ? 'Open' : 'Start');
      go.href = `project.html?${demo ? 'demo&' : ''}c=${encodeURIComponent(p.course)}`;
      go.setAttribute('aria-label', `${go.textContent} my project`);
      bar.append(icon, words, go);
      box.appendChild(bar);
    });
  }

  // Official units the teacher has confirmed as passed. They stay after the student moves on from the course.
  function showPasses(passes) {
    const box = document.getElementById('passes');
    box.innerHTML = '';
    box.hidden = !passes.length;
    if (box.hidden) return;
    box.appendChild(el('h2', null, 'My unit passes'));
    const list = el('ul', 'pass-list');
    passes.forEach(p => {
      const item = el('li', 'card official passed');
      const icon = el('span', 'pass-icon', '🎓');
      icon.setAttribute('aria-hidden', 'true');
      const text = el('div');
      text.append(el('h3', null, p.title), el('p', 'official-sum', `Unit passed · ${p.level} · ${longDay(p.passed)}`));
      item.append(icon, text);
      list.appendChild(item);
    });
    box.appendChild(list);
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
      const rows = el('ul'), put = el('ul');
      list.forEach(m => {
        const hidden = m.hidden && markFinished(m);
        const to = hidden ? put : rows;
        if (m.key && openReflection === m.course + '|' + m.key) { openReflection = ''; setTimeout(() => openSheet(m), 0); }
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
        to.appendChild(row);
        // Hide appears once they have finished with it. A sheet whose script is older sends no id, and can't save it.
        const slot = el('li', 'my-hide');
        const offer = () => { slot.innerHTML = ''; if (m.id && markFinished(m)) slot.appendChild(hideButton(m, hidden)); };
        offer();
        if (m.key) to.appendChild(reflectionRowFor(m, offer));
        to.appendChild(slot);
      });
      if (rows.children.length) card.appendChild(rows);
      const count = list.filter(m => m.hidden && markFinished(m)).length;
      if (count) {
        const box = el('details', 'my-hidden');
        box.open = hiddenOpen.has(id);
        box.addEventListener('toggle', () => { if (box.open) hiddenOpen.add(id); else hiddenOpen.delete(id); });
        box.append(el('summary', null, `Hidden marks (${count})`), put);
        card.appendChild(box);
      }
      marksBox.appendChild(card);
    });
  }

  const hiddenOpen = new Set(); // courses whose hidden marks are open, for when the page is redrawn

  /** Hides a mark the student has finished with, or shows it again. It is saved in the sheet, so it is the same on every computer. */
  function hideButton(m, hidden) {
    const box = el('span', 'my-hide-box');
    const button = el('button', 'btn btn-secondary', hidden ? 'Show again' : 'Hide');
    button.type = 'button';
    button.setAttribute('aria-label', `${button.textContent}: ${m.task}`);
    const error = el('span', 'tick-state bad');
    error.setAttribute('role', 'alert');
    button.addEventListener('click', async () => {
      const who = signedInAs, was = button.textContent;
      button.disabled = true;
      button.textContent = hidden ? 'Showing…' : 'Hiding…';
      error.textContent = '';
      try {
        const saving = tickQueue.then(() => api({ action: 'hide-mark', course: m.course, id: m.id, hidden: !hidden }));
        tickQueue = saving.catch(() => {}); // after any ticks still on their way
        const result = await saving;
        if (sheet || signedInAs !== who) return;
        showMarks(result.marks);
        const note = Object.assign(el('p', 'reflect-sent', hidden ? `${m.task} is back in your marks.` : `${m.task} is hidden. It is under Hidden marks if you need it again.`), { tabIndex: -1 });
        marksBox.querySelector('h2').after(note);
        note.focus({ preventScroll: true });
        note.scrollIntoView({ block: 'nearest' });
      } catch (err) {
        button.disabled = false;
        button.textContent = was;
        error.textContent = Reflection.trouble(err);
      }
    });
    box.append(button, error);
    return box;
  }

  // After a check test the student fills in a reflection sheet (reflect.js). It takes the place of the
  // rest of the page while it is open, and stays open if they have to sign in again.
  const reflectBox = document.getElementById('reflection');
  let openReflection = params.get('reflect') || ''; // from the notifications page
  let sheet = null; // { id, email, dirty() } while one is open

  const saveReflection = (m, answers, finish) => api({ action: 'reflect', course: m.course, key: m.key, answers, finish });

  const changeAction = (m, change) => api(Object.assign({ action: 'reflect', course: m.course, key: m.key }, change));
  const reviewDrafts = {}; // half-written reviews, so ticking an action or signing in again doesn't lose them
  // Ticks on their way to the sheet, by action, sent one at a time so a student can tick several in a row.
  const ticking = new Map();
  let tickQueue = Promise.resolve();
  let showReview = params.get('action') || ''; // from the notifications page

  /** onTick is called when a tick has been saved or put back. */
  function reflectionRowFor(m, onTick) {
    const row = el('li', 'my-reflection');
    if (showReview === m.course + '|' + m.key) { showReview = ''; setTimeout(() => row.scrollIntoView({ block: 'start' }), 50); }
    const r = m.reflection;
    if (r && r.done) {
      row.appendChild(el('p', 'reflect-heading', 'My action plan'));
      const saved = (result, note) => {
        showMarks(result.marks);
        marksBox.querySelector('h2').after(Object.assign(el('p', 'reflect-sent', note), { role: 'status' }));
        marksBox.scrollIntoView({ block: 'start' });
      };
      questionsFor('student', r).forEach(q => {
        const { what, when } = q, asked = q.replies[q.replies.length - 1].asked;
        const id = [m.course, m.key, what, when, asked].join('|');
        const draft = reviewDrafts[id] = reviewDrafts[id] || {};
        row.appendChild(Reflection.answerForm(q, draft, async answer => {
          const result = await changeAction(m, { answer: Object.assign({ what, when, asked }, answer) });
          delete reviewDrafts[id];
          saved(result, answer.rating <= 2 ? 'Saved. Your teacher will see that you are still unsure.' : 'Saved. Your teacher can see your answer.');
        }));
      });
      dueActions(r).forEach(p => {
        const id = [m.course, m.key, p.what, p.when].join('|');
        const draft = reviewDrafts[id] = reviewDrafts[id] || {};
        row.appendChild(Reflection.reviewForm(p, draft, async review => {
          const result = await changeAction(m, { review: Object.assign({ what: p.what, when: p.when }, review) });
          delete reviewDrafts[id];
          saved(result, review.question.trim() ? 'Saved. Your question has been passed to your teacher.' : 'Saved. Your teacher can see your review.');
        }));
      });
      const tickId = p => [m.course, m.key, p.what, p.when].join('|');
      row.appendChild(Reflection.planList(r.answers, (p, done, box) => {
        const who = signedInAs;
        ticking.set(tickId(p), done);
        const saving = tickQueue.then(() => changeAction(m, { tick: { what: p.what, when: p.when, done } })).finally(() => ticking.delete(tickId(p)));
        // Only a page redrawn in the meantime needs drawing again; otherwise anything being typed is left alone.
        tickQueue = saving.then(result => { if (!box.isConnected && !sheet && signedInAs === who) showMarks(result.marks); }, () => { if (!box.isConnected && !sheet && signedInAs === who) load(); });
        const after = () => setTimeout(onTick, 0); // once planList has put back a tick that didn't save
        saving.then(after, after);
        return saving;
      }, null, p => ticking.get(tickId(p))));
    } else row.appendChild(el('p', 'reflect-ask', r ? '📝 You have started your reflection on this test.' : '📝 Look back at this test with your marked paper, and plan what to do next.'));
    const button = el('button', 'btn ' + (r && r.done ? 'btn-secondary' : 'btn-primary'), r ? (r.done ? 'See or change my reflection' : 'Carry on') : 'Start my reflection');
    button.type = 'button';
    button.setAttribute('aria-label', `${button.textContent}: ${m.task}`);
    button.addEventListener('click', () => openSheet(m));
    row.appendChild(button);
    return row;
  }

  async function openSheet(m) {
    let unit = '';
    const about = info(m.course);
    if (m.unit && about.data) { try { unit = ((await loadJSON(about.data)).units.find(u => u.id === m.unit) || {}).title || ''; } catch (err) { /* say "this topic" */ } }
    let latest = null, note = '';
    const done = () => {
      closeSheet();
      if (latest) showMarks(latest);
      if (note) marksBox.querySelector('h2').after(Object.assign(el('p', 'reflect-sent', note), { role: 'status' }));
      marksBox.scrollIntoView({ block: 'start' });
    };
    reflectBox.hidden = false;
    mineBox.classList.add('reflecting');
    sheet = Object.assign({ email: signedInAs }, Reflection.sheet(reflectBox, m, {
      unit, save: async (answers, finish) => { 
        const result = await saveReflection(m, answers, finish);
        latest = result.marks;
        if (finish) note = demo ? 'Saved. On the real site, a copy is emailed to you.' : result.emailed ? `Saved. A copy has been emailed to ${result.email}.` : 'Saved, but the copy could not be emailed. You can still read it here.';
      }, finished: done, close: done
    }));
  }

  function closeSheet() {
    if (sheet) sheet.stop();
    sheet = null;
    reflectBox.innerHTML = '';
    reflectBox.hidden = true;
    mineBox.classList.remove('reflecting');
  }
  const unsaved = () => Boolean((sheet && sheet.dirty()) || ticking.size);
  let signingOut = false; // they have already said yes to leaving
  window.addEventListener('csteach-sign-out', e => { // from the menu
    if (unsaved() && !window.confirm('You have changes that are not saved. Sign out anyway?')) e.preventDefault();
    else signingOut = true;
  });
  window.addEventListener('beforeunload', e => { if (!signingOut && unsaved()) { e.preventDefault(); e.returnValue = ''; } });

  // A study session that ends, or is saved, while this page is open goes on the map.
  window.addEventListener('csteach-study-saved', async e => {
    const box = document.getElementById('streak');
    if (mineBox.hidden || Streak.typing(box)) return;
    const streak = demo ? (await demoApi({ action: 'mycourses' })).streak : e.detail;
    if (streak) showStreak(streak);
  });

  let signedInAs = '';
  function show(result, added) {
    signedInAs = result.email;
    if (demo) window.dispatchEvent(new Event('csteach-my-courses-change')); else rememberMyCourses(result); // the menu's quick links
    if (sheet && sheet.email !== signedInAs) closeSheet(); // someone else signed in on this computer
    mineBox.hidden = false;
    if ('projects' in result) showProjects(result.projects);
    if ('passes' in result) showPasses(result.passes);
    if ('marks' in result) showMarks(result.marks);
    if ('streak' in result) showStreak(result.streak);
    if ('recall' in result) showRecall(result.recall);
    if (location.hash === '#activity') setTimeout(() => document.getElementById('activity').scrollIntoView({ block: 'center' }), 0); // from the Study page
    document.getElementById('demoBanner').hidden = !demo;
    document.getElementById('studyLink').href = demo ? 'study.html?demo' : 'study.html';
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
