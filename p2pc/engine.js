// A small Python simulator for the Pseudocode to Python page. It runs entirely in the browser.
//
// It covers the Python that National 5, Higher and Advanced Higher need: input and print, selection,
// loops, lists and 2-D lists, string and list methods, functions, records (dataclasses) and classes with
// inheritance. It does not do files, sets of installed modules (numpy, ...) or generators.
//
//   run(code, { inputs, swap })  -> { screen, output, error, trace, used }
//   markCode(question, answer)   -> { right, reason, result, test }
//
// Whole numbers are JavaScript BigInts and real numbers are JavaScript numbers, so 5 and 5.0 stay
// different, as they are in Python. test.js checks the simulator and every question.

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.pythonEngine = factory();
})(this, function () {
  const MAX_STEPS = 20000;
  const MAX_TRACE = 600;
  const MAX_OUTPUT = 20000;
  const MAX_DEPTH = 900;

  /* ── Errors ── */

  // Which errors `except` can catch with which name.
  const PARENTS = {
    Exception: null, ArithmeticError: 'Exception', ZeroDivisionError: 'ArithmeticError', OverflowError: 'ArithmeticError',
    LookupError: 'Exception', IndexError: 'LookupError', KeyError: 'LookupError', ValueError: 'Exception', TypeError: 'Exception',
    NameError: 'Exception', UnboundLocalError: 'NameError', AttributeError: 'Exception', RuntimeError: 'Exception',
    RecursionError: 'RuntimeError', NotImplementedError: 'RuntimeError', EOFError: 'Exception', ImportError: 'Exception',
    ModuleNotFoundError: 'ImportError', AssertionError: 'Exception'
  };

  class PyError extends Error {
    constructor(type, message, line, tip) {
      super(message ? `${type}: ${message}` : type);
      Object.assign(this, { type, text: message, line: line || 0, tip: tip || '' });
    }
  }
  /** The simulator stopping, which `except` must not catch. */
  class Stop extends PyError {}

  const syntax = (line, message, tip) => new Stop('SyntaxError', message, line, tip);
  const indentation = (line, message, tip) => new Stop('IndentationError', message, line, tip);

  /* ── Reading the code: tokens ── */

  const KEYWORDS = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else',
    'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise',
    'return', 'try', 'while', 'with', 'yield']);
  const OPERATORS = ['**=', '//=', '==', '!=', '<=', '>=', '->', '+=', '-=', '*=', '/=', '%=', '**', '//', ':=', '<>',
    '+', '-', '*', '/', '%', '(', ')', '[', ']', '{', '}', ',', ':', '.', '=', '<', '>', '@', ';'];
  const PAIRS = { '(': ')', '[': ']', '{': '}' };

  // Pseudocode typed into the Python box: what to say about it.
  const PSEUDOCODE = {
    SET: 'SET ... TO is pseudocode. Python only needs an = sign.', DISPLAY: 'DISPLAY is pseudocode. Python uses print( ).',
    SEND: 'SEND is pseudocode. Python uses print( ).', RECEIVE: 'RECEIVE is pseudocode. Python uses input( ).',
    DECLARE: 'DECLARE is pseudocode. In Python, give the variable its first value with an = sign.', IF: 'Python keywords are in small letters: if',
    ELSE: 'Python keywords are in small letters: else or elif', WHILE: 'Python keywords are in small letters: while', FOR: 'Python keywords are in small letters: for',
    ENDIF: 'Python has no ENDIF. The end of the indentation ends the if.', ENDFOR: 'Python has no ENDFOR. The end of the indentation ends the loop.',
    ENDWHILE: 'Python has no ENDWHILE. The end of the indentation ends the loop.', END: 'Python has no END. The end of the indentation ends a block.',
    ENDFUNCTION: 'Python has no ENDFUNCTION. The end of the indentation ends the function.', FUNCTION: 'FUNCTION is pseudocode. Python uses def.',
    PROCEDURE: 'PROCEDURE is pseudocode. Python uses def.', METHOD: 'METHOD is pseudocode. Python uses def.', RETURN: 'Python keywords are in small letters: return',
    CLASS: 'Python keywords are in small letters: class', RECORD: 'RECORD is pseudocode. In Python, a record is a class with @dataclass above it.',
    CONSTRUCTOR: 'CONSTRUCTOR is pseudocode. In Python, the constructor is def __init__(self, ...).', THEN: 'Python has no THEN. End the line with a colon.',
    AND: 'Python uses small letters: and', OR: 'Python uses small letters: or', NOT: 'Python uses small letters: not'
  };

  function escapes(text) {
    return text.replace(/\\(\n|.)/g, (all, c) => ({ n: '\n', t: '\t', '\\': '\\', "'": "'", '"': '"', '\n': '', r: '\r', 0: '\0' }[c] ?? all));
  }

  function tokenise(source) {
    const code = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\u00a0/g, ' ');
    const tokens = [];
    const indents = [0];
    const open = [];
    let i = 0;
    let line = 1;
    let start = true; // at the start of a line of code
    const add = (type, value, more) => tokens.push(Object.assign({ type, value, line }, more));
    while (i < code.length) {
      if (start && !open.length) {
        const width = code.slice(i).match(/^ */)[0].length;
        const next = code[i + width];
        if (next === undefined) break;
        if (next === '\n') { i += width + 1; line++; continue; }
        if (next === '#') { while (i < code.length && code[i] !== '\n') i++; i++; line++; continue; }
        i += width;
        if (width > indents[indents.length - 1]) { indents.push(width); add('indent', ''); }
        while (width < indents[indents.length - 1]) { indents.pop(); add('dedent', ''); }
        if (width !== indents[indents.length - 1]) throw indentation(line, 'unindent does not match any outer indentation level', 'Line this up with the start of an earlier block. Each level is 4 spaces.');
        start = false;
      }
      const c = code[i];
      if (c === '\n') {
        if (!open.length) { add('newline', ''); start = true; }
        i++; line++;
        continue;
      }
      if (c === ' ') { i++; continue; }
      if (c === '#') { while (i < code.length && code[i] !== '\n') i++; continue; }
      if (c === '\\' && code[i + 1] === '\n') { i += 2; line++; continue; }

      const string = code.slice(i).match(/^([rRfF]{0,2})("""|'''|"|')/);
      if (string) {
        const [all, prefix, quote] = string;
        const from = line;
        let end = i + all.length;
        while (end < code.length && !code.startsWith(quote, end)) {
          if (code[end] === '\n' && quote.length === 1) break;
          if (code[end] === '\n') line++;
          end += code[end] === '\\' ? 2 : 1;
        }
        if (!code.startsWith(quote, end) || end >= code.length) throw syntax(from, 'unterminated string literal', `This text has no closing ${quote}`);
        const raw = code.slice(i + all.length, end);
        const isRaw = /r/i.test(prefix);
        tokens.push({ type: /f/i.test(prefix) ? 'fstring' : 'string', value: isRaw || /f/i.test(prefix) ? raw : escapes(raw), line: from });
        i = end + quote.length;
        continue;
      }
      const number = code.slice(i).match(/^(\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/);
      if (number) {
        const text = number[0].replace(/_/g, '');
        i += number[0].length;
        if (/[A-Za-z_]/.test(code[i] || '')) throw syntax(line, 'invalid decimal literal', 'A variable name can\'t start with a number.');
        if (/^0\d/.test(text) && !/[.e]/i.test(text)) throw syntax(line, 'leading zeros in decimal integer literals are not permitted');
        add('number', /[.e]/i.test(text) ? Number(text) : BigInt(text));
        continue;
      }
      const name = code.slice(i).match(/^[A-Za-z_\u00c0-\u024f][\w\u00c0-\u024f]*/);
      if (name) {
        add(KEYWORDS.has(name[0]) ? 'keyword' : 'name', name[0]);
        i += name[0].length;
        continue;
      }
      const op = OPERATORS.find(o => code.startsWith(o, i));
      if (op) {
        if (op === '<>') throw syntax(line, 'invalid syntax', 'Python writes "not equal to" as !=');
        if (PAIRS[op]) open.push({ op, line });
        else if (Object.values(PAIRS).includes(op)) {
          const last = open.pop();
          if (!last) throw syntax(line, `unmatched '${op}'`, `There is a ${op} with no ${Object.keys(PAIRS).find(k => PAIRS[k] === op)} before it.`);
          if (PAIRS[last.op] !== op) throw syntax(line, `closing parenthesis '${op}' does not match opening parenthesis '${last.op}'`);
        }
        add('op', op);
        i += op.length;
        continue;
      }
      if (/[“”‘’]/.test(c)) throw syntax(line, `invalid character '${c}'`, 'This is a curly quote, probably pasted from a document. Type a straight " instead.');
      if (c === '≠') throw syntax(line, 'invalid character \'≠\'', 'Python writes "not equal to" as !=');
      if (c === '≤' || c === '≥') throw syntax(line, `invalid character '${c}'`, `Python writes this as ${c === '≤' ? '<=' : '>='}`);
      if (c === '!') throw syntax(line, 'invalid syntax', 'Use not, or != for "not equal to".');
      if (c === '&') throw syntax(line, 'invalid syntax', 'Use + to join text in Python, or and to join two conditions.');
      throw syntax(line, `invalid character '${c}'`);
    }
    if (open.length) {
      const { op, line: at } = open[open.length - 1];
      throw syntax(at, `'${op}' was never closed`, `Add the missing ${PAIRS[op]}`);
    }
    if (tokens.length && tokens[tokens.length - 1].type !== 'newline') add('newline', '');
    while (indents.pop() > 0) add('dedent', '');
    add('end', '');
    return tokens;
  }

  /* ── Reading the code: a tree of statements ── */

  class Parser {
    constructor(tokens) { this.tokens = tokens; this.at = 0; this.classes = []; this.loops = 0; this.functions = 0; }
    get now() { return this.tokens[this.at]; }
    is(value) { return (this.now.type === 'op' || this.now.type === 'keyword') && this.now.value === value; }
    take(value) { if (!this.is(value)) return false; this.at++; return true; }
    fail(tip) {
      const t = this.now;
      const before = this.tokens[this.at - 1];
      const word = [t, before].find(x => x && x.type === 'name' && PSEUDOCODE[x.value]);
      if (word && !tip) tip = PSEUDOCODE[word.value];
      return syntax(t.type === 'newline' || t.type === 'end' ? (before || t).line : t.line, 'invalid syntax', tip || (before && before.type === 'name' && ['string', 'fstring', 'name', 'number'].includes(t.type) ? 'Something is missing between two parts of this line, such as brackets, a comma or a +.' : ''));
    }
    need(value, tip) { if (!this.take(value)) throw this.fail(tip); }
    name() {
      if (this.now.type !== 'name') throw this.fail(this.now.type === 'keyword' ? `${this.now.value} is a Python keyword, so it can't be used as a name.` : '');
      return this.tokens[this.at++].value;
    }
    program() {
      const body = [];
      while (this.now.type !== 'end') {
        if (this.now.type === 'indent') throw indentation(this.now.line, 'unexpected indent', 'This line starts further in than it should.');
        body.push(...this.statement());
      }
      return body;
    }
    block(what, line) {
      if (!this.take(':')) {
        const before = this.tokens[this.at - 1];
        if (this.is('=') && this.tokens[this.at + 1].value === '>') throw this.fail('Python writes this as >= with the = second.');
        if (this.is('=')) throw syntax(line, 'invalid syntax. Maybe you meant \'==\' instead of \'=\'?', 'One = stores a value. Two, ==, compares.');
        const word = this.now.type === 'name' && PSEUDOCODE[this.now.value];
        if (word) throw syntax(line, 'expected \':\'', word);
        if (this.now.type !== 'newline') throw this.fail();
        throw syntax(before.line, 'expected \':\'', `A line starting with ${what.replace(/ .*/, '')} ends with a colon.`);
      }
      if (this.now.type !== 'newline') return this.simple();
      this.at++;
      if (this.now.type !== 'indent') throw indentation(this.now.type === 'end' ? line : this.now.line, `expected an indented block after ${what} on line ${line}`, 'Indent the lines inside it by 4 spaces.');
      this.at++;
      const body = [];
      while (this.now.type !== 'dedent' && this.now.type !== 'end') {
        if (this.now.type === 'indent') throw indentation(this.now.line, 'unexpected indent', 'This line starts further in than it should.');
        body.push(...this.statement());
      }
      if (this.now.type === 'dedent') this.at++;
      return body;
    }
    /** One simple line, which can hold several statements split by ; */
    simple() {
      const list = [this.small()];
      while (this.take(';') && this.now.type !== 'newline') list.push(this.small());
      if (this.now.type !== 'newline') {
        if (this.is(':')) throw this.fail('Only lines that start a block, such as if, for, while and def, end with a colon.');
        throw this.fail();
      }
      this.at++;
      return list;
    }
    statement() {
      const { line, value, type } = this.now;
      if (type === 'op' && value === '@') {
        this.at++;
        const decorator = this.name();
        if (this.take('(')) this.need(')');
        if (this.now.type !== 'newline') throw this.fail();
        this.at++;
        if (decorator !== 'dataclass') throw new Stop('NameError', `name '${decorator}' is not defined`, line, 'This simulator only knows @dataclass.');
        if (!this.is('class')) throw this.fail('@dataclass goes on the line above a class.');
        const [made] = this.statement();
        return [Object.assign(made, { dataclass: true, decoratorLine: line })];
      }
      if (type !== 'keyword') return this.simple();
      switch (value) {
        case 'if': {
          this.at++;
          const node = { kind: 'if', line, test: this.expression(), body: null, orelse: null };
          node.body = this.block('\'if\' statement', line);
          if (this.is('elif')) { this.now.value = 'if'; node.orelse = this.statement(); }
          else if (this.is('else')) node.orelse = this.elseBlock();
          return [node];
        }
        case 'elif': case 'else':
          throw syntax(line, 'invalid syntax', `This ${value} has no if to match. Check that it lines up with its if.`);
        case 'while': {
          this.at++;
          const node = { kind: 'while', line, test: this.expression() };
          this.loops++;
          node.body = this.block('\'while\' statement', line);
          this.loops--;
          return [node];
        }
        case 'for': {
          this.at++;
          const target = this.targets();
          this.need('in', this.now.type === 'name' && this.now.value === 'FROM' ? 'Python counts with range( ): for counter in range(start, stop):' : 'A Python for loop looks like this: for name in something:');
          const node = { kind: 'for', line, target, list: this.expressions() };
          this.loops++;
          node.body = this.block('\'for\' statement', line);
          this.loops--;
          return [node];
        }
        case 'def': {
          this.at++;
          const name = this.name();
          this.need('(', `Put brackets after the name: def ${name}(...):`);
          const params = this.params(')');
          this.need(')');
          if (this.take('->')) this.expression();
          const loops = this.loops;
          this.loops = 0;
          this.functions++;
          const body = this.block('function definition', line);
          this.functions--;
          this.loops = loops;
          return [{ kind: 'def', line, name, params, body, locals: assigned(body, params) }];
        }
        case 'class': {
          this.at++;
          const name = this.name();
          let base = null;
          if (this.take('(')) { if (!this.is(')')) base = this.expression(); this.need(')'); }
          this.classes.push(name);
          const body = this.block('class definition', line);
          this.classes.pop();
          return [{ kind: 'class', line, name, base, body }];
        }
        case 'try': {
          this.at++;
          const node = { kind: 'try', line, body: this.block('\'try\' statement', line), handlers: [], orelse: null, last: null };
          while (this.is('except')) {
            const at = this.now.line;
            this.at++;
            const handler = { line: at, types: null, name: null };
            if (!this.is(':')) {
              const type = this.expression();
              handler.types = type.kind === 'tuple' ? type.items : [type];
              if (this.take('as')) handler.name = this.name();
            }
            handler.body = this.block('\'except\' statement', at);
            node.handlers.push(handler);
          }
          if (this.is('else')) node.orelse = this.elseBlock();
          if (this.is('finally')) { const at = this.now.line; this.at++; node.last = this.block('\'finally\' statement', at); }
          if (!node.handlers.length && !node.last) throw syntax(line, 'expected \'except\' or \'finally\' block');
          return [node];
        }
        case 'with': case 'yield': case 'nonlocal':
          throw new Stop('SyntaxError', `this simulator can't run ${value}`, line);
        default: return this.simple();
      }
    }
    elseBlock() {
      const { line } = this.now;
      this.at++;
      if (this.is('if')) throw syntax(line, 'expected \':\'', 'Python writes ELSE IF as elif.');
      if (!this.is(':') && this.now.type !== 'newline') throw syntax(line, 'expected \':\'', 'else has no condition. Use elif if there is one.');
      return this.block('\'else\' statement', line);
    }
    params(end) {
      const params = [];
      while (!this.is(end)) {
        const param = { name: this.name(), fallback: null };
        if (end === ')' && this.take(':')) this.expression();
        if (this.take('=')) param.fallback = this.expression();
        else if (params.some(p => p.fallback)) throw syntax(this.now.line, 'parameter without a default follows parameter with a default');
        if (params.some(p => p.name === param.name)) throw syntax(this.now.line, `duplicate argument '${param.name}' in function definition`);
        params.push(param);
        if (!this.take(',')) break;
      }
      return params;
    }
    /** What a for loop stores into: one name, or several split by commas. */
    targets() {
      const { line } = this.now;
      const items = [this.primary()];
      let many = false;
      while (this.take(',')) { many = true; if (this.is('in')) break; items.push(this.primary()); }
      items.forEach(item => this.assignable(item));
      return many ? { kind: 'tuple', line, items } : items[0];
    }
    assignable(node) {
      if (['name', 'attribute', 'index'].includes(node.kind)) return;
      if (['tuple', 'list'].includes(node.kind)) { node.items.forEach(item => this.assignable(item)); return; }
      const what = { call: 'function call', constant: 'literal', binary: 'expression', unary: 'expression', compare: 'comparison', fstring: 'f-string expression' }[node.kind] || 'expression';
      const tip = node.kind === 'call' ? 'The variable goes on the left of the =, and what to store goes on the right.' : 'Only a variable, or part of one, can go on the left of the =.';
      throw syntax(node.line, `cannot assign to ${what} here. Maybe you meant '==' instead of '='?`, tip);
    }
    small() {
      const { line, type, value } = this.now;
      if (type === 'keyword') {
        const ends = () => this.now.type === 'newline' || this.is(';');
        switch (value) {
          case 'break': case 'continue':
            if (!this.loops) throw syntax(line, value === 'break' ? '\'break\' outside loop' : '\'continue\' not properly in loop');
            this.at++;
            return { kind: value, line };
          case 'pass': this.at++; return { kind: 'pass', line };
          case 'return':
            if (!this.functions) throw syntax(line, '\'return\' outside function', 'return only works inside a def. Check the indentation.');
            this.at++;
            return { kind: 'return', line, value: ends() ? null : this.expressions() };
          case 'raise': this.at++; return { kind: 'raise', line, value: ends() ? null : this.expression() };
          case 'global': {
            this.at++;
            const names = [this.name()];
            while (this.take(',')) names.push(this.name());
            return { kind: 'global', line, names };
          }
          case 'del': { this.at++; const target = this.primary(); this.assignable(target); return { kind: 'del', line, target }; }
          case 'import': case 'from': return this.importing();
          case 'assert': throw syntax(line, 'this simulator can\'t run assert');
          default:
        }
      }
      if (type === 'name' && value === 'print' && ['string', 'fstring', 'name', 'number'].includes(this.tokens[this.at + 1].type)) {
        throw syntax(line, 'Missing parentheses in call to \'print\'. Did you mean print(...)?', 'What to display goes inside brackets.');
      }
      if (type === 'name' && PSEUDOCODE[value] && this.tokens[this.at + 1].type !== 'op') throw syntax(line, 'invalid syntax', PSEUDOCODE[value]);
      const first = this.expressions();
      const op = this.now.type === 'op' ? this.now.value : '';
      if (op === ':' && ['name', 'attribute'].includes(first.kind)) { // name: type, as in a dataclass
        this.at++;
        const annotation = this.expression();
        return { kind: 'annotated', line, target: first, annotation, value: this.take('=') ? this.expressions() : null };
      }
      if (/^(\+|-|\*|\/|\/\/|%|\*\*)=$/.test(op)) {
        this.assignable(first);
        this.at++;
        return { kind: 'augmented', line, target: first, op: op.slice(0, -1), value: this.expressions() };
      }
      if (op === '=') {
        const targets = [];
        let value2 = first;
        while (this.take('=')) { this.assignable(value2); targets.push(value2); value2 = this.expressions(); }
        return { kind: 'assign', line, targets, value: value2 };
      }
      return { kind: 'expression', line, value: first };
    }
    importing() {
      const { line } = this.now;
      const names = [];
      if (this.take('import')) {
        do { const module = this.name(); names.push({ module, as: this.take('as') ? this.name() : module }); } while (this.take(','));
      } else {
        this.at++;
        const module = this.name();
        this.need('import');
        if (this.take('*')) names.push({ module, all: true });
        else do { const item = this.name(); names.push({ module, item, as: this.take('as') ? this.name() : item }); } while (this.take(','));
      }
      return { kind: 'import', line, names };
    }

    /* Expressions, from the loosest to the tightest */
    /** One expression, or a tuple of several split by commas. */
    expressions() {
      const { line } = this.now;
      const first = this.expression();
      if (!this.is(',')) return first;
      const items = [first];
      while (this.take(',')) { if (this.now.type === 'newline' || this.is('=') || this.is(')')) break; items.push(this.expression()); }
      return { kind: 'tuple', line, items };
    }
    expression() {
      const { line } = this.now;
      if (this.take('lambda')) {
        const params = this.params(':');
        this.need(':');
        return { kind: 'lambda', line, params, value: this.expression() };
      }
      const value = this.or();
      if (this.is('if')) {
        this.at++;
        const test = this.or();
        this.need('else');
        return { kind: 'choice', line, test, value, other: this.expression() };
      }
      return value;
    }
    or() {
      let left = this.and();
      while (this.is('or')) { const { line } = this.now; this.at++; left = { kind: 'or', line, left, right: this.and() }; }
      return left;
    }
    and() {
      let left = this.not();
      while (this.is('and')) { const { line } = this.now; this.at++; left = { kind: 'and', line, left, right: this.not() }; }
      return left;
    }
    not() {
      const { line } = this.now;
      return this.take('not') ? { kind: 'not', line, value: this.not() } : this.compare();
    }
    compare() {
      const { line } = this.now;
      const first = this.sum();
      const rest = [];
      for (;;) {
        let op = '';
        if (this.now.type === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(this.now.value)) op = this.tokens[this.at++].value;
        else if (this.take('in')) op = 'in';
        else if (this.is('not') && this.tokens[this.at + 1].value === 'in') { this.at += 2; op = 'not in'; }
        else if (this.take('is')) op = this.take('not') ? 'is not' : 'is';
        else break;
        rest.push({ op, value: this.sum() });
      }
      return rest.length ? { kind: 'compare', line, first, rest } : first;
    }
    chain(next, ops) {
      let left = next.call(this);
      while (this.now.type === 'op' && ops.includes(this.now.value)) {
        const { line, value: op } = this.tokens[this.at++];
        left = { kind: 'binary', line, op, left, right: next.call(this) };
      }
      return left;
    }
    sum() { return this.chain(this.product, ['+', '-']); }
    product() { return this.chain(this.unary, ['*', '/', '//', '%']); }
    unary() {
      const { line } = this.now;
      if (this.take('-')) return { kind: 'unary', line, op: '-', value: this.unary() };
      if (this.take('+')) return { kind: 'unary', line, op: '+', value: this.unary() };
      const base = this.primary();
      if (this.take('**')) return { kind: 'binary', line, op: '**', left: base, right: this.unary() };
      return base;
    }
    /** Python renames self.__name to self._ClassName__name inside a class. */
    attribute() {
      const name = this.name();
      const owner = this.classes[this.classes.length - 1];
      return owner && /^__/.test(name) && !/__$/.test(name) ? `_${owner.replace(/^_+/, '')}${name}` : name;
    }
    primary() {
      let node = this.atom();
      for (;;) {
        const { line } = this.now;
        if (this.take('.')) node = { kind: 'attribute', line, value: node, name: this.attribute() };
        else if (this.take('(')) node = Object.assign({ kind: 'call', line, value: node }, this.callArguments());
        else if (this.take('[')) { node = { kind: 'index', line, value: node, index: this.subscript() }; this.need(']'); }
        else return node;
      }
    }
    callArguments() {
      const args = [];
      const named = [];
      while (!this.is(')')) {
        if (this.now.type === 'name' && this.tokens[this.at + 1].type === 'op' && this.tokens[this.at + 1].value === '=') {
          const name = this.name();
          this.at++;
          named.push({ name, value: this.expression() });
        } else {
          if (named.length) throw syntax(this.now.line, 'positional argument follows keyword argument');
          const { line } = this.now;
          const value = this.expression();
          args.push(this.is('for') ? this.comprehension(value, 'generator', line) : value);
        }
        if (!this.take(',')) break;
      }
      if (!this.is(')')) throw this.fail(this.is('=') ? 'Use == to compare two values.' : 'Check the commas, quotes and + signs between the brackets.');
      this.at++;
      return { args, named };
    }
    subscript() {
      const { line } = this.now;
      const part = () => (this.is(':') || this.is(']') ? null : this.expression());
      const first = part();
      if (!this.is(':')) {
        if (!first) throw this.fail('Put an index between the square brackets.');
        if (!this.is(',')) return first;
        const items = [first];
        while (this.take(',')) items.push(this.expression());
        return { kind: 'tuple', line, items };
      }
      this.at++;
      const stop = part();
      const step = this.take(':') ? part() : null;
      return { kind: 'slice', line, start: first, stop, step };
    }
    comprehension(value, type, line) {
      const parts = [];
      while (this.is('for') || this.is('if')) {
        if (this.take('for')) { const target = this.targets(); this.need('in'); parts.push({ target, list: this.or() }); }
        else { this.at++; parts.push({ test: this.or() }); }
      }
      return { kind: 'comprehension', line, value, type, parts };
    }
    atom() {
      const token = this.now;
      const { type, value, line } = token;
      if (type === 'number') { this.at++; return { kind: 'constant', line, value }; }
      if (type === 'string' || type === 'fstring') {
        const parts = [];
        while (this.now.type === 'string' || this.now.type === 'fstring') {
          const next = this.tokens[this.at++];
          if (next.type === 'string') parts.push(next.value);
          else parts.push(...this.fstring(next.value, next.line));
        }
        return parts.every(p => typeof p === 'string') ? { kind: 'constant', line, value: parts.join('') } : { kind: 'fstring', line, parts };
      }
      if (type === 'name') { this.at++; return { kind: 'name', line, name: value }; }
      if (type === 'keyword' && ['True', 'False', 'None'].includes(value)) {
        this.at++;
        return { kind: 'constant', line, value: value === 'None' ? null : value === 'True' };
      }
      if (this.take('(')) {
        if (this.take(')')) return { kind: 'tuple', line, items: [] };
        const first = this.expression();
        if (this.is('for')) { const node = this.comprehension(first, 'generator', line); this.need(')'); return node; }
        if (!this.is(',')) { this.need(')'); return first; }
        const items = [first];
        while (this.take(',')) { if (this.is(')')) break; items.push(this.expression()); }
        this.need(')');
        return { kind: 'tuple', line, items };
      }
      if (this.take('[')) {
        if (this.take(']')) return { kind: 'list', line, items: [] };
        const first = this.expression();
        if (this.is('for')) { const node = this.comprehension(first, 'list', line); this.need(']'); return node; }
        const items = [first];
        while (this.take(',')) { if (this.is(']')) break; items.push(this.expression()); }
        this.need(']', 'Put a comma between the items in a list.');
        return { kind: 'list', line, items };
      }
      if (this.take('{')) {
        const items = [];
        while (!this.is('}')) {
          const key = this.expression();
          this.need(':', 'This simulator uses { } for dictionaries: {"key": value}');
          items.push([key, this.expression()]);
          if (!this.take(',')) break;
        }
        this.need('}');
        return { kind: 'dict', line, items };
      }
      throw this.fail();
    }
    /** The parts of an f-string: text, and { value, spec } for what is in { }. */
    fstring(raw, line) {
      const parts = [];
      let text = '';
      for (let i = 0; i < raw.length; i++) {
        const c = raw[i];
        if ((c === '{' || c === '}') && raw[i + 1] === c) { text += c; i++; continue; }
        if (c === '}') throw syntax(line, 'f-string: single \'}\' is not allowed');
        if (c !== '{') { text += c; if (c === '\\') text += raw[++i] || ''; continue; }
        let depth = 0;
        let quote = '';
        let end = i + 1;
        let spec = -1;
        for (; end < raw.length; end++) {
          const d = raw[end];
          if (quote) { if (d === quote) quote = ''; }
          else if (d === '"' || d === "'") quote = d;
          else if ('([{'.includes(d)) depth++;
          else if (d === '}' && !depth) break;
          else if (')]}'.includes(d)) depth--;
          else if (d === ':' && !depth && spec < 0) spec = end;
        }
        if (end >= raw.length) throw syntax(line, 'f-string: expecting \'}\'');
        const source = raw.slice(i + 1, spec < 0 ? end : spec);
        if (!source.trim()) throw syntax(line, 'f-string: valid expression required before \'}\'');
        if (text) parts.push(escapes(text));
        text = '';
        const inner = new Parser(tokenise(source.trim()).map(t => Object.assign(t, { line })));
        inner.classes = this.classes;
        const value = inner.expressions();
        if (inner.now.type !== 'newline') throw inner.fail();
        parts.push({ value, spec: spec < 0 ? '' : raw.slice(spec + 1, end) });
        i = end;
      }
      if (text) parts.push(escapes(text));
      return parts;
    }
  }

  /** The names a function stores into, which are its own local variables. */
  function assigned(body, params) {
    const names = new Set(params.map(p => p.name));
    const globals = new Set();
    const target = node => {
      if (node.kind === 'name') names.add(node.name);
      else if (node.items) node.items.forEach(target);
    };
    const visit = list => (list || []).forEach(node => {
      if (node.kind === 'assign') node.targets.forEach(target);
      else if (['augmented', 'annotated', 'for', 'del'].includes(node.kind)) target(node.target);
      else if (node.kind === 'def' || node.kind === 'class') { names.add(node.name); return; }
      else if (node.kind === 'global') node.names.forEach(n => globals.add(n));
      else if (node.kind === 'import') node.names.forEach(n => names.add(n.as));
      visit(node.body); visit(node.orelse); visit(node.last);
      (node.handlers || []).forEach(h => { if (h.name) names.add(h.name); visit(h.body); });
    });
    visit(body);
    globals.forEach(n => names.delete(n));
    return names;
  }

  /* ── Values ── */

  class Tuple { constructor(items) { this.items = items; } }
  class Range { constructor(start, stop, step) { Object.assign(this, { start, stop, step }); this.length = Math.max(0, Math.ceil((stop - start) / step)); } }
  class Dict {
    constructor() { this.map = new Map(); }
    get(key) { const e = this.map.get(hash(key)); return e && e[1]; }
    has(key) { return this.map.has(hash(key)); }
    set(key, value) { const h = hash(key); const old = this.map.get(h); this.map.set(h, [old ? old[0] : key, value]); }
    entries() { return Array.from(this.map.values()); }
  }
  class Func { constructor(node, scope, owner) { Object.assign(this, { node, scope, owner, name: node.name || '<lambda>' }); } }
  class Builtin { constructor(name, call) { Object.assign(this, { name, call }); } }
  class Bound { constructor(self, func) { Object.assign(this, { self, func }); } }
  class Class {
    constructor(name, base) { Object.assign(this, { name, base, vars: new Map(), fields: null }); }
    find(name) { for (let c = this; c; c = c.base) if (c.vars.has(name)) return c.vars.get(name); return undefined; }
    isA(other) { for (let c = this; c; c = c.base) if (c === other) return true; return false; }
  }
  let made = 0;
  class Instance { constructor(cls) { this.cls = cls; this.vars = new Map(); this.id = made++; } }
  class Super { constructor(self, cls) { Object.assign(this, { self, cls }); } }
  class ExceptionType { constructor(name) { this.name = name; } }
  class ExceptionValue { constructor(type, text) { Object.assign(this, { type, text }); } }
  class Module { constructor(name, items) { Object.assign(this, { name, items }); } }

  function hash(key) {
    if (typeof key === 'string') return `s${key}`;
    if (key === null) return 'none';
    if (['bigint', 'number', 'boolean'].includes(typeof key)) return `n${Number(key)}`;
    if (key instanceof Tuple) return `t(${key.items.map(hash).join(',')})`;
    if (key instanceof Instance) return `i${key.id}`;
    throw new PyError('TypeError', `unhashable type: '${typeName(key)}'`);
  }

  const isNumber = v => ['bigint', 'number', 'boolean'].includes(typeof v);
  const isInt = v => typeof v === 'bigint' || typeof v === 'boolean';
  const isClassLike = v => v instanceof Class || v instanceof ExceptionType || (v instanceof Builtin && v.type);

  function typeName(v) {
    if (v === null || v === undefined) return 'NoneType';
    if (v instanceof Instance) return v.cls.name;
    if (v instanceof Func) return 'function';
    if (v instanceof Bound) return 'method';
    if (v instanceof Builtin) return v.type ? 'type' : 'builtin_function_or_method';
    if (v instanceof Class || v instanceof ExceptionType) return 'type';
    if (v instanceof ExceptionValue) return v.type;
    return { bigint: 'int', number: 'float', boolean: 'bool', string: 'str' }[typeof v] ||
      (Array.isArray(v) ? 'list' : v instanceof Tuple ? 'tuple' : v instanceof Range ? 'range' : v instanceof Dict ? 'dict' : v instanceof Module ? 'module' : 'object');
  }

  function floatText(n) {
    if (Number.isNaN(n)) return 'nan';
    if (!Number.isFinite(n)) return n > 0 ? 'inf' : '-inf';
    const size = Math.abs(n);
    if (size && (size < 1e-4 || size >= 1e16)) return n.toExponential().replace(/e([+-])(\d)$/, 'e$10$2');
    return Number.isInteger(n) ? `${Object.is(n, -0) ? '-0' : n}.0` : String(n);
  }

  /** A number with a fixed number of decimal places, rounding an exact half to the even digit as Python does. */
  function fixed(n, places) {
    const size = Math.abs(n);
    if (size >= 1e21) return `${BigInt(n)}${places ? '.' + '0'.repeat(places) : ''}`;
    let text = size.toFixed(places);
    if (places < 16 && Number.isInteger(size * 2 ** (places + 1)) && Math.abs(size * 10 ** places % 1) === 0.5) {
      const down = Math.floor(size * 10 ** places);
      text = ((down % 2 ? down + 1 : down) / 10 ** places).toFixed(places);
    }
    return (n < 0 || Object.is(n, -0) ? '-' : '') + text;
  }

  /* ── Running ── */

  const FLOW = { next: Symbol('next'), stop: Symbol('stop') };

  function run(source, options = {}) {
    const inputs = (options.inputs || []).map(String);
    const state = { screen: [], error: null, trace: [], used: new Set() };
    const swaps = (options.swap || []).map(pair => pair.map(text => new Parser(tokenise(text)).expressions()));
    let steps = 0;
    let size = 0;
    let depth = 0;
    let line = 1;
    let typed = 0;

    const fail = (type, message, tip) => new PyError(type, message, line, tip);
    const show = (kind, text) => {
      size += text.length;
      if (size > MAX_OUTPUT) throw new Stop('Stopped', 'the program displays too much', line, 'Check that the loop can end.');
      state.screen.push({ kind, text });
    };
    function tick(at) {
      line = at;
      if (++steps > MAX_STEPS) throw new Stop('Stopped', 'the program ran for too long', at, 'Check that the loop can end.');
    }

    /* Scopes */
    const builtins = new Map();
    const globals = { vars: new Map(), parent: null, node: null };
    let frame = globals; // what is running now, for the "step through" panel
    function snapshot(at) {
      if (state.trace.length >= MAX_TRACE) return;
      const vars = Array.from(frame.vars).filter(([, v]) => !(v instanceof Func || v instanceof Class || v instanceof Builtin || v instanceof Module))
        .map(([name, value]) => ({ name, value: describe(value) }));
      state.trace.push({ line: at, where: frame.node ? frame.node.name : '', vars, screen: state.screen.length });
    }

    const NAME_TIPS = {
      true: 'Python spells it True, with a capital T.', false: 'Python spells it False, with a capital F.', null: 'Python uses None.', NULL: 'Python uses None.',
      TRUE: 'Python spells it True.', FALSE: 'Python spells it False.', none: 'Python spells it None, with a capital N.', LENGTH: 'Python uses len( ).', length: 'Python uses len( ).', Print: 'Python spells it print, in small letters.', Input: 'Python spells it input, in small letters.',
      string: 'Python uses str( ).', integer: 'Python uses int( ).', real: 'Python uses float( ).', this: 'Python uses self.'
    };
    function lookup(name, scope) {
      for (let s = scope; s; s = s.parent) {
        if (s.vars.has(name)) return s.vars.get(name);
        if (s === scope && s.locals && s.locals.has(name)) throw fail('UnboundLocalError', `cannot access local variable '${name}' where it is not associated with a value`, `Give ${name} a value inside the function before using it.`);
      }
      if (builtins.has(name)) return builtins.get(name);
      const near = Array.from(scope.vars.keys()).concat(Array.from(globals.vars.keys()), Array.from(builtins.keys())).find(n => n.toLowerCase().replace(/_/g, '') === name.toLowerCase().replace(/_/g, ''));
      throw fail('NameError', `name '${name}' is not defined`, NAME_TIPS[name] || (near ? `Did you mean ${near}? Capital letters and underscores matter.` : PSEUDOCODE[name] || 'Check the spelling, and that it gets a value before this line. Text needs quotes around it.'));
    }
    function store(name, value, scope) {
      if (scope.globals && scope.globals.has(name)) globals.vars.set(name, value);
      else scope.vars.set(name, value);
    }

    /* Truth, comparing and text */
    function truthy(v) {
      if (v === null || v === undefined || v === false || v === '' || v === 0 || v === 0n) return false;
      if (Array.isArray(v) || v instanceof Range) return v.length > 0;
      if (v instanceof Tuple) return v.items.length > 0;
      if (v instanceof Dict) return v.map.size > 0;
      if (v instanceof Instance && v.cls.find('__len__')) return truthy(invoke(getAttribute(v, '__len__'), []));
      return true;
    }
    function equal(a, b) {
      if (a === b) return true;
      if (isNumber(a) && isNumber(b)) return isInt(a) && isInt(b) ? BigInt(a) === BigInt(b) : Number(a) === Number(b);
      if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
      if (a instanceof Tuple && b instanceof Tuple) return equal(a.items, b.items);
      if (a instanceof Range && b instanceof Range) return equal(items(a), items(b));
      if (a instanceof Dict && b instanceof Dict) return a.map.size === b.map.size && a.entries().every(([k, v]) => b.has(k) && equal(v, b.get(k)));
      if (a instanceof Instance) {
        if (a.cls.find('__eq__')) return truthy(invoke(getAttribute(a, '__eq__'), [b]));
        if (a.cls.fields && b instanceof Instance && a.cls === b.cls) return a.cls.fields.every(f => equal(a.vars.get(f.name), b.vars.get(f.name)));
      }
      return false;
    }
    function less(a, b, op) {
      if (isNumber(a) && isNumber(b)) return a < b;
      if (typeof a === 'string' && typeof b === 'string') return a < b;
      const [x, y] = [a, b].map(v => (Array.isArray(v) ? v : v instanceof Tuple ? v.items : null));
      if (x && y && Array.isArray(a) === Array.isArray(b)) {
        for (let i = 0; i < x.length && i < y.length; i++) if (!equal(x[i], y[i])) return less(x[i], y[i], op);
        return x.length < y.length;
      }
      if (a instanceof Instance && a.cls.find('__lt__')) return truthy(invoke(getAttribute(a, '__lt__'), [b]));
      const [l, r] = op === '>' || op === '<=' ? [b, a] : [a, b]; // these two are worked out the other way round
      const words = [typeName(a), typeName(b)];
      throw fail('TypeError', `'${op}' not supported between instances of '${typeName(l)}' and '${typeName(r)}'`,
        words.includes('str') && (words.includes('int') || words.includes('float')) ? 'One of these is text. input( ) gives text, so change it with int( ) or float( ).' : '');
    }
    function compare(op, a, b) {
      switch (op) {
        case '==': return equal(a, b);
        case '!=': return !equal(a, b);
        case '<': return less(a, b, op);
        case '>': return less(b, a, op);
        case '<=': return typeof a === 'number' && Number.isNaN(a) ? false : !less(b, a, op);
        case '>=': return typeof a === 'number' && Number.isNaN(a) ? false : !less(a, b, op);
        case 'is': return a === b || (a === null && b === null);
        case 'is not': return a !== b;
        case 'in': return contains(b, a);
        default: return !contains(b, a);
      }
    }
    function contains(box, v) {
      if (typeof box === 'string') {
        if (typeof v !== 'string') throw fail('TypeError', `'in <string>' requires string as left operand, not ${typeName(v)}`);
        return box.includes(v);
      }
      if (box instanceof Dict) return box.has(v);
      return items(box).some(x => equal(x, v));
    }
    function items(v) {
      if (Array.isArray(v)) return v;
      if (v instanceof Tuple) return v.items;
      if (typeof v === 'string') return Array.from(v);
      if (v instanceof Dict) return v.entries().map(e => e[0]);
      if (v instanceof Range) {
        if (v.length > MAX_STEPS) throw new Stop('Stopped', 'the program ran for too long', line, 'This range is too big for the simulator.');
        return Array.from({ length: v.length }, (_, i) => BigInt(v.start + i * v.step));
      }
      throw fail('TypeError', `'${typeName(v)}' object is not iterable`, isNumber(v) ? 'To count up to a number, use range( ).' : '');
    }

    function text(v) {
      if (typeof v === 'string') return v;
      if (v instanceof Instance && v.cls.find('__str__')) return needText(invoke(getAttribute(v, '__str__'), []), '__str__');
      if (v instanceof ExceptionValue) return v.type === 'KeyError' ? repr(v.text) : v.text;
      return repr(v);
    }
    function needText(v, name) {
      if (typeof v !== 'string') throw fail('TypeError', `${name} returned non-string (type ${typeName(v)})`, 'It should return text, not print it.');
      return v;
    }
    function repr(v, inside = []) {
      if (v === null || v === undefined) return 'None';
      if (typeof v === 'boolean') return v ? 'True' : 'False';
      if (typeof v === 'bigint') return String(v);
      if (typeof v === 'number') return floatText(v);
      if (typeof v === 'string') {
        const quote = v.includes("'") && !v.includes('"') ? '"' : "'";
        return quote + v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(quote === "'" ? /'/g : /(?!)/g, "\\'") + quote;
      }
      if (inside.includes(v)) return Array.isArray(v) ? '[...]' : '...';
      const within = inside.concat([v]);
      if (Array.isArray(v)) return `[${v.map(x => repr(x, within)).join(', ')}]`;
      if (v instanceof Tuple) return `(${v.items.map(x => repr(x, within)).join(', ')}${v.items.length === 1 ? ',' : ''})`;
      if (v instanceof Dict) return `{${v.entries().map(([k, x]) => `${repr(k, within)}: ${repr(x, within)}`).join(', ')}}`;
      if (v instanceof Range) return `range(${v.start}, ${v.stop}${v.step === 1 ? '' : `, ${v.step}`})`;
      if (v instanceof Instance) {
        if (v.cls.find('__repr__')) return needText(invoke(getAttribute(v, '__repr__'), []), '__repr__');
        if (v.cls.fields) return `${v.cls.name}(${v.cls.fields.map(f => `${f.name}=${repr(v.vars.get(f.name), within)}`).join(', ')})`;
        return `<__main__.${v.cls.name} object at 0x${(0x7f10a0 + v.id * 48).toString(16).padStart(12, '0')}>`;
      }
      if (v instanceof Class) return `<class '__main__.${v.name}'>`;
      if (isClassLike(v)) return `<class '${v.name}'>`;
      if (v instanceof Builtin) return `<built-in function ${v.name}>`;
      if (v instanceof Func) return `<function ${v.name} at 0x0000007f20a0>`;
      if (v instanceof Bound) return `<bound method ${v.func.name}>`;
      if (v instanceof ExceptionValue) return `${v.type}(${repr(v.text)})`;
      return `<${typeName(v)}>`;
    }
    /** A short description of a value for the "step through" panel. */
    function describe(v, level = 0) {
      if (v instanceof Instance) {
        if (level > 1) return `${v.cls.name} object`;
        return `${v.cls.name}(${Array.from(v.vars).map(([k, x]) => `${k.replace(/^_\w+?(?=__)/, '')}: ${describe(x, level + 1)}`).join(', ')})`;
      }
      if (Array.isArray(v)) return level > 3 ? '[…]' : `[${v.slice(0, 12).map(x => describe(x, level + 1)).join(', ')}${v.length > 12 ? ', …' : ''}]`;
      if (v instanceof Tuple) return level > 3 ? '(…)' : `(${v.items.map(x => describe(x, level + 1)).join(', ')})`;
      return repr(v);
    }

    /* Sums */
    const OP_TIP = 'One of these is text and the other is a number. Use str( ) to join them, or int( ) or float( ) to do a calculation.';
    function badOperands(op, a, b) {
      const [x, y] = [typeName(a), typeName(b)];
      const mixed = [x, y].includes('str') && [x, y].some(t => ['int', 'float'].includes(t));
      if (op === '+' && x === 'str') return fail('TypeError', `can only concatenate str (not "${y}") to str`, mixed ? OP_TIP : `Use str( ) to turn the ${y} into text first.`);
      if (op === '+' && x === 'list') return fail('TypeError', `can only concatenate list (not "${y}") to list`, 'To add one item to a list, use append( ).');
      return fail('TypeError', `unsupported operand type(s) for ${op}: '${x}' and '${y}'`, mixed ? OP_TIP : [x, y].includes('NoneType') ? 'One of these is None. Does the function return a value?' : '');
    }
    function repeat(v, n) {
      const times = Math.max(0, Number(n));
      const length = typeof v === 'string' ? v.length : v.length;
      if (length * times > MAX_OUTPUT) throw new Stop('Stopped', 'this is too long for the simulator', line);
      return typeof v === 'string' ? v.repeat(times) : [].concat(...Array.from({ length: times }, () => v));
    }
    function binary(op, a, b) {
      if (isNumber(a) && isNumber(b)) return sums(op, a, b);
      if (op === '+') {
        if (typeof a === 'string' && typeof b === 'string') return a + b;
        if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
        if (a instanceof Tuple && b instanceof Tuple) return new Tuple(a.items.concat(b.items));
      }
      if (op === '*') {
        for (const [v, n] of [[a, b], [b, a]]) {
          if (isInt(n) && (typeof v === 'string' || Array.isArray(v))) return repeat(v, n);
          if (isInt(n) && v instanceof Tuple) return new Tuple(repeat(v.items, n));
        }
      }
      if (op === '%' && typeof a === 'string') throw fail('TypeError', 'this simulator can\'t use % with text', 'Use an f-string, or round( ).');
      const method = { '+': '__add__', '-': '__sub__' }[op];
      if (method && a instanceof Instance && a.cls.find(method)) return invoke(getAttribute(a, method), [b]);
      throw badOperands(op, a, b);
    }
    function sums(op, a, b) {
      if (isInt(a) && isInt(b) && !(op === '/' || (op === '**' && b < 0))) {
        const [x, y] = [BigInt(a), BigInt(b)];
        switch (op) {
          case '+': return x + y;
          case '-': return x - y;
          case '*': return x * y;
          case '**':
            if (y > 5000n) throw new Stop('Stopped', 'this number is too big for the simulator', line);
            return x ** y;
          default: {
            if (y === 0n) throw fail('ZeroDivisionError', op === '%' ? 'integer modulo by zero' : 'integer division or modulo by zero');
            const rest = ((x % y) + y) % y;
            return op === '%' ? rest : (x - rest) / y;
          }
        }
      }
      const [x, y] = [Number(a), Number(b)];
      if (y === 0 && ['/', '//', '%'].includes(op)) throw fail('ZeroDivisionError', op === '/' ? (isInt(a) && isInt(b) ? 'division by zero' : 'float division by zero') : op === '%' ? 'float modulo' : 'float floor division by zero', 'Check for zero before dividing.');
      switch (op) {
        case '+': return x + y;
        case '-': return x - y;
        case '*': return x * y;
        case '/': return x / y;
        case '**': return x ** y;
        default: {
          let rest = x % y;
          if (rest && (rest < 0) !== (y < 0)) rest += y;
          return op === '%' ? rest : Math.round((x - rest) / y);
        }
      }
    }

    /* Indexes */
    function place(v, length, what) {
      if (!isInt(v)) throw fail('TypeError', `${what} indices must be integers or slices, not ${typeName(v)}`, typeof v === 'number' ? 'An index has to be a whole number.' : what === 'list' ? 'To go through the items themselves, use the item, not list[item].' : '');
      const n = Number(v);
      const at = n < 0 ? n + length : n;
      if (at < 0 || at >= length) throw fail('IndexError', `${what === 'string' ? 'string' : what} index out of range`, `There ${length === 1 ? 'is 1 item' : `are ${length} items`}, so the last index is ${length - 1}. This used ${n}.`);
      return at;
    }
    function getIndex(box, node, scope) {
      if (node.kind === 'slice') {
        const list = typeof box === 'string' ? box : Array.isArray(box) ? box : box instanceof Tuple ? box.items : box instanceof Range ? items(box) : null;
        if (!list) throw fail('TypeError', `'${typeName(box)}' object is not subscriptable`);
        const [start, stop, step] = [node.start, node.stop, node.step].map(n => {
          const v = n ? evaluate(n, scope) : null;
          if (v !== null && !isInt(v)) throw fail('TypeError', 'slice indices must be integers or None or have an __index__ method');
          return v === null ? null : Number(v);
        });
        const by = step ?? 1;
        if (!by) throw fail('ValueError', 'slice step cannot be zero');
        const size2 = list.length;
        const limit = (v, fallback) => (v === null ? fallback : v < 0 ? Math.max(v + size2, by < 0 ? -1 : 0) : Math.min(v, by < 0 ? size2 - 1 : size2));
        const from = limit(start, by < 0 ? size2 - 1 : 0);
        const to = limit(stop, by < 0 ? -1 : size2);
        const picked = [];
        for (let i = from; by < 0 ? i > to : i < to; i += by) picked.push(list[i]);
        return typeof box === 'string' ? picked.join('') : box instanceof Tuple ? new Tuple(picked) : picked;
      }
      const index = evaluate(node, scope);
      if (Array.isArray(box)) return box[place(index, box.length, 'list')];
      if (box instanceof Tuple) return box.items[place(index, box.items.length, 'tuple')];
      if (typeof box === 'string') return box[place(index, box.length, 'string')];
      if (box instanceof Range) return BigInt(box.start + place(index, box.length, 'range object') * box.step);
      if (box instanceof Dict) { if (!box.has(index)) throw Object.assign(fail('KeyError', repr(index)), { value: index }); return box.get(index); }
      throw fail('TypeError', `'${typeName(box)}' object is not subscriptable`, box instanceof Builtin || box instanceof Func || box instanceof Bound ? 'Use round brackets to call it.' : isNumber(box) ? 'Square brackets only work on a list or text.' : '');
    }

    /* Attributes and methods */
    function getAttribute(v, name) {
      if (v instanceof Instance || v instanceof Super) {
        const self = v instanceof Super ? v.self : v;
        if (!(v instanceof Super) && self.vars.has(name)) return self.vars.get(name);
        const cls = v instanceof Super ? v.cls.base : v.cls;
        const found = cls && cls.find(name);
        if (found !== undefined && !(v instanceof Super && found && !(found instanceof Func))) return found instanceof Func ? new Bound(self, found) : found;
        if (v instanceof Super && name === '__init__') return new Builtin('__init__', args => { if (cls && cls.fields) fillFields(self, cls, args, []); return null; });
        const hidden = Array.from(self.vars.keys()).find(k => k.endsWith(name) && /^_\w+__/.test(k));
        throw fail('AttributeError', `'${typeName(self)}' object has no attribute '${name}'`, hidden ? 'It is private, because its name starts with two underscores.' : nearName(name, Array.from(self.vars.keys()).concat(cls ? Array.from(cls.vars.keys()) : [])));
      }
      if (v instanceof Class) {
        const found = v.find(name);
        if (found !== undefined) return found;
        if (name === '__name__') return v.name;
        throw fail('AttributeError', `type object '${v.name}' has no attribute '${name}'`);
      }
      if (v instanceof Module) {
        if (name in v.items) return v.items[name];
        throw fail('AttributeError', `module '${v.name}' has no attribute '${name}'`);
      }
      const methods = typeof v === 'string' ? strings : Array.isArray(v) ? lists : v instanceof Dict ? dicts : null;
      if (methods && Object.prototype.hasOwnProperty.call(methods, name)) return new Builtin(name, (args, named) => methods[name](v, args, named));
      if (v instanceof Tuple && (name === 'index' || name === 'count')) return new Builtin(name, args => lists[name](v.items, args));
      throw fail('AttributeError', `'${typeName(v)}' object has no attribute '${name}'`,
        name === 'length' || name === 'len' ? 'Python uses len( ), with the list or text inside the brackets.' : /^push|add$/i.test(name) && Array.isArray(v) ? 'To add to the end of a list, use append( ).' : methods ? nearName(name, Object.keys(methods)) : '');
    }
    function nearName(name, names) {
      const plain = n => n.toLowerCase().replace(/_/g, '');
      const near = names.find(n => plain(n) === plain(name));
      return near ? `Did you mean ${near}? Capital letters and underscores matter.` : '';
    }

    const count = (name, args, low, high = low) => {
      if (args.length < low || args.length > high) throw fail('TypeError', `${name}() takes ${low === high ? (low === 0 ? 'no arguments' : low === 1 ? 'exactly one argument' : `exactly ${low} arguments`) : `from ${low} to ${high} arguments`} (${args.length} given)`);
    };
    const wantText = (v, name) => { if (typeof v !== 'string') throw fail('TypeError', `${name}() argument must be str, not ${typeName(v)}`); return v; };
    const SPACE = /\s/;
    const trim = (v, chars, left, right) => {
      let [a, b] = [0, v.length];
      const drop = c => (chars === null || chars === undefined ? SPACE.test(c) : chars.includes(c));
      while (left && a < b && drop(v[a])) a++;
      while (right && b > a && drop(v[b - 1])) b--;
      return v.slice(a, b);
    };
    const pad = (v, args, side) => {
      const width = Number(args[0]);
      const fill = args[1] === undefined ? ' ' : args[1];
      const spare = Math.max(0, width - v.length);
      const left = side === 'left' ? 0 : side === 'right' ? spare : Math.floor(spare / 2) + (spare & width & 1);
      return fill.repeat(left) + v + fill.repeat(spare - left);
    };
    const strings = {
      upper: v => v.toUpperCase(), lower: v => v.toLowerCase(),
      strip: (v, a) => trim(v, a[0], true, true), lstrip: (v, a) => trim(v, a[0], true, false), rstrip: (v, a) => trim(v, a[0], false, true),
      capitalize: v => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase(),
      title: v => v.toLowerCase().replace(/[a-z\u00c0-\u024f]+/gi, w => w[0].toUpperCase() + w.slice(1)),
      swapcase: v => Array.from(v).map(c => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(''),
      split(v, a) {
        if (a[0] === undefined || a[0] === null) return v.trim() ? v.trim().split(/\s+/) : [];
        if (a[0] === '') throw fail('ValueError', 'empty separator');
        return v.split(wantText(a[0], 'split'));
      },
      join(v, a) {
        count('join', a, 1);
        return items(a[0]).map((x, i) => { if (typeof x !== 'string') throw fail('TypeError', `sequence item ${i}: expected str instance, ${typeName(x)} found`); return x; }).join(v);
      },
      replace(v, a) { count('replace', a, 2, 3); a.slice(0, 2).forEach(x => wantText(x, 'replace')); return v.split(a[0]).join(a[1]); },
      find: (v, a) => BigInt(v.indexOf(wantText(a[0], 'find'), Number(a[1] ?? 0))),
      rfind: (v, a) => BigInt(v.lastIndexOf(wantText(a[0], 'rfind'))),
      index(v, a) { const at = v.indexOf(wantText(a[0], 'index')); if (at < 0) throw fail('ValueError', 'substring not found'); return BigInt(at); },
      count: (v, a) => BigInt(v.split(wantText(a[0], 'count')).length - 1),
      startswith: (v, a) => v.startsWith(wantText(a[0], 'startswith')), endswith: (v, a) => v.endsWith(wantText(a[0], 'endswith')),
      isdigit: v => /^\d+$/.test(v), isnumeric: v => /^\d+$/.test(v), isdecimal: v => /^\d+$/.test(v), isalpha: v => /^\p{L}+$/u.test(v), isalnum: v => /^[\p{L}\d]+$/u.test(v),
      isspace: v => /^\s+$/.test(v), isupper: v => v === v.toUpperCase() && v !== v.toLowerCase(), islower: v => v === v.toLowerCase() && v !== v.toUpperCase(),
      zfill: (v, a) => (/^[+-]/.test(v) ? v[0] + v.slice(1).padStart(Number(a[0]) - 1, '0') : v.padStart(Number(a[0]), '0')),
      ljust: (v, a) => pad(v, a, 'left'), rjust: (v, a) => pad(v, a, 'right'), center: (v, a) => pad(v, a, 'centre'),
      format(v, a, named) {
        let next = 0;
        return v.replace(/\{\{|\}\}|\{(\w*)(?::([^{}]*))?\}/g, (all, key, spec) => {
          if (all === '{{' || all === '}}') return all[0];
          const byName = named.find(n => n.name === key);
          const at = key === '' ? next++ : Number(key);
          if (!byName && a[at] === undefined) throw fail('IndexError', `Replacement index ${at} out of range for positional args tuple`);
          return format(byName ? byName.value : a[at], spec || '');
        });
      }
    };
    const lists = {
      append(v, a) { count('list.append', a, 1); v.push(a[0]); return null; },
      extend(v, a) { count('list.extend', a, 1); v.push(...items(a[0])); return null; },
      insert(v, a) { count('insert', a, 2); if (!isInt(a[0])) throw fail('TypeError', `'${typeName(a[0])}' object cannot be interpreted as an integer`); v.splice(Number(a[0]), 0, a[1]); return null; },
      pop(v, a) {
        if (!v.length) throw fail('IndexError', 'pop from empty list');
        const at = a.length ? place(a[0], v.length, 'pop') : v.length - 1;
        return v.splice(at, 1)[0];
      },
      remove(v, a) { const at = v.findIndex(x => equal(x, a[0])); if (at < 0) throw fail('ValueError', 'list.remove(x): x not in list'); v.splice(at, 1); return null; },
      index(v, a) { const at = v.findIndex(x => equal(x, a[0])); if (at < 0) throw fail('ValueError', `${repr(a[0])} is not in list`); return BigInt(at); },
      count: (v, a) => BigInt(v.filter(x => equal(x, a[0])).length),
      clear(v) { v.length = 0; return null; }, copy: v => v.slice(), reverse(v) { v.reverse(); return null; },
      sort(v, a, named) { const sorted = sortItems(v, named); sorted.forEach((x, i) => { v[i] = x; }); return null; }
    };
    const dicts = {
      get: (v, a) => (v.has(a[0]) ? v.get(a[0]) : a[1] ?? null), keys: v => items(v), values: v => v.entries().map(e => e[1]),
      items: v => v.entries().map(e => new Tuple(e.slice())),
      pop(v, a) {
        if (!v.has(a[0])) { if (a.length > 1) return a[1]; throw fail('KeyError', repr(a[0])); }
        const value = v.get(a[0]);
        v.map.delete(hash(a[0]));
        return value;
      },
      update(v, a) { a[0].entries().forEach(([k, x]) => v.set(k, x)); return null; }, clear(v) { v.map.clear(); return null; },
      copy(v) { const d = new Dict(); v.entries().forEach(([k, x]) => d.set(k, x)); return d; }
    };
    const option = (named, name) => { const found = (named || []).find(n => n.name === name); return found ? found.value : undefined; };
    function sortItems(list, named) {
      const key = option(named, 'key');
      const order = list.map(x => [key ? invoke(key, [x]) : x, x]);
      const flip = truthy(option(named, 'reverse') ?? false);
      order.sort((a, b) => (less(a[0], b[0], '<') ? -1 : less(b[0], a[0], '<') ? 1 : 0) * (flip ? -1 : 1));
      return order.map(x => x[1]);
    }

    function format(v, spec) {
      if (!spec) return text(v);
      const m = spec.match(/^(?:(.)?([<>^=]))?([+ -])?(0)?(\d+)?(,)?(?:\.(\d+))?([a-z%])?$/i);
      if (!m) throw fail('ValueError', 'Invalid format specifier');
      const [, fill, align, sign, zero, width, comma, places, type] = m;
      const number = isNumber(v);
      let body;
      if (!number) {
        if (type && type !== 's') throw fail('ValueError', `Unknown format code '${type}' for object of type '${typeName(v)}'`, typeof v === 'string' ? 'This is text, not a number.' : '');
        body = text(v);
        if (places !== undefined) body = body.slice(0, Number(places));
      } else if (type === 's' || (type === 'd' && !isInt(v))) throw fail('ValueError', `Unknown format code '${type}' for object of type '${typeName(v)}'`);
      else if (type === '%') body = `${fixed(Number(v) * 100, Number(places ?? 6))}%`;
      else if (/^[fF]$/.test(type || '')) body = fixed(Number(v), Number(places ?? 6));
      else if (type === 'b' || type === 'x' || type === 'o') body = BigInt(v).toString({ b: 2, x: 16, o: 8 }[type]);
      else if (places !== undefined) { const n = Number(v); body = floatText(Number(n.toPrecision(Number(places) || 1))).replace(/\.0$/, ''); }
      else body = typeof v === 'boolean' ? String(Number(v)) : repr(v);
      if (number && comma) body = body.replace(/\d+/, d => d.replace(/\B(?=(\d{3})+$)/g, ','));
      if (number && sign === '+' && !body.startsWith('-')) body = `+${body}`;
      const spare = Math.max(0, Number(width || 0) - body.length);
      if (zero && !align && number) return body.replace(/^([+-]?)/, (_, s) => s + '0'.repeat(spare));
      const padding = fill || ' ';
      const side = align || (number ? '>' : '<');
      const left = side === '>' ? spare : side === '^' ? Math.floor(spare / 2) : 0;
      return padding.repeat(left) + body + padding.repeat(spare - left);
    }

    /* Python's own functions */
    const add = (name, call, type) => { const made2 = new Builtin(name, call); if (type) made2.type = type; builtins.set(name, made2); return made2; };
    const listArgs = args => (args.length === 1 ? items(args[0]) : args);
    function extreme(name, args, named, better) {
      if (!args.length) throw fail('TypeError', `${name} expected at least 1 argument, got 0`);
      const list = listArgs(args);
      if (!list.length) {
        const fallback = option(named, 'default');
        if (fallback !== undefined) return fallback;
        throw fail('ValueError', `${name}() iterable argument is empty`);
      }
      const key = option(named, 'key');
      const value = x => (key ? invoke(key, [x]) : x);
      return list.slice(1).reduce((best, x) => (better(value(x), value(best)) ? x : best), list[0]);
    }
    add('print', (args, named) => {
      const [sep, end] = [option(named, 'sep') ?? ' ', option(named, 'end') ?? '\n'];
      show('print', args.map(text).join(sep) + end);
      return null;
    });
    add('input', args => {
      count('input', args, 0, 1);
      state.used.add('input');
      if (args.length && text(args[0])) show('prompt', text(args[0]));
      if (typed >= inputs.length) {
        throw fail('EOFError', 'the program asked for more input than the user typed', inputs.length ? `The user only typed ${inputs.length} thing${inputs.length === 1 ? '' : 's'}. Compare the RECEIVE lines in the pseudocode.` : 'Nothing is typed in for this question.');
      }
      show('typed', `${inputs[typed]}\n`);
      return inputs[typed++];
    });
    add('int', args => {
      if (!args.length) return 0n;
      const v = args[0];
      if (isInt(v)) return BigInt(v);
      if (typeof v === 'number') return BigInt(Math.trunc(v));
      if (typeof v !== 'string') throw fail('TypeError', `int() argument must be a string, a bytes-like object or a real number, not '${typeName(v)}'`);
      if (args.length > 1) {
        const base = Number(args[1]);
        const n = parseInt(v, base);
        if (Number.isNaN(n)) throw fail('ValueError', `invalid literal for int() with base ${base}: ${repr(v)}`);
        return BigInt(n);
      }
      if (!/^\s*[+-]?\d+\s*$/.test(v)) throw fail('ValueError', `invalid literal for int() with base 10: ${repr(v)}`, /^\s*[+-]?\d*\.\d+\s*$/.test(v) ? 'This has a decimal point, so it needs float( ), not int( ).' : 'int( ) only works on text that is a whole number.');
      return BigInt(v.trim().replace(/^\+/, ''));
    }, 'int');
    add('float', args => {
      if (!args.length) return 0;
      const v = args[0];
      if (isNumber(v)) return Number(v);
      if (typeof v !== 'string') throw fail('TypeError', `float() argument must be a string or a real number, not '${typeName(v)}'`);
      if (!/^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(v)) throw fail('ValueError', `could not convert string to float: ${repr(v)}`);
      return Number(v);
    }, 'float');
    add('str', args => (args.length ? text(args[0]) : ''), 'str');
    add('bool', args => (args.length ? truthy(args[0]) : false), 'bool');
    add('len', args => {
      count('len', args, 1);
      const v = args[0];
      if (typeof v === 'string' || Array.isArray(v) || v instanceof Range) return BigInt(v.length);
      if (v instanceof Tuple) return BigInt(v.items.length);
      if (v instanceof Dict) return BigInt(v.map.size);
      if (v instanceof Instance && v.cls.find('__len__')) return invoke(getAttribute(v, '__len__'), []);
      throw fail('TypeError', `object of type '${typeName(v)}' has no len()`);
    });
    add('range', args => {
      count('range', args, 1, 3);
      args.forEach(a => { if (!isInt(a)) throw fail('TypeError', `'${typeName(a)}' object cannot be interpreted as an integer`, Array.isArray(a) ? 'range( ) needs a number, such as the len( ) of the list.' : typeof a === 'string' ? 'This is text. Change it with int( ).' : 'range( ) only counts in whole numbers.'); });
      const [a, b, c] = args.map(Number);
      if (c === 0) throw fail('ValueError', 'range() arg 3 must not be zero');
      return args.length === 1 ? new Range(0, a, 1) : new Range(a, b, c ?? 1);
    }, 'range');
    add('sum', args => { state.used.add('sum'); return items(args[0]).reduce((t, x) => binary('+', t, x), args[1] ?? 0n); });
    add('min', (args, named) => { state.used.add('min'); return extreme('min', args, named, (a, b) => less(a, b, '<')); });
    add('max', (args, named) => { state.used.add('max'); return extreme('max', args, named, (a, b) => less(b, a, '>')); });
    add('abs', args => { const v = args[0]; if (!isNumber(v)) throw fail('TypeError', `bad operand type for abs(): '${typeName(v)}'`); return isInt(v) ? (v < 0n ? -BigInt(v) : BigInt(v)) : Math.abs(v); });
    add('round', args => {
      count('round', args, 1, 2);
      const [v, places] = args;
      if (!isNumber(v)) throw fail('TypeError', `type ${typeName(v)} doesn't define __round__ method`, typeof v === 'string' ? 'round( ) needs a number, not text.' : '');
      if (places === undefined || places === null) return isInt(v) ? BigInt(v) : BigInt(fixed(v, 0));
      if (isInt(v) && places >= 0n) return BigInt(v);
      if (places < 0n) { const by = 10 ** -Number(places); const n = Number(fixed(Number(v) / by, 0)) * by; return isInt(v) ? BigInt(n) : n; }
      return Number(fixed(v, Math.min(Number(places), 100)));
    });
    add('sorted', (args, named) => { state.used.add('sorted'); return sortItems(items(args[0]), named); });
    add('reversed', args => items(args[0]).slice().reverse());
    add('enumerate', (args, named) => { const from = args[1] ?? option(named, 'start') ?? 0n; return items(args[0]).map((x, i) => new Tuple([from + BigInt(i), x])); });
    add('zip', args => { const all = args.map(items); return Array.from({ length: Math.min(...all.map(l => l.length)) }, (_, i) => new Tuple(all.map(l => l[i]))); });
    add('map', args => items(args[1]).map(x => invoke(args[0], [x])));
    add('filter', args => items(args[1]).filter(x => truthy(args[0] === null ? x : invoke(args[0], [x]))));
    add('any', args => items(args[0]).some(truthy));
    add('all', args => items(args[0]).every(truthy));
    add('list', args => (args.length ? items(args[0]).slice() : []), 'list');
    add('tuple', args => new Tuple(args.length ? items(args[0]).slice() : []), 'tuple');
    add('dict', (args, named) => { const d = args.length && args[0] instanceof Dict ? dicts.copy(args[0]) : new Dict(); named.forEach(n => d.set(n.name, n.value)); return d; }, 'dict');
    add('ord', args => { if (typeof args[0] !== 'string' || args[0].length !== 1) throw fail('TypeError', `ord() expected a character, but ${typeof args[0] === 'string' ? `string of length ${args[0].length}` : typeName(args[0])} found`); return BigInt(args[0].codePointAt(0)); });
    add('chr', args => { if (!isInt(args[0])) throw fail('TypeError', `'${typeName(args[0])}' object cannot be interpreted as an integer`); return String.fromCodePoint(Number(args[0])); });
    add('pow', args => binary('**', args[0], args[1]));
    add('divmod', args => new Tuple([binary('//', args[0], args[1]), binary('%', args[0], args[1])]));
    add('bin', args => `0b${BigInt(args[0]).toString(2)}`);
    add('repr', args => repr(args[0]));
    add('format', args => format(args[0], args[1] || ''));
    add('type', args => (args[0] instanceof Instance ? args[0].cls : builtins.get(typeName(args[0])) || new ExceptionType(typeName(args[0]))));
    add('isinstance', args => {
      const [v, types] = args;
      return (types instanceof Tuple ? types.items : [types]).some(t => (t instanceof Class ? v instanceof Instance && v.cls.isA(t)
        : t instanceof ExceptionType ? v instanceof ExceptionValue && isKind(v.type, t.name) : t instanceof Builtin && t.type && (t.type === typeName(v) || (t.type === 'int' && typeof v === 'boolean'))));
    });
    add('super', () => null);
    add('object', () => null, 'object');
    Object.keys(PARENTS).forEach(name => builtins.set(name, new ExceptionType(name)));
    builtins.set('__name__', '__main__');

    const isKind = (type, name) => { for (let t = type; t; t = PARENTS[t]) if (t === name) return true; return false; };
    const only = (name, call) => new Builtin(name, args => { if (!isNumber(args[0])) throw fail('TypeError', `must be real number, not ${typeName(args[0])}`); return call(Number(args[0])); });
    const nothing = new Builtin('type hint', () => null);
    const MODULES = {
      dataclasses: { dataclass: nothing },
      typing: { List: nothing, Optional: nothing, Dict: nothing },
      math: {
        pi: Math.PI, e: Math.E, floor: only('floor', n => BigInt(Math.floor(n))), ceil: only('ceil', n => BigInt(Math.ceil(n))), trunc: only('trunc', n => BigInt(Math.trunc(n))),
        sqrt: only('sqrt', n => { if (n < 0) throw fail('ValueError', 'math domain error'); return Math.sqrt(n); }),
        pow: new Builtin('pow', args => Number(args[0]) ** Number(args[1]))
      }
    };

    /* Calling */
    function bind(func, args, named) {
      const { params } = func.node;
      const vars = new Map();
      const method = func.owner && args.length ? 1 : 0;
      const names = params.map(p => p.name);
      if (args.length > params.length) {
        const wanted = params.length;
        throw fail('TypeError', `${func.label || func.name}() takes ${wanted} positional argument${wanted === 1 ? '' : 's'} but ${args.length} ${args.length === 1 ? 'was' : 'were'} given`, method && names[0] !== 'self' ? 'A method\'s first parameter has to be self.' : '');
      }
      args.forEach((a, i) => vars.set(params[i].name, a));
      named.forEach(n => {
        if (!names.includes(n.name)) throw fail('TypeError', `${func.label || func.name}() got an unexpected keyword argument '${n.name}'`);
        if (vars.has(n.name)) throw fail('TypeError', `${func.label || func.name}() got multiple values for argument '${n.name}'`);
        vars.set(n.name, n.value);
      });
      const missing = [];
      params.forEach((p, i) => { if (!vars.has(p.name)) { if (p.fallback) vars.set(p.name, func.defaults[i]); else missing.push(`'${p.name}'`); } });
      if (missing.length) {
        const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')}${missing.length > 2 ? ',' : ''} and ${missing[missing.length - 1]}` : missing[0];
        throw fail('TypeError', `${func.label || func.name}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${list}`);
      }
      return vars;
    }
    function invoke(f, args, named = []) {
      if (f instanceof Builtin) return f.call(args, named);
      if (f instanceof Bound) return invoke(f.func, [f.self].concat(args), named);
      if (f instanceof Class) return create(f, args, named);
      if (f instanceof ExceptionType) return new ExceptionValue(f.name, args.length ? (f.name === 'KeyError' ? args[0] : text(args[0])) : '');
      if (!(f instanceof Func)) throw fail('TypeError', `'${typeName(f)}' object is not callable`, Array.isArray(f) || typeof f === 'string' ? 'Use square brackets for an index: [ ]' : isNumber(f) ? 'Is a * missing before the bracket?' : '');
      const at = line;
      const scope = { vars: bind(f, args, named), parent: f.scope, node: f.node, locals: f.node.locals || null, globals: new Set(), owner: f.owner };
      if (f.node.kind === 'lambda') return evaluate(f.node.value, scope);
      if (++depth > MAX_DEPTH) throw fail('RecursionError', 'maximum recursion depth exceeded', 'The function keeps calling itself. Check that it can reach a return without another call.');
      const before = frame;
      frame = scope;
      state.used.add('call');
      if (before === scope.parent && f.node.name) state.used.add(`call ${f.node.name}`);
      const flow = block(f.node.body, scope);
      frame = before;
      depth--;
      line = at;
      return flow && flow.returned !== undefined ? flow.returned : null;
    }
    function fillFields(self, cls, args, named) {
      const func = { name: '__init__', label: `${cls.name}.__init__`, node: { params: [{ name: 'self' }].concat(cls.fields) }, defaults: [undefined].concat(cls.fields.map(f => f.value)) };
      const vars = bind(func, [self].concat(args), named);
      cls.fields.forEach(f => self.vars.set(f.name, vars.get(f.name)));
    }
    function create(cls, args, named) {
      const self = new Instance(cls);
      state.used.add('object');
      const init = cls.find('__init__');
      if (init) invoke(init, [self].concat(args), named);
      else if (cls.fields) fillFields(self, cls, args, named);
      else if (args.length || named.length) throw fail('TypeError', `${cls.name}() takes no arguments`, 'The class has no __init__ method, with two underscores on each side of init.');
      return self;
    }

    /* Expressions */
    /** If this value is one the test swaps, its replacement, so typed-in answers don't pass. */
    function swapped(value) {
      for (const [from, to] of swaps) if (typeName(value) === typeName(constantOf(from)) && equal(value, constantOf(from))) return constantOf(to);
      return value;
    }
    function constantOf(node) {
      if (node.kind === 'list') return node.items.map(constantOf);
      if (node.kind === 'unary') return -constantOf(node.value);
      return node.value;
    }
    function evaluate(node, scope) {
      if (node.line) line = node.line;
      switch (node.kind) {
        case 'constant': return swaps.length ? swapped(node.value) : node.value;
        case 'name': return lookup(node.name, scope);
        case 'fstring': return node.parts.map(p => (typeof p === 'string' ? p : format(evaluate(p.value, scope), p.spec))).join('');
        case 'list': {
          // Only a list typed in as values can be swapped, and it is checked before the values in it are.
          if (swaps.length && node.items.length) {
            const plain = n => n.kind === 'constant' || (n.kind === 'unary' && plain(n.value)) || (n.kind === 'list' && n.items.every(plain));
            if (plain(node)) { const before = constantOf(node); const after = swapped(before); if (after !== before) return after; }
          }
          return node.items.map(x => evaluate(x, scope));
        }
        case 'tuple': return new Tuple(node.items.map(x => evaluate(x, scope)));
        case 'dict': { const d = new Dict(); node.items.forEach(([k, v]) => d.set(evaluate(k, scope), evaluate(v, scope))); return d; }
        case 'attribute': return getAttribute(evaluate(node.value, scope), node.name);
        case 'index': { const box = evaluate(node.value, scope); return getIndex(box, node.index, scope); }
        case 'call': {
          if (node.value.kind === 'name' && node.value.name === 'super' && !node.args.length) {
            let s = scope;
            while (s && !s.owner) s = s.parent;
            if (!s) throw fail('RuntimeError', 'super(): no arguments', 'super( ) only works inside a method.');
            return new Super(s.vars.get(s.node.params[0].name), s.owner);
          }
          const f = evaluate(node.value, scope);
          const args = node.args.map(a => evaluate(a, scope));
          const named = node.named.map(n => ({ name: n.name, value: evaluate(n.value, scope) }));
          line = node.line;
          return invoke(f, args, named);
        }
        case 'lambda': return Object.assign(new Func(node, scope, null), { defaults: node.params.map(p => p.fallback && evaluate(p.fallback, scope)) });
        case 'choice': return evaluate(truthy(evaluate(node.test, scope)) ? node.value : node.other, scope);
        case 'or': { const left = evaluate(node.left, scope); return truthy(left) ? left : evaluate(node.right, scope); }
        case 'and': { const left = evaluate(node.left, scope); return truthy(left) ? evaluate(node.right, scope) : left; }
        case 'not': return !truthy(evaluate(node.value, scope));
        case 'compare': {
          let left = evaluate(node.first, scope);
          for (const { op, value } of node.rest) {
            const right = evaluate(value, scope);
            if (!compare(op, left, right)) return false;
            left = right;
          }
          return true;
        }
        case 'binary': { const a = evaluate(node.left, scope); const b = evaluate(node.right, scope); line = node.line; return binary(node.op, a, b); }
        case 'unary': {
          const v = evaluate(node.value, scope);
          if (!isNumber(v)) throw fail('TypeError', `bad operand type for unary ${node.op}: '${typeName(v)}'`);
          return node.op === '+' ? (isInt(v) ? BigInt(v) : v) : isInt(v) ? -BigInt(v) : -v;
        }
        case 'comprehension': {
          state.used.add('loop');
          const inner = { vars: new Map(), parent: scope, node: scope.node, owner: null };
          const list = [];
          const go = i => {
            if (i === node.parts.length) { tick(node.line); list.push(evaluate(node.value, inner)); return; }
            const part = node.parts[i];
            if (part.test) { if (truthy(evaluate(part.test, inner))) go(i + 1); return; }
            items(evaluate(part.list, inner)).forEach(x => { assign(part.target, x, inner); go(i + 1); });
          };
          go(0);
          return list;
        }
        default: throw fail('SyntaxError', 'this simulator can\'t run this');
      }
    }
    function assign(target, value, scope) {
      if (target.kind === 'name') { store(target.name, value, scope); return; }
      if (target.kind === 'attribute') {
        const owner = evaluate(target.value, scope);
        if (!(owner instanceof Instance || owner instanceof Class)) throw fail('AttributeError', `'${typeName(owner)}' object has no attribute '${target.name}'`);
        owner.vars.set(target.name, value);
        return;
      }
      if (target.kind === 'index') {
        const box = evaluate(target.value, scope);
        if (target.index.kind === 'slice') throw fail('TypeError', 'this simulator can\'t store into a slice');
        const index = evaluate(target.index, scope);
        if (Array.isArray(box)) {
          if (isInt(index) && Number(index) === box.length) throw fail('IndexError', 'list assignment index out of range', 'To add an item to the end of a list, use append( ).');
          box[place(index, box.length, 'list')] = value;
        } else if (box instanceof Dict) box.set(index, value);
        else throw fail('TypeError', `'${typeName(box)}' object does not support item assignment`);
        return;
      }
      const values = items(value);
      if (values.length !== target.items.length) throw fail('ValueError', values.length > target.items.length ? `too many values to unpack (expected ${target.items.length})` : `not enough values to unpack (expected ${target.items.length}, got ${values.length})`);
      target.items.forEach((t, i) => assign(t, values[i], scope));
    }

    /* Statements. A block gives back nothing, FLOW.next, FLOW.stop or { returned }. */
    function block(list, scope) {
      for (const node of list) { const flow = execute(node, scope); if (flow) return flow; }
      return null;
    }
    function execute(node, scope) {
      tick(node.line);
      const done = () => { snapshot(node.line); return null; };
      switch (node.kind) {
        case 'expression': {
          const v = evaluate(node.value, scope);
          // A method or function named without its brackets does nothing, silently. That is worth pointing out.
          if (v instanceof Bound || (v instanceof Builtin && !v.type) || v instanceof Func) state.idle = { line: node.line, name: v.name || v.func.name };
          return done();
        }
        case 'assign': { const v = evaluate(node.value, scope); node.targets.forEach(t => assign(t, v, scope)); return done(); }
        case 'annotated':
          if (node.value) assign(node.target, evaluate(node.value, scope), scope);
          return done();
        case 'augmented': {
          const now = evaluate(node.target, scope);
          const by = evaluate(node.value, scope);
          line = node.line;
          if (node.op === '+' && Array.isArray(now)) { now.push(...items(by)); return done(); }
          assign(node.target, binary(node.op, now, by), scope);
          return done();
        }
        case 'if': {
          state.used.add('if');
          const yes = truthy(evaluate(node.test, scope));
          snapshot(node.line);
          return yes ? block(node.body, scope) : node.orelse ? block(node.orelse, scope) : null;
        }
        case 'while':
          state.used.add('loop');
          state.used.add('while');
          for (;;) {
            tick(node.line);
            const yes = truthy(evaluate(node.test, scope));
            snapshot(node.line);
            if (!yes) return null;
            const flow = block(node.body, scope);
            if (flow === FLOW.stop) return null;
            if (flow && flow !== FLOW.next) return flow;
          }
        case 'for': {
          state.used.add('loop');
          state.used.add('for');
          const list = evaluate(node.list, scope);
          const values = items(list);
          for (let i = 0; i < values.length; i++) {
            tick(node.line);
            assign(node.target, values[i], scope);
            snapshot(node.line);
            const flow = block(node.body, scope);
            if (flow === FLOW.stop) return null;
            if (flow && flow !== FLOW.next) return flow;
          }
          return null;
        }
        case 'break': snapshot(node.line); return FLOW.stop;
        case 'continue': snapshot(node.line); return FLOW.next;
        case 'pass': return null;
        case 'return': { const v = node.value ? evaluate(node.value, scope) : null; snapshot(node.line); return { returned: v }; }
        case 'def': {
          state.used.add('def');
          const owner = scope.cls || null;
          const f = Object.assign(new Func(node, scope.cls ? scope.parent : scope, owner), { label: owner ? `${owner.name}.${node.name}` : node.name });
          f.defaults = node.params.map(p => p.fallback && evaluate(p.fallback, scope));
          store(node.name, f, scope);
          return null;
        }
        case 'class': {
          state.used.add('class');
          const base = node.base ? evaluate(node.base, scope) : null;
          if (base instanceof ExceptionType) throw fail('TypeError', 'this simulator can\'t make new kinds of exception');
          if (node.base && !(base instanceof Class) && !(base instanceof Builtin && base.type === 'object')) throw fail('TypeError', `can't inherit from '${typeName(base)}'`);
          const cls = new Class(node.name, base instanceof Class ? base : null);
          if (cls.base) state.used.add('inherit');
          block(node.body, { vars: cls.vars, parent: scope, node: null, cls });
          if (node.dataclass) {
            if (!scopeHas('dataclass', scope)) throw new PyError('NameError', 'name \'dataclass\' is not defined', node.decoratorLine, 'Start the program with: from dataclasses import dataclass');
            state.used.add('dataclass');
            const own = node.body.filter(n => n.kind === 'annotated').map(n => ({ name: n.target.name, fallback: Boolean(n.value), value: n.value ? cls.vars.get(n.target.name) : undefined }));
            cls.fields = ((cls.base && cls.base.fields) || []).concat(own);
          }
          store(node.name, cls, scope);
          return null;
        }
        case 'import':
          node.names.forEach(n => {
            const items2 = MODULES[n.module];
            if (!items2) throw new Stop('ModuleNotFoundError', `No module named '${n.module}'`, node.line, 'This simulator only has math and dataclasses. You don\'t need any others here.');
            if (n.all) Object.entries(items2).forEach(([k, v]) => store(k, v, scope));
            else if (!n.item) store(n.as, new Module(n.module, items2), scope);
            else if (!(n.item in items2)) throw fail('ImportError', `cannot import name '${n.item}' from '${n.module}'`);
            else store(n.as, items2[n.item], scope);
          });
          return null;
        case 'global':
          if (scope.locals) node.names.forEach(n => scope.globals.add(n));
          return null;
        case 'del':
          if (node.target.kind === 'name') { lookup(node.target.name, scope); scope.vars.delete(node.target.name); }
          else {
            const box = evaluate(node.target.value, scope);
            if (Array.isArray(box)) box.splice(place(evaluate(node.target.index, scope), box.length, 'list'), 1);
            else if (box instanceof Dict) dicts.pop(box, [evaluate(node.target.index, scope)]);
            else throw fail('TypeError', `'${typeName(box)}' object doesn't support item deletion`);
          }
          return done();
        case 'raise': {
          if (!node.value) throw scope.handling || fail('RuntimeError', 'No active exception to reraise');
          let v = evaluate(node.value, scope);
          if (v instanceof ExceptionType) v = new ExceptionValue(v.name, '');
          if (!(v instanceof ExceptionValue)) throw fail('TypeError', 'exceptions must derive from BaseException');
          throw Object.assign(new PyError(v.type, text(v), node.line), { value: v.text });
        }
        case 'try': {
          let flow = null;
          const [before, deep] = [frame, depth];
          try {
            try {
              flow = block(node.body, scope);
              if (!flow && node.orelse) flow = block(node.orelse, scope);
            } catch (err) {
              if (!(err instanceof PyError) || err instanceof Stop) throw err;
              frame = before;
              depth = deep;
              const handler = node.handlers.find(h => !h.types || h.types.some(t => { const type = evaluate(t, scope); return type instanceof ExceptionType && isKind(err.type, type.name); }));
              if (!handler) throw err;
              if (handler.name) store(handler.name, new ExceptionValue(err.type, err.value ?? err.text), scope);
              flow = block(handler.body, scope);
            }
          } finally {
            if (node.last) flow = block(node.last, scope) || flow;
          }
          return flow;
        }
        default: throw fail('SyntaxError', 'this simulator can\'t run this line');
      }
    }
    function scopeHas(name, scope) { for (let s = scope; s; s = s.parent) if (s.vars.has(name)) return true; return false; }

    try {
      block(new Parser(tokenise(String(source))).program(), globals);
      if (state.idle && !state.screen.length) state.hint = state.idle;
    } catch (err) {
      if (err instanceof PyError) state.error = { line: err.line || line, message: err.message, tip: err.tip };
      else if (err instanceof RangeError) state.error = { line, message: 'RecursionError: maximum recursion depth exceeded', tip: 'The function keeps calling itself. Check that it can reach a return without another call.' };
      else throw err;
      if (state.trace.length) snapshot(state.error.line);
    }
    state.cut = state.trace.length >= MAX_TRACE;
    state.output = state.screen.filter(s => s.kind === 'print').map(s => s.text).join('');
    return state;
  }

  /* ── Marking ── */

  /** What was displayed, as a person would read it: spacing, capitals, and 3 or 3.0 don't matter. */
  function normaliseOutput(output) {
    return String(output).toLowerCase().replace(/(?<![\w.])-?\d+\.\d+(?![\w.]*\w)/g, n => String(Math.round(Number(n) * 1e9) / 1e9))
      .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  }

  /** Puts answers in the blanks (____) of some code. */
  function fillBlanks(code, answers) {
    let i = 0;
    return code.replace(/____/g, () => answers[i++]);
  }

  const joined = lines => (Array.isArray(lines) ? lines.join('\n') : String(lines || ''));

  /**
   * Marks code by running it, not by comparing it with the model answer, so any way that works is right.
   * The first test in q.tests is the one the student sees. The others have different inputs, or swap the
   * values in the program for others, so a typed-in answer doesn't pass.
   * Gives { right, reason, result, test }: reason is what to tell the student, result is the run to show.
   */
  function markCode(q, answer) {
    const model = joined(q.solution);
    const tests = q.tests && q.tests.length ? q.tests : [{}];
    const used = new Set();
    let shown = null;
    for (const [t, test] of tests.entries()) {
      const result = run(answer, test);
      if (!t) shown = result;
      result.used.forEach(u => used.add(u));
      const typed = `the user types ${(test.inputs || []).join(', then ')}`;
      const when = !t ? '' : test.swap ? ' if the values in the program changed' : ` when ${typed}`;
      const fail = reason => ({ right: false, reason, test: !t || test.swap ? tests[0] : Object.assign({ when: typed }, test), result: test.swap ? shown : result });
      if (result.error) {
        const { line, message, tip } = result.error;
        return fail(`${line ? `Line ${line}: ` : ''}${message}${/[.!?]$/.test(message) ? '' : '.'}${t ? ` This ${test.swap ? 'would happen' : 'happens'}${when}.` : ''} ${tip}`.trim());
      }
      if (normaliseOutput(result.output) !== normaliseOutput(run(model, test).output)) {
        if (test.swap) return fail('It is right for these values, but it would be wrong if the values in the program changed. Work the answer out from the variables, as the pseudocode does.');
        if (t) return fail(`It works for the first test, but it displays the wrong thing${when}.`);
        if (result.output.trim()) return fail('The program runs, but it doesn\'t display the right thing. Compare the two screens.');
        return fail(result.hint ? `Line ${result.hint.line}: ${result.hint.name} needs brackets after it to run.` : 'The program runs, but it doesn\'t display anything.');
      }
    }
    const missing = (q.needs || []).find(need => !used.has(need.use));
    if (missing) return { right: false, reason: `The screen is right, but there is something missing: ${missing.say}`, result: shown, test: tests[0] };
    return { right: true, reason: '', result: shown, test: tests[0] };
  }

  /* ── Matching Python lines to pseudocode lines ── */

  const PSEUDO_KINDS = [[/^ELSE IF\b/, 'elif'], [/^IF\b/, 'if'], [/^ELSE\b/, 'else'], [/^FOR\b/, 'for'], [/^WHILE\b/, 'while'], [/^RETURN\b/, 'return'],
    [/^(OVERRIDE )?(FUNCTION|PROCEDURE|METHOD|CONSTRUCTOR)\b/, 'def'], [/^(CLASS|RECORD)\b/, 'class'], [/^DISPLAY\b/, 'print']];
  const PYTHON_KINDS = /^(elif|if|else|for|while|return|def|class|print)\b/;

  /**
   * For each line of the code, the number of the pseudocode line it comes from (or -1), so the page can
   * mark them together. Gives null if they don't match line for line, as another way of writing it may not.
   */
  function alignLines(pseudocode, code) {
    const wanted = [];
    let block = '';
    pseudocode.forEach((raw, i) => {
      const text = raw.trim();
      if (/^(CLASS|RECORD)\b/.test(text)) block = text.split(' ')[0];
      if (!text || /^END/.test(text) || (block === 'CLASS' && /^PROPERTY\b/.test(text))) return;
      wanted.push({ i, kind: (PSEUDO_KINDS.find(([re]) => re.test(text)) || [0, 'other'])[1] });
    });
    const lines = code.split('\n').map((text, i) => ({ i, text: text.trim() })).filter(l => l.text && !/^(#|@|from |import )/.test(l.text));
    if (lines.length !== wanted.length) return null;
    const map = code.split('\n').map(() => -1);
    for (const [n, l] of lines.entries()) {
      const kind = (l.text.match(PYTHON_KINDS) || [0, 'other'])[1];
      if (kind !== wanted[n].kind && !l.text.startsWith('____')) return null;
      map[l.i] = wanted[n].i;
    }
    return map;
  }

  return { run, normaliseOutput, fillBlanks, markCode, joined, alignLines };
});
