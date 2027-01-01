// Course pages: the hub (index.html), a course (course.html?c=higher)
// and a notes page (notes.html?c=higher&n=twos-complement).
// All content comes from the JSON files in courses/data/.

const TYPES = {
  notes:    { label: 'Notes',    plural: 'Notes',    icon: '📄' },
  slides:   { label: 'Slides',   plural: 'Slides',   icon: '🖼️' },
  video:    { label: 'Video',    plural: 'Videos',   icon: '▶️' },
  quiz:     { label: 'Quiz',     plural: 'Quizzes',  icon: '❓' },
  practice: { label: 'Practice', plural: 'Practice', icon: '🧠' },
  sheet:    { label: 'Sheet',    plural: 'Sheets',   icon: '📊' },
  task:     { label: 'Task',     plural: 'Tasks',    icon: '✏️' },
  code:     { label: 'Source code', plural: 'Source code', icon: '💻' },
  link:     { label: 'Website',  plural: 'Websites', icon: '🔗' }
};

/** A practice or quiz score's name: the item it was opened from, or the page when it was opened on its own. */
const PRACTICE_NAMES = { twos: "Two's complement", floatingpoint: 'Floating point', p2pc: 'Pseudocode → Python', htmlcss: 'HTML and CSS', php: 'PHP and databases', sql: 'SQL and databases' };
const practiceName = score => (score.unit ? score.item : PRACTICE_NAMES[score.resource] || score.resource || score.item);

