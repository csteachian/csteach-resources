// Floating Point practice. Questions come from questions.json.

(async function () {
  const DATA_PATH = 'questions.json';

  let mantissaBits = 15;
  let exponentBits = 8;
  let questions = [];
  let currentQ = 0;
  let score = 0;

  try {
    const data = await loadJSON(DATA_PATH);
    mantissaBits = data.mantissaBits || 15;
    exponentBits = data.exponentBits || 8;
    questions = data.questions.map(prepareQuestion);
    if (data.shuffle) questions = shuffled(questions);
  } catch (err) {
    showLoadError(document.getElementById('page'), `floatingpoint/${DATA_PATH}`, err);
    return;
  }

  /**
   * Work out sign / mantissa / exponent from the binary string when they
   * are not given in the JSON. The mantissa is the significant bits starting
   * at the first 1; the exponent is how far the point moves, stored in
   * two's complement.
   */
  function prepareQuestion(q) {
    const binary = String(q.binary).trim();
    const negative = binary.startsWith('-');
    const digits = binary.replace(/^[+-]/, '');
    const [intPart, fracPart = ''] = digits.split('.');
    const all = intPart + fracPart;
    const first = all.indexOf('1');

    const sign = q.sign != null ? toBits(q.sign) : [negative ? 1 : 0];
    const mantissa = q.mantissa != null
      ? toBits(q.mantissa)
      : toBits(all.slice(first).replace(/0+$/, '').slice(0, mantissaBits).padEnd(mantissaBits, '0'));
    const exp = intPart.length - first;
    const exponent = q.exponent != null
      ? toBits(q.exponent)
      : toBits((((exp % 2 ** exponentBits) + 2 ** exponentBits) % 2 ** exponentBits)
          .toString(2).padStart(exponentBits, '0'));

    return { binary, sign, mantissa, exponent, video: q.video || '' };
  }

  function buildInputs(rowId, count, label) {
    const row = document.getElementById(rowId);
    row.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.maxLength = 1;
      inp.value = '_';
      inp.className = 'bit-input';
      inp.inputMode = 'numeric';
      inp.setAttribute('aria-label', `${label} bit ${i + 1}`);
      inp.dataset.index = i;
      inp.addEventListener('focus', e => { if (e.target.value === '_') e.target.value = ''; });
      inp.addEventListener('blur', e => { if (e.target.value === '') e.target.value = '_'; });
      inp.addEventListener('input', e => {
        if (!'01'.includes(e.target.value)) e.target.value = '_';
      });
      row.appendChild(inp);
    }
  }

  function displayQuestion() {
    const q = questions[currentQ];
    document.getElementById('binaryDisplay').textContent = q.binary;
    document.getElementById('qCounter').textContent = `${currentQ + 1} / ${questions.length}`;
    buildInputs('signRow', 1, 'Sign');
    buildInputs('mantRow', mantissaBits, 'Mantissa');
    buildInputs('expoRow', exponentBits, 'Exponent');
    document.getElementById('feedbackMsg').className = 'feedback-msg';
    document.getElementById('btnCheck').style.display = 'block';
    document.getElementById('btnNext').style.display = 'none';
    document.getElementById('btnVid').style.display = 'none';

    document.getElementById('videoFrame').src = q.video
      ? `https://www.youtube.com/embed/${encodeURIComponent(q.video)}?enablejsapi=1`
      : '';
  }

  function checkAnswer() {
    const q = questions[currentQ];
    const sections = [
      { id: 'signRow', key: 'sign', name: 'Sign' },
      { id: 'mantRow', key: 'mantissa', name: 'Mantissa' },
      { id: 'expoRow', key: 'exponent', name: 'Exponent' },
    ];

    const correct = [0, 0, 0];
    sections.forEach(({ id, key }, si) => {
      const inputs = document.querySelectorAll(`#${id} .bit-input`);
      let ok = true;
      inputs.forEach((inp, i) => {
        const val = parseInt(inp.value, 10);
        if (val === q[key][i]) {
          inp.className = 'bit-input correct';
        } else {
          inp.className = 'bit-input incorrect';
          ok = false;
        }
      });
      if (ok) { correct[si] = 1; score++; }
    });

    document.getElementById('scoreDisplay').textContent = score;

    const msg = document.getElementById('feedbackMsg');
    const total = correct.reduce((a, b) => a + b, 0);
    if (total === 3) {
      msg.textContent = '✓ All sections correct!';
      msg.className = 'feedback-msg show ok';
    } else {
      const wrong = correct.map((c, i) => (c === 0 ? sections[i].name : null)).filter(Boolean);
      msg.textContent = `✗ Incorrect: ${wrong.join(', ')}. Check the highlighted cells.`;
      msg.className = 'feedback-msg show bad';
    }

    document.getElementById('btnCheck').style.display = 'none';
    if (q.video) document.getElementById('btnVid').style.display = 'block';

    if (currentQ >= questions.length - 1) {
      setTimeout(showFinal, 900);
    } else {
      document.getElementById('btnNext').style.display = 'block';
    }
  }

  function showVideo() {
    document.getElementById('videoModal').classList.add('show');
  }

  function hideVideo() {
    document.getElementById('videoModal').classList.remove('show');
    const frame = document.getElementById('videoFrame');
    if (frame.contentWindow) {
      frame.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
    }
  }

  function showFinal() {
    document.getElementById('questionCard').style.display = 'none';
    const max = questions.length * 3;
    document.getElementById('finalScore').textContent = `${score} / ${max}`;
    document.getElementById('finalLabel').textContent = 'Floating point complete';
    document.getElementById('finalCongrats').textContent = congratsFor(score, max);
    document.getElementById('finalScreen').className = 'final show';
    reportScore({
      resource: 'floatingpoint',
      score,
      max,
      detail: `${score} of ${max} sections right over ${questions.length} questions`
    });
  }

  document.getElementById('btnCheck').addEventListener('click', checkAnswer);
  document.getElementById('btnVid').addEventListener('click', showVideo);
  document.getElementById('btnCloseVideo').addEventListener('click', hideVideo);
  document.getElementById('btnNext').addEventListener('click', () => {
    currentQ++;
    hideVideo();
    displayQuestion();
  });
  document.getElementById('btnRestart').addEventListener('click', () => location.reload());
  window.addEventListener('click', e => {
    if (e.target === document.getElementById('videoModal')) hideVideo();
  });

  displayQuestion();
})();
