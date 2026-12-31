/**
 * CSTeach course access and progress, run from a Google Sheet.
 *
 * The sheet has these tabs (Extensions → Apps Script → run setupSheets once to create them):
 *   Access    email | course | units | groups         which units each student may open
 *   Lessons   course | unit | step | section | type | title | link | kind | students | focus | backup_link
 *             kind is blank for the main lessons, or "support" / "extension" for extras;
 *             students is blank for everyone, or emails and/or group names (comma-separated)
 *             backup_link is used instead of an Edpuzzle link when Settings says edpuzzle is no
 *   Quizzes   course | quiz | question | options | answer | feedback
 *             questions for quizzes done on the site; quiz is the title of a quiz item in Lessons
 *   Settings  setting | value | about   edpuzzle: yes or no, whether this school uses Edpuzzle;
 *             badge_mark: the percentage a student needs in quizzes or a check test for a unit's badge;
 *             pass_mark higher/cs: the percentage needed in each quiz in that unit to finish its step (set in the course builder);
 *             my_project n5: the first and last days of My project for that course (set on courses/admin/projects.html)
 *   Progress  email | course | unit | step | completed   one row per finished step
 *   Checks    course | unit | step | question | answer | students | hint | explanation
 *             optional exit-ticket questions; "|" separates accepted answers. hint is shown after the
 *             first wrong answer, and the right answer with its explanation after the third
 *   Links     course | unit | step | level | to_course | to_unit | to_step | title | link | students
 *             optional links from a step to an easier or harder lesson in another course
 *             (level is "easier" or "harder"). Leave link blank to point at a step in Lessons, or
 *             fill it in to point at a web page. The course builder writes these.
 *   Badges    email | course | unit | earned | how   written by the script when a student finishes a unit and shows
 *             they understand it. how is what they did; blank means it was earned by finishing the unit, as badges once were
 *   Admins    email | name   who may open the admin dashboard (courses/admin.html)
 *   Codes     code | course | units | groups | email | used_by | used_at | note
 *             course codes students type on courses/my.html to add a course to their Access.
 *             A code with an email works only for that student; each code works once.
 *   Challenges course | unit | step | question | answer | students
 *             extra questions for saving a streak and for the weekly questions (Checks questions are used too). A student is
 *             only asked about steps they have finished.
 *   Streaks   email | streak | best | state | challenge | updated | saved_weeks   written by the script. Streaks are
 *             worked out from Progress and Scores; saved_weeks has missed weeks that don't end the streak.
 *   Holidays  start | end | name   school holidays, which freeze streaks
 *   Activity  email | course | unit | step | item | event | detail | time
 *             written by the script: opened, watched (90% of a video), quiz (with the score), answered, attempt (wrong answer),
 *             and link-opened, link-answered, link-attempt, link-score for lessons linked from a step,
 *             and known, known-miss for "show what you know" at the start of a unit,
 *             and recall-right, recall-wrong for the weekly questions on finished steps,
 *             and study for a study session (item is what they studied, detail is "minutes | when they started")
 *   Scores    email | course | unit | step | item | resource | score | max | percent | detail | time
 *             written by the script: one row for each finished attempt at a practice page
 *             (two's complement, floating point, pseudocode → Python) opened from the lessons page, or a quiz
 *   Marks     email | course | unit | step | source | task | mark | max | date | released | hidden
 *             marks from outside the lessons (Achieve, check tests, prelims…), one row per student per
 *             task, written by courses/admin/marks.html. Students see their own once released is "yes".
 *   Reflections email | course | unit | source | task | status | action_plan | for_teacher | chat | questions | time | answers
 *             written by the script: each student's reflection on a check test, one row per student per
 *             test. answers is the whole sheet, in a hidden column as students are told only
 *             their action plan and message are read; the other columns are for reading here.
 *   CheckTests course | unit | source | task | topics | questions | revision
 *             what is in each check test, written by the markbook, to fill in the reflection sheet
 *   UnitPasses email | course | unit | standards | passed | by | updated
 *             official unit passes, for students who are not sitting the exam: one row per student per unit, written by
 *             courses/admin/passes.html. standards is the assessment standards met ("1.1, 1.3") and passed is the date
 *   Projects  email | course | title | using_weeks_for | stage | last_log | going | updated | answers
 *             My project (courses/project.html): one row per student per course. answers is everything they wrote and the
 *             teacher's messages, so don't edit it; the other columns are for reading here
 *   Profiles  email | github | updated   written by the script: each person's GitHub page, from courses/profile.html
 *   Code      email | course | unit | step | item | link | status | shared | updated | messages
 *             written by the script: source code students shared for a "code" item in Lessons, one row per student per item.
 *             messages is every link, question, comment and reply, so don't edit it; the other columns are for reading here
 *   Growth    email | strengths | beyond_computing | last_answered | updated | answers
 *             written by the script: how far I've come (courses/how-far.html), one row per student. strengths is what teachers have
 *             noticed. answers is everything, in a hidden column, as students are told their teacher is only shown what they share
 *   PracticeCounts week | resource | level | stage | question | opens | starts | finishes | helped | not_helped | answered | right_first
 *             written by the script: how much each practice resource was used in each week (from Monday), by everyone,
 *             signed in or not. Nothing about who. courses/admin/practice.html shows it
 *
 * A step can only be finished once its main items have been opened, its YouTube videos
 * watched to 90%, any source code it asks for shared, and its check questions answered correctly.
 * Steps in a unit unlock in order: step 1 is always open, and step N opens once
 * step N-1 has a row in Progress, or a "known" row in Activity ("show what you know"). Links for locked steps are never sent to the browser.
 *
 * Paste this file as Code.gs and courses/vle-rules.js as Rules.gs.
 * Deploy as a web app (Execute as: Me, Who has access: Anyone) and put its URL and
 * your Google OAuth client ID in courses/data/vle-config.json. See apps-script/README.md.
 */

const SHEETS = {
  Access:   ['email', 'course', 'units', 'groups'],
  Lessons:  ['course', 'unit', 'step', 'section', 'type', 'title', 'link', 'kind', 'students', 'focus', 'backup_link'],
  Progress: ['email', 'course', 'unit', 'step', 'completed'],
  Checks:   ['course', 'unit', 'step', 'question', 'answer', 'students', 'hint', 'explanation'],
  Links:    ['course', 'unit', 'step', 'level', 'to_course', 'to_unit', 'to_step', 'title', 'link', 'students'],
  Quizzes:  ['course', 'quiz', 'question', 'options', 'answer', 'feedback'],
  Settings: ['setting', 'value', 'about'],
  Activity: ['email', 'course', 'unit', 'step', 'item', 'event', 'detail', 'time'],
  Badges:   ['email', 'course', 'unit', 'earned', 'how'],
  Admins:   ['email', 'name'],
  Codes:    ['code', 'course', 'units', 'groups', 'email', 'used_by', 'used_at', 'note'],
  Challenges: ['course', 'unit', 'step', 'question', 'answer', 'students'],
  Streaks:  ['email', 'streak', 'best', 'state', 'challenge', 'updated', 'saved_weeks'],
  Holidays: ['start', 'end', 'name'],
  Courses:  ['course', 'title', 'emoji'],
  Scores:   ['email', 'course', 'unit', 'step', 'item', 'resource', 'score', 'max', 'percent', 'detail', 'time'],
  Marks:    ['email', 'course', 'unit', 'step', 'source', 'task', 'mark', 'max', 'date', 'released', 'hidden'],
  Reflections: ['email', 'course', 'unit', 'source', 'task', 'status', 'action_plan', 'for_teacher', 'chat', 'questions', 'time', 'answers'],
  CheckTests: ['course', 'unit', 'source', 'task', 'topics', 'questions', 'revision'],
  UnitPasses: ['email', 'course', 'unit', 'standards', 'passed', 'by', 'updated'],
  Projects: ['email', 'course', 'title', 'using_weeks_for', 'stage', 'last_log', 'going', 'updated', 'answers'],
  Profiles: ['email', 'github', 'updated'],
  Code:     ['email', 'course', 'unit', 'step', 'item', 'link', 'status', 'shared', 'updated', 'messages'],
  Growth:   ['email', 'strengths', 'beyond_computing', 'last_answered', 'updated', 'answers'],
  PracticeCounts: ['week', 'resource', 'level', 'stage', 'question', 'opens', 'starts', 'finishes', 'helped', 'not_helped', 'answered', 'right_first']
};

// Tabs the script writes to on its own. If one is missing it is made on the spot, so a
// new feature works before the teacher has run CSTeach → Set up sheets again.
const SELF_MADE = ['Scores', 'Marks', 'Reflections', 'CheckTests', 'UnitPasses', 'Projects', 'Profiles', 'Code', 'Growth', 'PracticeCounts'];

// Columns hidden when a tab is made, as students are told they are private.
const HIDDEN_COLUMNS = { Reflections: 'answers', Growth: 'answers' };

// Columns kept as text, so an answer like 00000101 keeps its zeros and =A1 isn't worked out as a formula.
// The same goes for anything a browser sends (item, resource, detail), and for a quiz score like 2/3, which would become a date.
const TEXT_COLUMNS = { Activity: ['item', 'detail'], Scores: ['item', 'resource', 'detail'], Checks: ['question', 'answer', 'hint', 'explanation'], Quizzes: ['quiz', 'question', 'options', 'answer', 'feedback'], PracticeCounts: ['week'] };

// Put in the Holidays tab by Set up sheets when it is empty: the days pupils are off in 2026-27, in-service
// days included. Add the next year's to the tab when they are out.
const HOLIDAYS_2026 = [
  ['2026-08-03', '2026-08-18', 'Summer holidays'],
  ['2026-09-18', '2026-09-21', 'September weekend'],
  ['2026-10-12', '2026-10-26', 'October holidays'],
  ['2026-12-18', '2027-01-04', 'Christmas holidays'],
  ['2027-02-08', '2027-02-15', 'February break'],
  ['2027-03-26', '2027-04-11', 'Easter holidays'],
  ['2027-05-03', '2027-05-04', 'May holiday'],
  ['2027-06-26', '2027-08-24', 'Summer holidays']
];

// Google's sign-in only lasts an hour, so after checking it once the script gives the
// browser its own signed session token, which keeps a student signed in for this many days.
const SESSION_DAYS = 7;
const TIME_ZONE = 'Europe/London';

const EDPUZZLE_ABOUT = 'yes or no. With no, items with an Edpuzzle link use their backup_link in Lessons instead.';
const PASS_ABOUT = 'The percentage a student needs in each quiz on the site in this unit to finish its step. Set in the course builder.';
const PROJECT_ABOUT = 'The first and last days of My project for this course. Set on the Projects page. Without this row, it is switched off.';
const BADGE_ABOUT = 'The percentage a student needs in every quiz in a unit, or in its check test, to earn the badge.';

/* ── Sheet menu and setup ── */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('CSTeach')
    .addItem('Set up sheets', 'setupSheets')
    .addItem('Set Google client ID…', 'promptClientId')
    .addItem('Make course codes…', 'promptCodes')
    .addItem('Refresh site data now', 'refreshSiteData')
    .addSeparator()
    .addItem('Daily support email: turn on (6pm)', 'turnOnSupportEmail')
    .addItem('Daily support email: turn off', 'turnOffSupportEmail')
    .addItem('Send the support email now', 'sendSupportEmailNow')
    .addToUi();
}

