// Source code on the lessons page: the box for an item that asks a student to share a link to their code on GitHub,
// with their teacher's questions and comments on it. Used by learn.js. The rules are studentCode in vle-rules.js.

const codeDrafts = {}; // what is being typed, by item and box, as the page redraws after every save

/**
 * row is the Lessons item, shared is its entry from myCode (or undefined), and at is { unit, step }.
 * opts: { github (the student’s own page), profileUrl, onOpen(), send(body) } where send gives the sheet's answer, or null if it failed.
 */
function codeBox(row, shared, at, opts) {
  const key = [at.unit, at.step, row.title.trim()].join('|');
  const id = 'code-' + key.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const box = el('section', 'review-box code-box' + (shared && shared.todo ? ' todo' : ''));
  const messages = shared ? shared.messages : [];
  const last = messages.length ? messages.reduce((m, x) => (x.at > m ? x.at : m), '') : '';
  const heading = el('div', 'review-box-title', `💻 ${row.title}`);
  heading.id = id;
  box.setAttribute('aria-labelledby', id);
  box.appendChild(heading);
  if (row.link) {
    const p = el('p', 'code-line');
    const a = el('a', null, 'Open the task ↗');
    a.href = row.link;
    a.target = '_blank';
    a.rel = 'noopener';
    a.addEventListener('click', opts.onOpen);
    p.appendChild(a);
    box.appendChild(p);
  }
  const status = !shared ? '' : shared.todo === 'question' ? 'Your teacher has asked you a question.' : shared.todo ? 'Your teacher has left you a comment.'
    : shared.waiting ? '✓ Shared. Your teacher has been told there is something new to look at.' : '✓ Shared, and your teacher has looked at it.';
  if (status) box.appendChild(el('p', 'code-state' + (shared.todo ? '' : ' ok'), status));
  if (messages.length) box.appendChild(codeThread(messages, 'student'));

  const request = body => opts.send(Object.assign({ unit: at.unit, step: at.step, item: row.title.trim(), upTo: last }, body));
  const field = (name, tag, text, hint, value, max) => {
    const label = el('label', 'code-field');
    label.appendChild(el('span', 'code-label', text));
    if (hint) label.appendChild(el('span', 'code-hint', hint));
    const input = el(tag, 'check-input');
    input.id = `${id}-${name}`;
    if (tag === 'textarea') input.rows = 2; else { input.type = 'text'; input.inputMode = 'url'; input.autocomplete = 'off'; input.spellcheck = false; }
    input.maxLength = max;
    const draft = `${key}|${name}`;
    input.value = draft in codeDrafts ? codeDrafts[draft] : value || '';
    input.addEventListener('input', () => { codeDrafts[draft] = input.value; });
    label.appendChild(input);
    return { label, input, keep: on => { if (on) codeDrafts[draft] = input.value; else delete codeDrafts[draft]; } };
  };
  /** A form that sends once, and says why if it can't be sent. */
  const form = (fields, buttonText, body, check) => {
    const f = el('form', 'code-form');
    const msg = el('p', 'review-error');
    msg.setAttribute('role', 'alert');
    const button = el('button', 'btn btn-primary', buttonText);
    button.type = 'submit';
    const messageId = newCodeId(); // the same if it is tried again, so it is only saved once
    f.append(...fields.map(x => x.label), button, msg);
    f.noValidate = true;
    f.addEventListener('input', () => { msg.textContent = ''; });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const problem = check();
      msg.textContent = problem || '';
      if (problem) { fields[0].input.focus(); return; }
      button.disabled = true;
      const sent = Object.assign({ id: messageId }, body());
      fields.forEach(x => x.keep(false));
      const result = await request(sent);
      if (result) return; // the page has been drawn again
      fields.forEach(x => x.keep(true));
      button.disabled = false;
      msg.textContent = 'Not sent. Your words are still here, so you can try again.';
    });
    return f;
  };

  if (shared && shared.todo === 'question') {
    const reply = field('reply', 'textarea', 'Your answer', '', '', CODE_TEXT_MOST);
    box.appendChild(form([reply], 'Send my answer', () => ({ action: 'code-reply', text: reply.input.value }), () => (reply.input.value.trim() ? '' : 'Write your answer first.')));
  } else if (shared && shared.todo) {
    const read = el('button', 'btn btn-primary code-read', 'I’ve read this');
    read.type = 'button';
    read.addEventListener('click', async () => { read.disabled = true; if (!(await request({ action: 'code-seen' }))) read.disabled = false; });
    box.appendChild(read);
  }

  const link = field('link', 'input', shared ? 'Link to your code' : 'Paste the link to your repository', shared ? '' : 'Open it on github.com and copy the address, like https://github.com/your-username/your-project', shared ? shared.link : '', 500);
  const note = field('note', 'textarea', shared ? 'What have you changed?' : 'Anything you want to say about it? (optional)', '', '', CODE_NOTE_MOST);
  const share = form([link, note], shared ? 'Tell my teacher' : 'Share my code', () => ({ action: 'code-share', link: link.input.value, note: note.input.value }),
    () => { const made = githubCode(link.input.value); return made.ok ? '' : made.error; });
  if (shared) {
    const more = el('details', 'code-more');
    more.open = [`${key}|link`, `${key}|note`].some(k => codeDrafts[k]);
    more.append(el('summary', null, 'Changed your code? Share an update'), share);
    box.appendChild(more);
  } else {
    box.appendChild(share);
    const tips = el('p', 'code-hint', 'Your teacher can only open it if the repository is public, or you have added them to it. Keep passwords and personal details out of your code. ');
    if (!opts.github) {
      const a = el('a', null, 'Add your GitHub page to your profile');
      a.href = opts.profileUrl;
      tips.append(a, ' too.');
    }
    box.appendChild(tips);
  }
  return box;
}
