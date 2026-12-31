// Shared helpers for CSTeach resources.

// Pages opened inside the lessons pop-up get ?embed in their address:
// mark them so the CSS can hide their own navigation.
if (new URLSearchParams(location.search).has('embed')) {
  document.documentElement.classList.add('embedded');
}

/**
 * Load a JSON file relative to the current page.
 * Browsers block fetch() for pages opened straight from disk (file://),
 * so the site must be served over http(s), e.g. GitHub Pages or
 * `python -m http.server`.
 */
async function loadJSON(path) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Could not load ${path} (HTTP ${response.status})`);
  }
  return response.json();
}

/** Show a friendly error box at the top of `container`. */
function showLoadError(container, path, error) {
  const box = document.createElement('div');
  box.className = 'load-error';
  const isFile = location.protocol === 'file:';
  box.textContent = isFile
    ? `The questions in ${path} can't be loaded when the page is opened directly from disk. ` +
      'Open it through a web server instead (for example GitHub Pages, or run "python -m http.server" in the repository folder).'
    : `Sorry, the questions could not be loaded (${error.message}).`;
  container.prepend(box);
  console.error(error);
}

/** Return a shuffled copy of an array (Fisher-Yates). */
function shuffled(items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Turn a string of 0s and 1s (spaces allowed) or an array of bits into an array of numbers. */
function toBits(value) {
  if (Array.isArray(value)) return value.map(Number);
  return String(value).replace(/\s+/g, '').split('').map(Number);
}

/** Message shown on the final screen for a given score. */
function congratsFor(score, max) {
  if (score / max > 0.9) return '🎉 Excellent work!';
  if (score / max > 0.6) return 'Good effort — keep practising!';
  return 'Keep going — you\'ll get there!';
}

/**
 * Save a finished practice attempt in the student's progress spreadsheet (the Scores tab).
 *   reportScore({ resource: 'twos', score: 7, max: 9, detail: '...' })
 * Inside the lessons pop-up, the lessons page saves it against that lesson. Opened on its
 * own (from the practice resources page), it is saved straight to the course sheet if the
 * student is signed in, with no lesson attached; if not, a note says how to sign in.
 */
function reportScore(result) {
  if (window.parent !== window) {
    try {
      window.parent.postMessage(Object.assign({ source: 'csteach-practice' }, result), location.origin);
    } catch (err) { /* the page around us is not on this site */ }
    return;
  }
  savePracticeScore(result);
}

const SITE_ROOT = new URL('../../', document.currentScript ? document.currentScript.src : location.href).href;

async function savePracticeScore(result) {
  const token = currentToken();
  if (!token) {
    if (document.getElementById('signInBanner')) return; // the banner at the top already says so
    scoreNote('Sign in on My courses to save your practice scores.', SITE_ROOT + 'courses/my.html', 'Sign in');
    return;
  }
  scoreNote('Saving your score…');
  try {
    const config = await loadJSON(SITE_ROOT + 'courses/data/vle-config.json');
    if (!config.scriptUrl) { scoreNote(''); return; }
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'practice-score', token, resource: result.resource, score: result.score, max: result.max, detail: result.detail })
    });
    const answer = await response.json();
    keepSession(answer);
    if (answer.ok) scoreNote(`✓ Score saved: ${result.score} / ${result.max}`);
    else if (/sign in/i.test(answer.error || '')) { forgetSignIn(true); scoreNote('Your sign-in has run out. Sign in again to save your scores.', SITE_ROOT + 'courses/my.html', 'Sign in'); }
    else if (/unknown action/i.test(answer.error || '')) scoreNote('Score not saved: the course sheet needs updating. Please tell your teacher.');
    else scoreNote('Score not saved: ' + (answer.error || 'something went wrong.'));
  } catch (err) {
    scoreNote('Score not saved: the course sheet did not answer. Check your internet connection.');
  }
}

/** A small note at the bottom of the page about saving the score. */
function scoreNote(text, href, linkText) {
  let note = document.getElementById('scoreNote');
  if (!text) { if (note) note.remove(); return; }
  if (!note) {
    note = document.createElement('div');
    note.id = 'scoreNote';
    note.setAttribute('role', 'status');
    note.style.cssText = 'position:fixed;left:50%;bottom:1.2rem;transform:translateX(-50%);z-index:40;max-width:calc(100vw - 2rem);' +
      'padding:0.65rem 1.1rem;border-radius:999px;font:500 0.85rem "DM Sans",sans-serif;display:flex;gap:0.8rem;align-items:center;' +
      'background:var(--surface2,#1a1650);color:var(--text,#e8e9f0);border:1px solid var(--purple-border,rgba(139,92,246,0.35));box-shadow:0 8px 24px rgba(0,0,0,0.35)';
    document.body.appendChild(note);
  }
  note.textContent = text;
  if (href) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = linkText || 'Open';
    link.style.cssText = 'color:var(--accent-soft,#c4b5fd);font-weight:600;white-space:nowrap';
    note.appendChild(link);
  }
}

