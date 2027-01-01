// Tests for the access rules in courses/vle-rules.js (Rules.gs in Apps Script). Run with: node apps-script/test.js
const assert = require('assert');
const path = require('path');
const { checkTestSetup, cleanCheckTest, cleanReflection, lostTotals, reflectionEmail, dueActions, reflectionQuestions, reflectionRow, reflectionReply, questionState, reflectionsToDo, reflectionNotices, myMarks, markFinished, hideMark, marksView, saveMarks, taskRows, practiceSummary, allowedUnits, courseView, supportDigest, reviewRequestRows, notificationsFor, openReviewCount, canComplete, handleRequest, lessonRows, isAdmin, isRegistered, adminView, myCourses, normCode, redeemCode, makeCodes, cleanCourse, linkableSteps, builderLinks, cleanLinks, CONFIDENCE_LEVELS, courseNameMap, cleanCourseName, daysBetween, streakDay, cleanHolidays, frozenWeek, workDays, challengePool, streakCheckin, streakAnswer, streakView } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
const { studentReport, reportHighlights } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
const { passMarks, coursePassMarks, cleanPassMarks, letThroughRows, stuckGroups, parseQuizFile } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
const { usesEdpuzzle, badgeMark, schoolLessons, quizzesFor, markQuiz, parseQuiz, quizText, cleanQuizzes } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));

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
assert.deepStrictEqual(step2().todo, { open: 1, watch: 0, answer: 1, quiz: 0, code: 0 }, 'support video is not required');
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

// Check questions: a hint after the first miss, and the answer explained after the third
{
  const rules = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
  const L = (course, title) => ({ course, unit: 'u', step: 1, type: 'slides', title, link: 'https://a' });
  const Q = (course, answer, more) => Object.assign({ course, unit: 'u', step: 1, question: 'Q', answer, hint: 'HINT', explanation: 'WHY' }, more);
  const d = {
    access: [{ email: 'a@s', course: 'c', units: 'all', groups: 'x' }], lessons: [L('c', 'One'), L('d', 'Two')], progress: [], activity: [],
    checks: [Q('c', 'other', { students: 'y' }), Q('c', 'right | also right', { students: 'x' }), Q('d', '7'), { course: 'd', unit: 'u', step: 1, question: 'Bare', answer: 5 }],
    links: [{ course: 'c', unit: 'u', step: 1, level: 'easier', to_course: 'd', to_unit: 'u', to_step: 1, title: 'Two' }]
  };
  const say = request => {
    const res = handleRequest('a@s', 'c', Object.assign({ unit: 'u', step: 1, question: 'Q' }, request), d);
    assert.ok(res.ok, res.error);
    d.activity.push(...res.add.Activity);
    const step = courseView('a@s', 'c', d)[0].steps[0];
    return request.link ? step.links[0].checks.find(c => c.question === (request.question || 'Q')) : step.checks[0];
  };
  assert.deepStrictEqual(courseView('a@s', 'c', d)[0].steps[0].checks, [{ question: 'Q', answered: false, misses: 0 }], 'no help before a miss');
  const own = { action: 'answer' }, linked = { action: 'link-answer', link: 'd/u/1' };
  assert.deepStrictEqual(say({ ...own, answer: 'no' }), { question: 'Q', answered: false, misses: 1, hint: 'HINT' });
  assert.deepStrictEqual(say({ ...own, answer: 'no' }), { question: 'Q', answered: false, misses: 2, hint: 'HINT' });
  assert.strictEqual(say({ ...linked, answer: 'no' }).misses, 1, 'a linked question is counted separately');
  assert.deepStrictEqual(say({ ...own, answer: 'other' }), { question: 'Q', answered: false, misses: 3, hint: 'HINT', answer: 'right', explanation: 'WHY' }, "marked by this student's own row");
  assert.strictEqual(courseView('a@s', 'c', d)[0].steps[0].ready, false, 'seeing the answer is not answering');
  assert.deepStrictEqual([say({ ...own, answer: 'Right' }).answered, courseView('a@s', 'c', d)[0].steps[0].todo.answer], [true, 0], 'typing it in finishes the question');
  say({ ...linked, answer: 'no' });
  assert.deepStrictEqual(say({ ...linked, answer: 'no' }), { question: 'Q', answered: false, misses: 3, hint: 'HINT', answer: '7', explanation: 'WHY' });
  [1, 2].forEach(n => assert.deepStrictEqual(say({ ...linked, question: 'Bare', answer: 'no' }), { question: 'Bare', answered: false, misses: n }, 'no hint written'));
  assert.deepStrictEqual(say({ ...linked, question: 'Bare', answer: 'no' }), { question: 'Bare', answered: false, misses: 3, answer: '5' }, 'no explanation written');
  // The course builder saves both, and an older builder page doesn't wipe them.
  const saved = rules.cleanCourse('d', [L('d', 'Two')], [Q('d', '7')]).checks[0];
  assert.deepStrictEqual([saved.hint, saved.explanation], ['HINT', 'WHY']);
  const old = { unit: 'u', step: 2, question: 'Q', answer: '7' };
  assert.strictEqual(rules.keepHints([old], [Q('d', '7')])[0].hint, 'HINT', 'also after the step has moved');
  assert.strictEqual(rules.keepHints([{ ...old, hint: '', explanation: '' }], [Q('d', '7')])[0].hint, '', 'cleared on purpose');
}

// Practice scores: every attempt is kept, for open steps and real items only.
r = run({ action: 'score', unit: 'cs', step: 2, item: "Two's complement", resource: 'twos', score: 7, max: 9, detail: '7 of 9' });
assert.strictEqual(r.ok, true);
assert.deepStrictEqual(r.add.Scores, [{ email: 'amy@school.org', course: 'higher', unit: 'cs', step: 2, item: "Two's complement", resource: 'twos', score: 7, max: 9, percent: 78, detail: '7 of 9' }]);
assert.strictEqual(r.add.Activity.length + r.add.Progress.length, 0, 'a score changes no progress');
assert.strictEqual(run({ action: 'score', unit: 'cs', step: 2, item: "Two's complement", score: 9, max: 9 }).add.Scores.length, 1, 'a second attempt is kept too');
assert.strictEqual(run({ action: 'score', unit: 'cs', step: 2, item: 'Extra video', score: 1, max: 1 }).ok, true, 'extras can have scores');
assert.strictEqual(run({ action: 'score', unit: 'cs', step: 3, item: 'Floating point', score: 1, max: 2 }).ok, true, 'step 3 is open now');
assert.strictEqual(run({ action: 'score', unit: 'dbdd', step: 1, item: 'SQL', score: 1, max: 2 }).ok, false, 'unit not assigned');
assert.strictEqual(run({ action: 'score', unit: 'cs', step: 2, item: 'Nope', score: 1, max: 2 }).ok, false, 'unknown item');
assert.strictEqual(run({ action: 'score', unit: 'cs', step: 2, item: "Two's complement", score: 5, max: 4 }).ok, false, 'score above max');
assert.strictEqual(run({ action: 'score', unit: 'cs', step: 2, item: "Two's complement", score: 'x', max: 4 }).ok, false, 'not a number');
assert.strictEqual(run({ action: 'score', unit: 'cs', step: 2, item: "Two's complement", score: 0, max: 0 }).ok, false, 'max must be above 0');
const bob = handleRequest('ben@school.org', 'higher', { action: 'score', unit: 'cs', step: 3, item: 'Floating point', score: 1, max: 2 }, data);
assert.strictEqual(bob.ok, false, 'cannot score a locked step');

// Badges: every step done, and 80% in every quiz or in a check test.
{
  const L = (step, type, title, more) => Object.assign({ course: 'higher', unit: 'cs', step, type, title, link: '' }, more);
  const Q = (quiz, n) => Array.from({ length: n }, (_, i) => ({ course: 'higher', quiz, question: `${quiz} ${i}`, options: '', answer: 'yes', feedback: '' }));
  const make = more => Object.assign({ access: [{ email: 'b@s.org', course: 'higher', units: 'cs' }], lessons: [L(1, 'quiz', 'Q1'), L(2, 'quiz', 'Q2')],
    quizzes: Q('Q1', 5).concat(Q('Q2', 5)), progress: [], activity: [], checks: [], badges: [], marks: [] }, more);
  const send = (d, request) => {
    const r = handleRequest('b@s.org', 'higher', Object.assign({ unit: 'cs' }, request), d);
    assert.ok(r.ok, r.error);
    d.progress.push(...r.add.Progress); d.activity.push(...r.add.Activity); d.badges.push(...r.add.Badges);
    return r;
  };
  const quiz = (d, step, right) => send(d, { action: 'quiz', step, item: 'Q' + step, answers: Array.from({ length: 5 }, (_, i) => ({ question: `Q${step} ${i}`, answer: i < right ? 'yes' : 'no' })) });
  const finish = (d, step) => send(d, { action: 'complete', step });
  const see = d => courseView('b@s.org', 'higher', d)[0];

  // A low score finishes the unit but earns nothing; a later 80% does.
  let d = make();
  quiz(d, 1, 4); assert.strictEqual(finish(d, 1).badge, undefined);
  assert.deepStrictEqual(see(d).understanding.quizzes, [{ step: 1, title: 'Q1', best: 80, passed: true }, { step: 2, title: 'Q2', best: null, passed: false }], 'quizzes in locked steps are counted');
  quiz(d, 2, 3);
  let r = finish(d, 2);
  assert.strictEqual(r.badge, undefined); assert.strictEqual(r.add.Badges.length, 0);
  assert.strictEqual(see(d).badge, null, 'finishing is not enough');
  r = quiz(d, 2, 4);
  assert.strictEqual(r.badge, 'cs'); assert.strictEqual(r.add.Badges[0].how, '80% or more in every quiz on the site');
  assert.ok(see(d).badge.earned, 'badge has a date');
  r = quiz(d, 2, 5);
  assert.strictEqual(r.badge, undefined); assert.strictEqual(r.add.Badges.length, 0, 'not awarded twice');
  d.lessons.push(L(3, 'task', 'New step'));
  assert.ok(see(d).badge, 'kept when a step is added later');
  assert.strictEqual(myCourses('b@s.org', d)[0].badges, 1);

  // Good quizzes first, last step finished afterwards.
  d = make(); quiz(d, 1, 5); finish(d, 1); assert.strictEqual(quiz(d, 2, 5).badge, undefined); assert.strictEqual(finish(d, 2).badge, 'cs');

  // The mark can be changed in Settings.
  d = make({ badgeMark: 90 }); quiz(d, 1, 5); finish(d, 1); quiz(d, 2, 4); assert.strictEqual(finish(d, 2).badge, undefined);
  assert.strictEqual(badgeMark([]), 80);
  assert.strictEqual(badgeMark([{ setting: 'badge_mark', value: '70%' }]), 70);
  assert.strictEqual(badgeMark([{ setting: 'badge_mark', value: 0.7 }]), 70);
  assert.strictEqual(badgeMark([{ setting: 'badge_mark', value: '' }]), 80);

  // Without quizzes, only a whole-unit check test the student can see counts.
  const plain = { lessons: [L(1, 'task', 'One')], quizzes: [] };
  const mark = more => Object.assign({ email: 'b@s.org', course: 'higher', unit: 'cs', step: '', source: 'Check test', task: 'CS test', mark: 24, max: 30, released: 'yes' }, more);
  d = make(plain); assert.strictEqual(finish(d, 1).badge, undefined); assert.strictEqual(see(d).badge, null);
  [{ released: 'no' }, { source: 'Homework' }, { step: 1 }, { mark: 23 }, { unit: 'sdd' }, { email: 'c@s.org' }].forEach(m => {
    d.marks = [mark(m)]; assert.strictEqual(see(d).badge, null, JSON.stringify(m));
  });
  d.marks = [mark()];
  assert.strictEqual(see(d).badge.how, '80% or more in a check test');
  assert.strictEqual(adminView(d).find(c => c.course === 'higher').students[0].units.cs.badgeHow, '80% or more in a check test', 'the dashboard agrees');

  // A badge earned under the old rule is kept while the unit is finished, and replaced by a better one.
  d = make(); quiz(d, 1, 1); finish(d, 1); quiz(d, 2, 1); finish(d, 2);
  d.badges = [{ email: 'b@s.org', course: 'higher', unit: 'cs', earned: '2026-10-01T09:00:00.000Z' }];
  assert.deepStrictEqual(see(d).badge, { earned: '2026-10-01T09:00:00.000Z', how: '' });
  quiz(d, 1, 5); assert.strictEqual(quiz(d, 2, 5).badge, 'cs');
  assert.strictEqual(see(d).badge.how, '80% or more in every quiz on the site');
  d.badges = [d.badges[0]]; d.progress.pop();
  assert.strictEqual(see(d).badge, null, 'an old badge goes with its finished steps');
}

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
assert.deepStrictEqual(built.lessons[0], { course: 'games-club', unit: 'intro-unit', step: 1, section: 'Start', focus: '', type: 'slides', title: 'Welcome', link: 'https://docs.google.com/x', kind: '', students: '', backup_link: '' });
assert.strictEqual(built.lessons[2].type, 'link'); assert.strictEqual(built.lessons[2].kind, 'extension');
assert.strictEqual(built.checks.length, 1, 'empty check rows are dropped');
assert.ok(!cleanCourse('Bad Id!', [], []).ok);
assert.ok(/needs a title/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'slides', title: '', link: 'https://a' }], []).error));
assert.ok(/needs a link/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'slides', title: 'A', link: '' }], []).error));
assert.ok(/https/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'slides', title: 'A', link: 'javascript:alert(1)' }], []).error));
assert.ok(/no items/.test(cleanCourse('x', [{ unit: 'u', step: 1, type: 'task', title: 'A' }], [{ unit: 'u', step: 3, question: 'q', answer: 'a' }]).error));

// Weekly questions on finished steps
{
  const { recallView, recallAnswer, weekNumber } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
  const who = 'sam@s.org', MON = '2026-11-02T10:00:00Z';
  const later = weeks => new Date(Date.parse(MON) + weeks * 7 * 86400000).toISOString();
  assert.strictEqual(weekNumber('2026-11-08T23:59:00Z'), weekNumber(MON), 'Sunday is the same week');
  assert.strictEqual(weekNumber('2026-11-09T00:00:00Z'), weekNumber(MON) + 1, 'a new week starts on Monday');
  assert.strictEqual(weekNumber('2026-07-05T23:30:00Z'), weekNumber('2026-07-06T12:00:00Z'), 'Monday starts at midnight UK time in summer');
  const make = () => ({
    access: [{ email: who, course: 'higher', units: 'cs sdd' }],
    lessons: [{ course: 'higher', unit: 'cs', step: 1, type: 'quiz', title: 'Bits', focus: 'Binary' }, { course: 'higher', unit: 'cs', step: 2, type: 'quiz', title: 'Extra', kind: 'extension' }],
    quizzes: [{ course: 'higher', quiz: 'Bits', question: 'Pick two', options: 'a\nb\nc', answer: 'a\nb', feedback: 'Think again' }, { course: 'higher', quiz: 'Extra', question: 'Never asked', options: '', answer: 'x' }],
    checks: [{ course: 'higher', unit: 'cs', step: 1, question: 'C1', answer: 'one|1', explanation: 'Because' }, { course: 'higher', unit: 'cs', step: 9, question: 'Not finished', answer: 'x' }],
    challenges: [{ course: 'higher', unit: 'sdd', step: 1, question: 'S1', answer: 's' }, { course: 'higher', unit: 'wdd', step: 1, question: 'Closed unit', answer: 'x' }, { course: 'higher', unit: 'sdd', step: 1, question: 'For Ann', answer: 'x', students: 'ann@s.org' }],
    progress: [['cs', 1], ['cs', 2], ['sdd', 1], ['wdd', 1]].map(([unit, step]) => ({ email: who, course: 'higher', unit, step, completed: MON })),
    activity: []
  });
  const d = make();
  const reply = (question, answer, at) => {
    const m = recallAnswer(who, { question, answer }, d, at);
    if (m.ok) d.activity.push(Object.assign(m.row, { time: at }));
    return m;
  };
  assert.strictEqual(recallView(who, d, later(0)), null, 'nothing comes back in the week it was finished');
  let v = recallView(who, d, later(1));
  assert.strictEqual(v.total, 2, 'one question for each finished step that has any'); assert.strictEqual(v.next.question, 'C1');
  assert.ok(!JSON.stringify(v).includes('one|1') && !('answers' in v.next), 'no answers sent');
  assert.strictEqual(reply('S1', 's', later(1)).ok, false, 'only the current question can be answered');
  assert.strictEqual(reply('C1', ' ', later(1)).ok, false, 'a blank answer is not marked');
  let m = reply('C1', 'two', later(1));
  assert.strictEqual(m.correct, false); assert.strictEqual(m.accepted, 'one'); assert.strictEqual(m.feedback, 'Because'); assert.strictEqual(m.from.focus, 'Binary');
  assert.strictEqual(reply('C1', 'one', later(1)).ok, false, 'no second go at the same question');
  assert.ok(reply('S1', 'S', later(1)).correct);
  v = recallView(who, d, later(1)); assert.deepStrictEqual([v.done, v.right, v.total, v.next], [2, 1, 2, null]);
  v = recallView(who, d, later(2)); assert.strictEqual(v.total, 1, 'the wrong one is back next week, the right one is not');
  assert.strictEqual(v.next.question, 'Pick two', 'a question they have not had yet'); assert.strictEqual(v.next.many, true);
  assert.strictEqual(reply('Pick two', ['b', 'a'], later(2)).correct, true);
  assert.strictEqual(recallView(who, d, later(3)), null);
  assert.strictEqual(recallView(who, d, later(4)).next.question, 'S1', '3 weeks after a right answer');
  assert.ok(reply('S1', 's', later(4)).correct);
  assert.strictEqual(recallView(who, d, later(11)).next.question, 'C1', 'the binary step has waited since week 5');
  assert.strictEqual(recallView(who, d, later(11)).total, 1, 'two right in a row waits 8 weeks');
  assert.strictEqual(recallView(who, d, later(12)).total, 2);
  // No more than five a week, wrong ones first, and units mixed.
  const many = make();
  many.checks = []; many.quizzes = []; many.challenges = []; many.progress = [];
  for (let step = 1; step <= 8; step++) ['cs', 'sdd'].forEach(unit => {
    many.challenges.push({ course: 'higher', unit, step, question: unit + step, answer: 'y' });
    many.progress.push({ email: who, course: 'higher', unit, step, completed: MON });
  });
  many.progress.sort((a, b) => a.unit.localeCompare(b.unit));
  many.activity = [{ email: who, course: 'higher', unit: 'sdd', step: 8, item: 'sdd8', event: 'recall-wrong', time: later(1) }];
  const seen = [];
  for (;;) {
    const now = recallView(who, many, later(2));
    assert.strictEqual(now.total, 5);
    if (!now.next) break;
    seen.push(now.next.question);
    const a = handleRequest(who, '', { action: 'recall', question: now.next.question, answer: 'y' }, Object.assign({}, many, { progress: [] }));
    assert.strictEqual(a.ok, false, 'needs a finished step');
    many.activity.push(Object.assign(recallAnswer(who, { question: now.next.question, answer: 'y' }, many, later(2)).row, { time: later(2) }));
  }
  assert.deepStrictEqual(seen, ['sdd8', 'cs1', 'sdd1', 'cs2', 'cs3'], 'the wrong one first, then the units take turns');
}

