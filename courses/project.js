// My project: courses/project.html
// A few weeks that follow the student's own plan: what they are using them for, their idea, the LAUNCH stages with their own
// dates, their questions and a short log their teacher can reply to. The rules are applyProject and projectView in vle-rules.js.
// Add ?demo to the address (or press "Try the demo") to try it.
(async function () {
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('mine');
  let config, hub;
  try {
    config = await loadJSON('data/vle-config.json');
    hub = await loadHub('');
  } catch (err) { showLoadError($('page'), 'courses/data', err); return; }
  const courseTitle = id => (hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id) || {}).title || id;
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');

  // Where to go for each use of the weeks, apart from a project. {c} is the student's course.
  const HELP = {
    python: [['Pseudocode → Python practice', '../p2pc/?level=n5'], ['Software design lessons', 'learn.html?c={c}#sdd']],
    databases: [['Database lessons', 'learn.html?c={c}#dbdd'], ['SQL practice', '../sql/?level=n5']],
    higher: [['Python at Higher', '../p2pc/?level=higher'], ['SQL at Higher', '../sql/?level=higher'], ['HTML and CSS at Higher', '../htmlcss/?level=higher'], ['What’s in the Higher course', 'course.html?c=higher']]
  };
  const PRACTICE = [['Practice resources', '../'], ['My lessons', 'learn.html?c={c}']];

  let view = null;     // what projectView sent
  let owner = '';      // whose page this is
  let saved = null;    // their answers, as the sheet last had them
  let queue = [];      // changes on their way to the sheet, oldest first
  let typing = null;   // text and dates changed since the last save
  let open = '';       // the stage being looked at
  let editingAi = '';  // and the note about AI being changed
  let editing = null;  // the log entry being changed

  /* ── Sign in ── */

  function show(box) { [signInBox, loadingBox, main].forEach(b => { b.hidden = b !== box; }); }

  function showSignIn(message) {
    if (portfolioOf) closePortfolio();
    show(signInBox);
    $('signInMsg').textContent = message || '';
    $('notSetUp').hidden = configured;
    $('googleButton').hidden = !configured;
    $('demoButton').hidden = unsaved(); // or what they wrote would be left behind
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
          const user = signedInUser();
          // The same student carries on where they were, with anything that wasn't saved.
          if (view && user && user.email === owner) { show(main); send(); } else { queue = []; typing = null; load(); }
        },
        auto_select: true
      });
      window.google.accounts.id.renderButton($('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }
  $('demoButton').addEventListener('click', () => { demo = true; load(); });
  $('resetDemo').addEventListener('click', () => { localStorage.removeItem(DEMO_PROJECT_KEY); queue = []; typing = null; load(); });

  /* ── Talking to the sheet (or the demo) ── */

  async function demoApi(body) {
    await new Promise(resolve => setTimeout(resolve, 200));
    const data = demoProject();
    if (body.action === 'project-save') {
      const made = saveProject(DEMO_STUDENT, body.course, body, data, new Date());
      if (!made.ok) throw new Error(made.error);
      localStorage.setItem(DEMO_PROJECT_KEY, JSON.stringify(made.answers));
    }
    return Object.assign({ ok: true, email: DEMO_STUDENT }, projectView(DEMO_STUDENT, body.course, demoProject(), ukDay(new Date())));
  }
  const signedOut = () => !demo && !currentToken();
  const api = body => {
    if (demo) return demoApi(body);
    if (signedOut()) return Promise.reject(new Error('Your sign-in has run out. Please sign in again.'));
    return askSheet(config, body);
  };

  async function load(course) {
    if (signedOut()) { showSignIn(); return; }
    $('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading your project from the course sheet…';
    show(loadingBox);
    try {
      const result = await api({ action: 'project', course: course || params.get('c') || '' });
      view = result;
      owner = String(result.email).toLowerCase();
      saved = result.answers;
      open = saved ? saved.stage : '';
      editing = null;
      editingAi = '';
      $('demoBanner').hidden = !demo;
      show(main);
      drawAll();
      const unseen = saved ? saved.replies.filter(r => !r.seen).map(r => r.id) : [];
      if (unseen.length) { fresh = new Set(unseen); drawMessages(); change({ seen: unseen }); }
    } catch (err) {
      if (/sign in|sign-in/i.test(err.message)) forgetSignIn();
      showSignIn(/unknown action/i.test(err.message) ? 'My project isn’t ready yet. Your teacher needs to update the course sheet’s script.' : err.message);
    }
  }
  let portfolioOf = null; // the project the portfolio page is showing
  let fresh = new Set(); // messages that were new when the page opened

  /* ── Saving ──
   * Changes show straight away, and are sent one at a time. What is typed is sent when they leave the box, or stop for a few seconds.
   */
  const IDLE_MS = 4000;
  let timer = 0, sending = false, trouble = '';
  const unsaved = () => Boolean(queue.length || typing);

  /** The answers with every change that is still on its way. */
  function now() {
    return queue.concat(typing || []).reduce((a, c) => { const made = applyProject(a, c, new Date()); return made.ok ? made.answers : a; }, saved);
  }

  /** Queues one change. Returns what was wrong with it, or ''. */
  function change(c) {
    settle();
    const made = applyProject(now(), c, new Date());
    if (!made.ok) return made.error;
    queue.push(c);
    send();
    return '';
  }

  function typed(kind, key, value, box) {
    const next = { text: Object.assign({}, typing && typing.text), dates: Object.assign({}, typing && typing.dates) };
    next[kind][key] = value;
    const made = applyProject(queue.reduce((a, c) => { const r = applyProject(a, c, new Date()); return r.ok ? r.answers : a; }, saved), next, new Date());
    if (box) say(box, made.ok ? '' : made.error);
    if (!made.ok) return;
    typing = next;
    status();
    clearTimeout(timer);
    timer = setTimeout(() => { settle(); send(); }, IDLE_MS);
  }
  /** Moves what has been typed into the queue. */
  function settle() {
    clearTimeout(timer);
    if (typing) queue.push(typing);
    typing = null;
  }

  async function send() {
    if (sending || !queue.length) { status(); return; }
    sending = true;
    trouble = '';
    status();
    while (queue.length) {
      try {
        const result = await api({ action: 'project-save', course: view.course, change: queue[0] });
        queue.shift();
        saved = result.answers;
      } catch (err) {
        trouble = err.message;
        break;
      }
    }
    sending = false;
    status();
    if (trouble && signedOut()) showSignIn('Your sign-in has run out. Sign in again to save what you have written.');
  }

  function status() {
    $('status').hidden = !sending && !unsaved() && !status.shown;
    status.shown = true;
    $('status').classList.toggle('bad', Boolean(trouble));
    $('statusText').textContent = trouble ? `Not saved. ${trouble}` : sending ? 'Saving…' : typing ? 'Not saved yet' : '✓ Saved';
    $('retry').hidden = !trouble;
  }
  $('retry').addEventListener('click', () => { settle(); send(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && typing) { settle(); send(); } });
  /** Whether they are part of the way through a log entry, or an answer to a question. */
  const halfWritten = () => [...document.querySelectorAll('#log textarea, #better form textarea, #questions textarea, #newQuestion')].some(b => b.value.trim() !== b.defaultValue.trim());
  let signingOut = false; // they have already said yes to leaving
  window.addEventListener('csteach-sign-out', e => {
    if ((unsaved() || halfWritten()) && !window.confirm('You have changes that are not saved. Sign out anyway?')) e.preventDefault(); else signingOut = true;
  });
  window.addEventListener('beforeunload', e => { if (!signingOut && (unsaved() || halfWritten())) { e.preventDefault(); e.returnValue = ''; } });

  /* ── Drawing ── */

  const newId = () => (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 20);
  const dayName = time => new Date(time).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

  function button(text, cls, onClick, label) {
    const b = el('button', 'btn ' + cls, text);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }
  function links(list) {
    const row = el('p', 'p-links');
    list.forEach(([text, href]) => { const a = el('a', null, text); a.href = href.replace('{c}', encodeURIComponent(view.course)); a.target = '_blank'; a.rel = 'noopener'; row.appendChild(a); });
    return row;
  }
  /** Shows a problem under a box. */
  function say(box, message) {
    let note = box.parentNode.querySelector('.p-problem');
    if (!note) { note = el('span', 'p-problem'); note.setAttribute('role', 'alert'); box.after(note); }
    note.textContent = message;
  }
  /** A labelled box. onInput is called with what is in it. */
  function field(labelText, value, max, rows, onInput, hint) {
    const label = el('label', 'p-field');
    label.appendChild(el('span', 'p-label', labelText));
    if (hint) label.appendChild(el('span', 'p-hint', hint));
    const box = el(rows ? 'textarea' : 'input', 'check-input');
    if (rows) box.rows = rows;
    box.maxLength = max;
    box.defaultValue = value || '';
    if (onInput) {
      box.addEventListener('input', () => onInput(box));
      box.addEventListener('change', () => { settle(); send(); });
    }
    label.appendChild(box);
    return label;
  }
  const textField = (labelText, key, rows, hint) => field(labelText, now().text[key], PROJECT_TEXT[key], rows, box => typed('text', key, box.value, box), hint);

  /** Draws a part of the page again, and puts the keyboard back where it was. */
  function redraw(draw) {
    const id = document.activeElement && document.activeElement.id;
    draw();
    const back = id && $(id);
    if (back) back.focus({ preventScroll: true });
  }

  function drawAll() {
    const pick = $('coursePick');
    pick.innerHTML = '';
    view.courses.forEach(id => pick.appendChild(new Option(courseTitle(id), id)));
    pick.value = view.course;
    $('courseBox').hidden = view.courses.length < 2;
    $('messages').innerHTML = '';
    if (!view.course) {
      $('weeks').textContent = 'Signed-in students';
      $('focus').innerHTML = '';
      $('focus').append(Object.assign(el('h2', null, 'Not open yet'), { id: 'focusTitle' }), el('p', null, 'My project isn’t switched on for any of your courses at the moment. Your teacher will tell you when it starts.'));
      ['idea', 'original', 'stages', 'questions', 'better', 'log', 'private'].forEach(id => { $(id).hidden = true; });
      return;
    }
    const w = view.week;
    $('weeks').textContent = `${courseTitle(view.course)} · ${longDay(view.window.start)} to ${longDay(view.window.end)}${w.week > 0 && w.week <= w.of ? ` · Week ${w.week} of ${w.of}` : ''}`;
    drawMessages();
    drawFocus();
    drawParts();
  }
  $('coursePick').addEventListener('change', async () => {
    settle();
    if (unsaved()) await send();
    if (unsaved()) $('coursePick').value = view.course; else load($('coursePick').value);
  });

  function drawParts() {
    const a = now(), project = a.focus.includes('project');
    ['idea', 'stages', 'questions'].forEach(id => { $(id).hidden = !project; });
    $('log').hidden = $('private').hidden = !a.focus.length;
    if (project) { drawIdea(); drawStages(); drawQuestions(); }
    drawOriginal();
    drawBetter();
    if (a.focus.length) drawLog();
  }

  // Messages that aren't a reply to a log entry, and any that are new.
  function drawMessages() {
    const box = $('messages');
    box.innerHTML = '';
    now().replies.filter(r => !r.log || fresh.has(r.id)).slice().reverse().forEach(r => box.appendChild(message(r)));
  }
  function message(r) {
    const card = el('div', 'p-reply' + (fresh.has(r.id) ? ' new' : ''));
    card.append(el('p', 'p-reply-top', `💬 Your teacher · ${dayName(r.at)}${fresh.has(r.id) ? ' · New' : ''}`), el('p', 'p-words', r.text));
    return card;
  }

  function heading(id, text, help) {
    const h = el('h2', null, text);
    h.id = id;
    return help ? [h, el('p', 'p-help', help)] : [h];
  }

  function drawFocus() {
    const box = $('focus'), a = now();
    box.innerHTML = '';
    box.append(...heading('focusTitle', 'How I’m using these weeks', a.focus.length ? 'You can choose more than one, and change it at any time.' : 'Choose one to begin. You can choose more than one, and change it at any time.'));
    if (a.focusBy === 'teacher') box.appendChild(el('p', 'p-help', '💬 Your teacher suggested these. Talk to them if you’d like something different.'));
    const grid = el('div', 'p-focus');
    PROJECT_FOCUS.forEach(f => {
      const item = el('div', 'p-option' + (a.focus.includes(f.id) ? ' on' : ''));
      const label = el('label');
      const tick = el('input');
      tick.type = 'checkbox';
      tick.id = 'focus-' + f.id;
      tick.checked = a.focus.includes(f.id);
      tick.addEventListener('change', () => {
        const chosen = now().focus.filter(id => id !== f.id).concat(tick.checked ? f.id : []);
        change({ focus: chosen });
        redraw(drawFocus);
        drawParts();
      });
      const words = el('span');
      words.append(el('b', null, f.title), el('span', 'p-hint', f.about));
      label.append(tick, words);
      item.appendChild(label);
      if (tick.checked && f.id !== 'project') item.append(textField('What do I want to be able to do by the end?', 'goal-' + f.id, 2), links(HELP[f.id]));
      grid.appendChild(item);
    });
    box.appendChild(grid);
  }

  function drawIdea() {
    const box = $('idea');
    box.innerHTML = '';
    box.append(...heading('ideaTitle', 'My idea', 'Leave this until you’re ready. Your first three stages are for finding an idea.'));
    // Left out until the course sheet's script can save it.
    if (view.connect) box.appendChild(textField(PROJECT_CONNECT, 'connect', 2, 'A musician might make a practice tracker, and a footballer might look at match data. You can leave this blank.'));
    box.append(textField('What is it called?', 'title', 0), textField('What do I want to make?', 'what', 3), textField('Who is it for?', 'who', 2), textField('Why does it matter to me?', 'why', 3));
  }

  function drawStages() {
    const box = $('stages'), a = now();
    if (!projectStage(open)) open = a.stage;
    box.innerHTML = '';
    box.append(...heading('stagesTitle', 'My stages', 'Choose your own date for each stage. If your idea changes, go back. The thinking and the making are yours, without AI. Once you’ve launched it and submitted it, AI can help you make it better.'));
    const row = el('div', 'p-steps');
    PROJECT_STAGES.forEach(s => {
      const state = a.done[s.id] ? 'done' : s.id === a.stage ? 'now' : '';
      const b = el('button', `p-step ${state}${s.id === open ? ' open' : ''}`);
      b.type = 'button';
      b.id = 'step-' + s.id;
      b.setAttribute('aria-pressed', String(s.id === open));
      b.setAttribute('aria-label', `${s.title}${state === 'done' ? ', finished' : state === 'now' ? ', where I am now' : ''}`);
      b.append(el('span', 'p-letter', state === 'done' ? '✓' : s.letter), el('span', 'p-step-name', s.short), el('span', 'p-step-date', a.dates[s.id] ? new Date(a.dates[s.id] + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''));
      b.addEventListener('click', () => { settle(); send(); open = s.id; redraw(drawStages); });
      row.appendChild(b);
    });
    box.appendChild(row);

    const s = projectStage(open), done = a.done[s.id];
    const panel = el('div', 'p-panel');
    const title = el('h3', null, s.title);
    title.tabIndex = -1;
    panel.append(title, el('p', 'p-ask', s.ask));
    if (s.id === 'understand' || s.id === 'create') panel.appendChild(links(PRACTICE));
    panel.appendChild(textField('My notes', 'notes-' + s.id, 5));
    const date = field('I want to finish this by', a.dates[s.id], 10, 0, b => typed('dates', s.id, b.value, b));
    date.classList.add('p-date');
    date.querySelector('input').type = 'date';
    date.querySelector('input').value = a.dates[s.id] || '';
    date.querySelector('input').addEventListener('change', () => { const b = $('step-' + s.id); if (b) b.querySelector('.p-step-date').textContent = now().dates[s.id] ? new Date(now().dates[s.id] + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''; });
    panel.appendChild(date);
    const act = el('div', 'p-actions');
    const go = c => () => { change({ stage: c }); open = now().stage; drawStages(); $('stages').querySelector('h3').focus({ preventScroll: true }); };
    if (s.id === 'launch' && (!done || !a.originals.length)) {
      const keep = el('div', 'p-keep');
      keep.append(el('h4', null, '🌱 Submit my project'), el('p', 'p-hint', 'This keeps your project as your original, with your idea and notes. It stays the same whatever you do afterwards. Save a copy of the files too, before you change anything.'));
      PROJECT_PROTO.forEach(p => keep.appendChild(textField(p.label, 'proto-' + p.key, p.key === 'link' ? 0 : 2, p.hint)));
      const problem = el('span', 'p-problem');
      problem.setAttribute('role', 'alert');
      keep.append(button('Submit my project', 'btn-primary', () => {
        const wrong = change({ original: { id: newId() } });
        if (wrong) { problem.textContent = wrong; return; }
        open = now().stage;
        drawStages();
        drawOriginal();
        drawBetter();
        $('originalTitle').focus({ preventScroll: true });
        $('original').scrollIntoView({ block: 'center' });
      }), problem);
      panel.appendChild(keep);
      if (a.originals.length) act.appendChild(button('Finish without submitting again', 'btn-secondary', go({ id: s.id, done: true })));
      if (s.id !== a.stage) act.appendChild(button('I’m on this stage now', 'btn-secondary', go({ id: s.id })));
    } else if (done) act.append(el('span', 'p-done', `✓ Finished ${dayName(done + 'T12:00:00')}`), button('Go back to this stage', 'btn-secondary', go({ id: s.id, done: false })));
    else {
      act.appendChild(button('I’ve finished this stage', 'btn-primary', go({ id: s.id, done: true })));
      if (s.id !== a.stage) act.appendChild(button('I’m on this stage now', 'btn-secondary', go({ id: s.id })));
    }
    panel.appendChild(act);
    box.appendChild(panel);
  }

  // The project they made themselves, as they submitted it. It can't be changed.
  function drawOriginal() {
    const box = $('original'), a = now();
    box.hidden = !a.originals.length;
    box.innerHTML = '';
    if (box.hidden) return;
    box.append(...heading('originalTitle', '🌱 My original', 'You thought of this and made it yourself. It stays as it was, whatever you do next.'));
    box.querySelector('h2').tabIndex = -1;
    a.originals.slice().reverse().forEach(o => {
      const card = originalCard(o);
      card.appendChild(button('Make my portfolio page', 'btn-primary p-make', () => showPortfolio(o), `Make my portfolio page: ${o.title || 'my project'}`));
      box.appendChild(card);
    });
  }

  // What they did with AI once their project was submitted.
  function drawBetter() {
    const box = $('better'), a = now();
    const old = box.querySelector('form');
    const draft = old && old.dataset.id === editingAi ? Object.fromEntries(new FormData(old)) : a.ai.find(e => e.id === editingAi) || {};
    box.hidden = !a.originals.length || !a.focus.includes('project');
    box.innerHTML = '';
    if (box.hidden) return;
    box.append(...heading('betterTitle', 'Making it better', 'Your project is in, so AI is welcome now. You don’t have to use it. If you do, you’re still the one deciding, so say what you asked for and what you did with it.'));
    const form = el('form');
    form.dataset.id = editingAi;
    PROJECT_AI.forEach(([key, label]) => {
      const f = field(label, '', PROJECT_LOG_MOST, 2);
      f.querySelector('textarea').name = key;
      f.querySelector('textarea').value = draft[key] || '';
      form.appendChild(f);
    });
    const foot = el('div', 'p-actions');
    const add = el('button', 'btn btn-primary', editingAi ? 'Save changes' : 'Add');
    add.type = 'submit';
    const problem = el('span', 'p-problem');
    problem.setAttribute('role', 'alert');
    foot.appendChild(add);
    if (editingAi) foot.appendChild(button('Cancel', 'btn-secondary', () => { form.remove(); editingAi = ''; drawBetter(); }));
    foot.appendChild(problem);
    form.appendChild(foot);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const wrong = change({ ai: Object.assign(Object.fromEntries(new FormData(form)), { id: editingAi || newId() }) });
      if (wrong) { problem.textContent = wrong; return; }
      form.remove();
      editingAi = '';
      drawBetter();
    });
    box.appendChild(form);
    a.ai.slice().reverse().forEach(e => {
      const item = el('div', 'p-entry');
      const top = el('div', 'p-entry-top');
      top.append(el('b', null, dayName(e.at)), button('Change', 'btn-secondary p-small', () => { const f = box.querySelector('form'); if (f) f.remove(); editingAi = e.id; drawBetter(); box.querySelector('textarea').focus(); }, `Change the note from ${dayName(e.at)}`));
      item.appendChild(top);
      PROJECT_AI.filter(([key]) => e[key]).forEach(([key, label]) => item.appendChild(labelled(label, e[key])));
      box.appendChild(item);
    });
    const after = el('div', 'p-after');
    after.append(textField('Where is the version I have now? (a link, if it has one)', 'after-link', 0, 'It should start with https://'), textField('What would I do next, if I had more time?', 'after-next', 2));
    box.appendChild(after);
  }

  /* ── The portfolio page ──
   * A page about one project to print or save as a PDF, for a university or job interview. It is made in the browser from what
   * they wrote, and goes nowhere. It leaves out their email address, their log and anything their teacher wrote.
   */
  function showPortfolio(o) {
    settle();
    send();
    portfolioOf = o;
    document.body.classList.add('portfolio');
    $('portfolio').hidden = false;
    if (!$('portfolioName').value) $('portfolioName').value = demo ? 'Demo Student' : (signedInUser() || {}).fullName || '';
    drawPortfolio();
    window.scrollTo(0, 0);
    $('portfolioName').focus({ preventScroll: true });
  }
  function closePortfolio() {
    portfolioOf = null;
    document.body.classList.remove('portfolio');
    $('portfolio').hidden = true;
    $('originalTitle').focus({ preventScroll: true });
    $('original').scrollIntoView({ block: 'center' });
  }
  function drawPortfolio() {
    const o = portfolioOf, a = now(), paper = $('paper');
    paper.innerHTML = '';
    const head = el('header', 'r-head');
    const words = el('div');
    words.append(el('h2', null, o.title || 'My project'), el('p', 'r-soft', [$('portfolioName').value.trim(), new Date(o.at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')));
    head.appendChild(words);
    paper.appendChild(head);
    const part = (title, list) => {
      const used = list.filter(([, text]) => text);
      if (!used.length) return;
      paper.appendChild(el('h3', null, title));
      used.forEach(([label, text]) => { if (label) paper.appendChild(el('h4', null, label)); paper.appendChild(el('p', 'p-said', text)); });
    };
    const linkTo = (label, url) => {
      if (!/^https?:\/\/\S+$/i.test(url || '')) return;
      const line = el('p', 'r-line');
      const link = el('a', null, url);
      link.href = url;
      line.append(el('b', null, label + ': '), link);
      paper.appendChild(line);
    };
    part('The problem', [['', o.what], ['Who it’s for', o.who], ['Why it matters to me', o.why]]);
    part('My thinking', PROJECT_STAGES.map(s => [s.title, (o.notes || {})[s.id]]));
    part('My original', [['How it works', o.how], ['What I’m proud of', o.proud], ['Who or what helped me', o.help]]);
    linkTo('See it', o.link);
    // Notes about AI go with the project they came after.
    const next = a.originals[a.originals.findIndex(x => x.id === o.id) + 1];
    const ai = a.ai.filter(e => e.at >= o.at && (!next || e.at < next.at));
    if (ai.length) {
      paper.append(el('h3', null, 'What I did with AI afterwards'), el('p', 'r-soft', 'I submitted my own version first, then used AI to improve it.'));
      ai.forEach(e => {
        const item = el('div', 'r-step');
        PROJECT_AI.filter(([key]) => e[key]).forEach(([key, label]) => { const p = el('p', 'r-line'); p.append(el('b', null, label + ': '), e[key]); item.appendChild(p); });
        paper.appendChild(item);
      });
    }
    if (!next) {
      part('What I’d do next', [['', a.text['after-next']]]);
      linkTo('The version I have now', a.text['after-link']);
    }
  }
  $('portfolioName').addEventListener('input', drawPortfolio);
  $('portfolioClose').addEventListener('click', closePortfolio);
  $('portfolioPrint').addEventListener('click', () => {
    const title = document.title; // the PDF is named after it
    document.title = [$('portfolioName').value.trim(), portfolioOf.title || 'My project'].filter(Boolean).join(' - ');
    window.addEventListener('afterprint', () => { document.title = title; }, { once: true });
    window.print();
  });

  function drawQuestions() {
    const box = $('questions'), a = now();
    box.innerHTML = '';
    box.append(...heading('questionsTitle', 'My questions', 'What do you need to find out? Add the answer when you have it.'));
    const list = el('ul', 'p-questions');
    a.questions.forEach(q => {
      const item = el('li', q.found ? 'found' : '');
      const top = el('div', 'p-q');
      top.append(el('span', null, q.q), button('Remove', 'btn-secondary p-small', () => {
        if (q.found && !window.confirm('Remove this question and what you found out?')) return;
        change({ question: { id: q.id, remove: true } });
        drawQuestions();
        $('newQuestion').focus();
      }, `Remove: ${q.q}`));
      // Saved when they leave the box, so each question is one change.
      const found = field('What I found out', q.found, PROJECT_FOUND_MOST, 2);
      const text = found.querySelector('textarea');
      text.addEventListener('change', () => { const wrong = change({ question: { id: q.id, found: text.value } }); say(text, wrong); if (!wrong) text.defaultValue = text.value; item.className = text.value.trim() ? 'found' : ''; });
      item.append(top, found);
      list.appendChild(item);
    });
    if (a.questions.length) box.appendChild(list);
    const form = el('form', 'p-add');
    const ask = field('Add a question', '', PROJECT_QUESTION_MOST, 0);
    const input = ask.querySelector('input');
    input.id = 'newQuestion';
    const add = el('button', 'btn btn-primary', 'Add');
    add.type = 'submit';
    form.append(ask, add);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const wrong = change({ question: { id: newId(), q: input.value } });
      if (wrong) { say(input, wrong); return; }
      drawQuestions();
      $('newQuestion').focus();
    });
    box.appendChild(form);
  }

  function drawLog() {
    const box = $('log'), a = now();
    // Something half written stays when the page around it is drawn again.
    const old = box.querySelector('form');
    const draft = old && old.dataset.id === (editing || '') ? Object.fromEntries(new FormData(old)) : a.log.find(e => e.id === editing) || {};
    box.innerHTML = '';
    box.append(...heading('logTitle', 'My log', 'Write a few lines at least once a week. Each new entry keeps your weekly streak going.'));
    const form = el('form', 'p-log-form');
    form.dataset.id = editing || '';
    PROJECT_LOG.forEach(([key, label]) => {
      const f = field(label, draft[key], PROJECT_LOG_MOST, 2);
      f.querySelector('textarea').name = key;
      form.appendChild(f);
    });
    const moods = el('fieldset', 'p-moods');
    moods.appendChild(el('legend', 'p-label', 'How is it going?'));
    PROJECT_MOODS.forEach(m => {
      const label = el('label');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'mood';
      radio.value = m.id;
      radio.checked = draft.mood === m.id;
      label.append(radio, el('span', null, `${m.emoji} ${m.label}`));
      moods.appendChild(label);
    });
    const foot = el('div', 'p-actions');
    const add = el('button', 'btn btn-primary', editing ? 'Save changes' : 'Add to my log');
    add.type = 'submit';
    foot.appendChild(add);
    if (editing) foot.appendChild(button('Cancel', 'btn-secondary', () => { box.querySelector('form').remove(); editing = null; drawLog(); }));
    const problem = el('span', 'p-problem');
    problem.setAttribute('role', 'alert');
    foot.appendChild(problem);
    form.append(moods, foot);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const wrong = change({ log: Object.assign(Object.fromEntries(new FormData(form)), { id: editing || newId() }) });
      if (wrong) { problem.textContent = wrong; return; }
      form.remove(); // so that what they wrote isn't kept as a draft
      editing = null;
      drawLog();
      const first = box.querySelector('.p-entry');
      if (first) first.focus({ preventScroll: true });
    });
    box.appendChild(form);

    const list = el('ol', 'p-log');
    a.log.slice().reverse().forEach(e => {
      const item = el('li', 'p-entry');
      item.tabIndex = -1;
      const mood = PROJECT_MOODS.find(m => m.id === e.mood);
      const replies = a.replies.filter(r => r.log === e.id);
      const top = el('div', 'p-entry-top');
      top.append(el('b', null, dayName(e.at)), el('span', null, mood ? `${mood.emoji} ${mood.label}` : ''));
      if (!replies.length) top.appendChild(button('Change', 'btn-secondary p-small', () => { const f = box.querySelector('form'); if (f) f.remove(); editing = e.id; drawLog(); box.querySelector('textarea').focus(); }, `Change the entry from ${dayName(e.at)}`));
      item.appendChild(top);
      PROJECT_LOG.filter(([key]) => e[key]).forEach(([key, label]) => { const p = el('p', 'p-words'); p.append(el('b', null, label + ': '), e[key]); item.appendChild(p); });
      replies.forEach(r => item.appendChild(message(r)));
      list.appendChild(item);
    });
    if (a.log.length) box.appendChild(list);
  }

  load();
})();