/** Creates any missing tabs and header columns. Safe to run more than once. */
function setupSheets() {
  const book = SpreadsheetApp.getActive();
  sessionSecret(); // made once, before many students arrive at the same moment
  Object.keys(SHEETS).forEach(name => {
    let sheet = book.getSheetByName(name);
    if (!sheet) sheet = book.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(SHEETS[name]);
      if (HIDDEN_COLUMNS[name]) sheet.hideColumns(SHEETS[name].indexOf(HIDDEN_COLUMNS[name]) + 1);
    } else {
      // Add any columns that a newer version of this script expects.
      const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
      SHEETS[name].filter(col => !head.includes(col)).forEach(col => {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(col);
      });
    }
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold');
  });
  const settings = book.getSheetByName('Settings');
  if (!readTab('Settings').some(r => norm(r.setting) === 'edpuzzle')) settings.appendRow(['edpuzzle', 'yes', EDPUZZLE_ABOUT]);
  if (!readTab('Settings').some(r => norm(r.setting) === 'badge_mark')) settings.appendRow(['badge_mark', BADGE_MARK, BADGE_ABOUT]);
  const holidays = book.getSheetByName('Holidays');
  if (holidays.getLastRow() === 1) HOLIDAYS_2026.forEach(row => holidays.appendRow(row));
  // The person setting up the sheet becomes the first administrator.
  const admins = book.getSheetByName('Admins');
  const me = Session.getEffectiveUser().getEmail();
  if (admins.getLastRow() === 1 && me) admins.appendRow([me, 'Sheet owner']);
}

/**
 * Runs by itself whenever someone edits the Sheet by hand (a "simple trigger").
 * It makes the site forget its saved copy of the tab that changed, so the edit shows
 * on the student's next click. Rows the script adds itself don't need this.
 */
function onEdit(e) {
  const name = e && e.range ? e.range.getSheet().getName() : '';
  if (!name || ['Access', 'Lessons', 'Checks', 'Quizzes', 'Settings', 'Links', 'Challenges', 'Courses', 'Admins', 'Holidays'].includes(name)) forget('static');
  if (!name || name === 'Streaks') forget('streaks');
  if (!name || ['Progress', 'Activity', 'Scores', 'UnitPasses'].includes(name)) forget('students');
  if (!name || ['Marks', 'Reflections', 'CheckTests', 'Projects', 'Profiles', 'Code', 'Growth'].includes(name)) forget('marks');
}

/** CSTeach → Refresh site data now: use after importing a CSV or editing a tab another way. */
function refreshSiteData() {
  forget('static');
  forget('students');
  forget('streaks');
  forget('marks');
  SpreadsheetApp.getActive().toast('Students will see the latest sheet on their next click.', 'CSTeach');
}

/* ── Daily support email ──
 * At about 6pm (UK time) every day, everyone in the Admins tab gets an email listing the students
 * who rated a step 😟 or 😕 and haven't been asked to review it since, so nobody waits unnoticed.
 * It also has the further questions students asked when reviewing their action plans, since the last email.
 * And it lists source code students have shared that nobody has looked at.
 * Nothing is sent on a day when there is none of these. Turn it on from the CSTeach menu.
 */
const SUPPORT_EMAIL_HOUR = 18;
const SITE_URL = 'https://plus.csteach.uk/'; // where the website is published

function turnOnSupportEmail() {
  turnOffSupportEmail(true);
  ScriptApp.newTrigger('sendSupportEmail').timeBased().atHour(SUPPORT_EMAIL_HOUR).everyDays(1).inTimezone(TIME_ZONE).create();
  SpreadsheetApp.getUi().alert('Daily support email is on',
    `Every day between ${SUPPORT_EMAIL_HOUR}:00 and ${SUPPORT_EMAIL_HOUR + 1}:00 (UK time), everyone in the Admins tab gets an email listing students who rated a step 😟 or 😕 and haven't been asked to review it yet, any questions students asked about their action plans, and any source code waiting for you to look at. No email is sent on days when there is nothing to tell you.\n\nUse "Send the support email now" to see what it looks like.`,
    SpreadsheetApp.getUi().ButtonSet.OK);
}

function turnOffSupportEmail(quiet) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sendSupportEmail').forEach(t => ScriptApp.deleteTrigger(t));
  if (quiet !== true) SpreadsheetApp.getActive().toast('The daily support email is off.', 'CSTeach');
}

function sendSupportEmailNow() {
  const sent = sendSupportEmail({ always: true });
  SpreadsheetApp.getActive().toast(sent ? `Sent to ${sent} administrator${sent === 1 ? '' : 's'}.` : 'Nobody to send it to: add emails to the Admins tab.', 'CSTeach');
}

/** Builds and sends the email. Returns how many administrators it went to. */
function sendSupportEmail(options) {
  const always = Boolean(options && options.always);
  const admins = readTab('Admins').map(r => String(r.email || '').trim()).filter(e => /^[^@\s]+@[^@\s]+$/.test(e));
  if (!admins.length) return 0;
  const data = { access: readTab('Access'), lessons: schoolLessons(readTab('Lessons'), usesEdpuzzle(readOptional('Settings')), readOptional('Quizzes')), checks: readTab('Checks'), quizzes: readOptional('Quizzes'), progress: readTab('Progress'), activity: readTab('Activity'), passMarks: passMarks(readOptional('Settings')) };
  const digest = supportDigest(adminView(data), Date.now());
  // Each question goes in one email: those asked since the last run (or in the last day, the first time).
  const props = PropertiesService.getScriptProperties();
  const now = Date.now();
  const questions = reflectionQuestions(readReflections(), Number(props.getProperty('QUESTIONS_SENT')) || now - 86400000);
  const code = codeToLookAt(readOptional('Code'), data.access);
  if (!digest.steps.length && !digest.stuck.length && !questions.length && !code.length && !always) { props.setProperty('QUESTIONS_SENT', String(now)); return 0; }
  const names = siteNames();
  const day = Utilities.formatDate(new Date(), TIME_ZONE, 'EEE d MMM');
  const asked = [questions.length ? `${questions.length} question${questions.length === 1 ? '' : 's'} from students` : '',
    code.length ? `${code.length} piece${code.length === 1 ? '' : 's'} of code to look at` : '',
    digest.stuckStudents ? `${digest.stuckStudents} below the pass mark` : ''].filter(Boolean).join(', ');
  const subject = asked ? `CSTeach: ${asked}${digest.students ? `, ${digest.students} waiting for support` : ''} (${day})` : digest.students
    ? `CSTeach: ${digest.students} student${digest.students === 1 ? '' : 's'} waiting for support (${day})`
    : `CSTeach: nobody waiting for support (${day})`;
  const mail = addQuestions(addCode(addStuck(supportEmailBody(digest, names), digest.stuck, names), code, names), questions, names);
  MailApp.sendEmail({ to: admins.join(','), subject: subject, body: mail.text, htmlBody: mail.html, name: 'CSTeach' });
  props.setProperty('QUESTIONS_SENT', String(now)); // only once it has been sent, so a failed email loses nothing
  return admins.length;
}

/** Puts the students who are below a pass mark after two tries above the confidence ratings in the support email. */
function addStuck(mail, stuck, names) {
  if (!stuck.length) return mail;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const title = 'Below the pass mark after two or more tries';
  const where = g => `${(names.courses[g.course] && names.courses[g.course].title) || g.course} · ${(names.units[g.course + '|' + g.unit] || {}).title || g.unit} · ${g.focus ? `${g.focus} (step ${g.step})` : `Step ${g.step}`}, ${g.mark}% needed`;
  const line = x => `${x.email}: ${x.quizzes.map(q => `${q.title}, best ${q.best}/${q.max} in ${q.count} tries`).join('; ')}`;
  const help = 'They can\'t finish the step yet. Teach them together, or let a student through under "Below the pass mark" on the dashboard.';
  return {
    text: [title, help, ''].concat(stuck.map(g => `${where(g)}\n${g.students.map(x => '  - ' + line(x)).join('\n')}\n`)).join('\n') + '\n' + mail.text,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222"><h3 style="font-size:16px;margin:0 0 8px">${title}</h3><p>${esc(help)}</p>` +
      stuck.map(g => `<p style="margin:12px 0 4px"><b>${esc(where(g))}</b></p><ul style="margin:0;padding-left:20px">${g.students.map(x => `<li>${esc(line(x))}</li>`).join('')}</ul>`).join('') + '</div><hr>' + mail.html
  };
}

/** Puts source code nobody has looked at yet in the support email. */
function addCode(mail, code, names) {
  if (!code.length) return mail;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const title = 'Source code to look at', page = SITE_URL + 'courses/admin/code.html';
  const what = { share: 'shared', update: 'shared an update to', reply: 'replied about' };
  const line = c => `${c.email} ${what[c.what]} ${c.item} (${(names.courses[c.course] && names.courses[c.course].title) || c.course})`;
  return {
    text: [title, ''].concat(code.map(c => `  - ${line(c)}: ${c.link}`), ['', `Answer with a question or a comment: ${page}`, '']).join('\n') + '\n' + mail.text,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222"><h3 style="font-size:16px;margin:0 0 8px">${title}</h3><ul style="margin:0;padding-left:20px">` +
      code.map(c => `<li>${esc(line(c))}: <a href="${esc(c.link)}">${esc(c.link)}</a></li>`).join('') + `</ul><p><a href="${page}">Answer with a question or a comment</a></p></div><hr>` + mail.html
  };
}

/** Puts the questions students asked about their action plans at the top of the support email. */
function addQuestions(mail, questions, names) {
  if (!questions.length) return mail;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>');
  const title = 'Questions from students about their action plans';
  const where = q => `${(names.courses[q.course] && names.courses[q.course].title) || q.course} · ${q.task}`;
  return {
    text: [title, ''].concat(questions.map(q => `${q.email} (${where(q)})\n  Question: ${q.question}\n${q.still ? `  Still unsure after your reply: ${q.still}\n` : ''}  Action: ${q.what}\n  What they did: ${q.did}\n`)).join('\n') + '\n' + mail.text,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222"><h3 style="font-size:16px;margin:0 0 8px">${title}</h3>` +
      questions.map(q => `<p style="margin:0 0 14px"><b>${esc(q.email)}</b> <span style="color:#666">(${esc(where(q))})</span><br><b>Question:</b> ${esc(q.question)}${q.still ? `<br><b>Still unsure after your reply:</b> ${esc(q.still)}` : ''}<br><b>Action:</b> ${esc(q.what)}<br><b>What they did:</b> ${esc(q.did)}</p>`).join('') + '</div><hr>' + mail.html
  };
}

/** Course and unit names from the website's course files, and the Courses tab. Falls back to ids. */
function siteNames() {
  const names = { courses: courseNameMap(readCourses()), units: {} };
  try {
    const hub = JSON.parse(UrlFetchApp.fetch(SITE_URL + 'courses/data/courses.json', { muteHttpExceptions: true }).getContentText());
    const all = (hub.groups || []).flatMap(g => g.courses || []).concat(hub.hidden || []);
    all.forEach(c => {
      if (!names.courses[c.id]) names.courses[c.id] = { title: c.title, emoji: c.emoji || '' };
      if (!c.data) return;
      try {
        const file = JSON.parse(UrlFetchApp.fetch(SITE_URL + 'courses/' + c.data, { muteHttpExceptions: true }).getContentText());
        (file.units || []).forEach(u => { names.units[c.id + '|' + u.id] = { title: u.title, emoji: u.emoji || '' }; });
      } catch (err) { /* unit ids instead */ }
    });
  } catch (err) { /* ids instead */ }
  return names;
}

