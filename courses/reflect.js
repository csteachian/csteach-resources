// The reflection sheet students fill in after a check test, and the summary teachers read.
// Used by My courses (my.js), the markbook (admin/marks.js) and the dashboard (admin/admin.js).
// What makes a sheet complete is decided by reflectionMissing in vle-rules.js.

const Reflection = (function () {
  const AUTOSAVE_MS = 60000; // work in progress is saved at most once a minute

  const showDay = date => {
    const d = date ? new Date(date) : null;
    return d && !isNaN(d) ? d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /** Why something couldn't be saved, in plain words: browsers only say "Failed to fetch" when the sheet can't be reached. */
  const trouble = err => (/failed to fetch|networkerror|load failed|json/i.test(err.message) ? 'The course sheet didn’t answer, so it may not have saved. Check your connection and try again.' : err.message);

  /** "2 marks higher than I predicted". */
  function comparePrediction(predicted, mark) {
    if (predicted === '' || predicted == null) return '';
    const gap = Math.round((mark - predicted) * 100) / 100;
    return gap === 0 ? 'the same as predicted' : `${plural(Math.abs(gap), 'mark')} ${gap > 0 ? 'higher' : 'lower'} than predicted`;
  }

  /** The causes with the most marks lost, or ''. */
  function biggestCause(totals) {
    const most = Math.max(0, ...Object.values(totals.codes));
    return most ? LOST_CODES.filter(c => totals.codes[c.id] === most).map(c => c.label).join(' and ') : '';
  }

  /* ── The sheet ── */

  /**
   * Fills box with the sheet for one mark (from myMarks).
   *   save(answers, finish)  sends it, and returns a promise
   *   finished()             called after "Finish" is saved; close() after "Save and close"
   */
  function sheet(box, mark, opts) {
    const was = mark.reflection ? mark.reflection.answers : cleanReflection({});
    const isDone = Boolean(mark.reflection && mark.reflection.done);
    const setup = mark.setup;
    const lostMarks = Math.round((mark.max - mark.mark) * 100) / 100;
    let ids = 0;
    box.innerHTML = '';
    const form = el('form', 'reflect');
    form.noValidate = true;
    form.autocomplete = 'off';

    const title = el('h2', null, `Reflection: ${mark.task}`);
    title.tabIndex = -1;
    form.append(title, el('p', 'reflect-help', 'Have your marked paper open in front of you. This isn’t marked, so be honest. It takes about 20 minutes, and you can save it and come back. When you finish, a copy is emailed to you.'));

    form.appendChild(el('p', 'reflect-private', '🔒 Your teacher sees only section 5 (your action plan, and what you write when you review it) and section 6. The rest is for you.'));

    const section = (n, name, help) => {
      const part = el('section', 'card reflect-part');
      part.appendChild(el('h3', null, `${n}. ${name}`));
      if (help) part.appendChild(el('p', 'reflect-help', help));
      form.appendChild(part);
      return part;
    };
    const field = (parent, label, input) => {
      const id = 'reflect-' + (++ids);
      const tag = el('label', 'reflect-q', label);
      tag.htmlFor = input.id = id;
      parent.append(tag, input);
      return input;
    };
    const area = (parent, label, value, max) => {
      const input = el('textarea', 'check-input review-input');
      input.rows = 2; input.maxLength = max || 600; input.value = value || '';
      return field(parent, label, input);
    };
    const textBox = (value, name, max) => {
      const input = el('input', 'check-input');
      input.value = value == null ? '' : value; input.maxLength = max || 200;
      if (name) input.setAttribute('aria-label', name);
      return input;
    };
    const numberBox = (value, name) => { const input = textBox(value, name, 6); input.inputMode = 'decimal'; input.classList.add('reflect-num'); return input; };
    const dateBox = (value, name) => { const input = textBox(value, name); input.type = 'date'; return input; };
    /** Radio buttons or tick boxes in a fieldset; returns a function that gives what is chosen. */
    const choices = (parent, legend, type, list, chosen, cls) => {
      const set = el('fieldset', 'reflect-choices' + (cls ? ' ' + cls : ''));
      set.appendChild(el('legend', legend.hidden ? 'sr-only' : 'reflect-q', legend.text || legend));
      const group = 'reflect-' + (++ids);
      const inputs = list.map(c => {
        const label = el('label', c.cls || null);
        const input = el('input');
        input.type = type; input.name = group; input.value = c.id; input.checked = chosen.includes(c.id);
        label.append(input, el('span', null, c.label));
        if (c.about) label.title = c.about;
        set.appendChild(label);
        return input;
      });
      parent.appendChild(set);
      return () => inputs.filter(i => i.checked).map(i => i.value);
    };
    const same = list => list.map(x => ({ id: x, label: x }));

    // 1. Prediction
    const one = section(1, 'Prediction and mark');
    const line = el('div', 'reflect-line');
    const predicted = numberBox(was.predicted);
    field(line, 'I predicted', predicted);
    line.append(el('span', null, `out of ${mark.max}. I got `), el('b', null, `${mark.mark} / ${mark.max}`));
    const gap = el('p', 'reflect-help');
    gap.setAttribute('aria-live', 'polite');
    one.append(line, gap);
    const why = area(one, 'Why do I think my prediction was or was not accurate?', was.why);

    // 2. Preparation
    const two = section(2, 'How I prepared');
    const started = choices(two, 'I started revising', 'radio', same(REVISION_STARTED), [was.started]);
    const ways = setup.revision.concat(was.did.filter(d => !setup.revision.includes(d)));
    const did = choices(two, 'What I did (tick all that apply)', 'checkbox', same(ways), was.did);
    const useful = area(two, 'The most useful thing I did was', was.useful);
    const change = area(two, 'Next time I will change', was.change);

    // 3. Confidence, when the teacher has listed the sub-topics
    let ratings = [], furthest = null;
    if (setup.topics.length) {
      const three = section(3, 'Confidence by sub-topic', RAG_LEVELS.map(l => `${l.label}: ${l.about}`).join(' '));
      const levels = RAG_LEVELS.map(l => ({ id: l.id, label: l.label, about: l.about, cls: 'rag rag-' + l.id }));
      ratings = setup.topics.map(t => {
        const old = was.topics.find(x => norm(x.name) === norm(t.name)) || {};
        const row = el('div', 'reflect-topic');
        row.appendChild(el('h4', null, t.name + (t.marks ? ` (${plural(t.marks, 'mark')})` : '')));
        if (t.about) row.appendChild(el('p', 'reflect-help', t.about));
        const pair = el('div', 'reflect-pair');
        const before = choices(pair, `Before the test`, 'radio', levels, [old.before], 'reflect-rag');
        const now = choices(pair, `Now`, 'radio', levels, [old.now], 'reflect-rag');
        pair.querySelectorAll('legend').forEach(l => l.appendChild(el('span', 'sr-only', `: ${t.name}`)));
        row.appendChild(pair);
        three.appendChild(row);
        return () => ({ name: t.name, before: before()[0] || '', now: now()[0] || '' });
      });
      furthest = area(three, 'Which "before" rating was furthest from how I actually did, and why?', was.furthest);
    }

    // 4. Why each mark was lost
    const four = section(4, 'Why did I lose each mark?', 'Fill in the questions you lost marks on, including the silly ones. Marks lost to a slip, a vague answer or the question can be won back without learning anything new.');
    const key = el('ul', 'reflect-key');
    LOST_CODES.forEach(c => { const li = el('li'); li.append(el('b', null, c.label), `: ${c.about}`); key.appendChild(li); });
    const lostList = el('ul', 'reflect-lost');
    const lostRows = [];
    const addLost = l => {
      const known = setup.questions.some(q => norm(q.q) === norm(l.q));
      const row = el('li');
      const n = lostRows.length + 1;
      const about = l.q ? `question ${l.q}` : `row ${n}`;
      const q = textBox(l.q, `Question number, row ${n}`, 20);
      q.classList.add('reflect-num');
      q.placeholder = 'Q no.';
      if (known) { q.hidden = true; row.appendChild(el('span', 'reflect-qno', l.q)); }
      row.appendChild(q);
      let topic = null;
      if (setup.topics.length) {
        topic = el('select', 'check-input reflect-pick');
        topic.setAttribute('aria-label', `Sub-topic, ${about}`);
        topic.append(new Option('Sub-topic', ''), ...setup.topics.map(t => new Option(t.name, t.name)));
        topic.value = setup.topics.some(t => t.name === l.topic) ? l.topic : '';
        row.appendChild(topic);
      }
      const marks = numberBox(l.marks, `Marks lost, ${about}`);
      marks.placeholder = 'Marks';
      const code = el('select', 'check-input reflect-pick');
      code.setAttribute('aria-label', `Why I lost them, ${about}`);
      code.append(new Option('Why?', ''), ...LOST_CODES.map(c => new Option(c.label, c.id)));
      code.value = l.code || '';
      const fix = textBox(l.fix, `What I should have written or done, ${about}`, 400);
      fix.placeholder = 'What I should have written or done to get the mark';
      fix.classList.add('reflect-fix');
      row.append(marks, code, fix);
      lostList.appendChild(row);
      lostRows.push({ q, read: () => ({ q: q.value, topic: topic ? topic.value : '', marks: marks.value, code: code.value, fix: fix.value }) });
    };
    const start = setup.questions.map(q => was.lost.find(l => norm(l.q) === norm(q.q)) || { q: q.q, topic: q.topic });
    was.lost.filter(l => !setup.questions.some(q => norm(q.q) === norm(l.q))).forEach(l => start.push(l));
    while (start.length < 3 && !setup.questions.length) start.push({});
    start.forEach(addLost);
    const more = el('button', 'btn btn-secondary', 'Add a question');
    more.type = 'button';
    more.addEventListener('click', () => { if (lostRows.length < LOST_ROWS_MAX) { addLost({}); lostRows[lostRows.length - 1].q.focus(); } });
    const tally = el('div', 'reflect-tally');
    tally.setAttribute('aria-live', 'polite');
    if (lostMarks > 0) four.append(key, lostList, more, tally);
    else four.append(el('p', null, 'You didn’t lose any marks, so there is nothing to fill in here. 🎉'));

    // 5. Action plan
    const five = section(5, 'My action plan and re-test', 'Be specific: not "revise SQL" but "design 3 queries with GROUP BY and ORDER BY on Thursday, write the SQL and check it in a database".');
    const plan = [0, 1, 2].map(i => {
      const p = was.plan[i] || {};
      const row = el('div', 'reflect-action');
      row.appendChild(el('h4', null, `Action ${i + 1}${i ? ' (optional)' : ''}`));
      const what = area(row, 'What exactly will I do, and which topic or cause does it fix?', p.what, 300);
      const pair = el('div', 'reflect-pair');
      const left = el('div'), right = el('div');
      const resource = field(left, 'Resource I will use', textBox(p.resource));
      const when = field(right, 'When', dateBox(p.when));
      pair.append(left, right);
      row.appendChild(pair);
      five.appendChild(row);
      return () => ({ what: what.value, resource: resource.value, when: when.value, done: Boolean(p.done) });
    });
    const again = el('div', 'reflect-action');
    again.append(el('h4', null, 'Re-test'), el('p', 'reflect-help', 'I will test myself, without notes.'));
    const retest = {};
    retest.topic = field(again, 'Topic', textBox(was.retest.topic));
    const pair = el('div', 'reflect-pair');
    const left = el('div'), right = el('div');
    retest.date = field(left, 'Date', dateBox(was.retest.date));
    const goal = el('div', 'reflect-line');
    retest.mark = numberBox(was.retest.mark, 'Target mark for the re-test');
    retest.max = numberBox(was.retest.max, 'Out of');
    goal.append(retest.mark, el('span', null, 'out of'), retest.max);
    right.append(el('span', 'reflect-q', 'Target mark'), goal);
    pair.append(left, right);
    again.appendChild(pair);
    five.appendChild(again);
    const resources = area(five, 'Resources I will use for the re-test', was.resources);
    const fresh = area(five, `The class will move on to other units. To keep ${opts.unit || 'this topic'} fresh in the meantime, I will`, was.fresh);

    // 6. For the teacher
    const six = section(6, 'For my teacher', 'Your teacher reads this section and your action plan.');
    const help = area(six, 'One thing you could re-explain, or do differently, that would help me most is', was.help);
    const chat = choices(six, 'I would like a quick chat about this', 'radio', [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No, I’m happy to get on with my plan' }], [was.chat]);

    const read = () => ({
      predicted: predicted.value, why: why.value, started: started()[0] || '', did: did(), useful: useful.value, change: change.value,
      topics: ratings.map(r => r()), furthest: furthest ? furthest.value : was.furthest, lost: lostRows.map(r => r.read()), plan: plan.map(p => p()),
      retest: { topic: retest.topic.value, date: retest.date.value, mark: retest.mark.value, max: retest.max.value },
      resources: resources.value, fresh: fresh.value, help: help.value, chat: chat()[0] || ''
    });

    function count() {
      const answers = cleanReflection(read());
      gap.textContent = answers.predicted === '' ? '' : `My result was ${comparePrediction(answers.predicted, mark.mark)}.`;
      const totals = lostTotals(answers);
      tally.innerHTML = '';
      tally.appendChild(el('p', totals.total > lostMarks ? 'reflect-over' : null, `${totals.total} of the ${plural(lostMarks, 'mark')} you lost filled in${totals.total > lostMarks ? '. That is too many, so check your numbers' : ''}.`));
      if (!totals.total) return;
      tally.appendChild(el('p', null, 'By cause: ' + (LOST_CODES.filter(c => totals.codes[c.id]).map(c => `${c.label} ${totals.codes[c.id]}`).join(' · ') || 'none chosen yet')));
      if (Object.keys(totals.topics).length) tally.appendChild(el('p', null, 'By sub-topic: ' + Object.entries(totals.topics).map(([t, n]) => `${t} ${n}`).join(' · ')));
      if (biggestCause(totals)) { const p = el('p', null, 'My biggest cause is '); p.appendChild(el('b', null, biggestCause(totals))); tally.appendChild(p); }
    }

    // Saving: one at a time, so a slow automatic save never lands after a later one.
    const bar = el('div', 'reflect-bar');
    const state = el('span', 'reflect-state', isDone ? 'Finished. You can still change it.' : '');
    state.setAttribute('role', 'status');
    const later = el('button', 'btn btn-secondary', isDone ? 'Close' : 'Save and close');
    later.type = 'button';
    const finish = el('button', 'btn btn-primary', isDone ? 'Save changes' : 'Finish');
    finish.type = 'submit';
    bar.append(state, later, finish);
    form.appendChild(bar);
    let edits = 0, saved = 0, closed = false, timer = null, queue = Promise.resolve();
    const dirty = () => edits !== saved;
    const send = done => {
      clearTimeout(timer); timer = null;
      queue = queue.catch(() => {}).then(async () => {
        const at = edits;
        state.className = 'reflect-state';
        state.textContent = 'Saving…';
        await opts.save(read(), done);
        saved = at;
        state.textContent = dirty() ? 'Not saved yet' : 'Saved';
      });
      return queue;
    };
    const failed = err => { state.className = 'reflect-state bad'; state.textContent = trouble(err); };
    form.addEventListener('input', () => {
      edits++;
      count();
      state.className = 'reflect-state';
      state.textContent = 'Not saved yet';
      // A finished sheet is only saved when the student presses the button, as half a change isn't complete.
      if (!isDone && !timer) timer = setTimeout(() => { timer = null; if (!closed) send(false).catch(failed); }, AUTOSAVE_MS);
    });
    const busy = on => { later.disabled = finish.disabled = on; };
    later.addEventListener('click', async () => {
      if (isDone) {
        if (dirty() && !window.confirm('You have changes that are not saved. Leave them?')) return;
        closed = true; opts.close(); return;
      }
      busy(true);
      try { if (dirty()) await send(false); else await queue; closed = true; clearTimeout(timer); opts.close(); } catch (err) { failed(err); } finally { busy(false); }
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const missing = reflectionMissing(cleanReflection(read()), setup, mark.max);
      if (missing) {
        failed(new Error(missing));
        const part = [...form.querySelectorAll('.reflect-part h3')].find(h => h.textContent.startsWith(missing.match(/\d/)[0] + '.'));
        if (part) part.scrollIntoView({ block: 'start' });
        return;
      }
      busy(true);
      try { await send(true); closed = true; opts.finished(); } catch (err) { failed(err); } finally { busy(false); }
    });
    // Enter in a one-line box shouldn't finish the sheet.
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); });

    box.appendChild(form);
    count();
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
    return { dirty: () => !closed && dirty(), stop: () => { closed = true; clearTimeout(timer); } };
  }

  /* ── Afterwards ── */

  /** What a student wrote when an action's date came. */
  function reviewed(review, mine) {
    const box = el('span', 'reflect-review');
    const line = (label, text) => { const l = el('span'); l.append(el('b', null, label), ` ${text}`); box.appendChild(l); };
    line(mine ? 'What I did:' : 'What they did:', review.did);
    if (review.question) line(mine ? 'My question:' : '❓ Question:', review.question);
    review.replies.forEach(p => {
      line(mine ? '💬 My teacher:' : '💬 Reply:', p.note);
      const level = CONFIDENCE_LEVELS.find(l => l.rating === p.rating);
      if (p.done) line(mine ? 'What helped:' : 'What they said:', `${p.text}${level ? ` ${level.emoji} ${level.label}` : ''}`);
      else if (!mine) line('⏳', 'Waiting for the student to say if this helped');
    });
    return box;
  }

  /**
   * The student's answer to their teacher's reply: what helped, and how confident they are now, as in a
   * confidence review. draft and send({ text, rating }) work as in reviewForm.
   */
  function answerForm(review, draft, send) {
    const reply = review.replies[review.replies.length - 1];
    const form = el('form', 'reflect-due');
    form.noValidate = true;
    form.append(el('p', 'reflect-due-title', '💬 Your teacher replied to your question'), el('p', 'reflect-help', `Action: ${review.what}`), el('p', 'reflect-help', `My question: ${review.question}`), el('blockquote', null, reply.note));
    const tag = el('label', 'reflect-q', 'In a sentence, what helped, and is there anything I’m still unsure about?');
    const text = el('textarea', 'check-input review-input');
    text.rows = 2; text.maxLength = 600; text.value = draft.text || '';
    text.addEventListener('input', () => { draft.text = text.value; });
    tag.appendChild(text);
    const question = el('p', 'reflect-q', 'How confident do I feel about this now?');
    question.id = 'reflect-now-' + reply.asked;
    const options = el('div', 'confidence-options');
    options.setAttribute('role', 'group');
    options.setAttribute('aria-labelledby', question.id);
    CONFIDENCE_LEVELS.forEach(level => {
      const b = el('button', 'confidence-btn level-' + level.rating);
      b.type = 'button';
      b.append(el('span', 'confidence-emoji', level.emoji), el('span', null, level.label));
      const mark = () => { const on = draft.rating === level.rating; b.classList.toggle('chosen', on); b.setAttribute('aria-pressed', String(on)); };
      b.addEventListener('click', () => { draft.rating = level.rating; options.dispatchEvent(new Event('rated')); });
      options.addEventListener('rated', mark);
      mark();
      options.appendChild(b);
    });
    const error = el('p', 'review-error');
    error.setAttribute('role', 'alert');
    const save = el('button', 'btn btn-primary', 'Send my answer');
    save.type = 'submit';
    form.append(tag, question, options, el('p', 'reflect-help', 'Your teacher can read this.'), error, save);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      error.textContent = '';
      if (text.value.trim().length < REVIEW_MIN) { error.textContent = 'Write a sentence about what helped.'; text.focus(); return; }
      if (!draft.rating) { error.textContent = 'Choose how confident you feel now.'; return; }
      save.disabled = true; save.textContent = 'Sending…';
      try { await send({ text: text.value, rating: draft.rating }); } catch (err) {
        error.textContent = trouble(err);
        save.disabled = false; save.textContent = 'Send my answer';
      }
    });
    return form;
  }

  /**
   * The teacher's Reply button, which opens a box to write in. send(note) saves it and redraws the page, or
   * throws. id is the question's own, so a half-written reply is still there if the page is redrawn first.
   */
  const replyDrafts = {};
  function replyBox(id, who, send) {
    const box = el('div', 'reflect-reply');
    const open = el('button', 'btn btn-secondary', 'Reply…');
    open.type = 'button';
    open.setAttribute('aria-label', `Reply to ${who}`);
    const form = el('form', 'review-form');
    const note = el('textarea', 'check-input review-note');
    note.rows = 2; note.maxLength = 600; note.value = replyDrafts[id] || '';
    note.placeholder = 'Answer the question, or say what you did together (the student sees this)';
    note.setAttribute('aria-label', `Reply to ${who}`);
    const msg = el('p', 'review-msg');
    note.addEventListener('input', () => { replyDrafts[id] = note.value; msg.textContent = ''; });
    msg.setAttribute('role', 'status');
    const go = el('button', 'btn btn-primary', 'Send to student');
    go.type = 'submit';
    const cancel = el('button', 'btn btn-secondary', 'Cancel');
    cancel.type = 'button';
    const buttons = el('div', 'review-buttons');
    buttons.append(go, cancel);
    form.append(el('p', 'review-help', 'The student says what helped and rates how confident they feel now. If they are still unsure, the question comes back to you.'), note, buttons, msg);
    const show = on => { form.hidden = !on; open.hidden = on; };
    show(Boolean(note.value));
    open.addEventListener('click', () => { show(true); note.focus(); });
    cancel.addEventListener('click', () => { delete replyDrafts[id]; note.value = ''; msg.textContent = ''; show(false); open.focus(); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!note.value.trim()) { msg.textContent = 'Write a reply, or say what you did together.'; note.focus(); return; }
      const draft = replyDrafts[id];
      go.disabled = true;
      msg.textContent = 'Sending…';
      delete replyDrafts[id]; // so it isn't there when the page is redrawn
      try { await send(note.value); } catch (err) {
        replyDrafts[id] = draft;
        go.disabled = false;
        msg.textContent = trouble(err);
      }
    });
    box.append(open, form);
    return box;
  }

  /**
   * The question a student is asked when an action's date comes. draft keeps what is half written if the
   * page is redrawn. send({ did, question, done }) saves it and redraws the page, or throws.
   */
  function reviewForm(action, draft, send) {
    const form = el('form', 'reflect-due');
    form.noValidate = true;
    form.append(el('p', 'reflect-due-title', `⏰ Time to review your action from ${showDay(action.when)}`), el('blockquote', null, action.what));
    const ask = (label, key, help) => {
      const box = el('textarea', 'check-input review-input');
      box.rows = 2; box.maxLength = 600; box.value = draft[key] || ''; if (help) box.placeholder = help;
      const tag = el('label', 'reflect-q', label);
      tag.appendChild(box);
      box.addEventListener('input', () => { draft[key] = box.value; });
      form.appendChild(tag);
      return box;
    };
    const did = ask('What have I done to meet this?', 'did');
    const question = ask('Do I have any further questions? (optional)', 'question', 'Your teacher will get this question');
    const label = el('label', 'reflect-met');
    const met = el('input');
    met.type = 'checkbox'; met.checked = 'done' in draft ? draft.done : action.done;
    met.addEventListener('change', () => { draft.done = met.checked; });
    label.append(met, el('span', null, 'I have finished this action'));
    const error = el('p', 'review-error');
    error.setAttribute('role', 'alert');
    const save = el('button', 'btn btn-primary', 'Send my review');
    save.type = 'submit';
    form.append(label, el('p', 'reflect-help', 'Your teacher can read this review.'), error, save);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      error.textContent = '';
      if (did.value.trim().length < REVIEW_MIN) { error.textContent = 'Write a sentence about what you have done.'; did.focus(); return; }
      save.disabled = true; save.textContent = 'Sending…';
      try { await send({ did: did.value, question: question.value, done: met.checked }); } catch (err) {
        error.textContent = trouble(err);
        save.disabled = false; save.textContent = 'Send my review';
      }
    });
    return form;
  }

  /**
   * The action plan. For the student, onTick(action, done) saves a tick, or throws, and pending(action) gives
   * the tick still being saved, if any, in case the page is redrawn before the sheet answers. The row says
   * when it is saving, saved or couldn't be saved.
   */
  function planList(answers, onTick, replyTo, pending) {
    const list = el('ul', 'reflect-plan');
    answers.plan.forEach(p => {
      const row = el('li');
      const text = el('span');
      const name = el('span', p.done ? 'reflect-ticked' : null, p.what);
      text.appendChild(name);
      const more = [p.resource, showDay(p.when)].filter(Boolean).join(' · ');
      if (more) text.appendChild(el('span', 'reflect-sub', more));
      if (onTick) {
        const label = el('label');
        const box = el('input');
        const state = el('span', 'tick-state');
        state.setAttribute('role', 'status');
        const draw = (done, saving) => { box.checked = done; box.disabled = saving; name.className = done ? 'reflect-ticked' : ''; };
        const busy = () => { state.className = 'tick-state'; state.replaceChildren(el('span', 'spinner small'), 'Saving…'); };
        const waiting = pending && pending(p);
        box.type = 'checkbox';
        draw(waiting === undefined ? p.done : waiting, waiting !== undefined);
        if (waiting !== undefined) busy();
        box.addEventListener('change', async () => {
          const done = box.checked;
          p.done = done; // so opening the sheet meanwhile has it
          draw(done, true);
          busy();
          try {
            await onTick(p, done, box);
            draw(done, false);
            state.className = 'tick-state good';
            state.textContent = '✓ Saved';
          } catch (err) {
            p.done = !done;
            draw(!done, false);
            state.className = 'tick-state bad';
            state.textContent = trouble(err);
          }
          if (document.activeElement === document.body) box.focus({ preventScroll: true }); // it lost its place while switched off
        });
        label.append(box, text);
        row.className = 'can-tick';
        row.append(label, state);
      } else row.append(p.done ? '✅ ' : '⬜ ', text);
      const review = actionReview(answers, p);
      if (review) text.appendChild(reviewed(review, Boolean(onTick)));
      if (replyTo && review && questionState(review) === 'teacher') text.appendChild(replyTo(review));
      list.appendChild(row);
    });
    const r = answers.retest;
    if (r.topic || r.date) {
      const goal = r.mark !== '' ? `aiming for ${r.mark}${r.max !== '' ? ' / ' + r.max : ''}` : '';
      const row = el('li');
      const text = el('span', null, `🔁 Re-test${r.topic ? ': ' + r.topic : ''}`);
      const more = [showDay(r.date), goal].filter(Boolean).join(' · ');
      if (more) text.appendChild(el('span', 'reflect-sub', more));
      row.appendChild(text);
      list.appendChild(row);
    }
    return list;
  }

  /** What the teacher reads: the message to them, then the action plan. They aren't sent the rest (teacherReflection). replyTo(review) gives the reply box for a question waiting for one. */
  function summary(reflection, replyTo) {
    const a = reflection.answers;
    const box = el('div', 'reflect-summary');
    if (a.chat === 'yes') box.appendChild(el('p', 'reflect-chat', '💬 Would like a quick chat'));
    const say = (label, text) => { if (!text) return; const p = el('p'); p.append(el('b', null, label), ` ${text}`); box.appendChild(p); };
    say('What would help most:', a.help);
    box.appendChild(el('p', null)).appendChild(el('b', null, 'Action plan'));
    box.appendChild(planList(a, null, replyTo));
    // Reviews of actions the student has since changed.
    a.reviews.filter(r => !a.plan.some(p => actionReview(a, p) === r)).forEach(r => { const p = el('p'); p.append(el('b', null, 'Earlier action:'), ` ${r.what}`, reviewed(r)); box.appendChild(p); if (replyTo && questionState(r) === 'teacher') box.appendChild(replyTo(r)); });
    say('Resources for the re-test:', a.resources);
    say('To keep it fresh:', a.fresh);
    return box;
  }

  return { trouble, sheet, planList, reviewForm, answerForm, replyBox, reviewed, summary };
})();
