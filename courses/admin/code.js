// Student code: courses/admin/code.html (administrators only).
// Every link to source code that students have shared, with new ones first. The teacher answers with a question, which the student
// has to reply to, or a comment, which they have to read. The rules are codeView and teacherCode in vle-rules.js.
// Add ?demo to the address to try it with made-up students.
(async function () {
  const ADMIN_KEY = 'csteach-admin';
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('code');
  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadHub('../');
  } catch (err) { showLoadError($('page'), 'courses/data', err); return; }
  const about = id => hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id) || { id, title: id };
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let view = null;      // what codeView sent
  const units = {};     // unit names, by course
  const drafts = {};    // what is being written, by thread: { kind, text, id }
  const notes = {};     // what happened to the last change, by thread
  const opened = new Set(); // threads and lists that are open
  const sending = new Set();

  /* ── Sign in ── */

  function show(box) { [signInBox, loadingBox, main].forEach(b => { b.hidden = b !== box; }); }

  function showSignIn(message) {
    show(signInBox);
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
        callback: response => { newGoogleSignIn(response.credential); demo = false; load(); },
        auto_select: true
      });
      window.google.accounts.id.renderButton($('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }
  $('demoButton').addEventListener('click', () => { demo = true; load(); });

  /* ── Talking to the sheet (or the demo) ── */

  function demoApi(body) {
    const rows = demoCode();
    if (body.action === 'code-answer') {
      const made = teacherCode(body.course, body, rows, new Date());
      if (!made.ok) throw new Error(made.error);
      rows[made.index] = made.row;
      saveDemoCode(rows);
    }
    const access = DEMO_CLASS.slice(0, 7).map((name, i) => ({ email: name + '@demo-school.org', course: 'higher', units: 'all', groups: i % 2 ? 'Set B' : 'Set A' }))
      .concat({ email: DEMO_STUDENT, course: 'higher', units: 'all', groups: 'Set A' });
    const profiles = [{ email: 'amy.b@demo-school.org', github: 'https://github.com/example-amy' }, { email: 'ben.c@demo-school.org', github: 'https://github.com/example-ben' }, { email: DEMO_STUDENT, github: demoGithub() }];
    return codeView({ access, lessons: [DEMO_CODE_ITEM], code: rows, profiles });
  }
  const api = async body => (demo ? demoApi(body) : askSheet(config, body));

  async function load() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    $('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading student code from the course sheet…';
    show(loadingBox);
    try {
      const result = await api({ action: 'code-load' });
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email);
      view = result;
      const courses = [...new Set(view.threads.concat(view.asked).map(t => t.course))].sort();
      await Promise.all(courses.map(async id => {
        units[id] = [];
        if (about(id).data) { try { units[id] = (await loadJSON('../' + about(id).data)).units || []; } catch (err) { /* ids instead */ } }
      }));
      $('demoBanner').hidden = !demo;
      $('backToDash').href = './' + (demo ? '?demo' : '');
      const pick = $('coursePick');
      pick.replaceChildren(new Option('Every course', ''), ...courses.map(id => new Option(about(id).title || id, id)));
      if (courses.includes(params.get('c'))) pick.value = params.get('c');
      show(main);
      drawGroups();
      draw();
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(/unknown action/i.test(err.message) ? "The course sheet's script needs updating before this page works. Copy in Code.gs and Rules again (see apps-script/README.md)." : err.message);
    }
  }
  $('coursePick').addEventListener('change', () => { drawGroups(); draw(); });
  $('groupPick').addEventListener('change', () => draw());
  window.addEventListener('beforeunload', e => { if (Object.values(drafts).some(d => d.text.trim())) { e.preventDefault(); e.returnValue = ''; } });

  const threadKey = t => [t.email, t.course, t.unit, t.step, t.item].join('|');

  async function answer(t, change, done) {
    const key = threadKey(t);
    if (sending.has(key)) return;
    sending.add(key);
    notes[key] = { text: 'Saving…' };
    draw();
    try {
      // The newest message on the screen, so one that has arrived since still counts as new.
      const upTo = t.messages.reduce((at, m) => (m.at > at ? m.at : at), '');
      view = await api(Object.assign({ action: 'code-answer', email: t.email, course: t.course, unit: t.unit, step: t.step, item: t.item, upTo }, change));
      if (!change.looked) delete drafts[key];
      const now = view.threads.find(x => threadKey(x) === key);
      notes[key] = { text: now && now.waiting ? `${done} They have sent something newer, which is above.` : done };
      opened.add(key);
    } catch (err) {
      notes[key] = { text: `Not saved. ${err.message}`, bad: true };
    }
    sending.delete(key);
    draw();
  }

  /* ── Drawing ── */

  const inCourse = t => !$('coursePick').value || t.course === $('coursePick').value;
  function drawGroups() {
    const before = $('groupPick').value;
    const groups = [...new Set(view.asked.filter(inCourse).flatMap(a => a.students).concat(view.threads.filter(inCourse)).flatMap(s => s.groups))].sort();
    $('groupBox').hidden = groups.length < 2;
    $('groupPick').replaceChildren(new Option('Everyone', ''), ...groups.map(g => new Option(g, g)));
    if (groups.includes(before)) $('groupPick').value = before;
  }

  const people = n => `${n} student${n === 1 ? '' : 's'}`;
  const where = t => {
    const unit = (units[t.course] || []).find(u => u.id === t.unit);
    return `${about(t.course).emoji || ''} ${about(t.course).title} · ${unit ? unit.title : t.unit} · ${t.focus ? `${t.focus} (step ${t.step})` : `Step ${t.step}`}`.trim();
  };
  const newest = t => t.messages.reduce((at, m) => (m.at > at ? m.at : at), '');

  function draw() {
    const active = document.activeElement, focus = active && active.id, at = active && active.selectionStart;
    const group = $('groupPick').value, inGroup = s => !group || s.groups.includes(group);
    const threads = view.threads.filter(t => inCourse(t) && inGroup(t));
    const fresh = threads.filter(t => t.waiting).sort((a, b) => newest(a).localeCompare(newest(b)));
    const old = threads.filter(t => !t.waiting).sort((a, b) => newest(b).localeCompare(newest(a)));
    $('newTitle').textContent = fresh.length ? `New (${fresh.length})` : 'New';
    $('newList').replaceChildren(...(fresh.length ? fresh.map(newCard) : [el('p', 'no-items', 'Nothing new to look at.')]));
    $('oldTitle').hidden = !old.length;
    $('oldList').replaceChildren(...old.map(oldCard));
    const asked = view.asked.filter(inCourse).map(a => Object.assign({}, a, { students: a.students.filter(inGroup) })).filter(a => a.students.length);
    $('askedList').replaceChildren(...(asked.length ? asked.map(askedCard) : [el('p', 'no-items', 'No lesson asks for source code yet. In the Course builder, add an item to a step, choose “Source code” as its type, and use the title to say what to share.')]));
    const back = focus && $(focus);
    if (back) { back.focus({ preventScroll: true }); if (back.tagName === 'TEXTAREA') back.setSelectionRange(at, at); }
  }

  function body(t) {
    const box = el('div', 'c-body');
    const own = el('p', 'c-own');
    if (t.github) own.append('GitHub page: ', codeLink(t.github));
    else own.textContent = 'No GitHub page in their profile yet.';
    // Worth a look, though code shared with a partner or made for a class can be under another name too.
    const owner = (t.link.match(/github\.com\/([^/]+)/) || [])[1] || '', name = t.github.split('/').pop();
    if (t.github && owner && owner.toLowerCase() !== name.toLowerCase()) own.append(` · This code is under a different name, ${owner}.`);
    box.append(own, codeThread(t.messages, 'teacher'), answerForm(t));
    return box;
  }

  function newCard(t) {
    const card = el('article', 'card u-student c-new');
    const head = el('div', 'u-head');
    head.append(el('h2', null, t.email), el('p', null, t.item));
    card.append(head, el('p', 'c-where', where(t)), body(t));
    return card;
  }

  function oldCard(t) {
    const key = threadKey(t);
    const card = el('details', 'card u-student');
    card.open = opened.has(key);
    card.addEventListener('toggle', () => { if (card.open) opened.add(key); else opened.delete(key); });
    const summary = el('summary', 'u-head');
    const last = t.messages.filter(m => m.by === 'teacher').pop();
    summary.append(el('span', 'c-name', `${t.email} · ${t.item}`), el('span', 'u-state' + (last && !t.todo ? ' good' : ''), t.todo === 'question' ? 'Waiting for their answer' : t.todo ? 'They haven’t read your comment yet' : last ? '✓ They have read your message' : '✓ Looked at'));
    card.append(summary, el('p', 'c-where', where(t)), body(t));
    return card;
  }

  function answerForm(t) {
    const key = threadKey(t), n = view.threads.indexOf(t), draft = drafts[key] || { kind: 'question', text: '', id: newCodeId() };
    const form = el('form', 'c-form');
    const kinds = el('fieldset', 'c-kinds');
    kinds.appendChild(el('legend', 'sr-only', 'What are you sending?'));
    const text = el('textarea', 'check-input');
    const hint = () => { text.placeholder = draft.kind === 'question' ? 'Such as: what would happen if the list was empty?' : 'Such as: your variable names make this easy to follow.'; };
    [['question', 'Question', 'they need to answer'], ['comment', 'Comment', 'they need to read it']].forEach(([kind, label, what]) => {
      const l = el('label');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = `kind-${n}`;
      radio.id = `kind-${kind}-${n}`;
      radio.checked = draft.kind === kind;
      radio.addEventListener('change', () => { draft.kind = kind; drafts[key] = draft; hint(); });
      l.append(radio, el('b', null, label), el('span', null, `(${what})`));
      kinds.appendChild(l);
    });
    text.id = `text-${n}`;
    text.rows = 3;
    text.maxLength = CODE_TEXT_MOST;
    text.value = draft.text;
    text.setAttribute('aria-label', `Your question or comment for ${t.email}`);
    text.addEventListener('input', () => { draft.text = text.value; drafts[key] = draft; });
    hint();
    const foot = el('div', 'u-foot');
    const send = el('button', 'btn btn-primary', 'Send');
    send.type = 'submit';
    send.disabled = sending.has(key);
    foot.appendChild(send);
    if (t.waiting) {
      const looked = el('button', 'btn btn-secondary', 'Looked at, nothing to say');
      looked.type = 'button';
      looked.disabled = sending.has(key);
      looked.addEventListener('click', () => answer(t, { looked: true }, '✓ Marked as looked at.'));
      foot.appendChild(looked);
    }
    const note = notes[key], state = el('span', 'u-state' + (!note ? '' : note.bad ? ' bad' : note.text === 'Saving…' ? '' : ' good'), note ? note.text : '');
    state.setAttribute('role', 'status');
    foot.appendChild(state);
    form.append(kinds, text, foot);
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!text.value.trim()) { notes[key] = { text: `Write your ${draft.kind} first.`, bad: true }; draw(); return; }
      answer(t, { id: draft.id, kind: draft.kind, text: text.value }, '✓ Sent. They will see it in Notifications.');
    });
    return form;
  }

  function askedCard(a) {
    const key = 'asked|' + [a.course, a.unit, a.step, a.item].join('|');
    const missing = a.students.filter(s => !s.shared);
    const card = el('details', 'card u-student');
    card.open = opened.has(key);
    card.addEventListener('toggle', () => { if (card.open) opened.add(key); else opened.delete(key); });
    const summary = el('summary', 'u-head');
    summary.append(el('span', 'c-name', a.item), el('span', 'u-state' + (missing.length ? '' : ' good'), `${a.students.length - missing.length} of ${people(a.students.length)} shared`));
    card.append(summary, el('p', 'c-where', where(a) + (a.optional ? ' · optional' : '')));
    card.appendChild(el('p', 'c-missing', missing.length ? `Not shared yet, and may not have reached this step: ${missing.map(s => s.email).join(', ')}` : 'Everyone has shared their code.'));
    return card;
  }

  load();
})();
