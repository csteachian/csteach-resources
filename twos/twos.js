// Two's Complement practice. Questions come from questions.json.

(async function () {
  const DATA_PATH = 'questions.json';
  const ROWS = ['row1', 'row2', 'row3'];
  const ROW_NAMES = ['Row 1', 'Row 2', 'Row 3'];

  let bits = 8;
  let questions = [];
  let currentQ = 0;
  let score = 0;

  try {
    const data = await loadJSON(DATA_PATH);
    bits = data.bits || 8;
    questions = data.questions.map(prepareQuestion);
    if (data.shuffle) questions = shuffled(questions);
  } catch (err) {
    showLoadError(document.getElementById('page'), `twos/${DATA_PATH}`, err);
    return;
  }

  // Place values for the header row, e.g. [128, 64, ..., 1]
  const powers = Array.from({ length: bits }, (_, i) => 2 ** (bits - 1 - i));

  /** Fill in any rows not given in the JSON, working them out from the decimal value. */
  function prepareQuestion(q) {
    const positive = q.positive != null
      ? toBits(q.positive)
      : toBits((-q.decimal).toString(2).padStart(bits, '0'));
    const flipped = q.flipped != null ? toBits(q.flipped) : positive.map(b => 1 - b);
    const answer = q.answer != null
      ? toBits(q.answer)
      : toBits(((2 ** bits + q.decimal) % (2 ** bits)).toString(2).padStart(bits, '0'));
    return { decimal: q.decimal, row1: positive, row2: flipped, row3: answer };
  }

  function buildRow(id) {
    const row = document.getElementById(id);
    row.innerHTML = '';
    powers.forEach((p, i) => {
      const col = document.createElement('div');
      col.className = 'bit-col';
      if (id === 'row1') {
        const hdr = document.createElement('div');
        hdr.className = 'bit-header';
        hdr.textContent = p;
        col.appendChild(hdr);
      }
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.maxLength = 1;
      inp.value = '0';
      inp.className = 'bit-input';
      inp.inputMode = 'numeric';
      inp.setAttribute('aria-label', `${id} bit ${p}`);
      inp.dataset.index = i;
      inp.addEventListener('input', e => {
        if (!'01'.includes(e.target.value)) e.target.value = '';
      });
      col.appendChild(inp);
      row.appendChild(col);
    });
  }

  function displayQuestion() {
    const q = questions[currentQ];
    document.getElementById('decimalDisplay').textContent = q.decimal;
    document.getElementById('qCounter').textContent = `${currentQ + 1} / ${questions.length}`;
    ROWS.forEach(buildRow);
    document.getElementById('feedbackMsg').className = 'feedback-msg';
    document.getElementById('btnCheck').style.display = 'block';
    document.getElementById('btnNext').style.display = 'none';
  }

  function checkAnswer() {
    const q = questions[currentQ];
    const correct = [0, 0, 0];

    ROWS.forEach((id, ri) => {
      const inputs = document.querySelectorAll(`#${id} .bit-input`);
      let rowOk = true;
      inputs.forEach((inp, i) => {
        const val = parseInt(inp.value, 10);
        if (val === q[id][i]) {
          inp.className = 'bit-input correct';
        } else {
          inp.className = 'bit-input incorrect';
          rowOk = false;
        }
      });
      if (rowOk) { correct[ri] = 1; score++; }
    });

    document.getElementById('scoreDisplay').textContent = score;

    const msg = document.getElementById('feedbackMsg');
    const total = correct.reduce((a, b) => a + b, 0);
    if (total === 3) {
      msg.textContent = '✓ All three rows correct!';
      msg.className = 'feedback-msg show ok';
    } else {
      const wrong = correct.map((c, i) => (c === 0 ? ROW_NAMES[i] : null)).filter(Boolean);
      msg.textContent = `✗ Incorrect: ${wrong.join(', ')}. Check the highlighted cells.`;
      msg.className = 'feedback-msg show bad';
    }

    document.getElementById('btnCheck').style.display = 'none';

    if (currentQ >= questions.length - 1) {
      setTimeout(showFinal, 900);
    } else {
      document.getElementById('btnNext').style.display = 'block';
    }
  }

  function showFinal() {
    document.getElementById('questionCard').style.display = 'none';
    const max = questions.length * 3;
    document.getElementById('finalScore').textContent = `${score} / ${max}`;
    document.getElementById('finalLabel').textContent = 'Two\'s complement complete';
    document.getElementById('finalCongrats').textContent = congratsFor(score, max);
    document.getElementById('finalScreen').className = 'final show';
    reportScore({
      resource: 'twos',
      score,
      max,
      detail: `${score} of ${max} rows right over ${questions.length} questions`
    });
  }

  document.getElementById('btnCheck').addEventListener('click', checkAnswer);
  document.getElementById('btnNext').addEventListener('click', () => {
    currentQ++;
    displayQuestion();
  });
  document.getElementById('btnRestart').addEventListener('click', () => location.reload());

  displayQuestion();
})();
