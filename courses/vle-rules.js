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
 */
function courseView(email, course, data) {
  const allowed = allowedUnits(email, course, data.access);
  if (!allowed.length) return [];

  const byUnit = new Map();
  data.lessons.forEach(row => {
    if (norm(row.course) !== norm(course)) return;
    const unit = norm(row.unit);
    if (!allowed.includes('*') && !allowed.includes(unit)) return;
    if (!byUnit.has(unit)) byUnit.set(unit, new Map());
    const steps = byUnit.get(unit);
    const step = Number(row.step) || 1;
    if (!steps.has(step)) steps.set(step, { step: step, section: '', items: [] });
    const entry = steps.get(step);
    if (row.section && !entry.section) entry.section = String(row.section);
    entry.items.push({ type: norm(row.type) || 'link', title: String(row.title || ''), link: String(row.link || '') });
  });

  return Array.from(byUnit.entries()).map(([unit, stepMap]) => {
    const done = completedSteps(email, course, unit, data.progress);
    let open = true; // the first step not yet done is open; everything after it is locked
    const steps = Array.from(stepMap.values()).sort((a, b) => a.step - b.step).map(s => {
      let state;
      if (done.has(s.step)) state = 'done';
      else if (open) { state = 'open'; open = false; }
      else state = 'locked';
      const items = s.items.map(item => state === 'locked' ? { type: item.type, title: item.title } : item);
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
        rows.push({ course: course.id, unit: unit.id, step: step, section: section.title, type: item.type, title: item.title, link: link });
      });
    });
  });
  return rows;
}

if (typeof module !== 'undefined') module.exports = { allowedUnits, courseView, canComplete, lessonRows };
