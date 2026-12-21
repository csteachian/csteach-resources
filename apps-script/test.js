// Tests for the access rules in courses/vle-rules.js (Rules.gs in Apps Script). Run with: node apps-script/test.js
const assert = require('assert');
const path = require('path');
const { allowedUnits, courseView, canComplete, handleRequest, lessonRows, isAdmin, adminView, myCourses, normCode, redeemCode, makeCodes, cleanCourse } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));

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

// Finishing a step needs its main items opened, videos watched and checks answered.
assert.strictEqual(canComplete('amy@school.org', 'higher', 'cs', 2, data).ok, false, 'slides not opened yet');
assert.match(canComplete('amy@school.org', 'higher', 'cs', 2, data).error, /open 1 more item/);
data.activity = [];
data.checks = [
  { course: 'higher', unit: 'cs', step: 2, question: 'Write -5 in 8-bit two\'s complement', answer: '11111011 | 1111 1011' }
];
const run = request => {
  const r = handleRequest('amy@school.org', 'higher', request, data);
  r.add.Activity.forEach(row => data.activity.push(row));
  r.add.Progress.forEach(row => data.progress.push(row));
  return r;
};
let step2 = () => courseView('amy@school.org', 'higher', data)[0].steps[1];
assert.deepStrictEqual(step2().todo, { open: 1, watch: 0, answer: 1 }, 'support video is not required');
assert.strictEqual(step2().checks[0].answer, undefined, 'answers are never sent');
assert.strictEqual(run({ action: 'event', unit: 'cs', step: 3, item: 'Floating point', event: 'opened' }).ok, false, 'cannot log a locked step');
assert.strictEqual(run({ action: 'event', unit: 'cs', step: 2, item: 'Nope', event: 'opened' }).ok, false);
assert.strictEqual(run({ action: 'event', unit: 'cs', step: 2, item: "Two's complement", event: 'watched' }).ok, false, 'slides cannot be watched');
assert.strictEqual(run({ action: 'event', unit: 'cs', step: 2, item: "Two's complement", event: 'opened' }).add.Activity.length, 1);
assert.strictEqual(run({ action: 'event', unit: 'cs', step: 2, item: "Two's complement", event: 'opened' }).add.Activity.length, 0, 'opened is logged once');
let r = run({ action: 'answer', unit: 'cs', step: 2, question: "Write -5 in 8-bit two's complement", answer: '11111010' });
assert.strictEqual(r.correct, false); assert.strictEqual(data.activity[data.activity.length - 1].event, 'attempt');
assert.strictEqual(run({ action: 'complete', unit: 'cs', step: 2 }).ok, false, 'check not answered yet');
r = run({ action: 'answer', unit: 'cs', step: 2, question: "Write -5 in 8-bit two's complement", answer: ' 1111 1011 ' });
assert.strictEqual(r.correct, true);
assert.strictEqual(step2().ready, true);
assert.strictEqual(canComplete('amy@school.org', 'higher', 'cs', 2, data).ok, true);
assert.strictEqual(run({ action: 'complete', unit: 'cs', step: 2 }).add.Progress.length, 1);
assert.strictEqual(courseView('amy@school.org', 'higher', data)[0].steps[2].state, 'open');

// Badges: finishing the last step of a unit earns its badge.
const bdata = {
  access: [{ email: 'b@s.org', course: 'higher', units: 'cs' }],
  lessons: [
    { course: 'higher', unit: 'cs', step: 1, type: 'task', title: 'One', link: '' },
    { course: 'higher', unit: 'cs', step: 2, type: 'task', title: 'Two', link: '' }
  ],
  progress: [], activity: [], checks: []
};
const bstep = st => {
  const r = handleRequest('b@s.org', 'higher', { action: 'complete', unit: 'cs', step: st }, bdata);
  bdata.progress.push(...r.add.Progress);
  return r;
};
let br = bstep(1);
assert.strictEqual(br.badge, undefined); assert.strictEqual(br.add.Badges.length, 0);
assert.strictEqual(courseView('b@s.org', 'higher', bdata)[0].badge, null);
br = bstep(2);
assert.strictEqual(br.badge, 'cs'); assert.strictEqual(br.add.Badges.length, 1);
const badge = courseView('b@s.org', 'higher', bdata)[0].badge;
assert.ok(badge && badge.earned, 'badge has a date');
assert.strictEqual(bstep(2).add.Badges.length, 0, 'finishing again does not award it twice');

// A YouTube video must be watched, not just opened.
const vdata = {
  access: [{ email: 'v@s.org', course: 'higher', units: 'cs' }],
  lessons: [{ course: 'higher', unit: 'cs', step: 1, type: 'video', title: 'Vid', link: 'https://youtu.be/aoXV9HE3gAM' }],
  progress: [], activity: [{ email: 'v@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Vid', event: 'opened' }], checks: []
};
assert.match(canComplete('v@s.org', 'higher', 'cs', 1, vdata).error, /watch 1 more video/);
vdata.activity.push({ email: 'v@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Vid', event: 'watched' });
assert.strictEqual(canComplete('v@s.org', 'higher', 'cs', 1, vdata).ok, true);

assert.strictEqual(canComplete('amy@school.org', 'higher', 'cs', 4, data).ok, false, 'cannot skip ahead');
assert.strictEqual(canComplete('amy@school.org', 'higher', 'cs', 1, data).already, true);
assert.strictEqual(canComplete('amy@school.org', 'higher', 'dbdd', 1, data).ok, false, 'unit not assigned');

