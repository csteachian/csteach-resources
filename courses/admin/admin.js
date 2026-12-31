// Admin dashboard: courses/admin/ (index.html). Not linked for students: the course hub
// only shows a link to it once this browser has signed in here as an administrator.
// Teachers sign in with Google. The Apps Script only sends the data back if their email
// is in the Admins tab of the course sheet, so nothing is visible to anyone else.
// Add ?demo to the address (or press "Try the demo") to see it with made-up students.

(async function () {
  const page = document.getElementById('page');
  const ADMIN_KEY = 'csteach-admin';    // the email that last opened this dashboard as an administrator

  const signInBox = document.getElementById('signIn');
  const loadingBox = document.getElementById('loading');
  const dash = document.getElementById('dash');
  const table = document.getElementById('table');
  const search = document.getElementById('search');
  const groupFilter = document.getElementById('groupFilter');
  const sortBy = document.getElementById('sortBy');

  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadHub('../');
  } catch (err) { showLoadError(page, 'courses/data', err); return; }

  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let courses = [];
  let selected = null;
  const openRows = new Set();

  // Course and unit names come from the course files in courses/data, when there is one.
  const courseFiles = {};
  async function courseInfo(id) {
    if (courseFiles[id] !== undefined) return courseFiles[id];
    const entry = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id);
    courseFiles[id] = { title: entry ? entry.title : id, units: [] };
    if (entry && entry.data) {
      try { courseFiles[id] = useSheetTitle(await loadJSON('../' + entry.data), entry); } catch (err) { /* names fall back to ids */ }
    }
    return courseFiles[id];
  }
  const courseTitle = id => (hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id) || {}).title || id;
  const unitInfo = (courseId, unitId) => ((courseFiles[courseId] && courseFiles[courseId].units) || []).find(u => u.id === unitId) || { id: unitId, title: unitId, emoji: '' };

  /* ── Sign in (same Google sign-in as the student page) ── */

  function getToken() { return currentToken(); } // courses.js: a session or Google token

  function showLoading(text) {
    signInBox.hidden = true;
    dash.hidden = true;
    document.getElementById('loadingText').textContent = text;
    loadingBox.hidden = false;
  }

  function showSignIn(message) {
    loadingBox.hidden = true;
    dash.hidden = true;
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

  document.getElementById('demoButton').addEventListener('click', () => { demo = true; load(); });
  document.getElementById('refresh').addEventListener('click', () => load());

  /* ── Data ── */

  async function fetchAdmin() {
    if (demo) return demoData();
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'admin', token: getToken() })
    });
    const result = await response.json();
    keepSession(result);
    if (!result.ok) throw new Error(result.error || 'Something went wrong.');
    return result;
  }

  // Made-up students for the demo (demo-class.js), built with the same rules as the real sheet.
  let demoState = null;
  const demoView = () => adminView(demoState).filter(c => c.students.length); // National 5 is only there for what they bring from it
  async function demoData() {
    demoState = demoClass(await courseInfo('higher'), await courseInfo('n5'));
    return { ok: true, email: 'demo.teacher@example.org', courses: demoView() };
  }

  async function load() {
    if (!demo && !getToken()) { showSignIn(); return; }
    showLoading(demo ? 'Loading the demo…' : 'Loading every course and student from the course sheet…');
    try {
      const result = await fetchAdmin();
      courses = result.courses;
      await Promise.all(courses.map(c => courseInfo(c.course)));
      loadingBox.hidden = true;
      dash.hidden = false;
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email); // lets the course hub show the dashboard link
      document.getElementById('builderLink').href = 'builder.html' + (demo ? '?demo' : '');
      document.getElementById('marksLink').href = 'marks.html' + (demo ? '?demo' : '');
      document.getElementById('passesLink').href = 'passes.html' + (demo ? '?demo' : '');
      document.getElementById('reportLink').href = 'report.html' + (demo ? '?demo' : '');
      document.getElementById('practiceLink').href = 'practice.html' + (demo ? '?demo' : '');
      document.getElementById('demoBanner').hidden = !demo;
      renderCourses();
      const fromHash = courses.find(c => '#' + c.course === location.hash);
      if (fromHash || selected) selectCourse((fromHash || courses.find(c => c.course === selected.course) || courses[0]).course);
      else if (courses.length === 1) selectCourse(courses[0].course);
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      if (/not an administrator/i.test(err.message)) localStorage.removeItem(ADMIN_KEY);
      showSignIn(err.message);
    }
  }

  /* ── Display ── */

  const pct = (done, total) => total ? Math.round(100 * done / total) : 0;

  function ago(iso) {
    if (!iso) return { text: 'Not started', days: Infinity };
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    if (days <= 0) return { text: 'Today', days };
    if (days === 1) return { text: 'Yesterday', days };
    return { text: `${days} days ago`, days };
  }

  function renderCourses() {
    const cards = document.getElementById('courseCards');
    cards.innerHTML = '';
    if (!courses.length) {
      cards.appendChild(el('p', 'no-items', 'No courses yet. Add lessons to the Lessons tab and students to the Access tab.'));
      return;
    }
    courses.forEach(c => {
      const info = courseFiles[c.course] || { title: c.course };
      const done = c.students.reduce((n, s) => n + s.done, 0);
      const total = c.students.reduce((n, s) => n + s.total, 0);
      const badges = c.students.reduce((n, s) => n + s.badges, 0);
      const card = el('button', 'course-card' + (selected && selected.course === c.course ? ' active' : ''));
      card.type = 'button';
      card.appendChild(el('span', 'cc-title', info.title));
      const stats = el('span', 'cc-stats');
      [[c.students.length, 'students'], [pct(done, total) + '%', 'average progress'], [badges, 'badges earned']].forEach(([value, label]) => {
        const stat = el('span');
        stat.append(el('b', null, String(value)), label);
        stats.appendChild(stat);
      });
      card.appendChild(stats);
      card.addEventListener('click', () => { history.replaceState(null, '', '#' + c.course); selectCourse(c.course); });
      cards.appendChild(card);
    });
  }

  function selectCourse(id) {
    selected = courses.find(c => c.course === id);
    if (!selected) return;
    renderCourses();
    const info = courseFiles[id] || { title: id };
    document.getElementById('courseDetail').hidden = false;
    document.getElementById('detailTitle').textContent = info.title;
    document.getElementById('marksLink').href = `marks.html?c=${encodeURIComponent(id)}${demo ? '&demo' : ''}`;
    document.getElementById('reportLink').href = `report.html?c=${encodeURIComponent(id)}${demo ? '&demo' : ''}`;
    const groups = [...new Set(selected.students.flatMap(s => s.groups))].sort();
    groupFilter.innerHTML = '';
    groupFilter.appendChild(new Option('All groups', ''));
    groups.forEach(g => groupFilter.appendChild(new Option(g, g)));
    groupFilter.hidden = !groups.length;
    const sortBefore = document.getElementById('sortBefore'), from = beforeCourse();
    sortBefore.textContent = `Sort: most to build on from ${courseTitle(from)}`;
    sortBefore.hidden = sortBefore.disabled = !from;
    if (!from && sortBy.value === 'before') sortBy.value = 'email';
    renderTable();
  }

  // What students bring from the course before (National 5 on Higher, Higher on Advanced Higher). A sheet whose script is older sends none.
  const needs = s => (s.brought && s.brought.needs) || [];
  const beforeCourse = () => (selected.students.find(s => s.brought) || { brought: {} }).brought.course || '';
  const markText = m => `${m.mark}/${m.max} (${m.percent}%)`;

  function visibleStudents() {
    const q = search.value.trim().toLowerCase();
    const g = groupFilter.value;
    const list = selected.students.filter(s => (!q || s.email.includes(q)) && (!g || s.groups.includes(g)));
    const by = {
      email: (a, b) => a.email.localeCompare(b.email),
      progress: (a, b) => pct(b.done, b.total) - pct(a.done, a.total),
      least: (a, b) => pct(a.done, a.total) - pct(b.done, b.total),
      active: (a, b) => (b.lastActive || '').localeCompare(a.lastActive || ''),
      inactive: (a, b) => (a.lastActive || '').localeCompare(b.lastActive || ''),
      // Most steps rated 1–2 first, then lowest average; students who haven't rated go last.
      before: (a, b) => needs(b).length - needs(a).length,
      confidence: (a, b) => (b.lowConfidence - a.lowConfidence) || ((a.confidence || 9) - (b.confidence || 9))
    }[sortBy.value];
    return list.sort(by);
  }

  function renderTable() {
    const students = visibleStudents();
    const units = selected.units;
    const done = selected.students.reduce((n, s) => n + s.done, 0);
    const total = selected.students.reduce((n, s) => n + s.total, 0);
    document.getElementById('detailSummary').textContent =
      `${selected.students.length} student${selected.students.length === 1 ? '' : 's'} registered · ${pct(done, total)}% of all steps done` +
      (students.length !== selected.students.length ? ` · showing ${students.length}` : '');

    renderQuestions(students);
    renderStuck(students);
    renderBefore(students);
    renderSupport(students);
    renderReviews(students);
    table.innerHTML = '';
    const head = table.createTHead().insertRow();
    const from = beforeCourse(), columns = units.length + (from ? 6 : 5);
    ['Student', 'Overall', 'Confidence'].concat(from ? `From ${courseTitle(from)}` : []).forEach(h => head.appendChild(el('th', null, h)));
    units.forEach(u => {
      const info = unitInfo(selected.course, u);
      const th = el('th', 'unit-col', `${info.emoji || ''} ${info.title}`.trim());
      head.appendChild(th);
    });
    head.appendChild(el('th', null, 'Badges'));
    head.appendChild(el('th', null, 'Last active'));

    const body = table.createTBody();
    if (!students.length) {
      const row = body.insertRow();
      const cell = row.insertCell();
      cell.colSpan = columns;
      cell.className = 'no-students';
      cell.textContent = selected.students.length ? 'No students match.' : 'Nobody is registered for this course yet. Add them to the Access tab.';
      return;
    }

    students.forEach(s => {
      const row = body.insertRow();
      row.className = 'student' + (openRows.has(s.email) ? ' open' : '');
      const who = row.insertCell();
      who.className = 'student-email';
      who.append(s.email);
      if (s.groups.length) { who.appendChild(document.createElement('br')); who.appendChild(el('span', 'groups', s.groups.join(', '))); }

      const overall = row.insertCell();
      const wrap = el('div', 'overall');
      const bar = el('div', 'bar');
      const fill = el('i');
      fill.style.width = pct(s.done, s.total) + '%';
      bar.appendChild(fill);
      wrap.append(bar, el('span', null, pct(s.done, s.total) + '%'));
      overall.appendChild(wrap);
      row.insertCell().appendChild(confidenceBadge(s));
      if (from) row.insertCell().appendChild(beforeBadge(s));

      units.forEach(u => {
        const cell = row.insertCell();
        const p = s.units[u];
        if (!p) { cell.className = 'unit-cell na'; cell.textContent = '—'; cell.title = 'Not given to this student'; return; }
        cell.className = 'unit-cell' + (p.badge ? ' complete' : '');
        cell.append(p.badge ? `🏅 ${p.done}/${p.total}` : `${p.done}/${p.total}`);
        if (p.attempts >= 3) cell.appendChild(el('span', 'warn', '⚠'));
        const build = needs(s).filter(n => n.unit === u).length;
        if (build) cell.appendChild(el('span', 'low-conf', '🧱'));
        if (p.lowConfidence) cell.appendChild(el('span', 'low-conf', '😟'));
        const mini = el('span', 'mini');
        const m = el('i');
        m.style.width = pct(p.done, p.total) + '%';
        mini.appendChild(m);
        cell.appendChild(mini);
        cell.title = (p.current ? `Up next: step ${p.current.step}${p.current.section ? ' (' + p.current.section + ')' : ''}` : 'Unit complete') +
          (p.lowConfidence ? `\nNot confident about ${p.lowConfidence} step${p.lowConfidence === 1 ? '' : 's'}` : '') +
          (build ? `\n${build} step${build === 1 ? '' : 's'} to come build${build === 1 ? 's' : ''} on something they found hard in ${courseTitle(from)}` : '');
      });

      row.insertCell().textContent = `${s.badges}`;
      const seen = ago(s.lastActive);
      const last = row.insertCell();
      last.textContent = seen.text;
      last.className = 'last-active' + (seen.days >= 7 ? ' stale' : '');
      if (s.lastActive) last.title = new Date(s.lastActive).toLocaleString('en-GB');

      row.addEventListener('click', () => {
        if (openRows.has(s.email)) openRows.delete(s.email); else openRows.add(s.email);
        renderTable();
      });
      if (openRows.has(s.email)) detailRow(body, s, units, columns);
    });
  }

  function detailRow(body, s, units, columns) {
    const row = body.insertRow();
    row.className = 'detail';
    const cell = row.insertCell();
    cell.colSpan = columns;
    const report = el('a', 'btn btn-secondary report-link', '📄 Progress report…');
    report.href = `report.html?c=${encodeURIComponent(selected.course)}&s=${encodeURIComponent(s.email)}${demo ? '&demo' : ''}`;
    cell.appendChild(report);
    if (s.github) {
      const line = el('p', 'muted', 'GitHub: ');
      line.appendChild(codeLink(s.github));
      cell.appendChild(line);
    }
    const list = el('ul', 'detail-list');
    if (s.brought) list.appendChild(beforeItem(s.brought));
    units.forEach(u => {
      const p = s.units[u];
      if (!p) return;
      const info = unitInfo(selected.course, u);
      const item = el('li');
      item.appendChild(el('b', null, `${info.emoji || ''} ${info.title} · ${p.done} of ${p.total} step${p.total === 1 ? '' : 's'}`.trim()));
      if (p.badge) {
        const when = typeof p.badge === 'string' ? ` on ${new Date(p.badge).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
        item.appendChild(el('div', null, `🏅 Badge earned${when}${p.badgeHow ? `: ${p.badgeHow}` : ' for finishing the unit'}`));
      } else if (p.current) {
        item.appendChild(el('div', null, `Up next: ${stepName(p.current).replace(/^Step/, 'step')}`));
        const t = p.current.todo;
        if (t && (t.open || t.watch || t.answer || t.quiz || t.code)) {
          const needs = [];
          if (t.open) needs.push(`${t.open} to open`);
          if (t.watch) needs.push(`${t.watch} video${t.watch === 1 ? '' : 's'} to watch`);
          if (t.quiz) needs.push(`${t.quiz} quiz${t.quiz === 1 ? '' : 'zes'} to ${p.stuck ? `reach ${p.stuck.mark}% in` : 'do'}`);
          if (t.code) needs.push('source code to share');
          if (t.answer) needs.push(`${t.answer} question${t.answer === 1 ? '' : 's'} to answer`);
          item.appendChild(el('div', 'muted', `Still to do in this step: ${needs.join(', ')}`));
        }
      }
      const shown = p.understanding;
      if (shown && !p.badge && p.done === p.total) {
        const best = q => `${q.title} (${q.best == null ? 'not tried' : `best ${q.best}%`})`;
        const left = shown.quizzes.filter(q => !q.passed);
        item.appendChild(el('div', 'muted', `Every step done. For the badge: ${left.length ? `${shown.mark}% or more in ${left.map(best).join(', ')}, or in a check test` : `${shown.mark}% or more in a check test`}${shown.test == null ? '' : ` (best so far ${shown.test}%)`}`));
      }
      if (p.known && p.known.length) item.appendChild(el('div', 'muted', `💡 Already knew step${p.known.length === 1 ? '' : 's'} ${p.known.join(', ')} (show what you know)`));
      if (p.knownMiss) item.appendChild(el('div', 'muted', `💡 Show what you know ended at step ${p.knownMiss.step}: ${p.knownMiss.detail}`));
      if (p.attempts) item.appendChild(el('div', p.attempts >= 3 ? 'warn' : 'muted', `${p.attempts} wrong check answer${p.attempts === 1 ? '' : 's'}`));
      // Only the low ratings (😟 / 😕), so a long unit stays short; the rest are summed up.
      if (p.confidence && p.confidence.length) {
        const low = p.confidence.filter(r => r.rating <= 2);
        const rated = el('div', 'conf-list');
        if (low.length) {
          rated.appendChild(el('span', 'muted', 'Low confidence: '));
          low.forEach(r => {
            const level = CONFIDENCE_LEVELS[r.rating - 1];
            const chip = el('span', 'conf-chip level-' + r.rating, `${level.emoji} ${stepName(r)}`);
            chip.title = level.label + (ratedWhen(r.time) ? `, rated ${ratedWhen(r.time)}` : '');
            rated.appendChild(chip);
          });
        }
        const fine = p.confidence.length - low.length;
        const steps = n => `${n} rated step${n === 1 ? '' : 's'}`;
        if (!low.length) rated.appendChild(el('span', 'muted', `Confidence: no low ratings (${steps(fine)})`));
        else if (fine) rated.appendChild(el('span', 'muted', fine === 1 ? 'Confident about the other rated step' : `Confident about the other ${steps(fine)}`));
        item.appendChild(rated);
      }
      const build = needs(s).filter(n => n.unit === u);
      const tests = s.brought && s.brought.units[u];
      if (build.length || tests) {
        const box = el('div', 'linked-list');
        box.appendChild(el('span', 'muted', `From ${courseTitle(s.brought.course)}:`));
        if (tests) tests.tasks.forEach(t => box.appendChild(el('div', 'linked-line' + (t.percent < BEFORE_LOW ? ' warn' : ''), `📋 ${t.task}: ${markText(t)}`)));
        build.forEach(n => {
          const line = el('div', 'linked-line', `🧱 ${stepName(n)}`);
          line.appendChild(el('span', 'muted', ` builds on ${n.from.map(l => `${l.name} (${beforeReasons(l)})`).join('; ')}`));
          box.appendChild(line);
        });
        item.appendChild(box);
      }
      if (p.linked && p.linked.length) {
        const box = el('div', 'linked-list');
        box.appendChild(el('span', 'muted', 'Other levels tried:'));
        p.linked.forEach(l => {
          const line = el('div', 'linked-line', `${l.level === 'harder' ? '🔭' : '🪜'} ${courseTitle(l.course)} · ${l.name}: ${linkResult(l)}`);
          line.appendChild(el('span', 'muted', `${ratedWhen(l.time) ? ', ' + ratedWhen(l.time) : ''} (from ${stepName(l).replace(/^Step/, 'step')})`));
          box.appendChild(line);
        });
        item.appendChild(box);
      }
      addMarks(item, (s.marks || []).filter(m => m.unit === u), (s.practice || []).filter(x => x.unit === u));
      list.appendChild(item);
    });
    // Marks for the whole course (or a unit this student wasn't given), and practice pages opened on their own.
    const shown = units.filter(u => s.units[u]);
    const marks = (s.marks || []).filter(m => !shown.includes(m.unit));
    const practice = (s.practice || []).filter(x => !shown.includes(x.unit));
    if (marks.length || practice.length) {
      const item = el('li');
      item.appendChild(el('b', null, '📋 Whole course'));
      addMarks(item, marks, practice);
      list.appendChild(item);
    }
    cell.appendChild(list);
  }

  // The course before, in the table: the final mark, and how many steps to come build on something they found hard.
  function beforeBadge(s) {
    const box = el('span', 'conf-badge');
    if (!s.brought) { box.textContent = '—'; box.title = 'Nothing recorded'; box.classList.add('muted'); return box; }
    const f = s.brought.final;
    if (f) box.append(f.total ? markText(f.total) : f.paper ? `Paper ${markText(f.paper)}` : `Assignment ${markText(f.assignment)}`);
    if (needs(s).length) box.appendChild(el('span', 'conf-low before-count', `🧱 ${needs(s).length} to build on`));
    if (!box.childNodes.length) box.textContent = `${s.brought.done}/${s.brought.total} steps`;
    return box;
  }

  function beforeItem(b) {
    const item = el('li');
    item.appendChild(el('b', null, `🧱 From ${courseTitle(b.course)} · ${b.done} of ${b.total} steps`));
    const f = b.final;
    if (!f) item.appendChild(el('div', 'muted', 'No final marks yet. Add them in the markbook.'));
    else [['Question paper', f.paper], ['Assignment', f.assignment], ['Total', f.total]].filter(x => x[1]).forEach(([name, m]) => item.appendChild(el('div', m.percent < BEFORE_LOW ? 'warn' : null, `${name}: ${markText(m)}`)));
    // Tests in units this course doesn't have, such as Computer Systems on Advanced Higher. The others are beside their unit.
    Object.keys(b.units).filter(u => !selected.units.includes(u)).flatMap(u => b.units[u].tasks).filter(t => !isFinal(t))
      .forEach(t => item.appendChild(el('div', t.percent < BEFORE_LOW ? 'warn' : null, `📋 ${t.task}: ${markText(t)}`)));
    item.appendChild(el('div', 'muted', b.needs.length ? `${b.needs.length} step${b.needs.length === 1 ? '' : 's'} to come build on something they found hard` : 'Nothing found hard that a step to come builds on'));
    return item;
  }

  // Steps to come that build on something students (those shown) found hard in the course before, in course
  // order, so the teacher can plan support before the class gets there.
  function renderBefore(students) {
    const groups = beforeGroups(selected.units, students);
    const box = document.getElementById('beforeBox');
    box.hidden = !groups.length;
    if (!groups.length) return;
    const people = new Set(groups.flatMap(g => g.students.map(x => x.email))).size;
    const holder = document.getElementById('beforeList');
    document.getElementById('beforeSummary').textContent = `🧱 From ${courseTitle(beforeCourse())}: ${groups.length} step${groups.length === 1 ? '' : 's'} to come where ${people} student${people === 1 ? '' : 's'} may need support. Show who and why`;
    holder.innerHTML = '';
    holder.appendChild(el('p', 'muted', 'In course order. A name goes when that student finishes the step, or rates it 🙂 or 😄.'));
    groups.forEach(g => {
      const info = unitInfo(selected.course, g.unit);
      const row = el('div', 'support-row');
      row.appendChild(el('div', 'support-step', `${info.emoji || ''} ${info.title} · ${stepName(g)}`.trim()));
      const who = el('div', 'support-who');
      who.appendChild(el('span', 'support-count', `${g.students.length} student${g.students.length === 1 ? '' : 's'}`));
      g.students.forEach(x => {
        const chip = el('span', 'conf-chip', `${x.email.split('@')[0]}: ${x.from.map(l => `${l.name} (${beforeReasons(l)})`).join('; ')}`);
        chip.title = x.email;
        who.appendChild(chip);
      });
      row.appendChild(who);
      holder.appendChild(row);
    });
  }

  function addMarks(item, marks, practice) {
    if (marks.length) {
      const box = el('div', 'linked-list');
      box.appendChild(el('span', 'muted', 'Marks:'));
      marks.forEach(m => {
        const line = el('div', 'linked-line', `📋 ${m.source ? m.source + ' · ' : ''}${m.task}: ${m.mark}/${m.max} (${m.percent}%)`);
        line.appendChild(el('span', 'muted', `${ratedWhen(m.date) ? ', ' + ratedWhen(m.date) : ''}${m.released ? '' : ' · not shown to student'}`));
        box.appendChild(line);
        if (m.reflection) {
          if (m.reflection.done) box.appendChild(Reflection.summary(m.reflection));
          else box.appendChild(el('div', 'muted', 'Reflection started, not finished'));
        } else if (m.reflection === null && m.released) box.appendChild(el('div', 'muted', 'No reflection yet'));
      });
      item.appendChild(box);
    }
    if (practice.length) {
      const box = el('div', 'linked-list');
      box.appendChild(el('span', 'muted', 'Practice and quiz scores:'));
      practice.forEach(x => {
        const name = practiceName(x);
        const line = el('div', 'linked-line', `${x.resource === 'quiz' ? '❓' : '🧠'} ${name}: best ${x.best}%`);
        line.appendChild(el('span', 'muted', (x.tries > 1 ? `, latest ${x.latest}%, ${x.tries} tries` : ', 1 try') + (ratedWhen(x.time) ? `, ${ratedWhen(x.time)}` : '')));
        box.appendChild(line);
      });
      item.appendChild(box);
    }
  }

  /** What a student did in a linked lesson, best evidence first: "1 question right, 2 wrong, scored 7/9". */
  function linkResult(l) {
    const parts = [];
    if (l.right) parts.push(`${l.right} question${l.right === 1 ? '' : 's'} right`);
    if (l.wrong) parts.push(l.right ? `${l.wrong} wrong first` : `${l.wrong} wrong answer${l.wrong === 1 ? '' : 's'}`);
    if (l.score) parts.push(`scored ${l.score}`);
    return parts.join(', ') || 'opened, nothing answered';
  }

  // A step as the teacher sees it: its focus (set in the course builder) if it has one, else its section.
  function stepName(r) {
    return r.focus ? `${r.focus} (step ${r.step})` : `Step ${r.step}${r.section ? ' · ' + r.section : ''}`;
  }

  function ratedWhen(time) {
    const date = time ? new Date(time) : null;
    return date && !isNaN(date) ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }

  // Students (those shown) still below a unit's pass mark after two tries, grouped by step so they can be
  // taught together. The teacher can let one finish the step without reaching the mark.
  function renderStuck(students) {
    const groups = stuckGroups([{ course: selected.course, students }]);
    const box = document.getElementById('stuckBox');
    box.hidden = !groups.length;
    if (!groups.length) return;
    const people = new Set(groups.flatMap(g => g.students.map(x => x.email))).size;
    document.getElementById('stuckSummary').textContent = `🧗 Below the pass mark: ${people} student${people === 1 ? '' : 's'} in ${groups.length} step${groups.length === 1 ? '' : 's'}. Show who to teach together`;
    const holder = document.getElementById('stuckList');
    holder.innerHTML = '';
    holder.appendChild(el('p', 'muted', 'They have tried the quiz at least twice. Press a name to let that student finish the step without reaching the mark.'));
    const msg = el('p', 'review-msg');
    msg.setAttribute('role', 'status');
    groups.forEach(g => {
      const info = unitInfo(selected.course, g.unit);
      const row = el('div', 'support-row');
      row.appendChild(el('div', 'support-step', `${info.emoji || ''} ${info.title} · ${stepName(g)}`.trim()));
      const who = el('div', 'support-who');
      who.appendChild(el('span', 'support-count', `${g.students.length} student${g.students.length === 1 ? '' : 's'}, ${g.mark}% needed`));
      g.students.forEach(x => {
        const result = x.quizzes.map(q => `best ${q.best}/${q.max}, ${q.count} tries`).join('; ');
        const name = x.email.split('@')[0];
        const b = el('button', 'btn btn-secondary support-ask', `${name}: ${result}`);
        b.type = 'button';
        b.title = `${x.email}. Let them through`;
        b.addEventListener('click', async () => {
          // The first press asks; the second does it.
          if (!b.dataset.sure) { b.dataset.sure = 'yes'; b.textContent = `Let ${name} through?`; return; }
          b.disabled = true;
          msg.textContent = 'Saving…';
          try {
            const result = await letThrough([x.email], g);
            courses = result.courses;
            selectCourse(selected.course);
          } catch (err) { b.disabled = false; msg.textContent = err.message; }
        });
        who.appendChild(b);
      });
      row.appendChild(who);
      holder.appendChild(row);
    });
    holder.appendChild(msg);
  }

  async function letThrough(emails, g) {
    if (demo) {
      const made = letThroughRows(emails, g.course, g.unit, g.step, demoState);
      if (!made.ok) throw new Error(made.error);
      made.rows.forEach(row => demoState.activity.push(Object.assign({ time: new Date().toISOString() }, row)));
      return { ok: true, courses: demoView() };
    }
    return post({ action: 'let-through', course: g.course, unit: g.unit, step: g.step, students: emails });
  }

  // Steps that students (those shown, after search and group filter) rated 😟 or 😕, with who,
  // so the teacher can see at a glance who to group together for support. A student the teacher
  // has asked to review that step (and who hasn't yet) counts as addressed.
  function renderSupport(students) {
    const box = document.getElementById('supportGroups');
    const groups = new Map();
    students.forEach(s => selected.units.forEach(u => {
      const p = s.units[u];
      (p && p.confidence || []).filter(r => r.rating <= 2).forEach(r => {
        const key = u + '|' + r.step;
        if (!groups.has(key)) groups.set(key, { unit: u, step: r.step, section: r.section, focus: r.focus, students: [] });
        const asked = (p.reviews || []).find(rv => rv.step === r.step && rv.open);
        groups.get(key).students.push({ email: s.email, rating: r.rating, time: r.time, asked: asked ? asked.asked : '',
          easier: (p.linked || []).filter(l => l.step === r.step && l.level === 'easier') });
      });
    }));
    box.hidden = !groups.size;
    if (!groups.size) return;
    const order = selected.units;
    const waiting = g => g.students.filter(x => !x.asked).length;
    const list = Array.from(groups.values()).sort((a, b) => (Boolean(!waiting(a)) - Boolean(!waiting(b))) || (waiting(b) - waiting(a)) ||
      (order.indexOf(a.unit) - order.indexOf(b.unit)) || (a.step - b.step));
    const todo = list.filter(waiting);
    const people = new Set(todo.flatMap(g => g.students.filter(x => !x.asked).map(x => x.email))).size;
    const addressed = list.length - todo.length;
    document.getElementById('supportSummary').textContent = todo.length
      ? `😟 Low confidence: ${todo.length} step${todo.length === 1 ? '' : 's'}, ${people} student${people === 1 ? '' : 's'}` +
        (addressed ? ` (${addressed} more addressed)` : '') + '. Show who to group for support'
      : `✅ Low confidence: all ${list.length} step${list.length === 1 ? '' : 's'} addressed, waiting for reviews`;
    const holder = document.getElementById('supportList');
    holder.innerHTML = '';
    list.forEach(g => {
      const info = unitInfo(selected.course, g.unit);
      const row = el('div', 'support-row' + (waiting(g) ? '' : ' addressed'));
      const title = el('div', 'support-step', `${info.emoji || ''} ${info.title} · ${stepName(g)}`.trim());
      if (!waiting(g)) {
        const when = g.students.map(x => x.asked).sort().pop();
        title.appendChild(el('span', 'support-done', `✓ Addressed${ratedWhen(when) ? ', reviews asked ' + ratedWhen(when) : ''}`));
      }
      row.appendChild(title);
      const who = el('div', 'support-who');
      who.appendChild(el('span', 'support-count', `${g.students.length} student${g.students.length === 1 ? '' : 's'}`));
      g.students.forEach(x => {
        const chip = el('span', 'conf-chip level-' + x.rating + (x.asked ? ' asked' : ''), `${x.asked ? '⏳' : CONFIDENCE_LEVELS[x.rating - 1].emoji} ${x.email.split('@')[0]}${x.easier.length ? ' 🪜' : ''}`);
        chip.title = `${x.email}: ${CONFIDENCE_LEVELS[x.rating - 1].label}` + (ratedWhen(x.time) ? `, rated ${ratedWhen(x.time)}` : '') +
          (x.asked ? `. Asked to review ${ratedWhen(x.asked)}, not done yet.` : '') +
          x.easier.map(l => `\n🪜 ${courseTitle(l.course)} · ${l.name}: ${linkResult(l)}`).join('');
        who.appendChild(chip);
      });
      if (waiting(g)) {
        const ask = el('button', 'btn btn-secondary support-ask', 'Ask for a review…');
        ask.type = 'button';
        ask.addEventListener('click', () => { ask.hidden = true; row.appendChild(reviewForm(g, () => { ask.hidden = false; })); });
        who.appendChild(ask);
      }
      row.appendChild(who);
      holder.appendChild(row);
    });
  }

  // After working with a group: choose who, say what you did, and send it back to them.
  function reviewForm(g, onCancel) {
    const form = el('form', 'review-form');
    form.appendChild(el('p', 'review-help', 'Each student writes a sentence about what you did and rates this step again. ' +
      'Any 🤝 items you have given them in this step (in the course builder) must be opened first.'));
    const people = el('fieldset', 'review-people');
    people.appendChild(el('legend', null, 'Students'));
    g.students.filter(x => !x.asked).forEach(x => {
      const label = el('label', 'review-person');
      const box = el('input');
      box.type = 'checkbox'; box.checked = true; box.value = x.email;
      label.append(box, ` ${x.email.split('@')[0]}`);
      label.title = x.email;
      people.appendChild(label);
    });
    const note = el('textarea', 'check-input review-note');
    note.rows = 2; note.maxLength = 300;
    note.placeholder = 'What you did together (students see this), e.g. Worked through examples on the whiteboard';
    note.setAttribute('aria-label', 'What you did together');
    const msg = el('p', 'review-msg');
    msg.setAttribute('role', 'status');
    const send = el('button', 'btn', 'Send to students');
    send.type = 'submit';
    const cancel = el('button', 'btn btn-secondary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => { form.remove(); onCancel(); });
    const buttons = el('div', 'review-buttons');
    buttons.append(send, cancel);
    form.append(people, note, buttons, msg);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const chosen = [...people.querySelectorAll('input:checked')].map(b => b.value);
      if (!chosen.length) { msg.textContent = 'Choose at least one student.'; return; }
      send.disabled = true;
      msg.textContent = 'Sending…';
      try {
        const result = await askForReviews(chosen.map(email => ({ email, course: selected.course, unit: g.unit, step: g.step })), note.value);
        courses = result.courses;
        selectCourse(selected.course);
        document.getElementById('supportGroups').open = true;
        document.getElementById('reviewRounds').open = true;
      } catch (err) {
        send.disabled = false;
        msg.textContent = err.message;
      }
    });
    setTimeout(() => note.focus(), 0);
    return form;
  }

  // Further questions students asked when reviewing their action plans: those waiting for a reply first,
  // then those replied to and waiting for the student to say if it helped.
  function renderQuestions(students) {
    const box = document.getElementById('questionBox');
    const list = [];
    students.forEach(s => s.marks.filter(m => m.reflection).forEach(m => ['teacher', 'student'].forEach(who =>
      questionsFor(who, m.reflection).forEach(r => list.push({ email: s.email, m, r, waiting: who === 'teacher' })))));
    box.hidden = !list.length;
    if (!list.length) return;
    list.sort((a, b) => (b.waiting - a.waiting) || a.r.time.localeCompare(b.r.time));
    const waiting = list.filter(q => q.waiting).length, replied = list.length - waiting;
    document.getElementById('questionSummary').textContent = waiting
      ? `❓ Action plan questions: ${waiting} waiting for a reply${replied ? ` (${replied} more replied to)` : ''}`
      : `✅ Action plan questions: ${replied} replied to, waiting for the student${replied === 1 ? '' : 's'}`;
    const holder = document.getElementById('questionList');
    holder.innerHTML = '';
    list.forEach(({ email, m, r, waiting }) => {
      const item = el('div', 'question-row' + (waiting ? '' : ' addressed'));
      const course = selected.course, key = taskKey(m);
      item.append(el('p', 'support-step', email), el('p', 'muted', `${m.task} · ${r.what}`), Reflection.reviewed(r));
      if (waiting) item.appendChild(Reflection.replyBox([course, email, key, r.what, r.when].join('|'), email, async note => {
        const result = await sendReply({ course, email, key, what: r.what, when: r.when, note });
        courses = result.courses;
        selected = courses.find(c => c.course === selected.course) || selected;
        renderCourses();
        renderTable(); // keeps the search and the group
      }));
      holder.appendChild(item);
    });
  }

  async function sendReply(reply) {
    if (demo) {
      const made = reflectionReply(reply.course, reply, demoState.reflections);
      if (!made.ok) throw new Error(made.error);
      demoState.reflections[made.index] = made.row;
      return { ok: true, courses: demoView() };
    }
    return post(Object.assign({ action: 'reflect-reply' }, reply));
  }

  async function askForReviews(requests, note) {
    if (demo) {
      const made = reviewRequestRows(requests, note, demoState);
      if (!made.ok) throw new Error(made.error);
      const now = new Date().toISOString();
      made.rows.forEach(row => demoState.activity.push(Object.assign({ time: now }, row)));
      return { ok: true, courses: demoView() };
    }
    return post({ action: 'review-request', requests, note });
  }

  async function post(body) {
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ token: getToken() }, body))
    });
    const result = await response.json();
    keepSession(result);
    if (!result.ok) throw new Error(result.error || 'Something went wrong.');
    return result;
  }

  // Reviews the teacher asked for, grouped by step and request: the last week's on show,
  // older ones in the archive.
  const ARCHIVE_DAYS = 7;
  function renderReviews(students) {
    const box = document.getElementById('reviewRounds');
    const rounds = new Map();
    students.forEach(s => selected.units.forEach(u => {
      ((s.units[u] || {}).reviews || []).forEach(rv => {
        const key = [u, rv.step, rv.asked, rv.note].join('|');
        if (!rounds.has(key)) rounds.set(key, { unit: u, step: rv.step, section: rv.section, focus: rv.focus, note: rv.note, asked: rv.asked, students: [] });
        rounds.get(key).students.push(Object.assign({ email: s.email }, rv));
      });
    }));
    box.hidden = !rounds.size;
    if (!rounds.size) return;
    const cutoff = Date.now() - ARCHIVE_DAYS * 86400000;
    const all = Array.from(rounds.values()).sort((a, b) => (b.asked || '').localeCompare(a.asked || ''));
    const recent = all.filter(r => !r.asked || new Date(r.asked).getTime() >= cutoff);
    const old = all.filter(r => !recent.includes(r));
    const waitingCount = recent.reduce((n, r) => n + r.students.filter(x => x.open).length, 0);
    document.getElementById('reviewSummary').textContent = `📝 Reviews: ${recent.length} this week` +
      (waitingCount ? `, ${waitingCount} still to do` : '') + (old.length ? ` · ${old.length} in the archive` : '');
    const holder = document.getElementById('reviewList');
    holder.innerHTML = '';
    if (!recent.length) holder.appendChild(el('p', 'muted', `No reviews asked for in the last ${ARCHIVE_DAYS} days.`));
    recent.forEach(r => holder.appendChild(reviewRound(r)));
    if (old.length) {
      const archive = el('details', 'review-archive');
      archive.appendChild(el('summary', null, `Archive: ${old.length} older review${old.length === 1 ? '' : 's'}`));
      old.forEach(r => archive.appendChild(reviewRound(r)));
      holder.appendChild(archive);
    }
  }

  function reviewRound(r) {
    const info = unitInfo(selected.course, r.unit);
    const card = el('div', 'review-round');
    const done = r.students.filter(x => x.text).length;
    const head = el('div', 'review-head');
    head.append(el('span', 'support-step', `${info.emoji || ''} ${info.title} · ${stepName(r)}`.trim()),
      el('span', 'muted', `asked ${ratedWhen(r.asked) || ''} · ${done} of ${r.students.length} reviewed`));
    card.appendChild(head);
    if (r.note) card.appendChild(el('p', 'review-teacher-note', `What we did: ${r.note}`));
    const list = el('ul', 'review-answers');
    r.students.forEach(x => {
      const li = el('li', x.text ? 'reviewed' : 'waiting');
      li.appendChild(el('span', 'review-name', x.email.split('@')[0]));
      li.title = x.email;
      if (x.text) {
        const level = CONFIDENCE_LEVELS[(x.rating || 0) - 1];
        if (level) li.appendChild(el('span', 'conf-chip level-' + level.rating, `${level.emoji} ${level.label}`));
        li.appendChild(el('span', 'review-text', `“${x.text}”`));
        if (ratedWhen(x.done)) li.appendChild(el('span', 'muted', ratedWhen(x.done)));
      } else if (x.replaced) {
        li.appendChild(el('span', 'muted', 'Not done before you asked again'));
      } else {
        li.appendChild(el('span', 'muted', x.waitingOn ? `⏳ Waiting: ${x.waitingOn} assigned item${x.waitingOn === 1 ? '' : 's'} to finish first` : '⏳ Not reviewed yet'));
      }
      list.appendChild(li);
    });
    card.appendChild(list);
    return card;
  }

  // The student's average confidence as an emoji and number, with a count of steps rated 1–2.
  function confidenceBadge(s) {
    const box = el('span', 'conf-badge');
    if (!s.rated) { box.textContent = '—'; box.title = 'Not rated yet'; box.classList.add('muted'); return box; }
    const level = CONFIDENCE_LEVELS[Math.min(3, Math.max(0, Math.round(s.confidence) - 1))];
    box.append(`${level.emoji} ${s.confidence.toFixed(1)}`);
    if (s.lowConfidence) box.appendChild(el('span', 'conf-low', `${s.lowConfidence} low`));
    box.title = `Average of ${s.rated} rated step${s.rated === 1 ? '' : 's'} (1 = not confident, 4 = very confident)` +
      (s.lowConfidence ? `. ${s.lowConfidence} step${s.lowConfidence === 1 ? '' : 's'} rated not confident or a bit unsure.` : '');
    return box;
  }

  function downloadCsv() {
    const units = selected.units;
    const header = ['email', 'groups', 'overall %', 'steps done', 'steps total', 'badges', 'last active', 'average confidence', 'steps rated low']
      .concat(units.flatMap(u => [`${unitInfo(selected.course, u).title} done`, `${unitInfo(selected.course, u).title} total`, `${unitInfo(selected.course, u).title} badge`]));
    const from = beforeCourse(), title = courseTitle(from);
    if (from) header.push(`${title} question paper`, `${title} assignment`, `${title} total`, `${title} total %`, `steps to build on from ${title}`);
    // One column for each marked task, oldest first.
    const taskOf = m => [m.unit, m.source, m.task].join('|').toLowerCase();
    const tasks = new Map();
    selected.students.flatMap(s => s.marks || []).sort((a, b) => a.date.localeCompare(b.date)).forEach(m => { if (!tasks.has(taskOf(m))) tasks.set(taskOf(m), m); });
    tasks.forEach(m => header.push(`${m.source ? m.source + ': ' : ''}${m.task}${m.unit ? ` (${unitInfo(selected.course, m.unit).title})` : ''} /${m.max}`));
    const cell = v => { const t = String(v == null ? '' : v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const lines = [header.map(cell).join(',')];
    visibleStudents().forEach(s => {
      const row = [s.email, s.groups.join('; '), pct(s.done, s.total), s.done, s.total, s.badges, s.lastActive, s.confidence == null ? '' : s.confidence, s.lowConfidence];
      units.forEach(u => {
        const p = s.units[u];
        row.push(p ? p.done : '', p ? p.total : '', p && p.badge ? 'yes' : '');
      });
      if (from) {
        const f = (s.brought && s.brought.final) || {}, mark = m => (m ? m.mark : '');
        row.push(mark(f.paper), mark(f.assignment), mark(f.total), f.total ? f.total.percent : '', s.brought ? needs(s).length : '');
      }
      tasks.forEach((_, key) => { const m = (s.marks || []).find(x => taskOf(x) === key); row.push(m ? m.mark : ''); });
      lines.push(row.map(cell).join(','));
    });
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${selected.course} progress and marks ${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  }

  search.addEventListener('input', () => selected && renderTable());
  groupFilter.addEventListener('change', () => selected && renderTable());
  sortBy.addEventListener('change', () => selected && renderTable());
  document.getElementById('csv').addEventListener('click', () => selected && downloadCsv());

  load();
})();
