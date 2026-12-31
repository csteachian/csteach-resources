// Notifications: courses/notifications.html
// Lists the reviews a signed-in student's teacher has asked for, and the check tests they have still
// to reflect on, on every course: the ones
// still to do first (with what to finish before the review opens), then the ones done lately.
(async function () {
  const page = document.getElementById('page');

  function getToken() { return currentToken(); } // courses.js: a session or Google token

  let config, hub;
  try {
    config = await loadJSON('data/vle-config.json');
    hub = await loadHub('');
  } catch (err) { showLoadError(page, 'courses/data', err); return; }
  const hubCourses = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []);
  const courseInfo = id => hubCourses.find(c => c.id === id) || { id, title: id, emoji: '📘' };

  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');

  const signInBox = document.getElementById('signIn');
  const mineBox = document.getElementById('mine');
  const loadingBox = document.getElementById('loading');

  // Unit names and emoji come from the course files, when a course has one.
  const unitNames = {};
  async function unitsOf(courseId) {
    if (unitNames[courseId]) return unitNames[courseId];
    unitNames[courseId] = [];
    const entry = courseInfo(courseId);
    if (entry.data) { try { unitNames[courseId] = (await loadJSON(entry.data)).units || []; } catch (err) { /* ids instead */ } }
    return unitNames[courseId];
  }

  /* ── Talking to the sheet (or the demo) ── */

  async function api(body) {
    if (demo) return demoApi();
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

  // The same made-up student as the lessons demo, from what that demo saved in this browser.
  async function demoApi() {
    const lessons = [];
    const ids = ['higher'];
    if (JSON.parse(localStorage.getItem('csteach-demo-codes') || '{}').used) ids.push('ah');
    for (const id of ids) {
      const entry = courseInfo(id);
      if (entry.data) lessons.push(...demoFocus(lessonRows(await loadJSON(entry.data), new URL('../', location.href).href)));
    }
    lessons.push(DEMO_CODE_ITEM, demoReviewExtra(new URL('../', location.href).href));
    const data = {
      access: ids.map(course => ({ email: DEMO_STUDENT, course, units: 'all', groups: 'demo group' })),
      lessons, checks: [],
      progress: ids.flatMap(id => demoSaved(id).progress),
      activity: ids.flatMap(id => demoSaved(id).activity)
    };
    const list = demoGrowthNotices().concat(codeNotices(DEMO_STUDENT, demoCode(), data), reflectionNotices(demoMyMarks(ids)), notificationsFor(DEMO_STUDENT, data));
    const reply = { ok: true, email: DEMO_STUDENT, notifications: list.filter(n => n.open).length, list };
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkStillSignedIn(); if (!mineBox.hidden) load(true); } });
  setInterval(checkStillSignedIn, 60000);

  document.getElementById('demoButton').addEventListener('click', () => { demo = true; load(); });
  document.getElementById('refresh').addEventListener('click', () => load());

  /* ── The list ── */

  async function load(quiet) {
    if (!demo && !getToken()) { showSignIn(); return; }
    if (!quiet) {
      signInBox.hidden = true;
      mineBox.hidden = true;
      loadingBox.hidden = false;
      document.getElementById('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading your notifications from the course sheet…';
    }
    try {
      const result = await api({ action: 'notifications' });
      await Promise.all([...new Set(result.list.map(n => n.course))].map(unitsOf));
      show(result);
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(err.message);
    } finally {
      loadingBox.hidden = true;
    }
  }

  /** "22 Dec 2026", or "today" / "yesterday". */
  function when(time) {
    const date = time ? new Date(time) : null;
    if (!date || isNaN(date)) return '';
    const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const ago = Math.round((day(new Date()) - day(date)) / 86400000);
    if (ago === 0) return 'today';
    if (ago === 1) return 'yesterday';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function show(result) {
    mineBox.hidden = false;
    document.getElementById('demoBanner').hidden = !demo;
    const todo = result.list.filter(n => n.open);
    const done = result.list.filter(n => !n.open);
    const todoList = document.getElementById('todoList');
    const doneList = document.getElementById('doneList');
    document.getElementById('todoTitle').textContent = todo.length ? `To do (${todo.length})` : 'To do';
    todoList.innerHTML = '';
    doneList.innerHTML = '';
    if (!todo.length) todoList.appendChild(el('p', 'no-items', "Nothing to do. You're all caught up. 🎉"));
    todo.forEach(n => todoList.appendChild(card(n)));
    document.getElementById('doneTitle').hidden = !done.length;
    done.forEach(n => doneList.appendChild(card(n)));
  }

  // A check test to look back at. The form is beside the mark, on My courses.
  function actionCard(n) {
    const course = courseInfo(n.course);
    const box = el('article', 'card notify' + (n.open ? ' notify-open' : ' notify-done'));
    const top = el('div', 'notify-top');
    top.append(el('span', 'notify-icon', n.open ? '⏰' : '✅'),
      el('span', 'notify-what', n.open ? 'Review an action from your plan' : 'You reviewed an action'),
      el('span', 'notify-when', n.open ? `due ${when(n.date)}` : `done ${when(n.done)}`));
    box.append(top, el('h3', 'notify-step', n.what), el('p', 'notify-where', `${course.emoji || ''} ${course.title} · ${n.task}`.trim()));
    if (n.open) {
      box.appendChild(el('p', 'notify-status', 'Say what you have done to meet this, and ask your teacher any further questions.'));
      const go = el('a', 'btn btn-primary notify-go', 'Review this action');
      go.href = `my.html?${demo ? 'demo&' : ''}action=${encodeURIComponent(n.course + '|' + n.key)}`;
      box.appendChild(go);
    } else {
      box.appendChild(el('p', 'notify-answer', `“${n.did}”`));
      if (n.question) box.appendChild(el('p', 'notify-answer', `Your question: ${n.question}`));
    }
    return box;
  }

  // The teacher's reply to a question asked in a review. The student answers it on My courses.
  function replyCard(n) {
    const course = courseInfo(n.course);
    const box = el('article', 'card notify' + (n.open ? ' notify-open' : ' notify-done'));
    const top = el('div', 'notify-top');
    top.append(el('span', 'notify-icon', n.open ? '💬' : '✅'),
      el('span', 'notify-what', n.open ? 'Your teacher replied to your question' : 'You answered your teacher’s reply'),
      el('span', 'notify-when', n.open ? `replied ${when(n.date)}` : `done ${when(n.done)}`));
    box.append(top, el('h3', 'notify-step', n.question), el('p', 'notify-where', `${course.emoji || ''} ${course.title} · ${n.task}`.trim()), el('p', 'notify-note', `Reply: ${n.note}`));
    if (n.open) {
      box.appendChild(el('p', 'notify-status', 'Write a sentence about what helped and say how confident you feel now.'));
      const go = el('a', 'btn btn-primary notify-go', 'Answer my teacher');
      go.href = `my.html?${demo ? 'demo&' : ''}action=${encodeURIComponent(n.course + '|' + n.key)}`;
      box.appendChild(go);
    } else {
      const level = CONFIDENCE_LEVELS.find(l => l.rating === n.rating);
      box.appendChild(el('p', 'notify-answer', `“${n.text}”${level ? ` ${level.emoji} ${level.label}` : ''}`));
    }
    return box;
  }

  function reflectionCard(n) {
    const course = courseInfo(n.course);
    const unit = (unitNames[n.course] || []).find(u => u.id === n.unit);
    const box = el('article', 'card notify' + (n.open ? ' notify-open' : ' notify-done'));
    const top = el('div', 'notify-top');
    top.append(el('span', 'notify-icon', n.open ? '📝' : '✅'),
      el('span', 'notify-what', n.open ? 'Reflect on your check test' : 'You reflected on your check test'),
      el('span', 'notify-when', n.open ? (when(n.date) ? `test ${when(n.date)}` : '') : `done ${when(n.done)}`));
    box.appendChild(top);
    box.appendChild(el('h3', 'notify-step', n.task));
    box.appendChild(el('p', 'notify-where', [`${course.emoji || ''} ${course.title}`, unit && `${unit.emoji || ''} ${unit.title}`].filter(Boolean).join(' · ').trim()));
    if (n.open) box.appendChild(el('p', 'notify-status', n.started ? 'You have started this. Finish it when you have your marked paper with you.' : 'Your mark is ready. Have your marked paper with you. It takes about 20 minutes, and you can save it and come back.'));
    else {
      const list = el('ul', 'reflect-plan');
      n.plan.forEach(t => list.appendChild(el('li', null, t)));
      box.appendChild(list);
    }
    if (n.open) {
      const go = el('a', 'btn btn-primary notify-go', n.started ? 'Carry on' : 'Start my reflection');
      go.href = `my.html?${demo ? 'demo&' : ''}reflect=${encodeURIComponent(n.course + '|' + n.key)}`;
      box.appendChild(go);
    }
    return box;
  }

  // A message from the teacher on the student's project page. Opening that page marks it as seen.
  function projectCard(n) {
    const course = courseInfo(n.course);
    const box = el('article', 'card notify' + (n.open ? ' notify-open' : ' notify-done'));
    const top = el('div', 'notify-top');
    top.append(el('span', 'notify-icon', n.open ? '💬' : '✅'), el('span', 'notify-what', 'Your teacher wrote to you about your project'), el('span', 'notify-when', when(n.date)));
    box.append(top, el('h3', 'notify-step', n.title || 'My project'), el('p', 'notify-where', `${course.emoji || ''} ${course.title}`.trim()), el('p', 'notify-note', n.note));
    if (n.open) {
      const go = el('a', 'btn btn-primary notify-go', 'Open my project');
      go.href = `project.html?c=${encodeURIComponent(n.course)}`;
      box.appendChild(go);
    }
    return box;
  }

  // A strength the teacher has noticed, or a reminder to look back on the year. Opening that page marks a strength as seen.
  function growthCard(n) {
    const strength = n.kind === 'strength';
    const box = el('article', 'card notify' + (n.open ? ' notify-open' : ' notify-done'));
    const top = el('div', 'notify-top');
    top.append(el('span', 'notify-icon', '🌱'), el('span', 'notify-what', strength ? 'Your teacher has noticed something you’re good at' : 'Take a few minutes to look back'), el('span', 'notify-when', when(n.date)));
    box.append(top, strength ? el('p', 'notify-note', n.note) : el('p', 'notify-status', 'What have you enjoyed, what surprised you, and what do you want to try next? You can say not this time.'));
    if (n.open) {
      const go = el('a', 'btn btn-primary notify-go', strength ? 'See how far I’ve come' : 'Look back');
      go.href = `how-far.html${demo ? '?demo' : ''}${strength ? '' : '#questions'}`;
      box.appendChild(go);
    }
    return box;
  }

  // A teacher's question or comment on a student's code, or (for a teacher) new code to look at.
  function codeCard(n) {
    const course = courseInfo(n.course), teacher = n.kind === 'code-new';
    const unit = (unitNames[n.course] || []).find(u => u.id === n.unit) || { title: n.unit, emoji: '' };
    const box = el('article', 'card notify' + (n.open ? ' notify-open' : ' notify-done'));
    const top = el('div', 'notify-top');
    const what = teacher ? { share: 'New code to look at', update: 'A student has updated their code', reply: 'A student replied about their code' }[n.what]
      : n.ask === 'question' ? 'Your teacher asked about your code' : 'Your teacher commented on your code';
    top.append(el('span', 'notify-icon', n.open ? '💻' : '✅'), el('span', 'notify-what', what), el('span', 'notify-when', when(n.date)));
    box.append(top, el('h3', 'notify-step', teacher ? n.email : n.item), el('p', 'notify-where', [teacher && n.item, `${course.emoji || ''} ${course.title}`.trim(), `${unit.emoji || ''} ${unit.title}`.trim(), `Step ${n.step}`].filter(Boolean).join(' · ')));
    if (n.note) box.appendChild(el('p', 'notify-note', n.note));
    if (n.open) {
      const go = el('a', 'btn btn-primary notify-go', teacher ? 'Look at the code' : n.ask === 'question' ? 'Answer my teacher' : 'Go to my code');
      go.href = teacher ? 'admin/code.html' : `learn.html?c=${encodeURIComponent(n.course)}&review=${encodeURIComponent(n.unit + '-' + n.step)}${demo ? '&demo' : ''}#${encodeURIComponent(n.unit)}`;
      box.appendChild(go);
    }
    return box;
  }

  function card(n) {
    if (n.kind === 'code' || n.kind === 'code-new') return codeCard(n);
    if (n.kind === 'strength' || n.kind === 'looking-back') return growthCard(n);
    if (n.kind === 'project') return projectCard(n);
    if (n.kind === 'reply') return replyCard(n);
    if (n.kind === 'action') return actionCard(n);
    if (n.kind === 'reflection') return reflectionCard(n);
    const course = courseInfo(n.course);
    const unit = (unitNames[n.course] || []).find(u => u.id === n.unit) || { title: n.unit, emoji: '' };
    const box = el('article', 'card notify' + (n.open ? ' notify-open' : ' notify-done'));
    const top = el('div', 'notify-top');
    top.append(el('span', 'notify-icon', n.open ? '📝' : '✅'),
      el('span', 'notify-what', n.open ? 'Your teacher asked you to review a step' : 'You reviewed a step'),
      el('span', 'notify-when', n.open ? `asked ${when(n.asked)}` : `done ${when(n.done)}`));
    box.appendChild(top);
    box.appendChild(el('h3', 'notify-step', `${n.focus || n.section || 'Step ' + n.step}`));
    box.appendChild(el('p', 'notify-where', `${course.emoji || ''} ${course.title} · ${unit.emoji || ''} ${unit.title} · Step ${n.step}`.replace(/\s+/g, ' ').trim()));
    if (n.note) box.appendChild(el('p', 'notify-note', `What we did: ${n.note}`));
    if (n.open) {
      box.appendChild(el('p', 'notify-status', n.todo
        ? `First finish ${n.todo} item${n.todo === 1 ? '' : 's'} your teacher set you in this step, then write your review.`
        : 'Write a sentence about what you did and rate the step again.'));
      const go = el('a', 'btn btn-primary notify-go', n.todo ? 'Go to the step' : 'Write my review');
      go.href = `learn.html?c=${encodeURIComponent(n.course)}&review=${encodeURIComponent(n.unit + '-' + n.step)}${demo ? '&demo' : ''}#${encodeURIComponent(n.unit)}`;
      box.appendChild(go);
    } else {
      const level = CONFIDENCE_LEVELS.find(l => l.rating === n.rating);
      const said = el('p', 'notify-answer');
      if (level) said.appendChild(el('span', 'confidence-chip level-' + level.rating, `${level.emoji} ${level.label}`));
      said.appendChild(el('span', null, ` “${n.text}”`));
      box.appendChild(said);
    }
    return box;
  }

  load();
})();
