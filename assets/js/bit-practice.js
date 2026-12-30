// A round of "fill in the bits" questions, shared by twos/ and floatingpoint/.
//
// Students must get each question right before the next one. As with check questions in
// lessons, the first wrong answer shows a hint and the third shows a worked solution,
// which they then have to enter themselves.
//
//   startBitPractice({
//     resource: 'twos',            // the name in the Scores and PracticeCounts tabs
//     title: "Two's complement",   // used on the final screen
//     partWord: 'rows',            // what a question's parts are called in the saved score
//     parts: [{ key, name, rowId, count, label(i), header(i)? }],
//     questions: () => [...],      // makes a new round; each has an array of bits for every part's key
//     show(q),                     // puts the question on the page
//     hint(q, key, bits),          // a hint for that part; bits is what the student entered
//     worked(q),                   // the worked solution: a list of { label, text }
//     onWorked(q)?                 // called when the worked solution is shown
//   })
//
// The score is the number of parts right first time, so it still says how well they know it.

const WORKED_AFTER = 3; // wrong answers before the worked solution, as in checkHelp in courses/vle-rules.js

/** A whole number from low to high, both included. */
function randomInt(low, high) {
  return low + Math.floor(Math.random() * (high - low + 1));
}

/** A whole number as an array of bits, in two's complement if it is negative. */
function numberToBits(value, count) {
  const size = 2 ** count;
  return toBits((((value % size) + size) % size).toString(2).padStart(count, '0'));
}