// Streaks
assert.strictEqual(streakDay('2026-07-01T22:59:00Z'), '2026-07-01');
assert.strictEqual(streakDay('2026-07-01T23:00:00Z'), '2026-07-02', 'midnight British Summer Time is 11pm UTC');
assert.strictEqual(daysBetween('2026-12-31', '2027-01-02'), 2);
const sdata = {
  access: [{ email: 'sam@s.org', course: 'higher', units: 'all', groups: '' }],
  progress: [{ email: 'sam@s.org', course: 'higher', unit: 'cs', step: 1 }, { email: 'sam@s.org', course: 'higher', unit: 'cs', step: 2 }],
  checks: [{ course: 'higher', unit: 'cs', step: 1, question: 'C1', answer: 'a' }, { course: 'higher', unit: 'cs', step: 3, question: 'Not done yet', answer: 'x' }],
  challenges: [{ course: 'higher', unit: 'cs', step: 2, question: 'H1', answer: 'b|bee' }, { course: 'higher', unit: 'cs', step: 2, question: 'H2', answer: 'c' },
    { course: 'higher', unit: 'cs', step: 1, question: 'H3', answer: 'd' }, { course: 'higher', unit: 'cs', step: 2, question: 'Other', answer: 'e', students: 'someone@s.org' }]
};
const spool = challengePool('sam@s.org', sdata);
assert.deepStrictEqual(spool.map(q => q.question).sort(), ['C1', 'H1', 'H2', 'H3'], 'only finished steps, only questions for Sam');
// Weeks start on Mondays: 2, 9, 16, 23 and 30 November 2026
const NOV = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'];
const worked = (...weeks) => Object.fromEntries(weeks.map(w => [w, 1]));
const check = (work, today, more = {}) => streakCheckin(more.row || null, today, work, more.holidays || [], more.pool || spool, () => 0);
const streakOf = (...args) => { const r = check(...args); return [r.row.streak, r.row.best, r.event]; };
assert.deepStrictEqual(workDays([{ completed: '2026-11-03T10:00:00Z' }, { completed: '' }], [{ time: new Date('2026-11-03T12:00:00Z') }, { time: '2026-11-08T23:59:00Z' }]), { '2026-11-03': 2, '2026-11-08': 1 });
assert.strictEqual(check({}, NOV[0]).changed, false, 'opening a page does nothing');
assert.deepStrictEqual(streakOf(worked('2026-11-08'), '2026-11-08'), [1, 1, 'same']);
assert.deepStrictEqual(streakOf(worked('2026-11-08', '2026-11-09'), '2026-11-09'), [2, 2, 'same'], 'Sunday and Monday are two weeks');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1]), '2026-11-22'), [2, 2, 'same'], 'all of this week to do something');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1]), '2026-11-23'), [2, 2, 'revive'], 'missed one week');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1], NOV[3]), '2026-11-29'), [3, 3, 'revive'], 'can still save it after working this week');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1], NOV[3]), '2026-11-30'), [1, 2, 'same'], 'too late once that week has gone');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1]), '2026-11-30'), [0, 2, 'same'], 'missed two weeks');
// Holidays
const hols = cleanHolidays([{ start: '18/11/2026', end: '2026-11-27', name: 'Break' }, { start: '2026-12-02', end: '', name: '' }, { start: 'soon', end: '' }, { start: '2026-12-09', end: '2026-12-01' }, { start: '2026-12-09', end: 'later' }, { start: '31/02/2026', end: '' }]);
assert.deepStrictEqual(hols, [{ start: '2026-11-18', end: '2026-11-27', name: 'Break' }, { start: '2026-12-02', end: '2026-12-02', name: 'School holidays' }]);
assert.deepStrictEqual(NOV.map(w => frozenWeek(w, hols)), ['', '', 'Break', 'Break', ''], '3 school days off freeze a week; 1 does not');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1]), '2026-12-01', { holidays: hols }), [2, 2, 'same'], 'frozen weeks are skipped');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1], NOV[3]), '2026-12-01', { holidays: hols }), [3, 3, 'same'], 'work in the holidays counts');
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[2]), '2026-12-01', { holidays: hols }), [2, 2, 'revive'], 'the week before the holidays can still be saved after them');
let view = streakView(null, '2026-11-19', worked(NOV[1]), hols, spool);
assert.deepStrictEqual([view.holiday, view.resumes, view.doneThisWeek, view.activity.frozen], ['Break', '2026-11-30', false, { '2026-11-16': 'Break' }]);
assert.deepStrictEqual([view.activity.from, view.activity.days], ['2026-08-31', { '2026-11-09': 1 }], 'at least 12 weeks');
assert.strictEqual(streakView(null, '2026-11-19', worked('2025-01-01'), [], []).activity.from, '2026-05-25', 'at most 26 weeks');
// Saving a streak
const two = worked(NOV[0], NOV[1]), day = '2026-11-24';
let st = check(two, day);
view = streakView(st.row, day, two, [], spool, st.event);
assert.strictEqual(view.status, 'revive'); assert.ok(view.challenge.question); assert.ok(!JSON.stringify(view).includes('"answer"'), 'no answers sent');
const again = check(two, '2026-11-25', { row: st.row }); assert.strictEqual(again.event, 'revive'); assert.strictEqual(again.changed, false, 'the same questions all week');
const answerFor = r => spool.find(q => q.key === JSON.parse(r.challenge).keys[JSON.parse(r.challenge).at]).answer.split('|')[0];
const reply = (row, text) => streakAnswer(row, day, two, [], spool, text, () => 0);
let a = reply(st.row, 'wrong'); assert.strictEqual(a.correct, false); assert.ok(a.accepted); assert.strictEqual(a.event, 'next');
for (let i = 0; i < 3; i++) { a = reply(a.row, answerFor(a.row)); assert.ok(a.correct); }
assert.deepStrictEqual([a.event, a.row.streak, a.row.state, a.row.saved_weeks], ['revived', 2, '', '2026-11-16'], 'the missed week is skipped, not counted');
assert.strictEqual(reply(a.row, 'x').ok, false, 'no questions now');
assert.strictEqual(check(two, day, { row: a.row }).changed, false);
assert.deepStrictEqual(streakOf(worked(NOV[0], NOV[1], NOV[3]), day, { row: a.row }), [3, 3, 'same'], 'and it carries on');
a = { row: st.row };
for (let i = 0; i < 3; i++) a = reply(a.row, 'nope');
assert.deepStrictEqual([a.event, a.lost, a.row.streak, a.row.best], ['lost', 2, 0, 2]);
assert.deepStrictEqual(check(two, day, { row: a.row }).event, 'same', 'not asked again about that week');
// Nothing finished that has questions: forgiven. A teacher can put weeks back with any date in them.
assert.deepStrictEqual(streakOf(two, day, { pool: [] }), [2, 2, 'forgiven']);
assert.deepStrictEqual(streakOf(two, '2026-12-01', { row: { saved_weeks: '18/11/2026, 2026-11-29' } }), [2, 2, 'same']);
// A row from when streaks were daily
st = check(worked(NOV[0]), NOV[0], { row: { streak: '40', best: '41', last_day: '2026-11-01', state: 'revive', challenge: '{"day":"2026-11-02","keys":[]}' } });
assert.deepStrictEqual([st.row.streak, st.row.best, st.row.state, st.row.challenge, st.changed], [1, 1, '', '', true]);

// Course names from the Courses tab
assert.deepStrictEqual(courseNameMap([{ course: ' N4 ', title: ' National 4 ', emoji: '🧩' }, { course: 'ah', title: '', emoji: '' }, { course: '', title: 'x' }, { course: 'higher', title: 'Higher CS', emoji: '' }]),
  { n4: { title: 'National 4', emoji: '🧩' }, higher: { title: 'Higher CS', emoji: '' } });
assert.deepStrictEqual(cleanCourseName('  Advanced   Higher ', ' 🎓 '), { ok: true, title: 'Advanced Higher', emoji: '🎓' });
assert.strictEqual(cleanCourseName('', '').ok, true, 'blank keeps the course list name');
assert.strictEqual(cleanCourseName('x'.repeat(81), '').ok, false);
assert.strictEqual(cleanCourseName('Higher', 'abc').ok, false);
assert.strictEqual(cleanCourseName('Higher', '<b>').ok, false);

