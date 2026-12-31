# CSTeach Resources

Computing Science practice resources for BGE, National 5, Higher and Advanced Higher.
This is a static HTML/CSS/JavaScript version of the site that used to run at
`isimpsonmr.pythonanywhere.com`. It needs no server-side code, so it can be hosted on GitHub Pages.

## What's here

| Folder | Resource | Level | Questions file |
| --- | --- | --- | --- |
| `p2pc/` | Pseudocode → Python | N5, Higher, AH | `p2pc/questions.json` |
| `htmlcss/` | HTML and CSS | N5, Higher, AH | `htmlcss/questions.json` |
| `bitmap/` | Bitmap graphics | BGE, N5, Higher | none: students draw their own image |
| `twos/` | Two's complement | Higher | none: questions are generated |
| `floatingpoint/` | Floating point | Higher | none: questions are generated |
| `sql/` | SQL and databases | N5, Higher, AH | `sql/questions.json` |
| `php/` | PHP and databases | AH | `php/questions.json` |

The menu (`index.html`) also links to resources that are already on GitHub Pages
(SQL Simulator, Human Binary Calculator, Encryption Challenges, Signal Room, Program Design).

```
index.html                 menu page
data/resources.json        the list of resources shown on the menu
assets/css/theme.css       shared colours and components
assets/css/menu.css        menu styles
assets/js/common.js        shared helpers (loading JSON, shuffling, ...)
assets/js/bit-practice.js  marking, hints and worked solutions for twos/ and floatingpoint/
assets/js/code-practice.js stages, hints, worked solutions and progress for p2pc/, htmlcss/, sql/ and php/
assets/js/counts.js        counts how much each resource is used, and asks "Did this help?", without saying who
assets/js/pdf.js           saves a drawn page as a PDF, for certificates and the bitmap tool
assets/js/menu.js          builds the menu from data/resources.json
assets/images/             background and logo
p2pc/  htmlcss/  bitmap/  twos/  floatingpoint/  sql/  php/   one folder per resource: index.html, CSS and JS (and questions.json for p2pc/, htmlcss/, sql/ and php/)
```

## Running it

The pages load their questions with `fetch()`, which browsers block for files opened
straight from disk. Use a web server:

- **GitHub Pages:** the site is published at <https://plus.csteach.uk/> by the workflow in
  `.github/workflows/static.yml` whenever `main` changes. The address is set in
  *Settings → Pages → Custom domain* (a `CNAME` file is not used with a workflow), and the DNS
  for `csteach.uk` has a CNAME record from `plus` to `csteachian.github.io`. The old address,
  `https://csteachian.github.io/csteach-resources/`, redirects to it.
- **On your own computer:** run `python -m http.server` in this folder and open
  <http://localhost:8000>.

## Who can use it