function supportEmailBody(digest, names) {
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const levels = { 1: '😟 Not confident', 2: '😕 A bit unsure' };
  const dashboard = SITE_URL + 'courses/admin/';
  const course = id => (names.courses[id] && names.courses[id].title) || id;
  const unit = (c, u) => { const n = names.units[c + '|' + u]; return n ? `${n.emoji ? n.emoji + ' ' : ''}${n.title}` : u; };
  const stepName = s => s.focus ? `${s.focus} (step ${s.step})` : `Step ${s.step}${s.section ? ' · ' + s.section : ''}`;
  const waited = d => d == null ? '' : d === 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`;
  if (!digest.steps.length) {
    const text = `Nobody is waiting for support today: every 😟 or 😕 rating has a review asked for.\n\nDashboard: ${dashboard}`;
    return { text: text, html: `<p>Nobody is waiting for support today: every 😟 or 😕 rating has a review asked for.</p><p><a href="${dashboard}">Open the dashboard</a></p>` };
  }
  const intro = `${digest.students} student${digest.students === 1 ? '' : 's'} rated a step 😟 or 😕 and ${digest.students === 1 ? "hasn't" : "haven't"} been asked to review it yet` +
    (digest.fresh ? ` (${digest.fresh} rating${digest.fresh === 1 ? '' : 's'} in the last 24 hours)` : '') + '.';
  const text = [intro, ''];
  const html = [`<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">`, `<p>${esc(intro)}</p>`];
  digest.steps.forEach(s => {
    const where = `${course(s.course)} · ${unit(s.course, s.unit)} · ${stepName(s)}`;
    text.push(`${where}: ${s.students.length} student${s.students.length === 1 ? '' : 's'}`);
    html.push(`<h3 style="font-size:15px;margin:16px 0 4px">${esc(where)} <span style="font-weight:normal;color:#666">(${s.students.length})</span></h3><ul style="margin:0;padding-left:20px">`);
    s.students.forEach(x => {
      const line = `${x.email}: ${levels[x.rating] || x.rating}${x.days == null ? '' : ', rated ' + waited(x.days)}`;
      text.push('  - ' + line);
      html.push(`<li>${esc(line)}</li>`);
    });
    html.push('</ul>');
    text.push('');
  });
  text.push(`On the dashboard, open "Low confidence" and press "Ask for a review" once you've worked with them: ${dashboard}`);
  html.push(`<p style="margin-top:18px">Once you've worked with them, open <b>Low confidence</b> on the dashboard and press <b>Ask for a review</b>.</p>`,
    `<p><a href="${dashboard}" style="background:#6b46c1;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">Open the dashboard</a></p>`,
    `<p style="color:#888;font-size:12px">Sent by the CSTeach course sheet every day at about ${SUPPORT_EMAIL_HOUR}:00. Turn it off from the CSTeach menu in the sheet.</p></div>`);
  return { text: text.join('\n'), html: html.join('') };
}

/**
 * CSTeach → Make course codes…: adds one unique code per student email to the Codes tab,
 * or a number of codes that anyone can use once (for example to sell places later).
 */
