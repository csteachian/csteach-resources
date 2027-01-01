// Student page: courses/learn.html?c=higher
// Students sign in with Google. The Apps Script attached to the teacher's Google Sheet
// sends back only the units they are assigned, with each unit's steps marked done,
// open or locked. Links for locked steps never reach the browser.
// A step can only be finished once its main items are opened, its YouTube videos are
// 90% watched (counted in seconds actually played) and its check questions are answered.
// Add ?demo to the address (or press "Try the demo") to try it with no sheet; the demo
// keeps progress in this browser only.

(async function () {
  const page = document.getElementById('page');
  const courseId = params.get('c') || 'higher';
  function getToken() { return currentToken(); } // courses.js: a session or Google token
  const DEMO_KEY = `csteach-demo-progress-${courseId}`;

  const signInBox = document.getElementById('signIn');
  const signInMsg = document.getElementById('signInMsg');
  const learnBox = document.getElementById('learn');
  const tabs = document.getElementById('unitTabs');
  const content = document.getElementById('content');

  const courseTitles = {}; // names of the other courses that steps link to
  let config, course;
  try {
    config = await loadJSON('data/vle-config.json');
    const hub = await loadHub('');
    // A course can also live only in the Lessons sheet (for example a passion project given
    // with a course code): then unit names come from the sheet and the title from courses.json.
    const entry = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === courseId);
    hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).forEach(c => { if (c.title) courseTitles[c.id] = c.title; });
    course = entry && entry.data ? useSheetTitle(await loadJSON(entry.data), entry)
      : { id: courseId, title: entry ? entry.title : courseId.charAt(0).toUpperCase() + courseId.slice(1), units: [], sheetOnly: true };
  } catch (err) { showLoadError(page, 'courses/data', err); return; }

  document.title = `${course.title} · My lessons`;
  document.getElementById('courseTitle').textContent = course.title;
  document.getElementById('openCourse').href = `course.html?c=${encodeURIComponent(courseId)}`;
  document.getElementById('openCourse').hidden = Boolean(course.sheetOnly || UNIT_COURSES[courseId]); // no public overview page
  if (UNIT_COURSES[courseId]) document.getElementById('courseHow').textContent = 'Get ready for each part of your units. You can do the lessons in any order.';
  const unitInfo = id => course.units.find(u => u.id === id) || { id, title: id.charAt(0).toUpperCase() + id.slice(1), emoji: '📘' };

  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let units = [];
  let code = [];   // source code this student has shared on this course (myCode in vle-rules.js)
  let github = ''; // their GitHub page, from their profile

  /* ── Talking to the sheet (or the demo) ── */

  async function api(body) {
    if (demo) return demoApi(body);
    const token = getToken();
    if (!token) throw new Error('Your sign-in has expired. Please sign in again.');
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      keepalive: true, // still delivered if the student opens a link straight away
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // a "simple" request, so no CORS preflight
      body: JSON.stringify(Object.assign({ token, course: courseId }, body))
    });
    const result = await response.json();
    keepSession(result);
    if (!result.ok) throw new Error(result.error || 'Something went wrong.');
    return result;
  }

  // Examples of extras given to one student (by email) or a group, as they would be in the Lessons sheet.
  const DEMO_EXTRAS = [
    demoReviewExtra(new URL('../', location.href).href),
    DEMO_CODE_ITEM,
    { course: 'higher', unit: 'cs', step: 3, type: 'video', kind: 'support', students: 'demo.student@example.org',
      title: 'Another floating point worked example', link: 'https://www.youtube.com/watch?v=SePugYnzCPw' },
    { course: 'higher', unit: 'cs', step: 2, type: 'task', kind: 'extension', students: 'demo group',
      title: 'What is the range of 16-bit two\'s complement? Write −1000 as a 16-bit number.', link: '' },
    { course: 'higher', unit: 'cs', step: 3, type: 'practice', kind: 'extension', students: 'demo group',
      title: 'Floating point practice: get 5 in a row right', link: new URL('../floatingpoint/', location.href).href }
  ];

  // Example exit-ticket questions, as they would be in the Checks sheet.
  const DEMO_CHECKS = [
    { course: 'higher', unit: 'cs', step: 1, question: 'What is the largest whole number you can store in 8 bits (not two\'s complement)?', answer: '255',
      hint: 'With 8 bits there are 2⁸ = 256 different patterns, and the first one stands for 0.', explanation: '8 bits make 2⁸ = 256 patterns. They count from 0, so the largest number is 256 − 1 = 255.' },
    { course: 'higher', unit: 'cs', step: 2, question: 'Write −5 as an 8-bit two\'s complement number.', answer: '11111011',
      hint: 'Write +5 in 8 bits first, then flip every bit and add 1.', explanation: '+5 is 00000101. Flip every bit to get 11111010, then add 1 to get 11111011.' },
    { course: 'higher', unit: 'cs', step: 5, question: 'How many bits does standard (not extended) ASCII use for each character?', answer: '7|seven|7 bits',
      hint: 'It gives 128 different characters.', explanation: '7 bits make 2⁷ = 128 patterns, one for each of the 128 characters in standard ASCII.' },
    { course: 'ah', unit: 'dbdd', step: 3, question: 'In a data dictionary, what type of key refers to the primary key of another table?', answer: 'foreign key|foreign|a foreign key',
      hint: 'It is the key that links two tables together.', explanation: 'A foreign key holds the primary key of another table, which is how the two tables are linked.' }
  ];

  let jumpedToReview = false;
  let demoRows = null;
  let demoOtherRows = [];
  async function demoApi(body) {
    const email = 'demo.student@example.org';
    if (!demoRows) {
      demoOtherRows = (await demoLinkedLessons(courseId, '')).concat(await demoUnitLessons(courseId, ''));
      demoRows = demoFocus(lessonRows(course, new URL('../', location.href).href));
    }
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}');
    const data = {
      access: [{ email, course: courseId, units: 'all', groups: 'demo group' }],
      lessons: demoRows.concat(DEMO_EXTRAS, demoOtherRows),
      links: DEMO_LINKS,
      checks: DEMO_CHECKS,
      quizzes: DEMO_QUIZZES,
      // A fresh demo starts with the teacher asking for a review of step 1, as after group work.
      progress: demoSaved(courseId).progress,
      activity: demoSaved(courseId).activity.concat(demoBefore(email, courseId)),
      unitPasses: DEMO_UNIT_PASSES,
      badges: demoSaved(courseId).badges,
      passMarks: DEMO_PASS_MARKS,
      marks: demoStudentMarks()
    };
    if (body.action === 'streak-answer') return Streak.demo(email, body, '');
    const before = demoUnitWork(courseId, demoOtherRows); // finished in National 5 before they moved to the units
    data.progress = data.progress.concat(before);
    if (/^code-/.test(body.action)) {
      const rows = demoCode(), made = studentCode(email, courseId, body, data, rows, new Date());
      if (!made.ok) throw new Error(made.error);
      if (made.index < 0) rows.push(made.row); else rows[made.index] = made.row;
      saveDemoCode(rows);
      if (made.first) {
        data.activity.push({ email, course: courseId, unit: made.row.unit, step: made.row.step, item: made.row.item, event: CODE_EVENT, detail: made.row.link, time: new Date().toISOString() });
        localStorage.setItem(DEMO_KEY, JSON.stringify(Object.assign({}, saved, { progress: demoSaved(courseId).progress, activity: data.activity.filter(r => r.course === courseId) })));
      }
      body = { action: 'course' };
    }
    const result = handleRequest(email, courseId, body, data);
    if (!result.ok) throw new Error(result.error);
    data.progress.push(...result.add.Progress);
    const now = new Date().toISOString();
    result.add.Activity.concat(result.add.Scores || []).forEach(row => { row.time = now; });
    data.activity.push(...result.add.Activity);
    data.badges.push(...result.add.Badges);
    const scores = (Array.isArray(saved.scores) ? saved.scores : []).concat(result.add.Scores || []);
    localStorage.setItem(DEMO_KEY, JSON.stringify({ progress: data.progress.filter(r => !before.includes(r)), activity: data.activity.filter(r => r.course === courseId), badges: data.badges, scores }));
    const reply = { ok: true, email, correct: result.correct, quiz: result.quiz, show: result.show, badge: result.badge, units: courseView(email, courseId, data), code: myCode(email, courseId, demoCode()), github: demoGithub() };
    reply.notifications = courseView(email, courseId, data).reduce((n, u) => n + u.steps.filter(st => st.review && st.review.open && st.state !== 'locked').length, 0) + reflectionsToDo(demoMyMarks(['higher'])) + demoCodeToDo() + demoGrowthToDo();
    keepSession(reply);
    if (body.action === 'course' || result.add.Progress.length || (result.add.Scores || []).length) reply.streak = await Streak.demo(email, body, '');
    return reply;
  }

  /* ── Sign in ── */

  function showSignIn(message) {
    learnBox.hidden = true;
    signInBox.hidden = false;
    signInMsg.textContent = message || '';
    const google = document.getElementById('googleButton');
    const notSetUp = document.getElementById('notSetUp');
    notSetUp.hidden = configured;
    google.hidden = !configured;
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
          showLoading('Signing you in…');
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

  // If the sign-in runs out while this page is open (for example a tab left open overnight),
  // say so straight away rather than letting the next save fail quietly.
  function checkStillSignedIn() {
    if (demo || learnBox.hidden || getToken()) return;
    showSignIn('Your sign-in has run out. Sign in again to keep saving your progress.');
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkStillSignedIn(); });
  window.addEventListener('focus', checkStillSignedIn);
  setInterval(checkStillSignedIn, 60000);

  document.getElementById('demoButton').addEventListener('click', () => { demo = true; load(); });
  document.getElementById('resetDemo').addEventListener('click', () => {
    localStorage.removeItem(DEMO_KEY);
    saveDemoCode(demoCode().filter(r => r.email !== DEMO_STUDENT || r.course !== courseId));
    Streak.demoReset();
    load();
  });

  /* ── Showing lessons ── */

  /* ── Loading messages: the Google Sheet can take a few seconds to answer ── */

  const loadingBox = document.getElementById('loading');
  const savingBox = document.getElementById('saving');

  function showLoading(text) {
    signInBox.hidden = true;
    learnBox.hidden = true;
    document.getElementById('loadingText').textContent = text;
    loadingBox.hidden = false;
  }

  // Shows the "Saving…" pill. Checking an answer or finishing a step also dims the lessons,
  // so they can't be pressed again until the sheet has answered.
  let busyCount = 0;
  let dimCount = 0;
  function setBusy(on, text, dim) {
    busyCount = Math.max(0, busyCount + (on ? 1 : -1));
    if (dim) dimCount = Math.max(0, dimCount + (on ? 1 : -1));
    if (on && text) document.getElementById('savingText').textContent = text;
    savingBox.hidden = busyCount === 0;
    content.classList.toggle('busy', dimCount > 0);
  }

  async function load(message) {
    if (!demo && !getToken()) { showSignIn(message); return; }
    showLoading(demo ? 'Loading the demo…' : 'Loading your lessons from the course sheet…');
    try {
      const result = await api({ action: 'course' });
      show(result);
      saveUnsavedScores();
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(err.message);
    } finally {
      loadingBox.hidden = true;
    }
  }

  // The weekly streak comes back with the lessons, and again when finishing something may have changed it.
  const streakBox = document.getElementById('streak');
  function showStreak(streak) {
    Streak.render(streakBox, streak, {
      send: api,
      demoTools: demo ? async change => { Streak.demoChange(change); showStreak((await api({ action: 'course' })).streak); } : null
    });
  }

  let studentEmail = '';
  function show(result) {
    if ('streak' in result) showStreak(result.streak);
    units = result.units;
    keepCode(result);
    studentEmail = result.email || '';
    signInBox.hidden = true;
    learnBox.hidden = false;
    document.getElementById('demoBanner').hidden = !demo;

    tabs.innerHTML = '';
    if (!units.length) {
      content.innerHTML = '';
      content.appendChild(el('p', 'no-items', 'You have not been given any units in this course yet. Ask your teacher to add you.'));
      return;
    }
    units.forEach(u => {
      const info = unitInfo(u.unit);
      const tab = el('a', 'filter-btn unit-tab');
      tab.href = '#' + u.unit;
      tab.dataset.unit = u.unit;
      tab.append(el('span', null, info.emoji || ''), el('span', null, info.title));
      if (u.badge) tab.appendChild(el('span', 'tab-badge', '🏅'));
      if (u.steps.some(st => st.review && st.review.open)) {
        const mark = el('span', 'tab-review', '📝');
        mark.title = 'Your teacher has asked you to review a step';
        tab.appendChild(mark);
      }
      tabs.appendChild(tab);
    });
    render();
    // From the notifications page: go straight to the step to review.
    const target = params.get('review');
    if (target && !jumpedToReview) {
      jumpedToReview = true;
      const card = document.getElementById('review-' + target);
      if (card) setTimeout(() => card.scrollIntoView({ block: 'start' }), 50);
    }
  }

  function keepCode(result) {
    if (result.code) code = result.code;
    if ('github' in result) github = result.github;
  }

  function itemFromRow(row) {
    const item = { type: row.type, title: row.title };
    const link = row.link || '';
    const slides = link.match(/presentation\/d\/([\w-]+)/);
    const edpuzzle = edpuzzleTarget(link);
    const youtube = !edpuzzle && link.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/);
    if (row.type === 'task') item.url = link;
    else if (row.type === 'slides' && slides) item.slides = slides[1];
    else if (row.type === 'video' && youtube) item.youtube = youtube[1];
    else item.url = link;
    if (item.type === 'video' && !item.youtube && !edpuzzle) item.type = 'link';
    if (item.type === 'slides' && !item.slides) item.type = 'link';
    return item;
  }

  function lockedTile(row) {
    const tile = el('div', 'item locked');
    const type = TYPES[row.type] ? row.type : 'link';
    const text = el('span', 'item-text');
    text.append(el('span', 'item-title', row.title), el('span', 'item-type', `${TYPES[type].label} · locked`));
    tile.append(el('span', 'item-icon', '🔒'), text);
    return tile;
  }

  /* ── Badges ── */

  function badgeFor(u) {
    const info = unitInfo(u.unit);
    const i = course.units.findIndex(x => x.id === u.unit);
    return {
      emoji: info.emoji || '🏅',
      title: info.title,
      course: course.title,
      who: demo ? 'Demo student' : studentEmail,
      date: u.badge && u.badge.earned,
      how: (u.badge && u.badge.how) || '', // '' for a badge earned by finishing the unit, before badges needed more
      colour: BADGE_COLOURS[(i < 0 ? 0 : i) % BADGE_COLOURS.length]
    };
  }

  /** The line under a badge the student hasn't earned yet. */
  function badgeProgress(u) {
    const done = u.steps.filter(isPassed).length;
    const shown = u.understanding;
    if (done < u.steps.length || !shown) return `${done} of ${u.steps.length} step${u.steps.length === 1 ? '' : 's'}`;
    if (shown.quizzes.length) return `${shown.quizzes.filter(q => q.passed).length} of ${shown.quizzes.length} quiz${shown.quizzes.length === 1 ? '' : 'zes'} at ${shown.mark}%`;
    return 'Steps done ✓';
  }

  /** What earns this unit's badge, in a sentence. */
  function badgeRule(u) {
    const shown = u.understanding;
    if (!shown) return 'Finish every step to earn this badge.';
    if (shown.quizzes.length) return `Finish every step and get ${shown.mark}% or more in ${shown.quizzes.length === 1 ? 'the quiz on this site' : `all ${shown.quizzes.length} quizzes on this site`}, or in a check test, to earn this badge.`;
    return `Finish every step and get ${shown.mark}% or more in a check test for this unit to earn this badge.`;
  }

  /** Under a unit's progress bar: how to earn its badge, and what's left once every step is done. */
  function badgeGuide(u) {
    const box = el('div', 'badge-guide');
    if (u.official || !u.understanding || (u.badge && u.badge.how)) return box;
    const finished = u.steps.every(isPassed);
    if (u.badge) return box; // earned by finishing the unit, and kept
    // With no quiz, only say so once they have finished: some units, such as Home, may never have a test.
    if (!finished && !u.understanding.quizzes.length && u.understanding.test == null) return box;
    box.appendChild(el('p', null, `🏅 ${badgeRule(u)}`));
    const left = u.understanding.quizzes.filter(q => !q.passed);
    if (finished && left.length) {
      const list = el('ul');
      left.forEach(q => list.appendChild(el('li', null, `Step ${q.step}: ${q.title} (${q.best == null ? 'not tried yet' : `best so far ${q.best}%`})`)));
      box.append(el('p', null, 'Look back over these, then try them again:'), list);
    }
    if (finished && u.understanding.test != null) box.appendChild(el('p', null, `Your best check test: ${u.understanding.test}%.`));
    return box;
  }

  /** For an official unit: the standards that make up the pass, and which the teacher has ticked off. */
  function officialBox(unit) {
    const o = unit.official;
    const met = o.standards.filter(s => s.met).length;
    const box = el('section', 'card official' + (o.passed ? ' passed' : ''));
    box.appendChild(el('h3', null, o.passed ? '🎓 Unit passed' : 'Your unit pass'));
    box.appendChild(el('p', 'official-sum', o.passed ? `${o.title}, ${o.level}. Passed on ${longDay(o.passed)}.`
      : `${met} of ${o.standards.length} standards met. You need ${o.need === o.standards.length ? 'them all' : o.need} to pass this unit.`));
    let list = null, part = '';
    o.standards.forEach(s => {
      if (!list || (o.grouped && s.part !== part)) {
        if (o.grouped) box.appendChild(el('h4', null, s.part));
        list = box.appendChild(el('ul'));
        part = s.part;
      }
      const item = el('li', s.met ? 'met' : '');
      item.append(el('span', 'official-mark', s.met ? '✓' : '○'), el('span', null, `${o.grouped ? '' : s.part + ' '}${s.id}: ${s.text}`));
      item.appendChild(el('span', 'sr-only', s.met ? ' (met)' : ' (not met yet)'));
      list.appendChild(item);
    });
    if (!o.passed) box.appendChild(el('p', 'official-note', 'Your teacher ticks a standard once they have seen you do it. The lessons below help you get ready, and you can do them in any order.'));
    return box;
  }

  function renderShelf() {
    const shelf = document.getElementById('badgeShelf');
    shelf.innerHTML = '';
    if (units.some(u => u.official)) return; // these units are passed, and have no badges
    const earned = units.filter(u => u.badge).length;
    shelf.appendChild(el('div', 'section-label', `My badges · ${earned} of ${units.length}`));
    const row = el('div', 'badge-row');
    units.forEach(u => {
      const b = badgeFor(u);
      const tile = el('button', 'badge-tile' + (u.badge ? ' earned' : ''));
      tile.type = 'button';
      tile.style.setProperty('--badge', b.colour);
      tile.appendChild(el('span', 'badge-medal', b.emoji));
      tile.appendChild(el('span', 'badge-name', b.title));
      tile.appendChild(el('span', 'badge-sub', u.badge ? 'Earned 🏅' : badgeProgress(u)));
      tile.title = u.badge ? `See your ${b.title} badge` : badgeRule(u);
      tile.addEventListener('click', () => {
        if (u.badge) showBadge(u, false);
        else location.hash = '#' + u.unit;
      });
      row.appendChild(tile);
    });
    shelf.appendChild(row);
  }

  /** The student's full name from their sign-in, if Google gave one. */
  function studentName() {
    if (demo) return 'Demo Student';
    const user = signedInUser();
    return user ? user.fullName : '';
  }

  let shownBadge = null;
  let shownUnit = null;
  function showBadge(u, celebrate) {
    shownUnit = u;
    shownBadge = badgeFor(u);
    document.getElementById('badgeHeading').textContent = celebrate ? (shownBadge.how ? 'You understand this! 🎉' : 'Unit complete! 🎉') : `${shownBadge.title} badge`;
    document.getElementById('badgeText').textContent = celebrate
      ? (shownBadge.how ? `You finished ${shownBadge.title} and got ${shownBadge.how}, so you have earned its badge.` : `You have finished ${u.steps.some(st => st.state === 'known') ? 'or shown you know ' : ''}every step in ${shownBadge.title} and earned its badge.`)
      : `${shownBadge.how ? `For ${shownBadge.how}. ` : ''}Earned ${new Date(shownBadge.date || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
    const img = document.getElementById('badgeImg');
    img.src = badgeDataUrl(shownBadge);
    img.alt = `${shownBadge.title} badge for ${shownBadge.course}`;
    const confetti = document.getElementById('confetti');
    if (celebrate) throwConfetti(confetti); else confetti.innerHTML = '';
    document.getElementById('badgeModal').classList.add('show');
    document.getElementById('certDownload').focus();
  }

  function closeBadge() {
    document.getElementById('badgeModal').classList.remove('show');
    document.getElementById('confetti').innerHTML = '';
  }
  document.getElementById('badgeClose').addEventListener('click', closeBadge);
  document.getElementById('badgeModal').addEventListener('click', e => { if (e.target.id === 'badgeModal') closeBadge(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeBadge(); });
  document.getElementById('badgeDownload').addEventListener('click', () => { if (shownBadge) downloadBadge(shownBadge); });
  document.getElementById('certDownload').addEventListener('click', async () => {
    if (!shownBadge || !shownUnit) return;
    const btn = document.getElementById('certDownload');
    btn.disabled = true;
    btn.textContent = 'Making your certificate…';
    try {
      await downloadCertificate(Object.assign({}, shownBadge, {
        name: studentName(),
        email: demo ? 'demo.student@example.org' : studentEmail,
        steps: shownUnit.steps.filter(st => st.state === 'done').length,
        known: shownUnit.steps.filter(st => st.state === 'known').length,
        checks: shownUnit.steps.reduce((n, st) => n + (st.checks || []).filter(ch => ch.answered).length, 0)
      }));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Download certificate (PDF)';
    }
  });

  /** Draws the unit. A background save can do this while someone is typing about their code, so the cursor goes back where it was. */
  function render() {
    const active = document.activeElement, typing = active && active.closest('.code-box') && active.id ? { id: active.id, at: active.selectionStart } : null;
    drawUnit();
    const back = typing && document.getElementById(typing.id);
    if (!back) return;
    if (back.closest('details')) back.closest('details').open = true;
    back.focus({ preventScroll: true });
    if (back.setSelectionRange) back.setSelectionRange(typing.at, typing.at);
  }

  function drawUnit() {
    renderShelf();
    const current = units.find(u => '#' + u.unit === location.hash) || units[0];
    tabs.querySelectorAll('.unit-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.unit === current.unit);
      const u = units.find(x => x.unit === t.dataset.unit);
      const mark = t.querySelector('.tab-review');
      if (mark && u && !u.steps.some(st => st.review && st.review.open)) mark.remove();
    });
    const info = unitInfo(current.unit);
    const done = current.steps.filter(isPassed).length;
    const known = current.steps.filter(s => s.state === 'known').length;

    content.innerHTML = '';
    const head = el('div', 'unit-head');
    head.append(el('h2', null, `${info.emoji || ''} ${info.title}`.trim()), el('p', null, info.intro || ''));
    const bar = el('div', 'progress');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${current.steps.length ? (100 * done / current.steps.length) : 0}%`;
    bar.appendChild(fill);
    head.append(bar, el('p', 'progress-label', `${done} of ${current.steps.length} steps done${known ? ` (${known} you already knew)` : ''}`), badgeGuide(current));
    content.appendChild(head);
    if (current.official) content.appendChild(officialBox(current));
    content.appendChild(reviewsNotice(current));
    if (current.show) content.appendChild(showBox(current.show, () => startShow(current.unit, info.title)));

    let lastSection = '';
    current.steps.forEach(step => {
      if (step.section && step.section !== lastSection) {
        content.appendChild(el('div', 'section-label', step.section));
        lastSection = step.section;
      }
      const card = el('section', `step step-${step.state}`);
      const marker = el('div', 'step-marker', step.state === 'done' ? '✓' : step.state === 'known' ? '💡' : step.state === 'locked' ? '🔒' : String(step.step));
      const body = el('div', 'step-body');
      body.appendChild(el('div', 'step-title', `Step ${step.step}` + (step.focus ? ` · ${step.focus}` : '') + (step.state === 'open' ? (current.official ? '' : ' · up next') : step.carried ? ` · done in ${courseTitles[UNIT_COURSES[courseId].from] || 'your last course'}` : step.state === 'done' ? ' · done' : step.state === 'known' ? ' · you know this' : '')));
      if (step.state === 'known') body.appendChild(el('p', 'step-known-note', 'You unlocked this step with “Show what you know”, so you can skip it. ' + (step.items.some(i => i.need === 'quiz')
        ? `For the unit’s badge, get ${current.understanding ? current.understanding.mark : 80}% or more in its quiz. You don’t have to do anything else here.` : 'Everything is still here if you want to look back.')));
      if (step.items.some(i => i.support && i.support.length)) body.appendChild(supportBox(current.unit, step));
      const tileFor = row => step.state === 'locked' ? lockedTile(row) : trackedTile(row, current.unit, step);
      [
        ['core', null],
        ['support', '🤝 Extra support for you'],
        ['extension', '🚀 Extension: try this if you want a challenge']
      ].forEach(([kind, label]) => {
        const all = step.items.filter(row => (row.kind || 'core') === kind);
        if (!all.length) return;
        const isCode = row => row.type === 'code' && step.state !== 'locked';
        const rows = all.filter(row => !isCode(row));
        const group = el('div', `kind kind-${kind}`);
        if (label) group.appendChild(el('div', 'kind-label', label));
        const grid = el('div', 'items');
        rows.forEach(row => grid.appendChild(tileFor(row)));
        if (rows.length) group.appendChild(grid);
        all.filter(isCode).forEach(row => group.appendChild(shareBox(row, current.unit, step)));
        body.appendChild(group);
      });

      if (step.lookBack) body.appendChild(beforeNote(step.lookBack));
      if (step.links && step.links.length) body.appendChild(levelLinks(current.unit, step));
      if (step.checks && step.checks.length) body.appendChild(checksBox(current.unit, step));
      if (step.review && step.review.open && step.state !== 'locked') body.appendChild(reviewBox(current.unit, step));
      else if (step.state !== 'locked') body.appendChild(confidenceBox(current.unit, step));
      if (step.review || step.items.some(i => i.type === 'code')) card.id = `review-${current.unit}-${step.step}`;
      if (step.state === 'open') body.appendChild(finishBox(current.unit, step));
      card.dataset.step = step.step;
      card.append(marker, body);
      content.appendChild(card);
    });
  }

  /* ── Source code (code.js) ── */

  function shareBox(row, unit, step) {
    return codeBox(row, code.find(c => c.unit === unit && c.step === step.step && c.item === row.title.trim()), { unit, step: step.step }, {
      github, send, profileUrl: 'profile.html' + (demo ? '?demo' : ''),
      onOpen: () => { if (!row.opened) track(unit, step.step, row.title, 'opened'); }
    });
  }

  /* ── Show what you know (show.js) ── */

  function startShow(unit, title) {
    const current = () => units.find(u => u.unit === unit);
    openShow(title, current().show, async body => {
      const result = await send(Object.assign({ action: 'show', unit }, body));
      if (!result) return { error: lastSendError };
      const now = current();
      const start = now.steps.find(st => st.state === 'open') || null;
      return {
        show: result.show, next: now.show, start,
        known: now.steps.filter(st => st.state === 'known').length,
        badgeQuizzes: now.understanding && !now.badge ? now.understanding.quizzes.filter(q => !q.passed).length : 0,
        onDone: () => {
          if (result.badge) { show(result); showBadge(now, true); return; }
          const card = start && content.querySelector(`.step[data-step="${start.step}"]`);
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };
    });
  }

  /* ── Links to other levels: easier lessons to build up from, harder ones to go on to ── */

  const openLinks = new Set(); // which linked lessons are unfolded, kept when the page redraws

  /** Above the links: what this step builds on that the student found hard in the course before. */
  function beforeNote(before) {
    const title = courseTitles[before.course] || before.course;
    const box = el('div', 'before-note');
    box.appendChild(el('p', 'before-title', `🧱 Worth a look back at ${title} first`));
    const list = el('ul');
    before.lessons.forEach(l => list.appendChild(el('li', null, `${l.name}: you ${l.reasons.map(r => (r.kind === 'rating' ? `rated it ${CONFIDENCE_LEVELS[r.rating - 1].emoji} ${CONFIDENCE_LEVELS[r.rating - 1].label.toLowerCase()}`
      : r.kind === 'score' ? `scored ${r.percent}%` : `found ${r.count === 1 ? 'a check question' : r.count + ' check questions'} tricky`)).join(' and ')}`)));
    box.append(el('p', null, 'This step builds on:'), list, el('p', null, 'The lesson is just below. When you feel ready, rate this step 🙂 or 😄 and this note will go.'));
    return box;
  }

  function levelLinks(unit, step) {
    const box = el('div', 'level-links');
    [
      ['easier', '🪜 Need to build up to this? Go back a level'],
      ['harder', '🔭 Finding this straightforward? See where it goes next']
    ].forEach(([level, label]) => {
      const links = step.links.filter(l => l.level === level);
      if (!links.length) return;
      const group = el('div', `level-group level-${level}`);
      group.appendChild(el('div', 'kind-label', label));
      links.forEach(link => group.appendChild(levelLink(unit, step, link)));
      box.appendChild(group);
    });
    return box;
  }

  function levelLink(unit, step, link) {
    const key = [unit, step.step, link.level, link.key].join('|');
    const opened = row => { if (!row.opened || wantsSupport(step, row.title)) track(unit, step.step, row.title, 'opened', link.key); };
    const from = courseTitles[link.course] || link.course;
    if (link.web) {
      const a = el('a', 'level-link level-web');
      a.href = link.items[0].link;
      a.target = '_blank';
      a.rel = 'noopener';
      a.append(el('span', 'level-course', from), el('span', 'level-name', link.name), el('span', 'level-out', link.items[0].opened ? '✓ Opened ↗' : '↗'));
      a.addEventListener('click', () => opened(link.items[0]));
      a.addEventListener('auxclick', e => { if (e.button === 1) opened(link.items[0]); });
      return a;
    }
    const fold = el('details', 'level-link');
    fold.open = openLinks.has(key);
    fold.addEventListener('toggle', () => { if (fold.open) openLinks.add(key); else openLinks.delete(key); });
    const summary = el('summary');
    summary.append(el('span', 'level-course', from), el('span', 'level-name', link.name));
    const grid = el('div', 'items');
    link.items.forEach(row => {
      const tile = row.quiz ? quizTile(row, () => { opened(row); startQuiz(unit, step, row, link.key); }) : itemTile(itemFromRow(row), link.course, {
        onOpen: () => opened(row),
        onEmbed: (item, target) => {
          document.getElementById('viewerProgress').textContent = '';
          openViewer(item.title, target.embed, target.href);
          viewerItem = { unit, step: step.step, title: row.title, link: link.key };
        }
      });
      if (row.opened) tile.querySelector('.item-text').appendChild(el('span', 'item-status ok', '✓ Opened'));
      grid.appendChild(tile);
    });
    fold.append(summary, grid);
    if (link.checks.length) fold.appendChild(checksBox(unit, step, link));
    fold.appendChild(el('p', 'level-note', `From ${from}. This is optional and doesn't count towards finishing your step, but your teacher can see what you've tried.`));
    return fold;
  }

  /* ── Tracking: opened items, watched videos, check questions ── */

  const SAVING_TEXT = {
    event: 'Saving…',
    answer: 'Checking your answer…',
    complete: 'Saving your progress and unlocking the next step…',
    score: 'Saving your score…',
    quiz: 'Marking your quiz…',
    show: 'Checking your answers…',
    'link-event': 'Saving…',
    'link-answer': 'Checking your answer…',
    'link-score': 'Saving your score…',
    confidence: 'Saving your rating…',
    review: 'Sending your review…',
    'code-share': 'Sharing your code…',
    'code-reply': 'Sending your answer…'
  };

  let lastSendError = '';
  async function send(body) {
    lastSendError = '';
    const dim = !['event', 'score', 'quiz', 'show', 'link-event', 'link-score', 'confidence'].includes(body.action);
    setBusy(true, SAVING_TEXT[body.action] || 'Saving…', dim);
    try {
      const result = await api(body);
      units = result.units;
      keepCode(result);
      if ('streak' in result && !Streak.typing(streakBox)) showStreak(result.streak);
      pending.forEach(args => markLocal(...args)); // clicks the sheet hasn't saved yet
      render();
      return result;
    } catch (err) {
      lastSendError = err.message;
      if (!demo && /sign in/i.test(err.message)) {
        forgetSignIn();
        showSignIn(err.message);
      } else {
        showError(err.message);
      }
      return null;
    } finally {
      setBusy(false, null, dim);
    }
  }

  // Opening an item or watching a video shows as done straight away; the sheet saves it
  // in the background. Finishing a step waits until those saves have landed.
  const pending = new Map();
  let inflight = [];

  function markLocal(unit, stepNo, title, event, link) {
    const u = units.find(x => x.unit === unit);
    const st = u && u.steps.find(x => x.step === stepNo);
    if (link) { // an item in a lesson linked from another level
      ((st && st.links) || []).filter(l => l.key === link).forEach(l => l.items.forEach(i => { if (i.title === title) i.opened = true; }));
      return;
    }
    const row = st && (st.items || []).find(i => i.title === title);
    if (!row || row[event]) return;
    row[event] = true;
    const need = event === 'opened' ? 'open' : 'watch';
    if (st.review && st.review.todo) st.review.todo = st.review.todo.filter(t => !(t.title === title && t.need === need));
    if (st.todo && row.need === need && st.todo[need] > 0) {
      st.todo[need]--;
      st.ready = !st.todo.open && !st.todo.watch && !st.todo.answer && !st.todo.quiz && !st.todo.code;
    }
  }

  function track(unit, stepNo, title, event, link) {
    const key = [unit, stepNo, title, event, link || ''].join('|');
    if (pending.has(key)) return;
    pending.set(key, [unit, stepNo, title, event, link]);
    markLocal(unit, stepNo, title, event, link);
    render();
    const saving = send(link ? { action: 'link-event', unit, step: stepNo, link, item: title } : { action: 'event', unit, step: stepNo, item: title, event }).then(result => {
      pending.delete(key);
      if (!result && !learnBox.hidden) refreshQuietly(); // undo the tick if the save failed
    });
    inflight.push(saving);
    saving.then(() => { inflight = inflight.filter(p => p !== saving); });
  }

  async function refreshQuietly() {
    try {
      const result = await api({ action: 'course' });
      units = result.units;
      keepCode(result);
      pending.forEach(args => markLocal(...args));
      render();
    } catch (err) { /* the error is already showing */ }
  }

  /* ── Practice scores ── */

  // The practice page open in the pop-up, if any. Practice pages on this site send a message
  // when an attempt is finished (reportScore in assets/js/common.js); it is saved to the
  // Scores tab against this item.
  let viewerItem = null;
  document.addEventListener('viewerclosed', () => { viewerItem = null; });

  window.addEventListener('message', async e => {
    const data = e.data;
    if (e.origin !== location.origin || !data || data.source !== 'csteach-practice' || !viewerItem) return;
    const frame = document.querySelector('#viewerFrame iframe');
    if (!frame || e.source !== frame.contentWindow) return;
    const { unit, step, title, link } = viewerItem;
    const label = document.getElementById('viewerProgress');
    const score = { action: link ? 'link-score' : 'score', unit, step, link, item: title, resource: data.resource, score: data.score, max: data.max, detail: data.detail };
    if (!demo && !getToken()) {
      // Signed out while the pop-up was open: keep the score and save it after signing in.
      keepUnsavedScore(score);
      label.textContent = 'Not saved yet: your sign-in has run out. Close this and sign in again, and your score will be saved.';
      showSignIn('Your sign-in has run out. Sign in again to save your score.');
      return;
    }
    label.textContent = 'Saving your score…';
    const result = await send(score);
    if (!result && /sign in/i.test(lastSendError)) {
      keepUnsavedScore(score);
      label.textContent = 'Not saved yet: your sign-in has run out. Close this and sign in again, and your score will be saved.';
    } else if (viewerItem && viewerItem.title === title) {
      label.textContent = result ? `✓ Score saved: ${data.score} / ${data.max}` : `Score not saved: ${scoreProblem(lastSendError)}`;
    }
  });

  // Scores finished while signed out wait in this tab until the student signs in again.
  const UNSAVED_KEY = `csteach-unsaved-scores-${courseId}`;
  function keepUnsavedScore(score) {
    const list = JSON.parse(sessionStorage.getItem(UNSAVED_KEY) || '[]');
    list.push(score);
    sessionStorage.setItem(UNSAVED_KEY, JSON.stringify(list.slice(-20)));
  }
  async function saveUnsavedScores() {
    if (demo) return;
    const list = JSON.parse(sessionStorage.getItem(UNSAVED_KEY) || '[]');
    sessionStorage.removeItem(UNSAVED_KEY);
    for (const score of list) {
      if (!(await send(score))) { keepUnsavedScore(score); break; }
    }
  }

  // Says why a score didn't save in words a student (or teacher) can act on.
  function scoreProblem(message) {
    if (/unknown action/i.test(message || '')) return 'the course sheet needs updating. Please tell your teacher.';
    return message || 'the course sheet did not answer. Check your internet connection.';
  }

  function showError(message) {
    const box = document.getElementById('learnError');
    box.textContent = message;
    box.hidden = false;
    clearTimeout(showError.timer);
    showError.timer = setTimeout(() => { box.hidden = true; }, 6000);
  }

  /** Opens one of the site's own quizzes; every try is marked and saved by the course sheet. */
  function startQuiz(unit, step, row, link) {
    document.getElementById('viewerProgress').textContent = '';
    openQuiz(row.title, row.quiz, async answers => {
      const result = await send({ action: 'quiz', unit, step: step.step, item: row.title, answers, link });
      if (result && result.badge) {
        show(result); // so the unit tab has its badge
        const earned = units.find(u => u.unit === result.badge);
        document.addEventListener('viewerclosed', () => { if (earned) showBadge(earned, true); }, { once: true });
      }
      if (!result || !result.quiz) return { error: `Not marked: ${scoreProblem(lastSendError)}` };
      const now = link ? null : units.find(u => u.unit === unit).steps.find(st => st.step === step.step).items.find(i => i.title === row.title);
      // A finished step can be practised again freely, so its pass mark isn't mentioned.
      return now && now.mark && !now.letThrough && step.state === 'open' ? Object.assign({}, result.quiz, { mark: now.mark, passed: now.passed, support: now.support }) : result.quiz;
    }, () => goToSupport(unit, step.step));
  }

  /* ── Below the pass mark: open some support before the next try ── */

  function supportBox(unit, step) {
    const waiting = step.items.filter(i => i.support && i.support.length);
    const box = el('div', 'review-box support-first');
    box.id = `support-${unit}-${step.step}`;
    box.tabIndex = -1;
    box.append(el('div', 'review-box-title', '🤝 Get some support, then try the quiz again'),
      el('p', null, `You need ${waiting[0].mark}% in ${waiting.map(i => i.title).join(' and ')} to finish this step. First open ${waiting[0].support.length === 1 ? 'this' : 'one of these'} in the step again:`));
    const list = el('ul');
    waiting[0].support.forEach(title => list.appendChild(el('li', null, title)));
    box.append(list, el('p', null, 'If you are still stuck, ask your teacher. They can see your score.'));
    return box;
  }

  function goToSupport(unit, stepNo) {
    const box = document.getElementById(`support-${unit}-${stepNo}`);
    if (!box) return;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box.focus({ preventScroll: true });
  }

  function trackedTile(row, unit, step) {
    if (row.quiz) {
      const tile = quizTile(row, () => { if (row.support && row.support.length) goToSupport(unit, step.step); else startQuiz(unit, step, row); });
      const done = quizResult(row.tries);
      const known = step.state === 'known'; // a skipped step's quiz only counts for the badge
      const mark = known ? 0 : row.mark;
      const short = mark && done && !row.passed; // tried, but below the pass mark
      const label = !done ? 'Not done yet' + (known ? ' · needed for the badge' : mark ? ` · ${mark}% needed` : '')
        : !short ? done : done.replace('✓ ', '') + (row.letThrough ? ' · your teacher has let you move on' : ` · ${mark}% needed`);
      if (done || row.need) tile.querySelector('.item-text').appendChild(el('span', 'item-status' + (done && (!short || row.letThrough) ? ' ok' : ''), label));
      return tile;
    }
    const item = itemFromRow(row);
    const tile = itemTile(item, courseId, {
      onOpen: () => { if (!row.opened || wantsSupport(step, row.title)) track(unit, step.step, row.title, 'opened'); },
      onEmbed: (it, target) => {
        if (it.type === 'video' && it.youtube) openTrackedVideo(row, unit, step, target);
        else {
          document.getElementById('viewerProgress').textContent = '';
          openViewer(it.title, target.embed, target.href);
          viewerItem = { unit, step: step.step, title: row.title };
        }
      }
    });
    const reviewNeed = step.review && step.review.open && row.assigned && row.link ? (row.type === 'video' && /youtu/.test(row.link) ? 'watch' : 'open') : null;
    if (row.need || reviewNeed) {
      const text = tile.querySelector('.item-text');
      let label, ok;
      if ((row.need || reviewNeed) === 'watch') { ok = row.watched; label = ok ? '✓ Watched' : 'Watch at least 90%'; }
      else { ok = row.opened; label = ok ? '✓ Opened' : 'Not opened yet'; }
      text.appendChild(el('span', 'item-status' + (ok ? ' ok' : ''), label));
    }
    return tile;
  }

  // Seconds of each video this student has actually played, kept for this browser tab.
  const WATCH_KEY = 'csteach-watched-seconds';
  const watchedSeconds = JSON.parse(sessionStorage.getItem(WATCH_KEY) || '{}');
  let ytLoading = null;
  function loadYouTube() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (!ytLoading) {
      ytLoading = new Promise(resolve => {
        window.onYouTubeIframeAPIReady = () => resolve(window.YT);
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(script);
      });
    }
    return ytLoading;
  }

  let watchTimer = null;
  document.addEventListener('viewerclosed', () => { clearInterval(watchTimer); watchTimer = null; });

  async function openTrackedVideo(row, unit, step, target) {
    const id = itemFromRow(row).youtube;
    document.getElementById('viewerTitle').textContent = row.title;
    document.getElementById('viewerOpen').href = target.href;
    document.getElementById('viewerOpen').hidden = false;
    const progressLabel = document.getElementById('viewerProgress');
    progressLabel.textContent = row.watched ? '✓ Watched' : 'Loading…';
    const frame = document.getElementById('viewerFrame');
    frame.classList.remove('tall');
    frame.innerHTML = '<div id="ytPlayer"></div>';
    document.getElementById('viewer').classList.add('show');
    document.getElementById('viewerClose').focus();

    const YT = await loadYouTube();
    const seen = new Set(watchedSeconds[id] || []);
    let reported = row.watched;
    const player = new YT.Player('ytPlayer', {
      host: 'https://www.youtube-nocookie.com',
      videoId: id,
      playerVars: { rel: 0 }
    });
    clearInterval(watchTimer);
    watchTimer = setInterval(() => {
      if (typeof player.getPlayerState !== 'function') return;
      if (player.getPlayerState() === YT.PlayerState.PLAYING) seen.add(Math.floor(player.getCurrentTime()));
      const length = Math.floor(player.getDuration() || 0);
      if (!length) return;
      const pct = Math.min(100, Math.round(100 * seen.size / length));
      watchedSeconds[id] = Array.from(seen);
      sessionStorage.setItem(WATCH_KEY, JSON.stringify(watchedSeconds));
      if (!reported) progressLabel.textContent = `Watched ${pct}% (90% needed)`;
      if (!reported && pct >= 90) {
        reported = true;
        progressLabel.textContent = '✓ Watched';
        track(unit, step.step, row.title, 'watched');
      }
    }, 1000);
  }

  // A step's check questions, or those of a lesson linked from it.
  function checksBox(unit, step, link) {
    const box = el('div', 'checks');
    const where = box.dataset.where = [unit, step.step, link ? link.level + link.key : ''].join('|');
    box.appendChild(el('div', 'kind-label', '✅ Check your understanding'));
    (link || step).checks.forEach(check => {
      const row = el('form', 'check' + (check.answered ? ' answered' : ''));
      row.appendChild(el('label', 'check-q', check.question));
      const line = el('div', 'check-line');
      const input = el('input', 'check-input');
      input.type = 'text';
      input.autocomplete = 'off';
      input.placeholder = check.answered ? 'Answered correctly' : 'Your answer';
      input.disabled = check.answered || step.state === 'locked';
      const button = el('button', 'btn btn-secondary', check.answered ? '✓ Correct' : 'Check');
      button.type = 'submit';
      button.disabled = check.answered;
      const feedback = el('span', 'check-feedback');
      line.append(input, button, feedback);
      row.appendChild(line);
      const help = checkHelpBox(check);
      if (help) row.appendChild(help);
      row.addEventListener('submit', async e => {
        e.preventDefault();
        if (!input.value.trim()) return;
        button.disabled = true;
        const result = await send({ action: link ? 'link-answer' : 'answer', unit, step: step.step, link: link && link.key, question: check.question, answer: input.value });
        if (result && !result.correct) {
          // render() rebuilt the page; show the message on the new copy of this question
          const again = Array.from(content.querySelectorAll('.check-q')).find(q => q.textContent === check.question && q.closest('.checks').dataset.where === where);
          if (again) {
            const fb = again.parentElement.querySelector('.check-feedback');
            // The help comes with the reply, on the new copy of the question.
            const now = again.parentElement.querySelector('.check-help');
            fb.textContent = '✗ Not quite. ' + (!now ? 'Have another look and try again.' : now.classList.contains('explained') ? 'Read the answer below.' : 'Read the hint below and try again.');
            fb.classList.add('bad');
            again.parentElement.querySelector('.check-input').focus();
          }
        }
      });
      box.appendChild(row);
    });
    return box;
  }

  // The hint after a wrong answer, or the answer explained after the third (checkHelp in vle-rules.js).
  function checkHelpBox(check) {
    if (!check.answer && (!check.hint || check.answered)) return null;
    const box = el('div', 'check-help' + (check.answer ? ' explained' : ''));
    box.setAttribute('role', 'note');
    const part = (label, text) => { const p = el('p'); p.append(el('strong', null, label + ' '), text); box.appendChild(p); };
    if (!check.answer) { part('💡 Hint:', check.hint); return box; }
    part('Answer:', check.answer);
    if (check.explanation) part('Why:', check.explanation);
    if (!check.answered) box.appendChild(el('p', 'check-help-next', 'Now type the answer in the box yourself to finish this question.'));
    return box;
  }

  /* ── Reviews: the teacher worked with the student on a step and asks them to look back ── */

  // At the top of a unit: the steps the teacher has asked this student to review.
  function reviewsNotice(unit) {
    const box = el('div', 'review-notice');
    const open = unit.steps.filter(st => st.review && st.review.open && st.state !== 'locked');
    if (!open.length) { box.hidden = true; return box; }
    box.appendChild(el('p', 'review-notice-title', `📝 Your teacher has asked you to review ${open.length === 1 ? 'a step' : open.length + ' steps'}`));
    const links = el('div', 'review-notice-links');
    open.forEach(st => {
      const b = el('button', 'review-jump', `Step ${st.step}${st.focus ? ' · ' + st.focus : ''}`);
      b.type = 'button';
      b.addEventListener('click', () => {
        const card = document.getElementById(`review-${unit.unit}-${st.step}`);
        if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); const box = card.querySelector('textarea, .review-todo'); if (box) setTimeout(() => box.focus({ preventScroll: true }), 400); }
      });
      links.appendChild(b);
    });
    box.appendChild(links);
    return box;
  }

  function reviewBox(unit, step) {
    const review = step.review;
    const box = el('div', 'review-box');
    box.appendChild(el('div', 'review-box-title', '📝 Review from your teacher'));
    if (review.note) box.appendChild(el('p', 'review-teacher', `What we did: ${review.note}`));
    const last = CONFIDENCE_LEVELS.find(level => level.rating === step.confidence);
    if (last) box.appendChild(el('p', 'confidence-note', `You rated this step ${last.emoji} ${last.label}${ratedWhen(step.ratedAt) ? ' (' + ratedWhen(step.ratedAt) + ')' : ''}.`));

    // Work the teacher set for this student in the step comes first.
    if (review.todo && review.todo.length) {
      const todo = el('div', 'review-todo');
      todo.tabIndex = -1;
      todo.appendChild(el('p', null, 'First finish the work your teacher set you in this step:'));
      const list = el('ul');
      review.todo.forEach(t => list.appendChild(el('li', null, `${t.title} (${t.need === 'watch' ? 'watch it' : t.need === 'quiz' ? 'do the quiz' : 'open it'})`)));
      todo.appendChild(list);
      box.appendChild(todo);
      return box;
    }

    const form = el('form', 'review-form-student');
    const label = el('label', 'confidence-q', 'In a sentence, what did you do with your teacher, and what helped?');
    const text = el('textarea', 'check-input review-input');
    text.id = `review-text-${unit}-${step.step}`;
    label.htmlFor = text.id;
    text.rows = 2; text.maxLength = 600;
    text.value = review.draft || '';
    text.addEventListener('input', () => { review.draft = text.value; msg.textContent = ''; });
    const question = el('div', 'confidence-q', 'How confident do you feel about this step now?');
    question.id = `review-q-${unit}-${step.step}`;
    const options = el('div', 'confidence-options');
    options.setAttribute('role', 'radiogroup');
    options.setAttribute('aria-labelledby', question.id);
    CONFIDENCE_LEVELS.forEach(level => {
      const chosen = review.rating === level.rating;
      const b = el('button', 'confidence-btn level-' + level.rating + (chosen ? ' chosen' : ''));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(chosen));
      b.append(el('span', 'confidence-emoji', level.emoji), el('span', null, level.label));
      b.addEventListener('click', () => {
        review.rating = level.rating;
        msg.textContent = '';
        options.querySelectorAll('.confidence-btn').forEach(x => { const on = x === b; x.classList.toggle('chosen', on); x.setAttribute('aria-checked', String(on)); });
      });
      options.appendChild(b);
    });
    const msg = el('p', 'review-error');
    msg.setAttribute('role', 'alert');
    const submit = el('button', 'btn review-send', 'Send my review');
    submit.type = 'submit';
    form.append(label, text, question, options, submit, msg);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const words = text.value.replace(/\s+/g, ' ').trim();
      if (words.length < REVIEW_MIN) { msg.textContent = 'Write a sentence about what you did, so your teacher can see.'; text.focus(); return; }
      if (!review.rating) { msg.textContent = 'Choose how confident you feel now.'; return; }
      submit.disabled = true;
      const result = await send({ action: 'review', unit, step: step.step, text: words, rating: review.rating });
      if (!result) submit.disabled = false;
    });
    box.appendChild(form);
    return box;
  }

  /* ── Confidence: how sure the student feels about a step (seen by the teacher) ── */
  function confidenceBox(unit, step) {
    const box = el('div', 'confidence');
    const last = CONFIDENCE_LEVELS.find(level => level.rating === step.confidence);

    if (step.review && !step.review.open && step.review.text) {
      box.appendChild(el('p', 'review-done', `✅ You reviewed this step${ratedWhen(step.review.done) ? ' ' + ratedWhen(step.review.done) : ''}: “${step.review.text}”`));
    }

    // Already rated: show the last rating and when, with a button to rate again.
    if (last && !step.rerating) {
      const summary = el('div', 'confidence-last');
      const when = ratedWhen(step.ratedAt);
      summary.append(el('span', 'confidence-q', 'Your confidence:'),
        el('span', 'confidence-chip level-' + last.rating, `${last.emoji} ${last.label}`),
        el('span', 'confidence-when', when ? `rated ${when}` : ''));
      const again = el('button', 'confidence-again', 'Rate again');
      again.type = 'button';
      again.addEventListener('click', () => {
        step.rerating = true;
        const fresh = confidenceBox(unit, step);
        box.replaceWith(fresh);
        const first = fresh.querySelector('.confidence-btn');
        if (first) first.focus();
      });
      summary.appendChild(again);
      box.appendChild(summary);
      box.appendChild(confidenceNote(step));
      return box;
    }

    const question = el('div', 'confidence-q', last ? 'How confident do you feel about this step now?' : 'How confident do you feel about this step?');
    question.id = `conf-${unit}-${step.step}`;
    const options = el('div', 'confidence-options');
    options.setAttribute('role', 'radiogroup');
    options.setAttribute('aria-labelledby', question.id);
    CONFIDENCE_LEVELS.forEach(level => {
      const chosen = step.confidence === level.rating;
      const b = el('button', 'confidence-btn level-' + level.rating + (chosen ? ' chosen' : ''));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(chosen));
      b.append(el('span', 'confidence-emoji', level.emoji), el('span', null, level.label));
      b.addEventListener('click', async () => {
        // Choosing the same rating again still saves, so the date shows when they last checked.
        const before = { confidence: step.confidence, ratedAt: step.ratedAt };
        step.confidence = level.rating; // show the choice straight away
        step.ratedAt = new Date().toISOString();
        step.rerating = false;
        box.replaceWith(confidenceBox(unit, step));
        const result = await send({ action: 'confidence', unit, step: step.step, rating: level.rating });
        if (!result) { Object.assign(step, before); render(); }
      });
      options.appendChild(b);
    });
    box.append(question, options);
    if (last) {
      const cancel = el('button', 'confidence-again', 'Keep my last rating');
      cancel.type = 'button';
      cancel.addEventListener('click', () => { step.rerating = false; box.replaceWith(confidenceBox(unit, step)); });
      box.appendChild(cancel);
    }
    return box;
  }

  function confidenceNote(step) {
    const linked = level => (step.links || []).some(l => l.level === level);
    if (step.confidence <= 2) {
      const hasSupport = step.items.some(row => row.kind === 'support');
      return el('p', 'confidence-note', 'Thanks for being honest. Your teacher can see this and can help.' +
        (hasSupport ? ' The 🤝 extra support in this step may help too.' : linked('easier') ? ' The 🪜 easier lessons in this step may help too.' : ' Try the notes and videos again, or ask in class.') +
        ' Rate it again whenever you feel more sure.');
    }
    return el('p', 'confidence-note', 'Thanks! You can rate it again any time, for example before a test.' +
      (step.confidence === 4 && linked('harder') ? ' Ready for more? Try the 🔭 next level in this step.' : ''));
  }

  /** "22 Dec 2026", or "today" / "yesterday". */
  function ratedWhen(time) {
    const date = time ? new Date(time) : null;
    if (!date || isNaN(date)) return '';
    const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const ago = Math.round((day(new Date()) - day(date)) / 86400000);
    if (ago === 0) return 'today';
    if (ago === 1) return 'yesterday';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function finishBox(unit, step) {
    const box = el('div', 'finish');
    const todo = step.todo || { open: 0, watch: 0, answer: 0, quiz: 0 };
    const parts = [];
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    if (todo.open) parts.push(`open ${plural(todo.open, 'item')}`);
    if (todo.watch) parts.push(`watch ${plural(todo.watch, 'video')}`);
    const mark = (step.items.find(i => i.need === 'quiz' && i.mark) || {}).mark;
    if (todo.quiz) parts.push(mark ? `get ${mark}% in ${todo.quiz === 1 ? 'the quiz' : todo.quiz + ' quizzes'}` : `do ${todo.quiz} quiz${todo.quiz === 1 ? '' : 'zes'}`);
    if (todo.code) parts.push(todo.code === 1 ? 'share your source code' : `share your source code ${todo.code} times`);
    if (todo.answer) parts.push(`answer ${plural(todo.answer, 'question')}`);

    const btn = el('button', 'btn btn-primary finish-btn', "I've finished this step ✓");
    btn.type = 'button';
    btn.disabled = !step.ready;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Saving…';
      await Promise.all(inflight); // let "opened" and "watched" saves land first
      const result = await send({ action: 'complete', unit, step: step.step });
      if (result && result.badge) {
        const finished = units.find(u => u.unit === result.badge);
        if (finished) showBadge(finished, true);
        show(result); // refresh the unit tabs so they show the new badge
      }
      if (!result) { btn.disabled = false; btn.textContent = "I've finished this step ✓"; }
    });
    box.appendChild(btn);
    if (parts.length) box.appendChild(el('span', 'finish-todo', `To finish: ${parts.join(' · ')}`));
    return box;
  }

  window.addEventListener('hashchange', () => { if (units.length) render(); });
  load();
})();
