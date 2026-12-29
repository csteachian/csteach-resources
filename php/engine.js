// A small PHP simulator for the PHP and databases practice page.
//
// It runs the part of PHP that Advanced Higher uses with mysqli, against a table held in
// questions.json. Nothing is sent to a server, and the table can't be changed.
//
//   const result = phpEngine.run(code, {
//     db: { name: 'volcanoes', table: 'volcanoes', key: 'Volcano_ID', columns: [...], rows: [[...], ...] },
//     get: {}, post: {},            // what a form sent
//     connectionFails: false        // pretend the database server is switched off
//   });
//   result.output    what PHP sends to the browser
//   result.error     null, or { line, message, tip } if the code stopped with an error
//   result.warnings  [{ line, message }]
//   result.used      a Set of what the code did: 'connect', 'query', 'num_rows', 'fetch', 'loop', ...
//   result.trace     [{ line, output, row, vars }] for stepping through the code
//
// test.js checks it. Like the lesson slides, a failed connection sets connect_error; it doesn't stop the script.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.phpEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_STEPS = 5000;
  const MAX_TRACE = 400;
  const MAX_OUTPUT = 50000;
  const LOGIN = { server: 'localhost', user: 'root', password: '' };

  class PhpError extends Error {
    constructor(line, message, tip) { super(message); this.line = line; this.tip = tip || ''; }
  }
  const syntax = (line, message, tip) => new PhpError(line, `Parse error: ${message}`, tip);
  const fatal = (line, message, tip) => new PhpError(line, `Fatal error: ${message}`, tip);
  class Exit { }
  class Jump { constructor(kind) { this.kind = kind; } }

  /* ── Reading the code ── */

  const OPERATORS = ['<=>', '===', '!==', '...', '->', '=>', '==', '!=', '<>', '<=', '>=', '&&', '||', '??', '++', '--',
    '+=', '-=', '*=', '/=', '.=', '%=', '+', '-', '*', '/', '%', '.', '=', '<', '>', '!', '?', ':', ';', ',', '(', ')', '[', ']', '{', '}', '@', '&'];

  function tokenise(source, startLine = 1) {
    const tokens = [];
    let i = 0;
    let line = startLine;
    const add = (type, value, at) => tokens.push({ type, value, line: at === undefined ? line : at });
    const countLines = text => { line += text.split('\n').length - 1; };

    // Code without <?php is treated as PHP: the page shows the tags around the box.
    if (/^\s*</.test(source)) readHtml();

    function readHtml() {
      const rest = source.slice(i);
      const open = rest.search(/<\?(php\b|=)/i);
      const html = open < 0 ? rest : rest.slice(0, open);
      if (html.trim()) add('html', html);
      countLines(html);
      if (open < 0) { i = source.length; return; }
      const isEcho = rest.startsWith('<?=', open);
      i += open + (isEcho ? 3 : 5);
      if (isEcho) add('word', 'echo');
    }

    while (i < source.length) {
      const c = source[i];
      const rest = source.slice(i);
      if (c === '\n') { line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (rest.startsWith('?>')) {
        add('op', ';');
        tokens[tokens.length - 1].closing = true;
        i += 2;
        if (source[i] === '\n') { i++; line++; } // PHP swallows the line break straight after the tag
        readHtml();
        continue;
      }
      if (c === '#' || rest.startsWith('//')) {
        i += rest.match(/^.*?(?=\?>|\n|$)/)[0].length;
        continue;
      }
      if (rest.startsWith('/*')) {
        const end = source.indexOf('*/', i + 2);
        if (end < 0) throw syntax(line, 'a comment is not finished', 'A comment that starts with /* must end with */.');
        countLines(source.slice(i, end));
        i = end + 2;
        continue;
      }
      if (/[“”‘’]/.test(c)) throw syntax(line, `unexpected ${c}`, 'That is a curly quote. PHP needs straight quotes: " or \'.');
      let m = rest.match(/^\$([A-Za-z_]\w*)/);
      if (m) { add('var', m[1]); i += m[0].length; continue; }
      if (c === '$') throw syntax(line, 'unexpected $', 'A variable name must follow the $ straight away, such as $result.');
      m = rest.match(/^(\d+\.\d+|\.\d+|\d+)/);
      if (m) { add('number', Number(m[0])); i += m[0].length; continue; }
      m = rest.match(/^[A-Za-z_]\w*/);
      if (m) { add('word', m[0]); i += m[0].length; continue; }
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < source.length && source[j] !== c) j += source[j] === '\\' ? 2 : 1;
        if (j >= source.length) throw syntax(line, `the text that starts here has no closing ${c}`, 'Every quote that opens needs one that closes. Look along this line for a missing quote.');
        const raw = source.slice(i + 1, j);
        if (c === "'") add('string', raw.replace(/\\([\\'])/g, '$1'));
        else add('template', readTemplate(raw, line));
        countLines(raw);
        i = j + 1;
        continue;
      }
      const op = OPERATORS.find(o => rest.startsWith(o));
      if (!op) throw syntax(line, `unexpected ${c}`);
      add('op', op);
      i += op.length;
    }
    add('end', '');
    return tokens;
  }

  /** Splits a "double quoted" string into text and the variables inside it. */
  function readTemplate(raw, line) {
    const parts = [];
    let text = '';
    const push = node => { if (text) parts.push({ type: 'literal', value: text, line }); text = ''; parts.push(node); };
    const escapes = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', $: '$' };
    let i = 0;
    while (i < raw.length) {
      const rest = raw.slice(i);
      if (raw[i] === '\\' && raw[i + 1] in escapes) { text += escapes[raw[i + 1]]; i += 2; continue; }
      if (rest.startsWith('{$')) {
        const end = raw.indexOf('}', i);
        if (end < 0) throw syntax(line, 'a { inside the text has no closing }');
        const parser = new Parser(tokenise(raw.slice(i + 1, end), line));
        push(parser.expression());
        parser.expectEnd();
        i = end + 1;
        continue;
      }
      const m = rest.match(/^\$([A-Za-z_]\w*)/);
      if (m) {
        let node = { type: 'var', name: m[1], line };
        i += m[0].length;
        const after = raw.slice(i);
        const index = after.match(/^\[(?:([A-Za-z_]\w*)|(-?\d+)|\$([A-Za-z_]\w*))\]/);
        const prop = after.match(/^->([A-Za-z_]\w*)/);
        if (index) {
          const key = index[3] ? { type: 'var', name: index[3], line } : { type: 'literal', value: index[1] !== undefined ? index[1] : Number(index[2]), line };
          node = { type: 'index', target: node, key, line };
          i += index[0].length;
        } else if (after[0] === '[') {
          throw syntax(line, 'unexpected quote inside the text', 'Inside double quotes, write {$row["Name"]} with curly brackets, or join the parts with a dot.');
        } else if (prop) {
          node = { type: 'prop', target: node, name: prop[1], line };
          i += prop[0].length;
        }
        push(node);
        continue;
      }
      text += raw[i++];
    }
    if (text || !parts.length) parts.push({ type: 'literal', value: text, line });
    return parts;
  }

  // How tightly each operator holds, as in PHP 8 (+ and - hold tighter than the dot).
  const BINDING = {
    or: 1, xor: 2, and: 3, '??': 6, '||': 7, '&&': 8, '==': 9, '!=': 9, '<>': 9, '===': 9, '!==': 9, '<=>': 9,
    '<': 10, '>': 10, '<=': 10, '>=': 10, '.': 11, '+': 12, '-': 12, '*': 13, '/': 13, '%': 13
  };
  const ASSIGN = ['=', '.=', '+=', '-=', '*=', '/=', '%='];
  const UNSUPPORTED = ['function', 'class', 'switch', 'include', 'include_once', 'require', 'require_once', 'try', 'return', 'global', 'static', 'const', 'namespace', 'use', 'goto', 'match', 'fn'];

  class Parser {
    constructor(tokens) { this.tokens = tokens; this.at = 0; }
    get token() { return this.tokens[this.at]; }
    get last() { return this.tokens[this.at - 1] || this.token; }
    is(value) { const t = this.token; return (t.type === 'op' && t.value === value) || (t.type === 'word' && t.value.toLowerCase() === value); }
    take(value) { if (!this.is(value)) return false; this.at++; return true; }
    describe() {
      const t = this.token;
      if (t.type === 'end') return 'the end of the code';
      if (t.closing) return '?>';
      if (t.type === 'var') return `$${t.value}`;
      if (t.type === 'string' || t.type === 'template') return 'text in quotes';
      return `"${t.value}"`;
    }
    expect(value, tip) {
      if (this.take(value)) return;
      const line = value === ';' || value === ')' ? this.last.line : this.token.line;
      throw syntax(line, `unexpected ${this.describe()}, expecting "${value}"`, tip || {
        ';': 'Check that this line ends with a semicolon, and that text is joined with dots.',
        ')': 'Count the brackets: every ( needs a ).',
        '(': 'A ( is needed here.',
        '}': 'Every { needs a } to close it.',
        ']': 'Every [ needs a ].'
      }[value]);
    }
    expectEnd() { if (this.token.type !== 'end') throw syntax(this.token.line, `unexpected ${this.describe()}`); }

    program() {
      const body = [];
      while (this.token.type !== 'end') {
        if (this.is('}')) throw syntax(this.token.line, 'unexpected "}"', 'There is a } without a { before it.');
        body.push(this.statement());
      }
      return body;
    }

    /** The statements inside { }, after a colon up to one of the end words, or a single statement. */
    body(...endWords) {
      if (this.take('{')) {
        const line = this.last.line;
        const list = [];
        while (!this.is('}')) {
          if (this.token.type === 'end') throw syntax(line, 'the { on this line is never closed', 'Every { needs a } to close it.');
          list.push(this.statement());
        }
        this.at++;
        return { list };
      }
      if (this.take(':')) {
        const list = [];
        while (!endWords.some(word => this.is(word))) {
          if (this.token.type === 'end') throw syntax(this.last.line, `expecting "${endWords[endWords.length - 1]}"`);
          list.push(this.statement());
        }
        return { list, colon: true };
      }
      return { list: [this.statement()] };
    }

    condition(word) {
      this.expect('(', `The condition after ${word} goes in round brackets.`);
      const test = this.expression();
      this.expect(')');
      return test;
    }

    statement() {
      const t = this.token;
      const line = t.line;
      if (t.type === 'html') { this.at++; return { type: 'echo', values: [{ type: 'literal', value: t.value, line }], line, html: true }; }
      if (this.take(';')) return { type: 'empty', line };
      if (this.is('{')) return { type: 'block', body: this.body().list, line };
      if (t.type === 'word') {
        const word = t.value.toLowerCase();
        if (this.take('echo')) {
          const values = [this.expression()];
          while (this.take(',')) values.push(this.expression());
          this.expect(';');
          return { type: 'echo', values, line };
        }
        if (this.take('if')) return this.ifStatement(line);
        if (word === 'else' || word === 'elseif') throw syntax(line, `unexpected "${word}"`, 'An else must come straight after the } that closes the if.');
        if (this.take('while')) {
          const test = this.condition('while');
          const body = this.body('endwhile');
          if (body.colon) { this.expect('endwhile'); this.expect(';'); }
          return { type: 'while', test, body: body.list, line };
        }
        if (this.take('do')) {
          const body = this.body().list;
          this.expect('while', 'A do loop ends with while (condition);');
          const test = this.condition('while');
          this.expect(';');
          return { type: 'do', test, body, line };
        }
        if (this.take('for')) {
          this.expect('(');
          const list = end => {
            const items = [];
            if (!this.is(end)) { do items.push(this.expression()); while (this.take(',')); }
            this.expect(end);
            return items;
          };
          const node = { type: 'for', init: list(';'), test: list(';'), step: list(')'), line };
          const body = this.body('endfor');
          if (body.colon) { this.expect('endfor'); this.expect(';'); }
          return Object.assign(node, { body: body.list });
        }
        if (this.take('foreach')) {
          this.expect('(');
          const list = this.expression();
          this.expect('as', 'A foreach loop is written foreach ($list as $item).');
          let value = this.expression();
          let key = null;
          if (this.take('=>')) { key = value; value = this.expression(); }
          this.expect(')');
          const body = this.body('endforeach');
          if (body.colon) { this.expect('endforeach'); this.expect(';'); }
          return { type: 'foreach', list, key, value, body: body.list, line };
        }
        if (word === 'break' || word === 'continue') {
          this.at++;
          this.expect(';');
          return { type: 'jump', kind: word, line };
        }
        if (UNSUPPORTED.includes(word)) throw fatal(line, `this simulator can't run "${word}"`, 'Every question here can be answered without it.');
      }
      const value = this.expression();
      this.expect(';');
      return { type: 'expression', value, line };
    }

    ifStatement(line) {
      const test = this.condition('if');
      const yes = this.body('elseif', 'else', 'endif');
      let no = [];
      const next = this.token.line;
      if (this.take('elseif')) return { type: 'if', test, yes: yes.list, no: [this.ifStatement(next)], line };
      if (this.take('else')) {
        if (!yes.colon && this.take('if')) return { type: 'if', test, yes: yes.list, no: [this.ifStatement(next)], line };
        no = this.body('endif').list;
      }
      if (yes.colon) { this.expect('endif'); this.expect(';'); }
      return { type: 'if', test, yes: yes.list, no, line };
    }

    expression(min = 0) {
      let left = this.prefix();
      for (;;) {
        const t = this.token;
        const op = t.type === 'op' ? t.value : t.type === 'word' ? t.value.toLowerCase() : '';
        if (t.type === 'op' && ASSIGN.includes(op)) {
          // As in PHP, an assignment to a variable works even inside a tighter expression: !$row = ...
          let holder = null;
          let target = left;
          while (target.type === 'not' && !target.bracketed) { holder = target; target = target.value; }
          if (!['var', 'index', 'prop'].includes(target.type)) {
            throw syntax(t.line, `unexpected "${op}"`, 'Only a variable can go on the left of =. Variables start with a $. To compare two values, use ==.');
          }
          this.at++;
          const node = { type: 'assign', op, target, value: this.expression(4), line: t.line };
          if (holder) holder.value = node; else left = node;
          continue;
        }
        if (op === '?' && min <= 5) {
          this.at++;
          const yes = this.is(':') ? null : this.expression();
          this.expect(':');
          left = { type: 'ternary', test: left, yes, no: this.expression(6), line: t.line };
          continue;
        }
        const binding = Object.prototype.hasOwnProperty.call(BINDING, op) ? BINDING[op] : 0;
        if (!binding || binding < min) return left;
        this.at++;
        left = { type: 'binary', op, left, right: this.expression(op === '??' ? binding : binding + 1), line: t.line };
      }
    }

    prefix() {
      const { line } = this.token;
      if (this.take('!')) return { type: 'not', value: this.expression(14), line };
      if (this.take('-')) return { type: 'negative', value: this.expression(14), line };
      if (this.take('+')) return this.expression(14);
      if (this.take('@')) return { type: 'quiet', value: this.expression(14), line };
      for (const op of ['++', '--']) if (this.take(op)) return { type: 'step', op, before: true, target: this.expression(15), line };
      const cast = this.is('(') && this.tokens[this.at + 1].type === 'word' && this.tokens[this.at + 2].value === ')' &&
        this.tokens[this.at + 1].value.toLowerCase().match(/^(int|integer|string|float|double|bool|boolean)$/);
      if (cast) { this.at += 3; return { type: 'cast', to: cast[1], value: this.expression(14), line }; }
      if (this.take('print')) return { type: 'print', value: this.expression(4), line };
      if (this.take('new')) {
        const name = this.token;
        if (name.type !== 'word') throw syntax(line, `unexpected ${this.describe()}`, 'The name of a class follows new, such as new mysqli(...).');
        this.at++;
        return this.postfix({ type: 'new', name: name.value, args: this.is('(') ? this.args() : [], line });
      }
      return this.postfix(this.primary());
    }

    args() {
      this.expect('(');
      const list = [];
      while (!this.is(')')) {
        list.push(this.expression());
        if (!this.take(',')) break;
      }
      this.expect(')', 'Check the commas between the values in the brackets, and that every ( has a ).');
      return list;
    }

    primary() {
      const t = this.token;
      const { line } = t;
      this.at++;
      if (t.type === 'var') return { type: 'var', name: t.value, line };
      if (t.type === 'number' || t.type === 'string') return { type: 'literal', value: t.value, line };
      if (t.type === 'template') return { type: 'template', parts: t.value, line };
      if (t.type === 'op' && t.value === '(') {
        const inner = this.expression();
        this.expect(')');
        return inner.type === 'not' ? Object.assign(inner, { bracketed: true }) : inner;
      }
      if (t.type === 'op' && t.value === '[') return this.array(']', line);
      if (t.type === 'word') {
        const word = t.value.toLowerCase();
        if (word === 'true' || word === 'false') return { type: 'literal', value: word === 'true', line };
        if (word === 'null') return { type: 'literal', value: null, line };
        if (word === 'array' && this.take('(')) return this.array(')', line);
        if (word === 'die' || word === 'exit') return { type: 'exit', word, args: this.is('(') ? this.args() : [], line };
        if (this.is('(')) return { type: 'call', name: t.value, args: this.args(), line };
        return { type: 'constant', name: t.value, line };
      }
      this.at--;
      const missing = this.last.line !== line || t.type === 'end';
      throw syntax(missing ? this.last.line : line, `unexpected ${this.describe()}`, missing ? 'This line looks unfinished.' : '');
    }

    array(end, line) {
      const items = [];
      while (!this.is(end)) {
        let value = this.expression();
        let key = null;
        if (this.take('=>')) { key = value; value = this.expression(); }
        items.push({ key, value });
        if (!this.take(',')) break;
      }
      this.expect(end);
      return { type: 'array', items, line };
    }

    postfix(node) {
      for (;;) {
        const { line } = this.token;
        if (this.take('[')) {
          const key = this.is(']') ? null : this.expression();
          this.expect(']');
          node = { type: 'index', target: node, key, line };
        } else if (this.take('->')) {
          const name = this.token;
          if (name.type !== 'word') throw syntax(line, `unexpected ${this.describe()} after ->`, 'The name after -> has no $ or quotes.');
          this.at++;
          node = this.is('(') ? { type: 'method', target: node, name: name.value, args: this.args(), line } : { type: 'prop', target: node, name: name.value, line };
        } else if (this.is('++') || this.is('--')) {
          node = { type: 'step', op: this.token.value, before: false, target: node, line };
          this.at++;
        } else if (this.is('(') && node.type === 'var') {
          throw fatal(line, `Uncaught Error: $${node.name} is not a function`, 'A value in a list needs square brackets: $list["name"].');
        } else return node;
      }
    }
  }

  /* ── Values ── */

  class PhpArray {
    constructor(entries) { this.map = new Map(entries); this.next = 0; for (const k of this.map.keys()) this.bump(k); }
    static key(k) { return typeof k === 'string' && /^(0|-?[1-9]\d*)$/.test(k) ? Number(k) : typeof k === 'boolean' ? Number(k) : k === null ? '' : typeof k === 'number' ? Math.trunc(k) : k; }
    bump(k) { if (typeof k === 'number' && k >= this.next) this.next = k + 1; }
    set(k, v) { const key = k === undefined ? this.next : PhpArray.key(k); this.map.set(key, v); this.bump(key); }
    copy() { const a = new PhpArray(this.map); a.next = this.next; return a; }
    get size() { return this.map.size; }
  }
  class Connection {
    constructor(error) { this.connectError = error; this.open = !error; this.lastError = ''; }
    get className() { return 'mysqli'; }
  }
  class Result {
    constructor(columns, rows) { this.columns = columns; this.rows = rows; this.position = 0; this.open = true; }
    get className() { return 'mysqli_result'; }
  }

  const NUMERIC = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?\s*$/i;
  const isNumeric = v => typeof v === 'number' || (typeof v === 'string' && NUMERIC.test(v));
  const typeName = v => v === null ? 'null' : typeof v === 'boolean' ? 'bool' : typeof v === 'string' ? 'string'
    : typeof v === 'number' ? (Number.isInteger(v) ? 'int' : 'float') : v instanceof PhpArray ? 'array' : v.className;
  const truthy = v => v instanceof PhpArray ? v.size > 0 : !(v === null || v === false || v === 0 || v === '' || v === '0');
  const plainText = v => v === null || v === false ? '' : v === true ? '1' : typeof v === 'number' ? String(Number(v.toPrecision(14))) : v;

  function looseEqual(a, b) {
    if (typeof a === 'boolean' || typeof b === 'boolean') return truthy(a) === truthy(b);
    if (a === null && b === null) return true;
    if (a === null || b === null) { const other = a === null ? b : a; return typeof other === 'string' ? other === '' : !truthy(other); }
    if (typeof a === 'object' || typeof b === 'object') return a === b;
    if (isNumeric(a) && isNumeric(b)) return Number(a) === Number(b);
    return plainText(a) === plainText(b);
  }
  function compare(a, b) {
    if (isNumeric(a) && isNumeric(b)) return Math.sign(Number(a) - Number(b));
    if (typeof a === 'boolean' || typeof b === 'boolean' || a === null || b === null) return Number(truthy(a)) - Number(truthy(b));
    const [x, y] = [plainText(a), plainText(b)];
    return x < y ? -1 : x > y ? 1 : 0;
  }

  /* ── SQL ── */

  class SqlError extends Error { constructor(message, tip) { super(message); this.tip = tip || ''; } }
  const nearError = near => new SqlError(`You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '${near}'`);

  /** Runs a SELECT on the one table. Gives { columns, rows: [{ id, values }] }, with every value as text, as mysqli does. */
  function runSql(sql, db) {
    const tokens = [];
    const pattern = /\s+|('(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")|(\d+(?:\.\d+)?)|(`[^`]+`|[A-Za-z_]\w*)|(<>|!=|<=|>=|[=<>(),;*.-])|(.)/gy;
    let m;
    while ((m = pattern.exec(sql))) {
      const at = m.index;
      if (m[1]) tokens.push({ type: 'text', value: m[1].slice(1, -1).replace(/''/g, "'").replace(/\\(.)/g, '$1'), at });
      else if (m[2]) tokens.push({ type: 'number', value: m[2], at });
      else if (m[3]) tokens.push({ type: 'name', value: m[3].replace(/`/g, ''), quoted: m[3][0] === '`', at });
      else if (m[4]) tokens.push({ type: 'op', value: m[4], at });
      else if (m[5]) throw nearError(sql.slice(at));
    }
    tokens.push({ type: 'end', value: '', at: sql.length });
    let i = 0;
    const token = () => tokens[i];
    const is = v => (token().type === 'op' && token().value === v) || (token().type === 'name' && !token().quoted && token().value.toUpperCase() === v);
    const take = v => is(v) && Boolean(++i);
    const fail = () => { throw nearError(sql.slice(token().at)); };
    const expect = v => { if (!take(v)) fail(); };
    const WORDS = ['SELECT', 'FROM', 'WHERE', 'ORDER', 'BY', 'GROUP', 'LIMIT', 'AND', 'OR', 'NOT', 'LIKE', 'BETWEEN', 'IN', 'IS', 'AS', 'ASC', 'DESC', 'HAVING', 'JOIN', 'INNER', 'LEFT', 'ON'];
    const FUNCTIONS = ['COUNT', 'MAX', 'MIN', 'SUM', 'AVG'];

    if (!sql.trim()) throw new SqlError('Query was empty');
    if (!is('SELECT')) {
      if (/^\s*(insert|update|delete|drop|create|alter|truncate|replace)\b/i.test(sql)) {
        throw new SqlError('SELECT command only: this table is read-only', 'The table in this simulator can\'t be changed. Use a SELECT query.');
      }
      fail();
    }
    i++;

    function column(clause) {
      let t = token();
      if (t.type !== 'name' || (!t.quoted && WORDS.includes(t.value.toUpperCase()))) fail();
      i++;
      let name = t.value;
      if (is('.')) {
        if (name.toLowerCase() !== db.table.toLowerCase()) throw new SqlError(`Unknown table '${name}'`);
        i++;
        t = token();
        if (t.type !== 'name') fail();
        i++;
        name = t.value;
      }
      const index = db.columns.findIndex(c => c.toLowerCase() === name.toLowerCase());
      if (index < 0) {
        // An alias from the SELECT list can be used to sort, but not in WHERE.
        const alias = clause === 'order clause' && picks.find(p => p.name.toLowerCase() === name.toLowerCase());
        if (alias) return { alias };
        throw new SqlError(`Unknown column '${name}' in '${clause}'`, 'Check the column name against the table. Text in SQL needs single quotes around it.');
      }
      return { index, name };
    }

    // The SELECT list
    const picks = [];
    const waiting = []; // checked after FROM, as MySQL reports a missing table first
    do {
      const start = token();
      if (take('*')) { db.columns.forEach((name, index) => picks.push({ name, index })); continue; }
      let pick;
      const fn = start.type === 'name' && FUNCTIONS.includes(start.value.toUpperCase()) && tokens[i + 1].value === '(';
      if (fn) {
        i += 2;
        pick = { fn: start.value.toUpperCase(), index: -1 };
        if (pick.fn === 'COUNT' && take('*')) pick.all = true;
        else { const p = pick; waiting.push([i, col => { p.index = col.index; }]); i++; if (is('.')) i += 2; }
        expect(')');
        pick.name = sql.slice(start.at, tokens[i - 1].at + 1);
      } else {
        if (start.type !== 'name' || (!start.quoted && WORDS.includes(start.value.toUpperCase()))) fail();
        pick = { name: start.value };
        const p = pick;
        waiting.push([i, col => { p.index = col.index; }]);
        i++;
        if (take('.')) { if (token().type !== 'name') fail(); pick.name = token().value; i++; }
      }
      if (take('AS')) { if (!['name', 'text'].includes(token().type)) fail(); pick.name = token().value; i++; }
      picks.push(pick);
    } while (take(','));

    expect('FROM');
    if (token().type !== 'name') fail();
    const table = token().value;
    if (table.toLowerCase() !== db.table.toLowerCase()) throw new SqlError(`Table '${db.name}.${table}' doesn't exist`, `The only table is called ${db.table}.`);
    i++;
    const afterFrom = i;
    waiting.forEach(([at, use]) => { i = at; use(column('field list')); });
    i = afterFrom;

    /* WHERE: each part becomes a function that gives true, false or null for a row. */
    function operand() {
      const t = token();
      if (t.type === 'text') { i++; return () => t.value; }
      if (t.type === 'number') { i++; return () => Number(t.value); }
      if (take('-')) { const n = token(); if (n.type !== 'number') fail(); i++; return () => -Number(n.value); }
      if (take('NULL')) return () => null;
      const col = column('where clause');
      return row => row[col.index];
    }
    const sqlCompare = (a, b) => {
      if (a === null || b === null) return null;
      if (typeof a === 'number' || typeof b === 'number') return Math.sign((parseFloat(a) || 0) - (parseFloat(b) || 0));
      const [x, y] = [String(a).toLowerCase(), String(b).toLowerCase()];
      return x < y ? -1 : x > y ? 1 : 0;
    };
    const TESTS = { '=': c => c === 0, '!=': c => c !== 0, '<>': c => c !== 0, '<': c => c < 0, '>': c => c > 0, '<=': c => c <= 0, '>=': c => c >= 0 };
    const opposite = test => row => { const v = test(row); return v === null ? null : !v; };

    function comparison() {
      if (take('NOT')) return opposite(comparison());
      if (take('(')) { const inner = either(); expect(')'); return inner; }
      const left = operand();
      if (take('IS')) {
        const not = take('NOT');
        expect('NULL');
        return row => (left(row) === null) !== not;
      }
      const not = take('NOT');
      const finish = test => not ? opposite(test) : test;
      if (take('LIKE')) {
        const right = operand();
        return finish(row => {
          const [a, b] = [left(row), right(row)];
          if (a === null || b === null) return null;
          const like = String(b).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[\\s\\S]*').replace(/_/g, '[\\s\\S]');
          return new RegExp(`^${like}$`, 'i').test(String(a));
        });
      }
      if (take('BETWEEN')) {
        const low = operand();
        expect('AND');
        const high = operand();
        return finish(row => {
          const [a, b] = [sqlCompare(left(row), low(row)), sqlCompare(left(row), high(row))];
          return a === null || b === null ? null : a >= 0 && b <= 0;
        });
      }
      if (take('IN')) {
        expect('(');
        const list = [];
        do list.push(operand()); while (take(','));
        expect(')');
        return finish(row => list.some(item => sqlCompare(left(row), item(row)) === 0));
      }
      if (not) fail();
      const op = token().type === 'op' && TESTS[token().value];
      if (!op) {
        if (token().type === 'end' || is('AND') || is('OR') || is(')') || is(';')) return row => { const v = left(row); return v === null ? null : Boolean(parseFloat(v)); };
        fail();
      }
      i++;
      const right = operand();
      return row => { const c = sqlCompare(left(row), right(row)); return c === null ? null : op(c); };
    }
    function both() {
      let test = comparison();
      while (take('AND')) { const [a, b] = [test, comparison()]; test = row => Boolean(a(row) && b(row)); }
      return test;
    }
    function either() {
      let test = both();
      while (take('OR')) { const [a, b] = [test, both()]; test = row => Boolean(a(row) || b(row)); }
      return test;
    }

    let rows = db.rows;
    if (take('WHERE')) { const test = either(); rows = rows.filter(row => test(row) === true); }
    if (is('GROUP') || is('HAVING') || is('JOIN') || is('INNER') || is('LEFT') || is(',')) {
      throw new SqlError(`${token().value.toUpperCase()} isn't available in this simulator`, 'Every question here can be answered without it.');
    }
    if (take('ORDER')) {
      expect('BY');
      const keys = [];
      do {
        const col = column('order clause');
        const index = col.alias ? col.alias.index : col.index;
        keys.push({ index, down: take('DESC') || (take('ASC'), false) });
      } while (take(','));
      rows = rows.slice().sort((a, b) => {
        for (const k of keys) { const c = sqlCompare(a[k.index], b[k.index]); if (c) return k.down ? -c : c; }
        return 0;
      });
    }
    let limit = null;
    if (take('LIMIT')) {
      const number = () => { if (token().type !== 'number') fail(); return Number(tokens[i++].value); };
      let count = number();
      let from = 0;
      if (take(',')) { from = count; count = number(); } else if (take('OFFSET')) from = number();
      limit = [from, from + count];
    }
    take(';');
    if (token().type !== 'end') fail();

    const text = v => v === null || v === undefined ? null : String(v);
    let answer;
    if (picks.some(p => p.fn)) {
      const summary = p => {
        if (!p.fn) return rows.length ? rows[0][p.index] : null;
        if (p.all) return rows.length;
        const values = rows.map(r => r[p.index]).filter(v => v !== null);
        if (p.fn === 'COUNT') return values.length;
        if (!values.length) return null;
        const best = way => values.reduce((a, b) => sqlCompare(b, a) === way ? b : a);
        if (p.fn === 'MAX') return best(1);
        if (p.fn === 'MIN') return best(-1);
        const sum = values.reduce((a, b) => a + (parseFloat(b) || 0), 0);
        return p.fn === 'SUM' ? sum : (sum / values.length).toFixed(4);
      };
      answer = [{ id: null, values: picks.map(p => text(summary(p))) }];
    } else {
      const id = db.columns.indexOf(db.key);
      answer = rows.map(row => ({ id: row[id], values: picks.map(p => text(row[p.index])) }));
    }
    if (limit) answer = answer.slice(limit[0], limit[1]);
    return { columns: picks.map(p => p.name), rows: answer };
  }

  /* ── Running the code ── */

  function run(code, options) {
    const { db } = options;
    let steps = 0;
    let quiet = 0;
    let currentRow = null;
    let lastConnectError = null;
    const state = { output: '', error: null, warnings: [], used: new Set(), trace: [] };
    const form = values => new PhpArray(Object.entries(values || {}));
    const vars = new Map([['_GET', form(options.get)], ['_POST', form(options.post)], ['_REQUEST', form(Object.assign({}, options.get, options.post))]]);

    const out = text => {
      state.output += text;
      if (state.output.length > MAX_OUTPUT) throw fatal(0, 'the page became too long', 'Check that your loop ends.');
    };
    function warn(line, message) {
      if (quiet) return;
      state.warnings.push({ line, message });
      out(`<br>Warning: ${message}<br>`);
    }
    function tick(line) {
      if (++steps > MAX_STEPS) throw fatal(line, 'the code ran for too long', 'This loop never ends. Something in its condition has to change each time round.');
    }
    function toText(v, line) {
      if (v instanceof PhpArray) { warn(line, 'Array to string conversion'); return 'Array'; }
      if (v && typeof v === 'object') {
        throw fatal(line, `Uncaught Error: Object of class ${v.className} could not be converted to string`,
          v instanceof Result ? 'A query result is a set of rows. Fetch a row first, then use one of its columns.' : '');
      }
      return plainText(v);
    }
    function toNumber(v, op, other, line, isLeft) {
      if (typeof v === 'number') return v;
      if (v === null || typeof v === 'boolean') return Number(v);
      if (isNumeric(v)) return Number(v);
      const start = typeof v === 'string' && v.match(/^\s*[+-]?\d+(\.\d+)?/);
      if (start) { warn(line, 'A non-numeric value encountered'); return Number(start[0]); }
      const [a, b] = isLeft ? [v, other] : [other, v];
      throw fatal(line, `Uncaught TypeError: Unsupported operand types: ${typeName(a)} ${op} ${typeName(b)}`, op === '+' ? 'PHP joins text with a dot, not a +.' : '');
    }

    function snapshot(line) {
      if (state.trace.length >= MAX_TRACE) return;
      const list = [];
      vars.forEach((v, name) => {
        if (name === '_REQUEST' || (name[0] === '_' && !v.size)) return;
        list.push({ name: `$${name}`, value: describe(v) });
      });
      state.trace.push({ line, output: state.output, row: currentRow, vars: list });
    }

    /* mysqli */
    function connect(args, line) {
      const [server, user, password, database] = args.map(v => v === undefined || v === null ? '' : toText(v, line));
      state.used.add('connect');
      let error = null;
      if (options.connectionFails) error = 'Connection refused';
      else if (server !== LOGIN.server) error = `php_network_getaddresses: getaddrinfo for ${server} failed: Name or service not known`;
      else if (user !== LOGIN.user || (password || '') !== LOGIN.password) error = `Access denied for user '${user || ''}'@'localhost' (using password: ${password ? 'YES' : 'NO'})`;
      else if (database && database.toLowerCase() !== db.name.toLowerCase()) error = `Unknown database '${database}'`;
      lastConnectError = error;
      const conn = new Connection(error);
      conn.database = database || '';
      return conn;
    }
    function needOpen(conn, line, what) {
      if (!conn.open) {
        throw fatal(line, 'Uncaught Error: mysqli object is already closed',
          conn.connectError ? `The connection failed (${conn.connectError}), so it can't be used.` : `The connection was closed before ${what}.`);
      }
    }
    function query(conn, sql, line) {
      needOpen(conn, line, 'this line used it');
      state.used.add('query');
      if (!conn.database) throw fatal(line, 'Uncaught mysqli_sql_exception: No database selected', 'The database name is the fourth value when you connect.');
      try {
        const answer = runSql(toText(sql, line), db);
        state.sql = toText(sql, line);
        return new Result(answer.columns, answer.rows);
      } catch (err) {
        if (!(err instanceof SqlError)) throw err;
        throw fatal(line, `Uncaught mysqli_sql_exception: ${err.message}`, err.tip || 'The PHP is fine here, but the SQL inside the text has a mistake.');
      }
    }
    function fetch(result, mode, line) {
      if (!result.open) throw fatal(line, 'Uncaught Error: mysqli_result object is already closed');
      state.used.add('fetch');
      const row = result.rows[result.position];
      if (!row) { currentRow = null; return null; }
      result.position++;
      currentRow = row.id;
      const array = new PhpArray();
      row.values.forEach((value, i) => {
        if (mode !== 'assoc') array.set(i, value);
        if (mode !== 'num') array.set(result.columns[i], value);
      });
      return array;
    }
    const countRows = result => { state.used.add('num_rows'); return result.rows.length; };
    function fetchAll(result, mode, line) {
      const all = new PhpArray();
      while (result.position < result.rows.length) all.set(undefined, fetch(result, mode, line));
      state.used.add('fetch');
      return all;
    }
    function closeConnection(conn, line) {
      needOpen(conn, line, 'this line');
      conn.open = false;
      state.used.add('close');
      return true;
    }
    const fetchMode = (value, normal) => value === undefined ? normal : ({ 1: 'assoc', 2: 'num', 3: 'both' }[value] || normal);

    const METHODS = {
      mysqli: {
        query: (conn, [sql], line) => query(conn, sql, line),
        close: (conn, args, line) => closeConnection(conn, line),
        real_escape_string: (conn, [text], line) => toText(text, line).replace(/[\\'"]/g, '\\$&'),
        set_charset: () => true
      },
      mysqli_result: {
        fetch_assoc: (r, args, line) => fetch(r, 'assoc', line),
        fetch_row: (r, args, line) => fetch(r, 'num', line),
        fetch_array: (r, [mode], line) => fetch(r, fetchMode(mode, 'both'), line),
        fetch_all: (r, [mode], line) => fetchAll(r, fetchMode(mode, 'num'), line),
        free: r => { r.open = false; return null; },
        free_result: r => { r.open = false; return null; },
        close: r => { r.open = false; return null; },
        data_seek: (r, [to]) => { r.position = Number(to) || 0; return true; }
      }
    };
    const NEEDS = { query: 1, real_escape_string: 1, set_charset: 1, data_seek: 1 };
    const PROPERTIES = {
      mysqli: {
        connect_error: conn => { state.used.add('connect_error'); return conn.connectError; },
        connect_errno: conn => { state.used.add('connect_error'); return conn.connectError ? 2002 : 0; },
        error: conn => conn.lastError,
        errno: () => 0
      },
      mysqli_result: { num_rows: countRows, field_count: r => r.columns.length }
    };

    // The mysqli_ functions: the same things, with the object as the first value in the brackets.
    const wrong = (line, name, number, wanted, value) => fatal(line, `Uncaught TypeError: ${name}(): Argument #${number} must be of type ${wanted}, ${typeName(value)} given`,
      wanted === 'mysqli' ? 'The connection goes first in the brackets, then the SQL.' : '');
    const tooFew = (line, name, count, wanted) => fatal(line, `Uncaught ArgumentCountError: ${name}() expects ${wanted}, ${count} given`, 'Something is missing from the brackets.');
    const viaObject = (type, method) => (args, line, name) => {
      const need = 1 + (NEEDS[method] || 0);
      if (args.length < need) throw tooFew(line, name, args.length, `at least ${need} argument${need > 1 ? 's' : ''}`);
      const [object, ...rest] = args;
      if (!object || object.className !== type) throw wrong(line, name, 1, type, object === undefined ? null : object);
      return METHODS[type][method](object, rest, line);
    };
    const FUNCTIONS = {
      mysqli_connect: (args, line) => { const conn = connect(args, line); return conn.connectError ? false : conn; },
      mysqli_connect_error: () => { state.used.add('connect_error'); return lastConnectError; },
      mysqli_connect_errno: () => { state.used.add('connect_error'); return lastConnectError ? 2002 : 0; },
      mysqli_error: () => '',
      mysqli_num_rows: ([r], line, name) => { if (!(r instanceof Result)) throw wrong(line, name, 1, 'mysqli_result', r === undefined ? null : r); return countRows(r); },
      strlen: ([v], line) => toText(v, line).length,
      strtoupper: ([v], line) => toText(v, line).toUpperCase(),
      strtolower: ([v], line) => toText(v, line).toLowerCase(),
      ucfirst: ([v], line) => toText(v, line).replace(/^./, c => c.toUpperCase()),
      trim: ([v], line) => toText(v, line).trim(),
      htmlspecialchars: ([v], line) => toText(v, line).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c])),
      str_repeat: ([v, n], line) => toText(v, line).repeat(Math.min(Math.max(Number(n) || 0, 0), 1000)),
      implode: ([glue, list], line) => Array.from(list.map.values()).map(v => toText(v, line)).join(toText(glue, line)),
      count: ([v], line, name) => { if (!(v instanceof PhpArray)) throw wrong(line, name, 1, 'Countable|array', v === undefined ? null : v); return v.size; },
      intval: ([v]) => Math.trunc(parseFloat(plainText(v)) || 0),
      round: ([v, places]) => { const by = 10 ** (Number(places) || 0); return Math.round(Number(v) * by) / by; },
      number_format: ([v, places]) => Number(v).toLocaleString('en-GB', { minimumFractionDigits: Number(places) || 0, maximumFractionDigits: Number(places) || 0 }),
      is_numeric: ([v]) => isNumeric(v),
      is_null: ([v]) => v === null
    };
    [['query'], ['close'], ['real_escape_string'], ['set_charset']].forEach(([m]) => { FUNCTIONS[`mysqli_${m}`] = viaObject('mysqli', m); });
    ['fetch_assoc', 'fetch_row', 'fetch_array', 'fetch_all', 'free_result', 'data_seek'].forEach(m => { FUNCTIONS[`mysqli_${m}`] = viaObject('mysqli_result', m); });
    const CONSTANTS = { MYSQLI_ASSOC: 1, MYSQLI_NUM: 2, MYSQLI_BOTH: 3, PHP_EOL: '\n' };
    const own = (object, name) => Object.prototype.hasOwnProperty.call(object, name) ? object[name] : undefined;

    function assign(target, value) {
      const stored = value instanceof PhpArray ? value.copy() : value;
      if (target.type === 'var') { vars.set(target.name, stored); return; }
      if (target.type === 'index') {
        let holder;
        quiet++;
        try { holder = evaluate(target.target); } finally { quiet--; }
        if (holder === null) { holder = new PhpArray(); assign(target.target, holder); holder = evaluate(target.target); }
        if (!(holder instanceof PhpArray)) throw fatal(target.line, `Uncaught Error: Cannot use ${typeName(holder)} as array`);
        holder.set(target.key ? evaluate(target.key) : undefined, stored);
        return;
      }
      throw fatal(target.line, 'this value can\'t be changed');
    }

    function calculate(op, a, b, line) {
      if (op === '.') return toText(a, line) + toText(b, line);
      const x = toNumber(a, op, b, line, true);
      const y = toNumber(b, op, a, line, false);
      if ((op === '/' || op === '%') && y === 0) throw fatal(line, `Uncaught DivisionByZeroError: ${op === '/' ? 'Division' : 'Modulo'} by zero`);
      return op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : Math.trunc(x) % Math.trunc(y);
    }

    function evaluate(node) {
      const { line } = node;
      switch (node.type) {
        case 'literal': return node.value;
        case 'template': return node.parts.map(part => toText(evaluate(part), line)).join('');
        case 'var':
          if (!vars.has(node.name)) { warn(line, `Undefined variable $${node.name}`); return null; }
          return vars.get(node.name);
        case 'constant': {
          const value = own(CONSTANTS, node.name.toUpperCase());
          if (value === undefined) throw fatal(line, `Uncaught Error: Undefined constant "${node.name}"`, 'Text needs quotes around it, and a variable needs a $ in front.');
          return value;
        }
        case 'array': {
          const array = new PhpArray();
          node.items.forEach(({ key, value }) => array.set(key ? evaluate(key) : undefined, evaluate(value)));
          return array;
        }
        case 'index': {
          const target = evaluate(node.target);
          if (!node.key) throw fatal(line, 'Cannot use [] for reading');
          const key = evaluate(node.key);
          if (target instanceof PhpArray) {
            const k = PhpArray.key(key);
            if (target.map.has(k)) return target.map.get(k);
            warn(line, `Undefined array key ${typeof k === 'number' ? k : `"${k}"`}`);
            return null;
          }
          if (target instanceof Result) throw fatal(line, 'Uncaught Error: Cannot use object of type mysqli_result as array', 'Fetch a row from the result first, then use the column name on that row.');
          if (target && typeof target === 'object') throw fatal(line, `Uncaught Error: Cannot use object of type ${target.className} as array`);
          if (typeof target === 'string') {
            if (typeof key === 'number' && key < target.length) return target[key];
            throw fatal(line, `Uncaught TypeError: Cannot access offset of type ${typeName(key)} on string`);
          }
          warn(line, `Trying to access array offset on ${typeName(target)}`);
          return null;
        }
        case 'prop': {
          const target = evaluate(node.target);
          if (!target || !target.className) { warn(line, `Attempt to read property "${node.name}" on ${typeName(target)}`); return null; }
          const read = own(PROPERTIES[target.className], node.name);
          if (!read) {
            const isMethod = own(METHODS[target.className], node.name.toLowerCase());
            warn(line, `Undefined property: ${target.className}::$${node.name}${isMethod ? ' (did you forget the brackets?)' : ''}`);
            return null;
          }
          return read(target);
        }
        case 'method': {
          const target = evaluate(node.target);
          if (!target || !target.className) throw fatal(line, `Uncaught Error: Call to a member function ${node.name}() on ${typeName(target)}`, 'What is on the left of -> must be a connection or a query result.');
          const method = own(METHODS[target.className], node.name.toLowerCase());
          if (!method) {
            throw fatal(line, `Uncaught Error: Call to undefined method ${target.className}::${node.name}()`,
              own(PROPERTIES[target.className], node.name) ? `${node.name} is a value, not a function, so it has no brackets.` : 'Check the spelling, and what is on the left of the ->.');
          }
          const args = node.args.map(evaluate);
          const need = NEEDS[node.name.toLowerCase()] || 0;
          if (args.length < need) throw tooFew(line, `${target.className}::${node.name}`, args.length, `at least ${need} argument`);
          return method(target, args, line);
        }
        case 'call': return call(node);
        case 'new': {
          if (node.name.toLowerCase() !== 'mysqli') throw fatal(line, `Uncaught Error: Class "${node.name}" not found`, 'The class for a MySQL connection is mysqli.');
          return connect(node.args.map(evaluate), line);
        }
        case 'exit':
          if (node.args.length) { const v = evaluate(node.args[0]); if (typeof v !== 'number') out(toText(v, line)); }
          state.used.add('die');
          throw new Exit();
        case 'print': out(toText(evaluate(node.value), line)); return 1;
        case 'quiet': quiet++; try { return evaluate(node.value); } finally { quiet--; }
        case 'not': return !truthy(evaluate(node.value));
        case 'negative': return -toNumber(evaluate(node.value), '*', -1, line, true);
        case 'cast': {
          const v = evaluate(node.value);
          if (node.to === 'string') return toText(v, line);
          if (node.to.startsWith('bool')) return truthy(v);
          const number = parseFloat(plainText(v)) || 0;
          return node.to.startsWith('int') ? Math.trunc(number) : number;
        }
        case 'ternary': {
          const test = evaluate(node.test);
          return truthy(test) ? (node.yes ? evaluate(node.yes) : test) : evaluate(node.no);
        }
        case 'step': {
          const before = evaluate(node.target);
          const after = calculate(node.op[0], before === null ? 0 : before, 1, line);
          assign(node.target, after);
          return node.before ? after : before;
        }
        case 'assign': {
          let value;
          if (node.op === '=') value = evaluate(node.value);
          else { const before = evaluate(node.target); value = calculate(node.op[0], before, evaluate(node.value), line); }
          assign(node.target, value);
          return value;
        }
        case 'binary': return binary(node);
        default: throw fatal(line, 'this simulator can\'t run this line');
      }
    }

    function binary({ op, left, right, line }) {
      if (op === '&&' || op === 'and') return truthy(evaluate(left)) && truthy(evaluate(right));
      if (op === '||' || op === 'or') return truthy(evaluate(left)) || truthy(evaluate(right));
      if (op === 'xor') return truthy(evaluate(left)) !== truthy(evaluate(right));
      if (op === '??') {
        quiet++;
        let value;
        try { value = evaluate(left); } finally { quiet--; }
        return value === null ? evaluate(right) : value;
      }
      const a = evaluate(left);
      const b = evaluate(right);
      switch (op) {
        case '==': return looseEqual(a, b);
        case '!=': case '<>': return !looseEqual(a, b);
        case '===': return typeName(a) === typeName(b) && (typeof a === 'object' && a !== null ? a === b : a === b);
        case '!==': return !(typeName(a) === typeName(b) && a === b);
        case '<': return compare(a, b) < 0;
        case '>': return compare(a, b) > 0;
        case '<=': return compare(a, b) <= 0;
        case '>=': return compare(a, b) >= 0;
        case '<=>': return compare(a, b);
        default: return calculate(op, a, b, line);
      }
    }

    function call(node) {
      const { line } = node;
      const name = node.name.toLowerCase();
      if (name === 'isset' || name === 'empty') {
        quiet++;
        try {
          return name === 'isset' ? node.args.every(arg => evaluate(arg) !== null) : !truthy(evaluate(node.args[0]));
        } finally { quiet--; }
      }
      const fn = own(FUNCTIONS, name);
      if (!fn) {
        const isMethod = own(METHODS.mysqli, name) || own(METHODS.mysqli_result, name);
        throw fatal(line, `Uncaught Error: Call to undefined function ${node.name}()`,
          isMethod ? `Write it with -> after a variable, or as mysqli_${name}(...).` : 'Check the spelling. This simulator only knows the functions these questions need.');
      }
      if (!node.args.length && !/^mysqli_(connect|error)/.test(name)) throw tooFew(line, node.name, 0, 'at least 1 argument');
      return fn(node.args.map(evaluate), line, node.name);
    }

    function execute(list) { list.forEach(executeOne); }

    /** Runs the inside of a loop. Gives true if a break ended it. */
    function loopBody(body) {
      state.used.add('loop');
      try { execute(body); } catch (err) {
        if (!(err instanceof Jump)) throw err;
        return err.kind === 'break';
      }
      return false;
    }

    function executeOne(node) {
      const { line } = node;
      tick(line);
      const test = condition => { const yes = truthy(evaluate(condition)); snapshot(line); return yes; };
      switch (node.type) {
        case 'empty': return;
        case 'block': execute(node.body); return;
        case 'echo': node.values.forEach(value => out(toText(evaluate(value), line))); snapshot(line); return;
        case 'expression': evaluate(node.value); snapshot(line); return;
        case 'if': execute(test(node.test) ? node.yes : node.no); return;
        case 'while':
          while (test(node.test)) { tick(line); if (loopBody(node.body)) break; }
          return;
        case 'do':
          do { tick(line); if (loopBody(node.body)) break; } while (test(node.test));
          return;
        case 'for': {
          node.init.forEach(evaluate);
          const goOn = () => { let yes = true; node.test.forEach(t => { yes = truthy(evaluate(t)); }); snapshot(line); return yes; };
          while (goOn()) { tick(line); if (loopBody(node.body)) break; node.step.forEach(evaluate); }
          return;
        }
        case 'foreach': {
          let list = evaluate(node.list);
          if (list instanceof Result) list = fetchAll(list, 'assoc', line);
          if (!(list instanceof PhpArray)) { warn(line, `foreach() argument must be of type array|object, ${typeName(list)} given`); return; }
          for (const [key, value] of Array.from(list.map)) {
            tick(line);
            if (node.key) assign(node.key, key);
            assign(node.value, value);
            if (value instanceof PhpArray && value.map.has(db.key)) currentRow = Number(value.map.get(db.key));
            snapshot(line);
            if (loopBody(node.body)) break;
          }
          return;
        }
        case 'jump': throw new Jump(node.kind);
        default: throw fatal(line, 'this simulator can\'t run this line');
      }
    }

    try {
      execute(new Parser(tokenise(String(code).replace(/\r\n?/g, '\n'))).program());
    } catch (err) {
      if (err instanceof PhpError) state.error = { line: err.line, message: err.message, tip: err.tip };
      else if (err instanceof Jump) state.error = { line: 0, message: `Fatal error: '${err.kind}' not in the 'loop' or 'switch' context`, tip: '' };
      else if (err instanceof RangeError) state.error = { line: 0, message: 'Fatal error: the code is too complicated to run', tip: '' };
      else if (!(err instanceof Exit)) throw err;
      snapshot(state.error ? state.error.line : (state.trace.length ? state.trace[state.trace.length - 1].line : 1));
    }
    return state;
  }

  /** A short description of a variable for the "step through" panel. */
  function describe(v) {
    if (v instanceof PhpArray) {
      // fetch_array() gives every column twice, by number and by name: show the names.
      const entries = Array.from(v.map);
      const named = entries.filter(([k]) => typeof k === 'string');
      const list = named.length ? named : entries;
      return `[${list.slice(0, 6).map(([k, x]) => `${k}: ${describe(x)}`).join(', ')}${list.length > 6 ? ', …' : ''}]`;
    }
    if (v instanceof Connection) return v.connectError ? 'connection failed' : v.open ? 'open connection' : 'closed connection';
    if (v instanceof Result) return `query result: ${v.rows.length} row${v.rows.length === 1 ? '' : 's'}, ${v.position} fetched`;
    if (typeof v === 'string') return `"${v}"`;
    return v === null ? 'null' : String(plainText(v) === '' ? 'false' : v);
  }

  /** The output as a person would read it, so spacing, capitals and <br> or <br /> don't matter. */
  function normaliseOutput(html) {
    return String(html)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(\/?)([a-z][a-z0-9]*)[^>]*>/gi, (all, end, tag) => {
        const name = tag.toLowerCase();
        return ['tbody', 'thead', 'html', 'body'].includes(name) ? ' ' : `<${end}${name}>`;
      })
      .replace(/\s+/g, ' ')
      .replace(/\s*(<\/?[a-z0-9]+>)\s*/g, '$1')
      .replace(/^(<br>)+|(<br>)+$/g, '')
      .trim()
      .toLowerCase();
  }

  /** Puts answers in the blanks (____) of some code. */
  function fillBlanks(code, answers) {
    let i = 0;
    return code.replace(/____/g, () => answers[i++]);
  }

  const joined = lines => Array.isArray(lines) ? lines.join('\n') : String(lines || '');

  /** The whole program for a question: any code given above the answer, then the answer. */
  function wholeCode(q, answer) {
    // The page already shows <?php above the box, so don't mind if it is typed again.
    return q.before ? `${joined(q.before)}\n${answer.replace(/^(\s*)<\?php\b/i, '$1')}` : answer;
  }

  /**
   * Marks code by running it, not by comparing it with the model answer, so any way that works is right.
   * Each test in q.tests is run on the table and on q's other rows, so a typed-in answer doesn't pass.
   * Gives { right, reason, result }: reason is what to tell the student, result is the run to show.
   */
  function markCode(q, answer, db, otherRows) {
    const model = wholeCode(q, joined(q.solution));
    const code = wholeCode(q, answer);
    const tests = q.tests && q.tests.length ? q.tests : [{}];
    const offset = q.before ? joined(q.before).split('\n').length : 0;
    const say = line => (line > offset ? `Line ${line - offset}: ` : '');
    const shown = run(code, Object.assign({ db }, tests[0]));
    const used = new Set();
    for (const [t, test] of tests.entries()) {
      for (const rows of [db.rows, otherRows]) {
        const options = Object.assign({ db: Object.assign({}, db, { rows }) }, test);
        const result = run(code, options);
        result.used.forEach(u => used.add(u));
        const when = test.when ? ` when ${test.when}` : '';
        const fail = reason => ({ right: false, reason, result: t === 0 && rows === db.rows ? shown : result, test });
        if (result.error) return fail(`${say(result.error.line)}${result.error.message}${/[.!?]$/.test(result.error.message) ? '' : '.'}${t ? ` This happens${when}.` : ''} ${result.error.tip}`.trim());
        if (result.warnings.length) return fail(`${say(result.warnings[0].line)}Warning: ${result.warnings[0].message}.${t ? ` This happens${when}.` : ''}`);
        if (normaliseOutput(result.output) !== normaliseOutput(run(model, options).output)) {
          if (t) return fail(`It works for the first test, but the page is wrong${when}.`);
          if (rows !== db.rows) return fail('The page is right for this table, but it would be wrong if the rows in the table changed. Use the query result, not typed-in answers.');
          return fail(result.output.trim() ? 'The code runs, but the page isn\'t what was asked for. Compare the two pages.' : 'The code runs, but it doesn\'t display anything.');
        }
      }
    }
    const missing = (q.needs || []).find(need => !used.has(need.use));
    if (missing) return { right: false, reason: `The page is right, but there is something missing: ${missing.say}`, result: shown, test: tests[0] };
    return { right: true, reason: '', result: shown, test: tests[0] };
  }

  return { run, runSql, normaliseOutput, fillBlanks, markCode, wholeCode, joined };
});