// Confidence ratings
{
  const lessons = [{ course: 'higher', unit: 'cs', step: 1, type: 'slides', title: 'A', link: 'https://a' }, { course: 'higher', unit: 'cs', step: 2, type: 'slides', title: 'B', link: 'https://b' }, { course: 'higher', unit: 'cs', step: 3, type: 'slides', title: 'C', link: 'https://c' }];
  const d = { access: [{ email: 'amy@s.org', course: 'higher', units: 'all' }], lessons, checks: [], progress: [{ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1 }], activity: [] };
  const rate = (step, rating) => handleRequest('amy@s.org', 'higher', { action: 'confidence', unit: 'cs', step, rating }, d);
  let r = rate(1, 2); assert.ok(r.ok, r.error);
  assert.deepStrictEqual(r.add.Activity, [{ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Confidence', event: 'confidence', detail: '2' }]);
  d.activity.push(...r.add.Activity);
  assert.strictEqual(rate(1, 2).add.Activity.length, 1, 'rating the same again is saved, so the date is fresh');
  r = rate(2, 4); assert.ok(r.ok); d.activity.push(...r.add.Activity);
  assert.strictEqual(rate(3, 3).ok, false, 'locked step');
  assert.strictEqual(rate(1, 5).ok, false); assert.strictEqual(rate(1, 0).ok, false);
  let view = courseView('amy@s.org', 'higher', d)[0];
  assert.deepStrictEqual(view.steps.map(st => st.confidence), [2, 4, undefined]);
  r = rate(1, 3); d.activity.push(...r.add.Activity);
  assert.strictEqual(courseView('amy@s.org', 'higher', d)[0].steps[0].confidence, 3, 'latest rating counts');
  const admin = adminView(d)[0].students[0];
  assert.strictEqual(admin.confidence, 3.5); assert.strictEqual(admin.rated, 2); assert.strictEqual(admin.lowConfidence, 0);
  d.activity.push({ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 2, item: 'Confidence', event: 'confidence', detail: '1' });
  const again = adminView(d)[0].students[0];
  assert.strictEqual(again.lowConfidence, 1); assert.strictEqual(again.units.cs.lowConfidence, 1);
  assert.deepStrictEqual(again.units.cs.confidence.map(x => [x.step, x.rating]), [[1, 3], [2, 1]]);
  assert.strictEqual(CONFIDENCE_LEVELS.length, 4);
  // When it was rated, and the step's focus
  d.lessons[0].focus = "  Two's complement ";
  d.activity.push({ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Confidence', event: 'confidence', detail: '2', time: new Date('2026-12-01T10:00:00Z') });
  view = courseView('amy@s.org', 'higher', d)[0];
  assert.strictEqual(view.steps[0].focus, "Two's complement");
  assert.strictEqual(view.steps[0].confidence, 2);
  assert.strictEqual(view.steps[0].ratedAt, '2026-12-01T10:00:00.000Z');
  assert.strictEqual(view.steps[1].ratedAt, '', 'no time known');
  assert.strictEqual(view.steps[2].focus, '', 'locked steps still have a focus field');
  const low = adminView(d)[0].students[0].units.cs.confidence[0];
  assert.strictEqual(JSON.stringify(low), JSON.stringify({ step: 1, section: '', focus: "Two's complement", rating: 2, time: '2026-12-01T10:00:00.000Z' }));
  assert.strictEqual(cleanCourse('higher', [{ unit: 'cs', step: 1, type: 'task', title: 'T', focus: ' Binary ' }], []).lessons[0].focus, 'Binary');
}

// Reviews after group work
{
  const lessons = [
    { course: 'higher', unit: 'cs', step: 1, type: 'slides', title: 'A', link: 'https://a', focus: 'Binary' },
    { course: 'higher', unit: 'cs', step: 1, type: 'video', title: 'Help video', link: 'https://youtu.be/abcdefghijk', kind: 'support', students: 'set b' },
    { course: 'higher', unit: 'cs', step: 1, type: 'sheet', title: 'Help sheet', link: 'https://h', kind: 'support', students: 'amy@s.org' },
    { course: 'higher', unit: 'cs', step: 1, type: 'task', title: 'Talk it through', link: '', kind: 'support', students: 'amy@s.org' },
    { course: 'higher', unit: 'cs', step: 2, type: 'slides', title: 'B', link: 'https://b' },
    { course: 'higher', unit: 'cs', step: 3, type: 'slides', title: 'C', link: 'https://c' }];
  const d = { access: [{ email: 'amy@s.org', course: 'higher', units: 'all', groups: 'Set B' }, { email: 'bob@s.org', course: 'higher', units: 'all' }], lessons, checks: [],
    progress: [{ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1 }], activity: [
      { email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Confidence', event: 'confidence', detail: '1', time: '2026-12-01T09:00:00Z' }] };
  const review = (text, rating, who = 'amy@s.org', step = 1) => handleRequest(who, 'higher', { action: 'review', unit: 'cs', step, text, rating }, d);
  assert.strictEqual(review('We went over it together', 3).ok, false, 'nothing asked yet');
  // the teacher asks
  let made = reviewRequestRows([{ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1 }], '  Two\'s complement group, Tuesday ', d);
  assert.ok(made.ok, made.error); assert.strictEqual(made.rows[0].event, 'review-request'); assert.strictEqual(made.rows[0].detail, "Two's complement group, Tuesday");
  assert.strictEqual(reviewRequestRows([{ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 3 }], '', d).ok, false, 'locked step');
  assert.strictEqual(reviewRequestRows([{ email: 'zed@s.org', course: 'higher', unit: 'cs', step: 1 }], '', d).ok, false, 'not on the course');
  assert.strictEqual(reviewRequestRows([], '', d).ok, false);
  assert.strictEqual(reviewRequestRows([{ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1 }], 'x'.repeat(301), d).ok, false);
  d.activity.push(Object.assign({ time: '2026-12-02T09:00:00Z' }, made.rows[0]));
  let st = courseView('amy@s.org', 'higher', d)[0].steps[0];
  assert.strictEqual(st.review.open, true); assert.strictEqual(st.review.note, "Two's complement group, Tuesday");
  assert.strictEqual(JSON.stringify(st.review.todo), JSON.stringify([{ title: 'Help video', need: 'watch' }, { title: 'Help sheet', need: 'open' }]), 'assigned items with links, not core or the task');
  assert.strictEqual(courseView('bob@s.org', 'higher', d)[0].steps[0].review, null, 'only for amy');
  assert.strictEqual(myCourses('amy@s.org', d)[0].reviews, 1);
  let r = review('We went over it together', 3); assert.strictEqual(r.ok, false); assert.ok(/Help video, Help sheet/.test(r.error), r.error);
  d.activity.push({ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Help video', event: 'watched' }, { email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Help sheet', event: 'opened' });
  assert.strictEqual(review('too short', 3).ok, false);
  assert.strictEqual(review('We went over it together', 0).ok, false);
  r = review('  We went over   it together with the whiteboard. ', 3); assert.ok(r.ok, r.error);
  assert.strictEqual(JSON.stringify(r.add.Activity.map(a => [a.event, a.detail])), JSON.stringify([['review', 'We went over it together with the whiteboard.'], ['confidence', '3']]));
  d.activity.push(...r.add.Activity.map(a => Object.assign({ time: '2026-12-03T09:00:00Z' }, a)));
  st = courseView('amy@s.org', 'higher', d)[0].steps[0];
  assert.strictEqual(st.review.open, false); assert.strictEqual(st.review.text, 'We went over it together with the whiteboard.'); assert.strictEqual(st.confidence, 3);
  assert.strictEqual(st.review.done, '2026-12-03T09:00:00.000Z');
  assert.strictEqual(review('Another go at the review', 4).ok, false, 'done once');
  const a = adminView(d)[0].students.find(x => x.email === 'amy@s.org');
  assert.strictEqual(a.reviewsOpen, 0); assert.strictEqual(a.units.cs.reviews[0].text, 'We went over it together with the whiteboard.'); assert.strictEqual(a.units.cs.reviews[0].rating, 3);
  assert.strictEqual(a.units.cs.reviews[0].focus, 'Binary');
  // asked again: a fresh review
  d.activity.push({ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Review', event: 'review-request', detail: 'Again', time: '2026-12-04T09:00:00Z' });
  st = courseView('amy@s.org', 'higher', d)[0].steps[0];
  assert.strictEqual(st.review.open, true); assert.strictEqual(st.review.note, 'Again'); assert.strictEqual(st.review.todo.length, 0, 'already opened');
  const hist = adminView(d)[0].students.find(x => x.email === 'amy@s.org').units.cs.reviews;
  assert.strictEqual(JSON.stringify(hist.map(h => [h.note, h.open, h.rating, Boolean(h.text)])), JSON.stringify([["Two's complement group, Tuesday", false, 3, true], ['Again', true, null, false]]), 'history kept');
  assert.strictEqual(adminView(d)[0].students.find(x => x.email === 'amy@s.org').reviewsOpen, 1);
  // Notifications: the open one only (the done one was replaced by asking again)
  let notes = notificationsFor('amy@s.org', d);
  assert.strictEqual(JSON.stringify(notes.map(n => [n.unit, n.step, n.open, n.note, n.focus])), JSON.stringify([['cs', 1, true, 'Again', 'Binary']]));
  assert.strictEqual(openReviewCount('amy@s.org', d), 1); assert.strictEqual(openReviewCount('bob@s.org', d), 0);
  // a done review shows for 30 days
  d.activity.push({ email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Review', event: 'review', detail: 'Second look at it today', time: new Date().toISOString() },
    { email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, item: 'Confidence', event: 'confidence', detail: '4', time: new Date().toISOString() });
  notes = notificationsFor('amy@s.org', d);
  assert.strictEqual(notes.length, 1); assert.strictEqual(notes[0].open, false); assert.strictEqual(notes[0].rating, 4);
  assert.strictEqual(notificationsFor('amy@s.org', d, -1).length, 0, 'older than the window');
}

// Daily support email: low ratings nobody has responded to yet
{
  const now = Date.parse('2026-12-22T18:00:00Z');
  const lessons = [1, 2].map(step => ({ course: 'higher', unit: 'cs', step, type: 'slides', title: 'S' + step, link: 'https://s' + step, focus: step === 1 ? 'Binary' : '' }));
  const d = { access: ['amy', 'bob', 'cat'].map(n => ({ email: n + '@s.org', course: 'higher', units: 'all' })), lessons, checks: [],
    progress: ['amy', 'bob', 'cat'].map(n => ({ email: n + '@s.org', course: 'higher', unit: 'cs', step: 1 })),
    activity: [
      { email: 'amy@s.org', course: 'higher', unit: 'cs', step: 1, event: 'confidence', detail: '1', time: '2026-12-22T10:00:00Z' },
      { email: 'bob@s.org', course: 'higher', unit: 'cs', step: 1, event: 'confidence', detail: '2', time: '2026-12-18T10:00:00Z' },
      { email: 'cat@s.org', course: 'higher', unit: 'cs', step: 1, event: 'confidence', detail: '2', time: '2026-12-18T10:00:00Z' },
      { email: 'cat@s.org', course: 'higher', unit: 'cs', step: 1, event: 'review-request', detail: '', time: '2026-12-19T10:00:00Z' },
      { email: 'amy@s.org', course: 'higher', unit: 'cs', step: 2, event: 'confidence', detail: '4', time: '2026-12-22T10:00:00Z' }] };
  let dg = supportDigest(adminView(d), now);
  assert.strictEqual(dg.students, 2, 'cat has been asked to review');
  assert.strictEqual(JSON.stringify(dg.steps.map(x => [x.unit, x.step, x.focus, x.students.map(y => [y.email, y.rating, y.days])])),
    JSON.stringify([['cs', 1, 'Binary', [['amy@s.org', 1, 0], ['bob@s.org', 2, 4]]]]));
  assert.strictEqual(dg.fresh, 1);
  // cat reviews but is still unsure: waiting again
  d.activity.push({ email: 'cat@s.org', course: 'higher', unit: 'cs', step: 1, event: 'review', detail: 'We went over it', time: '2026-12-20T10:00:00Z' },
    { email: 'cat@s.org', course: 'higher', unit: 'cs', step: 1, event: 'confidence', detail: '2', time: '2026-12-20T10:00:00Z' });
  assert.strictEqual(supportDigest(adminView(d), now).students, 3);
  d.activity = d.activity.filter(r => r.detail !== '1' && r.detail !== '2');
  assert.strictEqual(supportDigest(adminView(d), now).steps.length, 0);
}

// Links to other levels
{
  const L = (course, unit, step, title, extra) => Object.assign({ course, unit, step, type: 'slides', title, link: 'https://' + title }, extra);
  const lessons = [
    L('higher', 'cs', 1, 'HBinary'), L('higher', 'cs', 2, 'HFloat'),
    L('n5', 'cs', 1, 'NIntro'), L('n5', 'cs', 2, 'NBinary', { focus: 'Binary' }), L('n5', 'cs', 2, 'NQuiz', { type: 'quiz' }),
    L('n5', 'cs', 2, 'NPrivate', { kind: 'support' }), L('n5', 'cs', 2, 'NBen', { students: 'ben@s.org' }),
    L('ah', 'sdd', 1, 'APointers')];
  const link = (step, level, to, extra) => Object.assign({ course: 'higher', unit: 'cs', step, level, to_course: to[0], to_unit: to[1], to_step: to[2], title: to[3], link: '', students: '' }, extra);
  const d = { access: [{ email: 'amy@s.org', course: 'higher', units: 'all', groups: 'Crash' }, { email: 'bob@s.org', course: 'higher', units: 'all' }], lessons, checks: [], progress: [], activity: [],
    links: [link(1, 'harder', ['ah', 'sdd', 1, 'APointers']), link(1, 'easier', ['n5', 'cs', 2, 'NBinary']),
      link(1, 'easier', ['bge', '', '', 'BGE binary'], { link: 'https://bge', students: 'crash' }), link(2, 'easier', ['n5', 'cs', 1, 'NIntro'])] };
  const steps = who => courseView(who, 'higher', d)[0].steps;
  let links = steps('amy@s.org')[0].links;
  assert.deepStrictEqual(links.map(l => [l.level, l.course, l.name, l.web]), [['easier', 'n5', 'Binary', false], ['easier', 'bge', 'BGE binary', true], ['harder', 'ah', 'APointers', false]], 'easier first');
  assert.deepStrictEqual(links[0].items.map(i => i.title), ['NBinary', 'NQuiz'], 'main items only, without the other course in Access');
  assert.strictEqual(steps('bob@s.org')[0].links.length, 2, 'the BGE link is only for the Crash group');
  assert.strictEqual(steps('amy@s.org')[1].links, undefined, 'a locked step sends no links');
  assert.strictEqual(canComplete('amy@s.org', 'higher', 'cs', 1, d).error, 'Before you finish this step, open 1 more item.', 'linked items are not required');
  assert.deepStrictEqual(courseView('amy@s.org', 'n5', d), [], 'a link does not give the student the other course');
  // Work in a linked lesson is recorded against the step the student came from, and changes no progress.
  d.checks = [{ course: 'n5', unit: 'cs', step: 2, question: '1010 in denary?', answer: '10' }, { course: 'n5', unit: 'cs', step: 2, question: 'Ben only', answer: '1', students: 'ben@s.org' }];
  const act = (body, who = 'amy@s.org') => {
    const r = handleRequest(who, 'higher', Object.assign({ unit: 'cs', step: 1, link: 'n5/cs/2' }, body), d);
    d.activity.push(...r.add.Activity.map(a => Object.assign({ time: '2026-12-03T09:00:00Z' }, a)));
    return r;
  };
  assert.deepStrictEqual(steps('amy@s.org')[0].links[0].checks, [{ question: '1010 in denary?', answered: false, misses: 0 }], 'no answers sent, and not questions for other students');
  assert.strictEqual(act({ action: 'link-event', item: 'NBinary' }).add.Activity[0].detail, 'easier · n5/cs/2 · Binary');
  assert.strictEqual(act({ action: 'link-event', item: 'NBinary' }).add.Activity.length, 0, 'opened is logged once');
  assert.strictEqual(act({ action: 'link-event', item: 'BGE binary', link: 'bge/web' }).ok, true);
  assert.strictEqual(act({ action: 'link-event', item: 'BGE binary', link: 'bge/web' }, 'bob@s.org').ok, false, 'not a link for Bob');
  assert.strictEqual(act({ action: 'link-event', item: 'NPrivate' }).ok, false);
  assert.strictEqual(act({ action: 'link-event', item: 'NIntro', step: 2, link: 'n5/cs/1' }).ok, false, 'locked step');
  assert.strictEqual(act({ action: 'link-answer', question: '1010 in denary?', answer: '12' }).correct, false);
  assert.strictEqual(act({ action: 'link-answer', question: '1010 in denary?', answer: ' 10 ' }).correct, true);
  assert.strictEqual(act({ action: 'link-answer', question: 'Ben only', answer: '1' }).ok, false);
  const scored = act({ action: 'link-score', item: 'NQuiz', resource: 'twos', score: 7, max: 9, detail: 'x' });
  assert.deepStrictEqual(scored.add.Scores.map(s => [s.course, s.unit, s.step, s.item, s.percent, s.detail]), [['n5', 'cs', 2, 'NQuiz', 78, 'x (linked from higher cs step 1)']]);
  assert.strictEqual(act({ action: 'link-score', item: 'NQuiz', score: 9, max: 4 }).ok, false);
  assert.strictEqual(d.activity.filter(a => a.unit === 'cs' && a.course === 'higher').length, d.activity.length);
  let one = steps('amy@s.org')[0];
  assert.strictEqual(one.state, 'open'); assert.strictEqual(one.todo.open, 1, 'their own step is unchanged');
  assert.deepStrictEqual([one.links[0].items[0].opened, one.links[0].checks[0].answered, one.links[1].items[0].opened], [true, true, true]);
  const seenBy = adminView(d).find(c => c.course === 'higher').students[0].units.cs;
  assert.strictEqual(seenBy.attempts, 0, 'wrong answers in links are counted apart');
  assert.deepStrictEqual(seenBy.linked.map(l => [l.step, l.level, l.course, l.name, l.opened, l.right, l.wrong, l.score]),
    [[1, 'easier', 'n5', 'Binary', 1, 1, 1, '7/9'], [1, 'easier', 'bge', 'BGE binary', 1, 0, 0, '']]);
  // The other course is reordered: the link follows its lesson. If the lesson goes, so does the link.
  lessons.filter(r => r.course === 'n5' && r.step === 2).forEach(r => { r.step = 5; });
  assert.strictEqual(steps('amy@s.org')[0].links[0].step, 5);
  assert.strictEqual(steps('amy@s.org')[0].links[0].items[0].opened, true, 'still ticked after the move');
  assert.strictEqual(builderLinks(d.links, lessons)[1].to_step, 5);
  d.lessons = lessons.filter(r => r.course !== 'ah');
  assert.ok(!steps('amy@s.org')[0].links.some(l => l.level === 'harder'));
  assert.strictEqual(builderLinks(d.links, d.lessons)[0].missing, true);
  assert.deepStrictEqual(linkableSteps(lessons).filter(s => s.course === 'n5'), [{ course: 'n5', unit: 'cs', step: 1, title: 'NIntro', focus: '' }, { course: 'n5', unit: 'cs', step: 5, title: 'NBinary', focus: 'Binary' }]);
  // Saving from the builder
  const own = cleanCourse('higher', lessons.filter(r => r.course === 'higher'), []).lessons;
  const clean = one => cleanLinks('Higher', [one], own);
  const good = clean(link(1, 'harder', ['AH', 'sdd', '1', ' APointers ']));
  assert.ok(good.ok, good.error);
  assert.deepStrictEqual(good.links[0], { course: 'higher', unit: 'cs', step: 1, level: 'harder', to_course: 'ah', to_unit: 'sdd', to_step: 1, title: 'APointers', link: '', students: '' });
  assert.ok(/needs a course/.test(clean(link(1, 'easier', ['', '', '', ''])).error));
  assert.ok(/needs a lesson/.test(clean(link(1, 'easier', ['n5', '', '', ''])).error));
  assert.ok(/https/.test(clean(link(1, 'easier', ['n5', '', '', 'x'], { link: 'javascript:alert(1)' })).error));
  assert.ok(/needs a name/.test(clean(link(1, 'easier', ['n5', '', '', ''], { link: 'https://x' })).error));
  assert.ok(/no items/.test(clean(link(9, 'easier', ['n5', 'cs', 1, 'x'])).error));
}

// Practice pages opened on their own
{
  const d = { access: [{ email: 'amy@s.org', course: 'higher', units: 'all' }], lessons: [], checks: [], progress: [], activity: [] };
  let r = handleRequest('amy@s.org', '', { action: 'practice-score', resource: 'twos', score: 3, max: 9, detail: 'x' }, d);
  assert.ok(r.ok, r.error);
  assert.deepStrictEqual(r.add.Scores, [{ email: 'amy@s.org', course: '', unit: '', step: '', item: 'Practice page', resource: 'twos', score: 3, max: 9, percent: 33, detail: 'x' }]);
  assert.strictEqual(handleRequest('stranger@x.org', '', { action: 'practice-score', resource: 'twos', score: 3, max: 9 }, d).ok, false, 'only students in Access');
  assert.strictEqual(handleRequest('amy@s.org', '', { action: 'practice-score', resource: 'twos', score: 10, max: 9 }, d).ok, false);
  assert.strictEqual(handleRequest('amy@s.org', '', { action: 'practice-score', resource: 'twos', score: 1, max: 0 }, d).ok, false);
}

// Markbook
{
  const d = {
    access: [
      { email: 'Amy@s.org', course: 'higher', units: 'all', groups: 'Set A' }, { email: 'ben@s.org', course: 'higher', units: 'all', groups: 'Set B' },
      { email: 'cat@s.org', course: 'n5', units: 'all' }],
    lessons: [{ course: 'higher', unit: 'cs', step: 1, type: 'slides', title: 'Binary', link: 'https://a', focus: 'Binary' }],
    checks: [], progress: [], activity: [], marks: []
  };
  const task = more => Object.assign({ unit: 'cs', step: 1, source: 'Achieve', task: 'Binary homework', max: '20', date: '2026-12-01', released: false }, more);
  const save = (key, t, marks) => {
    const change = saveMarks('Higher', { key, task: t, marks }, d);
    if (change.ok) {
      change.update.forEach(u => { d.marks[u.index] = u.row; });
      d.marks = d.marks.filter((r, i) => !change.remove.includes(i)).concat(change.append);
    }
    return change;
  };
  const one = mark => [{ email: 'amy@s.org', mark }];
  // Nothing is saved when something is wrong
  assert.match(save('', task(), []).error, /at least one mark/);
  assert.match(save('', task({ task: ' ' }), one('1')).error, /name/);
  assert.match(save('', task({ max: '' }), one('1')).error, /out of/);
  assert.match(save('', task({ max: '0' }), one('0')).error, /out of/);
  assert.match(save('', task(), one('21')).error, /more than 20/);
  assert.match(save('', task(), one('abs')).error, /number/);
  assert.match(save('', task({ unit: 'nope' }), one('1')).error, /unit/);
  assert.match(save('', task(), [{ email: 'cat@s.org', mark: '3' }]).error, /not registered/);
  assert.match(save('', task(), one('1').concat(one('2'))).error, /twice/);
  assert.strictEqual(d.marks.length, 0);
  // A new task: 0 is a mark, blank isn't
  const made = save('', task(), [{ email: 'AMY@s.org', mark: '0' }, { email: 'ben@s.org', mark: ' ' }]);
  assert.ok(made.ok, made.error);
  assert.deepStrictEqual(d.marks, [{ email: 'amy@s.org', mark: 0, course: 'higher', unit: 'cs', step: 1, source: 'Achieve', task: 'Binary homework', max: 20, date: '2026-12-01', released: 'no' }]);
  assert.match(save('', task({ task: 'binary  Homework' }), one('5')).error, /already a task/);
  // Only the marks sent change; the task's details change on every row
  assert.ok(save(made.key, task(), [{ email: 'ben@s.org', mark: '12.5' }]).ok);
  const renamed = save(made.key, task({ task: 'Binary hw', max: '25' }), one('9'));
  assert.deepStrictEqual(d.marks.map(r => [r.email, r.mark, r.max, r.task]), [['amy@s.org', 9, 25, 'Binary hw'], ['ben@s.org', 12.5, 25, 'Binary hw']]);
  assert.match(save(made.key, task(), one('1')).error, /renamed or removed/);
  assert.match(save(renamed.key, task({ task: 'Binary hw', max: '10' }), []).error, /more than 10/, 'marks not sent still have to fit');
  // Students see nothing until it is released, then only their own
  assert.deepStrictEqual(myMarks('amy@s.org', d), []);
  assert.ok(save(renamed.key, task({ task: 'Binary hw', max: '25', released: true }), []).ok);
  assert.deepStrictEqual(myMarks('Amy@s.org', d), [{ id: 'cs|achieve|binary hw', course: 'higher', unit: 'cs', source: 'Achieve', task: 'Binary hw', mark: 9, max: 25, percent: 36, date: '2026-12-01', hidden: false }]);
  assert.deepStrictEqual(myMarks('cat@s.org', d), []);
  assert.deepStrictEqual(myMarks('amy@s.org', { access: [], marks: d.marks }), [], 'not once they leave the course');
  // The teacher's pages
  const view = marksView('higher', d);
  assert.deepStrictEqual(view.students.map(s => s.email), ['amy@s.org', 'ben@s.org']);
  assert.deepStrictEqual([view.units, view.tasks.length, view.tasks[0].released, view.tasks[0].marks], [['cs'], 1, true, { 'amy@s.org': 9, 'ben@s.org': 12.5 }]);
  assert.deepStrictEqual(marksView('n5', d).tasks, []);
  d.scores = [['higher', 40, 1], ['higher', 90, 2], ['higher', 70, 3], ['n5', 100, 4]].map(([course, score, day]) => ({ email: 'amy@s.org', course, unit: 'cs', step: 1, item: 'Quiz', resource: 'twos', score, max: 100, time: `2026-12-0${day}T10:00:00Z` }));
  const amySeen = adminView(d).find(c => c.course === 'higher').students[0];
  assert.strictEqual(amySeen.marks[0].percent, 36);
  assert.deepStrictEqual(amySeen.practice.map(p => [p.tries, p.best, p.latest]), [[3, 90, 70]]);
  // A row typed into the sheet with no usable mark is left alone and never sent
  d.marks.push(Object.assign({}, d.marks[0], { email: 'ben@s.org', task: 'Prelim', mark: '' }));
  assert.strictEqual(myMarks('ben@s.org', d).length, 1);
  // Clearing marks removes rows, but not the last one; that is what deleting is for
  assert.ok(save(renamed.key, task({ task: 'Binary hw', max: '25' }), one('')).ok);
  assert.deepStrictEqual(d.marks.map(r => r.email), ['ben@s.org', 'ben@s.org']);
  assert.match(save(renamed.key, task({ task: 'Binary hw', max: '25' }), [{ email: 'ben@s.org', mark: '' }]).error, /Delete task/);
  assert.deepStrictEqual(taskRows('higher', renamed.key, d.marks), [0]);
}

// Reflections after a check test
{
  const about = { course: 'higher', unit: 'cs', source: 'Check test', task: 'CS test' };
  const row = (email, more) => Object.assign({ email, mark: 5, max: 10, date: '2026-12-01', released: 'yes' }, about, more);
  const d = {
    access: [{ email: 'amy@s.org', course: 'higher' }, { email: 'ben@s.org', course: 'higher' }], lessons: [], progress: [], reflections: [],
    checkTests: [Object.assign({ topics: 'Binary | 6 | two\'s complement | floats\n\nSecurity', questions: '1a | binary\n2', revision: '' }, about)],
    marks: [row('Amy@s.org'), row('amy@s.org', { source: 'Achieve', task: 'Homework' }), row('amy@s.org', { task: 'Hidden', released: 'no' }), row('ben@s.org')]
  };
  // What the teacher says is in the test
  const setup = checkTestSetup(d.checkTests[0]);
  assert.deepStrictEqual(setup.topics, [{ name: 'Binary', marks: 6, about: 'two\'s complement | floats' }, { name: 'Security', marks: null, about: '' }]);
  assert.deepStrictEqual([setup.questions, setup.errors, setup.revision.length], [[{ q: '1a', topic: 'Binary' }, { q: '2', topic: '' }], [], 5]);
  assert.match(cleanCheckTest(about, { topics: 'SQL', questions: '1 | HTML' }).error, /HTML/);
  assert.match(cleanCheckTest(about, { topics: 'SQL | lots' }).error, /number/);
  assert.match(cleanCheckTest(about, { questions: '1\n1' }).error, /of its own/);
  assert.ok(cleanCheckTest(about, {}).ok, 'all optional');
  assert.deepStrictEqual(checkTestSetup(null).topics, []);
  // Who is asked
  const marks = () => myMarks('amy@s.org', d);
  assert.deepStrictEqual(marks().map(m => [m.task, 'key' in m, m.reflection]), [['CS test', true, null], ['Homework', false, undefined]], 'only shown check tests');
  assert.strictEqual(marks()[0].setup.topics.length, 2);
  assert.strictEqual(reflectionsToDo(marks()), 1);
  assert.strictEqual(reflectionsToDo(null), 0, 'marks that could not be read');
  const key = marks()[0].key;
  const good = {
    predicted: '7', started: 'the night before', did: ['re-read my notes', 4], topics: [{ name: 'Binary', before: 'G', now: 'R' }, { name: 'Security', before: 'A', now: 'A' }],
    lost: [{ q: '1a', topic: 'Binary', marks: '3', code: 'K', fix: 'Flip the bits' }, { q: '2', marks: '1.5', code: 'V' }, { q: '3' }], plan: [{ what: 'Convert 5 numbers', when: '2126-12-30' }, {}], chat: 'yes', extra: 'x'
  };
  const make = (more, finish = true) => reflectionRow('Amy@s.org', 'Higher', { key, finish, answers: Object.assign({}, good, more) }, marks());
  assert.match(reflectionRow('amy@s.org', 'higher', { key: key.replace('cs test', 'hidden'), answers: good }, marks()).error, /isn't showing/);
  [[{ predicted: '' }, /Section 1/], [{ predicted: '11' }, /out of 10/], [{ started: 'never' }, /Section 2/], [{ topics: [] }, /rate Binary/], [{ lost: [{ q: '1a', marks: '2' }] }, /question 1a/],
    [{ plan: [] }, /Section 5/], [{ plan: [{ what: 'revise', when: '2126-12-30' }] }, /exactly/], [{ plan: [{ what: 'Convert 5 numbers' }] }, /date/]].forEach(([more, error]) => assert.match(make(more).error, error));
  assert.strictEqual(make({ plan: [], predicted: '' }, false).row.status, 'started', 'work in progress can have gaps');
  const made = make();
  assert.ok(made.ok, made.error);
  assert.deepStrictEqual([made.row.status, made.row.action_plan, made.row.chat], ['done', 'Convert 5 numbers · 2126-12-30', 'yes']);
  const answers = JSON.parse(made.row.answers);
  assert.deepStrictEqual([answers.did, answers.lost.length, answers.plan.length, 'extra' in answers], [['re-read my notes'], 2, 1, false]);
  assert.deepStrictEqual(lostTotals(answers), { total: 4.5, codes: { K: 3, V: 1.5 }, topics: { Binary: 3 } });
  assert.deepStrictEqual(cleanReflection(null), cleanReflection({ lost: 'x', plan: [null], topics: 3, retest: 'soon' }));
  // Started, then done
  d.reflections = [Object.assign({ time: new Date() }, make({ plan: [] }, false).row)];
  assert.deepStrictEqual([reflectionsToDo(marks()), reflectionNotices(marks())[0].started], [1, true]);
  d.reflections = [Object.assign({ time: new Date() }, made.row)];
  assert.deepStrictEqual([reflectionsToDo(marks()), reflectionsToDo(myMarks('ben@s.org', d))], [0, 1], "nobody sees another student's");
  assert.match(make({ plan: [] }, false).error, /Section 5/, 'a finished one stays complete');
  const mail = reflectionEmail(Object.assign(marks()[0], { task: '<b>CS</b>' }), 'Higher', 'https://x/my.html');
  assert.ok(['7 / 10', 'the night before', 'Red now', 'Flip the bits', 'Knowledge 3, Vague 1.5', '30/12/2126'].every(t => mail.text.includes(t) && mail.html.includes(t)), 'the student gets every section');
  assert.ok(!mail.html.includes('<b>CS</b>'), 'what people typed is escaped');
  assert.deepStrictEqual(reflectionNotices(marks()).map(n => [n.open, n.plan]), [[false, ['Convert 5 numbers']]]);
  // The teacher's pages
  const tasks = marksView('higher', d).tasks;
  const test = tasks.find(t => t.key === key);
  assert.deepStrictEqual([Object.keys(test.reflections), test.setup.questions], [['amy@s.org'], '1a | binary\n2']);
  assert.strictEqual(tasks.find(t => t.source === 'Achieve').reflections, undefined);
  // Teachers are only sent sections 5 and 6
  [marksView('higher', d).tasks, adminView(d)].forEach(seen => {
    const sent = JSON.stringify(seen);
    assert.ok(sent.includes('Convert 5 numbers') && !/Flip the bits|the night before|re-read my notes|predicted|"lost"|"before"/.test(sent), 'sections 1 to 4 stay private');
  });
  assert.deepStrictEqual(adminView(d)[0].students.map(s => s.marks.filter(m => m.task === 'CS test').map(m => m.reflection && m.reflection.answers.chat)), [['yes'], [null]]);
  // On an action's date the student is asked about it
  const action = { what: 'Convert 5 numbers', when: '2126-12-30' };
  const change = (request, today) => reflectionRow('amy@s.org', 'higher', Object.assign({ key }, request), marks(), today);
  const review = Object.assign({ did: 'I converted all five', question: 'What about -128?', done: true }, action);
  assert.deepStrictEqual([dueActions(marks()[0].reflection, '2026-12-29').length, dueActions(marks()[0].reflection, '2126-12-30').length], [0, 1]);
  assert.match(change({ review }, '2026-12-29').error, /not come yet/);
  assert.match(change({ review: Object.assign({}, review, { did: 'yes' }) }, '2126-12-30').error, /sentence/);
  assert.match(change({ review: Object.assign({}, review, { what: 'Other' }) }, '2126-12-30').error, /changed/);
  assert.strictEqual(JSON.parse(change({ tick: Object.assign({ done: true }, action) }).row.answers).plan[0].done, true);
  const before = Date.now() - 1000;
  const sent = change({ review }, '2126-12-30');
  assert.ok(sent.ok, sent.error);
  assert.strictEqual(sent.row.questions, 'Convert 5 numbers: What about -128?');
  d.reflections = [Object.assign({ time: new Date() }, sent.row)];
  assert.deepStrictEqual([marks()[0].reflection.answers.plan[0].done, dueActions(marks()[0].reflection, '2027-01-30').length], [true, 0]);
  assert.match(change({ review }, '2126-12-30').error, /already/);
  assert.strictEqual(JSON.parse(make().row.answers).reviews.length, 1, 'saving the sheet from an old page keeps reviews');
  assert.ok(JSON.stringify(marksView('higher', d).tasks).includes('What about -128?'), 'the teacher gets the question');
  assert.deepStrictEqual(reflectionNotices(marks()).map(n => [n.kind, n.open]), [['action', false], ['reflection', false]]);
  assert.deepStrictEqual([reflectionQuestions(d.reflections, before).map(q => [q.email, q.question]), reflectionQuestions(d.reflections, Date.now() + 1000)], [[['amy@s.org', 'What about -128?']], []]);
  // The teacher replies, and the student says if it helped
  const send = note => { const made = reflectionReply('higher', Object.assign({ email: 'Amy@s.org', key, note }, action), d.reflections); if (made.ok) d.reflections[made.index] = made.row; return made; };
  const thread = () => marks()[0].reflection.answers.reviews[0];
  const answer = more => { const made = change({ answer: Object.assign({ asked: (thread().replies.slice(-1)[0] || {}).asked, text: 'The number line made sense', rating: 2 }, action, more) }); if (made.ok) d.reflections = [Object.assign({ time: new Date() }, made.row)]; return made; };
  assert.match(answer().error, /already/, 'nothing to answer yet');
  assert.match(send(' ').error, /Write a reply/);
  const wrote = d.reflections[0].time;
  assert.ok(send('It is 10000000').ok);
  assert.strictEqual(d.reflections[0].time, wrote, 'a reply does not change when the student wrote it');
  assert.match(send('Again').error, /already has a reply/);
  assert.deepStrictEqual([questionState(thread()), reflectionsToDo(marks()), reflectionNotices(marks())[0].kind, reflectionNotices(marks())[0].open, reflectionQuestions(d.reflections, before).length], ['student', 1, 'reply', true, 0]);
  assert.match(answer({ text: 'ok' }).error, /sentence/);
  assert.match(answer({ rating: 9 }).error, /confident/);
  assert.match(answer({ asked: '2020-01-01T00:00:00.000Z' }).error, /already/);
  assert.ok(answer().ok);
  assert.deepStrictEqual([questionState(thread()), reflectionsToDo(marks()), reflectionQuestions(d.reflections, before)[0].still, d.reflections[0].questions], ['teacher', 0, 'The number line made sense', 'Convert 5 numbers: What about -128? (still unsure)']);
  assert.ok(send('Try this one').ok);
  assert.strictEqual(JSON.parse(make().row.answers).reviews[0].replies.length, 2, 'an old page keeps the replies');
  assert.ok(answer({ rating: 3 }).ok);
  assert.deepStrictEqual([questionState(thread()), thread().replies.length, reflectionQuestions(d.reflections, before).length], ['settled', 2, 0]);
  assert.match(reflectionReply('higher', Object.assign({ email: 'ben@s.org', key, note: 'x' }, action), d.reflections).error, /Reload/);
  d.reflections = [Object.assign({ time: new Date() }, make({ plan: [{ what: 'Convert 5 numbers', when: '2027-01-05' }] }).row)];
  assert.strictEqual(dueActions(marks()[0].reflection, '2027-01-05').length, 1, 'a new date is asked about again');
  d.reflections[0].answers = JSON.stringify(Object.assign(JSON.parse(d.reflections[0].answers), { reviews: [] }));
  d.reflections[0].time = '2020-01-01T00:00:00Z';
  assert.strictEqual(reflectionNotices(marks()).length, 0, 'done long ago');
  // Hiding a mark once there is nothing left to do for it
  const only = () => marks()[0];
  const hide = hidden => hideMark('higher', { id: only().id, hidden }, marks());
  const setPlan = plan => { d.reflections[0].answers = JSON.stringify(Object.assign(JSON.parse(d.reflections[0].answers), { plan, reviews: [] })); };
  setPlan([{ what: 'Later', when: '2099-01-05', done: false }]);
  assert.match(hide(true).error, /action plan first/);
  assert.strictEqual(hide(false).ok, true, 'showing it again is always fine');
  setPlan([{ what: 'Later', when: '2099-01-05', done: true }]);
  assert.strictEqual(hide(true).hidden, 'yes');
  assert.strictEqual(markFinished(only(), '2099-01-05'), false, 'its review date brings it back');
  assert.match(hideMark('higher', { id: 'someone else', hidden: true }, marks()).error, /Reload/);
  assert.strictEqual(markFinished({ source: 'Achieve' }), true, 'other marks have no plan to finish');
  d.reflections[0].answers = 'edited by hand';
  assert.strictEqual(marks()[0].reflection, null);
}

// Quizzes on the site, and Edpuzzle on or off
{
  const text = 'Which is 101?\n- 3\n* 5\n> Add 4 + 0 + 1\n\nPick the logic gates\n* AND\n* OR\n- PLUS\n\nWrite 5 in 8 bits\n= 00000101 | 0000 0101 ';
  const parsed = parseQuiz(text);
  assert.deepStrictEqual(parsed.errors, []);
  assert.deepStrictEqual(parsed.questions[1], { question: 'Pick the logic gates', options: 'AND\nOR\nPLUS', answer: 'AND\nOR', feedback: '' });
  assert.deepStrictEqual(parseQuiz(quizText(parsed.questions)).questions, parsed.questions, 'text and rows convert both ways');
  assert.deepStrictEqual(parseQuiz('Q?\n- a\n- b\n\nNo answer\n\n* a\n* b\n\nQ\n* a').errors.length, 4);
  const quizzes = parsed.questions.map(q => ({ course: 'c', quiz: 'My Quiz', ...q }));
  assert.strictEqual(quizzesFor('c', [{ course: 'c', quiz: 'x', question: 'q', options: 'a|b', answer: 'z' }]).size, 0, 'a right answer must be one of the choices');
  assert.deepStrictEqual(quizzesFor('c', [{ course: 'c', quiz: 'x', question: 'q', options: 'a || b\na && b', answer: 'a || b' }]).get('x')[0].answers, ['a || b'], 'a choice can contain |');

  const d = {
    access: [{ email: 'amy@s.org', course: 'c', units: 'all' }],
    lessons: [{ course: 'c', unit: 'u', step: 1, type: 'quiz', title: 'My quiz', link: 'https://edpuzzle.com/quiz/1' }, { course: 'c', unit: 'u', step: 2, type: 'quiz', title: 'Later', link: '' }],
    quizzes: quizzes.concat({ course: 'c', quiz: 'Later', question: 'secret', options: '', answer: 'x' }), progress: [], activity: []
  };
  let view = courseView('amy@s.org', 'c', d)[0].steps;
  assert.deepStrictEqual([view[0].items[0].link, view[0].items[0].need, view[0].ready, view[0].todo.quiz], ['', 'quiz', false, 1]);
  assert.deepStrictEqual(view[0].items[0].quiz.map(q => q.many), [false, true, false]);
  assert.ok(!/00000101|Add 4/.test(JSON.stringify(view)), 'answers and hints are not sent before marking');
  assert.ok(!/secret/.test(JSON.stringify(view)), 'nor questions in locked steps');
  assert.ok(/do 1 more quiz/.test(canComplete('amy@s.org', 'c', 'u', 1, d).error));

  const ask = list => handleRequest('amy@s.org', 'c', { action: 'quiz', unit: 'u', step: 1, item: 'My quiz', answers: list.map((a, i) => ({ question: parsed.questions[i].question, answer: a })) }, d);
  let r = ask(['5', ['AND'], '0000 0101']);
  assert.deepStrictEqual([r.ok, r.quiz.score, r.quiz.max, r.quiz.results.map(x => x.correct)], [true, 2, 3, [true, false, true]]);
  assert.deepStrictEqual([r.add.Scores[0].percent, r.add.Scores[0].detail, r.add.Activity[0].event, r.add.Activity[0].detail], [67, 'Wrong: Q2: AND', 'quiz', '2/3']);
  d.activity.push(...r.add.Activity);
  assert.strictEqual(ask(['5', ['OR', 'AND'], '101']).quiz.score, 2, 'order of ticks does not matter; 101 is not 8 bits');
  r = ask(['5', ['OR', 'AND'], '00000101']);
  d.activity.push(...r.add.Activity);
  view = courseView('amy@s.org', 'c', d)[0].steps;
  assert.deepStrictEqual(view[0].items[0].tries, { count: 2, best: 3, latest: 3, max: 3 });
  assert.ok(canComplete('amy@s.org', 'c', 'u', 1, d).ok);
  assert.ok(/changed/.test(ask(['5']).error));
  assert.ok(/Finish the earlier/.test(handleRequest('amy@s.org', 'c', { action: 'quiz', unit: 'u', step: 2, item: 'Later', answers: [] }, d).error));

  assert.strictEqual(usesEdpuzzle([]), true);
  assert.strictEqual(usesEdpuzzle([{ setting: 'Edpuzzle', value: 'No' }]), false);
  const ed = [
    { course: 'c', type: 'video', title: 'V', link: 'https://edpuzzle.com/media/1', backup_link: 'https://youtu.be/aaaaaaaaaaa' },
    { course: 'c', type: 'video', title: 'W', link: 'https://edpuzzle.com/media/2' },
    { course: 'c', type: 'quiz', title: 'my quiz', link: 'https://edpuzzle.com/quiz/3' },
    { course: 'c', type: 'slides', title: 'S', link: 'https://a', backup_link: 'https://b' }];
  assert.strictEqual(schoolLessons(ed, true, quizzes), ed);
  assert.deepStrictEqual(schoolLessons(ed, false, quizzes).map(l => [l.title, l.link]), [['V', 'https://youtu.be/aaaaaaaaaaa'], ['my quiz', ''], ['S', 'https://a']]);

  const row = { unit: 'u', step: 1, type: 'quiz', title: 'My quiz', link: '' };
  assert.ok(/needs a link or some questions/.test(cleanCourse('c', [row], []).error));
  assert.ok(cleanCourse('c', [row], [], quizzes).ok);
  assert.ok(/can't be an Edpuzzle/.test(cleanCourse('c', [{ ...row, link: 'https://a', backup_link: 'https://edpuzzle.com/media/1' }], []).error));
  assert.strictEqual(cleanQuizzes('c', quizzes, [row]).quizzes.length, 3);
  assert.ok(!cleanQuizzes('c', [{ quiz: 'My quiz', question: 'q', answer: '' }], [row]).ok);
  assert.strictEqual(cleanQuizzes('c', [{ quiz: 'Old name', question: 'q', answer: '' }], [row]).quizzes.length, 1, 'questions of a renamed quiz are kept');
}

// Only people in Access (with a course) or Admins may use the site, and every page loads the gate.
{
  const admins = [{ email: 'Head@school.org' }, { email: '' }];
  assert.ok(isRegistered('amy@school.org', data.access, admins));
  assert.ok(isRegistered('head@school.org', data.access, admins), 'a teacher who is only in Admins');
  assert.ok(!isRegistered('nobody@school.org', data.access, admins));
  assert.ok(!isRegistered('new@school.org', [{ email: 'new@school.org', course: '' }], admins), 'a row with no course');
  assert.ok(!isRegistered('', [{ email: '', course: 'higher' }], admins), 'blank rows let nobody in');

  const fs = require('fs');
  const root = path.join(__dirname, '..');
  const pages = fs.readdirSync(root, { recursive: true }).map(String)
    .filter(f => f.endsWith('.html') && !/^(\.git|node_modules)|courses.notes./.test(f));
  assert.ok(pages.length > 10);
  pages.forEach(f => assert.match(fs.readFileSync(path.join(root, f), 'utf8'), /<script src="[./]*assets\/js\/gate\.js"><\/script>[\s\S]*<\/head>/, f + ' needs gate.js in its <head>'));
  const open = pages.filter(f => /<html[^>]*\sdata-open-page[\s>]/.test(fs.readFileSync(path.join(root, f), 'utf8'))).map(f => f.replace(/\\/g, '/')).sort();
  assert.deepStrictEqual(open, ['bitmap', 'floatingpoint', 'htmlcss', '', 'p2pc', 'php', 'sql', 'twos'].map(d => path.posix.join(d, 'index.html')), 'only the practice resources are open to everyone');
}

// Progress report for one student between two dates
{
  const act = (email, step, item, event, detail, time) => ({ email, course: 'c', unit: 'u', step, item, event, detail, time });
  const mark = (task, about) => ({ email: 'amy@s.org', course: 'c', unit: 'u', step: 1, source: 'Achieve', task, mark: 9, max: 10, date: '2026-12-05', released: 'yes', ...about });
  const d = {
    access: [{ email: 'Amy@s.org', course: 'c', units: 'all', groups: 'Set B' }, { email: 'ben@s.org', course: 'c', units: 'all' }],
    lessons: [1, 2, 3, 4].map(step => ({ course: 'c', unit: 'u', step, type: 'slides', title: 'Lesson ' + step, link: 'https://a', focus: step === 1 ? 'Binary' : '' })),
    checks: [{ course: 'c', unit: 'u', step: 1, question: 'Write 5', answer: '00000101 | 0000 0101 | five' }, { course: 'c', unit: 'u', step: 2, question: 'Secret', answer: 'xyz' },
      { course: 'n5', unit: 'cs', step: 1, question: 'Easy', answer: '10' }],
    progress: [
      { email: 'amy@s.org', course: 'c', unit: 'u', step: 1, completed: new Date('2026-12-01T00:00:00Z') }, // midnight on the first day
      { email: 'amy@s.org', course: 'c', unit: 'u', step: 3, completed: '2026-11-30T23:59:00Z' },
      { email: 'ben@s.org', course: 'c', unit: 'u', step: 2, completed: '2026-12-05T10:00:00Z' }],
    activity: [
      act('amy@s.org', 1, 'Write 5', 'attempt', 11, '2026-12-01T10:00:00Z'),
      act('amy@s.org', 1, 'Write 5', 'answered', 101, '2026-12-01T10:01:00Z'), // Sheets turned 00000101 into a number
      act('amy@s.org', 2, 'Secret', 'attempt', 'abc', '2026-12-10T23:30:00Z'), // late on the last day
      act('amy@s.org', 2, 'Easy', 'link-answered', 'easier · n5/cs/1 · Binary · 10', '2026-12-04T10:00:00Z'),
      act('amy@s.org', 2, 'Page', 'link-score', 'easier · n5/cs/1 · Binary · 7/10', '2026-12-04T11:00:00Z'),
      act('amy@s.org', 1, 'Confidence', 'confidence', '1', '2026-12-02T10:00:00Z'),
      act('amy@s.org', 1, 'Review', 'review-request', 'Worked in a group', '2026-12-03T10:00:00Z'),
      act('amy@s.org', 1, 'Review', 'review', 'It helped a lot', '2026-12-04T10:00:00Z'),
      act('amy@s.org', 1, 'Confidence', 'confidence', '3', '2026-12-04T10:00:00Z'),
      act('amy@s.org', 3, 'Confidence', 'confidence', '4', '2026-12-11T10:00:00Z'),
      act('ben@s.org', 1, 'Write 5', 'attempt', 'ben typed this', '2026-12-02T10:00:00Z')],
    scores: [{ email: 'amy@s.org', course: 'c', unit: 'u', step: 1, item: 'Quiz', resource: 'quiz', score: 1, max: 2, time: '2026-12-02T10:00:00Z' },
      { email: 'amy@s.org', course: '', unit: '', step: '', item: 'Practice page', resource: 'twos', score: 3, max: 3, time: '2026-12-02T10:00:00Z' }],
    marks: [mark('Marked later', { date: '2026-12-20' }), mark('Whole unit', { step: '', mark: 2, released: 'no' }), mark('Too early', { step: 3, date: '2026-11-20' }), mark('No date', { step: '', date: '' }), mark('Bens', { email: 'ben@s.org' })]
  };
  const make = about => studentReport({ email: 'amy@s.org', course: 'c', from: '2026-12-01', to: '2026-12-10', ...about }, d);
  const { report } = make();
  const [one, two, ...rest] = report.units[0].steps;
  assert.deepStrictEqual([one.step, one.name, one.inRange, two.step, two.name, two.inRange, rest.length], [1, 'Binary', true, 2, 'Lesson 2', false, 0], 'dates include both ends; quiet steps are left out');
  assert.deepStrictEqual(one.checks[0].tries.map(t => [t.answer, t.right]), [['11', false], ['00000101', true]], 'lost zeros are put back for a right answer');
  assert.strictEqual(one.checks[0].correct, '00000101 or five');
  assert.deepStrictEqual([two.checks[0].solved, two.checks[0].correct], [false, ''], 'no answer until they have got it right');
  assert.deepStrictEqual([two.checks[1].from, two.checks[1].tries[0].answer, two.checks[1].correct], [{ course: 'n5', name: 'Binary' }, '10', '10']);
  assert.deepStrictEqual([two.scores[0].best, one.scores[0].best, report.scores[0].best], [70, 50, 100]);
  assert.deepStrictEqual(one.ratings.map(r => r.rating), [1, 3]);
  assert.deepStrictEqual(one.reviews, [{ note: 'Worked in a group', asked: '2026-12-03T10:00:00.000Z', text: 'It helped a lot', done: '2026-12-04T10:00:00.000Z' }]);
  assert.strictEqual(make({ to: '2026-12-03' }).report.units[0].steps[0].reviews[0].text, '', 'a review written after the last date is not shown');
  assert.deepStrictEqual([one.marks.map(m => m.task), report.marks.map(m => [m.task, m.released]), report.undated], [['Marked later'], [['Whole unit', false]], 1]);
  assert.deepStrictEqual([report.progress, report.todo], [{ done: 2, total: 4 }, [{ unit: 'u', left: ['Lesson 2', 'Lesson 4'] }]]);
  assert.ok(!/ben|Bens/.test(JSON.stringify(report)), 'nothing about anyone else');
  assert.deepStrictEqual(reportHighlights(report), { strengths: [{ unit: 'u', step: 1, name: 'Binary', percent: 70, rating: 3 }], focus: [{ unit: 'u', step: 0, name: 'Whole unit', percent: 20, rating: null }] });
  assert.ok(!make({ from: '2026-12-11' }).ok && !make({ to: '' }).ok && !make({ email: 'zed@s.org' }).ok);
}

const higher = require(path.join(__dirname, '..', 'courses', 'data', 'higher.json'));
const rows = lessonRows(higher, 'https://example.org/site');
const cs = rows.filter(r => r.unit === 'cs');
assert.deepStrictEqual(cs.slice(0, 4).map(r => [r.step, r.type]), [[1, 'slides'], [2, 'slides'], [2, 'notes'], [2, 'practice']]);
assert.strictEqual(cs[3].link, 'https://example.org/site/twos/');
assert.ok(rows.every(r => r.link && r.title && r.step >= 1), 'every row has a link, title and step');

/* ── Pass marks ── */
{
  const L = (step, type, title, more) => Object.assign({ course: 'higher', unit: 'cs', step, section: '', type, title, link: type === 'quiz' ? '' : 'https://' + title }, more);
  const make = more => Object.assign({ access: [{ email: 'b@s.org', course: 'higher', units: 'cs' }], progress: [], activity: [], checks: [], badges: [], marks: [], links: [],
    lessons: [L(1, 'slides', 'S1'), L(1, 'quiz', 'Q1'), L(2, 'slides', 'S2')], passMarks: { 'higher|cs': 80 },
    quizzes: Array.from({ length: 5 }, (_, i) => ({ course: 'higher', quiz: 'Q1', question: `Q1 ${i}`, options: '', answer: 'yes', feedback: '' })) }, more);
  const ask = (d, request) => {
    const r = handleRequest('b@s.org', 'higher', Object.assign({ unit: 'cs', step: 1 }, request), d);
    d.progress.push(...r.add.Progress); d.activity.push(...r.add.Activity); d.badges.push(...r.add.Badges);
    return r;
  };
  const quiz = (d, right) => ask(d, { action: 'quiz', item: 'Q1', answers: Array.from({ length: 5 }, (_, i) => ({ question: `Q1 ${i}`, answer: i < right ? 'yes' : 'no' })) });
  const open = (d, item) => ask(d, { action: 'event', item, event: 'opened' });
  const finish = d => ask(d, { action: 'complete' });
  const item = (d, title) => courseView('b@s.org', 'higher', d)[0].steps[0].items.find(i => i.title === title);

  // 80% finishes the step; less doesn't, and needs the slides opened again before the next try.
  let d = make(); open(d, 'S1');
  assert.ok(quiz(d, 3).ok);
  assert.match(finish(d).error, /get 80% or more in 1 more quiz/);
  assert.deepStrictEqual(item(d, 'Q1').support, ['S1'], 'with no support items, the main ones count');
  assert.match(quiz(d, 5).error, /Before you try again, open S1/);
  assert.strictEqual(open(d, 'S1').add.Activity[0].event, 'revisited');
  assert.strictEqual(open(d, 'S1').add.Activity.length, 0, 'only written when it lets them try again');
  assert.ok(quiz(d, 4).ok); assert.ok(item(d, 'Q1').passed);
  assert.ok(quiz(d, 1).ok, 'practising after passing needs no support'); assert.ok(item(d, 'Q1').passed, 'the best try counts');
  assert.ok(finish(d).ok);

  // Support items come before the slides, and easier lessons count too.
  d = make(); d.lessons.push(L(1, 'video', 'Help', { kind: 'support' }), { course: 'n5', unit: 'cs', step: 1, type: 'slides', title: 'N5 binary', link: 'https://n5' });
  d.links.push({ course: 'higher', unit: 'cs', step: 1, level: 'easier', to_course: 'n5', to_unit: 'cs', to_step: 1, title: 'N5 binary' });
  open(d, 'S1'); quiz(d, 0);
  assert.deepStrictEqual(item(d, 'Q1').support, ['Help', 'N5 binary']);
  open(d, 'S1'); assert.ok(!quiz(d, 5).ok, 'the slides are not enough when there is support');
  open(d, 'Help'); assert.ok(quiz(d, 0).ok);
  ask(d, { action: 'link-event', link: 'n5/cs/1', item: 'N5 binary' }); assert.ok(quiz(d, 0).ok);
  assert.strictEqual(ask(d, { action: 'link-event', link: 'n5/cs/1', item: 'N5 binary' }).add.Activity[0].event, 'revisited');
  assert.ok(quiz(d, 5).ok);

  // A step with nothing to open never blocks another try. Units without a mark, and finished steps, are as before.
  d = make(); d.lessons = [L(1, 'quiz', 'Q1')]; quiz(d, 0); assert.ok(quiz(d, 1).ok);
  d = make({ passMarks: {} }); open(d, 'S1'); quiz(d, 0); assert.ok(quiz(d, 0).ok); assert.ok(finish(d).ok);
  assert.strictEqual(item(d, 'Q1').mark, undefined);
  d.passMarks = { 'higher|cs': 80 }; assert.strictEqual(courseView('b@s.org', 'higher', d)[0].steps[0].state, 'done'); assert.ok(quiz(d, 0).ok); assert.ok(quiz(d, 0).ok);

  // Two tries below the mark puts a student on the teacher's list; letting them through takes them off it.
  d = make(); open(d, 'S1'); quiz(d, 2);
  assert.ok(letThroughRows(['b@s.org'], 'higher', 'cs', 1, d).ok);
  assert.deepStrictEqual(stuckGroups(adminView(d)), [], 'not after one try');
  open(d, 'S1'); quiz(d, 3);
  let digest = supportDigest(adminView(d));
  assert.strictEqual(digest.stuckStudents, 1); assert.strictEqual(digest.steps.length, 0);
  assert.deepStrictEqual(digest.stuck[0].students[0].quizzes, [{ title: 'Q1', best: 3, max: 5, count: 2 }]);
  assert.ok(!letThroughRows([], 'higher', 'cs', 1, d).ok); assert.ok(!letThroughRows(['x@s.org'], 'higher', 'cs', 1, d).ok);
  d.activity.push(...letThroughRows(['B@s.org'], 'higher', 'cs', 1, d).rows);
  assert.ok(!letThroughRows(['b@s.org'], 'higher', 'cs', 1, d).ok, 'not twice');
  assert.deepStrictEqual(stuckGroups(adminView(d)), []); assert.deepStrictEqual(item(d, 'Q1').support, []);
  assert.ok(finish(d).ok);

  // Settings and the course builder.
  assert.deepStrictEqual(passMarks([{ setting: 'Pass_mark higher/cs', value: 0.8 }, { setting: 'pass_mark n5/wdd', value: '70%' }, { setting: 'pass_mark n5/cs', value: '' }, { setting: 'badge_mark', value: 80 }]), { 'higher|cs': 80, 'n5|wdd': 70 });
  assert.deepStrictEqual(coursePassMarks('Higher', { 'higher|cs': 80, 'n5|wdd': 70 }), { cs: 80 });
  assert.deepStrictEqual(cleanPassMarks({ cs: ' 80% ', sdd: '', gone: '50' }, [{ unit: 'cs' }, { unit: 'sdd' }]), { ok: true, marks: { cs: 80 } });
  ['0', '101', '7.5', 'high'].forEach(v => assert.ok(!cleanPassMarks({ cs: v }, [{ unit: 'cs' }]).ok, v));

  // A file of quizzes.
  const file = parseQuizFile('Notes\n\n# CS step 3: Floating point quiz\n@ https://docs/x\n\nPick -64\n- 64\n* -64\n\n# cs step 4: Range quiz\nTyped?\n= yes');
  assert.deepStrictEqual(file.errors, []);
  assert.deepStrictEqual(file.quizzes.map(q => [q.unit, q.step, q.title, q.slides]), [['cs', 3, 'Floating point quiz', 'https://docs/x'], ['cs', 4, 'Range quiz', '']]);
  assert.strictEqual(parseQuiz(file.quizzes[0].text).questions[0].answer, '-64');
  assert.ok(parseQuizFile('hello').errors.length); assert.ok(parseQuizFile('# cs step 1: Empty').errors.length); assert.ok(parseQuizFile('# cs step 1: Bad\nQ?\n- a\n- b').errors.length);
}

// Show what you know: unlocks a unit up to and including the last step they get right.
{
  const make = () => ({
    access: [{ email: 'k@s.org', course: 'c', units: 'all' }],
    lessons: [1, 2, 3, 4, 5].map(step => ({ course: 'c', unit: 'u', step, type: step === 3 ? 'quiz' : 'slides', title: 'S' + step, link: step === 3 ? '' : 'https://' + step })),
    checks: [{ course: 'c', unit: 'u', step: 1, question: 'q1', answer: 'a|b' }, { course: 'c', unit: 'u', step: 1, question: 'q1b', answer: 'z' },
      { course: 'c', unit: 'u', step: 3, question: 'q3', answer: 'c' }, { course: 'c', unit: 'u', step: 5, question: 'q5', answer: 'e' },
      { course: 'c', unit: 'u', step: 1, question: 'for someone else', answer: 'x', students: 'other@s.org' }],
    quizzes: ['m', 'n', 'o'].map(q => ({ course: 'c', quiz: 'S3', question: q, options: 'yes\nno', answer: 'yes', feedback: 'a hint' })),
    progress: [], activity: []
  });
  const view = d => courseView('k@s.org', 'c', d)[0];
  const states = d => view(d).steps.map(s => s.state).join(' ');
  const go = (d, step, answers, more) => {
    const show = view(d).show;
    const res = handleRequest('k@s.org', 'c', Object.assign({ action: 'show', unit: 'u', step, answers: answers && show && show.questions.map((q, i) => ({ question: q.question, answer: answers[i] })) }, more), d);
    d.activity.push(...res.add.Activity.map(a => ({ ...a, time: '2026-12-05T10:00:00Z' })));
    d.progress.push(...res.add.Progress);
    return res;
  };
  let d = make();
  assert.deepStrictEqual(view(d).show, { step: 1, focus: '', started: false, questions: [{ question: 'q1', options: [], many: false }, { question: 'q1b', options: [], many: false }] }, 'questions but no answers');
  assert.strictEqual(go(d, 3, ['c', 'yes', 'yes']).ok, false, 'steps are asked in order');
  assert.strictEqual(go(d, 1, ['B', 'z']).show.passed, true);
  assert.strictEqual(states(d), 'known open locked locked locked');
  assert.strictEqual(view(d).steps[0].items[0].link, 'https://1', 'a known step can still be opened');
  assert.deepStrictEqual([view(d).show.step, view(d).show.questions.length], [3, 3], 'skips a step with no questions, and asks at most 3');
  assert.strictEqual(go(d, 3, ['c', 'yes', 'yes']).show.passed, true);
  assert.strictEqual(states(d), 'known known known open locked', 'the step with no questions is unlocked too');
  assert.strictEqual(d.activity.find(a => a.step === 2).detail, 'No questions to ask');
  assert.strictEqual(canComplete('k@s.org', 'c', 'u', 1, d).already, true);
  assert.deepStrictEqual([myCourses('k@s.org', d)[0].done, d.progress.length], [3, 0], 'counted, but not in Progress');
  assert.strictEqual(challengePool('k@s.org', d).length, 0, 'streak questions only from finished steps');
  const p = adminView(d)[0].students[0].units.u;
  assert.deepStrictEqual([p.done, p.known, p.knownMiss], [3, [1, 2, 3], null]);
  const rep = studentReport({ email: 'k@s.org', course: 'c', from: '2026-12-01', to: '2026-12-10' }, d).report;
  assert.deepStrictEqual([rep.progress.done, rep.todo[0].left, rep.units[0].steps.map(s => s.step)], [3, ['S4', 'S5'], [1, 3]], 'a report lists the steps they answered questions on');
  // Getting the last step right finishes the unit, but its badge still needs the quiz.
  const last = go(d, 5, ['e']);
  assert.deepStrictEqual([last.badge, last.add.Badges.length, states(d)], [undefined, 0, 'known known known known known']);
  const s3 = handleRequest('k@s.org', 'c', { action: 'quiz', unit: 'u', step: 3, item: 'S3', answers: ['m', 'n', 'o'].map(question => ({ question, answer: 'yes' })) }, d);
  assert.strictEqual(s3.badge, 'u', 'its quiz then earns the badge');
  d.activity.push(...s3.add.Activity.map(a => ({ ...a, time: '2026-12-05T10:00:00Z' })));
  assert.strictEqual(view(d).badge.earned, '2026-12-05T10:00:00.000Z');
  assert.strictEqual(view(d).show, null);

  // One wrong answer ends it, for good.
  d = make();
  const wrong = go(d, 1, ['a', 'nope']);
  assert.deepStrictEqual(wrong.show, { step: 1, passed: false, stopped: false, results: [{ correct: true }, { correct: false }] }, 'no hints or answers');
  assert.deepStrictEqual([states(d), view(d).show, wrong.add.Activity.length], ['open locked locked locked locked', null, 1]);
  assert.strictEqual(go(d, 1, ['a', 'z']).ok, false, 'only one go');
  assert.strictEqual(adminView(d)[0].students[0].units.u.attempts, 0, 'not counted as a wrong check answer in the step');
  d.activity = [];
  assert.strictEqual(view(d).show.step, 1, 'deleting the known-miss row lets them try again');
  assert.strictEqual(go(d, 1, null, { stop: true }).show.stopped, true);
  assert.strictEqual(view(d).show, null);

  // Only before a step is finished the usual way, and only where there are questions.
  d = make(); d.progress.push({ email: 'k@s.org', course: 'c', unit: 'u', step: 1 });
  assert.strictEqual(view(d).show, null);
  d = make(); d.checks = []; d.quizzes = [];
  assert.strictEqual(view(d).show, null);
}

// Skipped steps with badges and pass marks: a skipped step's quiz is only needed for the badge.
{
  const lesson = (step, type, title) => ({ course: 'c', unit: 'u', step, type, title, link: type === 'quiz' ? '' : 'https://' + title });
  const make = () => ({ access: [{ email: 'k@s.org', course: 'c', units: 'all' }], progress: [], activity: [], badges: [], marks: [], checks: [], passMarks: { 'c|u': 80 },
    lessons: [lesson(1, 'slides', 'A'), lesson(1, 'quiz', 'QA'), lesson(2, 'slides', 'B'), lesson(2, 'quiz', 'QB')],
    quizzes: ['QA', 'QB'].map(quiz => ({ course: 'c', quiz, question: quiz, options: '', answer: 'yes', feedback: '' })) });
  const ask = (d, step, more) => {
    const r = handleRequest('k@s.org', 'c', Object.assign({ unit: 'u', step }, more), d);
    ['Activity', 'Progress', 'Badges'].forEach(tab => d[tab.toLowerCase()].push(...r.add[tab].map(row => Object.assign({ time: '2026-12-05T10:00:00Z' }, row))));
    return r;
  };
  const show = (d, step, answer) => ask(d, step, { action: 'show', answers: [{ question: step === 1 ? 'QA' : 'QB', answer }] });
  const unit = d => courseView('k@s.org', 'c', d)[0];

  let d = make();
  assert.strictEqual(show(d, 1, 'yes').badge, undefined);
  assert.deepStrictEqual(unit(d).steps[0].items[1].support, [], 'a skipped step never asks for support');
  assert.strictEqual(show(d, 2, 'no').show.passed, false);
  ask(d, 2, { action: 'event', item: 'B', event: 'opened' });
  ask(d, 2, { action: 'quiz', item: 'QB', answers: [{ question: 'QB', answer: 'no' }] });
  assert.ok(!ask(d, 2, { action: 'complete' }).ok, 'the next step still needs its pass mark');
  assert.strictEqual(letThroughRows(['k@s.org'], 'c', 'u', 1, d).ok, false, 'a skipped step needs no let-through');
  ask(d, 2, { action: 'event', item: 'B', event: 'opened' });
  ask(d, 2, { action: 'quiz', item: 'QB', answers: [{ question: 'QB', answer: 'yes' }] });
  assert.strictEqual(ask(d, 2, { action: 'complete' }).badge, undefined, 'no badge until the skipped step\'s quiz is done');
  assert.strictEqual(ask(d, 1, { action: 'quiz', item: 'QA', answers: [{ question: 'QA', answer: 'no' }] }).badge, undefined);
  assert.strictEqual(ask(d, 1, { action: 'quiz', item: 'QA', answers: [{ question: 'QA', answer: 'yes' }] }).badge, 'u', 'and nothing else in the step, not even its slides');
  assert.strictEqual(d.badges[0].how, '80% or more in every quiz on the site');

  d = make(); show(d, 1, 'yes');
  assert.strictEqual(show(d, 2, 'yes').badge, undefined, 'skipping the whole unit does not earn its badge');
  assert.strictEqual(unit(d).badge, null);
  ['QA', 'QB'].forEach((item, i) => ask(d, i + 1, { action: 'quiz', item, answers: [{ question: item, answer: 'yes' }] }));
  assert.strictEqual(d.badges.length, 1);
  const { recallView } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
  assert.strictEqual(recallView('k@s.org', d, new Date('2026-12-05T12:00:00Z')), null, 'not asked again in the week it was skipped');
  assert.ok(recallView('k@s.org', d, new Date('2026-12-09T12:00:00Z')).next, 'skipped steps come back in the weekly questions');
}

// Study sessions
{
  const { studyBreak, studyDays, withStudy } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
  const d = { access: [{ email: 'Amy@s.org', course: 'Higher', units: 'cs' }], lessons: [{ course: 'higher', unit: 'cs', step: 1, type: 'slides', title: 'A', link: 'https://a' }], checks: [], progress: [], activity: [] };
  const good = { action: 'study', item: ' Binary ', minutes: 25, started: '2026-12-28T14:00:00.000Z' };
  const send = (more, course = 'higher', email = 'amy@s.org') => handleRequest(email, course, Object.assign({}, good, more), d);
  const made = send();
  assert.deepStrictEqual(made.add.Activity, [{ email: 'amy@s.org', course: 'higher', unit: '', step: '', item: 'Binary', event: 'study', detail: '25 | 2026-12-28T14:00:00.000Z' }]);
  assert.strictEqual(send({ item: { a: 1 } }).add.Activity[0].item, 'Study session');
  [{ minutes: 0 }, { minutes: 41 }, { minutes: 'x' }, { started: '' }, { started: 'soon' }].forEach(bad => assert.strictEqual(send(bad).ok, false, JSON.stringify(bad)));
  assert.strictEqual(send({}, 'n5').ok, false, 'not their course');
  assert.strictEqual(send({}, 'higher', 'nobody@s.org').ok, false);
  const before = JSON.stringify(courseView('amy@s.org', 'higher', d));
  d.activity.push(Object.assign({ time: '2026-12-29T09:00:00Z' }, made.add.Activity[0]));
  assert.deepStrictEqual([send().ok, send().add.Activity.length], [true, 0], 'sent twice, saved once');
  assert.strictEqual(JSON.stringify(courseView('amy@s.org', 'higher', d)), before, 'no progress from studying');
  assert.strictEqual(adminView(d)[0].students[0].lastActive, '2026-12-29T09:00:00.000Z');
  d.activity.push({ event: 'study', item: 'Study session', detail: '15 | 2030-01-01T00:00:00.000Z', time: '2026-12-28T20:00:00Z' }, { event: 'study', item: 'x', detail: 'edited', time: '2026-12-28T20:00:00Z' });
  assert.deepStrictEqual(studyDays(d.activity), { '2026-12-28': { minutes: 40, items: ['Binary'] } }, 'the day it started, or was saved if the clock was wrong');
  const view = withStudy(streakView(null, '2026-12-29', {}, [], []), d.activity);
  assert.deepStrictEqual([view.count, view.doneThisWeek, view.activity.days, view.activity.study['2026-12-28'].minutes], [0, false, {}, 40], 'on the map, but not in the streak');
  assert.deepStrictEqual([15, 25, 40].map(studyBreak), [5, 5, 8]);
}

// Practice counts: how much each practice resource is used, and nothing about who
{
  const fs = require('fs');
  const vm = require('vm');
  const root = path.join(__dirname, '..');
  const rules = require(path.join(root, 'courses', 'vle-rules.js'));
  const { PRACTICE_TOOLS, cleanCounts, addCounts, practiceStats } = rules;

  // Every resource on the menu, and every level, stage and question in it, can be counted.
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  read('data/resources.json').resources.filter(r => r.url !== 'courses/').forEach(r => {
    const id = r.url.split('/').filter(Boolean).pop();
    assert.ok(PRACTICE_TOOLS.includes(id), `add ${id} to PRACTICE_TOOLS in courses/vle-rules.js`);
    if (r.external || !fs.existsSync(path.join(root, id, 'questions.json'))) return;
    const file = read(id + '/questions.json');
    const all = (file.levels || [{ id: '' }]).flatMap(level => file.stages.map(stage =>
      ({ resource: id, level: level.id, stage: stage.id, question: (file.levels ? level[stage.id] : stage.questions).length, answered: 1 })));
    assert.strictEqual(cleanCounts(all).length, all.length, `counts for ${id} would be refused: see COUNT_LEVELS, COUNT_STAGES and COUNT_QUESTIONS_MOST`);
  });

  assert.deepStrictEqual(cleanCounts([{ resource: 'twos', opens: 1, email: 'amy@s.org', answered: 5 }]),
    [{ resource: 'twos', level: '', stage: '', question: '', opens: 1, starts: 0, finishes: 0, helped: 0, not_helped: 0, answered: 0, right_first: 0 }], 'only counts are kept');
  assert.strictEqual(cleanCounts([{ resource: 'twos', question: 1, answered: 2, right_first: 9 }])[0].right_first, 2);
  assert.strictEqual(cleanCounts([{ resource: 'twos', opens: 1e9 }])[0].opens, 20);
  [null, 'x', { resource: '=1+1', opens: 1 }, { resource: 'sql', level: 'x', opens: 1 }, { resource: 'sql', stage: {}, opens: 1 }, { resource: 'sql', question: 41, answered: 1 },
    { resource: 'sql', question: 1.5, answered: 1 }, { resource: 'sql', opens: -1 }, { resource: 'sql', opens: '1' }, { resource: 'sql' }].forEach(bad => assert.deepStrictEqual(cleanCounts([bad]), [], JSON.stringify(bad)));
  assert.deepStrictEqual(cleanCounts('nope'), []);

  // Code.gs with a stand-in sheet that turns dates in cells into dates, as Sheets does.
  const tabs = { Admins: [['email', 'name'], ['head@s.org', '']] };
  const cell = v => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v + 'T00:00:00Z') : v);
  const sheet = name => tabs[name] && { getLastRow: () => tabs[name].length, getLastColumn: () => tabs[name][0].length, appendRow: row => tabs[name].push(row.map(cell)), setFrozenRows() {},
    getDataRange: () => ({ getValues: () => tabs[name].map(r => r.slice()) }),
    getRange: (row, col, n, width) => ({ setFontWeight() {}, getValues: () => tabs[name].slice(row - 1, row - 1 + n).map(r => r.slice()), setValues: v => v.forEach((r, i) => { tabs[name][row - 1 + i] = r.map(cell); }) }) };
  let free = true;
  const context = vm.createContext({ console, Intl, Date, module: undefined,
    SpreadsheetApp: { getActive: () => ({ getSheetByName: sheet, insertSheet: name => { tabs[name] = []; return sheet2(name); } }), flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => free, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) } });
  const sheet2 = name => { tabs[name].push([]); const made = sheet(name); tabs[name].length = 0; return made; };
  ['courses/vle-rules.js', 'apps-script/Code.gs'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), context));
  const send = body => context.doPost({ postData: { contents: JSON.stringify(body) } });
  const count = (...counts) => assert.deepStrictEqual(send({ action: 'count', counts }), { ok: true });

  count({ resource: 'sql', opens: 1 }, { resource: 'sql', level: 'n5', stage: 'choose', question: 2, answered: 1, right_first: 1 });
  count({ resource: 'sql', opens: 2 }, { resource: 'sql', level: 'n5', stage: 'choose', question: 2, answered: 1 });
  assert.strictEqual(tabs.PracticeCounts.length, 3, "the same week's counts go in the same rows");
  assert.deepStrictEqual(Array.from(tabs.PracticeCounts[0]), ['week', 'resource', 'level', 'stage', 'question', 'opens', 'starts', 'finishes', 'helped', 'not_helped', 'answered', 'right_first']);
  free = false; // a student's work is being saved
  count({ resource: 'sql', opens: 4 });
  free = true;
  assert.strictEqual(tabs.PracticeCounts.length, 4, 'not lost, and nobody waits');
  tabs.PracticeCounts.push([new Date('2026-08-17T00:00:00Z'), 'sql', '', '', '', 100, 0, 0, 0, 0, 0, 0]);
  count({ resource: 'nope', opens: 1 });
  assert.strictEqual(tabs.PracticeCounts.length, 5);

  const saved = context.readTab('PracticeCounts');
  assert.deepStrictEqual(practiceStats(saved, '2026-08-24').rows.map(r => [r.resource, r.question, r.opens, r.answered, r.right_first]), [['sql', '', 7, 0, 0], ['sql', 2, 0, 2, 1]]);
  assert.deepStrictEqual([practiceStats(saved, '').rows[0].opens, practiceStats(saved, '2026-08-24').first], [107, '2026-08-17']);
  assert.strictEqual(addCounts([{ week: '2026-08-17', resource: 'sql', opens: 5 }], cleanCounts([{ resource: 'sql', opens: 1 }]), '2026-08-24').append.length, 1, 'a new week has new rows');

  // Only teachers can read them.
  assert.strictEqual(send({ action: 'practice-stats' }).ok, false);
  context.verifiedEmail = token => token;
  assert.match(send({ action: 'practice-stats', token: 'amy@s.org' }).error, /not an administrator/);
  assert.strictEqual(send({ action: 'practice-stats', token: 'head@s.org', from: '' }).rows.length, 2);
}

// Official unit passes: N5 Units, for students who are not sitting the exam.
{
  const fs = require('fs'), vm = require('vm'), root = path.join(__dirname, '..');
  const { UNIT_COURSES, unitPassesOf, passesView, savePass } = require(path.join(root, 'courses', 'vle-rules.js'));
  const file = id => lessonRows(JSON.parse(fs.readFileSync(path.join(root, 'courses', 'data', id + '.json'), 'utf8')), 'https://site/');
  const n5 = file('n5'), units = file('n5units'), who = 'amy@s.org';
  units.forEach(l => assert(n5.some(x => x.title === l.title && x.link === l.link), `${l.title} is not a National 5 lesson`));
  Object.entries(UNIT_COURSES.n5units.units).forEach(([unit, about]) => assert.deepStrictEqual([...new Set(units.filter(l => l.unit === unit).map(l => l.section))],
    about.standards.map(([id, part, text]) => `${part} ${id}: ${text}`), 'a section of lessons for each standard'));

  const at = title => { const l = n5.find(x => x.title.startsWith(title)); return { email: who, course: 'n5', unit: l.unit, step: l.step }; };
  const data = { access: [{ email: who, course: 'n5units', units: 'all' }], lessons: n5.concat(units), unitPasses: [], // National 5 has been taken off them
    progress: [Object.assign(at('Lesson 303'), { completed: '2026-11-02T10:00:00.000Z' }), Object.assign(at('Lesson 306'), { completed: '2026-11-03T10:00:00.000Z' })],
    activity: [Object.assign(at('Lesson 304'), { item: 'Lesson 304 - Structure Diagrams', event: 'opened' })] };
  const sdd = () => courseView(who, 'n5units', data).find(u => u.unit === 'sdd');
  const step = title => sdd().steps.find(s => s.items.some(i => i.title.startsWith(title)));
  assert.deepStrictEqual(['303', '306', '304', '308a'].map(n => [step('Lesson ' + n).state, step('Lesson ' + n).carried]), [['done', true], ['done', true], ['open', false], ['open', false]], 'finished in National 5, and nothing is locked');
  assert.strictEqual(step('Lesson 304').ready, true, 'opened in National 5, but not finished');
  assert.strictEqual(step('Lesson 308a').ready, false);
  assert.deepStrictEqual([sdd().badge, sdd().official.need, sdd().official.standards.length], [null, 6, 8]);
  assert.strictEqual(myCourses(who, data)[0].done, 2);
  assert.strictEqual(adminView(Object.assign({ scores: [] }, data)).find(c => c.course === 'n5units').students[0].done, 2, 'the dashboard agrees');
  assert.strictEqual(studentReport({ email: who, course: 'n5units', from: '2026-10-01', to: '2026-12-01' }, data).report.progress.done, 2, 'and so do progress reports');
  const finish = handleRequest(who, 'n5units', { action: 'complete', unit: 'sdd', step: step('Lesson 304').step }, data);
  assert.deepStrictEqual([finish.ok, finish.add.Progress.length, finish.add.Badges.length], [true, 1, 0], 'only what they do here is written');
  assert.strictEqual(courseView(who, 'n5units', Object.assign({}, data, { access: [] })).length, 0);

  const save = request => {
    const made = savePass('n5units', Object.assign({ email: who, unit: 'sdd' }, request), data, 'head@s.org', '2027-01-05');
    if (made.ok) data.unitPasses[made.index < 0 ? data.unitPasses.length : made.index] = made.row;
    return made;
  };
  assert.strictEqual(save({ ticks: { 1.1: true, 1.2: true, 1.3: true, 2.1: true, 2.2: true } }).row.standards, '1.1, 1.2, 1.3, 2.1, 2.2');
  assert.match(save({ pass: true }).error, /needs 6 standards, and 5 are ticked/);
  assert.deepStrictEqual(unitPassesOf(who, data.unitPasses), []);
  assert.strictEqual(save({ ticks: { 2.4: true } }).row.passed, '', 'enough standards is not a pass until the teacher says so');
  assert.strictEqual(save({ pass: true }).row.passed, '2027-01-05');
  assert.match(save({ ticks: { 1.1: false } }).error, /Take back the pass/);
  assert.deepStrictEqual(unitPassesOf(who, data.unitPasses).map(p => [p.title, p.passed]), [['Software Design and Development', '2027-01-05']]);
  assert.strictEqual(data.unitPasses.length, 1);
  assert.deepStrictEqual([save({ email: 'ben@s.org', ticks: {} }).ok, save({ unit: 'cs', ticks: {} }).ok, save({ unit: 'constructor' }).ok, save({ ticks: { 9.9: true } }).ok], [false, false, false, false]);
  const gone = passesView('n5units', Object.assign({}, data, { access: [] })).students[0];
  assert.deepStrictEqual([gone.left, gone.units.sdd.passed, gone.units.isdd], [true, '2027-01-05', undefined], 'kept when the course is taken off them');
  assert.strictEqual(save({ pass: false }).row.passed, '');

  // Through the script, with a pretend sheet that turns text into numbers and dates as Sheets does.
  const tabs = { Admins: [['email', 'name'], ['head@s.org', '']], Access: [['email', 'course', 'units', 'groups'], [who, 'n5units', 'all', '']], Activity: [['email']], Checks: [['course']],
    Progress: [['email', 'course', 'unit', 'step', 'completed']], Lessons: [['course', 'unit', 'step', 'title', 'link', 'type']].concat(units.map(l => [l.course, l.unit, l.step, l.title, l.link, l.type])) };
  const cell = v => (typeof v !== 'string' ? v : v[0] === "'" ? v.slice(1) : /^\d+(\.\d+)?$/.test(v) ? Number(v) : /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v + 'T00:00:00Z') : v);
  const sheet = name => tabs[name] && { getLastRow: () => tabs[name].length, getMaxRows: () => 1000, getLastColumn: () => tabs[name][0].length, appendRow: row => tabs[name].push(row.map(cell)), setFrozenRows() {}, hideColumns() {},
    getDataRange: () => ({ getValues: () => tabs[name].map(r => r.slice()) }),
    getRange: (row, col, n = 1, width = 1) => ({ setFontWeight() {}, getValues: () => tabs[name].slice(row - 1, row - 1 + n).map(r => r.slice(col - 1, col - 1 + width)), setValues: v => v.forEach((r, i) => { tabs[name][row - 1 + i] = r.map(cell); }) }) };
  const store = new Map();
  const cache = { get: k => (store.has(k) ? store.get(k) : null), put: (k, v) => store.set(k, v), putAll: o => Object.keys(o).forEach(k => store.set(k, o[k])), getAll: keys => Object.fromEntries(keys.filter(k => store.has(k)).map(k => [k, store.get(k)])), remove: k => store.delete(k) };
  let uuid = 0;
  const context = vm.createContext({ console: { error() {} }, Intl, Date, module: undefined,
    SpreadsheetApp: { getActive: () => ({ getSheetByName: name => sheet(name) || null, getSpreadsheetTimeZone: () => 'Europe/London', insertSheet: name => { tabs[name] = []; return sheet(name); } }), flush() {} },
    CacheService: { getScriptCache: () => cache }, Utilities: { getUuid: () => String(++uuid).padStart(8, '0'), formatDate: d => d.toISOString().slice(0, 10) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) } });
  ['courses/vle-rules.js', 'apps-script/Code.gs'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), context));
  context.verifiedEmail = token => token;
  const send = body => context.doPost({ postData: { contents: JSON.stringify(Object.assign({ course: 'n5units' }, body)) } });
  const teach = body => send(Object.assign({ token: 'head@s.org', action: 'passes-save', email: who, unit: 'sdd' }, body));
  assert.match(send({ action: 'passes-save', token: who, email: who, unit: 'sdd', pass: true }).error, /not an administrator/);
  assert.deepStrictEqual(send({ action: 'mycourses', token: who }).passes, []);
  assert.deepStrictEqual(teach({ ticks: { 1.1: true } }).students[0].units.sdd.met, ['1.1'], 'one standard is not read back as a number');
  assert.strictEqual(tabs.UnitPasses[1][3], '1.1');
  assert.strictEqual(send({ action: 'course', token: who }).units.find(u => u.unit === 'sdd').official.standards[0].met, true, "the student's saved copy is thrown away");
  assert.strictEqual(teach({ pass: true }).ok, false);
  teach({ ticks: { 1.2: true, 1.3: true, 1.4: true, 2.1: true, 2.2: true } });
  assert.strictEqual(teach({ pass: true }).ok, true);
  assert.strictEqual(tabs.UnitPasses.length, 2, 'one row for each student and unit');
  assert.strictEqual(send({ action: 'mycourses', token: who }).passes[0].title, 'Software Design and Development');
  tabs.UnitPasses[1][4] = new Date('2027-01-05T00:00:00Z'); // typed in by hand
  context.forget('students');
  assert.strictEqual(send({ action: 'mycourses', token: who }).passes[0].passed, '2027-01-05');
}

// Official unit passes: NPA Esports, which has no lessons from another course and needs every standard.
{
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const { UNIT_COURSES, unitPassesOf, passesView, savePass } = require(path.join(root, 'courses', 'vle-rules.js'));
  const course = 'npa-esports', unit = 'game-performance', who = 'amy@s.org', about = UNIT_COURSES[course].units[unit];
  const lessons = lessonRows(JSON.parse(fs.readFileSync(path.join(root, 'courses', 'data', course + '.json'), 'utf8')), 'https://site/');
  const ids = about.standards.map(s => s[0]);
  assert.deepStrictEqual([ids.length, new Set(ids).size, about.need], [20, 20, 20]);
  assert.strictEqual(cleanCourse(course, lessons, [], []).ok, true, 'the course builder can save it');
  const data = { access: [{ email: who, course: course, units: 'all' }], lessons: lessons, unitPasses: [], activity: [],
    progress: [{ email: who, course: '', unit: unit, step: 2, completed: '2026-11-02T10:00:00.000Z' }] };
  const seen = () => courseView(who, course, data)[0];
  assert.deepStrictEqual(seen().steps.map(s => s.state), Array(14).fill('open'), 'nothing is locked or carried over');
  const covered = lessons.map(l => l.section.split(':')[0]).join(' ');
  ids.forEach(id => assert(covered.includes(id), `no lesson for ${id}`));
  const pages = fs.readdirSync(path.join(root, 'courses', 'notes', course)).map(f => f.replace('.html', '')).sort();
  assert.deepStrictEqual(lessons.filter(l => l.type === 'notes').map(l => l.link.split('n=')[1]).sort(), pages, 'every notes page has a lesson');
  const save = request => {
    const made = savePass(course, Object.assign({ email: who, unit: unit }, request), data, 'head@s.org', '2027-01-29');
    if (made.ok) data.unitPasses[made.index < 0 ? data.unitPasses.length : made.index] = made.row;
    return made;
  };
  save({ ticks: Object.fromEntries(ids.slice(1).map(id => [id, true])) });
  assert.match(save({ pass: true }).error, /needs 20 standards, and 19 are ticked/);
  assert.deepStrictEqual(seen().official.standards.filter(s => !s.met).map(s => s.id), ['1a']);
  assert.strictEqual(save({ ticks: { '1a': true }, pass: true }).row.passed, '2027-01-29');
  assert.deepStrictEqual(unitPassesOf(who, data.unitPasses).map(p => p.title), ['Esports: Game Performance']);
  assert.strictEqual(passesView(course, data).units[0].grouped, true);
}

// Runs Code.gs and Rules.gs on a pretend sheet, which turns text into numbers, dates and formulas as Sheets does. tabs is { name: rows }.
function pretendScript(tabs) {
  const fs = require('fs'), vm = require('vm'), root = path.join(__dirname, '..');
  const cell = v => (typeof v !== 'string' ? v : v[0] === "'" ? v.slice(1) : v[0] === '=' ? '#FORMULA' : /^\d+(\.\d+)?$/.test(v) ? Number(v) : /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v + 'T00:00:00Z') : v);
  const sheet = name => tabs[name] && { getLastRow: () => tabs[name].length, getMaxRows: () => 1000, getLastColumn: () => tabs[name][0].length, appendRow: row => tabs[name].push(row.map(cell)), setFrozenRows() {}, hideColumns() {}, deleteRow: n => tabs[name].splice(n - 1, 1),
    getDataRange: () => ({ getValues: () => tabs[name].map(r => r.slice()) }),
    getRange: (row, col, n = 1, width = 1) => ({ setFontWeight() {}, getValues: () => tabs[name].slice(row - 1, row - 1 + n).map(r => r.slice(col - 1, col - 1 + width)), setValues: v => v.forEach((r, i) => { tabs[name][row - 1 + i] = r.map(cell); }) }) };
  const store = new Map();
  const cache = { get: k => (store.has(k) ? store.get(k) : null), put: (k, v) => store.set(k, v), putAll: o => Object.keys(o).forEach(k => store.set(k, o[k])), getAll: keys => Object.fromEntries(keys.filter(k => store.has(k)).map(k => [k, store.get(k)])), remove: k => store.delete(k) };
  let uuid = 0;
  const context = vm.createContext({ console: { error(err) { throw err; } }, Intl, Date, module: undefined,
    SpreadsheetApp: { getActive: () => ({ getSheetByName: name => sheet(name) || null, getSpreadsheetTimeZone: () => 'Europe/London', insertSheet: name => { tabs[name] = []; return sheet(name); } }), flush() {} },
    CacheService: { getScriptCache: () => cache }, Utilities: { getUuid: () => String(++uuid).padStart(8, '0'), formatDate: d => d.toISOString().slice(0, 10) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) } });
  ['courses/vle-rules.js', 'apps-script/Code.gs'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), context));
  context.askIn = months => { context.months = months; vm.runInContext('GROWTH_ASK.splice(0, 12, ...months)', context); };
  context.askIn([]); // or the counts of notifications would depend on the month the tests are run in
  context.verifiedEmail = token => token;
  const send = (token, action, body) => context.doPost({ postData: { contents: JSON.stringify(Object.assign({ course: 'n5', token, action }, body)) } });
  return { context, send };
}