function promptCodes() {
  const ui = SpreadsheetApp.getUi();
  const what = ui.prompt('Make course codes (1 of 2)',
    'Which course? Type its id, for example: ah\nTo give only some units, add them after a space, for example: ah sdd, dbdd',
    ui.ButtonSet.OK_CANCEL);
  if (what.getSelectedButton() !== ui.Button.OK) return;
  const parts = what.getResponseText().trim().split(/\s+/);
  const course = (parts.shift() || '').toLowerCase();
  if (!course) return ui.alert('No course id was given, so no codes were made.');
  const units = parts.join(' ');

  const who = ui.prompt('Make course codes (2 of 2)',
    'Paste the students\' email addresses (separated by commas, spaces or new lines) to make one code each, tied to that student.\nOr type a number, for example 10, for codes that anyone can use once.',
    ui.ButtonSet.OK_CANCEL);
  if (who.getSelectedButton() !== ui.Button.OK) return;
  const answer = who.getResponseText().trim();
  const emails = /^\d+$/.test(answer) ? [] : answer.split(/[\s,;]+/).map(e => e.trim().toLowerCase()).filter(e => e.includes('@'));
  const count = emails.length || Math.min(Number(answer) || 0, 500);
  if (!count) return ui.alert('No email addresses or number were given, so no codes were made.');

  setupSheets(); // makes the Codes tab if this is the first time
  const sheet = SpreadsheetApp.getActive().getSheetByName('Codes');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  const taken = readTab('Codes').map(row => row.code);
  const codes = makeCodes(course, count, taken);
  const note = 'Made ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'd MMM yyyy');
  const rows = codes.map((code, i) => {
    const row = { code: code, course: course, units: units, groups: '', email: emails[i] || '', used_by: '', used_at: '', note: note };
    return head.map(h => (h in row ? row[h] : ''));
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, head.length).setValues(rows);
  ui.alert(`Made ${rows.length} code${rows.length === 1 ? '' : 's'} for ${course} at the bottom of the Codes tab. Give each student their code; they type it on the My courses page.`);
}

function promptClientId() {
  const ui = SpreadsheetApp.getUi();
  const answer = ui.prompt('Google OAuth client ID', 'Paste the client ID that ends in .apps.googleusercontent.com', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() === ui.Button.OK) {
    PropertiesService.getScriptProperties().setProperty('CLIENT_ID', answer.getResponseText().trim());
    ui.alert('Saved.');
  }
}

/* ── Web app ── */

/**
 * GET ?action=names gives the course names and emoji from the Courses tab, so every page
 * can show them. They aren't secret, so no sign-in is needed.
 */
function doGet(e) {
  const action = e && e.parameter ? e.parameter.action : '';
  if (action === 'names') {
    try {
      return json({ ok: true, names: courseNameMap(sharedData().courses) });
    } catch (err) {
      return json({ ok: false, error: String(err.message || err) });
    }
  }
  return json({ ok: true, message: 'CSTeach access service is running.' });
}

/**
 * The course site sends a text/plain POST (no CORS preflight) with JSON:
 *   { action: 'course',   token, course }
 *   { action: 'event',    token, course, unit, step, item, event: 'opened' | 'watched' }
 *   { action: 'answer',   token, course, unit, step, question, answer }
 *   { action: 'score',    token, course, unit, step, item, resource, score, max, detail }
 *   { action: 'quiz',     token, course, unit, step, item, answers, link }   marks one of the site's own quizzes
 *   { action: 'link-event' | 'link-answer' | 'link-score', token, course, unit, step, link, … }   a lesson linked from a step
 *   { action: 'practice-score', token, resource, score, max, detail }   a practice page opened on its own
 *   { action: 'study',    token, course, item, minutes, started }   a finished study session (courses/study.html)
 *   { action: 'complete', token, course, unit, step }
 *   { action: 'show',     token, course, unit, step, answers }   "show what you know" for one step (or stop: true)
 *   { action: 'admin',    token }   every course and student, only for emails in the Admins tab
 *   { action: 'registered', token }       whether this account may use the site (sign-in.html)
 *   { action: 'report',   token, email, course, from, to }   admins: one student's work between two dates
 *   { action: 'mycourses', token }        the student's courses and progress (courses/my.html)
 *   { action: 'redeem',   token, code }   uses a course code from the Codes tab
 *   { action: 'streak-answer', token, answer }   answers a question to save a streak
 *   { action: 'recall',   token, question, answer }   answers one of this week's questions on finished steps
 *   { action: 'builder-load', token, course }                  admins: one course's Lessons and Checks rows
 *   { action: 'builder-save', token, course, stamp, lessons, checks, links, quizzes, edpuzzle, title, emoji }   admins: replaces those rows
 *                                                            and sets the course's name in the Courses tab
 *   { action: 'review-request', token, requests: [{ email, course, unit, step }], note }   admins: asks students to review a step
 *   { action: 'review', token, course, unit, step, text, rating }   a student's review of that step
 *   { action: 'marks-load', token, course }                    admins: a course's students and marked tasks
 *   { action: 'marks-save', token, course, key, task, marks }  admins: saves one task's marks (saveMarks in Rules.gs)
 *   { action: 'marks-delete', token, course, key }             admins: removes a task and all its marks
 *   { action: 'passes-load', token, course }                   admins: students on a unit course and the standards they have met
 *   { action: 'passes-save', token, course, email, unit, ticks, pass }   admins: ticks standards, or confirms a pass (savePass in Rules.gs)
 *   { action: 'notifications', token }   the student's review requests and check tests to reflect on, on every course
 *   { action: 'reflect', token, course, key, answers, finish }   a student's reflection on a check test,
 *                                                            or with tick, review or answer instead of answers, one of its actions
 *   { action: 'hide-mark', token, course, id, hidden }   a student hides one of their marks on My courses, or shows it again
 *   { action: 'reflect-reply', token, course, email, key, what, when, note, from }   admins: replies to a student's
 *                                                            further question; from 'marks' gets marks-load's answer
 *   { action: 'project', token, course }        the student's own project page (courses/project.html)
 *   { action: 'project-save', token, course, change }   changes it (applyProject in Rules.gs)
 *   { action: 'projects-load', token, course }  admins: every student's project page on a course
 *   { action: 'projects-save', token, course, email, reply, focus }   admins: replies to a student, or changes what they are using
 *                                                            the weeks for; with dates instead, switches My project on or off
 *   { action: 'profile', token }                the signed-in person's profile (courses/profile.html)
 *   { action: 'profile-save', token, github }   saves their GitHub page, or takes it away if it is blank
 *   { action: 'growth', token }                 the student's own "How far I've come" (courses/how-far.html)
 *   { action: 'growth-save', token, change }    changes it (applyGrowth in Rules.gs)
 *   { action: 'strengths-load', token, course } admins: the strengths noticed in each student, and what they chose to share
 *   { action: 'strengths-save', token, course, email, strength, remove }   admins: adds a strength, or takes one away
 *   { action: 'code-share' | 'code-reply' | 'code-seen', token, course, unit, step, item, upTo, … }   source code for a step (studentCode in Rules.gs)
 *   { action: 'code-load', token }              admins: all the source code students have shared
 *   { action: 'code-answer', token, course, email, unit, step, item, upTo, id, kind, text }   admins: a question or a comment on it, or
 *                                                            with looked: true, nothing to say (teacherCode in Rules.gs)
 *   { action: 'count', counts: [{ resource, level, stage, question, opens, … }] }   no token: adds to PracticeCounts
 *   { action: 'practice-stats', token, from }   admins: PracticeCounts added up from that week on
 * The rules are in handleRequest (Rules.gs); this function only reads and writes the sheet.
 */
function doPost(e) {
  try {
    const request = JSON.parse(e.postData.contents);
    newSession = null;
    // How much the practice resources are used. No sign-in is asked for, and none is looked at if sent.
    if (request.action === 'count') return json(saveCounts(request.counts));
    const email = verifiedEmail(request.token);
    const course = String(request.course || '').trim().toLowerCase();

    if (request.action === 'admin') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      // The dashboard always reads Progress, Activity, Scores and Marks fresh from the sheet.
      const shared = sharedData();
      return json({ ok: true, email: email, courses: adminView(adminData(shared)) });
    }

    // How much the practice resources are used (courses/admin/practice.html).
    if (request.action === 'practice-stats') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      return json(Object.assign({ ok: true, email: email }, practiceStats(readOptional('PracticeCounts'), sheetDay(request.from))));
    }

    // One student's work between two dates (courses/admin/report.html).
    if (request.action === 'report') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      const made = studentReport(request, adminData(sharedData()));
      return json(made.ok ? { ok: true, email: email, report: made.report } : { ok: false, error: made.error });
    }

    // The teacher asks students to review a step they rated low (after working with them).
    if (request.action === 'review-request') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      const lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        const shared = sharedData();
        const data = adminData(shared);
        const made = reviewRequestRows(request.requests, request.note, data);
        if (!made.ok) return json({ ok: false, error: made.error });
        const sheet = SpreadsheetApp.getActive().getSheetByName('Activity');
        const now = new Date();
        made.rows.forEach(row => {
          row.time = now;
          sheet.appendRow(SHEETS.Activity.map(col => asCell('Activity', col, row[col])));
          data.activity.push(row);
        });
        forget('students'); // each student's saved copy is rebuilt with the request in it
        return json({ ok: true, email: email, asked: made.rows.length, courses: adminView(data) });
      } finally {
        lock.releaseLock();
      }
    }

    // The teacher lets students finish a step without reaching its pass mark.
    if (request.action === 'let-through') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      const lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        const data = adminData(sharedData());
        const made = letThroughRows(request.students, course, request.unit, request.step, data);
        if (!made.ok) return json({ ok: false, error: made.error });
        const sheet = SpreadsheetApp.getActive().getSheetByName('Activity');
        const now = new Date();
        made.rows.forEach(row => {
          row.time = now;
          sheet.appendRow(SHEETS.Activity.map(col => asCell('Activity', col, row[col])));
          data.activity.push(row);
        });
        forget('students'); // each student's saved copy is rebuilt with this in it
        return json({ ok: true, email: email, courses: adminView(data) });
      } finally {
        lock.releaseLock();
      }
    }

    // The teacher replies to a further question a student asked when reviewing an action.
    if (request.action === 'reflect-reply') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      const saved = saveReply(course, request);
      if (!saved.ok) return json({ ok: false, error: saved.error });
      const shared = sharedData();
      return json(Object.assign({ ok: true, email: email }, request.from === 'marks' ? markbook(course, shared) : { courses: adminView(adminData(shared)) }));
    }

    if (request.action === 'builder-load' || request.action === 'builder-save') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      if (request.action === 'builder-save') {
        const saved = saveCourse(course, request);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      return json(Object.assign({ ok: true, email: email }, loadCourse(course)));
    }

    if (['marks-load', 'marks-save', 'marks-delete'].includes(request.action)) {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      if (request.action !== 'marks-load') {
        const saved = changeMarks(course, request);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      return json(Object.assign({ ok: true, email: email }, markbook(course, sharedData())));
    }

    // Official unit passes (courses/admin/passes.html).
    if (request.action === 'passes-load' || request.action === 'passes-save') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      if (!UNIT_COURSES[course]) return json({ ok: false, error: 'That course has no official units.' });
      if (request.action === 'passes-save') {
        const saved = changePass(course, request, email);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      const shared = sharedData();
      return json(Object.assign({ ok: true, email: email }, passesView(course, { access: shared.access, lessons: shared.lessons, progress: readTab('Progress'), activity: readTab('Activity'), unitPasses: readOptional('UnitPasses') })));
    }

    // My project: the student's own page, and the teacher's page for the class.
    if (request.action === 'project' || request.action === 'project-save') {
      if (request.action === 'project-save') {
        const saved = changeProject(email, course, request);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      const shared = sharedData();
      const data = withStudent(shared, studentData(email, shared, false));
      return json(Object.assign({ ok: true, email: email, admin: isAdmin(email, shared.admins || []), notifications: toDoCount(email, shared, data, studentMarks(email, shared)) },
        projectView(email, course, projectData(email, shared), ukDay(new Date()))));
    }
    if (request.action === 'projects-load' || request.action === 'projects-save') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      if (request.action === 'projects-save') {
        const saved = 'dates' in request ? saveProjectDates(course, request.dates) : teachStudent(course, request);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      return json(Object.assign({ ok: true, email: email }, projectsView(course, allProjects(sharedData()), ukDay(new Date()))));
    }

    // Someone's own profile, which has their GitHub page.
    if (request.action === 'profile' || request.action === 'profile-save') {
      const shared = sharedData();
      const admin = isAdmin(email, shared.admins || []);
      if (!isRegistered(email, shared.access, shared.admins || [])) return json({ ok: false, error: 'Only people on a course have a profile. Ask your teacher to add you.' });
      if (request.action === 'profile-save') {
        const saved = saveProfile(email, request.github, shared);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      return json({ ok: true, email: email, admin: admin, github: githubOf(email, readOptional('Profiles')) });
    }

    // How far I've come: the student's own page, and the teacher's page for adding strengths.
    if (request.action === 'growth' || request.action === 'growth-save') {
      const shared = sharedData(), admin = isAdmin(email, shared.admins || []);
      if (!isRegistered(email, shared.access, shared.admins || [])) return json({ ok: false, error: 'Only people on a course have this page. Ask your teacher to add you.' });
      if (request.action === 'growth-save') {
        const saved = changeGrowth(email, request, shared);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      const work = studentData(email, shared, false), mine = studentMarkRows(email, shared), today = ukDay(new Date());
      return json(Object.assign({ ok: true, email: email, admin: admin, notifications: toDoCount(email, shared, withStudent(shared, work), studentMarks(email, shared)) },
        growthView({ lessons: shared.lessons, holidays: shared.holidays, activity: work.activity, reflections: mine.reflections, marks: mine.marks, projects: mine.projects, code: mine.code, growth: mine.growth }, today)));
    }
    if (request.action === 'strengths-load' || request.action === 'strengths-save') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      if (request.action === 'strengths-save') {
        const saved = saveStrength(course, request);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      return json(Object.assign({ ok: true, email: email }, strengthsView(course, { access: sharedData().access, growth: readOptional('Growth') })));
    }

    // Source code: a student shares a link in a lesson, and the teacher answers it.
    if (['code-share', 'code-reply', 'code-seen'].includes(request.action)) {
      const saved = changeCode(email, course, request);
      if (!saved.ok) return json({ ok: false, error: saved.error });
      const data = withStudent(saved.shared, studentData(email, saved.shared, false), testMarks(email, saved.shared));
      return json({ ok: true, email: email, notifications: toDoCount(email, saved.shared, data, studentMarks(email, saved.shared)), units: courseView(email, course, data), code: sharedCode(email, course, saved.shared) });
    }
    if (request.action === 'code-load' || request.action === 'code-answer') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      if (request.action === 'code-answer') {
        const saved = answerCode(course, request);
        if (!saved.ok) return json({ ok: false, error: saved.error });
      }
      const shared = sharedData();
      const data = withStudent(shared, studentData(email, shared, false));
      return json(Object.assign({ ok: true, email: email, notifications: toDoCount(email, shared, data, studentMarks(email, shared)) },
        codeView({ access: shared.access, lessons: shared.lessons, code: readOptional('Code'), profiles: readOptional('Profiles') })));
    }

    // The website only opens for people in Access or Admins (assets/js/gate.js).
    if (request.action === 'registered') {
      const shared = sharedData();
      const admins = shared.admins || [];
      return json({ ok: true, email: email, admin: isAdmin(email, admins), registered: isRegistered(email, shared.access, admins) });
    }

    if (request.action === 'mycourses') {
      const shared = sharedData();
      const mine = studentData(email, shared, false);
      const data = withStudent(shared, mine, testMarks(email, shared));
      const marks = studentMarks(email, shared);
      return json({ ok: true, email: email, admin: isAdmin(email, shared.admins || []), notifications: toDoCount(email, shared, data, marks), courses: myCourses(email, data), passes: unitPassesOf(email, mine.unitPasses), marks: marks, projects: projectList(email, shared), streak: streakFor(email, shared, mine), recall: recallView(email, data, Date.now()) });
    }

    // Everything the student's teacher has asked them to do (courses/notifications.html).
    if (request.action === 'notifications') {
      const shared = sharedData();
      const data = withStudent(shared, studentData(email, shared, false));
      const list = growthNews(email, shared).concat(codeNews(email, shared), projectNotices(email, projectData(email, shared)), reflectionNotices(studentMarks(email, shared)), notificationsFor(email, data));
      return json({ ok: true, email: email, admin: isAdmin(email, shared.admins || []), notifications: list.filter(n => n.open).length, list: list });
    }

    // A student looks back at a check test and sets their own learning targets.
    if (request.action === 'reflect') {
      const saved = saveReflection(email, course, request);
      if (!saved.ok) return json({ ok: false, error: saved.error });
      const data = withStudent(saved.shared, studentData(email, saved.shared, false));
      const emailed = request.finish ? emailReflection(email, course, saved.marks.find(m => m.course === course && m.key === String(request.key)), saved.shared) : undefined;
      return json({ ok: true, email: email, notifications: toDoCount(email, saved.shared, data, saved.marks), marks: saved.marks, emailed: emailed });
    }

    // A student hides a mark they have finished with, or shows it again.
    if (request.action === 'hide-mark') {
      const saved = saveHidden(email, course, request);
      if (!saved.ok) return json({ ok: false, error: saved.error });
      const data = withStudent(saved.shared, studentData(email, saved.shared, false));
      return json({ ok: true, email: email, notifications: toDoCount(email, saved.shared, data, saved.marks), marks: saved.marks });
    }

    if (request.action === 'streak-answer') {
      const shared = sharedData();
      return json(Object.assign({ ok: true, email: email }, answerStreak(email, shared, studentData(email, shared, false), request.answer)));
    }

    if (request.action === 'redeem') {
      const result = useCode(email, request.code);
      if (!result.ok) return json({ ok: false, error: result.error });
      const shared = sharedData();
      return json({ ok: true, email: email, course: result.course, already: result.already, courses: myCourses(email, withStudent(shared, studentData(email, shared, false), testMarks(email, shared))) });
    }

    if (request.action === 'course') {
      const shared = sharedData();
      const mine = studentData(email, shared, false);
      const data = withStudent(shared, mine, testMarks(email, shared));
      return json({ ok: true, email: email, admin: isAdmin(email, shared.admins || []), notifications: toDoCount(email, shared, data, studentMarks(email, shared)), units: courseView(email, course, data), code: sharedCode(email, course, shared), github: studentGithub(email, shared), streak: streakFor(email, shared, mine) });
    }

    // Saving: one request at a time, so a step is never finished twice or half saved.
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const shared = sharedData();
      const mine = studentData(email, shared, true);
      const data = withStudent(shared, mine, testMarks(email, shared, true));
      const result = handleRequest(email, course, request, data);
      if (!result.ok) return json({ ok: false, error: result.error });
      const book = SpreadsheetApp.getActive();
      const now = new Date();
      // Check every tab exists before writing anything, so a step is never half saved.
      Object.keys(result.add).forEach(name => {
        if (result.add[name].length && !book.getSheetByName(name) && SELF_MADE.includes(name)) {
          makeTab(name);
        }
        if (result.add[name].length && !book.getSheetByName(name)) {
          throw new Error(`The "${name}" sheet is missing. Ask your teacher to run CSTeach → Set up sheets.`);
        }
      });
      if (result.add.Badges.length) addMissingColumns('Badges');
      let changed = false;
      Object.keys(result.add).forEach(name => {
        result.add[name].forEach(row => {
          const columns = SHEETS[name];
          ['completed', 'time', 'earned'].forEach(col => { if (columns.includes(col)) row[col] = now; });
          book.getSheetByName(name).appendRow(columns.map(col => asCell(name, col, row[col])));
          if (name === 'Progress') { mine.progress.push(row); changed = true; }
          if (name === 'Activity') { mine.activity.push(row); changed = true; }
          if (name === 'Badges') { mine.badges.push(row); changed = true; }
          if (name === 'Scores') { const day = ukDay(now); mine.scoreDays[day] = (mine.scoreDays[day] || 0) + 1; changed = true; }
        });
      });
      if (changed) saveStudent(mine);
      if (request.action === 'study') return json({ ok: true, email: email, streak: streakFor(email, shared, mine, true) }); // with the session on the activity map
      if (request.action === 'recall') {
        return json({ ok: true, email: email, correct: result.correct, accepted: result.accepted, feedback: result.feedback, from: result.from, recall: recallView(email, data, Date.now()) });
      }
      const reply = { ok: true, email: email, notifications: toDoCount(email, shared, data, studentMarks(email, shared, true), true), correct: result.correct, quiz: result.quiz, show: result.show, badge: result.badge, units: courseView(email, course, data) };
      if (result.add.Progress.length || result.add.Scores.length) reply.streak = streakFor(email, shared, mine, true); // this may have counted for the week
      return json(reply);
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json({ ok: false, error: String(err.message || err) });
  }
}

const COUNT_TAIL = 800; // rows of PracticeCounts looked through for this week's: more than a week makes

/**
 * Adds what a practice page sent to this week's rows in PracticeCounts. If a student's work is being saved,
 * it doesn't make them wait: the counts go in as new rows, which practiceStats adds up with the others.
 */
function saveCounts(sent) {
  const counts = cleanCounts(sent);
  if (!counts.length) return { ok: true };
  const columns = SHEETS.PracticeCounts;
  const week = weekOf(ukDay(new Date()));
  const cells = row => columns.map(col => asCell('PracticeCounts', col, row[col]));
  const book = SpreadsheetApp.getActive();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) {
    const sheet = book.getSheetByName('PracticeCounts');
    if (sheet) addCounts([], counts, week).append.forEach(row => sheet.appendRow(cells(row)));
    return { ok: true };
  }
  try {
    const sheet = book.getSheetByName('PracticeCounts') || makeTab('PracticeCounts');
    const last = sheet.getLastRow();
    const first = Math.max(2, last - COUNT_TAIL + 1);
    const rows = last < 2 ? [] : sheet.getRange(first, 1, last - first + 1, columns.length).getValues()
      .map(values => Object.fromEntries(columns.map((col, i) => [col, values[i]])));
    const change = addCounts(rows, counts, week);
    change.update.forEach(u => sheet.getRange(first + u.index, 1, 1, columns.length).setValues([cells(u.row)]));
    change.append.forEach(row => sheet.appendRow(cells(row)));
    SpreadsheetApp.flush();
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Makes a tab with its header row. */
function makeTab(name) {
  const sheet = SpreadsheetApp.getActive().insertSheet(name);
  sheet.appendRow(SHEETS[name]);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, SHEETS[name].length).setFontWeight('bold');
  if (HIDDEN_COLUMNS[name]) sheet.hideColumns(SHEETS[name].indexOf(HIDDEN_COLUMNS[name]) + 1);
  return sheet;
}

/** What the dashboard is built from, with every student's rows read fresh from the sheet. */
function adminData(shared) {
  const book = SpreadsheetApp.getActive();
  return { access: shared.access, lessons: shared.lessons, checks: shared.checks, quizzes: shared.quizzes || [], links: shared.links || [], progress: readTab('Progress'), activity: readTab('Activity'),
    scores: book.getSheetByName('Scores') ? readTab('Scores') : [], marks: readMarks(), reflections: readReflections(), badges: readOptional('Badges'), profiles: readOptional('Profiles'), badgeMark: shared.badgeMark, passMarks: shared.passMarks };
}

/* ── Markbook (courses/admin/marks.html) ── */

/** The Marks tab (none until the first marks are saved), with any real dates in it as text like 2026-12-03. */
function readMarks() {
  const book = SpreadsheetApp.getActive();
  if (!book.getSheetByName('Marks')) return [];
  const zone = book.getSpreadsheetTimeZone();
  return readTab('Marks').map(row => (row.date instanceof Date ? Object.assign({}, row, { date: Utilities.formatDate(row.date, zone, 'yyyy-MM-dd') }) : row));
}

/** What the markbook page shows for a course, read fresh from the sheet. */
function markbook(course, shared) {
  return marksView(course, { access: shared.access, lessons: shared.lessons, marks: readMarks(), reflections: readReflections(), checkTests: readOptional('CheckTests') });
}

/** Saves or deletes one task's marks, touching only that task's rows in the Marks tab. */
function changeMarks(course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const shared = sharedData();
    const marks = readMarks();
    let change, about = null;
    if (request.action === 'marks-delete') {
      const rows = taskRows(course, request.key, marks);
      if (!rows.length) return { ok: false, error: 'Someone renamed or removed this task since you opened it. Reload the page.' };
      change = { update: [], append: [], remove: rows };
    } else {
      change = saveMarks(course, request, { access: shared.access, lessons: shared.lessons, marks: marks });
      if (!change.ok) return change;
      if (request.setup && isReflected(change.task)) {
        about = cleanCheckTest(change.task, request.setup);
        if (!about.ok) return about;
      }
    }
    const sheet = SpreadsheetApp.getActive().getSheetByName('Marks') || makeTab('Marks');
    addMissingColumns('Marks');
    const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
    // The ' keeps a task called "3.10" or "1-2" as text, instead of Sheets making it a number or a date.
    const cell = (row, h) => (['source', 'task', 'date'].includes(h) && row[h] ? "'" + row[h] : row[h]);
    change.update.forEach(u => {
      const before = marks[u.index]; // columns the teacher has added keep what is in them
      sheet.getRange(u.index + 2, 1, 1, head.length).setValues([head.map(h => (h in u.row ? cell(u.row, h) : (before[h] == null ? '' : before[h])))]);
    });
    if (change.append.length) {
      const first = sheet.getLastRow() + 1;
      const short = first + change.append.length - 1 - sheet.getMaxRows();
      if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
      sheet.getRange(first, 1, change.append.length, head.length).setValues(change.append.map(row => head.map(h => (h in row ? cell(row, h) : ''))));
    }
    change.remove.slice().reverse().forEach(i => sheet.deleteRow(i + 2)); // from the bottom, so the places above stay right
    if (request.action === 'marks-save' && request.key && change.key !== request.key) moveReflections(course, request.key, change.task);
    if (about) saveCheckTest(course, change.key, about.row);
    SpreadsheetApp.flush();
    forget('marks'); // students see the change on their next click
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Saves one student's standards, or their pass, for one unit. */
function changePass(course, request, teacher) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const made = savePass(course, request, { access: sharedData().access, unitPasses: readOptional('UnitPasses') }, teacher, ukDay(new Date()));
    if (!made.ok) return made;
    putRow('UnitPasses', made.index, Object.assign({ updated: new Date() }, made.row));
    SpreadsheetApp.flush();
    forget('students'); // the student sees it on their next click
    return made;
  } finally {
    lock.releaseLock();
  }
}

