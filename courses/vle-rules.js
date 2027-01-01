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

/** When the student finished (or showed they knew) their most recent step in a unit (ISO date), or ''. */
function badgeDate(email, course, unit, progress, knew) {
  let latest = 0;
  (knew || new Map()).forEach(time => { latest = Math.max(latest, new Date(time).getTime() || 0); });
  progress.forEach(row => {
    if (norm(row.email) !== norm(email) || norm(row.course) !== norm(course) || norm(row.unit) !== norm(unit)) return;
    const time = new Date(row.completed).getTime();
    if (time > latest) latest = time;
  });
  return latest ? new Date(latest).toISOString() : '';
}

/* ── Badges for showing understanding ──
 * A unit's badge needs every step finished and one of these:
 *   - the badge mark (80% unless Settings says otherwise) or more, on their best try, in every main quiz on the site in the unit
 *   - the badge mark or more in one of the unit's check tests, once its marks are shown to students
 * A step they showed they know ("show what you know") counts as finished, but its quizzes still need the badge mark.
 * Opening items, check questions (any number of tries) and practice scores (worked out in the browser)
 * don't show enough on their own. The Badges tab keeps each badge once it is earned: "how" says what
 * the student did. A row with no "how" is from when badges were for finishing a unit; it still counts
 * while every step is done.
 */
const BADGE_MARK = 80;

/** The percentage a badge needs, from the Settings rows (badge_mark, 1 to 100). */
function badgeMark(settings) {
  const row = (settings || []).find(r => norm(r.setting) === 'badge_mark');
  return (row && percentOf(row.value)) || BADGE_MARK;
}

/** A percentage typed in the sheet, as a whole number from 1 to 100, or 0 if it isn't one. */
function percentOf(cell) {
  // A cell formatted as a percentage holds 0.8 for 80%.
  const value = typeof cell === 'number' && cell > 0 && cell <= 1 ? cell * 100 : Number(norm(cell).replace(/%$/, '') || NaN);
  return value >= 1 && value <= 100 ? Math.round(value) : 0;
}

/* ── Pass marks ──
 * A unit can have a pass mark, set in the course builder and kept in Settings (setting "pass_mark higher/cs",
 * value 80). A student then needs that percentage, on their best try, in each main quiz on the site to finish
 * its step. Units without one work as before: any try will do. Steps already finished stay finished.
 *
 * After a try below the mark they open some support before the next one: the step's support items or easier
 * lessons, or its main items if it has neither. Activity is in the order things happened, so that is
 * anything opened since the try ("revisited" is written for an item they had opened before).
 * After STUCK_TRIES tries they are listed for the teacher, who can let them through ("let-through").
 */
const STUCK_TRIES = 2;
const SUPPORT_EVENTS = ['opened', 'watched', 'revisited', 'link-opened'];

/** { "higher|cs": 80 } from the Settings rows. */
function passMarks(settings) {
  const marks = {};
  (settings || []).forEach(row => {
    const at = norm(row.setting).match(/^pass_mark\s+([^\s/]+)\/(\S+)$/);
    const mark = at && percentOf(row.value);
    if (mark) marks[at[1] + '|' + at[2]] = mark;
  });
  return marks;
}

/** One course's pass marks, { unit: percent }, for the course builder. */
function coursePassMarks(course, marks) {
  const mine = {};
  Object.keys(marks || {}).forEach(key => { const at = key.split('|'); if (at[0] === norm(course)) mine[at[1]] = marks[key]; });
  return mine;
}

/** Checks the builder's pass marks, { unit: percent or '' }. Returns { ok, error?, marks } without the blank ones. */
function cleanPassMarks(marks, lessons) {
  const out = {};
  for (const id of Object.keys(marks || {})) {
    const unit = norm(id).replace(/\s+/g, '-'), typed = norm(marks[id]).replace(/%$/, '').trim();
    if (!typed || !lessons.some(l => l.unit === unit)) continue;
    const mark = Number(typed);
    if (!Number.isInteger(mark) || mark < 1 || mark > 100) return { ok: false, error: `The pass mark for unit ${unit} must be a whole number from 1 to 100, or blank for none.` };
    out[unit] = mark;
  }
  return { ok: true, marks: out };
}

/** Whether a quiz's best try reaches the mark. With no mark, any try does. */
const reachesMark = (tries, mark) => Boolean(tries) && (!mark || tries.best * 100 >= mark * tries.max);

/** Titles to open before trying a quiz again after a try below the mark, or [] if they can try now. rows are this student's in the unit. */
function supportFirst(step, quizTitle, items, links, rows) {
  const linked = i => i.link || i.quiz;
  let titles = items.filter(i => i.kind === 'support' && linked(i)).map(i => i.title)
    .concat(...links.filter(l => l.level === 'easier').map(l => l.items.filter(linked).map(i => i.title)));
  if (!titles.length) titles = items.filter(i => i.kind === 'core' && i.link).map(i => i.title);
  const names = titles.map(t => t.trim());
  let waiting = false;
  rows.forEach(row => {
    if (Number(row.step) !== step) return;
    const event = norm(row.event), item = String(row.item).trim();
    if (event === 'quiz' && item === quizTitle.trim()) waiting = true;
    else if (SUPPORT_EVENTS.includes(event) && names.includes(item)) waiting = false;
  });
  return waiting ? titles : [];
}

/**
 * How far a student has shown they understand a unit:
 * { mark, quizzes: [{ step, title, best (percent, or null if not tried), passed }], test (best check test percent, or null), how }
 * how is what they did, in words for the certificate, or '' if they haven't shown it yet.
 * steps is [{ step, items }] with every item in the unit, locked or not.
 */
function understandingOf(email, course, unit, steps, tries, data) {
  const mark = data.badgeMark || BADGE_MARK;
  const quizzes = [];
  steps.forEach(s => s.items.filter(i => requirementOf(i) === 'quiz').forEach(i => {
    const t = tries.get(`${s.step}|${i.title.trim()}`);
    const tried = Boolean(t && t.max);
    quizzes.push({ step: s.step, title: i.title, best: tried ? Math.floor(t.best / t.max * 100) : null, passed: tried && t.best * 100 >= mark * t.max });
  }));
  const tests = (data.marks || []).filter(r => norm(r.email) === norm(email) && norm(r.course) === norm(course) && norm(r.unit) === unit && isReleased(r) && isReflected(r))
    .map(markRow).filter(m => m && !m.step);
  const how = quizzes.length && quizzes.every(q => q.passed) ? `${mark}% or more in every quiz on the site`
    : tests.some(m => m.mark * 100 >= mark * m.max) ? `${mark}% or more in a check test` : '';
  return { mark: mark, quizzes: quizzes, test: tests.length ? Math.max.apply(null, tests.map(m => Math.floor(m.mark / m.max * 100))) : null, how: how };
}

/** The unit's badge, { earned (ISO date), how }, or null. complete is whether every step is done. */
function badgeOf(email, course, unit, complete, how, data, knew) {
  const saved = (data.badges || []).filter(r => norm(r.email) === norm(email) && norm(r.course) === norm(course) && norm(r.unit) === unit);
  const kept = saved.find(r => norm(r.how));
  if (kept) return { earned: isoTime(kept.earned), how: String(kept.how).trim() };
  if (!complete) return null;
  if (how) return { earned: badgeDate(email, course, unit, data.progress, knew), how: how };
  return saved.length ? { earned: isoTime(saved[0].earned) || badgeDate(email, course, unit, data.progress, knew), how: '' } : null;
}

/** After add's rows, has the student now earned the unit's badge? Adds its Badges row and returns the unit id if it is new to them. */
function awardBadge(email, course, unit, add, data) {
  if ((data.badges || []).some(r => norm(r.email) === norm(email) && norm(r.course) === norm(course) && norm(r.unit) === unit && norm(r.how))) return undefined;
  const badgeIn = d => (courseView(email, course, d).find(u => u.unit === unit) || {}).badge;
  const after = badgeIn(Object.assign({}, data, { progress: data.progress.concat(add.Progress), activity: (data.activity || []).concat(add.Activity) }));
  if (!after || !after.how) return undefined;
  const before = badgeIn(data);
  add.Badges.push({ email: email, course: course, unit: unit, earned: new Date().toISOString(), how: after.how });
  return before && before.how ? undefined : unit;
}

/**
 * What one student sees in one course: for each unit they can open, its steps in order,
 * each marked done, known (they showed they know it, so it can be skipped), open (the next one
 * to do) or locked. Locked steps have no links. show is the unit's next "show what you know"
 * questions, or null (see showNext).
 * In a unit with a pass mark, a main quiz also has mark, passed, and support (what to open before another try).
 * Each item has a kind: core, support or extension. Support and extension rows appear
 * in the step with the same number, only for the students they are given to, and
 * never stop a student finishing the step.
 * In a course for official unit passes (UNIT_COURSES) nothing is locked, there are no badges, and each unit has official:
 * its standards and which the teacher has ticked off.
 */
function courseView(email, course, data) {
  const allowed = allowedUnits(email, course, data.access);
  if (!allowed.length) return [];
  const groups = studentGroups(email, course, data.access);
  const official = UNIT_COURSES[norm(course)]; // a course for official unit passes: its steps can be done in any order
  const carried = carriedOver(email, course, data);
  if (carried.steps.size) data = Object.assign({}, data, { progress: (data.progress || []).concat(carried.progress), activity: (data.activity || []).concat(carried.activity) });

  const byUnit = new Map();
  data.lessons.forEach(row => {
    if (norm(row.course) !== norm(course)) return;
    const unit = norm(row.unit);
    if (!allowed.includes('*') && !allowed.includes(unit)) return;
    if (!isForStudent(row, email, groups)) return;
    if (!byUnit.has(unit)) byUnit.set(unit, new Map());
    const steps = byUnit.get(unit);
    const step = Number(row.step) || 1;
    if (!steps.has(step)) steps.set(step, { step: step, section: '', focus: '', items: [] });
    const entry = steps.get(step);
    if (row.section && !entry.section) entry.section = String(row.section);
    if (row.focus && !entry.focus) entry.focus = String(row.focus).trim();
    entry.items.push({ kind: kindOf(row), type: norm(row.type) || 'link', title: String(row.title || ''), link: String(row.link || ''),
      assigned: Boolean(String(row.students || '').trim()) });
  });

  // Exit-ticket questions from the Checks sheet, by unit and step. Answers stay on the server.
  const checksFor = new Map();
  (data.checks || []).forEach(row => {
    if (norm(row.course) !== norm(course) || !String(row.question || '').trim()) return;
    if (!isForStudent(row, email, groups)) return;
    const key = norm(row.unit) + '|' + (Number(row.step) || 1);
    if (!checksFor.has(key)) checksFor.set(key, []);
    checksFor.get(key).push(row);
  });
  // Only marks the student has been shown count here, so a hidden one can't be worked out.
  const support = supportBefore(email, course, Object.assign({}, data, { marks: (data.marks || []).filter(isReleased) }));
  const extra = supportLinks(course, support, data);
  const linksFor = levelLinksFor(email, course, groups, extra.length ? Object.assign({}, data, { links: (data.links || []).concat(extra) }) : data);
  const quizzes = quizzesFor(course, data.quizzes);

  return Array.from(byUnit.entries()).map(([unit, stepMap]) => {
    const done = completedSteps(email, course, unit, data.progress);
    const log = activityFor(email, course, unit, data.activity || []);
    const rated = confidenceFor(email, course, unit, data.activity || []);
    const tries = quizTries(email, course, unit, data.activity || []);
    const misses = missesFor(email, course, unit, data.activity || []);
    const reviews = reviewsFor(email, course, unit, data.activity || []);
    const mark = (data.passMarks || {})[norm(course) + '|' + unit] || 0;
    const mine = mark ? (data.activity || []).filter(r => norm(r.email) === norm(email) && norm(r.course) === norm(course) && norm(r.unit) === unit) : [];
    const shown = shownFor(email, course, unit, data.activity || []);
    let open = true; // the first step not yet done is open; everything after it is locked
    const steps = Array.from(stepMap.values()).sort((a, b) => a.step - b.step).map(s => {
      let state;
      if (done.has(s.step)) state = 'done';
      else if (shown.knew.has(s.step)) state = 'known';
      else if (open || official) { state = 'open'; open = false; }
      else state = 'locked';

      if (state === 'locked') {
        return { step: s.step, section: s.section, focus: s.focus, state: state, items: s.items.map(item => ({ kind: item.kind, type: item.type, title: item.title })), checks: [], todo: null };
      }

      const items = s.items.map(row => {
        const item = withQuiz(row, quizzes);
        const need = requirementOf(item);
        const status = {
          opened: log.has(`${s.step}|${item.title}|opened`),
          watched: log.has(`${s.step}|${item.title}|watched`)
        };
        if (item.type === 'code') status.shared = log.has(`${s.step}|${item.title.trim()}|shared`);
        if (item.quiz) status.tries = tries.get(`${s.step}|${item.title.trim()}`) || null;
        return Object.assign({}, item, { need: need }, status);
      });
      const links = linksFor.get(unit + '|' + s.step) || [];
      const letThrough = mine.some(r => Number(r.step) === s.step && norm(r.event) === 'let-through');
      if (mark) items.filter(i => i.need === 'quiz').forEach(i => {
        i.mark = mark;
        i.passed = reachesMark(i.tries, mark);
        i.letThrough = letThrough;
        i.support = state === 'open' && i.tries && !i.passed && !letThrough ? supportFirst(s.step, i.title, items, links, mine) : [];
      });
      const checks = (checksFor.get(unit + '|' + s.step) || []).map(row => {
        const question = String(row.question).trim();
        return Object.assign({ question: question, answered: log.has(`${s.step}|${question}|answered`) }, checkHelp(row, misses.get(`${s.step}|${question}`)));
      });
      const todo = {
        open: items.filter(i => i.need === 'open' && !i.opened).length,
        watch: items.filter(i => i.need === 'watch' && !i.watched).length,
        answer: checks.filter(c => !c.answered).length,
        quiz: items.filter(i => i.need === 'quiz' && !(letThrough ? i.tries : reachesMark(i.tries, mark))).length,
        code: items.filter(i => i.need === 'code' && !i.shared).length
      };
      const rating = rated.get(s.step);
      const before = support.get(unit + '|' + s.step);
      return { lookBack: before && !isSettled({ state: state, confidence: rating && rating.rating }) ? { course: LEVEL_BEFORE[norm(course)], lessons: before } : null, step: s.step, section: s.section, focus: s.focus, state: state, carried: carried.steps.has(unit + '|' + s.step), items: items, checks: checks, todo: todo, ready: !todo.open && !todo.watch && !todo.answer && !todo.quiz && !todo.code,
        links: links,
        confidence: rating ? rating.rating : null, ratedAt: rating ? rating.time : null,
        review: reviewState((reviews.get(s.step) || []).slice(-1)[0], items) };
    });
    // A step they showed they know counts as finished.
    const complete = steps.length > 0 && steps.every(isPassed);
    const understanding = understandingOf(email, course, unit, steps.map(st => ({ step: st.step, items: stepMap.get(st.step).items.map(row => withQuiz(row, quizzes)) })), tries, data);
    const next = shown.missed || official ? null : showNext(steps, step => showQuestions(step, checksFor.get(unit + '|' + step.step), quizzes));
    return { unit: unit, steps: steps, understanding: understanding, badge: official ? null : badgeOf(email, course, unit, complete, understanding.how, data, shown.knew),
      official: officialUnit(email, course, unit, data.unitPasses),
      show: next && { step: next.step, focus: next.focus, started: shown.knew.size > 0, questions: next.questions.map(askedAs) } };
  });
}

/* ── Official unit passes (UnitPasses tab, courses/admin/passes.html) ──
 * For students who are not sitting the exam. Qualifications Scotland's freestanding units are not the same as this
 * site's units: there are two at each level, passed by meeting enough of their assessment standards. So they have a course
 * of their own, given to a student in Access like any other. The teacher ticks off each standard once they have seen
 * evidence of it, and then confirms the pass. A pass here is a record for the student, not the official award.
 *
 * npa-esports is the National Progression Award, which is passed unit by unit and has no exam. It has one unit so far.
 *
 * from is the course whose lessons these are, if any: what a student has done there counts here too (see carriedOver).
 * grouped lists the standards under their part, for a unit with too many to read in one list.
 * need is how many standards a pass takes. The wording is this site's; the unit specifications have the official text:
 *   https://www.sqa.org.uk/files/nu/SoftwareDesignandDevelopmentSCQF5.pdf (version 2.0, July 2019)
 *   https://www.sqa.org.uk/files/nu/InformationSystemDesignandDevelopmentSCQF5.pdf (version 2.0, July 2019)
 *   https://sqa.org.uk/files/nq/J74045.pdf (Esports: Game Performance)
 */
const UNIT_COURSES = {
  n5units: { from: 'n5', level: 'SCQF level 5', units: {
    sdd: { title: 'Software Design and Development', code: 'J27A 75', need: 6, standards: [
        ['1.1', 'Theory', 'Read code and explain what it does'],
        ['1.2', 'Theory', 'Describe what programming constructs are for and how they work'],
        ['1.3', 'Theory', 'Describe what different types of variable are for'],
        ['1.4', 'Theory', 'Describe how programs relate to what happens inside the computer'],
        ['2.1', 'Practical', 'Choose constructs and use them together in programs'],
        ['2.2', 'Practical', 'Choose and use suitable simple data types'],
        ['2.3', 'Practical', 'Test programs with your own test data'],
        ['2.4', 'Practical', 'Add comments that explain your code']
    ] },
    isdd: { title: 'Information System Design and Development', code: 'J27E 75', need: 6, standards: [
        ['1.1', 'Practical', 'Create a structure with links'],
        ['1.2', 'Practical', 'Create a user interface'],
        ['1.3', 'Practical', 'Write or edit simple code'],
        ['1.4', 'Practical', 'Bring together different types of media'],
        ['2.1', 'Theory', 'Describe what an information system is for and who uses it'],
        ['2.2', 'Theory', 'Describe the hardware, software, storage and connections it needs'],
        ['2.3', 'Theory', 'Describe security risks and precautions'],
        ['2.4', 'Theory', 'Describe the laws that apply'],
        ['2.5', 'Theory', 'Describe its effect on the environment']
    ] }
  } },
  'npa-esports': { level: 'SCQF level 5', units: {
    'game-performance': { title: 'Esports: Game Performance', code: 'J740 45', need: 20, grouped: true, standards: [
        ['1a', 'Outcome 1: Gaming PCs and settings', 'Describe gaming terms used in esports'],
        ['1b', 'Outcome 1: Gaming PCs and settings', 'Describe measures of speed, time and performance'],
        ['1c', 'Outcome 1: Gaming PCs and settings', 'Describe the hardware components of a gaming PC'],
        ['1d', 'Outcome 1: Gaming PCs and settings', 'Describe hardware builds used in esports'],
        ['1e', 'Outcome 1: Gaming PCs and settings', 'Describe streaming platforms used in esports'],
        ['1f', 'Outcome 1: Gaming PCs and settings', 'Identify streaming software used in esports'],
        ['1g', 'Outcome 1: Gaming PCs and settings', 'Describe game settings for competitive gaming'],
        ['2a', 'Outcome 2: Gameplay tactics', 'Describe game genres in esports'],
        ['2b', 'Outcome 2: Gameplay tactics', 'Describe the scoring systems esports games use'],
        ['2c', 'Outcome 2: Gameplay tactics', 'Describe the in-game roles in esports teams'],
        ['2d', 'Outcome 2: Gameplay tactics', 'Describe the qualities and skills of an effective team player'],
        ['2e', 'Outcome 2: Gameplay tactics', 'Describe the tactics professional players and teams use in a game'],
        ['2f', 'Outcome 2: Gameplay tactics', 'Describe sportspersonship and gaming etiquette'],
        ['3a', 'Outcome 3: Playing in a team', 'Agree in-game roles for each player'],
        ['3b', 'Outcome 3: Playing in a team', 'Choose team tactics for the game'],
        ['3c', 'Outcome 3: Playing in a team', 'Take part in competitive gameplay in a team'],
        ['3d', 'Outcome 3: Playing in a team', 'Carry out the team strategy'],
        ['3e', 'Outcome 3: Playing in a team', 'Show safe gameplay, sportspersonship and gaming etiquette'],
        ['3f', 'Outcome 3: Playing in a team', 'Analyse your own performance in a team game'],
        ['3g', 'Outcome 3: Playing in a team', "Analyse your team's performance in a game"]
    ] }
  } }
};

const unitCourse = course => UNIT_COURSES[norm(course)];

/**
 * What a student did in the course a unit course takes its lessons from, as if they had done it here: { progress, activity,
 * steps }, where steps is a Set of "unit|step" that are finished because of it. Lessons are matched by title. Nothing is
 * written to the sheet, and it doesn't matter if the other course has been taken off them in Access.
 */
function carriedOver(email, course, data) {
  const out = { progress: [], activity: [], steps: new Set() };
  const about = unitCourse(course);
  if (!about || !about.from) return out;
  const theirs = rows => (rows || []).filter(r => norm(r.email) === norm(email) && norm(r.course) === about.from);
  const place = r => norm(r.unit) + '|' + (Number(r.step) || 1);
  const finished = new Map(); // "unit|step" there → when
  theirs(data.progress).forEach(r => finished.set(place(r), isoTime(r.completed)));
  const activity = theirs(data.activity);
  activity.filter(r => norm(r.event) === 'known').forEach(r => { if (!finished.has(place(r))) finished.set(place(r), isoTime(r.time)); });
  if (!finished.size && !activity.length) return out;

  const places = new Map(); // lesson title → where it is in that course
  data.lessons.filter(r => norm(r.course) === about.from).forEach(r => places.set(norm(r.title), (places.get(norm(r.title)) || []).concat(place(r))));
  const did = new Map(); // what they opened, watched or did a quiz in, by title
  activity.filter(r => ['opened', 'watched', 'quiz'].includes(norm(r.event))).forEach(r => did.set(norm(r.item), (did.get(norm(r.item)) || []).concat(r)));

  const steps = new Map();
  data.lessons.filter(r => norm(r.course) === norm(course)).forEach(r => {
    const at = { email: email, course: norm(course), unit: norm(r.unit), step: Number(r.step) || 1 };
    (did.get(norm(r.title)) || []).forEach(a => out.activity.push(Object.assign({}, a, at, { item: String(r.title) })));
    if (kindOf(r) !== 'core') return;
    if (!steps.has(place(r))) steps.set(place(r), { at: at, times: [] });
    steps.get(place(r)).times.push((places.get(norm(r.title)) || []).filter(p => finished.has(p)).map(p => finished.get(p)).sort().pop());
  });
  const already = completedPlaces(email, course, data.progress);
  steps.forEach((s, key) => {
    if (already.has(key) || s.times.some(t => t === undefined)) return; // a lesson they haven't finished there
    out.steps.add(key);
    out.progress.push(Object.assign({ completed: s.times.sort().pop() }, s.at));
  });
  return out;
}

const completedPlaces = (email, course, progress) => new Set((progress || []).filter(r => norm(r.email) === norm(email) && norm(r.course) === norm(course)).map(r => norm(r.unit) + '|' + Number(r.step)));

/** One student's row in UnitPasses for a unit, tidied: { met: [standard ids], passed ('2027-05-21' or ''), index }. */
function passRow(email, course, unit, rows) {
  const about = unitCourse(course).units[unit];
  let index = -1;
  (rows || []).forEach((r, i) => { if (norm(r.email) === norm(email) && norm(r.course) === norm(course) && norm(r.unit) === unit) index = i; });
  const row = rows && rows[index] || {};
  const ticked = String(row.standards == null ? '' : row.standards).split(/[,\s]+/);
  return { met: about.standards.map(s => s[0]).filter(id => ticked.includes(id)), passed: passDay(row.passed), index: index };
}

/** The date in a passed cell. Typed in by hand, Sheets makes it a real date. */
const passDay = value => (value instanceof Date ? ukDay(value) : sheetDay(value));

/** A unit's standards for the lessons page, with the ones this student has met, or null if it isn't an official unit. */
function officialUnit(email, course, unit, rows) {
  const about = unitCourse(course) && unitCourse(course).units[unit];
  if (!about) return null;
  const mine = passRow(email, course, unit, rows);
  return { title: about.title, code: about.code, level: unitCourse(course).level, need: about.need, grouped: Boolean(about.grouped), passed: mine.passed,
    standards: about.standards.map(([id, part, text]) => ({ id: id, part: part, text: text, met: mine.met.includes(id) })) };
}

/** Every unit a student has passed, for My courses, newest first. They stay when the course is taken off them. */
function unitPassesOf(email, rows) {
  return Object.keys(UNIT_COURSES).flatMap(course => Object.keys(UNIT_COURSES[course].units).map(unit => officialUnit(email, course, unit, rows)))
    .filter(u => u.passed).map(u => ({ title: u.title, code: u.code, level: u.level, passed: u.passed })).sort((a, b) => b.passed.localeCompare(a.passed));
}

/** The unit passes page for one course: { course, courses, units, students: [{ email, groups, left, units: { sdd: { met, passed, done, total } } }] }. */
function passesView(course, data) {
  const id = norm(course), about = unitCourse(id);
  const emails = data.access.filter(r => norm(r.course) === id).map(r => norm(r.email)).filter(Boolean);
  const recorded = (data.unitPasses || []).filter(r => norm(r.course) === id).map(r => norm(r.email)).filter(Boolean);
  return {
    course: id, courses: Object.keys(UNIT_COURSES), level: about.level,
    units: Object.keys(about.units).map(unit => Object.assign({ unit: unit }, about.units[unit], { standards: about.units[unit].standards.map(([sid, part, text]) => ({ id: sid, part: part, text: text })) })),
    students: Array.from(new Set(emails.concat(recorded))).sort().map(email => {
      const allowed = allowedUnits(email, id, data.access);
      const own = rows => (rows || []).filter(r => norm(r.email) === email);
      const view = courseView(email, id, { access: own(data.access), lessons: data.lessons, progress: own(data.progress), activity: own(data.activity) });
      const units = {};
      Object.keys(about.units).forEach(unit => {
        const mine = passRow(email, id, unit, data.unitPasses);
        if (!allowed.includes('*') && !allowed.includes(unit) && mine.index < 0) return;
        const steps = (view.find(u => u.unit === unit) || { steps: [] }).steps;
        units[unit] = { met: mine.met, passed: mine.passed, done: steps.filter(isPassed).length, total: steps.length };
      });
      return { email: email, groups: studentGroupNames(email, id, data.access), left: !allowed.length, units: units };
    })
  };
}

/**
 * How UnitPasses changes when a teacher saves one student's unit. request is { email, unit, ticks: { '1.1': true, '1.2': false }, pass }:
 * ticks has only the standards that changed, and pass is true to confirm the pass, false to take it back, or left out.
 * Returns { ok, error?, index (-1 for a new row), row }.
 */
function savePass(course, request, data, teacher, today) {
  const fail = error => ({ ok: false, error: error });
  const id = norm(course), email = norm(request.email), unit = norm(request.unit);
  const about = unitCourse(id) && Object.prototype.hasOwnProperty.call(unitCourse(id).units, unit) && unitCourse(id).units[unit];
  if (!about) return fail('That is not one of the official units.');
  const mine = passRow(email, id, unit, data.unitPasses);
  const allowed = allowedUnits(email, id, data.access);
  if (!email || (mine.index < 0 && !allowed.includes('*') && !allowed.includes(unit))) return fail(`${request.email || 'That student'} does not have this unit. Add them in the Access tab first.`);
  const ids = about.standards.map(s => s[0]);
  const ticks = request.ticks || {};
  if (Object.keys(ticks).some(s => !ids.includes(s))) return fail('Those standards have changed. Reload the page.');
  const met = ids.filter(s => (s in ticks ? ticks[s] === true : mine.met.includes(s)));
  const pass = typeof request.pass === 'boolean' ? request.pass : Boolean(mine.passed);
  if (pass && met.length < about.need) return fail(request.pass === true ? `A pass needs ${about.need} standards, and ${met.length} ${met.length === 1 ? 'is' : 'are'} ticked.` : `This unit has been passed, which needs ${about.need} standards. Take back the pass before you untick any more.`);
  return { ok: true, index: mine.index, row: { email: email, course: id, unit: unit, standards: met.join(', '), passed: pass ? mine.passed || today : '', by: teacher } };
}

/* ── Help with check questions (hint and explanation in the Checks tab) ──
 * A wrong answer shows the hint. The third one shows the right answer and why it is right; the
 * student then types it in to finish the question. Until then neither leaves the server. Every
 * wrong answer is a row in Activity, so the help is still there when they come back.
 */
const ANSWER_AFTER = 3; // wrong answers before the right one is shown

/** What a student sees with a check question after some wrong answers: { misses, hint?, answer?, explanation? }. */
function checkHelp(row, misses) {
  const text = value => String(value == null ? '' : value).trim();
  const help = { misses: misses || 0 };
  if (help.misses && text(row.hint)) help.hint = text(row.hint);
  if (help.misses >= ANSWER_AFTER) {
    help.answer = text(row.answer).split('|').map(text).find(Boolean) || '';
    if (text(row.explanation)) help.explanation = text(row.explanation);
  }
  return help;
}

/** Map of "step|question" → how many wrong answers one student has given in a unit. */
function missesFor(email, course, unit, activity) {
  const misses = new Map();
  activity.forEach(row => {
    if (norm(row.event) !== 'attempt' || norm(row.email) !== norm(email) || norm(row.course) !== norm(course) || norm(row.unit) !== norm(unit)) return;
    const key = `${Number(row.step)}|${String(row.item).trim()}`;
    misses.set(key, (misses.get(key) || 0) + 1);
  });
  return misses;
}

/* ── Show what you know ──
 * At the start of a unit, a student who knows some of it already can answer questions one step at a
 * time. Getting every question for a step right unlocks the unit up to and including that step, so
 * they can skip it, and asks about the next one. The first step with a wrong answer ends it, and they
 * carry on from the first step they haven't shown. It can be done once in each unit, and only before
 * they have finished a step there the usual way.
 *
 * The questions are the step's own: its check questions, then its site quizzes. A step with none is
 * unlocked when they get a later step right. Everything is kept in Activity (item SHOW_ITEM), apart
 * from Progress, so finished steps and known steps can be told apart:
 *   known        a step they can skip; detail is the score, or SHOW_NONE if it had no questions
 *   known-miss   the step where it ended; detail says what was wrong. Delete this row to let them try again.
 */
