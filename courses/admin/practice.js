// Practice use: courses/admin/practice.html (administrators only).
// How often each practice resource is opened, started and finished, whether students say it helped, and which
// questions are hardest. The numbers come from the PracticeCounts tab, added up by practiceStats (vle-rules.js);
// the practice pages send them with assets/js/counts.js. Nothing says who. Add ?demo to see it with made-up numbers.

(async function () {
  const ADMIN_KEY = 'csteach-admin';
  const SITE = '../../';
  const FEW = 5; // answers a question needs before it is called hard
  const HARDEST = 10;
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('counts');
  const STAGES = { choose: '1. Choose', blanks: '2. Fill in the blanks', write: '3. Write' };
  const LEVELS = { n5: 'National 5', higher: 'Higher', ah: 'Advanced Higher' };
  // These two make up their questions, so each part of the answer is counted instead.
  const PARTS = {
    twos: ['Step 1: binary for the positive value', 'Step 2: flip all bits', 'Step 3: add 1'],
    floatingpoint: ['Sign', 'Mantissa', 'Exponent']
  };

  let config, tools;
  const files = {}; // each resource's questions.json
  try {
    config = await loadJSON('../data/vle-config.json');
    const list = (await loadJSON(SITE + 'data/resources.json')).resources;
    tools = list.map(r => ({ id: new URL(r.url, location.origin).pathname.split('/').filter(Boolean).pop(), title: r.title, emoji: r.emoji, external: Boolean(r.external) }))
      .filter(t => PRACTICE_TOOLS.includes(t.id));
    await Promise.all(['p2pc', 'htmlcss', 'sql', 'php'].map(async id => {
      try { files[id] = await loadJSON(`${SITE}${id}/questions.json`); } catch (err) { /* numbers instead of names */ }
    }));
  } catch (err) { showLoadError($('page'), 'data/resources.json', err); return; }
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = new URLSearchParams(location.search).has('demo');
  let stats = null; // { first, rows }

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
  $('signOut').addEventListener('click', () => {
    forgetSignIn();
    localStorage.removeItem(ADMIN_KEY);
    if (window.google && googleReady) window.google.accounts.id.disableAutoSelect();
    demo = false;
    showSignIn('You have signed out.');
  });

  /* ── Getting the counts ── */

  /** The Monday to count from, or '' for everything. */
  function from() {
    const value = $('period').value;
    const today = streakDay(new Date());
    if (value === 'year') { // Scottish schools go back in August
      const [year, month] = today.split('-').map(Number);
      return weekOf(`${month >= 8 ? year : year - 1}-08-01`);
    }
    return value ? addDays(weekOf(today), -7 * (Number(value) - 1)) : '';
  }

  let asked = 0; // so a slow answer can't replace a newer one
  async function load() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    const turn = ++asked;
    $('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading the counts from the course sheet…';
    show(loadingBox);
    try {
      const result = demo ? practiceStats(demoRows(), from()) : await askSheet(config, { action: 'practice-stats', from: from() });
      if (turn !== asked) return;
      stats = result;
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email);
      $('who').textContent = demo ? 'Demo teacher' : `Signed in as ${result.email}`;
      $('demoBanner').hidden = !demo;
      $('backToDash').href = './' + (demo ? '?demo' : '');
      show(main);
      draw();
    } catch (err) {
      if (turn !== asked) return;
      showSignIn(/unknown action/i.test(err.message) ? "The course sheet's script needs updating before this page works. Copy in Code.gs and Rules again (see apps-script/README.md)." : err.message);
    }
  }

  /** Made-up numbers for the demo: the same every time. */
  function demoRows() {
    let seed = 7;
    const random = (low, high) => { seed = (seed * 16807) % 2147483647; return low + seed % (high - low + 1); };
    const week = weekOf(streakDay(new Date()));
    const rows = [];
    tools.forEach(tool => {
      const add = (place, counts) => rows.push(Object.assign({ week, resource: tool.id, level: '', stage: '', question: '' }, place, counts));
      const opens = random(20, 160);
      add({}, { opens });
      if (tool.external) return;
      const round = (place, questions, most) => {
        const starts = random(Math.ceil(most / 2), most), finishes = Math.round(starts * random(35, 95) / 100);
        add(place, { starts, finishes, helped: Math.round(finishes * 0.4), not_helped: Math.round(finishes * random(2, 20) / 100) });
        for (let q = 1; q <= questions; q++) {
          const answered = Math.round(starts - (starts - finishes) * q / questions);
          add({ ...place, question: q }, { answered, right_first: Math.round(answered * random(25, 95) / 100) });
        }
      };
      const file = files[tool.id];
      if (!file) { round({}, (PARTS[tool.id] || []).length, opens); return; }
      (file.levels || [{ id: '' }]).forEach(level => file.stages.forEach((stage, i) =>
        round({ level: level.id, stage: stage.id }, (file.levels ? level[stage.id] : stage.questions).length, Math.ceil(opens / (2 + i * 2)))));
    });
    return rows;
  }

  /* ── Drawing ── */

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const sum = (rows, field) => rows.reduce((total, r) => total + r[field], 0);
  const percent = (part, whole) => Math.min(100, Math.round(part / whole * 100));

  /** A number with a bar for it. share is how much of the bar to fill, from 0 to 1. */
  function bar(text, share, small) {
    const box = el('div', 'p-bar'), track = el('i'), fill = el('b'), words = el('span', '', text);
    fill.style.width = `${share * 100}%`;
    track.setAttribute('aria-hidden', 'true');
    track.append(fill);
    if (small) words.append(el('small', '', small));
    box.append(track, words);
    return box;
  }
  const none = why => el('span', 'p-none', why || '–');
  const rate = (part, whole, small) => (whole ? bar(`${percent(part, whole)}%`, percent(part, whole) / 100, small) : none());
  const finishRate = rows => rate(sum(rows, 'finishes'), sum(rows, 'starts'), `${sum(rows, 'finishes')} of ${sum(rows, 'starts')}`);
  const rightRate = rows => rate(sum(rows, 'right_first'), sum(rows, 'answered'), `${sum(rows, 'answered')} answers`);
  function helpedText(rows) {
    const yes = sum(rows, 'helped'), all = yes + sum(rows, 'not_helped');
    return all ? el('span', '', `👍 ${yes} of ${all}`) : none();
  }

  function table(box, heads, rows, empty) {
    box.textContent = '';
    const head = el('thead'), body = el('tbody'), top = el('tr');
    heads.forEach(h => { const th = el('th', '', h); th.scope = 'col'; top.append(th); });
    head.append(top);
    rows.forEach(cells => {
      const tr = el('tr');
      cells.forEach(cell => {
        const td = el('td', cell instanceof Element && cell.dataset.words ? 'p-words' : '');
        td.append(cell);
        tr.append(td);
      });
      body.append(tr);
    });
    if (!rows.length) {
      const tr = el('tr'), td = el('td', 'no-students', empty);
      td.colSpan = heads.length;
      tr.append(td);
      body.append(tr);
    }
    box.append(head, body);
  }

  const dateText = day => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const rowsFor = id => stats.rows.filter(r => r.resource === id);

  function draw() {
    const start = from();
    $('since').textContent = !stats.first ? 'Nothing has been counted yet.' : `Counted from ${dateText(start > stats.first ? start : stats.first)}.`;

    const list = tools.map(tool => ({ tool, rows: rowsFor(tool.id) })).map(t => ({ ...t, opens: sum(t.rows, 'opens') })).sort((a, b) => b.opens - a.opens);
    const most = Math.max(1, ...list.map(t => t.opens));
    table($('tools'), ['Resource', 'Opened', 'Finished', 'Right first time', 'Did this help?'], list.map(({ tool, rows, opens }) => {
      const title = `${tool.emoji} ${tool.title}`;
      let name = el('span', '', title);
      if (!tool.external && tool.id !== 'bitmap') {
        name = el('button', 'm-open', title);
        name.type = 'button';
        name.addEventListener('click', () => { $('toolPick').value = tool.id; drawQuestions(); $('lookTitle').scrollIntoView({ block: 'start' }); $('toolPick').focus({ preventScroll: true }); });
      }
      if (tool.external) return [name, bar(String(opens), opens / most), none('Not known'), none('Not known'), none('Not asked')];
      return [name, bar(String(opens), opens / most), finishRate(rows), tool.id === 'bitmap' ? none('No questions') : rightRate(rows), helpedText(rows)];
    }), '');

    const pick = $('toolPick'), chosen = pick.value;
    pick.textContent = '';
    pick.append(new Option('All of them', ''), ...tools.filter(t => !t.external && t.id !== 'bitmap').map(t => new Option(t.title, t.id)));
    pick.value = chosen;
    drawQuestions();
  }

  const placeText = r => [LEVELS[r.level], STAGES[r.stage]].filter(Boolean).join(' · ');

  /** What a question is about, from the resource's questions. */
  function questionCell(r, withTool) {
    const file = files[r.resource];
    const level = file && file.levels && file.levels.find(l => l.id === r.level);
    const stage = file && file.stages.find(s => s.id === r.stage);
    const q = stage && ((file.levels ? level && level[stage.id] : stage.questions) || [])[r.question - 1];
    const part = (PARTS[r.resource] || [])[r.question - 1];
    const box = el('div');
    box.dataset.words = 'yes';
    const tool = tools.find(t => t.id === r.resource);
    box.append(el('span', '', part || (q ? `Question ${r.question}: ${q.skill}` : `Question ${r.question}`)));
    const about = [withTool && tool ? tool.title : '', placeText(r)].filter(Boolean).join(' · ');
    if (about) box.append(el('small', '', about));
    return box;
  }

  function drawQuestions() {
    const id = $('toolPick').value;
    const answered = stats.rows.filter(r => r.question && r.answered && (id ? r.resource === id : r.answered >= FEW))
      .sort((a, b) => a.right_first / a.answered - b.right_first / b.answered || b.answered - a.answered);
    const shown = id ? answered : answered.slice(0, HARDEST);
    $('lookTitle').textContent = id ? tools.find(t => t.id === id).title : 'Hardest questions';
    $('stagesBox').hidden = !files[id];
    if (files[id]) {
      const order = (files[id].levels || [{ id: '' }]).flatMap(l => files[id].stages.map(s => ({ level: l.id, stage: s.id })));
      table($('stages'), ['Level and stage', 'Started', 'Finished', 'Right first time', 'Did this help?'], order.map(p => {
        const rows = rowsFor(id).filter(r => r.level === p.level && r.stage === p.stage);
        return [placeText(p), String(sum(rows, 'starts')), finishRate(rows), rightRate(rows), helpedText(rows)];
      }), '');
    }
    table($('questions'), [PARTS[id] ? 'Part of the answer' : 'Question', 'Right first time'], shown.map(r => [questionCell(r, !id), rightRate([r])]),
      id ? 'No answers counted yet.' : `No question has ${FEW} answers yet.`);
    $('questionKey').textContent = id ? 'Hardest first. A question with only a few answers can look harder or easier than it is.'
      : `The ${HARDEST} questions fewest got right first time, from those with ${FEW} or more answers. Choose a resource to see all of its questions.`;
  }

  $('period').addEventListener('change', load);
  $('refresh').addEventListener('click', load);
  $('toolPick').addEventListener('change', drawQuestions);
  load();
})();
