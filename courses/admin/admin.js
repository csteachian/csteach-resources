// Admin dashboard: courses/admin/ (index.html). Not linked for students: the course hub
// only shows a link to it once this browser has signed in here as an administrator.
// Teachers sign in with Google. The Apps Script only sends the data back if their email
// is in the Admins tab of the course sheet, so nothing is visible to anyone else.
// Add ?demo to the address (or press "Try the demo") to see it with made-up students.

(async function () {
  const page = document.getElementById('page');
  const TOKEN_KEY = 'csteach-id-token'; // shared with the student page, so one sign-in works for both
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
  const unitInfo = (courseId, unitId) => ((courseFiles[courseId] && courseFiles[courseId].units) || []).find(u => u.id === unitId) || { id: unitId, title: unitId, emoji: '' };

  /* ── Sign in (same Google sign-in as the student page) ── */

  function getToken() {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return null;
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.exp * 1000 > Date.now() + 60000) return token;
    } catch (err) { /* not a valid token */ }
    localStorage.removeItem(TOKEN_KEY);
    return null;
  }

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
          localStorage.setItem(TOKEN_KEY, response.credential);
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
  document.getElementById('signOut').addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ADMIN_KEY);
    if (window.google && googleReady) window.google.accounts.id.disableAutoSelect();
    demo = false;
    showSignIn('You have signed out.');
  });

  /* ── Data ── */

  async function fetchAdmin() {
    if (demo) return demoData();
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'admin', token: getToken() })
    });
    const result = await response.json();
    if (!result.ok) throw new Error(result.error || 'Something went wrong.');
    return result;
  }

  // Made-up students for the demo, built with the same rules as the real sheet.
  async function demoData() {
    const course = await courseInfo('higher');
    const lessons = lessonRows(course, new URL('../../', location.href).href);
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const names = ['amy.b', 'ben.c', 'chloe.d', 'daniel.e', 'erin.f', 'finlay.g', 'grace.h', 'harris.i', 'isla.j', 'jack.k', 'katie.l', 'lewis.m'];
    const access = [], progress = [], activity = [];
    const day = 86400000;
    names.forEach((name, i) => {
      const email = `${name}@demo-school.org`;
      const units = i % 4 === 3 ? 'cs, sdd' : 'all';
      access.push({ email, course: 'higher', units, groups: i % 2 ? 'Set B' : 'Set A' });
      const unitIds = units === 'all' ? course.units.map(u => u.id) : ['cs', 'sdd'];
      unitIds.forEach(unit => {
        const steps = [...new Set(lessons.filter(l => l.unit === unit).map(l => l.step))];
        const done = Math.floor(rand() * rand() * (steps.length + 1) * 1.6) % (steps.length + 1);
        const daysAgo = Math.floor(rand() * 20);
        steps.slice(0, done).forEach((step, k) => progress.push({ email, course: 'higher', unit, step, completed: new Date(Date.now() - (daysAgo + done - k) * day).toISOString() }));
        if (rand() < 0.3) for (let a = 0; a < 1 + Math.floor(rand() * 4); a++) activity.push({ email, course: 'higher', unit, step: done + 1, item: 'Check', event: 'attempt', time: new Date(Date.now() - daysAgo * day).toISOString() });
      });
    });
    const data = { access, lessons, progress, activity, checks: [] };
    return { ok: true, email: 'demo.teacher@example.org', courses: adminView(data) };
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
      document.getElementById('who').textContent = demo ? 'Demo teacher' : `Signed in as ${result.email}`;
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email); // lets the course hub show the dashboard link
      document.getElementById('builderLink').href = 'builder.html' + (demo ? '?demo' : '');
      document.getElementById('demoBanner').hidden = !demo;
      renderCourses();
      const fromHash = courses.find(c => '#' + c.course === location.hash);
      if (fromHash || selected) selectCourse((fromHash || courses.find(c => c.course === selected.course) || courses[0]).course);
      else if (courses.length === 1) selectCourse(courses[0].course);
    } catch (err) {
      if (/sign in/i.test(err.message)) localStorage.removeItem(TOKEN_KEY);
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
    const groups = [...new Set(selected.students.flatMap(s => s.groups))].sort();
    groupFilter.innerHTML = '';
    groupFilter.appendChild(new Option('All groups', ''));
    groups.forEach(g => groupFilter.appendChild(new Option(g, g)));
    groupFilter.hidden = !groups.length;
    renderTable();
  }

  function visibleStudents() {
    const q = search.value.trim().toLowerCase();
    const g = groupFilter.value;
    const list = selected.students.filter(s => (!q || s.email.includes(q)) && (!g || s.groups.includes(g)));
    const by = {
      email: (a, b) => a.email.localeCompare(b.email),
      progress: (a, b) => pct(b.done, b.total) - pct(a.done, a.total),
      least: (a, b) => pct(a.done, a.total) - pct(b.done, b.total),
      active: (a, b) => (b.lastActive || '').localeCompare(a.lastActive || ''),
      inactive: (a, b) => (a.lastActive || '').localeCompare(b.lastActive || '')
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

    table.innerHTML = '';
    const head = table.createTHead().insertRow();
    ['Student', 'Overall'].forEach(h => head.appendChild(el('th', null, h)));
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
      cell.colSpan = units.length + 4;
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

      units.forEach(u => {
        const cell = row.insertCell();
        const p = s.units[u];
        if (!p) { cell.className = 'unit-cell na'; cell.textContent = '—'; cell.title = 'Not given to this student'; return; }
        cell.className = 'unit-cell' + (p.badge ? ' complete' : '');
        cell.append(p.badge ? `🏅 ${p.done}/${p.total}` : `${p.done}/${p.total}`);
        if (p.attempts >= 3) cell.appendChild(el('span', 'warn', '⚠'));
        const mini = el('span', 'mini');
        const m = el('i');
        m.style.width = pct(p.done, p.total) + '%';
        mini.appendChild(m);
        cell.appendChild(mini);
        cell.title = p.current ? `Up next: step ${p.current.step}${p.current.section ? ' (' + p.current.section + ')' : ''}` : 'Unit complete';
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
      if (openRows.has(s.email)) detailRow(body, s, units);
    });
  }

  function detailRow(body, s, units) {
    const row = body.insertRow();
    row.className = 'detail';
    const cell = row.insertCell();
    cell.colSpan = units.length + 4;
    const list = el('ul', 'detail-list');
    units.forEach(u => {
      const p = s.units[u];
      if (!p) return;
      const info = unitInfo(selected.course, u);
      const item = el('li');
      item.appendChild(el('b', null, `${info.emoji || ''} ${info.title} · ${p.done} of ${p.total} step${p.total === 1 ? '' : 's'}`.trim()));
      if (p.badge) {
        const when = typeof p.badge === 'string' ? ` on ${new Date(p.badge).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
        item.appendChild(el('div', null, `🏅 Badge earned${when}`));
      } else if (p.current) {
        item.appendChild(el('div', null, `Up next: step ${p.current.step}${p.current.section ? ' · ' + p.current.section : ''}`));
        const t = p.current.todo;
        if (t && (t.open || t.watch || t.answer)) {
          const needs = [];
          if (t.open) needs.push(`${t.open} to open`);
          if (t.watch) needs.push(`${t.watch} video${t.watch === 1 ? '' : 's'} to watch`);
          if (t.answer) needs.push(`${t.answer} question${t.answer === 1 ? '' : 's'} to answer`);
          item.appendChild(el('div', 'muted', `Still to do in this step: ${needs.join(', ')}`));
        }
      }
      if (p.attempts) item.appendChild(el('div', p.attempts >= 3 ? 'warn' : 'muted', `${p.attempts} wrong check answer${p.attempts === 1 ? '' : 's'}`));
      list.appendChild(item);
    });
    cell.appendChild(list);
  }

  function downloadCsv() {
    const units = selected.units;
    const header = ['email', 'groups', 'overall %', 'steps done', 'steps total', 'badges', 'last active']
      .concat(units.flatMap(u => [`${unitInfo(selected.course, u).title} done`, `${unitInfo(selected.course, u).title} total`, `${unitInfo(selected.course, u).title} badge`]));
    const cell = v => { const t = String(v == null ? '' : v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const lines = [header.map(cell).join(',')];
    visibleStudents().forEach(s => {
      const row = [s.email, s.groups.join('; '), pct(s.done, s.total), s.done, s.total, s.badges, s.lastActive];
      units.forEach(u => {
        const p = s.units[u];
        row.push(p ? p.done : '', p ? p.total : '', p && p.badge ? 'yes' : '');
      });
      lines.push(row.map(cell).join(','));
    });
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${selected.course} progress ${new Date().toISOString().slice(0, 10)}.csv`;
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
