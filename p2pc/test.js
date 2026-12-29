// Checks the Python simulator and every question in questions.json. Run it after changing either:
//   node p2pc/test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { run, fillBlanks, markCode, joined, alignLines, normaliseOutput } = require('./engine.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'));
const shows = (code, expected, inputs) => {
  const r = run(code, { inputs });
  assert.deepStrictEqual([r.error, r.output], [null, expected], code);
};
const stops = (code, message, line, tip) => {
  const r = run(code);
  assert.ok(r.error && message.test(r.error.message), `${code}\n  gave ${JSON.stringify(r.error)}`);
  if (line) assert.strictEqual(r.error.line, line, code);
  if (tip) assert.match(r.error.tip, tip, code);
};

/* Python: the expected results are what Python 3.13 gives */
shows('print(1/3, 2.0, 1e20, 5//2, -5//2, -5%3, 2**10, 2**-1)', '0.3333333333333333 2.0 1e+20 2 -3 1 1024 0.5\n');
shows('print(round(2.5), round(0.125, 2), round(2.675, 2), round(5, 1), int(-7.9))', '2 0.12 2.67 5 -7\n');
shows('print(f"{3.14159:.2f}|{5:>3}|{1234567:,}|{7:03d}|{0.5:.0%}")', '3.14|  5|1,234,567|007|50%\n');
shows('a = [3, 1, 2]\nb = a\nb.append(9)\na.sort()\nprint(b, a[::-1], a[-1], a[1:3], sum(a), 9 in a)', '[1, 2, 3, 9] [9, 3, 2, 1] 9 [2, 3] 15 True\n');
shows('x = int(input("Age? "))\nprint(x + 1)', '15\n', ['14']);
shows('class A:\n    def __init__(self, n):\n        self.__n = n\n    def get(self):\n        return self.__n\nclass B(A):\n    def __init__(self):\n        super().__init__(4)\n    def get(self):\n        return super().get() * 2\nprint(B().get())', '8\n');
shows('from dataclasses import dataclass\n@dataclass\nclass P:\n    n: str\n    p: float = 1.5\nprint(P("x"), P("x") == P("x", 1.5))', "P(n='x', p=1.5) True\n");
shows('grid = [[0] * 2 for i in range(2)]\ngrid[1][0] = 5\nprint(grid)', '[[0, 0], [5, 0]]\n');
shows('try:\n    print(int("x"))\nexcept ValueError:\n    print("no")', 'no\n');
stops('x = "3"\nprint(x + 1)', /can only concatenate str \(not "int"\) to str/, 2, /str\( \)/);
stops('if 1 == 1\n    print(1)', /expected ':'/, 1, /colon/);
stops('x = 5\nif x = 5:\n    print(1)', /Maybe you meant '=='/, 2);
stops('for i in range(3):\nprint(i)', /expected an indented block after 'for' statement on line 1/, 2);
stops('print("a"', /'\(' was never closed/, 1);
stops('print "a"', /Missing parentheses/, 1);
stops('SET x TO 5', /invalid syntax/, 1, /pseudocode/);
stops('IF x > 5 THEN\n    print(1)', /invalid syntax/, 1, /small letters/);
stops('total = 1\nprint(Total)', /name 'Total' is not defined/, 2, /Did you mean total/);
stops('a = [1, 2]\nprint(a[2])', /list index out of range/, 2, /last index is 1/);
stops('x = input()', /EOFError/, 1);
stops('while True:\n    x = 1', /too long/);
stops('while True:\n    print("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")', /too (long|much)/);
stops('def f(n):\n    return f(n)\nf(1)', /maximum recursion depth/);
stops('import numpy', /No module named 'numpy'/);
stops('print(“a”)', /invalid character/, 1, /curly/);
assert.strictEqual(run('x = [1, 2]', { swap: [['[1, 2]', '[7]']] }).trace[0].vars[0].value, '[7]');
assert.strictEqual(normaliseOutput('Total:  3.0 \n\n'), normaliseOutput('total: 3'));
assert.notStrictEqual(normaliseOutput('3.1'), normaliseOutput('3'));

