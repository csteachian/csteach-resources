/**
 * CSTeach course access and progress, run from a Google Sheet.
 *
 * The sheet has three tabs (Extensions → Apps Script → run setupSheets once to create them):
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

    if (request.action === 'course') {
      return json({ ok: true, email: email, units: courseView(email, course, readSheets()) });
    }

    if (request.action === 'admin') {
      const data = readSheets();
      data.admins = readTab('Admins');
      if (!isAdmin(email, data.admins)) return json({ ok: false, error: `${email} is not an administrator. Ask the sheet owner to add you to the Admins tab.` });
      return json({ ok: true, email: email, courses: adminView(data) });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const data = readSheets();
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
      Object.keys(result.add).forEach(name => {
        result.add[name].forEach(row => {
          const columns = SHEETS[name];
          book.getSheetByName(name).appendRow(columns.map(col => ['completed', 'time', 'earned'].includes(col) ? now : row[col]));
          if (data[name.toLowerCase()]) data[name.toLowerCase()].push(row);
        });
      });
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

/** Checks a Google sign-in ID token and returns the student's email address. */
function verifiedEmail(token) {
  if (!token) throw new Error('Please sign in.');
  const clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) throw new Error('The teacher has not set the Google client ID yet.');
  const response = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) throw new Error('Your sign-in has expired. Please sign in again.');
  const info = JSON.parse(response.getContentText());
  if (info.aud !== clientId) throw new Error('This sign-in was not made for this site.');
  if (String(info.email_verified) !== 'true') throw new Error('Your Google email address is not verified.');
  return String(info.email).toLowerCase();
}

/** Reads the three tabs into arrays of objects keyed by their header names. */
/** One tab as an array of objects keyed by its header names. */
function readTab(name) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet) throw new Error(`The "${name}" sheet is missing. Run CSTeach → Set up sheets.`);
  const values = sheet.getDataRange().getValues();
  const head = values.shift().map(h => String(h).trim().toLowerCase());
  return values.map(row => Object.fromEntries(head.map((h, i) => [h, row[i]])));
}

function readSheets() {
  return { access: readTab('Access'), lessons: readTab('Lessons'), progress: readTab('Progress'), checks: readTab('Checks'), activity: readTab('Activity') };
}

// The rules (courseView, handleRequest and helpers) are in Rules.gs,
// a copy of courses/vle-rules.js so the demo on the site uses exactly the same rules.
