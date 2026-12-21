/**
 * CSTeach course access and progress, run from a Google Sheet.
 *
 * The sheet has these tabs (Extensions → Apps Script → run setupSheets once to create them):
 *   Access    email | course | units | groups         which units each student may open
 *   Lessons   course | unit | step | section | type | title | link | kind | students
 *             kind is blank for the main lessons, or "support" / "extension" for extras;
 *             students is blank for everyone, or emails and/or group names (comma-separated)
 *   Progress  email | course | unit | step | completed   one row per finished step
 *   Checks    course | unit | step | question | answer | students
 *             optional exit-ticket questions; "|" separates accepted answers
 *   Badges    email | course | unit | earned   written by the script when a student finishes a unit
 *   Admins    email | name   who may open the admin dashboard (courses/admin.html)
 *   Activity  email | course | unit | step | item | event | detail | time
 *             written by the script: opened, watched (90% of a video), answered, attempt (wrong answer)
 *
 * A step can only be finished once its main items have been opened, its YouTube videos
 * watched to 90%, and its check questions answered correctly.
 * Steps in a unit unlock in order: step 1 is always open, and step N opens once
 * step N-1 has a row in Progress. Links for locked steps are never sent to the browser.
 *
 * Paste this file as Code.gs and courses/vle-rules.js as Rules.gs.
 * Deploy as a web app (Execute as: Me, Who has access: Anyone) and put its URL and
 * your Google OAuth client ID in courses/data/vle-config.json. See apps-script/README.md.
 */

const SHEETS = {
  Access:   ['email', 'course', 'units', 'groups'],
  Lessons:  ['course', 'unit', 'step', 'section', 'type', 'title', 'link', 'kind', 'students'],
  Progress: ['email', 'course', 'unit', 'step', 'completed'],
  Checks:   ['course', 'unit', 'step', 'question', 'answer', 'students'],
  Activity: ['email', 'course', 'unit', 'step', 'item', 'event', 'detail', 'time'],
  Badges:   ['email', 'course', 'unit', 'earned'],
  Admins:   ['email', 'name']
};

/* ── Sheet menu and setup ── */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('CSTeach')
    .addItem('Set up sheets', 'setupSheets')
    .addItem('Set Google client ID…', 'promptClientId')
    .addItem('Refresh site data now', 'refreshSiteData')
    .addToUi();
}

