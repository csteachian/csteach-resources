// Sidebar navigation for the course pages (courses/ and courses/admin/) and the practice
// pages (the site's front page, twos/, floatingpoint/). Load it after courses.js. It adds a sidebar on the left of wide screens, which can be
// folded to icons, and a top bar with a menu button on phones. Nothing here is secret:
// the teacher links only show for an account the course sheet says is in Admins, and the
// course sheet still refuses anyone who isn't in the Admins tab.
(function () {
  const root = document.documentElement;
  if (root.classList.contains('embedded')) return; // pages inside the lessons pop-up

  const FOLD_KEY = 'csteach-sidebar';
  const LAST_KEY = 'csteach-last-course';
  const script = document.currentScript;
  const base = new URL('./', script ? script.src : location.href).href; // …/courses/
  const at = path => new URL(path, base).href;
  const pageName = document.body.dataset.page || '';
  const query = new URLSearchParams(location.search);
  const demo = query.has('demo') ? '?demo' : '';
  const narrow = window.matchMedia('(max-width: 900px)');

  /* ── Icons (24×24 outlines) ── */
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
    mine: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    learn: '<path d="M2 8.5 12 4l10 4.5-10 4.5z"/><path d="M6 10.5V16c2 2 10 2 12 0v-5.5"/><path d="M22 8.5V14"/>',
    courses: '<path d="M4 5.5C6.5 4 9.5 4 12 5.5 14.5 4 17.5 4 20 5.5V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 5.5V19"/>',
    practice: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="m9 9 2 2-2 2M13 13h2"/>',
    display: '<path d="M4 20 9.5 5h1L16 20"/><path d="M6.2 14h7.6"/><path d="M17 20v-6.5a2.5 2.5 0 0 1 5 0V20M17 16.5h5"/>',
    dashboard: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    builder: '<path d="m14.5 5.5 4 4L8 20H4v-4z"/><path d="m12.5 7.5 4 4"/>',
    report: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
    marks: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 15h18M14 4v16"/>',
    fold: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m15 10-2 2 2 2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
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
  const user = typeof signedInUser === 'function' ? signedInUser() : null;
  const admin = (localStorage.getItem('csteach-admin') || '').toLowerCase();
  let isAdmin = Boolean(demo && /^(admin|builder|marks)$/.test(pageName)) || Boolean(user && admin && user.email === admin);
  const lastCourse = localStorage.getItem(LAST_KEY) || '';

  /* ── Building the sidebar ── */
  const side = make('aside', 'sb');
  side.id = 'sidebar';
  side.setAttribute('aria-label', 'Site menu');

  const top = make('div', 'sb-top');
  const brand = make('a', 'sb-brand');
  brand.href = at('./');
  const logo = make('img', 'sb-logo');
  logo.src = at('../assets/images/new_csteach_logo.png');
  logo.alt = '';
  brand.append(logo, make('span', 'sb-word', 'CSTeach'));
  brand.setAttribute('aria-label', 'CSTeach courses home');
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
  nav.setAttribute('aria-label', 'Courses');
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

  nav.appendChild(link('All courses', 'home', at('./'), { active: pageName === 'hub' }));
  nav.appendChild(link('My courses', 'mine', at('my.html' + demo), { active: pageName === 'my' }));
  // Notifications: what a signed-in student's teacher has asked them to do, with a count.
  const bell = link('Notifications', 'bell', at('notifications.html' + demo), { active: pageName === 'notifications' });
  const bellCount = make('span', 'sb-count');
  bell.appendChild(bellCount);
  function showBellCount() {
    const n = typeof notificationCount === 'function' ? notificationCount(demo ? 'demo.student@example.org' : user && user.email) : 0;
    bellCount.textContent = n ? String(n) : '';
    bellCount.hidden = !n;
    bell.title = n ? `Notifications: ${n} review${n === 1 ? '' : 's'} to do` : 'Notifications';
    bell.setAttribute('aria-label', bell.title);
  }
  showBellCount();
  window.addEventListener('csteach-notifications-change', showBellCount);
  const bellShown = Boolean(user || demo || pageName === 'notifications');
  if (bellShown) nav.appendChild(bell);
  if (lastCourse || pageName === 'learn') {
    const id = pageName === 'learn' ? (query.get('c') || 'higher') : lastCourse;
    nav.appendChild(link('My lessons', 'learn', at('learn.html?c=' + encodeURIComponent(id) + (demo ? '&demo' : '')), { active: pageName === 'learn' }));
  }
  nav.appendChild(rule());

  // Courses: opens to list every course (names from the course sheet, via loadHub in courses.js).
  const group = make('div', 'sb-group');
  const groupBtn = make('button', 'sb-item sb-toggle' + (/^(course|notes)$/.test(pageName) ? ' active' : ''));
  groupBtn.type = 'button';
  groupBtn.title = 'Courses';
  groupBtn.setAttribute('aria-expanded', 'false');
  groupBtn.setAttribute('aria-controls', 'sbCourses');
  groupBtn.append(icon('courses'), make('span', 'sb-label', 'Courses'), icon('chevron', 'sb-end sb-chev'));
  const list = make('div', 'sb-sub');
  list.id = 'sbCourses';
  list.hidden = true;
  group.append(groupBtn, list);
  nav.appendChild(group);
  groupBtn.addEventListener('click', () => {
    if (side.classList.contains('folded') && !narrow.matches) { setFolded(false); openGroup(true); return; }
    openGroup(list.hidden);
  });
  function openGroup(open) {
    list.hidden = !open;
    groupBtn.setAttribute('aria-expanded', String(open));
    group.classList.toggle('open', open);
  }

  function drawCourses(hub) {
    list.innerHTML = '';
    const current = /^(course|notes|learn)$/.test(pageName) ? (query.get('c') || 'higher') : '';
    hub.groups.forEach(g => {
      list.appendChild(make('div', 'sb-sub-head', g.title));
      g.courses.forEach(c => {
        const a = make('a', 'sb-sub-item' + (c.id === current && pageName !== 'learn' ? ' active' : ''));
        a.href = c.data ? at('course.html?c=' + encodeURIComponent(c.id)) : c.url;
        if (!c.data) { a.target = '_blank'; a.rel = 'noopener'; }
        a.append(make('span', 'sb-emoji', c.emoji || '📘'), make('span', null, c.title));
        if (!c.data) a.appendChild(icon('external', 'sb-end'));
        list.appendChild(a);
      });
    });
  }
  if (typeof loadHub === 'function') {
    loadHub(base, drawCourses).then(drawCourses).catch(() => { /* the page shows its own error */ });
  }

  nav.appendChild(link('Practice resources', 'practice', at('../'), { active: pageName === 'practice' }));
  const display = make('button', 'sb-item');
  display.type = 'button';
  display.title = 'Display options';
  display.append(icon('display'), make('span', 'sb-label', 'Display options'));
  display.addEventListener('click', e => {
    e.stopPropagation(); // or the display panel's "click outside" would close it again
    const button = document.querySelector('.a11y-button');
    if (button) { closeDrawer(); button.click(); }
  });
  nav.appendChild(display);

  let teacherLinks = [];
  function showTeacherLinks(show) {
    teacherLinks.forEach(node => node.remove());
    teacherLinks = [];
    if (!show) return;
    teacherLinks = [rule(), make('div', 'sb-section', 'Teachers'),
      link('Teacher dashboard', 'dashboard', at('admin/' + demo), { active: pageName === 'admin' }),
      link('Markbook', 'marks', at('admin/marks.html' + demo), { active: pageName === 'marks' }),
      link('Progress reports', 'report', at('admin/report.html' + demo), { active: pageName === 'report' }),
      link('Course builder', 'builder', at('admin/builder.html' + demo), { active: pageName === 'builder' })];
    teacherLinks.forEach(node => nav.appendChild(node));
  }
  showTeacherLinks(isAdmin);

  // Who is signed in, like an account row.
  const foot = make('div', 'sb-foot');
  const me = make('a', 'sb-me');
  me.href = at('my.html' + demo);
  me.title = user ? `Signed in as ${user.email}` : 'Sign in';
  const avatar = make('span', 'sb-avatar', user ? user.name.charAt(0).toUpperCase() : '?');
  avatar.setAttribute('aria-hidden', 'true');
  const who = make('span', 'sb-who');
  who.append(make('span', 'sb-name', user ? user.name : 'Not signed in'), make('span', 'sb-role', user ? (isAdmin ? 'Teacher' : 'Student') : 'Sign in to save progress'));
  window.addEventListener('csteach-admin-change', () => {
    const now = (localStorage.getItem('csteach-admin') || '').toLowerCase();
    isAdmin = Boolean(user && now && user.email === now);
    showTeacherLinks(isAdmin);
    const role = who.querySelector('.sb-role');
    if (role && user) role.textContent = isAdmin ? 'Teacher' : 'Student';
  });
  me.append(avatar, who, icon('chevron', 'sb-end'));
  foot.append(rule(), me);

  // The highlighted button: carry on where you left off.
  const cta = make('a', 'sb-cta');
  if (lastCourse) {
    cta.href = at('learn.html?c=' + encodeURIComponent(lastCourse));
    cta.append(make('span', 'sb-cta-main', 'Continue learning'), make('span', 'sb-cta-sub', ''));
    if (typeof loadHub === 'function') {
      loadHub(base).then(hub => {
        const c = hub.groups.flatMap(g => g.courses).concat(hub.hidden || []).find(x => x.id === lastCourse);
        cta.lastChild.textContent = c ? `${c.emoji || ''} ${c.title}`.trim() : lastCourse;
      }).catch(() => {});
    }
  } else {
    cta.href = at('my.html' + demo);
    cta.append(make('span', 'sb-cta-main', 'Start learning'), make('span', 'sb-cta-sub', 'Open your courses'));
  }
  cta.title = cta.firstChild.textContent;
  foot.appendChild(cta);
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
  bar.append(menu, barBrand);
  const shade = make('div', 'sb-shade');

  /* ── Folding (wide screens) and the drawer (phones) ── */
  function setFolded(on) {
    side.classList.toggle('folded', on);
    root.classList.toggle('sb-folded', on);
    fold.setAttribute('aria-label', on ? 'Open the sidebar' : 'Fold the sidebar');
    fold.title = fold.getAttribute('aria-label');
    fold.setAttribute('aria-expanded', String(!on));
    if (on && !narrow.matches) openGroup(false);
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
    menu.setAttribute('aria-expanded', 'false');
    menu.focus();
  }
  menu.addEventListener('click', openDrawer);
  closeBtn.addEventListener('click', closeDrawer);
  shade.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

  document.body.prepend(bar, side, shade);
  root.classList.add('has-sidebar');
  setFolded(localStorage.getItem(FOLD_KEY) === 'folded');
  if (/^(course|notes)$/.test(pageName)) openGroup(true);
})();
