// Strengths: courses/admin/strengths.html (administrators only).
// The teacher writes something they have noticed a student is good at, which the student sees on How far I've come. It also shows the
// answers students chose to share, and what they wrote about life beyond computing. The rules are strengthsView and teachGrowth in vle-rules.js. Add ?demo to the address to try it.
(async function () {
  const ADMIN_KEY = 'csteach-admin';
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('strengths');
  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadHub('../');
  } catch (err) { showLoadError($('page'), 'courses/data', err); return; }
  const courseTitle = id => (hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id) || {}).title || id;
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let view = null;     // what strengthsView sent
  let order = [];      // who is where, which stays the same until the page is loaded again
  const drafts = {};   // what is being written, by student
  const sendIds = {};  // kept until it has been saved, so sending again after a problem can't add it twice
  const notes = {};    // what happened to the last change, by student
  const opened = new Set(); // students whose shared answers are open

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

  let made = null; // the demo's sheet, until the page is reloaded
  function demoData() {
    const row = (n, a) => ({ email: DEMO_CLASS[n] + '@demo-school.org', answers: Object.assign({ answers: [], strengths: [] }, a) });
    const half = growthPeriod(ukDay(new Date()));
    return { access: DEMO_CLASS.slice(0, 6).map((name, i) => ({ email: name + '@demo-school.org', course: 'higher', units: 'all', groups: i % 2 ? 'Set B' : 'Set A' })), growth: [
      row(0, { strengths: [{ id: 'demos1', text: 'You keep going when a program won’t run, and you change one thing at a time.', at: demoAgo(30), seen: true }] }),
      row(1, { beyond: { matters: 'I play the fiddle in a ceilidh band.', meets: 'Something to slow a tune down so I can learn it.' } }),
      row(2, { answers: [{ period: half, at: demoAgo(3), share: true, text: { enjoyed: 'Showing my kennel website to the owner.', surprised: 'I like the design part more than the coding.', next: 'Drawing screens for an app.' } }] }),
      row(4, { strengths: [{ id: 'demos2', text: 'Your group listens when you explain things, because you ask what they think first.', at: demoAgo(5), seen: false }] })] };
  }
  async function api(body) {
    if (!demo) return askSheet(config, body);
    if (!made) made = demoData();
    if (body.action === 'strengths-save') {
      const done = teachGrowth(body.course, body, made, new Date());
      if (!done.ok) throw new Error(done.error);
      if (done.index < 0) made.growth.push(done.row); else made.growth[done.index] = done.row;
    }
    return strengthsView(body.course, made);
  }

  async function load(course) {
    if (!demo && !currentToken()) { showSignIn(); return; }
    $('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading your class from the course sheet…';
    show(loadingBox);
    try {
      const result = await api({ action: 'strengths-load', course: course || params.get('c') || '' });
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email);
      view = result;
      order = view.students.map(s => s.email);
      $('demoBanner').hidden = !demo;
      $('backToDash').href = './' + (demo ? '?demo' : '');
      $('coursePick').replaceChildren(...view.courses.map(id => new Option(courseTitle(id), id)));
      $('coursePick').value = view.course;
      const groups = [...new Set(view.students.flatMap(s => s.groups))].sort();
      $('groupBox').hidden = groups.length < 2;
      $('groupPick').replaceChildren(new Option('Everyone', ''), ...groups.map(g => new Option(g, g)));
      show(main);
      draw();
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(/unknown action/i.test(err.message) ? "The course sheet's script needs updating before this page works. Copy in Code.gs and Rules again (see apps-script/README.md)." : err.message);
    }
  }
  $('coursePick').addEventListener('change', () => load($('coursePick').value));
  $('groupPick').addEventListener('change', () => draw());
  window.addEventListener('beforeunload', e => { if (Object.values(drafts).some(d => d.trim())) { e.preventDefault(); e.returnValue = ''; } });

  async function save(email, change, done) {
    const course = view.course;
    notes[email] = { text: 'Saving…' };
    draw();
    try {
      const result = await api(Object.assign({ action: 'strengths-save', course, email }, change));
      if (view.course === course) view = result;
      if (change.strength) { delete sendIds[email]; if ((drafts[email] || '').trim() === change.strength.text.trim()) delete drafts[email]; }
      notes[email] = { text: done };
    } catch (err) {
      notes[email] = { text: `Not saved. ${err.message}`, bad: true };
    }
    draw();
  }

  /* ── Drawing ── */

  const day = at => (at ? longDay(streakDay(at)) : '');

  function draw() {
    const active = document.activeElement, focus = active && active.id, from = active && active.selectionStart;
    const group = $('groupPick').value;
    const list = view.students.filter(s => !group || s.groups.includes(group)).sort((a, b) => order.indexOf(a.email) - order.indexOf(b.email));
    const none = list.filter(s => !s.strengths.length).length;
    $('summary').textContent = !list.length ? '' : none ? `${none} of ${list.length} student${list.length === 1 ? '' : 's'} haven’t had one yet.` : 'Everyone here has had at least one.';
    $('students').replaceChildren(...(list.length ? list.map(card) : [el('p', 'no-items', 'Nobody is on this course yet. Add students to the Access tab first.')]));
    const back = focus && $(focus);
    if (back) { back.focus({ preventScroll: true }); if (back.tagName === 'TEXTAREA') back.setSelectionRange(from, from); }
  }

  function card(s) {
    const i = order.indexOf(s.email), n = notes[s.email], saving = Boolean(n && n.text === 'Saving…');
    const box = el('section', 'card s-student'), head = el('div', 'u-head'), name = el('h2', null, s.email);
    name.id = 'who-' + i;
    box.setAttribute('aria-labelledby', name.id);
    head.append(name, el('p', null, s.strengths.length ? `Last one ${day(s.strengths[0].at)}` : 'None yet'));
    box.appendChild(head);

    GROWTH_BEYOND.filter(q => s.beyond[q.key]).forEach(q => box.appendChild(labelled(q === GROWTH_BEYOND[0] ? 'Beyond computing' : 'Where it could meet computing', s.beyond[q.key])));
    if (s.shared.length) {
      const more = el('details');
      more.open = opened.has(s.email);
      more.addEventListener('toggle', () => { if (more.open) opened.add(s.email); else opened.delete(s.email); });
      more.appendChild(el('summary', null, 'What they chose to show you'));
      s.shared.forEach(x => { more.appendChild(el('p', 'p-sub', day(x.at))); GROWTH_QUESTIONS.filter(q => x.text[q.key]).forEach(q => more.appendChild(labelled(q.label, x.text[q.key]))); });
      box.appendChild(more);
    }

    s.strengths.forEach(x => {
      const reply = el('div', 'p-reply s-note'), words = el('div'), remove = el('button', 'btn btn-secondary', 'Remove');
      words.append(el('p', 'p-words', x.text), el('p', 'p-reply-top', `${day(x.at)} · ${x.seen ? 'Seen' : 'Not seen yet'}`));
      remove.type = 'button';
      remove.disabled = saving;
      remove.setAttribute('aria-label', `Remove what you wrote to ${s.email} on ${day(x.at)}`);
      remove.addEventListener('click', () => { if (window.confirm(`Take this away from ${s.email}? They won’t see it any more.`)) save(s.email, { remove: x.id }, '✓ Removed.'); });
      reply.append(words, remove);
      box.appendChild(reply);
    });

    const form = el('form', 's-write'), area = el('textarea', 'check-input'), send = el('button', 'btn btn-secondary', 'Send'), state = el('span', 'u-state' + (n ? (n.bad ? ' bad' : saving ? '' : ' good') : ''), n ? n.text : '');
    area.id = 'write-' + i;
    area.rows = 2;
    area.maxLength = STRENGTH_MOST;
    area.placeholder = 'What are they good at, and when did you see it?';
    area.setAttribute('aria-label', `A strength you have noticed in ${s.email}`);
    area.value = drafts[s.email] || '';
    area.addEventListener('input', () => { drafts[s.email] = area.value; });
    send.type = 'submit';
    send.disabled = saving;
    state.setAttribute('role', 'status');
    form.append(area, send, ' ', state);
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!area.value.trim()) { area.focus(); return; }
      sendIds[s.email] = sendIds[s.email] || newCodeId();
      save(s.email, { strength: { id: sendIds[s.email], text: area.value } }, '✓ Sent. It’s in their notifications.');
    });
    box.appendChild(form);
    return box;
  }

  load();
})();