/* ── My project (courses/project.html and courses/admin/projects.html) ── */

const allProjects = shared => ({ access: shared.access, holidays: shared.holidays, projectWindows: shared.projectWindows || {}, projects: readOptional('Projects') });

/** The same with only one student's rows, from their saved copy. Nothing is read when no course has My project switched on. */
function projectData(email, shared, haveLock) {
  const windows = shared.projectWindows || {};
  let projects = [];
  if (Object.keys(windows).length) projects = studentMarkRows(email, shared, haveLock).projects || [];
  return { access: shared.access, holidays: shared.holidays, projectWindows: windows, projects: projects };
}

/** The student's projects for My courses. If they can't be read, the courses still load. */
function projectList(email, shared) {
  try {
    return myProjects(email, projectData(email, shared));
  } catch (err) {
    console.error(err);
    return [];
  }
}

/** How many of the teacher's messages about their project a student hasn't seen. A problem here never stops anything else loading. */
function projectMessages(email, shared, haveLock) {
  try {
    return projectNotices(email, projectData(email, shared, haveLock)).filter(n => n.open).length;
  } catch (err) {
    console.error(err);
    return 0;
  }
}

/** Saves a change a student made. A new log entry is also a row in Activity, which counts as their work for the week's streak. */
function changeProject(email, course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const shared = sharedData(), now = new Date();
    const gen = generation('marks');
    const mine = studentMarkRows(email, shared, true);
    const all = allProjects(shared); // read fresh, for the row's place in the tab
    const made = saveProject(email, course, request, all, now);
    if (!made.ok) return made;
    putRow('Projects', made.index, Object.assign({ updated: now }, made.row));
    if (made.logged) {
      const work = studentData(email, shared, true);
      const row = { email: email, course: course, unit: '', step: '', item: PROJECT_EVENT, event: PROJECT_EVENT, detail: '', time: now };
      SpreadsheetApp.getActive().getSheetByName('Activity').appendRow(SHEETS.Activity.map(col => asCell('Activity', col, row[col])));
      work.activity.push(row);
      saveStudent(work);
    }
    SpreadsheetApp.flush();
    mine.projects = (mine.projects || []).filter(r => norm(r.course) !== course).concat(made.row);
    return keepMarkRows(email, shared, gen, mine);
  } finally {
    lock.releaseLock();
  }
}

/** Saves a teacher's message to a student, or what they should use the weeks for. */
function teachStudent(course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = new Date();
    const made = teachProject(course, request, allProjects(sharedData()), now);
    if (!made.ok) return made;
    putRow('Projects', made.index, Object.assign({ updated: now }, made.row));
    SpreadsheetApp.flush();
    forget('marks'); // the student sees it on their next click
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Switches My project on for a course, changes its dates, or switches it off (dates is null). What students wrote is kept. */
function saveProjectDates(course, dates) {
  const made = projectDates(dates);
  if (!made.ok) return made;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!sharedData().access.some(r => norm(r.course) === course)) return { ok: false, error: 'Nobody is on that course yet. Add students in the Access tab first.' };
    const rows = readOptional('Settings'), setting = 'my_project ' + course;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (norm(rows[i].setting) === setting) SpreadsheetApp.getActive().getSheetByName('Settings').deleteRow(i + 2);
    }
    if (made.value) putRow('Settings', -1, { setting: setting, value: made.value, about: PROJECT_ABOUT });
    SpreadsheetApp.flush();
    forget('static');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ── Source code and profiles (courses/learn.js, courses/profile.html and courses/admin/code.html) ── */

/** How many things someone has to do or read, for the count beside Notifications. */
function toDoCount(email, shared, data, marks, haveLock) {
  let code = 0;
  try {
    code = codeNews(email, shared, haveLock).filter(n => n.open).length;
  } catch (err) {
    console.error(err); // a problem here never stops anything else loading
  }
  return openReviewCount(email, data) + reflectionsToDo(marks) + projectMessages(email, shared, haveLock) + growthNews(email, shared, haveLock).filter(n => n.open).length + code;
}

/** Strengths a student's teacher has noticed, and the reminder to look back. A problem here never stops anything else loading. */
function growthNews(email, shared, haveLock) {
  try {
    if (!shared.access.some(row => norm(row.email) === email)) return [];
    return growthNotices(studentMarkRows(email, shared, haveLock).growth, ukDay(new Date()), shared.holidays);
  } catch (err) {
    console.error(err);
    return [];
  }
}

/** Saves a student's answers to the questions about their year, or that they have seen a strength. */
function changeGrowth(email, request, shared) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = new Date(), gen = generation('marks');
    const mine = studentMarkRows(email, shared, true);
    const made = saveGrowth(email, request, { access: shared.access, growth: readOptional('Growth') }, now); // read fresh, for the row's place in the tab
    if (!made.ok) return made;
    putRow('Growth', made.index, Object.assign({ updated: now }, made.row));
    SpreadsheetApp.flush();
    mine.growth = made.row.answers;
    return keepMarkRows(email, shared, gen, mine);
  } finally {
    lock.releaseLock();
  }
}

/** Saves a strength a teacher has noticed in a student, or takes one away. */
function saveStrength(course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = new Date();
    const made = teachGrowth(course, request, { access: sharedData().access, growth: readOptional('Growth') }, now);
    if (!made.ok) return made;
    putRow('Growth', made.index, Object.assign({ updated: now }, made.row));
    SpreadsheetApp.flush();
    forget('marks'); // the student sees it on their next click
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Notifications about source code: the teacher's messages for a student, and new code for a teacher. */
function codeNews(email, shared, haveLock) {
  const mine = codeNotices(email, studentMarkRows(email, shared, haveLock).code, shared);
  return isAdmin(email, shared.admins || []) ? codeToLookAt(readOptional('Code'), shared.access).concat(mine) : mine;
}

/** What the student has shared on a course. If it can't be read, the lessons still load. */
function sharedCode(email, course, shared) {
  try {
    return myCode(email, course, studentMarkRows(email, shared).code);
  } catch (err) {
    console.error(err);
    return [];
  }
}

/** The GitHub page in a student's profile, or ''. */
function studentGithub(email, shared) {
  try {
    return studentMarkRows(email, shared).github || '';
  } catch (err) {
    console.error(err);
    return '';
  }
}

/** Saves a link, a reply, or that a comment has been read. The first link for an item is also a row in Activity, which finishes the item. */
function changeCode(email, course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const shared = sharedData(), now = new Date();
    const gen = generation('marks');
    const mine = studentMarkRows(email, shared, true);
    const work = studentData(email, shared, true);
    const made = studentCode(email, course, request, withStudent(shared, work, mine.marks), readOptional('Code'), now);
    if (!made.ok) return made;
    putRow('Code', made.index, Object.assign({ updated: now }, made.row));
    if (made.first) {
      const row = { email: email, course: course, unit: made.row.unit, step: made.row.step, item: made.row.item, event: CODE_EVENT, detail: made.row.link, time: now };
      SpreadsheetApp.getActive().getSheetByName('Activity').appendRow(SHEETS.Activity.map(col => asCell('Activity', col, row[col])));
      work.activity.push(row);
      saveStudent(work);
    }
    SpreadsheetApp.flush();
    mine.code = mine.code.filter(r => codeKey(r) !== codeKey(made.row)).concat(pickCode(made.row));
    return keepMarkRows(email, shared, gen, mine);
  } finally {
    lock.releaseLock();
  }
}