const SHOW_ITEM = 'Show what you know', SHOW_NONE = 'No questions to ask', SHOW_STOPPED = 'Chose to start here';
const SHOW_EVENTS = ['known', 'known-miss'];
const SHOW_QUESTIONS = 3; // the most to ask about one step

/** Whether a step is behind the student: finished, or shown to be known. */
const isPassed = step => step.state === 'done' || step.state === 'known';

/** What a student has shown in one unit: { knew: Map of step → when (ISO text), missed (the step it ended at, or 0) }. */
function shownFor(email, course, unit, activity) {
  const shown = { knew: new Map(), missed: 0 };
  activity.forEach(row => {
    const event = norm(row.event);
    if (!SHOW_EVENTS.includes(event) || norm(row.email) !== norm(email) || norm(row.course) !== norm(course) || norm(row.unit) !== norm(unit)) return;
    if (event === 'known') shown.knew.set(Number(row.step), isoTime(row.time));
    else shown.missed = Number(row.step);
  });
  return shown;
}

/** Up to SHOW_QUESTIONS questions on a step, with their answers. rows are its Checks rows for this student. */
function showQuestions(step, rows, quizzes) {
  const found = (rows || []).map(row => ({ question: String(row.question).trim(), options: [], answers: String(row.answer == null ? '' : row.answer).split('|').map(a => a.trim()).filter(Boolean), feedback: '' }));
  step.items.filter(i => i.kind === 'core' && i.type === 'quiz').forEach(i => found.push(...(quizzes.get(norm(i.title)) || [])));
  return found.filter((q, i) => q.answers.length && found.findIndex(x => x.question === q.question) === i).slice(0, SHOW_QUESTIONS);
}

/** The step to ask about next: { step, focus, questions }, or null if there is nothing to ask. */
function showNext(steps, questionsFor) {
  if (steps.some(s => s.state === 'done')) return null;
  const last = steps.reduce((at, s, i) => (s.state === 'known' ? i : at), -1);
  for (const s of steps.slice(last + 1)) {
    const questions = questionsFor(s);
    if (questions.length) return { step: s.step, focus: s.focus, questions: questions };
  }
  return null;
}

/** Marks the questions for one step. Returns { ok, error?, rows, show: { step, passed, stopped, results } }. */
function showAnswer(email, course, unit, request, data) {
  const view = courseView(email, course, data).find(u => u.unit === unit);
  if (!view) return { ok: false, error: 'You do not have access to this unit.' };
  const step = Number(request.step);
  if (!view.show || view.show.step !== step) return { ok: false, error: 'These questions have already been answered or have changed. Reload the page to carry on.' };
  const row = (at, event, detail) => ({ email: email, course: course, unit: unit, step: at, item: SHOW_ITEM, event: event, detail: detail });
  if (request.stop === true) return { ok: true, rows: [row(step, 'known-miss', SHOW_STOPPED)], show: { step: step, passed: false, stopped: true, results: [] } };

  const groups = studentGroups(email, course, data.access);
  const checks = (data.checks || []).filter(r => norm(r.course) === norm(course) && norm(r.unit) === unit && (Number(r.step) || 1) === step && String(r.question || '').trim() && isForStudent(r, email, groups));
  const questions = showQuestions(view.steps.find(s => s.step === step), checks, quizzesFor(course, data.quizzes));
  const marked = markQuiz(questions, request.answers);
  if (!marked.ok) return marked;
  const quiz = marked.quiz, passed = quiz.score === quiz.max;
  const rows = !passed ? [row(step, 'known-miss', `${quiz.score}/${quiz.max} · ${marked.wrong}`)]
    : view.steps.filter(s => s.step < step && !isPassed(s)).map(s => row(s.step, 'known', SHOW_NONE)).concat(row(step, 'known', `${quiz.score}/${quiz.max}`));
  // Only right or wrong: a hint would give away the answers they meet again in the step.
  return { ok: true, rows: rows, show: { step: step, passed: passed, stopped: false, results: quiz.results.map(x => ({ correct: x.correct })) } };
}

/* ── Links to other levels (Links tab) ──
 * A step can link to an easier or harder lesson in another course, for example Higher binary to
 * National 5 binary, or Higher linear search to Advanced Higher binary search. A link points at
 * a step of a course in Lessons, or (when it has a web address) at any web page. The student
 * doesn't need the other course in Access: they are sent that step's main items and check
 * questions, but nothing there counts towards finishing either step.
 *
 * What they do there is kept in Activity against the step they came from, so the teacher can see
 * it: link-opened, link-answered, link-attempt (a wrong answer) and link-score. The detail says
 * which lesson it was, for example "easier · n5/cs/2 · Binary · 7/9".
 */
const LINK_EVENTS = ['link-opened', 'link-answered', 'link-attempt', 'link-score'];

function linkDetail(link, extra) {
  return [link.level, link.key, link.name.replace(/ · /g, ' - ').slice(0, 120)].concat(extra ? [extra] : []).join(' · ');
}

/** The parts of a link row's detail. lesson leaves out the step number, which can change. */
function parseLinkDetail(detail) {
  const parts = String(detail || '').split(' · ');
  const at = (parts[1] || '').split('/');
  return { level: linkLevel(parts[0]), course: at[0] || '', web: at[1] === 'web' && at.length === 2, lesson: at.slice(0, 2).join('/'), name: parts[2] || '', extra: parts.slice(3).join(' · ') };
}

/** Map of "unit|step|lesson|item|event" → how many times, for what this student has done in links from one course. */
function linkActivity(email, course, activity) {
  const seen = new Map();
  activity.forEach(row => {
    const event = norm(row.event);
    if (!LINK_EVENTS.includes(event) || norm(row.email) !== norm(email) || norm(row.course) !== norm(course)) return;
    const key = [norm(row.unit), Number(row.step), parseLinkDetail(row.detail).lesson, String(row.item).trim(), event].join('|');
    seen.set(key, (seen.get(key) || 0) + 1);
  });
  return seen;
}

/** For the dashboard: one student's Activity rows for a unit → what they did in each linked lesson, oldest first. */
function linkSummary(rows) {
  const lessons = new Map();
  rows.forEach(row => {
    const event = norm(row.event);
    if (!LINK_EVENTS.includes(event)) return;
    const d = parseLinkDetail(row.detail);
    const key = [Number(row.step), d.level, d.lesson, d.name].join('|');
    if (!lessons.has(key)) lessons.set(key, { step: Number(row.step), level: d.level, course: d.course, name: d.name, opened: 0, right: 0, wrong: 0, score: '', time: '' });
    const entry = lessons.get(key);
    if (event === 'link-opened') entry.opened++;
    if (event === 'link-answered') entry.right++;
    if (event === 'link-attempt') entry.wrong++;
    if (event === 'link-score') entry.score = d.extra; // the latest
    const time = isoTime(row.time);
    if (time > entry.time) entry.time = time;
  });
  return Array.from(lessons.values());
}

/** "harder" or "easier" (anything else in the sheet's level column counts as easier). */
function linkLevel(value) {
  return /^(hard|next|up|ext)/.test(norm(value)) ? 'harder' : 'easier';
}

/** Whether a Lessons row is a main item that everyone on its course sees (the only kind a link shows). */
function isSharedItem(row) {
  return kindOf(row) === 'core' && !String(row.students || '').trim() && Boolean(String(row.title || '').trim());
}

/**
 * The Lessons rows a link points at: the step's main items, or [] if it isn't there any more.
 * A link remembers a lesson title as well as the step number, so it follows the lesson when
 * the other course is reordered.
 */
function linkedItems(link, lessons) {
  const unit = lessons.filter(row => norm(row.course) === norm(link.to_course) && norm(row.unit) === norm(link.to_unit) && isSharedItem(row));
  const at = no => unit.filter(row => (Number(row.step) || 1) === no);
  const step = Number(link.to_step) || 1;
  const same = row => norm(row.title) === norm(link.title);
  if (norm(link.title) && !at(step).some(same)) {
    const moved = unit.find(same);
    if (moved) return at(Number(moved.step) || 1);
  }
  return at(step);
}

/** Map of "unit|step" → the links this student sees there, easier ones first. */
function levelLinksFor(email, course, groups, data) {
  const found = new Map();
  const seen = data.links && data.links.length ? linkActivity(email, course, data.activity || []) : null;
  (data.links || []).forEach(row => {
    if (norm(row.course) !== norm(course) || !isForStudent(row, email, groups)) return;
    const web = String(row.link || '').trim();
    const title = String(row.title || '').trim();
    const view = { level: linkLevel(row.level), course: norm(row.to_course), web: Boolean(web), checks: [] };
    if (web) {
      if (!/^https?:\/\//i.test(web)) return;
      Object.assign(view, { key: view.course + '/web', unit: '', step: 0, name: title || web, items: [{ type: 'link', title: title || web, link: web }] });
    } else {
      // Source code is only shared in the student's own course, so there it shows only if it has a page to open.
      const items = linkedItems(row, data.lessons).filter(i => norm(i.type) !== 'code' || String(i.link || '').trim());
      if (!items.length) return; // that lesson has been removed
      const focus = items.map(i => String(i.focus || '').trim()).find(Boolean);
      Object.assign(view, { unit: norm(items[0].unit), step: Number(items[0].step) || 1, name: focus || String(items[0].title).trim(),
        items: items.map(i => withQuiz({ type: norm(i.type) || 'link', title: String(i.title), link: String(i.link || '') }, quizzesFor(view.course, data.quizzes))) });
      view.key = [view.course, view.unit, view.step].join('/');
    }
    const key = norm(row.unit) + '|' + (Number(row.step) || 1);
    const times = (item, event) => seen.get([key, view.key.split('/').slice(0, 2).join('/'), item.trim(), event].join('|')) || 0;
    view.items.forEach(i => { i.opened = times(i.title, 'link-opened') > 0; });
    if (!web) {
      view.checks = linkedChecks(view, data.checks).map(c => {
        const question = String(c.question).trim();
        return Object.assign({ question: question, answered: times(question, 'link-answered') > 0 }, checkHelp(c, times(question, 'link-attempt')));
      });
    }
    if (!found.has(key)) found.set(key, []);
    found.get(key).push(view);
  });
  found.forEach(list => list.sort((a, b) => a.level.localeCompare(b.level))); // "easier" sorts before "harder"
  return found;
}

/** The Checks rows of a linked lesson that everyone on its course is asked. */
function linkedChecks(link, checks) {
  return (checks || []).filter(row => norm(row.course) === link.course && norm(row.unit) === link.unit && (Number(row.step) || 1) === link.step &&
    String(row.question || '').trim() && !String(row.students || '').trim());
}

/** Every step a link can point at, for the course builder: { course, unit, step, title, focus }, in Lessons order. */
function linkableSteps(lessons) {
  const steps = new Map();
  lessons.forEach(row => {
    if (!norm(row.course) || !isSharedItem(row)) return;
    const step = Number(row.step) || 1;
    const key = [norm(row.course), norm(row.unit), step].join('|');
    if (!steps.has(key)) steps.set(key, { course: norm(row.course), unit: norm(row.unit), step: step, title: String(row.title).trim(), focus: '' });
    if (row.focus && !steps.get(key).focus) steps.get(key).focus = String(row.focus).trim();
  });
  return Array.from(steps.values());
}

/**
 * One course's links for the course builder. A link whose lesson has moved gets its new step
 * number, and one whose lesson can't be found is marked missing.
 */
function builderLinks(links, lessons) {
  return links.map(row => {
    if (String(row.link || '').trim()) return row;
    const items = linkedItems(row, lessons);
    return Object.assign({}, row, items.length ? { to_step: Number(items[0].step) || 1 } : { missing: true });
  });
}

/** Checks and tidies the builder's links. lessons is cleanCourse's answer. Returns { ok, error?, links }. */
function cleanLinks(course, links, lessons) {
  if (!Array.isArray(links)) return { ok: false, error: 'Nothing to save.' };
  if (links.length > 3000) return { ok: false, error: 'That course has too many links to save in one go.' };
  const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max);
  const unitOf = value => norm(value).replace(/\s+/g, '-');
  const out = [];
  for (const raw of links) {
    const row = raw || {};
    const unit = unitOf(row.unit), step = Number(row.step), level = linkLevel(row.level);
    const link = text(row.link, 2000), title = text(row.title, 300);
    const toCourse = norm(row.to_course), toUnit = norm(row.to_unit), toStep = Number(row.to_step);
    const where = `The ${level} link in unit ${unit}, step ${step}`;
    if (!lessons.some(l => l.unit === unit && l.step === step)) return { ok: false, error: `${where} is in a step with no items.` };
    if (!toCourse) return { ok: false, error: `${where} needs a course.` };
    if (link) {
      if (!/^https?:\/\//i.test(link)) return { ok: false, error: `${where}: web addresses must start with https://` };
      if (!title) return { ok: false, error: `${where} needs a name for the web page.` };
    } else if (!toUnit || !Number.isInteger(toStep) || toStep < 1) {
      return { ok: false, error: `${where} needs a lesson or a web address.` };
    }
    out.push({ course: norm(course), unit: unit, step: step, level: level, to_course: toCourse, to_unit: link ? '' : toUnit, to_step: link ? '' : toStep,
      title: title, link: link, students: text(row.students, 2000) });
  }
  return { ok: true, links: out };
}

/** YouTube video id in a link, or ''. */
function youtubeId(link) {
  const match = String(link || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/)|youtu\.be\/)([\w-]{11})/);
  return match ? match[1] : '';
}

/**
 * What a main (core) item needs before its step can be finished:
 * "watch" for YouTube videos (90% played), "quiz" for one of the site's own quizzes (tried once),
 * "code" for a link to their own source code (shared once), "open" for anything else with a link, nothing for a task with no link. Support and extension extras are never required.
 */
function requirementOf(item) {
  if (item.kind && item.kind !== 'core') return null;
  if (item.quiz) return 'quiz';
  if (item.type === 'code') return 'code';
  if (!item.link) return null;
  if (item.type === 'video' && youtubeId(item.link)) return 'watch';
  return 'open';
}

/* ── Edpuzzle on or off (Settings tab) ──
 * A school without Edpuzzle sets "edpuzzle" to no in the Settings tab. Items with an Edpuzzle
 * link then use their backup_link (for example the same video on YouTube) instead.
 */
const isEdpuzzle = link => /^https?:\/\/(www\.)?edpuzzle\.com\//i.test(String(link || '').trim());

/** Whether this school uses Edpuzzle, from the Settings rows. Yes unless the sheet says no. */
function usesEdpuzzle(settings) {
  const row = (settings || []).find(r => norm(r.setting) === 'edpuzzle');
  return !row || !['no', 'n', 'off', 'false', '0'].includes(norm(row.value));
}

/**
 * The Lessons rows with the links this school uses. Without Edpuzzle, an Edpuzzle item with no
 * backup link is left out, as students couldn't open it, unless it has questions in Quizzes.
 */
function schoolLessons(lessons, edpuzzle, quizzes) {
  if (edpuzzle) return lessons;
  const asked = new Set((quizzes || []).map(q => norm(q.course) + '|' + norm(q.quiz)));
  return lessons.filter(row => !isEdpuzzle(row.link) || String(row.backup_link || '').trim() || (norm(row.type) === 'quiz' && asked.has(norm(row.course) + '|' + norm(row.title))))
    .map(row => (isEdpuzzle(row.link) ? Object.assign({}, row, { link: String(row.backup_link || '').trim() }) : row));
}

/* ── Quizzes on the site (Quizzes tab) ──
 * course | quiz | question | options | answer | feedback, one row per question. quiz is the title
 * of a quiz item in Lessons; once it has questions, students do it on the site and any link is
 * ignored. options has one choice per line (or "|" between them); blank means students type
 * the answer. answer is the right choice, several for "tick all that apply", or the accepted typed
 * answers. Answers and feedback stay on the server until the quiz is marked.
 */
const QUIZ_MAX_QUESTIONS = 100;

function splitCell(value) {
  const text = String(value == null ? '' : value);
  return text.split(/\n/.test(text) ? /\r?\n/ : '|').map(t => t.trim()).filter(Boolean);
}

/** One Quizzes row as { question, options, answers, feedback }, or null if it isn't finished. */
function quizQuestion(row) {
  const question = String(row.question == null ? '' : row.question).trim();
  const options = splitCell(row.options);
  const whole = String(row.answer == null ? '' : row.answer).trim();
  // A choice can have "|" in it, so look for the whole answer among the choices first.
  const answers = options.includes(whole) ? [whole] : splitCell(row.answer);
  if (!question || !answers.length || (options.length && !answers.every(a => options.includes(a)))) return null;
  return { question: question, options: options, answers: answers, feedback: String(row.feedback == null ? '' : row.feedback).trim() };
}

/** Map of quiz title (lower case) → its questions, for one course. */
function quizzesFor(course, rows) {
  const quizzes = new Map();
  (rows || []).forEach(row => {
    if (norm(row.course) !== norm(course) || !norm(row.quiz)) return;
    const question = quizQuestion(row);
    if (!question) return;
    if (!quizzes.has(norm(row.quiz))) quizzes.set(norm(row.quiz), []);
    quizzes.get(norm(row.quiz)).push(question);
  });
  return quizzes;
}

/** A quiz item with its questions (never the answers) in place of its link; other items unchanged. */
function withQuiz(item, quizzes) {
  const questions = item.type === 'quiz' && quizzes.get(norm(item.title));
  if (!questions) return item;
  return Object.assign({}, item, { link: '', quiz: questions.map(askedAs) });
}

/** A question as the browser gets it: never its answers. */
function askedAs(q) {
  return { question: q.question, options: q.options, many: q.options.length > 0 && q.answers.length > 1 };
}

/** Map of "step|quiz title" → { count, best, latest, max } for one student and unit. */
function quizTries(email, course, unit, activity) {
  const tries = new Map();
  activity.forEach(row => {
    if (norm(row.event) !== 'quiz' || norm(row.email) !== norm(email) || norm(row.course) !== norm(course) || norm(row.unit) !== norm(unit)) return;
    const key = `${Number(row.step)}|${String(row.item).trim()}`;
    const [score, max] = String(row.detail || '').split('/').map(Number);
    const entry = tries.get(key) || { count: 0, best: 0, latest: 0, max: 0 };
    entry.count++;
    if (max > 0) {
      if (entry.max !== max) entry.best = 0; // the quiz has gained or lost questions since
      Object.assign(entry, { best: Math.max(entry.best, score), latest: score, max: max });
    }
    tries.set(key, entry);
  });
  return tries;
}

/** What a student gave for one question, as a list: their choices, or the one thing they typed. */
function givenAnswers(answer) {
  return [].concat(answer == null ? [] : answer).map(a => String(a).trim()).filter(Boolean);
}

function isRightAnswer(q, given) {
  return q.options.length
    ? new Set(given).size === new Set(q.answers).size && q.answers.every(a => given.includes(a))
    : given.length === 1 && q.answers.map(normAnswer).includes(normAnswer(given[0]));
}

/** Marks a whole quiz. Says which questions were right, but not what the right answers are. */
function markQuiz(questions, answers) {
  const changed = { ok: false, error: 'This quiz has changed since you opened it. Reload the page and try again.' };
  if (!Array.isArray(answers) || answers.length !== questions.length) return changed;
  if (questions.some((q, i) => !answers[i] || String(answers[i].question) !== q.question)) return changed;
  const wrong = [];
  const results = questions.map((q, i) => {
    const given = givenAnswers(answers[i].answer);
    const correct = isRightAnswer(q, given);
    if (!correct) wrong.push(`Q${i + 1}: ${given.join(', ').slice(0, 60) || 'no answer'}`);
    return { correct: correct, feedback: q.feedback };
  });
  return { ok: true, quiz: { score: results.filter(r => r.correct).length, max: questions.length, results: results }, wrong: wrong.length ? ('Wrong: ' + wrong.join('; ')).slice(0, 400) : '' };
}

/**
 * The course builder writes a quiz as plain text, so a whole quiz can be pasted in. Questions have
 * a blank line between them; under each one:
 *   * a right choice     - a wrong choice     = a typed answer (| between accepted ones)     > a hint for a wrong answer
 * Returns { questions: [{ question, options, answer, feedback }] (as in Quizzes), errors: [text] }.
 */
function parseQuiz(text) {
  const questions = [], errors = [];
  String(text || '').replace(/\r/g, '').split(/\n[ \t]*\n/).map(b => b.replace(/^\n+|\s+$/g, '')).filter(b => b.trim()).forEach((block, i) => {
    const asks = [], options = [], right = [], typed = [], feedback = [];
    block.split('\n').forEach(line => {
      const mark = line.match(/^\s*([*\-=>])\s+(\S.*)$/);
      if (!mark) { asks.push(line.replace(/\s+$/, '')); return; }
      const value = mark[2].trim();
      if (mark[1] === '=') typed.push(value);
      else if (mark[1] === '>') feedback.push(value);
      else { options.push(value); if (mark[1] === '*') right.push(value); }
    });
    const question = asks.join('\n').trim();
    const problem = !question ? 'has no question text'
      : options.length && typed.length ? 'has both choices and a typed answer; use one or the other'
      : options.length === 1 ? 'needs at least two choices'
      : new Set(options).size !== options.length ? 'has the same choice twice'
      : options.length && !right.length ? 'needs a right answer: start it with *'
      : !options.length && !typed.length ? 'needs choices (* right, - wrong) or a typed answer (= answer)' : '';
    if (problem) errors.push(`Question ${i + 1} ${problem}.`);
    else questions.push({ question: question, options: options.join('\n'), answer: (options.length ? right : splitCell(typed.join('\n').replace(/\|/g, '\n'))).join('\n'), feedback: feedback.join(' ') });
  });
  return { questions: questions, errors: errors };
}

/** Quizzes rows of one quiz as the text the builder edits. */
function quizText(rows) {
  return rows.map(row => {
    const q = quizQuestion(row);
    if (!q) return String(row.question || '').trim(); // unfinished in the sheet: the builder says what it needs
    return [q.question.replace(/\n[ \t]*(?=\n)/g, '')]
      .concat(q.options.length ? q.options.map(o => (q.answers.includes(o) ? '* ' : '- ') + o) : ['= ' + q.answers.join(' | ')])
      .concat(q.feedback ? ['> ' + q.feedback.replace(/\s*\n\s*/g, ' ')] : []).join('\n');
  }).filter(Boolean).join('\n\n');
}

/**
 * A file of quizzes for the course builder. Each quiz starts with a line saying where it goes, and can then
 * have the link of the slides it goes with, so it finds its step even if the steps have been renumbered:
 *   # cs step 3: Floating point quiz
 *   @ https://docs.google.com/presentation/d/…
 * followed by its questions, as parseQuiz reads them. Anything before the first quiz is ignored.
 * Returns { quizzes: [{ unit, step, title, slides, text }], errors: [text] }.
 */
function parseQuizFile(text) {
  const quizzes = [], errors = [];
  let now = null;
  String(text || '').replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n').forEach(line => {
    const head = line.match(/^#\s*(\S+)\s+step\s+(\d+)\s*:\s*(\S.*?)\s*$/i);
    if (head) { now = { unit: norm(head[1]), step: Number(head[2]), title: head[3], slides: '', lines: [] }; quizzes.push(now); return; }
    if (!now) return;
    const slides = line.match(/^@\s*(\S+)\s*$/);
    if (slides && !now.lines.some(l => l.trim())) now.slides = slides[1];
    else now.lines.push(line);
  });
  if (!quizzes.length) errors.push('No quizzes found. Each one starts with a line like "# cs step 3: Floating point quiz".');
  const out = quizzes.map(q => {
    const body = q.lines.join('\n').trim();
    const read = parseQuiz(body);
    if (!read.questions.length && !read.errors.length) errors.push(`${q.title} has no questions.`);
    read.errors.forEach(e => errors.push(`${q.title}: ${e}`));
    return { unit: q.unit, step: q.step, title: q.title, slides: q.slides, text: body };
  });
  return { quizzes: out, errors: errors };
}

/** Checks and tidies the builder's Quizzes rows. lessons is what the course's Lessons rows will be. */
function cleanQuizzes(course, rows, lessons) {
  if (!Array.isArray(rows)) return { ok: false, error: 'Nothing to save.' };
  if (rows.length > 3000) return { ok: false, error: 'That course has too many quiz questions to save in one go.' };
  const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max);
  const titles = new Set(lessons.filter(l => norm(l.type) === 'quiz').map(l => norm(l.title)));
  const count = {};
  const out = [];
  for (const raw of rows) {
    const row = raw || {};
    const clean = { course: norm(course), quiz: text(row.quiz, 300), question: text(row.question, 2000), options: text(row.options, 4000), answer: text(row.answer, 2000), feedback: text(row.feedback, 1000) };
    if (!norm(clean.quiz)) return { ok: false, error: 'A quiz with questions needs a title.' };
    if (!titles.has(norm(clean.quiz))) { out.push(clean); continue; } // its item was renamed in the sheet: keep the questions
    if (!quizQuestion(clean)) return { ok: false, error: `A question in "${clean.quiz}" needs a question and a right answer: "${clean.question.slice(0, 60)}".` };
    count[norm(clean.quiz)] = (count[norm(clean.quiz)] || 0) + 1;
    if (count[norm(clean.quiz)] > QUIZ_MAX_QUESTIONS) return { ok: false, error: `"${clean.quiz}" has more than ${QUIZ_MAX_QUESTIONS} questions.` };
    out.push(clean);
  }
  return { ok: true, quizzes: out };
}

/* ── Confidence ratings ──
 * A student rates how confident they feel about each step they have reached, from 1 to 4.
 * Each rating is an Activity row (event "confidence", detail = the rating), so the sheet keeps
 * every change; the latest one counts.
 */
const CONFIDENCE_LEVELS = [
  { rating: 1, emoji: '😟', label: 'Not confident' },
  { rating: 2, emoji: '😕', label: 'A bit unsure' },
  { rating: 3, emoji: '🙂', label: 'Fairly confident' },
  { rating: 4, emoji: '😄', label: 'Very confident' }
];

/** Map of step number → { rating (1–4), time (ISO text, or '' if unknown) } for one student and unit: the latest rating counts. */
function confidenceFor(email, course, unit, activity) {
  const rated = new Map();
  activity.forEach(row => {
    if (norm(row.email) !== norm(email) || norm(row.course) !== norm(course) || norm(row.unit) !== unit || norm(row.event) !== 'confidence') return;
    const rating = Number(row.detail);
    if (rating >= 1 && rating <= 4) rated.set(Number(row.step), { rating: rating, time: isoTime(row.time) });
  });
  return rated;
}

/** A sheet time (a Date, or text) as ISO text, or '' if there isn't a usable one. */
function isoTime(value) {
  if (value == null || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? '' : date.toISOString();
}

/* ── Confidence reviews ──
 * After working with a group, the teacher asks students to review a step (an Activity row with
 * event "review-request" and the teacher's note in detail). The student writes a sentence about
 * what they did and rates the step again (event "review", their sentence in detail, plus a new
 * confidence row). Items given to particular students in that step (the students column) must be
 * opened or watched first. Asking again starts a new review.
 */
const REVIEW_MIN = 10, REVIEW_MAX = 600, REVIEW_NOTE_MAX = 300;

/**
 * Map of step number → every review { note, asked, text, done, rating } for one student and unit,
 * oldest first. Only the latest can still be open.
 */
function reviewsFor(email, course, unit, activity) {
  const reviews = new Map();
  const latest = step => { const list = reviews.get(step); return list ? list[list.length - 1] : null; };
  activity.forEach(row => {
    if (norm(row.email) !== norm(email) || norm(row.course) !== norm(course) || norm(row.unit) !== unit) return;
    const event = norm(row.event), step = Number(row.step), last = latest(step);
    if (event === 'review-request') {
      if (!reviews.has(step)) reviews.set(step, []);
      reviews.get(step).push({ note: String(row.detail || ''), asked: isoTime(row.time), text: '', done: '', rating: null });
    }
    if (event === 'review' && last && !last.text) Object.assign(last, { text: String(row.detail || ''), done: isoTime(row.time) || 'yes' });
    // The rating given with the review (the confidence row saved just after it)
    if (event === 'confidence' && last && last.text && last.rating == null) last.rating = Number(row.detail) || null;
  });
  return reviews;
}

/** What an item given to particular students needs before a review: "watch", "quiz", "open" or nothing. */
function reviewNeed(item) {
  if (item.assigned && item.quiz) return 'quiz';
  if (!item.assigned || !item.link) return null;
  return item.type === 'video' && youtubeId(item.link) ? 'watch' : 'open';
}

/** A step's review for the student: the teacher's note, what's left to do first, and what they wrote. */
function reviewState(review, items) {
  if (!review) return null;
  const todo = review.text ? [] : items.filter(i => {
    const need = reviewNeed(i);
    return need === 'watch' ? !i.watched : need === 'quiz' ? !i.tries : need === 'open' ? !i.opened : false;
  }).map(i => ({ title: i.title, need: reviewNeed(i) }));
  return { note: review.note, asked: review.asked, open: !review.text, todo: todo, text: review.text, done: review.done === 'yes' ? '' : review.done };
}

/**
 * Rows for the teacher's "ask for a review": requests is a list of { email, course, unit, step }.
 * Each student must be on the course and have reached that step. Returns { ok, error?, rows }.
 */
function reviewRequestRows(requests, note, data) {
  if (!Array.isArray(requests) || !requests.length) return { ok: false, error: 'Choose at least one student.' };
  if (requests.length > 200) return { ok: false, error: 'That is too many students at once.' };
  note = String(note == null ? '' : note).replace(/\s+/g, ' ').trim();
  if (note.length > REVIEW_NOTE_MAX) return { ok: false, error: `Keep the note to ${REVIEW_NOTE_MAX} characters or fewer.` };
  const rows = [];
  for (const r of requests) {
    const email = norm(r && r.email), course = norm(r && r.course), unit = norm(r && r.unit), step = Number(r && r.step);
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: `${email}, ${unit} step ${step}: ${found.error}` };
    rows.push({ email: email, course: course, unit: unit, step: step, item: 'Review', event: 'review-request', detail: note });
  }
  return { ok: true, rows: rows };
}

/** Set of "step|item|event" strings this student has in the Activity sheet for one unit. */
function activityFor(email, course, unit, activity) {
  const seen = new Set();
  activity.forEach(row => {
    if (norm(row.email) === norm(email) && norm(row.course) === norm(course) && norm(row.unit) === norm(unit)) {
      seen.add(`${Number(row.step)}|${String(row.item).trim()}|${norm(row.event)}`);
    }
  });
  return seen;
}