/* ── Signing in ──
 * Google's sign-in token only lasts an hour. The first time the course sheet sees one, it
 * sends back its own signed "session" token that lasts SESSION_DAYS (set in Code.gs), so
 * students stay signed in on every page for days. Both are kept in localStorage, so every
 * tab and page on this site shares one sign-in. Signing out forgets both.
 */
const GOOGLE_TOKEN_KEY = 'csteach-id-token';
const SESSION_KEY = 'csteach-session';

/** What a token says about the student: { email, name, exp }. Works for both kinds. */
function tokenPayload(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(part))));
  } catch (err) { return null; }
}

function freshToken(key) {
  const token = localStorage.getItem(key);
  if (!token) return null;
  const payload = tokenPayload(token);
  if (payload && payload.exp * 1000 > Date.now() + 60000) return token;
  localStorage.removeItem(key);
  return null;
}

/** The token to send to the course sheet, or null if the student needs to sign in. */
function currentToken() {
  return freshToken(SESSION_KEY) || freshToken(GOOGLE_TOKEN_KEY);
}

/** Who is signed in ({ email, name }), or null. */
function signedInUser() {
  const payload = tokenPayload(currentToken());
  if (!payload || !payload.email) return null;
  const email = String(payload.email).toLowerCase();
  return { email, name: payload.given_name || payload.name || email.split('@')[0], fullName: payload.name || '' };
}

/** A new Google sign-in replaces any older session (it may be a different student). */
function newGoogleSignIn(credential) {
  localStorage.removeItem(SESSION_KEY);
  localStorage.setItem(GOOGLE_TOKEN_KEY, credential);
  window.dispatchEvent(new Event('csteach-signed-in')); // the menu shows their name
}

/** Keeps the long session token the course sheet sends back. */
function keepSession(result) {
  if (result && typeof result.session === 'string') localStorage.setItem(SESSION_KEY, result.session);
  // The server says whether this person is in the Admins tab, so the teacher links show on any device.
  if (result && typeof result.admin === 'boolean' && result.email) {
    const before = localStorage.getItem('csteach-admin') || '';
    const after = result.admin ? String(result.email).toLowerCase() : '';
    if (after) localStorage.setItem('csteach-admin', after);
    else if (before.toLowerCase() === String(result.email).toLowerCase()) localStorage.removeItem('csteach-admin');
    if ((localStorage.getItem('csteach-admin') || '') !== before) window.dispatchEvent(new Event('csteach-admin-change'));
  }
  // How many reviews the student's teacher is waiting for, for the sidebar's Notifications badge.
  if (result && typeof result.notifications === 'number' && result.email) {
    localStorage.setItem(NOTIFY_KEY, JSON.stringify({ email: String(result.email).toLowerCase(), count: result.notifications }));
    window.dispatchEvent(new Event('csteach-notifications-change'));
  }
}

const NOTIFY_KEY = 'csteach-notifications';

/** Open review requests for the signed-in student, as last reported by the course sheet. */
function notificationCount(email) {
  try {
    const saved = JSON.parse(localStorage.getItem(NOTIFY_KEY) || '{}');
    return saved.email && saved.email === String(email || '').toLowerCase() ? Number(saved.count) || 0 : 0;
  } catch (err) { return 0; }
}

/* The courses the signed-in person is in, kept so the menu (courses/sidebar.js) can link to them on every page. */
const MY_COURSES_KEY = 'csteach-my-courses'; // { email, at, ids, projects }: projects is the courses that have My project switched on

/** mycourses is the course sheet's answer to 'mycourses' or 'redeem'. */
function rememberMyCourses(mycourses) {
  localStorage.setItem(MY_COURSES_KEY, JSON.stringify({ email: String(mycourses.email).toLowerCase(), at: Date.now(), ids: mycourses.courses.map(c => c.course), projects: (mycourses.projects || (savedMyCourses(mycourses.email) || {}).projects || []).map(p => p.course || p) }));
  window.dispatchEvent(new Event('csteach-my-courses-change'));
}