// My project: the students' own plans, and the teacher's page
{
  const root = path.join(__dirname, '..');
  const { PROJECT_STAGES, projectWindows, projectDates, projectWeek, readProject, applyProject, projectFlags } = require(path.join(root, 'courses', 'vle-rules.js'));
  const now = new Date('2027-01-13T10:00:00Z'), who = 'amy@s.org';
  const change = (a, c) => applyProject(a, c, now);
  assert.deepStrictEqual(projectWindows([{ setting: 'my_project N5', value: '2027-01-11 to 2027-02-19' }, { setting: 'my_project ah', value: 'soon' }]), { n5: { start: '2027-01-11', end: '2027-02-19' } });
  assert.deepStrictEqual([projectDates(null).value, projectDates({ start: '2027-02-01', end: '2027-01-01' }).ok, projectDates({ start: '2027-02-01' }).ok], ['', false, false]);
  const off = [{ start: '2027-02-08', end: '2027-02-15', name: 'February break' }], six = { start: '2027-01-11', end: '2027-02-19' };
  assert.deepStrictEqual(['2027-01-04', '2027-01-13', '2027-02-17', '2027-03-01'].map(d => projectWeek(six, d, off).week), [0, 1, 5, 6], 'the holiday week is not counted');
  assert.strictEqual(projectWeek(six, '2027-01-13', off).of, 5);

  // Stages are in the student's own order, and they can go back.
  let a = change(null, { focus: ['python', 'project'], text: { title: ' Bus Buddy ' }, dates: { look: '2027-01-15' } }).answers;
  assert.deepStrictEqual([a.focus, a.text.title, a.stage], [['project', 'python'], 'Bus Buddy', 'look']);
  a = change(a, { stage: { id: 'look', done: true } }).answers;
  assert.deepStrictEqual([a.done, a.stage], [{ look: '2027-01-13' }, 'ask']);
  a = change(a, { stage: { id: 'create' } }).answers;
  a = change(a, { stage: { id: 'highlight', done: true } }).answers;
  a = change(a, { stage: { id: 'create', done: true } }).answers;
  assert.strictEqual(a.stage, 'launch', 'the next one that is not finished');
  a = change(a, { stage: { id: 'look', done: false } }).answers;
  assert.deepStrictEqual([a.done.look, a.stage], [undefined, 'look']);
  // The project they submit is kept as their original, which nothing later changes. AI comes after it.
  const make = { id: 'orig1' }, proto = { 'proto-how': 'A loop', 'proto-proud': 'The timer', 'proto-help': 'Nobody' };
  assert.match(change(a, { stage: { id: 'launch', done: true } }).error, /Submit your project/);
  assert.match(change(a, { ai: { id: 'ai01', asked: 'x', used: 'y' } }).error, /Submit your project first/);
  assert.match(change(a, { text: proto, original: make }).error, /what you are making/);
  a = change(a, { text: { what: 'Bus times', connect: 'I play the fiddle', 'notes-ask': 'Who waits?' } }).answers;
  assert.match(change(a, { original: make }).error, /first three boxes/);
  assert.match(change(a, { text: Object.assign({ 'proto-link': 'javascript:alert(1)' }, proto), original: make }).error, /https/);
  a = change(a, { text: proto, original: make }).answers;
  const kept = JSON.stringify(a.originals);
  assert.strictEqual(a.originals[0].connect, 'I play the fiddle');
  assert.deepStrictEqual([a.originals[0].how, a.originals[0].notes, a.text['proto-how'], a.stage, a.done.launch], ['A loop', { ask: 'Who waits?' }, undefined, 'launch', '2027-01-13']);
  a = change(a, { text: { what: 'Something else', 'notes-ask': '' }, original: make, stage: { id: 'create', done: false } }).answers;
  a = change(a, { ai: { id: 'ai01', asked: 'Faster', used: 'One line', refused: '' } }).answers;
  a = change(a, { ai: { id: 'ai01', asked: 'Faster', used: 'Two lines', refused: '' } }).answers;
  assert.deepStrictEqual([JSON.stringify(a.originals), a.ai.length, a.ai[0].used], [kept, 1, 'Two lines']);
  a = change(a, { stage: { id: 'look', done: false } }).answers;
  assert.strictEqual(PROJECT_STAGES.reduce((x, s) => change(x, { stage: { id: s.id, done: true } }).answers, a).stage, 'launch');
  [{ text: { constructor: 'x' } }, { text: { title: 'x'.repeat(101) } }, { dates: { look: 'soon' } }, { focus: ['x'] }, { stage: { id: 'x' } }, { question: { id: 'q1', q: 'x' } }, { question: { id: 'abcd', q: ' ' } },
    { log: { id: 'abcd', made: 'x' } }, { log: { id: 'abcd', mood: 'good' } }].forEach(bad => assert.strictEqual(change(a, bad).ok, false, JSON.stringify(bad)));
  a = change(change(a, { question: { id: 'abcd', q: 'How?' } }).answers, { question: { id: 'abcd', found: 'Like this' } }).answers;
  assert.deepStrictEqual(a.questions, [{ id: 'abcd', q: 'How?', found: 'Like this' }]);
  assert.strictEqual(change(a, { question: { id: 'abcd', remove: true } }).answers.questions.length, 0);
  const entry = { log: { id: 'log1', made: 'A menu', wrong: '', next: '', mood: 'stuck' } };
  const first = change(a, entry), twice = change(first.answers, entry);
  assert.deepStrictEqual([first.logged, twice.logged, twice.answers.log.length], [true, false, 1], 'sent twice, saved once');
  let big = readProject(null);
  for (let i = 0; i < 100; i++) { const r = change(big, { log: { id: 'big' + String(i).padStart(3, '0'), made: 'x'.repeat(800), mood: 'good' } }); if (!r.ok) { assert.match(r.error, /full/); break; } big = r.answers; }
  assert.ok(JSON.stringify(big).length <= 45000);
  assert.strictEqual(change(big, { stage: { id: 'look', done: true } }).ok, JSON.stringify(big).length < 44900);
  assert.deepStrictEqual(readProject('not json').log, []);

  // Who to talk to first
  const flags = (x, day) => projectFlags(readProject(x), six, day, off);
  assert.deepStrictEqual([flags(first.answers, '2027-01-14').stuck, flags(Object.assign({}, first.answers, { replies: [{ id: 'r', log: '', at: '2027-01-14T09:00:00Z' }] }), '2027-01-14').stuck], [true, false]);
  assert.deepStrictEqual(['2027-01-15', '2027-01-18', '2027-02-26'].map(d => flags(null, d).quiet), [false, true, false], 'not in the first week, or after the end');
  assert.deepStrictEqual(['2027-01-24', '2027-01-25'].map(d => flags(first.answers, d).quiet), [false, true]);
  const beforeBreak = { log: [{ id: 'abcd', at: '2027-02-03T10:00:00Z', mood: 'good' }] };
  assert.strictEqual(flags(beforeBreak, '2027-02-17').quiet, false, 'the holiday is not a week missed');

  // Through the script, with a pretend sheet that turns text into numbers and dates as Sheets does.
  const tabs = { Admins: [['email', 'name'], ['head@s.org', '']], Access: [['email', 'course', 'units', 'groups'], [who, 'n5', 'all', ''], ['ben@s.org', 'n5', 'all', ''], ['cat@s.org', 'higher', 'all', '']],
    Activity: [['email', 'course', 'unit', 'step', 'item', 'event', 'detail', 'time']], Checks: [['course']], Progress: [['email', 'course', 'unit', 'step', 'completed']], Lessons: [['course', 'unit', 'step', 'title', 'link', 'type']], Settings: [['setting', 'value', 'about'], ['edpuzzle', 'yes', '']] };
  const { context, send } = pretendScript(tabs);
  const today = context.ukDay(new Date()), dates = { start: today, end: '2099-01-01' };

  assert.deepStrictEqual([send(who, 'mycourses').projects, send(who, 'project').course, send(who, 'project-save', { change: { focus: ['project'] } }).ok, tabs.Projects], [[], '', false, undefined], 'off until the teacher switches it on');
  ['projects-load', 'projects-save'].forEach(action => assert.match(send(who, action, { dates }).error, /not an administrator/));
  assert.match(send('head@s.org', 'projects-save', { dates, course: 'ah' }).error, /Nobody/);
  assert.deepStrictEqual(send('head@s.org', 'projects-save', { dates }).window, dates);
  send('head@s.org', 'projects-save', { dates });
  assert.strictEqual(tabs.Settings.filter(r => r[0] === 'my_project n5').length, 1);
  assert.deepStrictEqual([send(who, 'mycourses').projects.map(p => p.course), send('cat@s.org', 'mycourses').projects, send('cat@s.org', 'project').course], [['n5'], [], ''], 'only for that course');

  assert.strictEqual(send(who, 'project-save', { change: { focus: ['project'], text: { title: '=1+1', what: '2027-01-01' } } }).ok, true);
  assert.deepStrictEqual([tabs.Projects[1][2], tabs.Projects.length], ['=1+1', 2]);
  send('ben@s.org', 'project-save', { change: { focus: ['python'] } });
  send(who, 'project-save', { change: entry });
  assert.deepStrictEqual([tabs.Projects.length, tabs.Projects[1][6], tabs.Activity.length, tabs.Activity[1][5]], [3, 'I’m stuck', 2, 'project log']);
  assert.strictEqual(send(who, 'mycourses').streak.doneThisWeek, true, 'a log entry counts for the week');
  context.forget('students');
  assert.strictEqual(send(who, 'mycourses').streak.doneThisWeek, true, 'and after it is read from the sheet again');
  const page = send(who, 'project');
  assert.deepStrictEqual([page.answers.text.what, page.answers.log.length, send('ben@s.org', 'project').answers.text, page.notifications], ['2027-01-01', 1, {}, 0], 'each student gets only their own');

  const reply = { email: who, reply: { id: 'reply1', log: 'log1', text: 'Try a smaller list.' } };
  assert.match(send('head@s.org', 'projects-save', { email: 'cat@s.org', reply: { id: 'reply1', log: '', text: 'x' } }).error, /isn’t on this course/);
  assert.strictEqual(send('head@s.org', 'projects-save', { email: who, reply: { id: 'reply1', log: 'nope', text: 'x' } }).ok, false);
  send('head@s.org', 'projects-save', reply);
  assert.strictEqual(send('head@s.org', 'projects-save', reply).students.find(s => s.email === who).answers.replies.length, 1, 'sent twice, saved once');
  const notices = send(who, 'notifications');
  assert.deepStrictEqual([notices.notifications, notices.list[0].kind, notices.list[0].note, send(who, 'mycourses').projects[0].unseen], [1, 'project', 'Try a smaller list.', 1]);
  assert.match(send(who, 'project-save', { change: { log: Object.assign({}, entry.log, { made: 'Changed' }) } }).error, /has replied/);
  assert.strictEqual(send(who, 'project-save', { change: { seen: ['reply1'] } }).notifications, 0);
  const focus = send('head@s.org', 'projects-save', { email: 'ben@s.org', focus: ['databases'] }).students.find(s => s.email === 'ben@s.org').answers;
  assert.deepStrictEqual([focus.focus, focus.focusBy, send('ben@s.org', 'project').answers.focusBy], [['databases'], 'teacher', 'teacher']);

  assert.strictEqual(send('head@s.org', 'projects-save', { dates: null }).window, null);
  assert.deepStrictEqual([send(who, 'project').course, send(who, 'mycourses').projects, tabs.Projects.length], ['', [], 3], 'switched off, and nothing is lost');
}