/** Answers are compared ignoring case, spaces and a full stop at the end. "|" separates accepted answers. */
function normAnswer(value) {
  return String(value == null ? '' : value).toLowerCase().replace(/[\u2212\u2013]/g, '-').replace(/\s+/g, '').replace(/\.$/, '');
}

function findStep(email, course, unit, step, data) {
  const view = courseView(email, course, data).find(u => u.unit === norm(unit));
  if (!view) return { error: 'You do not have access to this unit.' };
  const target = view.steps.find(s => s.step === Number(step));
  if (!target) return { error: 'That step does not exist.' };
  if (target.state === 'locked') return { error: 'Finish the earlier steps first.' };
  return { step: target };
}

/** Whether opening this item now would let the student try one of the step's quizzes again. */
const wantsSupport = (step, title) => step.items.some(i => (i.support || []).includes(title));

/**
 * The teacher lets students finish a step without reaching its pass mark. emails are the students chosen.
 * Returns { ok, error?, rows } with one "let-through" Activity row each.
 */
function letThroughRows(emails, course, unit, step, data) {
  if (!Array.isArray(emails) || !emails.length) return { ok: false, error: 'Choose at least one student.' };
  const rows = [];
  for (const email of new Set(emails.map(norm))) {
    const found = findStep(email, course, unit, step, data);
    const waiting = !found.error && found.step.state === 'open' && found.step.items.some(i => i.mark && i.tries && !i.passed && !i.letThrough);
    if (!waiting) return { ok: false, error: `${email} is no longer below the pass mark in this step. Press Refresh to see where they are.` };
    rows.push({ email: email, course: norm(course), unit: norm(unit), step: Number(step), item: 'Pass mark', event: 'let-through', detail: '' });
  }
  return { ok: true, rows: rows };
}

/** A student can only finish the open step, once its items are opened, videos watched and checks answered. */
function canComplete(email, course, unit, step, data) {
  const found = findStep(email, course, unit, step, data);
  if (found.error) return { ok: false, error: found.error };
  const target = found.step;
  if (isPassed(target)) return { ok: true, already: true };
  if (!target.ready) {
    const parts = [];
    if (target.todo.open) parts.push(`open ${target.todo.open} more item${target.todo.open === 1 ? '' : 's'}`);
    if (target.todo.watch) parts.push(`watch ${target.todo.watch} more video${target.todo.watch === 1 ? '' : 's'}`);
    if (target.todo.quiz) {
      const mark = (target.items.find(i => i.need === 'quiz' && i.mark) || {}).mark;
      parts.push(mark ? `get ${mark}% or more in ${target.todo.quiz} more quiz${target.todo.quiz === 1 ? '' : 'zes'}` : `do ${target.todo.quiz} more quiz${target.todo.quiz === 1 ? '' : 'zes'}`);
    }
    if (target.todo.code) parts.push(`share your source code for ${target.todo.code} more item${target.todo.code === 1 ? '' : 's'}`);
    if (target.todo.answer) parts.push(`answer ${target.todo.answer} more check question${target.todo.answer === 1 ? '' : 's'}`);
    return { ok: false, error: `Before you finish this step, ${parts.join(', ')}.` };
  }
  return { ok: true, already: false };
}

/**
 * Handles one request from a signed-in student and says which rows to add to the sheet.
 * Used by Code.gs and by the demo, so both follow the same rules.
 *   { action: 'course' }
 *   { action: 'event', unit, step, item, event: 'opened' | 'watched' }
 *   { action: 'answer', unit, step, question, answer }
 *   { action: 'complete', unit, step }
 *   { action: 'show', unit, step, answers: [{ question, answer }] }   "show what you know" for one step, or
 *     { action: 'show', unit, step, stop: true } to start at that step. The reply has show: { step, passed, stopped, results }
 *   { action: 'confidence', unit, step, rating }   1 (not confident) to 4 (very confident)
 *   { action: 'score', unit, step, item, resource, score, max, detail }   from the lessons pop-up
 *   { action: 'quiz', unit, step, item, answers: [{ question, answer }], link? }   one of the site's own quizzes, every
 *     question in order; answer is text, or a list for tick-all-that-apply. The reply has quiz: { score, max, results }
 *   { action: 'link-event', unit, step, link, item }                a linked lesson's item was opened
 *   { action: 'link-answer', unit, step, link, question, answer }   its check question was answered
 *   { action: 'link-score', unit, step, link, item, resource, score, max, detail }   its practice was finished
 *     (unit and step are the student's own step; link is the key courseView gave the link)
 *   { action: 'practice-score', resource, score, max, detail }            from a practice page on its own
 *   { action: 'study', item, minutes, started }                           a finished study session
 * Returns { ok, error?, correct?, badge?, add: { Progress: [rows], Activity: [rows], Badges: [rows] } }.
 * badge is the unit id when this step or quiz earned the unit's badge.
 * Rows are objects keyed by column name; the caller adds the time.
 */
function handleRequest(email, course, request, data) {
  const add = { Progress: [], Activity: [], Badges: [], Scores: [] };
  const unit = norm(request.unit);
  const step = Number(request.step);
  const activityRow = (item, event, detail) => ({ email: email, course: course, unit: unit, step: step, item: item, event: event, detail: detail || '' });

  if (request.action === 'course') return { ok: true, add: add };

  // One of this week's questions on finished steps (My courses). It never changes progress.
  if (request.action === 'recall') {
    const marked = recallAnswer(email, request, data, Date.now());
    if (!marked.ok) return { ok: false, error: marked.error, add: add };
    add.Activity.push(marked.row);
    return { ok: true, correct: marked.correct, accepted: marked.accepted, feedback: marked.feedback, from: marked.from, add: add };
  }

  // A finished study session (courses/study.html). It never changes progress.
  if (request.action === 'study') {
    const made = studyRow(email, course, request, data);
    if (!made.ok) return { ok: false, error: made.error, add: add };
    if (made.row) add.Activity.push(made.row);
    return { ok: true, add: add };
  }

  if (request.action === 'event') {
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: found.error, add: add };
    const item = found.step.items.find(i => i.title === String(request.item));
    const event = norm(request.event);
    if (!item) return { ok: false, error: 'That item is not in this step.', add: add };
    if (event !== 'opened' && event !== 'watched') return { ok: false, error: 'Unknown event.', add: add };
    if (event === 'watched' && item.type !== 'video') return { ok: false, error: 'Only videos can be watched.', add: add };
    if (!item[event]) add.Activity.push(activityRow(item.title, event));
    else if (wantsSupport(found.step, item.title)) add.Activity.push(activityRow(item.title, 'revisited'));
    return { ok: true, add: add };
  }

  // "Show what you know" at the start of a unit: unlocks it up to and including this step.
  if (request.action === 'show') {
    const marked = showAnswer(email, course, unit, request, data);
    if (!marked.ok) return { ok: false, error: marked.error, add: add };
    add.Activity.push(...marked.rows);
    return { ok: true, show: marked.show, badge: marked.show.passed ? awardBadge(email, course, unit, add, data) : undefined, add: add };
  }

  // Work in a lesson linked from another level. Kept for the teacher; it never changes progress.
  if (['link-event', 'link-answer', 'link-score'].includes(request.action)) {
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: found.error, add: add };
    const links = (found.step.links || []).filter(l => l.key === String(request.link));
    if (request.action === 'link-answer') {
      const question = String(request.question || '').trim();
      const link = links.find(l => l.checks.some(c => c.question === question));
      if (!link) return { ok: false, error: 'That question is not in this lesson any more. Reload the page.', add: add };
      const row = linkedChecks(link, data.checks).find(r => String(r.question).trim() === question);
      const correct = String(row.answer).split('|').map(normAnswer).filter(Boolean).includes(normAnswer(request.answer));
      if (!link.checks.find(c => c.question === question).answered) {
        add.Activity.push(activityRow(question, correct ? 'link-answered' : 'link-attempt', linkDetail(link, String(request.answer || '').slice(0, 200))));
      }
      return { ok: true, correct: correct, add: add };
    }
    const title = String(request.item);
    const link = links.find(l => l.items.some(i => i.title === title));
    if (!link) return { ok: false, error: 'That item is not in this lesson any more. Reload the page.', add: add };
    if (request.action === 'link-event') {
      if (!link.items.find(i => i.title === title).opened) add.Activity.push(activityRow(title, 'link-opened', linkDetail(link)));
      else if (wantsSupport(found.step, title)) add.Activity.push(activityRow(title, 'revisited'));
      return { ok: true, add: add };
    }
    const score = Number(request.score);
    const max = Number(request.max);
    if (link.web || !Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0 || score > max) {
      return { ok: false, error: 'That score could not be saved.', add: add };
    }
    // The score belongs to the linked lesson; Activity says which step the student came from.
    add.Scores.push({
      email: email, course: link.course, unit: link.unit, step: link.step, item: title,
      resource: String(request.resource || '').slice(0, 40),
      score: score, max: max, percent: Math.round(score / max * 100),
      detail: `${String(request.detail || '').slice(0, 200)} (linked from ${course} ${unit} step ${step})`.trim()
    });
    add.Activity.push(activityRow(title, 'link-score', linkDetail(link, `${score}/${max}`)));
    return { ok: true, add: add };
  }

  // One of the site's own quizzes (Quizzes tab), in the step or in a lesson linked from it.
  if (request.action === 'quiz') {
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: found.error, add: add };
    const title = String(request.item);
    const isIt = i => i.title === title && i.quiz;
    const link = request.link ? (found.step.links || []).find(l => l.key === String(request.link) && l.items.some(isIt)) : null;
    if (request.link ? !link : !found.step.items.some(isIt)) return { ok: false, error: 'That quiz is not in this step any more. Reload the page.', add: add };
    const first = link ? [] : found.step.items.find(isIt).support || [];
    if (first.length) return { ok: false, error: `Before you try again, open ${first.length === 1 ? first[0] : 'one of these: ' + first.join(', ')}.`, add: add };
    const marked = markQuiz(quizzesFor(link ? link.course : course, data.quizzes).get(norm(title)), request.answers);
    if (!marked.ok) return { ok: false, error: marked.error, add: add };
    const quiz = marked.quiz;
    const at = link ? { course: link.course, unit: link.unit, step: link.step } : { course: course, unit: unit, step: step };
    add.Scores.push({ email: email, course: at.course, unit: at.unit, step: at.step, item: title, resource: 'quiz',
      score: quiz.score, max: quiz.max, percent: Math.round(quiz.score / quiz.max * 100),
      detail: (marked.wrong + (link ? ` (linked from ${course} ${unit} step ${step})` : '')).trim() });
    if (link) add.Activity.push(activityRow(title, 'link-score', linkDetail(link, `${quiz.score}/${quiz.max}`)));
    else add.Activity.push(activityRow(title, 'quiz', `${quiz.score}/${quiz.max}`));
    return { ok: true, quiz: quiz, badge: link ? undefined : awardBadge(email, course, unit, add, data), add: add };
  }

  // How confident the student feels about a step they have reached (1–4).
  if (request.action === 'confidence') {
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: found.error, add: add };
    const rating = Number(request.rating);
    if (![1, 2, 3, 4].includes(rating)) return { ok: false, error: 'Choose how confident you feel, from 1 to 4.', add: add };
    // Always saved, even if it's the same as before: rating again records when they last checked.
    add.Activity.push(activityRow('Confidence', 'confidence', String(rating)));
    return { ok: true, add: add };
  }

  // The student's review of a step their teacher asked about: a sentence and a new rating.
  if (request.action === 'review') {
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: found.error, add: add };
    const review = found.step.review;
    if (!review || !review.open) return { ok: false, error: 'There is no review to do for this step.', add: add };
    if (review.todo.length) return { ok: false, error: `First finish the work your teacher set: ${review.todo.map(t => t.title).join(', ')}.`, add: add };
    const text = String(request.text == null ? '' : request.text).replace(/\s+/g, ' ').trim();
    if (text.length < REVIEW_MIN) return { ok: false, error: 'Write a sentence about what you did, so your teacher can see.', add: add };
    if (text.length > REVIEW_MAX) return { ok: false, error: `Keep your review to ${REVIEW_MAX} characters or fewer.`, add: add };
    const rating = Number(request.rating);
    if (![1, 2, 3, 4].includes(rating)) return { ok: false, error: 'Choose how confident you feel now, from 1 to 4.', add: add };
    add.Activity.push(activityRow('Review', 'review', text));
    add.Activity.push(activityRow('Confidence', 'confidence', String(rating)));
    return { ok: true, add: add };
  }

  // A practice page opened on its own (not from a lesson) finished an attempt. Saved for
  // any student in Access, with no lesson attached.
  if (request.action === 'practice-score') {
    if (!(data.access || []).some(r => norm(r.email) === norm(email))) {
      return { ok: false, error: 'Practice scores are saved for students on a course. Ask your teacher to add you.', add: add };
    }
    const score = Number(request.score);
    const max = Number(request.max);
    if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0 || score > max) {
      return { ok: false, error: 'That score could not be saved.', add: add };
    }
    add.Scores.push({
      email: email, course: '', unit: '', step: '', item: 'Practice page',
      resource: String(request.resource || '').slice(0, 40),
      score: score, max: max, percent: Math.round(score / max * 100),
      detail: String(request.detail || '').slice(0, 200)
    });
    return { ok: true, add: add };
  }

  // A practice page in the pop-up finished an attempt (see reportScore in assets/js/common.js).
  // Every attempt is kept, so the teacher sees each try, not just the best one.
  if (request.action === 'score') {
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: found.error, add: add };
    const item = found.step.items.find(i => i.title === String(request.item));
    if (!item) return { ok: false, error: 'That item is not in this step.', add: add };
    const score = Number(request.score);
    const max = Number(request.max);
    if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0 || score > max) {
      return { ok: false, error: 'That score could not be saved.', add: add };
    }
    add.Scores.push({
      email: email, course: course, unit: unit, step: step, item: item.title,
      resource: String(request.resource || '').slice(0, 40),
      score: score, max: max, percent: Math.round(score / max * 100),
      detail: String(request.detail || '').slice(0, 200)
    });
    return { ok: true, add: add };
  }

  if (request.action === 'answer') {
    const found = findStep(email, course, unit, step, data);
    if (found.error) return { ok: false, error: found.error, add: add };
    const question = String(request.question || '').trim();
    const check = found.step.checks.find(c => c.question === question);
    if (!check) return { ok: false, error: 'That question is not in this step.', add: add };
    const row = (data.checks || []).find(r => norm(r.course) === norm(course) && norm(r.unit) === unit && (Number(r.step) || 1) === step && String(r.question).trim() === question &&
      isForStudent(r, email, studentGroups(email, course, data.access)));
    const accepted = String(row.answer).split('|').map(normAnswer).filter(Boolean);
    const correct = accepted.includes(normAnswer(request.answer));
    if (!check.answered) add.Activity.push(activityRow(question, correct ? 'answered' : 'attempt', String(request.answer || '').slice(0, 200)));
    return { ok: true, correct: correct, add: add };
  }

  if (request.action === 'complete') {
    const check = canComplete(email, course, unit, step, data);
    if (!check.ok) return { ok: false, error: check.error, add: add };
    if (check.already) return { ok: true, add: add };
    const now = new Date().toISOString();
    add.Progress.push({ email: email, course: course, unit: unit, step: step, completed: now });
    return { ok: true, badge: awardBadge(email, course, unit, add, data), add: add };
  }

  return { ok: false, error: 'Unknown action.', add: add };
}

/* ── My courses and course codes ── */

/** Every course this student is in, with how far through it they are. */
function myCourses(email, data) {
  const ids = [];
  data.access.forEach(row => {
    const course = norm(row.course);
    if (norm(row.email) === norm(email) && course && !ids.includes(course)) ids.push(course);
  });
  return ids.map(course => {
    const view = courseView(email, course, data);
    let done = 0, total = 0, badges = 0, reviews = 0;
    view.forEach(u => {
      reviews += u.steps.filter(st => st.review && st.review.open).length;
      done += u.steps.filter(isPassed).length;
      total += u.steps.length;
      if (u.badge) badges++;
    });
    return { course: course, units: view.length, done: done, total: total, badges: badges, reviews: reviews };
  });
}

/**
 * A student's notifications: every review their teacher has asked for, on any course.
 * Open ones first (oldest first), then ones done in the last doneDays days (newest first).
 */
function notificationsFor(email, data, doneDays) {
  const keep = (doneDays == null ? 30 : doneDays) * 86400000;
  const now = Date.now();
  const ids = [];
  (data.access || []).forEach(row => {
    const course = norm(row.course);
    if (norm(row.email) === norm(email) && course && !ids.includes(course)) ids.push(course);
  });
  const list = [];
  ids.forEach(course => courseView(email, course, data).forEach(u => u.steps.forEach(st => {
    if (!st.review || st.state === 'locked') return;
    const r = st.review;
    if (!r.open && r.done && now - new Date(r.done).getTime() > keep) return;
    list.push({ course: course, unit: u.unit, step: st.step, section: st.section, focus: st.focus || '', note: r.note, asked: r.asked,
      open: r.open, todo: r.todo.length, text: r.text, done: r.done, rating: r.open ? null : st.confidence });
  })));
  const open = list.filter(n => n.open).sort((a, b) => (a.asked || '').localeCompare(b.asked || ''));
  const done = list.filter(n => !n.open).sort((a, b) => (b.done || '').localeCompare(a.done || ''));
  return open.concat(done);
}

/** How many reviews the student still has to do, on any course. */
function openReviewCount(email, data) {
  return notificationsFor(email, data).filter(n => n.open).length;
}

/** Codes are compared ignoring case, spaces and dashes, so "ah-7kq4 x9pm" matches "AH-7KQ4-X9PM". */
function normCode(value) {
  return String(value == null ? '' : value).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * A student types a course code. codes are the rows of the Codes tab:
 *   code | course | units | groups | email | used_by | used_at | note
 * A code with an email can only be used by that student; a code with no email can be used
 * by the first student who types it. Either way it works once. Using it again by the same
 * student does nothing, so a double click is harmless.
 * Returns { ok, error?, course, index (of the row in codes), already, access (row to add) }.
 */
function redeemCode(email, code, codes) {
  const wanted = normCode(code);
  if (wanted.length < 6) return { ok: false, error: 'Type the whole course code.' };
  const index = codes.findIndex(row => normCode(row.code) === wanted);
  const row = codes[index];
  if (!row || !norm(row.course)) return { ok: false, error: "That code doesn't match a course. Check it and try again." };
  if (norm(row.email) && norm(row.email) !== norm(email)) {
    return { ok: false, error: `This code was made for another student. Make sure you are signed in with the right account (you are ${email}).` };
  }
  if (norm(row.used_by)) {
    if (norm(row.used_by) === norm(email)) return { ok: true, already: true, course: norm(row.course), index: index };
    return { ok: false, error: 'This code has already been used.' };
  }
  return {
    ok: true,
    already: false,
    course: norm(row.course),
    index: index,
    access: { email: norm(email), course: norm(row.course), units: String(row.units || '').trim() || 'all', groups: String(row.groups || '').trim() }
  };
}

/** New random codes like AH-7KQ4-X9PM that are not in taken (a list of existing codes). */
function makeCodes(course, count, taken, random) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, which are easy to mix up
  const prefix = normCode(course).slice(0, 6) || 'CODE';
  const used = new Set((taken || []).map(normCode));
  const rand = random || Math.random;
  const codes = [];
  while (codes.length < count) {
    let body = '';
    for (let i = 0; i < 8; i++) body += letters[Math.floor(rand() * letters.length)];
    const code = `${prefix}-${body.slice(0, 4)}-${body.slice(4)}`;
    if (used.has(normCode(code))) continue;
    used.add(normCode(code));
    codes.push(code);
  }
  return codes;
}

/* ── Course names (Courses tab) ── */

/** The Courses tab as { id: { title, emoji } }. Blank rows are skipped; a later row wins. */
function courseNameMap(rows) {
  const names = {};
  (rows || []).forEach(row => {
    const id = String(row.course == null ? '' : row.course).trim().toLowerCase();
    const title = String(row.title == null ? '' : row.title).trim();
    const emoji = String(row.emoji == null ? '' : row.emoji).trim();
    if (id && (title || emoji)) names[id] = { title, emoji };
  });
  return names;
}

/** Checks a course name and emoji typed in the course builder. Returns { ok, error?, title, emoji }. */
function cleanCourseName(title, emoji) {
  title = String(title == null ? '' : title).replace(/\s+/g, ' ').trim();
  emoji = String(emoji == null ? '' : emoji).trim();
  if (title.length > 80) return { ok: false, error: 'Keep the course name to 80 characters or fewer.' };
  if ([...emoji].length > 8 || /[<>a-z0-9]/i.test(emoji)) return { ok: false, error: 'The emoji box takes one emoji, for example 🎓.' };
  return { ok: true, title, emoji };
}

/* ── Course builder ── */

const ITEM_TYPES = ['slides', 'video', 'notes', 'quiz', 'practice', 'sheet', 'task', 'code', 'link'];

/**
 * Checks and tidies a course sent from the course builder before it replaces that
 * course's rows in Lessons and Checks. quizzes is its Quizzes rows: a quiz with questions needs
 * no link. Returns { ok, error?, lessons, checks }.
 */
function cleanCourse(course, lessons, checks, quizzes) {
  const asked = new Set((Array.isArray(quizzes) ? quizzes : []).map(q => norm(q && q.quiz)));
  const id = norm(course);
  if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(id)) return { ok: false, error: 'A course id is lower-case letters, numbers and dashes, for example ah or games-club.' };
  if (!Array.isArray(lessons) || !Array.isArray(checks)) return { ok: false, error: 'Nothing to save.' };
  if (lessons.length > 3000 || checks.length > 3000) return { ok: false, error: 'That course is too big to save in one go.' };
  const text = (value, max) => String(value == null ? '' : value).trim().slice(0, max);
  const unitOf = value => norm(value).replace(/\s+/g, '-');
  const outLessons = [];
  for (let i = 0; i < lessons.length; i++) {
    const row = lessons[i] || {};
    const unit = unitOf(row.unit);
    const step = Number(row.step);
    const title = text(row.title, 300);
    const where = `Item ${i + 1}${title ? ` ("${title}")` : ''}`;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(unit)) return { ok: false, error: `${where} needs a unit id of letters, numbers and dashes.` };
    if (!Number.isInteger(step) || step < 1) return { ok: false, error: `${where} needs a step number of 1 or more.` };
    if (!title) return { ok: false, error: `Item ${i + 1} in unit ${unit}, step ${step} needs a title.` };
    const type = ITEM_TYPES.includes(norm(row.type)) ? norm(row.type) : 'link';
    const link = text(row.link, 2000);
    if (link && !/^https?:\/\//i.test(link)) return { ok: false, error: `${where}: links must start with https://` };
    const backup = text(row.backup_link, 2000);
    if (backup && !/^https?:\/\//i.test(backup)) return { ok: false, error: `${where}: the link for schools without Edpuzzle must start with https://` };
    if (isEdpuzzle(backup)) return { ok: false, error: `${where}: the link for schools without Edpuzzle can't be an Edpuzzle link.` };
    if (!link && type !== 'task' && type !== 'code' && !(type === 'quiz' && asked.has(norm(title)))) return { ok: false, error: `${where} needs a link${type === 'quiz' ? ' or some questions' : ''} (only a task or source code can have none).` };
    const kind = kindOf(row) === 'core' ? '' : kindOf(row);
    outLessons.push({ course: id, unit: unit, step: step, section: text(row.section, 200), focus: text(row.focus, 120), type: type, title: title, link: link, kind: kind, students: text(row.students, 2000), backup_link: backup });
  }
  const outChecks = [];
  for (let i = 0; i < checks.length; i++) {
    const row = checks[i] || {};
    const unit = unitOf(row.unit);
    const step = Number(row.step);
    const question = text(row.question, 500);
    const answer = text(row.answer, 500);
    if (!question && !answer) continue; // an empty row left in the builder
    if (!question || !answer) return { ok: false, error: `Check question ${i + 1} in unit ${unit}, step ${step} needs both a question and an answer.` };
    if (!outLessons.some(l => l.unit === unit && l.step === step)) return { ok: false, error: `Check question "${question}" is in a step with no items (unit ${unit}, step ${step}).` };
    outChecks.push({ course: id, unit: unit, step: step, question: question, answer: answer, students: text(row.students, 2000), hint: text(row.hint, 1000), explanation: text(row.explanation, 2000) });
  }
  return { ok: true, lessons: outLessons, checks: outChecks };
}

/**
 * Check questions sent by a builder page from before hints were added have no hint or explanation
 * at all. They get the ones already in the sheet, so saving from an old page doesn't lose them.
 */
function keepHints(checks, before) {
  if (!Array.isArray(checks)) return checks;
  return checks.map(row => {
    if (!row || row.hint !== undefined || row.explanation !== undefined) return row;
    const asked = before.filter(b => norm(b.unit) === norm(row.unit) && String(b.question).trim() === String(row.question).trim());
    const old = asked.find(b => Number(b.step) === Number(row.step) && norm(b.students) === norm(row.students)) || asked[0];
    return old ? Object.assign({}, row, { hint: old.hint, explanation: old.explanation }) : row;
  });
}

/* ── Weekly streaks ──
 * A streak counts weeks (Monday to Sunday, UK time) in which a student finished a step (Progress)
 * or did some practice or a quiz (Scores). It is worked out from those rows each time, so opening a
 * page doesn't count and nothing has to be running every week. Weeks that are mostly school holiday
 * (the Holidays tab) are frozen: working still counts, but not working doesn't end the streak.
 * After one missed week, a student can save the streak by answering questions on finished steps.
 */

const STREAK_NEED = 3;      // right answers needed to save a streak after one missed week
const STREAK_MAX_WRONG = 3; // wrong answers allowed before the streak is lost
const FREEZE_DAYS = 3;      // a week is frozen when this many of its days from Monday to Friday are holiday
const ACTIVITY_WEEKS = 26;  // the most weeks the activity map shows
const ACTIVITY_MIN = 12;    // and the fewest, for a student who has just started

/** Whole days from one 'YYYY-MM-DD' day to another. */
function daysBetween(from, to) {
  const ms = d => { const [y, m, day] = String(d).split('-').map(Number); return Date.UTC(y, m - 1, day); };
  return Math.round((ms(to) - ms(from)) / 86400000);
}

function addDays(day, n) {
  const [y, m, d] = String(day).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The Monday of the week a 'YYYY-MM-DD' day is in. */
function weekOf(day) {
  return addDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7));
}

// Made once, because making one is slow and every row's date goes through it.
const UK_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The UK date ('YYYY-MM-DD') of a moment in time. Uses Intl, which browsers and Apps Script both have. */
function streakDay(date) {
  return UK_DAY.format(new Date(date));
}

/** A date typed in the sheet, as 2026-12-23 or 23/12/2026, as 'YYYY-MM-DD'. '' if it isn't a date. */
function sheetDay(value) {
  const text = String(value == null ? '' : value).trim();
  const uk = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const day = uk ? `${uk[3]}-${uk[2].padStart(2, '0')}-${uk[1].padStart(2, '0')}` : text.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  const real = new Date(day + 'T12:00:00Z');
  return !isNaN(real.getTime()) && real.toISOString().slice(0, 10) === day ? day : '';
}

/** The Holidays tab as [{ start, end, name }]. A blank end is a holiday of one day; rows that make no sense are left out. */
function cleanHolidays(rows) {
  return (rows || []).map(r => {
    const start = sheetDay(r.start);
    const end = String(r.end == null ? '' : r.end).trim() ? sheetDay(r.end) : start;
    return { start: start, end: end, name: String(r.name || '').trim() || 'School holidays' };
  }).filter(h => h.start && h.end && h.end >= h.start);
}

/** The holiday that freezes the week starting on this Monday, or ''. */
function frozenWeek(week, holidays) {
  const days = [0, 1, 2, 3, 4].map(n => addDays(week, n)).map(day => holidays.find(h => h.start <= day && day <= h.end)).filter(Boolean);
  return days.length >= FREEZE_DAYS ? days[0].name : '';
}

/** How many steps and practice attempts one student finished on each UK day: { 'YYYY-MM-DD': number }. Give it only their rows. */
function workDays(progress, scores) {
  const days = {};
  const count = time => { const day = ukDay(time); if (day) days[day] = (days[day] || 0) + 1; };
  (progress || []).forEach(r => count(r.completed));
  (scores || []).forEach(r => count(r.time));
  return days;
}

/** Weeks put back in saved_weeks (by answering questions, or by the teacher), as a list of Mondays. */
function savedWeeks(row) {
  return String((row && row.saved_weeks) || '').split(/[\s,;]+/).map(sheetDay).filter(Boolean).map(weekOf);
}

/**
 * Goes through every week from the student's first piece of work to this one. Returns
 * { count, best, doneThisWeek, lapse }, where lapse is { week, run } if they have missed just one
 * school week since a streak of run weeks, so it can still be saved, or null.
 */
function streakWalk(work, saved, today, holidays) {
  const now = weekOf(today);
  const active = new Set(Object.keys(work).filter(day => day <= today).map(weekOf));
  let count = 0, best = 0, lapse = null;
  const first = [...active].sort()[0];
  for (let week = first; week && week <= now; week = addDays(week, 7)) {
    const frozen = frozenWeek(week, holidays);
    if (active.has(week)) {
      count++;
      best = Math.max(best, count);
      if (week < now && !frozen) lapse = null; // a whole school week has gone by since the one they missed
    } else if (week < now && !frozen && !saved.includes(week)) {
      lapse = count && !lapse ? { week: week, run: count } : null;
      count = 0;
    }
  }
  return { count: count, best: best, doneThisWeek: active.has(now), lapse: lapse };
}

/**
 * Questions a student can be asked to save their streak: only from steps they have finished.
 * They come from the Checks tab (exit tickets) and the optional Challenges tab, which has the
 * same columns as Checks. Each has a key so the answer can stay on the server.
 */
function challengePool(email, data) {
  const done = new Set();
  (data.progress || []).forEach(r => {
    if (norm(r.email) === norm(email)) done.add(`${norm(r.course)}|${norm(r.unit)}|${Number(r.step) || 1}`);
  });
  const pool = [];
  const seen = new Set();
  [['check', data.checks || []], ['challenge', data.challenges || []]].forEach(([from, rows]) => {
    rows.forEach(r => {
      const question = String(r.question || '').trim();
      const answer = String(r.answer || '').trim();
      const where = `${norm(r.course)}|${norm(r.unit)}|${Number(r.step) || 1}`;
      if (!question || !answer || !done.has(where)) return;
      const groups = studentGroups(email, r.course, data.access || []);
      if (!isForStudent(r, email, groups)) return;
      const key = `${where}|${question}`;
      if (seen.has(key)) return;
      seen.add(key);
      pool.push({ key: key, course: norm(r.course), unit: norm(r.unit), step: Number(r.step) || 1, question: question, answer: answer, from: from });
    });
  });
  return pool;
}

