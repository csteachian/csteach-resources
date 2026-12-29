// Checks engine.js and every question in questions.json. It needs a browser to draw the pages, so open
// test.html to run it (through a web server: see "Running it" in README.md).
(async function () {
  const { mark, fillBlanks, joined, readHtml, readCss, testsOf } = window.webEngine;
  const problems = [];
  const check = (ok, text) => { if (!ok) problems.push(text); };

  /* Mistakes in the code: what is said, on which line, and the tip */
  const html = (code, message, line, tip = /(?:)/) => {
    const { error } = readHtml(code);
    check(error && message.test(error.message) && error.line === line && tip.test(error.tip), `${code}\n  gave ${JSON.stringify(error)}`);
  };
  html('<p>One\n<h1>Two</h1>', /isn't closed before the <h1>/, 1);
  html('<ul>\n<li>One\n<li>Two</li>\n</ul>', /isn't directly inside a <ul> or <ol>/, 3);
  html('<b><i>One</b></i>', /<i> isn't closed before the <\/b>/, 1);
  html('<h1>One</h1>\n<p>Two', /never closed/, 2, /<\/p>/);
  html('One</p>', /no <p> to close/, 1);
  html('<img src="a.jpg" alt="A>\n<p class="b">x</p>', /quote is missing after alt/, 1);
  html('<a href="a.html>A</a>', /quote is missing/, 1);
  html('<p\n<b>x</b>', /has no > at the end/, 1);
  html('<image src="a.jpg">', /no <image> tag/, 1, /<img>/);
  html('<a href=“a.html”>A</a>', /curly/, 1);
  html('<p id="a">1</p>\n<p id="a">2</p>', /Two elements have the id/, 2);
  html('< p>x</p>', /space after a </, 1);
  html('<br></br>', /doesn't have a closing tag/, 1);
  html('<p style="colour: red">x</p>', /no CSS property called colour/, 1, /color/);
  ['5 < 6 & 7 > 6', '<!-- <p> --><p>x</p>', '<br/><input type=text required>', '<!DOCTYPE html>\n<HTML><Body><P>x</P></Body></HTML>', '<textarea><p></textarea>', '<table><tbody><tr><td>1</td></tr></tbody></table>', '<a href="https://a.uk/?a=1/2">x</a>']
    .forEach(code => check(!readHtml(code).error, `${code}\n  gave ${JSON.stringify(readHtml(code).error)}`));

  const css = (code, message, line, tip = /(?:)/) => {
    const { error } = readCss(code);
    check(error && message.test(error.message) && error.line === line && tip.test(error.tip), `${code}\n  gave ${JSON.stringify(error)}`);
  };
  css('p {\n  color: red\n  font-size: 2px;\n}', /no semicolon after the color/, 2);
  css('p {\n  colour: red;\n}', /no CSS property called colour/, 2, /color/);
  css('p {\n  font-size: 20;\n}', /20 isn't a value/, 2, /unit/);
  css('p { text-align: centre; }', /centre isn't a value/, 1, /American/);
  css('p {\n  color: red;', /has no }/, 1, /^$/);
  css('p {\n color: red;\nh1 {\n color: blue;\n}', /rule for p has no }/, 1, /^$/);
  css('p\n  color: red;\n}', /no { after p/, 1);
  css('<p> { color: red; }', /isn't a selector/, 1, /< >/);
  css('p { color: red; }\n}', /no { to close/, 2, /^$/);
  css('p { color red; }', /no colon/, 1);
  css('@media screen (max-width: 600px) { p { color: red; } }', /isn't a media query/, 1);
  css('@media screen and max-width: 600px { p { color: red; } }', /isn't a media query/, 1);
  css('@media print { p { color: red; }', /@media has no }/, 1);
  ['p{color:red}', '/* a { */ h1, .b > a:hover{margin:0 auto;font-family:"Arial",sans-serif}', '@media only screen and (max-width:600px){p{width:50%;}}\n#a{color:#FFF}']
    .forEach(code => check(!readCss(code).error, `${code}\n  gave ${JSON.stringify(readCss(code).error)}`));

  /* Every question */
  const data = await loadJSON('questions.json');
  let checked = 0;
  for (const level of data.levels) {
    const say = (q, ok, text) => check(ok, `${level.label}: ${q.skill}: ${text}`);
    const works = (q, solution) => {
      const r = mark(Object.assign({}, q, { solution }), solution);
      say(q, r.right, `the model answer is marked wrong. ${r.reason}`);
      say(q, q.steps.length > 1, 'needs steps');
      say(q, testsOf(q).length === 1 || testsOf(q).every(test => test.name), 'every test needs a name for its button');
      checked++;
    };
    level.choose.forEach(q => {
      const code = joined(q.code);
      say(q, new Set(q.options).size === 4 && q.hints.length === 2, 'needs four different options and two hints');
      if (q.predict) { works(q, code); return; }
      say(q, code.split('____').length === 2, 'needs one gap');
      const solution = fillBlanks(code, [q.options[0]]);
      works(q, solution);
      q.options.slice(1).forEach(option => say(q, !mark(Object.assign({}, q, { solution }), fillBlanks(code, [option])).right, `${option} also works`));
    });
    level.blanks.forEach(q => {
      const code = joined(q.code);
      say(q, code.split('____').length - 1 === q.blanks.length && q.blanks.every(b => b.hint), 'needs a blank with a hint for each ____');
      const model = q.blanks.map(b => b.answers[0]);
      const solution = fillBlanks(code, model);
      works(q, solution);
      q.blanks.forEach((blank, i) => {
        const right = value => mark(Object.assign({}, q, { solution }), fillBlanks(code, model.map((m, j) => (j === i ? value : m)))).right;
        blank.answers.forEach(value => say(q, right(value), `${value} doesn't work in blank ${i + 1}`));
        say(q, !right('wrong'), `blank ${i + 1} is never checked`);
      });
    });
    level.write.forEach(q => {
      works(q, joined(q.solution));
      say(q, q.hints.length === 2, 'needs two hints');
      say(q, !mark(q, '').right, 'an empty box is right');
      // Leaving out any one line of CSS, or any one tag, has to matter.
      if (q.lang === 'css') {
        q.solution.forEach((line, i) => {
          if (/:.*;$/.test(line)) say(q, !mark(q, joined(q.solution.filter((_, j) => j !== i))).right, `"${line.trim()}" isn't needed`);
        });
      }
    });
  }

  /* Other ways of answering, by level and question number */
  const question = (level, i) => data.levels.find(l => l.id === level).write[i];
  const right = (level, i, code) => { const r = mark(question(level, i), code); check(r.right, `${question(level, i).skill}: ${code}\n  ${r.reason}`); };
  const wrong = (level, i, code, reason) => { const r = mark(question(level, i), code); check(!r.right && reason.test(r.reason), `${question(level, i).skill}: ${code}\n  ${r.right ? 'is right' : r.reason}`); };
  right('n5', 0, '<!DOCTYPE html><html><head><title>x</title></head><body><H1>Bute cycle hire</H1>\n\n<p>Hire a bike by the hour\nor for the day.</p><h2 id="a">Opening times</h2><p>We are open from 9 am to 5 pm .</p></body></html>');
  right('n5', 2, "<div class='x' id='puffins'><h2>Puffins</h2><br><img alt='Bird' src='./puffin.jpg' width=100><p>They nest in burrows.</p></div>".replace(' width=100', ''));
  right('n5', 3, '.date{font-size:14px;color:#808080}\nbody{background:ivory;font-family:Arial, sans-serif}\nh1{text-align:center;color:rgb(128,0,128)}');
  right('n5', 3, 'body { background-color: ivory; font-family: Arial; }\nh1 { color: purple; text-align: center; }\n.date { color: gray; }\n.date { font-size: 14px; }');
  right('higher', 1, 'h1,h2{color:teal}\nfooter > p, footer p{font-size:12px}');
  right('higher', 2, 'img { margin-top: 10px; margin-right: 10px; margin-bottom: 10px; margin-left: 10px; float: left; }\nfooter { clear: both; }');
  right('higher', 3, '<form>\n<label for="e">Email:</label> <input name="email" id="e" required="required"><br>\n<label>Age: <input max="99" min="16" type="number" name="age"></label><br>\n<button type="submit">Join</button>\n</form>');
  right('higher', 4, 'nav ul { list-style-type: none; }\nnav li { float: left; width: 100px; text-align: center; }\nnav a:hover { color: red; }');
  right('ah', 0, '<table border="1"><thead><tr><th>Island</th><th>Population</th></tr></thead><tbody><tr><td>Arran</td><td>4600</td></tr><tr><td>Iona</td><td>170</td></tr></tbody></table>');
  right('ah', 1, '@media (min-width: 601px) { #small { display: none; } }\n@media (max-width: 600px) { #large { display: none; } }');
  right('ah', 3, 'img { width: 200px; }\n@media print { nav { display: none; } img { display: none; } h1 { font-size: 30px; } }');
  right('ah', 4, '<form method="POST" action="review.php"><table border="1"><tr><td>Title</td><td><input name="title"></td></tr><tr><td>Review</td><td><textarea rows="5" cols="20" name="review">\n</textarea></td></tr><tr><td> </td><td><input type="submit" value="Post it"></td></tr></table></form>');

  wrong('n5', 0, '<h1>Bute Cycle Hire</h1><p>Hire a bike by the hour or for the day.</p><h3>Opening times</h3><p>We are open from 9 am to 5 pm.</p>', /<h3> isn't the right tag after the <p>/);
  wrong('n5', 1, '<h2>Clubs</h2><ul><li><a href="chess">Chess</a></li><li><a href="drama.html">Drama</a></li></ul>', /The href in your <a>/);
  wrong('n5', 2, '<div id="puffins"><h2>Puffins</h2><img src="puffin.jpg"><p>They nest in burrows.</p></div>', /missing from your <img>/);
  wrong('n5', 3, 'body { background-color: ivory; font-family: Arial; }\nh1 { color: purple; text-align: center; }\n#date { color: gray; font-size: 14px; }', /#date doesn't match anything/);
  wrong('n5', 3, 'body { background-color: ivory; }\np, h1, h2 { font-family: Arial; }\nh1 { color: purple; text-align: center; }\n.date { color: gray; font-size: 14px; }', /font of the page/);
  wrong('n5', 4, '<h1 style="color:darkgreen">Highland Games</h1><p style="font-size:20px">Tossing the caber starts at noon.</p>', /every page needs/);
  wrong('higher', 1, 'h1 { color: teal; }\nh2 { color: teal; }\nfooter p { font-size: 12px; }', /Group the selectors/);
  wrong('higher', 1, 'h1, h2 { color: teal; }\nfooter { font-size: 12px; }', /./);
  wrong('higher', 3, '<form>Email: <input type="text" name="email">Age: <input type="number" name="age" min="16" max="99"><input type="submit" value="Join"></form>', /missing from your <input>/);
  wrong('higher', 4, 'ul { list-style-type: none; }\nnav li { float: left; width: 100px; text-align: center; }\nnav a:hover { color: red; }', /list style/);
  wrong('higher', 4, 'nav ul { list-style-type: none; }\nnav li { float: left; width: 100px; text-align: center; }\nnav a { color: red; }', /text colour of the <a>/);
  wrong('ah', 1, '@media screen and (max-width: 600px) { #small { display: block; } #large { display: none; } }\n#small { display: none; }', /When the page is 600 pixels wide/);
  wrong('ah', 2, '<form action="order.php">Size: <select name="size"><option>Small</option><option>Large</option></select><input type="submit" value="Order"></form>', /value in your <option>/);

  const summary = problems.length ? `${problems.length} problem${problems.length > 1 ? 's' : ''} found.` : `The marking works, and all ${checked} questions can be answered.`;
  document.getElementById('summary').textContent = summary;
  problems.forEach(text => { const li = document.createElement('li'); li.textContent = text; document.getElementById('problems').append(li); });
  document.title = problems.length ? '✗ Problems found' : '✓ All working';
})();
