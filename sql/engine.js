// A small MySQL simulator for the SQL and databases practice page.
//
// It runs the SQL that National 5, Higher and Advanced Higher use, on tables held in questions.json. Nothing is sent to a
// server, and every run starts again from the same tables.
//
//   const result = sqlEngine.run(sql, { setup: 'CREATE TABLE ...', rows: { Hotel: [[...], ...] } });
//   (add tables: ['Resort', 'Hotel'] to use only those tables)
//   result.outputs  what each statement gave: { columns, rows } from a SELECT, or { message }
//   result.error    null, or { line, message, tip } if a statement stopped with an error
//   result.used     a Set of what the SQL used: 'subquery', 'having', 'exists', 'create', ...
//   result.server   the databases and tables afterwards
//   result.before   the rows of each table before the SQL ran
//   result.tips     likely mistakes in SQL that runs, such as a wildcard with no LIKE
//   result.steps    [{ title, sql, note, columns, rows, kept, verdict, marked }], showing how the last statement was worked out
//
// test.js checks it. Error messages use MySQL's wording, and tips explain them.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.sqlEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DATABASE = 'travel';
  const MAX_WORK = 200000; // rows looked at in one run

  class SqlError extends Error {
    constructor(message, tip, at) { super(message); this.tip = tip || ''; this.at = at; }
  }

  /* ── Reading the SQL ── */

  function tokenise(sql) {
    const tokens = [];
    const pattern = /(\s+|--(?=\s|$)[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")|(\d+(?:\.\d+)?|\.\d+)|(`[^`]+`|[A-Za-z_]\w*)|(<>|!=|<=|>=|\|\||&&|[=<>(),;*.+\-/%!])|([\s\S])/gy;
    let m;
    while ((m = pattern.exec(sql))) {
      const at = m.index;
      const end = pattern.lastIndex;
      if (m[2]) {
        const quote = m[2][0];
        tokens.push({ type: 'text', value: m[2].slice(1, -1).split(quote + quote).join(quote).replace(/\\([%_])/g, '\\\\$1').replace(/\\(.)/g, '$1'), at, end });
      } else if (m[3]) tokens.push({ type: 'number', value: Number(m[3]), whole: /^\d+$/.test(m[3]), at, end });
      else if (m[4]) tokens.push({ type: 'name', value: m[4].replace(/`/g, ''), quoted: m[4][0] === '`', at, end });
      else if (m[5]) tokens.push({ type: 'op', value: m[5], at, end });
      else if (m[6]) {
        const tip = /['"]/.test(m[6]) ? 'This quote is never closed.'
          : /[‘’“”]/.test(m[6]) ? 'This is a curly quote. SQL needs straight quotes, like \'this\'.' : '';
        throw syntaxError(sql, at, tip);
      }
    }
    tokens.push({ type: 'end', value: '', at: sql.length, end: sql.length });
    return tokens;
  }

  function syntaxError(sql, at, tip) {
    const near = sql.slice(at).trim().replace(/;$/, '').trim();
    return new SqlError(near
      ? `You have an error in your SQL syntax near '${near.length > 60 ? near.slice(0, 60) + '…' : near}'`
      : 'You have an error in your SQL syntax: something is missing at the end', tip, at);
  }

  const RESERVED = new Set(('SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT AS AND OR NOT IN BETWEEN LIKE IS NULL EXISTS ALL DISTINCT ' +
    'JOIN INNER LEFT RIGHT CROSS ON USING ASC DESC CREATE DROP TABLE DATABASE PRIMARY KEY FOREIGN REFERENCES CHECK CONSTRAINT UNIQUE ' +
    'INSERT INTO VALUES DELETE UPDATE SET UNION DEFAULT TRUE FALSE IF INT INTEGER VARCHAR FLOAT DOUBLE DECIMAL CHAR').split(' '));
  const AGGREGATES = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']);
  const FUNCTIONS = {
    ROUND: [1, 2], UPPER: [1, 1], LOWER: [1, 1], LENGTH: [1, 1], CHAR_LENGTH: [1, 1], CONCAT: [1, 99],
    YEAR: [1, 1], MONTH: [1, 1], DAY: [1, 1], ABS: [1, 1]
  };
  const TYPES = {
    INT: 'INT', INTEGER: 'INT', VARCHAR: 'VARCHAR', CHAR: 'CHAR', FLOAT: 'FLOAT', DOUBLE: 'DOUBLE', DECIMAL: 'DECIMAL',
    DATE: 'DATE', TIME: 'TIME', DATETIME: 'DATETIME'
  };

  /** Turns SQL into a list of statements. used collects what it uses, and tips its likely mistakes, for markCode. */
  function parse(sql, used, tips = []) {
    const tokens = tokenise(sql);
    let i = 0;
    let depth = 0; // how many subqueries deep
    const token = () => tokens[i];
    const isWord = (word, t = token()) => t.type === 'name' && !t.quoted && t.value.toUpperCase() === word;
    const is = v => (token().type === 'op' && token().value === v) || isWord(v);
    const take = (...words) => {
      const from = i;
      for (const w of words) { if (!is(w)) { i = from; return false; } i++; }
      return true;
    };
    const fail = tip => { throw syntaxError(sql, token().at, tip); };
    const expect = (v, tip) => { if (!take(v)) fail(tip); };
    const textFrom = start => sql.slice(start, i > 0 ? tokens[i - 1].end : start);
    const isName = () => token().type === 'name' && (token().quoted || !RESERVED.has(token().value.toUpperCase()));
    function name(what) {
      if (!isName()) fail(token().type === 'text' ? `The name of a ${what} doesn't go in quotes.` : '');
      return tokens[i++].value;
    }
    const nameList = what => { expect('('); const list = [name(what)]; while (take(',')) list.push(name(what)); expect(')'); return list; };

    /* Expressions, loosest first */
    function node(start, value) { return Object.assign(value, { at: start, text: textFrom(start) }); }
    function expression() {
      const start = token().at;
      let left = andExpression();
      while (take('OR') || take('||')) left = node(start, { type: 'or', left, right: andExpression() });
      return left;
    }
    function andExpression() {
      const start = token().at;
      let left = notExpression();
      while (take('AND') || take('&&')) left = node(start, { type: 'and', left, right: notExpression() });
      return left;
    }
    function notExpression() {
      const start = token().at;
      if (!take('NOT')) return comparison();
      used.add('not');
      return node(start, { type: 'not', value: notExpression() });
    }
    function comparison() {
      const start = token().at;
      let left = sum();
      for (;;) {
        const op = ['=', '<>', '!=', '<=', '>=', '<', '>'].find(o => is(o));
        if (op) {
          i++;
          if (is('=') || is('<') || is('>')) fail(`Write ${op === '=' ? 'one = sign' : 'the two signs together, with no space'}.`);
          if (isWord('ANY') || isWord('SOME') || isWord('ALL')) {
            const kind = tokens[i++].value.toUpperCase();
            used.add(kind === 'ALL' ? 'all' : 'any');
            if (!is('(')) fail(`${kind} needs a subquery in brackets after it.`);
            const query = subquery();
            left = node(start, { type: 'quantified', op, all: kind === 'ALL', left, query });
          } else {
            left = node(start, { type: 'compare', op, left, right: sum() });
            if (typeof left.right.value === 'string' && /%/.test(left.right.value)) tips.push('A wildcard only works with LIKE, not with =.');
          }
          continue;
        }
        if (take('IS')) {
          const not = take('NOT');
          expect('NULL');
          left = node(start, { type: 'isnull', value: left, not });
          continue;
        }
        const from = i;
        const not = take('NOT');
        if (take('IN')) {
          used.add('in');
          if (!is('(')) fail('IN needs its values, or a subquery, in brackets.');
          if (isWord('SELECT', tokens[i + 1])) left = node(start, { type: 'inquery', value: left, query: subquery(), not });
          else { i++; const list = [expression()]; while (take(',')) list.push(expression()); expect(')'); left = node(start, { type: 'in', value: left, list, not }); }
        } else if (take('BETWEEN')) {
          used.add('between');
          const low = sum();
          expect('AND', 'BETWEEN needs a lowest value, then AND, then a highest value.');
          left = node(start, { type: 'between', value: left, low, high: sum(), not });
        } else if (take('LIKE')) {
          used.add('like');
          left = node(start, { type: 'like', value: left, pattern: sum(), not });
          if (/\*/.test(left.pattern.value)) tips.push('In MySQL the wildcard for any characters is %, not *.');
        }
        else {
          i = from;
          if (not) fail('NOT goes in front of a whole condition, or in front of IN, BETWEEN, LIKE or EXISTS.');
          return left;
        }
        if (not) used.add('not');
      }
    }
    function sum() {
      const start = token().at;
      let left = product();
      while (is('+') || is('-')) { const op = tokens[i++].value; left = node(start, { type: 'maths', op, left, right: product() }); }
      return left;
    }
    function product() {
      const start = token().at;
      let left = unary();
      while (is('*') || is('/') || is('%')) { const op = tokens[i++].value; left = node(start, { type: 'maths', op, left, right: unary() }); }
      return left;
    }
    function unary() {
      const start = token().at;
      if (take('-')) return node(start, { type: 'negative', value: unary() });
      if (take('+')) return unary();
      return primary();
    }
    function subquery() {
      expect('(');
      if (!isWord('SELECT')) fail('The brackets need a subquery, which starts with SELECT.');
      used.add('subquery');
      depth++;
      const query = select();
      depth--;
      expect(')', 'The subquery needs a closing bracket.');
      return query;
    }
    function primary() {
      const start = token().at;
      const t = token();
      if (t.type === 'number' || t.type === 'text') { i++; return node(start, { type: 'value', value: t.value, whole: t.whole }); }
      if (take('NULL')) return node(start, { type: 'value', value: null });
      if (take('TRUE')) return node(start, { type: 'value', value: 1, whole: true });
      if (take('FALSE')) return node(start, { type: 'value', value: 0, whole: true });
      if (take('EXISTS')) {
        used.add('exists');
        if (!is('(')) fail('EXISTS needs a subquery in brackets after it.');
        return node(start, { type: 'exists', query: subquery() });
      }
      if (is('(')) {
        if (isWord('SELECT', tokens[i + 1])) return node(start, { type: 'subquery', query: subquery() });
        i++;
        const inside = expression();
        expect(')', 'A bracket is opened here but not closed.');
        return node(start, { type: 'brackets', value: inside });
      }
      if (t.type === 'name' && tokens[i + 1].type === 'op' && tokens[i + 1].value === '(' && !t.quoted) {
        const fn = t.value.toUpperCase();
        if (AGGREGATES.has(fn)) {
          if (tokens[i + 1].at !== t.end) { i++; fail(`Don't leave a space between ${fn} and its bracket.`); }
          i += 2;
          used.add('aggregate');
          if (fn === 'COUNT' && take('*')) { expect(')'); return node(start, { type: 'aggregate', fn, star: true }); }
          const distinct = take('DISTINCT');
          const value = expression();
          expect(')');
          return node(start, { type: 'aggregate', fn, value, distinct });
        }
        if (FUNCTIONS[fn]) {
          i += 2;
          const args = [];
          if (!is(')')) { args.push(expression()); while (take(',')) args.push(expression()); }
          expect(')');
          const [min, max] = FUNCTIONS[fn];
          if (args.length < min || args.length > max) throw new SqlError(`Incorrect parameter count in the call to function '${fn}'`, '', start);
          return node(start, { type: 'function', fn, args });
        }
        if (!RESERVED.has(fn)) throw new SqlError(`FUNCTION ${DATABASE}.${t.value} does not exist`, 'Check the spelling. This page only knows the functions the course uses.', start);
        fail();
      }
      if (isName()) {
        i++;
        if (!take('.')) return node(start, { type: 'column', name: t.value });
        const column = name('column');
        return node(start, { type: 'column', table: t.value, name: column });
      }
      return fail();
    }

    /* SELECT */
    function select() {
      const start = token().at;
      expect('SELECT');
      const query = { type: 'select', at: start, distinct: take('DISTINCT'), picks: [], tables: [], where: null, group: null, having: null, order: null, limit: null, clause: {} };
      do {
        const at = token().at;
        if (is('*')) { i++; query.picks.push({ star: true, at }); continue; }
        if (isName() && tokens[i + 1].value === '.' && tokens[i + 2].value === '*') { query.picks.push({ star: true, table: token().value, at }); i += 3; continue; }
        if (is('FROM')) fail(query.picks.length ? 'Take out the comma before FROM.' : 'SELECT needs a list of columns, or *, after it.');
        const value = expression();
        const pick = { value, at };
        if (take('AS')) { pick.alias = token().type === 'text' ? tokens[i++].value : name('column'); }
        else if (token().type === 'text') pick.alias = tokens[i++].value;
        else if (isName()) pick.alias = tokens[i++].value;
        query.picks.push(pick);
      } while (take(','));
      query.clause.select = textFrom(start);

      const fromAt = token().at;
      if (take('FROM')) {
        tableItem(query, null);
        for (;;) {
          if (take(',')) { tableItem(query, null); continue; }
          const left = is('LEFT');
          const at = i;
          if (is('RIGHT')) throw new SqlError('This page doesn\'t do RIGHT JOIN', 'Swap the tables round and use LEFT JOIN.', token().at);
          if (take('INNER', 'JOIN') || take('CROSS', 'JOIN') || take('LEFT', 'JOIN') || take('LEFT', 'OUTER', 'JOIN') || take('JOIN')) {
            tableItem(query, left ? 'left' : 'inner');
            const joined = query.tables[query.tables.length - 1];
            if (take('ON')) joined.on = expression();
            else if (take('USING')) joined.using = nameList('column');
            else if (left) fail('LEFT JOIN needs ON, to say which columns match.');
            continue;
          }
          i = at;
          break;
        }
        query.clause.from = textFrom(fromAt);
      }
      const clause = (key, read) => { const at = token().at; if (read()) query.clause[key] = textFrom(at); };
      clause('where', () => take('WHERE') && (query.where = expression()));
      clause('group', () => {
        if (!take('GROUP')) return false;
        expect('BY');
        used.add('group');
        query.group = [expression()];
        while (take(',')) query.group.push(expression());
        return true;
      });
      if (is('WHERE')) fail(query.group ? 'WHERE can\'t come after GROUP BY. To choose between groups, use HAVING.' : '');
      clause('having', () => { if (!take('HAVING')) return false; used.add('having'); query.having = expression(); return true; });
      if (is('GROUP')) fail('GROUP BY comes before HAVING.');
      clause('order', () => {
        if (!take('ORDER')) return false;
        expect('BY');
        query.order = [];
        do { const value = expression(); query.order.push({ value, down: take('DESC') || (take('ASC'), false) }); } while (take(','));
        return true;
      });
      if (is('HAVING')) fail('HAVING comes before ORDER BY.');
      if (is('WHERE')) fail('WHERE comes before ORDER BY.');
      if (is('GROUP')) fail('GROUP BY comes before ORDER BY.');
      clause('limit', () => {
        if (!take('LIMIT')) return false;
        const count = () => { if (token().type !== 'number' || !token().whole) fail(); return tokens[i++].value; };
        const first = count();
        query.limit = take(',') ? [first, count()] : take('OFFSET') ? [count(), first] : [0, first];
        return true;
      });
      unlinked(query);
      if (is('UNION')) throw new SqlError('This page doesn\'t do UNION', '', token().at);
      query.text = textFrom(start);
      return query;
    }
    /** Tables listed with nothing to link them give every pair of rows, which is hardly ever meant. */
    function unlinked(query) {
      const needed = query.tables.filter((t, k) => k && !t.on && !t.using).length;
      const links = query.where ? nodesIn(query.where).filter(n => n.type === 'compare' && n.op === '=' && n.left.type === 'column' && n.right.type === 'column').length : 0;
      if (links < needed) tips.push(`${query.tables.length} tables need ${query.tables.length - 1} condition${query.tables.length > 2 ? 's' : ''} to link them, with a foreign key equal to the primary key it looks up.`);
      else if (needed) used.add('join');
      if (query.tables.length > 1 && !needed) used.add('join');
    }
    function tableItem(query, join) {
      const at = token().at;
      if (is('(')) throw new SqlError('This page only does subqueries in WHERE and HAVING, not in FROM', '', at);
      const table = name('table');
      const alias = take('AS') || isName() ? name('table') : null;
      query.tables.push({ name: table, alias: alias || table, join, at });
    }

    /* CREATE, DROP, INSERT, UPDATE and DELETE */
    function create() {
      const at = token().at;
      i++;
      used.add('create');
      if (take('DATABASE') || take('SCHEMA')) {
        const unless = take('IF', 'NOT', 'EXISTS');
        return { type: 'createdatabase', name: name('database'), unless, at };
      }
      expect('TABLE', 'CREATE is followed by TABLE or DATABASE.');
      const unless = take('IF', 'NOT', 'EXISTS');
      const table = { type: 'createtable', name: name('table'), unless, at, columns: [], primary: [], foreign: [], checks: [], unique: [] };
      expect('(', 'The list of columns goes in brackets.');
      do {
        if (is(')')) fail('Take out the comma after the last line.');
        const start = token().at;
        const constraint = take('CONSTRAINT') && isName() ? name('constraint') : null;
        if (take('PRIMARY', 'KEY')) { table.primary.push(nameList('column')); continue; }
        if (take('FOREIGN', 'KEY')) {
          if (!is('(')) fail('FOREIGN KEY is followed by the column in brackets.');
          const columns = nameList('column');
          expect('REFERENCES', 'After the column, say which table it looks up: REFERENCES table(column).');
          table.foreign.push(Object.assign({ columns, constraint, at: start }, references()));
          continue;
        }
        if (is('CHECK')) { table.checks.push(check(constraint)); continue; }
        if (take('UNIQUE')) { take('KEY'); table.unique.push(nameList('column')); continue; }
        if (constraint) fail();
        const column = { name: name('column'), required: false, at: start };
        const type = token().type === 'name' && !token().quoted ? TYPES[token().value.toUpperCase()] : null;
        if (!type) fail(token().type === 'name' ? `${token().value} isn't one of the data types this page knows: VARCHAR, INT, FLOAT, DATE and TIME.` : `${column.name} needs a data type.`);
        i++;
        column.type = type;
        if (/CHAR$/.test(type)) {
          if (take('(')) { column.size = size(); expect(')', `${type} takes one number: the most characters it can hold.`); }
          else if (type === 'VARCHAR') fail('VARCHAR needs a size, such as VARCHAR(20).');
          else column.size = 1;
        } else if (/^(INT|FLOAT|DOUBLE|DECIMAL)$/.test(type) && take('(')) {
          size();
          if (type !== 'INT' && take(',')) size();
          expect(')', type === 'INT' ? 'INT doesn\'t take a range. A range check needs CHECK.' : '');
        }
        for (;;) {
          if (take('NOT', 'NULL')) column.required = true;
          else if (take('NULL')) column.required = false;
          else if (take('AUTO_INCREMENT')) column.auto = true;
          else if (take('PRIMARY', 'KEY') || take('KEY')) table.primary.push([column.name]);
          else if (take('UNIQUE')) { take('KEY'); table.unique.push([column.name]); }
          else if (take('DEFAULT')) { const value = unary(); if (value.type !== 'value' && value.type !== 'negative') fail(); column.preset = value; }
          else if (is('CHECK')) table.checks.push(check(null));
          else if (take('REFERENCES')) table.foreign.push(Object.assign({ columns: [column.name], constraint: null, at: start }, references()));
          else break;
        }
        if (isWord('AUTOINCREMENT') || (isWord('AUTO') && isWord('INCREMENT', tokens[i + 1]))) fail('In MySQL this is one word with an underscore: AUTO_INCREMENT.');
        if (isWord('REQUIRED')) fail('For a required column, SQL uses NOT NULL.');
        table.columns.push(column);
      } while (take(','));
      expect(')', 'Each column or constraint needs a comma between it and the next, and the list ends with a bracket.');
      if (!table.columns.length) throw new SqlError('A table must have at least 1 column', '', at);
      return table;
    }
    const size = () => { if (token().type !== 'number' || !token().whole) fail('The size is a whole number.'); return tokens[i++].value; };
    function references() {
      const at = token().at;
      const table = name('table');
      if (!is('(')) fail('After the table, put the column it looks up in brackets.');
      const result = { table, others: nameList('column'), tableAt: at };
      while (take('ON')) {
        if (!take('DELETE') && !take('UPDATE')) fail();
        if (!(take('CASCADE') || take('RESTRICT') || take('NO', 'ACTION') || take('SET', 'NULL'))) fail();
      }
      return result;
    }
    function check(constraint) {
      expect('CHECK');
      if (!is('(')) fail('The condition for CHECK goes in brackets.');
      const from = i;
      i++;
      const condition = expression();
      expect(')', 'A bracket is opened for CHECK but not closed.');
      const walk = n => {
        if (!n || typeof n !== 'object') return;
        if (/^(subquery|inquery|exists|quantified|aggregate)$/.test(n.type)) throw new SqlError('An expression of a check constraint can\'t use a subquery or a group function', '', n.at);
        ['left', 'right', 'value', 'low', 'high', 'pattern'].forEach(k => walk(n[k]));
        (n.list || n.args || []).forEach(walk);
      };
      walk(condition);
      return { condition, constraint, text: condition.text, at: tokens[from].at };
    }
    function drop() {
      const at = token().at;
      i++;
      used.add('drop');
      if (take('DATABASE') || take('SCHEMA')) { const maybe = take('IF', 'EXISTS'); return { type: 'dropdatabase', name: name('database'), maybe, at }; }
      expect('TABLE', 'DROP needs to know what it is dropping: TABLE or DATABASE.');
      const maybe = take('IF', 'EXISTS');
      const names = [name('table')];
      while (take(',')) names.push(name('table'));
      return { type: 'droptable', names, maybe, at };
    }
    function insert() {
      const at = token().at;
      i++;
      used.add('insert');
      take('INTO');
      const statement = { type: 'insert', table: name('table'), columns: null, rows: [], at };
      if (is('(')) statement.columns = nameList('column');
      if (!take('VALUES')) expect('VALUE', 'After the table, INSERT needs the word VALUES, then the values in brackets.');
      do {
        expect('(');
        const row = [];
        do { row.push(take('DEFAULT') ? null : expression()); } while (take(','));
        expect(')', 'The values need a comma between each one and the next, and a bracket at the end.');
        statement.rows.push(row);
      } while (take(','));
      return statement;
    }
    function remove() {
      const at = token().at;
      i++;
      used.add('delete');
      if (is('*') || (isName() && !isWord('FROM'))) fail('DELETE removes whole rows, so it doesn\'t name any columns: DELETE FROM, then the table.');
      expect('FROM');
      const table = name('table');
      const whereAt = token().at;
      const where = take('WHERE') ? expression() : null;
      return { type: 'delete', table, where, whereText: where ? textFrom(whereAt) : '', at };
    }
    function update() {
      const at = token().at;
      i++;
      used.add('update');
      if (is('FROM')) fail('UPDATE is followed by the name of the table, with no FROM.');
      const table = name('table');
      if (is(',')) throw new SqlError('This page only updates one table at a time', '', token().at);
      const setAt = token().at;
      expect('SET', 'After the table, UPDATE needs SET, then the column to change.');
      const sets = [];
      do {
        if (is('SET')) fail('Write SET once, with a comma between the columns.');
        const from = token().at;
        let column = name('column');
        if (take('.')) {
          if (column.toLowerCase() !== table.toLowerCase()) throw new SqlError(`Unknown column '${column}.${name('column')}' in 'field list'`, '', from);
          column = name('column');
        }
        expect('=', 'SET needs a column, an = sign, then the new value.');
        const value = expression();
        if (value.type === 'and') tips.push('To change two columns, put a comma between them, not AND.');
        sets.push({ column, value, at: from });
      } while (take(','));
      const setText = textFrom(setAt);
      const whereAt = token().at;
      const where = take('WHERE') ? expression() : null;
      return { type: 'update', table, sets, setText, where, whereText: where ? textFrom(whereAt) : '', at };
    }

    const statements = [];
    for (;;) {
      while (take(';'));
      if (token().type === 'end') return statements;
      if (is('SELECT')) statements.push(select());
      else if (is('CREATE')) statements.push(create());
      else if (is('DROP')) statements.push(drop());
      else if (is('INSERT')) statements.push(insert());
      else if (is('UPDATE')) statements.push(update());
      else if (is('DELETE')) statements.push(remove());
      else if (isWord('USE')) { const at = token().at; i++; statements.push({ type: 'use', name: name('database'), at }); }
      else if (isWord('ALTER') || isWord('SHOW') || isWord('DESCRIBE')) throw new SqlError(`This page doesn't do ${token().value.toUpperCase()}`, 'You don\'t need it for these questions.', token().at);
      else fail(token().type === 'name' ? 'Check the first word. SQL statements start with a word like SELECT, INSERT, UPDATE or DELETE.' : '');
      if (token().type !== 'end' && !is(';')) fail(isWord('SELECT') || isWord('CREATE') || isWord('DROP') || isWord('INSERT') || isWord('UPDATE') || isWord('DELETE') ? 'Is there a semicolon missing before this?' : '');
    }
  }

  /* ── Values ── */

  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase(); // names, and text as MySQL compares it
  const toNumber = v => (typeof v === 'number' ? v : Number((/^\s*-?\d*\.?\d+(?:e[+-]?\d+)?/i.exec(v) || [0])[0]));
  /** -1, 0 or 1, or null if either is NULL. */
  function compare(a, b) {
    if (a === null || b === null) return null;
    if (typeof a === 'string' && typeof b === 'string') { const [x, y] = [a.toLowerCase(), b.toLowerCase()]; return x < y ? -1 : x > y ? 1 : 0; }
    return Math.sign(toNumber(a) - toNumber(b));
  }
  const truth = v => (v === null ? null : toNumber(v) !== 0);
  const bool = v => (v === null ? null : v ? 1 : 0);
  const test = (op, a, b) => {
    const c = compare(a, b);
    if (c === null) return null;
    return { '=': c === 0, '<>': c !== 0, '!=': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[op];
  };
  const negate = v => (v === null ? null : !v);
  const round = (n, places) => { const f = 10 ** places; return (n < 0 ? -1 : 1) * Math.round(Math.abs(n) * f + 1e-9) / f; };
  const show = v => (v === null ? 'NULL' : typeof v === 'number' ? String(round(v, 4)) : v);

  /* ── The databases ── */

  const findKey = (map, name) => Object.keys(map).find(k => same(k, name));
  function newServer() { return { databases: { [DATABASE]: {} }, current: DATABASE }; }

  function run(sql, options = {}) {
    const server = newServer();
    if (options.setup) execute(options.setup, server, null, {});
    Object.entries(options.rows || {}).forEach(([name, rows]) => {
      const table = findTable(server, name);
      rows.forEach(row => addRow(server, table, table.columns.map((c, i) => row[i])));
    });
    if (options.tables) Object.keys(server.databases[DATABASE]).filter(name => !options.tables.includes(name)).forEach(name => { delete server.databases[DATABASE][name]; });
    const before = Object.fromEntries(Object.values(server.databases[DATABASE]).map(t => [t.name, t.rows.slice()]));
    const result = { outputs: [], error: null, used: new Set(), tips: [], steps: [], server, before };
    try {
      execute(sql, server, result, { steps: true });
    } catch (err) {
      if (!(err instanceof SqlError)) throw err;
      result.error = { message: err.message, tip: err.tip, line: err.at === undefined ? 0 : sql.slice(0, err.at).split('\n').length };
      result.steps = [];
    }
    return result;
  }

  function execute(sql, server, result) {
    const work = { rows: 0 };
    const used = result ? result.used : new Set();
    for (const statement of parse(sql, used, result ? result.tips : [])) {
      const say = message => { if (result) result.outputs.push({ message }); };
      try {
        if (statement.type === 'select') {
          const steps = [];
          const answer = runSelect(statement, server, null, work, steps);
          if (result) { result.outputs.push({ columns: answer.columns, aliased: answer.aliased, ordered: Boolean(statement.order), rows: answer.rows }); result.steps = steps; }
          continue;
        }
        const steps = [];
        ({ createdatabase, dropdatabase, use, createtable: createTable, droptable: dropTables, insert, update: updateRows, delete: deleteRows })[statement.type](statement, server, say, steps);
        if (result) result.steps = steps;
      } catch (err) {
        if (err instanceof SqlError && err.at === undefined) err.at = statement.at;
        throw err;
      }
    }
  }

  const currentTables = server => {
    if (!server.current) throw new SqlError('No database selected', 'The database has been dropped, or none has been chosen with USE.');
    return server.databases[server.current];
  };
  function findTable(server, name, at) {
    const tables = currentTables(server);
    const key = findKey(tables, name);
    if (!key) throw new SqlError(`Table '${server.current}.${name}' doesn't exist`, Object.keys(tables).length ? `The tables are ${Object.keys(tables).join(', ')}.` : '', at);
    return tables[key];
  }
  function createdatabase(s, server, say) {
    if (findKey(server.databases, s.name)) {
      if (s.unless) return say(`Database ${s.name} already exists, so nothing changed.`);
      throw new SqlError(`Can't create database '${s.name}'; database exists`);
    }
    server.databases[s.name] = {};
    return say(`Database ${s.name} created.`);
  }
  function dropdatabase(s, server, say) {
    const key = findKey(server.databases, s.name);
    if (!key) {
      if (s.maybe) return say(`There is no database ${s.name}, so nothing changed.`);
      throw new SqlError(`Can't drop database '${s.name}'; database doesn't exist`);
    }
    delete server.databases[key];
    if (server.current === key) server.current = null;
    return say(`Database ${key} dropped, with all its tables.`);
  }
  function use(s, server, say) {
    const key = findKey(server.databases, s.name);
    if (!key) throw new SqlError(`Unknown database '${s.name}'`);
    server.current = key;
    say(`Now using database ${key}.`);
  }

  function createTable(s, server, say) {
    const tables = currentTables(server);
    if (findKey(tables, s.name)) {
      if (s.unless) return say(`Table ${s.name} already exists, so nothing changed.`);
      throw new SqlError(`Table '${s.name}' already exists`);
    }
    const table = { name: s.name, columns: [], primary: [], foreign: [], checks: [], unique: [], rows: [], next: 1 };
    s.columns.forEach(c => {
      if (table.columns.some(o => same(o.name, c.name))) throw new SqlError(`Duplicate column name '${c.name}'`, '', c.at);
      table.columns.push({ name: c.name, type: c.type, size: c.size, required: c.required, auto: Boolean(c.auto), preset: c.preset });
    });
    const column = (name, message) => {
      const found = table.columns.find(c => same(c.name, name));
      if (!found) throw new SqlError(message || `Key column '${name}' doesn't exist in table`, 'A key can only use columns that this table has. Add the column first.');
      return found;
    };
    if (s.primary.length > 1) throw new SqlError('Multiple primary key defined', 'For a key made of two columns, write one PRIMARY KEY (first, second) after the columns.');
    if (s.primary.length) {
      table.primary = s.primary[0].map(n => column(n).name);
      table.primary.forEach(n => { column(n).required = true; });
    }
    s.unique.forEach(list => table.unique.push(list.map(n => column(n).name)));
    const autos = table.columns.filter(c => c.auto);
    if (autos.length && (autos.length > 1 || ![table.primary, ...table.unique].some(key => key[0] === autos[0].name))) {
      throw new SqlError('Incorrect table definition; there can be only one auto column and it must be defined as a key', 'An AUTO_INCREMENT column must be the primary key.');
    }
    if (autos.length && !/^(INT|FLOAT|DOUBLE)$/.test(autos[0].type)) throw new SqlError(`Incorrect column specifier for column '${autos[0].name}'`, 'AUTO_INCREMENT needs a number type, such as INT.');
    s.foreign.forEach((f, n) => {
      const constraint = f.constraint || `${s.name}_ibfk_${n + 1}`;
      const own = f.columns.map(c => column(c));
      const parent = same(f.table, s.name) ? table : tables[findKey(tables, f.table)];
      if (!parent) throw new SqlError(`Failed to open the referenced table '${f.table}'`, 'The table it looks up must already exist.', f.tableAt);
      if (f.others.length !== own.length) throw new SqlError(`Incorrect foreign key definition for '${constraint}': Key reference and table reference don't match`, '', f.at);
      const others = f.others.map(name => parent.columns.find(c => same(c.name, name)));
      others.forEach((other, k) => {
        if (!other) throw new SqlError(`Missing column '${f.others[k]}' for constraint '${constraint}' in the referenced table '${parent.name}'`, '', f.at);
        const family = t => (/CHAR$/.test(t) ? 'text' : t);
        if (family(other.type) !== family(own[k].type)) {
          throw new SqlError(`Referencing column '${own[k].name}' and referenced column '${other.name}' in foreign key constraint '${constraint}' are incompatible.`, `A foreign key needs the same data type as the column it looks up, and ${parent.name}.${other.name} is ${typeText(other)}.`, f.at);
        }
      });
      if (![parent.primary, ...parent.unique].some(key => key.length && others.every((o, k) => key[k] === o.name))) {
        throw new SqlError(`Failed to add the foreign key constraint. Missing index for constraint '${constraint}' in the referenced table '${parent.name}'`, `A foreign key looks up the primary key of the other table, and ${others.map(o => o.name).join(', ')} isn't the key of ${parent.name}.`, f.at);
      }
      table.foreign.push({ constraint, columns: own.map(c => c.name), table: parent.name, others: others.map(o => o.name) });
    });
    s.checks.forEach((c, n) => {
      const constraint = c.constraint || `${s.name}_chk_${n + 1}`;
      columnsIn(c.condition).forEach(ref => column(ref.name, `Check constraint '${constraint}' refers to non-existing column '${ref.name}'.`));
      table.checks.push({ constraint, condition: c.condition, text: c.text, columns: columnsIn(c.condition).map(ref => column(ref.name).name) });
    });
    tables[s.name] = table;
    return say(`Table ${s.name} created.`);
  }

  function dropTables(s, server, say) {
    const tables = currentTables(server);
    const keys = s.names.map(n => {
      const key = findKey(tables, n);
      if (!key && !s.maybe) throw new SqlError(`Unknown table '${server.current}.${n}'`, `The tables are ${Object.keys(tables).join(', ')}.`);
      return key;
    }).filter(Boolean);
    keys.forEach(key => Object.values(tables).forEach(other => {
      const link = !keys.includes(other.name) && other.foreign.find(f => f.table === key);
      if (link) throw new SqlError(`Cannot drop table '${key}' referenced by a foreign key constraint '${link.constraint}' on table '${other.name}'.`, `${other.name} still looks up ${key}, so ${other.name} would have to go first.`);
    }));
    keys.forEach(key => { delete tables[key]; });
    say(keys.length ? `Table${keys.length > 1 ? 's' : ''} ${keys.join(' and ')} dropped, with all the rows.` : 'Nothing changed.');
  }

  /** The value as the column stores it, or an error if it doesn't fit. */
  function store(column, value) {
    if (value === null) return null;
    const wrong = kind => new SqlError(`Incorrect ${kind} value: '${value}' for column '${column.name}' at row 1`);
    if (/CHAR$/.test(column.type)) {
      const text = show(value);
      if (text.length > column.size) throw new SqlError(`Data too long for column '${column.name}' at row 1`);
      return text;
    }
    if (/^(INT|FLOAT|DOUBLE|DECIMAL)$/.test(column.type)) {
      if (typeof value === 'string' && !/^\s*-?\d*\.?\d+\s*$/.test(value)) throw wrong(column.type === 'INT' ? 'integer' : 'decimal');
      return column.type === 'INT' ? round(Number(value), 0) : Number(value);
    }
    const text = String(value);
    if (column.type === 'TIME') {
      const m = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/.exec(text);
      if (!m) throw wrong('time');
      return `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
    }
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})( \d{2}:\d{2}:\d{2})?$/.exec(text);
    const days = m && new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate();
    if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > days) throw wrong('date');
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}${column.type === 'DATETIME' ? m[4] || ' 00:00:00' : ''}`;
  }

  /** Adds a row if every constraint allows it. A value of undefined means none was given. */
  function addRow(server, table, values) {
    const row = table.columns.map((c, i) => {
      let value = values[i];
      if (value === undefined && c.preset) value = evaluate(c.preset, {});
      if (c.auto && (value === undefined || value === null || value === 0)) value = table.next;
      if (value === undefined) {
        if (c.required) throw new SqlError(`Field '${c.name}' doesn't have a default value`);
        value = null;
      }
      if (value === null && c.required) throw new SqlError(`Column '${c.name}' cannot be null`);
      return store(c, value);
    });
    checkRow(server, table, row, table.rows);
    const auto = table.columns.findIndex(c => c.auto);
    if (auto >= 0) table.next = Math.max(table.next, row[auto] + 1);
    table.rows.push(row);
  }

  /** Stops with an error if a constraint doesn't allow a row. others are the rows already in the table. */
  function checkRow(server, table, row, others) {
    const at = name => table.columns.findIndex(c => c.name === name);
    [table.primary, ...table.unique].filter(key => key.length).forEach(key => {
      const cells = key.map(n => row[at(n)]);
      if (!cells.includes(null) && others.some(r => key.every((n, k) => compare(r[at(n)], cells[k]) === 0))) {
        throw new SqlError(`Duplicate entry '${cells.map(show).join('-')}' for key '${table.name}.${key === table.primary ? 'PRIMARY' : key[0]}'`);
      }
    });
    const env = { sources: [{ alias: table.name, table }], row: [row] };
    table.checks.forEach(c => { if (truth(evaluate(c.condition, env)) === false) throw new SqlError(`Check constraint '${c.constraint}' is violated.`); });
    table.foreign.forEach(f => {
      const cells = f.columns.map(n => row[at(n)]);
      const parent = findTable(server, f.table);
      const found = cells.includes(null) || parent.rows.concat(parent === table ? [row] : [])
        .some(r => f.others.every((n, k) => compare(r[parent.columns.findIndex(c => c.name === n)], cells[k]) === 0));
      if (!found) throw new SqlError(`Cannot add or update a child row: a foreign key constraint fails (${f.columns.join(', ')} must be in ${f.table})`);
    });
  }

  function insert(s, server, say, steps) {
    const table = findTable(server, s.table);
    const places = s.columns ? s.columns.map(n => {
      const at = table.columns.findIndex(c => same(c.name, n));
      if (at < 0) throw new SqlError(`Unknown column '${n}' in 'field list'`);
      return at;
    }) : table.columns.map((c, i) => i);
    const before = table.rows.slice();
    s.rows.forEach((row, n) => {
      if (row.length !== places.length) throw new SqlError(`Column count doesn't match value count at row ${n + 1}`, `There ${row.length === 1 ? 'is 1 value' : `are ${row.length} values`} for ${places.length} columns: ${places.map(k => table.columns[k].name).join(', ')}.`);
      const values = table.columns.map(() => undefined);
      row.forEach((value, k) => {
        if (value && value.type === 'column') throw new SqlError(`Unknown column '${value.text}' in 'field list'`, `If ${value.text} is text, it needs quotes: '${value.text}'.`, value.at);
        values[places[k]] = value === null ? undefined : evaluate(value, { server, sources: [], row: [], work: { rows: 0 } });
      });
      try { addRow(server, table, values); } catch (err) { table.rows = before; throw err; }
    });
    const added = table.rows.slice(before.length);
    steps.push({ title: 'INSERT INTO adds to the end of the table', sql: `INSERT INTO ${table.name}`, columns: table.columns.map(c => c.name), rows: table.rows, marked: table.rows.map(row => added.includes(row)),
      note: s.columns && s.columns.length < table.columns.length ? 'Columns that weren\'t listed are filled in by the database, or left empty.' : 'The values go into the columns in order.' });
    say(`${s.rows.length} row${s.rows.length === 1 ? '' : 's'} added to ${table.name}.`);
  }

  /** The rows of a table that a WHERE chooses, or all of them if there isn't one. */
  function chosenRows(s, server, table, steps) {
    const env = row => ({ server, sources: [{ alias: table.name, table }], row: [row], work: { rows: 0 }, clause: 'where clause' });
    // Try the names even when the table is empty, so mistakes always show.
    if (s.where) evaluate(s.where, env(table.columns.map(() => null)));
    const kept = table.rows.map(row => !s.where || truth(evaluate(s.where, env(row))) === true);
    const count = kept.filter(Boolean).length;
    steps.push({ title: s.where ? 'WHERE checks each row' : 'There is no WHERE, so every row is chosen', sql: s.whereText || `${s.type.toUpperCase()} ${s.type === 'delete' ? 'FROM ' : ''}${table.name}`,
      columns: table.columns.map(c => c.name), rows: table.rows, kept, verdict: 'Chosen?', note: `${count} of ${table.rows.length} rows will be ${s.type === 'delete' ? 'deleted' : 'changed'}.` });
    return table.rows.filter((row, k) => kept[k]);
  }

  function updateRows(s, server, say, steps) {
    const table = findTable(server, s.table);
    const places = s.sets.map(({ column, at }) => {
      const place = table.columns.findIndex(c => same(c.name, column));
      if (place < 0) throw new SqlError(`Unknown column '${column}' in 'field list'`, `The columns of ${table.name} are ${table.columns.map(c => c.name).join(', ')}.`, at);
      return place;
    });
    const chosen = chosenRows(s, server, table, steps);
    const rows = table.rows.slice();
    const changed = [];
    chosen.forEach(old => {
      const row = old.slice();
      // As in MySQL, each value can use the columns that have been set before it.
      s.sets.forEach(({ value, at }, k) => {
        const column = table.columns[places[k]];
        try {
          const result = evaluate(value, { server, sources: [{ alias: table.name, table }], row: [row], work: { rows: 0 }, clause: 'field list' });
          if (result === null && column.required) throw new SqlError(`Column '${column.name}' cannot be null`);
          row[places[k]] = store(column, result);
        } catch (err) { if (err instanceof SqlError && err.at === undefined) err.at = at; throw err; }
      });
      if (row.every((v, k) => v === old[k])) return;
      const place = rows.indexOf(old);
      checkRow(server, table, row, rows.filter((r, k) => k !== place));
      children(server, table).forEach(({ child, link, from, to }) => {
        const moved = to.some(k => compare(old[k], row[k]) !== 0);
        if (moved && child.rows.some(r => from.every((c, k) => compare(r[c], old[to[k]]) === 0))) throw new SqlError(`Cannot delete or update a parent row: a foreign key constraint fails (${child.name} still uses ${link.others.join(', ')} ${show(old[to[0]])})`);
      });
      rows[place] = row;
      changed.push(row);
    });
    table.rows = rows;
    steps.push({ title: 'SET changes the values in those rows', sql: s.setText, columns: table.columns.map(c => c.name), rows, marked: rows.map(row => changed.includes(row)), note: '' });
    say(`${changed.length} row${changed.length === 1 ? '' : 's'} changed in ${table.name}.${chosen.length > changed.length ? ` ${changed.length ? 'Others' : 'Any others'} already had the new values.` : ''}`);
  }

  /** The foreign keys that look up a table: { child, link, from, to }, where from and to are places in the rows. */
  function children(server, table) {
    return Object.values(currentTables(server)).flatMap(child => child.foreign.filter(f => f.table === table.name).map(link => ({
      child, link,
      from: link.columns.map(n => child.columns.findIndex(c => c.name === n)),
      to: link.others.map(n => table.columns.findIndex(c => c.name === n))
    })));
  }

  function deleteRows(s, server, say, steps) {
    const table = findTable(server, s.table);
    const gone = chosenRows(s, server, table, steps);
    children(server, table).forEach(({ child, from, to }) => {
      const linked = child.rows.some(r => gone.some(g => from.every((c, k) => compare(r[c], g[to[k]]) === 0)));
      if (linked) throw new SqlError(`Cannot delete or update a parent row: a foreign key constraint fails (${child.name} still uses these rows)`, `Those rows of ${child.name} would have to be deleted first.`);
    });
    table.rows = table.rows.filter(row => !gone.includes(row));
    steps.push({ title: 'DELETE removes those rows', sql: `DELETE FROM ${table.name}`, columns: table.columns.map(c => c.name), rows: table.rows, note: `${table.rows.length} row${table.rows.length === 1 ? ' is' : 's are'} left.` });
    say(`${gone.length} row${gone.length === 1 ? '' : 's'} deleted from ${table.name}. The table is still there.`);
  }

  /* ── Working out a SELECT ── */

  const PARTS = ['left', 'right', 'value', 'low', 'high', 'pattern'];
  /** Every node of an expression, not going into subqueries (or, if asked, aggregates). */
  function nodesIn(root, skipAggregates) {
    const found = [];
    (function walk(n) {
      if (!n || typeof n !== 'object') return;
      found.push(n);
      if (n.type === 'value' || (skipAggregates && n.type === 'aggregate')) return;
      PARTS.forEach(k => walk(n[k]));
      (n.list || n.args || []).forEach(walk);
    })(root);
    return found;
  }
  const columnsIn = root => nodesIn(root).filter(n => n.type === 'column');
  const hasAggregate = root => nodesIn(root).some(n => n.type === 'aggregate');

  /** Where a column is, looking in this query then the ones around it: { env, source, index }. */
  function resolve(node, env) {
    for (let e = env; e; e = e.outer) {
      const found = [];
      e.sources.forEach((s, source) => {
        if (node.table && !same(s.alias, node.table)) return;
        const index = s.table.columns.findIndex(c => same(c.name, node.name));
        if (index >= 0 && !(!node.table && s.merged && s.merged.some(n => same(n, node.name)))) found.push({ env: e, source, index });
      });
      if (found.length > 1) throw new SqlError(`Column '${node.name}' in ${(env.clause || 'field list')} is ambiguous`, `More than one table has a ${node.name}, so say which: ${e.sources[found[0].source].alias}.${node.name}.`, node.at);
      if (found.length) return found[0];
    }
    const tables = [];
    for (let e = env; e; e = e.outer) tables.push(...e.sources);
    let tip = '';
    if (!node.table && tables.length) tip = `If ${node.name} is text, it needs quotes: '${node.name}'. If it is a column, check the spelling.`;
    else if (node.table && !tables.some(s => same(s.alias, node.table))) tip = `${node.table} isn't in FROM.`;
    throw new SqlError(`Unknown column '${node.table ? node.table + '.' : ''}${node.name}' in '${env.clause || 'field list'}'`, tip, node.at);
  }

  function evaluate(n, env) {
    const go = x => evaluate(x, env);
    switch (n.type) {
      case 'value': return n.value;
      case 'brackets': return go(n.value);
      case 'column': {
        if (env.aliases && !n.table) {
          const alias = env.aliases.find(a => same(a.name, n.name));
          if (alias && (env.aliasFirst || !hasColumn(n, env))) return evaluate(alias.value, Object.assign({}, env, { aliases: null }));
        }
        const { env: e, source, index } = resolve(n, env);
        const row = e.row[source];
        return row ? row[index] : null;
      }
      case 'negative': { const v = go(n.value); return v === null ? null : -toNumber(v); }
      case 'maths': {
        const [a, b] = [go(n.left), go(n.right)];
        if (a === null || b === null) return null;
        const [x, y] = [toNumber(a), toNumber(b)];
        if (n.op === '/' || n.op === '%') return y === 0 ? null : n.op === '/' ? x / y : x % y;
        return n.op === '+' ? x + y : n.op === '-' ? x - y : x * y;
      }
      case 'compare': return bool(test(n.op, go(n.left), go(n.right)));
      case 'and': { const [a, b] = [truth(go(n.left)), truth(go(n.right))]; return bool(a === false || b === false ? false : a === null || b === null ? null : true); }
      case 'or': { const [a, b] = [truth(go(n.left)), truth(go(n.right))]; return bool(a || b ? true : a === null || b === null ? null : false); }
      case 'not': return bool(negate(truth(go(n.value))));
      case 'isnull': return bool((go(n.value) === null) !== n.not);
      case 'between': {
        const v = go(n.value);
        const [low, high] = [test('>=', v, go(n.low)), test('<=', v, go(n.high))];
        const inside = low === false || high === false ? false : low === null || high === null ? null : true;
        return bool(n.not ? negate(inside) : inside);
      }
      case 'like': {
        const [v, p] = [go(n.value), go(n.pattern)];
        if (v === null || p === null) return null;
        const pattern = show(p).replace(/\\([%_])|([.*+?^${}()|[\]\\])|(%)|(_)/g, (all, escaped, special, any, one) => (escaped ? escaped : special ? `\\${special}` : any ? '[\\s\\S]*' : '[\\s\\S]'));
        return bool(new RegExp(`^${pattern}$`, 'i').test(show(v)) !== n.not);
      }
      case 'in': return bool(among(go(n.value), n.list.map(go), '=', false, n.not));
      case 'inquery': { const list = oneColumn(n, env); return bool(among(go(n.value), list, '=', false, n.not)); }
      case 'quantified': { const list = oneColumn(n, env); return bool(among(go(n.left), list, n.op, n.all, false)); }
      case 'exists': return bool(answerOf(n, env).rows.length > 0);
      case 'subquery': {
        const answer = answerOf(n, env);
        if (answer.columns.length !== 1) throw new SqlError('Operand should contain 1 column(s)', 'A subquery used as a value can only SELECT one column.', n.at);
        if (answer.rows.length > 1) throw new SqlError('Subquery returns more than 1 row', 'Operators like = and > need a single value. For a list of values, use IN or ANY.', n.at);
        return answer.rows.length ? answer.rows[0][0] : null;
      }
      case 'aggregate': {
        if (!env.groupRows) throw new SqlError('Invalid use of group function', env.clause === 'where clause' ? `WHERE looks at one row at a time, so it can't use ${n.fn}. Use HAVING, or put ${n.fn} in a subquery.` : '', n.at);
        const rows = env.groupRows;
        if (n.star) return rows.length;
        let values = rows.map(row => evaluate(n.value, Object.assign({}, env, { row, groupRows: null, aliases: null }))).filter(v => v !== null);
        if (n.distinct) values = values.filter((v, k) => values.findIndex(o => compare(o, v) === 0) === k);
        if (n.fn === 'COUNT') return values.length;
        if (!values.length) return null;
        if (n.fn === 'MIN' || n.fn === 'MAX') return values.reduce((a, b) => (compare(b, a) === (n.fn === 'MAX' ? 1 : -1) ? b : a));
        const total = values.reduce((sum, v) => sum + toNumber(v), 0);
        return n.fn === 'SUM' ? total : total / values.length;
      }
      default: {
        const args = n.args.map(go);
        if (args.includes(null)) return null;
        const [a, b] = args;
        const part = (from, to) => (/^\d{4}-\d{2}-\d{2}/.test(a) ? Number(String(a).slice(from, to)) : null);
        switch (n.fn) {
          case 'ROUND': return round(toNumber(a), b === undefined ? 0 : toNumber(b));
          case 'ABS': return Math.abs(toNumber(a));
          case 'UPPER': return show(a).toUpperCase();
          case 'LOWER': return show(a).toLowerCase();
          case 'LENGTH': case 'CHAR_LENGTH': return show(a).length;
          case 'CONCAT': return args.map(show).join('');
          case 'YEAR': return part(0, 4);
          case 'MONTH': return part(5, 7);
          default: return part(8, 10);
        }
      }
    }
  }
  function hasColumn(node, env) {
    try { return resolve(node, Object.assign({}, env, { outer: null })) && true; } catch (err) { return false; }
  }
  /** Is a value in a list (or, for ANY and ALL, does the comparison hold)? NULLs make it unknown, as in SQL. */
  function among(value, list, op, all, not) {
    const results = list.map(v => test(op, value, v));
    let answer;
    if (all) answer = results.includes(false) ? false : results.includes(null) ? null : true;
    else answer = results.includes(true) ? true : results.includes(null) ? null : false;
    return not ? negate(answer) : answer;
  }
  function answerOf(n, env) {
    return runSelect(n.query, env.server, env, env.work, null);
  }
  function oneColumn(n, env) {
    if (n.query.limit) throw new SqlError('This version of MySQL doesn\'t yet support \'LIMIT & IN/ALL/ANY/SOME subquery\'', '', n.at);
    const answer = answerOf(n, env);
    if (answer.columns.length !== 1) throw new SqlError('Operand should contain 1 column(s)', `The subquery after ${n.type === 'inquery' ? 'IN' : n.all ? 'ALL' : 'ANY'} can only SELECT one column.`, n.at);
    return answer.rows.map(r => r[0]);
  }

  /** Does a subquery use a column from the query around it? Then it runs again for every row. */
  function usesOuter(query, server) {
    try { runSelect(query, server, null, { rows: 0 }, null, true); return false; } catch (err) { return true; }
  }

  function subqueriesIn(...roots) {
    return roots.filter(Boolean).flatMap(r => nodesIn(r)).filter(n => n.query);
  }

  /**
   * Runs a SELECT. outer is the row of the query around it, if it is a subquery.
   * steps, if given, collects how it was worked out, in the order MySQL's rules describe.
   */
  function runSelect(query, server, outer, work, steps) {
    const sources = query.tables.map(t => ({ alias: t.alias, table: findTable(server, t.name, t.at), join: t.join, on: t.on, merged: t.using }));
    sources.forEach((s, k) => {
      if (sources.findIndex(o => same(o.alias, s.alias)) !== k) throw new SqlError(`Not unique table/alias: '${s.alias}'`, 'Give one of them another name with AS.', query.tables[k].at);
    });
    const env = (row, clause, more) => Object.assign({ server, sources, row, outer, work, clause }, more);
    const count = n => { work.rows += n; if (work.rows > MAX_WORK) throw new SqlError('The query took too long', 'Check that the tables are joined on matching columns.'); };

    // FROM
    let rows = [[]];
    sources.forEach((s, k) => {
      const next = [];
      const part = { server, sources: sources.slice(0, k + 1), outer, work, clause: 'on clause' };
      rows.forEach(row => {
        let matched = false;
        count(s.table.rows.length);
        s.table.rows.forEach(r => {
          const both = [...row, r];
          const e = Object.assign({}, part, { row: both });
          const ok = (!s.on || truth(evaluate(s.on, e))) && (!s.merged || s.merged.every(name => {
            const left = resolve({ name, at: query.at }, Object.assign({}, part, { sources: sources.slice(0, k), row }));
            const right = s.table.columns.findIndex(c => same(c.name, name));
            if (right < 0) throw new SqlError(`Unknown column '${name}' in 'from clause'`);
            return compare(row[left.source][left.index], r[right]) === 0;
          }));
          if (ok) { matched = true; next.push(both); }
        });
        if (s.join === 'left' && !matched) next.push([...row, null]);
      });
      rows = next;
    });

    // Check the names even when there are no rows, so mistakes always show.
    const blank = sources.map(s => s.table.columns.map(() => null));
    const picks = expandPicks(query, sources);
    const aliases = picks.filter(p => p.alias).map(p => ({ name: p.alias, value: p.value }));
    const check = (root, clause, allowAlias) => root && nodesIn(root).forEach(n => {
      if (n.type === 'column' && !(allowAlias && !n.table && aliases.some(a => same(a.name, n.name)))) resolve(n, env(blank, clause));
      if (n.query && !rows.length) runSelect(n.query, server, env(blank, clause), work, null);
      if (n.type === 'aggregate' && clause === 'where clause') evaluate(n, env(blank, clause));
      if (n.type === 'aggregate' && n.value && hasAggregate(n.value)) throw new SqlError('Invalid use of group function', '', n.at);
    });
    check(query.where, 'where clause');
    picks.forEach(p => check(p.value, 'field list'));
    (query.group || []).forEach(g => check(g, 'group statement', true));
    check(query.having, 'having clause', true);
    (query.order || []).forEach(o => check(o.value, 'order clause', true));

    const aliasOf = root => (root.type === 'column' && !root.table && !hasColumn(root, env(blank)) ? (aliases.find(a => same(a.name, root.name)) || { value: root }).value : root);
    const group = query.group && query.group.map(aliasOf);
    if (group && group.some(hasAggregate)) throw new SqlError('Can\'t group on an aggregate', '', query.group[0].at);

    /* The steps, for "See how it works" */
    const wide = { columns: sources.flatMap(s => s.table.columns.map(c => (sources.length > 1 ? `${s.alias}.${c.name}` : c.name))), of: row => row.flatMap((r, k) => r || sources[k].table.columns.map(() => null)) };
    const addStep = step => steps.push(step);
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    if (steps) {
      subqueriesIn(query.where, query.having).filter(n => !usesOuter(n.query, server)).forEach(n => {
        const inner = runSelect(n.query, server, null, work, null);
        addStep({ title: 'The subquery runs first', sql: n.query.text, columns: inner.columns, rows: inner.rows,
          note: n.type === 'exists' ? `It gives ${plural(inner.rows.length, 'row')}, so EXISTS is ${inner.rows.length ? 'true' : 'false'}.` : inner.rows.length === 1 ? 'It gives one value, which the main query uses.' : `It gives ${plural(inner.rows.length, 'value')}, which the main query uses.` });
      });
      if (sources.length) addStep({ title: 'FROM gets the rows', sql: query.clause.from, columns: wide.columns, rows: rows.map(wide.of), note: `There ${rows.length === 1 ? 'is' : 'are'} ${plural(rows.length, 'row')} to start with.${sources.length > 1 && sources.slice(1).every(s => !s.on && !s.merged) ? ' Every row of each table is paired with every row of the others.' : ''}` });
    }

    // WHERE
    if (query.where) {
      count(rows.length);
      const kept = rows.map(row => truth(evaluate(query.where, env(row, 'where clause'))) === true);
      if (steps) {
        const again = subqueriesIn(query.where).some(n => usesOuter(n.query, server));
        addStep({ title: 'WHERE checks each row', sql: query.clause.where, columns: wide.columns, rows: rows.map(wide.of), kept,
          note: `${again ? 'The subquery uses a value from the main query, so it runs again for each row. ' : ''}${kept.filter(Boolean).length} of ${plural(rows.length, 'row')} kept.` });
      }
      rows = rows.filter((row, k) => kept[k]);
    }

    // GROUP BY and HAVING
    const grouped = Boolean(group) || [...picks.map(p => p.value), query.having, ...(query.order || []).map(o => o.value)].some(r => r && hasAggregate(r));
    const later = { aliases };
    let results; // { row, groupRows }
    if (grouped) {
      mustBeGrouped(query, picks, group || [], sources, env(blank), aliases);
      const groups = [];
      const byKey = new Map();
      rows.forEach(row => {
        const key = JSON.stringify((group || []).map(g => { const v = evaluate(g, env(row, 'group statement')); return typeof v === 'string' ? v.toLowerCase() : v; }));
        if (!byKey.has(key)) { byKey.set(key, { row, groupRows: [] }); groups.push(byKey.get(key)); }
        byKey.get(key).groupRows.push(row);
      });
      if (!group && !groups.length) groups.push({ row: blank, groupRows: [] });
      results = groups;
      // What to show for a group: its key, how many rows are in it, and anything worked out from them.
      const sums = [];
      [...picks.map(p => ({ n: p.value, alias: p.alias })), ...(query.having ? nodesIn(query.having).filter(n => n.type === 'aggregate').map(n => ({ n })) : [])]
        .forEach(({ n, alias }) => { if (hasAggregate(n) && !sums.some(s => s.n.text.toLowerCase() === n.text.toLowerCase())) sums.push({ n, name: alias || n.text }); });
      const picture = {
        columns: [...(group || []).map(g => g.text), 'rows in the group', ...sums.map(s => s.name)],
        rows: results.map(r => [...(group || []).map(g => evaluate(g, env(r.row))), r.groupRows.length, ...sums.map(s => evaluate(s.n, env(r.row, 'field list', { groupRows: r.groupRows })))])
      };
      if (steps) addStep(Object.assign({ title: group ? 'GROUP BY puts rows into groups' : 'All the rows are treated as one group', sql: query.clause.group || query.clause.select, note: `There ${results.length === 1 ? 'is' : 'are'} ${plural(results.length, 'group')}.` }, picture));
      if (query.having) {
        const kept = results.map(r => truth(evaluate(query.having, env(r.row, 'having clause', Object.assign({ groupRows: r.groupRows, aliasFirst: true }, later)))) === true);
        if (steps) addStep(Object.assign({ title: 'HAVING checks each group', sql: query.clause.having, kept, note: `${kept.filter(Boolean).length} of ${plural(results.length, 'group')} kept.` }, picture));
        results = results.filter((r, k) => kept[k]);
      }
    } else {
      results = rows.map(row => ({ row, groupRows: null }));
      if (query.having) {
        columnsIn(query.having).forEach(c => {
          if (!picks.some(p => (p.alias && !c.table && same(p.alias, c.name)) || (p.value.type === 'column' && same(p.value.name, c.name)))) throw new SqlError(`Unknown column '${c.text}' in 'having clause'`, 'HAVING can only use columns that are in the SELECT list. To check rows one at a time, use WHERE.', c.at);
        });
        results = results.filter(r => truth(evaluate(query.having, env(r.row, 'having clause', Object.assign({ aliasFirst: true }, later)))) === true);
      }
    }

    // SELECT
    let answer = results.map(r => ({ from: r, values: picks.map(p => evaluate(p.value, env(r.row, 'field list', { groupRows: r.groupRows }))) }));
    if (query.distinct) {
      const seen = new Set();
      answer = answer.filter(a => { const key = JSON.stringify(a.values.map(v => (typeof v === 'string' ? v.toLowerCase() : v))); return !seen.has(key) && seen.add(key); });
    }
    const columns = picks.map(p => p.alias || (p.value.type === 'column' ? p.name : p.value.text));
    if (steps) addStep({ title: 'SELECT picks the columns', sql: query.clause.select, columns, rows: answer.map(a => a.values), note: '' });

    // ORDER BY and LIMIT
    if (query.order) {
      const keys = new Map(answer.map(a => [a, query.order.map(o => {
        if (o.value.type === 'value' && o.value.whole) {
          if (o.value.value < 1 || o.value.value > picks.length) throw new SqlError(`Unknown column '${o.value.value}' in 'order clause'`, '', o.value.at);
          return a.values[o.value.value - 1];
        }
        return evaluate(o.value, env(a.from.row, 'order clause', Object.assign({ groupRows: a.from.groupRows, aliasFirst: true }, later)));
      })]));
      const order = (a, b) => (a === null || b === null ? (a === b ? 0 : a === null ? -1 : 1) : compare(a, b));
      answer.sort((a, b) => {
        for (let k = 0; k < query.order.length; k++) {
          const c = order(keys.get(a)[k], keys.get(b)[k]) * (query.order[k].down ? -1 : 1);
          if (c) return c;
        }
        return 0;
      });
      if (steps) addStep({ title: 'ORDER BY sorts the answer', sql: query.clause.order, columns, rows: answer.map(a => a.values), note: '' });
    }
    if (query.limit) {
      answer = answer.slice(query.limit[0], query.limit[0] + query.limit[1]);
      if (steps) addStep({ title: 'LIMIT cuts the answer short', sql: query.clause.limit, columns, rows: answer.map(a => a.values), note: '' });
    }
    return { columns, aliased: picks.map(p => Boolean(p.alias)), rows: answer.map(a => a.values) };
  }

  function expandPicks(query, sources) {
    return query.picks.flatMap(p => {
      if (!p.star) return [{ value: p.value, alias: p.alias, name: p.value.type === 'column' ? p.value.name : null }];
      if (!sources.length) throw new SqlError('No tables used', 'Add FROM and the name of a table.', p.at);
      const from = p.table ? sources.filter(s => same(s.alias, p.table)) : sources;
      if (!from.length) throw new SqlError(`Unknown table '${p.table}'`, '', p.at);
      return from.flatMap(s => s.table.columns.filter(c => p.table || !(s.merged && s.merged.some(n => same(n, c.name))))
        .map(c => ({ value: { type: 'column', table: s.alias, name: c.name, text: `${s.alias}.${c.name}`, at: p.at }, name: c.name })));
    });
  }

  /**
   * MySQL refuses a column that could have several values in one group. It is allowed if the GROUP BY
   * columns settle it: it is one of them, or their table's key is, or it must equal one that is settled.
   */
  function mustBeGrouped(query, picks, group, sources, env, aliases) {
    const id = n => { const r = resolve(n, env); return r.env === env ? `${r.source}.${r.index}` : null; };
    const settled = new Set(group.filter(g => g.type === 'column').map(id));
    const pairs = [];
    const equals = root => {
      if (!root) return;
      if (root.type === 'brackets') equals(root.value);
      if (root.type === 'and') { equals(root.left); equals(root.right); }
      if (root.type === 'compare' && root.op === '=') {
        const sides = [root.left, root.right].map(s => (s.type === 'column' ? id(s) : s.type === 'value' ? 'value' : undefined));
        if (!sides.includes(undefined)) pairs.push(sides);
      }
    };
    equals(query.where);
    sources.forEach((s, k) => {
      if (s.join !== 'left') equals(s.on);
      (s.merged || []).forEach(name => {
        const left = sources.slice(0, k).findIndex(o => o.table.columns.some(c => same(c.name, name)));
        pairs.push([[left, sources[left]], [k, s]].map(([n, o]) => `${n}.${o.table.columns.findIndex(c => same(c.name, name))}`));
      });
    });
    settled.add('value');
    settled.add(null);
    for (let size = -1; size !== settled.size;) {
      size = settled.size;
      pairs.forEach(([a, b]) => { if (settled.has(a)) settled.add(b); if (settled.has(b)) settled.add(a); });
      sources.forEach((s, k) => {
        const at = n => s.table.columns.findIndex(c => c.name === n);
        if (s.table.primary.length && s.table.primary.every(n => settled.has(`${k}.${at(n)}`))) s.table.columns.forEach((c, j) => settled.add(`${k}.${j}`));
      });
    }
    const texts = group.map(g => g.text.toLowerCase());
    const look = (root, allowAlias) => {
      (function walk(n) {
        if (!n || typeof n !== 'object' || n.type === 'value' || n.type === 'aggregate') return;
        if (n.text && texts.includes(n.text.toLowerCase())) return;
        if (n.type === 'column') {
          if (allowAlias && !n.table && aliases.some(a => same(a.name, n.name))) return;
          const r = resolve(n, env);
          if (r.env === env && !settled.has(`${r.source}.${r.index}`)) {
            throw new SqlError(`'${n.text}' isn't in GROUP BY`, group.length
              ? `A group can have several values of ${n.name}, so MySQL can't show just one. Group by it as well, or take it out.`
              : `COUNT, SUM, AVG, MIN and MAX give one answer for all the rows, so ${n.name} can't be shown beside it. Use GROUP BY or a subquery.`, n.at);
          }
        }
        PARTS.forEach(k => walk(n[k]));
        (n.list || n.args || []).forEach(walk);
      })(root);
    };
    picks.forEach(p => look(p.value));
    look(query.having, true);
    (query.order || []).forEach(o => look(o.value, true));
  }

  /* ── Marking ── */

  const typeText = c => c.type + (c.size && /CHAR$/.test(c.type) ? `(${c.size})` : '');

  /** A table as a data dictionary, like the ones in the course: { columns, rows }. notes gives wording for the checks. */
  function dictionary(table, notes) {
    const names = { INT: 'Integer', VARCHAR: 'Varchar', CHAR: 'Char', FLOAT: 'Float', DOUBLE: 'Double', DECIMAL: 'Decimal', DATE: 'Date', TIME: 'Time', DATETIME: 'Datetime' };
    return {
      columns: ['Attribute', 'Key', 'Type', 'Size', 'Required', 'Validation'],
      rows: table.columns.map(c => {
        const link = table.foreign.find(f => f.columns.includes(c.name));
        const checks = table.checks.filter(k => k.columns[0] === c.name);
        return [c.name, [table.primary.includes(c.name) && 'PK', link && 'FK'].filter(Boolean).join(', '), names[c.type], c.size ? String(c.size) : '', c.required ? 'Yes' : 'No',
          [c.auto && 'Auto increment', link && `Lookup from ${link.table}`, notes ? notes[c.name] : checks.map(k => `CHECK (${k.text})`).join(', ')].filter(Boolean).join('; ')];
      })
    };
  }

  /** Puts answers in the blanks (____) of some code. */
  function fillBlanks(code, answers) {
    let i = 0;
    return code.replace(/____/g, () => answers[i++]);
  }
  const joined = lines => (Array.isArray(lines) ? lines.join('\n') : String(lines || ''));
  const wholeCode = (q, answer) => (q.before ? `${joined(q.before)}\n${answer}` : answer);

  const cellsMatch = (a, b) => (a === null || b === null ? a === b
    : typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : String(a) === String(b));
  const rowsMatch = (a, b) => a.length === b.length && a.every((v, i) => cellsMatch(v, b[i]));
  function sameRows(mine, model, ordered) {
    if (mine.length !== model.length) return false;
    if (ordered) return mine.every((row, i) => rowsMatch(row, model[i]));
    const left = model.slice();
    return mine.every(row => { const i = left.findIndex(r => rowsMatch(row, r)); if (i < 0) return false; left.splice(i, 1); return true; });
  }

  /** What is wrong with a SELECT's answer, or '' if it is right. */
  function answerProblem(mine, model) {
    if (!mine) return 'It doesn\'t SELECT anything.';
    if (mine.columns.length !== model.columns.length) {
      return `The answer should have ${model.columns.length} column${model.columns.length === 1 ? '' : 's'} (${model.columns.join(', ')}), but yours has ${mine.columns.length}.`;
    }
    // The same columns in another order are fine.
    const order = model.columns.map(name => mine.columns.findIndex(n => same(n, name)));
    const rows = !order.includes(-1) && new Set(order).size === order.length ? mine.rows.map(r => order.map(i => r[i])) : mine.rows;
    if (sameRows(rows, model.rows, model.ordered)) {
      const wrong = model.columns.find((name, i) => model.aliased[i] && !mine.columns.some(n => same(n, name)));
      return wrong ? `The values are right, but one column should be called ${wrong}.` : '';
    }
    if (model.ordered && sameRows(rows, model.rows, false)) return 'The rows are right, but they aren\'t in the right order.';
    if (rows.length !== model.rows.length) return `Your answer has ${rows.length} row${rows.length === 1 ? '' : 's'}, but it should have ${model.rows.length}.`;
    return 'The number of rows is right, but some of the values aren\'t.';
  }

  /** What is different about the databases afterwards, or ''. */
  function serverProblem(mine, model) {
    const names = map => Object.keys(map);
    const lost = names(model.databases).find(n => !findKey(mine.databases, n));
    if (lost) return `The ${lost} database ${lost === DATABASE ? 'has gone, and every table in it' : 'isn\'t there'}.`;
    const extra = names(mine.databases).find(n => !findKey(model.databases, n));
    if (extra) return `The ${extra} database ${extra === DATABASE ? 'is still there' : 'shouldn\'t be there'}.`;
    for (const db of names(model.databases)) {
      const theirs = mine.databases[findKey(mine.databases, db)];
      const right = model.databases[db];
      const missing = names(right).find(n => !findKey(theirs, n));
      if (missing) return `There is no ${missing} table.`;
      const left = names(theirs).find(n => !findKey(right, n));
      if (left) return `There is still a ${left} table.`;
      for (const name of names(right)) {
        const problem = tableProblem(theirs[findKey(theirs, name)], right[name]);
        if (problem) return problem;
      }
    }
    return '';
  }
  function tableProblem(mine, model) {
    const find = name => mine.columns.find(c => same(c.name, name));
    for (const c of model.columns) {
      const own = find(c.name);
      if (!own) return `${mine.name} has no ${c.name} column.`;
      if (typeText(own) !== typeText(c)) return `${c.name} should be ${typeText(c)}, not ${typeText(own)}.`;
    }
    const extra = mine.columns.find(c => !model.columns.some(m => same(m.name, c.name)));
    if (extra) return `${mine.name} shouldn't have a column called ${extra.name}.`;
    const list = names => names.map(n => n.toLowerCase()).sort().join();
    if (list(mine.primary) !== list(model.primary)) return `The primary key should be ${model.primary.join(' and ')}${mine.primary.length ? `, not ${mine.primary.join(' and ')}` : ', but the table has none'}.`;
    for (const c of model.columns) {
      const own = find(c.name);
      if (own.required !== c.required) return c.required ? `${c.name} is required, so it can't be left empty.` : `${c.name} isn't required, so it should be allowed to be empty.`;
      if (own.auto !== c.auto) return `${c.name} ${c.auto ? 'should' : 'shouldn\'t'} number itself.`;
    }
    const link = f => `${list(f.columns)}>${f.table.toLowerCase()}.${list(f.others)}`;
    const missing = model.foreign.find(f => !mine.foreign.some(o => link(o) === link(f)));
    if (missing) return `${missing.columns.join(', ')} should look up ${missing.table}, so it needs a foreign key.`;
    if (mine.foreign.some(f => !model.foreign.some(o => link(o) === link(f)))) return `${mine.name} has a foreign key it shouldn't have.`;
    if (mine.rows.length !== model.rows.length) return `${mine.name} should have ${model.rows.length} rows, but it has ${mine.rows.length}.`;
    return rowProblem(mine, model);
  }

  /** Which row has the wrong values, or ''. */
  function rowProblem(mine, model) {
    const places = model.columns.map(c => mine.columns.findIndex(o => same(o.name, c.name)));
    const rows = mine.rows.map(row => places.map(k => row[k]));
    if (sameRows(rows, model.rows, false)) return '';
    const key = model.primary.map(n => model.columns.findIndex(c => c.name === n));
    if (!key.length) return `Some of the values in ${model.name} aren't right.`;
    const describe = row => key.map(k => `${model.columns[k].name} ${show(row[k])}`).join(', ');
    for (const right of model.rows) {
      const own = rows.find(row => key.every(k => cellsMatch(row[k], right[k])));
      if (!own) return `${model.name} should have a row with ${describe(right)}.`;
      const wrong = right.findIndex((v, k) => !cellsMatch(own[k], v));
      if (wrong >= 0) return `In ${model.name}, the ${model.columns[wrong].name} for ${describe(right)} should be ${show(right[wrong])}, not ${show(own[wrong])}.`;
    }
    return '';
  }

  /**
   * Marks SQL by running it, not by comparing it with the model answer, so any way that works is right.
   * It is run on data.rows and data.otherRows, so a typed-in answer doesn't pass. New tables are also
   * tried with the rows in q.probes, to see that their constraints let in the right ones.
   * q.tables, if given, lists the only tables there are.
   */
  function markCode(q, answer, data) {
    const code = wholeCode(q, answer);
    const model = wholeCode(q, joined(q.solution));
    const offset = q.before ? joined(q.before).split('\n').length : 0;
    let shown;
    for (const rows of [data.rows, data.otherRows]) {
      const options = { setup: joined(data.setup), rows, tables: q.tables };
      const result = run(code, options);
      shown = shown || result;
      const fail = reason => ({ right: false, reason, result: shown });
      if (result.error) {
        const { line, message, tip } = result.error;
        return fail(`${line > offset ? `Line ${line - offset}: ` : ''}${message}${/[.!?]$/.test(message) ? '' : '.'} ${tip}`.trim());
      }
      const right = run(model, options);
      if (right.error) throw new Error(`The model answer doesn't work: ${right.error.message}`);
      const selects = right.outputs.filter(o => o.columns);
      let problem = selects.length ? answerProblem(result.outputs.filter(o => o.columns).pop(), selects[selects.length - 1]) : '';
      problem = problem || serverProblem(result.server, right.server);
      if (problem && rows !== data.rows) problem = `The ${selects.length ? 'answer' : 'result'} is right for these rows, but it would be wrong if the rows in the tables changed.`;
      if (problem) return fail([problem, ...new Set(result.tips)].join(' '));
      for (const probe of rows === data.rows ? q.probes || [] : []) {
        const table = findTable(result.server, probe.table);
        const before = table.rows.slice();
        const values = table.columns.map(c => { const key = findKey(probe.row, c.name); return key === undefined ? undefined : probe.row[key]; });
        let error = null;
        try { addRow(result.server, table, values); } catch (err) { if (!(err instanceof SqlError)) throw err; error = err; }
        if (!probe.keep || error) table.rows = before;
        if (!error !== probe.ok) return fail(probe.ok ? `The table won't let in ${probe.say}, and it should. MySQL says: ${error.message}` : `The table lets in ${probe.say}, and it shouldn't.`);
      }
    }
    const missing = (q.needs || []).find(need => !shown.used.has(need.use));
    if (missing) return { right: false, reason: `The answer is right, but ${missing.say}`, result: shown };
    return { right: true, reason: '', result: shown };
  }

  return { run, show, dictionary, fillBlanks, wholeCode, joined, markCode };
});
