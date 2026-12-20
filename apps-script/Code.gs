/**
 * CSTeach course access and progress, run from a Google Sheet.
 *
 * The sheet has three tabs (Extensions → Apps Script → run setupSheets once to create them):
 *   Access    email | course | units | groups         which units each student may open
 *   Lessons   course | unit | step | section | type | title | link | kind | students
 *             kind is blank for the main lessons, or "support" / "extension" for extras;
 *             students is blank for everyone, or emails and/or group names (comma-separated)
 *   Progress  email | course | unit | step | completed   one row per finished step
 *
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
  Progress: ['email', 'course', 'unit', 'step', 'completed']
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
 *   { action: 'complete', token, course, unit, step }
 */
function doPost(e) {
  try {
    const request = JSON.parse(e.postData.contents);
    const email = verifiedEmail(request.token);
    const data = readSheets();

    if (request.action === 'course') {
      return json({ ok: true, email: email, units: courseView(email, request.course, data) });
    }

    if (request.action === 'complete') {
      const lock = LockService.getScriptLock();
      lock.waitLock(10000);
      try {
        const fresh = readSheets();
        const check = canComplete(email, request.course, request.unit, Number(request.step), fresh);
        if (!check.ok) return json({ ok: false, error: check.error });
        if (!check.already) {
          SpreadsheetApp.getActive().getSheetByName('Progress')
            .appendRow([email, request.course, request.unit, Number(request.step), new Date()]);
          fresh.progress.push({ email: email, course: request.course, unit: request.unit, step: Number(request.step) });
        }
        return json({ ok: true, email: email, units: courseView(email, request.course, fresh) });
      } finally {
        lock.releaseLock();
      }
    }

    return json({ ok: false, error: 'Unknown action.' });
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
function readSheets() {
  const book = SpreadsheetApp.getActive();
  const read = name => {
    const sheet = book.getSheetByName(name);
    if (!sheet) throw new Error(`The "${name}" sheet is missing. Run CSTeach → Set up sheets.`);
    const values = sheet.getDataRange().getValues();
    const head = values.shift().map(h => String(h).trim().toLowerCase());
    return values.map(row => Object.fromEntries(head.map((h, i) => [h, row[i]])));
  };
  return { access: read('Access'), lessons: read('Lessons'), progress: read('Progress') };
}

// The rules (allowedUnits, courseView, canComplete) are in Rules.gs,
// a copy of courses/vle-rules.js so the demo on the site uses exactly the same rules.
