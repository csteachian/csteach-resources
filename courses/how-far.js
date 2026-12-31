// How far I've come: courses/how-far.html
// What a student wrote early on beside what they wrote lately, the lessons that feel easier, what they have made, what their teacher has
// noticed in them, and three questions twice a year. The rules are growthView and applyGrowth in vle-rules.js.
// Add ?demo to the address to try it with no sheet.
(async function () {
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('far');
  let config, hub;
  try {
    config = await loadJSON('data/vle-config.json');
    hub = await loadHub('');
  } catch (err) { showLoadError($('page'), 'courses/data', err); return; }
  const courseTitle = id => (hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id) || {}).title || id;
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let view = null;         // what growthView sent
  let owner = '';          // whose page this is
  let fresh = new Set();   // strengths that were new when the page opened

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
        callback: response => { newGoogleSignIn(response.credential); demo = false; signedIn(); },
        auto_select: true
      });
      window.google.accounts.id.renderButton($('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }
  $('demoButton').addEventListener('click', () => { demo = true; load(); });

  /** The same student carries on with what they were writing. */
  function signedIn() {
    const user = signedInUser();
    if (view && user && user.email === owner && changed()) show(main); else load();
  }

  /* ── Talking to the sheet (or the demo) ── */

  let demoLessons = null;
  async function api(body) {
    if (!demo) return askSheet(config, body);
    if (!demoLessons) demoLessons = (await Promise.all(['n5', 'higher'].map(id => loadJSON(`data/${id}.json`)))).flatMap(file => demoFocus(lessonRows(file, new URL('../', location.href).href)));
    if (body.action === 'growth-save') {
      const made = applyGrowth(demoGrowth(), body.change, new Date());
      if (!made.ok) throw new Error(made.error);
      localStorage.setItem(DEMO_GROWTH_KEY, JSON.stringify(made.answers));
    }
    return Object.assign({ email: DEMO_STUDENT }, growthView(demoGrowthData(demoLessons), ukDay(new Date())));
  }

  async function load() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    show(loadingBox);
    try {
      view = await api({ action: 'growth' });
      owner = String(view.email).toLowerCase();
      fresh = new Set(view.strengths.filter(s => !s.seen).map(s => s.id));
      $('demoBanner').hidden = !demo;
      show(main);
      drawAll();
      if (location.hash === '#questions') { $('questions').scrollIntoView(); $('questions').focus({ preventScroll: true }); }
      if (fresh.size) api({ action: 'growth-save', change: { seen: [...fresh] } }).catch(() => { /* they stay new until next time */ });
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(/unknown action/i.test(err.message) ? 'This page hasn’t been switched on yet. Your teacher needs to update the course sheet’s script.' : err.message);
    }
  }
  $('resetDemo').addEventListener('click', () => { localStorage.removeItem(DEMO_GROWTH_KEY); load(); });

  /* ── Drawing ── */

  const month = at => (at ? new Date(at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '');
  const feeling = rating => { const l = CONFIDENCE_LEVELS.find(x => x.rating === rating); return `${l.emoji} ${l.label}`; };
  function start(id, title, help) {
    const box = $(id), h = el('h2', null, title);
    h.id = id + 'Title';
    box.replaceChildren(h);
    if (help) box.appendChild(el('p', 'p-help', help));
    return box;
  }

  function drawAll() { drawNoticed(); drawWords(); drawFeelings(); drawMade(); drawBeyond(); drawQuestions(); drawBefore(); }

  // Nothing is said when there are none yet, as an empty box could be read the wrong way.
  function drawNoticed() {
    $('noticed').hidden = !view.strengths.length;
    const box = start('noticed', 'What my teacher has noticed');
    view.strengths.forEach(s => {
      const one = el('div', 'f-strength'), when = el('p', 'f-when', month(s.at));
      if (fresh.has(s.id)) when.prepend(el('span', 'f-new', 'New · '));
      one.append(el('p', null, s.text), when);
      box.appendChild(one);
    });
  }

  function side(name, said) {
    const box = el('div', 'f-side ' + (name === 'Now' ? 'now' : 'then'));
    const top = el('p', 'f-when');
    top.append(el('b', null, name), ` · ${[month(said.at), said.from].filter(Boolean).join(' · ')}`);
    box.append(top, el('p', 'p-words', said.text));
    return box;
  }
  function drawWords() {
    const box = start('words', 'Then and now', view.words.length ? 'The first thing you wrote, and the latest. Your teacher isn’t shown this.'
      : 'What you write goes here, and what you write later goes beside it. The questions at the bottom of this page are a good place to start.');
    view.words.forEach(p => {
      const pair = el('div', 'f-pair'), sides = el('div', 'f-sides');
      sides.append(side('Then', p.then));
      if (p.now) sides.append(side('Now', p.now));
      else { const later = el('div', 'f-side later'); later.append(el('p', 'p-words', 'The next time you write about this, it will go here.')); sides.append(later); }
      pair.append(el('h3', null, p.label), sides);
      box.appendChild(pair);
    });
  }

  const SHOWN = 5; // lessons, before "Show more"
  function drawFeelings() {
    $('feelings').hidden = !view.feelings.length;
    const box = start('feelings', 'Lessons that feel easier now', 'How confident you said you were at first, and how confident you are now.');
    const list = rows => {
      const ul = el('ul', 'f-lessons');
      rows.forEach(f => {
        const li = el('li'), top = el('div', 'f-lesson');
        top.append(el('b', null, f.title), el('span', null, `${feeling(f.then.rating)} → ${feeling(f.now.rating)}`));
        li.append(top, el('p', 'f-when', `${courseTitle(f.course)} · ${month(f.then.at)}${month(f.then.at) === month(f.now.at) ? '' : ` to ${month(f.now.at)}`}`));
        if (f.did) li.appendChild(labelled('What I did', f.did));
        ul.appendChild(li);
      });
      return ul;
    };
    box.appendChild(list(view.feelings.slice(0, SHOWN)));
    if (view.feelings.length > SHOWN) {
      const more = el('details', 'f-more');
      more.append(el('summary', null, `Show ${view.feelings.length - SHOWN} more`), list(view.feelings.slice(SHOWN)));
      box.appendChild(more);
    }
  }

  function drawMade() {
    $('made').hidden = !view.made.length;
    const box = start('made', 'What I’ve made'), ul = el('ul', 'f-things');
    view.made.forEach(m => {
      const li = el('li');
      li.append(el('b', null, m.title), el('p', 'f-when', `${m.kind === 'project' ? 'My project' : 'Source code'} · ${courseTitle(m.course)} · ${month(m.at)}`));
      if (m.about) li.appendChild(el('p', 'p-words', m.about));
      if (m.proud) li.appendChild(labelled('What I was proud of', m.proud));
      if (m.kind === 'code') li.appendChild(codeLink(m.link));
      else if (/^https?:\/\//i.test(m.link)) {
        const a = el('a', null, 'Open it ↗'), p = el('p', 'p-links');
        a.href = m.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
        p.appendChild(a);
        li.appendChild(p);
      }
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  /** Whether there is something in the boxes that hasn't been saved. */
  const changedIn = id => [...$(id).querySelectorAll('textarea')].some(b => b.value.trim() !== b.defaultValue.trim()) || [...$(id).querySelectorAll('input')].some(b => b.checked !== b.defaultChecked);
  const changed = () => changedIn('questions') || changedIn('beyond');

  /** A labelled box for one question. */
  function answerBox(id, q, value, max) {
    const label = el('label', 'p-field'), area = el('textarea', 'check-input');
    area.id = id;
    area.rows = 2;
    area.maxLength = max;
    area.defaultValue = value;
    label.append(el('span', 'p-label', q.label), el('span', 'p-hint', q.hint), area);
    return { label, area };
  }

  function button(text, cls, type) {
    const b = el('button', 'btn ' + cls, text);
    b.type = type || 'button';
    return b;
  }
  function status() {
    const p = el('p', 'f-state');
    p.setAttribute('role', 'status');
    return p;
  }

  // What matters to them outside computing. Their teacher can read it, and the page says so before the boxes.
  function drawBeyond(message) {
    const box = start('beyond', 'Beyond computing', 'There’s more to you than this subject. Your teacher can read what you write here, so only put what you’re happy for them to know. You can leave it blank.');
    const form = el('form'), boxes = {}, actions = el('div', 'p-actions'), save = button('Save', 'btn-primary', 'submit'), state = status();
    form.noValidate = true;
    GROWTH_BEYOND.forEach(q => { const b = answerBox('beyond-' + q.key, q, view.beyond[q.key], BEYOND_MOST); boxes[q.key] = b.area; form.appendChild(b.label); });
    state.textContent = message || '';
    actions.append(save, state);
    form.appendChild(actions);
    form.addEventListener('input', () => { state.textContent = ''; state.classList.remove('bad'); });
    form.addEventListener('submit', e => {
      e.preventDefault();
      send({ beyond: Object.fromEntries(Object.entries(boxes).map(([key, b]) => [key, b.value])) }, '✓ Saved.', state, save);
    });
    box.appendChild(form);
  }

  function drawQuestions(message) {
    const was = view.current;
    const box = start('questions', 'Looking back', view.asking ? 'Take a few minutes, twice a year, to answer any of these. There are no wrong answers, and nobody marks them.'
      : 'Answer any of these whenever you like. You’ll be asked twice a year, in December and March.');
    const form = el('form'), boxes = {};
    form.noValidate = true;
    GROWTH_QUESTIONS.forEach(q => {
      const b = answerBox('answer-' + q.key, q, was ? was.text[q.key] : '', GROWTH_MOST);
      boxes[q.key] = b.area;
      form.appendChild(b.label);
    });
    const share = el('label', 'f-share'), tick = el('input');
    tick.type = 'checkbox';
    tick.defaultChecked = Boolean(was && was.share);
    share.append(tick, el('span', null, 'Show these answers to my teacher. If you leave this empty, your teacher isn’t shown them.'));
    const actions = el('div', 'p-actions'), save = button(was ? 'Save changes' : 'Save', 'btn-primary', 'submit'), state = status();
    actions.appendChild(save);
    if (view.asking) {
      const skip = button('Not this time', 'btn-secondary');
      skip.addEventListener('click', () => send({ skip: true }, 'That’s fine. The questions stay here if you change your mind.', state, skip));
      actions.appendChild(skip);
    }
    actions.appendChild(state);
    state.textContent = message || '';
    form.append(share, actions);
    form.addEventListener('input', () => { state.textContent = ''; state.classList.remove('bad'); });
    form.addEventListener('submit', e => {
      e.preventDefault();
      send({ text: Object.fromEntries(Object.entries(boxes).map(([key, b]) => [key, b.value])), share: tick.checked }, '✓ Saved. You can change these until the next time you’re asked.', state, save);
    });
    box.appendChild(form);
  }

  function drawBefore() {
    $('before').hidden = !view.before.length;
    const box = start('before', 'What I wrote before');
    view.before.forEach(x => {
      const one = el('div', 'f-set'), actions = el('div', 'p-actions'), state = status();
      const b = button(x.share ? 'Stop showing my teacher' : 'Show my teacher', 'btn-secondary p-small');
      b.id = 'share-' + x.period;
      b.addEventListener('click', async () => { if (await send({ shared: { period: x.period, on: !x.share } }, '', state, b)) $('share-' + x.period).focus(); });
      actions.append(b, el('span', 'f-state', x.share ? 'Your teacher can read this.' : 'Your teacher isn’t shown this.'), state);
      one.append(el('h3', null, month(x.at)), ...GROWTH_QUESTIONS.filter(q => x.text[q.key]).map(q => labelled(q.label, x.text[q.key])), actions);
      box.appendChild(one);
    });
  }

  /** Saves one change. What is being typed in the questions is kept if the change was to something else. */
  async function send(change, done, state, pressed) {
    pressed.disabled = true;
    state.classList.remove('bad');
    state.textContent = 'Saving…';
    try {
      view = await api({ action: 'growth-save', change });
    } catch (err) {
      pressed.disabled = false;
      state.classList.add('bad');
      state.textContent = `Not saved. ${err.message}`;
      if (!demo && !currentToken()) showSignIn('Your sign-in has run out. Sign in again, then press Save.');
      return false;
    }
    drawWords();
    drawBefore();
    // A part of the page with something unsaved in it is left alone, unless it is the part that was saved.
    if (change.beyond) drawBeyond(done);
    if (change.text || (change.skip && !changedIn('questions'))) drawQuestions(done);
    else if (change.skip) { state.textContent = done; pressed.remove(); }
    return true;
  }

  let signingOut = false;
  window.addEventListener('csteach-sign-out', e => {
    if (changed() && !window.confirm('You have changes that are not saved. Sign out anyway?')) e.preventDefault(); else signingOut = true;
  });
  window.addEventListener('beforeunload', e => { if (!signingOut && changed()) { e.preventDefault(); e.returnValue = ''; } });

  load();
})();