function pickQuestions(pool, count, avoid, random) {
  const rand = random || Math.random;
  const left = pool.filter(q => !(avoid || []).includes(q.key));
  const picked = [];
  while (picked.length < count && left.length) picked.push(left.splice(Math.floor(rand() * left.length), 1)[0].key);
  return picked;
}

/** A Streaks row with every column the rules use. */
function streakRowOf(row) {
  return Object.assign({ streak: 0, best: 0, state: '', challenge: '', saved_weeks: '' }, row || {});
}

/** The row with its streak and best brought up to date. While a streak can still be saved, its weeks still show. */
function streakTotals(row, walk) {
  row.streak = walk.count + (row.state === 'revive' && walk.lapse ? walk.lapse.run : 0);
  row.best = Math.max(walk.best, row.streak);
  return row;
}

function saveWeek(row, week) {
  row.saved_weeks = savedWeeks(row).concat(week).filter((w, i, all) => all.indexOf(w) === i).sort().join(', ');
  row.state = '';
  row.challenge = '';
}

/**
 * Works out a student's streak when they open a page or finish something. row is their Streaks row
 * ({ streak, best, state, challenge, saved_weeks }) or null; today is a streakDay(); work is from
 * workDays(); holidays from cleanHolidays(). Returns { row, changed, event } where event is
 *   'revive' (missed one week: answer questions), 'forgiven' (missed one week, nothing to ask yet) or 'same'.
 */
function streakCheckin(row, today, work, holidays, pool, random) {
  const r = streakRowOf(row);
  const before = JSON.stringify([Number(r.streak) || 0, Number(r.best) || 0, r.state, r.challenge, r.saved_weeks]);
  let event = 'same';
  let walk = streakWalk(work, savedWeeks(r), today, holidays);
  const challenge = parseChallenge(r.challenge);
  const known = walk.lapse && challenge && challenge.week === walk.lapse.week;
  if (!walk.lapse) { r.state = ''; r.challenge = ''; }
  else if (!known) {
    const keys = pickQuestions(pool || [], STREAK_NEED, [], random);
    if (keys.length) {
      r.state = 'revive';
      r.challenge = JSON.stringify({ week: walk.lapse.week, keys: keys, at: 0, right: 0, wrong: 0, need: keys.length, asked: keys.slice() });
    } else {
      saveWeek(r, walk.lapse.week);
      walk = streakWalk(work, savedWeeks(r), today, holidays);
      event = 'forgiven';
    }
  }
  if (r.state === 'revive') event = 'revive';
  streakTotals(r, walk);
  return { row: r, changed: before !== JSON.stringify([r.streak, r.best, r.state, r.challenge, r.saved_weeks]), event: event };
}

function parseChallenge(value) {
  if (!value) return null;
  try { return typeof value === 'string' ? JSON.parse(value) : value; } catch (err) { return null; }
}

/**
 * The student answers the current question. A right answer moves on; a wrong one shows the answer
 * and swaps in a different question. STREAK_NEED right answers save the streak (the missed week is
 * skipped, not counted); STREAK_MAX_WRONG wrong answers end it.
 * Returns { ok, error?, row, correct, accepted (when wrong), event: 'next' | 'revived' | 'lost', lost? }.
 */
function streakAnswer(row, today, work, holidays, pool, answer, random) {
  const r = streakRowOf(row);
  const c = parseChallenge(r.challenge);
  const walk = streakWalk(work, savedWeeks(r), today, holidays);
  if (r.state !== 'revive' || !c || !walk.lapse || c.week !== walk.lapse.week) return { ok: false, error: 'There is no streak to save just now. Reload the page.' };
  const q = pool.find(p => p.key === c.keys[c.at]);
  // A question removed from the sheet since it was picked counts as right.
  const accepted = q ? String(q.answer).split('|').map(normAnswer).filter(Boolean) : [];
  const correct = q ? accepted.includes(normAnswer(answer)) : true;
  if (correct) { c.right++; c.at++; }
  else {
    c.wrong++;
    const swap = pickQuestions(pool, 1, c.asked || c.keys, random)[0];
    if (swap) { c.keys[c.at] = swap; (c.asked = c.asked || []).push(swap); }
  }
  const result = { ok: true, row: r, correct: correct, accepted: correct ? '' : String(q.answer).split('|')[0].trim(), event: 'next' };
  if (c.right >= c.need) {
    saveWeek(r, c.week);
    streakTotals(r, streakWalk(work, savedWeeks(r), today, holidays));
    result.event = 'revived';
  } else if (c.wrong >= STREAK_MAX_WRONG) {
    r.state = 'lost';
    r.challenge = JSON.stringify({ week: c.week }); // so they aren't asked again about the same week
    streakTotals(r, walk);
    result.event = 'lost';
    result.lost = walk.lapse.run;
  } else r.challenge = JSON.stringify(c);
  return result;
}

/**
 * What the page is told about a streak. Never includes answers. week marks it as a weekly streak;
 * holiday is the name of the holiday freezing this week, and resumes the Monday the streak counts again.
 * activity is for the map: { from (a Monday), days: { day: number }, frozen: { Monday: holiday name } }.
 */
function streakView(row, today, work, holidays, pool, event, extra) {
  const r = streakRowOf(row);
  const c = r.state === 'revive' ? parseChallenge(r.challenge) : null;
  const now = weekOf(today);
  const holiday = frozenWeek(now, holidays);
  let resumes = now;
  while (holiday && frozenWeek(resumes, holidays) && resumes < addDays(now, 364)) resumes = addDays(resumes, 7);

  const first = Object.keys(work).sort()[0];
  const weeks = Math.min(ACTIVITY_WEEKS, Math.max(ACTIVITY_MIN, first ? daysBetween(weekOf(first), now) / 7 + 1 : 0));
  const activity = { from: addDays(now, -7 * (weeks - 1)), days: {}, frozen: {} };
  Object.keys(work).forEach(day => { if (day >= activity.from && day <= today) activity.days[day] = work[day]; });
  for (let week = activity.from; week <= now; week = addDays(week, 7)) {
    const name = frozenWeek(week, holidays);
    if (name) activity.frozen[week] = name;
  }

  const view = { count: Number(r.streak) || 0, best: Number(r.best) || 0, today: today, week: now, doneThisWeek: Object.keys(work).some(day => day >= now && day <= today),
    holiday: holiday, resumes: holiday ? resumes : '', event: event || 'same', status: c ? 'revive' : 'ok', activity: activity };
  if (c) {
    const q = (pool || []).find(p => p.key === c.keys[c.at]);
    view.challenge = { question: q ? q.question : '', unit: q ? q.unit : '', course: q ? q.course : '', right: c.right, need: c.need, wrong: c.wrong, maxWrong: STREAK_MAX_WRONG };
  }
  return Object.assign(view, extra || {});
}

/* ── Study sessions ──
 * The Study page (courses/study.html) is a timer. Each session is an Activity row with event "study": item is what
 * the student said they were studying, and detail is "minutes | when they started". It shows on the student's
 * activity map, but doesn't count for streaks, as a timer that has run doesn't show that anything was finished.
 */
const STUDY_LENGTHS = [15, 25, 40]; // minutes, to choose from
const STUDY_USUAL = 25;             // the one chosen to begin with
const STUDY_ITEM = 'Study session';

/** Minutes of break to offer: longer after a longer session. */
function studyBreak(minutes) {
  return minutes <= 25 ? 5 : 8;
}

/** Checks a finished session. Returns { ok, error?, row }: row is null if it has been saved before, as a browser may send it twice. */
function studyRow(email, course, request, data) {
  if (!(data.access || []).some(r => norm(r.email) === norm(email) && norm(r.course) === norm(course))) return { ok: false, error: 'Study sessions are saved for students on a course. Ask your teacher to add you.' };
  const minutes = Math.round(Number(request.minutes)), started = isoTime(request.started);
  if (!(minutes >= 1 && minutes <= Math.max(...STUDY_LENGTHS)) || !started) return { ok: false, error: 'That study session could not be saved.' };
  const detail = `${minutes} | ${started}`;
  const again = (data.activity || []).some(r => norm(r.email) === norm(email) && norm(r.event) === 'study' && String(r.detail).split('|')[1] === ' ' + started);
  const item = typeof request.item === 'string' ? request.item.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  return { ok: true, row: again ? null : { email: email, course: norm(course), unit: '', step: '', item: item || STUDY_ITEM, event: 'study', detail: detail } };
}

/** One student's study on each UK day: { 'YYYY-MM-DD': { minutes, items } }. Give it only their rows. */
function studyDays(activity) {
  const days = {};
  (activity || []).filter(r => norm(r.event) === 'study').forEach(r => {
    const [minutes, started] = String(r.detail).split('|').map(p => p.trim());
    // The day they started, unless the browser's clock was wrong: a session may be saved a few days late.
    const late = toTime(r.time) - toTime(started);
    const day = ukDay(started && late >= 0 && late < 14 * 86400000 ? started : r.time);
    if (!day || !(Number(minutes) > 0)) return;
    const on = days[day] = days[day] || { minutes: 0, items: [] };
    on.minutes += Number(minutes);
    if (r.item && r.item !== STUDY_ITEM && !on.items.includes(String(r.item))) on.items.push(String(r.item));
  });
  return days;
}

/** Adds the student's study to a streakView, for the activity map. */
function withStudy(view, activity) {
  const all = studyDays(activity);
  view.activity.study = {};
  Object.keys(all).forEach(day => { if (day >= view.activity.from && day <= view.today) view.activity.study[day] = all[day]; });
  return view;
}

/* ── Weekly questions (spaced retrieval) ──
 * Each week a student gets a few mixed questions on steps they have already finished, so topics come
 * back after a gap. A step first comes back the week after it is finished. After a wrong answer it
 * comes back the next week; after one right answer, 3 weeks later; after two or more in a row, 8 weeks.
 * Weeks start on Monday, UK time. Each answer is an Activity row (event "recall-right" or "recall-wrong",
 * item = the question), and everything else is worked out from those rows and Progress.
 */
const RECALL_COUNT = 5;          // questions a week
const RECALL_GAPS = [1, 3, 8];   // weeks until a step comes back, after 0, 1, or 2 or more right answers in a row

/** A number for the UK week a time is in, going up by one each Monday; null if it isn't a date. */
function weekNumber(value) {
  const day = ukDay(value);
  return day ? Math.floor(daysBetween('1970-01-05', day) / 7) : null;
}

/** Map of "course|unit|step" → { course, unit, step, finished (week), focus, questions } for finished steps that have questions. */
function recallSteps(email, data) {
  const steps = new Map(), units = {}, groups = {};
  const mayOpen = (course, unit) => {
    if (!units[course]) { units[course] = allowedUnits(email, course, data.access || []); groups[course] = studentGroups(email, course, data.access || []); }
    return units[course].includes('*') || units[course].includes(unit);
  };
  // Steps skipped with "show what you know" come back too, from the week they were skipped.
  const skipped = (data.activity || []).filter(r => norm(r.event) === 'known').map(r => ({ email: r.email, course: r.course, unit: r.unit, step: r.step, completed: r.time }));
  (data.progress || []).concat(skipped).forEach(r => {
    if (norm(r.email) !== norm(email)) return;
    const s = { course: norm(r.course), unit: norm(r.unit), step: Number(r.step) || 1, finished: weekNumber(r.completed), focus: '', questions: [] };
    const key = `${s.course}|${s.unit}|${s.step}`;
    if (!steps.has(key) && mayOpen(s.course, s.unit)) steps.set(key, s);
  });
  const stepOf = row => {
    const s = steps.get(`${norm(row.course)}|${norm(row.unit)}|${Number(row.step) || 1}`);
    return s && isForStudent(row, email, groups[s.course]) ? s : null;
  };
  const add = (s, q) => { if (!s.questions.some(x => x.question === q.question)) s.questions.push(q); };
  (data.checks || []).concat(data.challenges || []).forEach(row => {
    const s = stepOf(row), question = String(row.question == null ? '' : row.question).trim();
    const answers = String(row.answer == null ? '' : row.answer).split('|').map(a => a.trim()).filter(Boolean);
    if (s && question && answers.length) add(s, { question: question, options: [], answers: answers, feedback: String(row.explanation == null ? '' : row.explanation).trim() });
  });
  const quizzes = {};
  (data.lessons || []).forEach(row => {
    const s = stepOf(row);
    if (!s) return;
    if (row.focus && !s.focus) s.focus = String(row.focus).trim();
    if (norm(row.type) !== 'quiz' || kindOf(row) !== 'core') return;
    if (!quizzes[s.course]) quizzes[s.course] = quizzesFor(s.course, data.quizzes);
    (quizzes[s.course].get(norm(row.title)) || []).forEach(q => add(s, q));
  });
  steps.forEach((s, key) => { if (!s.questions.length) steps.delete(key); });
  return steps;
}

/** This week's questions for a student: { done, right, total, next } where next is { step, question } or null. */
function recallPlan(email, data, now) {
  const week = weekNumber(now);
  const steps = recallSteps(email, data);
  let done = 0, right = 0, lastUnit = '';
  const unitDone = {}; // questions answered this week, by unit
  const asked = new Map(); // "step key|question" → when it was last asked (its place in Activity)
  steps.forEach(s => { s.inARow = 0; s.due = s.finished === null ? -Infinity : s.finished + RECALL_GAPS[0]; s.retry = false; });
  (data.activity || []).forEach((r, i) => {
    const event = norm(r.event);
    if (norm(r.email) !== norm(email) || (event !== 'recall-right' && event !== 'recall-wrong')) return;
    const correct = event === 'recall-right', on = weekNumber(r.time);
    const key = `${norm(r.course)}|${norm(r.unit)}|${Number(r.step) || 1}`;
    if (on === week) { done++; if (correct) right++; lastUnit = `${norm(r.course)}|${norm(r.unit)}`; unitDone[lastUnit] = (unitDone[lastUnit] || 0) + 1; }
    asked.set(`${key}|${String(r.item).trim()}`, i);
    const s = steps.get(key);
    if (!s) return;
    s.inARow = correct ? s.inARow + 1 : 0;
    s.retry = !correct;
    s.due = (on === null ? week : on) + RECALL_GAPS[Math.min(s.inARow, RECALL_GAPS.length - 1)];
  });
  // Steps they got wrong last time come first, then the ones that have waited longest, taking
  // one from each unit in turn so the topics are mixed.
  const unitOf = s => `${s.course}|${s.unit}`;
  const byWait = Array.from(steps.entries()).filter(([, s]) => s.due <= week)
    .sort(([, a], [, b]) => (b.retry - a.retry) || (a.due === b.due ? 0 : a.due - b.due));
  byWait.forEach(([, s]) => { s.turn = unitDone[unitOf(s)] || 0; unitDone[unitOf(s)] = s.turn + 1; });
  const waiting = byWait.sort(([, a], [, b]) => (b.retry - a.retry) || (a.turn - b.turn)).slice(0, Math.max(0, RECALL_COUNT - done));
  // Where possible, not the same unit twice in a row.
  const pick = waiting.find(([, s]) => unitOf(s) !== lastUnit) || waiting[0];
  let next = null;
  if (pick) {
    const when = q => { const at = asked.get(`${pick[0]}|${q.question}`); return at === undefined ? -1 : at; };
    next = { step: pick[1], question: pick[1].questions.reduce((a, b) => (when(b) < when(a) ? b : a)) };
  }
  return { done: done, right: right, total: done + waiting.length, next: next };
}

/** What the page is told about this week's questions (never the answer), or null if there are none. */
function recallView(email, data, now) {
  const plan = recallPlan(email, data, now);
  if (!plan.total) return null;
  const q = plan.next && plan.next.question;
  return { done: plan.done, right: plan.right, total: plan.total,
    next: q ? { question: q.question, options: q.options, many: q.options.length > 0 && q.answers.length > 1 } : null };
}

/** Marks the answer to the student's current weekly question. A wrong answer gets the right one back. */
function recallAnswer(email, request, data, now) {
  const next = recallPlan(email, data, now).next;
  if (!next || next.question.question !== String(request.question)) return { ok: false, error: 'That question has already been answered or has changed. Reload the page to carry on.' };
  const q = next.question, s = next.step;
  const given = givenAnswers(request.answer);
  if (!given.length) return { ok: false, error: 'Answer the question first.' };
  const correct = isRightAnswer(q, given);
  return { ok: true, correct: correct,
    accepted: correct ? '' : q.options.length ? q.answers.join(', ') : q.answers[0],
    feedback: correct ? '' : q.feedback,
    from: { course: s.course, unit: s.unit, step: s.step, focus: s.focus },
    row: { email: email, course: s.course, unit: s.unit, step: s.step, item: q.question, event: correct ? 'recall-right' : 'recall-wrong', detail: given.join(', ').slice(0, 200) } };
}

/* ── Markbook ──
 * Marks from outside the lessons (Achieve homework, check tests, prelims…), one row per student
 * per task in the Marks tab. A task is known by its unit, source and name within a course, and
 * its step, max, date and released are repeated on each of its rows. Students are only ever sent
 * their own rows, and only once the teacher has released the task.
 */
const MARK_SOURCES = ['Achieve', 'Check test', 'Homework', 'Prelim', 'Assignment', 'Qualifications Scotland', 'Other'];

/** A mark as a number, or null if it is blank or isn't one (Number('') would be 0). */
function markNumber(value) {
  const text = String(value == null ? '' : value).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

const isReleased = row => ['yes', 'y', 'true', '1', 'x'].includes(norm(row.released));
const taskKey = row => [norm(row.unit), norm(row.source), norm(row.task).replace(/\s+/g, ' ')].join('|');

/** One Marks row tidied up, or null if it has no usable student, task or mark. */
function markRow(row) {
  const mark = markNumber(row.mark);
  const max = markNumber(row.max);
  const task = String(row.task == null ? '' : row.task).trim();
  if (!norm(row.email) || !task || mark === null || !max) return null;
  return {
    course: norm(row.course), unit: norm(row.unit), step: Number(row.step) || 0,
    source: String(row.source == null ? '' : row.source).trim(), task: task,
    mark: mark, max: max, percent: Math.round(mark / max * 100),
    date: String(row.date == null ? '' : row.date).trim(), released: isReleased(row)
  };
}

const newestFirst = (a, b) => (b.date || '').localeCompare(a.date || '') || a.task.localeCompare(b.task);

/* ── Reflections after check tests ──
 * Once a check test's marks are shown to students, each student who sat it fills in a reflection sheet:
 * prediction against mark, how they prepared, confidence by sub-topic, why each mark was lost, an action
 * plan with a re-test, and a note to the teacher. The teacher can describe the test (its sub-topics, its
 * questions and ways to revise) in the markbook, which fills in sections 2 to 4.
 *   CheckTests tab   one row per test: topics, questions and revision, one entry per line
 *   Reflections tab  one row per student per test. answers holds the whole sheet (as JSON); the other
 *                    columns are a summary for reading in the sheet. status is "started" or "done".
 * Rows belong to a task by unit, source and name, as marks do.
 */
const REFLECTED_SOURCES = ['check test'];
const REVISION_STARTED = ['the night before', '2 to 3 days before', 'a week or more before', 'I didn’t revise'];
const REVISION_WAYS = ['re-read my notes', 'made flashcards or summary notes', 'did past paper or class questions', 'asked someone for help', 'revised with a friend'];
const RAG_LEVELS = [
  { id: 'R', label: 'Red', about: 'I couldn’t do it or I guessed.' },
  { id: 'A', label: 'Amber', about: 'I could do some of it but wasn’t sure.' },
  { id: 'G', label: 'Green', about: 'I was confident I could answer any question on it.' }
];
const LOST_CODES = [
  { id: 'K', label: 'Knowledge', about: 'I didn’t know it, or couldn’t remember it.' },
  { id: 'C', label: 'Slip or syntax error', about: 'I knew the method but slipped, e.g. a missing quote or bracket, or a misspelt name.' },
  { id: 'V', label: 'Vague', about: 'Right idea, but too general: no key terms, no explanation, or not linked to the scenario.' },
  { id: 'Q', label: 'Question', about: 'I didn’t read it properly: command word, number of marks, what was asked.' },
  { id: 'O', label: 'Other', about: 'e.g. ran out of time, left it blank, didn’t check.' }
];
const PLAN_ROWS = 3, LOST_ROWS_MAX = 60, REVIEWS_MAX = 20, REPLIES_MAX = 10;

const isReflected = row => REFLECTED_SOURCES.includes(norm(row.source));
const cellText = value => String(value == null ? '' : value).trim();

/**
 * A test's description from its CheckTests row: topics "Name | marks | examples", questions
 * "1a | topic" and revision (ways to prepare), one per line. Lines that can't be used are listed in errors.
 */
function checkTestSetup(row) {
  const lines = value => cellText(value).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const errors = [], topics = [], questions = [];
  lines(row && row.topics).slice(0, 20).forEach(line => {
    const [name, marks, ...about] = line.split('|').map(p => p.trim());
    if (!name || topics.some(t => norm(t.name) === norm(name))) { errors.push(`Sub-topics: "${line}" needs a name of its own.`); return; }
    if (marks && markNumber(marks) === null) { errors.push(`Sub-topics: in "${line}", put the marks as a number after the first |.`); return; }
    topics.push({ name: name.slice(0, 80), marks: marks ? markNumber(marks) : null, about: about.join(' | ').slice(0, 300) });
  });
  lines(row && row.questions).slice(0, LOST_ROWS_MAX).forEach(line => {
    const [q, wanted] = line.split('|').map(p => p.trim());
    if (!q || questions.some(x => norm(x.q) === norm(q))) { errors.push(`Questions: "${line}" needs a question number of its own.`); return; }
    const topic = topics.find(t => norm(t.name) === norm(wanted));
    if (wanted && !topic) { errors.push(`Questions: "${wanted}" in "${line}" isn't one of the sub-topics.`); return; }
    questions.push({ q: q.slice(0, 20), topic: topic ? topic.name : '' });
  });
  const revision = lines(row && row.revision).slice(0, 20).map(l => l.slice(0, 120));
  return { topics: topics, questions: questions, revision: revision.length ? revision : REVISION_WAYS, errors: errors };
}

/** The last CheckTests row for a task, or null. */
function checkTestRow(course, key, rows) {
  const mine = (rows || []).filter(r => norm(r.course) === norm(course) && taskKey(r) === key);
  return mine.length ? mine[mine.length - 1] : null;
}

/** Checks a test's description from the markbook. Returns { ok, error?, row } to save in CheckTests. */
function cleanCheckTest(task, setup) {
  const row = { course: task.course, unit: task.unit, source: task.source, task: task.task };
  ['topics', 'questions', 'revision'].forEach(c => { row[c] = String(setup && setup[c] != null ? setup[c] : '').trim().slice(0, 8000); });
  const errors = checkTestSetup(row).errors;
  return errors.length ? { ok: false, error: errors[0] } : { ok: true, row: row };
}

/** A student's reflection on each task in one course, by task key: { done, answers, time }. */
function reflectionsFor(email, course, rows) {
  const found = new Map();
  (rows || []).forEach(r => {
    if (norm(r.email) !== norm(email) || norm(r.course) !== norm(course)) return;
    let answers;
    try { answers = JSON.parse(cellText(r.answers)); } catch (err) { return; }
    if (answers && typeof answers === 'object') found.set(taskKey(r), { done: norm(r.status) === 'done', answers: cleanReflection(answers), time: isoTime(r.time) });
  });
  return found;
}

/** A reflection with only the parts it should have, in the right shape and not too long. */
function cleanReflection(a) {
  a = a && typeof a === 'object' ? a : {};
  const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max || 600) : '');
  const list = value => (Array.isArray(value) ? value.filter(x => x && typeof x === 'object') : []);
  const number = value => { const n = markNumber(value); return n === null ? '' : n; };
  const pickId = (value, from) => (from.some(x => x.id === value) ? value : '');
  const date = value => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '');
  const retest = a.retest && typeof a.retest === 'object' ? a.retest : {};
  return {
    predicted: number(a.predicted), why: text(a.why),
    started: REVISION_STARTED.includes(a.started) ? a.started : '',
    did: (Array.isArray(a.did) ? a.did : []).map(d => text(d, 120)).filter(Boolean).slice(0, 20),
    useful: text(a.useful), change: text(a.change),
    topics: list(a.topics).slice(0, 20).map(t => ({ name: text(t.name, 80), before: pickId(t.before, RAG_LEVELS), now: pickId(t.now, RAG_LEVELS) })).filter(t => t.name),
    furthest: text(a.furthest),
    lost: list(a.lost).slice(0, LOST_ROWS_MAX).map(l => ({ q: text(l.q, 20), topic: text(l.topic, 80), marks: number(l.marks), code: pickId(l.code, LOST_CODES), fix: text(l.fix, 400) }))
      .filter(l => l.marks || l.code || l.fix),
    plan: list(a.plan).slice(0, PLAN_ROWS).map(p => ({ what: text(p.what, 300), resource: text(p.resource, 200), when: date(p.when), done: p.done === true })).filter(p => p.what || p.resource || p.when),
    retest: { topic: text(retest.topic, 200), date: date(retest.date), mark: number(retest.mark), max: number(retest.max) },
    resources: text(a.resources), fresh: text(a.fresh), help: text(a.help), chat: ['yes', 'no'].includes(a.chat) ? a.chat : '',
    // What they wrote when an action's date came, with the action as it was then (reflectionRow adds these),
    // and the teacher's replies to their question, each with what the student said next (reflectionReply).
    reviews: list(a.reviews).slice(-REVIEWS_MAX).map(r => ({ what: text(r.what, 300), when: date(r.when), did: text(r.did), question: text(r.question), time: isoTime(r.time),
      replies: list(r.replies).slice(-REPLIES_MAX).map(p => ({ note: text(p.note), asked: isoTime(p.asked), text: text(p.text), rating: CONFIDENCE_LEVELS.some(l => l.rating === p.rating) ? p.rating : null, done: isoTime(p.done) })).filter(p => p.note) })).filter(r => r.what && r.did)
  };
}

/**
 * The part of a reflection its teacher is sent: only the action plan and re-test (section 5) and what the
 * student wrote for them (section 6), once it is finished. Students are told the rest is private.
 */
function teacherReflection(found) {
  if (!found) return null;
  if (!found.done) return { done: false, time: found.time };
  const a = found.answers;
  return { done: true, time: found.time, answers: { plan: a.plan, retest: a.retest, resources: a.resources, fresh: a.fresh, help: a.help, chat: a.chat, reviews: a.reviews } };
}

/**
 * Who a further question is waiting for, as with confidence reviews: 'teacher' for a reply, 'student' to say
 * what helped and how confident they are now, or 'settled'. A student who is still unsure goes back to the
 * teacher. '' when they had no question.
 */
function questionState(review) {
  if (!review.question) return '';
  const last = review.replies[review.replies.length - 1];
  if (!last) return 'teacher';
  if (!last.done) return 'student';
  return last.rating <= 2 ? 'teacher' : 'settled';
}

/** The reviews in a finished reflection whose question is waiting for that person. */
function questionsFor(who, reflection) {
  return reflection && reflection.done ? reflection.answers.reviews.filter(r => questionState(r) === who) : [];
}

/** The questions column of the Reflections tab. */
function questionsCell(answers) {
  return answers.reviews.filter(r => r.question).map(r => `${r.what}: ${r.question}${!r.replies.length ? '' : questionState(r) === 'teacher' ? ' (still unsure)' : ' (replied)'}`).join('\n');
}

/** Questions that came to the teacher after a moment in time (ms) and are waiting for a reply, oldest first, for the daily email. */
function reflectionQuestions(rows, since) {
  const list = [];
  (rows || []).forEach(r => {
    const found = reflectionsFor(r.email, r.course, [r]).get(taskKey(r));
    if (found) questionsFor('teacher', found).forEach(x => {
      const last = x.replies[x.replies.length - 1]; // they are still unsure after this reply
      const time = last ? last.done : x.time;
      if (toTime(time) > since) list.push({ email: norm(r.email), course: norm(r.course), task: cellText(r.task), what: x.what, did: x.did, question: x.question, still: last ? last.text : '', time: time });
    });
  });
  return list.sort((a, b) => a.time.localeCompare(b.time));
}

/** The copy of a finished reflection emailed to the student: { subject, text, html }. m is their mark, from myMarks. */
function reflectionEmail(m, courseTitle, link) {
  const a = m.reflection.answers;
  const day = d => (d ? d.split('-').reverse().join('/') : '');
  const rag = id => (RAG_LEVELS.find(l => l.id === id) || { label: '–' }).label;
  const totals = lostTotals(a);
  const parts = [];
  // Each part is a heading and [question, answer] pairs; an answer left empty is left out.
  const part = (title, rows) => { const kept = rows.filter(r => String(r[1])); if (kept.length) parts.push({ title: title, rows: kept }); };
  part('1. Prediction and mark', [['I predicted', `${a.predicted} / ${m.max}`], ['My mark', `${m.mark} / ${m.max}`], ['Why my prediction was or was not accurate', a.why]]);
  part('2. How I prepared', [['I started revising', a.started], ['What I did', a.did.join(', ')], ['The most useful thing I did was', a.useful], ['Next time I will change', a.change]]);
  part('3. Confidence by sub-topic', a.topics.map(t => [t.name, `${rag(t.before)} before the test, ${rag(t.now)} now`]).concat([['The rating furthest from how I did', a.furthest]]));
  part('4. Why I lost each mark', a.lost.map(l => [`Question ${l.q || '?'}`, [l.topic, l.marks !== '' ? `lost ${l.marks}` : '', (LOST_CODES.find(c => c.id === l.code) || {}).label, l.fix].filter(Boolean).join(' · ')])
    .concat([['Marks lost by cause', LOST_CODES.filter(c => totals.codes[c.id]).map(c => `${c.label} ${totals.codes[c.id]}`).join(', ')]]));
  const goal = a.retest.mark !== '' ? `aiming for ${a.retest.mark}${a.retest.max !== '' ? ' / ' + a.retest.max : ''}` : '';
  part('5. My action plan and re-test', a.plan.map((p, i) => [`Action ${i + 1}`, [p.what, p.resource, day(p.when), p.done ? 'done' : ''].filter(Boolean).join(' · ')])
    .concat([['Re-test', [a.retest.topic, day(a.retest.date), goal].filter(Boolean).join(' · ')], ['Resources for the re-test', a.resources], ['To keep it fresh I will', a.fresh]]).concat(a.reviews.map(r => [`My review of "${r.what}"`, [r.did, r.question && `My question: ${r.question}`].concat(r.replies.flatMap(p => [`My teacher's reply: ${p.note}`, p.text])).filter(Boolean).join('\n')])));
  part('6. For my teacher', [['What would help me most', a.help], ['I would like a quick chat', a.chat === 'yes' ? 'Yes' : a.chat === 'no' ? 'No' : '']]);
  const intro = `Here is a copy of your reflection on ${m.task}${courseTitle ? ` (${courseTitle})` : ''}. Your teacher sees only sections 5 and 6 on the site.`;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return {
    subject: `Your reflection: ${m.task}`,
    text: [intro, ''].concat(parts.map(p => [p.title].concat(p.rows.map(r => `${r[0]}: ${r[1]}`)).join('\n') + '\n'), [`Tick off your actions on My courses: ${link}`]).join('\n'),
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:640px"><p>${esc(intro)}</p>` +
      parts.map(p => `<h3 style="font-size:16px;margin:20px 0 6px">${esc(p.title)}</h3>` + p.rows.map(r => `<p style="margin:6px 0"><b>${esc(r[0])}:</b> ${esc(r[1]).replace(/\n/g, '<br>')}</p>`).join('')).join('') +
      `<p style="margin-top:20px"><a href="${esc(link)}">Tick off your actions on My courses</a></p></div>`
  };
}