const params = new URLSearchParams(location.search);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function isAbsolute(url) { return /^https?:\/\//.test(url); }

/**
 * The site used to live at csteachian.github.io/csteach-resources, and links saved in the Lessons
 * sheet may still say so. Point them at wherever the site is now, so those pages count as part
 * of this site: they open in the pop-up viewer and practice scores are saved.
 */
function currentSiteUrl(url) {
  return typeof url === 'string' ? url.trim().replace(/^https?:\/\/csteachian\.github\.io\/csteach-resources(?:\/|$)/i, () => SITE_ROOT) : url;
}

// Other practice pages (SQL Simulator, Signal Room…) are published here, and open in the pop-up too.
const PRACTICE_ORIGIN = 'https://csteachian.github.io';

/** For a page on this site or on PRACTICE_ORIGIN, the address to show it inside the pop-up viewer. */
function sameSiteEmbed(href) {
  const url = new URL(href, location.href);
  if (url.origin !== location.origin && url.origin !== PRACTICE_ORIGIN) return null;
  url.searchParams.set('embed', '1');
  return url.href;
}

/**
 * Edpuzzle addresses for a link or a pasted embed code: { href, embed }, or null if it can't be
 * shown on the page. Edpuzzle only lets its /embed/ pages appear inside other sites, and has
 * them for assignments and for shared videos. Its /quiz/ pages are the teacher's editor.
 */
function edpuzzleTarget(link) {
  const text = String(link || '').replace(/&amp;/g, '&');
  const ready = text.match(/https?:\/\/(?:www\.)?edpuzzle\.com\/embed\/([^\s"'<>]+)/i);
  const page = text.match(/https?:\/\/(?:www\.)?edpuzzle\.com\/(media|assignments)\/([\w-]+)/i);
  if (!ready && !page) return null;
  const path = ready ? ready[1] : page[1].toLowerCase() === 'media' ? `media/${page[2]}` : `assignments/${page[2]}/watch`;
  return { href: `https://edpuzzle.com/${path}`, embed: `https://edpuzzle.com/embed/${path}` };
}

/** True for an Edpuzzle quiz editor link, which asks students for a teacher sign-in. */
function isEdpuzzleEditor(link) { return /^https?:\/\/(?:www\.)?edpuzzle\.com\/quiz\//i.test(String(link || '').trim()); }

/** Where an item goes, and whether it opens in the built-in viewer. */
function itemTarget(item, courseId) {
  const edpuzzle = edpuzzleTarget(item.url);
  if (edpuzzle) return edpuzzle;
  const url = currentSiteUrl(item.url);
  switch (item.type) {
    case 'notes': {
      const href = url || `notes.html?c=${encodeURIComponent(courseId)}&n=${encodeURIComponent(item.notes)}`;
      const embed = sameSiteEmbed(href);
      return embed ? { href, embed } : { href, external: true };
    }
    case 'slides':
      return {
        href: `https://docs.google.com/presentation/d/${item.slides}/present`,
        embed: `https://docs.google.com/presentation/d/${item.slides}/embed?start=false&loop=false`
      };
    case 'video':
      return {
        href: `https://www.youtube.com/watch?v=${item.youtube}`,
        embed: `https://www.youtube-nocookie.com/embed/${item.youtube}?rel=0`
      };
    case 'practice': {
      // Practice pages in this repository are given relative to the site root.
      const href = isAbsolute(url) ? url : '../' + url;
      const embed = sameSiteEmbed(href);
      return embed ? { href, embed } : { href, external: true };
    }
    default:
      return { href: url, external: true };
  }
}

/**
 * A clickable tile for one resource. Options (used by the student page):
 *   onOpen(item)            called whenever the tile is opened
 *   onEmbed(item, target)   replaces the built-in viewer for slides, videos and Edpuzzle
 */
function itemTile(item, courseId, opts = {}) {
  const type = TYPES[item.type] ? item.type : 'link';
  const target = itemTarget(item, courseId);
  const tile = el(target.href ? 'a' : 'div', 'item' + (target.href ? '' : ' no-link'));
  if (target.href) tile.href = target.href;
  if (target.external || target.embed) { tile.target = '_blank'; tile.rel = 'noopener'; }
  if (target.href && opts.onOpen) {
    tile.addEventListener('click', () => opts.onOpen(item));
    tile.addEventListener('auxclick', e => { if (e.button === 1) opts.onOpen(item); }); // middle-click to a new tab
  }
  if (target.embed) {
    tile.addEventListener('click', e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // let the browser open a new tab
      e.preventDefault();
      if (opts.onEmbed) opts.onEmbed(item, target);
      else openViewer(item.title, target.embed, target.href);
    });
  }
  const icon = el('span', `item-icon t-${type}`, TYPES[type].icon);
  const text = el('span', 'item-text');
  text.append(el('span', 'item-title', item.title), el('span', `item-type t-${type}`, TYPES[type].label));
  tile.append(icon, text);
  return tile;
}

/* ── Viewer for slides, videos, Edpuzzle and quizzes ──
 * content is the address to show, or an element (a quiz). With no openUrl there is no new tab button.
 */
function openViewer(title, content, openUrl) {
  document.getElementById('viewerTitle').textContent = title;
  const open = document.getElementById('viewerOpen');
  open.hidden = !openUrl;
  if (openUrl) open.href = openUrl;
  const frame = document.getElementById('viewerFrame');
  frame.innerHTML = '';
  // Notes, practice and Edpuzzle pages are taller than slides and videos.
  frame.classList.toggle('tall', !/docs\.google\.com|youtube/.test(content));
  if (content instanceof Node) {
    frame.appendChild(content);
  } else {
    const iframe = document.createElement('iframe');
    iframe.src = content;
    iframe.title = title;
    iframe.allow = 'autoplay; fullscreen; picture-in-picture';
    iframe.allowFullscreen = true;
    frame.appendChild(iframe);
  }
  document.getElementById('viewer').classList.add('show');
  document.getElementById('viewerClose').focus();
}

function closeViewer() {
  document.getElementById('viewer').classList.remove('show');
  document.dispatchEvent(new Event('viewerclosed'));
  document.getElementById('viewerFrame').innerHTML = ''; // stops a playing video
}

function setupViewer() {
  const viewer = document.getElementById('viewer');
  if (!viewer) return;
  document.getElementById('viewerClose').addEventListener('click', closeViewer);
  viewer.addEventListener('click', e => { if (e.target === viewer) closeViewer(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeViewer(); });
}

/**
 * The teacher dashboard link on the hub is only shown when the course sheet has said the
 * signed-in Google account is in Admins (on signing in, or by opening courses/admin/). This only hides the link: the course sheet refuses anyone not in Admins.
 */
function showAdminLink() {
  const link = document.getElementById('adminLink');
  const admin = localStorage.getItem('csteach-admin');
  const user = signedInUser();
  if (!link) return;
  link.hidden = !admin || !user || user.email !== admin.toLowerCase();
}
window.addEventListener('csteach-admin-change', () => showAdminLink());

/* ── Course names ──
 * Course names and emoji start in data/courses.json, but a teacher can change them in the
 * Courses tab of the course sheet (or in the course builder). The sheet's names are fetched
 * from the Apps Script (no sign-in needed: names aren't secret) and kept in this browser for
 * 10 minutes, so most pages don't wait for them.
 */
/* ── Demo review (lessons page and notifications page) ──
 * The demo student's Higher course starts with the teacher asking for a review of step 1,
 * with a support item given to them to do first, as it would be in the sheet.
 */
const DEMO_STUDENT = 'demo.student@example.org';
function demoReviewExtra(siteRoot) {
  return { course: 'higher', unit: 'cs', step: 1, type: 'practice', kind: 'support', students: DEMO_STUDENT,
    title: 'Binary practice from our group session', link: siteRoot };
}
function demoReviewSeed() {
  return [{ email: DEMO_STUDENT, course: 'higher', unit: 'cs', step: 1, item: 'Review', event: 'review-request',
    detail: 'Binary group: we worked through conversions on the whiteboard', time: new Date(Date.now() - 86400000).toISOString() }];
}

/** The demo course files have no step focus names, so each step borrows its first lesson's title. */
function demoFocus(rows) {
  rows.forEach(l => { if (!l.focus) l.focus = (rows.find(x => x.unit === l.unit && x.step === l.step) || l).title.replace(/^(Lesson|SDD)\s*\d+\w*\s*[-–:]\s*/i, ''); });
  return rows;
}

/**
 * Example links to other levels, as they would be in the Links tab. The lessons they point at
 * come from the demo courses (demoLinkedLessons), or are web pages.
 */
const DEMO_LINKS = [
  { course: 'higher', unit: 'cs', step: 1, level: 'easier', to_course: 'n5', title: 'National 5 course site', link: 'https://n5cs.csteach.uk' },
  { course: 'higher', unit: 'cs', step: 1, level: 'easier', to_course: 'bge', title: 'Human Binary Calculator', link: 'https://csteachian.github.io/HumanBinaryCalculator/' },
  { course: 'higher', unit: 'sdd', step: 16, level: 'harder', to_course: 'ah', to_unit: 'sdd', to_step: 3, title: 'AH SD 3 Standard Algorithms - Binary Search' },
  { course: 'higher', unit: 'dbdd', step: 1, level: 'harder', to_course: 'ah', to_unit: 'dbdd', to_step: 3, title: 'DBDD 304 - Data Dictionary' },
  { course: 'higher', unit: 'dbdd', step: 2, level: 'harder', to_course: 'ah', to_unit: 'dbdd', to_step: 1, title: 'AH DBDD 1 ERD - Strong and Weak Entities' },
  { course: 'ah', unit: 'sdd', step: 3, level: 'easier', to_course: 'higher', to_unit: 'sdd', to_step: 16, title: 'SDD 805 - Linear Search & Counting Occurrences' },
  { course: 'ah', unit: 'dbdd', step: 1, level: 'easier', to_course: 'higher', to_unit: 'dbdd', to_step: 2, title: 'DBDD 1503 - ERD & EOD' }
];

/** An example quiz for the demo, as it would be in the Quizzes tab. */
const DEMO_QUIZZES = [
  { question: 'Which of these best describes the Waterfall methodology?', options: 'Each stage is finished before the next one starts\nWork is done in short sprints\nThe client tests a new version every week', answer: 'Each stage is finished before the next one starts', feedback: 'Think about how water flows: one way, a level at a time.' },
  { question: 'Which of these are stages in Waterfall?', options: 'Analysis\nDesign\nDaily stand-up\nTesting', answer: 'Analysis\nDesign\nTesting', feedback: 'One of these belongs to Agile.' },
  { question: 'Which stage comes straight after Analysis?', options: '', answer: 'Design\nThe design stage', feedback: '' }
].map(q => Object.assign({ course: 'higher', quiz: 'Waterfall quiz' }, q));

/** The demo's pass mark: 80% in every quiz in one unit. */
const DEMO_PASS_MARKS = { 'higher|sdd': 80 };

/** Lessons rows of the other demo courses that this course's example links point at. base is the path to courses/. */
async function demoLinkedLessons(courseId, base) {
  const ids = [...new Set(DEMO_LINKS.filter(l => l.course === courseId && !l.link).map(l => l.to_course).concat(LEVEL_BEFORE[courseId] || []))];
  const files = await Promise.all(ids.map(id => loadJSON(`${base}data/${id}.json`)));
  return files.flatMap(file => demoFocus(lessonRows(file, new URL(base + '../', location.href).href)));
}

/** In the demo of a course for official unit passes: the lessons it shares with another course, and what the student did there. */
async function demoUnitLessons(courseId, base) {
  const about = UNIT_COURSES[courseId];
  return about && about.from ? demoFocus(lessonRows(await loadJSON(`${base}data/${about.from}.json`), new URL(base + '../', location.href).href)) : [];
}
function demoUnitWork(courseId, lessons) {
  const about = UNIT_COURSES[courseId];
  if (!about || !about.from) return [];
  const done = /^Lesson (30[3-6]|10[16]|311a|401|202|210a) /;
  return lessons.filter(l => l.course === about.from && done.test(l.title)).map(l => ({ email: DEMO_STUDENT, course: l.course, unit: l.unit, step: l.step, completed: '2026-11-20T10:00:00.000Z' }));
}
const DEMO_UNIT_PASSES = [
  { email: DEMO_STUDENT, course: 'n5units', unit: 'sdd', standards: '1.1, 1.2, 1.3, 2.1, 2.2, 2.3', passed: '2026-12-11' },
  { email: DEMO_STUDENT, course: 'n5units', unit: 'isdd', standards: '1.1, 1.3', passed: '' },
  { email: DEMO_STUDENT, course: 'npa-esports', unit: 'game-performance', standards: '1a, 1c, 2b, 3a, 3b', passed: '' }
];

/** A day such as 2026-12-11 as "11 December 2026". */
const longDay = day => new Date(day + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** What the demo student rated in the course before this one. The first ones were hard, and steps here build on them. */
function demoBefore(email, courseId) {
  const rated = { higher: [['cs', 1, 2], ['cs', 3, 1], ['cs', 5, 4]], ah: [['dbdd', 2, 2], ['sdd', 9, 1], ['dbdd', 1, 4]] }[courseId] || [];
  return rated.map(([unit, step, rating]) => ({ email, course: LEVEL_BEFORE[courseId], unit, step, item: 'Confidence', event: 'confidence', detail: String(rating), time: new Date(Date.now() - 200 * 86400000).toISOString() }));
}

/** The demo student's saved progress and activity for one course (from the lessons page demo). */
function demoSaved(courseId) {
  const stored = JSON.parse(localStorage.getItem(`csteach-demo-progress-${courseId}`) || '{}');
  return {
    progress: Array.isArray(stored.progress) ? stored.progress : [],
    activity: Array.isArray(stored.activity) ? stored.activity : (courseId === 'higher' ? demoReviewSeed() : []),
    badges: Array.isArray(stored.badges) ? stored.badges : [],
    scores: Array.isArray(stored.scores) ? stored.scores : []
  };
}

/* ── The study timer ──
 * The session going on now is kept in this browser with the time it was set going, so it carries on while the
 * student is on other pages. The menu (sidebar.js) shows it on every page, and adds it to their activity at the end.
 *   { email, phase: 'work' | 'save' | 'saved' | 'break', item, course, planned, started, ran, since, … }
 * ran is the milliseconds studied before the last pause, and since is when it was last set going (null when paused).
 * minutes and ended are added when it stops, and breakEnd is for a break.
 */
const STUDY_KEY = 'csteach-study';
const DEMO_STUDY_KEY = 'csteach-demo-study'; // the demo student's finished sessions, as Activity rows

/** This person's session, or null. A break or a saved session is forgotten after half an hour. */
function readStudy(email) {
  try {
    const s = JSON.parse(localStorage.getItem(STUDY_KEY));
    if (!s || !s.phase || !email || s.email !== String(email).toLowerCase()) return null;
    const over = s.phase === 'break' ? s.breakEnd : s.phase === 'saved' ? s.ended : 0;
    return over && Date.now() - over > 30 * 60000 ? null : s;
  } catch (err) { return null; }
}

function writeStudy(s) {
  if (s) localStorage.setItem(STUDY_KEY, JSON.stringify(s));
  else localStorage.removeItem(STUDY_KEY);
  window.dispatchEvent(new Event('csteach-study-change'));
}

/** The time left: { ms, ran, up, text }. up is true once it has run out. */
function studyClock(s) {
  const now = Date.now(), length = (s.planned || 0) * 60000;
  const ran = s.phase === 'break' ? length - (s.breakEnd - now) : Math.min(length, s.ran + (s.since ? Math.max(0, now - s.since) : 0));
  const ms = Math.max(0, length - ran), t = Math.ceil(ms / 1000);
  return { ms, ran, up: !ms, text: `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` };
}

/** Stops the clock, ready to be saved. Less than half a minute isn't kept. */
function stopStudy(s) {
  const { ran, up } = studyClock(s);
  writeStudy(ran < 30000 ? null : Object.assign(s, { phase: 'save', ran, since: null, timeUp: up, minutes: Math.max(1, Math.round(ran / 60000)), ended: Date.now() }));
}

/**
 * Adds a stopped session to the student's activity. If that fails it is tried again a minute later, on any page.
 * tried is kept with the session so two tabs don't both send it (the sheet ignores a second copy anyway).
 */
async function saveStudy(email, demo, base) {
  const s = readStudy(email);
  if (!s || s.phase !== 'save' || Date.now() - (s.tried || 0) < 60000) return;
  if (demo && typeof studyRow !== 'function') return; // a page without the rules
  writeStudy(Object.assign(s, { tried: Date.now(), error: '' }));
  const change = more => { const now = readStudy(email); if (now && now.phase === 'save' && now.started === s.started) writeStudy(Object.assign(now, more)); };
  const request = { action: 'study', course: s.course, item: s.item, minutes: s.minutes, started: s.started };
  try {
    let result = {};
    if (demo) {
      const rows = demoStudy();
      const made = studyRow(DEMO_STUDENT, s.course, request, { access: [{ email: DEMO_STUDENT, course: s.course }], activity: rows });
      if (!made.ok) throw new Error(made.error);
      if (made.row) localStorage.setItem(DEMO_STUDY_KEY, JSON.stringify(rows.concat(Object.assign(made.row, { time: new Date().toISOString() }))));
    } else result = await askSheet(await loadJSON(base + 'data/vle-config.json'), request);
    change({ phase: 'saved' });
    window.dispatchEvent(new CustomEvent('csteach-study-saved', { detail: result.streak }));
  } catch (err) {
    change({ error: /unknown action/i.test(err.message) ? "Study sessions haven't been switched on yet. Your teacher needs to update the course sheet's script." : err.message });
  }
}

/** The demo student's study sessions: two made-up ones, and any done in this browser. */
function demoStudy() {
  const saved = JSON.parse(localStorage.getItem(DEMO_STUDY_KEY) || 'null');
  if (saved) return saved;
  return [[1, 25, 'Floating point'], [6, 40, "Two's complement"]].map(([days, minutes, item]) => {
    const time = new Date(Date.now() - days * 86400000).toISOString();
    return { email: DEMO_STUDENT, course: 'higher', unit: '', step: '', item, event: 'study', detail: `${minutes} | ${time}`, time };
  });
}

/* ── Demo marks (dashboard, markbook and My courses) ──
 * The made-up class on the teacher pages, and its Marks tab. Marks changed in the markbook demo
 * are kept in this browser, so the dashboard demo shows them too.
 */
const DEMO_CLASS = ['amy.b', 'ben.c', 'chloe.d', 'daniel.e', 'erin.f', 'finlay.g', 'grace.h', 'harris.i', 'isla.j', 'jack.k', 'katie.l', 'lewis.m'];
const DEMO_MARKS_KEY = 'csteach-demo-marks';
const demoDay = days => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

function demoMarks() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_MARKS_KEY) || 'null');
    if (Array.isArray(saved)) return saved;
  } catch (err) { /* start again */ }
  const task = (about, marks) => DEMO_CLASS.map((who, i) => Object.assign({ email: who + '@demo-school.org', course: 'higher', mark: marks[i] }, about)).filter(r => r.mark != null);
  return [].concat(
    task({ unit: 'cs', step: 1, source: 'Achieve', task: 'Binary homework', max: 20, date: demoDay(16), released: 'yes' }, [18, 9, 14, 7, 16, 12, 20, null, 15, 11, 17, 13]),
    task({ unit: 'cs', step: '', source: 'Check test', task: 'Computer Systems check test', max: 30, date: demoDay(4), released: 'yes' }, [26, 13, 21, 12, 24, 17, 29, 15, null, 18, 25, 16]));
}

/** What is in the demo check tests, as in the CheckTests tab. */
const DEMO_CHECK_TESTS_KEY = 'csteach-demo-check-tests';
function demoCheckTests() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_CHECK_TESTS_KEY) || 'null');
    if (Array.isArray(saved)) return saved;
  } catch (err) { /* start again */ }
  return [
    { course: 'higher', unit: 'cs', source: 'Check test', task: 'Computer Systems check test', revision: '',
      topics: 'Data representation | 14 | two\'s complement, floating point, Unicode, vector and bitmap graphics\nComputer structure | 8 | fetch-execute cycle, buses, performance\nSecurity | 8 | Computer Misuse Act, tracking cookies, encryption',
      questions: '1 | Data representation\n2a | Data representation\n2b | Data representation\n3 | Computer structure\n4 | Computer structure\n5 | Security' },
    { course: 'higher', unit: 'dbdd', source: 'Check test', task: 'Databases check test',
      topics: 'Analysis | 2 | end-user and functional requirements\nDatabase design | 8 | entity-relationship diagrams, compound keys, data dictionaries\nQuery design | 3 | fields and calculations, search criteria, grouping, sort order\nSQL | 7 | aggregate functions, aliases, GROUP BY, ORDER BY',
      questions: '1 | Analysis\n2a | Database design\n2b | Database design\n3 | Query design\n4a | SQL\n4b | SQL',
      revision: 're-read my notes\nmade flashcards or summary notes\ndid past paper or class questions\npractised writing SQL by hand\npractised drawing ER diagrams\nasked someone for help\nrevised with a friend' }];
}

