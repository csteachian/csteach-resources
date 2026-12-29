// Display options for every page: colour theme, text size, plain font with wider spacing, less movement.
// Load this in <head> (after the stylesheets) so the saved choice is applied before the page
// is drawn. The choice is kept in this browser, so it follows the student to every page,
// including pages opened in the lessons pop-up.
(function () {
  const KEY = 'csteach-display';
  const root = document.documentElement;
  // Course pages have a sidebar (courses/sidebar.js); set its folded width now so the page doesn't jump.
  try { if (root.classList.contains('has-sidebar') && localStorage.getItem('csteach-sidebar') === 'folded') root.classList.add('sb-folded'); } catch (err) { /* storage blocked */ }

  // `who` says what a theme looks like. Only say who it helps if there is evidence: see "Display options" in README.md.
  const THEMES = [
    { id: 'default', name: 'Standard', who: 'The usual CSTeach colours', bg: '#0d0a2e', fg: '#e8e9f0', accent: '#8b5cf6' },
    { id: 'contrast-dark', name: 'High contrast (dark)', who: 'White and yellow on black. Can help some people with low vision', bg: '#000', fg: '#fff', accent: '#ffd400' },
    { id: 'contrast-light', name: 'High contrast (light)', who: 'Black on white. Most people read best with dark text on a light background', bg: '#fff', fg: '#000', accent: '#1a3fa8' },
    { id: 'cream', name: 'Cream', who: 'Dark grey text on a warm, pale background', bg: '#f7efdc', fg: '#2b2926', accent: '#5b3d99' },
    { id: 'blue', name: 'Soft blue', who: 'Dark text on a pale blue background', bg: '#dde9f5', fg: '#1d2733', accent: '#2f5597' },
    { id: 'calm', name: 'Calm', who: 'Muted colours, no background pattern and no animations', bg: '#1e2326', fg: '#d9ddd6', accent: '#7d98ab' },
    { id: 'colourblind', name: 'Colour-blind safe', who: 'Blue for right and orange for wrong, for people who find red and green hard to tell apart', bg: '#0d0a2e', fg: '#56b4e9', accent: '#e69f00' }
  ];
  const SIZES = [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']];

  function read() {
    try { return Object.assign({ theme: 'default', text: 'normal', font: 'normal', motion: 'normal' }, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (err) { return { theme: 'default', text: 'normal', font: 'normal', motion: 'normal' }; }
  }

  function apply(settings) {
    const set = (name, value, normal) => {
      if (value && value !== normal) root.setAttribute(name, value);
      else root.removeAttribute(name);
    };
    set('data-theme', THEMES.some(t => t.id === settings.theme) ? settings.theme : 'default', 'default');
    set('data-text', settings.text, 'normal');
    set('data-font', settings.font, 'normal');
    set('data-motion', settings.motion, 'normal');
  }

  let settings = read();
  apply(settings);

  // Another tab (or the lessons pop-up) changed the settings.
  window.addEventListener('storage', e => {
    if (e.key !== KEY) return;
    settings = read();
    apply(settings);
    if (refresh) refresh();
  });

  function save(change) {
    settings = Object.assign({}, settings, change);
    localStorage.setItem(KEY, JSON.stringify(settings));
    apply(settings);
    refresh();
  }

  let refresh = null;

  function build() {
    if (root.classList.contains('embedded')) return; // the page around the pop-up has the button

    const make = (tag, cls, text) => {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    };

    const button = make('button', 'a11y-button');
    button.type = 'button';
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'a11yPanel');
    button.append(make('span', null, 'Aa'), make('span', null, 'Display'));
    button.title = 'Colours, text size and font';

    const panel = make('div', 'a11y-panel');
    panel.id = 'a11yPanel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Display options');
    panel.append(make('h2', null, 'Display options'), make('p', 'a11y-intro', 'Choose what you like best: different things suit different people. Your choice is saved in this browser and used across the site.'));

    panel.appendChild(make('div', 'a11y-label', 'Colours'));
    const themes = make('div', 'a11y-themes');
    const themeButtons = THEMES.map(t => {
      const b = make('button', 'a11y-theme');
      b.type = 'button';
      b.dataset.theme = t.id;
      const swatch = make('span', 'a11y-swatch');
      swatch.setAttribute('aria-hidden', 'true');
      const left = make('span', null, 'Aa');
      left.style.background = t.bg;
      left.style.color = t.fg;
      const right = make('span');
      right.style.background = t.accent;
      swatch.append(left, right);
      const words = make('span');
      words.append(make('b', null, t.name), make('small', null, t.who));
      b.append(swatch, words);
      b.addEventListener('click', () => save({ theme: t.id }));
      themes.appendChild(b);
      return b;
    });
    panel.appendChild(themes);

    const choices = (label, key, options, note) => {
      panel.appendChild(make('div', 'a11y-label', label));
      const row = make('div', 'a11y-row');
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', label);
      const buttons = options.map(([value, text]) => {
        const b = make('button', 'a11y-choice', text);
        b.type = 'button';
        b.dataset.key = key;
        b.dataset.value = value;
        b.addEventListener('click', () => save({ [key]: value }));
        row.appendChild(b);
        return b;
      });
      panel.appendChild(row);
      if (note) panel.appendChild(make('p', 'a11y-note', note));
      return buttons;
    };
    const optionButtons = [].concat(
      choices('Text size', 'text', SIZES),
      choices('Font', 'font', [['normal', 'Standard'], ['readable', 'Plain, wider spacing']]),
      choices('Movement', 'motion', [['normal', 'Standard'], ['reduce', 'Less movement']], 'Movement on screen can distract some people or make them feel sick.')
    );

    const foot = make('div', 'a11y-foot');
    const reset = make('button', 'a11y-choice', 'Reset');
    reset.type = 'button';
    reset.addEventListener('click', () => save({ theme: 'default', text: 'normal', font: 'normal', motion: 'normal' }));
    const close = make('button', 'a11y-choice', 'Done');
    close.type = 'button';
    close.addEventListener('click', () => toggle(false));
    foot.append(reset, close);
    panel.appendChild(foot);

    refresh = () => {
      themeButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === (settings.theme || 'default'))));
      optionButtons.forEach(b => b.setAttribute('aria-pressed', String(settings[b.dataset.key] === b.dataset.value)));
    };
    refresh();

    function toggle(open) {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open) (panel.querySelector('[aria-pressed="true"]') || panel.querySelector('button')).focus();
      else if (panel.contains(document.activeElement)) button.focus();
    }
    button.addEventListener('click', () => toggle(panel.hidden));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) toggle(false); });
    document.addEventListener('click', e => { if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) toggle(false); });

    document.body.append(button, panel);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