function startBitPractice(options) {
  const byId = id => document.getElementById(id);
  const { parts } = options;
  let questions = [];
  let current = 0;
  let score = 0;
  let misses = 0;
  let lastWrong = ''; // the last wrong answer, so checking it again isn't another try

  const helpBox = document.createElement('div');
  helpBox.id = 'helpBox';
  helpBox.className = 'help-box';
  helpBox.setAttribute('role', 'note');
  helpBox.hidden = true;
  byId('feedbackMsg').after(helpBox);
  byId('feedbackMsg').setAttribute('role', 'status');

  const inputsOf = part => Array.from(document.querySelectorAll(`#${part.rowId} .bit-input`));
  const helped = document.createElement('div'); // "Did this help?", from counts.js
  byId('finalScreen').append(helped);

  const allInputs = () => parts.flatMap(inputsOf);
  const focusFirstOpen = () => {
    const open = allInputs().filter(input => !input.readOnly);
    const next = open.find(input => !input.value) || open[0];
    if (next) next.focus();
  };

  function buildRow(part) {
    const row = byId(part.rowId);
    row.innerHTML = '';
    for (let i = 0; i < part.count; i++) {
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 1;
      input.placeholder = '_';
      input.className = 'bit-input';
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.setAttribute('aria-label', part.label(i));
      input.addEventListener('focus', () => input.select());
      input.addEventListener('input', () => {
        if (input.value !== '0' && input.value !== '1') { input.value = ''; return; }
        const next = inputsOf(part)[i + 1];
        if (next) next.focus();
      });
      input.addEventListener('keydown', e => {
        const step = { ArrowLeft: -1, ArrowRight: 1, Backspace: input.value ? 0 : -1 }[e.key];
        const other = step && inputsOf(part)[i + step];
        if (other) { e.preventDefault(); other.focus(); }
        if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); check(); }
      });
      if (part.header) {
        const column = document.createElement('div');
        column.className = 'bit-col';
        const header = document.createElement('div');
        header.className = 'bit-header';
        header.textContent = part.header(i);
        column.append(header, input);
        row.appendChild(column);
      } else {
        row.appendChild(input);
      }
    }
  }

  function feedback(text, kind) {
    byId('feedbackMsg').textContent = text;
    byId('feedbackMsg').className = `feedback-msg show ${kind}`;
  }

  function showHelp(lines, worked) {
    helpBox.innerHTML = '';
    helpBox.classList.toggle('worked', worked);
    lines.forEach(({ label, text }) => {
      const line = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = label;
      line.append(strong, ' ');
      // Bit patterns in the monospaced font, so they are easy to compare with the boxes.
      text.split(/(0\.[01]+|[01]{6,})/).forEach((piece, i) => {
        if (i % 2 === 0) { line.append(piece); return; }
        const code = document.createElement('code');
        code.textContent = piece;
        line.appendChild(code);
      });
      helpBox.appendChild(line);
    });
    helpBox.hidden = false;
  }

  function showScore() {
    byId('scoreDisplay').textContent = score;
  }

  function displayQuestion() {
    misses = 0;
    lastWrong = '';
    helpBox.hidden = true;
    byId('feedbackMsg').className = 'feedback-msg';
    byId('qCounter').textContent = `${current + 1} / ${questions.length}`;
    byId('btnCheck').style.display = 'block';
    byId('btnNext').style.display = 'none';
    parts.forEach(buildRow);
    options.show(questions[current]);
  }

  function check() {
    const q = questions[current];
    if (byId('btnCheck').style.display === 'none') return;
    const entered = parts.map(part => inputsOf(part).map(input => input.value));
    if (entered.some(bits => bits.includes(''))) {
      feedback('Put a 0 or 1 in every box first. This doesn\'t count as a try.', 'bad');
      focusFirstOpen();
      return;
    }
    const answer = JSON.stringify(entered);
    if (answer === lastWrong) {
      feedback('That is the same answer as last time. Change it, then check again.', 'bad');
      return;
    }

    const right = parts.map((part, p) => entered[p].every((bit, i) => Number(bit) === q[part.key][i]));
    if (misses === 0) {
      score += right.filter(Boolean).length;
      showScore();
      // The questions are made up each time, so what is counted is each part: which step is hardest?
      if (current === 0) countPractice(options.resource, 'starts');
      right.forEach((ok, p) => countAnswer(options.resource, { question: p + 1 }, ok));
    }

    // Say which parts are wrong, not which bits: a wrong bit can only be flipped, so that would give the answer away.
    parts.forEach((part, p) => inputsOf(part).forEach(input => {
      input.className = `bit-input ${right[p] ? 'correct' : 'incorrect'}`;
      input.readOnly = right[p];
      input.setAttribute('aria-invalid', String(!right[p]));
    }));

    if (right.every(Boolean)) { finishQuestion(); return; }

    misses++;
    lastWrong = answer;
    const wrong = parts.filter((part, p) => !right[p]);
    const names = wrong.map(part => part.name).join(', ');
    if (misses < WORKED_AFTER) {
      feedback(`✗ Not quite: ${names}. Read the hint below and try again.`, 'bad');
      const first = parts.indexOf(wrong[0]);
      showHelp([{ label: '💡 Hint:', text: options.hint(q, wrong[0].key, entered[first].map(Number)) }], false);
      return;
    }
    feedback(`✗ Not quite: ${names}. Read the worked solution below.`, 'bad');
    showHelp(options.worked(q).concat({ label: 'Your turn:', text: 'now fill in the empty boxes yourself to finish this question.' }), true);
    // Start the wrong parts again, so the answer is worked through rather than patched up.
    wrong.forEach(part => inputsOf(part).forEach(input => {
      input.value = '';
      input.className = 'bit-input';
      input.removeAttribute('aria-invalid');
    }));
    lastWrong = '';
    if (options.onWorked) options.onWorked(q);
  }

  function finishQuestion() {
    feedback(misses ? '✓ That\'s it, all correct now!' : '✓ All correct first time!', 'ok');
    if (misses < WORKED_AFTER) helpBox.hidden = true;
    byId('btnCheck').style.display = 'none';
    if (current >= questions.length - 1) {
      setTimeout(showFinal, 1200);
    } else {
      byId('btnNext').style.display = 'block';
      byId('btnNext').focus();
    }
  }

  function showFinal() {
    const max = questions.length * parts.length;
    byId('questionCard').style.display = 'none';
    byId('finalScore').textContent = `${score} / ${max}`;
    byId('finalLabel').textContent = `${options.title} complete: ${options.partWord} right first time`;
    byId('finalCongrats').textContent = congratsFor(score, max);
    byId('finalScreen').className = 'final show';
    countPractice(options.resource, 'finishes');
    askIfHelped(helped, options.resource);
    reportScore({
      resource: options.resource,
      score,
      max,
      detail: `${score} of ${max} ${options.partWord} right first time over ${questions.length} questions`
    });
  }

  function startRound() {
    questions = options.questions();
    current = 0;
    score = 0;
    showScore();
    byId('finalScreen').className = 'final';
    byId('questionCard').style.display = '';
    displayQuestion();
  }

  byId('btnCheck').addEventListener('click', check);
  byId('btnNext').addEventListener('click', () => {
    current++;
    displayQuestion();
    focusFirstOpen();
  });
  byId('btnRestart').addEventListener('click', startRound);

  countPractice(options.resource, 'opens');
  startRound();
}