/** What the made-up class wrote after the check test, as in the Reflections tab. */
function demoClassReflections() {
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const wrote = (who, ago, status, answers) => ({ email: who + '@demo-school.org', course: 'higher', unit: 'cs', source: 'Check test', task: 'Computer Systems check test', status,
    answers: JSON.stringify(answers), time: new Date(Date.now() - ago * 86400000).toISOString() });
  const rated = (...levels) => ['Data representation', 'Computer structure', 'Security'].map((name, i) => ({ name, before: levels[i][0], now: levels[i][1] }));
  return [
    wrote('amy.b', 3, 'done', { predicted: 24, why: 'I had done two past papers, so I knew roughly what I would get.', started: 'a week or more before', did: ['did past paper or class questions'], useful: 'Past paper questions with the marking instructions', change: 'Practise the longer explain questions',
      topics: rated('GG', 'GA', 'GG'), lost: [{ q: '3', topic: 'Computer structure', marks: 3, code: 'V', fix: 'Name the address bus and data bus in each step' }, { q: '5', topic: 'Security', marks: 1, code: 'Q', fix: 'It asked for two reasons' }],
      plan: [{ what: 'Write out the fetch-execute cycle from memory, naming each bus, then check it', resource: 'Computer structure notes', when: day(-1), done: true }], reviews: [{ what: 'Write out the fetch-execute cycle from memory, naming each bus, then check it', when: day(-1), did: 'I wrote it out three times and got every step right on the last one.', question: 'Does the control bus carry the read signal, or is that a separate line?', time: new Date(Date.now() - 3600000).toISOString() }], retest: { topic: 'Fetch-execute cycle', date: day(10), mark: 7, max: 8 }, chat: 'no' }),
    wrote('ben.c', 2, 'done', { predicted: 20, why: 'I thought reading my notes would be enough.', started: 'the night before', did: ['re-read my notes'], useful: 'Reading over binary', change: 'Start a week before and do questions, not just reading',
      topics: rated('AR', 'AA', 'GA'), furthest: 'Data representation. I thought I knew it but I could not do negative numbers.', lost: [{ q: '2a', topic: 'Data representation', marks: 5, code: 'K', fix: 'Flip the bits and add 1' }, { q: '2b', topic: 'Data representation', marks: 6, code: 'K', fix: 'Find the mantissa first, then the exponent' }, { q: '3', topic: 'Computer structure', marks: 6, code: 'V', fix: 'Say what each bus carries' }],
      plan: [{ what: 'Convert 5 negative numbers to 8-bit two\'s complement and check each one', resource: 'Two\'s complement practice page', when: day(1) }, { what: 'Watch the floating point video and do 3 examples', resource: 'Course videos', when: day(4) }], retest: { topic: 'Binary numbers', date: day(8), mark: 10, max: 14 }, help: 'Going over floating point again with negative exponents', chat: 'yes' }),
    wrote('erin.f', 2, 'done', { predicted: 24, started: '2 to 3 days before', did: ['made flashcards or summary notes', 'revised with a friend'], useful: 'Flashcards', change: 'Read the question twice',
      topics: rated('GG', 'AA', 'AG'), lost: [{ q: '3', topic: 'Computer structure', marks: 4, code: 'Q', fix: 'It said explain, and I only described' }, { q: '4', topic: 'Computer structure', marks: 2, code: 'V', fix: 'Say why more cache helps' }],
      plan: [{ what: 'Answer 4 explain questions and underline the reason in each one', resource: 'Past papers', when: day(2) }], help: 'More examples of what a full mark explain answer looks like', chat: 'no' }),
    wrote('grace.h', 1, 'started', { predicted: 27 })
  ];
}

