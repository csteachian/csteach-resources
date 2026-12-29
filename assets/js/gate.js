// Only registered people can use the courses, lessons and dashboards. Load this first in the <head>
// of every page. The practice resources are open to everyone: those pages say <html data-open-page>.
//
// Registered means the signed-in Google account is in the Access tab (students) or the Admins
// tab (teachers) of the course sheet. The sheet is asked on sign-in.html, and the answer is
// remembered in this browser, so other pages open without waiting for it. Anyone else is sent
// to sign-in.html, which links to www.csteach.uk.
//
// This hides the pages; it can't lock the files, because GitHub Pages gives every file to
// anyone who has its exact address. Students' own data is locked: the course sheet checks
// every request itself. See "What is and isn't locked" in apps-script/README.md.
(function () {
  const REGISTERED_KEY = 'csteach-registered'; // { email, at }: who the sheet said is registered, and when
  const root = new URL('../../', document.currentScript.src).href;
  // On your own computer (python -m http.server) Google sign-in isn't set up, so nothing is hidden.
  const off = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

  /** The email in a saved sign-in that hasn't run out, or ''. */
  function emailIn(key) {
    try {
      const part = localStorage.getItem(key).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(decodeURIComponent(escape(atob(part))));
      return payload.exp * 1000 > Date.now() + 60000 ? String(payload.email || '').toLowerCase() : '';
    } catch (err) { return ''; }
  }
  const signedInEmail = () => emailIn('csteach-session') || emailIn('csteach-id-token');

  function saved() {
    try { return JSON.parse(localStorage.getItem(REGISTERED_KEY)) || {}; } catch (err) { return {}; }
  }

  const isStudent = () => {
    const email = signedInEmail();
    return Boolean(email) && email !== (localStorage.getItem('csteach-admin') || '').toLowerCase();
  };
  /** The site's front pages: practice resources and the course list. Not when shown as a demo or in the pop-up. */
  function isFrontPage(address) {
    const url = new URL(address);
    return ['', 'index.html', 'courses/', 'courses/index.html'].includes((url.origin + url.pathname).replace(root, '')) &&
      !url.searchParams.has('demo') && !url.searchParams.has('embed');
  }
  const dashboard = root + 'courses/my.html';

  const gate = window.csteachGate = {
    off,
    /** True on a page anyone may use without signing in. */
    openPage: document.documentElement.hasAttribute('data-open-page'),
    /**
     * Where to go after signing in. Students start on My courses, their dashboard, unless they
     * opened a link to a particular page. After Sign out it is always My courses, as the next
     * person on this computer may be someone else. Teachers go on to the page they asked for.
     */
    startPage(next, signedOut) { return isStudent() && (signedOut || isFrontPage(next)) ? dashboard : next; },
    /** True if the person signed in now is known to be registered. */
    open() {
      const email = signedInEmail();
      return off || Boolean(email && saved().email === email);
    },
    /** How long ago the sheet last said so, in milliseconds. */
    age() { return Date.now() - (Number(saved().at) || 0); },
    remember(email) { localStorage.setItem(REGISTERED_KEY, JSON.stringify({ email: String(email).toLowerCase(), at: Date.now() })); },
    forget() { localStorage.removeItem(REGISTERED_KEY); },
    /** Go to the sign-in page, and come back here afterwards. signedOut stops Google signing straight back in. */
    leave(signedOut) {
      if (off) return;
      document.documentElement.style.visibility = 'hidden';
      const here = location.pathname + location.search + location.hash;
      location.replace(`${root}sign-in.html?${signedOut ? 'out=1&' : ''}next=${encodeURIComponent(here)}`);
    }
  };

  if (!document.documentElement.hasAttribute('data-sign-in-page')) {
    if (!gate.open()) { if (!gate.openPage) gate.leave(); }
    // Students stay signed in for days, so opening the site's front page also starts them on My
    // courses. Coming from another page here (the Practice resources link) shows the page itself.
    else if (!off && isStudent() && isFrontPage(location.href) && !document.referrer.startsWith(root)) {
      document.documentElement.style.visibility = 'hidden';
      location.replace(dashboard);
    }
  }

  // A sign-in can run out while a page is open. The page then shows its own sign-in box, and
  // that box's demo, which shows real lessons, is only for registered people too.
  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('#demoButton') && !gate.open()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      gate.leave();
    }
  }, true);
})();
