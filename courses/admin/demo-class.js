// The made-up class for the demo of the teacher pages (dashboard and progress report): the rows
// their course sheet would have. Its marks and reflections are demoMarks and demoClassReflections in courses.js.

/** course is courses/data/higher.json, and before is n5.json for the pages that show what students bring from it. Returns the tabs adminView and studentReport read. */
function demoClass(course, before) {
  const lessons = lessonRows(course, new URL('../../', location.href).href);
  demoFocus(lessons);
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const access = [], progress = [], activity = [];
  const day = 86400000;
  DEMO_CLASS.forEach((name, i) => {
    const email = `${name}@demo-school.org`;
    const units = i % 4 === 3 ? 'cs, sdd' : 'all';
    access.push({ email, course: 'higher', units, groups: i % 2 ? 'Set B' : 'Set A' });
    const unitIds = units === 'all' ? course.units.map(u => u.id) : ['cs', 'sdd'];
    unitIds.forEach(unit => {
      const steps = [...new Set(lessons.filter(l => l.unit === unit).map(l => l.step))];
      const done = Math.floor(rand() * rand() * (steps.length + 1) * 1.6) % (steps.length + 1);
      const daysAgo = Math.floor(rand() * 20);
      steps.slice(0, done).forEach((step, k) => progress.push({ email, course: 'higher', unit, step, completed: new Date(Date.now() - (daysAgo + done - k) * day).toISOString() }));
      // Made-up confidence ratings for the steps this student has reached.
      steps.slice(0, done + 1).forEach(step => {
        if (rand() < 0.6) activity.push({ email, course: 'higher', unit, step, item: 'Confidence', event: 'confidence', detail: String(1 + Math.floor(rand() * 4)), time: new Date(Date.now() - Math.floor(rand() * 14) * day).toISOString() });
      });
      if (rand() < 0.3) for (let a = 0; a < 1 + Math.floor(rand() * 4); a++) activity.push({ email, course: 'higher', unit, step: done + 1, item: 'An example check question', event: 'attempt', detail: 'an example wrong answer', time: new Date(Date.now() - daysAgo * day).toISOString() });
    });
  });
  // One student has done "show what you know" at the start of a unit.
  [[1, 'known', '3/3'], [2, 'known', '2/2'], [3, 'known-miss', '1/2 · Wrong: Q2: an example wrong answer']].forEach(([step, event, detail]) =>
    activity.push({ email: 'lewis.m@demo-school.org', course: 'higher', unit: 'sdd', step, item: SHOW_ITEM, event, detail, time: new Date(Date.now() - 2 * day).toISOString() }));
  // Two made-up rounds of reviews: one last week (in the archive), one this week.
  const at = days => new Date(Date.now() - days * day).toISOString();
  const row = (who, event, detail, days) => activity.push({ email: who + '@demo-school.org', course: 'higher', unit: 'cs', step: 1, item: event === 'confidence' ? 'Confidence' : 'Review', event, detail, time: at(days) });
  ['amy.b', 'ben.c'].forEach(who => row(who, 'review-request', 'Binary group at lunchtime', 10));
  row('amy.b', 'review', 'We practised converting numbers with the place value table.', 9); row('amy.b', 'confidence', '3', 9);
  row('ben.c', 'review', 'Went over how to count in binary using fingers.', 8); row('ben.c', 'confidence', '4', 8);
  ['chloe.d', 'daniel.e'].forEach(who => row(who, 'review-request', 'Worked through examples on the whiteboard', 2));
  row('chloe.d', 'review', 'Did more examples and checked them with a partner.', 1); row('chloe.d', 'confidence', '3', 1);
  // Made-up work in lessons linked from the first Computer Systems step.
  const link = (who, event, item, detail, days) => activity.push({ email: who + '@demo-school.org', course: 'higher', unit: 'cs', step: 1, item, event, detail, time: at(days) });
  link('ben.c', 'link-opened', 'Binary slides', 'easier · n5/cs/1 · Binary', 3);
  link('ben.c', 'link-attempt', 'What is 1010 in denary?', 'easier · n5/cs/1 · Binary · 12', 3);
  link('ben.c', 'link-answered', 'What is 1010 in denary?', 'easier · n5/cs/1 · Binary · 10', 3);
  link('erin.f', 'link-opened', 'Binary slides', 'easier · n5/cs/1 · Binary', 1);
  link('grace.h', 'link-opened', 'Data structures practice', 'harder · ah/sdd/1 · Data structures', 2);
  link('grace.h', 'link-score', 'Data structures practice', 'harder · ah/sdd/1 · Data structures · 7/9', 2);
  const score = (who, percent, days) => ({ email: who + '@demo-school.org', course: '', unit: '', step: '', item: 'Practice page', resource: 'twos', score: percent, max: 100, time: at(days) });
  // Check questions, and what the students typed.
  const checks = [
    { course: 'higher', unit: 'cs', step: 1, question: 'What is the largest whole number you can store in 8 bits (not two\'s complement)?', answer: '255' },
    { course: 'higher', unit: 'cs', step: 2, question: 'Write −5 as an 8-bit two\'s complement number.', answer: '11111011 | 1111 1011' }
  ];
  const typed = (who, step, tries, days) => tries.forEach((answer, i) => activity.push({ email: who + '@demo-school.org', course: 'higher', unit: 'cs', step, item: checks[step - 1].question,
    event: i === tries.length - 1 ? 'answered' : 'attempt', detail: answer, time: at(days) }));
  typed('amy.b', 1, ['256', '255'], 12);
  typed('amy.b', 2, ['10000101', '11111010', '11111011'], 6);
  typed('ben.c', 1, ['128', '255'], 10);
  typed('chloe.d', 1, ['255'], 9);
  // Three students are below the pass mark in the first quiz of Software Design.
  [['daniel.e', [1, 1]], ['erin.f', [1, 2, 2]], ['grace.h', [0, 2]]].forEach(([who, tries]) => {
    const email = who + '@demo-school.org';
    for (let i = progress.length - 1; i >= 0; i--) if (progress[i].email === email && progress[i].unit === 'sdd') progress.splice(i, 1);
    tries.forEach((n, i) => activity.push({ email, course: 'higher', unit: 'sdd', step: 1, item: 'Waterfall quiz', event: 'quiz', detail: `${n}/3`, time: at(3 - i) }));
  });
  // Amy has finished the first steps, so there is always one full report to look at.
  [1, 2, 3].forEach(step => {
    const had = progress.find(p => p.email === 'amy.b@demo-school.org' && p.unit === 'cs' && p.step === step);
    if (had) had.completed = at(15 - step * 3);
    else progress.push({ email: 'amy.b@demo-school.org', course: 'higher', unit: 'cs', step, completed: at(15 - step * 3) });
  });
  const scores = [score('amy.b', 56, 6), score('amy.b', 89, 2), score('ben.c', 33, 5)];
  const marks = demoMarks();
  if (before) {
    // What the class did in National 5 last year. Two of them didn't take it.
    const old = lessonRows(before, new URL('../../', location.href).href);
    demoFocus(old);
    lessons.push(...old);
    DEMO_CLASS.slice(0, 10).forEach((name, i) => {
      const n5 = { email: `${name}@demo-school.org`, course: 'n5' };
      new Set(old.filter(l => l.unit !== 'revision').map(l => l.unit + '|' + l.step)).forEach(key => {
        const [unit, step] = key.split('|');
        progress.push(Object.assign({ unit, step: Number(step), completed: at(240) }, n5));
        if (rand() < 0.35) activity.push(Object.assign({ unit, step: Number(step), item: 'Confidence', event: 'confidence', detail: String(rand() < 0.25 ? 2 : 3), time: at(240) }, n5));
      });
      const mark = (unit, source, task, value, max) => marks.push(Object.assign({ unit, step: '', source, task, mark: value, max, date: demoDay(130), released: 'yes' }, n5));
      mark('sdd', 'Check test', 'Software Design check test', [24, 11, 19, 9, 26, 17, 28, 14, 21, 16][i], 30);
      mark('', FINAL_SOURCE, 'Question paper', [66, 38, 55, 33, 68, 47, 74, 41, 58, 45][i], 80);
      mark('assignment', FINAL_SOURCE, 'Assignment', [34, 22, 30, 18, 33, 27, 37, 19, 31, 25][i], 40);
    });
  }
  return { access, lessons, progress, activity, checks, quizzes: DEMO_QUIZZES, passMarks: DEMO_PASS_MARKS, marks, reflections: demoClassReflections(), scores };
}
