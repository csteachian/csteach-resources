// Student page: courses/learn.html?c=higher
// Students sign in with Google. The Apps Script attached to the teacher's Google Sheet
// sends back only the units they are assigned, with each unit's steps marked done,
// open or locked. Links for locked steps never reach the browser.
// Add ?demo to the address (or press "Try the demo") to try it with no sheet; the demo
// keeps progress in this browser only.

(async function () {
  const page = document.getElementById('page');
  const courseId = params.get('c') || 'higher';
  const TOKEN_KEY = 'csteach-id-token';
  const DEMO_KEY = `csteach-demo-progress-${courseId}`;

  const signInBox = document.getElementById('signIn');
  const signInMsg = document.getElementById('signInMsg');
  const learnBox = document.getElementById('learn');
  const tabs = document.getElementById('unitTabs');
  const content = document.getElementById('content');
  const who = document.getElementById('who');

  let config, course;
  try {
    config = await loadJSON('data/vle-config.json');
    const hub = await loadJSON('data/courses.json');
    const entry = hub.groups.flatMap(g => g.courses).find(c => c.id === courseId && c.data);
    if (!entry) throw new Error(`there is no course called "${courseId}"`);
    course = await loadJSON(entry.data);
  } catch (err) { showLoadError(page, 'courses/data', err); return; }

  document.title = `${course.title} · My lessons`;
  document.getElementById('courseTitle').textContent = course.title;
  document.getElementById('openCourse').href = `course.html?c=${encodeURIComponent(courseId)}`;
  const unitInfo = id => course.units.find(u => u.id === id) || { id, title: id, emoji: '' };

  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let units = [];

  /* ── Talking to the sheet (or the demo) ── */

  async function api(body) {
    if (demo) return demoApi(body);
    const token = sessionStorage.getItem(TOKEN_KEY);
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // a "simple" request, so no CORS preflight
      body: JSON.stringify(Object.assign({ token, course: courseId }, body))
    });
    const result = await response.json();
    if (!result.ok) throw new Error(result.error || 'Something went wrong.');
    return result;
  }

  // Examples of extras given to one student (by email) or a group, as they would be in the Lessons sheet.
  const DEMO_EXTRAS = [
    { course: 'higher', unit: 'cs', step: 3, type: 'video', kind: 'support', students: 'demo.student@example.org',
      title: 'Another floating point worked example', link: 'https://www.youtube.com/watch?v=SePugYnzCPw' },
    { course: 'higher', unit: 'cs', step: 2, type: 'task', kind: 'extension', students: 'demo group',
      title: 'What is the range of 16-bit two\'s complement? Write −1000 as a 16-bit number.', link: '' },
    { course: 'higher', unit: 'cs', step: 3, type: 'practice', kind: 'extension', students: 'demo group',
      title: 'Floating point practice: get 5 in a row right', link: new URL('../floatingpoint/', location.href).href }
  ];

  let demoRows = null;
  function demoApi(body) {
    const email = 'demo.student@example.org';
    if (!demoRows) demoRows = lessonRows(course, new URL('../', location.href).href);
    const progress = JSON.parse(localStorage.getItem(DEMO_KEY) || '[]');
    const data = {
      access: [{ email, course: courseId, units: 'all', groups: 'demo group' }],
      lessons: demoRows.concat(DEMO_EXTRAS),
      progress
    };
    if (body.action === 'complete') {
      const check = canComplete(email, courseId, body.unit, body.step, data);
      if (!check.ok) throw new Error(check.error);
      if (!check.already) {
        progress.push({ email, course: courseId, unit: body.unit, step: body.step });
        localStorage.setItem(DEMO_KEY, JSON.stringify(progress));
      }
    }
    return { ok: true, email, units: courseView(email, courseId, data) };
  }

  /* ── Sign in ── */

  function showSignIn(message) {
    learnBox.hidden = true;
    signInBox.hidden = false;
    signInMsg.textContent = message || '';
    const google = document.getElementById('googleButton');
    const notSetUp = document.getElementById('notSetUp');
    notSetUp.hidden = configured;
    google.hidden = !configured;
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
          sessionStorage.setItem(TOKEN_KEY, response.credential);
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
  document.getElementById('signOut').addEventListener('click', () => {
    sessionStorage.removeItem(TOKEN_KEY);
    if (window.google && googleReady) window.google.accounts.id.disableAutoSelect();
    demo = false;
    showSignIn('You have signed out.');
  });
  document.getElementById('resetDemo').addEventListener('click', () => {
    localStorage.removeItem(DEMO_KEY);
    load();
  });

  /* ── Showing lessons ── */

  async function load(message) {
    if (!demo && !sessionStorage.getItem(TOKEN_KEY)) { showSignIn(message); return; }
    try {
      const result = await api({ action: 'course' });
      show(result);
    } catch (err) {
      sessionStorage.removeItem(TOKEN_KEY);
      showSignIn(err.message);
    }
  }

  function show(result) {
    units = result.units;
    signInBox.hidden = true;
    learnBox.hidden = false;
    who.textContent = demo ? 'Demo student (progress saved in this browser only)' : `Signed in as ${result.email}`;
    document.getElementById('resetDemo').hidden = !demo;
    document.getElementById('demoBanner').hidden = !demo;

    tabs.innerHTML = '';
    if (!units.length) {
      content.innerHTML = '';
      content.appendChild(el('p', 'no-items', 'You have not been given any units in this course yet. Ask your teacher to add you.'));
      return;
    }
    units.forEach(u => {
      const info = unitInfo(u.unit);
      const tab = el('a', 'filter-btn unit-tab');
      tab.href = '#' + u.unit;
      tab.dataset.unit = u.unit;
      tab.append(el('span', null, info.emoji || ''), el('span', null, info.title));
      tabs.appendChild(tab);
    });
    render();
  }

  function itemFromRow(row) {
    const item = { type: row.type, title: row.title };
    const link = row.link || '';
    const slides = link.match(/presentation\/d\/([\w-]+)/);
    const youtube = link.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/);
    if (row.type === 'task') item.url = link;
    else if (row.type === 'slides' && slides) item.slides = slides[1];
    else if (row.type === 'video' && youtube) item.youtube = youtube[1];
    else item.url = link;
    if (item.type === 'video' && !item.youtube) item.type = 'link';
    if (item.type === 'slides' && !item.slides) item.type = 'link';
    return item;
  }

  function lockedTile(row) {
    const tile = el('div', 'item locked');
    const type = TYPES[row.type] ? row.type : 'link';
    const text = el('span', 'item-text');
    text.append(el('span', 'item-title', row.title), el('span', 'item-type', `${TYPES[type].label} · locked`));
    tile.append(el('span', 'item-icon', '🔒'), text);
    return tile;
  }

  function render() {
    const current = units.find(u => '#' + u.unit === location.hash) || units[0];
    tabs.querySelectorAll('.unit-tab').forEach(t => t.classList.toggle('active', t.dataset.unit === current.unit));
    const info = unitInfo(current.unit);
    const done = current.steps.filter(s => s.state === 'done').length;

    content.innerHTML = '';
    const head = el('div', 'unit-head');
    head.append(el('h2', null, `${info.emoji || ''} ${info.title}`.trim()), el('p', null, info.intro || ''));
    const bar = el('div', 'progress');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${current.steps.length ? (100 * done / current.steps.length) : 0}%`;
    bar.appendChild(fill);
    head.append(bar, el('p', 'progress-label', `${done} of ${current.steps.length} steps done`));
    content.appendChild(head);

    let lastSection = '';
    current.steps.forEach(step => {
      if (step.section && step.section !== lastSection) {
        content.appendChild(el('div', 'section-label', step.section));
        lastSection = step.section;
      }
      const card = el('section', `step step-${step.state}`);
      const marker = el('div', 'step-marker', step.state === 'done' ? '✓' : step.state === 'locked' ? '🔒' : String(step.step));
      const body = el('div', 'step-body');
      body.appendChild(el('div', 'step-title', `Step ${step.step}` + (step.state === 'open' ? ' · up next' : step.state === 'done' ? ' · done' : '')));
      const tileFor = row => step.state === 'locked' ? lockedTile(row) : itemTile(itemFromRow(row), courseId);
      [
        ['core', null],
        ['support', '🤝 Extra support for you'],
        ['extension', '🚀 Extension: try this if you want a challenge']
      ].forEach(([kind, label]) => {
        const rows = step.items.filter(row => (row.kind || 'core') === kind);
        if (!rows.length) return;
        const group = el('div', `kind kind-${kind}`);
        if (label) group.appendChild(el('div', 'kind-label', label));
        const grid = el('div', 'items');
        rows.forEach(row => grid.appendChild(tileFor(row)));
        group.appendChild(grid);
        body.appendChild(group);
      });

      if (step.state === 'open') {
        const btn = el('button', 'btn btn-primary finish-btn', "I've finished this step ✓");
        btn.type = 'button';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            show(await api({ action: 'complete', unit: current.unit, step: step.step }));
          } catch (err) {
            btn.disabled = false;
            btn.textContent = "I've finished this step ✓";
            alertBox(body, err.message);
          }
        });
        body.appendChild(btn);
      }
      card.append(marker, body);
      content.appendChild(card);
    });
  }

  function alertBox(parent, message) {
    const box = el('div', 'feedback-msg bad show', message);
    parent.appendChild(box);
  }

  window.addEventListener('hashchange', () => { if (units.length) render(); });
  load();
})();