const pickCode = row => ({ email: row.email, course: row.course, unit: row.unit, step: row.step, item: row.item, messages: row.messages });

/** Saves a teacher's question or comment on a student's code, or that they have looked at it. */
function answerCode(course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = new Date();
    const made = teacherCode(course, request, readOptional('Code'), now);
    if (!made.ok) return made;
    putRow('Code', made.index, Object.assign({ updated: now }, made.row));
    SpreadsheetApp.flush();
    forget('marks'); // the student sees it on their next click
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Saves someone's GitHub page, or takes it away. */
function saveProfile(email, github, shared) {
  const page = githubProfile(github);
  if (!page.ok) return page;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const gen = generation('marks');
    const mine = shared.access.some(row => norm(row.email) === email) ? studentMarkRows(email, shared, true) : null;
    const index = readOptional('Profiles').reduce((found, r, i) => (norm(r.email) === email ? i : found), -1);
    if (index >= 0 || page.link) putRow('Profiles', index, { email: email, github: page.link, updated: new Date() });
    SpreadsheetApp.flush();
    if (mine) keepMarkRows(email, shared, gen, Object.assign(mine, { github: page.link }));
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** The Reflections tab: each student's reflection on each check test (none until the first one is saved). */
function readReflections() {
  return readOptional('Reflections');
}

/** Saves what is in a check test, over its last description. A blank one isn't added. */
function saveCheckTest(course, key, row) {
  const index = taskRows(course, key, readOptional('CheckTests')).pop();
  if (index === undefined && !row.topics && !row.questions && !row.revision) return;
  putRow('CheckTests', index === undefined ? -1 : index, row);
}

/** Emails a student a copy of the reflection they have just finished. The reflection is already saved, so a problem here only means no email: returns whether it was sent. */
function emailReflection(email, course, mark, shared) {
  try {
    const name = courseNameMap(shared.courses)[course];
    const mail = reflectionEmail(mark, (name && name.title) || course.charAt(0).toUpperCase() + course.slice(1), SITE_URL + 'courses/my.html');
    MailApp.sendEmail({ to: email, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: 'CSTeach' });
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}

/** Puts one row in a tab, in place of the row at index (counted from 0 below the header) or at the end. */
function putRow(name, index, row) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name) || makeTab(name);
  addMissingColumns(name);
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  const at = index >= 0 ? index + 2 : sheet.getLastRow() + 1;
  if (at > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
  const before = index >= 0 ? sheet.getRange(at, 1, 1, head.length).getValues()[0] : []; // columns the teacher has added keep what is in them
  // The ' keeps what people type as text, so nothing they write can become a formula or a date.
  sheet.getRange(at, 1, 1, head.length).setValues([head.map((h, i) => (h in row ? (typeof row[h] === 'string' && row[h] ? "'" + row[h] : row[h]) : (before[i] == null ? '' : before[i])))]);
}

/** When a teacher renames a task or moves it to another unit, its description and students' reflections go with it. */
function moveReflections(course, oldKey, task) {
  ['CheckTests', 'Reflections'].forEach(name => {
    const places = taskRows(course, oldKey, readOptional(name));
    if (!places.length) return;
    const sheet = SpreadsheetApp.getActive().getSheetByName(name);
    const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
    places.forEach(i => ['unit', 'source', 'task'].forEach(col => {
      if (head.includes(col)) sheet.getRange(i + 2, head.indexOf(col) + 1).setValue(task[col] ? "'" + task[col] : '');
    }));
  });
}

/** Saves a student's reflection on a check test over their last one, and returns their marks with it in. */
function saveReflection(email, course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const shared = sharedData();
    const gen = generation('marks');
    const mine = studentMarkRows(email, shared, true);
    const made = reflectionRow(email, course, request, marksOf(email, shared, mine));
    if (!made.ok) return made;
    const row = Object.assign({ time: new Date() }, made.row);
    const same = r => norm(r.email) === email && norm(r.course) === row.course && taskKey(r) === taskKey(row);
    const rows = readReflections();
    let index = -1;
    rows.forEach((r, i) => { if (same(r)) index = i; });
    putRow('Reflections', index, row);
    SpreadsheetApp.flush();
    mine.reflections = mine.reflections.filter(r => !same(r)).concat(pick(row, SHEETS.Reflections));
    return keepMarkRows(email, shared, gen, mine);
  } finally {
    lock.releaseLock();
  }
}

/** Writes hidden in a student's row in Marks (every copy of it), and returns their marks with it in. */
function saveHidden(email, course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const shared = sharedData();
    const gen = generation('marks');
    const mine = studentMarkRows(email, shared, true);
    const made = hideMark(course, request, marksOf(email, shared, mine));
    if (!made.ok) return made;
    const same = r => norm(r.email) === email && norm(r.course) === course && taskKey(r) === String(request.id);
    addMissingColumns('Marks');
    const sheet = SpreadsheetApp.getActive().getSheetByName('Marks');
    const at = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase()).indexOf('hidden') + 1;
    readMarks().forEach((r, i) => { if (same(r)) sheet.getRange(i + 2, at).setValue(made.hidden); });
    SpreadsheetApp.flush();
    mine.marks = mine.marks.map(r => (same(r) ? Object.assign({}, r, { hidden: made.hidden }) : r));
    return keepMarkRows(email, shared, gen, mine);
  } finally {
    lock.releaseLock();
  }
}

/** Keeps a student's changed rows as their saved copy. Only call this holding the lock. */
function keepMarkRows(email, shared, gen, mine) {
  const entries = {};
  addBig(entries, markCopyKey(gen, email), mine);
  putAll(entries, STUDENT_SECONDS);
  return { ok: true, shared: shared, marks: marksOf(email, shared, mine) };
}

/** Adds a teacher's reply to a student's row in Reflections. */
function saveReply(course, request) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const made = reflectionReply(course, request, readReflections());
    if (!made.ok) return made;
    putRow('Reflections', made.index, made.row);
    SpreadsheetApp.flush();
    forget('marks'); // the student sees the reply on their next click
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

const marksOf = (email, shared, mine) => myMarks(email, { access: shared.access, marks: mine.marks, reflections: mine.reflections, checkTests: mine.checkTests });

const markCopyKey = (gen, who) => 'marks6:' + gen + ':' + who;

/**
 * One student's released rows in Marks, their rows in Reflections, Projects, Code and Growth, and their GitHub page. On a cache miss those tabs are
 * read once and every student in Access gets a saved copy of their own. That rebuild holds the lock,
 * so a reflection can't be saved between reading the sheet and saving the copies.
 */
function studentMarkRows(email, shared, haveLock) {
  const gen = generation('marks');
  const saved = getBig(markCopyKey(gen, email));
  if (saved) return saved;
  if (!shared.access.some(row => norm(row.email) === email)) return { marks: [], reflections: [], checkTests: [], projects: [], code: [], growth: '', github: '' };
  const lock = haveLock ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(30000);
  try {
    const again = getBig(markCopyKey(gen, email)); // another request may have just rebuilt the copies
    if (again) return again;
    const packs = {};
    shared.access.forEach(row => { if (norm(row.email)) packs[norm(row.email)] = { marks: [], reflections: [], checkTests: [], projects: [], code: [], growth: '', github: '' }; });
    readMarks().forEach(row => { if (isReleased(row) && packs[norm(row.email)]) packs[norm(row.email)].marks.push(pick(row, SHEETS.Marks)); });
    readReflections().forEach(row => { if (packs[norm(row.email)]) packs[norm(row.email)].reflections.push(pick(row, SHEETS.Reflections)); });
    readOptional('Projects').forEach(row => { if (packs[norm(row.email)]) packs[norm(row.email)].projects.push({ email: row.email, course: row.course, answers: row.answers }); });
    readOptional('Code').forEach(row => { if (packs[norm(row.email)]) packs[norm(row.email)].code.push(pickCode(row)); });
    readOptional('Growth').forEach(row => { if (packs[norm(row.email)]) packs[norm(row.email)].growth = row.answers; });
    const profiles = readOptional('Profiles');
    if (profiles.length) Object.keys(packs).forEach(who => { packs[who].github = githubOf(who, profiles); });
    const tests = readOptional('CheckTests').map(row => pick(row, SHEETS.CheckTests));
    Object.keys(packs).forEach(who => { packs[who].checkTests = tests.filter(t => packs[who].marks.some(m => norm(m.course) === norm(t.course) && taskKey(m) === taskKey(t))); });
    const entries = {};
    Object.keys(packs).forEach(who => addBig(entries, markCopyKey(gen, who), packs[who]));
    putAll(entries, STUDENT_SECONDS);
    return packs[email];
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * One student's released marks, for My courses. null means they couldn't be read, so a problem here
 * never stops the courses loading.
 */
function studentMarks(email, shared, haveLock) {
  try {
    const mine = studentMarkRows(email, shared, haveLock);
    return marksOf(email, shared, mine);
  } catch (err) {
    console.error(err);
    return null;
  }
}

/** One student's released rows in Marks, which can earn a badge. If they can't be read, the lessons still load. */
function testMarks(email, shared, haveLock) {
  try {
    return studentMarkRows(email, shared, haveLock).marks;
  } catch (err) {
    console.error(err);
    return [];
  }
}

/** Marks a code as used and gives the student the course in Access, under the lock so a code is never used twice. */
function useCode(email, code) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const book = SpreadsheetApp.getActive();
    const sheet = book.getSheetByName('Codes');
    if (!sheet) return { ok: false, error: "That code doesn't match a course. Check it and try again." };
    const result = redeemCode(email, code, readTab('Codes'));
    if (!result.ok || result.already) return result;
    const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
    const row = result.index + 2; // after the header row
    sheet.getRange(row, head.indexOf('used_by') + 1).setValue(email);
    sheet.getRange(row, head.indexOf('used_at') + 1).setValue(new Date());
    book.getSheetByName('Access').appendRow(SHEETS.Access.map(col => result.access[col]));
    forget('static'); // Access changed
    return result;
  } finally {
    lock.releaseLock();
  }
}

/* ── Course builder (courses/admin/builder.html) ── */

/**
 * Every course id in Lessons, and one course's Lessons, Checks and Links rows, with a stamp to
 * spot changes. library lists every step in every course, for choosing what to link to.
 */
function loadCourse(course) {
  const lessons = readTab('Lessons');
  const checks = readTab('Checks');
  const links = readLinks();
  const quizzes = readOptional('Quizzes');
  const ids = [];
  lessons.forEach(row => { const id = norm(row.course); if (id && !ids.includes(id)) ids.push(id); });
  const mine = {
    lessons: lessons.filter(row => course && norm(row.course) === course).map(row => pick(row, SHEETS.Lessons)),
    checks: checks.filter(row => course && norm(row.course) === course).map(row => pick(row, SHEETS.Checks)),
    links: links.filter(row => course && norm(row.course) === course).map(row => pick(row, SHEETS.Links)),
    quizzes: quizzes.filter(row => course && norm(row.course) === course).map(row => pick(row, SHEETS.Quizzes)),
    passMarks: coursePassMarks(course, passMarks(readOptional('Settings')))
  };
  const names = courseNameMap(readCourses());
  const named = names[course] || { title: '', emoji: '' };
  return { courses: ids, names: names, course: course, title: named.title, emoji: named.emoji, lessons: mine.lessons, checks: mine.checks,
    hints: true, // this script saves a hint and an explanation with each check question
    sourceCode: true, // and items that ask for a link to source code
    quizzes: mine.quizzes, passMarks: mine.passMarks, edpuzzle: usesEdpuzzle(readOptional('Settings')),
    links: builderLinks(mine.links, lessons), library: linkableSteps(lessons), stamp: stampOf(mine) };
}

