// Checks the SQL simulator and every question in questions.json. Run it after changing either:
//   node sql/test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { run, show, dictionary, fillBlanks, markCode, joined } = require('./engine.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'));
const go = sql => run(sql, { setup: joined(data.setup), rows: data.rows });
const gives = (sql, expected) => {
  const r = go(sql);
  assert.strictEqual(r.error, null, `${sql}\n  ${r.error && r.error.message}`);
  assert.strictEqual(r.outputs.filter(o => o.columns).pop().rows.map(row => row.map(show).join('/')).join(' | '), expected, sql);
};
const stops = (sql, message, line) => {
  const { error } = go(sql);
  assert.ok(error && message.test(`${error.message} ${error.tip}`), `${sql}\n  gave ${JSON.stringify(error)}`);
  if (line) assert.strictEqual(error.line, line, sql);
};

/* SELECT. These answers were checked against MySQL 8. */
gives("SELECT hotelName FROM hotel WHERE mealplan = 'half board'", 'Mountain View | Rainbow Quay');
gives("SELECT hotelName FROM Hotel WHERE hotelName LIKE 'pine\\_%' OR hotelName LIKE '_e%y'", '');
gives("SELECT hotelName FROM Hotel WHERE hotelName LIKE '%y'", 'Rainbow Quay');
gives('SELECT resortName, COUNT(hotelRef) AS n FROM Resort LEFT JOIN Hotel ON Resort.resortID = Hotel.resortID GROUP BY Resort.resortID HAVING n <> 1 ORDER BY n DESC, resortName', 'Edinburgh/3 | Aviemore/2 | Oban/2 | Nairn/0 | Stirling/0');
gives('SELECT resortName, hotelName FROM Resort INNER JOIN Hotel USING (resortID) ORDER BY hotelName LIMIT 2, 3', 'Largs/Ferry Lights | Edinburgh/Festival House | Oban/Harbour Inn');
gives('SELECT Booking.hotelRef, hotelName, COUNT(*) FROM Booking, Hotel WHERE Booking.hotelRef = Hotel.hotelRef GROUP BY Booking.hotelRef HAVING COUNT(*) > 1 ORDER BY 1', 'AV01/Mountain View/2 | ED02/Festival House/2 | OB01/Harbour Inn/2');
gives('SELECT hotelRef, SUM(numberNights) FROM Booking GROUP BY hotelRef HAVING SUM(numberNights) >= ALL (SELECT SUM(numberNights) FROM Booking GROUP BY hotelRef)', 'AV01/10');
gives('SELECT hotelName FROM Hotel h WHERE pricePersonNight > (SELECT AVG(pricePersonNight) FROM Hotel WHERE resortID = h.resortID) ORDER BY hotelName', 'Castle Court | Festival House | Harbour Inn | Mountain View');
gives('SELECT NULL = NULL, NULL IS NULL, 1 IN (2, NULL), 1 OR NULL, 0 AND NULL, 7 / 2, 2 + 3 * 4', 'NULL/1/NULL/1/0/3.5/14');
gives("SELECT COUNT(*), SUM(numberNights) FROM Booking WHERE hotelRef = 'none'", '0/NULL');
gives('SELECT hotelName FROM Hotel WHERE pricePersonNight < ANY (SELECT pricePersonNight FROM Hotel WHERE starRating = 9)', '');
stops('SELECT hotelName FROM Hotel WHERE COUNT(*) > 1', /Invalid use of group function.*HAVING/);
stops('SELECT hotelName, COUNT(*) FROM Hotel GROUP BY resortID', /'hotelName' isn't in GROUP BY/);
stops('SELECT hotelName FROM Hotel WHERE pricePersonNight = (SELECT pricePersonNight FROM Hotel)', /more than 1 row.*IN or ANY/);
stops('SELECT hotelName FROM Hotel WHERE hotelRef IN (SELECT * FROM Booking)', /Operand should contain 1 column/);
stops('SELECT *\nFROM Hotel\nWHERE hotelName = Pine', /Unknown column 'Pine' in 'where clause'.*quotes/, 3);
stops('SELECT resortID FROM Hotel GROUP BY resortID WHERE resortID = 1', /WHERE can't come after GROUP BY/);
stops('SELECT hotelRef FROM Hotel, Booking', /ambiguous/);
stops('SELECT * FROM Hotels', /doesn't exist The tables are Resort, Hotel, Customer, Booking/);
stops('SELECT * FROM Hotel WHERE', /missing at the end/);
stops("SELECT * FROM Hotel WHERE hotelName = 'x", /never closed/);
stops('SELECT * FROM Hotel WHERE hotelName = ‘x’', /curly quote/);
stops('SELCT * FROM Hotel', /first word/);
stops('UPDATE Hotel SET starRating = 1', /doesn't do UPDATE/);
stops('SELECT * FROM Booking a, Booking b, Booking c, Booking d, Booking e, Booking f', /too long/);

/* CREATE, DROP and constraints */
gives("CREATE TABLE A (x INT AUTO_INCREMENT PRIMARY KEY, y VARCHAR(3) NOT NULL); INSERT INTO A (y) VALUES ('a'), ('b'); INSERT INTO A VALUES (9, 'c'); INSERT INTO A (y) VALUES ('d'); SELECT * FROM A", '1/a | 2/b | 9/c | 10/d');
gives("CREATE TABLE A (d DATE, t TIME, f FLOAT); INSERT INTO A VALUES ('2027-2-28', '09:30', 9.5); SELECT * FROM A", '2027-02-28/09:30:00/9.5');
gives('CREATE DATABASE other; USE other; CREATE TABLE T (x INT); INSERT INTO T VALUES (3); SELECT * FROM T', '3');
gives("DELETE FROM Hotel WHERE hotelRef = 'LA01'; SELECT COUNT(*) FROM Hotel", '8');
[
  ['CREATE TABLE A (x INT AUTO_INCREMENT)', /must be defined as a key/], ['CREATE TABLE A (x INT PRIMARY KEY, y INT PRIMARY KEY)', /Multiple primary key/],
  ['CREATE TABLE A (x VARCHAR)', /needs a size/], ['CREATE TABLE A (x INT y INT)', /comma/], ['CREATE TABLE A (x INT,)', /Take out the comma/],
  ['CREATE TABLE A (x STRING)', /data types/], ['CREATE TABLE Hotel (x INT)', /already exists/], ['CREATE TABLE A (x INT AUTO INCREMENT)', /underscore/],
  ['CREATE TABLE A (hotelRef INT, FOREIGN KEY (hotelRef) REFERENCES Hotel(hotelRef))', /incompatible.*VARCHAR\(4\)/],
  ['CREATE TABLE A (n VARCHAR(20), FOREIGN KEY (n) REFERENCES Hotel(hotelName))', /isn't the key of Hotel/],
  ['CREATE TABLE A (d DATE); INSERT INTO A VALUES (\'2027-02-30\')', /Incorrect date/], ['CREATE TABLE A (d VARCHAR(2)); INSERT INTO A VALUES (\'abc\')', /too long/],
  ["INSERT INTO Hotel VALUES ('ZZ01', 'x', 1, 9, 'Half Board', 100)", /Check constraint 'Hotel_chk_1' is violated/],
  ["INSERT INTO Booking VALUES ('ZZ01', 1, '2027-01-01', 1, 1)", /foreign key constraint fails/],
  ['DROP TABLE Hotel', /Cannot drop table 'Hotel'.*Booking would have to go first/], ['DROP TABLE Resort, Hotel', /Cannot drop/],
  ['DROP DATABASE travel; SELECT * FROM Hotel', /No database selected/], ['DROP Booking', /TABLE or DATABASE/]
].forEach(([sql, message]) => stops(sql, message));
assert.strictEqual(go('DROP TABLE Hotel, Booking').error, null, 'tables that go together can go in any order');

/* The steps of a query */
const steps = sql => go(sql).steps.map(s => [s.title.split(' ')[0], s.rows.length, s.kept ? s.kept.filter(Boolean).length : null]);
assert.deepStrictEqual(steps('SELECT hotelRef, SUM(numberNights) AS n FROM Booking WHERE numberNights > 2 GROUP BY hotelRef HAVING n > 5 ORDER BY n'),
  [['FROM', 10, null], ['WHERE', 10, 7], ['GROUP', 6, null], ['HAVING', 6, 2], ['SELECT', 2, null], ['ORDER', 2, null]]);
assert.deepStrictEqual(steps('SELECT hotelName FROM Hotel WHERE pricePersonNight = (SELECT MAX(pricePersonNight) FROM Hotel)')[0], ['The', 1, null], 'the subquery is first');
assert.match(go('SELECT hotelName FROM Hotel WHERE EXISTS (SELECT * FROM Booking WHERE hotelRef = Hotel.hotelRef)').steps[1].note, /runs again for each row/);

/* Every question */
const mark = (q, answer) => markCode(q, answer, data);
const [choose, blanks, write] = ['choose', 'blanks', 'write'].map(id => data.stages.find(s => s.id === id).questions);
const tables = Object.keys(data.rows);
data.stages.forEach(s => s.questions.forEach(q => assert.ok(!q.table || tables.includes(q.table), q.skill)));
const describes = (q, model) => Object.entries(q.dictionary || {}).forEach(([name, notes]) => {
  const table = go(model).server.databases.travel[name];
  assert.ok(table, `${q.skill}: the dictionary is for a table the answer makes`);
  table.columns.forEach(c => assert.strictEqual(Boolean(notes[c.name]) || !table.checks.some(k => k.columns.includes(c.name)), true, `${q.skill}: ${c.name} has a CHECK the dictionary doesn't mention`));
  assert.strictEqual(dictionary(table, notes).rows.length, table.columns.length);
});

choose.forEach(q => {
  const code = joined(q.code);
  assert.strictEqual(new Set(q.options).size, 4, q.skill);
  assert.ok(q.hints.length === 2 && q.steps.length, q.skill);
  if (q.predict) { gives(code, q.options[0]); return; }
  const solved = Object.assign({}, q, { solution: fillBlanks(code, [q.options[0]]) });
  q.options.forEach((option, i) => {
    const r = mark(solved, fillBlanks(code, [option]));
    assert.strictEqual(r.right, i === 0, `${q.skill}: ${option} ${r.reason}`);
  });
});

blanks.forEach(q => {
  const code = joined(q.code);
  assert.strictEqual(code.split('____').length - 1, q.blanks.length, q.skill);
  assert.ok(q.steps.length && q.blanks.every(b => b.hint), q.skill);
  const model = q.blanks.map(b => b.answers[0]);
  const solved = Object.assign({}, q, { solution: fillBlanks(code, model) });
  describes(q, solved.solution);
  q.blanks.forEach((blank, i) => {
    const withBlank = answer => mark(solved, fillBlanks(code, model.map((m, j) => (j === i ? answer : m))));
    blank.answers.forEach(answer => { const r = withBlank(answer); assert.ok(r.right, `${q.skill}: ${answer} ${r.reason}`); });
    assert.ok(!withBlank('wrong').right, `${q.skill}: blank ${i + 1} is never checked`);
  });
});

write.forEach(q => {
  const right = mark(q, joined(q.solution));
  assert.ok(right.right, `${q.skill}: ${right.reason}`);
  assert.ok(q.hints.length === 2 && q.steps.length, q.skill);
  assert.ok(!mark(q, 'SELECT 1').right, `${q.skill}: something else`);
  describes(q, joined(q.solution));
  // Every CHECK in an answer must be needed.
  const checks = joined(q.solution).match(/ CHECK \((?:[^()]|\([^()]*\))*\)/g) || [];
  checks.forEach(c => assert.ok(!mark(q, joined(q.solution).replace(c, '')).right, `${q.skill}: works without${c}`));
});

/* Other ways of answering that should also be right, and mistakes with their reasons */
const accepted = [
  [0, "select pricePersonNight, hotelName, mealPlan from hotel where (mealPlan = \"Full Board\" or mealPlan = 'half board') and pricePersonNight >= 100 and not pricePersonNight > 200"],
  [1, 'SELECT customerNo, SUM(numberNights) totalNights FROM Booking GROUP BY customerNo HAVING SUM(numberNights) >= 9 ORDER BY SUM(numberNights) DESC'],
  [2, 'SELECT hotelName, pricePersonNight FROM Hotel WHERE pricePersonNight >= ALL (SELECT pricePersonNight FROM Hotel);'],
  [3, 'SELECT DISTINCT firstname, surname FROM Customer INNER JOIN Booking ON Customer.customerNo = Booking.customerNo WHERE numberNights >= 5'],
  [3, 'SELECT firstname, surname FROM Customer WHERE EXISTS (SELECT * FROM Booking WHERE customerNo = Customer.customerNo AND numberNights > 4)'],
  [4, 'SELECT firstname, surname FROM Customer c WHERE NOT EXISTS (SELECT 1 FROM Booking b WHERE b.customerNo = c.customerNo)'],
  [5, 'create table review (reviewID integer auto_increment, hotelRef varchar(4) not null, reviewDate date not null, score int not null, comment varchar(100), primary key (reviewID), foreign key (hotelRef) references hotel(hotelRef), check (score between 1 and 5))'],
  [6, "CREATE TABLE Transfer (customerNo INT, transferDate DATE, pickUpTime TIME NOT NULL, vehicle VARCHAR(7) NOT NULL, cost FLOAT NOT NULL, CONSTRAINT pk PRIMARY KEY (transferDate, customerNo), CHECK (vehicle = 'Taxi' OR vehicle = 'Minibus' OR vehicle = 'Coach'), CHECK (NOT cost < 10), FOREIGN KEY (customerNo) REFERENCES Customer(customerNo))"],
  [7, 'DROP TABLE Hotel, Booking']
];
accepted.forEach(([i, sql]) => { const r = mark(write[i], sql); assert.ok(r.right, `${write[i].skill}: ${sql}\n  ${r.reason}`); });

const review = joined(write[5].solution);
const rejected = [
  [0, "SELECT 'Mountain View' AS hotelName, 'Half Board' AS mealPlan, 110 AS pricePersonNight UNION SELECT 1", /UNION/],
  [0, "SELECT hotelName, mealPlan, pricePersonNight FROM Hotel WHERE hotelRef IN ('AV01', 'TB01')", /if the rows in the tables changed/],
  [0, 'SELECT hotelName FROM Hotel', /should have 3 columns/],
  [1, joined(write[1].solution).replace(' DESC', ''), /right order/],
  [1, joined(write[1].solution).replace(/ AS totalNights/, ' AS total').replace(/totalNights/g, 'total'), /should be called totalNights/],
  [2, 'SELECT hotelName, pricePersonNight FROM Hotel ORDER BY pricePersonNight DESC LIMIT 1', /use a subquery/],
  [3, 'SELECT firstname, surname FROM Customer, Booking WHERE Customer.customerNo = Booking.customerNo AND numberNights >= 5', /has 3 rows, but it should have 2/],
  [4, 'SELECT firstname, surname FROM Customer WHERE customerNo NOT IN (SELECT customerNo FROM Booking)', /use EXISTS/],
  [5, review.replace(' AUTO_INCREMENT', ''), /reviewID should number itself/],
  [5, review.replace('VARCHAR(100)', 'VARCHAR(50)'), /comment should be VARCHAR\(100\), not VARCHAR\(50\)/],
  [5, review.replace('VARCHAR(100)', 'VARCHAR(100) NOT NULL'), /comment isn't required/],
  [5, review.replace('score >= 1', 'score >= 0'), /lets in a score of 0/],
  [5, review.replace(/,\n {2}FOREIGN.*/, ''), /needs a foreign key/],
  [6, joined(write[6].solution).replace(', transferDate)', ')'), /primary key should be customerNo and transferDate/],
  [7, 'DROP TABLE Hotel;\nDROP TABLE Booking;', /^Line 1: Cannot drop/],
  [7, 'DROP DATABASE travel', /travel database has gone/],
  [7, 'DROP TABLE Booking', /still a Hotel table/]
];
rejected.forEach(([i, sql, reason]) => { const r = mark(write[i], sql); assert.ok(!r.right, sql); assert.match(r.reason, reason); });

console.log(`The SQL simulator works, and all ${choose.length + blanks.length + write.length} questions can be answered.`);