// Source code on GitHub: profiles, links, questions and comments
{
  const { githubProfile, githubCode, readCode, studentCode, codeView } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
  const user = v => { const p = githubProfile(v); return p.ok ? p.link : 'no'; };
  assert.deepStrictEqual(['amy-b', '@amy-b', 'github.com/amy-b/', 'http://www.github.com/amy-b?tab=repositories', ' '].map(user), Array(4).fill('https://github.com/amy-b').concat(''));
  assert.deepStrictEqual(['amy b', '-amy', 'https://github.com/settings', 'https://gitlab.com/amy', 'https://github.com/amy/game', 'javascript:alert(1)'].map(user), Array(6).fill('no'));
  const repo = v => { const p = githubCode(v); return p.ok ? p.link.replace('https://', '') : 'no'; };
  assert.deepStrictEqual(['github.com/amy/game', 'https://github.com/amy/game.git', 'git@github.com:amy/game.git', 'https://github.com/amy/game/settings', 'https://github.com/amy/game?tab=readme#top'].map(repo), Array(5).fill('github.com/amy/game'));
  assert.deepStrictEqual(['https://github.com/amy/game/blob/main/a%20b.py#L3', 'https://github.com/amy/game/edit/main/a.py', 'https://github.com/amy/game/tree/main', 'https://gist.github.com/amy/0123456789abcdef0123'].map(repo),
    ['github.com/amy/game/blob/main/a%20b.py', 'github.com/amy/game/blob/main/a.py', 'github.com/amy/game/tree/main', 'gist.github.com/amy/0123456789abcdef0123']);
  assert.deepStrictEqual(['', 'https://github.com/amy', 'https://amy.github.io/game', 'https://github.com.evil.com/amy/game', 'https://evil.com/github.com/amy/game', 'https://github.com/login/oauth', 'https://github.com/amy/"><script>'].map(repo), Array(7).fill('no'));
  assert.deepStrictEqual([readCode('not json').messages, codeView({ access: [], lessons: [], code: [] })], [[], { threads: [], asked: [] }]);

  const amy = 'amy@s.org', ben = 'ben@s.org', head = 'head@s.org', repoLink = 'https://github.com/amy/game';
  const tabs = { Admins: [['email', 'name'], [head, '']], Access: [['email', 'course', 'units', 'groups'], [amy, 'n5', 'all', 'Set A'], [ben, 'n5', 'all', '']],
    Activity: [['email', 'course', 'unit', 'step', 'item', 'event', 'detail', 'time']], Checks: [['course']], Progress: [['email', 'course', 'unit', 'step', 'completed']],
    Lessons: [['course', 'unit', 'step', 'title', 'link', 'type', 'kind'], ['n5', 'sdd', 1, 'Share your game', '', 'code', ''], ['n5', 'sdd', 2, 'Share your quiz', '', 'code', ''], ['n5', 'sdd', 2, 'Extra program', '', 'code', 'extension']], Settings: [['setting', 'value', 'about'], ['edpuzzle', 'yes', '']] };
  const { context, send } = pretendScript(tabs);
  const at = { unit: 'sdd', step: 1, item: 'Share your game' };
  let n = 0;
  const act = (who, action, more) => send(who, action, Object.assign({ id: 'msg' + ++n }, at, more));
  const newest = r => r.code[0].messages.map(m => m.at).sort().pop();
  const pause = () => { const t = Date.now(); while (Date.now() < t + 2); }; // so each message has its own time

  assert.deepStrictEqual([send(amy, 'profile').github, send(amy, 'profile-save', { github: '' }).ok, tabs.Profiles], ['', true, undefined]);
  assert.match(send(amy, 'profile-save', { github: 'https://github.com/amy/game' }).error, /one repository/);
  assert.match(send('stranger@s.org', 'profile-save', { github: 'x' }).error, /on a course/);
  assert.deepStrictEqual([send(amy, 'profile-save', { github: 'Amy-B' }).github, send(amy, 'course').github, send(ben, 'course').github, send(head, 'profile-save', { github: 'head' }).github], ['https://github.com/Amy-B', 'https://github.com/Amy-B', '', 'https://github.com/head']);
  context.forget('marks');
  assert.strictEqual(send(amy, 'course').github, 'https://github.com/Amy-B', 'read from the sheet again');

  // Sharing the link is what finishes the step.
  assert.strictEqual(send(amy, 'course').units[0].steps[0].todo.code, 1);
  assert.match(act(amy, 'complete').error, /share your source code/);
  assert.match(act(amy, 'code-share', { link: 'https://github.com/amy' }).error, /not one repository/);
  assert.match(act(amy, 'code-share', { step: 2, item: 'Share your quiz', link: repoLink }).error, /earlier steps/);
  assert.match(act(amy, 'code-reply', { text: 'hello' }).error, /Share your code first/);
  assert.match(act('stranger@s.org', 'code-share', { link: repoLink }).error, /access/);
  const first = act(amy, 'code-share', { id: 'same1', link: repoLink + '.git', note: '=1+1' });
  assert.deepStrictEqual([first.units[0].steps[0].ready, first.code[0].link, first.code[0].messages[0].text, first.notifications], [true, repoLink, '=1+1', 0]);
  act(amy, 'code-share', { id: 'same1', link: repoLink, note: '=1+1' });
  assert.deepStrictEqual([tabs.Code.length, tabs.Activity.length, tabs.Activity[1][5], readCode(tabs.Code[1][9]).messages.length, tabs.Code[1][6]], [2, 2, 'shared', 1, 'new'], 'sent twice, saved once');
  assert.strictEqual(act(amy, 'complete').ok, true);
  assert.strictEqual(send(ben, 'course').code.length, 0, 'nobody else sees it');

  // The teacher is told, and asks a question.
  const news = send(head, 'notifications');
  assert.deepStrictEqual([news.notifications, news.list[0].kind, news.list[0].email, news.list[0].what, send(head, 'mycourses').notifications], [1, 'code-new', amy, 'share', 1]);
  assert.deepStrictEqual([send(ben, 'notifications').list, send(amy, 'notifications').list], [[], []]);
  ['code-load', 'code-answer'].forEach(action => assert.match(act(amy, action, { email: amy, looked: true }).error, /not an administrator/));
  const page = send(head, 'code-load');
  assert.deepStrictEqual([page.threads[0].github, page.threads[0].waiting, page.threads[0].groups, page.asked.map(a => [a.item, a.optional, a.students.filter(s => s.shared).length, a.students.length])],
    ['https://github.com/Amy-B', true, ['Set A'], [['Share your game', false, 1, 2], ['Share your quiz', false, 0, 2], ['Extra program', true, 0, 2]]]);
  const seen = newest(first);
  pause();
  const update = act(amy, 'code-share', { link: repoLink, note: 'Fixed it' }); // while the teacher is writing
  pause();
  let teacher = act(head, 'code-answer', { email: amy, upTo: seen, kind: 'question', text: 'Why a while loop?' });
  assert.deepStrictEqual([teacher.threads[0].waiting, teacher.threads[0].todo], [true, 'question'], 'the update the teacher had not seen is still new');
  assert.strictEqual(send(head, 'notifications').list[0].what, 'update');
  teacher = act(head, 'code-answer', { email: amy, upTo: newest(update), looked: true });
  assert.deepStrictEqual([teacher.threads[0].waiting, teacher.notifications], [false, 0]);
  assert.match(act(head, 'code-answer', { email: ben, looked: true }).error, /isn’t in the course sheet/);
  assert.match(act(head, 'code-answer', { email: amy, kind: 'shout', text: 'x' }).error, /question or a comment/);

  // The student has to answer a question, and only has to read a comment.
  const told = send(amy, 'notifications');
  assert.deepStrictEqual([told.notifications, told.list[0].kind, told.list[0].ask, told.list[0].note], [1, 'code', 'question', 'Why a while loop?']);
  const asked = newest(send(amy, 'course'));
  assert.strictEqual(act(amy, 'code-seen', { upTo: asked }).notifications, 1, 'reading a question does not answer it');
  assert.match(act(amy, 'code-reply', { text: ' ', upTo: asked }).error, /Write your reply/);
  pause();
  const replied = act(amy, 'code-reply', { text: 'I don’t know how many guesses they need.', upTo: asked });
  assert.deepStrictEqual([replied.notifications, replied.code[0].todo, send(head, 'notifications').list[0].what], [0, '', 'reply']);
  pause();
  act(head, 'code-answer', { email: amy, upTo: newest(replied), kind: 'comment', text: 'Good reason.' });
  const comment = send(amy, 'course');
  assert.deepStrictEqual([comment.notifications, comment.code[0].todo], [1, 'comment']);
  assert.strictEqual(act(amy, 'code-seen', { upTo: newest(comment) }).notifications, 0);
  assert.deepStrictEqual(send(amy, 'notifications').list.map(x => x.open), [false], 'kept in the list once read');
  assert.strictEqual(send(head, 'notifications').notifications, 0, 'reading it is not news for the teacher');

  // The daily email lists code nobody has looked at.
  act(ben, 'code-share', { link: 'https://github.com/ben/game' });
  const sent = [], props = {};
  Object.assign(context, { MailApp: { sendEmail: m => sent.push(m) }, PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; } }) } });
  assert.strictEqual(context.sendSupportEmail(), 1);
  assert.match(sent[0].subject, /1 piece of code to look at/);
  assert.match(sent[0].body, /ben@s\.org shared Share your game \(n5\): https:\/\/github\.com\/ben\/game/);

  // Taking the item out of the course takes its notification away. The builder can save one with no link.
  act(head, 'code-answer', { email: ben, upTo: '9', kind: 'question', text: 'What does this do?' });
  assert.strictEqual(send(ben, 'notifications').notifications, 1);
  tabs.Lessons.splice(1, 1);
  context.forget('static');
  assert.strictEqual(send(ben, 'notifications').notifications, 0);
  assert.strictEqual(cleanCourse('n5', [{ unit: 'sdd', step: 1, title: 'Share your game', type: 'code' }], []).lessons[0].type, 'code');

  // A full thread refuses more, so it always fits in a cell.
  const data = { access: [{ email: amy, course: 'n5', units: 'all' }], lessons: [{ course: 'n5', unit: 'sdd', step: 1, title: at.item, type: 'code', link: '' }], progress: [], activity: [] };
  const big = { link: repoLink, messages: Array.from({ length: 60 }, (x, i) => ({ id: 'm' + i, by: 'student', kind: 'share', text: 'x'.repeat(740), at: '2027-01-01T00:00:00.000Z' })) };
  assert.match(studentCode(amy, 'n5', Object.assign({ action: 'code-share', id: 'more1', link: repoLink, note: 'x'.repeat(400) }, at), data, [Object.assign({ email: amy, course: 'n5', messages: big }, at)], new Date()).error, /no room/);
}

