// Checks the PHP simulator and every question in questions.json. Run it after changing either:
//   node php/test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { run, runSql, normaliseOutput, fillBlanks, markCode, wholeCode, joined } = require('./engine.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'));
const db = data.database;
const CONNECT = '$conn = new mysqli("localhost", "root", "", "volcanoes");\n';
const go = (code, more) => run(CONNECT + code, Object.assign({ db }, more));
const shows = (code, expected, more) => {
  const r = go(code, more);
  assert.deepStrictEqual([r.error, r.warnings, r.output], [null, [], expected], code);
};
const stops = (code, message, more) => {
  const r = go(code, more);
  assert.ok(r.error && message.test(r.error.message), `${code}\n  gave ${JSON.stringify(r.error)}`);
  return r.error;
};
const warns = (code, message) => assert.match((go(code).warnings[0] || {}).message || '', message, code);

/* PHP */
shows('echo "a", \'$b\', 1 + 2 * 3, 7 / 2;', 'a$b73.5');
stops('echo "Total: " . "x" + 2;', /Unsupported operand types: string \+ int/); // the + goes first in PHP 8
shows('$x = 5; $x += 2; $x++; echo "x is $x"; $x .= "!"; echo $x;', 'x is 88!');
shows('for ($i = 0; $i < 3; $i++) { if ($i == 1) continue; echo $i; }', '02');
shows('$i = 0; while (true) { if ($i > 2) break; echo $i++; }', '012');
shows('$i = 0; do { echo $i; $i++; } while ($i < 2);', '01');
shows('if (0) echo 1; elseif ("") echo 2; else if (null) echo 3; else echo 4;', '4');
shows('foreach (["a" => 1, "b" => 2] as $k => $v): echo "$k=$v "; endforeach;', 'a=1 b=2 ');
shows('$a = [1, 2]; $b = $a; $b[] = 3; echo count($a), count($b);', '23');
shows('echo $_GET["none"] ?? "nothing"; echo isset($_POST["x"]) ? "y" : "n"; echo empty($zz);', 'nothingn1');
shows('$r = null; if (!$r = $conn->query("SELECT * FROM volcanoes")) echo "no"; echo $r->num_rows;', '8');
shows('?><b><?= 1 ?></b>\n<?php echo 2;', '<b>1</b>\n2');
shows('// a comment ?\n# another\n/* and\nanother */ echo 1;', '1');
warns('echo $nope;', /Undefined variable \$nope/);
warns('$r = $conn->query("SELECT * FROM volcanoes"); $row = $r->fetch_assoc(); echo $row["name"];', /Undefined array key "name"/);
warns('$r = $conn->query("SELECT * FROM volcanoes"); echo $r->numrows;', /Undefined property/);
assert.strictEqual(stops('echo 1;\necho 2\necho 3;', /expecting ";"/).line, 3, 'the line the ; is missing from');
stops('echo "abc;', /no closing/);
stops('if (true) { echo 1;', /never closed/);
stops('echo “hi”;', /unexpected “/);
stops('while (true) { $x = 1; }', /too long/);
stops('while (true) { echo "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"; }', /too long/);
stops('conn = 5;', /unexpected "="/);
stops('break;', /not in the/);
stops('$conn->close(); $conn->query("SELECT * FROM volcanoes");', /already closed/);
stops('mysqli_query("SELECT * FROM volcanoes", $conn);', /must be of type mysqli, string given/);
stops('$conn->query("DELETE FROM volcanoes");', /read-only/);
stops('constructor();', /undefined function/);
stops('$conn->constructor();', /undefined method/);
assert.match(run('$c = new mysqli("localhost", "root", "secret", "volcanoes"); echo $c->connect_error;', { db }).output, /Access denied/);
shows('$c = mysqli_connect("localhost", "root", "", "volcanoes"); if (!$c) die("no: " . mysqli_connect_error()); echo "yes";', 'yes');
assert.strictEqual(run('$c = mysqli_connect("localhost", "root", "", "volcanoes"); if (!$c) die("no: " . mysqli_connect_error()); echo "yes";', { db, connectionFails: true }).output, 'no: Connection refused');
{
  const r = go('$r = $conn->query("SELECT Name FROM volcanoes ORDER BY Name LIMIT 2");\nwhile ($row = $r->fetch_assoc()) {\n  echo $row["Name"];\n}');
  assert.deepStrictEqual(r.trace.map(t => [t.line, t.row]), [[1, null], [2, null], [3, 2], [4, 2], [3, 5], [4, 5], [3, null]], 'which row each step is on');
}

