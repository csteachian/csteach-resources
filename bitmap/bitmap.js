// Bitmap Graphics page: drawing, the palette, undo, and the downloads.
// The image, its colours and the file size sums are in image.js.

(function () {
  const $ = id => document.getElementById(id);
  const canvas = $('image');
  const pen = canvas.getContext('2d');
  const css = colour => '#' + colour.toString(16).padStart(6, '0');
  const depthText = depth => `${depth} bit${depth === 1 ? '' : 's'}`;
  const SAVED = 'csteach-bitmap'; // this tab only, so a refresh keeps the drawing but the next person doesn't see it
  const MOST_UNDOS = 60;

  let image = Bitmap.blank(8, 1);
  let colour = Bitmap.BLACK;
  let tool = 'draw';
  let change = null;     // the last change of resolution or colour depth: { before, after }
  let undos = [], redos = [];
  let cursor = null;     // the keyboard's pixel, { x, y }, while the keyboard is being used
  let stroke = null;     // the last pixel drawn while the mouse is down

  /* ── Changing the image ── */
  const state = () => ({ image, change });
  function remember() {
    undos.push(state());
    if (undos.length > MOST_UNDOS) undos.shift();
    redos = [];
  }

  function replace(next, nextChange) {
    count('starts');
    remember();
    image = next;
    change = nextChange;
    useAllowedColour();
    render();
  }

  function step(from, to) {
    if (!from.length) return;
    to.push(state());
    ({ image, change } = from.pop());
    useAllowedColour();
    render();
  }

  /** After the colour depth goes down, the current colour may not be in the palette. */
  function useAllowedColour() {
    if (Bitmap.nearest(colour, image.depth) !== colour) colour = Bitmap.BLACK;
  }

  /** Sets these pixels to the current colour, as part of the stroke that has started. */
  function paint(indexes) {
    const pixels = image.pixels.slice();
    indexes.forEach(i => { pixels[i] = colour; });
    image = { size: image.size, depth: image.depth, pixels };
    drawImage();
    updateButtons();
  }

  function usePixel({ x, y }) {
    const i = y * image.size + x;
    if (image.pixels[i] === colour) return;
    paint(tool === 'fill' ? Bitmap.area(image, i) : [i]);
  }

  /* ── Mouse and touch ── */
  function pixelAt(event) {
    const box = canvas.getBoundingClientRect();
    const place = (at, start, length) => Math.max(0, Math.min(image.size - 1, Math.floor((at - start) / length * image.size)));
    return { x: place(event.clientX, box.left + 1, box.width - 2), y: place(event.clientY, box.top + 1, box.height - 2) };
  }

  /** Every pixel on the line between two, so a fast drag leaves no gaps. */
  function line(from, to) {
    const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = steps ? i / steps : 0;
      return Math.round(from.y + (to.y - from.y) * t) * image.size + Math.round(from.x + (to.x - from.x) * t);
    });
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    cursor = null;
    remember();
    stroke = pixelAt(event);
    usePixel(stroke);
  });
  canvas.addEventListener('pointermove', event => {
    if (!stroke || tool !== 'draw' || !event.isPrimary) return;
    const next = pixelAt(event);
    if (next.x === stroke.x && next.y === stroke.y) return;
    paint(line(stroke, next));
    stroke = next;
  });
  ['pointerup', 'pointercancel'].forEach(name => canvas.addEventListener(name, event => {
    if (stroke && event.isPrimary) endStroke();
  }));

  /* ── Counting use (assets/js/counts.js): the first change and the first download each time the page is opened ── */
  const counted = new Set();
  function count(field) {
    if (counted.has(field)) return;
    counted.add(field);
    countPractice('bitmap', field);
  }
  function downloaded() {
    count('starts'); // they may have drawn it before refreshing the page
    if (!counted.has('finishes')) askIfHelped($('helped'), 'bitmap');
    count('finishes');
  }

  /** A stroke that changed nothing isn't worth an undo. */
  function endStroke() {
    stroke = null;
    const before = undos[undos.length - 1].image;
    if (before.pixels.every((old, i) => old === image.pixels[i])) undos.pop();
    else count('starts');
    updateButtons();
    save();
  }

  /* ── Keyboard ── */
  const MOVES = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  canvas.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || stroke) return;
    const move = MOVES[event.key], draws = event.key === ' ' || event.key === 'Enter';
    if (!move && !draws) return;
    event.preventDefault();
    if (!cursor) cursor = { x: 0, y: 0 };
    else if (move) {
      const keep = at => Math.max(0, Math.min(image.size - 1, at));
      cursor = { x: keep(cursor.x + move[0]), y: keep(cursor.y + move[1]) };
    }
    if (draws) {
      remember();
      usePixel(cursor);
      endStroke();
    }
    drawImage();
    $('spoken').textContent = `Column ${cursor.x + 1}, row ${cursor.y + 1}: ${Bitmap.name(image.pixels[cursor.y * image.size + cursor.x])}`;
  });
  canvas.addEventListener('blur', () => { cursor = null; drawImage(); });
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || stroke || /^(text|search)$/.test(event.target.type)) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    if (key === 'y' || event.shiftKey) step(redos, undos); else step(undos, redos);
  });

  /* ── Drawing the page ── */
  const isDark = c => { const [r, g, b] = Bitmap.parts(c); return 0.3 * r + 0.59 * g + 0.11 * b < 140; };

  function drawPixels(context, from, x, y, side) {
    const cell = side / from.size;
    from.pixels.forEach((c, i) => {
      context.fillStyle = css(c);
      const left = Math.round(i % from.size * cell), top = Math.round(Math.floor(i / from.size) * cell);
      context.fillRect(x + left, y + top, Math.round((i % from.size + 1) * cell) - left, Math.round((Math.floor(i / from.size) + 1) * cell) - top);
    });
  }

  function drawGrid(context, size, x, y, side) {
    context.fillStyle = 'rgba(128, 128, 128, 0.55)';
    for (let i = 1; i < size; i++) {
      const at = Math.round(i * side / size);
      context.fillRect(x + at, y, 1, side);
      context.fillRect(x, y + at, side, 1);
    }
  }

  /** The size of text, in CSS pixels, that fits a pixel's binary inside it. Under 8 is too small to read. */
  function binaryFont() {
    const cell = canvas.clientWidth / image.size;
    return Math.min(cell * 0.5, cell * 0.92 / (image.depth * 0.62), 26);
  }

  function drawImage() {
    const scale = window.devicePixelRatio || 1;
    const side = Math.max(1, Math.round(canvas.clientWidth * scale));
    if (canvas.width !== side) { canvas.width = side; canvas.height = side; }
    drawPixels(pen, image, 0, 0, side);
    if ($('showGrid').checked) drawGrid(pen, image.size, 0, 0, side);

    const font = binaryFont(), fits = font >= 8;
    $('showBinary').disabled = !fits;
    $('binaryLabel').classList.toggle('off', !fits);
    $('binaryText').textContent = fits ? 'Show the binary for each pixel' : 'Show the binary for each pixel (too small to fit)';
    const cell = side / image.size;
    if (fits && $('showBinary').checked) {
      pen.font = `500 ${font * scale}px "DM Mono", monospace`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      image.pixels.forEach((c, i) => {
        pen.fillStyle = isDark(c) ? '#fff' : '#000';
        pen.fillText(Bitmap.code(c, image.depth), (i % image.size + 0.5) * cell, (Math.floor(i / image.size) + 0.5) * cell);
      });
    }
    if (cursor) {
      [['#000', 4], ['#ffd400', 2]].forEach(([ink, width]) => {
        pen.strokeStyle = ink;
        pen.lineWidth = width * scale;
        pen.strokeRect(cursor.x * cell, cursor.y * cell, cell, cell);
      });
    }
    canvas.setAttribute('aria-label', `Your image, ${image.size} by ${image.size} pixels, ${depthText(image.depth)} for each pixel`);
  }

  function updateButtons() {
    $('btnUndo').disabled = !undos.length;
    $('btnRedo').disabled = !redos.length;
  }

  let paletteDepth = null;
  const recent = []; // colours chosen at 24 bits, where there are too many to show
  function drawPalette() {
    const box = $('palette');
    const full = image.depth === 24;
    let colours = Bitmap.palette(full ? 4 : image.depth);
    if (full) colours = colours.concat(recent.filter(c => !colours.includes(c)));
    if (full || paletteDepth !== image.depth) {
      paletteDepth = image.depth;
      box.className = 'palette ' + (colours.length > 40 ? 'many' : 'few');
      box.replaceChildren(...colours.map(c => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'colour';
        button.style.background = css(c);
        button.title = Bitmap.name(c);
        button.dataset.colour = c;
        button.setAttribute('role', 'radio');
        button.setAttribute('aria-label', Bitmap.name(c));
        return button;
      }));
    }
    const buttons = [...box.children];
    buttons.forEach(button => {
      const on = Number(button.dataset.colour) === colour;
      button.setAttribute('aria-checked', on);
      button.tabIndex = on ? 0 : -1;
    });
    if (!buttons.some(button => button.tabIndex === 0)) buttons[0].tabIndex = 0;
    $('pickerRow').hidden = !full;
    $('picker').value = css(colour);
    $('currentSwatch').style.background = css(colour);
    const code = document.createElement('code');
    code.textContent = Bitmap.code(colour, image.depth).replace(/(.{8})(?=.)/g, '$1 ');
    $('currentText').replaceChildren(`Drawing with ${Bitmap.name(colour).replace(/^./, first => first.toLowerCase())}, stored as `, code);
  }

  function chooseColour(next, focus) {
    colour = next;
    drawPalette();
    if (focus) $('palette').querySelector('[aria-checked="true"]').focus();
  }
  $('palette').addEventListener('click', event => {
    if (event.target.dataset.colour) chooseColour(Number(event.target.dataset.colour), true);
  });
  $('palette').addEventListener('keydown', event => {
    const buttons = [...$('palette').children], at = buttons.indexOf(event.target);
    const across = buttons.filter(button => button.offsetTop === buttons[0].offsetTop).length;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across, ArrowDown: across }[event.key];
    if (!by || at < 0) return;
    event.preventDefault();
    const next = buttons[at + by];
    if (next) chooseColour(Number(next.dataset.colour), true);
  });
  $('picker').addEventListener('input', () => { colour = parseInt($('picker').value.slice(1), 16); drawPalette(); });
  $('picker').addEventListener('change', () => {
    if (!recent.includes(colour)) recent.unshift(colour);
    recent.length = Math.min(recent.length, 16);
    drawPalette();
  });

  function thumbnail(target, from) {
    target.width = target.height = 256;
    drawPixels(target.getContext('2d'), from, 0, 0, 256);
    target.setAttribute('role', 'img');
    target.setAttribute('aria-label', `The image at ${from.size} by ${from.size} pixels and ${depthText(from.depth)}`);
  }
  const shortText = from => `${from.size} × ${from.size}, ${depthText(from.depth)}`;

  function setText(id, text) { if ($(id).textContent !== text) $(id).textContent = text; } // so screen readers only hear changes

  function drawPanels() {
    document.querySelectorAll('[data-size]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.size) === image.size));
    document.querySelectorAll('[data-depth]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.depth) === image.depth));
    setText('fileSize', Bitmap.sizeText(image));
    $('working').replaceChildren(...Bitmap.working(image).map(([label, sum, answer]) => {
      const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'), strong = document.createElement('strong');
      dt.textContent = label;
      strong.textContent = answer;
      dd.append(`${sum} = `, strong);
      row.append(dt, dd);
      return row;
    }));
    $('change').hidden = $('wasSize').hidden = !change;
    if (!change) return;
    const words = Bitmap.describeChange(change.before, change.after);
    thumbnail($('before'), change.before);
    thumbnail($('after'), change.after);
    setText('beforeText', 'Before: ' + shortText(change.before));
    setText('afterText', 'After: ' + shortText(change.after));
    setText('wasSize', words.was);
    setText('changeTitle', words.title);
    setText('changeSize', words.size);
    setText('changeEffect', words.effect);
  }

  function render() {
    if (cursor) cursor = { x: Math.min(cursor.x, image.size - 1), y: Math.min(cursor.y, image.size - 1) };
    drawImage();
    drawPalette();
    drawPanels();
    updateButtons();
    save();
  }

  /* ── Buttons ── */
  function choice(html, data, value, click) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.dataset[data] = value;
    button.innerHTML = html;
    button.addEventListener('click', click);
    return button;
  }
  $('sizes').append(...Bitmap.SIZES.map(size => choice(`${size} × ${size}`, 'size', size, () => {
    if (size === image.size) return;
    const after = Bitmap.withSize(image, size);
    replace(after, { before: image, after });
  })));
  $('depths').append(...Bitmap.DEPTHS.map(depth => choice(
    `${depthText(depth)}<small>${depth === 24 ? '16.7 million' : 2 ** depth} colours</small>`, 'depth', depth, () => {
      if (depth === image.depth) return;
      const after = Bitmap.withDepth(image, depth);
      replace(after, { before: image, after });
    })));

  function chooseTool(next) {
    tool = next;
    document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === tool));
  }
  document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => chooseTool(b.dataset.tool)));
  $('btnUndo').addEventListener('click', () => step(undos, redos));
  $('btnRedo').addEventListener('click', () => step(redos, undos));
  $('btnClear').addEventListener('click', () => replace(Bitmap.blank(image.size, image.depth), null));
  $('btnExample').addEventListener('click', () => replace(Bitmap.example(), null));
  $('showGrid').addEventListener('change', drawImage);
  $('showBinary').addEventListener('change', drawImage);
  new ResizeObserver(drawImage).observe(canvas);

  /* ── Downloads ── */
  const fileName = (name, type) => `${name}-${image.size}x${image.size}-${image.depth}bit.${type}`;

  /** A white page to draw on. A scale of 2 gives it twice as many pixels, so it prints clearly. */
  function sheet(width, height, scale = 1) {
    const page = document.createElement('canvas');
    page.width = width * scale;
    page.height = height * scale;
    const context = page.getContext('2d');
    context.scale(scale, scale);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    return [page, context];
  }

  $('btnImage').addEventListener('click', () => {
    const [page, context] = sheet(640, 640); // every resolution divides into 640
    drawPixels(context, image, 0, 0, 640);
    page.toBlob(blob => saveBlob(blob, fileName('bitmap', 'png')), 'image/png');
    downloaded();
  });

  /** A PDF of the image with the student's name, the date, the working, and the last change they made. */
  $('btnEvidence').addEventListener('click', async () => {
    await document.fonts.ready;
    const [page, context] = sheet(1180, 1670, 2); // the shape of A4
    const write = (text, x, y, font, ink = '#1a1a1a') => {
      context.font = font;
      context.fillStyle = ink;
      context.fillText(text, x, y);
    };
    /** Writes text on as many lines as it needs, and returns where the next line goes. */
    const wrap = (text, x, y, width, font) => {
      context.font = font;
      let row = '';
      text.split(' ').forEach(word => {
        if (row && context.measureText(`${row} ${word}`).width > width) { write(row, x, y, font); y += 28; row = word; } else row = row ? `${row} ${word}` : word;
      });
      write(row, x, y, font);
      return y + 28;
    };
    const frame = (from, x, y, side) => {
      drawPixels(context, from, x, y, side);
      context.strokeStyle = '#555';
      context.strokeRect(x - 0.5, y - 0.5, side + 1, side + 1);
    };
    const sans = '"DM Sans", Arial, sans-serif', mono = '"DM Mono", monospace';

    write('Bitmap graphics', 40, 66, `600 34px "Fraunces", Georgia, serif`);
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    write([$('studentName').value.trim(), today].filter(Boolean).join('  |  '), 40, 100, `400 20px ${sans}`, '#444');
    frame(image, 40, 125, 640);
    if (image.size <= 32) drawGrid(context, image.size, 40, 125, 640);

    let y = 148;
    [['Resolution', `${image.size} × ${image.size} pixels`],
      ['Colour depth', `${depthText(image.depth)} (${Bitmap.number(2 ** image.depth)} colours)`],
      ['File size', Bitmap.sizeText(image)]].forEach(([label, value]) => {
      write(label, 720, y, `400 18px ${sans}`, '#555');
      write(value, 720, y + 30, `600 25px ${sans}`);
      y += 78;
    });
    write('Working', 720, y + 14, `600 20px ${sans}`);
    write('Size in bits = resolution × colour depth', 720, y + 42, `400 17px ${sans}`, '#555');
    y += 80;
    Bitmap.working(image).forEach(([label, sum, answer]) => {
      write(label, 720, y, `400 16px ${sans}`, '#555');
      write(`${sum} = ${answer}`, 720, y + 25, `400 18px ${mono}`);
      y += 62;
    });

    if (change) {
      const words = Bitmap.describeChange(change.before, change.after);
      write(words.title, 40, 830, `600 24px ${sans}`);
      frame(change.before, 40, 855, 256);
      frame(change.after, 326, 855, 256);
      write('Before: ' + shortText(change.before), 40, 1138, `400 16px ${sans}`, '#444');
      write('After: ' + shortText(change.after), 326, 1138, `400 16px ${sans}`, '#444');
      const next = wrap(words.size, 620, 880, 520, `600 20px ${sans}`);
      wrap(words.effect, 620, next + 10, 520, `400 20px ${sans}`);
    }
    await saveCanvasAsPdf(page, 'Bitmap graphics', fileName('bitmap-working', 'pdf'));
    downloaded();
  });

  /* ── Keeping the drawing when the page is refreshed ── */
  function save() {
    try { sessionStorage.setItem(SAVED, JSON.stringify(image)); } catch (err) { /* storage is full or turned off */ }
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVED));
    if (saved && Bitmap.SIZES.includes(saved.size) && Bitmap.DEPTHS.includes(saved.depth) && saved.pixels.length === saved.size ** 2) image = saved;
  } catch (err) { /* start with a blank image */ }

  const user = signedInUser();
  if (user) $('studentName').value = user.fullName || user.name;
  countPractice('bitmap', 'opens');
  chooseTool('draw');
  render();
  document.fonts.ready.then(drawImage);
})();