// What students bring from National 5 into Higher
{
  const { BUILDS_ON, FINAL_SOURCE, FINAL_PARTS, finalMarks, supportBefore, beforeGroups, beforeReasons, movedOn } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
  const file = id => lessonRows(require(path.join(__dirname, '..', 'courses', 'data', id + '.json')), 'https://x/');
  const lessons = file('higher').concat(file('n5'), file('ah'));
  // Every lesson named is in the course files, so a renamed one is noticed here.
  const has = (course, unit, title) => lessons.some(l => l.course === course && l.unit === unit && l.title === title);
  [['higher', 'n5'], ['ah', 'higher']].forEach(([course, before]) => BUILDS_ON[course].forEach(([unit, title, ...from]) => {
    assert.ok(has(course, unit, title), title);
    assert.ok(from.length, title);
    from.forEach(t => assert.ok(Array.isArray(t) ? has(before, ...t) : has(before, unit, t), String(t)));
  }));

  const n5 = (unit, step, event, item, detail) => ({ email: 'Amy@s.org', course: 'n5', unit, step, item, event, detail, time: '2026-05-01T10:00:00Z' });
  const mark = (unit, step, source, task, value, max, released, date) => ({ email: 'amy@s.org', course: 'n5', unit, step, source, task, mark: value, max, released, date: date || '2026-05-01' });
  const d = {
    access: [{ email: 'amy@s.org', course: 'higher', units: 'all' }, { email: 'new@s.org', course: 'higher', units: 'all' }, { email: 'cat@s.org', course: 'n5', units: 'all' }],
    lessons, checks: [], links: [], scores: [], reflections: [],
    progress: [{ email: 'amy@s.org', course: 'n5', unit: 'cs', step: 1, completed: '2026-04-01' }],
    activity: [n5('cs', 1, 'confidence', 'Confidence', '1'), n5('cs', 3, 'confidence', 'Confidence', '1'), n5('cs', 3, 'confidence', 'Confidence', '3'),
      n5('cs', 4, 'quiz', 'Text quiz', '1/4'), n5('cs', 9, 'attempt', 'Q', 'x'), n5('cs', 9, 'attempt', 'Q', 'x'), n5('cs', 9, 'attempt', 'Q', 'x')],
    marks: [mark('cs', 5, 'Achieve', 'Graphics', 4, 10, 'no')]
  };
  // She isn't on National 5 in Access any more, and it is still found.
  const found = supportBefore('amy@s.org', 'higher', d);
  assert.deepStrictEqual(Array.from(found.keys()).sort(), ['cs|1', 'cs|11', 'cs|12', 'cs|13', 'cs|2', 'cs|5', 'cs|6'], 'the latest rating counts, so floating point is fine');
  assert.deepStrictEqual(['cs|1', 'cs|5', 'cs|6', 'cs|11'].map(k => beforeReasons(found.get(k)[0])), ['rated 😟', 'scored 25%', 'scored 40%', '1 question wrong 3 times or more']);
  assert.strictEqual(supportBefore('new@s.org', 'higher', d).size, 0);
  assert.strictEqual(supportBefore('amy@s.org', 'n5', d).size, 0, 'nothing comes before National 5 here');

  // What she sees: a note and the lesson, only on steps she has reached.
  const step = no => courseView('amy@s.org', 'higher', d).find(u => u.unit === 'cs').steps[no - 1];
  assert.deepStrictEqual([step(1).lookBack.course, step(1).lookBack.lessons[0].step, step(1).links.map(l => l.key)], ['n5', 1, ['n5/cs/1']]);
  assert.strictEqual(step(2).lookBack, undefined, 'locked');
  assert.deepStrictEqual(courseView('new@s.org', 'higher', d)[0].steps[0].links, [], 'nobody else sees the link');
  const opened = handleRequest('amy@s.org', 'higher', { action: 'link-event', unit: 'cs', step: 1, link: 'n5/cs/1', item: 'Lesson 101 - Introduction to Binary' }, d);
  assert.ok(opened.ok, opened.error);
  d.activity.push(...opened.add.Activity);
  d.links = [{ course: 'higher', unit: 'cs', step: 1, level: 'easier', to_course: 'n5', to_unit: 'cs', to_step: 1, title: 'Lesson 101 - Introduction to Binary' }];
  assert.strictEqual(step(1).links.length, 1, 'not twice when it is in the Links tab');
  d.links = [{ course: 'higher', unit: 'sdd', step: 1, level: 'easier', to_course: 'n5', to_unit: 'cs', to_step: 1, title: 'Lesson 101 - Introduction to Binary' }];
  assert.ok(supportBefore('amy@s.org', 'higher', d).has('sdd|1'), "a teacher's own link counts too");
  d.links = [];
  // A mark she hasn't been shown never reaches her page, but her teacher sees it.
  d.activity.push(...[1, 2, 3, 4, 5].map(no => Object.assign(n5('cs', no, 'known', 'Show what you know', '1/1'), { course: 'higher' })));
  assert.strictEqual(step(6).state, 'open');
  assert.deepStrictEqual([step(6).lookBack, step(6).links], [null, []]);
  const amy = () => adminView(d).find(c => c.course === 'higher').students.find(s => s.email === 'amy@s.org').brought;
  assert.deepStrictEqual(amy().needs.map(n => n.step), [6, 11, 12, 13], 'not the steps she has passed');
  d.marks[0].released = 'yes';
  assert.strictEqual(step(6).lookBack.lessons[0].reasons[0].percent, 40);
  d.activity.push(Object.assign(n5('cs', 6, 'confidence', 'Confidence', '3'), { course: 'higher' }));
  assert.deepStrictEqual([step(6).lookBack, amy().needs.map(n => n.step)], [null, [11, 12, 13]], 'it goes once she feels ready');
  assert.deepStrictEqual([amy().course, amy().done, amy().final], ['n5', 1, null]);
  const higher = adminView(d).find(c => c.course === 'higher');
  assert.strictEqual(higher.students.find(s => s.email === 'new@s.org').brought, null);
  assert.deepStrictEqual(beforeGroups(higher.units, higher.students).map(g => [g.unit, g.step, g.students.length]), [['cs', 11, 1], ['cs', 12, 1], ['cs', 13, 1]]);

  // The same from Higher into Advanced Higher, including a lesson in another unit. National 5 isn't used there.
  {
    const up = { ...d, access: [{ email: 'amy@s.org', course: 'ah', units: 'all' }], progress: [],
      activity: d.activity.concat([['wdd', 8, '1'], ['dbdd', 2, '2']].map(([unit, no, rating]) => Object.assign(n5(unit, no, 'confidence', 'Confidence', rating), { course: 'higher' }))) };
    assert.deepStrictEqual(Array.from(supportBefore('amy@s.org', 'ah', up).keys()), ['dbdd|1', 'dbdd|2', 'testing|1']);
    const db = courseView('amy@s.org', 'ah', up).find(u => u.unit === 'dbdd').steps[0];
    assert.deepStrictEqual([db.lookBack.course, db.links.map(l => l.key)], ['higher', ['higher/dbdd/2']]);
    assert.deepStrictEqual([adminView(up).find(c => c.course === 'ah').students[0].brought.course, movedOn('higher', up.access).length, FINAL_PARTS.higher.length], ['higher', 1, 2]);
  }

  // Final marks, added after she has left National 5
  assert.deepStrictEqual(movedOn('n5', d.access).map(s => s.email), ['amy@s.org', 'new@s.org']);
  assert.deepStrictEqual([movedOn('higher', d.access), marksView('n5', d).movedOn.length], [[], 2]);
  FINAL_PARTS.n5.forEach((p, i) => {
    const change = saveMarks('n5', { key: '', task: { unit: p.unit, source: FINAL_SOURCE, task: p.task + ' 2026', max: p.max, date: '2026-08-04', released: false }, marks: [{ email: 'amy@s.org', mark: [50, 18][i] }] }, d);
    assert.ok(change.ok, change.error);
    d.marks.push(...change.append);
  });
  assert.match(saveMarks('n5', { key: '', task: { source: 'Other', task: 'T', max: 5 }, marks: [{ email: 'nobody@s.org', mark: 1 }] }, d).error, /not registered/);
  assert.deepStrictEqual([amy().final.paper.mark, amy().final.assignment.percent, amy().final.total], [50, 45, { mark: 68, max: 120, percent: 57 }]);
  assert.strictEqual(amy().units.assignment.percent, 45);
  assert.strictEqual(finalMarks([mark('', '', FINAL_SOURCE, 'Question paper 2027', 60, 80, 'no', '2027-08-03'), mark('', '', FINAL_SOURCE, 'Question paper 2026', 30, 80, 'no', '2026-08-04')]).paper.mark, 60, 'the newest, after a resit');
  assert.deepStrictEqual([finalMarks([]), finalMarks([mark('', '', FINAL_SOURCE, 'Question paper', 60, 80, 'no')]).total], [null, null]);
}