/** The demo student's reflections, kept in this browser. */
const DEMO_REFLECTIONS_KEY = 'csteach-demo-reflections';
function demoStudentReflections() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_REFLECTIONS_KEY) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch (err) { return []; }
}

/** The demo student's marks as the course sheet would send them, for the courses they have. */
function demoMyMarks(courses) {
  return myMarks(DEMO_STUDENT, { access: courses.map(course => ({ email: DEMO_STUDENT, course })), marks: demoStudentMarks(), reflections: demoStudentReflections(), checkTests: demoCheckTests() });
}

/** The demo student's own marks on My courses. */
const DEMO_HIDDEN_KEY = 'csteach-demo-hidden-marks';
function demoStudentMarks() {
  const mine = about => Object.assign({ email: DEMO_STUDENT, course: 'higher', released: 'yes' }, about);
  const hidden = JSON.parse(localStorage.getItem(DEMO_HIDDEN_KEY) || '[]');
  return [mine({ unit: 'cs', source: 'Achieve', task: 'Binary homework', mark: 16, max: 20, date: demoDay(16) }),
    mine({ unit: 'dbdd', source: 'Check test', task: 'Databases check test', mark: 13, max: 20, date: demoDay(9) })].map(m => Object.assign(m, { hidden: hidden.includes(taskKey(m)) ? 'yes' : '' }));
}