/* Every question */
let checked = 0;
for (const level of data.levels) {
  const where = q => `${level.label}: ${q.skill}`;
  const lines = (q, code) => {
    // The page marks the pseudocode line that goes with each Python line.
    assert.ok(alignLines(q.pseudocode, code), `${where(q)}: the Python doesn't match the pseudocode line for line`);
  };
  const program = (q, code) => {
    lines(q, code);
    for (const test of q.tests || [{}]) {
      const r = run(code, test);
      assert.strictEqual(r.error, null, `${where(q)}: ${r.error && r.error.message}`);
      assert.ok(r.output.trim(), where(q));
      assert.ok(!r.cut, `${where(q)}: too many steps to step through`);
      assert.strictEqual(r.screen.filter(s => s.kind === 'typed').length, (test.inputs || []).length, `${where(q)}: inputs not used`);
    }
    // A swap that isn't in the program would never test anything.
    (q.tests || []).filter(t => t.swap).forEach(t => t.swap.forEach(pair => {
      assert.notStrictEqual(run(code, { inputs: t.inputs, swap: [pair] }).output, run(code, { inputs: t.inputs }).output, `${where(q)}: swap ${pair[0]} changes nothing`);
    }));
  };

  level.choose.forEach(q => {
    const code = joined(q.code);
    assert.strictEqual(new Set(q.options).size, 4, where(q));
    assert.ok(q.hints.length === 2 && q.steps.length, where(q));
    assert.strictEqual(code.split('____').length, 2, where(q));
    lines(q, code);
    const solution = fillBlanks(code, [q.options[0]]);
    program(q, solution);
    q.options.forEach((option, i) => {
      const r = markCode(Object.assign({}, q, { solution }), fillBlanks(code, [option]));
      assert.strictEqual(r.right, i === 0, `${where(q)}: ${option} ${r.reason}`);
    });
    checked++;
  });

  level.blanks.forEach(q => {
    const code = joined(q.code);
    assert.strictEqual(code.split('____').length - 1, q.blanks.length, where(q));
    assert.ok(q.steps.length && q.blanks.every(b => b.hint), where(q));
    lines(q, code);
    const model = q.blanks.map(b => b.answers[0]);
    const solved = Object.assign({}, q, { solution: fillBlanks(code, model) });
    program(q, solved.solution);
    q.blanks.forEach((blank, i) => {
      const mark = answer => markCode(solved, fillBlanks(code, model.map((m, j) => (j === i ? answer : m))));
      blank.answers.forEach(answer => assert.ok(mark(answer).right, `${where(q)}: ${answer} ${mark(answer).reason}`));
      assert.ok(!mark('wrong').right, `${where(q)}: blank ${i + 1} is never checked`);
    });
    checked++;
  });

  level.write.forEach(q => {
    const solution = joined(q.solution);
    program(q, solution);
    const right = markCode(q, solution);
    assert.ok(right.right, `${where(q)}: ${right.reason}`);
    assert.ok(q.hints.length === 2 && q.steps.length, where(q));
    assert.ok(!markCode(q, '').right, `${where(q)}: an empty box`);
    const output = run(solution, (q.tests || [{}])[0]).output;
    assert.ok(!markCode(q, `print(${JSON.stringify(output)})`).right, `${where(q)}: the answer typed in`);
    checked++;
  });
}

/* Other ways of answering, by level and question number */
const question = (level, i) => data.levels.find(l => l.id === level).write[i];
const accepted = [
  ['n5', 0, 'nums=[10,20,30,40,50]\ntotal=0\nfor i in range(len(nums)):\n    total+=nums[i]\nprint("The sum is " + str(total))'],
  ['n5', 1, 'total = 0\nfor i in range(5):\n  n = float(input("Number: "))\n  total += n\nprint(f"{total/5}")'],
  ['n5', 2, 'scores = [75, 82, 93, 65, 78]\nhighest_score = scores[0]\nfor s in scores:\n\tif s > highest_score:\n\t\thighest_score = s\nprint("The highest score is", highest_score)'],
  ['n5', 3, 't = int(input())\nif t <= 0: print("Freezing")\nelse:\n    if t <= 10:\n        print("Cold")\n    else:\n        if t <= 20:\n            print("Cool")\n        else:\n            if t <= 30:\n                print("Warm")\n            else:\n                print("Hot")'],
  ['higher', 3, 'def linear_search(arr, target):\n    position = -1\n    for i in range(0, len(arr)):\n        if arr[i] == target:\n            position = i\n    return position\nresult = linear_search([3, 7, 11, 19, 23, 29, 31], int(input()))\nif result != -1:\n    print("Value found at index", result)\nelse:\n    print("Value not found")'],
  ['higher', 4, 'def is_palindrome(word):\n    return word == word[::-1]\nprint("Is palindrome: " + str(is_palindrome(input("Enter a word: "))))'],
  ['ah', 1, 'class Product:\n    def __init__(self, name, price, quantity):\n        self.name = name\n        self.price = price\n        self.quantity = quantity\ndef total_value(items):\n    t = 0\n    for p in items:\n        t += p.price * p.quantity\n    return t\nprint("Total value:", total_value([Product("Pen", 1.5, 40), Product("Pad", 2.25, 12)]))']
];
accepted.forEach(([level, i, code]) => { const r = markCode(question(level, i), code); assert.ok(r.right, `${question(level, i).skill}: ${code}\n  ${r.reason}`); });
const rejected = [
  ['n5', 0, 'print("The sum is 150")', /wrong if the values in the program changed/],
  ['n5', 0, 'numbers = [10, 20, 30, 40, 50]\nprint("The sum is", sum(numbers))', /something missing: the pseudocode uses a loop/],
  ['n5', 3, 't = int(input())\nif t <= 10:\n    print("Cold")\nelse:\n    print("Cool")', /when the user types 0/],
  ['n5', 1, 'total = 0\nfor i in range(1, 5):\n    total = total + int(input())\nprint(total / 5)', /doesn't display the right thing/],
  ['higher', 0, 'numbers = [45, 12, 89, 2, 34, 67]\nlow = numbers[0]\nfor n in numbers:\n    if n < low:\n        low = n\nprint("Minimum value:", low)', /write one with `def`/],
  ['higher', 2, 'def c(arr, v):\n    n = 0\n    for x in arr:\n        if x == v:\n            n += 1\n    return n\nt = input()\nprint("Occurrences:", c([1, 3, 5, 3, 7, 3, 9], t))', /doesn't display the right thing/]
];
rejected.forEach(([level, i, code, reason]) => { const r = markCode(question(level, i), code); assert.ok(!r.right, code); assert.match(r.reason, reason); });

console.log(`The Python simulator works, and all ${checked} questions can be answered.`);
