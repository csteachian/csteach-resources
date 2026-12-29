// The image behind the Bitmap Graphics page: its pixels, the colours each colour depth can
// store, and what happens to it when the resolution or colour depth changes.
// It has no page code in it, so `node bitmap/test.js` can check it.

const Bitmap = (function () {
  const SIZES = [8, 16, 32, 64];        // pixels across and down
  const DEPTHS = [1, 2, 3, 4, 8, 24];   // bits for each pixel
  const WHITE = 0xffffff, BLACK = 0x000000;

  // The first 16 colours, in the order of their binary codes. Each colour depth uses the ones before
  // its limit, so going up a depth never changes a colour. 0 is white and 1 is black, as in the lesson slides.
  // The parts are all multiples of 51, so they are also in the 216 colours below.
  const NAMED = [
    [0xffffff, 'White'], [0x000000, 'Black'],
    [0xff0000, 'Red'], [0x0000ff, 'Blue'],
    [0x00ff00, 'Green'], [0xffff00, 'Yellow'], [0x00ffff, 'Cyan'], [0xff00ff, 'Magenta'],
    [0xff9900, 'Orange'], [0x996633, 'Brown'], [0xff99cc, 'Pink'], [0x660099, 'Purple'],
    [0x006600, 'Dark green'], [0x66ccff, 'Light blue'], [0xffcc99, 'Peach'], [0x999999, 'Grey']
  ];
  const NAMES = new Map(NAMED);

  const parts = colour => [colour >> 16, (colour >> 8) & 255, colour & 255];
  const join = (r, g, b) => (r << 16) | (g << 8) | b;

  /** The 256 colours of 8 bits: the 16 above, the rest of 6 levels each of red, green and blue, and 40 greys. */
  function colours256() {
    const rest = [];
    for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
      if (!NAMES.has(join(r, g, b))) rest.push(join(r, g, b));
    }
    const greys = [];
    for (let i = 0; greys.length < 40; i++) {
      const level = Math.round(4 + i * 6);
      if (level % 51) greys.push(join(level, level, level));
    }
    return NAMED.map(([colour]) => colour).concat(rest.concat(greys).sort(byHue));
  }

  /** Greys first, then around the colour wheel, dark to light. */
  function byHue(a, b) {
    const key = colour => {
      const [r, g, b2] = parts(colour), max = Math.max(r, g, b2), min = Math.min(r, g, b2);
      if (max === min) return [-1, max];
      const hue = max === r ? ((g - b2) / (max - min) + 6) % 6 : max === g ? (b2 - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
      return [Math.floor(hue * 2), max + min];
    };
    const [hueA, lightA] = key(a), [hueB, lightB] = key(b);
    return hueA - hueB || lightA - lightB || a - b;
  }

  const ALL = colours256();
  /** The colours a depth can store, in the order of their codes, or null for 24 bits, which can store any colour. */
  const palette = depth => (depth === 24 ? null : ALL.slice(0, 2 ** depth));

  /** The closest colour a depth can store. Differences in green show most to the eye, and in blue least. */
  function nearest(colour, depth) {
    const colours = palette(depth);
    if (!colours || colours.includes(colour)) return colour;
    const [r, g, b] = parts(colour);
    let best = colours[0], least = Infinity;
    for (const other of colours) {
      const [r2, g2, b2] = parts(other);
      const distance = 0.3 * (r - r2) ** 2 + 0.59 * (g - g2) ** 2 + 0.11 * (b - b2) ** 2;
      if (distance < least) { least = distance; best = other; }
    }
    return best;
  }

  /** The binary stored for a pixel of this colour. */
  function code(colour, depth) {
    const value = depth === 24 ? colour : palette(depth).indexOf(colour);
    return value.toString(2).padStart(depth, '0');
  }

  function name(colour) {
    const [r, g, b] = parts(colour);
    return NAMES.get(colour) || `Red ${r}, green ${g}, blue ${b}`;
  }

  const blank = (size, depth) => ({ size, depth, pixels: new Array(size * size).fill(WHITE) });

  function withDepth(image, depth) {
    const seen = new Map();
    const pixels = image.pixels.map(colour => {
      if (!seen.has(colour)) seen.set(colour, nearest(colour, depth));
      return seen.get(colour);
    });
    return { size: image.size, depth, pixels };
  }

  /**
   * Bigger: each pixel becomes a block of pixels of the same colour, so it looks the same.
   * Smaller: each block becomes one pixel, in the closest colour to the block's average.
   */
  function withSize(image, size) {
    const pixels = [];
    const block = image.size / size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (block <= 1) {
        pixels.push(image.pixels[Math.floor(y * block) * image.size + Math.floor(x * block)]);
        continue;
      }
      const total = [0, 0, 0];
      for (let dy = 0; dy < block; dy++) for (let dx = 0; dx < block; dx++) {
        parts(image.pixels[(y * block + dy) * image.size + x * block + dx]).forEach((part, i) => { total[i] += part; });
      }
      // Rounding down makes half black, half white count as black, so thin lines last a little longer.
      pixels.push(nearest(join(...total.map(sum => Math.floor(sum / block ** 2))), image.depth));
    }
    return { size, depth: image.depth, pixels };
  }

  /** The indexes of the pixels joined to this one in the same colour. */
  function area(image, start) {
    const colour = image.pixels[start], size = image.size;
    const found = new Set([start]), queue = [start];
    while (queue.length) {
      const i = queue.pop(), x = i % size;
      [x > 0 && i - 1, x < size - 1 && i + 1, i - size, i + size].forEach(next => {
        if (next === false || next < 0 || next >= size * size || found.has(next) || image.pixels[next] !== colour) return;
        found.add(next);
        queue.push(next);
      });
    }
    return [...found];
  }

  function fileSize({ size, depth }) {
    const pixels = size * size, bits = pixels * depth;
    return { pixels, bits, bytes: bits / 8, kilobytes: bits / 8 / 1024 };
  }

  const number = n => n.toLocaleString('en-GB', { maximumFractionDigits: 3 });
  /** In kilobytes if there is at least one, otherwise in bytes. */
  function sizeText(image) {
    const { bytes, kilobytes } = fileSize(image);
    if (kilobytes < 1) return `${number(bytes)} bytes`;
    return `${number(kilobytes)} kilobyte${kilobytes === 1 ? '' : 's'}`;
  }

  /** The sum, one line per step: [what is worked out, the working, the answer]. */
  function working(image) {
    const { pixels, bits, bytes, kilobytes } = fileSize(image);
    const steps = [
      ['Resolution', `${image.size} × ${image.size}`, `${number(pixels)} pixels`],
      ['Size in bits', `${number(pixels)} × ${image.depth}`, `${number(bits)} bits`],
      ['Size in bytes', `${number(bits)} ÷ 8`, `${number(bytes)} bytes`]
    ];
    if (kilobytes >= 1) steps.push(['Size in kilobytes', `${number(bytes)} ÷ 1024`, sizeText(image)]);
    return steps;
  }

  /** What changing the resolution or colour depth did, in words: { title, was, size, effect }. */
  function describeChange(before, after) {
    const ratio = fileSize(before).bits / fileSize(after).bits;
    const times = ratio > 1 ? ratio : 1 / ratio;
    const change = Number.isInteger(times) ? `${times} times ${ratio > 1 ? 'smaller' : 'bigger'}`
      : ratio > 1 ? `${number(Math.round((1 - 1 / ratio) * 1000) / 10)}% smaller` : `${number(Math.round((1 / ratio - 1) * 1000) / 10)}% bigger`;
    const was = `Was ${sizeText(before)}: now ${change}`;
    const size = `File size: ${sizeText(before)} → ${sizeText(after)} (${change})`;
    if (before.size !== after.size) {
      const down = after.size < before.size, block = down ? before.size / after.size : after.size / before.size;
      const plain = before.pixels.every(colour => colour === before.pixels[0]);
      return {
        title: `Resolution ${down ? 'reduced' : 'increased'}: ${before.size} × ${before.size} → ${after.size} × ${after.size}`,
        was,
        size,
        effect: down
          ? `Each block of ${block} × ${block} pixels is now 1 pixel, so detail is lost and the image looks blocky (pixelated).` +
            (plain ? ' Draw something first to see this happen.' : '')
          : `Each pixel is now a block of ${block} × ${block} pixels, so the image looks the same. A higher resolution doesn't bring back lost detail, but you can now draw finer detail.`
      };
    }
    const down = after.depth < before.depth;
    const changed = after.pixels.filter((colour, i) => colour !== before.pixels[i]).length;
    return {
      title: `Colour depth ${down ? 'reduced' : 'increased'}: ${before.depth} → ${after.depth} bit${after.depth === 1 ? '' : 's'}`,
      was,
      size,
      effect: !down ? `The image looks the same. A higher colour depth doesn't bring back lost colours, but you now have ${number(2 ** after.depth)} colours to draw with.`
        : changed ? `${number(changed)} of ${number(after.pixels.length)} pixels changed to the closest of the ${number(2 ** after.depth)} colours left.`
          : `No pixels changed, because the image only uses colours that are still in the palette.`
    };
  }

  /** A 64 × 64, 256 colour picture to try the settings on: a boat at sunset. */
  function example() {
    const size = 64, pixels = [];
    const mix = (a, b, t) => a.map((part, i) => Math.round(part + (b[i] - part) * t));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let colour;
      const sun = Math.hypot(x - 44, y - 27);
      if (y < 40) {
        colour = y < 20 ? mix([40, 30, 110], [215, 80, 130], y / 20) : mix([215, 80, 130], [255, 205, 100], (y - 20) / 20);
        if (sun < 9) colour = mix([255, 255, 225], [255, 225, 90], sun / 9);
        else if (sun < 14) colour = mix(colour, [255, 220, 130], (14 - sun) / 8);
        const far = 33 - 6 * Math.sin(x / 9 + 1) - 2 * Math.sin(x / 4);
        const near = 37 - 5 * Math.sin(x / 13 + 3.4);
        if (y > far) colour = [105, 60, 130];
        if (y > near) colour = mix([60, 40, 95], [40, 25, 70], (y - near) / 6);
      } else {
        colour = mix([200, 110, 120], [20, 40, 100], (y - 40) / 20);
        const shine = Math.abs(x - 44) < 8 - (y - 40) / 5;
        if (shine && (y * 3 + (x >> 2)) % 4 < 2) colour = [255, 215, 120];
        else if ((y * 5 + (x >> 2) * 3) % 11 === 0) colour = mix(colour, [255, 255, 255], 0.25);
      }
      // The boat: mast, two sails and a hull.
      if (x === 20 && y >= 19 && y < 46) colour = [70, 40, 25];
      if (x > 20 && x <= 20 + (y - 20) * 0.6 && y < 43) colour = y % 7 < 2 ? [215, 45, 45] : [250, 245, 235];
      if (x < 20 && x >= 20 - (y - 24) * 0.45 && y < 43) colour = [235, 225, 205];
      if (y >= 45 && y <= 50 && x >= 9 + (y - 45) && x <= 35 - (y - 45) * 1.3) colour = y === 45 ? [240, 190, 110] : [130, 50, 35];
      pixels.push(join(...colour));
    }
    return withDepth({ size, depth: 24, pixels }, 8);
  }

  return { SIZES, DEPTHS, WHITE, BLACK, parts, join, palette, nearest, code, name, number, blank, withDepth, withSize, area, fileSize, sizeText, working, describeChange, example };
})();

if (typeof module !== 'undefined') module.exports = Bitmap;
