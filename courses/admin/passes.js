// Unit passes: courses/admin/passes.html (administrators only).
// For units that are passed without an exam. The teacher ticks each standard of an official unit once they have seen
// evidence of it, then confirms the pass. savePass (vle-rules.js) checks each change, and the UnitPasses tab keeps it.
// Add ?demo to the address (or press "Try the demo") to try it with made-up students.

(async function () {
  const ADMIN_KEY = 'csteach-admin';
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('passes');
  let config, hub;
  try {
    config = await loadJSON('../data/vle-config.json');
    hub = await loadHub('../');
  } catch (err) { showLoadError($('page'), 'courses/data', err); return; }
  const courseTitle = id => (hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === id) || {}).title || id;
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');
  let view = null; // what passesView sends
  const notes = {}; // what happened to a student's last change, by email and unit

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
  async function demoApi(body) {
    if (!made) {
      const course = 'n5units', from = UNIT_COURSES[course].from;
      const esports = 'npa-esports', team = DEMO_CLASS.slice(4, 7).map(name => name + '@demo-school.org');
      const files = await Promise.all([course, from, esports].map(id => loadJSON(`../data/${id}.json`)));
      const lessons = files.flatMap(f => lessonRows(f, new URL('../../', location.href).href));
      const who = DEMO_CLASS.slice(0, 4).map(name => name + '@demo-school.org');
      made = {
        access: who.map(email => ({ email, course, units: 'all', groups: '' })).concat(team.map(email => ({ email, course: esports, units: 'all', groups: 'Esports club' }))), lessons, activity: [],
        progress: who.flatMap((email, i) => lessons.filter(l => l.course === from && l.step <= 9 - i * 3).map(l => ({ email, course: from, unit: l.unit, step: l.step, completed: '2026-11-20T10:00:00.000Z' }))),
        unitPasses: [
          { email: who[0], course, unit: 'sdd', standards: '1.1, 1.2, 1.3, 2.1, 2.2, 2.3', passed: '2026-12-11' },
          { email: who[1], course, unit: 'sdd', standards: '1.1, 1.2, 1.3, 2.1, 2.2, 2.4', passed: '' },
          { email: who[2], course, unit: 'sdd', standards: '1.1, 2.1', passed: '' },
          { email: team[0], course: esports, unit: 'game-performance', standards: '1a, 1c, 2b, 3a, 3b, 3c, 3d, 3e', passed: '' },
          { email: team[1], course: esports, unit: 'game-performance', standards: '3a, 3b', passed: '' }
        ]
      };
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    if (body.action === 'passes-save') {
      const saved = savePass(body.course, body, made, 'demo.teacher@example.org', ukDay(new Date()));
      if (!saved.ok) throw new Error(saved.error);
      if (saved.index < 0) made.unitPasses.push(saved.row); else made.unitPasses[saved.index] = saved.row;
    }
    return passesView(body.course, made);
  }

  const api = body => (demo ? demoApi(body) : askSheet(config, body));

  /* ── Loading a course ── */

  async function load() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    const pick = $('coursePick');
    const wanted = pick.value || params.get('c');
    const ids = Object.keys(UNIT_COURSES);
    pick.innerHTML = '';
    ids.forEach(id => pick.appendChild(new Option(courseTitle(id), id)));
    if (ids.includes(wanted)) pick.value = wanted;
    $('loadingText').textContent = demo ? 'Loading the demo…' : 'Loading unit passes from the course sheet…';
    show(loadingBox);
    try {
      const result = await api({ action: 'passes-load', course: pick.value });
      if (!demo) localStorage.setItem(ADMIN_KEY, result.email);
      view = result;
      $('demoBanner').hidden = !demo;
      $('backToDash').href = './' + (demo ? '?demo' : '');
      $('unitPick').innerHTML = '';
      view.units.forEach(u => $('unitPick').appendChild(new Option(u.title, u.unit)));
      show(main);
      draw();
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(/unknown action/i.test(err.message) ? "The course sheet's script needs updating before this page works. Copy in Code.gs and Rules again (see apps-script/README.md)." : err.message);
    }
  }
  $('coursePick').addEventListener('change', load);
  $('unitPick').addEventListener('change', () => draw());

  /* ── Saving ──
   * Each tick is saved as it is made. Changes are sent one at a time, so several can be ticked in a row. waiting has the
   * ones on their way, which are drawn over what the sheet last said.
   */
  const waiting = []; // { email, unit, ticks, pass }
  let queue = Promise.resolve();

  const noteKey = (email, unit) => email + '|' + unit;

  function save(email, unit, change) {
    const course = view.course;
    const sent = Object.assign({ email, unit }, change);
    waiting.push(sent);
    delete notes[noteKey(email, unit)];
    draw();
    queue = queue.then(async () => {
      try {
        const result = await api(Object.assign({ action: 'passes-save', course }, sent));
        if (view.course === course) view = result;
        notes[noteKey(email, unit)] = { text: change.pass === true ? '✓ Pass confirmed. The student can see it.' : change.pass === false ? '✓ Pass taken back.' : '✓ Saved' };
      } catch (err) {
        notes[noteKey(email, unit)] = { text: `Not saved. ${err.message}`, bad: true };
      }
      waiting.splice(waiting.indexOf(sent), 1);
      draw();
    });
  }
  window.addEventListener('beforeunload', e => { if (waiting.length) { e.preventDefault(); e.returnValue = ''; } });

  /** What a student has met in a unit, with any changes still being saved. */
  function current(student, unit) {
    const saved = student.units[unit];
    const met = new Set(saved.met);
    const mine = waiting.filter(w => w.email === student.email && w.unit === unit);
    mine.forEach(w => Object.keys(w.ticks || {}).forEach(id => { if (w.ticks[id]) met.add(id); else met.delete(id); }));
    return { met, passed: saved.passed, saving: mine.length > 0, passing: mine.some(w => 'pass' in w) };
  }

  /* ── Drawing ── */

  function draw() {
    const focus = document.activeElement && document.activeElement.id; // kept when the page is redrawn
    const unit = view.units.find(u => u.unit === $('unitPick').value) || view.units[0];
    $('unitNote').textContent = `${unit.title} (${unit.code}, ${view.level}). ${unit.need === unit.standards.length ? `A pass needs all ${unit.need} standards.` : `A pass needs ${unit.need} of the ${unit.standards.length} standards, but every student should have the chance to try them all.`}`;
    const box = $('students');
    box.innerHTML = '';
    const list = view.students.filter(s => s.units[unit.unit]);
    if (!list.length) box.appendChild(el('p', 'no-items', `Nobody has this unit yet. Add students to the Access tab with ${view.course} as the course, and all as the units.`));
    list.forEach((s, i) => box.appendChild(studentCard(s, unit, i)));
    const back = focus && document.getElementById(focus);
    if (back) back.focus({ preventScroll: true });
  }

  function studentCard(student, unit, i) {
    const now = current(student, unit.unit), lessons = student.units[unit.unit];
    const card = el('section', 'card u-student' + (now.passed ? ' passed' : ''));
    const head = el('div', 'u-head');
    head.append(el('h2', null, student.email), el('p', null, [student.left ? 'No longer on this course' : student.groups.join(', '), lessons.total ? `${lessons.done} of ${lessons.total} lessons done` : ''].filter(Boolean).join(' · ')));
    card.appendChild(head);

    const parts = el('div', 'u-parts');
    (unit.grouped ? [...new Set(unit.standards.map(s => s.part))] : ['Theory', 'Practical']).forEach(part => {
      const group = el('fieldset');
      group.appendChild(el('legend', null, part));
      unit.standards.filter(s => s.part === part).forEach(s => {
        const label = el('label');
        const tick = el('input');
        tick.type = 'checkbox';
        tick.id = `tick-${i}-${s.id}`;
        tick.checked = now.met.has(s.id);
        // Below what a pass needs, the pass has to be taken back first.
        tick.disabled = now.passing || Boolean(now.passed && tick.checked && now.met.size <= unit.need);
        tick.addEventListener('change', () => save(student.email, unit.unit, { ticks: { [s.id]: tick.checked } }));
        label.append(tick, el('span', null, `${s.id} ${s.text}`));
        group.appendChild(label);
      });
      parts.appendChild(group);
    });
    card.appendChild(parts);

    const foot = el('div', 'u-foot');
    const button = el('button', 'btn ' + (now.passed ? 'btn-secondary' : 'btn-primary'), now.passed ? 'Take back the pass' : 'Confirm unit pass');
    button.type = 'button';
    button.id = `pass-${i}`;
    button.disabled = now.passing || (!now.passed && now.met.size < unit.need);
    button.setAttribute('aria-label', `${button.textContent}: ${student.email}`);
    button.addEventListener('click', () => save(student.email, unit.unit, { pass: !now.passed }));
    const note = notes[noteKey(student.email, unit.unit)];
    const left = unit.need - now.met.size;
    const state = el('span', 'u-state' + (now.saving ? '' : note && note.bad ? ' bad' : note || now.passed ? ' good' : ''),
      now.saving ? 'Saving…' : note && note.bad ? note.text : [now.passed ? `Passed on ${longDay(now.passed)}.` : left > 0 ? `${now.met.size} met. ${left} more needed for a pass.` : `${now.met.size} met. Ready to confirm.`, note ? note.text : ''].filter(Boolean).join(' '));
    state.setAttribute('role', 'status');
    foot.append(button, state);
    card.appendChild(foot);
    return card;
  }

  load();
})();
