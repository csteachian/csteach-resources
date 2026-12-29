// Two's Complement practice. Questions are made up as the student goes; see
// assets/js/bit-practice.js for how they are marked.

(function () {
  const BITS = 8;
  const QUESTIONS = 8; // in a round

  // Place values for the header row, e.g. [128, 64, ..., 1]
  const powers = Array.from({ length: BITS }, (_, i) => 2 ** (BITS - 1 - i));

  /**
   * A new round, with no number twice. Half are even, because those are the ones where adding 1
   * carries. The most negative number (-128 in 8 bits) is left out: its positive value
   * doesn't fit in two's complement, so the three steps don't make sense for it.
   */
  function makeQuestions() {
    const largest = 2 ** (BITS - 1) - 1;
    const used = new Set();
    const questions = [];
    while (questions.length < QUESTIONS) {
      const n = randomInt(1, largest);
      if (used.has(n) || n % 2 !== questions.length % 2) continue;
      used.add(n);
      questions.push(makeQuestion(n));
    }
    return shuffled(questions);
  }

  function makeQuestion(n) {
    const positive = numberToBits(n, BITS);
    return { n, positive, flipped: positive.map(b => 1 - b), answer: numberToBits(-n, BITS) };
  }

  function hint(q, key, bits) {
    if (key === 'positive') {
      const made = powers.reduce((sum, p, i) => sum + p * bits[i], 0);
      return `Your step 1 makes ${made}, but it should make ${q.n}. Start with the biggest place value that fits into ${q.n}, ` +
        'put a 1 under it and take it away. Then do the same with what is left. Steps 2 and 3 follow on from step 1, so check them again too.';
    }
    if (key === 'flipped') {
      return 'Go along step 1 one bit at a time. Every 0 becomes a 1 and every 1 becomes a 0, including the 0s at the start.';
    }
    return 'Start with the right-hand bit of step 2 and add 1. If that bit is 0, it becomes 1 and you are finished. ' +
      'If it is 1, it becomes 0 and you carry 1 to the next bit on the left.';
  }

  function worked(q) {
    const sum = (bits, values) => values.filter((_, i) => bits[i]).join(' + ').replace(/^-/, '−');
    const carries = q.flipped.length - 1 - q.flipped.lastIndexOf(0);
    return [
      { label: 'Step 1:', text: `${q.n} = ${sum(q.positive, powers)}, so put a 1 under each of those: ${q.positive.join('')}` },
      { label: 'Step 2:', text: `flip every bit: ${q.flipped.join('')}` },
      { label: 'Step 3:', text: 'add 1. ' + (carries
        ? `The ${carries === 1 ? 'last bit is 1, so it becomes 0' : `last ${carries} bits are 1s, so they become 0s`} and the 1 is carried to the next bit: `
        : 'The last bit is 0, so it becomes 1: ') + q.answer.join('') },
      { label: 'Check:', text: `the first bit is worth −${powers[0]}, so this is ${sum(q.answer, powers.map((p, i) => (i ? p : -p)))} = −${q.n}` }
    ];
  }

  const row = (key, step) => ({
    key,
    name: `Step ${step}`,
    rowId: `row${step}`,
    count: BITS,
    label: i => `Step ${step}, bit worth ${powers[i]}`,
    header: step === 1 ? i => powers[i] : null
  });

  startBitPractice({
    resource: 'twos',
    title: 'Two\'s complement',
    partWord: 'rows',
    parts: [row('positive', 1), row('flipped', 2), row('answer', 3)],
    questions: makeQuestions,
    show: q => { document.getElementById('decimalDisplay').textContent = `-${q.n}`; },
    hint,
    worked
  });
})();