// How far I've come: then and now, strengths, and what a student chooses to show
{
  const { readGrowth, applyGrowth, growthAsking, growthView, growthNotices } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));
  const change = (a, c, day) => applyGrowth(a, c, new Date(day + 'T10:00:00Z'));
  assert.deepStrictEqual([readGrowth('not json'), readGrowth(null).beyond], [{ answers: [], skipped: [], strengths: [], beyond: { matters: '', meets: '' } }, { matters: '', meets: '' }]);
  let a = change(null, { text: { enjoyed: ' Loops ' } }, '2026-12-07').answers;
  assert.deepStrictEqual([a.answers[0].period, a.answers[0].text, a.answers[0].share], ['2026-2', { enjoyed: 'Loops', surprised: '', next: '' }, false], 'private unless they say so');
  a = change(a, { text: { enjoyed: 'Arrays' }, share: true }, '2026-12-08').answers;
  a = change(a, { text: { enjoyed: 'Recursion' } }, '2027-03-02').answers;
  assert.deepStrictEqual(a.answers.map(x => [x.period, x.text.enjoyed, x.share]), [['2026-2', 'Arrays', true], ['2027-1', 'Recursion', false]]);
  assert.strictEqual(change(a, { shared: { period: '2026-2', on: false } }, '2027-03-02').answers.answers[0].share, false);
  assert.deepStrictEqual([change(a, { text: {} }, '2027-03-03').answers.answers.length, change(null, { text: {} }, '2027-03-03').ok, change(a, { text: { next: 'x'.repeat(1001) } }, '2027-03-03').ok, change(a, { beyond: { matters: 'x'.repeat(601) } }, '2027-03-03').ok], [1, false, false, false]);
  const off = [{ start: '2026-12-18', end: '2027-01-04', name: 'Christmas' }], asking = (x, day) => growthAsking(readGrowth(x), day, off);
  assert.deepStrictEqual(['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-06', '2027-03-01', '2027-07-31'].map(d => asking(null, d)), [false, true, false, false, true, false]);
  const skipped = change(null, { skip: true }, '2026-12-01').answers;
  assert.deepStrictEqual([asking(a, '2026-12-09'), asking(skipped, '2026-12-02'), asking(skipped, '2027-03-02')], [false, false, true]);

  // Only what has gone up is shown, by the first and last days it was rated.
  const rate = (step, day, detail) => ({ course: 'n5', unit: 'sdd', step, event: 'confidence', detail, time: day + 'T10:00:00Z' });
  const reflected = (task, date, useful) => ({ course: 'n5', unit: 'cs', source: 'Check test', task, status: 'done', time: '2027-01-01T00:00:00Z', date, answers: JSON.stringify({ useful, plan: [] }) });
  const tests = [reflected('Second', '2026-11-01', 'Past papers'), reflected('First', '2026-09-01', 'My notes')];
  const seen = growthView({ growth: a, holidays: off, lessons: [1, 2, 3].map(step => ({ course: 'n5', unit: 'sdd', step, title: 'Lesson ' + step, focus: step === 1 ? 'Loops' : '' })),
    activity: [rate(1, '2026-09-01', '1'), rate(1, '2026-10-01', '2'), rate(1, '2026-12-01', '4'), Object.assign(rate(1, '2026-12-01', 'I practised'), { event: 'review' }), rate(2, '2026-09-01', '4'), rate(2, '2026-10-01', '1'), rate(3, '2026-09-01', '1'), rate(3, '2026-09-01', '4')],
    reflections: tests.concat(Object.assign(reflected('Unfinished', '2026-08-01', 'x'), { status: 'started' })), marks: tests,
    projects: [{ course: 'n5', answers: { originals: [{ id: 'o1', at: '2026-10-01T10:00:00Z', title: 'Bus Buddy' }] } }], code: [{ course: 'n5', item: 'Share your game', messages: { link: 'https://github.com/amy/game', messages: [{ id: 'm1', by: 'student', kind: 'share', at: '2026-11-01T10:00:00Z' }] } }] }, '2027-03-03');
  assert.deepStrictEqual(seen.feelings.map(f => [f.title, f.then.rating, f.now.rating, f.did]), [['Loops', 1, 4, 'I practised']]);
  assert.deepStrictEqual(seen.words.map(w => [w.label, w.then.text, w.now.text]), [['What did you enjoy?', 'Arrays', 'Recursion'], ['What helped me most when I revised', 'My notes', 'Past papers']], 'reflections are in the order of the tests');
  assert.deepStrictEqual([seen.made.map(m => m.title), seen.current.text.enjoyed, seen.before.length], [['game', 'Bus Buddy'], 'Recursion', 1]);

  // Through the script
  const amy = 'amy@s.org', ben = 'ben@s.org', head = 'head@s.org';
  const tabs = { Admins: [['email', 'name'], [head, '']], Access: [['email', 'course', 'units', 'groups'], [amy, 'n5', 'all', 'Set A'], [ben, 'n5', 'all', '']], Activity: [['email', 'course', 'unit', 'step', 'item', 'event', 'detail', 'time']], Checks: [['course']],
    Progress: [['email', 'course', 'unit', 'step', 'completed']], Lessons: [['course', 'unit', 'step', 'title', 'link', 'type']], Settings: [['setting', 'value', 'about'], ['edpuzzle', 'yes', '']] };
  const { context, send } = pretendScript(tabs);
  const save = (who, c) => send(who, 'growth-save', { change: c });
  assert.deepStrictEqual([send(amy, 'growth').words, tabs.Growth], [[], undefined], 'nothing is written by looking');
  assert.match(send('stranger@s.org', 'growth').error, /on a course/);
  assert.match(save(head, { text: { enjoyed: 'x' } }).error, /Only students/);
  assert.strictEqual(save(amy, { text: { enjoyed: 'A secret' }, beyond: { matters: '=fiddle', meets: '' } }).current.text.enjoyed, 'A secret');
  ['strengths-load', 'strengths-save'].forEach(action => assert.match(send(amy, action, { email: ben, strength: { id: 'str1', text: 'x' } }).error, /not an administrator/));
  const page = send(head, 'strengths-load');
  assert.deepStrictEqual([JSON.stringify(page).includes('A secret'), page.students.find(s => s.email === amy).beyond.matters], [false, '=fiddle'], 'the teacher is only sent what they are told is read');
  assert.deepStrictEqual([[...tabs.Growth[0]].slice(0, 3), [...tabs.Growth[1]].slice(0, 3), tabs.Growth[1].slice(0, 5).join().includes('A secret')], [['email', 'strengths', 'beyond_computing'], [amy, '', '=fiddle'], false]);
  const give = { email: amy, strength: { id: 'str1', text: 'You explain things well.' } };
  send(head, 'strengths-save', give);
  assert.strictEqual(send(head, 'strengths-save', give).students.find(s => s.email === amy).strengths.length, 1, 'sent twice, saved once');
  assert.strictEqual(send(head, 'strengths-load').students[0].email, ben, 'whoever has waited longest is first');
  assert.match(send(head, 'strengths-save', { email: 'cat@s.org', strength: { id: 'str2', text: 'x' } }).error, /isn’t on this course/);
  const told = send(amy, 'notifications');
  assert.deepStrictEqual([told.notifications, told.list[0].kind, told.list[0].note, send(ben, 'notifications').notifications], [1, 'strength', 'You explain things well.', 0]);
  const after = save(amy, { seen: ['str1'] });
  assert.deepStrictEqual([after.notifications, after.strengths[0].seen, after.current.text.enjoyed, after.beyond.matters], [0, true, 'A secret', '=fiddle']);
  assert.strictEqual(send(head, 'strengths-save', { email: amy, remove: 'str1' }).students.find(s => s.email === amy).strengths.length, 0);
  assert.deepStrictEqual([send(amy, 'growth').strengths, send(ben, 'growth').current], [[], null]);
  save(amy, { text: { enjoyed: 'Shown' }, share: true });
  assert.strictEqual(send(head, 'strengths-load').students.find(s => s.email === amy).shared[0].text.enjoyed, 'Shown');
  context.askIn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepStrictEqual([send(ben, 'notifications').list.map(x => x.kind), send(amy, 'notifications').notifications, save(ben, { skip: true }).notifications], [['looking-back'], 0, 0]);
}

