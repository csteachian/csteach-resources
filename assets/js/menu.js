// Builds the resource menu from data/resources.json.
// To add a resource, add an entry to that file — no HTML changes needed.

(async function () {
  const DATA_PATH = 'data/resources.json';
  const grid = document.getElementById('iconGrid');
  const filterBar = document.getElementById('filterBar');
  const label = document.getElementById('sectionLabel');
  const empty = document.getElementById('emptyMsg');

  let data;
  try {
    data = await loadJSON(DATA_PATH);
  } catch (err) {
    showLoadError(document.getElementById('page'), DATA_PATH, err);
    return;
  }

  const levels = data.levels || [];
  const levelById = Object.fromEntries(levels.map(l => [l.id, l]));
  const headings = { all: 'All resources' };
  levels.forEach(l => { headings[l.id] = l.heading || `${l.label} resources`; });

  // Filter buttons
  levels.forEach(level => {
    const btn = document.createElement('button');
    btn.className = 'filter-btn';
    btn.dataset.filter = level.id;
    btn.textContent = level.label;
    filterBar.appendChild(btn);
  });

  // Resource cards
  (data.resources || []).forEach(res => {
    const card = document.createElement('a');
    card.className = 'icon-card';
    card.href = res.url;
    card.dataset.cats = (res.levels || []).join(' ');
    if (res.external) {
      card.target = '_blank';
      card.rel = 'noopener';
      // Other sites can't be counted, only how often they are opened from here. The name is the last part of the address.
      const id = new URL(res.url).pathname.split('/').filter(Boolean).pop();
      card.addEventListener('click', () => practiceCounts.add(id, {}, 'opens'));
      card.addEventListener('auxclick', event => { if (event.button === 1) practiceCounts.add(id, {}, 'opens'); });
    }

    const circle = document.createElement('div');
    circle.className = 'icon-circle';
    const emoji = document.createElement('span');
    emoji.className = 'icon-emoji';
    emoji.textContent = res.emoji || '📘';
    circle.appendChild(emoji);

    const title = document.createElement('span');
    title.className = 'icon-label';
    title.textContent = res.title;

    const badges = document.createElement('div');
    badges.className = 'icon-badges';
    (res.levels || []).forEach(id => {
      const badge = document.createElement('span');
      badge.className = `badge badge-${id}`;
      badge.textContent = levelById[id] ? levelById[id].label : id;
      badges.appendChild(badge);
    });

    card.append(circle, title, badges);
    grid.appendChild(card);
  });

  // Filtering
  const buttons = filterBar.querySelectorAll('.filter-btn');
  const cards = grid.querySelectorAll('.icon-card');

  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const filter = btn.dataset.filter;
      label.textContent = headings[filter];

      let visible = 0;
      cards.forEach(card => {
        const cats = card.dataset.cats.split(' ');
        const show = filter === 'all' || cats.includes(filter);
        card.classList.toggle('hidden', !show);
        if (show) visible++;
      });

      empty.style.display = visible === 0 ? 'block' : 'none';
    });
  });
})();
