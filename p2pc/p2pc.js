// Pseudocode to Python practice. Questions come from questions.json, and engine.js runs the code.
// The levels, stages, hints and worked solutions are in ../assets/js/code-practice.js.

(async function () {
  const byId = id => document.getElementById(id);
  const { run, fillBlanks, markCode, joined, alignLines } = window.pythonEngine;

  let data;
  try { data = await loadJSON('questions.json'); } catch (err) { showLoadError(byId('page'), 'p2pc/questions.json', err); return; }

  let q = null;    // the question on the page
  let last = null; // the last run

  /* ── The pseudocode ── */
  const KEYWORDS = /^(?:[A-Z]{2,})$/;
  const TOKENS = /#.*|f?"(?:[^"\\]|\\.)*"|f?'(?:[^'\\]|\\.)*'|____|\w+|\s+|./g;
  const kindWith = words => piece => (piece[0] === '#' ? 'comment' : /^f?["']/.test(piece) ? 'string' : words.test(piece) ? 'word' : '');

  /** Marks one line of the pseudocode, or none for -1. */
  function markPseudocode(at) {
    const box = byId('pseudocode');
    Array.from(box.children).forEach((line, i) => {
      line.classList.toggle('now', i === at);
      if (i === at) line.setAttribute('aria-current', 'true'); else line.removeAttribute('aria-current');
    });
    // Keep it in view in a long listing, without moving the page.
    const line = box.children[at];
    const aside = box.closest('aside');
    if (line && aside.scrollHeight > aside.clientHeight) {
      const [a, b] = [line.getBoundingClientRect(), aside.getBoundingClientRect()];
      if (a.top < b.top || a.bottom > b.bottom) aside.scrollTop += a.top - b.top - b.height / 2;
    }
  }

  /** The pseudocode line for the nth ____ in this question's code, or -1. */
  function lineOfBlank(n) {
    const code = joined(q.code);
    const map = alignLines(q.pseudocode, code);
    let at = -1;
    for (let i = 0; i <= n; i++) at = code.indexOf('____', at + 1);
    return map ? map[code.slice(0, at).split('\n').length - 1] : -1;
  }

  /* ── Screens ── */
  /** Shows what a program displayed, with what the user typed in another colour. */
  function showScreen(box, pieces) {
    box.textContent = '';
    pieces.forEach(piece => box.append(piece.kind === 'typed' ? make('span', 'typed', piece.text) : piece.text));
    if (!box.textContent.trim()) { box.textContent = ''; box.append(make('span', 'nothing', '(nothing is displayed)')); }
  }

  const page = {
    resource: 'p2pc',
    inline: /`([^`]+)`/,
    tokens: TOKENS,
    kindOf: kindWith(/^(and|as|break|class|continue|def|elif|else|except|for|from|global|if|import|in|is|lambda|not|or|pass|raise|return|try|while|True|False|None)$/),
    wording: {
      label: 'Your Python code',
      tip: 'You can use your own variable names, and messages in input( ).',
      gap: 'What goes in the gap?',
      right: 'What it displays',
      wrong: 'The screen with that choice',
      yours: 'Your screen',
      ran: 'Your code ran. Look at your screen, then check your answer when you are ready.'
    },
    fillBlanks, joined,
    wholeCode: (question, answer) => answer,
    run: (code, question, test) => run(code, test || (question.tests || [{}])[0]),
    mark: markCode,
    markChoice(question, code, model) {
      const marked = markCode(Object.assign({}, question, { solution: model }), code);
      if (!marked.result.error) marked.reason = 'The program runs, but it doesn\'t do what the pseudocode says.';
      return marked;
    },
    given(question) {
      const { inputs = [] } = (question.tests || [{}])[0];
      return inputs.length ? `When the program runs here, the user types ${inputs.join(', then ')}.` : '';
    },

    showQuestion(question) {
      q = question;
      last = null;
      fillListing(byId('pseudocode'), joined(q.pseudocode), { tokens: TOKENS, kindOf: kindWith(KEYWORDS) });
      byId('pseudoPanel').hidden = false;
      byId('pseudocode').closest('aside').scrollTop = 0;
      byId('pseudoNote').textContent = q.options ? 'The marked line is the one to turn into Python.'
        : q.blanks ? 'When you click in a blank, its line is marked here.'
          : 'When you step through your code, the matching line is marked here if your program follows the pseudocode line by line.';
      if (q.options) markPseudocode(lineOfBlank(0));
      const editor = document.querySelector('.editor');
      if (editor) editor.classList.toggle('short', q.solution.length < 11);
    },
    onBlank(n) { if (byId('stepper').hidden) markPseudocode(lineOfBlank(n)); },

    showResult(result, title) {
      last = result;
      byId('pagePanel').hidden = false;
      byId('screenTitle').textContent = title;
      showScreen(byId('screen'), result.screen);
      byId('codeError').hidden = !result.error;
      if (result.error) byId('codeError').textContent = `${result.error.line ? `Line ${result.error.line}: ` : ''}${result.error.message}`;
    },
    testGoal: true, // the screen to compare with is the one for the inputs that went wrong
    showGoal(result, question, test) {
      byId('goalPanel').hidden = !result;
      if (!result) return;
      byId('goalTitle').textContent = `What it should show${test && test.when ? ` when ${test.when}` : ''}`;
      showScreen(byId('goalScreen'), result.screen);
    },
    finish() { byId('pseudoPanel').hidden = true; },

    stepsIn: result => result.trace.length,
    drawStep(result, n, ran) {
      const now = result.trace[n];
      if (byId('stepCode').dataset.code !== ran) {
        fillListing(byId('stepCode'), ran, page);
        byId('stepCode').dataset.code = ran;
      }
      Array.from(byId('stepCode').children).forEach((line, i) => line.classList.toggle('now', i === now.line - 1));
      const lines = alignLines(q.pseudocode, ran);
      markPseudocode(lines ? lines[now.line - 1] : -1);
      byId('varsTitle').textContent = now.where ? `Variables in ${now.where}( )` : 'Variables';
      const box = byId('stepVars');
      box.textContent = '';
      now.vars.forEach(v => box.append(make('dt', '', v.name), make('dd', '', v.value)));
      if (!now.vars.length) box.append(make('dd', '', 'None yet'));
      showScreen(byId('screen'), result.screen.slice(0, now.screen));
      return `after line ${now.line}${result.cut && n === result.trace.length - 1 ? ' (the program goes on, but the steps stop here)' : ''}`;
    },
    hideSteps() {
      if (!last) return;
      markPseudocode(q.options ? lineOfBlank(0) : -1);
      showScreen(byId('screen'), last.screen);
    },

    indent: '    ',
    /** The indentation for a new line that follows `line`. */
    nextIndent(line) {
      const indent = line.match(/^\s*/)[0];
      // Blank out strings and drop comments, so a ':' or '#' inside them doesn't count.
      const code = line.replace(/"[^"]*"|'[^']*'/g, '""').replace(/#.*/, '').trim();
      if (code.endsWith(':')) return indent + page.indent;
      const bracketsClosed = code.split(/[([{]/).length <= code.split(/[)\]}]/).length;
      // Nothing can follow these in the same block, so step back out of it.
      if (bracketsClosed && /^(return|break|continue|pass)\b/.test(code)) return indent.slice(0, -page.indent.length);
      return indent;
    }
  };

  codePractice(data, page);
})();
