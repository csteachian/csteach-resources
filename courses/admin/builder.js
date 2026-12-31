// Course builder: courses/admin/builder.html (administrators only).
// Loads one course's rows from the Lessons, Checks, Quizzes and Links tabs, lets a teacher edit them as
// units → steps → items, check questions and links to other levels, and saves them back. The Apps Script checks
// the teacher is in the Admins tab and that the rows are sensible (cleanCourse in vle-rules.js).

(async function () {
  const page = document.getElementById('page');
  const ADMIN_KEY = 'csteach-admin';
  const DEMO_KEY = 'csteach-demo-builder';
  const NEW = '__new__';

  const signInBox = document.getElementById('signIn');
  const loadingBox = document.getElementById('loading');
  const builderBox = document.getElementById('builder');
  const editor = document.getElementById('editor');
  const coursePick = document.getElementById('coursePick');
  const saveState = document.getElementById('saveState');

  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadJSON('../data/courses.json'); // names from the sheet come with each load
  } catch (err) { showLoadError(page, 'courses/data', err); return; }
  const hubCourses = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []);
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');

  // The course being edited: { course, title, emoji, stamp, units: [{ unit, steps: [{ section, items, checks, links }] }] }
  let state = null;
  let courseIds = [];
  let spareQuizzes = []; // questions whose quiz item isn't in Lessons (renamed in the sheet): kept when saving
  let canCode = false; // whether it knows about items that ask for source code
  let canHint = false; // whether it saves hints and explanations with check questions
  let canQuiz = false; // whether the course sheet's script knows about quizzes and backup links
  let sheetNames = {}; // the Courses tab: { id: { title, emoji } }
  let library = [];    // every step in every course, for linking to: { course, unit, step, title, focus }
  let canMark = false; // whether the script knows about pass marks
  let canLink = true;  // false when the sheet's script is from before links were added
  let dirty = false;

  /* ── Sign in ── */

  function getToken() { return currentToken(); } // courses.js: a session or Google token

  function showLoading(text) {
    signInBox.hidden = true;
    builderBox.hidden = true;
    document.getElementById('loadingText').textContent = text;
    loadingBox.hidden = false;
  }

  function showSignIn(message) {
    loadingBox.hidden = true;
    builderBox.hidden = true;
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
        callback: response => { newGoogleSignIn(response.credential); demo = false; start(); },
        auto_select: true
      });
      window.google.accounts.id.renderButton(document.getElementById('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }

  document.getElementById('demoButton').addEventListener('click', () => { demo = true; start(); });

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
    if (!result.ok) throw new Error(result.error || 'Something went wrong.');
    return result;
  }

  // The demo keeps a pretend Lessons and Checks tab in this browser, starting with Higher.
  async function demoApi(body) {
    await new Promise(resolve => setTimeout(resolve, 300));
    let sheet = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
    if (!sheet) {
      const higher = await loadJSON('../data/higher.json');
      sheet = { lessons: lessonRows(higher, new URL('../../', location.href).href), checks: [
        { course: 'higher', unit: 'cs', step: 1, question: 'What is the largest whole number you can store in 8 bits?', answer: '255', students: '',
          hint: 'With 8 bits there are 256 different patterns, and the first one stands for 0.', explanation: '8 bits make 256 patterns. They count from 0, so the largest number is 255.' }] };
    }
    // Example links, and the lessons they point at (also for a demo saved before links were added).
    if (!sheet.links) {
      sheet.links = DEMO_LINKS.slice();
      if (!sheet.lessons.some(r => r.course === 'ah')) sheet.lessons = sheet.lessons.concat(await demoLinkedLessons('higher', '../'));
    }
    if (!sheet.quizzes) sheet.quizzes = DEMO_QUIZZES.slice();
    if (!sheet.passMarks) sheet.passMarks = Object.assign({}, DEMO_PASS_MARKS);
    const course = norm(body.course);
    sheet.names = sheet.names || {};
    const view = () => {
      const lessons = sheet.lessons.filter(r => r.course === course);
      const checks = sheet.checks.filter(r => r.course === course);
      const links = sheet.links.filter(r => r.course === course);
      const quizzes = sheet.quizzes.filter(r => r.course === course);
      const named = sheet.names[course] || { title: '', emoji: '' };
      return { ok: true, email: 'demo.teacher@example.org', courses: [...new Set(sheet.lessons.map(r => r.course))], names: sheet.names, course, title: named.title, emoji: named.emoji, lessons, checks, hints: true, sourceCode: true, quizzes, passMarks: coursePassMarks(course, sheet.passMarks), edpuzzle: sheet.edpuzzle !== false,
        links: builderLinks(links, sheet.lessons), library: linkableSteps(sheet.lessons), stamp: JSON.stringify([lessons, checks, links, quizzes, coursePassMarks(course, sheet.passMarks)]).length + ':' + lessons.length };
    };
    if (body.action === 'builder-save') {
      const clean = cleanCourse(course, body.lessons, body.checks, body.quizzes);
      if (!clean.ok) throw new Error(clean.error);
      const quizzed = cleanQuizzes(course, body.quizzes, clean.lessons);
      if (!quizzed.ok) throw new Error(quizzed.error);
      const linked = cleanLinks(course, body.links, clean.lessons);
      if (!linked.ok) throw new Error(linked.error);
      const passes = cleanPassMarks(body.passMarks, clean.lessons);
      if (!passes.ok) throw new Error(passes.error);
      const name = cleanCourseName(body.title, body.emoji);
      if (!name.ok) throw new Error(name.error);
      if (body.stamp !== view().stamp) throw new Error('Someone changed this course since you opened it. Press Reload.');
      sheet.lessons = sheet.lessons.filter(r => r.course !== course).concat(clean.lessons);
      sheet.checks = sheet.checks.filter(r => r.course !== course).concat(clean.checks);
      sheet.links = sheet.links.filter(r => r.course !== course).concat(linked.links);
      sheet.quizzes = sheet.quizzes.filter(r => r.course !== course).concat(quizzed.quizzes);
      sheet.edpuzzle = body.edpuzzle;
      Object.keys(sheet.passMarks).filter(key => key.startsWith(course + '|')).forEach(key => { delete sheet.passMarks[key]; });
      Object.keys(passes.marks).forEach(unit => { sheet.passMarks[course + '|' + unit] = passes.marks[unit]; });
      if (name.title || name.emoji) sheet.names[course] = { title: name.title, emoji: name.emoji }; else delete sheet.names[course];
      localStorage.setItem(DEMO_KEY, JSON.stringify(sheet));
    }
    return view();
  }

  /* ── Rows ⇄ units and steps ── */

  function fromRows(lessons, checks, links, quizzes) {
    const units = [];
    const asked = new Map(); // quiz title → its rows
    (quizzes || []).forEach(r => { const t = norm(r.quiz); if (!asked.has(t)) asked.set(t, []); asked.get(t).push(r); });
    const unitOf = id => {
      let u = units.find(x => x.unit === id);
      if (!u) { u = { unit: id, stepNos: [], steps: {} }; units.push(u); }
      return u;
    };
    const stepOf = (u, no) => {
      if (!u.steps[no]) { u.steps[no] = { section: '', focus: '', items: [], checks: [], links: [] }; u.stepNos.push(no); }
      return u.steps[no];
    };
    lessons.forEach(r => {
      const st = stepOf(unitOf(norm(r.unit)), Number(r.step) || 1);
      if (r.section && !st.section) st.section = String(r.section);
      if (r.focus && !st.focus) st.focus = String(r.focus);
      st.items.push({ type: norm(r.type) || 'link', title: String(r.title || ''), link: String(r.link || ''), kind: kindOf(r) === 'core' ? '' : kindOf(r), students: String(r.students || ''),
        backup_link: String(r.backup_link || ''), quiz: '' });
      const rows = norm(r.type) === 'quiz' && asked.get(norm(r.title));
      if (rows) { st.items[st.items.length - 1].quiz = quizText(rows); asked.delete(norm(r.title)); }
    });
    checks.forEach(r => {
      const st = stepOf(unitOf(norm(r.unit)), Number(r.step) || 1);
      st.checks.push({ question: String(r.question || ''), answer: String(r.answer || ''), students: String(r.students || ''), hint: String(r.hint || ''), explanation: String(r.explanation || '') });
    });
    (links || []).forEach(r => {
      const u = units.find(x => x.unit === norm(r.unit));
      const st = u && u.steps[Number(r.step) || 1];
      if (!st) return; // its step has been removed from Lessons
      st.links.push({ level: norm(r.level).startsWith('hard') ? 'harder' : 'easier', to_course: norm(r.to_course), to_unit: norm(r.to_unit), to_step: Number(r.to_step) || '',
        title: String(r.title || ''), link: String(r.link || ''), students: String(r.students || ''), web: Boolean(String(r.link || '').trim()), missing: Boolean(r.missing) });
    });
    spareQuizzes = [].concat(...asked.values());
    return units.map(u => ({ unit: u.unit, steps: u.stepNos.sort((a, b) => a - b).map(no => u.steps[no]) }));
  }

  function toRows() {
    const lessons = [], checks = [], links = [], quizzes = [];
    state.units.forEach(u => u.steps.forEach((st, i) => {
      st.items.forEach(item => {
        const { quiz, ...row } = item;
        lessons.push(Object.assign({ unit: u.unit, step: i + 1, section: st.section, focus: st.focus || '' }, row));
        if (item.type === 'quiz') parseQuiz(quiz).questions.forEach(q => quizzes.push(Object.assign({ quiz: item.title }, q)));
      });
      st.checks.forEach(c => checks.push(Object.assign({ unit: u.unit, step: i + 1 }, c)));
      st.links.forEach(l => links.push({ unit: u.unit, step: i + 1, level: l.level, to_course: l.to_course, to_unit: l.web ? '' : l.to_unit, to_step: l.web ? '' : l.to_step,
        title: l.title, link: l.web ? l.link : '', students: l.students }));
    }));
    return Object.assign({ lessons, checks }, canLink ? { links } : {}, canQuiz ? { quizzes: quizzes.concat(spareQuizzes.filter(r => !quizzes.some(q => norm(q.quiz) === norm(r.quiz)))), edpuzzle: state.edpuzzle } : {},
      canMark ? { passMarks: Object.fromEntries(state.units.map(u => [u.unit, u.passMark || ''])) } : {});
  }

  function stateFrom(result) {
    sheetNames = result.names || {};
    canLink = Array.isArray(result.links);
    canQuiz = Array.isArray(result.quizzes);
    canMark = Boolean(result.passMarks);
    canHint = result.hints === true;
    canCode = result.sourceCode === true;
    library = result.library || [];
    return { course: result.course, title: result.title || '', emoji: result.emoji || '', stamp: result.stamp, edpuzzle: result.edpuzzle !== false, units: fromRows(result.lessons, result.checks, result.links, result.quizzes)
      .map(u => Object.assign(u, { passMark: String((result.passMarks || {})[u.unit] || '') })) };
  }

  // What students see: the name in the Courses tab, else the one in courses.json, else the id.
  function shownName(id) {
    if (state && id === state.course && state.title) return state.title;
    if (sheetNames[id] && sheetNames[id].title) return sheetNames[id].title;
    const about = hubCourses.find(c => c.id === id);
    return about && about.title ? about.title : id;
  }

  const blankItem = () => ({ type: 'slides', title: '', link: '', kind: '', students: '', backup_link: '', quiz: '' });
  const blankStep = () => ({ section: '', focus: '', items: [blankItem()], checks: [], links: [] });

  /* ── Loading and saving ── */

  async function start() {
    if (!demo && !getToken()) { showSignIn(); return; }
    await openCourse(params.get('c') || (state && state.course) || '');
  }

  async function openCourse(id) {
    showLoading(id ? `Loading ${id} from the course sheet…` : 'Loading your courses…');
    try {
      const result = await api({ action: 'builder-load', course: id });
      courseIds = result.courses;
      if (!id && courseIds.length) return openCourse(courseIds[0]);
      state = stateFrom(result);
      if (!state.units.length && state.course) state.units = [{ unit: 'unit-1', steps: [blankStep()] }];
      setDirty(false);
      document.getElementById('quizReport').hidden = true;
      show(result.email);
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(err.message);
    }
  }

  function show(email) {
    loadingBox.hidden = true;
    signInBox.hidden = true;
    builderBox.hidden = false;
    document.getElementById('demoBanner').hidden = !demo;
    document.getElementById('backToDash').href = './' + (demo ? '?demo' : '');
    if (!demo) localStorage.setItem(ADMIN_KEY, email);
    fillPickers();
    render();
  }

  function fillPickers() {
    coursePick.innerHTML = '';
    const ids = courseIds.includes(state.course) || !state.course ? courseIds : courseIds.concat(state.course);
    ids.forEach(id => {
      const title = shownName(id);
      coursePick.appendChild(new Option(title !== id ? `${title} (${id})` : id, id, false, id === state.course));
    });
    coursePick.appendChild(new Option('➕ New course…', NEW, false, !state.course));
    document.getElementById('newIdBox').hidden = coursePick.value !== NEW;
    document.getElementById('schoolBox').hidden = !canQuiz;
    document.getElementById('quizFileBox').hidden = !canQuiz || !state.course;
    document.getElementById('edpuzzle').checked = state.edpuzzle;

    const from = document.getElementById('fromFile');
    from.innerHTML = '';
    from.appendChild(new Option('a course file…', ''));
    hubCourses.filter(c => c.data).forEach(c => from.appendChild(new Option(c.title, c.data)));
  }

  coursePick.addEventListener('change', () => {
    document.getElementById('newIdBox').hidden = coursePick.value !== NEW;
    if (coursePick.value === NEW) document.getElementById('newId').focus();
  });

  document.getElementById('edpuzzle').addEventListener('change', e => { state.edpuzzle = e.target.checked; setDirty(true); render(); });

  /** The course chosen at the top, which may not be the one open in the editor yet. '' for a new course with no id typed. */
  const chosenCourse = () => (coursePick.value === NEW ? norm(document.getElementById('newId').value).replace(/\s+/g, '-') : coursePick.value);

  document.getElementById('openCourse').addEventListener('click', () => {
    if (dirty && !window.confirm('You have unsaved changes. Open another course anyway?')) return;
    const id = chosenCourse();
    if (!id) { document.getElementById('newId').focus(); return; }
    openCourse(id);
  });

  // Fills the editor from a course file in courses/data (for example to put Higher in the sheet).
  // It goes into the course chosen at the top, which is opened first if need be, so it never lands on another course.
  document.getElementById('fromFile').addEventListener('change', async e => {
    const from = e.target.value;
    if (!from || !state) return;
    const title = e.target.selectedOptions[0].textContent;
    e.target.value = '';
    const id = chosenCourse();
    if (!id) { document.getElementById('newId').focus(); saveState.textContent = 'Type an id for the new course first.'; saveState.className = 'bad'; return; }
    if (id !== state.course) {
      if (dirty && !window.confirm('You have unsaved changes. Open another course anyway?')) return;
      await openCourse(id);
      if (!state || state.course !== id) return; // it couldn't be opened, and the page says why
    }
    const there = toRows().lessons.filter(r => String(r.title || '').trim()).length;
    if (there && !window.confirm(`${shownName(id)} already has ${there} lesson item${there === 1 ? '' : 's'}. Replace them all, and their check questions, quizzes and links, with ${title}?`)) return;
    const file = await loadJSON('../' + from);
    const rows = lessonRows(file, new URL('../../', location.href).href);
    const marks = Object.fromEntries(state.units.map(u => [u.unit, u.passMark || '']));
    state.units = fromRows(rows, []).map(u => Object.assign(u, { passMark: marks[u.unit] || '' }));
    setDirty(true);
    render();
  });

  // Adds every quiz in a file (parseQuizFile in vle-rules.js) to its step. Nothing reaches the sheet until Save.
  document.getElementById('quizFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file || !state) return;
    const read = parseQuizFile(await file.text());
    e.target.value = '';
    const report = document.getElementById('quizReport');
    const problems = read.errors.slice(), byNumber = [];
    const slidesId = link => (String(link).match(/\/presentation\/d\/([\w-]+)/) || [])[1] || '';
    const placed = read.quizzes.map(q => {
      const unit = state.units.find(u => norm(u.unit) === q.unit);
      const id = slidesId(q.slides);
      const bySlides = unit && id && unit.steps.find(st => st.items.some(i => slidesId(i.link) === id));
      const step = bySlides || (unit && unit.steps[q.step - 1]);
      if (!step) problems.push(`${q.title}: this course has no unit ${q.unit}, step ${q.step}.`);
      else if (q.slides && !bySlides) byNumber.push(`${q.title} (step ${q.step})`);
      return { q, step };
    });
    report.hidden = false;
    report.innerHTML = '';
    if (problems.length) {
      report.appendChild(el('p', null, '⚠ Nothing was added. Fix these in the file, then choose it again:'));
      const list = el('ul');
      problems.forEach(p => list.appendChild(el('li', null, p)));
      report.appendChild(list);
      return;
    }
    placed.forEach(({ q, step }) => {
      let item = step.items.find(i => i.type === 'quiz' && norm(i.title) === norm(q.title));
      if (!item) { item = Object.assign(blankItem(), { type: 'quiz', title: q.title }); step.items.push(item); }
      item.quiz = q.text;
      openQuizzes.add(item);
    });
    report.appendChild(el('p', null, `✓ Added ${placed.length} quiz${placed.length === 1 ? '' : 'zes'}. Read them below and change anything you like. Students see them once you press Save to sheet.`));
    if (byNumber.length) report.appendChild(el('p', null, `⚠ The slides for these weren't found, so they went in by step number. Check they are in the right step: ${byNumber.join(', ')}.`));
    setDirty(true);
    render();
  });

  document.getElementById('reload').addEventListener('click', () => {
    if (dirty && !window.confirm('Throw away your unsaved changes?')) return;
    openCourse(state.course);
  });

  document.getElementById('save').addEventListener('click', async () => {
    const button = document.getElementById('save');
    if (chosenCourse() !== state.course) {
      saveState.textContent = `Not saved. You are editing ${shownName(state.course)}, but another course is chosen at the top. Choose ${shownName(state.course)} there to save it, or press Open to leave it.`;
      saveState.className = 'bad';
      return;
    }
    const rows = toRows();
    const clean = cleanCourse(state.course, rows.lessons, rows.checks, rows.quizzes);
    const name = cleanCourseName(state.title, state.emoji);
    const linked = clean.ok && rows.links ? checkLinks(rows.links, clean.lessons) : { ok: true };
    const passes = clean.ok && rows.passMarks ? cleanPassMarks(rows.passMarks, clean.lessons) : { ok: true };
    const wrong = [checkQuizzes(), clean, linked, passes, name].find(r => !r.ok);
    if (wrong) { saveState.textContent = wrong.error; saveState.className = 'bad'; return; }
    button.disabled = true;
    saveState.textContent = 'Saving to the course sheet…';
    saveState.className = '';
    try {
      const result = await api(Object.assign({ action: 'builder-save', course: state.course, stamp: state.stamp, title: name.title, emoji: name.emoji }, rows));
      courseIds = result.courses;
      state = stateFrom(result);
      setDirty(false);
      localStorage.removeItem('csteach-course-names'); // this browser shows the new name straight away
      saveState.textContent = `Saved ${result.lessons.length} item${result.lessons.length === 1 ? '' : 's'} and ${result.checks.length} check question${result.checks.length === 1 ? '' : 's'}. Students see them on their next click.`;
      saveState.className = 'good';
      fillPickers();
      render();
    } catch (err) {
      saveState.textContent = err.message;
      saveState.className = 'bad';
    } finally {
      button.disabled = false;
    }
  });

  // A web page link with no address looks like an unfinished lesson link, so say what is missing.
  function checkLinks(links, lessons) {
    for (const u of state.units) for (const [i, st] of u.steps.entries()) {
      if (st.links.some(l => l.web && !l.link.trim())) return { ok: false, error: `A link to another level in unit ${u.unit}, step ${i + 1} needs a web address.` };
    }
    return cleanLinks(state.course, links, lessons);
  }

  // Mistakes in a quiz's text, and two quizzes sharing a name (questions are kept by quiz title).
  function checkQuizzes() {
    if (!canQuiz) return { ok: true };
    const titles = new Set();
    for (const u of state.units) for (const st of u.steps) for (const item of st.items) {
      if (item.type !== 'quiz' || !item.quiz.trim()) continue;
      const { errors } = parseQuiz(item.quiz);
      if (errors.length) return { ok: false, error: `${item.title || 'A quiz'}: ${errors[0]}` };
      if (titles.has(norm(item.title))) return { ok: false, error: `Two quizzes with questions are called "${item.title}". Give each one its own title.` };
      titles.add(norm(item.title));
    }
    return { ok: true };
  }

  function setDirty(on) {
    dirty = on;
    saveState.textContent = on ? 'Unsaved changes' : 'No changes';
    saveState.className = on ? 'warn' : '';
  }
  window.addEventListener('csteach-sign-out', e => { // from the menu
    if (dirty && !window.confirm('You have unsaved changes. Sign out anyway?')) e.preventDefault();
    else dirty = false;
  });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ── Editor ── */

  function input(value, placeholder, onChange, cls) {
    const box = el('input', 'check-input ' + (cls || ''));
    box.value = value;
    box.placeholder = placeholder;
    box.setAttribute('aria-label', placeholder);
    box.addEventListener('input', () => { onChange(box.value); setDirty(true); });
    return box;
  }

  function select(options, value, label, onChange) {
    const box = el('select', 'admin-select');
    box.setAttribute('aria-label', label);
    options.forEach(([v, text]) => box.appendChild(new Option(text, v, false, v === value)));
    box.addEventListener('change', () => { onChange(box.value); setDirty(true); });
    return box;
  }

  // Small ↑ ↓ ✕ buttons that move or remove entry i of list, then redraw.
  function tools(list, i, what) {
    const box = el('span', 'b-tools');
    const btn = (text, title, fn, disabled) => {
      const b = el('button', 'b-tool', text);
      b.type = 'button';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.disabled = Boolean(disabled);
      b.addEventListener('click', () => { fn(); setDirty(true); render(); });
      box.appendChild(b);
    };
    btn('↑', `Move ${what} up`, () => list.splice(i - 1, 0, list.splice(i, 1)[0]), i === 0);
    btn('↓', `Move ${what} down`, () => list.splice(i + 1, 0, list.splice(i, 1)[0]), i === list.length - 1);
    btn('✕', `Remove ${what}`, () => list.splice(i, 1));
    return box;
  }

  function addButton(text, fn) {
    const b = el('button', 'btn btn-secondary b-add', text);
    b.type = 'button';
    b.addEventListener('click', () => { fn(); setDirty(true); render(); });
    return b;
  }

  /* ── Quiz questions, written as plain text (parseQuiz in vle-rules.js) ── */

  const openQuizzes = new WeakSet(); // items whose questions are unfolded, kept when the page redraws
  const QUIZ_EXAMPLE = 'What is 101 in binary as a decimal number?\n- 3\n* 5\n- 6\n> Add up the place values: 4 + 0 + 1.\n\nWhat does RAM stand for?\n= random access memory | random-access memory';

  function quizEditor(item, changed) {
    const fold = el('details', 'b-quiz');
    fold.open = openQuizzes.has(item);
    fold.addEventListener('toggle', () => { if (fold.open) openQuizzes.add(item); else openQuizzes.delete(item); });
    const summary = el('summary');
    const box = el('textarea', 'check-input');
    box.value = item.quiz;
    box.spellcheck = true;
    box.setAttribute('aria-label', `Questions for ${item.title || 'this quiz'}`);
    const check = el('p', 'b-note');
    check.setAttribute('role', 'status');
    const update = () => {
      const { questions, errors } = parseQuiz(item.quiz);
      const count = questions.length + errors.length;
      summary.textContent = count ? `❓ Questions (${count})${errors.length ? ' ⚠' : ''}` : '❓ Write the questions here, so students do the quiz on the site';
      check.hidden = !count;
      check.classList.toggle('warn', errors.length > 0);
      check.textContent = errors.length ? '⚠ ' + errors.join(' ') : `✓ ${count} question${count === 1 ? '' : 's'} ready.`;
    };
    box.addEventListener('input', () => { item.quiz = box.value; setDirty(true); update(); changed(); });
    fold.append(summary,
      el('p', 'b-hint', 'Leave a blank line between questions. Start each choice with - and the right one with * (more than one * means tick all that apply). For a typed answer use = instead, with | between answers you accept. Start a hint, shown when they get it wrong, with >. For example:'),
      el('pre', null, QUIZ_EXAMPLE), box, check);
    update();
    return fold;
  }

  const TYPE_OPTIONS = ITEM_TYPES.map(t => [t, (TYPES[t] ? TYPES[t].icon + ' ' + TYPES[t].label : t)]);
  const KIND_OPTIONS = [['', 'Main lesson'], ['support', 'Support'], ['extension', 'Extension']];

  /* ── Links to other levels ── */

  // Courses a step can link to: the site's list, then any that are only in the sheet.
  function linkCourses(current) {
    const ids = hubCourses.map(c => c.id).concat(courseIds, current || []);
    return [...new Set(ids)].filter(id => id && id !== state.course);
  }

  const WEB = 'web';
  const stepKey = s => `${s.unit}|${s.step}`;

  function linkRow(st, li) {
    const link = st.links[li];
    const row = el('div', `b-row b-link-row b-${link.level}`);
    row.appendChild(select([['easier', '🪜 Easier'], ['harder', '🔭 Harder']], link.level, 'Easier or harder', v => { link.level = v; }));
    row.appendChild(select([['', 'Course…']].concat(linkCourses(link.to_course).map(id => [id, shownName(id)])), link.to_course, 'Course to link to', v => {
      const hasSteps = library.some(s => s.course === v);
      Object.assign(link, { to_course: v, to_unit: '', to_step: '', missing: false, web: Boolean(v) && !hasSteps, title: link.web ? link.title : '' });
      render();
    }));
    const steps = library.filter(s => s.course === link.to_course);
    if (link.to_course && (steps.length || !link.web)) {
      const pick = el('select', 'admin-select b-grow b-step-pick');
      pick.setAttribute('aria-label', 'Lesson to link to');
      pick.appendChild(new Option(link.missing ? `⚠ "${link.title}" is no longer there. Choose another…` : 'Choose a lesson…', ''));
      [...new Set(steps.map(s => s.unit))].forEach(unit => {
        const group = el('optgroup');
        group.label = `Unit: ${unit}`;
        steps.filter(s => s.unit === unit).sort((a, b) => a.step - b.step).forEach(s => group.appendChild(new Option(`Step ${s.step} · ${s.focus ? s.focus + ' · ' : ''}${s.title}`, stepKey(s))));
        pick.appendChild(group);
      });
      pick.appendChild(new Option('🔗 A web page instead…', WEB));
      pick.value = link.web ? WEB : link.missing || !link.to_unit ? '' : `${link.to_unit}|${link.to_step}`;
      pick.addEventListener('change', () => {
        const s = steps.find(x => stepKey(x) === pick.value);
        const wasWeb = link.web;
        link.web = pick.value === WEB;
        link.missing = false;
        if (s) Object.assign(link, { to_unit: s.unit, to_step: s.step, title: s.title });
        else Object.assign(link, { to_unit: '', to_step: '', title: wasWeb && link.web ? link.title : '' });
        setDirty(true);
        render();
      });
      row.appendChild(pick);
    }
    if (link.web) {
      row.append(input(link.title, 'Name of the page, e.g. National 5 binary', v => { link.title = v; }, 'b-grow'),
        input(link.link, 'https://…', v => { link.link = v; }, 'b-grow b-link'));
    }
    row.append(input(link.students, 'Only for (blank = everyone)', v => { link.students = v; }, 'b-students'), tools(st.links, li, 'link'));
    return row;
  }

  function linksEditor(st) {
    const box = el('div', 'b-links');
    box.appendChild(el('div', 'b-sub', 'Links to other levels (optional for students)'));
    if (!canLink) {
      box.appendChild(el('p', 'b-hint', 'To add these, update Code.gs and Rules in the course sheet first (see apps-script/README.md).'));
      return box;
    }
    st.links.forEach((link, li) => box.appendChild(linkRow(st, li)));
    const blank = level => ({ level, to_course: '', to_unit: '', to_step: '', title: '', link: '', students: '', web: false, missing: false });
    box.append(addButton('+ 🪜 Easier lesson', () => st.links.push(blank('easier'))), addButton('+ 🔭 Harder lesson', () => st.links.push(blank('harder'))));
    return box;
  }

  function render() {
    editor.innerHTML = '';
    document.getElementById('saveBar').hidden = !state || !state.course;
    if (!state || !state.course) {
      editor.appendChild(el('p', 'no-items', 'Choose a course, or ➕ New course and type an id, then press Open.'));
      return;
    }
    document.getElementById('preview').href = `../learn.html?c=${encodeURIComponent(state.course)}`;
    const about = hubCourses.find(c => c.id === state.course) || {};
    const head = el('div', 'unit-head');
    head.append(el('h2', null, shownName(state.course)), el('p', null, `Course id ${state.course} · ${state.units.length} unit${state.units.length === 1 ? '' : 's'}`));
    editor.appendChild(head);

    // The name and emoji students see on the course list, My courses and lesson pages.
    const naming = el('div', 'card b-name');
    const nameLabel = el('label', 'b-name-field', 'Name students see');
    const nameBox = input(state.title, about.title || 'e.g. National 5', v => { state.title = v; head.firstChild.textContent = shownName(state.course); }, 'b-grow');
    nameBox.maxLength = 80;
    nameBox.setAttribute('aria-label', 'Name students see');
    nameLabel.appendChild(nameBox);
    const emojiLabel = el('label', 'b-emoji-field', 'Emoji');
    const emojiBox = input(state.emoji, about.emoji || '📘', v => { state.emoji = v; }, 'b-emoji');
    emojiBox.setAttribute('aria-label', 'Emoji');
    emojiLabel.appendChild(emojiBox);
    naming.append(nameLabel, emojiLabel,
      el('p', 'b-hint', about.title ? `Leave blank to keep "${about.title}" from the site's course list.` : 'Leave blank to show the course id.'));
    editor.appendChild(naming);

    state.units.forEach((u, ui) => {
      const unit = el('div', 'card b-unit');
      const sum = el('div', 'b-unit-head');
      sum.append(el('span', 'b-label', 'Unit'), input(u.unit, 'unit id, e.g. cs', v => { u.unit = v; }, 'b-unit-id'),
        el('span', 'b-count', `${u.steps.length} step${u.steps.length === 1 ? '' : 's'}`), tools(state.units, ui, 'unit'));
      unit.appendChild(sum);
      if (canMark) {
        const pass = el('label', 'b-pass');
        const passBox = input(u.passMark || '', 'none', v => { u.passMark = v; }, 'b-pass-mark');
        passBox.inputMode = 'numeric';
        passBox.setAttribute('aria-label', `Pass mark for unit ${u.unit}, as a percentage`);
        pass.append(el('span', 'b-label', 'Pass mark'), passBox,
          el('span', 'b-hint', '% needed in each main quiz with questions on the site to finish its step, for example 80. Blank means any score will do. Steps students have already finished stay finished.'));
        unit.appendChild(pass);
      }

      u.steps.forEach((st, si) => {
        const step = el('div', 'b-step');
        const top = el('div', 'b-step-head');
        top.append(el('span', 'b-step-no', `Step ${si + 1}`), input(st.section, 'Section title, e.g. Data Representation', v => { st.section = v; }, 'b-grow'), tools(u.steps, si, 'step'));
        step.appendChild(top);
        const focus = el('label', 'b-focus');
        const focusBox = input(st.focus || '', "Focus of this step, e.g. Two's complement", v => { st.focus = v; }, 'b-grow');
        focusBox.setAttribute('aria-label', `Step ${si + 1} focus`);
        focusBox.maxLength = 120;
        focus.append(el('span', 'b-label', 'Focus'), focusBox);
        step.appendChild(focus);

        st.items.forEach((item, ii) => {
          const row = el('div', 'b-row');
          const linkBox = input(item.link, item.type === 'task' ? 'Link (optional for a task)' : item.type === 'code' ? 'Link to the task (optional)' : 'https://…', v => { item.link = v; showEdpuzzleNote(); }, 'b-grow b-link');
          const note = el('p', 'b-note');
          note.setAttribute('role', 'status');
          const backup = input(item.backup_link, 'Link for schools without Edpuzzle, e.g. the same video on YouTube', v => { item.backup_link = v; showEdpuzzleNote(); }, 'b-link b-backup');
          const showEdpuzzleNote = () => {
            // A pasted embed code (<iframe src="…">) is swapped for the address inside it.
            if (/<iframe/i.test(item.link) && edpuzzleTarget(item.link)) {
              item.link = edpuzzleTarget(item.link).embed;
              linkBox.value = item.link;
            }
            const opens = edpuzzleTarget(item.link);
            const own = canQuiz && item.type === 'quiz' && Boolean(item.quiz.trim());
            const editor = isEdpuzzleEditor(item.link);
            backup.hidden = !canQuiz || own || !(opens || editor || item.backup_link);
            const dropped = !backup.hidden && !item.backup_link.trim();
            note.hidden = own ? !item.link : !opens && !editor;
            note.classList.toggle('warn', !own && (editor || (dropped && !state.edpuzzle)));
            if (own) { note.textContent = '✓ Students do this quiz on the site, so the link isn\'t used.'; return; }
            note.textContent = editor
              ? '⚠ This is the quiz\'s teacher page, so students are asked for a teacher sign-in. In Edpuzzle, assign the quiz to a class, open the assignment, choose Share assignment, and paste its link or embed code here' + (canQuiz && item.type === 'quiz' ? ', or write the questions below.' : '.')
              : '✓ Edpuzzle: opens on the page, inside the lesson.';
            if (dropped) note.textContent += state.edpuzzle ? ' Schools without Edpuzzle won\'t see it unless you add another link.' : ' Hidden from your students until you add another link, as this school doesn\'t use Edpuzzle.';
          };
          row.append(
            select(TYPE_OPTIONS.filter(([t]) => t !== 'code' || canCode || item.type === 'code'), item.type, 'Type', v => { item.type = v; render(); }),
            input(item.title, 'Title', v => { item.title = v; }, 'b-grow'),
            linkBox,
            select(KIND_OPTIONS, item.kind, 'Kind', v => { item.kind = v; }),
            input(item.students, 'Only for (blank = everyone)', v => { item.students = v; }, 'b-students'),
            tools(st.items, ii, 'item'),
            backup, note);
          if (canQuiz && item.type === 'quiz') row.appendChild(quizEditor(item, showEdpuzzleNote));
          showEdpuzzleNote();
          step.appendChild(row);
        });
        step.appendChild(addButton('+ Item', () => st.items.push(blankItem())));

        if (st.checks.length) step.appendChild(el('div', 'b-sub', 'Check questions (students must answer before finishing the step)'));
        st.checks.forEach((c, ci) => {
          const row = el('div', 'b-row b-check');
          row.append(
            input(c.question, 'Question', v => { c.question = v; }, 'b-grow'),
            input(c.answer, 'Answer (| between accepted answers)', v => { c.answer = v; }, 'b-answer'),
            input(c.students, 'Only for (blank = everyone)', v => { c.students = v; }, 'b-students'),
            tools(st.checks, ci, 'question'));
          if (canHint) row.append(
            input(c.hint, 'Hint, shown after the first wrong answer', v => { c.hint = v; }, 'b-help'),
            input(c.explanation, 'Why the answer is right, shown with it after the third', v => { c.explanation = v; }, 'b-help'));
          step.appendChild(row);
        });
        step.appendChild(addButton('+ Check question', () => st.checks.push({ question: '', answer: '', students: '', hint: '', explanation: '' })));
        step.appendChild(linksEditor(st));
        unit.appendChild(step);
      });
      unit.appendChild(addButton('+ Step', () => u.steps.push(blankStep())));
      editor.appendChild(unit);
    });
    editor.appendChild(addButton('+ Unit', () => state.units.push({ unit: `unit-${state.units.length + 1}`, steps: [blankStep()] })));
  }

  start();
})();
