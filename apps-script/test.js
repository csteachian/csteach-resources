// Tests for the access rules in courses/vle-rules.js (Rules.gs in Apps Script). Run with: node apps-script/test.js
const assert = require('assert');
const path = require('path');
const { allowedUnits, courseView, canComplete, lessonRows } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));

const data = {
  access: [
    { email: 'Amy@school.org', course: 'higher', units: 'cs, sdd', groups: 'Set B' },
    { email: 'ben@school.org', course: 'higher', units: 'cs' },
    { email: 'teacher@school.org', course: 'higher', units: 'all' }
  ],
  lessons: [
    { course: 'higher', unit: 'cs', step: 1, section: 'Data Representation', type: 'slides', title: 'Binary', link: 'https://a' },
    { course: 'higher', unit: 'cs', step: 1, section: '', type: 'quiz', title: 'Binary quiz', link: 'https://b' },
    { course: 'higher', unit: 'cs', step: 2, section: '', type: 'slides', title: 'Two\'s complement', link: 'https://c' },
    { course: 'higher', unit: 'cs', step: 3, section: '', type: 'slides', title: 'Floating point', link: 'https://d' },
    { course: 'higher', unit: 'cs', step: 2, section: '', type: 'video', title: 'Extra video', link: 'https://v', kind: 'Support', students: 'amy@school.org' },
    { course: 'higher', unit: 'cs', step: 2, section: '', type: 'task', title: 'Group extension', link: '', kind: 'extension', students: 'set b, someone@school.org' },
    { course: 'higher', unit: 'cs', step: 3, section: '', type: 'slides', title: 'Ben only', link: 'https://x', kind: 'extension', students: 'ben@school.org' },
    { course: 'higher', unit: 'dbdd', step: 1, section: '', type: 'slides', title: 'SQL', link: 'https://e' }
  ],
  progress: [{ email: 'amy@school.org', course: 'higher', unit: 'cs', step: 1 }]
};

assert.deepStrictEqual(allowedUnits('amy@school.org', 'higher', data.access), ['cs', 'sdd']);
assert.deepStrictEqual(allowedUnits('nobody@school.org', 'higher', data.access), []);

const amy = courseView('amy@school.org', 'higher', data);
assert.deepStrictEqual(amy.map(u => u.unit), ['cs'], 'only assigned units with lessons');
assert.deepStrictEqual(amy[0].steps.map(s => s.state), ['done', 'open', 'locked']);
assert.strictEqual(amy[0].steps[0].items.length, 2, 'items in one step are grouped');
assert.strictEqual(amy[0].steps[2].items[0].link, undefined, 'locked steps have no link');
assert.strictEqual(amy[0].steps[1].items[0].link, 'https://c', 'open step has its link');

// Support and extension extras
const amyStep2 = amy[0].steps[1].items;
assert.deepStrictEqual(amyStep2.map(i => i.kind), ['core', 'support', 'extension'], 'extras for Amy (by email and by group)');
assert.strictEqual(amy[0].steps[2].items.length, 1, "Amy does not see Ben's extension");
assert.strictEqual(amy[0].steps[2].items[0].kind, 'core');
const ben = courseView('ben@school.org', 'higher', data);
assert.deepStrictEqual(ben[0].steps[1].items.map(i => i.title), ["Two's complement"], 'Ben sees no extras for step 2');
assert.deepStrictEqual(ben[0].steps[2].items.map(i => i.kind), ['core', 'extension']);
assert.strictEqual(ben[0].steps[2].items[1].link, undefined, 'locked extras have no link either');

assert.deepStrictEqual(courseView('teacher@school.org', 'higher', data).map(u => u.unit), ['cs', 'dbdd'], '"all" gives every unit');
assert.deepStrictEqual(courseView('nobody@school.org', 'higher', data), []);

assert.strictEqual(canComplete('amy@school.org', 'higher', 'cs', 2, data).ok, true);
assert.strictEqual(canComplete('amy@school.org', 'higher', 'cs', 3, data).ok, false, 'cannot skip ahead');
assert.strictEqual(canComplete('amy@school.org', 'higher', 'cs', 1, data).already, true);
assert.strictEqual(canComplete('amy@school.org', 'higher', 'dbdd', 1, data).ok, false, 'unit not assigned');

const higher = require(path.join(__dirname, '..', 'courses', 'data', 'higher.json'));
const rows = lessonRows(higher, 'https://example.org/site');
const cs = rows.filter(r => r.unit === 'cs');
assert.deepStrictEqual(cs.slice(0, 4).map(r => [r.step, r.type]), [[1, 'slides'], [2, 'slides'], [2, 'notes'], [2, 'practice']]);
assert.strictEqual(cs[3].link, 'https://example.org/site/twos/');
assert.ok(rows.every(r => r.link && r.title && r.step >= 1), 'every row has a link, title and step');

console.log('All access rule tests passed.');
