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
 * { emoji, title, course, who, date, colour, how }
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
  <text x="300" y="400" font-size="${b.how ? 19 : 22}" fill="#c4b5fd" text-anchor="middle" font-family="'DM Sans',Arial,sans-serif" letter-spacing="4">${b.how ? 'UNDERSTANDING SHOWN' : 'UNIT COMPLETE'}</text>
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
    canvas.toBlob(blob => saveBlob(blob, `${b.title} badge.png`), 'image/png');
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

/* ── Certificate (PDF) ── */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Draws text centred at x, shrinking the font until it fits maxWidth. */
function centreText(ctx, text, x, y, size, maxWidth, font) {
  let s = size;
  do { ctx.font = font.replace('SIZE', s + 'px'); s -= 2; } while (ctx.measureText(text).width > maxWidth && s > 12);
  ctx.fillText(text, x, y);
}

/**
 * Draws an A4 landscape certificate on a canvas.
 * c: { emoji, title, course, colour, date, name, email, steps, known, checks, how }
 * how is what the student did to show they understand the unit; without it, the certificate is for finishing.
 */
async function drawCertificate(c) {
  const W = 1754, H = 1240; // A4 landscape at 150 dpi
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const accent = c.colour || '#6c3fc5';

  // Paper and border (light, so it prints well)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f6f3ff';
  ctx.fillRect(40, 40, W - 80, H - 80);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(40, 40, W - 80, H - 80);
  ctx.strokeStyle = '#c4b5fd';
  ctx.lineWidth = 3;
  ctx.strokeRect(66, 66, W - 132, H - 132);

  // Badge
  const badge = await loadImage(badgeDataUrl({ emoji: c.emoji, title: c.title, course: c.course, colour: accent, date: c.date, who: '', how: c.how }));
  // Only the medal and ribbon: the badge's own small print is repeated in the certificate text.
  ctx.drawImage(badge, 0, 0, 600, 548, 120, 300, 420, 384);

  // Text
  const x = 1100, maxW = 980;
  const date = new Date(c.date || Date.now());
  const day = date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  centreText(ctx, c.how ? 'CERTIFICATE OF UNDERSTANDING' : 'CERTIFICATE OF COMPLETION', x, 220, 34, maxW, 'bold SIZE Arial, sans-serif');
  ctx.fillStyle = '#4b4870';
  centreText(ctx, 'This confirms that', x, 320, 30, maxW, 'SIZE Arial, sans-serif');
  ctx.fillStyle = '#13103d';
  centreText(ctx, c.name || c.email, x, 400, 60, maxW, 'bold SIZE Georgia, serif');
  if (c.name && c.email) {
    ctx.fillStyle = '#4b4870';
    centreText(ctx, c.email, x, 455, 28, maxW, 'SIZE Arial, sans-serif');
  }
  ctx.fillStyle = '#4b4870';
  centreText(ctx, c.how ? 'has shown understanding of the unit' : c.known ? 'has completed, or shown they know, every step of the unit' : 'has completed every step of the unit', x, 540, 30, maxW, 'SIZE Arial, sans-serif');
  ctx.fillStyle = accent;
  centreText(ctx, c.title, x, 625, 64, maxW, 'bold SIZE Georgia, serif');
  ctx.fillStyle = '#13103d';
  centreText(ctx, c.course, x, 690, 34, maxW, 'SIZE Georgia, serif');

  ctx.fillStyle = '#4b4870';
  const facts = [`${c.how ? 'Earned' : 'Completed'} on ${day} at ${time}`];
  const parts = [];
  if (c.how) parts.push(c.how);
  if (c.steps) parts.push(`${c.steps} step${c.steps === 1 ? '' : 's'} completed`);
  if (c.known) parts.push(`${c.known} already known`);
  if (c.checks && !c.how) parts.push(`${c.checks} check question${c.checks === 1 ? '' : 's'} answered correctly`);
  if (parts.length) facts.push(parts.join(' · '));
  facts.forEach((line, i) => centreText(ctx, line, x, 790 + i * 50, 28, maxW, 'SIZE Arial, sans-serif'));

  // Footer
  ctx.strokeStyle = '#c4b5fd';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(160, 1010);
  ctx.lineTo(W - 160, 1010);
  ctx.stroke();
  ctx.fillStyle = '#6f6c99';
  centreText(ctx, 'Recorded in the CSTeach course record · csteach.uk', W / 2, 1070, 24, W - 320, 'SIZE Arial, sans-serif');
  centreText(ctx, `Certificate created ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, W / 2, 1110, 22, W - 320, 'SIZE Arial, sans-serif');
  return canvas;
}

/**
 * Wraps one JPEG picture into a single-page A4 landscape PDF.
 * A PDF is plain text objects plus a table of where each starts, so it can be written by hand.
 */
function jpegToPdf(jpeg, widthPx, heightPx, title) {
  const enc = new TextEncoder();
  const pageW = 842, pageH = 595; // A4 landscape in points
  const pdfText = s => String(s).replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
  const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
    null, // the image, written separately because it is binary
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Title (${pdfText(title)}) /Creator (csteach.uk) >>`
  ];
  const chunks = [];
  let length = 0;
  const push = part => { const bytes = typeof part === 'string' ? enc.encode(part) : part; chunks.push(bytes); length += bytes.length; };
  const offsets = [];
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  objects.forEach((body, i) => {
    offsets.push(length);
    if (body === null) {
      push(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      push(jpeg);
      push('\nendstream\nendobj\n');
    } else {
      push(`${i + 1} 0 obj\n${body}\nendobj\n`);
    }
  });
  const xref = length;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  offsets.forEach(o => push(`${String(o).padStart(10, '0')} 00000 n \n`));
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}

function saveBlob(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename.replace(/[\\/:*?"<>|]/g, '');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

async function downloadCertificate(c) {
  const canvas = await drawCertificate(c);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  const jpeg = new Uint8Array(await blob.arrayBuffer());
  saveBlob(jpegToPdf(jpeg, canvas.width, canvas.height, `${c.title} certificate - ${c.course}`), `${c.title} certificate.pdf`);
}
