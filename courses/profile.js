// My profile: courses/profile.html, opened from the person's name in the menu.
// It holds a link to their own GitHub page, which their teacher sees beside any source code they share. The rules are
// githubProfile in vle-rules.js. Add ?demo to the address to try it with no sheet.
(async function () {
  const $ = id => document.getElementById(id);
  const signInBox = $('signIn'), loadingBox = $('loading'), main = $('profile');
  let config;
  try { config = await loadJSON('data/vle-config.json'); } catch (err) { showLoadError($('page'), 'courses/data', err); return; }
  const configured = Boolean(config.scriptUrl && config.clientId);
  let demo = params.has('demo');

  /* ── Sign in ── */

  function show(box) { [signInBox, loadingBox, main].forEach(b => { b.hidden = b !== box; }); }

  function showSignIn(message) {
    show(signInBox);
    $('signInMsg').textContent = message || '';
    $('notSetUp').hidden = configured;
    $('googleButton').hidden = !configured;
    if (configured) startGoogle();
  }

  let googleReady = false;
  function startGoogle() {
    if (googleReady) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      googleReady = true;
      window.google.accounts.id.initialize({
        client_id: config.clientId,
        callback: response => { newGoogleSignIn(response.credential); demo = false; load(); },
        auto_select: true
      });
      window.google.accounts.id.renderButton($('googleButton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
      window.google.accounts.id.prompt();
    };
    document.head.appendChild(script);
  }
  $('demoButton').addEventListener('click', () => { demo = true; load(); });

  /* ── The profile ── */

  async function api(body) {
    if (!demo) return askSheet(config, body);
    if (body.action === 'profile-save') {
      const page = githubProfile(body.github);
      if (!page.ok) throw new Error(page.error);
      localStorage.setItem(DEMO_PROFILE_KEY, page.link);
    }
    return { email: DEMO_STUDENT, github: demoGithub() };
  }

  function say(text, bad) {
    $('message').textContent = text;
    $('message').className = 'code-state' + (bad ? ' bad' : ' ok');
  }

  function draw(result) {
    const user = demo ? null : signedInUser();
    $('name').textContent = demo ? 'Demo student' : (user && (user.fullName || user.name)) || result.email;
    $('email').textContent = result.email;
    $('github').value = result.github;
    $('open').hidden = !result.github;
    $('open').replaceChildren(...(result.github ? ['Check it opens your page: ', codeLink(result.github)] : []));
  }

  async function load() {
    if (!demo && !currentToken()) { showSignIn(); return; }
    show(loadingBox);
    try {
      draw(await api({ action: 'profile' }));
      $('demoBanner').hidden = !demo;
      say('');
      show(main);
    } catch (err) {
      if (/sign in/i.test(err.message)) forgetSignIn();
      showSignIn(/unknown action/i.test(err.message) ? "Profiles haven't been switched on yet. Your teacher needs to update the course sheet's script." : err.message);
    }
  }

  $('form').addEventListener('submit', async e => {
    e.preventDefault();
    const page = githubProfile($('github').value);
    if (!page.ok) { say(page.error, true); $('github').focus(); return; }
    $('save').disabled = true;
    say('Saving…');
    try {
      draw(await api({ action: 'profile-save', github: page.link }));
      say(page.link ? '✓ Saved.' : '✓ Your GitHub page has been taken off your profile.');
    } catch (err) {
      say(`Not saved. ${err.message}`, true);
    }
    $('save').disabled = false;
  });

  load();
})();
