// Counts how much each practice resource is used, for courses/admin/practice.html (teachers only).
//
// Nothing here says who: no name, email, sign-in or number for this visitor is sent, and nothing is kept in the
// browser. The page adds up what happens, and sends the totals about once a minute and when it is left. The course
// sheet adds them to that week's totals. Teachers aren't counted while signed in, and nor is anything on localhost.
//
//   countPractice('sql', 'starts', { level: 'n5', stage: 'choose' })          or 'opens' or 'finishes'
//   countAnswer('sql', { level: 'n5', stage: 'choose', question: 3 }, true)   the first answer to a question
//   askIfHelped(box, 'sql', { level: 'n5', stage: 'choose' })                 puts "Did this help?" in box
//
// A new resource also needs adding to PRACTICE_TOOLS in courses/vle-rules.js.

const practiceCounts = (function () {
  const SEND_EVERY = 60000;
  const waiting = new Map(); // what hasn't been sent yet
  let timer = null;
  let address = null;        // the course sheet's script, once vle-config.json has been read

  const user = signedInUser();
  const isTeacher = Boolean(user) && user.email === (localStorage.getItem('csteach-admin') || '').toLowerCase();
  const off = isTeacher || !window.csteachGate || window.csteachGate.off;

  function add(resource, place, field) {
    if (off) return;
    const { level = '', stage = '', question = '' } = place || {};
    const key = [resource, level, stage, question].join('|');
    if (!waiting.has(key)) waiting.set(key, { resource, level, stage, question });
    const row = waiting.get(key);
    row[field] = (row[field] || 0) + 1;
    if (!timer) timer = setTimeout(send, SEND_EVERY);
  }

  function send() {
    clearTimeout(timer);
    timer = null;
    if (!waiting.size) return;
    if (!address) { timer = setTimeout(send, SEND_EVERY); return; }
    const counts = [...waiting.values()];
    waiting.clear();
    // keepalive lets it finish after the page has gone. A count that doesn't arrive isn't worth telling a student about.
    fetch(address, {
      method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'count', counts })
    }).catch(() => {});
  }

  if (!off) {
    loadJSON(SITE_ROOT + 'courses/data/vle-config.json').then(config => { address = config.scriptUrl || null; }).catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); });
    window.addEventListener('pagehide', send); // also when a lesson's pop-up closes
  }
  return { add };
})();

function countPractice(resource, field, place) {
  // Refreshing the page isn't opening it again.
  if (field === 'opens') {
    const [visit] = performance.getEntriesByType('navigation');
    if (visit && visit.type === 'reload') return;
  }
  practiceCounts.add(resource, place, field);
}

function countAnswer(resource, place, right) {
  practiceCounts.add(resource, place, 'answered');
  if (right) practiceCounts.add(resource, place, 'right_first');
}

/** Puts "Did this help?" in box. Each place is only asked about until it is answered, or the page is opened again. */
const helpedPlaces = new Set();
function askIfHelped(box, resource, place = {}) {
  const key = [resource, place.level, place.stage].join('|');
  box.textContent = '';
  box.className = 'helped';
  box.hidden = helpedPlaces.has(key);
  if (box.hidden) return;
  const group = document.createElement('div');
  group.className = 'helped-ask';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Did this help? Optional and anonymous');
  const question = document.createElement('span');
  question.textContent = 'Did this help?';
  const thanks = document.createElement('p');
  thanks.setAttribute('role', 'status');
  group.append(question, ...[['👍', 'Yes', 'helped'], ['👎', 'Not really', 'not_helped']].map(([emoji, words, field]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary';
    button.textContent = `${emoji} ${words}`;
    button.addEventListener('click', () => {
      helpedPlaces.add(key);
      practiceCounts.add(resource, place, field);
      group.remove();
      thanks.textContent = 'Thanks for telling us!';
      thanks.tabIndex = -1;
      thanks.focus();
    });
    return button;
  }));
  const note = document.createElement('small');
  note.textContent = 'Optional. Your name isn\'t sent.';
  group.append(note);
  box.append(group, thanks);
}
