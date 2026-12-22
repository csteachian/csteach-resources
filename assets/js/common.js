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
 * Tell the lessons page about a finished attempt, so it can save the score in the
 * student's progress spreadsheet. Only does anything when this page is open inside the
 * lessons pop-up (a frame on the same site); on its own the page just works as before.
 *   reportScore({ resource: 'twos', score: 7, max: 9, detail: '...' })
 */
function reportScore(result) {
  if (window.parent === window) return;
  try {
    window.parent.postMessage(Object.assign({ source: 'csteach-practice' }, result), location.origin);
  } catch (err) { /* the page around us is not on this site */ }
}