// What a browser sends with a practice score is kept as text.
{
  const tabs = { Admins: [['email', 'name']], Access: [['email', 'course', 'units', 'groups'], ['amy@s.org', 'n5', 'all', '']],
    Lessons: [['course', 'unit', 'step', 'type', 'title', 'link'], ['n5', 'cs', 1, 'practice', 'Binary', 'https://x']], Checks: [['course', 'unit', 'step', 'question', 'answer']],
    Progress: [['email', 'course', 'unit', 'step', 'completed']], Activity: [['email', 'course', 'unit', 'step', 'item', 'event', 'detail', 'time']],
    Scores: [['email', 'course', 'unit', 'step', 'item', 'resource', 'score', 'max', 'percent', 'detail', 'time']] };
  const { send } = pretendScript(tabs), sent = { resource: '=1+1', score: 1, max: 2, detail: '=2+2' };
  assert.strictEqual(send('amy@s.org', 'practice-score', sent).ok, true);
  assert.strictEqual(send('amy@s.org', 'score', Object.assign({ unit: 'cs', step: 1, item: 'Binary' }, sent)).ok, true);
  assert.deepStrictEqual(tabs.Scores.slice(1).map(r => [r[4], r[5], r[9]]), [['Practice page', '=1+1', '=2+2'], ['Binary', '=1+1', '=2+2']]);
}

console.log('All access rule tests passed.');