/** { at, ids, projects } for this person, or null if this browser hasn't been told their courses yet. */
function savedMyCourses(email) {
  try {
    const saved = JSON.parse(localStorage.getItem(MY_COURSES_KEY));
    return saved && saved.email === String(email || '').toLowerCase() && Array.isArray(saved.ids) ? saved : null;
  } catch (err) { return null; }
}

/** Signs out in this browser and goes to the sign-in page, or stays on this page if stay is true. */
function forgetSignIn(stay) {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(NOTIFY_KEY);
  localStorage.removeItem(MY_COURSES_KEY);
  localStorage.removeItem(GOOGLE_TOKEN_KEY);
  if (!window.csteachGate) return;
  window.csteachGate.forget();
  if (!stay) window.csteachGate.leave(true);
}

/* ── Registered people only (see gate.js) ── */

/** One request to the course sheet as the signed-in person. Throws a message to show if it says no. */
async function askSheet(config, body) {
  let result;
  try {
    const response = await fetch(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // a "simple" request, so no CORS preflight
      body: JSON.stringify(Object.assign({ token: currentToken() }, body))
    });
    result = await response.json();
  } catch (err) {
    throw new Error('The course sheet did not answer. Check your internet connection and try again.');
  }
  keepSession(result);
  if (!result.ok) throw new Error(result.error || 'Something went wrong.');
  return result;
}

/** Asks the course sheet whether the signed-in person is registered: { email, registered }. */
async function checkRegistration(config) {
  try {
    const result = await askSheet(config, { action: 'registered' });
    return { email: result.email, registered: result.registered };
  } catch (err) {
    if (!/unknown action/i.test(err.message)) throw err;
  }
  // The course sheet's script is older than this page: work it out from the student's courses.
  const mine = await askSheet(config, { action: 'mycourses' });
  return { email: mine.email, registered: mine.courses.length > 0 || mine.admin === true };
}

// Now and then, check in the background that this person is still registered, so someone taken
// out of the sheet loses the site too. No answer changes nothing.
const RECHECK_MS = 60 * 60 * 1000;
async function recheckRegistration() {
  const gate = window.csteachGate;
  if (!gate || gate.off || !gate.open() || gate.age() < RECHECK_MS) return;
  try {
    const result = await checkRegistration(await loadJSON(SITE_ROOT + 'courses/data/vle-config.json'));
    if (result.registered) gate.remember(result.email);
    else { gate.forget(); if (!gate.openPage) gate.leave(); }
  } catch (err) { /* try again on the next page */ }
}

if (window.csteachGate) {
  recheckRegistration();
} else {
  // A page without gate.js in its <head> still gets it, just a moment later.
  const script = document.createElement('script');
  script.src = SITE_ROOT + 'assets/js/gate.js';
  document.head.appendChild(script);
}

/* ── "Not signed in" banner on the practice pages ──
 * The practice resources page and the practice pages opened from it save each attempt when the
 * student is signed in (reportScore above). When they aren't, a banner says so before they start.
 * A page with nothing to score has data-no-scores on its <body>, and no banner.
 */
function showPracticeSignInBanner() {
  if (document.body.dataset.page !== 'practice' || 'noScores' in document.body.dataset || document.documentElement.classList.contains('embedded')) return;
  let banner = document.getElementById('signInBanner');
  if (currentToken()) { if (banner) banner.remove(); return; }
  if (banner) return;
  banner = document.createElement('div');
  banner.id = 'signInBanner';
  banner.setAttribute('role', 'status');
  banner.style.cssText = 'display:flex;flex-wrap:wrap;gap:0.4rem 1rem;align-items:center;justify-content:space-between;' +
    'margin:0 0 1.5rem;padding:0.75rem 1rem;border-radius:12px;font:500 0.88rem "DM Sans",sans-serif;line-height:1.4;' +
    'background:rgba(var(--warn-rgb,251,191,36),0.12);border:1px solid rgba(var(--warn-rgb,251,191,36),0.45);color:var(--text,#3d2e00)';
  const text = document.createElement('span');
  text.textContent = "⚠️ You're not signed in, so your practice won't be recorded.";
  const link = document.createElement('a');
  link.href = SITE_ROOT + 'courses/my.html';
  link.textContent = 'Sign in to save your scores →';
  link.style.cssText = 'color:var(--heading,#3d2e00);font-weight:700;white-space:nowrap;text-decoration:underline';
  banner.append(text, link);
  const page = document.getElementById('page') || document.body;
  page.prepend(banner);
}
showPracticeSignInBanner();
// Signing in or out in another tab, or coming back to this one, updates the banner.
window.addEventListener('storage', showPracticeSignInBanner);
window.addEventListener('focus', showPracticeSignInBanner);
