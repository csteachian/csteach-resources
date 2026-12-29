// Progress reports: courses/admin/report.html (administrators only).
// Makes one student's report for one course between two dates, to print or save as a PDF. The Apps
// Script checks the teacher is in the Admins tab and works out what goes in it with studentReport
// (vle-rules.js). The teacher's comment and the name on the report stay on this page: nothing is saved.
// The dashboard links here with ?c=higher&s=amy@school.org. Add ?demo to try it with a made-up class.

(async function () {
  const page = document.getElementById('page');
  const ADMIN_KEY = 'csteach-admin';
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), maker = $('maker'), paper = $('paper');

  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadHub('../');
  } catch (err) { showLoadError(page, 'courses/data', err); return; }
  const hubCourses = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []);
  const courseInfo = id => hubCourses.find(c => c.id === id) || { id, title: id };
  const configured = Boolean(config.scriptUrl && config.clientId);
  const pageTitle = document.title;
  let demo = params.has('demo');

  let course = '';      // the course whose students are listed
  let unitNames = {};
  let report = null;    // the report on show, as the sheet sent it

  /* ── Sign in ── */

  function showLoading(text) {
    signInBox.hidden = true;
    maker.hidden = true;
    $('loadingText').textContent = text;
    loadingBox.hidden = false;
  }

  function showSignIn(message) {
    loadingBox.hidden = true;
    maker.hidden = true;
    signInBox.hidden = false;
    $('signInMsg').textContent = message || '';
    $('notSetUp').hidden = configured;
    $('googleButton').hidden = !configured;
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
        callback: response => { newGoogleSignIn(response.credential); demo = false; start(); },
        auto_select: true
      });
      window.google.accounts.id.renderButton($('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }

  $('demoButton').addEventListener('click', () => { demo = true; start(); });
  $('signOut').addEventListener('click', () => {
    forgetSignIn();
    localStorage.removeItem(ADMIN_KEY);
    if (window.google && googleReady) window.google.accounts.id.disableAutoSelect();
    demo = false;
    clearReport();
    showSignIn('You have signed out.');
  });

  /* ── Talking to the sheet (or the demo) ── */

  async function api(body) {
    if (demo) {
      const data = demoClass(await loadJSON('../data/higher.json'));
      if (body.action === 'marks-load') return Object.assign({ ok: true, email: 'demo.teacher@example.org' }, marksView(body.course, data));
      const made = studentReport(body, data);
      if (!made.ok) throw new Error(made.error);
      return made;
    }
    const token = currentToken();
    if (!token) throw new Error('Your sign-in has expired. Please sign in again.');
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ token }, body))
    });
    const result = await response.json();
    keepSession(result);
    if (!result.ok) {
      throw new Error(result.error === 'Unknown action.' ? "The course sheet's script needs updating before reports work. Copy in Code.gs and Rules again (see apps-script/README.md)." : result.error || 'Something went wrong.');
    }
    return result;
  }

  /* ── Choosing a course and student ── */

  async function start() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    const pick = $('coursePick');
    const ids = demo ? ['higher'] : hubCourses.map(c => c.id);
    const wanted = pick.value || params.get('c') || localStorage.getItem('csteach-marks-course') || 'higher';
    pick.innerHTML = '';
    ids.forEach(id => pick.appendChild(new Option(courseInfo(id).title, id)));
    pick.value = ids.includes(wanted) ? wanted : ids[0];
    const day = days => new Date(Date.now() - days * 86400000).toLocaleDateString('en-CA');
    if (!$('from').value) $('from').value = day(28);
    if (!$('to').value) $('to').value = day(0);
    await loadCourse(pick.value);
    if (params.get('s') && $('student').value === params.get('s').toLowerCase()) makeReport();
  }

  async function loadCourse(id) {
    showLoading(demo ? 'Loading the demo…' : 'Loading students from the course sheet…');
    clearReport();
    try {
      const result = await api({ action: 'marks-load', course: id });
      course = id;
      unitNames = {};
      const entry = courseInfo(id);
      if (entry.data) {
        try { (await loadJSON('../' + entry.data)).units.forEach(u => { unitNames[u.id] = u.title; }); } catch (err) { /* ids instead */ }
      }
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email);
      $('who').textContent = demo ? 'Demo teacher' : `Signed in as ${result.email}`;
      $('demoBanner').hidden = !demo;
      $('backToDash').href = './' + (demo ? '?demo' : '') + '#' + id;
      const pick = $('student');
      pick.innerHTML = '';
      pick.appendChild(new Option('Choose a student', ''));
      result.students.forEach(s => pick.appendChild(new Option(s.email + (s.groups.length ? ` (${s.groups.join(', ')})` : ''), s.email)));
      const wanted = String(params.get('s') || '').toLowerCase();
      pick.value = result.students.some(s => s.email === wanted) ? wanted : '';
      loadingBox.hidden = true;
      maker.hidden = false;
      note(result.students.length ? '' : 'Nobody is registered for this course yet. Add students to the Access tab first.', true);
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      if (/not an administrator/i.test(err.message)) localStorage.removeItem(ADMIN_KEY);
      showSignIn(err.message);
    }
  }

  function note(text, bad) {
    $('note').textContent = text;
    $('note').classList.toggle('bad', Boolean(bad));
  }

  /** Takes the report away, so what is on show always matches the student and dates chosen above it. */
  function clearReport() {
    report = null;
    paper.hidden = true;
    paper.innerHTML = '';
    $('options').hidden = true;
    document.title = pageTitle;
  }

  let asking = 0; // only the latest request may show its report
  async function makeReport() {
    const email = $('student').value;
    if (!email) { note('Choose a student.', true); $('student').focus(); return; }
    const mine = ++asking;
    clearReport();
    note(demo ? 'Making the report…' : 'Making the report from the course sheet. This can take a few seconds…');
    $('make').disabled = true;
    try {
      const result = await api({ action: 'report', course, email, from: $('from').value, to: $('to').value });
      if (mine !== asking) return;
      report = result.report;
      const hidden = everyMark(report).filter(m => !m.released).length;
      $('hiddenBox').hidden = !hidden;
      $('hiddenBox').querySelector('input').checked = false;
      $('hiddenText').textContent = `${hidden} mark${hidden === 1 ? '' : 's'} not shown to students yet`;
      $('name').placeholder = email;
      $('options').hidden = false;
      note(report.undated ? `${report.undated} mark${report.undated === 1 ? ' has' : 's have'} no date, or one not written like 2026-12-03, so ${report.undated === 1 ? 'it is' : 'they are'} left out. Add the date in the markbook to include ${report.undated === 1 ? 'it' : 'them'}.` : '', true);
      draw();
    } catch (err) {
      if (mine === asking) note(err.message, true);
    } finally {
      if (mine === asking) $('make').disabled = false;
    }
  }

  function changed() {
    asking++; // an answer still on its way is for the old choice
    $('make').disabled = false;
    clearReport();
    note('');
  }
  $('form').addEventListener('submit', e => { e.preventDefault(); makeReport(); });
  $('coursePick').addEventListener('change', () => { changed(); newStudent(); loadCourse($('coursePick').value); });
  $('student').addEventListener('change', () => { changed(); newStudent(); });
  ['from', 'to'].forEach(id => $(id).addEventListener('change', changed));
  ['name', 'comment'].forEach(id => $(id).addEventListener('input', draw));
  $('parts').addEventListener('change', draw);
  $('print').addEventListener('click', () => window.print());

  /** One student's name and comment must never end up on another's report. */
  function newStudent() {
    $('name').value = '';
    $('comment').value = '';
  }

  /* ── The report ── */

  const unitName = id => unitNames[id] || id;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const everyMark = r => r.units.flatMap(u => u.steps.flatMap(s => s.marks)).concat(r.marks);
  const level = rating => { const l = CONFIDENCE_LEVELS[rating - 1]; return `${l.emoji} ${l.label}`; };
  function showDate(value) {
    const date = value ? new Date(value) : null;
    return date && !isNaN(date) ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' }) : '';
  }
  const on = value => (showDate(value) ? ` (${showDate(value)})` : '');

  /** The report with only the parts that are ticked, and without steps that leaves empty. */
  function chosen(parts) {
    const marks = list => (parts.has('marks') ? list.filter(m => m.released || parts.has('hidden')) : []);
    const units = report.units.map(u => ({ unit: u.unit, steps: u.steps.map(s => Object.assign({}, s, {
      marks: marks(s.marks),
      scores: parts.has('marks') ? s.scores : [],
      checks: parts.has('checks') ? s.checks : [],
      ratings: parts.has('ratings') ? s.ratings : [],
      reviews: parts.has('reviews') ? s.reviews : []
    })).filter(s => s.inRange || s.knew || s.marks.length || s.scores.length || s.checks.length || s.ratings.length || s.reviews.length) })).filter(u => u.steps.length);
    return Object.assign({}, report, { units, marks: marks(report.marks), scores: parts.has('marks') ? report.scores : [] });
  }

  function draw() {
    if (!report) return;
    const parts = new Set([...$('parts').querySelectorAll('input:checked')].map(b => b.value));
    const r = chosen(parts);
    const name = $('name').value.trim() || r.email;
    const title = courseInfo(r.course).title;
    const dates = `${showDate(r.from)} to ${showDate(r.to)}`;
    document.title = `${name} - ${title} progress report ${r.from} to ${r.to}`; // the PDF's file name
    paper.innerHTML = '';

    const head = el('header', 'r-head');
    const about = el('div');
    about.append(el('p', 'r-soft', `${title} progress report`), el('h2', null, name), el('p', null, dates));
    const small = [name === r.email ? '' : r.email, r.groups.join(', ')].filter(Boolean).join(' · ');
    if (small) about.appendChild(el('p', 'r-soft', small));
    const logo = el('img');
    logo.src = '../../assets/images/new_csteach_logo.png';
    logo.alt = 'csteach.uk';
    head.append(about, logo);
    paper.appendChild(head);

    if (parts.has('summary')) paper.appendChild(summary(r, parts.has('marks')));
    const comment = $('comment').value.trim();
    if (comment) paper.append(el('h3', null, "Teacher's comment"), el('p', 'r-said', comment));
    if (parts.has('highlights')) highlights(r);

    r.units.forEach(u => {
      const section = el('section');
      section.appendChild(el('h3', null, unitName(u.unit)));
      u.steps.forEach(s => section.appendChild(stepBox(s)));
      paper.appendChild(section);
    });
    if (r.marks.length || r.scores.length) {
      const section = el('section');
      section.appendChild(el('h3', null, 'Other marks and practice'));
      r.marks.forEach(m => section.appendChild(line(`${m.unit ? unitName(m.unit) : 'Whole course'}: `, markText(m))));
      r.scores.forEach(s => section.appendChild(line('Practice: ', scoreText(s))));
      paper.appendChild(section);
    }
    if (!r.units.length && !r.marks.length && !r.scores.length) paper.appendChild(el('p', 'r-line', 'Nothing was recorded between these dates.'));
    if (parts.has('todo') && r.progress.total) stillToDo(r);
    paper.appendChild(el('p', 'r-foot', `Made on ${showDate(new Date())} from csteach.uk course records.`));
    paper.hidden = false;
  }

  function line(label, text) {
    const p = el('p', 'r-line');
    p.append(el('b', null, label), text);
    return p;
  }

  const markText = m => `${m.source ? m.source + ', ' : ''}${m.task}: ${m.mark}/${m.max} (${m.percent}%)${on(m.date)}`;
  const scoreText = s => `${practiceName(s)}: best ${s.best}%${s.tries > 1 ? `, latest ${s.latest}%, ${s.tries} tries` : ', 1 try'}${on(s.time)}`;

  function summary(r, withMarks) {
    const box = el('div', 'r-stats');
    const stat = (value, label) => { const d = el('div'); d.append(el('b', null, value), label); box.appendChild(d); };
    stat(String(r.units.reduce((n, u) => n + u.steps.filter(s => s.inRange).length, 0)), 'steps completed between these dates');
    const knew = r.units.reduce((n, u) => n + u.steps.filter(s => s.knew && !s.inRange).length, 0);
    if (knew) stat(String(knew), `${knew === 1 ? 'step' : 'steps'} they showed they already knew`);
    if (withMarks) {
      const marks = everyMark(r);
      stat(marks.length ? Math.round(marks.reduce((n, m) => n + m.percent, 0) / marks.length) + '%' : '–', marks.length ? `average of ${plural(marks.length, 'mark')}` : 'no marks for these dates');
    }
    const { done, total } = r.progress;
    stat(total ? Math.round(100 * done / total) + '%' : '–', `of the course done so far (${done} of ${plural(total, 'step')})`);
    return box;
  }

  function highlights(r) {
    const found = reportHighlights(r);
    if (!found.strengths.length && !found.focus.length) return;
    const box = el('div', 'r-two');
    [['Strengths', found.strengths, 'None stand out yet.'], ['Areas to focus on', found.focus, 'None from these dates.']].forEach(([title, topics, none]) => {
      const side = el('section');
      side.appendChild(el('h3', null, title));
      if (!topics.length) side.appendChild(el('p', 'r-soft', none));
      const list = el('ul');
      topics.forEach(t => {
        const item = el('li', null, t.name);
        const why = [t.unit ? unitName(t.unit) : '', t.percent === null ? '' : `${t.percent}%`, t.rating === null ? '' : level(t.rating)].filter(Boolean).join(' · ');
        item.append(document.createElement('br'), el('span', 'r-soft', why));
        list.appendChild(item);
      });
      if (topics.length) side.appendChild(list);
      box.appendChild(side);
    });
    paper.appendChild(box);
  }

  function stepBox(s) {
    const box = el('div', 'r-step');
    const head = el('div', 'r-step-head');
    head.appendChild(el('h4', null, `Step ${s.step}${s.name ? ': ' + s.name : ''}`));
    head.appendChild(s.inRange ? el('span', 'r-done', `✓ Completed ${showDate(s.completed)}`)
      : s.knew ? el('span', 'r-done', `✓ Showed they already knew this ${showDate(s.knew)}`)
      : el('span', null, !s.completed ? 'Not completed yet' : `Completed ${showDate(s.completed)}`));
    box.appendChild(head);

    const linked = from => (from ? ` (${[courseInfo(from.course).title, from.name].filter(Boolean).join(', ')})` : '');
    s.marks.forEach(m => box.appendChild(line('Mark: ', markText(m))));
    s.scores.forEach(x => box.appendChild(line(x.resource === 'quiz' ? 'Quiz: ' : 'Practice: ', scoreText(x) + linked(x.from))));

    if (s.checks.length) {
      const table = el('table');
      const row = table.createTHead().insertRow();
      ['Check question', "Student's answer", 'Correct answer'].forEach(t => row.appendChild(el('th', null, t)));
      const body = table.createTBody();
      s.checks.forEach(c => {
        const tr = body.insertRow();
        const question = tr.insertCell();
        question.textContent = c.question;
        if (c.from) question.appendChild(el('small', null, `From another level${linked(c.from)}`));
        const last = c.tries[c.tries.length - 1];
        const answer = t => t.answer || 'Answer not recorded';
        const given = tr.insertCell();
        given.textContent = `${last.right ? '✓' : '✗'} ${answer(last)}`;
        const before = c.tries.slice(0, -1);
        if (before.length) given.appendChild(el('small', null, `Tried first: ${before.map(answer).join('; ')}`));
        // The right answer stays off the page while the student still has to work it out.
        tr.insertCell().textContent = c.correct || (c.solved ? 'Question no longer in the course' : 'Still to be answered');
      });
      box.appendChild(table);
    }

    if (s.ratings.length) box.appendChild(line('Confidence: ', s.ratings.map(x => level(x.rating) + on(x.time)).join(', then ')));
    s.reviews.forEach(x => {
      box.appendChild(line('Support given: ', (x.note || 'Worked on this step with the teacher') + on(x.asked)));
      box.appendChild(line("Student's review: ", x.text ? `“${x.text}”${on(x.done)}` : 'Not written yet'));
    });
    return box;
  }

  function stillToDo(r) {
    const section = el('section');
    section.appendChild(el('h3', null, `Still to do, as of ${showDate(new Date())}`));
    if (!r.todo.length) section.appendChild(el('p', null, 'Every step in the course is done.'));
    const list = el('ul');
    r.todo.forEach(u => {
      const item = el('li');
      item.append(el('b', null, `${unitName(u.unit)} (${plural(u.left.length, 'step')} left): `), u.left.join('; '));
      list.appendChild(item);
    });
    section.appendChild(list);
    paper.appendChild(section);
  }

  start();
})();
