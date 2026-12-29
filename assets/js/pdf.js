// Saves a page drawn on a canvas as a PDF: unit certificates (courses/badges.js) and the
// Bitmap Graphics working (bitmap/bitmap.js).

/**
 * Wraps one JPEG picture into a single-page A4 PDF, landscape if the picture is wide and portrait if it is tall.
 * The picture should have the shape of A4, as it fills the page.
 * A PDF is plain text objects plus a table of where each starts, so it can be written by hand.
 */
function jpegToPdf(jpeg, widthPx, heightPx, title) {
  const enc = new TextEncoder();
  const [pageW, pageH] = widthPx > heightPx ? [842, 595] : [595, 842]; // A4 in points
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

/** Saves a canvas in the shape of A4 as a one-page PDF. */
async function saveCanvasAsPdf(canvas, title, filename) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  const jpeg = new Uint8Array(await blob.arrayBuffer());
  saveBlob(jpegToPdf(jpeg, canvas.width, canvas.height, title), filename);
}