function pick(row, columns) {
  return Object.fromEntries(columns.map(col => [col, row[col] instanceof Date ? row[col].toISOString() : (row[col] == null ? '' : row[col])]));
}

function stampOf(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(value)));
}

/**
 * Replaces every Lessons, Checks, Quizzes and Links row of one course with the builder's rows, keeping all other
 * courses as they are. Refuses if the course changed in the sheet since the builder loaded it.
 */
function saveCourse(course, request) {
  // A builder page from before quizzes were added doesn't send any: then the sheet's quizzes are left alone.
  const keep = request.quizzes === undefined;
  const checks = keepHints(request.checks, readTab('Checks').filter(row => norm(row.course) === norm(course)));
  const clean = cleanCourse(course, request.lessons, checks, keep ? readOptional('Quizzes').filter(row => norm(row.course) === norm(course)) : request.quizzes);
  if (!clean.ok) return clean;
  const quizzes = keep ? null : cleanQuizzes(course, request.quizzes, clean.lessons);
  if (quizzes && !quizzes.ok) return quizzes;
  // A builder page from before links were added doesn't send any: then the sheet's links are left alone.
  const linked = request.links === undefined ? null : cleanLinks(course, request.links, clean.lessons);
  if (linked && !linked.ok) return linked;
  // The same for pass marks.
  const passes = request.passMarks === undefined ? null : cleanPassMarks(request.passMarks, clean.lessons);
  if (passes && !passes.ok) return passes;
  const name = cleanCourseName(request.title, request.emoji);
  if (!name.ok) return name;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = loadCourse(norm(course));
    if (request.stamp !== now.stamp) {
      return { ok: false, error: 'Someone changed this course in the sheet since you opened it. Copy anything you need, then press Reload.' };
    }
    addMissingColumns('Lessons'); // so a step's focus is kept even if Set up sheets hasn't been run since it was added
    replaceRows('Lessons', norm(course), clean.lessons);
    addMissingColumns('Checks');
    replaceRows('Checks', norm(course), clean.checks);
    if (linked) saveLinks(norm(course), linked.links);
    if (quizzes) saveQuizzes(norm(course), quizzes.quizzes);
    if (typeof request.edpuzzle === 'boolean') saveEdpuzzle(request.edpuzzle);
    if (passes) savePassMarks(norm(course), passes.marks);
    if (request.title !== undefined) saveCourseName(norm(course), name);
    forget('static'); // students see the new lessons on their next click
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** The Courses tab, or nothing if Set up sheets hasn't added it yet. */
function readCourses() {
  return SpreadsheetApp.getActive().getSheetByName('Courses') ? readTab('Courses') : [];
}

/** The Holidays tab, with real dates in it as text like 2026-12-23. */
function readHolidays() {
  const zone = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  const day = v => (v instanceof Date ? Utilities.formatDate(v, zone, 'yyyy-MM-dd') : v);
  return cleanHolidays(readOptional('Holidays').map(r => ({ start: day(r.start), end: day(r.end), name: r.name })));
}

/** A tab that may not have been made yet: its rows, or none. */
function readOptional(name) {
  return SpreadsheetApp.getActive().getSheetByName(name) ? readTab(name) : [];
}

/** Replaces one course's quiz questions, making the Quizzes tab the first time there are some. */
function saveQuizzes(course, quizzes) {
  if (!SpreadsheetApp.getActive().getSheetByName('Quizzes')) {
    if (!quizzes.length) return;
    makeTab('Quizzes');
  }
  addMissingColumns('Quizzes');
  replaceRows('Quizzes', course, quizzes);
}

/** Sets whether this school uses Edpuzzle, for every course. */
function saveEdpuzzle(on) {
  const rows = readOptional('Settings');
  if (usesEdpuzzle(rows) === on) return;
  const sheet = SpreadsheetApp.getActive().getSheetByName('Settings') || makeTab('Settings');
  addMissingColumns('Settings');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  const at = rows.findIndex(r => norm(r.setting) === 'edpuzzle');
  const row = { setting: 'edpuzzle', value: on ? 'yes' : 'no', about: EDPUZZLE_ABOUT };
  if (at >= 0) sheet.getRange(at + 2, head.indexOf('value') + 1).setValue(row.value);
  else sheet.appendRow(head.map(h => (h in row ? row[h] : '')));
}

/** Replaces one course's pass marks, { unit: percent }, in Settings. */
function savePassMarks(course, marks) {
  const rows = readOptional('Settings');
  if (JSON.stringify(coursePassMarks(course, passMarks(rows))) === JSON.stringify(marks)) return;
  const sheet = SpreadsheetApp.getActive().getSheetByName('Settings') || makeTab('Settings');
  addMissingColumns('Settings');
  // From the bottom up, so removing a row doesn't move the ones still to check.
  for (let i = rows.length - 1; i >= 0; i--) {
    if (norm(rows[i].setting).indexOf('pass_mark ' + course + '/') === 0) sheet.deleteRow(i + 2);
  }
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  Object.keys(marks).forEach(unit => {
    const row = { setting: `pass_mark ${course}/${unit}`, value: marks[unit], about: PASS_ABOUT };
    sheet.appendRow(head.map(h => (h in row ? row[h] : '')));
  });
}

/** The Links tab, or nothing if it hasn't been made yet. */
function readLinks() {
  return SpreadsheetApp.getActive().getSheetByName('Links') ? readTab('Links') : [];
}

/** Replaces one course's links, making the Links tab the first time there is one to save. */
function saveLinks(course, links) {
  const book = SpreadsheetApp.getActive();
  if (!book.getSheetByName('Links')) {
    if (!links.length) return;
    const sheet = book.insertSheet('Links');
    sheet.appendRow(SHEETS.Links);
    sheet.setFrozenRows(1);
  }
  addMissingColumns('Links');
  replaceRows('Links', course, links);
}

/** Sets one course's name and emoji in the Courses tab (a blank name and emoji removes the row). */
function saveCourseName(course, name) {
  const book = SpreadsheetApp.getActive();
  let sheet = book.getSheetByName('Courses');
  if (!sheet) { sheet = book.insertSheet('Courses'); sheet.appendRow(SHEETS.Courses); sheet.setFrozenRows(1); }
  replaceRows('Courses', course, name.title || name.emoji ? [{ course: course, title: name.title, emoji: name.emoji }] : []);
}

/** Adds any header columns this version of the script expects to one tab. */
function addMissingColumns(name) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet) return;
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  SHEETS[name].filter(col => !head.includes(col)).forEach(col => sheet.getRange(1, sheet.getLastColumn() + 1).setValue(col));
}

/** A value ready to write: in a text column it gets a ' in front, which Sheets doesn't show, so it stays as typed. */
function asCell(name, column, value) {
  return (TEXT_COLUMNS[name] || []).includes(column) && typeof value === 'string' && value !== '' ? "'" + value : value;
}

function replaceRows(name, course, rows) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet) throw new Error(`The "${name}" sheet is missing. Run CSTeach → Set up sheets.`);
  const values = sheet.getDataRange().getValues();
  const head = values[0].map(h => String(h).trim().toLowerCase());
  const at = head.indexOf('course');
  const kept = values.slice(1).filter(row => norm(row[at]) !== course && row.some(v => v !== '')).map(row => head.map((h, i) => (i < row.length ? row[i] : '')));
  const all = kept.concat(rows.map(row => head.map(h => (h in row ? row[h] : ''))));
  if (values.length > 1) sheet.getRange(2, 1, values.length - 1, head.length).clearContent();
  // Every course's rows are written back, so text columns need marking as text each time.
  const cells = all.map(row => row.map((v, i) => asCell(name, head[i], v)));
  if (cells.length) sheet.getRange(2, 1, cells.length, head.length).setValues(cells);
}

function json(value) {
  // A browser that signed in with Google gets a session token back with its first answer.
  if (newSession && value && value.ok) value = Object.assign({ session: newSession }, value);
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Checks a Google sign-in ID token and returns the student's email address.
 * Google is only asked once per sign-in: the answer is remembered until the token expires
 * (about an hour), so clicks after the first one skip that call.
 */
function verifiedEmail(token) {
  if (!token) throw new Error('Please sign in.');
  if (String(token).indexOf(SESSION_PREFIX) === 0) return sessionEmail(String(token));

  const cache = CacheService.getScriptCache();
  const key = 'tok2:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token)));
  const known = cache.get(key);
  if (known) {
    const saved = JSON.parse(known);
    newSession = makeSession(saved.email, saved.name, saved.given);
    return saved.email;
  }

  const clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) throw new Error('The teacher has not set the Google client ID yet.');
  const response = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) throw new Error('Your sign-in has expired. Please sign in again.');
  const info = JSON.parse(response.getContentText());
  if (info.aud !== clientId) throw new Error('This sign-in was not made for this site.');
  if (String(info.email_verified) !== 'true') throw new Error('Your Google email address is not verified.');
  const email = String(info.email).toLowerCase();
  const saved = { email: email, name: String(info.name || ''), given: String(info.given_name || '') };
  const left = Math.floor(Number(info.exp) - Date.now() / 1000 - 60);
  if (left > 30) cache.put(key, JSON.stringify(saved), Math.min(left, 21600));
  newSession = makeSession(saved.email, saved.name, saved.given);
  return email;
}

/* ── Session tokens ──
 * "cs1." + the student's email, name and expiry time + "." + a signature made with a secret
 * kept in this script's properties. Only this script can make one, so checking the signature
 * and the expiry time is enough: Google isn't asked again until the session runs out.
 * The browser can read the middle part (to show the name) but can't change it.
 */
const SESSION_PREFIX = 'cs1.';
let newSession = null; // set when this request signed in with Google; json() sends it back

function sessionSecret() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SESSION_SECRET');
  if (secret) return secret;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    secret = props.getProperty('SESSION_SECRET');
    if (!secret) {
      secret = Utilities.getUuid() + Utilities.getUuid();
      props.setProperty('SESSION_SECRET', secret);
    }
    return secret;
  } finally {
    lock.releaseLock();
  }
}

function sessionSignature(body) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, sessionSecret())).replace(/=+$/, '');
}

function makeSession(email, name, given) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60;
  const body = Utilities.base64EncodeWebSafe(JSON.stringify({ email: email, name: name || '', given_name: given || '', exp: exp }), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return SESSION_PREFIX + body + '.' + sessionSignature(body);
}

function sessionEmail(token) {
  const parts = token.slice(SESSION_PREFIX.length).split('.');
  const expired = 'Your sign-in has expired. Please sign in again.';
  if (parts.length !== 2 || parts[1] !== sessionSignature(parts[0])) throw new Error(expired);
  let info;
  try {
    info = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0] + '==='.slice((parts[0].length + 3) % 4))).getDataAsString('UTF-8'));
  } catch (err) { throw new Error(expired); }
  if (!info.email || !(Number(info.exp) > Date.now() / 1000)) throw new Error(expired);
  return String(info.email).toLowerCase();
}

/** One tab as an array of objects keyed by its header names. */
function readTab(name) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet) throw new Error(`The "${name}" sheet is missing. Run CSTeach → Set up sheets.`);
  const values = sheet.getDataRange().getValues();
  const head = values.shift().map(h => String(h).trim().toLowerCase());
  return values.map(row => Object.fromEntries(head.map((h, i) => [h, row[i]])));
}

/* ── Speed: saved copies of the sheet in Google's script cache ──
 * Reading whole tabs is the slow part of every click, so the script keeps copies:
 *   - Access, Lessons and Checks (the same for everyone), for up to 10 minutes;
 *   - each student's own Progress and Activity rows, for up to 6 hours, updated as they save.
 * Editing the Sheet by hand throws the copies away (onEdit), and so does
 * CSTeach → Refresh site data now. Each set of copies has a "generation" name;
 * forgetting a generation makes every copy under it unreachable at once.
 */
