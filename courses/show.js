// "Show what you know": at the start of a unit, a student who knows some of it already answers
// questions one step at a time. The course sheet marks them (showAnswer in vle-rules.js) and unlocks
// the unit up to and including the last step they get right. Uses the question boxes from quiz.js.

/** The box at the top of a unit that starts it. show is the unit's show from courseView. */
function showBox(show, onStart) {
  const box = el('section', 'show-box');
  const text = el('div', 'show-box-text');
  text.append(el('h3', null, '💡 Show what you know'),
    el('p', null, show.started
      ? `You have shown you know the steps so far. Carry on from step ${show.step} to unlock more.`
      : 'Know some of this unit already? Answer questions one step at a time. Each step you get right is unlocked, so you can skip it.'),
    el('p', 'show-box-note', 'It ends at your first wrong answer, and you get one go in each unit.'));
  const button = el('button', 'btn btn-primary', show.started ? 'Carry on' : 'Start');
  button.type = 'button';
  button.addEventListener('click', onStart);
  box.append(text, button);
  return box;
}

/**
 * Asks about one step after another in the viewer, until a wrong answer or nothing is left to ask.
 * submit({ step, answers } or { step, stop: true }) resolves to { show, next, start } where show is how
 * they did, next is the unit's new show (or null) and start is the step they are now on (or null when
 * the whole unit is unlocked); or to { error }.
 */
function openShow(unitTitle, first, submit) {
  const form = el('form', 'quiz');
  form.noValidate = true;
  openViewer(`Show what you know · ${unitTitle}`, form, '');

  const stepName = s => `step ${s.step}${s.focus ? ': ' + s.focus : ''}`;

  function ask(show, praise) {
    form.innerHTML = '';
    const boxes = show.questions.map((q, i) => quizQuestionBox(q, i, show.questions.length));
    const heading = el('h3', 'show-step', `Step ${show.step}${show.focus ? ' · ' + show.focus : ''}`);
    heading.tabIndex = -1;
    const status = el('p', 'quiz-status');
    status.setAttribute('role', 'status');
    const stop = el('button', 'btn btn-secondary', "I don't know this yet");
    stop.type = 'button';
    const check = el('button', 'btn btn-primary', 'Check my answers');
    check.type = 'submit';
    const bar = el('div', 'quiz-bar');
    bar.append(status, stop, check);
    if (praise) form.appendChild(el('p', 'show-praise', praise));
    form.append(heading, ...boxes.map(b => b.node), bar);
    form.scrollTop = 0;
    heading.focus();

    const say = (text, cls) => { status.textContent = text; status.className = 'quiz-status' + (cls ? ' ' + cls : ''); };
    const send = async body => {
      check.disabled = stop.disabled = true;
      boxes.forEach(b => b.lock(true));
      say(body.stop ? 'Saving…' : 'Checking your answers…');
      const result = await submit(Object.assign({ step: show.step }, body));
      if (!result || !result.show) {
        check.disabled = stop.disabled = false;
        boxes.forEach(b => b.lock(false));
        say((result && result.error) || 'Your answers could not be checked. Check your internet connection and try again.', 'bad');
        return;
      }
      if (result.show.passed && result.next) { ask(result.next, `✓ Right. Step ${show.step} is unlocked.`); return; }
      finish(show, result, boxes, bar);
    };
    form.onsubmit = e => {
      e.preventDefault();
      const missing = boxes.filter(b => !b.answered());
      if (missing.length) {
        say(`Answer every question first: ${missing.length} still to do. If you're stuck, press "I don't know this yet".`, 'bad');
        missing[0].focus();
        return;
      }
      send({ answers: show.questions.map((q, i) => ({ question: q.question, answer: boxes[i].value() })) });
    };
    stop.addEventListener('click', () => send({ stop: true }));
  }

  function finish(show, result, boxes, bar) {
    form.onsubmit = e => e.preventDefault();
    result.show.results.forEach((r, i) => boxes[i].show(r));
    const end = el('div', 'show-end');
    end.tabIndex = -1;
    const start = result.start;
    if (!start) end.append(el('h3', null, '🎉 You know the whole unit'), el('p', null, 'Every step is unlocked. You can go back to any of them whenever you want.' + (result.badgeQuizzes ? ` To earn the unit’s badge, do ${result.badgeQuizzes === 1 ? 'its quiz' : `its ${result.badgeQuizzes} quizzes`} too.` : '')));
    else {
      end.append(el('h3', null, result.show.passed ? '✓ That was the last question' : 'This is a good place to start'),
        el('p', null, `Start at ${stepName(start)}.` + (result.known ? ` You can skip ${result.known === 1 ? 'the step' : `the ${result.known} steps`} before it, or look back at ${result.known === 1 ? 'it' : 'them'} any time.` : ' Work through it, then each step after it opens in turn.')));
    }
    const praise = form.querySelector('.show-praise');
    if (praise) praise.remove();
    form.prepend(end);
    const done = el('button', 'btn btn-primary', start ? `Go to step ${start.step}` : 'Back to the unit');
    done.type = 'button';
    done.addEventListener('click', () => { closeViewer(); if (result.onDone) result.onDone(); });
    bar.innerHTML = '';
    bar.appendChild(done);
    form.scrollTop = 0;
    end.focus();
  }

  ask(first);
}