/** Marks lost by cause and by sub-topic: { total, codes: { K: 3 }, topics: { SQL: 2 } }. */
function lostTotals(answers) {
  const totals = { total: 0, codes: {}, topics: {} };
  answers.lost.forEach(l => {
    const n = Number(l.marks) || 0;
    totals.total += n;
    if (l.code) totals.codes[l.code] = (totals.codes[l.code] || 0) + n;
    if (l.topic) totals.topics[l.topic] = (totals.topics[l.topic] || 0) + n;
  });
  return totals;
}

/** The review of an action, or undefined. Changing an action or its date makes it a new one, to review on its new date. */
function actionReview(answers, action) {
  return answers.reviews.find(r => r.what === action.what && r.when === action.when);
}

/** The actions in a finished reflection whose date has come and that haven't been reviewed. today is 'YYYY-MM-DD', and is the date in the UK if left out. */
function dueActions(reflection, today) {
  if (!reflection || !reflection.done) return [];
  const day = today || streakDay(new Date());
  return reflection.answers.plan.filter(p => p.what && p.when && p.when <= day && !actionReview(reflection.answers, p));
}

/** The first thing missing from a reflection that a student says is finished, or ''. setup and max are the test's. */
function reflectionMissing(a, setup, max) {
  if (a.predicted === '') return 'Section 1: put in the mark you predicted.';
  if (a.predicted > max) return `Section 1: the test was out of ${max}.`;
  if (!a.started) return 'Section 2: choose when you started revising.';
  const unrated = setup.topics.find(t => { const r = a.topics.find(x => norm(x.name) === norm(t.name)); return !r || !r.before || !r.now; });
  if (unrated) return `Section 3: rate ${unrated.name} before the test and now.`;
  const uncoded = a.lost.find(l => l.marks && !l.code);
  if (uncoded) return `Section 4: choose why you lost marks${uncoded.q ? ' in question ' + uncoded.q : ''}.`;
  if (!a.plan.some(p => p.what)) return 'Section 5: write at least one thing you will do.';
  const vague = a.plan.find(p => p.what.length < 10);
  if (vague) return 'Section 5: say exactly what you will do in each action.';
  if (a.plan.some(p => !p.when)) return 'Section 5: choose a date for each action.';
  return '';
}

/**
 * Checks what a student saves. request: { key, answers, finish }; marks is what myMarks gave this
 * student, so they can only reflect on a test they can see their own mark for. Work in progress can be
 * saved with parts missing; once finished it has to stay complete. Returns { ok, error?, row }.
 *
 * Afterwards, instead of answers, request can have
 *   tick:   { what, when, done }                    the student ticks an action off, or unticks it
 *   review: { what, when, did, question, done }     what they did, once the action's date has come
 * which change only that part of what is saved. today is for the tests.
 */
function reflectionRow(email, course, request, marks, today) {
  const mark = (marks || []).find(m => m.course === norm(course) && m.key && m.key === String(request.key));
  if (!mark) return { ok: false, error: "Your teacher isn't showing this check test any more. Reload the page." };
  const saved = mark.reflection;
  const change = request.review || request.tick || request.answer;
  const done = Boolean(request.finish || (saved && saved.done));
  // Reviews are kept from what is saved, so a page left open can't lose one.
  const answers = change ? cleanReflection(saved && saved.answers) : cleanReflection(Object.assign({}, request.answers, { reviews: saved ? saved.answers.reviews : [] }));
  if (request.answer) {
    // What helped after the teacher's reply, and a new rating. The action itself may have changed since.
    const review = saved && saved.done && actionReview(answers, change);
    const reply = review && questionState(review) === 'student' && review.replies[review.replies.length - 1];
    if (!reply || reply.asked !== change.asked) return { ok: false, error: 'You have already answered this, or your teacher has replied again. Reload the page.' };
    const words = cellText(change.text);
    if (words.length < REVIEW_MIN) return { ok: false, error: 'Write a sentence about what helped.' };
    if (!CONFIDENCE_LEVELS.some(l => l.rating === change.rating)) return { ok: false, error: 'Choose how confident you feel now.' };
    Object.assign(reply, { text: words.slice(0, 600), rating: change.rating, done: new Date().toISOString() });
  } else if (change) {
    const action = saved && saved.done && answers.plan.find(p => p.what === change.what && p.when === change.when);
    if (!action) return { ok: false, error: 'That action has changed since you opened this page. Reload the page.' };
    if (request.review) {
      if (!dueActions(saved, today).some(p => p.what === action.what && p.when === action.when)) return { ok: false, error: 'You have already reviewed this action, or its date has not come yet. Reload the page.' };
      const did = cellText(change.did), question = cellText(change.question);
      if (did.length < REVIEW_MIN) return { ok: false, error: 'Write a sentence about what you have done.' };
      answers.reviews = answers.reviews.concat({ what: action.what, when: action.when, did: did.slice(0, 600), question: question.slice(0, 600), time: new Date().toISOString(), replies: [] }).slice(-REVIEWS_MAX);
    }
    action.done = change.done === true;
  }
  const missing = done && !change ? reflectionMissing(answers, mark.setup, mark.max) : '';
  if (missing) return { ok: false, error: missing };
  const json = JSON.stringify(answers);
  if (json.length > 45000) return { ok: false, error: 'That is too much to save. Shorten some of your answers.' };
  return { ok: true, row: {
    email: norm(email), course: mark.course, unit: mark.unit, source: mark.source, task: mark.task, status: done ? 'done' : 'started',
    action_plan: answers.plan.map(p => `${p.done ? '✓ ' : ''}${[p.what, p.resource, p.when].filter(Boolean).join(' · ')}`).join('\n'),
    for_teacher: answers.help, chat: answers.chat, questions: questionsCell(answers), answers: json
  } };
}

/**
 * A teacher's reply to a further question: request is { email, key, what, when, note }. rows is the
 * Reflections tab. Returns { ok, error?, index, row }: the place of the student's row and its new contents.
 * Its time stays as it was, because that is when the student wrote it.
 */
function reflectionReply(course, request, rows) {
  const index = (rows || []).map((r, i) => (norm(r.email) === norm(request.email) && norm(r.course) === norm(course) && taskKey(r) === String(request.key) ? i : -1)).filter(i => i >= 0).pop();
  const found = index === undefined ? null : reflectionsFor(request.email, course, [rows[index]]).get(String(request.key));
  const review = questionsFor('teacher', found).find(r => r.what === request.what && r.when === request.when);
  if (!review) return { ok: false, error: 'This question already has a reply, or the student has changed it. Reload the page.' };
  const note = cellText(request.note);
  if (!note) return { ok: false, error: 'Write a reply, or say what you did together.' };
  if (note.length > 600) return { ok: false, error: 'Keep the reply to 600 characters or fewer.' };
  review.replies = review.replies.concat({ note: note, asked: new Date().toISOString(), text: '', rating: null, done: '' }).slice(-REPLIES_MAX);
  const json = JSON.stringify(found.answers);
  if (json.length > 45000) return { ok: false, error: 'This reflection is too long to add a reply to. Speak to the student instead.' };
  return { ok: true, index: index, row: Object.assign({}, rows[index], { questions: questionsCell(found.answers), answers: json }) };
}

/** How many check tests a student has still to reflect on, actions to review and replies to answer. marks is what myMarks gave. */
function reflectionsToDo(marks) {
  return (marks || []).filter(m => m.key).reduce((n, m) => n + (m.reflection && m.reflection.done ? dueActions(m.reflection).length + questionsFor('student', m.reflection).length : 1), 0);
}

/** The same as notifications: replies to answer, actions to review and check tests to reflect on, then those done in the last 30 days. */
function reflectionNotices(marks) {
  const keep = Date.now() - 30 * 86400000;
  const actions = (marks || []).filter(m => m.key && m.reflection && m.reflection.done).reduce((all, m) => {
    const about = { kind: 'action', course: m.course, unit: m.unit, key: m.key, task: m.task };
    const replies = m.reflection.answers.reviews.flatMap(r => r.replies.map(p => Object.assign({}, about, { kind: 'reply', what: r.what, question: r.question, note: p.note, date: p.asked, open: !p.done, text: p.text, rating: p.rating, done: p.done })));
    return all.concat(replies, dueActions(m.reflection).map(p => Object.assign({}, about, { what: p.what, date: p.when, open: true, done: '' })),
      m.reflection.answers.reviews.map(r => Object.assign({}, about, { what: r.what, date: r.when, open: false, did: r.did, question: r.question, done: r.time })));
  }, []);
  return actions.concat((marks || []).filter(m => m.key).map(m => {
    const r = m.reflection, done = Boolean(r && r.done);
    return { kind: 'reflection', course: m.course, unit: m.unit, key: m.key, task: m.task, date: m.date, open: !done, started: Boolean(r && !done),
      plan: done ? r.answers.plan.map(p => p.what) : [], done: done ? r.time : '' };
  })).filter(n => n.open || new Date(n.done).getTime() > keep);
}

/** What one student is sent: their own released marks, for the courses they are in, newest first. Check tests come with a key and the student's reflection. */
function myMarks(email, data) {
  const mine = new Set(data.access.filter(r => norm(r.email) === norm(email)).map(r => norm(r.course)));
  return (data.marks || []).filter(r => norm(r.email) === norm(email) && isReleased(r) && mine.has(norm(r.course)))
    .map(r => ({ m: markRow(r), hidden: norm(r.hidden) === 'yes' })).filter(x => x.m)
    .map(({ m, hidden }) => {
      const mark = { id: taskKey(m), course: m.course, unit: m.unit, source: m.source, task: m.task, mark: m.mark, max: m.max, percent: m.percent, date: m.date, hidden: hidden };
      if (isReflected(m)) {
        mark.key = taskKey(m);
        mark.reflection = reflectionsFor(email, m.course, data.reflections).get(mark.key) || null;
        mark.setup = checkTestSetup(checkTestRow(m.course, mark.key, data.checkTests));
      }
      return mark;
    })
    .sort(newestFirst);
}

/**
 * Whether a student has nothing left to do for a mark, so can hide it on My courses. For a check test, that is
 * once they have finished the reflection, ticked every action, reviewed those whose date has come and answered
 * their teacher. A hidden mark is shown again if any of that changes. m is from myMarks.
 */
function markFinished(m, today) {
  if (!m.key) return true;
  const r = m.reflection;
  return Boolean(r && r.done) && r.answers.plan.every(p => p.done) && !dueActions(r, today).length && !questionsFor('student', r).length;
}

/** Checks a student's request to hide one of their marks or show it again: { id, hidden }. marks is what myMarks gave. */
function hideMark(course, request, marks) {
  const mark = (marks || []).find(m => m.course === norm(course) && m.id === String(request.id));
  if (!mark) return { ok: false, error: "Your teacher isn't showing this mark any more. Reload the page." };
  if (request.hidden === true && !markFinished(mark)) return { ok: false, error: 'Finish your reflection and action plan first, then you can hide this.' };
  return { ok: true, hidden: request.hidden === true ? 'yes' : '' };
}

/** The markbook page for one course: its students, units, steps and tasks. */
function marksView(course, data) {
  const id = norm(course);
  const students = new Map();
  data.access.forEach(row => {
    const email = norm(row.email);
    if (norm(row.course) !== id || !email) return;
    if (!students.has(email)) students.set(email, { email: email, groups: [] });
    String(row.groups || '').split(',').map(g => g.trim()).filter(Boolean).forEach(g => {
      if (!students.get(email).groups.includes(g)) students.get(email).groups.push(g);
    });
  });
  const tasks = new Map();
  (data.marks || []).filter(r => norm(r.course) === id).forEach(row => {
    const m = markRow(row);
    if (!m) return;
    const key = taskKey(row);
    if (!tasks.has(key)) tasks.set(key, { key: key, unit: m.unit, step: m.step, source: m.source, task: m.task, max: m.max, date: m.date, released: true, marks: {} });
    const task = tasks.get(key);
    task.marks[norm(row.email)] = m.mark;
    if (!m.released) task.released = false;
  });
  // What each student wrote about a check test. Only those with a mark for it are asked.
  tasks.forEach(task => {
    if (!isReflected(task)) return;
    const about = checkTestRow(id, task.key, data.checkTests) || {};
    task.setup = { topics: cellText(about.topics), questions: cellText(about.questions), revision: cellText(about.revision) };
    task.reflections = {};
    Object.keys(task.marks).forEach(email => {
      const found = reflectionsFor(email, id, data.reflections).get(task.key);
      if (found) task.reflections[email] = teacherReflection(found);
    });
  });
  const units = [];
  const steps = linkableSteps(data.lessons.filter(r => norm(r.course) === id)).map(s => ({ unit: s.unit, step: s.step, name: s.focus || s.title }));
  steps.map(s => s.unit).concat(Array.from(tasks.values()).map(t => t.unit)).forEach(u => { if (u && !units.includes(u)) units.push(u); });
  return {
    course: id,
    students: Array.from(students.values()).sort((a, b) => a.email.localeCompare(b.email)),
    units: units, steps: steps,
    movedOn: movedOn(id, data.access), // on the next course now, but their final marks can still be added here
    tasks: Array.from(tasks.values()).sort(newestFirst)
  };
}

/**
 * Works out how the Marks tab changes when a teacher saves one task. request:
 *   { key ('' for a new task), task: { unit, step, source, task, max, date, released },
 *     marks: [{ email, mark }]   only the students whose mark changed; a blank mark removes it }
 * Everyone else's mark for the task is kept. Returns { ok, error?, update: [{ index, row }],
 * append: [row], remove: [index] }, where index is the place in data.marks.
 */