Everyone can use the practice resources (the front page and the tools it lists). The courses, lessons and
teacher pages are for registered students and teachers. Everyone else gets a sign-in page (`sign-in.html`) there,
with a link to <https://www.csteach.uk/>. Registered means being in the Access or Admins tab of the course sheet; see
[Registered people only](apps-script/README.md#registered-people-only), including what this doesn't lock.
Every new page needs `assets/js/gate.js` first in its `<head>`, and a page for everyone (such as a new practice
tool) also needs `<html data-open-page>`. The limit is off on `localhost`.

## Adding to the menu

Add an entry to `resources` in `data/resources.json`:

```json
{
  "title": "My New Resource",
  "emoji": "💡",
  "url": "my-new-resource/",
  "levels": ["n5", "higher"],
  "external": false
}
```

`levels` uses the ids from the `levels` list at the top of the file (`bge`, `n5`, `higher`, `ah`).
Set `"external": true` for links to other sites, so they open in a new tab. Also add the last part of the address
to `PRACTICE_TOOLS` in `courses/vle-rules.js`, so its use is counted (see [Practice use](apps-script/README.md#practice-use)).

## Questions

### Bitmap graphics

A drawing tool, not a set of questions, so it saves no score (`data-no-scores` on its `<body>` turns off the "not signed in"
banner). Students start with 8 × 8 pixels and 2 colours, and can go up to 64 × 64 and 24 bits. The page shows the working for
the file size as in the National 5 *Storing Graphics* lesson: resolution × colour depth, ÷ 8, ÷ 1024. White is 0 and black is 1.

- `bitmap/image.js`: `SIZES` and `DEPTHS` are the choices offered, and `NAMED` the first 16 colours. Going down a colour depth
  changes each pixel to the closest colour left. Going down a resolution averages each block of pixels. Going back up
  doesn't bring anything back, but **Undo** does.
- `bitmap/bitmap.js`: the page. The drawing is kept in the browser tab until it is closed. **Download with working** makes a one-page PDF with
  the student's name, the date, the sums, and the image before and after their last change. The name isn't sent anywhere.

After changing `image.js`, run `node bitmap/test.js`.

### Two's complement and floating point

Both pages make up 8 new questions for every round, so there is no questions file. Students must get
each question right to move on. The first wrong answer shows a hint, and the third shows a worked
solution, which they then enter themselves. The page says which row or section is wrong, not which
bits. The score is the rows or sections right **first time**.

- `twos/twos.js`: `BITS` and `QUESTIONS` set the size of the numbers and the length of a round.
  Numbers run from −1 to −127, half of them even so that adding 1 carries.
- `floatingpoint/floatingpoint.js`: `ROUND` has one entry per question, the range of places the point
  moves. `VIDEOS` lists the worked example videos; the closest one is offered with the worked solution.
- `assets/js/bit-practice.js`: `WORKED_AFTER` is the number of wrong answers before the worked solution.

### Pseudocode → Python (`p2pc/questions.json`)

Students turn pseudocode into Python at National 5, Higher or Advanced Higher. Each level has its own questions in
the same three stages as PHP and databases below, with the same hints, worked solutions and scores, from the same
code (`assets/js/code-practice.js`). All the levels are open. A link can choose one: `p2pc/?level=higher`
(`n5`, `higher` or `ah`).

`p2pc/engine.js` is a small simulator that runs the Python in the browser: input and output, selection, loops,
lists and 2-D lists, string and list methods, functions, records (`@dataclass`) and classes with inheritance.
The only modules are `math` and `dataclasses`, and there are no files, random numbers or `match`.

Code is marked by running it and comparing what it displays, so any code that works is right, with any variable names and
any messages inside `input()`. Spacing, capitals, and `3` or `3.0` don't matter. Code is also run with other inputs
and other values that students don't see, so typing in the answer doesn't count.

The questions have the same parts as the PHP ones (`skill`, `task`, `code`, `options`, `blanks`, `solution`,
`hints`, `steps`). Put backticks around code in the wording. These are different:

| Key | What it does |
| --- | --- |
| `pseudocode` | The pseudocode, one string per line. Each line should match one line of the Python, apart from `END...` lines and a class's `PROPERTY` lines, so that the page can mark the two together |
| `tests` | What to run the code with. The first is the one students see |
| `inputs` | In a test: what the user types, in order |
| `swap` | In a test: values in the program to change, as pairs. `[["[1, 2, 3]", "[7, 8]"]]` runs the program with a different array |
| `needs` | Things the code must do that don't show on the screen: `loop`, `def`, `call`, `class`, `object` |

After changing the questions or the simulator, run `node p2pc/test.js`.

### HTML and CSS (`htmlcss/questions.json`)

Students write HTML and CSS at National 5, Higher or Advanced Higher, following the course specifications. The levels,
stages, hints, worked solutions and scores work as they do in Pseudocode → Python above, from the same code
(`assets/js/code-practice.js`), and a link can choose the level in the same way: `htmlcss/?level=higher`.

The student's page is shown beside the page to aim for. Links and forms go nowhere, but say what a browser would do, so
students can compare `get` with `post`. **Look at each part** goes through the tags and rules, and outlines what each one
makes or chooses. The browser draws the pages, in a frame that runs no scripts and loads nothing from other sites.

An answer is right if it gives the same elements as the model answer, with the same text, attributes and styles
(`htmlcss/engine.js`). How it is laid out, the order of the CSS, and extra ids, classes, labels, `<br>` or `<div>` tags don't
matter. Code with a mistake that browsers let through, such as a tag that is never closed or a missing semicolon, is wrong, and
the page says which line to look at.

The questions have the same parts as the PHP ones (`skill`, `task`, `code`, `options`, `predict`, `blanks`, `solution`,
`hints`, `steps`), and these:

| Key | What it does |
| --- | --- |
| `lang` | `"css"` if the student writes a stylesheet. Otherwise they write HTML, which can have CSS in a `<style>` tag |
| `page` | For CSS: what is in the body of the page it styles |
| `otherPage` | For CSS: a page students don't see. The CSS is tried on it too, to catch a selector that chooses too much |
| `css` | For HTML: a finished `styles.css` that the page can link to |
| `pictures` | The images the page can use: a file name, then an emoji and a background colour to draw it with |
| `tests` | Ways to show the page, each with a button: `name` is on the button, `when` describes it, and `width` (in pixels), `print` or `hover` (a selector to point at) sets it |
| `any` | Attributes that can have any value, such as `alt` |
| `needs` | Things that don't show on the page: `grouping`, `descendant`, `internal`, `media` |

After changing the questions or the marking, open `htmlcss/test.html` through a web server. It checks every question.

### SQL and databases (`sql/questions.json`)

Students use SQL on the tables from the Advanced Higher data dictionary lesson, at the level they choose:

| Level | Tables | SQL |
| --- | --- | --- |
| National 5 | Resort, Hotel | `SELECT` with `WHERE`, `AND`, `OR`, `<`, `>`, `=` and `ORDER BY` two fields, `INSERT`, `UPDATE`, `DELETE`, and equi-joins |
| Higher | Resort, Hotel, Customer, Booking | The same on three or more linked tables, with wildcards, aggregate functions, computed values, aliases and `GROUP BY` |
| Advanced Higher | Resort, Hotel, Customer, Booking | `HAVING`, subqueries, `IN`, `NOT`, `BETWEEN`, `ANY`, `EXISTS`, `CREATE` with constraints, and `DROP` |

The levels, stages, hints, worked solutions and scores work as they do in Pseudocode → Python above, from the same code
(`assets/js/code-practice.js`), and a link can choose the level in the same way: `sql/?level=higher`. The page only had
Advanced Higher at first, so progress saved then is kept there, and a lesson that links to `sql/` with no level still
opens Advanced Higher (`firstLevel` in `sql/sql.js`).

**See how it works** goes through a query in order: subquery, `FROM`, `WHERE`, `GROUP BY`, `HAVING`, `SELECT`,
`ORDER BY`. For `UPDATE` and `DELETE` it shows the rows that `WHERE` chooses, then the table afterwards.

There is no server or database. `sql/engine.js` is a small simulator of MySQL 8 that runs in the browser. It also does
joins, `INSERT`, `UPDATE` and `DELETE`, but not `ALTER`, `UNION`, or a subquery in `FROM`.
Like MySQL 8, it refuses a column that isn't in `GROUP BY`; XAMPP's MariaDB allows it by default. Table names can be
in any case, as on Windows. Numbers are shown to at most 4 decimal places.

SQL is marked by running it, so any SQL that works is right. Queries are also run on `otherRows`, which students don't
see. After `INSERT`, `UPDATE` or `DELETE`, the rows of every table are compared. A new table is compared with the model answer's columns, types and keys, then tried with some rows (`probes`)
to see that its constraints let in the right ones.

The questions have the same parts as the PHP ones (`skill`, `task`, `before`, `code`, `options`, `predict`, `blanks`,
`solution`, `hints`, `steps`, `needs`), and these:

| Key | What it does |
| --- | --- |
| `setup`, `rows` | At the top of the file: the SQL that makes the tables, and their rows |
| `tables` | In a level: the only tables it uses. Leave it out for all of them |
| `table` | In a question: which table to show first |
| `dictionary` | The new table to show as a data dictionary, with the wording of any checks. The rest is worked out from the answer |
| `probes` | Rows to try in a new table: `ok` is whether it should let the row in, and `say` describes it to the student. `keep` leaves it there for the next one |

After changing the questions or the simulator, run `node sql/test.js`.

### PHP and databases (`php/questions.json`)

Students use PHP and mysqli on a table of volcanoes, in three stages: choose the code, fill in the blanks,
then write it in an empty box. Finishing a stage opens the next one (teachers can open any stage). The first
two wrong answers show hints. The third shows a worked solution, which students then enter themselves.
Progress is saved in the browser, and each finished stage saves a score.

There is no server or database. `php/engine.js` is a small simulator that runs the PHP in the browser on the
table at the top of `questions.json`. It knows the PHP the course needs, in both styles (`$conn->query()` and
`mysqli_query()`), and `SELECT` queries with `WHERE`, `ORDER BY`, `LIMIT` and functions such as `COUNT(*)`.
It doesn't do `GROUP BY`, joins, sessions, prepared statements, or queries that change the table. As in the
lesson slides, a failed connection sets `connect_error`; PHP 8.1 and later stop with an error there instead
unless `mysqli_report(MYSQLI_REPORT_OFF)` is set.

Code is marked by running it and comparing the page it makes, so any code that works is right. It is also run
on `otherRows`, a second set of rows students don't see, so typing in the answer doesn't count.

| In a question | What it does |
| --- | --- |
| `skill`, `task` | The heading and the instructions |
| `before` | Code that has already run, such as the connection |
| `code` | Stages 1 and 2: the code, with `____` for each gap |
| `options` | Stage 1: four choices, **the right one first** (the page shuffles them) |
| `predict` | Stage 1: `true` if the choices are what the code displays, not code |
| `blanks` | Stage 2: for each `____` in order, its `answers` (the first is used in the worked solution) and a `hint` |
| `solution` | Stage 3: the worked solution, one string per line |
| `hints` | Stages 1 and 3: a hint for the first wrong answer and one for the second |
| `steps` | The explanation in the worked solution |
| `tests` | What the code is run with, if anything: `get` or `post` form data, or `connectionFails`. `when` describes it to the student |
| `needs` | Things the code must do that don't show on the page: `loop`, `query`, `close` |

After changing the questions or the simulator, run `node php/test.js`. It checks that every question can be
answered, that the wrong choices are wrong, and that an empty box or a typed-in answer isn't accepted.

## Display options (accessibility)

Pages with the menu have a **Display options** button at the bottom of it; other pages have an **Aa Display** button (bottom left). Students can choose a colour theme,
text size, a plain font with wider spacing and less movement. Their choice is saved in their browser
and used across the site, including pages in the lessons pop-up.

| Theme | What it looks like |
| --- | --- |
| High contrast (dark) | White and yellow on black, solid borders, underlined links |
| High contrast (light) | Black on white, solid borders, underlined links |
| Cream | Dark grey text on a warm, pale background |
| Soft blue | Dark text on a pale blue background |
| Calm | Muted colours, no background pattern, no animation |
| Colour-blind safe | Blue for right and orange for wrong, instead of green and red |

The options are personal preferences. The wording students see (in `assets/js/a11y.js`) describes what an
option looks like, and only says who it helps where there is evidence:

| Option | Evidence | So the wording |
| --- | --- | --- |
| High contrast (dark) | [Some people with low vision](https://www.nngroup.com/articles/dark-mode/), such as those with cataracts, read faster with light text on dark | Says it can help some people with low vision |
| High contrast (light) | People with normal vision [mostly read better](https://www.nngroup.com/articles/dark-mode/) with dark text on light | Says so |
| Colour-blind safe | Its blue and orange are from a [palette chosen for red-green colour blindness](https://nature.berkeley.edu/garbelottoat/wp-content/uploads/nmeth.1618.pdf-WT.pdf) | Says who it is for |
| Less movement | Movement can cause [distraction or nausea](https://w3c.github.io/wcag21/understanding/animation-from-interactions.html) | Says so |
| Cream | In [one study](https://www.changedyslexia.org/publications/pdfs/2017-ASSETS-Good%20Background%20Colors.pdf), warm backgrounds were read faster by people with and without dyslexia alike. Cream wasn't tested | Makes no dyslexia claim |
| Soft blue | A [review of 51 studies](https://pubmed.ncbi.nlm.nih.gov/27580753/) couldn't endorse coloured overlays or lenses for reading difficulties | Makes no visual stress claim |
| Calm | No good evidence found that muted colours help autistic people or people with ADHD | Makes no autism or ADHD claim |
| Plain font, wider spacing | [Mixed](https://pmc.ncbi.nlm.nih.gov/articles/PMC7188700): in a study of 128 children, neither spacing nor letter shape gave a general gain in reading speed | Doesn't say it is easier to read |

Each theme's main text, headings and grey text meet the WCAG AA contrast ratio (4.5:1). The accent purple
(`--purple-light`) used for a few small labels doesn't on some panels in Standard, Calm and Colour-blind safe
(3.7 to 4.2). The themes live in
`assets/css/a11y.css` and only change the colour variables in `assets/css/theme.css`, so new
pages follow them as long as they use those variables (for example `var(--text)` or
`rgba(var(--accent-rgb), 0.3)`) instead of fixed colours. The button is `assets/js/a11y.js`:
add it and `a11y.css` to the `<head>` of any new page.

## Course pages (prototype)

`courses/` is a prototype of the csteach.uk course sites (notes, slides, videos,
quizzes and practice) in the same style as the practice menu. Higher is filled in
with the lessons from `hcs.csteach.uk`, Advanced Higher from `ahcs.csteach.uk` and National 5
from `n5cs.csteach.uk`; the other courses link to their current sites.

```
courses/my.html             My courses: the students' dashboard, where they start after signing in
courses/study.html          Study: a study timer that adds each session to the student's activity
courses/project.html        My project: a few weeks that follow the student's own plan (switched on by the teacher)
courses/how-far.html        How far I've come: a student's early reflections beside their latest, what they have made, and strengths their teacher has noticed
courses/admin/strengths.html  Strengths: where the teacher writes them
courses/profile.html        My profile: a link to the student's own GitHub page (opened from their name in the menu)
courses/admin/code.html     Student code: links to source code students have shared, to answer with a question or a comment
courses/index.html          course hub, built from courses/data/courses.json (not in the menu, as www.csteach.uk does this)
courses/course.html?c=higher a course: unit tabs, "I can" objectives, resources
courses/notes.html          shows one notes page from courses/notes/<course>/<name>.html
courses/data/higher.json    the Higher units, topics and resources
```

Each resource in a course file has a `type` and a `title`:

| type | extra field | opens |
| --- | --- | --- |
| `notes` | `"notes": "twos-complement"` (file in `courses/notes/higher/`) | the notes page |
| `slides` | `"slides": "<Google Slides id>"` | a viewer on the page |
| `video` | `"youtube": "<video id>"` | a viewer on the page |
| `quiz`, `sheet`, `link` | `"url": "https://..."` | a new tab, or a viewer on the page for Edpuzzle assignment and shared video links |
| `practice` | `"url": "twos/"` (from the site root) or a full URL | the practice page |

### Student lessons that unlock in order

`courses/learn.html?c=higher` lets students sign in with Google and work through their
units one step at a time, with access and progress kept in a Google Sheet.
Setup steps are in [`apps-script/README.md`](apps-script/README.md).

To turn another course on, add a `courses/data/<id>.json` file like `higher.json`
and give its entry in `courses.json` a `"data"` path.

## Copyright

© 2026 I Simpson. All rights reserved. The code is public so that the website can be hosted, not so that it can be
reused: please ask first. See [`LICENSE`](LICENSE), including what it doesn't claim.