/* SQL */
const names = sql => runSql(sql, db).rows.map(r => r.values.join('/')).join(' ');
assert.strictEqual(names("SELECT Name FROM volcanoes WHERE Country = 'japan'"), 'Fuji Sakurajima', 'MySQL ignores capitals in text');
assert.strictEqual(names("SELECT name FROM Volcanoes WHERE Name LIKE '%a_' AND NOT Country IN ('Japan', 'Mexico');"), '');
assert.strictEqual(names("SELECT Name FROM volcanoes WHERE Name LIKE 's%' ORDER BY Height DESC"), 'Sakurajima Stromboli');
assert.strictEqual(names('SELECT Name FROM volcanoes WHERE Height BETWEEN 1000 AND 1500 ORDER BY Country, Name'), 'Hekla Vesuvius Sakurajima');
assert.strictEqual(names("SELECT v FROM volcanoes".replace('v ', 'Volcano_ID AS v ') + ' ORDER BY v DESC LIMIT 2, 1'), '6');
assert.strictEqual(names("SELECT Name FROM volcanoes WHERE Country = 'Italy' OR Country = 'Japan' AND Height > 3000"), 'Vesuvius Fuji Stromboli');
assert.strictEqual(names('SELECT COUNT(*), MAX(Height), MIN(volcanoes.Height) FROM volcanoes'), '8/5895/924');
assert.throws(() => runSql('SELECT Nam FROM volcanoes', db), /Unknown column 'Nam' in 'field list'/);
assert.throws(() => runSql('SELECT * FROM volcanoes WHERE Country = Japan', db), /Unknown column 'Japan' in 'where clause'/);
assert.throws(() => runSql('SELECT * FROM volcano', db), /doesn't exist/);
['SELECT FROM volcanoes', 'SELECT * volcanoes', 'SELECT * FROM volcanoes WHERE', "SELECT * FROM volcanoes WHERE Country = 'x", 'SELCT * FROM volcanoes', 'SELECT * FROM volcanoes ORDER Name']
  .forEach(sql => assert.throws(() => runSql(sql, db), /error in your SQL syntax/, sql));

/* Every question */
const mark = (q, answer) => markCode(q, answer, db, data.otherRows);
let checked = 0;
const [choose, blanks, write] = ['choose', 'blanks', 'write'].map(id => data.stages.find(s => s.id === id).questions);

choose.forEach(q => {
  const code = joined(q.code);
  assert.strictEqual(new Set(q.options).size, 4, q.skill);
  assert.ok(q.hints.length === 2 && q.steps.length, q.skill);
  const options = Object.assign({ db }, (q.tests || [{}])[0]);
  const page = option => run(wholeCode(q, fillBlanks(code, [option])), options);
  if (q.predict) {
    const { output, error } = run(wholeCode(q, code), options);
    assert.deepStrictEqual([error, output], [null, q.options[0]], q.skill);
  } else {
    const solved = Object.assign({}, q, { solution: fillBlanks(code, [q.options[0]]) });
    q.options.forEach((option, i) => {
      const r = mark(solved, fillBlanks(code, [option]));
      assert.strictEqual(r.right, i === 0, `${q.skill}: ${option} ${r.reason}`);
      assert.ok(i || !page(option).error, option);
    });
  }
  checked++;
});

blanks.forEach(q => {
  const code = joined(q.code);
  assert.strictEqual(code.split('____').length - 1, q.blanks.length, q.skill);
  assert.ok(q.steps.length && q.blanks.every(b => b.hint), q.skill);
  const model = q.blanks.map(b => b.answers[0]);
  const solved = Object.assign({}, q, { solution: fillBlanks(code, model) });
  q.blanks.forEach((blank, i) => {
    blank.answers.forEach(answer => {
      const r = mark(solved, fillBlanks(code, model.map((m, j) => (j === i ? answer : m))));
      assert.ok(r.right, `${q.skill}: ${answer} ${r.reason}`);
    });
    const r = mark(solved, fillBlanks(code, model.map((m, j) => (j === i ? 'wrong' : m))));
    assert.ok(!r.right, `${q.skill}: blank ${i + 1} is never checked`);
  });
  checked++;
});

write.forEach(q => {
  const right = mark(q, joined(q.solution));
  assert.ok(right.right, `${q.skill}: ${right.reason}`);
  assert.ok(q.hints.length === 2 && q.steps.length, q.skill);
  assert.ok(!mark(q, '').right, `${q.skill}: an empty box`);
  const typedIn = mark(q, `echo '${run(wholeCode(q, joined(q.solution)), Object.assign({ db }, (q.tests || [{}])[0])).output}';`);
  assert.ok(!typedIn.right, `${q.skill}: the answer typed in`);
  checked++;
});

/* Other ways of answering that should also be right */
const accepted = [
  [0, '<?php\necho mysqli_num_rows(mysqli_query($conn, "select Name from volcanoes")) . " records in the database.";\n?>'],
  [0, '$r = $conn->query("SELECT COUNT(*) AS total FROM volcanoes"); $row = $r->fetch_assoc(); echo "{$row[\'total\']} records in the database.<br>";'],
  [1, '$result = mysqli_query($conn, "SELECT Name, Country FROM volcanoes");\nwhile ($row = mysqli_fetch_array($result, MYSQLI_NUM)) echo "$row[0] - $row[1]<br />\n";'],
  [1, 'foreach ($conn->query("SELECT * FROM volcanoes") as $v) { echo $v["Name"], " - ", $v["Country"], "<br>"; }'],
  [2, '$r = $conn->query("SELECT * FROM volcanoes ORDER BY Height DESC"); while ($row = $r->fetch_assoc()) { if ($row["Height"] > 3000) { echo $row["Name"] . ": " . $row["Height"] . " m<br>"; } }'],
  [3, '$sql = "SELECT * FROM volcanoes WHERE Country LIKE \'" . $_POST[\'country\'] . "\'"; $r = $conn->query($sql); if ($r->num_rows == 0) die("No volcanoes found"); while ($row = $r->fetch_assoc()) { echo $row["Name"] . "<br>"; } $conn->close();'],
  [4, '$r = $conn->query("SELECT * FROM volcanoes"); ?>\n<table border="1">\n<tr><th>Name</th><th>Country</th></tr>\n<?php while ($row = $r->fetch_assoc()): ?>\n<tr><td><?= $row["Name"] ?></td><td><?= $row["Country"] ?></td></tr>\n<?php endwhile; ?>\n</table>'],
  [5, '$c = mysqli_connect("localhost", "root", "", "volcanoes") or die("Connection failed: " . mysqli_connect_error()); $r = mysqli_query($c, "SELECT Name FROM volcanoes"); for ($i = 0; $i < mysqli_num_rows($r); $i++) { $row = mysqli_fetch_row($r); echo $row[0] . "<br>"; } mysqli_close($c);']
];
accepted.forEach(([i, code]) => { const r = mark(write[i], code); assert.ok(r.right, `${write[i].skill}: ${code}\n  ${r.reason}`); });

const rejected = [
  [1, 'echo "Vesuvius - Italy<br>";', /isn't what was asked/],
  [3, '$r = $conn->query("SELECT * FROM volcanoes WHERE Country = \'Italy\'"); while ($row = $r->fetch_assoc()) { echo $row["Name"] . "<br>"; }', /the form sends Japan/],
  [3, '$c = $_POST["country"]; $r = $conn->query("SELECT * FROM volcanoes WHERE Country = $c");', /Unknown column 'Italy'/],
  [5, joined(write[5].solution).replace('$conn->close();', ''), /close the connection/],
  [5, joined(write[5].solution).replace(/if \(.*?\n}\n/s, ''), /when the connection fails/],
  [0, '\n\n$result = $conn->qury("SELECT * FROM volcanoes");', /^Line 3: .*undefined method mysqli::qury/]
];
rejected.forEach(([i, code, reason]) => { const r = mark(write[i], code); assert.ok(!r.right); assert.match(r.reason, reason); });

assert.strictEqual(normaliseOutput('<TABLE border=1>\n <tr> <td>A  b</td></tr></TABLE><br />'), '<table><tr><td>a b</td></tr></table>');

console.log(`The PHP simulator works, and all ${checked} questions can be answered.`);
