// Makes a CSV for the Lessons sheet from a course file.
// Usage: node apps-script/lessons-csv.js courses/data/higher.json https://csteachian.github.io/csteach-resources/ > higher-lessons.csv
// Then in the sheet: File → Import → Upload → "Append to current sheet" on the Lessons tab.
const fs = require('fs');
const path = require('path');
const { lessonRows } = require(path.join(__dirname, '..', 'courses', 'vle-rules.js'));

const [file, site = 'https://csteachian.github.io/csteach-resources/'] = process.argv.slice(2);
if (!file) { console.error('Usage: node apps-script/lessons-csv.js <course.json> [site url]'); process.exit(1); }

const course = JSON.parse(fs.readFileSync(file, 'utf8'));
const cols = ['course', 'unit', 'step', 'section', 'type', 'title', 'link', 'kind', 'students', 'focus'];
const cell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
const lines = [cols.join(',')].concat(lessonRows(course, site).map(r => cols.map(c => cell(r[c])).join(',')));
process.stdout.write(lines.join('\n') + '\n');