/** Creates any missing tabs and header columns. Safe to run more than once. */
function setupSheets() {
  const book = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(name => {
    let sheet = book.getSheetByName(name);
    if (!sheet) sheet = book.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(SHEETS[name]);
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
  if (!name || ['Access', 'Lessons', 'Checks'].includes(name)) forget('static');
  if (!name || ['Progress', 'Activity'].includes(name)) forget('students');
}

/** CSTeach → Refresh site data now: use after importing a CSV or editing a tab another way. */
function refreshSiteData() {
  forget('static');
  forget('students');
  SpreadsheetApp.getActive().toast('Students will see the latest sheet on their next click.', 'CSTeach');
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

function doGet() {
  return json({ ok: true, message: 'CSTeach access service is running.' });
}

/**
 * The course site sends a text/plain POST (no CORS preflight) with JSON:
 *   { action: 'course',   token, course }
 *   { action: 'event',    token, course, unit, step, item, event: 'opened' | 'watched' }
 *   { action: 'answer',   token, course, unit, step, question, answer }
 *   { action: 'complete', token, course, unit, step }
 *   { action: 'admin',    token }   every course and student, only for emails in the Admins tab
 * The rules are in handleRequest (Rules.gs); this function only reads and writes the sheet.
 */
function doPost(e) {
  try {
    const request = JSON.parse(e.postData.contents);
    const email = verifiedEmail(request.token);
    const course = String(request.course || '').trim().toLowerCase();

    if (request.action === 'admin') {
      if (!isAdmin(email, readTab('Admins'))) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      // The dashboard always reads Progress and Activity fresh from the sheet.
      const shared = sharedData();
      const data = { access: shared.access, lessons: shared.lessons, checks: shared.checks, progress: readTab('Progress'), activity: readTab('Activity') };
      return json({ ok: true, email: email, courses: adminView(data) });
    }

    if (request.action === 'course') {
      const shared = sharedData();
      const mine = studentData(email, shared, false);
      return json({ ok: true, email: email, units: courseView(email, course, withStudent(shared, mine)) });
    }

    // Saving: one request at a time, so a step is never finished twice or half saved.
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const shared = sharedData();
      const mine = studentData(email, shared, true);
      const data = withStudent(shared, mine);
      const result = handleRequest(email, course, request, data);
      if (!result.ok) return json({ ok: false, error: result.error });
      const book = SpreadsheetApp.getActive();
      const now = new Date();
      // Check every tab exists before writing anything, so a step is never half saved.
      Object.keys(result.add).forEach(name => {
        if (result.add[name].length && !book.getSheetByName(name)) {
          throw new Error(`The "${name}" sheet is missing. Ask your teacher to run CSTeach → Set up sheets.`);
        }
      });
      let changed = false;
      Object.keys(result.add).forEach(name => {
        result.add[name].forEach(row => {
          const columns = SHEETS[name];
          book.getSheetByName(name).appendRow(columns.map(col => ['completed', 'time', 'earned'].includes(col) ? now : row[col]));
          if (name === 'Progress') { mine.progress.push(row); changed = true; }
          if (name === 'Activity') { mine.activity.push(row); changed = true; }
        });
      });
      if (changed) saveStudent(mine);
      return json({ ok: true, email: email, correct: result.correct, badge: result.badge, units: courseView(email, course, data) });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json({ ok: false, error: String(err.message || err) });
  }
}

function json(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Checks a Google sign-in ID token and returns the student's email address.
 * Google is only asked once per sign-in: the answer is remembered until the token expires
 * (about an hour), so clicks after the first one skip that call.
 */
function verifiedEmail(token) {
  if (!token) throw new Error('Please sign in.');
  const cache = CacheService.getScriptCache();
  const key = 'tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token)));
  const known = cache.get(key);
  if (known) return known;

  const clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) throw new Error('The teacher has not set the Google client ID yet.');
  const response = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) throw new Error('Your sign-in has expired. Please sign in again.');
  const info = JSON.parse(response.getContentText());
  if (info.aud !== clientId) throw new Error('This sign-in was not made for this site.');
  if (String(info.email_verified) !== 'true') throw new Error('Your Google email address is not verified.');
  const email = String(info.email).toLowerCase();
  const left = Math.floor(Number(info.exp) - Date.now() / 1000 - 60);
  if (left > 30) cache.put(key, email, Math.min(left, 21600));
  return email;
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

/** Access, Lessons and Checks: from the cache, or read from the sheet and saved there. */
function sharedData() {
  const key = 'shared:' + generation('static');
  const saved = getBig(key);
  if (saved) return saved;
  const data = { access: readTab('Access'), lessons: readTab('Lessons'), checks: readTab('Checks') };
  const entries = {};
  addBig(entries, key, data);
  putAll(entries, SHARED_SECONDS);
  return data;
}

/**
 * One student's Progress and Activity rows. On a cache miss the whole of both tabs is read
 * once and every student in Access gets a saved copy, so the next students are quick too.
 * That rebuild holds the lock, so a save can't land between reading the sheet and saving the copies.
 */
function studentData(email, shared, haveLock) {
  const gen = generation('students');
  const key = 'stu:' + gen + ':' + email;
  const saved = getBig(key);
  if (saved) return unpackStudent(email, gen, saved);
  // Someone who isn't in Access has no lessons, so there is nothing to read.
  if (!shared.access.some(row => norm(row.email) === email)) return { email: email, gen: gen, progress: [], activity: [] };

  const lock = haveLock ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(30000);
  try {
    const again = getBig(key); // another request may have just rebuilt the copies
    if (again) return unpackStudent(email, gen, again);
    const packs = {};
    shared.access.forEach(row => { if (norm(row.email)) packs[norm(row.email)] = { p: [], a: [] }; });
    readTab('Progress').forEach(row => {
      const who = norm(row.email);
      if (packs[who]) packs[who].p.push([row.course, row.unit, row.step, row.completed]);
    });
    readTab('Activity').forEach(row => {
      const who = norm(row.email);
      if (packs[who] && norm(row.event) !== 'attempt') packs[who].a.push([row.course, row.unit, row.step, row.item, row.event]);
    });
    const entries = {};
    Object.keys(packs).forEach(who => addBig(entries, 'stu:' + gen + ':' + who, packs[who]));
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
    progress: pack.p.map(r => ({ email: email, course: r[0], unit: r[1], step: r[2], completed: r[3] })),
    activity: pack.a.map(r => ({ email: email, course: r[0], unit: r[1], step: r[2], item: r[3], event: r[4] }))
  };
}

/** Saves a student's copy after the script added rows for them (call while holding the lock). */
function saveStudent(mine) {
  const pack = {
    p: mine.progress.map(r => [r.course, r.unit, r.step, r.completed]),
    a: mine.activity.filter(r => norm(r.event) !== 'attempt').map(r => [r.course, r.unit, r.step, r.item, r.event])
  };
  const entries = {};
  addBig(entries, 'stu:' + mine.gen + ':' + mine.email, pack);
  putAll(entries, STUDENT_SECONDS);
}

function withStudent(shared, mine) {
  return { access: shared.access, lessons: shared.lessons, checks: shared.checks, progress: mine.progress, activity: mine.activity };
}

// The rules (courseView, handleRequest and helpers) are in Rules.gs,
// a copy of courses/vle-rules.js so the demo on the site uses exactly the same rules.