function saveMarks(course, request, data) {
  const fail = error => ({ ok: false, error: error });
  const id = norm(course);
  const text = (value, max) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().replace(/^[='\s]+/, '').slice(0, max);
  const t = request.task || {};
  const max = markNumber(t.max);
  const step = Number(t.step) || '';
  const row = { course: id, unit: norm(t.unit), step: step, source: text(t.source, 40), task: text(t.task, 120), max: max, date: String(t.date || '').trim(), released: t.released ? 'yes' : 'no' };
  if (!id) return fail('Choose a course first.');
  if (!row.task) return fail('Give the task a name, such as "Binary homework".');
  if (!row.source) return fail('Choose where the marks are from.');
  if (!max) return fail('Say what the task is out of, using a number above 0.');
  if (row.date && !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return fail('Choose the date again.');
  if (step && !row.unit) return fail('Choose the unit that step is in.');
  if (row.unit && !data.lessons.concat(data.marks).some(r => norm(r.course) === id && norm(r.unit) === row.unit)) return fail('That unit is not in this course any more. Reload the page.');

  const here = data.marks.map((r, i) => ({ r: r, i: i })).filter(x => norm(x.r.course) === id);
  const old = request.key ? here.filter(x => taskKey(x.r) === String(request.key)) : [];
  if (request.key && !old.length) return fail('Someone renamed or removed this task since you opened it. Reload the page.');
  const key = taskKey(row);
  if (key !== request.key && here.some(x => taskKey(x.r) === key)) return fail(`There is already a task called "${row.task}" from ${row.source} in that unit. Open it from the list to add marks to it.`);

  if (!Array.isArray(request.marks) || request.marks.length > 2000) return fail('Nothing to save.');
  const registered = new Set(data.access.filter(r => norm(r.course) === id).map(r => norm(r.email)).concat(movedOn(id, data.access).map(s => s.email)));
  const changed = new Map();
  for (const m of request.marks) {
    const email = norm(m.email);
    if (!email || (!registered.has(email) && !old.some(x => norm(x.r.email) === email))) return fail(`${m.email || 'A student'} is not registered for this course.`);
    if (changed.has(email)) return fail(`${email} is in the list twice.`);
    const blank = String(m.mark == null ? '' : m.mark).trim() === '';
    const mark = blank ? null : markNumber(m.mark);
    if (!blank && mark === null) return fail(`The mark for ${email} needs to be a number.`);
    changed.set(email, mark);
  }

  const update = [], remove = [], append = [];
  const seen = new Set();
  // The last row for a student is the one that counts, so any earlier copies go.
  old.slice().reverse().forEach(x => {
    const email = norm(x.r.email);
    if (seen.has(email)) { remove.push(x.i); return; }
    seen.add(email);
    const mark = changed.has(email) ? changed.get(email) : x.r.mark;
    if (mark === null) remove.push(x.i);
    // A student who hid this mark sees it again if it changes.
    else update.push({ index: x.i, row: Object.assign({ email: email, mark: mark }, row, markNumber(mark) !== markNumber(x.r.mark) ? { hidden: '' } : {}) });
  });
  changed.forEach((mark, email) => { if (!seen.has(email) && mark !== null) append.push(Object.assign({ email: email, mark: mark }, row)); });
  const all = update.map(u => u.row).concat(append);
  if (!all.length) return fail(request.key ? 'That would leave the task with no marks. Use Delete task instead.' : 'Add at least one mark.');
  const over = all.find(r => markNumber(r.mark) > max);
  if (over) return fail(`${over.email} has ${over.mark}, which is more than ${max}.`);

  return { ok: true, key: key, task: row, update: update.reverse(), append: append, remove: remove.sort((a, b) => a - b) };
}

/** The places in marks of every row of one task, for deleting it. */
function taskRows(course, key, marks) {
  return marks.map((r, i) => (norm(r.course) === norm(course) && taskKey(r) === String(key) ? i : -1)).filter(i => i >= 0);
}

/** Practice page scores (the Scores tab) as one line per page: how many tries, the best and the latest. */
function practiceSummary(scores) {
  const pages = new Map();
  scores.forEach(r => {
    const max = Number(r.max);
    const score = Number(r.score);
    if (!(max > 0) || !isFinite(score)) return;
    const step = Number(r.step) || 0;
    const key = [norm(r.unit), step, norm(r.item), norm(r.resource)].join('|');
    if (!pages.has(key)) pages.set(key, { unit: norm(r.unit), step: step, item: String(r.item || ''), resource: norm(r.resource), tries: 0, best: 0, latest: 0, time: '' });
    const page = pages.get(key);
    const percent = Math.round(score / max * 100);
    page.tries++;
    page.best = Math.max(page.best, percent);
    const time = isoTime(r.time);
    if (time >= page.time) { page.latest = percent; page.time = time; }
  });
  return Array.from(pages.values());
}

/* ── Progress report (courses/admin/report.html) ──
 * One student's work in one course between two dates (both included, UK time), for sharing with
 * them or a parent. Only call this after isAdmin() has said yes: it includes marks that haven't
 * been released (each says whether it has, and the page leaves those out unless asked).
 */

/** The UK date ('YYYY-MM-DD') of a sheet time, or ''. */
function ukDay(value) {
  const time = isoTime(value);
  return time ? streakDay(time) : '';
}

/**
 * An answer as the student typed it, or '' if the sheet no longer has it. Older rows were saved as
 * numbers, so 00000101 became 101; a right answer can be put back from the accepted ones.
 */
function recordedAnswer(value, accepted, right) {
  if (value == null || value instanceof Date) return '';
  const text = String(value).trim();
  if (!right || !text || accepted.some(a => normAnswer(a) === normAnswer(text))) return text;
  return accepted.find(a => Number(normAnswer(a)) === Number(normAnswer(text))) || text;
}

/**
 * request: { email, course, from, to } with dates as YYYY-MM-DD. Returns { ok, error?, report } where report is
 *   { course, email, groups, from, to, progress, todo, units: [{ unit, steps }], marks, scores, undated }
 * A step is included if it was finished between the dates, or has anything else from then. Each has:
 *   completed (when it was first finished, or ''), inRange (finished between the dates),
 *   knew (when they showed they already knew it, if between the dates, or ''),
 *   checks: [{ question, tries: [{ answer, right, time }], solved, correct, from }]   correct is '' until the
 *     student has got it right, as they still have to answer it; from is the linked lesson it came from, or null
 *   marks (for this step), scores (quizzes and practice pages), ratings: [{ rating, time }],
 *   reviews: [{ note, asked, text, done }]   note is what the teacher said they did together
 * progress: { done, total } and todo: [{ unit, left: [step names] }] are how the course stands now, not at the end date.
 * marks and scores beside units are the ones that don't belong to a step. undated counts marks left
 * out because their date is missing or isn't written like 2026-12-03.
 */
function studentReport(request, data) {
  const email = norm(request.email), course = norm(request.course);
  const from = String(request.from || ''), to = String(request.to || '');
  if (![from, to].every(d => /^\d{4}-\d{2}-\d{2}$/.test(d))) return { ok: false, error: 'Choose both dates.' };
  if (from > to) return { ok: false, error: 'The first date needs to be before the second one.' };
  if (!email || !data.access.some(r => norm(r.email) === email && norm(r.course) === course)) return { ok: false, error: 'Choose a student on this course.' };
  const within = day => Boolean(day) && day >= from && day <= to;
  const own = rows => (rows || []).filter(r => norm(r.email) === email);
  const here = rows => own(rows).filter(r => norm(r.course) === course);
  const progress = here(data.progress), activity = here(data.activity);

  // Every step this student has, in course order, plus any that have since been taken out of the course.
  const units = new Map();
  const stepOf = (unit, step) => {
    if (!units.has(unit)) units.set(unit, new Map());
    const steps = units.get(unit);
    if (!steps.has(step)) steps.set(step, { step: step, name: '', section: '', completed: '', inRange: false, knew: '', checks: [], marks: [], scores: [], ratings: [], reviews: [] });
    return steps.get(step);
  };
  const standing = { done: 0, total: 0 }, todo = [];
  courseView(email, course, { access: data.access, lessons: data.lessons, checks: [], progress: own(data.progress), activity: own(data.activity).filter(r => SHOW_EVENTS.includes(norm(r.event))) }).forEach(u => {
    const left = [];
    u.steps.forEach(s => {
      const main = s.items.find(i => i.kind === 'core') || s.items[0];
      Object.assign(stepOf(u.unit, s.step), { name: s.focus || main.title, section: s.section });
      standing.total++;
      if (isPassed(s)) standing.done++; else left.push(s.focus || main.title);
    });
    if (left.length) todo.push({ unit: u.unit, left: left });
  });

  progress.forEach(r => {
    const step = stepOf(norm(r.unit), Number(r.step));
    const time = isoTime(r.completed);
    if (time && (!step.completed || time < step.completed)) step.completed = time;
  });

  activity.forEach(r => {
    if (norm(r.event) === 'known' && String(r.detail) !== SHOW_NONE && within(ukDay(r.time))) stepOf(norm(r.unit), Number(r.step)).knew = isoTime(r.time);
  });

  // Check questions, in the student's own steps and in lessons linked from them.
  const asked = new Map();
  const linkScores = [];
  activity.forEach(r => {
    const event = norm(r.event), linked = event.startsWith('link-');
    const link = linked ? parseLinkDetail(r.detail) : null;
    if (event === 'link-score') {
      const [score, max] = link.extra.split('/').map(Number);
      if (within(ukDay(r.time))) linkScores.push({ link: link, unit: norm(r.unit), row: { unit: r.unit, step: r.step, item: r.item, resource: '', score: score, max: max, time: r.time } });
      return;
    }
    if (!['answered', 'attempt', 'link-answered', 'link-attempt'].includes(event)) return;
    const unit = norm(r.unit), step = Number(r.step), question = String(r.item).trim();
    const key = [unit, step, link ? link.lesson : '', question].join('|');
    if (!asked.has(key)) {
      const [inCourse, inUnit] = link ? link.lesson.split('/') : [course, unit];
      const rows = (data.checks || []).filter(c => norm(c.course) === inCourse && norm(c.unit) === inUnit && String(c.question).trim() === question);
      const row = rows.find(c => !link && (Number(c.step) || 1) === step) || rows[0];
      const accepted = row ? String(row.answer).split('|').map(a => a.trim()).filter(Boolean) : [];
      asked.set(key, { unit: unit, step: step, accepted: accepted, check: { question: question, tries: [], solved: false, correct: '', from: link ? { course: link.course, name: link.name } : null } });
    }
    const entry = asked.get(key), right = event.endsWith('answered');
    if (right) entry.check.solved = true;
    if (within(ukDay(r.time))) entry.check.tries.push({ answer: recordedAnswer(link ? link.extra : r.detail, entry.accepted, right), right: right, time: isoTime(r.time) });
  });
  asked.forEach(entry => {
    if (!entry.check.tries.length) return;
    // Two accepted answers that only differ in spaces or case are shown once.
    if (entry.check.solved) entry.check.correct = entry.accepted.filter((a, i, all) => all.findIndex(b => normAnswer(b) === normAnswer(a)) === i).join(' or ');
    stepOf(entry.unit, entry.step).checks.push(entry.check);
  });

  units.forEach((steps, unit) => {
    confidenceHistory(activity.filter(r => norm(r.unit) === unit)).forEach(r => { if (within(ukDay(r.time))) stepOf(unit, r.step).ratings.push({ rating: r.rating, time: r.time }); });
    reviewsFor(email, course, unit, activity).forEach((list, step) => list.forEach((rv, i) => {
      const askedOn = ukDay(rv.asked), doneOn = ukDay(rv.done);
      if (!within(askedOn) && !within(doneOn)) return;
      if (!rv.text && i < list.length - 1) return; // asked again before they did it
      const done = Boolean(rv.text) && doneOn <= to;
      stepOf(unit, step).reviews.push({ note: rv.note, asked: rv.asked, text: done ? rv.text : '', done: done ? isoTime(rv.done) : '' });
    }));
  });

  // Scores from quizzes and practice pages. Practice pages opened on their own have no course.
  const otherScores = [];
  practiceSummary(own(data.scores).filter(r => (norm(r.course) === course || !norm(r.course)) && within(ukDay(r.time)))).forEach(s => {
    if (s.unit && s.step) stepOf(s.unit, s.step).scores.push(Object.assign(s, { from: null })); else otherScores.push(s);
  });
  const linkedLessons = new Map();
  linkScores.forEach(s => {
    const key = [s.unit, s.link.lesson, s.link.name].join('|');
    if (!linkedLessons.has(key)) linkedLessons.set(key, { link: s.link, rows: [] });
    linkedLessons.get(key).rows.push(s.row);
  });
  linkedLessons.forEach(l => practiceSummary(l.rows).forEach(s => stepOf(s.unit, s.step).scores.push(Object.assign(s, { from: { course: l.link.course, name: l.link.name } }))));

  units.forEach(steps => steps.forEach(s => { s.inRange = within(ukDay(s.completed)); }));

  // A mark for a step goes with that step if the step was finished between the dates, whenever it was marked.
  const otherMarks = [];
  let undated = 0;
  here(data.marks).map(markRow).filter(Boolean).sort((a, b) => newestFirst(b, a)).forEach(m => {
    const dated = /^\d{4}-\d{2}-\d{2}$/.test(m.date);
    const steps = units.get(m.unit);
    const step = m.step && steps ? steps.get(m.step) : null;
    if (step && (step.inRange || (dated && within(m.date)))) step.marks.push(m);
    else if (dated && within(m.date)) otherMarks.push(m);
    else if (!dated) undated++;
  });

  const out = [];
  units.forEach((steps, unit) => {
    const list = Array.from(steps.values()).sort((a, b) => a.step - b.step)
      .filter(s => s.inRange || s.knew || s.checks.length || s.marks.length || s.scores.length || s.ratings.length || s.reviews.length);
    if (list.length) out.push({ unit: unit, steps: list });
  });
  return { ok: true, report: { course: course, email: email, groups: studentGroupNames(email, course, data.access), from: from, to: to, progress: standing, todo: todo, units: out, marks: otherMarks, scores: otherScores, undated: undated } };
}

/**
 * A report's strengths and focus areas: { strengths, focus }, each [{ unit, step, name, percent, rating }].
 * A topic is a step, or a whole-unit test (then name is the test). percent is the average of its marks and
 * best quiz and practice scores, and rating is the latest one; either can be null.
 *   Focus: under 50%, or last rated 1 or 2. This wins, so a confident student with a low mark is a focus.
 *   Strength: 70% or more, or rated 4 with nothing marked.
 */
function reportHighlights(report) {
  const topics = [];
  const average = list => (list.length ? Math.round(list.reduce((n, p) => n + p, 0) / list.length) : null);
  report.units.forEach(u => u.steps.forEach(s => {
    const own = s.scores.filter(x => !x.from).map(x => x.best); // not work from an easier or harder course
    const last = s.ratings[s.ratings.length - 1];
    topics.push({ unit: u.unit, step: s.step, name: s.name || `Step ${s.step}`, percent: average(s.marks.map(m => m.percent).concat(own)), rating: last ? last.rating : null });
  }));
  report.marks.forEach(m => topics.push({ unit: m.unit, step: 0, name: m.task, percent: m.percent, rating: null }));
  const isFocus = t => (t.percent !== null && t.percent < 50) || (t.rating !== null && t.rating <= 2);
  const isStrength = t => !isFocus(t) && (t.percent !== null ? t.percent >= 70 : t.rating === 4);
  // One number to sort by: the percentage, or the rating (1 to 4) spread over the same range.
  const level = t => (t.percent !== null ? t.percent : t.rating * 25);
  return {
    strengths: topics.filter(isStrength).sort((a, b) => level(b) - level(a)).slice(0, 5),
    focus: topics.filter(isFocus).sort((a, b) => level(a) - level(b)).slice(0, 5)
  };
}

/** Every confidence rating in some Activity rows, oldest first: [{ step, rating, time }]. */
function confidenceHistory(activity) {
  return activity.filter(r => norm(r.event) === 'confidence' && [1, 2, 3, 4].includes(Number(r.detail)))
    .map(r => ({ step: Number(r.step), rating: Number(r.detail), time: isoTime(r.time) }))
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** A student's groups for a course, as the teacher typed them. */
function studentGroupNames(email, course, access) {
  return Array.from(new Set(access.filter(r => norm(r.email) === email && norm(r.course) === course)
    .flatMap(r => String(r.groups || '').split(',').map(g => g.trim()).filter(Boolean))));
}

/* ── What a student brings from the level before (National 5 into Higher, Higher into Advanced Higher) ──
 * Nothing is copied when a student moves up: their old rows stay in Activity, Progress and Marks, under the
 * same email, and are read from there. It doesn't matter if their row for the old course in Access has been deleted.
 *   A lesson in the old course needs support if they last rated it 1 or 2, the average of its marks and best quiz scores
 *   is under BEFORE_LOW, or they got one of its check questions wrong ANSWER_AFTER times or more.
 * That is shown on the steps that build on the lesson: the ones in BUILDS_ON, and any step with an easier link
 * to it (Links tab). It stops when the student finishes the new step, or rates it 3 or 4.
 */
const LEVEL_BEFORE = { higher: 'n5', ah: 'higher' };
const BEFORE_LOW = 50; // per cent, as for "areas to focus on" in progress reports

// [unit, lesson, lessons it builds on in the course before], by title, so it still works when steps are reordered.
// A lesson it builds on is in the unit with the same id, or is written [unit, title].
const BUILDS_ON = { higher: [
  ['cs', 'Lesson 1 - Binary', 'Lesson 101 - Introduction to Binary'],
  ['cs', "Lesson 2 - Two's Complement", 'Lesson 101 - Introduction to Binary'],
  ['cs', 'Lesson 3a - Floating Point Binary', 'Lesson 103 - Floating Point Numbers'],
  ['cs', 'Lesson 108 - Floating point data representation', 'Lesson 103 - Floating Point Numbers'],
  ['cs', 'Lesson 3b - ASCII and Unicode', 'Lesson 104 - Storing Text'],
  ['cs', 'Lesson 5 - Bitmap and Vector Graphics', 'Lesson 105 - Storing Graphics', 'Lesson 102 - Units of Storage'],
  ['cs', 'Lesson 6 - Computer Architecture (Von Neumann / CPU)', 'Lesson 106 - Processor Structure', 'Lesson 107 - Computer Memory'],
  ['cs', 'Lesson 7 - Computer Architecture 2', 'Lesson 106 - Processor Structure', 'Lesson 107 - Computer Memory'],
  ['cs', 'Lesson 8 - Computer Architecture 3', 'Lesson 106 - Processor Structure', 'Lesson 107 - Computer Memory'],
  ['cs', 'Lesson 9 - Factors Affecting Performance', 'Lesson 106 - Processor Structure'],
  ['cs', 'Lesson 10a - Heating Systems', 'Lesson 109 - Environmental Impact'],
  ['cs', 'Lesson 10b - Traffic Control', 'Lesson 109 - Environmental Impact'],
  ['cs', 'Lesson 10c - Car Management Systems', 'Lesson 109 - Environmental Impact'],
  ['cs', 'Lesson 112 - Security Risks', 'Lesson 110 - Security Precautions'],
  ['cs', 'Lesson 114 - Security Precautions & Encryption', 'Lesson 110 - Security Precautions'],
  ['sdd', 'SDD 201 - Design Methodologies: Waterfall', 'Lesson 301 - Development Methodologies'],
  ['sdd', 'SDD 202 - Design Methodologies: Agile', 'Lesson 301 - Development Methodologies'],
  ['sdd', 'SDD 203 - Analysis: Requirements', 'Lesson 302 - Analysis'],
  ['sdd', 'SDD 1204 - Data Types and Structures', 'Lesson 303 - Data Types and Structures'],
  ['sdd', 'CS 603 - Data flow', 'Lesson 304 - Structure Diagrams'],
  ['sdd', 'SDD 701 - Pseudocode: Refinements', 'Lesson 306 - Pseudocode'],
  ['sdd', 'SDD 702 - Wireframe design for program code', 'Lesson 307 - Program Wireframes'],
  ['sdd', 'SDD 704 - 1D Array Recap & Parallel 1D Arrays', 'Lesson 303 - Data Types and Structures', 'Lesson 308c - Traversing a 1D Array'],
  ['sdd', 'SDD 801 - Records and Array of Records', 'Lesson 303 - Data Types and Structures', 'Lesson 308c - Traversing a 1D Array'],
  ['sdd', 'Lesson 104 - Recap on N5 SDD concepts', 'Lesson 311a - Python: Variables + Operations', 'Lesson 311b - Python: Strings', 'Lesson 311c - Python: Selection Statements', 'Lesson 311d - Python: Fixed + Conditional Loops'],
  ['sdd', 'SDD 803 - Subroutines + Parameter Passing', 'Lesson 311e - Python: Predefined Functions'],
  ['sdd', 'SDD 1201 - Pre-defined Functions', 'Lesson 311e - Python: Predefined Functions'],
  ['sdd', 'SDD 805 - Linear Search & Counting Occurrences', 'Lesson 308c - Traversing a 1D Array', 'Lesson 311d - Python: Fixed + Conditional Loops'],
  ['sdd', 'SDD 1001 - Finding Min + Max', 'Lesson 308c - Traversing a 1D Array', 'Lesson 311d - Python: Fixed + Conditional Loops'],
  ['sdd', 'SDD 1206 - Testing: Types of errors', 'Lesson 309 - Testing'],
  ['sdd', 'SDD 1207 - Testing: Requirements and test plans', 'Lesson 309 - Testing'],
  ['sdd', 'SDD 1208 - Testing: Debugging', 'Lesson 309 - Testing'],
  ['sdd', 'SDD 1301 - Evaluation', 'Lesson 310 - Evaluation'],
  ['dbdd', 'DBDD 1502 - Requirements & Data Dictionary', 'Lesson 401 - What is a Database?', 'Lesson 403 - Data Dictionaries'],
  ['dbdd', 'DBDD 1503 - ERD & EOD', 'Lesson 404b - Entity Relationship Diagrams'],
  ['dbdd', 'DBDD 1601 - Compound Keys + Query Design', 'Lesson 405 - Query Design', 'Lesson 407 - Referential Integrity'],
  ['dbdd', 'DBDD 1603 - Aggregate Functions', 'Lesson 405 - Query Design'],
  ['dbdd', 'DBDD 1604 - INSERT & UPDATE Statements', 'Lesson 406 - Creating Databases using MS Access'],
  ['dbdd', 'DBDD 1701 - DELETE Statement', 'Lesson 406 - Creating Databases using MS Access'],
  ['wdd', 'WDD 1502 - Requirements & Website Structure', 'Lesson 201 - Introduction and Analysis', 'Lesson 202 - Navigation and Wireframes'],
  ['wdd', 'WDD 1503 - User interface design', 'Lesson 202 - Navigation and Wireframes', 'Lesson 208 - Low Fidelity Prototyping'],
  ['wdd', 'WDD 1604 - CSS Positioning', 'Lesson 207 - Introduction to CSS', 'Lesson 209 - More CSS'],
  ['wdd', 'WDD 1701 - CSS Nav Bar, Margins, Padding', 'Lesson 207 - Introduction to CSS', 'Lesson 209 - More CSS'],
  ['wdd', 'WDD 1601 - HTML Semantic Tags & Forms', 'Lesson 210a - HTML Tags', 'Lesson 210b - HTML Tags'],
  ['wdd', 'WDD 1603 - HTML Forms 2: SELECT + Validation', 'Lesson 210a - HTML Tags', 'Lesson 210b - HTML Tags'],
  ['wdd', 'WDD 1702 - JavaScript', 'Lesson 212 - JavaScript'],
  ['wdd', 'WDD 1801 - Usability Testing', 'Lesson 213 - Testing'],
  ['wdd', 'WDD 1803 - Compatibility Testing and Evaluation', 'Lesson 213 - Testing', 'Lesson 214 - Evaluation']
], ah: [
  ['analysis', 'Lesson 201 - UML Use Case Diagrams', ['sdd', 'SDD 203 - Analysis: Requirements']],
  ['sdd', 'AH SD 1.1 Data Structures 1 - 1D Array of Records, OOP Class', 'SDD 801 - Records and Array of Records', 'SDD 803 - Subroutines + Parameter Passing'],
  ['sdd', 'AH SD 1.1 Data Structures 2 - 2D Arrays, Linked List', 'SDD 704 - 1D Array Recap & Parallel 1D Arrays', 'SDD 801 - Records and Array of Records'],
  ['sdd', 'AH SD 3 Standard Algorithms - Binary Search', 'SDD 805 - Linear Search & Counting Occurrences', 'SDD 1001 - Finding Min + Max'],
  ['dbdd', 'AH DBDD 1 ERD - Strong and Weak Entities', 'DBDD 1503 - ERD & EOD'],
  ['dbdd', 'AH DBDD 2 Relationship Participation', 'DBDD 1503 - ERD & EOD'],
  ['dbdd', 'DBDD 304 - Data Dictionary', 'DBDD 1502 - Requirements & Data Dictionary'],
  ['dbdd', 'AH DD 107 - Query Design for Projects', 'DBDD 1601 - Compound Keys + Query Design'],
  ['dbdd', 'DBDD 309 - SQL DROP', 'DBDD 1701 - DELETE Statement'],
  ['dbdd', 'AH DD 307 - SQL HAVING', 'DBDD 1603 - Aggregate Functions'],
  ['dbdd', 'AH DD 305 - Subqueries', 'DBDD 1601 - Compound Keys + Query Design', 'DBDD 1603 - Aggregate Functions'],
  ['dbdd', 'AH DD 306 - Logical Operators', 'DBDD 1601 - Compound Keys + Query Design'],
  ['wdd', '1302 - Higher Recap: User Interface Design', 'WDD 1502 - Requirements & Website Structure', 'WDD 1503 - User interface design'],
  ['wdd', 'AH Web Development - CSS Media Query', 'WDD 1604 - CSS Positioning', 'WDD 1701 - CSS Nav Bar, Margins, Padding'],
  ['wdd', 'AH Web Development - HTML', 'WDD 1601 - HTML Semantic Tags & Forms', 'WDD 1603 - HTML Forms 2: SELECT + Validation'],
  ['wdd', 'AH Web Development - Accessing results of a DB query', ['dbdd', 'DBDD 1601 - Compound Keys + Query Design']],
  ['wdd', 'WDD 409 - Evaluation', 'WDD 1803 - Compatibility Testing and Evaluation'],
  ['testing', 'AH Persona Testing', ['wdd', 'WDD 1801 - Usability Testing']]
] };

// Final marks from Qualifications Scotland go in the markbook with this as where they are from.
const FINAL_SOURCE = 'Qualifications Scotland';
// What each part is out of. National 5 and Higher are the same (course specifications, version 3.0, May 2023).
const PAPER_AND_ASSIGNMENT = [{ task: 'Question paper', max: 80, unit: '' }, { task: 'Assignment', max: 40, unit: 'assignment' }];
const FINAL_PARTS = { n5: PAPER_AND_ASSIGNMENT, higher: PAPER_AND_ASSIGNMENT };
const isFinal = row => norm(row.source) === norm(FINAL_SOURCE);

const averageOf = list => (list.length ? Math.round(list.reduce((n, p) => n + p, 0) / list.length) : null);
const cleanTitle = value => norm(value).replace(/\s+/g, ' ');

/** The course after this one ('' if there isn't one here). */
function levelAfter(course) {
  return Object.keys(LEVEL_BEFORE).find(id => LEVEL_BEFORE[id] === norm(course)) || '';
}

/** Students on the course after this one who aren't on this one any more: [{ email }]. Their final marks can still be added. */
function movedOn(course, access) {
  const next = levelAfter(course);
  if (!next) return [];
  const on = id => access.filter(r => norm(r.course) === id).map(r => norm(r.email)).filter(Boolean);
  const here = new Set(on(norm(course)));
  return Array.from(new Set(on(next))).filter(email => !here.has(email)).sort().map(email => ({ email: email }));
}

/** The newest final marks among some Marks rows: { paper, assignment, total }, each { mark, max, percent } or null, or null if there are none. */
function finalMarks(marks) {
  const found = { paper: null, assignment: null };
  marks.filter(isFinal).map(markRow).filter(Boolean).forEach(m => {
    const part = m.unit === 'assignment' || /assignment/i.test(m.task) ? 'assignment' : 'paper';
    if (!found[part] || m.date >= found[part].date) found[part] = { mark: m.mark, max: m.max, percent: m.percent, date: m.date };
  });
  if (!found.paper && !found.assignment) return null;
  const both = found.paper && found.assignment;
  const mark = both ? found.paper.mark + found.assignment.mark : 0, max = both ? found.paper.max + found.assignment.max : 0;
  return { paper: found.paper, assignment: found.assignment, total: both ? { mark: mark, max: max, percent: Math.round(mark / max * 100) } : null };
}

/**
 * The lessons in the course before that a student needs support with, for each step that builds on them.
 * Map of "unit|step" → [{ unit, step, title, name, reasons }], where reasons is any of
 *   { kind: 'rating', rating }   { kind: 'score', percent }   { kind: 'answers', count } (questions they kept getting wrong)
 */
function supportBefore(email, course, data) {
  const found = new Map();
  const before = LEVEL_BEFORE[norm(course)];
  if (!before) return found;
  const own = row => norm(row.email) === norm(email) && norm(row.course) === before;
  const activity = (data.activity || []).filter(own);
  const marks = (data.marks || []).filter(own).map(markRow).filter(Boolean);
  if (!activity.length && !marks.length) return found;
  const steps = linkableSteps(data.lessons.filter(r => norm(r.course) === before));

  const weak = new Map(); // by unit and step
  Array.from(new Set(steps.map(s => s.unit))).forEach(unit => {
    const rated = confidenceFor(email, before, unit, activity);
    const tries = Array.from(quizTries(email, before, unit, activity).entries());
    const wrong = new Map();
    activity.filter(r => norm(r.unit) === unit && norm(r.event) === 'attempt').forEach(r => {
      const key = Number(r.step) + '|' + String(r.item).trim();
      wrong.set(key, (wrong.get(key) || 0) + 1);
    });
    steps.filter(s => s.unit === unit).forEach(s => {
      const reasons = [];
      const rating = rated.get(s.step);
      if (rating && rating.rating <= 2) reasons.push({ kind: 'rating', rating: rating.rating });
      const percent = averageOf(marks.filter(m => m.unit === unit && m.step === s.step).map(m => m.percent)
        .concat(tries.filter(([key, t]) => Number(key.split('|')[0]) === s.step && t.max > 0).map(([, t]) => Math.round(t.best / t.max * 100))));
      if (percent !== null && percent < BEFORE_LOW) reasons.push({ kind: 'score', percent: percent });
      const stuck = Array.from(wrong.entries()).filter(([key, n]) => Number(key.split('|')[0]) === s.step && n >= ANSWER_AFTER).length;
      if (stuck) reasons.push({ kind: 'answers', count: stuck });
      if (reasons.length) weak.set(unit + '|' + s.step, { unit: unit, step: s.step, title: s.title, name: s.focus || s.title, reasons: reasons });
    });
  });
  if (!weak.size) return found;

  const add = (to, lesson) => {
    if (!lesson) return;
    if (!found.has(to)) found.set(to, []);
    if (!found.get(to).includes(lesson)) found.get(to).push(lesson);
  };
  // Every item's title is looked at, as a teacher may have put something else first in the step.
  const stepsCalled = (id, unit, title) => Array.from(new Set(data.lessons.filter(r => norm(r.course) === id && norm(r.unit) === unit && cleanTitle(r.title) === cleanTitle(title)).map(r => Number(r.step) || 1)));
  (BUILDS_ON[norm(course)] || []).forEach(([unit, title, ...from]) => {
    const lessons = from.map(t => (Array.isArray(t) ? t : [unit, t])).flatMap(([at, t]) => stepsCalled(before, at, t).map(step => weak.get(at + '|' + step))).filter(Boolean);
    if (lessons.length) stepsCalled(norm(course), unit, title).forEach(step => lessons.forEach(l => add(unit + '|' + step, l)));
  });
  (data.links || []).filter(r => norm(r.course) === norm(course) && norm(r.to_course) === before && linkLevel(r.level) === 'easier' && !String(r.link || '').trim() && isForStudent(r, email, studentGroups(email, course, data.access)))
    .forEach(r => {
      const items = linkedItems(r, data.lessons);
      if (items.length) add(norm(r.unit) + '|' + (Number(r.step) || 1), weak.get(norm(items[0].unit) + '|' + (Number(items[0].step) || 1)));
    });
  return found;
}

/** Easier links to the lessons in supportBefore, for this student alone, leaving out any already in the Links tab. */
function supportLinks(course, support, data) {
  const rows = [];
  support.forEach((lessons, key) => {
    const [unit, step] = key.split('|');
    const there = (data.links || []).filter(r => norm(r.course) === norm(course) && norm(r.unit) === unit && (Number(r.step) || 1) === Number(step) && norm(r.to_course) === LEVEL_BEFORE[norm(course)] && !String(r.students || '').trim())
      .map(r => linkedItems(r, data.lessons)[0]).filter(Boolean).map(i => norm(i.unit) + '|' + (Number(i.step) || 1));
    lessons.filter(l => !there.includes(l.unit + '|' + l.step)).forEach(l => rows.push({ course: norm(course), unit: unit, step: Number(step), level: 'easier',
      to_course: LEVEL_BEFORE[norm(course)], to_unit: l.unit, to_step: l.step, title: l.title, link: '', students: '' }));
  });
  return rows;
}

/** Whether a step no longer needs help from the level before: finished, or rated 🙂 or 😄. */
const isSettled = step => isPassed(step) || step.confidence >= 3;

/**
 * For the dashboard: what a student brings from the course before, or null if there is nothing.
 *   { course, done, total, final, units: { unit: { percent, tasks } }, needs: [{ unit, step, section, focus, from }] }
 * units has the marks for a whole unit, such as check tests. needs is the steps still to come that build on something
 * they found hard. rows is all of the student's rows, on every course, and view is their courseView.
 */
function broughtForward(email, course, rows, view, data) {
  const before = LEVEL_BEFORE[norm(course)];
  if (!before) return null;
  const here = r => norm(r.course) === before;
  const marks = rows.marks.filter(here), progress = rows.progress.filter(here), activity = rows.activity.filter(here);
  if (!marks.length && !progress.length && !activity.length) return null;
  const steps = new Set(linkableSteps(data.lessons.filter(here)).map(s => s.unit + '|' + s.step));
  const passed = new Set(progress.concat(activity.filter(r => norm(r.event) === 'known')).map(r => norm(r.unit) + '|' + Number(r.step)));
  const units = {};
  marks.map(markRow).filter(m => m && m.unit && !m.step).forEach(m => {
    units[m.unit] = units[m.unit] || { percent: null, tasks: [] };
    units[m.unit].tasks.push({ task: m.task, source: m.source, mark: m.mark, max: m.max, percent: m.percent });
    units[m.unit].percent = averageOf(units[m.unit].tasks.map(t => t.percent));
  });
  const support = supportBefore(email, course, { access: data.access, lessons: data.lessons, links: data.links, activity: activity, marks: marks });
  const needs = [];
  view.forEach(u => u.steps.filter(st => !isSettled(st)).forEach(st => {
    const from = support.get(u.unit + '|' + st.step);
    if (from) needs.push({ unit: u.unit, step: st.step, section: st.section, focus: st.focus || '', from: from });
  }));
  return { course: before, done: Array.from(passed).filter(key => steps.has(key)).length, total: steps.size, final: finalMarks(marks), units: units, needs: needs };
}

/** Steps that build on something students found hard in the course before: [{ unit, step, section, focus, students: [{ email, from }] }], in course order. */
function beforeGroups(units, students) {
  const groups = new Map();
  students.forEach(s => ((s.brought && s.brought.needs) || []).forEach(n => {
    const key = n.unit + '|' + n.step;
    if (!groups.has(key)) groups.set(key, { unit: n.unit, step: n.step, section: n.section, focus: n.focus, students: [] });
    groups.get(key).students.push({ email: s.email, from: n.from });
  }));
  return Array.from(groups.values()).sort((a, b) => (units.indexOf(a.unit) - units.indexOf(b.unit)) || (a.step - b.step));
}

/** A lesson's reasons in a few words: "rated 😕, 38%". */
function beforeReasons(lesson) {
  return lesson.reasons.map(r => (r.kind === 'rating' ? `rated ${CONFIDENCE_LEVELS[r.rating - 1].emoji}`
    : r.kind === 'score' ? `scored ${r.percent}%` : `${r.count} question${r.count === 1 ? '' : 's'} wrong ${ANSWER_AFTER} times or more`)).join(', ');
}

/* ── Admin dashboard ── */

function isAdmin(email, admins) {
  return (admins || []).some(row => norm(row.email) === norm(email) && norm(email) !== '');
}

/** Who may use the site: students with a course in Access, and teachers in Admins. */
function isRegistered(email, access, admins) {
  return isAdmin(email, admins) || (access || []).some(row => norm(row.email) === norm(email) && norm(email) !== '' && norm(row.course) !== '');
}

function toTime(value) {
  const t = value ? new Date(value).getTime() : 0;
  return isFinite(t) ? t : 0;
}

/**
 * Everything the admin dashboard shows: every course, the units in it (in Lessons order),
 * and for each student in Access their progress through each unit they were given.
 * Only call this after isAdmin() has said yes.
 */
function adminView(data) {
  const courses = [];
  const addCourse = c => { c = norm(c); if (c && !courses.includes(c)) courses.push(c); };
  data.lessons.forEach(row => addCourse(row.course));
  data.access.forEach(row => addCourse(row.course));

  // Group Progress and Activity by student once, instead of once per student per unit.
  const mine = new Map();
  const own = email => {
    if (!mine.has(email)) mine.set(email, { progress: [], activity: [], marks: [], scores: [], reflections: [], badges: [] });
    return mine.get(email);
  };
  data.progress.forEach(r => own(norm(r.email)).progress.push(r));
  (data.activity || []).forEach(r => own(norm(r.email)).activity.push(r));
  (data.marks || []).forEach(r => own(norm(r.email)).marks.push(r));
  (data.scores || []).forEach(r => own(norm(r.email)).scores.push(r));
  (data.badges || []).forEach(r => own(norm(r.email)).badges.push(r));
  (data.reflections || []).forEach(r => own(norm(r.email)).reflections.push(r));

  return courses.map(course => {
    const lessons = data.lessons.filter(r => norm(r.course) === course);
    const checks = (data.checks || []).filter(r => norm(r.course) === course);
    const quizzes = (data.quizzes || []).filter(r => norm(r.course) === course);
    const access = data.access.filter(r => norm(r.course) === course);
    const units = [];
    data.lessons.forEach(row => {
      const unit = norm(row.unit);
      if (norm(row.course) === course && unit && !units.includes(unit)) units.push(unit);
    });

    const students = new Map();
    data.access.forEach(row => {
      if (norm(row.course) !== course || !norm(row.email)) return;
      const email = norm(row.email);
      if (!students.has(email)) students.set(email, { email: email, groups: [] });
      String(row.groups || '').split(',').map(g => g.trim()).filter(Boolean).forEach(g => {
        if (!students.get(email).groups.includes(g)) students.get(email).groups.push(g);
      });
    });

    const list = Array.from(students.values()).map(student => {
      // Only this student's rows, so courseView doesn't search the whole sheet for each student.
      const rows = mine.get(student.email) || { progress: [], activity: [], marks: [], scores: [], reflections: [], badges: [] };
      const progress = rows.progress.filter(r => norm(r.course) === course);
      const activity = rows.activity.filter(r => norm(r.course) === course);
      const from = unitCourse(course) ? unitCourse(course).from : ''; // work there counts here
      const also = (list, all) => (from ? list.concat(all.filter(r => norm(r.course) === from)) : list);
      const view = courseView(student.email, course, { access: access, lessons: also(lessons, data.lessons), checks: checks, quizzes: quizzes, progress: also(progress, rows.progress), activity: also(activity, rows.activity),
        badges: rows.badges, marks: rows.marks, badgeMark: data.badgeMark, passMarks: data.passMarks });
      let done = 0, total = 0, badges = 0, rated = 0, ratingSum = 0, low = 0, reviewsOpen = 0;
      const perUnit = {};
      view.forEach(u => {
        const stepsDone = u.steps.filter(isPassed).length; // finished, or shown to be known
        const open = u.steps.find(st => st.state === 'open');
        const attempts = activity.filter(a => norm(a.unit) === u.unit && norm(a.event) === 'attempt').length;
        const ratings = u.steps.filter(st => st.confidence).map(st => ({ step: st.step, section: st.section, focus: st.focus || '', rating: st.confidence, time: st.ratedAt || '' }));
        // Every review asked for in this unit (oldest first), with what the student wrote.
        const history = reviewsFor(student.email, course, u.unit, activity);
        const reviews = [];
        u.steps.filter(st => history.has(st.step)).forEach(st => history.get(st.step).forEach((rv, i, all) => {
          const current = i === all.length - 1;
          reviews.push({ step: st.step, section: st.section, focus: st.focus || '', note: rv.note, asked: rv.asked, open: current && !rv.text, replaced: !current && !rv.text,
            waitingOn: current && st.review ? st.review.todo.length : 0, text: rv.text, done: rv.done === 'yes' ? '' : rv.done, rating: rv.rating });
        }));
        reviewsOpen += reviews.filter(r => r.open).length;
        const linked = linkSummary(activity.filter(a => norm(a.unit) === u.unit)).map(l => {
          const from = u.steps.find(st => st.step === l.step) || {};
          return Object.assign(l, { section: from.section || '', focus: from.focus || '' });
        });
        perUnit[u.unit] = {
          linked: linked, // work in easier or harder lessons linked from this unit's steps
          reviews: reviews,
          confidence: ratings,
          lowConfidence: ratings.filter(r => r.rating <= 2).length,
          done: stepsDone,
          total: u.steps.length,
          badge: u.badge ? u.badge.earned || true : null,
          badgeHow: u.badge ? u.badge.how : '',
          understanding: u.understanding, // what the student has shown so far towards the badge
          stuck: open ? stuckAt(open, activity.filter(a => norm(a.unit) === u.unit)) : null,
          current: open ? { step: open.step, section: open.section, focus: open.focus || '', todo: open.todo } : null,
          attempts: attempts,
          known: u.steps.filter(st => st.state === 'known').map(st => st.step), // "show what you know"
          knownMiss: activity.filter(a => norm(a.unit) === u.unit && norm(a.event) === 'known-miss').map(a => ({ step: Number(a.step), detail: String(a.detail || '') })).pop() || null
        };
        done += stepsDone;
        total += u.steps.length;
        rated += ratings.length;
        ratingSum += ratings.reduce((n, r) => n + r.rating, 0);
        low += ratings.filter(r => r.rating <= 2).length;
        if (u.badge) badges++;
      });

      let last = 0;
      progress.forEach(r => { last = Math.max(last, toTime(r.completed)); });
      activity.forEach(r => { last = Math.max(last, toTime(r.time)); });

      const reflections = reflectionsFor(student.email, course, rows.reflections);
      return {
        email: student.email,
        groups: student.groups,
        github: githubOf(student.email, data.profiles),
        units: perUnit,
        done: done,
        total: total,
        badges: badges,
        confidence: rated ? Math.round(ratingSum / rated * 10) / 10 : null, // average rating
        rated: rated,
        lowConfidence: low, // steps rated 1 or 2
        brought: broughtForward(student.email, course, rows, view, data), // from National 5 for Higher, or from Higher for Advanced Higher
        reviewsOpen: reviewsOpen, // reviews asked for and not yet done
        marks: rows.marks.filter(r => norm(r.course) === course).map(markRow).filter(Boolean).sort(newestFirst) // the markbook, released or not
          .map(m => (isReflected(m) ? Object.assign(m, { reflection: teacherReflection(reflections.get(taskKey(m))) }) : m)),
        // Practice pages opened from this course's lessons, or on their own (no course).
        practice: practiceSummary(rows.scores.filter(r => norm(r.course) === course || !norm(r.course))),
        lastActive: last ? new Date(last).toISOString() : ''
      };
    });

    return { course: course, units: units, students: list };
  });
}

/** Where a student is held below the pass mark after STUCK_TRIES tries: { step, section, focus, mark, time, quizzes: [{ title, best, max, count }] }, or null. */
function stuckAt(step, rows) {
  const low = step.items.filter(i => i.mark && i.tries && i.tries.count >= STUCK_TRIES && !i.passed && !i.letThrough);
  if (!low.length) return null;
  const times = rows.filter(r => Number(r.step) === step.step && norm(r.event) === 'quiz').map(r => isoTime(r.time)).sort();
  return { step: step.step, section: step.section, focus: step.focus || '', mark: low[0].mark, time: times.pop() || '',
    quizzes: low.map(i => ({ title: i.title, best: i.tries.best, max: i.tries.max, count: i.tries.count })) };
}

/** Everyone below a pass mark, grouped by step: [{ course, unit, step, focus, section, mark, students: [{ email, quizzes, time }] }], most students first. */
function stuckGroups(courses) {
  const groups = new Map();
  courses.forEach(c => c.students.forEach(s => Object.keys(s.units).forEach(unit => {
    const at = s.units[unit].stuck;
    if (!at) return;
    const key = [c.course, unit, at.step].join('|');
    if (!groups.has(key)) groups.set(key, { course: c.course, unit: unit, step: at.step, focus: at.focus, section: at.section, mark: at.mark, students: [] });
    groups.get(key).students.push({ email: s.email, quizzes: at.quizzes, time: at.time });
  })));
  return Array.from(groups.values()).sort((a, b) => (b.students.length - a.students.length) || a.course.localeCompare(b.course) || a.unit.localeCompare(b.unit) || (a.step - b.step));
}

/**
 * For the teachers' daily email: steps students rated 😟 or 😕 that the teacher hasn't
 * responded to yet (no review asked for since). courses is adminView's answer. Returns
 * { students, steps: [{ course, unit, step, focus, section, students: [{ email, rating, time, days }] }], fresh }
 * where fresh counts the ratings from the last 24 hours. Most students first.
 */
function supportDigest(courses, now) {
  now = now || Date.now();
  const steps = new Map();
  const people = new Set();
  let fresh = 0;
  courses.forEach(c => c.students.forEach(s => Object.keys(s.units).forEach(unit => {
    const p = s.units[unit];
    (p.confidence || []).filter(r => r.rating <= 2).forEach(r => {
      if ((p.reviews || []).some(rv => rv.step === r.step && rv.open)) return; // already asked to review
      const key = [c.course, unit, r.step].join('|');
      if (!steps.has(key)) steps.set(key, { course: c.course, unit: unit, step: r.step, focus: r.focus || '', section: r.section || '', students: [] });
      const at = r.time ? new Date(r.time).getTime() : NaN;
      const days = isNaN(at) ? null : Math.max(0, Math.floor((now - at) / 86400000));
      if (!isNaN(at) && now - at < 86400000) fresh++;
      steps.get(key).students.push({ email: s.email, rating: r.rating, time: r.time || '', days: days });
      people.add(c.course + '|' + s.email);
    });
  })));
  const list = Array.from(steps.values()).sort((a, b) => (b.students.length - a.students.length) || a.course.localeCompare(b.course) || a.unit.localeCompare(b.unit) || (a.step - b.step));
  const stuck = stuckGroups(courses);
  return { students: people.size, steps: list, fresh: fresh, stuck: stuck, stuckStudents: new Set(stuck.flatMap(g => g.students.map(x => x.email))).size };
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
        if (item.type === 'video' && item.youtube) link = `https://www.youtube.com/watch?v=${item.youtube}`;
        if (item.type === 'notes') link = `${site}courses/notes.html?c=${course.id}&n=${item.notes}`;
        if (item.type === 'practice' && !/^https?:/.test(link)) link = site + link;
        rows.push({ course: course.id, unit: unit.id, step: step, section: section.title, focus: item.focus || '', type: item.type, title: item.title, link: link, kind: item.kind || '', students: '' });
      });
    });
  });
  return rows;
}