/* ── My project: used by the student's page and the teacher's ── */
/** "Label: text", or "A question? text". */
function labelled(label, text) {
  const p = el('p', 'p-words');
  p.append(el('b', null, label + (/[?!.)]$/.test(label) ? ' ' : ': ')), text);
  return p;
}
/** A project as the student submitted it, with the thinking that led to it. */
function originalCard(o) {
  const box = el('article', 'p-kept');
  box.append(el('h3', null, o.title || 'My project'), el('p', 'p-sub', `Submitted on ${longDay(streakDay(o.at))}`));
  [['Making', 'what'], ['For', 'who'], ['Why it matters', 'why'], [PROJECT_CONNECT, 'connect']].concat(PROJECT_PROTO.filter(p => p.key !== 'link').map(p => [p.label, p.key])).filter(([, key]) => o[key]).forEach(([label, key]) => box.appendChild(labelled(label, o[key])));
  if (/^https?:\/\//i.test(o.link || '')) {
    const a = el('a', null, 'Open it ↗');
    a.href = o.link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    const links = el('p', 'p-links');
    links.appendChild(a);
    box.appendChild(links);
  }
  const notes = PROJECT_STAGES.filter(s => (o.notes || {})[s.id]);
  if (notes.length) {
    const more = el('details');
    more.append(el('summary', null, 'The thinking behind it'), ...notes.map(s => labelled(s.title, o.notes[s.id])));
    box.appendChild(more);
  }
  return box;
}

