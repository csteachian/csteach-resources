// Projects: courses/admin/projects.html (administrators only).
// Every student's My project page on one course: who is stuck or quiet first, then where everyone is. The teacher can read
// it all, write to a student, and change what they are using the weeks for. Switching My project on for a course is here too.
// The rules are projectsView and teachProject in vle-rules.js. Add ?demo to the address to try it with made-up students.
(async function () {
  const ADMIN_KEY = 'csteach-admin';
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('projects');
  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadHub('../');
  } catch (err) { showLoadError($('page'), 'courses/data', err); return; }
  const courseTitle = id => (hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id) || {}).title || id;
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let view = null;          // what projectsView sent
  const opened = new Set(); // students whose card is open
  const drafts = {};        // messages being written, by student and log entry
  let typedDates = {};      // the dates being changed
  const notes = {};         // what happened to the last change, by the same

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
    const ago = days => new Date(Date.now() - days * 86400000).toISOString();
    const entry = (id, days, mood, text, wrong, next) => ({ id, at: ago(days), mood, made: text, wrong, next });
    const student = (n, answers) => ({ email: DEMO_CLASS[n] + '@demo-school.org', course: 'n5', answers: Object.assign({ replies: [] }, answers) });
    return { access: DEMO_CLASS.slice(0, 7).map((name, i) => ({ email: name + '@demo-school.org', course: 'n5', units: 'all', groups: i % 2 ? 'Set B' : 'Set A' })),
      holidays: [], projectWindows: { n5: { start: demoDay(18), end: demoDay(-24) } }, projects: [
        student(0, { focus: ['project'], stage: 'create', done: { look: demoDay(16), ask: demoDay(14), understand: demoDay(9), navigate: demoDay(7) }, dates: { create: demoDay(-5), launch: demoDay(-22) },
          text: { title: 'Bus Buddy', what: 'A program that tells you when to leave the house for the bus.', who: 'My gran, who doesn’t like the bus app.', why: 'She misses the bus a lot and the timetable is tiny.', connect: 'I get the same bus to football, so I know which ones are always late.', 'notes-navigate': 'I thought about a website, but a Python program is quicker to make and I can add big text later.' },
          questions: [{ id: 'demoq1', q: 'How does Python know what time it is?', found: 'You import datetime.' }, { id: 'demoq2', q: 'How do I read the timetable from a file?', found: '' }],
          log: [entry('demoa1', 9, 'good', 'Drew what the screen will look like and showed my gran.', '', 'Start the code.'), entry('demoa2', 2, 'stuck', 'It can print the next bus if I type the time in.', 'It breaks after the last bus of the day. The list runs out.', 'Ask for help with the loop.')] }),
        student(1, { focus: ['python'], stage: 'look', done: {}, dates: {}, text: { 'goal-python': 'Write loops and arrays without looking at my notes.' }, questions: [], log: [entry('demob1', 3, 'good', 'Finished the fill in the blanks stage.', 'Running totals.', 'Try writing it myself.')] }),
        student(2, { focus: ['project', 'higher'], stage: 'launch', done: { look: demoDay(16), ask: demoDay(14), understand: demoDay(11), navigate: demoDay(9), create: demoDay(8), highlight: demoDay(7), launch: demoDay(6) }, dates: {},
          originals: [{ id: 'demoo1', at: ago(6), title: 'Kennel website', what: 'A site for the dog kennels where I help out.', who: 'People choosing a kennel.', why: 'Their Facebook page doesn’t say the prices.', how: 'Three pages with a shared style sheet. The nav bar is a list with the bullets taken off.', proud: 'The price table, because I worked out how to line it up.', help: 'My notes, and Erin tested the links.', link: '', notes: { navigate: 'One long page or three short ones. Three, because people only want the prices.' } }],
          ai: [{ id: 'demox1', at: ago(5), asked: 'How to make the nav bar work on a phone.', used: 'The media query. I changed the sizes to fit my logo.', refused: 'It wanted to replace all my colours. They match the kennel’s sign.' }], text: { title: 'Kennel website', what: 'A site for the dog kennels where I help out.', 'goal-higher': 'Use CSS I haven’t been taught yet.' }, questions: [],
          log: [entry('democ1', 5, 'slow', 'Showed the site to the kennel owner.', 'They want photos, and mine are too big.', 'Make the photos smaller.')], replies: [{ id: 'demor1', log: 'democ1', text: 'Your bitmap lesson will help with the photos.', at: ago(4), seen: true }] }),
        student(3, { focus: ['databases'], stage: 'look', done: {}, dates: {}, text: { 'goal-databases': 'Finish the unit.' }, questions: [], log: [entry('demod1', 15, 'good', 'Did the first two lessons.', '', 'Lesson 3.')] }),
        student(4, { focus: ['project'], stage: 'ask', done: { look: demoDay(4) }, dates: {}, text: {}, questions: [{ id: 'demoq3', q: 'Can I make a game with sound?', found: '' }], log: [entry('demoe1', 1, 'good', 'Played five little games and wrote down what I liked.', '', 'Pick one idea.')] })
      ] };
  }
  async function demoApi(body) {
    if (!made) made = demoData();
    await new Promise(resolve => setTimeout(resolve, 200));
    if (body.action === 'projects-save') {
      if ('dates' in body) {
        const done = projectDates(body.dates);
        if (!done.ok) throw new Error(done.error);
        if (body.dates) made.projectWindows[body.course] = body.dates; else delete made.projectWindows[body.course];
      } else {
        const done = teachProject(body.course, body, made, new Date());
        if (!done.ok) throw new Error(done.error);
        if (done.index < 0) made.projects.push(done.row); else made.projects[done.index] = done.row;
      }
    }
    return projectsView(body.course, made, ukDay(new Date()));
  }
  const api = body => (demo ? demoApi(body) : askSheet(config, body));

  async function load(course) {
    if (!demo && !currentToken()) { showSignIn(); return; }
    $('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading projects from the course sheet…';
    show(loadingBox);
    try {
      const result = await api({ action: 'projects-load', course: course || params.get('c') || '' });
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email);
      view = result;
      $('demoBanner').hidden = !demo;
      $('backToDash').href = './' + (demo ? '?demo' : '');
      $('dates').open = !view.window;
      const pick = $('coursePick');
      pick.innerHTML = '';
      view.courses.forEach(id => pick.appendChild(new Option(courseTitle(id), id)));
      pick.value = view.course;
      show(main);
      drawGroups();
      draw();
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(/unknown action/i.test(err.message) ? "The course sheet's script needs updating before this page works. Copy in Code.gs and Rules again (see apps-script/README.md)." : err.message);
    }
  }
  $('coursePick').addEventListener('change', () => { typedDates = {}; delete notes.dates; load($('coursePick').value); });
  $('groupPick').addEventListener('change', () => draw());
  window.addEventListener('beforeunload', e => { if (Object.values(drafts).some(d => d.trim())) { e.preventDefault(); e.returnValue = ''; } });

  /** Saves one change, and draws the page again. key is where to say how it went. */
  async function save(key, change, done) {
    const course = view.course;
    notes[key] = { text: 'Saving…' };
    draw();
    try {
      const result = await api(Object.assign({ action: 'projects-save', course }, change));
      if (view.course === course) view = result;
      delete drafts[key];
      if (key === 'dates') typedDates = {};
      notes[key] = { text: done };
    } catch (err) {
      notes[key] = { text: `Not saved. ${err.message}`, bad: true };
    }
    draw();
  }
  function noteFor(key) {
    const n = notes[key];
    const line = el('span', 'u-state' + (n ? (n.bad ? ' bad' : n.text === 'Saving…' ? '' : ' good') : ''), n ? n.text : '');
    line.setAttribute('role', 'status');
    return line;
  }

  /* ── Drawing ── */

  function drawGroups() {
    const groups = [...new Set(view.students.flatMap(s => s.groups))].sort();
    $('groupBox').hidden = groups.length < 2;
    $('groupPick').innerHTML = '';
    $('groupPick').append(new Option('Everyone', ''), ...groups.map(g => new Option(g, g)));
  }

  function draw() {
    const active = document.activeElement, focus = active && active.id, at = active && active.selectionStart;
    drawDates();
    const group = $('groupPick').value;
    const list = view.students.filter(s => !group || s.groups.includes(group)).sort((a, b) => rank(a) - rank(b) || a.email.localeCompare(b.email));
    const count = test => list.filter(test).length;
    const people = n => `${n} student${n === 1 ? '' : 's'}`;
    $('summary').textContent = !view.window ? '' : [people(list.length), `${count(s => s.flags.stuck)} stuck`, `${count(s => s.flags.quiet)} quiet`, `${count(s => !s.answers.focus.length)} not started`].join(' · ');
    const box = $('students');
    box.innerHTML = '';
    if (!list.length) box.appendChild(el('p', 'no-items', 'Nobody is on this course yet. Add students to the Access tab first.'));
    else if (view.window || list.some(s => s.answers.focus.length)) list.forEach(s => box.appendChild(studentCard(s, view.students.indexOf(s))));
    const back = focus && $(focus);
    if (back) { back.focus({ preventScroll: true }); if (back.tagName === 'TEXTAREA') back.setSelectionRange(at, at); }
  }
  // Stuck first, then quiet, then entries with no reply, then everyone else.
  const rank = s => (s.flags.stuck ? 0 : s.flags.quiet ? 1 : s.flags.waiting ? 2 : s.answers.focus.length ? 4 : 3);

  function drawDates() {
    const box = $('dates'), w = view.window, key = 'dates';
    box.innerHTML = '';
    const title = courseTitle(view.course);
    box.appendChild(el('summary', null, w ? `${title}: ${longDay(w.start)} to ${longDay(w.end)}${view.week.week > 0 && view.week.week <= view.week.of ? ` (week ${view.week.week} of ${view.week.of})` : ''}` : `My project is off for ${title}`));
    box.appendChild(el('p', null, w ? 'Students on this course can see My project. Switching it off hides it from them, and keeps everything they wrote.' : 'Choose the first and last days, then switch it on. Every student on the course sees My project straight away.'));
    const row = el('div', 'm-pick');
    const day = (text, id, value) => {
      const label = el('label', 'm-field', text + ' ');
      const input = el('input', 'check-input');
      input.type = 'date';
      input.id = id;
      input.value = id in typedDates ? typedDates[id] : value || '';
      input.addEventListener('input', () => { typedDates[id] = input.value; });
      label.appendChild(input);
      row.appendChild(label);
      return input;
    };
    const start = day('First day', 'startDay', w && w.start), end = day('Last day', 'endDay', w && w.end);
    const on = el('button', 'btn btn-primary', w ? 'Save dates' : 'Switch on');
    on.type = 'button';
    on.addEventListener('click', () => save(key, { dates: { start: start.value, end: end.value } }, w ? '✓ Saved' : '✓ My project is on. Students can see it now.'));
    row.appendChild(on);
    if (w) {
      const off = el('button', 'btn btn-secondary', 'Switch off');
      off.type = 'button';
      off.addEventListener('click', () => { if (window.confirm(`Hide My project from students on ${title}? What they wrote is kept.`)) save(key, { dates: null }, '✓ My project is off.'); });
      row.appendChild(off);
    }
    row.appendChild(noteFor(key));
    box.appendChild(row);
  }

  const dayName = time => new Date(time).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const words = labelled; // courses.js

  function studentCard(s, i) {
    const a = s.answers, project = a.focus.includes('project');
    const card = el('details', 'card p-student' + (s.flags.stuck ? ' stuck' : ''));
    card.open = opened.has(s.email);
    card.addEventListener('toggle', () => {
      if (card.open) opened.add(s.email); else opened.delete(s.email);
      if (card.open && !card.querySelector('.p-body')) card.appendChild(body(s, i));
    });
    const top = el('summary');
    const who = el('span');
    who.append(el('span', 'p-who', s.email), el('span', 'p-sub', [s.left && 'No longer on this course', a.text.title, a.focus.filter(id => id !== 'project' || !a.text.title).map(id => PROJECT_FOCUS.find(f => f.id === id).short).join(', ')].filter(Boolean).join(' · ') || 'Not started'));
    const where = el('span');
    if (project) {
      const dots = el('span', 'p-dots');
      dots.setAttribute('aria-hidden', 'true');
      PROJECT_STAGES.forEach(st => dots.appendChild(el('i', a.done[st.id] ? 'done' : st.id === a.stage ? 'now' : '')));
      where.append(dots, el('span', 'p-sub', projectStage(a.stage).title + (a.dates[a.stage] ? `, by ${dayName(a.dates[a.stage] + 'T12:00:00')}` : '')));
    }
    const last = a.log[a.log.length - 1];
    const flags = el('span', 'p-flags');
    const flag = (text, cls) => flags.appendChild(el('span', 'p-flag ' + (cls || ''), text));
    if (s.flags.stuck) flag('🆘 Stuck', 'bad');
    if (s.flags.quiet) flag(last ? `Last log ${dayName(last.at)}` : 'No log yet', 'warn');
    if (project && a.originals.length) flag('🌱 Submitted', 'good');
    if (s.flags.late.length) flag(s.flags.late.length === 1 ? 'Past their date' : `Past ${s.flags.late.length} dates`);
    if (s.flags.waiting && !s.flags.stuck && !s.flags.quiet) flag('New log entry');
    top.append(who, where, flags);
    card.appendChild(top);
    if (card.open) card.appendChild(body(s, i));
    return card;
  }

  function body(s, i) {
    const a = s.answers, project = a.focus.includes('project');
    const box = el('div', 'p-body'), plan = el('div'), log = el('div');
    box.append(plan, log);

    plan.appendChild(el('h3', null, 'Using these weeks for'));
    const uses = el('fieldset', 'p-uses'), usesKey = s.email + '|focus';
    uses.setAttribute('aria-label', `What ${s.email} is using these weeks for`);
    PROJECT_FOCUS.forEach(f => {
      const label = el('label');
      const tick = el('input');
      tick.type = 'checkbox';
      tick.id = `use-${i}-${f.id}`;
      tick.checked = a.focus.includes(f.id);
      tick.disabled = Boolean(notes[usesKey] && notes[usesKey].text === 'Saving…');
      tick.addEventListener('change', () => save(usesKey, { email: s.email, focus: PROJECT_FOCUS.map(x => x.id).filter(id => (id === f.id ? tick.checked : a.focus.includes(id))) }, '✓ Saved. They can see that you suggested it.'));
      label.append(tick, f.title);
      uses.appendChild(label);
    });
    plan.append(uses, noteFor(usesKey));
    PROJECT_FOCUS.slice(1).filter(f => a.focus.includes(f.id) && a.text['goal-' + f.id]).forEach(f => plan.appendChild(words(`${f.short} goal`, a.text['goal-' + f.id])));

    if (project) {
      if (a.originals.length) plan.appendChild(el('h3', null, 'What they submitted'));
      a.originals.slice().reverse().forEach(o => plan.appendChild(originalCard(o)));
      if (a.ai.length) plan.appendChild(el('h3', null, 'Making it better with AI'));
      a.ai.slice().reverse().forEach(e => { plan.appendChild(el('p', 'p-sub', dayName(e.at))); PROJECT_AI.filter(([key]) => e[key]).forEach(([key, label]) => plan.appendChild(words(label, e[key]))); });
      plan.appendChild(el('h3', null, a.originals.length ? 'Their idea now' : 'Their idea'));
      const idea = [['Making', 'what'], ['For', 'who'], ['Why', 'why'], [PROJECT_CONNECT, 'connect']].filter(([, key]) => a.text[key]);
      idea.forEach(([label, key]) => plan.appendChild(words(label, a.text[key])));
      if (!idea.length) plan.appendChild(el('p', 'p-none', 'Nothing written yet.'));
      const stages = PROJECT_STAGES.filter(st => a.text['notes-' + st.id] || a.dates[st.id] || a.done[st.id]);
      if (stages.length) plan.appendChild(el('h3', null, 'Stages'));
      stages.forEach(st => plan.appendChild(words(st.title, [a.done[st.id] ? `✓ finished ${dayName(a.done[st.id] + 'T12:00:00')}.` : a.dates[st.id] ? `by ${dayName(a.dates[st.id] + 'T12:00:00')}.` : '', a.text['notes-' + st.id]].filter(Boolean).join(' '))));
      if (a.questions.length) plan.appendChild(el('h3', null, 'Questions'));
      a.questions.forEach(q => plan.appendChild(words(q.q, q.found || 'not answered yet')));
    }

    log.appendChild(el('h3', null, 'Write to this student'));
    log.appendChild(writeBox(s, i, ''));
    a.replies.filter(r => !r.log).slice().reverse().forEach(r => log.appendChild(reply(r)));
    log.appendChild(el('h3', null, 'Log'));
    if (!a.log.length) log.appendChild(el('p', 'p-none', 'Nothing in the log yet.'));
    a.log.slice().reverse().forEach((e, n) => {
      const item = el('div', 'p-entry');
      const mood = PROJECT_MOODS.find(m => m.id === e.mood);
      const top = el('div', 'p-entry-top');
      top.append(el('b', null, dayName(e.at)), el('span', null, mood ? `${mood.emoji} ${mood.label}` : ''));
      item.appendChild(top);
      PROJECT_LOG.filter(([key]) => e[key]).forEach(([key, label]) => item.appendChild(words(label, e[key])));
      const replies = a.replies.filter(r => r.log === e.id);
      replies.forEach(r => item.appendChild(reply(r)));
      const key = s.email + '|' + e.id;
      if (n === 0 || drafts[key] || (notes[key] && notes[key].bad)) item.appendChild(writeBox(s, i, e.id));
      log.appendChild(item);
    });
    return box;
  }

  function reply(r) {
    const card = el('div', 'p-reply');
    card.append(el('p', 'p-reply-top', `💬 You · ${dayName(r.at)} · ${r.seen ? 'Seen' : 'Not seen yet'}`), el('p', 'p-words', r.text));
    return card;
  }

  /** A box to write to the student: a reply to one log entry, or a message on its own when log is ''. */
  const sendIds = {}; // kept until it has been saved, so sending again after a problem can't add it twice
  function writeBox(s, i, log) {
    const key = s.email + '|' + log;
    const form = el('form', 'p-write');
    const box = el('textarea', 'check-input');
    box.id = `write-${i}-${log || 'all'}`;
    box.rows = 2;
    box.maxLength = PROJECT_REPLY_MOST;
    box.placeholder = log ? 'Reply to this entry' : 'A question, an idea or some encouragement';
    box.setAttribute('aria-label', `${log ? 'Reply to' : 'Message for'} ${s.email}`);
    box.value = drafts[key] || '';
    box.addEventListener('input', () => { drafts[key] = box.value; });
    const send = el('button', 'btn btn-secondary', log ? 'Reply' : 'Send');
    send.type = 'submit';
    send.disabled = Boolean(notes[key] && notes[key].text === 'Saving…');
    form.append(box, send, ' ', noteFor(key));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!box.value.trim()) { box.focus(); return; }
      const id = sendIds[key] = sendIds[key] || Math.random().toString(36).slice(2, 12).padEnd(6, '0');
      await save(key, { email: s.email, reply: { id, log, text: box.value } }, '✓ Sent. They’ll see it in their notifications.');
      if (!notes[key].bad) delete sendIds[key];
    });
    return form;
  }

  load();
})();