// Admin dashboard
assert.strictEqual(isAdmin('Boss@School.org', [{ email: 'boss@school.org' }]), true);
assert.strictEqual(isAdmin('amy@school.org', [{ email: 'boss@school.org' }]), false);
assert.strictEqual(isAdmin('', [{ email: '' }]), false);
const admin = adminView(data);
const ah = admin.find(c => c.course === 'higher');
assert.deepStrictEqual(ah.units, ['cs', 'dbdd']);
const amyRow = ah.students.find(st => st.email === 'amy@school.org');
assert.deepStrictEqual(amyRow.groups, ['Set B']);
assert.strictEqual(amyRow.units.cs.done, 2, 'Amy finished steps 1 and 2');
assert.strictEqual(amyRow.units.cs.current.step, 3);
assert.strictEqual(amyRow.units.cs.attempts, 1, 'one wrong answer earlier');
assert.strictEqual(amyRow.units.dbdd, undefined, 'dbdd not assigned to Amy');
assert.ok(amyRow.lastActive, 'has a last-active time');
assert.strictEqual(ah.students.find(st => st.email === 'teacher@school.org').units.dbdd.total, 1);

// Course codes
const codes = [
  { code: 'AH-AAAA-BBBB', course: 'ah', units: 'sdd', groups: 'stretch', email: 'amy@school.org', used_by: '', used_at: '' },
  { code: 'PASSION-CCCC-DDDD', course: 'passion', units: '', groups: '', email: '', used_by: '', used_at: '' },
  { code: 'AH-EEEE-FFFF', course: 'ah', units: '', groups: '', email: '', used_by: 'zed@school.org', used_at: '2026-12-01' }
];
let red = redeemCode('Amy@School.org', 'ah aaaa-bbbb', codes);
assert.ok(red.ok && !red.already, red.error);
assert.strictEqual(red.index, 0);
assert.deepStrictEqual(red.access, { email: 'amy@school.org', course: 'ah', units: 'sdd', groups: 'stretch' });
assert.strictEqual(redeemCode('bob@school.org', 'AH-AAAA-BBBB', codes).ok, false, 'tied to Amy');
assert.ok(/another student/.test(redeemCode('bob@school.org', 'AH-AAAA-BBBB', codes).error));
red = redeemCode('bob@school.org', 'passion-cccc-dddd', codes);
assert.ok(red.ok); assert.strictEqual(red.access.units, 'all', 'blank units means all');
assert.strictEqual(redeemCode('bob@school.org', 'AH-EEEE-FFFF', codes).error, 'This code has already been used.');
assert.strictEqual(redeemCode('zed@school.org', 'AH-EEEE-FFFF', codes).already, true, 'same student again is fine');
assert.strictEqual(redeemCode('bob@school.org', 'AH-XXXX-YYYY', codes).ok, false);
assert.strictEqual(redeemCode('bob@school.org', '', codes).ok, false);
const made = makeCodes('ah', 50, ['AH-AAAA-BBBB']);
assert.strictEqual(new Set(made.map(normCode)).size, 50, 'codes are unique');
assert.ok(made.every(c => /^AH-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(c)), made[0]);
let calls = 0;
const fixed = makeCodes('ah', 1, ['AH-AAAA-AAAA'], () => (calls++ < 8 ? 0 : 0.5));
assert.ok(!fixed.includes('AH-AAAA-AAAA'), 'skips a code that already exists');
const mine = myCourses('amy@school.org', data);
assert.deepStrictEqual(mine.map(c => c.course), ['higher']);
assert.strictEqual(mine[0].done, 2);

// Course builder
let built = cleanCourse('Games-Club', [
  { unit: 'Intro Unit', step: 1, section: ' Start ', type: 'Slides', title: ' Welcome ', link: 'https://docs.google.com/x' },
  { unit: 'intro-unit', step: 2, type: 'task', title: 'Plan a game', link: '' },
  { unit: 'intro-unit', step: 2, type: 'weird', title: 'More', link: 'https://e.org', kind: 'Extension', students: 'Set A' }
], [{ unit: 'intro-unit', step: 2, question: 'Q?', answer: 'a|b' }, { unit: 'intro-unit', step: 1, question: '', answer: '' }]);
assert.ok(built.ok, built.error);
assert.deepStrictEqual(built.lessons[0], { course: 'games-club', unit: 'intro-unit', step: 1, section: 'Start', type: 'slides', title: 'Welcome', link: 'https://docs.google.com/x', kind: '', students: '' });
assert.strictEqual(built.lessons[2].type, 'link'); assert.strictEqual(built.lessons[2].kind, 'extension');
assert.strictEqual(built.checks.length, 1, 'empty check rows are dropped');
assert.ok(!cleanCourse('Bad Id!', [], []).ok);
assert.ok(/needs a title/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'slides', title: '', link: 'https://a' }], []).error));
assert.ok(/needs a link/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'slides', title: 'A', link: '' }], []).error));
assert.ok(/https/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'slides', title: 'A', link: 'javascript:alert(1)' }], []).error));
assert.ok(/no items/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'task', title: 'A' }], [{ unit: 'u', step: 3, question: 'q', answer: 'a' }]).error));

const higher = require(path.join(__dirname, '..', 'courses', 'data', 'higher.json'));
const rows = lessonRows(higher, 'https://example.org/site');
const cs = rows.filter(r => r.unit === 'cs');
assert.deepStrictEqual(cs.slice(0, 4).map(r => [r.step, r.type]), [[1, 'slides'], [2, 'slides'], [2, 'notes'], [2, 'practice']]);
assert.strictEqual(cs[3].link, 'https://example.org/site/twos/');
assert.ok(rows.every(r => r.link && r.title && r.step >= 1), 'every row has a link, title and step');

console.log('All access rule tests passed.');
