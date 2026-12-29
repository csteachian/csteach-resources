// HTML and CSS practice. Questions come from questions.json, and engine.js draws and marks the pages.
// The levels, stages, hints and worked solutions are in ../assets/js/code-practice.js.

(async function () {
  const byId = id => document.getElementById(id);
  const { run, render, mark, fillBlanks, joined, testsOf, WIDTH } = window.webEngine;

  let data;
  try { data = await loadJSON('questions.json'); } catch (err) { showLoadError(byId('page'), 'htmlcss/questions.json', err); return; }

  let q = null;      // the question on the page
  let view = {};     // the test whose page is showing: how wide it is, printed, and so on
  let mine = null;   // the code of the student's page, if it is showing
  let goal = null;   // the code of the page to aim for, if it is showing

  /* ── The two small browser windows ── */
  /** Shrinks a page to fit the window it is in. */
  function fit(box) {
    const frame = box.querySelector('iframe');
    if (!frame || !box.clientWidth) return;
    const width = view.width || WIDTH;
    const scale = Math.min(1, box.clientWidth / width);
    if (scale === 1) frame.style.width = '100%';
    frame.style.height = '40px';
    const height = Math.min(620, Math.max(60, frame.contentDocument.documentElement.scrollHeight));
    frame.style.height = `${height}px`;
    frame.style.transform = `scale(${scale})`;
    frame.parentElement.style.height = `${Math.ceil(height * scale)}px`;
  }

  function drawPage(box, code, name) {
    box.textContent = '';
    const { title } = run(code, q, view);
    const holder = make('div', 'browser-view');
    const frame = make('iframe');
    frame.title = name;
    const note = make('div', 'browser-note');
    note.setAttribute('role', 'status');
    note.hidden = true;
    holder.append(frame);
    box.append(make('div', 'browser-tab', title || 'index.html'), holder, note);
    const drawn = render(frame, code, q, view);
    const say = text => { note.hidden = false; note.textContent = text; };
    // Links and forms have nowhere to go, so say what a browser would do.
    drawn.addEventListener('click', e => {
      const link = e.target.closest && e.target.closest('a[data-href]');
      if (!link) return;
      e.preventDefault();
      say(`That link goes to ${link.dataset.href || 'nowhere: its href is empty'}`);
    });
    drawn.addEventListener('submit', e => {
      e.preventDefault();
      const sent = new URLSearchParams(new FormData(e.target)).toString();
      const to = e.target.getAttribute('action') || 'index.html';
      const missing = sent ? '' : ' Nothing was sent, because no filled-in part of the form has a name.';
      say(e.target.method === 'post'
        ? `Sent with POST. The address is ${to} and the data goes out of sight, inside the request: ${sent}${missing}`
        : `Sent with GET. The address becomes ${to}?${sent}${missing}`);
    });
    fit(box);
  }

  function drawPages() {
    if (mine !== null) drawPage(byId('myPage'), mine, 'Your page');
    if (goal !== null) drawPage(byId('goalPage'), goal, 'What it should look like');
  }
  window.addEventListener('resize', () => ['myPage', 'goalPage'].forEach(id => fit(byId(id))));

  function drawViews() {
    const tests = testsOf(q);
    byId('views').hidden = tests.length < 2;
    byId('views').textContent = '';
    if (tests.length < 2) return;
    tests.forEach(test => {
      const button = make('button', '', test.name);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(test === view));
      button.addEventListener('click', () => {
        view = test;
        drawPages();
        drawViews();
        byId('views').querySelector('[aria-pressed="true"]').focus();
      });
      byId('views').append(button);
    });
  }
  function setView(test) {
    if (!test || test === view) return;
    view = test;
    drawViews();
  }

  function setGoal(code) {
    goal = code;
    byId('goalPanel').hidden = goal === null;
    if (goal !== null) drawPage(byId('goalPage'), goal, 'What it should look like');
  }

  /** Puts an outline round the elements that go with one part of the code. */
  function outline(nodes, drawn) {
    drawn.querySelectorAll('[data-lit]').forEach(node => { node.style.outline = ''; node.removeAttribute('data-lit'); });
    nodes.forEach(node => { node.style.outline = '3px solid #c2185b'; node.setAttribute('data-lit', ''); });
  }

  const TOKENS = /<!--.*?-->|\/\*.*?\*\/|<!doctype[^>]*>|"[^"]*"|<\/?[\w-]*|\/?>|[\w-]+:(?=[^{<]*;)|____|[\w-]+|\s+|./gi;

  const page = {
    resource: 'htmlcss',
    inline: /`([^`]+)`/,
    tokens: TOKENS,
    kindOf: piece => (/^(<!--|\/\*)/.test(piece) ? 'comment' : /^".+/.test(piece) ? 'string' : /^<[\w/!]|^\/?>$/.test(piece) ? 'tag' : /^[\w-]+:$/.test(piece) ? 'prop' : ''),
    wording: {
      label: 'Your code',
      gap: 'What goes in the gap?',
      predict: 'Choose your answer',
      notThat: 'That isn\'t the answer.',
      right: 'The page it makes',
      wrong: 'The page with that choice',
      yours: 'Your page',
      ran: 'This is what your code makes. Compare the two pages, then check your answer when you are ready.'
    },
    fillBlanks, joined,
    wholeCode: (question, answer) => answer,
    run,
    mark,
    markChoice(question, code, model) {
      if (question.predict) return { result: run(code, question) };
      const marked = mark(Object.assign({}, question, { solution: model }), code);
      return marked;
    },
    given(question) {
      if (question.lang === 'css') return 'You are working on styles.css. The page it styles is index.html, which is already linked to it.';
      return '';
    },

    showQuestion(question) {
      q = question;
      view = testsOf(q)[0];
      mine = null;
      drawViews();
      const css = q.lang === 'css';
      const code = joined(css ? q.page : q.css);
      byId('givenPanel').hidden = !code;
      byId('givenName').textContent = css ? 'index.html' : 'styles.css';
      byId('givenNote').textContent = css ? 'This is what is in the body of the page.' : 'This file is already finished.';
      if (code) fillListing(byId('givenCode'), code, page);
      byId('givenPanel').closest('aside').scrollTop = 0;
      if (q.predict) setGoal(null);
      else setGoal(q.solution ? joined(q.solution) : fillBlanks(joined(q.code), q.options ? [q.options[0]] : q.blanks.map(b => b.answers[0])));
      const editor = document.querySelector('.editor');
      if (editor) editor.classList.toggle('short', q.solution.length < 11);
    },

    showResult(result, title) {
      setView(result.test);
      mine = result.code;
      byId('pagePanel').hidden = false;
      byId('pageTitle').textContent = title;
      drawPage(byId('myPage'), mine, title);
      if (goal !== null) drawPage(byId('goalPage'), goal, 'What it should look like');
      byId('codeError').hidden = !result.error;
      if (result.error) byId('codeError').textContent = `Line ${result.error.line}: ${result.error.message}`;
    },
    // The page to aim for is drawn by showQuestion, because it also shows for "choose the code".
    showGoal(result) { if (!result) setGoal(null); },
    finish() {
      byId('givenPanel').hidden = true;
      byId('views').hidden = true;
      mine = null;
    },

    stepsIn: result => (result.error ? 0 : result.parts.length),
    drawStep(result, n, ran) {
      const { rule, tag, line, end } = result.parts[n];
      if (byId('stepCode').dataset.code !== ran) {
        fillListing(byId('stepCode'), ran, page);
        byId('stepCode').dataset.code = ran;
      }
      Array.from(byId('stepCode').children).forEach((row, i) => row.classList.toggle('part', i >= line - 1 && i < end));
      const drawn = byId('myPage').querySelector('iframe').contentDocument;
      const box = byId('stepVars');
      box.textContent = '';
      const add = (name, value) => box.append(make('dt', '', name), make('dd', '', value));
      if (rule) {
        const selector = rule.selector.replace(/:(hover|link|visited|active|focus)\b/g, '');
        const nodes = Array.from(drawn.querySelectorAll(selector)).filter(node => node.closest('body'));
        outline(nodes, drawn);
        rule.decls.forEach(d => add(d.prop, d.value));
        add('chooses', `${nodes.length} element${nodes.length === 1 ? '' : 's'} on the page${/:hover/.test(rule.selector) ? ', when pointed at' : ''}`);
        if (rule.media) add('only for', rule.media);
        byId('varsTitle').textContent = `The rule for ${rule.selector}`;
      } else {
        // The nth <li> in the code is the nth <li> on the page.
        const nth = result.parts.slice(0, n).filter(part => part.tag && part.tag.name === tag.name).length;
        const node = drawn.querySelectorAll(tag.name)[nth];
        const seen = Boolean(node && node.closest('body') && tag.name !== 'body');
        outline(seen ? [node] : [], drawn);
        Object.entries(tag.attrs).forEach(([name, value]) => add(name, value || '(on)'));
        const text = node && tag.name !== 'style' ? node.textContent.replace(/\s+/g, ' ').trim() : '';
        if (text) add('text', text.length > 80 ? `${text.slice(0, 80)}…` : text);
        if (!box.children.length) add('attributes', 'none');
        byId('varsTitle').textContent = `The <${tag.name}> element`;
      }
      return `line${end > line ? `s ${line} to ${end}` : ` ${line}`}`;
    },
    hideSteps() {
      const frame = byId('myPage').querySelector('iframe');
      if (frame) outline([], frame.contentDocument);
    },

    indent: '  ',
    /** The indentation for a new line that follows `line`: one more level after { or a tag that is still open. */
    nextIndent(line) {
      const indent = line.match(/^\s*/)[0];
      if (/\{\s*$/.test(line)) return indent + page.indent;
      const last = /<([a-z][a-z0-9]*)\b[^<>]*>\s*$/i.exec(line);
      const single = /^(area|br|col|hr|img|input|link|meta|source|html)$/i;
      return last && !single.test(last[1]) ? indent + page.indent : indent;
    }
  };

  codePractice(data, page);
})();
