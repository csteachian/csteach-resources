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
| **Access** | `email`, `course`, `units`, `groups` | One row per student and course. `units` is a list of unit ids, e.g. `cs, sdd`, or `all`. `groups` is optional, e.g. `Set B, needs support`. |
| **Lessons** | `course`, `unit`, `step`, `section`, `type`, `title`, `link`, `kind`, `students`, `focus`, `backup_link` | The lessons, in order. Rows with the same `step` number unlock together. `kind` and `students` are for extras (below). `focus` names what the step is about (only the first one in a step is used); the course builder fills it in. `backup_link` is for schools without Edpuzzle (below). |
| **Progress** | `email`, `course`, `unit`, `step`, `completed` | Added when a student finishes a step. Delete a row to lock a step again, or add one to unlock it. |
| **Checks** | `course`, `unit`, `step`, `question`, `answer`, `students`, `hint`, `explanation` | Optional exit-ticket questions for a step. Separate accepted answers with `\|`, e.g. `11111011 \| 1111 1011`. `students` works as in Lessons. |
| **Quizzes** | `course`, `quiz`, `question`, `options`, `answer`, `feedback` | Questions for quizzes done on the site, one row each (below). |
| **Settings** | `setting`, `value`, `about` | `edpuzzle` is `yes` or `no`: whether this school uses Edpuzzle (below). `badge_mark` is the percentage a student needs for a unit's badge, 80 unless you change it (see *Badges*). A row such as `pass_mark higher/cs` is a unit's pass mark, written by the course builder (see *Pass marks*). |
| **Links** | `course`, `unit`, `step`, `level`, `to_course`, `to_unit`, `to_step`, `title`, `link`, `students` | Optional links from a step to an easier or harder lesson in another course (below). The course builder fills it in, and makes the tab the first time you save a link. |
| **Badges** | `email`, `course`, `unit`, `earned`, `how` | Written by the script when a student earns a unit's badge. `how` is what they did to show they understand it (see *Badges* below). |
| **Admins** | `email`, `name` | Who can open the admin dashboard. *Set up sheets* adds you automatically. |
| **Challenges** | `course`, `unit`, `step`, `question`, `answer`, `students` | Extra questions for saving a streak and for the weekly questions (below). |
| **Streaks** | `email`, `streak`, `best`, `state`, `challenge`, `updated`, `saved_weeks` | Written by the script: each student's weekly streak (below). |
| **Holidays** | `start`, `end`, `name` | School holidays, which freeze streaks (below). |
| **Courses** | `course`, `title`, `emoji` | Optional: the name and emoji students see for each course (below). |
| **Codes** | `code`, `course`, `units`, `groups`, `email`, `used_by`, `used_at`, `note` | Course codes students type on *My courses* to add a course (below). |
| **Activity** | `email`, `course`, `unit`, `step`, `item`, `event`, `detail`, `time` | Written by the script: `opened`, `watched`, `answered`, `quiz` (with the score in `detail`), and `attempt` for a wrong answer (with what they typed in `detail`). Rows starting `link-` are for links to other levels, and `recall-right` / `recall-wrong` for the weekly questions (below). `study` is a study session (below), with `minutes \| when it started` in `detail`. |
| **Scores** | `email`, `course`, `unit`, `step`, `item`, `resource`, `score`, `max`, `percent`, `detail`, `time` | Written by the script: one row for every attempt at a practice page or a quiz (below). Made automatically the first time a score is saved. |
| **Projects** | `email`, `course`, `title`, `using_weeks_for`, `stage`, `last_log`, `going`, `updated`, `answers` | Written by the script: each student's project page (see *My project* below). `answers` holds everything they wrote and your messages, so don't edit it. Made automatically. |
| **Profiles** | `email`, `github`, `updated` | Written by the script: each person's GitHub page (see *Source code on GitHub* below). Made automatically. |
| **Code** | `email`, `course`, `unit`, `step`, `item`, `link`, `status`, `shared`, `updated`, `messages` | Written by the script: source code students have shared, one row per student per item. `messages` holds the links, questions, comments and replies, so don't edit it. Made automatically. |
| **Growth** | `email`, `strengths`, `beyond_computing`, `last_answered`, `updated`, `answers` | Written by the script: *How far I've come*, one row per student (see below). `answers` holds everything, including what students were told you aren't shown, so it is hidden: don't edit it. Made automatically. |
| **PracticeCounts** | `week`, `resource`, `level`, `stage`, `question`, `opens`, `starts`, `finishes`, `helped`, `not_helped`, `answered`, `right_first` | Written by the script: weekly totals of how much each practice resource is used, with nothing about who (see [Practice use](#practice-use)). Made automatically. |
| **Marks** | `email`, `course`, `unit`, `step`, `source`, `task`, `mark`, `max`, `date`, `released`, `hidden` | Marks from outside the lessons, one row per student per task (see *Markbook* below). Made automatically the first time you save marks. |
| **Reflections** | `email`, `course`, `unit`, `source`, `task`, `status`, `action_plan`, `for_teacher`, `chat`, `questions`, `time`, `answers` | Written by the script: each student's reflection on a check test (see *Reflections after a check test* below). `answers` holds the whole sheet, so don't edit it. Made automatically. |
| **CheckTests** | `course`, `unit`, `source`, `task`, `topics`, `questions`, `revision` | What was in each check test, filled in from the markbook. Made automatically. |
| **UnitPasses** | `email`, `course`, `unit`, `standards`, `passed`, `by`, `updated` | Written by the script: the official units' standards a student has met, and when they passed (see *Official unit passes* below). Made automatically. |

Unit ids for Higher are `home`, `cs`, `sdd`, `dbdd`, `wdd`, `assignment` and `revision`.
For National 5 (course `n5`) they are `cs`, `wdd`, `sdd`, `dbdd`, `assignment` and `revision`.
For Advanced Higher (course `ah`) they are `home`, `analysis`, `sdd`, `dbdd`, `wdd`, `testing`, `project` and `revision`.
`type` is one of `slides`, `video`, `notes`, `quiz`, `practice`, `sheet`, `task`, `code` or `link`;
slides, YouTube and Edpuzzle links (see below) open in the viewer on the page. A `task` can have no link: its
title is the instruction, e.g. *Write −1000 as a 16-bit two's complement number*.

### Quizzes on the site

A `quiz` item in Lessons with questions in **Quizzes** is done on the site, in the same pop-up as slides,
and needs no link (if it has one, it isn't used). The easiest way to write one is in the course builder:
choose *Quiz* as the type and open *Questions*. A whole quiz can be typed or pasted as text:

```
What is 101 in binary as a decimal number?
- 3
* 5
- 6
> Add up the place values: 4 + 0 + 1.

Which of these are logic gates?
* AND
* OR
- PLUS

What does RAM stand for?
= random access memory | random-access memory
```

Leave a blank line between questions. `*` is a right choice (more than one means *tick all that apply*),
`-` a wrong one, `=` a typed answer with `|` between the answers you accept, and `>` a hint shown when a
student gets it wrong. Typed answers ignore case, spaces and a full stop at the end.

In the sheet, `quiz` is the quiz item's title, `options` has one choice per line in the cell (Alt+Enter) or
`|` between them, and `answer` is the right choice or choices, or the accepted typed answers when `options`
is blank. If you type answers in the sheet yourself, put `'` in front of any that start with 0 or `=`
(`'00000101`), or Sheets will change them. The builder does this for you.

The script marks the quiz, so answers never reach the browser. Students see which questions they got right,
the hints, and their score, and can try again; it doesn't show the right answers. A main quiz has to be
done once to finish the step, whatever the score. Every try is a row in **Scores**, with the wrong
answers in `detail`, and the dashboard shows each student's best and latest.

### Schools without Edpuzzle

Give an Edpuzzle item a second link in `backup_link` (the box under it in the course builder), such as the
same video on YouTube. Which one students get depends on one setting for the whole sheet: *This school uses
Edpuzzle* at the top of the course builder, or `edpuzzle` in the **Settings** tab.

| `edpuzzle` | Edpuzzle item with a backup link | Edpuzzle item without one |
| --- | --- | --- |
| `yes` (or missing) | the Edpuzzle link | the Edpuzzle link |
| `no` | the backup link | hidden from students |

A quiz with its own questions works the same either way. A YouTube backup counts as a video, so
students must watch 90% of it. To set up another school, make a copy of the sheet, delete the student rows
(every tab except Lessons, Checks, Quizzes, Links, Challenges, Courses and Settings), set `edpuzzle` to `no`, and
follow the setup steps for that copy. It needs its own web app and its own copy of the site.

### Edpuzzle quizzes and lessons

An Edpuzzle item opens on the page, like slides and notes, when its link is one of these:

| Link | Where to find it in Edpuzzle |
| --- | --- |
| `https://edpuzzle.com/assignments/…` | Assign the quiz or video to a class, open the assignment, then *Share assignment*. Either the link or the embed code works. |
| `https://edpuzzle.com/media/…` | For a video lesson, the embed code under *Assign → Public links*. |

In the course builder you can paste the whole embed code (`<iframe …>`); it keeps just the address.
Assignment links belong to one class, so students need to be in that class.

A link starting `https://edpuzzle.com/quiz/` is the quiz's teacher page: it can't be shown inside
another site and asks students for a teacher sign-in. The course builder marks these with ⚠.

### What a student must do to finish a step

The **I've finished this step** button stays greyed out, and the script refuses it, until:

- every main item with a link in the step has been **opened** (support and extension extras don't count);
- every YouTube video in the step has been **watched to 90%**, counted in seconds actually played, so skipping ahead doesn't count;
- every main **quiz** on the site has been done at least once, or has reached the unit's pass mark if it has one (below);
- every main **source code** item has had a link shared (see *Source code on GitHub*);
- every **check question** for the step has been answered correctly.

Answers are checked by the script and never sent to the browser. Case, spaces and a full stop at the
end are ignored. Google Slides can't report which slides were viewed and Edpuzzle scores can't be read
from outside Edpuzzle, so for those "opened" is the check.

### Pass marks

A unit can have a pass mark, so students show they understand a step before the next one opens. In the course
builder, type a percentage in **Pass mark** under the unit's name (80 is a good start) and save. Leave it blank for
none. It applies to main quizzes with questions on the site: Edpuzzle scores can't be read, so an Edpuzzle quiz only
has to be opened.

- A student's **best** try counts. Steps they had already finished stay finished.
- After a try below the mark, they must open some support before trying again: one of the step's 🤝 support items
  or 🪜 easier lessons, or one of its main items if it has neither. Opening something they have opened before counts.
- After **two tries** below the mark, the student is listed under *🧗 Below the pass mark* on the dashboard and in
  the daily support email, grouped by step. Press a name twice to let that student finish the step anyway.
  They still need the badge mark in that quiz for the unit's badge.

In **Activity**, `revisited` means they opened an item again after a low score, and `let-through` that you let them
through (delete that row to undo it, if they haven't finished the step).

### Adding quizzes from a file

*Add quizzes from a file* in the course builder puts a text file of quizzes into their steps. Nothing is saved until you
press *Save to sheet*, so you can read and change them first. Each quiz starts with where it goes, then the link of
the slides it goes with (optional, but it finds the right step even if yours are numbered differently), then its
questions as above:

```
# cs step 3: Floating point quiz
@ https://docs.google.com/presentation/d/…/present

Which part holds the significant digits?
* The mantissa
- The exponent
```

A quiz with the same title in that step has its questions replaced. Keep these files out of this repository, as it is
public and they contain the answers.

### Hints and explained answers

When a student gets a check question wrong, the lessons page helps in two stages:

1. After the **first** wrong answer it shows the question's `hint`.
2. After the **third** it shows the right answer (the first one, if several are accepted) and the `explanation`.
   The student types the answer in to finish the question, and it then counts as answered.

Write both under the question in the course builder, or in the **Checks** tab. They are optional: with no
hint, students are asked to have another look, and with no explanation they see the answer alone. Neither
is sent to the browser before it is due. Check questions in lessons linked from other levels work the same way.

Every wrong answer is a row in **Activity**, which is also how they are counted, so the help is still there when a
student comes back, and the dashboard and reports show who needed it. Deleting a student's `attempt` rows for a
question starts it again.

### Show what you know

At the top of a unit, a student who has not finished any of its steps yet can press **Start** on *Show what
you know*. They are asked about one step at a time, using that step's own questions: its **Checks** questions
first, then its main quizzes on the site, up to 3 in all.

- Getting every question for a step right unlocks the unit up to and including that step. They can skip
  those steps, which stay open to look back at, and are asked about the next one.
- The first step with a wrong answer ends it, and that step is the next one to do. So does *I don't know
  this yet*. Each student gets one go in each unit.
- A step with no questions can't be shown on its own. It is unlocked when they get a later step right.
  A unit with no questions at all doesn't offer it, so add check questions to the units you want it in.

The script marks the answers, and never sends the right ones. Each unlocked step is a row in **Activity** with the
event `known` (`detail` is the score, or *No questions to ask*), and the step where it ended has the
event `known-miss`, with what was wrong. To let a student try again, delete their `known-miss` row.

Known steps count towards the unit's progress. For its badge, a student still needs the badge mark in a known step's
quiz, but nothing else in that step (see *Badges*). They are kept apart from **Progress**, so the
dashboard and progress reports say which steps a student already knew, and streak questions only come
from steps they have worked through.

### Badges

A unit's badge is for showing understanding, not only for finishing. A student earns it when every step
in the unit is done **and** they have one of these:

- **80% or more in every main quiz** on the site in that unit (the **Quizzes** tab), on their best try; or
- **80% or more in one check test** for the unit: a mark in the markbook with *Check test* as where it is from,
  given to the whole unit rather than a step, once students can see their marks.

One short quiz on the site is enough if it is the only one in the unit, so a badge means most in units with a quiz
for each topic.

Change the 80 with `badge_mark` in the **Settings** tab. A unit with no quiz on the site can only be earned
with a check test. Opening items, check questions (students can try them any number of times), practice page
scores (worked out in the student's browser) and Edpuzzle scores (the script can't read them) don't count.
*Try again* on a quiz clears every answer and changes the order of the choices.

When a badge is earned by a quiz or by finishing the last step, a pop-up congratulates the student. The badge
appears on the **My badges** shelf at the top of their lessons page, which also says what is left to do for the
others. Students can download it as a picture, or as a printable PDF certificate (their name and email from
Google, the unit, course, date and time, steps done, and what they did to show they understand it).

The **Badges** tab keeps a badge once it is earned, even if you add steps or change the mark; delete the row to
take it away. A badge earned with a check test gets its row the next time the student finishes a step or does
a quiz in that unit, so until then it goes if you lower or hide the mark. Badges from before this rule have a
blank `how`. Students keep them, with the old *completion* wording, while every step in the unit is still done.

### Confidence ratings

Under every step a student has reached, the lessons page asks *How confident do you feel about this
step?* with four buttons: 😟 Not confident, 😕 A bit unsure, 🙂 Fairly confident and 😄 Very
confident. Once they have rated a step, it shows their last rating and when they gave it (for
example *😕 A bit unsure · rated 3 Dec 2026*) with a *Rate again* button, so they can check in
again at any time, such as before a test. The latest rating counts, and rating the same again still
saves, so the date stays fresh. Choosing one of the first two thanks them and points them to the
step's 🤝 support items, if it has any.

Each rating is saved as a row in **Activity** with `event` *confidence* and the rating (1 to 4) in
`detail` and the date in `time`, so every change is kept. The dashboard (below) shows them, named
by each step's **focus** (see the course builder) where it has one, such as *Two's complement
(step 2)*, so you can see exactly what a student is unsure about. Hover over a name chip for the date.

### Admin dashboard

`courses/admin/` (https://plus.csteach.uk/courses/admin/) shows every course with its
number of students, average progress and badges. Choose a course to see every student registered in
**Access**: overall progress, steps done in each unit, badges, when they were last active (amber after
7 days) and ⚠ for 3 or more wrong check answers. Click a student to see the step each unit is up to
and what is still to do in it, plus the steps they rated 😟 or 😕 (the rest are just counted). The **Confidence** column shows a
student's average rating and how many steps they rated 😟 or 😕 (*3 low*), and 😟 marks each unit with a
low rating. *Sort: least confident* puts the students who may need help first. Above the table, *Low confidence* opens a
list of every step someone rated 😟 or 😕, most students first, with who they are, so you can see
who to group for support. It follows the search and group filter. Search, filter by group,
sort, and download the table as a CSV (with average confidence and low ratings).

#### Reviews after group work

When you have worked with a group on a step from the *Low confidence* list, press **Ask for a
review…** on that step. Tick the students you worked with, add a short note on what you did (they
see it), and press *Send to students*. Each student then sees *📝 Review from your teacher* on that
step (with a 📝 on the unit tab, a note at the top of the unit and on *My courses*). They write a
sentence about what you did and what helped, and rate the step again.

If you want them to do something first, give them 🤝 support items in that step in the course
builder (put their email or group in *Only for*). Every one of those items with a link must be
opened (videos watched) before the review box appears.

On the dashboard, a step where everyone you asked is still to review shows **✓ Addressed** and
moves to the bottom of the *Low confidence* list; their name chips show ⏳. If a student's new
rating is still 😟 or 😕, they appear in the list again. **📝 Reviews** lists each request from the
last 7 days with every student's sentence and new rating, or what they're still waiting on. After
7 days a request moves to the *Archive* inside it. Asking the same students again about the same
step starts a new review; the earlier one stays in the history.

Students also have a **Notifications** page (`courses/notifications.html`, in the sidebar with a
bell). It lists every review you have asked them for, on any course: the ones still to do first,
with your note, when you asked and what they must finish first, and a button that takes them straight
to the step. Reviews they have done in the last 30 days are listed below with what they wrote. The
sidebar shows how many are still to do (on phones, on the menu button too), updated whenever a page
talks to the course sheet.

#### Daily support email

In the sheet, choose **CSTeach → Daily support email: turn on (6pm)**. The first time, Google asks
you to allow the script to send email and run on a timer; say yes. From then on, every day between
6pm and 7pm (UK time; Google picks the minute), everyone in the **Admins** tab gets an email
listing the students who rated a step 😟 or 😕 and haven't been asked to review it yet, grouped by
step with how long ago they rated it, and a button to the dashboard. A student who reviewed a step
but still rated it low counts as waiting again. Any further questions students asked when reviewing their
action plans since the last email are at the top. Source code
nobody has looked at yet is listed too. On a day with none of these, no email is sent.
**Send the support email now** sends one straight away (even if nobody is waiting) so you can see
it, and **Daily support email: turn off** stops it. Course and unit names come from the website;
if it can't be reached the email uses the ids.

Requests and reviews are rows in **Activity** (`event` *review-request* with your note, and
*review* with the student's sentence, followed by their new *confidence* row).

Only Google accounts listed in the **Admins** tab get any data back from the script; anyone else
sees an error. Teachers sign in with the same Google sign-in as students.

The course hub doesn't link to the dashboard for students. When someone in **Admins** signs in
on any device (phone included), the script tells the site, and the sidebar and hub show the
*Teacher dashboard* and *Course builder* links while that Google account is signed in. If you add
someone to Admins, they see the links the next time a page loads their courses.
Hiding the link is only for tidiness: the script refuses anyone not in **Admins**.

### Markbook

*Markbook* on the dashboard and in the teachers' sidebar (`courses/admin/marks.html`) keeps marks from
outside the lessons, such as Achieve homework, check tests and prelims.

- **Adding marks:** choose the course and press *Add marks*. Say where the marks are from, the task's name,
  what it is out of, the date and the unit (and step, if it goes with one). Choose a class (a group from **Access**), then type a
  mark beside each student's email. *Enter* or ↓ goes to the next student. You can also copy a column of
  marks from a spreadsheet and paste it into a box: it fills the boxes below, in the order shown. Leave a box empty for no mark
  (0 counts as a mark).
- **Changing marks:** press a task's name in the list. To add another class to it, open it and choose that
  class. The date, total and *Show to students* are for the whole task, not each class. Emptying a box removes that mark.
- **Showing marks to students:** a task is hidden from students until you press *Show to students*. Then each
  student sees their own mark, percentage and the date under *My marks* on *My courses*. The script only ever
  sends a student their own shown marks, so they get no ranks, averages or anyone else's marks. You can hide a task again.
- **On the dashboard:** click a student to see their marks (shown or not) and practice page scores
  beside their progress and confidence in each unit. *Download CSV* has a column for each task.

- **Hiding finished marks:** a student can press *Hide* under a mark on *My courses*. For a check test it appears once
  they have finished the reflection, ticked every action, and answered any review or reply. Hidden marks move to a
  *Hidden marks* list at the bottom of the course, where they can still be read and shown again. This only changes the
  student's own page: you see every mark as before. A hidden mark comes back by itself if you change it or reply to a
  question, or when an action's review date arrives.

You can edit the **Marks** tab by hand too; `released` is *yes* or *no*, and `hidden` is *yes* when the student has hidden it. The script leaves alone any row whose
mark isn't a number.

### Official unit passes

*N5 Units* (course `n5units`) is for students who are not sitting the National 5 exam. It has Qualifications Scotland's two
[freestanding units](https://www.sqa.org.uk/sqa/81105.html) at SCQF level 5, Software Design and Development and Information System
Design and Development, which are not the same as this site's N5 units. Under each assessment standard are the National 5
lessons that help with it. Nothing is locked, and there are no badges.

To set it up, open the *Course builder*, choose *➕ New course…*, type `n5units`, press *Open*, choose *N5 Units* in
*Start from*, then *Save to sheet*. (*Start from* fills the course chosen at the top, and asks first if it has lessons. Or import `n5units-lessons.csv` into **Lessons**.) Give it to a student with a row in
**Access**: their email, `n5units` and `all`. You can delete their `n5` row or keep it.

**Lessons they finished in National 5 count.** The script matches them by title, so use the same titles in both courses. It reads
the student's `n5` rows in **Progress** and **Activity** and copies nothing.

**Unit passes** in the teachers' menu (`courses/admin/passes.html`) lists each student with the standards of a unit. Tick a
standard once you have seen evidence of it; it saves as you go. *Confirm unit pass* works once enough are ticked (6 of 8, and 6 of 9). The student
sees the ticks in their lessons, and *My unit passes* on My courses, which stays there when they move on to another course.
To untick below what a pass needs, take back the pass first.

The **UnitPasses** tab has one row per student per unit. This is a record for you and the student: the official award depends on the
entry and result your school sends to Qualifications Scotland. Their assessment packs are secure, so never put them on this site.

**NPA Esports** (course `npa-esports`) works the same way, for one unit so far: [Esports: Game Performance](https://sqa.org.uk/files/nq/J74045.pdf)
at SCQF level 5 (J740 45). All 20 of its standards have to be ticked before you can confirm the pass. Set it up as above with the id
`npa-esports`, choosing *NPA Esports* in *Start from*. Steps 1 to 4 are for Outcome 3: plan, practise, play the observed match and
evaluate it. Steps 5 to 10 are lessons for Outcome 1, and 11 to 14 for Outcome 2. Each has a notes page (`courses/notes/npa-esports/`) and
tasks that ask for the student's own evidence. To add quizzes, use *Add quizzes from a file*. The site doesn't keep the evidence, so keep your observation checklist and the students' evaluations somewhere else.
It has no lessons from another course, so nothing carries over.

The standards are in `UNIT_COURSES` in `courses/vle-rules.js`, and the lessons in `courses/data/n5units.json` and `npa-esports.json`.

### My project

For a few weeks that follow each student's plan instead of the lesson order. There are no marks, scores or badges in it.

**Switching it on.** Open *Projects* in the teachers' menu (`courses/admin/projects.html`), choose the course, type the first and last days and press
*Switch on*. Every student on that course then sees *My project* in the menu and on *My courses*. *Switch off* hides it and keeps everything they
wrote. The dates are a `my_project n5` row in **Settings**. The page stays open to students after the last day, until you switch it off.

**What students do** (`courses/project.html`):

- **How I'm using these weeks:** a project of their own, more Python practice, the databases unit, getting ready for Higher, or any mix. All but the
  project ask for a goal, and link to lessons and practice.
- **My idea:** what they know or love outside computing that could help (optional), what they want to make, who it is for and why it matters to them.
  The first of these is left out of the portfolio page.
- **My stages:** the seven LAUNCH stages, from *Launch* by John Spencer and A.J. Juliani, each with notes and a date they choose. They can go back a stage.
- **Submitting it:** the project is the student's own work, made without AI. At the launch stage they say how it works, what they are proud of and who or
  what helped them, then press *Submit my project*. That is kept as *My original*, with their idea and notes, and the page can't change it afterwards.
  They can go back and submit another project, up to three.
- **Making it better:** opens once a project is submitted, when AI is welcome. For each use they say what they asked for, what they used or changed, and what they turned down.
- **My portfolio page:** made from what they wrote, to print or save as a PDF for an interview. It is made in their browser and isn't sent
  anywhere. It leaves out their email address, their log and your messages. The site keeps what they wrote and any links, not their files.
- **My questions:** what they need to find out, and the answers.
- **My log:** what they did, what was hard, what is next, and whether it is going well, slowly or they are stuck. A new entry counts as work for the week's streak.

What they type is saved when they leave a box or stop for a few seconds. Only you can read it, not their classmates.

**What you see.** Students who say they are stuck come first, then those who are quiet, with nothing in the log this week or in the school week before
(holiday weeks don't count). Click a student to read everything and write to them. The site can't tell whether someone used AI before
submitting: it asks them, and their notes and log give you something to talk to them about. Messages go to their **Notifications** until they open their project.
You can also change what they are using the weeks for, and they are told that you suggested it.

The choices, stages and prompts are `PROJECT_FOCUS` and `PROJECT_STAGES` in `Rules.gs` and `courses/vle-rules.js`. The links are `HELP` in `courses/project.js`.

Try it in the demo: `courses/project.html?demo` and `courses/admin/projects.html?demo`.

### How far I've come

A page about the student and not the course (`courses/how-far.html`, in every student's menu). There are no marks on it.

- **What my teacher has noticed:** strengths you have written. If there are none, nothing is shown.
- **Then and now:** the first and latest thing they wrote about the same question, from *Looking back* and from their finished check test reflections.
- **Lessons that feel easier now:** lessons they rate higher than when they first rated them, on every course. Ones that have gone down aren't shown here.
- **What I've made:** projects they submitted and source code they shared.
- **Beyond computing:** what else matters to them, and where it could meet computing science. It is optional, and the page tells them you can read it.
  You aren't told when someone writes here, so look at it now and then in case they mention something you need to act on.
- **Looking back:** what they enjoyed, what surprised them and what they want to try next. Their notifications ask in December and March, outside the
  holidays, until they answer or choose *Not this time*. The answers are private unless they tick *Show these answers to my teacher*.

**Strengths** in the teachers' menu (`courses/admin/strengths.html`) is where you write to them. Whoever has waited longest is first. A strength goes to the
student's notifications. You also see their *Beyond computing* and any answers they chose to share.

The questions and months are `GROWTH_QUESTIONS`, `GROWTH_BEYOND` and `GROWTH_ASK` in `Rules.gs` and `courses/vle-rules.js`.
Try it in the demo: `courses/how-far.html?demo` and `courses/admin/strengths.html?demo`.

### Source code on GitHub

**Asking for code.** In the course builder, add an item to a step and choose *Source code* as its type. The title says what to share, such as
*Share the code for your guessing game*. A link to the task is optional. Students must share a link to finish the step, unless the item is
support or extension.

**What students do**

- **My profile** (`courses/profile.html`): opens from their name at the bottom of the menu. They add their GitHub page there once.
- **In the lesson:** they paste the link to their repository, with a note if they like. It has to be a repository, a file or folder in one, or a gist,
  on github.com. When they change the code they can tell you with *Share an update*.
- You can only open a private repository if they have added you to it. The site doesn't check this, and it never reads their code or signs in to GitHub.

**What you do.** New code is counted beside *Notifications* and listed there, and it is in the daily support email if that is on. The count is
updated about every ten minutes as you move around the site. *Student code* in the teachers' menu (`courses/admin/code.html`) shows new links first. For each one:

- **Question:** the student has to answer it. It stays in their notifications until they do.
- **Comment:** the student only has to press *I've read this*.
- **Looked at, nothing to say:** takes it off your list. The student sees that you have looked at it.

The page also lists each item that asks for code, with who hasn't shared any. Only you and the student can see their links and messages.
If you rename an item or move it to another step, code already shared for it stays on *Student code*, but the lesson asks for it again.

The rules are `studentCode` and `teacherCode` in `Rules.gs` and `courses/vle-rules.js`. To try both sides, share a link in
`courses/learn.html?c=higher&demo#wdd`, then answer it in `courses/admin/code.html?demo` in the same browser.

### Reflections after a check test

When you show students their marks for a task from *Check test*, each student with a mark is asked to fill in
a reflection sheet, with their marked paper in front of them. It is under their mark on *My courses*, and in
their **Notifications** until they finish it.

1. **Prediction and mark:** their mark is filled in, and the page works out the difference.
2. **How I prepared:** when they started, what they did, what helped and what they will change.
3. **Confidence by sub-topic:** red, amber or green, before the test and now.
4. **Why did I lose each mark?** Each question with the marks lost, the cause (knowledge, slip, vague, question
   or other) and what they should have written. The totals are added up for them.
5. **Action plan and re-test:** up to three actions with a resource and a date. Afterwards they tick actions
   off on *My courses*.
6. **For my teacher:** what would help most, and whether they would like a chat.

Unfinished work is saved once a minute and when they press *Save and close*. To finish, they need a
prediction, when they started revising, a rating for every sub-topic, a cause for each mark lost they have
filled in, and at least one action with a date. The other boxes can be left empty.

**Describing the test.** Open the check test in the markbook and press *Reflection sheet for this test*. Each
box takes one entry per line, and all are optional:

| Box | Example | Without it |
| --- | --- | --- |
| Sub-topics | `SQL \| 7 \| GROUP BY, ORDER BY` (name, marks, examples) | Section 3 is left out |
| Questions | `1a \| SQL` (number, and one of the sub-topics) | Students type the question numbers |
| Ways to revise | `practised writing SQL by hand` | A general list is used |

**Reviewing actions.** On an action's date (UK time), it appears in the student's **Notifications**, and under the
test's mark on *My courses* they are shown the action and asked *What have I done to meet this?* and *Do I have
any further questions?* It stays there until they answer. If they change an action or its date, they are asked
about it again on the new date. Their answers appear under the action in the markbook and on the dashboard. The
number of questions still to answer is beside *8 of 11 reflected*, students with one come first in the list, and
new questions are at the top of the daily support email (when it is on; see above).

**Replying to questions.** This works like asking for a confidence review. Press *Reply…* beside the question in
the markbook, or under *Action plan questions* at the top of the dashboard, and answer it or say what you did
together. The reply appears in the student's **Notifications** and on *My courses*, where they write a sentence
about what helped and rate how confident they feel now. If they choose 😟 or 😕, the question comes back to you
to reply again. The replies are kept with the reflection, in the `answers` column.

**The student's copy.** Pressing *Finish* emails the student a copy of the whole sheet, from the Google account
that owns the script. *Save changes* on a finished sheet sends a new copy; ticking off an action doesn't. Google
limits how many emails a script can send in a day (see <https://developers.google.com/apps-script/guides/services/quotas>).
If one can't be sent, the reflection is still saved and the student is told.

**Reading them.** In the markbook, under the test's name, you see how many students have finished (*📝 8 of 11
reflected*). Press it for each student's action plan, re-test, reviews and section 6. Students with a question to
answer, then those who asked for a chat, come first. The same is under the test's mark on the dashboard. Sections 1 to 4 are private to the student: the
script never sends them to the teacher pages, and students are told so. They are stored in the sheet, in the
`answers` column of **Reflections**, which starts hidden. Anyone who can open the sheet could unhide it.

- Only *Check test* tasks ask for a reflection, and only while they are shown to students. This includes
  check tests you showed students before this was added.
- Each student has one row per test in **Reflections**, updated when they save. The test's description is in
  **CheckTests**. Both follow a task if you rename it in the markbook, and stay in the sheet if you delete it.

### From National 5 into Higher, and Higher into Advanced Higher

When a student moves up, their work is kept and used to show where they may need support in the next course. This section
describes National 5 into Higher; Higher into Advanced Higher works the same way, one level up. There is
nothing to copy or export: it is read from the same tabs, by email. It works even if you delete their `n5` row in
**Access**, as long as they sign in with the same email and their rows stay in **Progress**, **Activity** and **Marks**.

**What counts.** A National 5 lesson is one they found hard if any of these is true:

- they last rated it 😟 or 😕;
- the average of its marks and best quiz scores is under 50%;
- they got one of its check questions wrong three times or more.

Practice page scores don't count. A mark for a whole unit, such as a check test, is shown on the dashboard but
doesn't pick out steps, as it doesn't say which topic was hard. The same goes for the final marks.

**Which Higher steps.** `BUILDS_ON` in `courses/vle-rules.js` lists the National 5 lessons that each Higher lesson builds on, by
title. A lesson renamed in the sheet isn't matched. To add a match, or replace one, put an *easier* link to the National 5
lesson in the Higher step (see *Links to other levels*). Both courses need to be in **Lessons**.
Some Advanced Higher lessons, such as PHP variables, have no match because nothing in Higher leads to them.

**On the dashboard,** choose Higher:

- *From National 5* above the table lists the steps to come where someone may need support, in course order, with who and why;
- the *From National 5* column has their final mark and how many steps to come build on something they found hard (🧱);
- click a student for the detail in each unit. The CSV has their final marks too.

**The student** sees *Worth a look back at National 5 first* on a step once they reach it, with the National 5 lesson to open there. Marks you
haven't shown them are never used for this. The note, and their name on the dashboard, goes when they finish the step or rate it 🙂 or 😄.

**Final marks.** In the markbook, choose National 5 (or Higher), press *Add marks* and choose *Qualifications Scotland*. *Question paper* and
*Assignment* fill in the name, year, total (80 and 40) and unit. Students who are now on Higher are listed too, even if
they have left National 5. If someone has two sets of marks, the newest date is used. The marks are hidden from students until you show them.

**Changing National 5 later.** Ratings and scores are saved against a step's number. If you put a new lesson in the middle of a
unit, or reorder it, older ratings then point at the wrong lesson. While a class that did the course is still in Higher, add
new lessons at the end of a unit.

### Progress reports

*Progress reports* on the dashboard and in the teachers' sidebar (`courses/admin/report.html`) makes one student's
report for one course between two dates, to share with them or a parent. You can also click a student on the
dashboard and press *Progress report…*. Choose the dates (both are included), press *Make report*, add your
comment, then *Print or save as PDF*. The report has:

- a summary: steps completed, the average of their marks, and how much of the course they have done so far;
- your comment, then their strengths and areas to focus on;
- each step they finished or worked on: when it was completed, its marks, quiz and practice scores, check questions
  (what they answered, any earlier tries and the correct answer), confidence ratings, and each review you asked for
  with your note and what they wrote;
- marks and practice that don't belong to a step, and the steps still to do.

Untick anything you don't want to share. Some things to know:

- **Marks students can't see yet** are left out unless you tick them.
- A mark for a step is included if the step was finished between the dates, even if it was marked later. Any other
  mark goes by its own date, so a mark with no date is left out (the page tells you).
- The correct answer to a check question is left off until the student has got it right.
- *Strengths* are topics at 70% or more, or rated 😄 with nothing marked. *Focus* is under 50%, or last rated
  😟 or 😕. The percentage is the average of the topic's marks and best quiz and practice scores. Up to five of each are shown.
- *So far* and *Still to do* are as of today, not the end date.
- The name and comment you type aren't saved anywhere. The sheet only has students' emails, so type the name you want.
- Answers saved before this was added may have lost their zeros at the front, as Sheets turned `0101` into `101`. The report
  puts them back for right answers but can't for wrong ones. New answers are kept as typed.

### Course builder

*Course builder* on the dashboard (`courses/admin/builder.html`) edits a course's rows in
**Lessons**, **Checks** and **Links** without opening the sheet. Choose a course (or *➕ New course…* and type
an id such as `games-club`) and press *Open*. Each unit has its steps in order; each step has a
section title, a **focus** (what the step is about, such as *Two's complement*; students see it
in the step's heading and the dashboard uses it for confidence ratings), its items (type, title, link, main/support/extension, and who it is for), any
check questions, and any links to other levels. Use ↑ ↓ ✕ to reorder or remove, then *Save to sheet*. *Start from a course file*
fills the builder from `courses/data/higher.json`, `ah.json`, `n5.json`, `n5units.json` or `npa-esports.json`.

Saving replaces only that course's rows (other courses are untouched), and students see the change
on their next click. Only accounts in **Admins** can load or save. If someone edits the same course in
the sheet while you have it open, saving is refused so nothing is overwritten; press *Reload*.
Students' progress is stored by unit id, step number and item title, so renaming or reordering those
in a course students have started resets their ticks for the changed items.

### Course names

The name and emoji students see for a course (on the course list, *My courses*, the lessons page
and the dashboard) start out as the ones in `courses/data/courses.json`, such as *Higher*. To change
one, type a new name in **Name students see** in the course builder and save, or add a row to the
**Courses** tab yourself, for example `n4 | National 4 | 🧩`. A blank name keeps the site's name.
Course ids (`higher`, `ah`) never change, so students keep their progress.

Pages ask the web app for the names (no sign-in needed, as names aren't secret) and remember them
in the browser for 10 minutes, so a new name reaches students within about 10 minutes. The browser
you saved from shows it straight away.

### My courses and course codes

`courses/my.html` (*My courses* in the menu, and where students start after signing in)
shows each signed-in student the courses they have in **Access**, with their progress and badges.
The menu has a link to each of them under *My courses*, which the arrow beside it opens and closes. Teachers in
**Admins** see the same for the courses they have in **Access**, and a *Teachers* menu.
Below that is a box for a **course code**, which adds a course to their Access row by itself.

| Codes column | What it does |
| --- | --- |
| `code` | The code, e.g. `AH-7KQ4-X9PM`. Case, spaces and dashes don't matter when typed. |
| `course`, `units`, `groups` | What the student gets, as in Access. Blank `units` means the whole course. |
| `email` | Who the code is for. Anyone else who types it is told it belongs to another student. Leave blank for a code that the first student to use it gets. |
| `used_by`, `used_at` | Filled in by the script. Each code works once. Clear both to let it be used again. |
| `note` | Yours, e.g. who you gave it to. |

To make codes, choose *CSTeach → Make course codes…*: type the course id (and units, if not all),
then paste the students' emails. You get one unique code per student at the bottom of the
**Codes** tab. Type a number instead of emails for codes anyone can use once, for example to
sell places to students from other schools later. Only people who can open the sheet see the codes.

**A course that only lives in the sheet.** For a passion project you don't want on the public
course pages, add its lessons to **Lessons** with a new course id (e.g. `passion`) and give out
codes for it. Its lessons page is `learn.html?c=passion`; unit names come from the `unit` column.
To give it a proper title and emoji on *My courses*, add it to `"hidden"` in
`courses/data/courses.json`, which keeps it off the course hub.

### Links to other levels

A step can link to lessons in other courses: *easier* ones for a student who needs to build up to it
(for example someone crashing Higher going back to National 5, National 4 or BGE), and *harder* ones for a
student who finds it straightforward (the Advanced Higher lesson that builds on it). Add as many as you like.

In the course builder, press **+ 🪜 Easier lesson** or **+ 🔭 Harder lesson** at the bottom of a step, choose
the course, then the lesson. For a course that isn't in the sheet (such as National 5 while it lives on its
own site), or by choosing *A web page instead…*, type a name and web address. *Only for* limits a link to some students or
groups, as it does for items; blank means everyone.

- Students see the links inside the step once they reach it. A linked lesson unfolds on the page with its
  main items (not support or extension extras, or items for particular students).
- They don't need the other course in **Access**, and it isn't added to *My courses*. If they do take
  that course, a link shows its lesson even when they haven't unlocked it there.
- Students can answer the linked lesson's check questions there (not ones for particular students).
- Links are optional. Nothing in them counts towards finishing a step, in either course.
- The dashboard shows what each student tried: click a student and look for *Other levels tried*, for example
  *🪜 National 5 · Binary: 1 question right, 3 Dec 2026*. In *Low confidence*, 🪜 after a name means they have
  already tried an easier lesson from that step; hover over it for the result.
- Each open, answer and score is a row in **Activity** against the step the student came from (`link-opened`,
  `link-answered`, `link-attempt` for a wrong answer, `link-score`), with the lesson in `detail`. Practice scores
  are also in **Scores**, against the linked lesson. For a web page, only opening it can be recorded.
- Links go one way. To link back from the other course, add a link there too.
- A link follows its lesson when you reorder the other course. If you remove or rename the lesson, the builder
  may show ⚠ so you can choose another; students don't see a link whose lesson has gone.

In the **Links** tab, `level` is `easier` or `harder`. `title` is the lesson's title (which is how the link follows it)
or the name of the web page, and `link` is only filled in for web pages.

### Weekly streaks

Students see a 🔥 streak on *My courses* and their lessons page. It goes up by one for each week
(Monday to Sunday, UK time) in which they **finish a step, do some practice or a quiz, or add to their project log**. Opening a page
doesn't count. It is worked out from the dates in **Progress** and **Scores**, so work done before
streaks were weekly counts too.

- **Holidays:** a week with 3 or more holiday days from Monday to Friday is frozen (change `FREEZE_DAYS`
  in `vle-rules.js`). Work in a frozen week still adds to the streak, but doing nothing doesn't end it.
- **Missed one week:** the student can save the streak by answering 3 questions, chosen at random,
  **only from steps they have finished**. A right answer moves on. A wrong answer shows the right one and
  gives a different question. Three right answers save the streak (the missed week is skipped, not
  counted), and three wrong answers end it. They have until the end of the next school week.
- **Missed two school weeks in a row:** the streak ends, and the next week they work starts a new one.
- If a student hasn't finished any steps that have questions, one missed week is forgiven.

**Holiday dates** go in the **Holidays** tab, one row each: `start`, `end` (the first and last days off;
leave `end` blank for one day) and `name`, which students see. *Set up sheets* fills an empty tab with
the school's 2026-27 dates, in-service days included. Add the next year's each summer.

**To put a streak back after an absence**, type any date in the missed week in the student's `saved_weeks`
in the **Streaks** tab. Separate several with commas. The other columns are worked out by the script, so
changing them does nothing. `streak` is only updated when the student next opens the site. A `last_day`
column left from daily streaks isn't used and can be deleted.

Questions come from the **Checks** tab and an optional **Challenges** tab, which has the same columns
(`course, unit, step, question, answer, students`). A question is only asked once the student has
finished that step. [`challenges-example.csv`](challenges-example.csv) has 25 example Higher questions:
import it into Challenges. Answers are never sent to the browser.

**My activity**, on *My courses*, beside the streak (above it on a phone), is a map of up to 26 weeks with a square for each day, darker
or brighter the more steps and practice were finished. Holiday weeks are striped. Only the student sees it.

Try it in the demo: `courses/my.html?demo` has *Pretend I missed a week*, *Pretend I missed two weeks* and
*Pretend it's the holidays*.

### Study sessions

**Study** (`courses/study.html`, in the sidebar and on *My courses*) is a study timer. The student chooses 15, 25 or
40 minutes and can say what they are studying. The timer shows in the menu on every page of the site, and they can pause
or stop early. When it ends, the session is added to their activity and they are offered a break of 5 minutes (8 after
a session of more than 25).

On **My activity**, days with a study session have a green outline, and pointing at or tapping one shows the minutes and
what they studied. Each session is also a `study` row in the **Activity** tab, so you can see it there, and it counts as the
student being active on the dashboard. It **doesn't count** for streaks, badges or progress, because a timer that has run
doesn't show that anything was finished. Less than half a minute isn't saved.

The evidence that a Pomodoro timer helps is mixed, so 25 minutes is only the starting choice and the page doesn't claim it
improves learning. The studies are with university students. [One](https://cris.maastrichtuniversity.nl/en/publications/understanding-effort-regulation-comparing-pomodoro-breaks-and-sel)
(87 students) found better concentration and motivation with set breaks, and similar work done in less time.
[Another](https://pmc.ncbi.nlm.nih.gov/articles/PMC12292963/) (94) found no difference in work done, and tiredness rising
faster with Pomodoro. To change the lengths, edit `STUDY_LENGTHS` in `Rules.gs` and `courses/vle-rules.js`.

Try it in the demo: `courses/study.html?demo` has *Skip to the last 5 seconds*.

### Weekly questions on finished steps

*My courses* gives each student up to **5 questions a week on steps they have already finished**, so
topics come back after a gap. They open in a pop-up, and a student can close it and carry on later: each answer is
saved as it is marked. Weeks start on Monday (UK time).

| After the student… | the step comes back |
| --- | --- |
| finishes it, or gets its question wrong | the next week |
| gets it right once | 3 weeks later |
| gets it right twice or more in a row | 8 weeks later |

Steps they got wrong come first, then the ones that have waited longest, with the units mixed. Each step
gives one question at a time, starting with ones the student hasn't had. A wrong answer shows the right
one, its explanation if it has one, and a link to the course. Nothing is lost by missing a week: the questions wait.

Questions come from **Checks**, **Challenges** and the **Quizzes** of the step's main quiz items. A step
with no questions there never comes back, and Edpuzzle quizzes can't be used. Each answer is saved in
**Activity** as `recall-right` or `recall-wrong`, with what the student answered in `detail`. It doesn't
change their progress. To change the number of questions or the gaps, edit `RECALL_COUNT` and
`RECALL_GAPS` in `Rules.gs` (and `courses/vle-rules.js`, for the demo).

Try it in the demo: `courses/my.html?demo` has *Pretend it's next week*.

### Extra support and extension tasks for particular students

Add a row to **Lessons** with the same `unit` and `step` as the lesson it goes with, and fill in:

- `kind`: `support` or `extension`. Blank means a normal lesson for everyone.
- `students`: who sees it. One or more email addresses and/or group names from the
  Access `groups` column, separated by commas. Blank means everyone.

Extras appear inside that step under *Extra support for you* or *Extension*, only for those
students, and unlock with the step. They are optional: students can finish the step without them.

| course | unit | step | type | title | link | kind | students |
| --- | --- | --- | --- | --- | --- | --- | --- |
| higher | cs | 3 | video | Another floating point worked example | https://www.youtube.com/watch?v=... | support | amy@school.org |
| higher | cs | 2 | task | What is the range of 16-bit two's complement? | | extension | Set B |

The demo shows one of each.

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
   **Advanced Higher** is in [`ah-lessons.csv`](ah-lessons.csv) and **National 5** in
   [`n5-lessons.csv`](n5-lessons.csv). If the Lessons tab already has Higher in it, import these with *Append to current sheet* instead, then delete the
   extra `course, unit, step…` header row it adds, and choose *CSTeach → Refresh site data now*.
3. **Give students access.** In **Access**, add a row per student, for example
   `amy@school.org | higher | cs, sdd | Set B`.
4. **Make a Google sign-in client ID.** Google calls this part the *Google Auth Platform*.
   1. Go to <https://console.cloud.google.com/auth/overview>. If it asks you to, create a
      project first (any name, e.g. *CSTeach*).
   2. Press **Get started** and fill in the short form:
      *App information*: app name (e.g. *CSTeach lessons*) and your email as the support email.
      *Audience*: choose **External** (students sign in with their own school accounts).
      *Contact information*: your email. Tick to agree to the policy, then **Create**.
   3. In the left menu choose **Clients**, then **Create client**. Set *Application type* to
      **Web application**, give it a name, and under **Authorised JavaScript origins** press
      *Add URI* and enter `https://plus.csteach.uk` (no slash or path at the end).
      Press **Create**.
   4. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). You don't need the
      client secret. In the sheet choose *CSTeach → Set Google client ID…* and paste it.

   You can leave the app in *Testing*: Sign in with Google only asks for name and email,
   and Google doesn't apply the test-user limit or a warning screen for that.
5. **Publish the script.** In Apps Script choose *Deploy → New deployment → Web app*,
   with *Execute as: Me* and *Who has access: Anyone*. Copy the web app URL.
   ("Anyone" lets the site reach it; the script itself only answers students whose
   Google sign-in is valid and who are listed in Access.)
6. **Connect the site.** Put both values in `courses/data/vle-config.json`:

   ```json
   { "scriptUrl": "https://script.google.com/macros/s/.../exec", "clientId": "123-abc.apps.googleusercontent.com" }
   ```

   Neither value is secret, so it is fine for them to be in the public repository.

## Practice scores

When a student does one of the practice pages (Two's complement, Floating point,
Pseudocode → Python, HTML and CSS, SQL and databases or PHP and databases), each attempt is saved as a row in the **Scores** tab:

| resource | What counts as one attempt | score / max |
| --- | --- | --- |
| `twos` | A full round of questions, when the final score shows | Rows right first time / rows asked (3 per question) |
| `floatingpoint` | A full round of questions, when the final score shows | Sections right first time / sections asked (3 per question) |
| `p2pc`, `htmlcss`, `sql`, `php` | A finished stage | Questions right first time / questions in the stage; `detail` says which stage, and the level for `p2pc`, `htmlcss` and `sql` |

Before the new version, `p2pc` saved a row for each press of *Check Solution*, scored by lines right. Those rows are kept.
Rows for `sql` with no level in `detail` are from when it only had Advanced Higher.

`item`, `unit` and `step` say which lesson item the page was opened from, so the same practice page
in two units is kept apart. Every attempt gets its own row, so you can see improvement over time;
a pivot table gives a summary, or `=MAXIFS(Scores!I:I, Scores!A:A, "amy@school.org", Scores!F:F, "twos")`
gives one student's best two's complement percentage.
The pop-up shows "✓ Score saved" once the row is in the Sheet.

Opened from the practice resources page instead (not from a lesson), the same pages save each
attempt too while the student is signed in, with `item` set to *Practice page* and `course`, `unit`
and `step` left blank. Only students in **Access** are saved. A small note at the bottom of the page
says "✓ Score saved", or asks the student to sign in on *My courses* if they aren't. When a student
isn't signed in, the practice resources page and each practice page show a banner at the top
saying their practice won't be recorded, with a link to sign in. The score is worked out in the
student's browser, so treat it as a record of practice rather than a secure test mark.

When you change `Code.gs` or `Rules` later (for example after this site gets a new feature such as badges),
copy both files in again (replace the whole contents of each), run *CSTeach → Set up sheets* again (it adds
any new columns without touching your data), then use *Deploy → Manage deployments → Edit →
New version* so the same URL keeps working.

## Practice use

*Practice use* on the dashboard and in the teachers' sidebar (`courses/admin/practice.html`) shows how popular each practice
resource is, how many of the rounds or stages started are finished, whether students said it helped, and the questions
fewest get right first time. It counts everyone, signed in or not, except signed-in administrators. Add `?demo` to see it with made-up numbers.

- **What is saved:** the script adds to the **PracticeCounts** tab, which it makes the first time. There is one row a week for each
  resource, level, stage and question, with totals only. No name, email or sign-in is sent, nothing is kept in the student's browser, and
  the tab can't show who did what. As with any website, the request goes through Google, but the script isn't told where it came from.
- **What the counts mean:** `opens` is times a page was opened (not refreshed), not how many people. `starts` is the first answer to
  the first question of a round or stage, and `finishes` the end of it. `answered` and `right_first` are first answers, and those that were right.
  For Two's complement and Floating point, which make up their questions, `question` is the part of the answer (step 1 to 3, or sign,
  mantissa, exponent). For Bitmap Graphics, a start is the first change to the picture and a finish the first download.
- **What isn't counted:** administrators who are signed in, pages on `localhost`, and anything on other sites. For those resources
  `opens` is clicks on the menu.
- **Treat it as a guide.** The practice resources need no sign-in, so neither do the counts, and someone could send false ones. The script only
  accepts resources, levels and stages it knows, and small numbers. Some counts are lost when a browser closes suddenly.
- **If you add, remove or reorder questions**, old counts stay with the question's number. Put new questions at the end of a
  stage, or delete that stage's rows in PracticeCounts to start again.
- **A new resource** needs adding to `PRACTICE_TOOLS` in `courses/vle-rules.js`, and `counts.js` on its page (`assets/js/counts.js` says how).

## Speed with a whole school

The script keeps saved copies of the sheet in Google's script cache, so most clicks
don't read the sheet at all:

- **Sign-in** is checked with Google once. After that the browser uses a session token the
  script signs itself, so no click asks Google again (see *Staying signed in* below).
- **Access, Lessons, Checks, Links and Holidays** are saved for up to 10 minutes.
- **Each student's own Progress and Activity**, and how many scores they have for each day, are saved for up to 6 hours and kept up to
  date as the student works. When the copies are missing (the first click after a change),
  one request reads those tabs and saves a copy for every student in Access at once.
- **Opening an item** shows ✓ straight away on the student's page; the sheet catches up
  in the background, and *I've finished this step* waits for those saves first.
- **The admin dashboard** always reads Progress and Activity fresh, but goes through them once.

When you **edit the sheet by hand**, the script notices (the `onEdit` function) and forgets
the copies of that tab, so the change shows on the student's next click. Some changes
don't count as edits, for example *File → Import* or another script writing to the sheet.
After those, choose *CSTeach → Refresh site data now* (or wait 10 minutes for Lessons,
Access and Checks).

Tested with 264 students (15 Higher, 9 Advanced Higher, 80 National 5, 160 BGE), 8 units of
6 steps each, and about 46,000 Activity rows (most of a year): after the first click,
loading a course or saving a click reads no tabs and makes no sign-in check, and the
admin dashboard's own work fell from about 24 seconds to under half a second.

Limits to know about:

- A free `@gmail.com` account can make 20,000 sign-in checks a day and run 30 requests
  at once. With the cache that is plenty; a school Google Workspace account has higher limits.
- Saving is one request at a time (so a step is never saved twice). Each save is short,
  and a student waits at most 30 seconds before being asked to try again.
- If the Activity tab ever gets very large (well over 100,000 rows), copy old rows to
  another spreadsheet, or use one spreadsheet and script per year group.

## Registered people only

The courses, lessons, *My courses*, *Study* and teacher pages need a sign-in. The **practice resources are open
to everyone**: the menu on the site's front page and the tools it lists on this site. Without a sign-in they
work the same, but scores aren't saved, and a banner says so.

A person is **registered** if their Google email is in the
**Access** tab with a course, or in the **Admins** tab. Anyone else is sent to `sign-in.html`, which has
the Google button and links to <https://www.csteach.uk/> and the practice resources. Someone who signs in but isn't registered is told
so, and can use a course code there, which registers them. After signing in, students start on *My courses*,
their dashboard, unless they had opened a link to a particular page, such as a lesson or *Notifications*. Students
who are still signed in also start there when they open the site's address. Teachers go on to the page they were opening. *Try the demo* and `?demo` pages also need a registered sign-in.

- **To register someone**, add them to **Access** or **Admins**, or give them a course code.
- **To remove someone**, delete all their rows in those tabs. The site checks again once an hour, when they
  open a page, so they lose the pages within about an hour of using it. The script refuses them course data straight away.
- The answer is kept in the browser with the sign-in, so pages open without waiting for the sheet.
- Pages on your own computer (`localhost`) aren't limited, because Google sign-in isn't set up there.

It works with an older copy of the script, but the check is quicker once `Code.gs` and `Rules.gs` are up to date.

**New pages** need `<script src="…/assets/js/gate.js"></script>` in the `<head>`, before the title.
`node apps-script/test.js` fails if a page doesn't have it. To open a page to everyone, such as a new practice
tool, also put `data-open-page` on its `<html>` tag and add it to the list of open pages in that test.

## Staying signed in

A Google sign-in only lasts an hour. So the first time the script sees one, it sends the
browser its own **session token**, which keeps the student signed in on every course and
practice page for **7 days** (`SESSION_DAYS` at the top of Code.gs). The token holds the
student's email and name and is signed with a secret the script makes and keeps in its
Script Properties (`SESSION_SECRET`), so it can't be changed or made up by anyone else.
*Sign out*, in the menu that opens from your name at the bottom of the sidebar, forgets it. To sign everyone out at once, delete `SESSION_SECRET` in
*Project Settings → Script Properties*; the script makes a new one.

If a sign-in still runs out while a page is open (for example a tab left open for a week),
the page says so as soon as the student comes back to it. A practice score finished at that
moment isn't lost: it is kept in the tab and saved once the student signs in again.

## What is and isn't locked

- The limit to registered people hides the site's pages. GitHub Pages can't check who is asking for a file,
  so someone who knows a file's exact address (such as `courses/data/higher.json`), or who looks in this public
  repository, can still read the notes, questions and lesson links. Someone who knows how to use a browser's
  developer tools can also get past the sign-in page.
- Student names, progress and marks are really locked: they are only in the Google Sheet, and the script checks
  the sign-in on every request.
- The lesson list and links in the **Lessons** sheet are only sent to signed-in students,
  and links for steps they haven't reached are never sent.
- The course overview (`courses/course.html`) shows every registered person every link from
  `courses/data/higher.json`. If students shouldn't see lessons early, remove the links
  from that file or stop linking to the overview.
- Google Slides, videos and pages on other sites (such as the SQL Simulator) are still reachable by
  anyone who has their address. Locking is about the order students work in, not secrecy.

## Making the lessons CSV again

If you change `courses/data/higher.json`:

```
node apps-script/lessons-csv.js courses/data/higher.json > apps-script/higher-lessons.csv
node apps-script/lessons-csv.js courses/data/ah.json > apps-script/ah-lessons.csv
node apps-script/lessons-csv.js courses/data/n5.json > apps-script/n5-lessons.csv
node apps-script/test.js
```
