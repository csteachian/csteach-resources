// Sidebar navigation for the course pages (courses/ and courses/admin/) and the practice
// pages (the site's front page, twos/, floatingpoint/). Load it after courses.js. It adds a sidebar on the left of wide screens, which can be
// folded to icons, and a top bar with a menu button on phones. Nothing here is secret:
// the teacher links only show for an account the course sheet says is in Admins, and the
// course sheet still refuses anyone who isn't in the Admins tab.
(function () {
  const root = document.documentElement;
  if (root.classList.contains('embedded')) return; // pages inside the lessons pop-up

  const FOLD_KEY = 'csteach-sidebar';
  const CLOSED_KEY = 'csteach-sidebar-closed'; // menus this person has collapsed
  const script = document.currentScript;
  const base = new URL('./', script ? script.src : location.href).href; // …/courses/
  const at = path => new URL(path, base).href;
  const pageName = document.body.dataset.page || '';
  const query = new URLSearchParams(location.search);
  const demo = query.has('demo') ? '?demo' : '';

  /* ── Icons (24×24 outlines) ── */
  const ICONS = {
    mine: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    practice: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="m9 9 2 2-2 2M13 13h2"/>',
    display: '<path d="M4 20 9.5 5h1L16 20"/><path d="M6.2 14h7.6"/><path d="M17 20v-6.5a2.5 2.5 0 0 1 5 0V20M17 16.5h5"/>',
    study: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>',
    dashboard: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    builder: '<path d="m14.5 5.5 4 4L8 20H4v-4z"/><path d="m12.5 7.5 4 4"/>',
    report: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
    project: '<path d="M12 3c3.5 2 5 5.2 5 9l-2.2 4H9.2L7 12c0-3.8 1.5-7 5-9z"/><circle cx="12" cy="10" r="1.6"/><path d="M7.2 12.5 4.5 16l3.6-.4M16.8 12.5l2.7 3.5-3.6-.4M12 18.5V21"/>',
    growth: '<path d="M12 21v-9"/><path d="M12 14c0-4-2.5-6.5-7.5-6.5 0 4.5 2.5 6.5 7.5 6.5z"/><path d="M12 11c0-4 2.5-7 7.5-7 0 4.5-2.5 7-7.5 7z"/>',
    star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
    code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5"/>',
    marks: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 15h18M14 4v16"/>',
    passes: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V17c3.5 2.5 8.5 2.5 12 0v-5.5M22 9v6"/>',
    counts: '<path d="M4 5h16M4 12h10M4 19h6"/>',
    fold: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m15 10-2 2 2 2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    signout: '<path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8"/><path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
  };
  function icon(name, cls) {
    const span = document.createElement('span');
    span.className = cls || 'sb-icon';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
    return span;
  }
  function make(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /* ── Who is signed in (read from the sign-in token by courses.js; nothing is sent anywhere) ── */
  let user = typeof signedInUser === 'function' ? signedInUser() : null;
  const admin = (localStorage.getItem('csteach-admin') || '').toLowerCase();
  let isAdmin = Boolean(demo && /^(admin|builder|marks|passes|counts|projects|studentcode|strengths)$/.test(pageName)) || Boolean(user && admin && user.email === admin);

  /* ── Building the sidebar ── */
  const side = make('aside', 'sb');
  side.id = 'sidebar';
  side.setAttribute('aria-label', 'Site menu');

  const top = make('div', 'sb-top');
  const brand = make('a', 'sb-brand');
  brand.href = at('my.html' + demo);
  const logo = make('img', 'sb-logo');
  logo.src = at('../assets/images/new_csteach_logo.png');
  logo.alt = '';
  brand.append(logo, make('span', 'sb-word', 'CSTeach+'));
  brand.setAttribute('aria-label', 'CSTeach: My courses');
  const fold = make('button', 'sb-fold');
  fold.type = 'button';
  fold.appendChild(icon('fold'));
  const closeBtn = make('button', 'sb-close');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close menu');
  closeBtn.appendChild(icon('close'));
  top.append(brand, fold, closeBtn);
  side.appendChild(top);

  const nav = make('nav', 'sb-nav');
  nav.setAttribute('aria-label', 'Pages');
  side.appendChild(nav);

  function link(label, iconName, href, opts = {}) {
    const a = make('a', 'sb-item' + (opts.active ? ' active' : ''));
    a.href = href;
    if (opts.active) a.setAttribute('aria-current', 'page');
    if (opts.external) { a.target = '_blank'; a.rel = 'noopener'; }
    a.title = label;
    a.append(icon(iconName), make('span', 'sb-label', label));
    if (opts.external) a.appendChild(icon('external', 'sb-end'));
    return a;
  }
  const rule = () => make('div', 'sb-rule');

  /** Makes a button open and close a list, and remembers which. */
  function collapsible(button, list, name) {
    const closed = () => { try { return JSON.parse(localStorage.getItem(CLOSED_KEY)) || []; } catch (err) { return []; } };
    const show = open => {
      list.classList.toggle('sb-closed', !open);
      button.setAttribute('aria-expanded', String(open));
    };
    button.type = 'button';
    button.setAttribute('aria-controls', list.id);
    button.addEventListener('click', () => {
      const open = list.classList.contains('sb-closed');
      show(open);
      localStorage.setItem(CLOSED_KEY, JSON.stringify(closed().filter(n => n !== name).concat(open ? [] : name)));
    });
    show(!closed().includes(name));
  }

  // My courses: the name opens the dashboard, and the arrow shows or hides a link to each course.
  const mineRow = make('div', 'sb-row');
  const mineToggle = make('button', 'sb-toggle');
  mineToggle.setAttribute('aria-label', 'Show my courses in the menu');
  mineToggle.appendChild(icon('chevron', 'sb-end sb-chev'));
  mineRow.append(link('My courses', 'mine', at('my.html' + demo), { active: pageName === 'my' }), mineToggle);
  const mineList = make('div', 'sb-sub');
  mineList.id = 'sbMyCourses';
  nav.append(mineRow, mineList);
  collapsible(mineToggle, mineList, 'courses');

  const openCourse = /^(learn|course|notes)$/.test(pageName) ? (query.get('c') || 'higher') : '';
  let hub = null, loadingCourses = false;
  function myCourseIds() {
    if (demo) return localStorage.getItem('csteach-demo-codes') ? ['higher', 'ah'] : ['higher']; // as in my.js
    const saved = user && savedMyCourses(user.email);
    return saved && saved.ids;
  }
  function drawMyCourses() {
    const ids = myCourseIds();
    mineRow.classList.toggle('sb-empty', !user && !demo);
    mineList.hidden = !user && !demo;
    mineList.innerHTML = '';
    const known = hub ? hub.groups.flatMap(g => g.courses).concat(hub.hidden || []) : [];
    (ids || []).forEach(id => {
      const about = known.find(c => c.id === id) || {};
      const a = make('a', 'sb-sub-item' + (id === openCourse ? ' active' : ''));
      a.href = at('learn.html?c=' + encodeURIComponent(id) + (demo ? '&demo' : ''));
      if (id === openCourse && pageName === 'learn') a.setAttribute('aria-current', 'page');
      const emoji = make('span', 'sb-emoji', about.emoji || '📘');
      emoji.setAttribute('aria-hidden', 'true');
      a.append(emoji, make('span', null, about.title || id.charAt(0).toUpperCase() + id.slice(1)));
      mineList.appendChild(a);
    });
    if (ids && ids.length) return;
    if (loadingCourses) { mineList.appendChild(make('span', 'sb-sub-note', 'Loading…')); return; }
    const a = make('a', 'sb-sub-item');
    a.href = at('my.html');
    a.appendChild(make('span', 'sb-sub-note', ids ? 'No courses yet' : 'See my courses'));
    mineList.appendChild(a);
  }
  drawMyCourses();
  window.addEventListener('csteach-my-courses-change', drawMyCourses);
  if ((user || demo) && typeof loadHub === 'function') {
    const named = fresh => { hub = fresh; drawMyCourses(); };
    loadHub(base, named).then(named).catch(() => { /* ids are shown instead */ });
  }
  // Students start on My courses, which saves their list. Teachers often don't open it, so the menu
  // asks for theirs. The answer also says how much new code there is to look at, so it is asked for every ten minutes.
  async function loadTeachersCourses() {
    const saved = user && savedMyCourses(user.email);
    if (!isAdmin || demo || !user || pageName === 'my' || loadingCourses || (saved && Date.now() - saved.at < 10 * 60 * 1000)) return;
    loadingCourses = true;
    drawMyCourses();
    try {
      const config = await loadJSON(base + 'data/vle-config.json');
      if (config.scriptUrl) rememberMyCourses(await askSheet(config, { action: 'mycourses' }));
    } catch (err) { /* the list links to My courses instead */ }
    loadingCourses = false;
    drawMyCourses();
  }
  loadTeachersCourses();

  // Notifications: what a signed-in student's teacher has asked them to do, with a count.
  const bell = link('Notifications', 'bell', at('notifications.html' + demo), { active: pageName === 'notifications' });
  const bellCount = make('span', 'sb-count');
  bell.appendChild(bellCount);
  function showBellCount() {
    const n = typeof notificationCount === 'function' ? notificationCount(demo ? 'demo.student@example.org' : user && user.email) : 0;
    bellCount.textContent = n ? String(n) : '';
    bellCount.hidden = !n;
    bell.title = n ? `Notifications: ${n} to do` : 'Notifications';
    bell.setAttribute('aria-label', bell.title);
  }
  showBellCount();
  window.addEventListener('csteach-notifications-change', showBellCount);
  const bellShown = Boolean(user || demo || pageName === 'notifications');
  if (bellShown) nav.appendChild(bell);

  // My project: only for students on a course that has it switched on (courses/admin/projects.html).
  const project = link('My project', 'project', at('project.html' + demo), { active: pageName === 'project' });
  nav.appendChild(project);
  function showProjectLink() {
    const saved = user && savedMyCourses(user.email);
    project.hidden = !(demo || pageName === 'project' || (saved && (saved.projects || []).length));
  }
  showProjectLink();
  window.addEventListener('csteach-my-courses-change', showProjectLink);

  // How far I've come: the student's own words and work, then and now.
  if (user || demo || pageName === 'how-far') nav.appendChild(link('How far I’ve come', 'growth', at('how-far.html' + demo), { active: pageName === 'how-far' }));

  // Study: the timer going on now, if there is one, and a message when it runs out while they are on another page.
  const study = link('Study', 'study', at('study.html' + demo), { active: pageName === 'study' });
  const studyTime = make('span', 'sb-time');
  study.appendChild(studyTime);
  if (user || demo || pageName === 'study') nav.appendChild(study);
  const barStudy = make('a', 'sb-time sb-bar-time');
  barStudy.href = study.href;
  const alertBox = make('div', 'sb-alert');
  alertBox.setAttribute('role', 'status');
  const HUSH_KEY = 'csteach-study-hushed'; // the message this person has closed
  function showStudy() {
    if (typeof readStudy !== 'function') return;
    const who = demo ? DEMO_STUDENT : user && user.email;
    let s = readStudy(who);
    if (s && s.phase === 'work' && studyClock(s).up) { stopStudy(s); return; } // which calls this again
    if (s && s.phase === 'save') saveStudy(who, Boolean(demo), base);
    s = readStudy(who);
    const clock = s && /work|break/.test(s.phase) ? studyClock(s) : null;
    const text = !s ? '' : s.phase === 'break' ? (clock.up ? 'Break over' : `Break ${clock.text}`) : clock ? (s.since ? '' : '❚❚ ') + clock.text : s.phase === 'save' && s.error ? 'Not saved' : '';
    [studyTime, barStudy].forEach(node => { if (node.textContent !== text) node.textContent = text; node.hidden = !text; });
    study.title = text ? `Study: ${text}` : 'Study';
    barStudy.setAttribute('aria-label', study.title);

    const say = !s || pageName === 'study' ? '' : s.phase === 'break' ? (clock.up ? '⏰ Your break is over.' : '')
      : s.phase === 'work' || !s.timeUp ? '' : s.phase === 'saved' ? `⏰ Time's up. ${s.minutes} minutes of study added to your activity.`
        : s.error ? "⏰ Time's up. Your study session couldn't be saved yet." : "⏰ Time's up. Adding this to your activity…";
    const id = say && `${s.phase === 'break' ? 'break' : 'work'} ${s.started}`;
    const wanted = say && sessionStorage.getItem(HUSH_KEY) !== id ? say : '';
    if (alertBox.dataset.say === wanted) return;
    alertBox.dataset.say = wanted;
    alertBox.innerHTML = '';
    if (!wanted) return;
    const go = make('a', 'btn btn-primary', s.phase === 'break' ? 'Study again' : s.error ? 'See why' : 'Take a break');
    go.href = study.href;
    const close = make('button', 'btn btn-secondary', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => { sessionStorage.setItem(HUSH_KEY, id); showStudy(); });
    alertBox.append(make('p', null, say), go, close);
  }

  nav.appendChild(link('Practice resources', 'practice', at('../'), { active: pageName === 'practice' }));

  let teacherLinks = [];
  function showTeacherLinks(show) {
    teacherLinks.forEach(node => node.remove());
    teacherLinks = [];
    if (!show) return;
    const heading = make('button', 'sb-section');
    heading.append(make('span', 'sb-label', 'Teachers'), icon('chevron', 'sb-end sb-chev'));
    const list = make('div', 'sb-teachers');
    list.id = 'sbTeachers';
    list.append(
      link('Teacher dashboard', 'dashboard', at('admin/' + demo), { active: pageName === 'admin' }),
      link('Markbook', 'marks', at('admin/marks.html' + demo), { active: pageName === 'marks' }),
      link('Projects', 'project', at('admin/projects.html' + demo), { active: pageName === 'projects' }),
      link('Strengths', 'star', at('admin/strengths.html' + demo), { active: pageName === 'strengths' }),
      link('Student code', 'code', at('admin/code.html' + demo), { active: pageName === 'studentcode' }),
      link('Unit passes', 'passes', at('admin/passes.html' + demo), { active: pageName === 'passes' }),
      link('Progress reports', 'report', at('admin/report.html' + demo), { active: pageName === 'report' }),
      link('Practice use', 'counts', at('admin/practice.html' + demo), { active: pageName === 'counts' }),
      link('Course builder', 'builder', at('admin/builder.html' + demo), { active: pageName === 'builder' }));
    collapsible(heading, list, 'teachers');
    teacherLinks = [rule(), heading, list];
    nav.append(...teacherLinks);
  }
  showTeacherLinks(isAdmin);

  // Who is signed in, like an account row. Their name opens a menu with Sign out in it; if nobody is
  // signed in, it is a link to the sign-in instead.
  const foot = make('div', 'sb-foot');
  const account = make('div', 'sb-account');
  function drawAccount() {
    const me = make(user ? 'button' : 'a', 'sb-me');
    const avatar = make('span', 'sb-avatar', user ? user.name.charAt(0).toUpperCase() : '?');
    avatar.setAttribute('aria-hidden', 'true');
    const who = make('span', 'sb-who');
    who.append(make('span', 'sb-name', user ? user.name : 'Not signed in'), make('span', 'sb-role', user ? (isAdmin ? 'Teacher' : 'Student') : 'Sign in to save progress'));
    me.append(avatar, who, icon('chevron', 'sb-end sb-chev'));
    account.replaceChildren(me);
    if (!user) {
      me.href = at('my.html' + demo);
      me.title = 'Sign in';
      return;
    }
    me.type = 'button';
    me.title = user.email;
    me.setAttribute('aria-label', `${user.name}: account menu`);
    me.setAttribute('aria-controls', 'sbAccountMenu');
    const list = make('div', 'sb-account-menu');
    list.id = 'sbAccountMenu';
    const out = make('button', 'sb-item');
    out.type = 'button';
    out.title = 'Sign out';
    out.append(icon('signout'), make('span', 'sb-label', 'Sign out'));
    out.addEventListener('click', signOut);
    list.append(link('My profile', 'profile', at('profile.html' + demo), { active: pageName === 'profile' }), out);
    account.appendChild(list);
    me.addEventListener('click', () => showAccountMenu(list.hidden));
    showAccountMenu(false);
  }
  function showAccountMenu(open) {
    const list = account.querySelector('.sb-account-menu');
    if (!list) return;
    list.hidden = !open;
    account.querySelector('.sb-me').setAttribute('aria-expanded', String(open));
  }
  const accountMenuOpen = () => Boolean(account.querySelector('.sb-account-menu:not([hidden])'));
  document.addEventListener('click', e => { if (!account.contains(e.target)) showAccountMenu(false); });

  /** Signs out in this browser. A page with unsaved work listens for csteach-sign-out, and can cancel it. */
  function signOut() {
    if (!window.dispatchEvent(new Event('csteach-sign-out', { cancelable: true }))) return;
    localStorage.removeItem('csteach-admin');
    if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect();
    forgetSignIn(); // goes to the sign-in page
    if (!window.csteachGate || window.csteachGate.off) location.reload(); // on your own computer there isn't one
  }

  // Someone signed in on this page, after the last sign-in ran out.
  window.addEventListener('csteach-signed-in', () => {
    user = signedInUser();
    window.dispatchEvent(new Event('csteach-admin-change'));
    drawAccount();
    drawMyCourses();
    showBellCount();
  });
  window.addEventListener('csteach-admin-change', () => {
    const now = (localStorage.getItem('csteach-admin') || '').toLowerCase();
    isAdmin = Boolean(user && now && user.email === now);
    showTeacherLinks(isAdmin);
    loadTeachersCourses();
    const role = account.querySelector('.sb-role');
    if (role && user) role.textContent = isAdmin ? 'Teacher' : 'Student';
  });
  drawAccount();
  foot.append(rule(), account);

  // The highlighted button: colours, text size and font (assets/js/a11y.js).
  const display = make('button', 'sb-cta');
  display.type = 'button';
  display.title = 'Display options';
  const displayText = make('span', 'sb-cta-text');
  displayText.append(make('span', 'sb-cta-main', 'Display options'), make('span', 'sb-cta-sub', 'Colours, text size and font'));
  display.append(icon('display'), displayText);
  display.setAttribute('aria-label', 'Display options');
  display.addEventListener('click', e => {
    e.stopPropagation(); // or the display panel's "click outside" would close it again
    const button = document.querySelector('.a11y-button');
    if (button) { closeDrawer(); button.click(); }
  });
  foot.appendChild(display);
  side.appendChild(foot);

  // Phone: a bar at the top with the menu button.
  const bar = make('div', 'sb-bar');
  const menu = make('button', 'sb-menu');
  menu.type = 'button';
  menu.setAttribute('aria-label', 'Open menu');
  menu.setAttribute('aria-controls', 'sidebar');
  menu.setAttribute('aria-expanded', 'false');
  menu.appendChild(icon('menu'));
  // On phones the menu is closed, so its button shows the notifications count too.
  const menuCount = make('span', 'sb-count sb-menu-count');
  menu.appendChild(menuCount);
  const syncMenuCount = () => {
    menuCount.textContent = bellCount.textContent;
    menuCount.hidden = bellCount.hidden || !bellShown;
    menu.setAttribute('aria-label', menuCount.hidden ? 'Open menu' : `Open menu (${menuCount.textContent} notification${menuCount.textContent === '1' ? '' : 's'})`);
  };
  syncMenuCount();
  window.addEventListener('csteach-notifications-change', syncMenuCount);
  const barBrand = brand.cloneNode(true);
  bar.append(menu, barBrand, barStudy);
  const shade = make('div', 'sb-shade');

  /* ── Folding (wide screens) and the drawer (phones) ── */
  function setFolded(on) {
    side.classList.toggle('folded', on);
    root.classList.toggle('sb-folded', on);
    fold.setAttribute('aria-label', on ? 'Open the sidebar' : 'Fold the sidebar');
    fold.title = fold.getAttribute('aria-label');
    fold.setAttribute('aria-expanded', String(!on));
    localStorage.setItem(FOLD_KEY, on ? 'folded' : 'open');
  }
  fold.addEventListener('click', () => setFolded(!side.classList.contains('folded')));

  function openDrawer() {
    root.classList.add('sb-open');
    menu.setAttribute('aria-expanded', 'true');
    closeBtn.focus();
  }
  function closeDrawer() {
    if (!root.classList.contains('sb-open')) return;
    root.classList.remove('sb-open');
    showAccountMenu(false);
    menu.setAttribute('aria-expanded', 'false');
    menu.focus();
  }
  menu.addEventListener('click', openDrawer);
  closeBtn.addEventListener('click', closeDrawer);
  shade.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (accountMenuOpen()) { // Escape closes the innermost thing first
      if (account.contains(document.activeElement)) account.querySelector('.sb-me').focus();
      showAccountMenu(false);
    } else closeDrawer();
  });

  document.body.prepend(bar, side, shade, alertBox);
  window.addEventListener('csteach-study-change', showStudy);
  showStudy();
  setInterval(showStudy, 1000);
  root.classList.add('has-sidebar');
  setFolded(localStorage.getItem(FOLD_KEY) === 'folded');
})();
