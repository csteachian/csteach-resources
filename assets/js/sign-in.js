// sign-in.html: signs people in with Google, asks the course sheet if they are registered
// (checkRegistration in common.js), then sends students to My courses and teachers to the page they
// wanted (startPage in gate.js).
(async function () {
  const $ = id => document.getElementById(id);
  const gate = window.csteachGate;
  const params = new URLSearchParams(location.search);
  const cameFromSignOut = params.has('out');
  let signedOut = cameFromSignOut; // they pressed Sign out, so don't let Google sign them straight back in

  /** The page they came from, but only ever one on this site. */
  function nextPage() {
    try {
      const url = new URL(params.get('next') || '', SITE_ROOT);
      if (url.href.startsWith(SITE_ROOT) && url.pathname !== location.pathname) return url.href;
    } catch (err) { /* not an address */ }
    return SITE_ROOT;
  }
  const goOn = () => location.replace(gate.startPage(nextPage(), cameFromSignOut));

  function show(id) {
    ['loading', 'signIn', 'notRegistered', 'problem'].forEach(box => { $(box).hidden = box !== id; });
  }
  function problem(text) {
    $('problemText').textContent = text;
    show('problem');
  }

  if (gate.open()) { goOn(); return; }

  let config;
  async function start() {
    show('loading');
    try { config = config || await loadJSON('courses/data/vle-config.json'); }
    catch (err) { problem('The page did not load properly. Check your internet connection and try again.'); return; }
    if (currentToken()) check(); else showSignIn();
  }

  async function check() {
    show('loading');
    try {
      const result = await checkRegistration(config);
      if (result.registered) { gate.remember(result.email); goOn(); return; }
      $('who').textContent = result.email;
      show('notRegistered');
    } catch (err) {
      if (/sign in/i.test(err.message)) { forgetSignIn(true); showSignIn(err.message); }
      else problem(err.message);
    }
  }

  /* ── Google ── */

  let google = null;
  function showSignIn(message) {
    $('signInMsg').textContent = message || '';
    show('signIn');
    if (google) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      google = window.google.accounts.id;
      google.initialize({
        client_id: config.clientId,
        callback: response => { newGoogleSignIn(response.credential); check(); },
        auto_select: !signedOut
      });
      google.renderButton($('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      if (signedOut) google.disableAutoSelect(); else google.prompt();
    };
    script.onerror = () => { script.remove(); problem("Google's sign-in did not load. Check your internet connection and try again."); };
    document.head.appendChild(script);
  }

  $('otherAccount').addEventListener('click', () => {
    forgetSignIn(true);
    signedOut = true;
    if (google) google.disableAutoSelect();
    showSignIn();
  });
  $('checkAgain').addEventListener('click', start);
  $('retry').addEventListener('click', start);

  /* ── A course code registers a student by itself ── */

  $('codeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('codeInput').value.trim();
    if (!code) { $('codeInput').focus(); return; }
    const button = $('codeButton');
    button.disabled = true;
    button.textContent = 'Checking…';
    $('codeMsg').className = 'code-msg';
    $('codeMsg').textContent = '';
    try {
      const result = await askSheet(config, { action: 'redeem', code });
      gate.remember(result.email);
      goOn();
    } catch (err) {
      if (/sign in/i.test(err.message)) { forgetSignIn(true); showSignIn(err.message); }
      $('codeMsg').className = 'code-msg bad';
      $('codeMsg').textContent = err.message;
    } finally {
      button.disabled = false;
      button.textContent = 'Use code';
    }
  });

  start();
})();