/* ── Source code on GitHub: used by the lessons page (code.js) and the teacher's page ── */
const newCodeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** The links, questions, comments and replies about one piece of code. viewer is 'student' or 'teacher'. */
function codeThread(messages, viewer) {
  const list = el('ol', 'code-thread');
  messages.forEach((m, i) => {
    const mine = m.by === viewer, who = mine ? 'You' : m.by === 'teacher' ? 'Your teacher' : 'They';
    const what = m.kind === 'share' ? (messages.slice(0, i).some(x => x.kind === 'share') ? 'shared an update' : 'shared a link') : m.kind === 'question' ? 'asked' : m.kind === 'comment' ? 'commented' : 'replied';
    const item = el('li', `code-msg by-${m.by}`);
    const time = el('span', 'code-when', new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
    const top = el('p', 'code-who', `${who} ${what} `);
    top.appendChild(time);
    item.appendChild(top);
    if (m.link) item.appendChild(codeLink(m.link));
    if (m.text) item.appendChild(el('p', 'code-text', m.text));
    list.appendChild(item);
  });
  return list;
}

/** A link to GitHub, without the https://. Anything else in the sheet is shown as text. */
function codeLink(link) {
  const ok = /^https:\/\/(gist\.)?github\.com\//.test(link);
  const a = el(ok ? 'a' : 'span', 'code-link', link.replace(/^https:\/\//, '') + (ok ? ' ↗' : ''));
  if (ok) { a.href = link; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  return a;
}

/* ── Source code in the demo ──
 * The student's and the teacher's demo pages share these rows in this browser, so code shared in the lessons demo can be
 * answered on the teacher's page, and the answer read back in the lessons.
 */
const DEMO_CODE_ITEM = { course: 'higher', unit: 'wdd', step: 1, type: 'code', kind: '', students: '', title: 'Share the code for your home page', link: '' };
const DEMO_CODE_KEY = 'csteach-demo-code', DEMO_PROFILE_KEY = 'csteach-demo-profile';
function demoCode() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_CODE_KEY));
    if (Array.isArray(saved)) return saved;
  } catch (err) { /* start again */ }
  const ago = hours => new Date(Date.now() - hours * 3600000).toISOString();
  const row = (name, link, messages, more) => ({ email: name + '@demo-school.org', course: 'higher', unit: 'wdd', step: 1, item: DEMO_CODE_ITEM.title, messages: Object.assign({ link, messages }, more) });
  const share = (id, hours, link, text) => ({ id, by: 'student', kind: 'share', link, text, at: ago(hours) });
  const amy = 'https://github.com/example-amy/kennel-site', ben = 'https://github.com/example-ben/home-page', erin = 'https://github.com/example-erin/band-site';
  return [row('amy.b', amy, [share('demo1', 20, amy, 'The nav bar works but the footer is in the wrong place.')]),
    row('ben.c', ben, [share('demo2', 50, ben, ''), { id: 'demo3', by: 'teacher', kind: 'question', text: 'Why did you use an id for the headings and not a class?', at: ago(30) }, { id: 'demo4', by: 'student', kind: 'reply', text: 'I thought they were the same. I need a class because there are three headings.', at: ago(3) }], { looked: ago(30), seen: ago(30), answered: ago(30) }),
    row('erin.f', erin, [share('demo5', 70, erin, ''), { id: 'demo6', by: 'teacher', kind: 'comment', text: 'Your file names are clear, and the styles are all in one place.', at: ago(48) }], { looked: ago(48) })];
}
const saveDemoCode = rows => localStorage.setItem(DEMO_CODE_KEY, JSON.stringify(rows));
/** How many of the teacher's messages the demo student has still to answer or read. */
const demoCodeToDo = () => codeNotices(DEMO_STUDENT, demoCode(), { access: [{ email: DEMO_STUDENT, course: 'higher', units: 'all' }], lessons: [DEMO_CODE_ITEM] }).filter(n => n.open).length;
const demoGithub = () => localStorage.getItem(DEMO_PROFILE_KEY) || '';

/* ── My project in the demo ── */
const DEMO_PROJECT_KEY = 'csteach-demo-project';
/** The demo student's project, as projectView reads it. The course runs from last week, for six weeks. */
function demoProject() {
  let answers;
  try { answers = JSON.parse(localStorage.getItem(DEMO_PROJECT_KEY)); } catch (err) { /* start again */ }
  return { access: [{ email: DEMO_STUDENT, course: 'n5', units: 'all' }], holidays: [], projectWindows: { n5: { start: demoDay(9), end: demoDay(-33) } },
    projects: answers ? [{ email: DEMO_STUDENT, course: 'n5', answers }] : [] };
}

/* ── How far I've come in the demo ──
 * The demo student has been on National 5 and then Higher, so there is something to look back at. What is changed on the page is kept in this browser.
 */
const DEMO_GROWTH_KEY = 'csteach-demo-growth';
const demoAgo = days => new Date(Date.now() - days * 86400000).toISOString();
function demoGrowth() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_GROWTH_KEY));
    if (saved) return saved;
  } catch (err) { /* start again */ }
  const year = Number(growthPeriod(ukDay(new Date())).slice(0, 4)) - 1;
  const wrote = (half, share, enjoyed, surprised, next) => ({ period: `${year}-${half}`, at: `${year}-${half === 1 ? '03-10' : '12-08'}T12:00:00.000Z`, share, text: { enjoyed, surprised, next } });
  return { skipped: [], beyond: { matters: 'I play the fiddle, and I help at a dog kennels on Saturdays.', meets: '' }, answers: [
    wrote(1, false, 'The lessons where we got the answer quickly.', 'How long it takes to find one missing bracket.', 'Making a game, if it isn’t too hard.'),
    wrote(2, true, 'Getting stuck on my kennel website for two days, then working out why the prices wouldn’t line up.', 'People ask me for help with their programs now.', 'Something for the kennels that saves the bookings.')
  ], strengths: [
    { id: 'demos1', text: 'You ask “what happens if…?” before anyone else does. That’s how good testers think.', at: demoAgo(70), seen: true },
    { id: 'demos2', text: 'You explained loops to Ben so clearly that he fixed his own program. You’re good at seeing where someone else is stuck.', at: demoAgo(2), seen: false }] };
}
/** Everything growthView reads for the demo student. lessons are the demo courses' rows, with their focus. */
function demoGrowthData(lessons) {
  const rated = (course, unit, step, ...ratings) => ratings.map(([days, rating]) => ({ course, unit, step, event: 'confidence', detail: rating, time: demoAgo(days) }));
  const test = (course, unit, task, days, useful, change) => ({ course, unit, source: 'Check test', task, status: 'done', time: demoAgo(days), answers: JSON.stringify({ useful, change }) });
  return { lessons, holidays: [], growth: demoGrowth(), marks: [],
    activity: [].concat(rated('n5', 'sdd', 3, [300, 1], [250, 2], [200, 4]), rated('n5', 'cs', 2, [320, 2], [280, 3]), rated('higher', 'cs', 2, [60, 1], [20, 3]),
      { course: 'higher', unit: 'cs', step: 2, event: 'review', detail: 'I did five examples on paper and explained the last one to Erin.', time: demoAgo(20) }),
    reflections: [test('n5', 'cs', 'Computer Systems check test', 280, 'Reading over my notes the night before.', 'Start earlier.'),
      test('higher', 'dbdd', 'Databases check test', 9, 'Writing SQL by hand, then checking it on the practice page.', 'Explain my answers out loud, because that shows me what I don’t know.')],
    projects: [{ course: 'n5', answers: { originals: [{ id: 'demoo1', at: demoAgo(215), title: 'Kennel website', what: 'A site for the dog kennels where I help out.', proud: 'The price table, because I worked out how to line it up.', link: '' }] } }],
    code: [{ course: 'higher', item: 'Share the code for your guessing game', messages: { link: 'https://github.com/example-student/guessing-game', messages: [{ id: 'democ1', by: 'student', kind: 'share', at: demoAgo(40) }] } }] };
}
const demoGrowthNotices = () => growthNotices(demoGrowth(), ukDay(new Date()), []);
const demoGrowthToDo = () => demoGrowthNotices().filter(n => n.open).length;