/* ── Practice counts (courses/admin/practice.html) ──
 * How much each practice resource is used, with nothing about who used it. The pages add up what happens
 * (assets/js/counts.js) and the script adds it to that week's rows in PracticeCounts. There is one row for each
 * resource, level, stage and question in a week. Rows with no question have opens, starts, finishes, helped and
 * not_helped; rows with a question have answered and right_first.
 * Anyone can send counts, as the practice resources need no sign-in, so only what is listed here is accepted.
 */
const PRACTICE_TOOLS = ['p2pc', 'htmlcss', 'bitmap', 'twos', 'floatingpoint', 'sql', 'php', // on this site, named after their folder
  'csi-albyn', 'HumanBinaryCalculator', 'bge-encryption', 'signal-room', 'n5-program-design']; // on other sites: only clicks on the menu
const COUNT_LEVELS = ['', 'n5', 'higher', 'ah'];
const COUNT_STAGES = ['', 'choose', 'blanks', 'write'];
const COUNT_KEYS = ['resource', 'level', 'stage', 'question'];
const PAGE_COUNTS = ['opens', 'starts', 'finishes', 'helped', 'not_helped'];
const QUESTION_COUNTS = ['answered', 'right_first'];
const COUNT_FIELDS = PAGE_COUNTS.concat(QUESTION_COUNTS);
const COUNT_MOST = 20;      // of one thing in one message; a page sends one about every minute
const COUNT_ROWS_MOST = 40; // rows in one message
const COUNT_QUESTIONS_MOST = 40;

const countKey = row => COUNT_KEYS.map(k => (k === 'question' ? Number(row[k]) || '' : String(row[k] == null ? '' : row[k]).trim())).join('|');

/** What a page sent, as rows with a number for every count. Anything unexpected is left out. */
function cleanCounts(list) {
  const rows = new Map();
  (Array.isArray(list) ? list : []).slice(0, COUNT_ROWS_MOST).forEach(sent => {
    if (!sent || typeof sent !== 'object') return;
    const row = { resource: sent.resource, level: sent.level || '', stage: sent.stage || '', question: sent.question || '' };
    if (!PRACTICE_TOOLS.includes(row.resource) || !COUNT_LEVELS.includes(row.level) || !COUNT_STAGES.includes(row.stage)) return;
    if (row.question !== '' && !(Number.isInteger(row.question) && row.question >= 1 && row.question <= COUNT_QUESTIONS_MOST)) return;
    const allowed = row.question === '' ? PAGE_COUNTS : QUESTION_COUNTS;
    COUNT_FIELDS.forEach(f => {
      const n = allowed.includes(f) ? sent[f] : 0;
      row[f] = Number.isInteger(n) && n > 0 ? Math.min(n, COUNT_MOST) : 0;
    });
    row.right_first = Math.min(row.right_first, row.answered);
    if (COUNT_FIELDS.some(f => row[f]) && !rows.has(countKey(row))) rows.set(countKey(row), row);
  });
  return Array.from(rows.values());
}

/** The week in a PracticeCounts row, 'YYYY-MM-DD'. Sheets may have made it a date. */
const countWeek = row => (row.week instanceof Date ? streakDay(row.week) : sheetDay(row.week));

/**
 * Adds counts to a week's rows. rows are rows of PracticeCounts. Returns { update: [{ index, row }], append: [row] },
 * where index is the row's place in rows. If a week has two rows for the same thing, practiceStats adds them up.
 */
function addCounts(rows, counts, week) {
  const places = new Map();
  rows.forEach((row, i) => { if (countWeek(row) === week) places.set(countKey(row), i); });
  const change = { update: [], append: [] };
  counts.forEach(count => {
    const index = places.get(countKey(count));
    const before = index === undefined ? {} : rows[index];
    const row = Object.assign({ week: week }, count);
    COUNT_FIELDS.forEach(f => { row[f] = (Number(before[f]) || 0) + count[f]; });
    if (index === undefined) change.append.push(row); else change.update.push({ index: index, row: row });
  });
  return change;
}

/** PracticeCounts added up from a week on ('' for all of them): { first, rows }. first is the earliest week there is. */
function practiceStats(rows, from) {
  const totals = new Map();
  let first = '';
  rows.forEach(row => {
    const week = countWeek(row);
    if (!week || !PRACTICE_TOOLS.includes(String(row.resource).trim())) return;
    if (!first || week < first) first = week;
    if (from && week < from) return;
    const key = countKey(row);
    if (!totals.has(key)) {
      const [resource, level, stage, question] = key.split('|');
      totals.set(key, Object.assign({ resource: resource, level: level, stage: stage, question: Number(question) || '' }, Object.fromEntries(COUNT_FIELDS.map(f => [f, 0]))));
    }
    COUNT_FIELDS.forEach(f => { totals.get(key)[f] += Number(row[f]) || 0; });
  });
  return { first: first, rows: Array.from(totals.values()) };
}

/* ── My project ──
 * A few weeks in which each student follows their own plan (courses/project.html). They say how they are using the weeks:
 * a project of their own, more practice, an optional unit, or getting ready for the next course. A project goes through the
 * LAUNCH stages (from Launch, by John Spencer and A.J. Juliani), in the student's own time, and they can go back a stage.
 * The project is the student's own work, made without AI. After launching it they submit it,
 * which keeps it as their original, and nothing they do later on the page changes that. Then they can use AI to make it better, note what they did
 * with it, and save a portfolio page.
 * Everyone keeps a short log, which the teacher can reply to (courses/admin/projects.html). There are no marks.
 *
 * It is switched on for a course by a row in Settings, "my_project n5", with the first and last days in it. Each student has
 * one row in Projects for a course: answers is everything they wrote, as JSON, and the other columns are for reading in the sheet.
 */
const PROJECT_FOCUS = [
  { id: 'project', title: 'A project of my own', short: 'Project', about: 'Make something you care about, using computing science.' },
  { id: 'python', title: 'More Python practice', short: 'Python', about: 'Get quicker and surer at writing programs before the exam.' },
  { id: 'databases', title: 'The databases unit', short: 'Databases', about: 'Work through the optional database lessons.' },
  { id: 'higher', title: 'Getting ready for Higher', short: 'Higher', about: 'Try some of what comes next.' }
];
const PROJECT_STAGES = [
  { id: 'look', letter: 'L', title: 'Look, listen and learn', short: 'Look', ask: 'What do you enjoy, notice or find annoying? What have other people made, and what do you like about it?' },
  { id: 'ask', letter: 'A', title: 'Ask lots of questions', short: 'Ask', ask: 'What could you make? What would you need to know? Talk to your classmates about what is possible, then add your questions to My questions below.' },
  { id: 'understand', letter: 'U', title: 'Understand the problem or process', short: 'Understand', ask: 'What have you found out? What can you already do, and what do you need to learn? Your lessons and the practice resources are there when you need them.' },
  { id: 'navigate', letter: 'N', title: 'Navigate ideas', short: 'Navigate', ask: 'Write down a few different ideas of your own. What is good and difficult about each one? Which one are you choosing, and why? Pick something small enough to make yourself, with what you know or can learn in the time.' },
  { id: 'create', letter: 'C', title: 'Create a prototype', short: 'Create', ask: 'Make the smallest version that solves your problem, even if it is rough. Make it yourself, without AI, so that you always know it’s yours. What does it do so far? What is still missing?' },
  { id: 'highlight', letter: 'H', title: 'Highlight what works and fix what doesn’t', short: 'Highlight', ask: 'Ask someone to try it while you watch. What worked? What confused them? What are you going to change?' },
  { id: 'launch', letter: '🚀', title: 'Launch it to an audience', short: 'Launch', ask: 'Who will see or use it, and how will you show it to them? Can you explain how it works without any help? What would you do differently next time? When it’s launched, submit it below.' }
];
const PROJECT_MOODS = [{ id: 'good', emoji: '🙂', label: 'Going well' }, { id: 'slow', emoji: '😕', label: 'Slower than I’d like' }, { id: 'stuck', emoji: '🆘', label: 'I’m stuck' }];
// What a student says about their project when they submit it. It is kept with their idea and notes as their original.
const PROJECT_PROTO = [
  { key: 'how', label: 'How does it work? Explain it in your own words', max: 1000, need: true },
  { key: 'proud', label: 'What am I proud of?', max: 600, need: true },
  { key: 'help', label: 'Who or what helped me?', max: 500, need: true, hint: 'A classmate, a website, your notes, or AI. It’s fine to say. If nobody helped, say that.' },
  { key: 'link', label: 'Where is it? (a link, if it has one)', max: 300 }
];
const PROJECT_AI = [['asked', 'What I asked AI to help with'], ['used', 'What I used, and what I changed'], ['refused', 'What I turned down, and why']];
const PROJECT_ORIGINALS = 3; // the most projects a student can submit
const PROJECT_LOG = [['made', 'What I did or made'], ['wrong', 'What went wrong, or was hard'], ['next', 'What I’ll do next']];
// The boxes a student can write in, and the most characters each one holds.
const PROJECT_CONNECT = 'What do I know or love outside computing that could help here?';
const PROJECT_TEXT = Object.assign({ connect: 500, title: 100, what: 1000, who: 500, why: 1000 },
  Object.fromEntries(PROJECT_STAGES.map(s => ['notes-' + s.id, 2000])), Object.fromEntries(PROJECT_PROTO.map(p => ['proto-' + p.key, p.max])), { 'after-link': 300, 'after-next': 600 }, Object.fromEntries(PROJECT_FOCUS.slice(1).map(f => ['goal-' + f.id, 500])));
const PROJECT_LOG_MOST = 800, PROJECT_QUESTION_MOST = 300, PROJECT_FOUND_MOST = 600, PROJECT_REPLY_MOST = 800;
const PROJECT_EVENT = 'project log'; // the Activity row for a log entry
const PROJECT_SIZE = 45000; // characters: a cell in Google Sheets holds 50,000

const projectStage = id => PROJECT_STAGES.find(s => s.id === id);
const projectDay = value => sheetDay(typeof value === 'string' ? value : '');

/** { n5: { start, end } } from the Settings rows. */
function projectWindows(settings) {
  const out = {};
  (settings || []).forEach(row => {
    const at = norm(row.setting).match(/^my_project\s+(\S+)$/);
    const days = String(row.value == null ? '' : row.value).split(/\s+to\s+/i).map(projectDay);
    if (at && days.length === 2 && days[0] && days[1] && days[0] <= days[1]) out[at[1]] = { start: days[0], end: days[1] };
  });
  return out;
}

/** Everything a student has written, with nothing missing. value is the answers cell, or an object like it. */
function readProject(value) {
  let a = value;
  if (typeof value === 'string') { try { a = JSON.parse(value); } catch (err) { a = null; } }
  a = a && typeof a === 'object' ? a : {};
  const list = v => (Array.isArray(v) ? v : []);
  return { focus: PROJECT_FOCUS.map(f => f.id).filter(id => list(a.focus).includes(id)), focusBy: a.focusBy === 'teacher' ? 'teacher' : '',
    text: Object.assign({}, a.text), dates: Object.assign({}, a.dates), done: Object.assign({}, a.done), stage: projectStage(a.stage) ? a.stage : PROJECT_STAGES[0].id,
    questions: list(a.questions).slice(), log: list(a.log).slice(), originals: list(a.originals).slice(), ai: list(a.ai).slice(), replies: list(a.replies).slice() };
}

/**
 * Makes one change to a project, and returns { ok, error?, answers, logged }. The page uses this too, so that what the student
 * sees is what will be saved. change can have:
 *   text: { title: '…' }   dates: { look: '2027-01-15' }   focus: ['project', 'python']
 *   stage: { id, done: true | false }   finishes a stage, or goes back to it. Without done, it is the one they are on now
 *   question: { id, q, found }  or  { id, remove: true }
 *   log: { id, made, wrong, next, mood }   a new entry, or a change to one that has no reply yet
 *   original: { id }   submits the project: keeps it as it is described now, for good, and finishes the last stage
 *   ai: { id, asked, used, refused }   what they did with AI after that. A new one, or a change to one
 *   seen: [reply ids]
 * Ids are made up by the page, so that a change sent twice is only made once.
 */
function applyProject(before, change, now) {
  const fail = error => ({ ok: false, error: error });
  const a = readProject(before), c = change || {}, has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const okId = id => typeof id === 'string' && /^[a-z0-9]{4,20}$/.test(id);
  let logged = false;
  for (const key of Object.keys(c.text || {})) {
    if (!has(PROJECT_TEXT, key)) return fail('That box has changed. Reload the page.');
    const value = cellText(c.text[key]);
    if (value.length > PROJECT_TEXT[key]) return fail(`Keep this to ${PROJECT_TEXT[key]} characters or fewer.`);
    if (value) a.text[key] = value; else delete a.text[key];
  }
  for (const id of Object.keys(c.dates || {})) {
    if (!projectStage(id)) return fail('That stage has changed. Reload the page.');
    const day = projectDay(c.dates[id]);
    if (c.dates[id] && !day) return fail('Choose a date.');
    if (day) a.dates[id] = day; else delete a.dates[id];
  }
  if (c.focus) {
    if (!Array.isArray(c.focus) || c.focus.some(id => !PROJECT_FOCUS.some(f => f.id === id))) return fail('Those choices have changed. Reload the page.');
    a.focus = PROJECT_FOCUS.map(f => f.id).filter(id => c.focus.includes(id));
    a.focusBy = '';
  }
  if (c.stage) {
    const at = PROJECT_STAGES.findIndex(s => s.id === c.stage.id);
    if (at < 0) return fail('That stage has changed. Reload the page.');
    a.stage = PROJECT_STAGES[at].id;
    if (c.stage.done === true) {
      if (a.stage === 'launch' && !a.originals.length) return fail('Submit your project to finish this stage.');
      a.done[a.stage] = a.done[a.stage] || streakDay(now);
      const next = PROJECT_STAGES.slice(at + 1).concat(PROJECT_STAGES).find(s => !a.done[s.id]);
      if (next) a.stage = next.id;
    } else if (c.stage.done === false) delete a.done[a.stage];
  }
  if (c.question) {
    if (!okId(c.question.id)) return fail('That question could not be saved. Reload the page.');
    const at = a.questions.findIndex(q => q.id === c.question.id);
    if (c.question.remove) a.questions = a.questions.filter(q => q.id !== c.question.id);
    else {
      const q = Object.assign({ id: c.question.id, q: '', found: '' }, a.questions[at]);
      if (has(c.question, 'q')) q.q = cellText(c.question.q);
      if (has(c.question, 'found')) q.found = cellText(c.question.found);
      if (!q.q) return fail('Write your question first.');
      if (q.q.length > PROJECT_QUESTION_MOST || q.found.length > PROJECT_FOUND_MOST) return fail(`Keep questions to ${PROJECT_QUESTION_MOST} characters, and what you found out to ${PROJECT_FOUND_MOST}.`);
      if (at < 0) a.questions.push(q); else a.questions[at] = q;
    }
  }
  if (c.log) {
    if (!okId(c.log.id)) return fail('That entry could not be saved. Reload the page.');
    const at = a.log.findIndex(e => e.id === c.log.id);
    const entry = { id: c.log.id, at: at < 0 ? new Date(now).toISOString() : a.log[at].at, mood: c.log.mood };
    PROJECT_LOG.forEach(([key]) => { entry[key] = cellText(c.log[key]); });
    if (!entry.made && !entry.wrong) return fail('Write what you did, or what was hard.');
    if (PROJECT_LOG.some(([key]) => entry[key].length > PROJECT_LOG_MOST)) return fail(`Keep each box to ${PROJECT_LOG_MOST} characters or fewer.`);
    if (!PROJECT_MOODS.some(m => m.id === entry.mood)) return fail('Choose how it’s going.');
    if (at >= 0 && a.replies.some(r => r.log === entry.id)) return fail('Your teacher has replied to this entry, so it can’t be changed. Add a new one.');
    if (at < 0) { a.log.push(entry); logged = true; } else a.log[at] = entry;
  }
  if (c.original && !a.originals.some(o => o.id === c.original.id)) {
    if (!okId(c.original.id)) return fail('Your project could not be submitted. Reload the page.');
    if (a.originals.length >= PROJECT_ORIGINALS) return fail(`You can submit ${PROJECT_ORIGINALS} projects.`);
    if (!a.text.what) return fail('Say what you are making in My idea first.');
    if (PROJECT_PROTO.some(p => p.need && !a.text['proto-' + p.key])) return fail('Fill in the first three boxes first.');
    if (a.text['proto-link'] && !/^https?:\/\/\S+$/i.test(a.text['proto-link'])) return fail('The link should start with https://. You can leave it empty.');
    const kept = { id: c.original.id, at: new Date(now).toISOString(), notes: {} };
    ['connect', 'title', 'what', 'who', 'why'].forEach(key => { kept[key] = a.text[key] || ''; });
    PROJECT_PROTO.forEach(p => { kept[p.key] = a.text['proto-' + p.key] || ''; delete a.text['proto-' + p.key]; });
    PROJECT_STAGES.forEach(s => { if (a.text['notes-' + s.id]) kept.notes[s.id] = a.text['notes-' + s.id]; });
    a.originals.push(kept);
    a.done.launch = streakDay(now);
    a.stage = 'launch';
  }
  if (c.ai) {
    if (!okId(c.ai.id)) return fail('That could not be saved. Reload the page.');
    if (!a.originals.length) return fail('Submit your project first.');
    const at = a.ai.findIndex(e => e.id === c.ai.id);
    const entry = { id: c.ai.id, at: at < 0 ? new Date(now).toISOString() : a.ai[at].at };
    PROJECT_AI.forEach(([key]) => { entry[key] = cellText(c.ai[key]); });
    if (!entry.asked || !entry.used) return fail('Say what you asked for, and what you used or changed.');
    if (PROJECT_AI.some(([key]) => entry[key].length > PROJECT_LOG_MOST)) return fail(`Keep each box to ${PROJECT_LOG_MOST} characters or fewer.`);
    if (at < 0) a.ai.push(entry); else a.ai[at] = entry;
  }
  if (Array.isArray(c.seen)) a.replies = a.replies.map(r => (c.seen.includes(r.id) && !r.seen ? Object.assign({}, r, { seen: true }) : r));
  const size = JSON.stringify(a).length;
  if (size > PROJECT_SIZE && size > JSON.stringify(readProject(before)).length) return fail('Your project page is full. Delete some older notes or questions to make room.');
  return { ok: true, answers: a, logged: logged };
}

const projectIndex = (email, course, rows) => (rows || []).reduce((found, r, i) => (norm(r.email) === norm(email) && norm(r.course) === norm(course) ? i : found), -1);

/** The row to write in Projects: the answers, and the columns that are for reading in the sheet. */
function projectCells(email, course, answers) {
  const last = answers.log[answers.log.length - 1];
  const mood = last && PROJECT_MOODS.find(m => m.id === last.mood);
  return { email: norm(email), course: norm(course), title: answers.text.title || '', using_weeks_for: answers.focus.map(id => PROJECT_FOCUS.find(f => f.id === id).short).join(', '),
    stage: answers.focus.includes('project') ? projectStage(answers.stage).title : '', last_log: last ? streakDay(last.at) : '', going: mood ? mood.label : '', answers: JSON.stringify(answers) };
}

/** The courses in Access that have My project switched on for this student. */
function projectCourses(email, data) {
  return Object.keys(data.projectWindows || {}).filter(course => allowedUnits(email, course, data.access).length > 0);
}

/** How Projects changes when a student saves. Returns { ok, error?, index (-1 for a new row), row, answers, logged }. */
function saveProject(email, course, request, data, now) {
  if (!projectCourses(email, data).includes(norm(course))) return { ok: false, error: 'My project isn’t open for this course. Ask your teacher.' };
  const index = projectIndex(email, course, data.projects);
  const made = applyProject(index < 0 ? null : data.projects[index].answers, request.change, now);
  return made.ok ? Object.assign(made, { index: index, row: projectCells(email, course, made.answers) }) : made;
}

/** The same for a teacher: request is { email, reply: { id, log, text } } or { email, focus: [...] }. */
function teachProject(course, request, data, now) {
  const fail = error => ({ ok: false, error: error });
  const index = projectIndex(request.email, course, data.projects);
  if (!norm(request.email) || (index < 0 && !allowedUnits(request.email, course, data.access).length)) return fail(`${request.email || 'That student'} isn’t on this course. Add them in the Access tab first.`);
  let a = readProject(index < 0 ? null : data.projects[index].answers);
  if (request.focus) {
    const made = applyProject(a, { focus: request.focus }, now);
    if (!made.ok) return made;
    a = Object.assign(made.answers, { focusBy: 'teacher' });
  }
  if (request.reply) {
    const text = cellText(request.reply.text), log = String(request.reply.log || ''), id = String(request.reply.id || '');
    if (!text) return fail('Write a message first.');
    if (text.length > PROJECT_REPLY_MOST) return fail(`Keep the message to ${PROJECT_REPLY_MOST} characters or fewer.`);
    if (!/^[a-z0-9]{4,20}$/.test(id) || (log && !a.log.some(e => e.id === log))) return fail('That log entry has changed. Reload the page.');
    if (!a.replies.some(r => r.id === id)) a.replies.push({ id: id, log: log, text: text, at: new Date(now).toISOString() });
  }
  if (JSON.stringify(a).length > PROJECT_SIZE + 3000) return fail('This student’s page is full, so there is no room for a message. Speak to them instead.');
  return { ok: true, index: index, row: projectCells(request.email, course, a) };
}

/** Checks the dates a teacher typed. Returns { ok, error?, value }, where value goes in Settings, or is '' to switch it off. */
function projectDates(dates) {
  if (dates === null) return { ok: true, value: '' };
  const start = projectDay(dates && dates.start), end = projectDay(dates && dates.end);
  if (!start || !end) return { ok: false, error: 'Choose the first and last days.' };
  if (end < start) return { ok: false, error: 'The last day is before the first day.' };
  return { ok: true, value: `${start} to ${end}` };
}

/** { week, of }: which school week of the project this is, leaving out holiday weeks. week is 0 before it starts, and more than of after it ends. */
function projectWeek(window, today, holidays) {
  let week = 0, of = 0;
  for (let w = weekOf(window.start); w <= window.end; w = addDays(w, 7)) {
    if (frozenWeek(w, holidays || [])) continue;
    of++;
    if (today >= window.start && w <= today) week = of;
  }
  return { week: today > window.end ? of + 1 : week, of: of };
}

/** What the student's page is sent: { course, courses, window, week, answers }. connect says this script saves the box for PROJECT_CONNECT. */
function projectView(email, course, data, today) {
  const courses = projectCourses(email, data);
  const id = courses.includes(norm(course)) ? norm(course) : courses[0] || '';
  if (!id) return { course: '', courses: [], window: null, answers: null };
  const index = projectIndex(email, id, data.projects);
  const window = data.projectWindows[id];
  return { course: id, courses: courses, window: window, connect: true, week: projectWeek(window, today, data.holidays), answers: readProject(index < 0 ? null : data.projects[index].answers) };
}

/** For My courses and the menu: one entry for each course with My project switched on. */
function myProjects(email, data) {
  return projectCourses(email, data).map(course => {
    const index = projectIndex(email, course, data.projects), a = readProject(index < 0 ? null : data.projects[index].answers);
    return { course: course, started: a.focus.length > 0, title: a.text.title || '', focus: a.focus, stage: a.focus.includes('project') ? projectStage(a.stage).title : '', unseen: a.replies.filter(r => !r.seen).length };
  });
}

/** For notifications: each message from the teacher, open until the student has seen it, then kept for 30 days. */
function projectNotices(email, data) {
  const keep = Date.now() - 30 * 86400000;
  return projectCourses(email, data).flatMap(course => {
    const index = projectIndex(email, course, data.projects), a = readProject(index < 0 ? null : data.projects[index].answers);
    return a.replies.map(r => ({ kind: 'project', course: course, title: a.text.title || '', note: r.text, date: r.at, open: !r.seen }));
  }).filter(n => n.open || new Date(n.date).getTime() > keep).sort((a, b) => Number(b.open) - Number(a.open) || b.date.localeCompare(a.date));
}

/** What a teacher needs to notice about one student: { stuck, waiting, quiet, late }. */
function projectFlags(a, window, today, holidays) {
  const last = a.log[a.log.length - 1];
  const answered = Boolean(last && a.replies.some(r => r.at > last.at));
  // Quiet: nothing in the log this week, or in the school week before it, once the project has been going that long.
  let before = addDays(weekOf(today), -7);
  while (before >= weekOf(window.start) && frozenWeek(before, holidays || [])) before = addDays(before, -7);
  const quiet = today <= window.end && before >= weekOf(window.start) && !a.log.some(e => streakDay(e.at) >= before);
  const late = a.focus.includes('project') ? PROJECT_STAGES.filter(s => a.dates[s.id] && a.dates[s.id] < today && !a.done[s.id]).map(s => s.id) : [];
  return { stuck: Boolean(last && last.mood === 'stuck' && !answered), waiting: Boolean(last && !answered), quiet: quiet, late: late };
}

/** The teacher's page for one course: { course, courses, window, week, students: [{ email, groups, left, answers, flags }] }. Only call this after isAdmin() has said yes. */
function projectsView(course, data, today) {
  const ids = Array.from(new Set(data.access.map(r => norm(r.course)).filter(Boolean)));
  const windows = data.projectWindows || {};
  const id = ids.includes(norm(course)) ? norm(course) : ids.find(c => windows[c]) || (ids.includes('n5') ? 'n5' : ids[0] || '');
  const window = windows[id] || null;
  const emails = data.access.filter(r => norm(r.course) === id).map(r => norm(r.email)).concat((data.projects || []).filter(r => norm(r.course) === id).map(r => norm(r.email))).filter(Boolean);
  return { course: id, courses: ids, window: window, week: window ? projectWeek(window, today, data.holidays) : null,
    students: Array.from(new Set(emails)).sort().map(email => {
      const index = projectIndex(email, id, data.projects), a = readProject(index < 0 ? null : data.projects[index].answers);
      return { email: email, groups: studentGroupNames(email, id, data.access), left: !allowedUnits(email, id, data.access).length, answers: a,
        flags: window ? projectFlags(a, window, today, data.holidays) : { stuck: false, waiting: false, quiet: false, late: [] } };
    }) };
}

/* ── Source code on GitHub (Profiles and Code tabs, courses/profile.html, learn.js and courses/admin/code.html) ──
 * A student puts their GitHub page in their profile. An item in Lessons of type "code" asks them to share a link to their
 * source code, and sharing one finishes the item. The teacher sees each new link, and answers with a question or a comment.
 * There is one row in Code per student per item. Its messages cell holds:
 *   { link, messages: [{ id, by: 'student' | 'teacher', kind: 'share' | 'reply' | 'question' | 'comment', text, link?, at }],
 *     looked, seen, answered }
 * looked is the time of the newest student message the teacher has dealt with, seen is the newest teacher message the
 * student has read, and answered the newest one they have replied to. They come from what was on the screen, so a message that
 * arrives while someone is writing is never counted as read.
 */
const CODE_NOTE_MOST = 500, CODE_TEXT_MOST = 800, CODE_SIZE = 45000; // characters: a cell in Google Sheets holds 50,000
const CODE_EVENT = 'shared'; // the Activity row for the first link
const GITHUB_NAME = '[a-z\\d](?:[a-z\\d]|-(?=[a-z\\d])){0,38}';
const GITHUB_PAGES = ['about', 'apps', 'codespaces', 'collections', 'contact', 'dashboard', 'enterprise', 'explore', 'features', 'issues', 'join', 'login', 'marketplace', 'new', 'notifications', 'orgs', 'pricing', 'pulls', 'search', 'security', 'settings', 'signup', 'site', 'sponsors', 'stars', 'topics', 'trending', 'users'];
const isGithubUser = name => new RegExp(`^${GITHUB_NAME}$`, 'i').test(name) && !GITHUB_PAGES.includes(norm(name));

/** A student's own GitHub page, from its address or their username: { ok, error?, user, link }. Blank takes it away. */
function githubProfile(value) {
  const text = cellText(value);
  if (!text) return { ok: true, user: '', link: '' };
  const path = text.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/^@/, '');
  if (/^[^/\s]+\/[^/\s]+/.test(path) && /github\.com\//i.test(text)) return { ok: false, error: 'That is a link to one repository. Put your own GitHub page here, like https://github.com/your-username.' };
  if (!isGithubUser(path)) return { ok: false, error: 'That doesn’t look like a GitHub page. It should be like https://github.com/your-username.' };
  return { ok: true, user: path, link: `https://github.com/${path}` };
}

