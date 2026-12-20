// Unit badges for the student page (learn.html).
// A badge is drawn as an SVG picture, so it can be shown on the page and downloaded as a PNG.

const BADGE_COLOURS = ['#8b5cf6', '#34d399', '#fbbf24', '#60a5fa', '#f472b6', '#fb923c', '#f87171'];

function escapeXml(text) {
  return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

/** Shorten text to fit on the badge's ribbon. */
function fit(text, max) {
  text = String(text);
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

/**
 * The badge picture as SVG text.
 * { emoji, title, course, who, date, colour }
 */
function badgeSvg(b) {
  const accent = b.colour || '#8b5cf6';
  const date = b.date ? new Date(b.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="680" viewBox="0 0 600 680">
  <defs>
    <radialGradient id="face" cx="50%" cy="38%" r="65%">
      <stop offset="0" stop-color="#2a2370"/><stop offset="1" stop-color="#0d0a2e"/>
    </radialGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${accent}"/><stop offset="0.5" stop-color="#c4b5fd"/><stop offset="1" stop-color="${accent}"/>
    </linearGradient>
  </defs>
  <polygon points="300,20 530,150 530,410 300,540 70,410 70,150" fill="url(#ring)"/>
  <polygon points="300,44 509,162 509,398 300,516 91,398 91,162" fill="url(#face)"/>
  <circle cx="300" cy="235" r="105" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-opacity="0.6" stroke-width="3"/>
  <text x="300" y="275" font-size="110" text-anchor="middle" font-family="'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif">${escapeXml(b.emoji || '🏅')}</text>
  <text x="300" y="400" font-size="22" fill="#c4b5fd" text-anchor="middle" font-family="'DM Sans',Arial,sans-serif" letter-spacing="4">UNIT COMPLETE</text>
  <path d="M40 440 H560 L530 490 L560 540 H40 L70 490 Z" fill="${accent}"/>
  <text x="300" y="503" font-size="34" font-weight="700" fill="#ffffff" text-anchor="middle" font-family="Georgia,'Fraunces',serif">${escapeXml(fit(b.title, 26))}</text>
  <text x="300" y="590" font-size="24" fill="#e8e9f0" text-anchor="middle" font-family="'DM Sans',Arial,sans-serif">${escapeXml(fit(b.course, 40))}</text>
  <text x="300" y="628" font-size="20" fill="#a5a3c9" text-anchor="middle" font-family="'DM Sans',Arial,sans-serif">${escapeXml(fit([b.who, date].filter(Boolean).join(' · '), 48))}</text>
  <text x="300" y="662" font-size="16" fill="#6f6c99" text-anchor="middle" font-family="'DM Sans',Arial,sans-serif">csteach.uk</text>
</svg>`;
}

function badgeDataUrl(b) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(badgeSvg(b));
}

/** Saves the badge as a PNG file. */
function downloadBadge(b) {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1360;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${b.title} badge.png`.replace(/[\\/:*?"<>|]/g, '');
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }, 'image/png');
  };
  img.src = badgeDataUrl(b);
}

/** A burst of confetti inside `box`, skipped for people who prefer less motion. */
function throwConfetti(box) {
  box.innerHTML = '';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 40; i++) {
    const piece = document.createElement('span');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = BADGE_COLOURS[i % BADGE_COLOURS.length];
    piece.style.animationDelay = `${Math.random() * 0.6}s`;
    piece.style.animationDuration = `${1.6 + Math.random() * 1.2}s`;
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(piece);
  }
}
