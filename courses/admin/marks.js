// Markbook: courses/admin/marks.html (administrators only).
// Lists a course's marked tasks (the Marks tab) and lets a teacher type a class's marks into a
// list of students. The Apps Script checks the teacher is in the Admins tab, and works out which
// rows change with saveMarks (vle-rules.js). Only marks that were changed are sent.
// Add ?demo to the address (or press "Try the demo") to try it with a made-up class.

(async function () {
  const page = document.getElementById('page');
  const ADMIN_KEY = 'csteach-admin';
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), bookBox = $('book');
  const editor = $('editor'), list = $('list'), saveState = $('saveState');

  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadHub('../');
  } catch (err) { showLoadError(page, 'courses/data', err); return; }
  const hubCourses = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []);
  const courseInfo = id => hubCourses.find(c => c.id === id) || { id, title: id };
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');

  let view = null;     // what the sheet sent: { course, students, units, steps, tasks }
  let open = null;     // the task being edited (key '' for a new one)
  let entries = [];    // one per student in the editor: { email, groups, saved, value }
  let detailsBefore = '';
  let unitNames = {};

  /* ── Sign in ── */

  function getToken() { return currentToken(); } // courses.js: a session or Google token

  function showLoading(text) {
    signInBox.hidden = true;
    bookBox.hidden = true;
    $('loadingText').textContent = text;
    loadingBox.hidden = false;
  }

  function showSignIn(message) {
    loadingBox.hidden = true;
    bookBox.hidden = true;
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

  /* ── Talking to the sheet (or the demo) ── */

  async function api(body) {
    if (demo) return demoApi(body);
    const token = getToken();
    if (!token) throw new Error('Your sign-in has expired. Please sign in again.');
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ token }, body))
    });
    const result = await response.json();
    keepSession(result);
    if (!result.ok) {
      throw new Error(result.error === 'Unknown action.' ? "The course sheet's script needs updating before the markbook works. Copy in Code.gs and Rules again (see apps-script/README.md)." : result.error || 'Something went wrong.');
    }
    return result;
  }

  // The demo works on a pretend Marks tab kept in this browser (demoMarks in courses.js).
  let demoWritten = null; // replies in the demo last until the page is reloaded
  async function demoApi(body) {
    demoWritten = demoWritten || demoClassReflections();
    await new Promise(resolve => setTimeout(resolve, 250));
    const lessons = demoFocus(lessonRows(await loadJSON('../data/higher.json'), new URL('../../', location.href).href));
    const access = DEMO_CLASS.map((who, i) => ({ email: who + '@demo-school.org', course: 'higher', units: 'all', groups: i % 2 ? 'Set B' : 'Set A' }));
    let marks = demoMarks();
    if (body.action === 'reflect-reply') {
      const made = reflectionReply(body.course, body, demoWritten);
      if (!made.ok) throw new Error(made.error);
      demoWritten[made.index] = made.row;
    } else if (body.action !== 'marks-load') {
      const change = body.action === 'marks-delete' ? { ok: true, update: [], append: [], remove: taskRows(body.course, body.key, marks) } : saveMarks(body.course, body, { access, lessons, marks });
      if (!change.ok) throw new Error(change.error);
      if (body.setup && change.task) {
        const about = cleanCheckTest(change.task, body.setup);
        if (!about.ok) throw new Error(about.error);
        const others = demoCheckTests().filter(r => ![body.key, change.key].includes(taskKey(r)));
        localStorage.setItem(DEMO_CHECK_TESTS_KEY, JSON.stringify(others.concat(about.row)));
      }
      change.update.forEach(u => { marks[u.index] = u.row; });
      marks = marks.filter((r, i) => !change.remove.includes(i)).concat(change.append);
      localStorage.setItem(DEMO_MARKS_KEY, JSON.stringify(marks));
    }
    return Object.assign({ ok: true, email: 'demo.teacher@example.org' }, marksView(body.course, { access, lessons, marks, reflections: demoWritten, checkTests: demoCheckTests() }));
  }

  /* ── Loading a course ── */

  async function start() {
    if (!demo && !getToken()) { showSignIn(); return; }
    const pick = $('coursePick');
    const ids = demo ? ['higher'] : hubCourses.map(c => c.id);
    const wanted = pick.value || params.get('c') || localStorage.getItem('csteach-marks-course') || 'higher';
    pick.innerHTML = '';
    ids.forEach(id => pick.appendChild(new Option(courseInfo(id).title, id)));
    pick.value = ids.includes(wanted) ? wanted : ids[0];
    await loadCourse(pick.value);
  }

  async function loadCourse(id) {
    showLoading(demo ? 'Loading the demo…' : 'Loading marks from the course sheet…');
    try {
      const result = await api({ action: 'marks-load', course: id });
      unitNames = {};
      const entry = courseInfo(id);
      if (entry.data) {
        try { (await loadJSON('../' + entry.data)).units.forEach(u => { unitNames[u.id] = u.title; }); } catch (err) { /* ids instead */ }
      }
      if (!demo) {
        localStorage.setItem(ADMIN_KEY, result.email);
        localStorage.setItem('csteach-marks-course', id);
      }
      $('demoBanner').hidden = !demo;
      $('backToDash').href = './' + (demo ? '?demo' : '') + '#' + id;
      loadingBox.hidden = true;
      bookBox.hidden = false;
      view = result;
      showing.clear();
      closeReflections();
      closeEditor();
      note('');
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      if (/not an administrator/i.test(err.message)) localStorage.removeItem(ADMIN_KEY);
      showSignIn(err.message);
    }
  }

  $('coursePick').addEventListener('change', () => {
    if (!mayLeave()) { $('coursePick').value = view.course; return; }
    loadCourse($('coursePick').value);
  });

  function note(text, bad) {
    $('note').textContent = text;
    $('note').classList.toggle('bad', Boolean(bad));
  }

  /* ── The list of tasks ── */

  const unitName = id => unitNames[id] || id;
  const showDate = date => {
    const d = date ? new Date(date) : null;
    return d && !isNaN(d) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : date || '';
  };

  // Showing or hiding a task takes the sheet a few seconds, so its row says what is happening:
  // { state: 'saving' | 'saved' | 'failed', released } by task key. Changes are sent one at a time, so
  // pressing several buttons in a row works and an older answer never lands on top of a newer one.
  const showing = new Map();
  let showQueue = Promise.resolve();

  function setShown(t) {
    const course = view.course, released = !t.released;
    showing.forEach((s, key) => { if (s.state !== 'saving') showing.delete(key); });
    showing.set(t.key, { state: 'saving', released });
    note('');
    drawTasks();
    showQueue = showQueue.then(async () => {
      let result = null, problem = null;
      try {
        result = await api({ action: 'marks-save', course, key: t.key, task: Object.assign({}, t, { released, marks: undefined }), marks: [] });
      } catch (err) { problem = err; }
      if (view.course !== course) return; // they have opened another course since
      if (result) view = result;
      showing.set(t.key, { state: result ? 'saved' : 'failed', released });
      drawTasks();
      if (result) note(released ? `Saved. Students can now see their mark for ${t.task}.` : `Saved. ${t.task} is hidden from students.`);
      else note(`Couldn’t ${released ? 'show' : 'hide'} ${t.task}. ${Reflection.trouble(problem)}`, true);
      const button = [...$('tasks').querySelectorAll('.m-toggle')].find(b => b.dataset.key === t.key);
      if (button && document.activeElement === document.body) button.focus({ preventScroll: true }); // redrawing lost their place
    });
  }

  function drawTasks() {
    const table = $('tasks');
    table.innerHTML = '';
    $('newTask').disabled = !view.students.length && !(view.movedOn || []).length;
    if (!view.tasks.length) {
      const cell = table.createTBody().insertRow().insertCell();
      cell.className = 'no-students';
      cell.textContent = !$('newTask').disabled ? 'No marks yet. Press Add marks to enter the first set.' : 'Nobody is registered for this course yet. Add students to the Access tab first.';
      return;
    }
    const head = table.createTHead().insertRow();
    [['Task'], ['From'], ['Unit'], ['Date'], ['Marked', 'num'], ['Average', 'num'], ['Students can see it'], ['']].forEach(([text, cls]) => head.appendChild(el('th', cls, text)));
    const body = table.createTBody();
    view.tasks.forEach(t => {
      const row = body.insertRow();
      const name = el('button', 'm-open', t.task);
      name.type = 'button';
      const change = showing.get(t.key) || {};
      const saving = change.state === 'saving';
      name.disabled = saving; // the editor would open with the old setting
      name.addEventListener('click', () => openTask(t));
      const first = row.insertCell();
      first.appendChild(name);
      // A check test: how many students have finished their reflection, once they can see their marks.
      const set = Object.values(t.reflections || {}).filter(r => r.done).length;
      const questions = Object.values(t.reflections || {}).reduce((n, r) => n + questionsFor('teacher', r).length, 0);
      if (t.reflections && (t.released || Object.keys(t.reflections).length)) {
        const read = el('button', 'm-open m-read', `📝 ${set} of ${Object.keys(t.marks).length} reflected${questions ? ` · ❓ ${questions} to answer` : ''}`);
        read.type = 'button';
        read.setAttribute('aria-label', `Read reflections on ${t.task}: ${set} of ${Object.keys(t.marks).length} finished${questions ? `, ${questions} question${questions === 1 ? '' : 's'} to answer` : ''}`);
        read.addEventListener('click', () => openReflections(t));
        first.appendChild(read);
      }
      row.insertCell().textContent = t.source;
      row.insertCell().textContent = t.unit ? unitName(t.unit) : 'Whole course';
      row.insertCell().textContent = showDate(t.date);
      const marks = Object.values(t.marks);
      const count = row.insertCell();
      count.className = 'num';
      count.textContent = `${marks.length} of ${new Set(view.students.map(s => s.email).concat(Object.keys(t.marks))).size}`;
      const average = row.insertCell();
      average.className = 'num';
      average.textContent = Math.round(100 * marks.reduce((n, m) => n + m, 0) / marks.length / t.max) + '%';
      const seen = row.insertCell();
      seen.className = t.released ? 'm-shown' : 'm-hidden';
      if (saving) {
        const busy = el('span', 'm-saving');
        busy.append(el('span', 'spinner small'), 'Saving…');
        seen.appendChild(busy);
      } else {
        seen.textContent = t.released ? 'Yes' : 'No';
        if (change.state === 'saved') seen.appendChild(el('span', 'm-result', '✓ Saved'));
        if (change.state === 'failed') seen.appendChild(el('span', 'm-result bad', 'Try again'));
      }
      const toggle = el('button', 'btn btn-secondary m-toggle', saving ? (change.released ? 'Showing…' : 'Hiding…') : t.released ? 'Hide from students' : 'Show to students');
      toggle.type = 'button';
      toggle.setAttribute('aria-label', `${toggle.textContent}: ${t.task}`);
      toggle.dataset.key = t.key;
      toggle.disabled = saving;
      toggle.addEventListener('click', () => setShown(t));
      row.insertCell().appendChild(toggle);
    });
  }

  /* ── What students wrote after a check test ── */

  let reading = null;
  function openReflections(task) {
    reading = task;
    note('');
    $('reflectionsTitle').textContent = `Reflections: ${task.task}`;
    const groups = [...new Set(view.students.filter(s => s.email in task.marks).flatMap(s => s.groups))].sort();
    $('reflectionsGroup').innerHTML = '';
    $('reflectionsGroup').appendChild(new Option('Everyone', ''));
    groups.forEach(g => $('reflectionsGroup').appendChild(new Option(g, g)));
    $('reflectionsGroupBox').hidden = !groups.length;
    drawReflections();
    $('taskWrap').hidden = true;
    $('newTask').hidden = true;
    $('reflections').hidden = false;
    $('reflectionsClose').focus();
  }

  function drawReflections() {
    const group = $('reflectionsGroup').value;
    const groupsOf = email => (view.students.find(s => s.email === email) || { groups: [] }).groups;
    const emails = Object.keys(reading.marks).filter(e => !group || groupsOf(e).includes(group)).sort();
    const of = email => reading.reflections[email];
    // Students whose question needs a reply come first, then those who asked for a chat.
    const first = e => (questionsFor('teacher', of(e)).length ? 2 : 0) + (of(e).answers.chat === 'yes' ? 1 : 0);
    const done = emails.filter(e => of(e) && of(e).done).sort((a, b) => first(b) - first(a));
    $('reflectionsCount').textContent = `${done.length} of ${emails.length} students have finished. You see their action plan and what they wrote for you; the rest is private to them.`;
    const holder = $('reflectionsList');
    holder.innerHTML = '';
    done.forEach(email => {
      const item = el('li');
      const head = el('p', 'm-target-who', email);
      head.appendChild(el('span', 'groups', [`${reading.marks[email]} / ${reading.max}`, showDate(of(email).time)].filter(Boolean).join(' · ')));
      item.append(head, Reflection.summary(of(email), r => Reflection.replyBox([view.course, email, reading.key, r.what, r.when].join('|'), email, async note => {
        const key = reading.key;
        view = await api({ action: 'reflect-reply', from: 'marks', course: view.course, email, key, what: r.what, when: r.when, note });
        drawTasks();
        if (!reading || reading.key !== key) return; // they have closed it or opened another
        reading = view.tasks.find(t => t.key === key);
        if (reading) drawReflections(); else closeReflections();
      })));
      holder.appendChild(item);
    });
    [['Started, not finished', emails.filter(e => of(e) && !of(e).done)], ['Not started', emails.filter(e => !of(e))]].filter(x => x[1].length).forEach(([title, who]) => {
      const item = el('li');
      item.append(el('p', 'm-target-who', title), el('p', 'm-hidden', who.join(', ')));
      holder.appendChild(item);
    });
  }

  function closeReflections() {
    reading = null;
    $('reflections').hidden = true;
    $('taskWrap').hidden = false;
    $('newTask').hidden = false;
  }
  $('reflectionsGroup').addEventListener('change', drawReflections);
  $('reflectionsClose').addEventListener('click', closeReflections);

  /* ── Entering marks ── */

  MARK_SOURCES.forEach(s => $('source').appendChild(new Option(s, s)));

  function openTask(task) {
    open = task || { key: '', unit: '', step: 0, source: MARK_SOURCES[0], task: '', max: '', date: new Date().toLocaleDateString('en-CA'), released: false, marks: {} };
    note('');
    $('editorTitle').textContent = task ? task.task : 'Add marks';
    if (![...$('source').options].some(o => o.value === open.source)) $('source').appendChild(new Option(open.source, open.source));
    $('source').value = open.source;
    $('task').value = open.task;
    $('max').value = open.max;
    $('date').value = open.date;
    $('unit').innerHTML = '';
    $('unit').appendChild(new Option('Whole course', ''));
    view.units.forEach(u => $('unit').appendChild(new Option(unitName(u), u)));
    $('unit').value = open.unit;
    fillSteps(open.step);
    $('released').checked = open.released;
    ['topics', 'questions', 'revision'].forEach(k => { setupBox(k).value = (open.setup || {})[k] || ''; });
    $('setup').open = false;
    showSetup();
    showFinal();
    // Everyone in the course, and anyone who has left it but has a mark for this task.
    const moved = view.movedOn || [];
    const gone = Object.keys(open.marks).filter(email => !view.students.concat(moved).some(s => s.email === email));
    entries = view.students.map(s => ({ email: s.email, groups: s.groups })).concat(moved.map(s => ({ email: s.email, groups: [movedGroup()], moved: true }))).concat(gone.map(email => ({ email, groups: ['No longer on this course'] })))
      .map(s => { const saved = open.marks[s.email] == null ? '' : String(open.marks[s.email]); return Object.assign(s, { saved, value: saved }); });
    const groups = [...new Set(view.students.flatMap(s => s.groups))].sort().concat(moved.length ? movedGroup() : []);
    const before = $('group').value;
    $('group').innerHTML = '';
    $('group').appendChild(new Option('Everyone', ''));
    groups.forEach(g => $('group').appendChild(new Option(g, g)));
    $('group').value = groups.includes(before) ? before : '';
    $('groupBox').hidden = !groups.length;
    $('remove').hidden = !task;
    $('remove').textContent = 'Delete task';
    detailsBefore = allDetails();
    drawList();
    $('taskWrap').hidden = true;
    $('newTask').hidden = true;
    editor.hidden = false;
    const first = task ? list.querySelector('input') : $('task');
    if (first) first.focus();
  }

  function closeEditor() {
    open = null;
    entries = [];
    editor.hidden = true;
    $('taskWrap').hidden = false;
    $('newTask').hidden = false;
    if (view) drawTasks();
  }

  function fillSteps(step) {
    const steps = view.steps.filter(s => s.unit === $('unit').value);
    $('step').innerHTML = '';
    $('step').appendChild(new Option('Whole unit', ''));
    steps.forEach(s => $('step').appendChild(new Option(`${s.step}. ${s.name}`, s.step)));
    if (step && !steps.some(s => s.step === step)) $('step').appendChild(new Option(`Step ${step}`, step));
    $('step').value = step || '';
    $('stepBox').hidden = !$('unit').value || $('step').options.length < 2;
  }

  // What was in a check test, for students' reflection sheets.
  const setupBox = k => $('setup' + k[0].toUpperCase() + k.slice(1));
  const setupValue = () => ({ topics: setupBox('topics').value, questions: setupBox('questions').value, revision: setupBox('revision').value });
  function showSetup() { $('setup').hidden = !isReflected({ source: $('source').value }); }

  function details() {
    return { unit: $('unit').value, step: Number($('step').value) || 0, source: $('source').value, task: $('task').value, max: $('max').value.trim(), date: $('date').value, released: $('released').checked };
  }

  // Students who have moved on to the next course are listed for final marks, which arrive after they have left.
  const movedGroup = () => `Now on ${courseInfo(levelAfter(view.course)).title}`;

  // Final marks: one press fills in what each part is called and out of.
  function showFinal() {
    const box = $('finalParts');
    const parts = FINAL_PARTS[view.course] || [];
    box.hidden = !parts.length || !isFinal({ source: $('source').value });
    if (box.hidden) return;
    box.innerHTML = '';
    box.append('Fill in the details for: ');
    parts.forEach(p => {
      const b = el('button', 'btn btn-secondary', `${p.task} (out of ${p.max})`);
      b.type = 'button';
      b.addEventListener('click', () => {
        $('task').value = `${p.task} ${($('date').value || new Date().toISOString()).slice(0, 4)}`; // the year keeps each year group's marks apart
        $('max').value = p.max;
        $('unit').value = [...$('unit').options].some(o => o.value === p.unit) ? p.unit : '';
        fillSteps(0);
        check();
      });
      box.appendChild(b);
    });
  }

  const changedEntries = () => entries.filter(e => e.value.trim() !== e.saved);
  const allDetails = () => JSON.stringify([details(), setupValue()]);
  const dirty = () => Boolean(open) && (changedEntries().length > 0 || allDetails() !== detailsBefore);
  const mayLeave = () => !dirty() || window.confirm('You have marks that are not saved. Leave them?');
  const unsaved = () => dirty() || [...showing.values()].some(s => s.state === 'saving');
  let signingOut = false; // they have already said yes to leaving
  window.addEventListener('csteach-sign-out', e => { // from the menu
    if (unsaved() && !window.confirm('You have marks that are not saved. Sign out anyway?')) e.preventDefault();
    else signingOut = true;
  });
  window.addEventListener('beforeunload', e => { if (!signingOut && unsaved()) { e.preventDefault(); e.returnValue = ''; } });

  /** What is wrong with a typed mark, or ''. */
  function problem(e) {
    const value = e.value.trim();
    if (!value) return '';
    const mark = markNumber(value), max = markNumber($('max').value);
    if (mark === null) return 'Not a number';
    return max && mark > max ? `Over ${max}` : '';
  }

  function drawList() {
    list.innerHTML = '';
    const group = $('group').value;
    // A changed mark stays on show when another class is chosen, so nothing is saved unseen.
    const final = isFinal({ source: $('source').value });
    entries.filter(e => !e.moved || final || group || e.saved || e.value.trim()).filter(e => !group || e.groups.includes(group) || e.value.trim() !== e.saved).forEach((e, i) => {
      const row = el('li');
      const label = el('label', null, e.email);
      label.htmlFor = 'mark' + i;
      if (e.groups.length) label.appendChild(el('span', 'groups', e.groups.join(', ')));
      const input = el('input', 'check-input');
      input.id = 'mark' + i;
      input.inputMode = 'decimal';
      input.value = e.value;
      e.input = input;
      e.was = el('span', 'was');
      input.addEventListener('input', () => { e.value = input.value; check(); });
      input.addEventListener('focus', () => input.select());
      row.append(label, input, e.was);
      list.appendChild(row);
    });
    check();
  }

  function check() {
    entries.forEach(e => {
      if (!e.input || !e.input.isConnected) return;
      const changed = e.value.trim() !== e.saved, wrong = problem(e);
      e.input.classList.toggle('changed', changed);
      e.input.classList.toggle('wrong', Boolean(wrong));
      e.input.setAttribute('aria-invalid', String(Boolean(wrong)));
      e.was.classList.toggle('bad', Boolean(wrong));
      e.was.textContent = wrong || (changed && e.saved ? `was ${e.saved}` : '');
    });
    const n = changedEntries().length;
    state(n ? `${n} mark${n === 1 ? '' : 's'} to save` : dirty() ? 'Not saved yet' : '');
  }

  function state(text, cls) {
    saveState.textContent = text;
    saveState.className = cls || '';
  }

  // Enter and the arrow keys move up and down the list, as in a spreadsheet.
  list.addEventListener('keydown', e => {
    if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const boxes = [...list.querySelectorAll('input')];
    const next = boxes[boxes.indexOf(e.target) + (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1)];
    if (next) next.focus(); else if (e.key === 'Enter' && !e.shiftKey) $('save').focus();
  });

  // Pasting several lines fills the boxes below, in the order shown. A blank line is a student with no mark.
  list.addEventListener('paste', e => {
    const lines = (e.clipboardData.getData('text') || '').replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(l => l.trim());
    if (lines.length < 2 || !e.target.matches('input')) return;
    e.preventDefault();
    const boxes = [...list.querySelectorAll('input')];
    const from = boxes.indexOf(e.target);
    if (lines.length > boxes.length - from) { state(`You pasted ${lines.length} marks, but there are only ${boxes.length - from} students from here down. Nothing was filled in.`, 'bad'); return; }
    lines.forEach((line, i) => {
      const entry = entries.find(x => x.input === boxes[from + i]);
      entry.value = entry.input.value = line;
    });
    check();
  });

  $('group').addEventListener('change', drawList);
  $('unit').addEventListener('change', () => { fillSteps(0); check(); });
  ['source', 'task', 'max', 'date', 'step', 'released'].forEach(id => $(id).addEventListener('input', check));
  $('source').addEventListener('change', () => { showSetup(); showFinal(); drawList(); });
  ['topics', 'questions', 'revision'].forEach(k => setupBox(k).addEventListener('input', check));
  $('task').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('max').focus(); } });
  $('max').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const box = list.querySelector('input'); if (box) box.focus(); } });
  $('newTask').addEventListener('click', () => openTask(null));
  $('close').addEventListener('click', () => { if (mayLeave()) closeEditor(); });

  async function send(body, doing, done) {
    const buttons = [...editor.querySelectorAll('.b-savebar button')];
    buttons.forEach(b => { b.disabled = true; });
    state(doing);
    try {
      view = await api(Object.assign({ course: view.course, key: open.key }, body));
      closeEditor();
      note(done);
    } catch (err) {
      state(err.message, 'bad'); // what was typed stays in the boxes
    } finally {
      buttons.forEach(b => { b.disabled = false; });
    }
  }

  editor.addEventListener('submit', e => {
    e.preventDefault();
    const wrong = entries.find(problem);
    if (wrong) {
      if (!wrong.input.isConnected) { $('group').value = ''; drawList(); }
      wrong.input.focus();
      state(`Check the mark for ${wrong.email}.`, 'bad');
      return;
    }
    const task = details();
    const marks = changedEntries().map(x => ({ email: x.email, mark: x.value.trim() }));
    const wrongSetup = isReflected(task) ? checkTestSetup(setupValue()).errors[0] : '';
    if (wrongSetup) { $('setup').open = true; state(wrongSetup, 'bad'); return; }
    send(Object.assign({ action: 'marks-save', task, marks }, isReflected(task) ? { setup: setupValue() } : {}), 'Saving…', `Saved ${task.task.trim()}.${task.released ? ' Students can see it.' : ' Students can’t see it yet.'}`);
  });

  // Deleting asks for a second press, as the marks can't be brought back from here.
  $('remove').addEventListener('click', () => {
    const count = Object.keys(open.marks).length;
    const sure = `Delete all ${count} mark${count === 1 ? '' : 's'}?`;
    if ($('remove').textContent !== sure) { $('remove').textContent = sure; return; }
    send({ action: 'marks-delete' }, 'Deleting…', `Deleted ${open.task}.`);
  });

  start();
})();