/** A link to a repository, or a file or folder in one, or a gist: { ok, error?, link, owner, name }. */
function githubCode(value) {
  const fail = error => ({ ok: false, error: error });
  const text = cellText(value).replace(/^git@github\.com:/i, 'https://github.com/');
  if (!text) return fail('Paste the link to your repository.');
  if (text.length > 500 || /[\s<>"'\\]/.test(text)) return fail('That link isn’t right. Copy it again from the address bar.');
  if (/^(?:https?:\/\/)?[\w-]+\.github\.io(?:\/|$)/i.test(text)) return fail('That is the finished website. Paste the link to its repository on github.com, so your teacher can see the code.');
  const parts = text.replace(/[?#].*$/, '').match(/^(?:https?:\/\/)?(?:www\.)?(gist\.)?github\.com(?:\/(.*))?$/i);
  if (!parts) return fail('The link should start with https://github.com/');
  const path = (parts[2] || '').split('/').filter(Boolean);
  if (!path.length || !isGithubUser(path[0])) return fail('That isn’t a repository. Open your repository on GitHub and copy its address.');
  if (parts[1]) {
    if (!/^[a-f\d]{20,40}$/i.test(path[1] || '')) return fail('Open your gist on GitHub and copy its address.');
    return { ok: true, owner: path[0], name: 'gist', link: `https://gist.github.com/${path[0]}/${path[1]}` };
  }
  const name = (path[1] || '').replace(/\.git$/i, '');
  if (!name) return fail('That is a GitHub page, not one repository. Open the repository and copy its address.');
  if (!/^[\w.-]{1,100}$/.test(name) || /^\.+$/.test(name)) return fail('That isn’t a repository. Open your repository on GitHub and copy its address.');
  const inside = ['tree', 'blob', 'edit'].includes(path[2]) && path.length > 3 ? '/' + [path[2] === 'tree' ? 'tree' : 'blob'].concat(path.slice(3)).join('/') : '';
  return { ok: true, owner: path[0], name: name, link: `https://github.com/${path[0]}/${name}${inside}` };
}

/** The GitHub page in someone's profile, or ''. */
function githubOf(email, profiles) {
  const row = (profiles || []).filter(r => norm(r.email) === norm(email)).pop();
  const page = githubProfile(row && row.github);
  return page.ok ? page.link : '';
}

/** What a Code row's messages cell holds, tidied. */
function readCode(value) {
  let a = value;
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch (err) { a = null; } }
  a = a && typeof a === 'object' ? a : {};
  return { link: String(a.link || ''), messages: (Array.isArray(a.messages) ? a.messages : []).filter(m => m && m.id && m.at).map(m => Object.assign({}, m)),
    looked: String(a.looked || ''), seen: String(a.seen || ''), answered: String(a.answered || '') };
}

const codeFrom = (a, by) => a.messages.filter(m => m.by === by);
/** The time of the newest message from by that was on the screen, whose newest message was at upTo. */
const codeUpTo = (a, by, upTo, before) => codeFrom(a, by).reduce((at, m) => (m.at <= String(upTo || '') && m.at > at ? m.at : at), before);
/** What the student has to do: 'question' to answer, 'comment' to read, or ''. */
const codeToDo = a => (codeFrom(a, 'teacher').some(m => m.kind === 'question' && m.at > a.answered) ? 'question' : codeFrom(a, 'teacher').some(m => m.at > a.seen) ? 'comment' : '');
/** Whether the student has sent something the teacher hasn't dealt with. */
const codeWaiting = a => codeFrom(a, 'student').some(m => m.at > a.looked);

const codeKey = r => [norm(r.course), norm(r.unit), Number(r.step) || 1, cellText(r.item)].join('|');
const codeIndex = (email, course, at, rows) => (rows || []).reduce((found, r, i) => (norm(r.email) === norm(email) && codeKey(r) === codeKey(Object.assign({}, at, { course: course })) ? i : found), -1);

/** The row to write in Code. The columns before messages are for reading in the sheet. */
function codeCells(email, course, at, a) {
  const last = codeFrom(a, 'student').pop();
  return { email: norm(email), course: norm(course), unit: norm(at.unit), step: Number(at.step) || 1, item: cellText(at.item), link: a.link,
    status: codeWaiting(a) ? 'new' : codeToDo(a) ? `waiting for the student (${codeToDo(a)})` : 'looked at', shared: last ? streakDay(last.at) : '', messages: JSON.stringify(a) };
}

/** Adds a message once, however often it is sent. Returns an error to show, or ''. */
function addCodeMessage(a, message, id, now) {
  if (!/^[a-z0-9]{4,20}$/.test(String(id || ''))) return 'Something went wrong. Reload the page and try again.';
  if (!a.messages.some(m => m.id === id)) a.messages.push(Object.assign({ id: id }, message, { at: new Date(now).toISOString() }));
  return '';
}

/**
 * A student shares a link, replies, or has read a comment. data is what courseView reads, and rows is the Code tab. request has
 * { action, unit, step, item, upTo } and
 *   'code-share'  { id, link, note }
 *   'code-reply'  { id, text }
 *   'code-seen'   nothing more
 * Returns { ok, error?, index (-1 for a new row), row, first (the first link for this item) }.
 */
function studentCode(email, course, request, data, rows, now) {
  const fail = error => ({ ok: false, error: error });
  const found = findStep(email, course, request.unit, request.step, data);
  if (found.error) return fail(found.error);
  const item = found.step.items.find(i => i.type === 'code' && i.title.trim() === cellText(request.item));
  if (!item) return fail('That item is not in this step any more. Reload the page.');
  const at = { unit: request.unit, step: found.step.step, item: item.title };
  const index = codeIndex(email, course, at, rows);
  const a = readCode(index < 0 ? null : rows[index].messages);
  if (request.action === 'code-share') {
    const code = githubCode(request.link), note = cellText(request.note);
    if (!code.ok) return code;
    if (note.length > CODE_NOTE_MOST) return fail(`Keep your note to ${CODE_NOTE_MOST} characters or fewer.`);
    const problem = addCodeMessage(a, { by: 'student', kind: 'share', text: note, link: code.link }, request.id, now);
    if (problem) return fail(problem);
    a.link = codeFrom(a, 'student').filter(m => m.link).pop().link;
  } else {
    if (index < 0) return fail('Share your code first.');
    if (request.action === 'code-reply') {
      const text = cellText(request.text);
      if (!text) return fail('Write your reply first.');
      if (text.length > CODE_TEXT_MOST) return fail(`Keep your reply to ${CODE_TEXT_MOST} characters or fewer.`);
      const problem = addCodeMessage(a, { by: 'student', kind: 'reply', text: text }, request.id, now);
      if (problem) return fail(problem);
      a.answered = codeUpTo(a, 'teacher', request.upTo, a.answered);
    } else if (request.action !== 'code-seen') return fail('Unknown action.');
  }
  a.seen = codeUpTo(a, 'teacher', request.upTo, a.seen);
  const row = codeCells(email, course, at, a);
  if (request.action !== 'code-seen' && row.messages.length > CODE_SIZE) return fail('There is no room for more messages here. Speak to your teacher instead.');
  return { ok: true, index: index, row: row, first: !item.shared };
}

/**
 * The teacher's answer: request is { email, unit, step, item, upTo } with { id, kind: 'question' | 'comment', text }, or with
 * looked: true when there is nothing to say. Returns { ok, error?, index, row }.
 */
function teacherCode(course, request, rows, now) {
  const fail = error => ({ ok: false, error: error });
  const index = codeIndex(request.email, course, request, rows);
  if (index < 0) return fail('That code isn’t in the course sheet any more. Reload the page.');
  const a = readCode(rows[index].messages);
  if (request.looked !== true) {
    const text = cellText(request.text);
    if (!['question', 'comment'].includes(request.kind)) return fail('Choose a question or a comment.');
    if (!text) return fail(`Write your ${request.kind} first.`);
    if (text.length > CODE_TEXT_MOST) return fail(`Keep it to ${CODE_TEXT_MOST} characters or fewer.`);
    const problem = addCodeMessage(a, { by: 'teacher', kind: request.kind, text: text }, request.id, now);
    if (problem) return fail(problem);
  }
  a.looked = codeUpTo(a, 'student', request.upTo, a.looked);
  const row = codeCells(request.email, course, rows[index], a);
  if (row.messages.length > CODE_SIZE + 3000) return fail('There is no room for more messages here. Speak to the student instead.');
  return { ok: true, index: index, row: row };
}

/** For the lessons page: everything a student has shared on a course, with its messages and what they have to do. */
function myCode(email, course, rows) {
  return (rows || []).filter(r => norm(r.email) === norm(email) && norm(r.course) === norm(course)).map(r => {
    const a = readCode(r.messages);
    return { unit: norm(r.unit), step: Number(r.step) || 1, item: cellText(r.item), link: a.link, messages: a.messages, todo: codeToDo(a), waiting: codeWaiting(a) };
  });
}

/** For a student's notifications: the teacher's last message on each piece of code, open until it is answered or read, then kept for 30 days. */
function codeNotices(email, rows, data) {
  const keep = Date.now() - 30 * 86400000;
  const asked = new Set((data.lessons || []).filter(r => norm(r.type) === 'code').map(r => codeKey(Object.assign({}, r, { item: r.title }))));
  return (rows || []).filter(r => norm(r.email) === norm(email) && asked.has(codeKey(r)) && allowedUnits(email, r.course, data.access).some(u => u === '*' || u === norm(r.unit))).map(r => {
    const a = readCode(r.messages), todo = codeToDo(a);
    const last = codeFrom(a, 'teacher').filter(m => todo !== 'question' || (m.kind === 'question' && m.at > a.answered)).pop();
    return last && { kind: 'code', ask: last.kind, course: norm(r.course), unit: norm(r.unit), step: Number(r.step) || 1, item: cellText(r.item), note: last.text, date: last.at, open: Boolean(todo) };
  }).filter(n => n && (n.open || new Date(n.date).getTime() > keep)).sort((a, b) => Number(b.open) - Number(a.open) || b.date.localeCompare(a.date));
}

/** For the teacher's notifications: every piece of code with something new, longest waiting first. */
function codeToLookAt(rows, access) {
  return (rows || []).map(r => {
    const a = readCode(r.messages);
    const fresh = codeFrom(a, 'student').filter(m => m.at > a.looked);
    if (!fresh.length || !allowedUnits(r.email, r.course, access).length) return null;
    const last = fresh[fresh.length - 1];
    return { kind: 'code-new', email: norm(r.email), course: norm(r.course), unit: norm(r.unit), step: Number(r.step) || 1, item: cellText(r.item), link: a.link,
      what: !fresh.some(m => m.kind === 'share') ? 'reply' : codeFrom(a, 'student').filter(m => m.kind === 'share').length > fresh.filter(m => m.kind === 'share').length ? 'update' : 'share',
      note: last.text, date: fresh[0].at, open: true };
  }).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The teacher's page, for every course: { threads, asked }. threads is each piece of code shared, and asked is each item that asks
 * for some, with the students who haven't shared any. data is { access, lessons, code, profiles }.
 */
function codeView(data) {
  const lessons = (data.lessons || []).filter(r => cellText(r.title));
  const focusOf = at => cellText((lessons.find(r => cellText(r.focus) && norm(r.course) === norm(at.course) && norm(r.unit) === norm(at.unit) && (Number(r.step) || 1) === (Number(at.step) || 1)) || {}).focus);
  const people = new Map();
  (data.access || []).forEach(r => { if (norm(r.email) && norm(r.course)) people.set(norm(r.course) + '|' + norm(r.email), { email: norm(r.email), course: norm(r.course) }); });
  const shared = new Set();
  const threads = (data.code || []).filter(r => people.has(norm(r.course) + '|' + norm(r.email))).map(r => {
    const a = readCode(r.messages);
    shared.add(norm(r.email) + '|' + codeKey(r));
    return { email: norm(r.email), course: norm(r.course), unit: norm(r.unit), step: Number(r.step) || 1, item: cellText(r.item), focus: focusOf(r), groups: studentGroupNames(norm(r.email), norm(r.course), data.access),
      github: githubOf(r.email, data.profiles), link: a.link, messages: a.messages, waiting: codeWaiting(a), todo: codeToDo(a) };
  });
  const asked = new Map();
  lessons.filter(r => norm(r.type) === 'code').forEach(r => {
    const at = { course: norm(r.course), unit: norm(r.unit), step: Number(r.step) || 1, item: cellText(r.title) }, key = codeKey(at);
    if (!asked.has(key)) asked.set(key, Object.assign(at, { focus: focusOf(at), optional: kindOf(r) !== 'core', students: [] }));
    const list = asked.get(key).students;
    people.forEach(p => {
      if (p.course !== at.course || list.some(s => s.email === p.email)) return;
      if (!allowedUnits(p.email, p.course, data.access).some(u => u === '*' || u === at.unit) || !isForStudent(r, p.email, studentGroups(p.email, p.course, data.access))) return;
      list.push({ email: p.email, groups: studentGroupNames(p.email, p.course, data.access), shared: shared.has(p.email + '|' + key) });
    });
  });
  return { threads: threads, asked: Array.from(asked.values()) };
}

/* ── How far I've come (Growth tab, courses/how-far.html and courses/admin/strengths.html) ──
 * A page about the student and not the course. It puts what they wrote early on beside what they wrote lately, shows the lessons
 * that feel easier than they did, what they have made, and any strength their teacher has noticed in them. There are no marks
 * on it, and nothing that has gone down is shown.
 * Twice a year it asks GROWTH_QUESTIONS. The answers are the student's own: their teacher is only sent the ones they chose to share.
 * There is one row in Growth per student, for every course. Its answers cell holds:
 *   { answers: [{ period, at, text: { enjoyed, surprised, next }, share }], skipped: [period], strengths: [{ id, text, at, seen }],
 *     beyond: { matters, meets } }
 * beyond is what matters to them outside computing, if they want to say. The page tells them that their teacher can read it.
 * A period is half a school year: "2026-2" is August to December 2026, and "2027-1" is January to July 2027.
 */
const GROWTH_QUESTIONS = [
  { key: 'enjoyed', label: 'What did you enjoy?', hint: 'A lesson, a problem you solved, something you made, or helping someone.' },
  { key: 'surprised', label: 'What surprised you?', hint: 'About computing science, or about yourself.' },
  { key: 'next', label: 'What do you want to try next?', hint: 'It doesn’t have to be in your course.' }
];
const GROWTH_BEYOND = [
  { key: 'matters', label: 'What else matters to you?', hint: 'Music, sport, a job, caring for someone, another subject, or anything else.' },
  { key: 'meets', label: 'Where could it meet computing science?', hint: 'A fiddle player might make a practice tracker. A footballer might look at match data. It’s fine if you can’t think of anything.' }
];
const GROWTH_ASK = [12, 3]; // the months their notifications ask, except in a holiday week: December and March, before exam leave
const GROWTH_MOST = 1000, BEYOND_MOST = 600, STRENGTH_MOST = 500, GROWTH_SIZE = 45000; // characters: a cell in Google Sheets holds 50,000
// What is compared from the reflections after check tests.
const GROWTH_REFLECTED = [{ key: 'useful', label: 'What helped me most when I revised' }, { key: 'change', label: 'What I wanted to do differently next time' }];

const growthPeriod = day => `${day.slice(0, 4)}-${Number(day.slice(5, 7)) >= 8 ? 2 : 1}`;

/** Everything in a Growth row, tidied. value is the answers cell, or an object like it. */
function readGrowth(value) {
  let a = value;
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch (err) { a = null; } }
  a = a && typeof a === 'object' ? a : {};
  const list = v => (Array.isArray(v) ? v : []);
  return {
    answers: list(a.answers).filter(x => x && /^\d{4}-[12]$/.test(x.period)).map(x => ({ period: x.period, at: isoTime(x.at), share: x.share === true,
      text: Object.fromEntries(GROWTH_QUESTIONS.map(q => [q.key, cellText((x.text || {})[q.key])])) })).sort((x, y) => x.period.localeCompare(y.period)),
    skipped: list(a.skipped).filter(p => /^\d{4}-[12]$/.test(p)),
    strengths: list(a.strengths).filter(s => s && s.id && cellText(s.text)).map(s => ({ id: String(s.id), text: cellText(s.text), at: isoTime(s.at), seen: s.seen === true })),
    beyond: Object.fromEntries(GROWTH_BEYOND.map(q => [q.key, cellText((a.beyond || {})[q.key])]))
  };
}

/**
 * Makes one change for the student, and returns { ok, error?, answers }. change can have:
 *   text: { enjoyed, surprised, next }, share   their answers for this half of the year. All blank takes them away
 *   shared: { period, on }   shares one set of answers with their teacher, or stops
 *   beyond: { matters, meets }   what matters to them outside computing. Blank takes it away
 *   skip: true   not this time, so they aren't asked again until the next one
 *   seen: [strength ids]
 */
function applyGrowth(before, change, now) {
  const fail = error => ({ ok: false, error: error });
  const a = readGrowth(before), c = change || {}, period = growthPeriod(streakDay(now));
  if (c.text) {
    const text = Object.fromEntries(GROWTH_QUESTIONS.map(q => [q.key, cellText(c.text[q.key])]));
    if (GROWTH_QUESTIONS.some(q => text[q.key].length > GROWTH_MOST)) return fail(`Keep each answer to ${GROWTH_MOST} characters or fewer.`);
    const had = a.answers.length;
    a.answers = a.answers.filter(x => x.period !== period);
    if (GROWTH_QUESTIONS.some(q => text[q.key])) a.answers.push({ period: period, at: new Date(now).toISOString(), share: c.share === true, text: text });
    else if (had === a.answers.length) return fail('Answer at least one of the questions first.');
  }
  if (c.shared) {
    const one = a.answers.find(x => x.period === c.shared.period);
    if (!one) return fail('Those answers have changed. Reload the page.');
    one.share = c.shared.on === true;
  }
  if (c.beyond) {
    a.beyond = Object.fromEntries(GROWTH_BEYOND.map(q => [q.key, cellText(c.beyond[q.key])]));
    if (GROWTH_BEYOND.some(q => a.beyond[q.key].length > BEYOND_MOST)) return fail(`Keep each box to ${BEYOND_MOST} characters or fewer.`);
  }
  if (c.skip === true && !a.skipped.includes(period)) a.skipped = [period]; // only this one matters
  if (Array.isArray(c.seen)) a.strengths.forEach(s => { if (c.seen.includes(s.id)) s.seen = true; });
  if ((c.text || c.beyond) && JSON.stringify(a).length > GROWTH_SIZE) return fail('There is no room for more here. Try shorter answers.');
  return { ok: true, answers: a };
}

const growthIndex = (email, rows) => (rows || []).reduce((found, r, i) => (norm(r.email) === norm(email) ? i : found), -1);

/** The row to write in Growth. The columns before answers are for reading in the sheet, and leave out what is private. */
function growthCells(email, a) {
  const last = a.answers[a.answers.length - 1];
  return { email: norm(email), strengths: a.strengths.map(s => s.text).join('\n'), beyond_computing: GROWTH_BEYOND.map(q => a.beyond[q.key]).filter(Boolean).join('\n'), last_answered: last ? streakDay(last.at) : '', answers: JSON.stringify(a) };
}

/** How Growth changes when a student saves. Returns { ok, error?, index (-1 for a new row), row }. */
function saveGrowth(email, request, data, now) {
  if (!data.access.some(r => norm(r.email) === norm(email))) return { ok: false, error: 'Only students on a course can save this. Ask your teacher to add you.' };
  const index = growthIndex(email, data.growth);
  const made = applyGrowth(index < 0 ? null : data.growth[index].answers, request.change, now);
  return made.ok ? { ok: true, index: index, row: growthCells(email, made.answers) } : made;
}

/** The same for a teacher: request is { email, strength: { id, text } } or { email, remove: strength id }. */
function teachGrowth(course, request, data, now) {
  const fail = error => ({ ok: false, error: error });
  if (!norm(request.email) || !allowedUnits(request.email, course, data.access).length) return fail(`${request.email || 'That student'} isn’t on this course. Add them in the Access tab first.`);
  const index = growthIndex(request.email, data.growth), a = readGrowth(index < 0 ? null : data.growth[index].answers);
  if (request.remove) a.strengths = a.strengths.filter(s => s.id !== request.remove);
  else {
    const text = cellText(request.strength && request.strength.text), id = String((request.strength && request.strength.id) || '');
    if (!text) return fail('Write what you have noticed first.');
    if (text.length > STRENGTH_MOST) return fail(`Keep it to ${STRENGTH_MOST} characters or fewer.`);
    if (!/^[a-z0-9]{4,20}$/.test(id)) return fail('Something went wrong. Reload the page and try again.');
    if (!a.strengths.some(s => s.id === id)) a.strengths.push({ id: id, text: text, at: new Date(now).toISOString(), seen: false });
    if (JSON.stringify(a).length > GROWTH_SIZE + 3000) return fail('This student’s page is full. Remove an older strength first.');
  }
  return { ok: true, index: index, row: growthCells(request.email, a) };
}

/** Whether to ask the questions now: in the months in GROWTH_ASK, outside the holidays, until they have answered or said not this time. */
function growthAsking(a, today, holidays) {
  const period = growthPeriod(today);
  return GROWTH_ASK.includes(Number(today.slice(5, 7))) && !frozenWeek(weekOf(today), holidays || []) && !a.skipped.includes(period) && !a.answers.some(x => x.period === period);
}

/** The same question answered at different times: [{ label, then: { at, text, from }, now }], where now is null when there is only one answer. */
function growthWords(a, data) {
  const pair = (label, said) => {
    const list = said.filter(s => s.text).sort((x, y) => x.at.localeCompare(y.at));
    return list.length ? { label: label, then: list[0], now: list.length > 1 ? list[list.length - 1] : null } : null;
  };
  // A reflection is dated by its test, as ticking an action later changes the time of its row.
  const tests = (data.reflections || []).filter(r => norm(r.status) === 'done').map(r => {
    let wrote = null;
    try { wrote = JSON.parse(cellText(r.answers)); } catch (err) { /* edited by hand */ }
    const mark = (data.marks || []).find(m => norm(m.course) === norm(r.course) && taskKey(m) === taskKey(r));
    const day = mark && sheetDay(mark.date);
    return { at: day ? day + 'T12:00:00.000Z' : isoTime(r.time), from: cellText(r.task), wrote: cleanReflection(wrote) };
  });
  const all = GROWTH_QUESTIONS.map(q => pair(q.label, a.answers.map(x => ({ at: x.at, text: x.text[q.key], from: '' }))))
    .concat(GROWTH_REFLECTED.map(q => pair(q.label, tests.map(t => ({ at: t.at, text: t.wrote[q.key], from: t.from }))))).filter(Boolean);
  const both = all.filter(p => p.now);
  return both.length ? both : all;
}

/**
 * Lessons the student feels surer about than when they first rated them, on every course they have done, the biggest change first:
 * [{ course, title, then: { rating, at }, now, did }]. did is what they last wrote in a review of it. A rating changed on the same
 * day is taken as putting it right.
 */
function growthFeelings(data) {
  const steps = new Map();
  (data.activity || []).forEach(r => {
    const event = norm(r.event);
    if (event !== 'confidence' && event !== 'review') return;
    const key = [norm(r.course), norm(r.unit), Number(r.step)].join('|');
    if (!steps.has(key)) steps.set(key, { days: new Map(), did: '' });
    const step = steps.get(key), rating = Number(r.detail), at = isoTime(r.time);
    if (event === 'review') step.did = cellText(r.detail) || step.did;
    else if (CONFIDENCE_LEVELS.some(l => l.rating === rating) && at) step.days.set(streakDay(at), { rating: rating, at: at });
  });
  const out = [];
  steps.forEach((step, key) => {
    const rated = Array.from(step.days.values()).sort((x, y) => x.at.localeCompare(y.at)), first = rated[0], last = rated[rated.length - 1];
    if (!first || last.rating <= first.rating) return;
    const rows = (data.lessons || []).filter(l => [norm(l.course), norm(l.unit), Number(l.step) || 1].join('|') === key);
    const title = cellText((rows.find(l => cellText(l.focus)) || rows.find(l => cellText(l.title)) || {}).focus) || cellText((rows.find(l => cellText(l.title)) || {}).title);
    if (title) out.push({ course: key.split('|')[0], title: title, then: first, now: last, did: step.did });
  });
  return out.sort((x, y) => (y.now.rating - y.then.rating) - (x.now.rating - x.then.rating) || y.now.at.localeCompare(x.now.at));
}

/** What the student has made, newest first: the projects they submitted, and the code they shared in lessons. */
function growthMade(data) {
  const projects = (data.projects || []).flatMap(r => readProject(r.answers).originals.map(o => ({ kind: 'project', at: isoTime(o.at), course: norm(r.course), title: cellText(o.title) || 'My project', about: cellText(o.what), proud: cellText(o.proud), link: cellText(o.link) })));
  const code = (data.code || []).map(r => {
    const a = readCode(r.messages), first = codeFrom(a, 'student')[0], repo = githubCode(a.link);
    return first && repo.ok ? { kind: 'code', at: isoTime(first.at), course: norm(r.course), title: repo.name === 'gist' ? cellText(r.item) : repo.name, about: cellText(r.item), proud: '', link: repo.link } : null;
  }).filter(Boolean);
  return projects.concat(code).sort((x, y) => y.at.localeCompare(x.at));
}

/**
 * What the student's page is sent. data has { lessons, holidays } and only their rows: { activity, reflections, marks, projects, code },
 * with growth their answers cell.
 */
function growthView(data, today) {
  const a = readGrowth(data.growth), period = growthPeriod(today);
  return { period: period, beyond: a.beyond, asking: growthAsking(a, today, data.holidays), strengths: a.strengths.slice().reverse(), current: a.answers.find(x => x.period === period) || null,
    before: a.answers.filter(x => x.period !== period).reverse(), words: growthWords(a, data), feelings: growthFeelings(data), made: growthMade(data) };
}

/** For notifications: each strength their teacher has noticed, open until they have seen it, and a reminder of the questions. */
function growthNotices(growth, today, holidays) {
  const keep = Date.now() - 30 * 86400000, a = readGrowth(growth);
  const list = a.strengths.map(s => ({ kind: 'strength', course: '', note: s.text, date: s.at, open: !s.seen })).filter(n => n.open || new Date(n.date).getTime() > keep)
    .sort((x, y) => Number(y.open) - Number(x.open) || y.date.localeCompare(x.date));
  return growthAsking(a, today, holidays) ? list.concat({ kind: 'looking-back', course: '', date: '', open: true }) : list;
}

/**
 * The teacher's page for one course: { course, courses, students: [{ email, groups, strengths, beyond, shared }] }, where shared has
 * only the answers a student chose to share. Students nobody has written to come first, then the longest ago. Only call this after isAdmin() has said yes.
 */
function strengthsView(course, data) {
  const ids = Array.from(new Set(data.access.map(r => norm(r.course)).filter(Boolean)));
  const id = ids.includes(norm(course)) ? norm(course) : ids[0] || '';
  const emails = Array.from(new Set(data.access.filter(r => norm(r.course) === id).map(r => norm(r.email)).filter(Boolean)));
  const students = emails.filter(email => allowedUnits(email, id, data.access).length).map(email => {
    const index = growthIndex(email, data.growth), a = readGrowth(index < 0 ? null : data.growth[index].answers);
    return { email: email, groups: studentGroupNames(email, id, data.access), strengths: a.strengths.slice().reverse(), beyond: a.beyond, shared: a.answers.filter(x => x.share).map(x => ({ period: x.period, at: x.at, text: x.text })).reverse() };
  });
  const last = s => (s.strengths[0] ? s.strengths[0].at : '');
  return { course: id, courses: ids, students: students.sort((x, y) => last(x).localeCompare(last(y)) || x.email.localeCompare(y.email)) };
}

if (typeof module !== 'undefined') module.exports = { keepHints, badgeMark, passMarks, coursePassMarks, cleanPassMarks, letThroughRows, stuckGroups, parseQuizFile, studentReport, reportHighlights, usesEdpuzzle, schoolLessons, quizzesFor, markQuiz, parseQuiz, quizText, cleanQuizzes, MARK_SOURCES, REVISION_WAYS, LOST_CODES, RAG_LEVELS, checkTestSetup, cleanCheckTest, cleanReflection, lostTotals, reflectionEmail, dueActions, reflectionQuestions, reflectionRow, reflectionReply, questionState, questionsFor, reflectionsToDo, reflectionNotices, myMarks, markFinished, hideMark, marksView, saveMarks, taskRows, practiceSummary, allowedUnits, courseView, canComplete, handleRequest, normAnswer, youtubeId, lessonRows, isAdmin, isRegistered, adminView, reviewsFor, reviewRequestRows, REVIEW_MIN, notificationsFor, openReviewCount, supportDigest, myCourses, normCode, redeemCode, makeCodes, cleanCourse, linkedItems, linkableSteps, builderLinks, cleanLinks, ITEM_TYPES, CONFIDENCE_LEVELS, confidenceFor, courseNameMap, cleanCourseName, daysBetween, streakDay, challengePool, streakCheckin, streakAnswer, streakView, addDays, cleanHolidays, frozenWeek, weekOf, workDays };
if (typeof module !== 'undefined') Object.assign(module.exports, { recallView, recallAnswer, weekNumber });
if (typeof module !== 'undefined') Object.assign(module.exports, { studyBreak, studyDays, withStudy });
if (typeof module !== 'undefined') Object.assign(module.exports, { PRACTICE_TOOLS, cleanCounts, addCounts, practiceStats });
if (typeof module !== 'undefined') Object.assign(module.exports, { UNIT_COURSES, carriedOver, officialUnit, unitPassesOf, passesView, savePass });
if (typeof module !== 'undefined') Object.assign(module.exports, { BUILDS_ON, FINAL_SOURCE, FINAL_PARTS, finalMarks, supportBefore, beforeGroups, beforeReasons, movedOn });
if (typeof module !== 'undefined') Object.assign(module.exports, { PROJECT_STAGES, projectWindows, projectDates, projectWeek, readProject, applyProject, saveProject, teachProject, projectView, myProjects, projectNotices, projectFlags, projectsView });
if (typeof module !== 'undefined') Object.assign(module.exports, { githubProfile, githubCode, githubOf, readCode, studentCode, teacherCode, myCode, codeNotices, codeToLookAt, codeView });
if (typeof module !== 'undefined') Object.assign(module.exports, { readGrowth, applyGrowth, saveGrowth, teachGrowth, growthAsking, growthView, growthNotices, strengthsView });