const SHARED_SECONDS = 600;
const STUDENT_SECONDS = 21600;
const CHUNK = 30000; // characters per cache entry; Google allows 100 KB

function generation(name) {
  const cache = CacheService.getScriptCache();
  let gen = cache.get('gen:' + name);
  if (!gen) {
    gen = Utilities.getUuid().slice(0, 8);
    cache.put('gen:' + name, gen, 21600);
  }
  return gen;
}

function forget(name) {
  CacheService.getScriptCache().remove('gen:' + name);
}

/** Adds a large value to a batch of cache entries, split into pieces that fit. */
function addBig(entries, key, value) {
  const text = JSON.stringify(value);
  const parts = Math.max(1, Math.ceil(text.length / CHUNK));
  entries[key] = String(parts);
  for (let i = 0; i < parts; i++) entries[key + ':' + i] = text.slice(i * CHUNK, (i + 1) * CHUNK);
}

function putAll(entries, seconds) {
  const cache = CacheService.getScriptCache();
  const keys = Object.keys(entries);
  for (let i = 0; i < keys.length; i += 100) {
    const batch = {};
    keys.slice(i, i + 100).forEach(k => { batch[k] = entries[k]; });
    cache.putAll(batch, seconds);
  }
}

function getBig(key) {
  const cache = CacheService.getScriptCache();
  const parts = Number(cache.get(key));
  if (!parts) return null;
  const keys = [];
  for (let i = 0; i < parts; i++) keys.push(key + ':' + i);
  const found = cache.getAll(keys);
  if (keys.some(k => found[k] == null)) return null;
  return JSON.parse(keys.map(k => found[k]).join(''));
}

/** Access, Lessons (with the links this school uses), Checks, Quizzes, Links, Challenges, Courses, Admins and Holidays: from the cache, or read from the sheet and saved there. */
function sharedData() {
  const key = 'shared12:' + generation('static');
  const saved = getBig(key);
  if (saved) return saved;
  const book = SpreadsheetApp.getActive();
  const quizzes = readOptional('Quizzes');
  const data = { access: readTab('Access'), lessons: schoolLessons(readTab('Lessons'), usesEdpuzzle(readOptional('Settings')), quizzes), checks: readTab('Checks'), quizzes: quizzes, links: readLinks(),
    challenges: book.getSheetByName('Challenges') ? readTab('Challenges') : [], courses: readCourses(),
    admins: readTab('Admins'), holidays: readHolidays(), badgeMark: badgeMark(readOptional('Settings')), passMarks: passMarks(readOptional('Settings')), projectWindows: projectWindows(readOptional('Settings')) };
  const entries = {};
  addBig(entries, key, data);
  putAll(entries, SHARED_SECONDS);
  return data;
}

/**
 * One student's Progress, Activity, Badges and UnitPasses rows, and how many scores they have for each day. On a cache
 * miss the whole of those tabs is read once and every student in Access gets a saved copy, so the next students are quick too.
 * That rebuild holds the lock, so a save can't land between reading the sheet and saving the copies.
 */
function studentData(email, shared, haveLock) {
  const gen = generation('students');
  const key = 'stu7:' + gen + ':' + email;
  const saved = getBig(key);
  if (saved) return unpackStudent(email, gen, saved);
  // Someone who isn't in Access has no lessons, so there is nothing to read.
  if (!shared.access.some(row => norm(row.email) === email)) return { email: email, gen: gen, progress: [], activity: [], badges: [], unitPasses: [], scoreDays: {} };

  const lock = haveLock ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(30000);
  try {
    const again = getBig(key); // another request may have just rebuilt the copies
    if (again) return unpackStudent(email, gen, again);
    const packs = {};
    shared.access.forEach(row => { if (norm(row.email)) packs[norm(row.email)] = { p: [], a: [], b: [], u: [], s: {} }; });
    readTab('Progress').forEach(row => {
      const who = norm(row.email);
      if (packs[who]) packs[who].p.push([row.course, row.unit, row.step, row.completed]);
    });
    readTab('Activity').forEach(row => {
      const who = norm(row.email);
      if (packs[who]) packs[who].a.push(packActivity(row));
    });
    readOptional('Badges').forEach(row => {
      const who = norm(row.email);
      if (packs[who]) packs[who].b.push([row.course, row.unit, row.earned, row.how || '']);
    });
    readOptional('UnitPasses').forEach(row => {
      const who = norm(row.email);
      if (packs[who]) packs[who].u.push([row.course, row.unit, String(row.standards), passDay(row.passed)]);
    });
    readOptional('Scores').forEach(row => {
      const who = norm(row.email), day = packs[who] ? ukDay(row.time) : '';
      if (day) packs[who].s[day] = (packs[who].s[day] || 0) + 1;
    });
    const entries = {};
    Object.keys(packs).forEach(who => addBig(entries, 'stu7:' + gen + ':' + who, packs[who]));
    putAll(entries, STUDENT_SECONDS);
    return unpackStudent(email, gen, packs[email]);
  } finally {
    if (lock) lock.releaseLock();
  }
}

function unpackStudent(email, gen, pack) {
  return {
    email: email,
    gen: gen,
    scoreDays: pack.s,
    progress: pack.p.map(r => ({ email: email, course: r[0], unit: r[1], step: r[2], completed: r[3] })),
    activity: pack.a.map(r => ({ email: email, course: r[0], unit: r[1], step: r[2], item: r[3], event: r[4], detail: r[5] == null ? '' : r[5], time: r[6] || '' })),
    badges: pack.b.map(r => ({ email: email, course: r[0], unit: r[1], earned: r[2], how: r[3] })),
    unitPasses: pack.u.map(r => ({ email: email, course: r[0], unit: r[1], standards: r[2], passed: r[3] }))
  };
}

/** One Activity row for a student's saved copy. Only ratings, reviews, known steps, quizzes and linked lessons need their detail. */
function packActivity(row) {
  const packed = [row.course, row.unit, row.step, row.item, row.event];
  if (['confidence', 'review', 'review-request', 'known', 'known-miss', 'study', PROJECT_EVENT].includes(norm(row.event))) packed.push(String(row.detail), row.time instanceof Date ? row.time.toISOString() : String(row.time || ''));
  if (['link-opened', 'link-answered', 'link-attempt', 'quiz'].includes(norm(row.event))) packed.push(String(row.detail));
  if (['recall-right', 'recall-wrong'].includes(norm(row.event))) packed.push('', row.time instanceof Date ? row.time.toISOString() : String(row.time || ''));
  return packed;
}

/** Saves a student's copy after the script added rows for them (call while holding the lock). */
function saveStudent(mine) {
  const pack = {
    p: mine.progress.map(r => [r.course, r.unit, r.step, r.completed]),
    a: mine.activity.map(packActivity),
    b: mine.badges.map(r => [r.course, r.unit, r.earned, r.how || '']),
    u: mine.unitPasses.map(r => [r.course, r.unit, r.standards, r.passed]),
    s: mine.scoreDays
  };
  const entries = {};
  addBig(entries, 'stu7:' + mine.gen + ':' + mine.email, pack);
  putAll(entries, STUDENT_SECONDS);
}

/* ── Weekly streaks (rules in Rules.gs: streakCheckin, streakAnswer) ── */

function streakPool(email, shared, mine) {
  return challengePool(email, { access: shared.access, checks: shared.checks, challenges: shared.challenges || [], progress: mine.progress });
}

/** How much the student finished on each day: steps from Progress, practice and quizzes from Scores, and entries in their project log. */
function studentWork(mine) {
  const days = workDays(mine.progress, mine.activity.filter(r => norm(r.event) === PROJECT_EVENT));
  Object.keys(mine.scoreDays).forEach(day => { days[day] = (days[day] || 0) + mine.scoreDays[day]; });
  return days;
}

/** The student's streak. The Streaks tab is only read and written when something has changed. Never stops the lessons loading if something goes wrong. */
function streakFor(email, shared, mine, haveLock) {
  try {
    const today = streakDay(new Date());
    const work = studentWork(mine), holidays = shared.holidays || [];
    const pool = streakPool(email, shared, mine);
    const view = result => withStudy(streakView(result.row, today, work, holidays, pool, result.event), mine.activity);
    const cacheKey = 'streak2:' + generation('streaks') + ':' + email;
    const cache = CacheService.getScriptCache();
    const cached = cache.get(cacheKey);
    if (cached) {
      const same = streakCheckin(JSON.parse(cached), today, work, holidays, pool);
      if (!same.changed) return view(same);
    }
    const lock = haveLock ? null : LockService.getScriptLock();
    if (lock) lock.waitLock(30000);
    try {
      const found = streakRow(email);
      const result = streakCheckin(found.row, today, work, holidays, pool);
      if (result.changed) saveStreak(found, result.row, email);
      cache.put(cacheKey, JSON.stringify(result.row), 21600);
      return view(result);
    } finally {
      if (lock) lock.releaseLock();
    }
  } catch (err) {
    console.error(err);
    return null;
  }
}

function answerStreak(email, shared, mine, answer) {
  const today = streakDay(new Date());
  const work = studentWork(mine), holidays = shared.holidays || [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const found = streakRow(email);
    const pool = streakPool(email, shared, mine);
    const result = streakAnswer(found.row, today, work, holidays, pool, answer);
    if (!result.ok) return { ok: false, error: result.error };
    saveStreak(found, result.row, email);
    CacheService.getScriptCache().put('streak2:' + generation('streaks') + ':' + email, JSON.stringify(result.row), 21600);
    return { correct: result.correct, accepted: result.accepted, event: result.event, streak: withStudy(streakView(result.row, today, work, holidays, pool, result.event, result.lost ? { lost: result.lost } : null), mine.activity) };
  } finally {
    lock.releaseLock();
  }
}

/** The student's row in Streaks (or null), with where it is. Makes the tab if it is missing. */
function streakRow(email) {
  const book = SpreadsheetApp.getActive();
  const sheet = book.getSheetByName('Streaks') || makeTab('Streaks');
  addMissingColumns('Streaks'); // sheets from when streaks were daily have no saved_weeks
  const values = sheet.getDataRange().getValues();
  const head = values[0].map(h => String(h).trim().toLowerCase());
  const at = head.indexOf('email');
  for (let i = 1; i < values.length; i++) {
    if (norm(values[i][at]) === email) {
      const row = Object.fromEntries(head.map((h, j) => [h, values[i][j] instanceof Date ? Utilities.formatDate(values[i][j], TIME_ZONE, 'yyyy-MM-dd') : String(values[i][j]).replace(/^'/, '')]));
      return { sheet: sheet, head: head, index: i + 1, row: row };
    }
  }
  return { sheet: sheet, head: head, index: 0, row: null };
}

function saveStreak(found, row, email) {
  // saved_weeks is saved as text ('2026-12-21') so Sheets doesn't turn it into a date in another time zone.
  const out = Object.assign({}, row, { email: email, updated: new Date(), saved_weeks: row.saved_weeks ? "'" + row.saved_weeks : '' });
  const values = found.head.map(h => (h in out ? out[h] : ''));
  if (found.index) found.sheet.getRange(found.index, 1, 1, found.head.length).setValues([values]);
  else found.sheet.appendRow(values);
}

/** marks is the student's released marks (testMarks), only needed where badges are shown or earned. */
function withStudent(shared, mine, marks) {
  return { access: shared.access, lessons: shared.lessons, checks: shared.checks, quizzes: shared.quizzes || [], links: shared.links || [], challenges: shared.challenges || [], progress: mine.progress, activity: mine.activity,
    badges: mine.badges, unitPasses: mine.unitPasses, marks: marks || [], badgeMark: shared.badgeMark, passMarks: shared.passMarks };
}

// The rules (courseView, handleRequest and helpers) are in Rules.gs,
// a copy of courses/vle-rules.js so the demo on the site uses exactly the same rules.