const NAMES_KEY = 'csteach-course-names';
const NAMES_FRESH_MS = 10 * 60 * 1000;

let namesRequest = null; // one request at a time, shared by the page and the sidebar
function fetchCourseNames(config) {
  if (!namesRequest) namesRequest = requestCourseNames(config).finally(() => { namesRequest = null; });
  return namesRequest;
}

async function requestCourseNames(config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(config.scriptUrl + '?action=names', { signal: controller.signal });
    const result = await response.json();
    if (!result.ok || !result.names) return null;
    localStorage.setItem(NAMES_KEY, JSON.stringify({ at: Date.now(), names: result.names }));
    return result.names;
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Names from the sheet: { id: { title, emoji } }. onChange(names) is called if newer ones arrive later. */
async function courseNames(config, onChange) {
  if (!config || !config.scriptUrl || params.has('demo')) return {};
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(NAMES_KEY) || 'null'); } catch (err) { /* ignore */ }
  if (cached && Date.now() - cached.at < NAMES_FRESH_MS) return cached.names;
  // A page that can redraw (onChange) shows what it has now and updates when the sheet answers.
  if (cached || onChange) {
    const had = cached ? cached.names : {};
    fetchCourseNames(config).then(names => {
      if (names && onChange && JSON.stringify(names) !== JSON.stringify(had)) onChange(names);
    });
    return had;
  }
  return (await fetchCourseNames(config)) || {};
}

/** Puts the sheet's names into courses.json's entries, and adds courses that only the sheet knows. */
function applyCourseNames(hub, names) {
  const all = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []);
  Object.keys(names || {}).forEach(id => {
    const named = names[id];
    let entry = all.find(c => c.id === id);
    if (!entry) { entry = { id }; (hub.hidden = hub.hidden || []).push(entry); all.push(entry); }
    if (named.title) { entry.title = named.title; entry.sheetTitle = true; }
    if (named.emoji) entry.emoji = named.emoji;
  });
  return hub;
}

/** data/courses.json with the sheet's course names. base is the path to courses/ ('' or '../'). */
async function loadHub(base, onChange) {
  const [hub, config] = await Promise.all([
    loadJSON(base + 'data/courses.json'),
    loadJSON(base + 'data/vle-config.json').catch(() => ({}))
  ]);
  const original = JSON.stringify(hub);
  const names = await courseNames(config, onChange && (fresh => onChange(applyCourseNames(JSON.parse(original), fresh))));
  return applyCourseNames(hub, names);
}

/** A course file's own title gives way to a name set in the sheet. */
function useSheetTitle(course, entry) {
  if (entry && entry.sheetTitle) course.title = entry.title;
  return course;
}

/* ── Hub: courses/index.html ── */
async function initHub() {
  const page = document.getElementById('page');
  showAdminLink();
  const list = document.getElementById('hub');
  let data;
  try { data = await loadHub('', fresh => draw(fresh)); }
  catch (err) { showLoadError(page, 'courses/data/courses.json', err); return; }
  draw(data);

  function draw(data) {
  list.innerHTML = '';
  data.groups.forEach(group => {
    const section = el('div', 'hub-group');
    section.appendChild(el('div', 'section-label', group.title));
    const grid = el('div', 'icon-grid');
    group.courses.forEach(course => {
      const card = el('a', 'icon-card' + (course.data ? '' : ' soon'));
      if (course.data) {
        card.href = `course.html?c=${encodeURIComponent(course.id)}`;
      } else {
        card.href = course.url;
        card.target = '_blank';
        card.rel = 'noopener';
      }
      const circle = el('div', 'icon-circle');
      circle.appendChild(el('span', 'icon-emoji', course.emoji || '📘'));
      card.append(circle, el('span', 'icon-label', course.title));
      card.appendChild(el('span', 'icon-sub', course.data ? 'Open course' : 'Current site ↗'));
      grid.appendChild(card);
    });
    section.appendChild(grid);
    list.appendChild(section);
  });
  }
}

