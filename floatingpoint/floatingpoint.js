// Floating Point practice. Questions are made up as the student goes; see
// assets/js/bit-practice.js for how they are marked.

(function () {
  const MANTISSA_BITS = 15;
  const EXPONENT_BITS = 8;

  // One round: how many places the point moves in each question (positive is to the left).
  // Each round mixes small and large numbers, with one where the point doesn't move.
  const ROUND = [[1, 3], [2, 5], [4, 7], [8, 10], [-1, -1], [-3, -2], [-6, -4], [0, 0]];

  // Worked example videos, offered with the worked solution. The closest one is used.
  const VIDEOS = [
    { binary: '110.101', id: 'sz4BEvJbUfQ' },
    { binary: '-0.00011011001', id: 'aoXV9HE3gAM' },
    { binary: '1010001011.111', id: 'hmhtVX5nhqY' },
    { binary: '-1111010.11', id: 'Ulf2_ND8oeY' },
    { binary: '0.00000100110011', id: 'SePugYnzCPw' },
    { binary: '-0.100001', id: '92Ikk-qmmIs' },
    { binary: '1.01', id: 'ZN4tpx-5n1w' },
    { binary: '0.011101001', id: 'hYO-8i7oLXg' }
  ].map(video => Object.assign(video, readBinary(video.binary)));

  /** Works out the sign, and how far the point moves, from a binary number such as "-110.101". */
  function readBinary(binary) {
    const [whole, fraction] = binary.replace('-', '').split('.');
    const digits = whole + fraction;
    const first = digits.indexOf('1');
    return { negative: binary.startsWith('-'), digits: digits.slice(first), moved: whole.length - first };
  }

  function makeQuestions() {
    // Half the round is negative.
    const signs = shuffled(ROUND.map((_, i) => i % 2 === 1));
    return shuffled(ROUND.map(([a, b], i) => makeQuestion(signs[i], randomInt(Math.min(a, b), Math.max(a, b)))));
  }

  function makeQuestion(negative, moved) {
    // Significant digits start and end with 1, and always leave some after the point.
    const length = moved > 0 ? moved + randomInt(1, 4) : randomInt(3, 8);
    let digits = '1';
    while (digits.length < length - 1) digits += randomInt(0, 1);
    digits += '1';
    const number = moved > 0 ? `${digits.slice(0, moved)}.${digits.slice(moved)}` : `0.${'0'.repeat(-moved)}${digits}`;
    return {
      binary: (negative ? '-' : '') + number,
      negative,
      digits,
      moved,
      sign: [negative ? 1 : 0],
      mantissa: toBits(digits.padEnd(MANTISSA_BITS, '0')),
      exponent: numberToBits(moved, EXPONENT_BITS)
    };
  }

  function hint(q, key, bits) {
    if (key === 'sign') return 'Look at the front of the number. The sign bit is 0 for a positive number and 1 for a negative number.';
    if (key === 'mantissa') {
      return 'Move the point so it sits just before the first 1. The mantissa is every bit from that 1 onwards, ' +
        `without the point, then 0s to fill all ${MANTISSA_BITS} boxes.`;
    }
    const entered = bits.join('');
    if (q.moved !== 0 && entered === numberToBits(-q.moved, EXPONENT_BITS).join('')) {
      return 'You have the right number of places but the wrong direction. Moving the point left gives a positive exponent, and moving it right gives a negative one.';
    }
    return 'Count how many places the point moves to sit just before the first 1. Left is positive, right is negative and no move is 0. ' +
      `Write that number in ${EXPONENT_BITS}-bit two's complement.`;
  }

  function worked(q) {
    const places = Math.abs(q.moved);
    const count = `${places} place${places === 1 ? '' : 's'}`;
    const exponent = q.exponent.join('');
    const positive = numberToBits(places, EXPONENT_BITS);
    return [
      { label: 'Sign:', text: `the number is ${q.negative ? 'negative' : 'positive'}, so the sign bit is ${q.sign[0]}` },
      { label: 'Mantissa:', text: (q.moved ? `move the point to just before the first 1: 0.${q.digits}` : `the point is already just before the first 1: 0.${q.digits}`) +
        `. Take the bits after the point and fill up with 0s: ${q.mantissa.join('')}` },
      { label: 'Exponent:', text: q.moved === 0 ? `the point didn't move, so the exponent is 0: ${exponent}`
        : q.moved > 0 ? `the point moved ${count} left, so the exponent is ${places}: ${exponent}`
          : `the point moved ${count} right, so the exponent is −${places}. In two's complement, ${places} is ${positive.join('')}, ` +
            `flip every bit to get ${positive.map(b => 1 - b).join('')}, then add 1: ${exponent}` }
    ];
  }

  /* ── Worked example video ── */
  const modal = document.getElementById('videoModal');
  const frame = document.getElementById('videoFrame');
  const videoButton = document.getElementById('btnVid');

  /** The video that moves the point the same way, by the most similar number of places. */
  function closestVideo(q) {
    const distance = v => (Math.sign(v.moved) === Math.sign(q.moved) ? 0 : 100) + Math.abs(v.moved - q.moved) + (v.negative === q.negative ? 0 : 0.5);
    return VIDEOS.reduce((best, v) => (distance(v) < distance(best) ? v : best));
  }

  function offerVideo(q) {
    const video = closestVideo(q);
    videoButton.textContent = `▶ Video of a similar one: ${video.binary}`;
    videoButton.style.display = 'block';
    frame.src = `https://www.youtube.com/embed/${encodeURIComponent(video.id)}?enablejsapi=1`;
  }

  function hideVideo() {
    modal.classList.remove('show');
    if (frame.contentWindow) {
      frame.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
    }
  }

  videoButton.addEventListener('click', () => modal.classList.add('show'));
  document.getElementById('btnCloseVideo').addEventListener('click', hideVideo);
  window.addEventListener('click', e => { if (e.target === modal) hideVideo(); });

  const part = (key, name, rowId, count) => ({ key, name, rowId, count, label: i => `${name} bit ${i + 1}` });

  startBitPractice({
    resource: 'floatingpoint',
    title: 'Floating point',
    partWord: 'sections',
    parts: [
      part('sign', 'Sign', 'signRow', 1),
      part('mantissa', 'Mantissa', 'mantRow', MANTISSA_BITS),
      part('exponent', 'Exponent', 'expoRow', EXPONENT_BITS)
    ],
    questions: makeQuestions,
    show: q => {
      document.getElementById('binaryDisplay').textContent = q.binary;
      videoButton.style.display = 'none';
      hideVideo();
    },
    hint,
    worked,
    onWorked: offerVideo
  });
})();
