// Access rules for the CSTeach course pages.
// Used in three places, so keep it plain JavaScript with no browser or Apps Script calls:
//   - the Google Apps Script (paste this file into the script project as Rules.gs)
//   - the demo mode of courses/learn.html
//   - apps-script/test.js and apps-script/lessons-csv.js in Node

const norm = value => String(value == null ? '' : value).trim().toLowerCase();

/** Unit ids this student may open in a course, or ['*'] for every unit. */
function allowedUnits(email, course, access) {
  const units = [];
  access.forEach(row => {
    if (norm(row.email) !== norm(email) || norm(row.course) !== norm(course)) return;
    String(row.units || '').split(/[,\s]+/).map(norm).filter(Boolean).forEach(u => units.push(u === 'all' ? '*' : u));
  });
  return units;
}

/** Group names this student is in for a course, from the "groups" column of Access. */
function studentGroups(email, course, access) {
  const groups = [];
  access.forEach(row => {
    if (norm(row.email) !== norm(email) || norm(row.course) !== norm(course)) return;
    String(row.groups || '').split(',').map(norm).filter(Boolean).forEach(g => groups.push(g));
  });
  return groups;
}

/**
 * Whether a Lessons row is for this student. A blank "students" cell means everyone;
 * otherwise it is a comma-separated list of email addresses and/or group names.
 */
function isForStudent(row, email, groups) {
  const list = String(row.students || '').split(',').map(norm).filter(Boolean);
  if (!list.length) return true;
  return list.some(who => who === norm(email) || groups.includes(who));
}

/** "support" and "extension" rows are optional extras; anything else is the main lesson. */
function kindOf(row) {
  const kind = norm(row.kind);
  if (kind.startsWith('support')) return 'support';
  if (kind.startsWith('ext')) return 'extension';
  return 'core';
}

function completedSteps(email, course, unit, progress) {
  const done = new Set();
  progress.forEach(row => {
    if (norm(row.email) === norm(email) && norm(row.course) === norm(course) && norm(row.unit) === norm(unit)) {
      done.add(Number(row.step));
    }
  });
  return done;
}

/**
 * What one student sees in one course: for each unit they can open, its steps in order,
 * each marked done, open (the next one to do) or locked. Locked steps have no links.
 * Each item has a kind: core, support or extension. Support and extension rows appear
 * in the step with the same number, only for the students they are given to, and
 * never stop a student finishing the step.
 */
function courseView(email, course, data) {
  const allowed = allowedUnits(email, course, data.access);
  if (!allowed.length) return [];
  const groups = studentGroups(email, course, data.access);

  const byUnit = new Map();
  data.lessons.forEach(row => {
    if (norm(row.course) !== norm(course)) return;
    const unit = norm(row.unit);
    if (!allowed.includes('*') && !allowed.includes(unit)) return;
    if (!isForStudent(row, email, groups)) return;
    if (!byUnit.has(unit)) byUnit.set(unit, new Map());
    const steps = byUnit.get(unit);
    const step = Number(row.step) || 1;
    if (!steps.has(step)) steps.set(step, { step: step, section: '', items: [] });
    const entry = steps.get(step);
    if (row.section && !entry.section) entry.section = String(row.section);
    entry.items.push({ kind: kindOf(row), type: norm(row.type) || 'link', title: String(row.title || ''), link: String(row.link || '') });
  });

  return Array.from(byUnit.entries()).map(([unit, stepMap]) => {
    const done = completedSteps(email, course, unit, data.progress);
    let open = true; // the first step not yet done is open; everything after it is locked
    const steps = Array.from(stepMap.values()).sort((a, b) => a.step - b.step).map(s => {
      let state;
      if (done.has(s.step)) state = 'done';
      else if (open) { state = 'open'; open = false; }
      else state = 'locked';
      const items = s.items.map(item => state === 'locked' ? { kind: item.kind, type: item.type, title: item.title } : item);
      return { step: s.step, section: s.section, state: state, items: items };
    });
    return { unit: unit, steps: steps };
  });
}

/** A student can only finish the step that is currently open (or repeat one already done). */
function canComplete(email, course, unit, step, data) {
  const view = courseView(email, course, data).find(u => u.unit === norm(unit));
  if (!view) return { ok: false, error: 'You do not have access to this unit.' };
  const target = view.steps.find(s => s.step === step);
  if (!target) return { ok: false, error: 'That step does not exist.' };
  if (target.state === 'locked') return { ok: false, error: 'Finish the earlier steps first.' };
  return { ok: true, already: target.state === 'done' };
}

/**
 * Turns a course file (courses/data/higher.json) into rows for the Lessons sheet.
 * Each slide deck starts a new step; notes, videos, quizzes and practice after it
 * join that step. siteUrl is where the site is published, for notes and practice links.
 */
function lessonRows(course, siteUrl) {
  const site = String(siteUrl || '').replace(/\/?$/, '/');
  const rows = [];
  course.units.forEach(unit => {
    let step = 0;
    unit.sections.forEach(section => {
      section.items.forEach((item, i) => {
        if (i === 0 || item.type === 'slides') step++;
        let link = item.url || '';
        if (item.type === 'slides') link = `https://docs.google.com/presentation/d/${item.slides}/present`;
        if (item.type === 'video') link = `https://www.youtube.com/watch?v=${item.youtube}`;
        if (item.type === 'notes') link = `${site}courses/notes.html?c=${course.id}&n=${item.notes}`;
        if (item.type === 'practice' && !/^https?:/.test(link)) link = site + link;
        rows.push({ course: course.id, unit: unit.id, step: step, section: section.title, type: item.type, title: item.title, link: link, kind: '', students: '' });
      });
    });
  });
  return rows;
}

if (typeof module !== 'undefined') module.exports = { allowedUnits, courseView, canComplete, lessonRows };
