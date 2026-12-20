# Student access and progress with a Google Sheet

`courses/learn.html?c=higher` is the student page. Students sign in with their Google
account and see only the units you give them. Inside each unit the lessons unlock one
step at a time: a student presses **I've finished this step** and the next step opens.
Each finished step is written to your Google Sheet.

Try it first with the demo: open `courses/learn.html?c=higher` and press **Try the demo**.

## How it works

```
learn.html  ──sign in with Google──▶  Apps Script web app  ──reads/writes──▶  Google Sheet
(GitHub Pages)  ◀── only the student's units, locked steps without links ──    Access · Lessons · Progress
```

| Sheet | Columns | What it does |
| --- | --- | --- |
| **Access** | `email`, `course`, `units` | One row per student and course. `units` is a list of unit ids, e.g. `cs, sdd`, or `all`. |
| **Lessons** | `course`, `unit`, `step`, `section`, `type`, `title`, `link` | The lessons, in order. Rows with the same `step` number unlock together. |
| **Progress** | `email`, `course`, `unit`, `step`, `completed` | Added when a student finishes a step. Delete a row to lock a step again, or add one to unlock it. |

Unit ids for Higher are `home`, `cs`, `sdd`, `dbdd`, `wdd`, `assignment` and `revision`.
`type` is one of `slides`, `video`, `notes`, `quiz`, `practice`, `sheet` or `link`;
slides and YouTube links open in the viewer on the page.

## Setting it up (about 20 minutes, once)

1. **Make the sheet.** Create a new Google Sheet. Choose *Extensions → Apps Script*.
   - Replace the contents of `Code.gs` with [`Code.gs`](Code.gs) from this folder.
   - Add a second script file (*+ → Script*) called `Rules` and paste in
     [`courses/vle-rules.js`](../courses/vle-rules.js).
   - Save, go back to the sheet and reload it. A **CSTeach** menu appears.
     Choose *CSTeach → Set up sheets* and allow the permissions it asks for.
2. **Add the lessons.** Open the **Lessons** tab, choose *File → Import → Upload*, pick
   [`higher-lessons.csv`](higher-lessons.csv) and choose *Replace current sheet*.
   This is every Higher lesson from the course page, with each slide deck starting a new step.
   Edit the steps and order as you like.
3. **Give students access.** In **Access**, add a row per student, for example
   `amy@school.org | higher | cs, sdd`.
4. **Make a Google sign-in client ID.** In <https://console.cloud.google.com>:
   create a project, set up the *OAuth consent screen* (app name, your email), then
   *APIs & Services → Credentials → Create credentials → OAuth client ID*,
   type *Web application*, with *Authorised JavaScript origins* set to
   `https://csteachian.github.io`. Copy the client ID, then in the sheet choose
   *CSTeach → Set Google client ID…* and paste it.
5. **Publish the script.** In Apps Script choose *Deploy → New deployment → Web app*,
   with *Execute as: Me* and *Who has access: Anyone*. Copy the web app URL.
   ("Anyone" lets the site reach it; the script itself only answers students whose
   Google sign-in is valid and who are listed in Access.)
6. **Connect the site.** Put both values in `courses/data/vle-config.json`:

   ```json
   { "scriptUrl": "https://script.google.com/macros/s/.../exec", "clientId": "123-abc.apps.googleusercontent.com" }
   ```

   Neither value is secret, so it is fine for them to be in the public repository.

When you change `Code.gs` or `Rules` later, use *Deploy → Manage deployments → Edit →
New version* so the same URL keeps working.

## What is and isn't locked

- The lesson list and links in the **Lessons** sheet are only sent to signed-in students,
  and links for steps they haven't reached are never sent.
- The public course overview (`courses/course.html`) still lists every link from
  `courses/data/higher.json`. If students shouldn't see lessons early, remove the links
  from that file or stop linking to the overview.
- Google Slides, notes pages and practice pages are still reachable by anyone who has their
  address, as they are today. Locking is about the order students work in, not secrecy.

## Making the lessons CSV again

If you change `courses/data/higher.json`:

```
node apps-script/lessons-csv.js courses/data/higher.json > apps-script/higher-lessons.csv
node apps-script/test.js
```