/* ── Course: courses/course.html?c=higher ── */
async function initCourse() {
  const page = document.getElementById('page');
  const courseId = params.get('c') || 'higher';
  let hub, course;
  try {
    hub = await loadHub('');
    const entry = hub.groups.flatMap(g => g.courses).find(c => c.id === courseId && c.data);
    if (!entry) throw new Error(`there is no course called "${courseId}"`);
    course = useSheetTitle(await loadJSON(entry.data), entry);
  } catch (err) { showLoadError(page, `courses/data`, err); return; }

  document.title = `${course.title} · CSTeach`;
  document.getElementById('courseTitle').textContent = course.title;
  document.getElementById('courseCode').textContent = course.code ? `Course ${course.code}` : '';

  const tabs = document.getElementById('unitTabs');
  const filters = document.getElementById('typeFilters');
  const search = document.getElementById('search');
  const content = document.getElementById('content');
  let type = 'all';

  course.units.forEach(unit => {
    const tab = el('a', 'filter-btn unit-tab');
    tab.href = '#' + unit.id;
    tab.dataset.unit = unit.id;
    tab.append(el('span', null, unit.emoji || ''), el('span', null, unit.title));
    tabs.appendChild(tab);
  });

  const currentUnit = () => course.units.find(u => '#' + u.id === location.hash) || course.units[0];

  function render() {
    const unit = currentUnit();
    const query = search.value.trim().toLowerCase();
    tabs.querySelectorAll('.unit-tab').forEach(t => t.classList.toggle('active', !query && t.dataset.unit === unit.id));

    // Sections to show: the current unit, or every unit when searching.
    const sources = query
      ? course.units.flatMap(u => u.sections.map(s => ({ unit: u, section: s })))
      : unit.sections.map(s => ({ unit, section: s }));

    const matches = item => !query
      || item.title.toLowerCase().includes(query)
      || (TYPES[item.type] && TYPES[item.type].label.toLowerCase().includes(query));

    // Type filter chips, with counts for what is on screen.
    const counts = {};
    let total = 0;
    sources.forEach(({ section }) => section.items.filter(matches).forEach(item => {
      counts[item.type] = (counts[item.type] || 0) + 1;
      total++;
    }));
    if (type !== 'all' && !counts[type]) type = 'all';
    filters.innerHTML = '';
    const chip = (id, label, count) => {
      const b = el('button', 'type-chip' + (type === id ? ' active' : ''));
      b.type = 'button';
      if (id !== 'all') b.appendChild(el('span', `t-${id}`, '● '));
      b.append(label);
      b.appendChild(el('span', 'count', String(count)));
      b.addEventListener('click', () => { type = id; render(); });
      filters.appendChild(b);
    };
    chip('all', 'All', total);
    Object.keys(TYPES).forEach(id => { if (counts[id]) chip(id, TYPES[id].plural, counts[id]); });

    // Unit heading
    content.innerHTML = '';
    const head = el('div', 'unit-head');
    if (query) {
      head.append(el('h2', null, `Search: “${search.value.trim()}”`), el('p', null, `${total} resource${total === 1 ? '' : 's'} across the whole course`));
    } else {
      head.append(el('h2', null, `${unit.emoji || ''} ${unit.title}`.trim()), el('p', null, unit.intro || ''));
    }
    content.appendChild(head);

    const filtering = Boolean(query) || type !== 'all';
    let shown = 0;
    sources.forEach(({ unit: u, section }) => {
      const items = section.items.filter(i => matches(i) && (type === 'all' || i.type === type));
      if (filtering && !items.length) return;

      const block = el('section', 'topic');
      block.appendChild(el('div', 'section-label', query ? `${u.title} · ${section.title}` : section.title));

      if (!filtering && section.objectives && section.objectives.length) {
        const list = el('ul', 'objectives');
        list.appendChild(el('div', 'objectives-title', 'I can…'));
        section.objectives.forEach(o => list.appendChild(el('li', null, o)));
        block.appendChild(list);
      }

      if (items.length) {
        const grid = el('div', 'items');
        items.forEach(item => grid.appendChild(itemTile(item, course.id)));
        block.appendChild(grid);
      } else {
        block.appendChild(el('p', 'no-items', 'Resources for this topic are coming soon.'));
      }
      content.appendChild(block);
      shown += items.length;
    });
    if (filtering && !shown) content.appendChild(el('p', 'no-items', 'Nothing matches. Try another word or type.'));
  }

  window.addEventListener('hashchange', () => { search.value = ''; render(); window.scrollTo({ top: 0 }); });
  search.addEventListener('input', render);
  render();
}

/* ── Notes: courses/notes.html?c=higher&n=twos-complement ── */
async function initNotes() {
  const page = document.getElementById('page');
  const courseId = params.get('c') || 'higher';
  const slug = (params.get('n') || '').replace(/[^a-z0-9-]/gi, '');
  const body = document.getElementById('notesBody');
  let course, hidden = false; // a hidden course has no overview page, only its lessons
  try {
    const hub = await loadHub('');
    const entry = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(c => c.id === courseId && c.data);
    if (!entry) throw new Error(`there is no course called "${courseId}"`);
    hidden = (hub.hidden || []).includes(entry);
    course = useSheetTitle(await loadJSON(entry.data), entry);
  } catch (err) { showLoadError(page, 'courses/data', err); return; }

  // Find the unit and section that list these notes, for the title and related resources.
  let found = null;
  course.units.forEach(unit => unit.sections.forEach(section => section.items.forEach(item => {
    if (item.type === 'notes' && item.notes === slug && !found) found = { unit, section, item };
  })));

  const back = document.getElementById('backLink');
  back.href = `${hidden ? 'learn' : 'course'}.html?c=${encodeURIComponent(course.id)}` + (found ? '#' + found.unit.id : '');
  back.textContent = `← ${found ? found.unit.title : course.title}`;
  document.getElementById('navTitle').textContent = course.title;
  const title = found ? found.item.title : 'Notes';
  document.getElementById('notesTitle').textContent = title;
  document.getElementById('notesSub').textContent = found ? `${found.unit.title} · ${found.section.title}` : '';
  document.title = `${title} · ${course.title}`;

  const path = `notes/${course.id}/${slug}.html`;
  try {
    const response = await fetch(path, { cache: 'no-cache' });
    if (!response.ok || !slug) throw new Error(`Could not load ${path} (HTTP ${response.status})`);
    body.innerHTML = await response.text(); // notes are HTML files written by the teacher in this repository
  } catch (err) {
    body.textContent = 'Sorry, these notes could not be loaded.';
    console.error(err);
  }

  if (found) {
    const others = found.section.items.filter(i => i !== found.item && i.type !== 'task');
    if (others.length) {
      const related = document.getElementById('related');
      related.appendChild(el('div', 'section-label', `More on ${found.section.title}`));
      const grid = el('div', 'items');
      others.forEach(item => grid.appendChild(itemTile(item, course.id)));
      related.appendChild(grid);
    }
  }
}

setupViewer();
const pageInit = { hub: initHub, course: initCourse, notes: initNotes }[document.body.dataset.page];
if (pageInit) pageInit();
