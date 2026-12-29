// Checks the sums and the changes to the image: run `node bitmap/test.js`.
const assert = require('assert');
const B = require('./image.js');

// Every depth has the right number of different colours, and keeps the colours and codes order of the one below.
B.DEPTHS.filter(depth => depth < 24).forEach(depth => {
  const colours = B.palette(depth);
  assert.strictEqual(new Set(colours).size, 2 ** depth);
  colours.forEach((colour, i) => {
    assert.strictEqual(parseInt(B.code(colour, depth), 2), i);
    assert.strictEqual(B.code(colour, depth).length, depth);
    assert.strictEqual(B.nearest(colour, depth), colour);
  });
});
assert.strictEqual(B.code(B.WHITE, 1), '0');
assert.strictEqual(B.code(B.BLACK, 1), '1');
assert.strictEqual(B.code(0xffff00, 24), '111111111111111100000000');

// File sizes, worked out by hand.
const text = (size, depth) => B.sizeText({ size, depth });
assert.strictEqual(text(8, 1), '8 bytes');
assert.strictEqual(text(16, 4), '128 bytes');
assert.strictEqual(text(32, 8), '1 kilobyte');
assert.strictEqual(text(64, 3), '1.5 kilobytes');
assert.strictEqual(text(64, 8), '4 kilobytes');
assert.strictEqual(text(64, 24), '12 kilobytes');
assert.deepStrictEqual(B.working({ size: 8, depth: 1 }).map(step => step[2]), ['64 pixels', '64 bits', '8 bytes']);

const example = B.example();
assert.strictEqual(example.pixels.length, 4096);
B.DEPTHS.forEach(depth => B.SIZES.forEach(size => {
  const image = B.withSize(B.withDepth(example, depth), size);
  assert.strictEqual(image.pixels.length, size * size);
  if (depth < 24) assert(image.pixels.every(colour => B.palette(depth).includes(colour)));
  // Going up changes nothing, and back down again gives the same image.
  const up = B.withSize(B.withDepth(image, 24), 64);
  assert.deepStrictEqual(B.withSize(B.withDepth(up, depth), size).pixels, image.pixels);
}));

// Going down loses colours and detail for good.
const two = B.withDepth(example, 1);
assert.strictEqual(new Set(two.pixels).size, 2);
assert.notDeepStrictEqual(B.withDepth(two, 8).pixels, example.pixels);
assert.notDeepStrictEqual(B.withSize(B.withSize(example, 8), 64).pixels, example.pixels);

// Fill stays inside a line, and doesn't wrap round the edges.
const image = B.blank(8, 1);
for (let y = 0; y < 8; y++) image.pixels[y * 8 + 3] = B.BLACK;
assert.strictEqual(B.area(image, 0).length, 24);
assert.strictEqual(B.area(image, 7).length, 32);

assert.match(B.describeChange(example, B.withDepth(example, 1)).size, /4 kilobytes → 512 bytes \(8 times smaller\)/);
assert.match(B.describeChange(example, B.withDepth(example, 3)).size, /62\.5% smaller/);
assert.match(B.describeChange(example, B.withSize(example, 16)).size, /16 times smaller/);
assert.match(B.describeChange(B.blank(8, 4), B.blank(8, 1)).effect, /No pixels changed/);
console.log('All bitmap checks passed.');
